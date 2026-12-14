import { existsSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, join } from 'node:path'
import {
  analyzeReferenceVideo,
  probeMediaInfo,
  type ReferenceVideoAnalysis,
} from '../../quick-build-engine.js'
import type { ToolDefinition } from '../types.js'
import type { VideoTranscribeOutput } from './video-transcribe.js'

export interface VideoAnalyzeInput {
  filePath: string
  fileName?: string
  includeTranscript: boolean
  language: string
  maxChars?: number
}

export interface VideoAnalyzeOutput extends ReferenceVideoAnalysis {
  transcript?: ReferenceVideoAnalysis['transcript']
  transcriptStatus?: 'ok' | 'skipped' | 'degraded'
  transcriptNote?: string
}

function expandUserPath(raw: string): string {
  const s = String(raw || '').trim()
  if (!s) return ''
  if (s === '~') return homedir()
  if (s.startsWith('~/')) return join(homedir(), s.slice(2))
  return s
}

export const videoAnalyzeTool: ToolDefinition<VideoAnalyzeInput, VideoAnalyzeOutput> = {
  toolId: 'video.analyze',
  name: '爆款/参考视频全维拆解',
  category: 'video',
  version: '1.0.0',
  description:
    '对本地视频执行 FFprobe 规格探测、FFmpeg 切镜节奏分析、关键帧主色板提取与复刻参数映射；可选联动 video.transcribe 提取口播文案（语音不可用时自动降级为画面/节奏/配色拆解）。',
  requires: ['ffprobe'],
  optionalRequires: ['ffmpeg', 'engine', 'asr'],
  timeoutMs: 120_000,
  maxRetries: 1,
  retryDelayMs: 600,
  fallbackStrategy:
    '1) 若完整抽帧/切镜分析异常，自动降级为 FFprobe 基础规格探测 + 标准快节奏复刻蓝图；2) 若开启口播转写但引擎/ASR 不可用，自动降级保留画面与节奏拆解结果。',
  inputSchema: {
    filePath: {
      type: 'string',
      required: true,
      description: '本地视频文件绝对路径（兼容别名 path，支持 ~ 开头）',
    },
    fileName: {
      type: 'string',
      description: '可选：展示用原始文件名',
    },
    includeTranscript: {
      type: 'boolean',
      description: '是否顺带调用 video.transcribe 提取口播逐字稿，默认 false（快速拆解）',
      default: false,
    },
    language: {
      type: 'string',
      description: '口播转写语言代码（仅 includeTranscript=true 时生效），默认 zh',
      default: 'zh',
    },
  },

  validate(raw: unknown) {
    const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
    const rawPath = String(obj.filePath || obj.path || '').trim()
    const resolved = expandUserPath(rawPath)
    if (!resolved) {
      return {
        ok: false,
        message: '请提供要拆解的本地视频路径（filePath）',
        suggestion: '请上传本地 MP4/MOV 视频或传入已存在的本地路径。',
      }
    }
    if (!existsSync(resolved)) {
      return {
        ok: false,
        message: `找不到要拆解的视频文件：${resolved}`,
        suggestion: '请确认视频路径正确或重新上传。',
      }
    }
    try {
      const st = statSync(resolved)
      if (!st.isFile() || st.size <= 0) {
        return {
          ok: false,
          message: `视频文件为空或不可读：${resolved}`,
          suggestion: '请检查视频文件是否完整。',
        }
      }
    } catch {
      return {
        ok: false,
        message: `无法访问视频文件：${resolved}`,
      }
    }

    return {
      ok: true,
      value: {
        filePath: resolved,
        fileName: String(obj.fileName || '').trim() || basename(resolved),
        includeTranscript: Boolean(obj.includeTranscript),
        language: String(obj.language || 'zh').trim() || 'zh',
        ...(obj.maxChars ? { maxChars: Math.max(4, Math.min(60, Number(obj.maxChars) || 14)) } : {}),
      },
    }
  },

  async execute(input, ctx) {
    const base = await analyzeReferenceVideo(input.filePath, input.fileName)
    const out: VideoAnalyzeOutput = {
      ...base,
      transcriptStatus: input.includeTranscript ? 'ok' : 'skipped',
    }

    let fallbackUsed = false
    let fallbackReason: string | undefined

    if (input.includeTranscript) {
      const tr = await ctx.invoke<Record<string, unknown>, VideoTranscribeOutput>(
        'video.transcribe',
        {
          path: input.filePath,
          language: input.language,
          ...(input.maxChars ? { maxChars: input.maxChars } : {}),
        },
      )
      if (tr.ok && tr.data) {
        out.transcript = {
          text: tr.data.text,
          segmentCount: tr.data.segmentCount,
          segments: tr.data.segments,
          language: tr.data.language,
        }
        out.transcriptStatus = 'ok'
        out.transcriptNote = tr.data.text
          ? `已离线提取 ${tr.data.segmentCount} 句口播文案`
          : '未检测到明显人声口播'
      } else {
        out.transcriptStatus = 'degraded'
        out.transcriptNote = tr.error?.message || '语音转写暂不可用'
        fallbackUsed = true
        fallbackReason = `口播转写未就绪（${tr.error?.code || 'UNAVAILABLE'}），已自动降级保留画面、切镜节奏与主色板拆解`
      }
    }

    return {
      data: out,
      artifacts: [
        {
          kind: 'video',
          path: input.filePath,
          label: input.fileName || basename(input.filePath),
        },
      ],
      fallbackUsed,
      fallbackReason,
    }
  },

  async fallback(input, primaryError) {
    // 兜底：若完整 FFmpeg 抽帧/场景检测失败，尝试仅用 FFprobe 探测基础规格，保证下游不崩
    const probe = await probeMediaInfo(input.filePath).catch(() => null)
    const durationSec = Math.round(((probe?.durationSec || 30) * 10)) / 10
    const width = probe?.width || 1080
    const height = probe?.height || 1920
    const fps = probe?.fps || 30
    const orientation = width >= height ? '横屏' : '竖屏'

    const data: VideoAnalyzeOutput = {
      filePath: input.filePath,
      fileName: input.fileName || basename(input.filePath),
      durationSec,
      width,
      height,
      fps,
      hasAudio: probe?.hasAudio ?? true,
      cutCount: 0,
      avgShotSec: 3.5,
      pacingStyle: 'medium_rhythm',
      pacingLabel: '标准节奏（兜底估算）',
      recommendedTemplateId: 'T2',
      recommendedTemplateName: '要点节奏复刻版',
      isDark: true,
      bgHex: '#10131a',
      surfaceHex: '#1b202c',
      textHex: '#f5f7fa',
      accentHex: '#f59e0b',
      analysisSteps: [
        {
          step: '1. 读取基础规格（兜底模式）',
          result: probe
            ? `${width}×${height}（${orientation}）· ${durationSec} 秒 · ${fps} fps`
            : '视频编码较特殊，已使用默认 1080×1920 / 30 秒规格兜底',
        },
        {
          step: '2. 切镜节奏估算',
          result: '完整切镜检测受限，已降级为标准 3.5 秒/镜节奏',
        },
        {
          step: '3. 视觉配色提取',
          result: '关键帧采样受限，已切换为深色高对比兜底色板（#10131a / #f59e0b）',
        },
        {
          step: '4. 生成复刻蓝图',
          result: '已按兜底规格匹配「要点节奏复刻版（T2）」，可直接进入下一步生成',
        },
      ],
      cloneBlueprint: {
        scriptAction: `前 3 秒按爆款钩子直接抛痛点，目标总时长控制在 ${Math.max(15, Math.min(60, Math.round(durationSec)))} 秒左右`,
        visualAction: '采用深色高对比兜底色板（#10131a 背景 + #f59e0b 高亮）保证大字清晰易读',
        renderAction: '套用要点节奏复刻版（T2），每 3.5 秒左右切换一个信息要点卡片',
        nextAction: '点击「下一步」填写你的业务主题，系统会自动按此复刻蓝图生成脚本与成片',
      },
      summary: `已通过兜底模式解析参考视频「${input.fileName || basename(input.filePath)}」（${orientation} ${width}×${height}，约 ${durationSec} 秒），将采用标准节奏与要点节奏复刻版（T2）继续复刻。`,
      transcriptStatus: input.includeTranscript ? 'degraded' : 'skipped',
      transcriptNote: input.includeTranscript ? '主拆解已降级，本次跳过口播转写' : undefined,
    }

    return {
      data,
      artifacts: [
        {
          kind: 'video',
          path: input.filePath,
          label: input.fileName || basename(input.filePath),
        },
      ],
      fallbackUsed: true,
      fallbackReason: `完整视频拆解异常（${primaryError.message}），已自动降级为基础规格兜底模式`,
    }
  },
}
