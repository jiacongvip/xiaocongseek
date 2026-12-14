import { writeFileSync } from 'node:fs'
import { extractTaskField } from '../../quick-build-engine.js'
import { ToolExecutionError } from '../registry.js'
import type { ToolDefinition } from '../types.js'
import { ensureParentDir, expandUserPath, makeToolboxOutputPath } from '../utils.js'

export interface AvatarSpeakInput {
  text: string
  avatarId?: string
  avatarLocalId?: string
  voiceId?: string
  voiceLocalId?: string
  modelCode: string
  title?: string
  language: string
  speed?: number
  pitch?: number
  volume?: number
  wait: boolean
  pollTimeoutSec: number
  downloadLocal: boolean
  outPath?: string
}

export interface AvatarSpeakOutput {
  taskId: string
  status: 'submitted' | 'completed'
  videoUrl?: string
  localPath?: string
  modelCode: string
  textLength: number
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms))
}

export const avatarSpeakTool: ToolDefinition<AvatarSpeakInput, AvatarSpeakOutput> = {
  toolId: 'avatar.speak',
  name: '数字人口播视频生成（XiaocongAPI）',
  category: 'avatar',
  version: '1.0.0',
  description:
    '调用小葱云端数字人网关（xdh-avatar-video）将口播文案生成数字人说话视频；支持异步提交立即返回 taskId，或开启 wait=true 自动轮询至成片并下载到本地做完整性校验。',
  requires: ['gateway'],
  optionalRequires: [],
  timeoutMs: 300_000,
  maxRetries: 1,
  retryDelayMs: 1500,
  fallbackStrategy: '提交阶段网络抖动自动重试；网关未配置或令牌失效 1ms Fail-Fast 拦截。',
  inputSchema: {
    text: {
      type: 'string',
      required: true,
      description: '数字人口播文案（2-3000 字）',
    },
    avatarId: {
      type: 'string',
      description: '可选：数字人形象资源 ID（selected_avatar_model_id）',
    },
    voiceId: {
      type: 'string',
      description: '可选：数字人音色 ID（selected_voice_id）',
    },
    modelCode: {
      type: 'string',
      description: '数字人上游模型档位，默认 VPro（可选 Pro / Max / XPro）',
      default: 'VPro',
    },
    title: {
      type: 'string',
      description: '可选：任务标题',
    },
    language: {
      type: 'string',
      description: '语言代码，默认 zh',
      default: 'zh',
    },
    wait: {
      type: 'boolean',
      description: '是否等待云端生成完成并拿到视频链接，默认 false（推荐异步提交）',
      default: false,
    },
    pollTimeoutSec: {
      type: 'number',
      description: '当 wait=true 时的最长轮询秒数，默认 240',
      default: 240,
    },
    downloadLocal: {
      type: 'boolean',
      description: '当 wait=true 拿到视频后是否自动下载到本地校验，默认 false',
      default: false,
    },
    outPath: {
      type: 'string',
      description: '可选：本地保存路径（downloadLocal=true 时生效）',
    },
  },

  validate(raw: unknown) {
    const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
    const text = String(obj.text || '').trim()
    if (text.length < 2) {
      return {
        ok: false,
        message: '数字人口播文案过短（至少 2 个字）',
        suggestion: '请传入完整的口播文案 text。',
      }
    }
    if (text.length > 3000) {
      return {
        ok: false,
        message: `口播文案过长（${text.length} 字），单条数字人上限 3000 字`,
        suggestion: '请分段生成后再拼接剪辑。',
      }
    }

    const pollRaw = Number(obj.pollTimeoutSec ?? obj.poll_timeout_sec ?? 240)
    const pollTimeoutSec = Number.isFinite(pollRaw) ? Math.max(30, Math.min(600, pollRaw)) : 240
    const outPath = obj.outPath || obj.out_path ? expandUserPath(obj.outPath || obj.out_path) : undefined

    return {
      ok: true,
      value: {
        text,
        avatarId: obj.avatarId || obj.selected_avatar_model_id
          ? String(obj.avatarId || obj.selected_avatar_model_id).trim()
          : undefined,
        avatarLocalId: obj.avatarLocalId || obj.selected_avatar_local_id
          ? String(obj.avatarLocalId || obj.selected_avatar_local_id).trim()
          : undefined,
        voiceId: obj.voiceId || obj.selected_voice_id
          ? String(obj.voiceId || obj.selected_voice_id).trim()
          : undefined,
        voiceLocalId: obj.voiceLocalId || obj.selected_voice_local_id
          ? String(obj.voiceLocalId || obj.selected_voice_local_id).trim()
          : undefined,
        modelCode: String(obj.modelCode || obj.model_code || 'VPro').trim() || 'VPro',
        title: obj.title ? String(obj.title).trim() : undefined,
        language: String(obj.language || 'zh').trim() || 'zh',
        speed: obj.speed !== undefined ? Number(obj.speed) : undefined,
        pitch: obj.pitch !== undefined ? Number(obj.pitch) : undefined,
        volume: obj.volume !== undefined ? Number(obj.volume) : undefined,
        wait: Boolean(obj.wait),
        pollTimeoutSec,
        downloadLocal: Boolean(obj.downloadLocal),
        outPath,
      },
    }
  },

  async execute(input, ctx) {
    const req = ctx.runtime.digitalHumanRequest
    if (!req) {
      throw new ToolExecutionError('GATEWAY_UNAVAILABLE', '云端数字人网关客户端未初始化', {
        suggestion: '请在小葱设置中配置 XiaocongAPI 网关与令牌。',
      })
    }

    const body: Record<string, unknown> = {
      model: 'xdh-avatar-video',
      text: input.text,
      model_code: input.modelCode,
      language: input.language,
      ...(input.avatarId ? { selected_avatar_model_id: input.avatarId } : {}),
      ...(input.avatarLocalId ? { selected_avatar_local_id: input.avatarLocalId } : {}),
      ...(input.voiceId ? { selected_voice_id: input.voiceId } : {}),
      ...(input.voiceLocalId ? { selected_voice_local_id: input.voiceLocalId } : {}),
      ...(input.title ? { title: input.title } : {}),
      ...(input.speed !== undefined ? { speed: input.speed } : {}),
      ...(input.pitch !== undefined ? { pitch: input.pitch } : {}),
      ...(input.volume !== undefined ? { volume: input.volume } : {}),
    }

    const created = await req('POST', '/v1/tasks/xiaocong-digital-human', body, 30_000)
    const taskId = extractTaskField(created, ['task_id', 'taskId', 'id'])
    if (!taskId) {
      throw new ToolExecutionError(
        'AVATAR_SUBMIT_FAILED',
        String(created?.error || created?.message || '数字人任务提交失败，未返回 taskId'),
        { retryable: false, suggestion: '请检查数字人渠道定价、形象/音色 ID 与账户余额。' },
      )
    }

    if (!input.wait) {
      return {
        data: {
          taskId,
          status: 'submitted',
          modelCode: input.modelCode,
          textLength: input.text.length,
        },
      }
    }

    const deadline = Date.now() + input.pollTimeoutSec * 1000
    let videoUrl = extractTaskField(created, ['video_url', 'videoUrl', 'output_url', 'url'])
    while (!videoUrl && Date.now() < deadline) {
      await sleep(3000)
      const polled = await req('GET', `/v1/tasks/${encodeURIComponent(taskId)}`, undefined, 15_000)
      const status = String(polled?.status || polled?.data?.status || '').toLowerCase()
      videoUrl = extractTaskField(polled, ['video_url', 'videoUrl', 'output_url', 'url'])
      if (videoUrl) break
      if (['failed', 'error', 'failure', 'cancelled', 'canceled'].includes(status)) {
        throw new ToolExecutionError(
          'AVATAR_TASK_FAILED',
          `数字人视频生成失败：${String(polled?.error || polled?.message || status)}`,
          { retryable: false },
        )
      }
    }

    if (!videoUrl) {
      throw new ToolExecutionError(
        'AVATAR_TIMEOUT',
        `数字人任务 ${taskId} 等待超时（>${input.pollTimeoutSec}s），任务仍在云端队列中`,
        { retryable: false, suggestion: '稍后可在工作台成片库查看结果。' },
      )
    }

    let localPath: string | undefined
    if (input.downloadLocal) {
      const target = input.outPath || makeToolboxOutputPath('avatar', 'mp4')
      ensureParentDir(target)
      const res = await fetch(videoUrl, { signal: AbortSignal.timeout(90_000) })
      if (!res.ok) {
        throw new ToolExecutionError('AVATAR_DOWNLOAD_FAILED', `数字人成片下载失败（HTTP ${res.status}）`, {
          retryable: true,
        })
      }
      writeFileSync(target, Buffer.from(await res.arrayBuffer()))
      localPath = target
    }

    return {
      data: {
        taskId,
        status: 'completed',
        videoUrl,
        ...(localPath ? { localPath } : {}),
        modelCode: input.modelCode,
        textLength: input.text.length,
      },
      artifacts: localPath
        ? [{ kind: 'video', path: localPath, url: videoUrl, label: '数字人口播成片' }]
        : [{ kind: 'video', url: videoUrl, label: '数字人口播成片（云端）', skipVerify: true }],
    }
  },
}
