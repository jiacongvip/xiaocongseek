import {
  getCodeAnimStyle,
  listCodeAnimStyles,
  renderCodeAnimHtml,
} from '../../code-anim.js'
import { ToolExecutionError } from '../registry.js'
import type { ToolDefinition } from '../types.js'
import { ensureParentDir, expandUserPath, makeToolboxOutputPath } from '../utils.js'

export type RenderCodeAnimAction = 'list' | 'get' | 'render'

export interface RenderCodeAnimInput {
  action: RenderCodeAnimAction
  query?: string
  series?: string
  limit?: number
  styleId?: string
  orientation?: 'vertical' | 'horizontal' | 'auto'
  html?: string
  htmlPath?: string
  outputPath?: string
  width?: number
  height?: number
  fps?: number
  duration?: number
  transparent?: boolean
}

export interface RenderCodeAnimOutput {
  action: RenderCodeAnimAction
  total?: number
  items?: unknown[]
  style?: unknown
  outputPath?: string
  width?: number
  height?: number
  fps?: number
  duration?: number
  frames?: number
  mode?: string
}

export const renderCodeAnimTool: ToolDefinition<RenderCodeAnimInput, RenderCodeAnimOutput> = {
  toolId: 'render.code_anim',
  name: '342 套代码动画风格库检索与录帧渲染',
  category: 'render',
  version: '1.0.0',
  description:
    '统一管理内置 342 套 HTML Canvas/SVG 代码动画风格库：支持检索风格列表（list）、读取指定风格提示词与安全边距规范（get，如 L42/K39），以及将 HTML 动画直接录帧渲染为 MP4/WebM（render）并校验产物完整性。',
  requires: [],
  optionalRequires: ['ffmpeg'],
  timeoutMs: 180_000,
  maxRetries: 0,
  fallbackStrategy: 'list 与 get 零外部依赖离线瞬时返回；render 失败时返回明确浏览器/FFmpeg 缺失提示。',
  inputSchema: {
    action: {
      type: 'string',
      required: true,
      description: '执行动作：list（检索风格库）| get（读取单个风格规范）| render（渲染 HTML 为视频）',
    },
    query: {
      type: 'string',
      description: 'action=list 时的关键词搜索（如「水彩」「科技」「极简」）',
    },
    series: {
      type: 'string',
      description: 'action=list 时的系列筛选（如 K / L / B / H）',
    },
    limit: {
      type: 'number',
      description: 'action=list 最多返回条数，默认 20',
      default: 20,
    },
    styleId: {
      type: 'string',
      description: 'action=get 时必填：风格编号或名称（如 K39 / L42 / B6）',
    },
    orientation: {
      type: 'string',
      description: 'action=get 时的画幅方向：vertical | horizontal | auto',
      default: 'auto',
    },
    html: {
      type: 'string',
      description: 'action=render 时的 HTML 动画源码（与 htmlPath 二选一）',
    },
    htmlPath: {
      type: 'string',
      description: 'action=render 时的本地 HTML 文件路径（与 html 二选一）',
    },
    outputPath: {
      type: 'string',
      description: 'action=render 时的输出视频路径（留空自动生成）',
    },
    width: { type: 'number', description: '渲染宽度，默认 1080', default: 1080 },
    height: { type: 'number', description: '渲染高度，默认 1920', default: 1920 },
    fps: { type: 'number', description: '帧率，默认 30', default: 30 },
    duration: { type: 'number', description: '时长（秒），默认 5', default: 5 },
    transparent: { type: 'boolean', description: '是否输出透明背景 WebM，默认 false', default: false },
  },

  validate(raw: unknown) {
    const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
    const action = String(obj.action || 'list').trim() as RenderCodeAnimAction
    if (!['list', 'get', 'render'].includes(action)) {
      return {
        ok: false,
        message: `不支持的 action：${action}`,
        suggestion: 'action 必须为 list、get 或 render。',
      }
    }

    if (action === 'get') {
      const styleId = String(obj.styleId || obj.id || obj.style || obj.name || '').trim()
      if (!styleId) {
        return {
          ok: false,
          message: 'action=get 时必须传入 styleId（如 K39 或 L42）',
        }
      }
      const rawOri = String(obj.orientation || 'auto').trim()
      const orientation: 'vertical' | 'horizontal' | 'auto' =
        rawOri === 'vertical' || rawOri === 'horizontal' ? rawOri : 'auto'
      return { ok: true, value: { action, styleId, orientation } }
    }

    if (action === 'render') {
      const html = typeof obj.html === 'string' && obj.html.trim() ? obj.html : undefined
      const htmlPath = obj.htmlPath || obj.html_path ? expandUserPath(obj.htmlPath || obj.html_path) : undefined
      if (!html && !htmlPath) {
        return {
          ok: false,
          message: 'action=render 时必须提供 html 源码或 htmlPath 本地文件路径',
        }
      }
      const transparent = Boolean(obj.transparent)
      const outputPath = obj.outputPath || obj.output_path
        ? expandUserPath(obj.outputPath || obj.output_path)
        : makeToolboxOutputPath('code-anim', transparent ? 'webm' : 'mp4')
      return {
        ok: true,
        value: {
          action,
          html,
          htmlPath,
          outputPath,
          width: Number(obj.width) || 1080,
          height: Number(obj.height) || 1920,
          fps: Number(obj.fps) || 30,
          duration: Number(obj.duration) || 5,
          transparent,
        },
      }
    }

    return {
      ok: true,
      value: {
        action: 'list',
        query: obj.query ? String(obj.query).trim() : undefined,
        series: obj.series ? String(obj.series).trim() : undefined,
        limit: Math.max(1, Math.min(100, Number(obj.limit) || 20)),
      },
    }
  },

  async execute(input) {
    if (input.action === 'list') {
      const res = listCodeAnimStyles({
        query: input.query,
        series: input.series,
        limit: input.limit,
      })
      return {
        data: {
          action: 'list',
          total: res.total,
          items: res.items,
        },
      }
    }

    if (input.action === 'get') {
      const res = getCodeAnimStyle(input.styleId!, input.orientation || 'auto')
      if (!res || (res as any).success === false) {
        throw new ToolExecutionError(
          'STYLE_NOT_FOUND',
          String((res as any)?.error || `未找到代码动画风格：${input.styleId}`),
          { suggestion: '请先调用 render.code_anim({ action: "list" }) 查看可用风格编号。' },
        )
      }
      return {
        data: {
          action: 'get',
          style: res,
        },
      }
    }

    // render
    ensureParentDir(input.outputPath!)
    const rendered = await renderCodeAnimHtml({
      html: input.html,
      htmlPath: input.htmlPath,
      outputPath: input.outputPath,
      width: input.width,
      height: input.height,
      fps: input.fps,
      duration: input.duration,
      transparent: input.transparent,
    })
    if (!rendered.success || !rendered.output) {
      throw new ToolExecutionError(
        'CODE_ANIM_RENDER_FAILED',
        String((rendered as any).error || '代码动画录帧渲染失败'),
        {
          retryable: false,
          suggestion: '请检查「环境巡检 → 代码动画渲染器」是否已就绪，以及 HTML 是否包含合法的 window.draw(t) 函数。',
        },
      )
    }

    return {
      data: {
        action: 'render',
        outputPath: rendered.output,
        width: rendered.width,
        height: rendered.height,
        fps: rendered.fps,
        duration: rendered.duration,
        frames: rendered.frames,
        mode: rendered.mode,
      },
      artifacts: [
        {
          kind: 'video',
          path: rendered.output,
          label: '代码动画渲染成片',
        },
      ],
    }
  },
}
