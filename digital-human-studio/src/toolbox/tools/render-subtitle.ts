import { existsSync } from 'node:fs'
import { basename, dirname, extname, join } from 'node:path'
import { ToolExecutionError } from '../registry.js'
import type { ToolDefinition } from '../types.js'
import { expandUserPath, validateReadableFile } from '../utils.js'

export type RenderSubtitleAction = 'list_styles' | 'apply'

export interface SubtitleTimeRange {
  start: number
  end: number
}

export interface RenderSubtitleInput {
  action: RenderSubtitleAction
  videoPath?: string
  style: string
  outputPath?: string
  excludeRanges?: SubtitleTimeRange[]
  maxChars: number
  language: string
  model: string
  avoidFace: boolean
  keywords?: string[]
  segments?: Array<{ start: number; end: number; text: string; keyword?: string }>
  waitSec: number
}

export interface RenderSubtitleOutput {
  action: RenderSubtitleAction
  styles?: unknown
  ruleNote?: string
  taskId?: string
  status?: string
  outputPath?: string
  subtitles?: unknown
  raw?: unknown
}

function defaultOutputPath(videoPath: string, style: string): string {
  const dir = dirname(videoPath)
  const ext = extname(videoPath) || '.mp4'
  const stem = basename(videoPath, ext)
  const safeStyle = style.replace(/[^a-zA-Z0-9_-]/g, '') || 'sub'
  return join(dir, `${stem}_sub_${safeStyle}.mp4`)
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export const renderSubtitleTool: ToolDefinition<RenderSubtitleInput, RenderSubtitleOutput> = {
  toolId: 'render.subtitle',
  name: '复用内置字幕模板一键对齐与烧录（支持跳过动画段）',
  category: 'render',
  version: '1.0.0',
  description:
    '直接复用小葱内置字幕样式库（xcy_style.py 的 trendy_gold / trendy_red / trendy_bilingual_red / trendy_cyan / douyin_bottom / bar_bottom / keyword / karaoke 等）与本地 faster-whisper 自动词级对齐、智能断句和包内商业字体（含思源粗宋/黑体/兰亭黑）。支持传入 excludeRanges 跳过动画片段——动画本身用于展示文字，无论纯动画还是数字人+动画混剪中的动画段都严禁叠加字幕。禁止手写 .ass 或扫系统字体。',
  requires: ['engine'],
  optionalRequires: ['asr', 'ffmpeg'],
  timeoutMs: 300_000,
  maxRetries: 1,
  retryDelayMs: 1000,
  fallbackStrategy: '本地剪辑引擎未启动时自动拉起重试；如缺失本地 ASR 模型则返回明确修复指引。',
  inputSchema: {
    action: {
      type: 'string',
      required: true,
      description: '执行动作：list_styles（查看现有内置字幕模板列表）| apply（自动 ASR 对齐断句并套模板烧录字幕）',
    },
    videoPath: {
      type: 'string',
      description: 'action=apply 时必填：待加字幕的本地视频绝对路径',
    },
    style: {
      type: 'string',
      description: '内置字幕模板 ID，默认 trendy_gold（可选：trendy_gold / trendy_red / trendy_bilingual_red / trendy_cyan / douyin_bottom / bar_bottom / keyword / karaoke）',
      default: 'trendy_gold',
    },
    excludeRanges: {
      type: 'array',
      description: '可选（数字人+动画混剪必传）：需要跳过不加字幕的时间段数组 [{ start, end }]（单位：秒），用于确保所有动画画面均不叠加字幕',
    },
    outputPath: {
      type: 'string',
      description: '可选：输出视频路径，省略时自动输出到同目录 *_sub_<style>.mp4',
    },
    maxChars: {
      type: 'number',
      description: '单行最大字数（智能断句上限），默认 14',
      default: 14,
    },
    language: {
      type: 'string',
      description: 'ASR 转写语言，默认 zh',
      default: 'zh',
    },
    model: {
      type: 'string',
      description: 'Whisper 模型规格，默认 small',
      default: 'small',
    },
    avoidFace: {
      type: 'boolean',
      description: '是否自动避开人物头部/人脸区域，默认 true',
      default: true,
    },
    keywords: {
      type: 'array',
      description: '可选：补充需要重点高亮的行业词/关键词列表',
    },
    segments: {
      type: 'array',
      description: '可选：若已自行拿到精准时间轴 [{ start, end, text, keyword? }] 可直接传入，否则自动跑本地 ASR 词级对齐',
    },
    waitSec: {
      type: 'number',
      description: '等待渲染完成的最长秒数，默认 180（传 0 表示异步立即返回 taskId）',
      default: 180,
    },
  },

  validate(raw: unknown) {
    const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
    const action = String(obj.action || 'list_styles').trim() as RenderSubtitleAction
    if (action !== 'list_styles' && action !== 'apply') {
      return {
        ok: false,
        message: `不支持的 action：${action}`,
        suggestion: 'action 必须为 list_styles 或 apply。',
      }
    }

    if (action === 'list_styles') {
      return {
        ok: true,
        value: {
          action,
          style: 'trendy_gold',
          maxChars: 14,
          language: 'zh',
          model: 'small',
          avoidFace: true,
          waitSec: 180,
        },
      }
    }

    const rawVideo = String(obj.videoPath || obj.video_path || obj.path || '').trim()
    const videoPath = expandUserPath(rawVideo)
    const checked = validateReadableFile(videoPath, '待加字幕视频')
    if (!checked.ok) return checked

    const style = String(obj.style || 'trendy_gold').trim() || 'trendy_gold'
    const rawOut = String(obj.outputPath || obj.output_path || '').trim()
    const outputPath = rawOut ? expandUserPath(rawOut) : defaultOutputPath(videoPath, style)

    const rawExcludes = obj.excludeRanges ?? obj.exclude_ranges
    const excludeRanges: SubtitleTimeRange[] = []
    if (Array.isArray(rawExcludes)) {
      for (const item of rawExcludes) {
        if (item && typeof item === 'object' && !Array.isArray(item)) {
          const s = Number((item as any).start)
          const e = Number((item as any).end)
          if (Number.isFinite(s) && Number.isFinite(e) && e > s) {
            excludeRanges.push({ start: s, end: e })
          }
        } else if (Array.isArray(item) && item.length >= 2) {
          const s = Number(item[0])
          const e = Number(item[1])
          if (Number.isFinite(s) && Number.isFinite(e) && e > s) {
            excludeRanges.push({ start: s, end: e })
          }
        }
      }
    }

    const keywords = Array.isArray(obj.keywords)
      ? obj.keywords.map((k) => String(k || '').trim()).filter(Boolean)
      : undefined

    const segments = Array.isArray(obj.segments)
      ? obj.segments
          .filter((s) => s && typeof s === 'object' && String((s as any).text || '').trim())
          .map((s: any) => ({
            start: Number(s.start || 0),
            end: Number(s.end || 0),
            text: String(s.text || '').trim(),
            ...(s.keyword ? { keyword: String(s.keyword).trim() } : {}),
          }))
      : undefined

    return {
      ok: true,
      value: {
        action,
        videoPath,
        style,
        outputPath,
        ...(excludeRanges.length > 0 ? { excludeRanges } : {}),
        maxChars: Math.max(6, Math.min(28, Number(obj.maxChars ?? obj.max_chars ?? 14) || 14)),
        language: String(obj.language || 'zh').trim() || 'zh',
        model: String(obj.model || 'small').trim() || 'small',
        avoidFace: obj.avoidFace === undefined && obj.avoid_face === undefined ? true : Boolean(obj.avoidFace ?? obj.avoid_face),
        ...(keywords && keywords.length > 0 ? { keywords } : {}),
        ...(segments && segments.length > 0 ? { segments } : {}),
        waitSec: Math.max(0, Math.min(300, Number(obj.waitSec ?? obj.wait_sec ?? 180))),
      },
    }
  },

  async execute(input, ctx) {
    const vcFetch = ctx.runtime.vcFetch
    if (!vcFetch) {
      throw new ToolExecutionError('ENGINE_UNAVAILABLE', '本地剪辑引擎客户端未初始化', {
        suggestion: '请重启小葱桌面端或在「环境巡检」中检查本地剪辑引擎。',
      })
    }

    if (input.action === 'list_styles') {
      const r = await vcFetch('/xcy/subtitle_styles', undefined, 'GET')
      if (!r.ok || r.data?.success === false) {
        throw new ToolExecutionError(
          'SUBTITLE_STYLES_FAILED',
          String(r.data?.error || r.error || `获取字幕样式失败（HTTP ${r.status}）`),
        )
      }
      return {
        data: {
          action: 'list_styles',
          styles: r.data?.styles || [],
          ruleNote:
            '动画画面本身就是为展示文字而生的：纯动画视频全程不加字幕；数字人+动画混剪中，所有动画片段一律不加字幕，仅对数字人口播片段调用 render.subtitle(action="apply") 并传入 excludeRanges 跳过动画时间段。严禁手写 .ass 或扫系统字体。',
          raw: r.data,
        },
      }
    }

    const subtitlesCfg: Record<string, unknown> = {
      mode: input.segments && input.segments.length > 0 ? 'inline' : 'auto',
      source: 'clips[0]',
      style: input.style,
      max_chars: input.maxChars,
      language: input.language,
      model: input.model,
      avoid_face: input.avoidFace,
    }
    if (input.segments && input.segments.length > 0) {
      subtitlesCfg.segments = input.segments
    }
    if (input.excludeRanges && input.excludeRanges.length > 0) {
      subtitlesCfg.exclude_ranges = input.excludeRanges
    }
    if (input.keywords && input.keywords.length > 0) {
      subtitlesCfg.highlight = {
        mode: 'keyword',
        lexicon: input.keywords,
      }
    }

    const recipe = {
      clips: [{ source: input.videoPath! }],
      subtitles: subtitlesCfg,
    }

    const submitResp = await vcFetch('/xcy/render', {
      recipe,
      out: input.outputPath,
      preset: 'final',
    })
    if (!submitResp.ok || submitResp.data?.success === false) {
      throw new ToolExecutionError(
        'SUBTITLE_RENDER_SUBMIT_FAILED',
        String(submitResp.data?.error || submitResp.error || `字幕烧录提交失败（HTTP ${submitResp.status}）`),
        {
          retryable: submitResp.status === 0,
          suggestion: '请确认视频包含清晰人声轨，并在「环境巡检」中确认本地剪辑引擎与 ASR 模型就绪。',
        },
      )
    }

    const taskId = String(submitResp.data?.task_id || submitResp.data?.id || '').trim()
    if (!taskId || input.waitSec <= 0) {
      return {
        data: {
          action: 'apply',
          taskId: taskId || undefined,
          status: String(submitResp.data?.status || 'running'),
          outputPath: input.outputPath,
          raw: submitResp.data,
        },
      }
    }

    const deadline = Date.now() + input.waitSec * 1000
    let lastData: any = submitResp.data
    while (Date.now() < deadline) {
      await sleep(1500)
      const poll = await vcFetch(`/xcy/render/${encodeURIComponent(taskId)}`, undefined, 'GET')
      if (!poll.ok) continue
      lastData = poll.data || {}
      const st = String(lastData.status || '').toLowerCase()
      if (st === 'done' || st === 'completed' || st === 'success') {
        const finalOut = String(lastData.result?.out || lastData.out || input.outputPath || '').trim()
        return {
          data: {
            action: 'apply',
            taskId,
            status: 'done',
            outputPath: finalOut,
            subtitles: lastData.result?.subtitles,
            raw: lastData,
          },
          artifacts:
            finalOut && existsSync(finalOut)
              ? [{ kind: 'video', path: finalOut, label: `已加字幕成片（${input.style}）` }]
              : undefined,
        }
      }
      if (st === 'error' || st === 'failed' || st === 'cancelled') {
        throw new ToolExecutionError(
          'SUBTITLE_RENDER_FAILED',
          String(lastData.error || '字幕烧录渲染失败'),
          { suggestion: '请检查视频人声轨与本地 ASR/FFmpeg 环境。' },
        )
      }
    }

    return {
      data: {
        action: 'apply',
        taskId,
        status: 'running',
        outputPath: input.outputPath,
        raw: lastData,
      },
    }
  },
}
