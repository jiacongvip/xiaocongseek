import type { IncomingMessage, ServerResponse } from 'node:http'
import { readToolboxLogs } from './logger.js'
import { checkToolboxHealth, invokeTool, listToolCatalog } from './registry.js'
import type { ToolCallSource } from './types.js'

export interface RegisterToolboxRoutesDeps {
  register: (
    path: string,
    handler: (req: IncomingMessage, res: ServerResponse) => Promise<void> | void,
  ) => (() => void) | undefined
  sendJson: (res: ServerResponse, status: number, body: unknown) => void
  readJson: (req: IncomingMessage) => Promise<any>
  sameOrigin: (req: IncomingMessage) => boolean
}

function parseQuery(req: IncomingMessage): URLSearchParams {
  try {
    const url = new URL(req.url || '/', 'http://127.0.0.1')
    return url.searchParams
  } catch {
    return new URLSearchParams()
  }
}

export function registerToolboxRoutes(deps: RegisterToolboxRoutesDeps): Array<(() => void) | undefined> {
  const { register, sendJson, readJson, sameOrigin } = deps

  return [
    // GET /digital-human-studio/toolbox/catalog
    register('/digital-human-studio/toolbox/catalog', async (req, res) => {
      if (!sameOrigin(req)) {
        sendJson(res, 403, { ok: false, error: 'forbidden origin' })
        return
      }
      const tools = listToolCatalog()
      sendJson(res, 200, {
        ok: true,
        count: tools.length,
        tools,
      })
    }),

    // GET /digital-human-studio/toolbox/health
    register('/digital-human-studio/toolbox/health', async (req, res) => {
      if (!sameOrigin(req)) {
        sendJson(res, 403, { ok: false, error: 'forbidden origin' })
        return
      }
      const health = checkToolboxHealth()
      sendJson(res, 200, {
        ok: true,
        ...health,
      })
    }),

    // GET /digital-human-studio/toolbox/logs?limit=50&toolId=video.analyze&traceId=...&onlyErrors=1
    register('/digital-human-studio/toolbox/logs', async (req, res) => {
      if (!sameOrigin(req)) {
        sendJson(res, 403, { ok: false, error: 'forbidden origin' })
        return
      }
      const q = parseQuery(req)
      const limit = Number(q.get('limit') || 50)
      const toolId = q.get('toolId') || undefined
      const traceId = q.get('traceId') || undefined
      const onlyErrors = q.get('onlyErrors') === '1' || q.get('onlyErrors') === 'true'
      const logs = readToolboxLogs({ limit, toolId, traceId, onlyErrors })
      sendJson(res, 200, {
        ok: true,
        count: logs.length,
        logs,
      })
    }),

    // POST /digital-human-studio/toolbox/invoke
    // Body: { toolId: "video.analyze", input: { ... }, source?: "http" | "quick-build" | "chat" }
    register('/digital-human-studio/toolbox/invoke', async (req, res) => {
      if (!sameOrigin(req)) {
        sendJson(res, 403, { ok: false, error: 'forbidden origin' })
        return
      }
      if (String(req.method || 'GET').toUpperCase() !== 'POST') {
        sendJson(res, 405, { ok: false, error: '请使用 POST 调用 /toolbox/invoke' })
        return
      }
      try {
        const body = await readJson(req)
        const q = parseQuery(req)
        const toolId = String(body?.toolId || q.get('toolId') || '').trim()
        if (!toolId) {
          sendJson(res, 400, {
            ok: false,
            error: {
              code: 'INVALID_INPUT',
              message: '缺少 toolId 参数',
              suggestion: '请在请求体传入 { "toolId": "video.analyze", "input": { ... } }',
            },
          })
          return
        }
        const input = body?.input && typeof body.input === 'object' ? body.input : {}
        const allowedSources: ToolCallSource[] = ['quick-build', 'chat', 'http', 'internal', 'test']
        const source = allowedSources.includes(body?.source) ? (body.source as ToolCallSource) : 'http'
        const envelope = await invokeTool(toolId, input, { source })
        const status = envelope.ok
          ? 200
          : envelope.error?.code === 'TOOL_NOT_FOUND'
            ? 404
            : envelope.error?.code === 'INVALID_INPUT'
              ? 400
              : envelope.error?.code === 'DEPENDENCY_MISSING'
                ? 503
                : 500
        sendJson(res, status, envelope)
      } catch (err: any) {
        sendJson(res, 400, {
          ok: false,
          error: {
            code: 'BAD_REQUEST',
            message: String(err?.message || '请求体解析失败'),
          },
        })
      }
    }),
  ]
}
