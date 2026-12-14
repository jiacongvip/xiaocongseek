import { listLocalTextStyles, renderLocalStyledText } from '../../local-styled-text.js'
import { ToolExecutionError } from '../registry.js'
import type { ToolDefinition } from '../types.js'

export type RenderStyledTextAction = 'list_styles' | 'render'

export interface RenderStyledTextInput {
  action: RenderStyledTextAction
  spaceId: string
  text?: string
  style?: string
  entrance?: string
  fontSize?: number
  withPreviewVideo?: boolean
}

export interface RenderStyledTextOutput {
  action: RenderStyledTextAction
  styles?: unknown
  imagePath?: string
  previewVideoPath?: string
  raw?: unknown
}

export const renderStyledTextTool: ToolDefinition<RenderStyledTextInput, RenderStyledTextOutput> = {
  toolId: 'render.styled_text',
  name: '本地 23 种花字样式查询与透明栅格渲染',
  category: 'render',
  version: '1.0.0',
  description:
    '查询内置 23 种离线花字样式预设（list_styles），或将短句文字渲染为带透明通道的高清花字图片（render），自动校验输出 PNG 完整性。',
  requires: [],
  optionalRequires: ['runtime', 'ffmpeg'],
  timeoutMs: 60_000,
  maxRetries: 0,
  fallbackStrategy: 'list_styles 离线瞬时返回；render 缺失 Python Pillow/字体环境时返回明确缺项提示。',
  inputSchema: {
    action: {
      type: 'string',
      required: true,
      description: '执行动作：list_styles（查看 23 种花字样式）| render（渲染花字图片）',
    },
    spaceId: {
      type: 'string',
      description: '公司空间 ID，默认 default',
      default: 'default',
    },
    text: {
      type: 'string',
      description: 'action=render 时必填：要渲染的花字短句',
    },
    style: {
      type: 'string',
      description: 'action=render 时必填：样式名或 ID（先从 list_styles 获取）',
    },
    entrance: {
      type: 'string',
      description: '可选入场动画，默认 fade_in',
      default: 'fade_in',
    },
    fontSize: {
      type: 'number',
      description: '可选字号',
    },
    withPreviewVideo: {
      type: 'boolean',
      description: '是否同时生成预览小视频，默认 false',
      default: false,
    },
  },

  validate(raw: unknown) {
    const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
    const action = String(obj.action || 'list_styles').trim() as RenderStyledTextAction
    if (action !== 'list_styles' && action !== 'render') {
      return {
        ok: false,
        message: `不支持的 action：${action}`,
        suggestion: 'action 必须为 list_styles 或 render。',
      }
    }

    const spaceId = String(obj.spaceId || obj.space_id || 'default').trim() || 'default'
    if (action === 'render') {
      const text = String(obj.text || '').trim()
      const style = String(obj.style || '').trim()
      if (!text) return { ok: false, message: 'action=render 时必须提供 text 花字内容' }
      if (!style) return { ok: false, message: 'action=render 时必须提供 style 花字样式' }
      return {
        ok: true,
        value: {
          action,
          spaceId,
          text,
          style,
          entrance: obj.entrance ? String(obj.entrance).trim() : 'fade_in',
          fontSize: obj.fontSize !== undefined ? Number(obj.fontSize) : undefined,
          withPreviewVideo: Boolean(obj.withPreviewVideo),
        },
      }
    }

    return { ok: true, value: { action, spaceId } }
  },

  async execute(input) {
    if (input.action === 'list_styles') {
      const styles = listLocalTextStyles()
      return {
        data: {
          action: 'list_styles',
          styles,
        },
      }
    }

    const res: any = renderLocalStyledText({
      spaceId: input.spaceId,
      text: input.text!,
      style: input.style!,
      entrance: input.entrance,
      withPreviewVideo: input.withPreviewVideo,
      fontSize: input.fontSize,
    })

    if (!res || res.success === false) {
      throw new ToolExecutionError(
        'STYLED_TEXT_RENDER_FAILED',
        String(res?.error || '花字渲染失败'),
        {
          retryable: false,
          suggestion: '请检查花字样式名称是否正确，以及本机 Python Pillow 环境是否就绪。',
        },
      )
    }

    const imagePath = typeof res.pngPath === 'string'
      ? res.pngPath
      : typeof res.path === 'string'
        ? res.path
        : typeof res.imagePath === 'string'
          ? res.imagePath
          : undefined
    const previewVideoPath = typeof res.videoPath === 'string' ? res.videoPath : undefined

    return {
      data: {
        action: 'render',
        ...(imagePath ? { imagePath } : {}),
        ...(previewVideoPath ? { previewVideoPath } : {}),
        raw: res,
      },
      artifacts: imagePath
        ? [{ kind: 'image', path: imagePath, label: `花字图片（${input.style}）` }]
        : undefined,
    }
  },
}
