import { existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, join } from 'node:path'

export type TemplateScope = 'space' | 'global'
export type TemplateStatus = 'active' | 'draft' | 'disabled'
export type TemplateCategory = 'video' | 'code-anim' | 'digital-human' | 'mixcut' | 'copy' | 'other'

export type TemplateStep = {
  order: number
  title: string
  tool?: string
  detail: string
  params?: Record<string, unknown>
}

export type TemplateEditableSlot = {
  key: string
  label: string
  kind?: 'text' | 'animation' | 'media' | 'style' | 'number' | 'other'
  defaultValue?: string
  hint?: string
}

export type TemplateCodeAnim = {
  styleId?: string
  orientation?: 'vertical' | 'horizontal'
  duration?: number
  htmlTemplate?: string
  note?: string
}

export type TemplateLesson = {
  at: string
  note: string
  version: number
}

export type WorkflowTemplate = {
  id: string
  slug: string
  name: string
  description: string
  category: TemplateCategory
  scope: TemplateScope
  spaceId: string
  status: TemplateStatus
  triggers: string[]
  tags: string[]
  steps: TemplateStep[]
  editableSlots: TemplateEditableSlot[]
  codeAnim?: TemplateCodeAnim | null
  recipe?: Record<string, unknown> | null
  coverUrl: string
  sourceWorkId: string
  lessons: TemplateLesson[]
  version: number
  useCount: number
  lastUsedAt: string
  createdAt: string
  updatedAt: string
  createdBy: 'user' | 'ai'
  /** Legacy compatibility fields for recipe template endpoints */
  slots: number
  duration: number
  from: string
}

export type WorkflowTemplateSummary = Omit<WorkflowTemplate, 'recipe' | 'codeAnim'> & {
  hasRecipe: boolean
  hasCodeAnim: boolean
  codeAnimStyleId: string
  stepCount: number
  lessonCount: number
}

export function resolveTemplateDir(): string {
  return join(homedir(), '.dsh', 'digital-human-studio', 'templates')
}

export function sanitizeTemplateSlug(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^\w\u4e00-\u9fa5-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48)
  return cleaned || `tpl-${Date.now().toString(36)}`
}

function isSafeId(id: string): boolean {
  return Boolean(id) && !/[\\/]/.test(id) && !id.startsWith('.') && !id.includes('..')
}

function dedupeStrings(input: unknown, maxItems = 20, maxLen = 40): string[] {
  const arr = Array.isArray(input)
    ? input
    : typeof input === 'string'
      ? input.split(/[,，、\n|]+/)
      : []
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of arr) {
    const val = String(item || '').trim().slice(0, maxLen)
    if (!val || seen.has(val)) continue
    seen.add(val)
    out.push(val)
    if (out.length >= maxItems) break
  }
  return out
}

function normalizeCategory(raw: unknown): TemplateCategory {
  const v = String(raw || '').trim().toLowerCase()
  if (v === 'code-anim' || v === 'digital-human' || v === 'mixcut' || v === 'copy' || v === 'other') return v
  return 'video'
}

function normalizeScope(raw: unknown, spaceId: string): TemplateScope {
  const v = String(raw || '').trim().toLowerCase()
  if (v === 'global') return 'global'
  if (v === 'space') return 'space'
  return spaceId ? 'space' : 'global'
}

function normalizeStatus(raw: unknown): TemplateStatus {
  const v = String(raw || '').trim().toLowerCase()
  if (v === 'draft' || v === 'disabled') return v
  return 'active'
}

function normalizeSteps(input: unknown): TemplateStep[] {
  if (!Array.isArray(input)) return []
  const out: TemplateStep[] = []
  input.forEach((raw, idx) => {
    if (typeof raw === 'string') {
      const detail = raw.trim()
      if (detail) out.push({ order: idx + 1, title: `步骤 ${idx + 1}`, detail })
      return
    }
    if (!raw || typeof raw !== 'object') return
    const row = raw as Record<string, unknown>
    const title = String(row.title || row.name || `步骤 ${idx + 1}`).trim().slice(0, 80)
    const detail = String(row.detail || row.description || row.note || title).trim().slice(0, 600)
    const tool = String(row.tool || '').trim().slice(0, 64) || undefined
    const params =
      row.params && typeof row.params === 'object' && !Array.isArray(row.params)
        ? (row.params as Record<string, unknown>)
        : undefined
    out.push({
      order: Number(row.order) > 0 ? Math.floor(Number(row.order)) : idx + 1,
      title,
      ...(tool ? { tool } : {}),
      detail,
      ...(params ? { params } : {}),
    })
  })
  return out.slice(0, 24)
}

function normalizeEditableSlots(input: unknown): TemplateEditableSlot[] {
  if (!Array.isArray(input)) return []
  const out: TemplateEditableSlot[] = []
  const seen = new Set<string>()
  input.forEach((raw, idx) => {
    if (typeof raw === 'string') {
      const label = raw.trim().slice(0, 48)
      if (!label) return
      const key = sanitizeTemplateSlug(label) || `slot_${idx + 1}`
      if (seen.has(key)) return
      seen.add(key)
      out.push({ key, label, kind: 'other' })
      return
    }
    if (!raw || typeof raw !== 'object') return
    const row = raw as Record<string, unknown>
    const label = String(row.label || row.name || row.key || '').trim().slice(0, 48)
    const key = sanitizeTemplateSlug(String(row.key || label || `slot_${idx + 1}`))
    if (!key || seen.has(key)) return
    seen.add(key)
    const kindRaw = String(row.kind || 'other').trim().toLowerCase()
    const kind: TemplateEditableSlot['kind'] =
      kindRaw === 'text' || kindRaw === 'animation' || kindRaw === 'media' || kindRaw === 'style' || kindRaw === 'number'
        ? kindRaw
        : 'other'
    const defaultValue = String(row.defaultValue ?? row.default ?? '').trim().slice(0, 200) || undefined
    const hint = String(row.hint || row.description || '').trim().slice(0, 200) || undefined
    out.push({
      key,
      label: label || key,
      kind,
      ...(defaultValue ? { defaultValue } : {}),
      ...(hint ? { hint } : {}),
    })
  })
  return out.slice(0, 20)
}

function normalizeCodeAnim(input: unknown): TemplateCodeAnim | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null
  const row = input as Record<string, unknown>
  const styleId = String(row.styleId || row.style_id || '').trim().slice(0, 40) || undefined
  const oriRaw = String(row.orientation || '').trim().toLowerCase()
  const orientation = oriRaw === 'horizontal' ? 'horizontal' : oriRaw === 'vertical' ? 'vertical' : undefined
  const duration = Number(row.duration) > 0 ? Math.round(Number(row.duration) * 10) / 10 : undefined
  const htmlTemplate =
    typeof row.htmlTemplate === 'string'
      ? row.htmlTemplate.slice(0, 120_000)
      : typeof row.html === 'string'
        ? row.html.slice(0, 120_000)
        : undefined
  const note = String(row.note || '').trim().slice(0, 400) || undefined
  if (!styleId && !htmlTemplate && !note) return null
  return {
    ...(styleId ? { styleId } : {}),
    ...(orientation ? { orientation } : {}),
    ...(duration ? { duration } : {}),
    ...(htmlTemplate ? { htmlTemplate } : {}),
    ...(note ? { note } : {}),
  }
}

function normalizeLessons(input: unknown): TemplateLesson[] {
  if (!Array.isArray(input)) return []
  const out: TemplateLesson[] = []
  for (const raw of input) {
    if (typeof raw === 'string') {
      const note = raw.trim().slice(0, 400)
      if (note) out.push({ at: new Date().toISOString(), note, version: 1 })
      continue
    }
    if (!raw || typeof raw !== 'object') continue
    const row = raw as Record<string, unknown>
    const note = String(row.note || row.text || '').trim().slice(0, 400)
    if (!note) continue
    out.push({
      at: String(row.at || new Date().toISOString()),
      note,
      version: Number(row.version) > 0 ? Math.floor(Number(row.version)) : 1,
    })
  }
  return out.slice(-30)
}

export function sanitizeRecipeSkeleton(recipeIn: unknown): {
  recipe: Record<string, unknown> | null
  slots: number
  duration: number
} {
  if (!recipeIn || typeof recipeIn !== 'object' || Array.isArray(recipeIn)) {
    return { recipe: null, slots: 0, duration: 0 }
  }
  const recipe = JSON.parse(JSON.stringify(recipeIn)) as Record<string, any>
  const clips: any[] = Array.isArray(recipe.clips) ? recipe.clips : []
  for (const c of clips) {
    if (c && typeof c === 'object') {
      delete c.source
      delete c.path
    }
  }
  const overlays: any[] = Array.isArray(recipe.overlays) ? recipe.overlays : []
  for (const o of overlays) {
    if (o && typeof o === 'object' && !o.fixed) {
      delete o.source
    }
  }
  const duration = clips.reduce((acc: number, c: any) => {
    const st = Number(c?.start) || 0
    const en = Number(c?.end) || 0
    const sp = Number(c?.speed) || 1
    const d = Number(c?.duration) || (en > st ? (en - st) / (sp || 1) : 0)
    return acc + d
  }, 0)
  return {
    recipe,
    slots: clips.length,
    duration: Math.round(duration * 10) / 10,
  }
}

function hydrateTemplate(fileSlug: string, raw: any): WorkflowTemplate {
  const id = String(raw?.id || raw?.slug || fileSlug).trim() || fileSlug
  const name = String(raw?.name || fileSlug).trim()
  const spaceId = String(raw?.spaceId || '').trim()
  const scope = normalizeScope(raw?.scope, spaceId)
  const recipe = raw?.recipe && typeof raw.recipe === 'object' && !Array.isArray(raw.recipe) ? raw.recipe : null
  const codeAnim = normalizeCodeAnim(raw?.codeAnim)
  const clips = Array.isArray(recipe?.clips) ? recipe.clips : []
  const now = new Date().toISOString()
  return {
    id,
    slug: fileSlug,
    name,
    description: String(raw?.description || '').trim().slice(0, 400),
    category: normalizeCategory(raw?.category || (codeAnim ? 'code-anim' : 'video')),
    scope,
    spaceId: scope === 'global' ? '' : spaceId,
    status: normalizeStatus(raw?.status),
    triggers: dedupeStrings(raw?.triggers, 20, 40),
    tags: dedupeStrings(raw?.tags, 16, 28),
    steps: normalizeSteps(raw?.steps),
    editableSlots: normalizeEditableSlots(raw?.editableSlots),
    codeAnim,
    recipe,
    coverUrl: String(raw?.coverUrl || '').trim(),
    sourceWorkId: String(raw?.sourceWorkId || '').trim(),
    lessons: normalizeLessons(raw?.lessons),
    version: Number(raw?.version) > 0 ? Math.floor(Number(raw.version)) : 1,
    useCount: Number(raw?.useCount) >= 0 ? Math.floor(Number(raw.useCount)) : 0,
    lastUsedAt: String(raw?.lastUsedAt || ''),
    createdAt: String(raw?.createdAt || now),
    updatedAt: String(raw?.updatedAt || raw?.createdAt || now),
    createdBy: raw?.createdBy === 'ai' ? 'ai' : 'user',
    slots: Number(raw?.slots) || clips.length || 0,
    duration: Math.round((Number(raw?.duration) || 0) * 10) / 10,
    from: String(raw?.from || ''),
  }
}

export function toTemplateSummary(tpl: WorkflowTemplate): WorkflowTemplateSummary {
  const { recipe, codeAnim, ...rest } = tpl
  return {
    ...rest,
    hasRecipe: Boolean(recipe && Object.keys(recipe).length > 0),
    hasCodeAnim: Boolean(codeAnim && (codeAnim.styleId || codeAnim.htmlTemplate || codeAnim.note)),
    codeAnimStyleId: codeAnim?.styleId || '',
    stepCount: tpl.steps.length,
    lessonCount: tpl.lessons.length,
  }
}

function readAllTemplatesRaw(): WorkflowTemplate[] {
  const dir = resolveTemplateDir()
  const out: WorkflowTemplate[] = []
  try {
    mkdirSync(dir, { recursive: true })
    for (const file of readdirSync(dir)) {
      if (!file.endsWith('.json')) continue
      try {
        const slug = basename(file, '.json')
        const raw = JSON.parse(readFileSync(join(dir, file), 'utf8'))
        out.push(hydrateTemplate(slug, raw))
      } catch {
        /* 跳过损坏的模板文件 */
      }
    }
  } catch {
    /* 目录不存在时返回空 */
  }
  return out
}

function writeTemplateFile(tpl: WorkflowTemplate): void {
  const dir = resolveTemplateDir()
  mkdirSync(dir, { recursive: true })
  const file = join(dir, `${tpl.slug}.json`)
  writeFileSync(file, JSON.stringify(tpl, null, 2), 'utf8')
}

export function listTemplates(opts: {
  spaceId?: string
  includeGlobal?: boolean
  includeDisabled?: boolean
  status?: TemplateStatus | 'all'
  category?: TemplateCategory | 'all'
  query?: string
} = {}): WorkflowTemplateSummary[] {
  const spaceId = String(opts.spaceId || '').trim()
  const includeGlobal = opts.includeGlobal !== false
  const includeDisabled = opts.includeDisabled !== false
  const statusFilter = opts.status && opts.status !== 'all' ? opts.status : ''
  const categoryFilter = opts.category && opts.category !== 'all' ? opts.category : ''
  const q = String(opts.query || '').trim().toLowerCase()

  const list = readAllTemplatesRaw().filter((tpl) => {
    if (spaceId) {
      const visible = tpl.scope === 'global' ? includeGlobal : tpl.spaceId === spaceId
      if (!visible) return false
    }
    if (!includeDisabled && tpl.status === 'disabled') return false
    if (statusFilter && tpl.status !== statusFilter) return false
    if (categoryFilter && tpl.category !== categoryFilter) return false
    if (q) {
      const hay = [
        tpl.id,
        tpl.name,
        tpl.description,
        ...tpl.triggers,
        ...tpl.tags,
        tpl.codeAnim?.styleId || '',
      ]
        .join(' ')
        .toLowerCase()
      if (!hay.includes(q)) return false
    }
    return true
  })

  const statusRank: Record<TemplateStatus, number> = { active: 0, draft: 1, disabled: 2 }
  list.sort((a, b) => {
    const sr = statusRank[a.status] - statusRank[b.status]
    if (sr !== 0) return sr
    if (b.useCount !== a.useCount) return b.useCount - a.useCount
    return String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt))
  })
  return list.map(toTemplateSummary)
}

export function getTemplate(id: string, opts: { recordUse?: boolean } = {}): WorkflowTemplate | null {
  const slug = String(id || '').trim()
  if (!isSafeId(slug)) return null
  const file = join(resolveTemplateDir(), `${slug}.json`)
  if (!existsSync(file)) return null
  try {
    const raw = JSON.parse(readFileSync(file, 'utf8'))
    const tpl = hydrateTemplate(slug, raw)
    if (opts.recordUse) {
      tpl.useCount += 1
      tpl.lastUsedAt = new Date().toISOString()
      writeTemplateFile(tpl)
    }
    return tpl
  } catch {
    return null
  }
}

export function saveWorkflowTemplate(input: {
  id?: string
  name: string
  description?: string
  category?: TemplateCategory | string
  scope?: TemplateScope | string
  spaceId?: string
  status?: TemplateStatus | string
  triggers?: unknown
  tags?: unknown
  steps?: unknown
  editableSlots?: unknown
  codeAnim?: unknown
  recipe?: unknown
  coverUrl?: string
  sourceWorkId?: string
  lesson?: string
  lessons?: unknown
  createdBy?: 'user' | 'ai'
  from?: string
}): WorkflowTemplate {
  const name = String(input.name || '').trim()
  if (!name) throw new Error('模板名称不能为空')
  const slug = sanitizeTemplateSlug(input.id || name)
  if (!isSafeId(slug)) throw new Error('模板 ID 不合法')

  const existing = getTemplate(slug)
  const now = new Date().toISOString()
  const spaceId = String(input.spaceId || existing?.spaceId || '').trim()
  const scope = input.scope !== undefined ? normalizeScope(input.scope, spaceId) : existing?.scope || normalizeScope('', spaceId)
  const status = input.status !== undefined ? normalizeStatus(input.status) : existing?.status || 'active'
  const category = input.category !== undefined ? normalizeCategory(input.category) : existing?.category || 'video'

  const recipeProvided = input.recipe !== undefined
  const sanitized = recipeProvided
    ? sanitizeRecipeSkeleton(input.recipe)
    : {
        recipe: existing?.recipe ?? null,
        slots: existing?.slots ?? 0,
        duration: existing?.duration ?? 0,
      }

  const nextVersion = existing ? existing.version + 1 : 1
  const lessons = input.lessons !== undefined ? normalizeLessons(input.lessons) : [...(existing?.lessons || [])]
  const extraLesson = String(input.lesson || '').trim().slice(0, 400)
  if (extraLesson) {
    lessons.push({ at: now, note: extraLesson, version: nextVersion })
  }

  const tpl: WorkflowTemplate = {
    id: slug,
    slug,
    name,
    description:
      input.description !== undefined
        ? String(input.description || '').trim().slice(0, 400)
        : existing?.description || '',
    category,
    scope,
    spaceId: scope === 'global' ? '' : spaceId,
    status,
    triggers:
      input.triggers !== undefined
        ? dedupeStrings(input.triggers, 20, 40)
        : existing?.triggers || [],
    tags: input.tags !== undefined ? dedupeStrings(input.tags, 16, 28) : existing?.tags || [],
    steps: input.steps !== undefined ? normalizeSteps(input.steps) : existing?.steps || [],
    editableSlots:
      input.editableSlots !== undefined
        ? normalizeEditableSlots(input.editableSlots)
        : existing?.editableSlots || [],
    codeAnim: input.codeAnim !== undefined ? normalizeCodeAnim(input.codeAnim) : existing?.codeAnim ?? null,
    recipe: sanitized.recipe,
    coverUrl:
      input.coverUrl !== undefined ? String(input.coverUrl || '').trim() : existing?.coverUrl || '',
    sourceWorkId:
      input.sourceWorkId !== undefined ? String(input.sourceWorkId || '').trim() : existing?.sourceWorkId || '',
    lessons: lessons.slice(-30),
    version: nextVersion,
    useCount: existing?.useCount || 0,
    lastUsedAt: existing?.lastUsedAt || '',
    createdAt: existing?.createdAt || now,
    updatedAt: now,
    createdBy: existing?.createdBy || (input.createdBy === 'ai' ? 'ai' : 'user'),
    slots: sanitized.slots,
    duration: sanitized.duration,
    from: input.from !== undefined ? String(input.from || '') : existing?.from || '',
  }

  writeTemplateFile(tpl)
  return tpl
}

export function evolveWorkflowTemplate(
  id: string,
  patch: {
    name?: string
    description?: string
    category?: TemplateCategory | string
    scope?: TemplateScope | string
    spaceId?: string
    status?: TemplateStatus | string
    triggers?: unknown
    addTriggers?: unknown
    tags?: unknown
    steps?: unknown
    editableSlots?: unknown
    codeAnim?: unknown
    recipe?: unknown
    coverUrl?: string
    lesson?: string
  },
): WorkflowTemplate {
  const existing = getTemplate(id)
  if (!existing) throw new Error(`找不到模板：${id}`)
  const now = new Date().toISOString()
  const nextVersion = existing.version + 1

  const nextSpaceId = patch.spaceId !== undefined ? String(patch.spaceId || '').trim() : existing.spaceId
  const nextScope = patch.scope !== undefined ? normalizeScope(patch.scope, nextSpaceId) : existing.scope

  let triggers = existing.triggers
  if (patch.triggers !== undefined) triggers = dedupeStrings(patch.triggers, 20, 40)
  if (patch.addTriggers !== undefined) {
    triggers = dedupeStrings([...triggers, ...dedupeStrings(patch.addTriggers, 20, 40)], 20, 40)
  }

  const sanitized =
    patch.recipe !== undefined
      ? sanitizeRecipeSkeleton(patch.recipe)
      : { recipe: existing.recipe ?? null, slots: existing.slots, duration: existing.duration }

  const lessons = [...existing.lessons]
  const note = String(patch.lesson || '').trim().slice(0, 400)
  if (note) {
    lessons.push({ at: now, note, version: nextVersion })
  }

  const next: WorkflowTemplate = {
    ...existing,
    name: patch.name !== undefined && String(patch.name).trim() ? String(patch.name).trim() : existing.name,
    description:
      patch.description !== undefined
        ? String(patch.description || '').trim().slice(0, 400)
        : existing.description,
    category: patch.category !== undefined ? normalizeCategory(patch.category) : existing.category,
    scope: nextScope,
    spaceId: nextScope === 'global' ? '' : nextSpaceId,
    status: patch.status !== undefined ? normalizeStatus(patch.status) : existing.status,
    triggers,
    tags: patch.tags !== undefined ? dedupeStrings(patch.tags, 16, 28) : existing.tags,
    steps: patch.steps !== undefined ? normalizeSteps(patch.steps) : existing.steps,
    editableSlots:
      patch.editableSlots !== undefined
        ? normalizeEditableSlots(patch.editableSlots)
        : existing.editableSlots,
    codeAnim: patch.codeAnim !== undefined ? normalizeCodeAnim(patch.codeAnim) : existing.codeAnim ?? null,
    recipe: sanitized.recipe,
    coverUrl: patch.coverUrl !== undefined ? String(patch.coverUrl || '').trim() : existing.coverUrl,
    lessons: lessons.slice(-30),
    version: nextVersion,
    updatedAt: now,
    slots: sanitized.slots,
    duration: sanitized.duration,
  }

  writeTemplateFile(next)
  return next
}

export function deleteWorkflowTemplate(id: string): boolean {
  const slug = String(id || '').trim()
  if (!isSafeId(slug)) return false
  const file = join(resolveTemplateDir(), `${slug}.json`)
  if (!existsSync(file)) return false
  unlinkSync(file)
  return true
}

/**
 * 拼装注入到 AI 系统提示词（order: 86）的轻量模板中心索引。
 * 只放「ID + 名称 + 触发词 + 可替换槽位 + 一句话简介」，避免上下文膨胀；
 * AI 命中触发词后再调 dh_template_get 拉取完整制作步骤与动画/配方骨架。
 */
export function formatTemplateCenterContext(spaceId: string, spaceName: string): string {
  const active = listTemplates({ spaceId, includeGlobal: true, includeDisabled: false, status: 'active' }).slice(0, 40)
  const drafts = listTemplates({ spaceId, includeGlobal: true, includeDisabled: false, status: 'draft' }).slice(0, 8)

  const lines: string[] = [
    `## 工作台「模板中心」（自增长任务模板库 · 当前公司：${spaceName || spaceId}）`,
    '你拥有自增长模板能力：可以把跑通的视频/动画制作过程沉淀成可复用模板，下次用户提到触发关键词时直接按模板复用（只改这次要换的动画、文案或素材）。',
    '规则：',
    '1. 命中下方任意模板的【触发词】或用户要求按某模板复用时，先调 `dh_template_get(id)` 读取完整步骤、可替换槽位、代码动画骨架、剪辑 recipe 和历史经验（lessons），严格沿用固定部分，只替换用户指定改动的部分（如动画样式/文案/素材）。',
    '2. 用户说「把这个过程做成模板 / 存到模板中心」时，立刻整理本次已完成的步骤（steps）、可改槽位（editableSlots）、动画骨架（codeAnim）或配方（recipe）及建议触发词（triggers），调用 `dh_template_save(status="active")` 入库。',
    '3. 当一条多步骤视频/动画任务完成且用户明确表示满意时，可主动询问一句「这套做法效果不错，要不要存进模板中心？建议触发词：XXX」；若用户在复用模板时调优了参数并满意，调用 `dh_template_evolve` 把改进和经验（lesson）写回升级该模板。',
    '4. 当用户提供参考视频（本地文件或抖音/小红书等链接）加提示词，或直接口述风格要求「建立/复刻一个我的剪辑模板」时，加载 `edit-template-clone` 技能：先用 `dh_toolbox(video.probe / video.analyze)` 拆解参考视频的配色、节奏、标题字幕与镜头语言，再调用 `dh_template(action="edit_schema")` 对齐引擎原语，融合客户提示词生成标准 `EditTemplateSpec` v1.0.0 JSON 并用 `dh_template(action="edit_save")` 入库（参考视频拆解标 `source="ai_cloned"`，纯提示词创建标 `source="custom"`），入库后立即可在左侧「模板 → 剪辑模板」和「快速构建第 7 步」选用。',
  ]

  if (active.length === 0 && drafts.length === 0) {
    lines.push('当前还没有已启用的模板。完成满意的视频/动画任务后，可引导用户沉淀为第一个模板。')
    return lines.join('\n')
  }

  if (active.length > 0) {
    lines.push(`已启用模板（共 ${active.length} 个，按需用 dh_template_get 调取详情）：`)
    for (const tpl of active) {
      const scopeTag = tpl.scope === 'global' ? '全局' : '本公司'
      const triggers = tpl.triggers.length ? `触发词：${tpl.triggers.join('、')}` : '无触发词'
      const slots = tpl.editableSlots.length
        ? `可改：${tpl.editableSlots.map((s) => s.label).slice(0, 4).join('/')}`
        : ''
      const anim = tpl.codeAnimStyleId ? `动画:${tpl.codeAnimStyleId}` : ''
      const desc = tpl.description ? tpl.description.slice(0, 60) : ''
      const parts = [`- [${tpl.id}] ${tpl.name}（${scopeTag}·v${tpl.version}）`, triggers, slots, anim, desc].filter(Boolean)
      lines.push(parts.join(' | '))
    }
  }

  if (drafts.length > 0) {
    lines.push(`待确认草稿模板（${drafts.length} 个，用户确认后可启用）：${drafts.map((t) => `${t.name}[${t.id}]`).join('、')}`)
  }

  return lines.join('\n')
}

function queryParamsOf(reqUrl: unknown): URLSearchParams {
  const raw = String(reqUrl || '')
  const idx = raw.indexOf('?')
  return new URLSearchParams(idx >= 0 ? raw.slice(idx + 1) : '')
}

/** 用户当前选中的「视频模板」。按公司空间分开存，AI 下一轮对话直接读。 */
export type ActiveRecipeTemplate = {
  spaceId: string
  id: string
  name: string
  path: string
  width: number
  height: number
  duration: number
  clipCount: number
  textCount: number
  hasMatte: boolean
  subtitleStyle: string
  subtitleLabel: string
  titleLabel: string
  styleNotes: string[]
  metaUsage: string
  knowledge: string
  updatedAt: string
}

function activeRecipeFile(): string {
  return join(homedir(), '.dsh', 'digital-human-studio', 'active-recipe-template.json')
}

function readActiveRecipeMap(): Record<string, ActiveRecipeTemplate> {
  try {
    const raw = JSON.parse(readFileSync(activeRecipeFile(), 'utf8'))
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
    return raw as Record<string, ActiveRecipeTemplate>
  } catch {
    return {}
  }
}

function writeActiveRecipeMap(map: Record<string, ActiveRecipeTemplate>) {
  const file = activeRecipeFile()
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, JSON.stringify(map, null, 2), 'utf8')
}

export function getActiveRecipeTemplate(
  spaceId: string,
  opts: { allowGlobalFallback?: boolean } = {},
): ActiveRecipeTemplate | null {
  const key = String(spaceId || '').trim()
  const map = readActiveRecipeMap()
  const item = key ? map[key] : null
  if (item && item.path) return item
  // 按公司严格隔离，避免 A 公司的版式模板串到 B 公司；仅在未指定公司或显式允许时才兜底。
  if (!key || opts.allowGlobalFallback) {
    const latest = map['*'] || map['default']
    if (latest && latest.path) return latest
  }
  return null
}

export function clearActiveRecipeTemplate(spaceId: string): boolean {
  const key = String(spaceId || '').trim()
  if (!key) return false
  const map = readActiveRecipeMap()
  if (!map[key]) return false
  delete map[key]
  writeActiveRecipeMap(map)
  return true
}

export function saveActiveRecipeTemplate(
  spaceId: string,
  patch: Partial<Omit<ActiveRecipeTemplate, 'spaceId' | 'updatedAt'>>,
): ActiveRecipeTemplate {
  const key = String(spaceId || '').trim()
  if (!key) throw new Error('缺公司空间 ID')
  const map = readActiveRecipeMap()
  const prev = map[key]
  const next: ActiveRecipeTemplate = {
    spaceId: key,
    id: String(patch.id ?? prev?.id ?? '').trim(),
    name: String(patch.name ?? prev?.name ?? '').trim().slice(0, 160),
    path: String(patch.path ?? prev?.path ?? '').trim(),
    width: Math.max(0, Math.round(Number(patch.width ?? prev?.width ?? 0) || 0)),
    height: Math.max(0, Math.round(Number(patch.height ?? prev?.height ?? 0) || 0)),
    duration: Math.max(0, Number(patch.duration ?? prev?.duration ?? 0) || 0),
    clipCount: Math.max(0, Math.round(Number(patch.clipCount ?? prev?.clipCount ?? 0) || 0)),
    textCount: Math.max(0, Math.round(Number(patch.textCount ?? prev?.textCount ?? 0) || 0)),
    hasMatte: Boolean(patch.hasMatte ?? prev?.hasMatte),
    subtitleStyle: String(patch.subtitleStyle ?? prev?.subtitleStyle ?? '').trim(),
    subtitleLabel: String(patch.subtitleLabel ?? prev?.subtitleLabel ?? '').trim().slice(0, 200),
    titleLabel: String(patch.titleLabel ?? prev?.titleLabel ?? '').trim().slice(0, 200),
    styleNotes: Array.isArray(patch.styleNotes)
      ? patch.styleNotes.map((v) => String(v || '').trim()).filter(Boolean).slice(0, 6)
      : (prev?.styleNotes || []),
    metaUsage: String(patch.metaUsage ?? prev?.metaUsage ?? '').trim().slice(0, 500),
    knowledge: String(patch.knowledge ?? prev?.knowledge ?? '').trim().slice(0, 2000),
    updatedAt: new Date().toISOString(),
  }
  if (!next.path) throw new Error('缺模板文件路径')
  map[key] = next
  map['*'] = next
  writeActiveRecipeMap(map)
  return next
}

export function formatActiveRecipeTemplateContext(spaceId: string): string {
  const tpl = getActiveRecipeTemplate(spaceId)
  if (!tpl) return ''
  const lines = [
    '### 当前公司已激活的精选版式模板（出片默认版式）',
    `- 模板：${tpl.name}（ID：${tpl.id || '未命名'}）`,
    `- 画幅：${tpl.width || '?'}×${tpl.height || '?'}`,
    `- 时长：约 ${tpl.duration || '?'} 秒；${tpl.clipCount || 0} 段素材；${tpl.textCount || 0} 条大字`,
    `- 大字：${tpl.titleLabel || '未标注'}`,
    `- 字幕：${tpl.subtitleLabel || '未标注'}`,
    `- 模板文件：${tpl.path}`,
  ]
  if (tpl.metaUsage) lines.push(`- 模板用法：${tpl.metaUsage}`)
  if (tpl.knowledge) lines.push(`- 模板规则：\n${tpl.knowledge}`)
  lines.push(
    `- 套用提示：用户给新素材时，优先用 dh_quick_edit（paths=新素材，subtitles=${tpl.subtitleStyle || '按模板字幕样式'}），标题/大字按上面的字体字号规则处理；模板文件只作规则来源，不要直接拿它渲染（演示素材可能已经清理）。`,
  )
  return lines.join('\n')
}

/**
 * 统一拼装「模板中心」与「当前激活版式模板」到单段系统提示词（order: 86），
 * 明确两层模板的优先级与协同规则，避免 AI 在版式规则与自增长工作流之间冲突。
 */
export function formatUnifiedTemplateContext(spaceId: string, spaceName: string): string {
  const workflowBlock = formatTemplateCenterContext(spaceId, spaceName)
  const activeRecipeBlock = formatActiveRecipeTemplateContext(spaceId)
  if (!activeRecipeBlock) return workflowBlock
  return [
    workflowBlock,
    '',
    activeRecipeBlock,
    '优先级与协同规则：用户说「用这个模板 / 按刚才选的模板 / 做一条」时，直接沿用上方已激活版式模板的画幅、大字、字幕与节奏规则，不要再反问；若同时命中上方某条自增长工作流模板的触发词，则用【版式模板】定字幕/大字/画幅，用【工作流模板】定制作步骤、代码动画与历史经验（lessons），两者互补协同。',
  ].join('\n')
}

export function registerTemplateCenterRoutes(deps: {
  register: (path: string, handler: (req: any, res: any) => void | Promise<void>) => (() => void) | undefined
  sendJson: (res: any, status: number, body: unknown) => void
  readJson: (req: any) => Promise<any>
  getActiveSpaceId: () => string
  isSpaceId: (id: string) => boolean
}) {
  const { register, sendJson, readJson, getActiveSpaceId, isSpaceId } = deps
  return [
    register('/digital-human-studio/templates', async (req, res) => {
      const q = queryParamsOf(req.url)
      const spaceQuery = String(q.get('space') || '').trim()
      const includeGlobal = q.get('includeGlobal') !== '0'
      const includeDisabled = q.get('includeDisabled') !== '0'
      const status = (q.get('status') || 'all') as TemplateStatus | 'all'
      const category = (q.get('category') || 'all') as TemplateCategory | 'all'
      const query = String(q.get('query') || '').trim()
      const items = listTemplates({
        spaceId: spaceQuery || undefined,
        includeGlobal,
        includeDisabled,
        status,
        category,
        query,
      })
      sendJson(res, 200, { success: true, dir: resolveTemplateDir(), items })
    }),

    register('/digital-human-studio/templates/get', async (req, res) => {
      const q = queryParamsOf(req.url)
      const id = String(q.get('id') || q.get('slug') || '').trim()
      const recordUse = q.get('recordUse') === '1'
      const item = getTemplate(id, { recordUse })
      if (!item) {
        sendJson(res, 404, { success: false, error: '模板不存在' })
        return
      }
      sendJson(res, 200, { success: true, item })
    }),

    register('/digital-human-studio/templates/save', async (req, res) => {
      if (String(req.method || 'GET').toUpperCase() !== 'POST') {
        sendJson(res, 405, { success: false, error: '用 POST' })
        return
      }
      const body: any = await readJson(req).catch(() => ({}))
      const name = String(body?.name || '').trim()
      if (!name) {
        sendJson(res, 400, { success: false, error: '缺模板名' })
        return
      }
      const hasPayload =
        (body?.recipe && typeof body.recipe === 'object') ||
        (Array.isArray(body?.steps) && body.steps.length > 0) ||
        (body?.codeAnim && typeof body.codeAnim === 'object') ||
        Boolean(String(body?.description || '').trim()) ||
        Boolean(body?.triggers)
      if (!hasPayload) {
        sendJson(res, 400, { success: false, error: '请至少提供制作步骤、recipe、动画骨架或模板说明' })
        return
      }
      try {
        const rawSpace = String(body?.spaceId || body?.space || '').trim()
        const spaceId = isSpaceId(rawSpace) ? rawSpace : getActiveSpaceId()
        const saved = saveWorkflowTemplate({
          id: body?.id || body?.slug,
          name,
          description: body?.description,
          category: body?.category,
          scope: body?.scope,
          spaceId,
          status: body?.status,
          triggers: body?.triggers,
          tags: body?.tags,
          steps: body?.steps,
          editableSlots: body?.editableSlots,
          codeAnim: body?.codeAnim,
          recipe: body?.recipe,
          coverUrl: body?.coverUrl,
          sourceWorkId: body?.sourceWorkId,
          lesson: body?.lesson,
          lessons: body?.lessons,
          createdBy: body?.createdBy === 'ai' ? 'ai' : 'user',
          from: body?.from,
        })
        sendJson(res, 200, {
          success: true,
          id: saved.id,
          slug: saved.slug,
          name: saved.name,
          slots: saved.slots,
          duration: saved.duration,
          item: saved,
          summary: toTemplateSummary(saved),
        })
      } catch (err: any) {
        sendJson(res, 500, { success: false, error: String(err?.message || err) })
      }
    }),

    register('/digital-human-studio/templates/evolve', async (req, res) => {
      if (String(req.method || 'GET').toUpperCase() !== 'POST') {
        sendJson(res, 405, { success: false, error: '用 POST' })
        return
      }
      const body: any = await readJson(req).catch(() => ({}))
      const id = String(body?.id || body?.slug || '').trim()
      if (!id) {
        sendJson(res, 400, { success: false, error: '缺少模板 id' })
        return
      }
      try {
        const updated = evolveWorkflowTemplate(id, {
          name: body?.name,
          description: body?.description,
          category: body?.category,
          scope: body?.scope,
          spaceId: body?.spaceId ?? body?.space,
          status: body?.status,
          triggers: body?.triggers,
          addTriggers: body?.addTriggers,
          tags: body?.tags,
          steps: body?.steps,
          editableSlots: body?.editableSlots,
          codeAnim: body?.codeAnim,
          recipe: body?.recipe,
          coverUrl: body?.coverUrl,
          lesson: body?.lesson,
        })
        sendJson(res, 200, { success: true, item: updated, summary: toTemplateSummary(updated) })
      } catch (err: any) {
        sendJson(res, 400, { success: false, error: String(err?.message || err) })
      }
    }),

    register('/digital-human-studio/templates/remove', async (req, res) => {
      if (String(req.method || 'GET').toUpperCase() !== 'POST') {
        sendJson(res, 405, { success: false, error: '用 POST' })
        return
      }
      const body: any = await readJson(req).catch(() => ({}))
      const id = String(body?.id || body?.slug || '').trim()
      if (!id) {
        sendJson(res, 400, { success: false, error: '缺少模板 id' })
        return
      }
      const ok = deleteWorkflowTemplate(id)
      if (!ok) {
        sendJson(res, 404, { success: false, error: '模板不存在' })
        return
      }
      sendJson(res, 200, { success: true, id })
    }),
  ]
}
