import { existsSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { ToolExecutionError } from '../registry.js'
import type { ToolDefinition } from '../types.js'

export interface VideoTranscribeInput {
  path: string
  language: string
  model: string
  words: boolean
  maxChars: number
  srtOut?: string
  force: boolean
}

export interface TranscriptSegment {
  start: number
  end: number
  text: string
  words?: Array<{ start: number; end: number; word: string }>
}

export interface VideoTranscribeOutput {
  path: string
  language: string
  model: string
  text: string
  segments: TranscriptSegment[]
  segmentCount: number
  durationSec: number
  srtPath?: string
  cached?: boolean
}

function expandUserPath(raw: string): string {
  const s = String(raw || '').trim()
  if (!s) return ''
  if (s === '~') return homedir()
  if (s.startsWith('~/')) return join(homedir(), s.slice(2))
  return s
}

export const videoTranscribeTool: ToolDefinition<VideoTranscribeInput, VideoTranscribeOutput> = {
  toolId: 'video.transcribe',
  name: '本地视频/音频口播转文案',
  category: 'video',
  version: '1.0.0',
  description:
    '使用本机 faster-whisper 引擎离线提取视频或音频中的口播逐字稿与时间戳句子（不上传云端），可选导出 .srt 字幕文件。',
  requires: ['engine'],
  optionalRequires: ['asr', 'ffprobe'],
  timeoutMs: 180_000,
  maxRetries: 1,
  retryDelayMs: 1200,
  fallbackStrategy: '本机引擎或 ASR 模型不可用时返回明确错误码与「环境巡检」修复建议，由上层工具决定是否跳过文案层。',
  inputSchema: {
    path: {
      type: 'string',
      required: true,
      description: '本地视频或音频文件的绝对路径（支持 ~ 开头）',
    },
    language: {
      type: 'string',
      description: '识别语言代码，默认 zh',
      default: 'zh',
    },
    model: {
      type: 'string',
      description: 'Whisper 模型规格，默认 small',
      default: 'small',
    },
    words: {
      type: 'boolean',
      description: '是否返回词级时间戳（逐字字幕/卡点用），默认 false',
      default: false,
    },
    maxChars: {
      type: 'number',
      description: '单句字幕最大字数，默认 14',
      default: 14,
    },
    srtOut: {
      type: 'string',
      description: '可选：顺便导出 .srt 字幕文件路径',
    },
    force: {
      type: 'boolean',
      description: '是否忽略缓存强制重新转写，默认 false',
      default: false,
    },
  },

  validate(raw: unknown) {
    const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
    const rawPath = String(obj.path || obj.filePath || '').trim()
    const resolved = expandUserPath(rawPath)
    if (!resolved) {
      return {
        ok: false,
        message: '请提供本地视频或音频文件路径（path）',
        suggestion: '传入本地已存在的 .mp4 / .mov / .mp3 / .wav 绝对路径。',
      }
    }
    if (!existsSync(resolved)) {
      return {
        ok: false,
        message: `找不到指定的音视频文件：${resolved}`,
        suggestion: '请确认文件路径正确且文件未被移动或删除。',
      }
    }
    try {
      const st = statSync(resolved)
      if (!st.isFile() || st.size <= 0) {
        return {
          ok: false,
          message: `文件为空或不是普通文件：${resolved}`,
          suggestion: '请重新上传或导出有效的音视频文件。',
        }
      }
    } catch {
      return {
        ok: false,
        message: `无法读取文件信息：${resolved}`,
      }
    }

    const srtOut = obj.srtOut || obj.srt_out ? expandUserPath(String(obj.srtOut || obj.srt_out)) : undefined
    return {
      ok: true,
      value: {
        path: resolved,
        language: String(obj.language || 'zh').trim() || 'zh',
        model: String(obj.model || 'small').trim() || 'small',
        words: Boolean(obj.words),
        maxChars: Math.max(4, Math.min(60, Number(obj.maxChars ?? obj.max_chars ?? 14) || 14)),
        srtOut,
        force: Boolean(obj.force),
      },
    }
  },

  async execute(input, ctx) {
    const vcFetch = ctx.runtime.vcFetch
    if (!vcFetch) {
      throw new ToolExecutionError(
        'ENGINE_UNAVAILABLE',
        '本地剪辑引擎客户端未初始化，无法执行语音转写',
        { suggestion: '请重启小葱桌面端后重试，或在剪辑台「环境巡检」中检查本地引擎。' },
      )
    }

    const body: Record<string, unknown> = {
      path: input.path,
      language: input.language,
      model: input.model,
      words: input.words,
      max_chars: input.maxChars,
      force: input.force,
    }
    if (input.srtOut) body.srt_out = input.srtOut

    const resp = await vcFetch('/xcy/transcribe', body)
    if (!resp.ok || resp.data?.success === false) {
      const errMsg = String(resp.data?.error || resp.error || `HTTP ${resp.status}`)
      const isAsrMissing = /whisper|faster.?whisper|model|asr|huggingface|未安装/i.test(errMsg)
      const isEngineDown = /ECONNREFUSED|unreachable|启动|engine|connect/i.test(errMsg) || resp.status === 0
      throw new ToolExecutionError(
        isAsrMissing ? 'ASR_MODEL_MISSING' : isEngineDown ? 'ENGINE_UNAVAILABLE' : 'TRANSCRIBE_FAILED',
        `语音转写失败：${errMsg}`,
        {
          retryable: isEngineDown,
          suggestion: isAsrMissing
            ? '请打开「剪辑台 → 环境巡检」点击安装本地语音转字幕（ASR）模型。'
            : '请确认视频包含清晰人声轨道，并在「剪辑台 → 环境巡检」检查本地剪辑引擎状态。',
        },
      )
    }

    const raw = resp.data || {}
    const rawSegments = Array.isArray(raw.segments) ? raw.segments : []
    const segments: TranscriptSegment[] = rawSegments.map((seg: any) => ({
      start: Number(seg?.start ?? 0),
      end: Number(seg?.end ?? 0),
      text: String(seg?.text ?? '').trim(),
      ...(Array.isArray(seg?.words) ? { words: seg.words } : {}),
    }))

    const fullText = String(
      raw.text || segments.map((s) => s.text).filter(Boolean).join(' '),
    ).trim()
    const durationSec = Number(
      raw.duration || (segments.length > 0 ? segments[segments.length - 1].end : 0),
    )

    const srtPath =
      typeof raw.srt_path === 'string' && raw.srt_path
        ? raw.srt_path
        : input.srtOut && existsSync(input.srtOut)
          ? input.srtOut
          : undefined

    return {
      data: {
        path: input.path,
        language: String(raw.language || input.language),
        model: String(raw.model || input.model),
        text: fullText,
        segments,
        segmentCount: segments.length,
        durationSec: Math.round(durationSec * 10) / 10,
        ...(srtPath ? { srtPath } : {}),
        ...(typeof raw.cached === 'boolean' ? { cached: raw.cached } : {}),
      },
      artifacts: srtPath
        ? [{ kind: 'subtitle', path: srtPath, label: '导出 SRT 字幕' }]
        : undefined,
    }
  },
}
