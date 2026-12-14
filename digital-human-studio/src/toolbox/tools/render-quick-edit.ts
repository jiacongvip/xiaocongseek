import { existsSync } from 'node:fs'
import { ToolExecutionError } from '../registry.js'
import type { ToolDefinition } from '../types.js'
import { expandUserPath, validateReadableFile } from '../utils.js'

export type RenderQuickEditAction = 'render' | 'trendy' | 'batch' | 'status'

export interface RenderQuickEditInput {
  action: RenderQuickEditAction
  taskId?: string
  payload: Record<string, unknown>
}

export interface RenderQuickEditOutput {
  action: RenderQuickEditAction
  taskId?: string
  status?: string
  outputPath?: string
  raw: unknown
}

export const renderQuickEditTool: ToolDefinition<RenderQuickEditInput, RenderQuickEditOutput> = {
  toolId: 'render.quick_edit',
  name: '统一渲染出片引擎（快剪/网感口播/配方/批量）',
  category: 'render',
  version: '1.0.0',
  description:
    '将快剪配方出片（render）、网感口播一键出片（trendy）、批量渲染（batch）和进度查询（status）收口为单一商用入口，提交前自动校验本地素材路径存在且非空，杜绝素材路径错误导致白跑渲染。',
  requires: ['engine'],
  optionalRequires: ['ffmpeg'],
  timeoutMs: 120_000,
  maxRetries: 1,
  retryDelayMs: 1000,
  fallbackStrategy: '本地剪辑引擎未启动时由 vcFetch 自动拉起并重试；素材缺失 1ms 前置拦截并指明缺失路径。',
  inputSchema: {
    action: {
      type: 'string',
      required: true,
      description: '执行动作：render（配方出片）| trendy（网感口播）| batch（批量出片）| status（查询任务进度）',
    },
    taskId: {
      type: 'string',
      description: '当 action=status 时必填：渲染任务 ID',
    },
    payload: {
      type: 'object',
      description: '传给剪辑引擎的参数体（如 recipe / paths / clips / source / theme / videos 等）',
    },
  },

  validate(raw: unknown) {
    const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
    const action = String(obj.action || 'render').trim() as RenderQuickEditAction
    if (!['render', 'trendy', 'batch', 'status'].includes(action)) {
      return {
        ok: false,
        message: `不支持的渲染动作：${action}`,
        suggestion: 'action 必须为 render、trendy、batch 或 status。',
      }
    }

    if (action === 'status') {
      const taskId = String(obj.taskId || obj.task_id || '').trim()
      if (!taskId) {
        return { ok: false, message: '查询渲染进度时必须传入 taskId' }
      }
      return { ok: true, value: { action, taskId, payload: {} } }
    }

    const payload: Record<string, unknown> =
      obj.payload && typeof obj.payload === 'object' && !Array.isArray(obj.payload)
        ? { ...(obj.payload as Record<string, unknown>) }
        : {}

    // 兼容扁平传参
    for (const [k, v] of Object.entries(obj)) {
      if (k === 'action' || k === 'payload' || k === 'taskId' || k === 'task_id') continue
      if (payload[k] === undefined) payload[k] = v
    }

    // 前置校验常见本地素材路径，杜绝坏路径提交到渲染引擎
    const checkPaths: string[] = []
    if (Array.isArray(payload.paths)) {
      payload.paths = payload.paths.map((p) => {
        const exp = expandUserPath(p)
        if (exp) checkPaths.push(exp)
        return exp
      })
    }
    if (typeof payload.source === 'string' && payload.source.trim()) {
      const exp = expandUserPath(payload.source)
      payload.source = exp
      checkPaths.push(exp)
    }
    if (Array.isArray(payload.clips)) {
      for (const c of payload.clips) {
        if (c && typeof c === 'object' && typeof (c as any).source === 'string') {
          const exp = expandUserPath((c as any).source)
          ;(c as any).source = exp
          checkPaths.push(exp)
        }
      }
    }
    for (const p of checkPaths) {
      const checked = validateReadableFile(p, '输入素材')
      if (!checked.ok) return checked
    }

    if (Object.keys(payload).length === 0) {
      return {
        ok: false,
        message: `action=${action} 缺少渲染参数（payload）`,
        suggestion: '请传入 paths / clips / source / recipe 等必要参数。',
      }
    }

    return { ok: true, value: { action, payload } }
  },

  async execute(input, ctx) {
    const vcFetch = ctx.runtime.vcFetch
    if (!vcFetch) {
      throw new ToolExecutionError('ENGINE_UNAVAILABLE', '本地剪辑引擎客户端未初始化', {
        suggestion: '请重启小葱桌面端或在「环境巡检」中检查渲染引擎。',
      })
    }

    let endpoint = '/xcy/render'
    let method: 'GET' | 'POST' = 'POST'
    let body: unknown = input.payload

    if (input.action === 'trendy') endpoint = '/xcy/trendy_koubo'
    else if (input.action === 'batch') endpoint = '/xcy/render_batch'
    else if (input.action === 'status') {
      endpoint = `/xcy/render_status/${encodeURIComponent(input.taskId!)}`
      method = 'GET'
      body = undefined
    }

    const r = await vcFetch(endpoint, body, method)
    if (!r.ok || r.data?.success === false) {
      throw new ToolExecutionError(
        'RENDER_ENGINE_FAILED',
        String(r.data?.error || r.error || `渲染引擎返回 HTTP ${r.status}`),
        {
          retryable: r.status === 0,
          suggestion: '请检查渲染参数与本机剪辑引擎状态后重试。',
        },
      )
    }

    const raw = r.data || {}
    const taskId = String(raw.task_id || raw.taskId || raw.batch_id || input.taskId || '').trim() || undefined
    const status = String(raw.status || (raw.output ? 'done' : 'submitted')).trim()
    const outputPath = typeof raw.output === 'string' && raw.output.trim() ? raw.output.trim() : undefined

    return {
      data: {
        action: input.action,
        ...(taskId ? { taskId } : {}),
        status,
        ...(outputPath ? { outputPath } : {}),
        raw,
      },
      artifacts:
        outputPath && existsSync(outputPath)
          ? [{ kind: 'video', path: outputPath, label: '渲染输出成片' }]
          : undefined,
    }
  },
}
