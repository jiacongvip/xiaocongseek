import { dirname } from 'node:path'
import { downloadNarrationAudio, probeAudioDuration } from '../../mixcut-tts.js'
import { extractTaskField } from '../../quick-build-engine.js'
import { ToolExecutionError } from '../registry.js'
import type { ToolDefinition } from '../types.js'
import { expandUserPath, makeToolboxOutputPath } from '../utils.js'

export interface AudioTtsInput {
  text: string
  voiceId: string
  instruction?: string
  outDir: string
  pollTimeoutSec: number
}

export interface AudioTtsOutput {
  taskId: string
  audioUrl: string
  localPath: string
  durationSec: number
  voiceId: string
  textLength: number
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms))
}

export const audioTtsTool: ToolDefinition<AudioTtsInput, AudioTtsOutput> = {
  toolId: 'audio.tts',
  name: '商业口播配音合成（克隆/预设音色）',
  category: 'audio',
  version: '1.0.0',
  description:
    '调用小葱云端 TTS 网关将口播文案合成为自然人声配音，自动轮询完成、下载到本地并探测精确时长（秒），校验文件完整性后返回。',
  requires: ['gateway'],
  optionalRequires: ['ffprobe'],
  timeoutMs: 180_000,
  maxRetries: 1,
  retryDelayMs: 1500,
  fallbackStrategy: '网络抖动时自动重试一次；网关未配置或余额不足时返回明确中文错误码与设置指引。',
  inputSchema: {
    text: {
      type: 'string',
      required: true,
      description: '要合成配音的口播文案（建议 5-2000 字）',
    },
    voiceId: {
      type: 'string',
      required: true,
      description: '音色 ID（支持克隆音色 passportId 或预设音色 voiceId）',
    },
    instruction: {
      type: 'string',
      description: '可选：语气/情绪指导（如「自然口播语气，清晰流畅」）',
    },
    outDir: {
      type: 'string',
      description: '可选：本地音频保存目录；留空默认保存到 ~/.dsh/toolbox-out/',
    },
    pollTimeoutSec: {
      type: 'number',
      description: '云端合成轮询最长等待秒数，默认 120',
      default: 120,
    },
  },

  validate(raw: unknown) {
    const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
    const text = String(obj.text || '').trim()
    if (text.length < 2) {
      return {
        ok: false,
        message: '口播文案过短，至少需要 2 个字',
        suggestion: '请传入需要配音的完整口播正文。',
      }
    }
    if (text.length > 5000) {
      return {
        ok: false,
        message: `口播文案过长（${text.length} 字），单次配音上限为 5000 字`,
        suggestion: '请将长文案按段落拆分后分别调用 audio.tts。',
      }
    }
    const voiceId = String(obj.voiceId || obj.voice_id || '').trim()
    if (!voiceId) {
      return {
        ok: false,
        message: '缺少音色 ID（voiceId）',
        suggestion: '请先查询可用克隆/预设音色，再传入对应的 voiceId。',
      }
    }

    const outDir = obj.outDir || obj.out_dir
      ? expandUserPath(obj.outDir || obj.out_dir)
      : dirname(makeToolboxOutputPath('tts', 'mp3'))
    const pollRaw = Number(obj.pollTimeoutSec ?? obj.poll_timeout_sec ?? 120)
    const pollTimeoutSec = Number.isFinite(pollRaw) ? Math.max(15, Math.min(300, pollRaw)) : 120

    return {
      ok: true,
      value: {
        text,
        voiceId,
        instruction: obj.instruction ? String(obj.instruction).trim() : undefined,
        outDir,
        pollTimeoutSec,
      },
    }
  },

  async execute(input, ctx) {
    const req = ctx.runtime.digitalHumanRequest
    if (!req) {
      throw new ToolExecutionError('GATEWAY_UNAVAILABLE', '云端网关客户端未初始化', {
        suggestion: '请检查 XiaocongAPI 设置与令牌。',
      })
    }

    const payload: Record<string, unknown> = {
      text: input.text,
      voice_id: input.voiceId,
      ...(input.instruction ? { instruction: input.instruction } : {}),
    }

    const created = await req('POST', '/v1/audio/speech/tasks', payload, 30_000)
    const taskId = extractTaskField(created, ['task_id', 'taskId', 'id'])
    let audioUrl = extractTaskField(created, ['audio_url', 'audioUrl', 'url', 'output_url'])

    if (!audioUrl && taskId) {
      const deadline = Date.now() + input.pollTimeoutSec * 1000
      while (Date.now() < deadline) {
        await sleep(2000)
        const polled = await req('GET', `/v1/tasks/${encodeURIComponent(taskId)}`, undefined, 15_000)
        const status = String(polled?.status || polled?.data?.status || '').toLowerCase()
        audioUrl = extractTaskField(polled, ['audio_url', 'audioUrl', 'url', 'output_url'])
        if (audioUrl) break
        if (['failed', 'error', 'failure', 'cancelled', 'canceled'].includes(status)) {
          const reason = String(polled?.error || polled?.message || polled?.data?.error || '云端合成失败')
          throw new ToolExecutionError('TTS_TASK_FAILED', `配音任务失败：${reason}`, {
            retryable: false,
            suggestion: '请检查所选音色是否可用或网关余额是否充足。',
          })
        }
      }
    }

    if (!audioUrl) {
      throw new ToolExecutionError('TTS_TIMEOUT', '配音任务等待超时，未获取到音频下载链接', {
        retryable: true,
        suggestion: '云端队列可能繁忙，请稍后重试。',
      })
    }

    const downloaded = await downloadNarrationAudio(audioUrl, input.outDir)
    const durationSec = downloaded.duration || probeAudioDuration(downloaded.path) || 0

    return {
      data: {
        taskId: taskId || 'direct',
        audioUrl,
        localPath: downloaded.path,
        durationSec: Math.round(durationSec * 100) / 100,
        voiceId: input.voiceId,
        textLength: input.text.length,
      },
      artifacts: [
        {
          kind: 'audio',
          path: downloaded.path,
          url: audioUrl,
          label: `口播配音（${durationSec ? `${durationSec.toFixed(1)}s` : '已下载'}）`,
        },
      ],
    }
  },
}
