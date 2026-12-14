import {
  createEditTemplateFromStoryboard,
  EDIT_TEMPLATE_SCHEMA_VERSION,
  type EditTemplateCategory,
  type EditTemplateEngineTheme,
  type EditTemplateKind,
  type EditTemplateSource,
  type EditTemplateSpec,
  type EditTemplateTier,
} from './edit-template-protocol.js'
import {
  deleteEditTemplateSpec,
  duplicateEditTemplateSpec,
  getEditTemplateProtocolSchema,
  getEditTemplateProvider,
  getEditTemplateSpec,
  listEditTemplates,
  saveEditTemplateSpec,
} from './edit-template-store.js'
import { loadPostEditProjectSnapshot } from './post-edit-editor-plugin.js'

export function registerEditTemplateRoutes(deps: {
  register: (path: string, handler: (req: any, res: any) => Promise<void> | void) => (() => void) | undefined
  sendJson: (res: any, status: number, payload: any) => void
  readJson: (req: any) => Promise<any>
  sameOrigin: (req: any) => boolean
  getActiveSpaceId: () => string
}): Array<(() => void) | undefined> {
  const { register, sendJson, readJson, sameOrigin, getActiveSpaceId } = deps

  return [
    // 1. 分页检索与分面筛选（轻量摘要列表，面向百万级模板扩展）
    register('/digital-human-studio/edit-templates', async (req, res) => {
      res.setHeader?.('cache-control', 'no-store')
      const method = String(req.method || 'GET').toUpperCase()

      if (method === 'GET') {
        try {
          const url = new URL(String(req.url || '/'), `http://${req.headers.host || '127.0.0.1'}`)
          const q = url.searchParams.get('q') || undefined
          const kind = (url.searchParams.get('kind') || undefined) as EditTemplateKind | 'all' | undefined
          const tier = (url.searchParams.get('tier') || undefined) as EditTemplateTier | 'all' | undefined
          const category = (url.searchParams.get('category') || undefined) as EditTemplateCategory | 'all' | undefined
          const engineTheme = (url.searchParams.get('theme') || url.searchParams.get('engineTheme') || undefined) as EditTemplateEngineTheme | 'all' | undefined
          const source = (url.searchParams.get('source') || undefined) as EditTemplateSource | 'all' | undefined
          const tag = url.searchParams.get('tag') || undefined
          const industry = url.searchParams.get('industry') || undefined
          const spaceId = url.searchParams.get('space') || url.searchParams.get('spaceId') || getActiveSpaceId()
          const sort = (url.searchParams.get('sort') || 'featured') as 'featured' | 'newest' | 'popular' | 'name'
          const page = Number(url.searchParams.get('page') || 1)
          const pageSize = Number(url.searchParams.get('pageSize') || 24)

          const result = listEditTemplates({
            q,
            kind,
            tier,
            category,
            engineTheme,
            source,
            tag,
            industry,
            spaceId,
            sort,
            page,
            pageSize,
          })
          sendJson(res, 200, { success: true, ...result })
        } catch (e: any) {
          sendJson(res, 500, { success: false, error: e?.message || '读取剪辑模板列表失败' })
        }
        return
      }

      if (method !== 'POST') {
        sendJson(res, 405, { success: false, error: 'method not allowed' })
        return
      }
      if (!sameOrigin(req)) {
        sendJson(res, 403, { success: false, error: 'origin not allowed' })
        return
      }

      try {
        const body = await readJson(req)
        const action = String(body?.action || 'save').trim().toLowerCase()

        if (action === 'save') {
          const specInput = (body?.spec && typeof body.spec === 'object' ? body.spec : body) as Partial<EditTemplateSpec>
          const saved = saveEditTemplateSpec(specInput, { allowOverwriteBuiltin: body?.allowOverwriteBuiltin !== false })
          sendJson(res, 200, { success: true, spec: saved })
          return
        }

        if (action === 'duplicate') {
          const sourceId = String(body?.sourceId || body?.id || '').trim()
          if (!sourceId) {
            sendJson(res, 400, { success: false, error: '缺少源模板 id' })
            return
          }
          const ov = (body?.overrides && typeof body.overrides === 'object') ? body.overrides : {}
          const rawName = body?.name ?? ov.name
          const rawSpaceId = body?.spaceId ?? ov.spaceId
          const rawNewId = body?.newId ?? ov.id
          const created = duplicateEditTemplateSpec(sourceId, {
            name: rawName ? String(rawName).trim() : undefined,
            spaceId: rawSpaceId ? String(rawSpaceId).trim() : undefined,
            id: rawNewId ? String(rawNewId).trim() : undefined,
          })
          if (!created) {
            sendJson(res, 404, { success: false, error: '源模板不存在' })
            return
          }
          sendJson(res, 200, { success: true, spec: created })
          return
        }

        if (action === 'delete') {
          const id = String(body?.id || '').trim()
          if (!id) {
            sendJson(res, 400, { success: false, error: '缺少模板 id' })
            return
          }
          const result = deleteEditTemplateSpec(id, { allowDeleteBuiltin: Boolean(body?.allowDeleteBuiltin) })
          if (!result.deleted) {
            sendJson(res, 400, { success: false, error: result.reason || '删除模板失败' })
            return
          }
          sendJson(res, 200, { success: true, deletedId: id })
          return
        }

        if (action === 'import') {
          let payload = body?.json ?? body?.spec ?? body?.specs
          if (typeof payload === 'string') {
            payload = JSON.parse(payload)
          }
          const list: Array<Partial<EditTemplateSpec>> = Array.isArray(payload)
            ? payload
            : (payload && typeof payload === 'object' ? [payload] : [])
          if (!list.length) {
            sendJson(res, 400, { success: false, error: '请提供有效的 EditTemplateSpec JSON 对象或数组' })
            return
          }
          const imported: EditTemplateSpec[] = []
          for (const rawItem of list.slice(0, 100)) {
            const saved = saveEditTemplateSpec(
              {
                ...rawItem,
                source: rawItem.source === 'builtin' ? 'imported' : (rawItem.source || 'imported'),
              },
              { allowOverwriteBuiltin: false },
            )
            imported.push(saved)
          }
          sendJson(res, 200, { success: true, count: imported.length, spec: imported[0] || null, specs: imported })
          return
        }

        if (action === 'export') {
          const id = String(body?.id || '').trim()
          if (!id) {
            sendJson(res, 400, { success: false, error: '缺少模板 id' })
            return
          }
          const spec = getEditTemplateSpec(id)
          if (!spec) {
            sendJson(res, 404, { success: false, error: '模板不存在' })
            return
          }
          sendJson(res, 200, {
            success: true,
            schemaVersion: EDIT_TEMPLATE_SCHEMA_VERSION,
            spec,
          })
          return
        }

        if (action === 'from-storyboard') {
          const runId = String(body?.runId || '').trim()
          const version = body?.version ? String(body.version).trim() : undefined
          const name = String(body?.name || '').trim()
          if (!runId || !name) {
            sendJson(res, 400, { success: false, error: '缺少 runId 或模板名称' })
            return
          }
          const snap = loadPostEditProjectSnapshot(runId, version)
          if (!snap?.storyboard) {
            sendJson(res, 404, { success: false, error: '未找到该任务的精修分镜工程快照' })
            return
          }
          const baseSpec = getEditTemplateSpec(snap.templateId)
          const spec = createEditTemplateFromStoryboard({
            name,
            description: body?.description ? String(body.description).trim() : undefined,
            baseSpec,
            storyboard: snap.storyboard,
            bgmEnabled: snap.bgmEnabled,
            bgmVolume: snap.bgmVolume,
            removeSilence: snap.removeSilence,
            spaceId: body?.spaceId ? String(body.spaceId).trim() : snap.spaceId,
          })
          const saved = saveEditTemplateSpec(spec)
          sendJson(res, 200, { success: true, spec: saved })
          return
        }

        if (action === 'reset-seeds') {
          const resReset = getEditTemplateProvider().resetBuiltinSeeds()
          sendJson(res, 200, { success: true, ...resReset })
          return
        }

        sendJson(res, 400, { success: false, error: `不支持的 action: ${action}` })
      } catch (e: any) {
        sendJson(res, 400, { success: false, error: e?.message || '操作剪辑模板失败' })
      }
    }),

    // 2. 按需拉取单个模板完整 JSON 协议（EditTemplateSpec）
    register('/digital-human-studio/edit-templates/get', async (req, res) => {
      res.setHeader?.('cache-control', 'no-store')
      try {
        const url = new URL(String(req.url || '/'), `http://${req.headers.host || '127.0.0.1'}`)
        const id = String(url.searchParams.get('id') || '').trim()
        if (!id) {
          sendJson(res, 400, { success: false, error: '缺少模板 id' })
          return
        }
        const spec = getEditTemplateSpec(id)
        if (!spec) {
          sendJson(res, 404, { success: false, error: `找不到剪辑模板：${id}` })
          return
        }
        sendJson(res, 200, { success: true, spec })
      } catch (e: any) {
        sendJson(res, 500, { success: false, error: e?.message || '读取剪辑模板详情失败' })
      }
    }),

    // 3. 协议元信息与可用渲染引擎/原语清单
    register('/digital-human-studio/edit-templates/schema', async (_req, res) => {
      res.setHeader?.('cache-control', 'no-store')
      try {
        sendJson(res, 200, { success: true, schema: getEditTemplateProtocolSchema() })
      } catch (e: any) {
        sendJson(res, 500, { success: false, error: e?.message || '读取协议定义失败' })
      }
    }),
  ]
}
