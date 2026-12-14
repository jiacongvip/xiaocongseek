// @ts-nocheck — 工作台「模板」：口播模板（EditTemplateSpec）+ 动画模板（341 代码动画 & 动态母版）+ 我的流程模板
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { DigitalHumanCodeAnimStudio } from './DigitalHumanCodeAnimStudio.tsx'
import css from './DigitalHumanTemplateCenter.module.css'

type TemplateScope = 'space' | 'global'
type TemplateStatus = 'active' | 'draft' | 'disabled'
type TemplateCategory = 'video' | 'code-anim' | 'digital-human' | 'mixcut' | 'copy' | 'other'
type MainTab = 'koubo' | 'animation' | 'custom'
type AnimSubTab = 'styles' | 'builtins'

type EditTemplateSummaryItem = {
  id: string
  displayNo: string
  name: string
  subtitle?: string
  description?: string
  tier: '精致' | '简易'
  category: string
  categoryLabel?: string
  tags: string[]
  industries?: string[]
  source: 'builtin' | 'custom' | 'community' | 'cloud'
  visibility?: string
  parentId?: string
  version: number
  author?: string
  updatedAt?: string
  contentHash?: string
  engineTheme: string
  posterBig: string
  posterSub?: string
  bgGradient: string
  accent: string
  coverImageUrl?: string
  previewVideoUrl?: string
  badge?: string
  bgmDefault: boolean
  removeSilenceDefault: boolean
  needsMatte: boolean
  layoutCount: number
  useCount: number
  featured?: boolean
}

type EditTemplateProtocolInfo = {
  schemaVersion: string
  provider: string
  storageDir?: string
}

type BuiltinTemplateItem = {
  id: string
  name: string
  shortDesc: string
  route: 'animation' | 'digital_human' | 'hybrid'
  bestFor?: string
  outputSpec?: string
}

type CatalogPreset = {
  id: string
  name: string
  note?: string
}

type CatalogFont = {
  id: string
  name: string
  note?: string
}

type TemplateStep = {
  order: number
  title: string
  tool?: string
  detail: string
  params?: Record<string, unknown>
}

type TemplateEditableSlot = {
  key: string
  label: string
  kind?: 'text' | 'animation' | 'media' | 'style' | 'number' | 'other'
  defaultValue?: string
  hint?: string
}

type TemplateCodeAnim = {
  styleId?: string
  orientation?: 'vertical' | 'horizontal'
  duration?: number
  htmlTemplate?: string
  note?: string
}

type TemplateLesson = {
  at: string
  note: string
  version: number
}

type TemplateSummary = {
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
  coverUrl: string
  sourceWorkId: string
  lessons: TemplateLesson[]
  version: number
  useCount: number
  lastUsedAt: string
  createdAt: string
  updatedAt: string
  createdBy: 'user' | 'ai'
  slots: number
  duration: number
  hasRecipe: boolean
  hasCodeAnim: boolean
  codeAnimStyleId: string
  stepCount: number
  lessonCount: number
}

type TemplateDetail = TemplateSummary & {
  codeAnim?: TemplateCodeAnim | null
  recipe?: Record<string, unknown> | null
}

type SpaceOption = {
  id: string
  name: string
}

type Props = {
  spaceId: string
  companyName: string
  spaces?: SpaceOption[]
  onSelectSpace?: (id: string) => void
  onAskAi?: (prompt: string) => void | Promise<unknown>
}

const ROUTE_LABELS: Record<string, string> = {
  animation: '纯代码动画',
  digital_human: '数字人口播',
  hybrid: '数字人 + 动效',
}

const CATEGORY_LABELS: Record<TemplateCategory, string> = {
  video: '综合视频',
  'code-anim': '代码动画',
  'digital-human': '数字人口播',
  mixcut: '混剪包装',
  copy: '文案脚本',
  other: '其他',
}

const STATUS_LABELS: Record<TemplateStatus, string> = {
  active: '已启用',
  draft: '待确认',
  disabled: '已停用',
}

const SLOT_KIND_LABELS: Record<string, string> = {
  text: '文案',
  animation: '动画',
  media: '素材',
  style: '样式',
  number: '数值',
  other: '参数',
}

function formatDate(iso?: string): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}

async function readJson(res: Response) {
  const value = await res.json().catch(() => ({}))
  return { res, value }
}

/**
 * Responsive 9:16 live animated iframe container that scales 1080x1920 cleanly to card width.
 */
function PhoneLiveFrame({ src, title }: { src: string; title: string }) {
  const boxRef = useRef<HTMLDivElement | null>(null)
  const [scale, setScale] = useState(0.22)

  useEffect(() => {
    const el = boxRef.current
    if (!el) return
    const update = () => {
      const w = el.clientWidth || 240
      setScale(w / 1080)
    }
    update()
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(update)
      ro.observe(el)
      return () => ro.disconnect()
    }
  }, [])

  return (
    <div ref={boxRef} style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
      <iframe
        src={src}
        title={title}
        className={css.phoneFrameScale}
        style={{ transform: `translateX(-50%) scale(${scale.toFixed(4)})` }}
      />
    </div>
  )
}

export function DigitalHumanTemplateCenter({
  spaceId,
  companyName,
  spaces,
  onSelectSpace,
  onAskAi,
}: Props) {
  const [mainTab, setMainTab] = useState<MainTab>('koubo')
  const [animSubTab, setAnimSubTab] = useState<AnimSubTab>('styles')

  // 口播模板协议库（支持分页索引、多维筛选、JSON 协议查看/编辑、派生与导入导出）
  const [editItems, setEditItems] = useState<EditTemplateSummaryItem[]>([])
  const [editTotal, setEditTotal] = useState(0)
  const [editPage, setEditPage] = useState(1)
  const editPageSize = 12
  const [editHasMore, setEditHasMore] = useState(false)
  const [editQuery, setEditQuery] = useState('')
  const [editTierFilter, setEditTierFilter] = useState<'' | '精致' | '简易'>('')
  const [editSourceFilter, setEditSourceFilter] = useState<'' | 'builtin' | 'custom' | 'imported' | 'ai_cloned' | 'cloud'>('')
  const [editLoading, setEditLoading] = useState(false)
  const [editSchemaInfo, setEditSchemaInfo] = useState<EditTemplateProtocolInfo | null>(null)
  const [editDetailSpec, setEditDetailSpec] = useState<any | null>(null)
  const [editDetailJson, setEditDetailJson] = useState('')
  const [editDetailOpen, setEditDetailOpen] = useState(false)
  const [editImportOpen, setEditImportOpen] = useState(false)
  const [editImportJson, setEditImportJson] = useState('')

  // 内置成片母版 (T1-T5) 与色卡/字体目录
  const [builtins, setBuiltins] = useState<BuiltinTemplateItem[]>([])
  const [presets, setPresets] = useState<CatalogPreset[]>([])
  const [fonts, setFonts] = useState<CatalogFont[]>([])
  const [previewBuiltin, setPreviewBuiltin] = useState<BuiltinTemplateItem | null>(null)
  const [previewPresetId, setPreviewPresetId] = useState('')
  const [previewFontId, setPreviewFontId] = useState('')
  const [previewCustomTitle, setPreviewCustomTitle] = useState('')

  // 我的模板库
  const [items, setItems] = useState<TemplateSummary[]>([])
  const [detail, setDetail] = useState<TemplateDetail | null>(null)
  const [detailOpen, setDetailOpen] = useState(false)
  const [scopeFilter, setScopeFilter] = useState<'all' | 'space' | 'global'>('all')
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  // 新建模板表单
  const [createOpen, setCreateOpen] = useState(false)
  const [draftName, setDraftName] = useState('')
  const [draftCategory, setDraftCategory] = useState<TemplateCategory>('video')
  const [draftScope, setDraftScope] = useState<TemplateScope>('space')
  const [draftTriggers, setDraftTriggers] = useState('')
  const [draftSlots, setDraftSlots] = useState('口播文案, 代码动画风格, 主色调')
  const [draftDesc, setDraftDesc] = useState('')
  const [draftStepsText, setDraftStepsText] = useState('')

  // 详情弹窗内快捷操作
  const [reuseNote, setReuseNote] = useState('')
  const [newTrigger, setNewTrigger] = useState('')
  const [newLesson, setNewLesson] = useState('')
  const live = useRef(true)

  const loadCatalog = useCallback(async () => {
    try {
      const params = new URLSearchParams()
      if (spaceId) params.set('space', spaceId)
      const { res, value } = await readJson(
        await fetch(`/digital-human-studio/quick-build/catalog?${params.toString()}`, { credentials: 'same-origin' }),
      )
      if (!live.current || !res.ok || value?.success === false) return
      if (Array.isArray(value?.templates)) setBuiltins(value.templates)
      if (Array.isArray(value?.presets)) setPresets(value.presets)
      if (Array.isArray(value?.fonts)) setFonts(value.fonts)
    } catch { /* ignore */ }
  }, [spaceId])

  const loadList = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams()
      if (spaceId) params.set('space', spaceId)
      params.set('includeGlobal', scopeFilter === 'space' ? '0' : '1')
      params.set('includeDisabled', '1')
      if (query.trim()) params.set('query', query.trim())
      const { res, value } = await readJson(
        await fetch(`/digital-human-studio/templates?${params.toString()}`, { credentials: 'same-origin' }),
      )
      if (!live.current) return
      if (!res.ok || value?.success === false) throw new Error(value?.error || '读取我的模板失败')
      let rows: TemplateSummary[] = Array.isArray(value?.items) ? value.items : []
      if (scopeFilter === 'global') rows = rows.filter((r) => r.scope === 'global')
      setItems(rows)
    } catch (e) {
      if (live.current) setError(e instanceof Error ? e.message : '读取我的模板失败')
    } finally {
      if (live.current) setLoading(false)
    }
  }, [spaceId, scopeFilter, query])

  const loadEditTemplates = useCallback(async (targetPage = editPage) => {
    setEditLoading(true)
    try {
      const params = new URLSearchParams()
      params.set('kind', 'koubo')
      params.set('page', String(targetPage))
      params.set('pageSize', String(editPageSize))
      params.set('sort', 'featured')
      if (spaceId) params.set('space', spaceId)
      if (editQuery.trim()) params.set('q', editQuery.trim())
      if (editTierFilter) params.set('tier', editTierFilter)
      if (editSourceFilter) params.set('source', editSourceFilter)
      const { res, value } = await readJson(
        await fetch(`/digital-human-studio/edit-templates?${params.toString()}`, { credentials: 'same-origin' }),
      )
      if (!live.current) return
      if (!res.ok || value?.success === false) throw new Error(value?.error || '读取剪辑模板库失败')
      setEditItems(Array.isArray(value?.items) ? value.items : [])
      setEditTotal(Number(value?.total || 0))
      setEditHasMore(Boolean(value?.hasMore))
      if (value?.schemaVersion || value?.provider) {
        setEditSchemaInfo((prev) => ({
          schemaVersion: String(value.schemaVersion || prev?.schemaVersion || '1.0.0'),
          provider: String(value.provider || prev?.provider || 'local-file-indexed'),
          storageDir: prev?.storageDir,
        }))
      }
    } catch (e) {
      if (live.current) setError(e instanceof Error ? e.message : '读取剪辑模板库失败')
    } finally {
      if (live.current) setEditLoading(false)
    }
  }, [spaceId, editPage, editQuery, editTierFilter, editSourceFilter])

  const loadEditSchema = useCallback(async () => {
    try {
      const { res, value } = await readJson(
        await fetch('/digital-human-studio/edit-templates/schema', { credentials: 'same-origin' }),
      )
      if (!live.current || !res.ok || value?.success === false || !value?.schema) return
      setEditSchemaInfo({
        schemaVersion: String(value.schema.schemaVersion || '1.0.0'),
        provider: String(value.schema.provider || 'local-file-indexed'),
        storageDir: value.schema.storageDir ? String(value.schema.storageDir) : undefined,
      })
    } catch { /* ignore */ }
  }, [])

  const openEditTemplateDetail = useCallback(async (id: string) => {
    setError('')
    setNotice('')
    try {
      const { res, value } = await readJson(
        await fetch(`/digital-human-studio/edit-templates/get?id=${encodeURIComponent(id)}`, { credentials: 'same-origin' }),
      )
      if (!live.current) return
      if (!res.ok || value?.success === false || !value?.spec) throw new Error(value?.error || '读取剪辑模板协议失败')
      setEditDetailSpec(value.spec)
      setEditDetailJson(JSON.stringify(value.spec, null, 2))
      setEditDetailOpen(true)
    } catch (e) {
      if (live.current) setError(e instanceof Error ? e.message : '读取剪辑模板协议失败')
    }
  }, [])

  const handleSaveEditTemplateJson = async () => {
    if (!editDetailJson.trim() || busy) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const parsed = JSON.parse(editDetailJson)
      const { res, value } = await readJson(
        await fetch('/digital-human-studio/edit-templates', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ action: 'save', spec: parsed }),
        }),
      )
      if (!res.ok || value?.success === false) throw new Error(value?.error || '保存剪辑模板协议失败')
      setEditDetailSpec(value.spec)
      setEditDetailJson(JSON.stringify(value.spec, null, 2))
      setNotice(`已校验并保存剪辑模板「${value.spec?.name || value.spec?.id}」（v${value.spec?.version || 1}）。`)
      await loadEditTemplates(editPage)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'JSON 语法或协议校验失败')
    } finally {
      setBusy(false)
    }
  }

  const handleDuplicateEditTemplate = async (sourceId: string, sourceName?: string) => {
    if (busy) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const { res, value } = await readJson(
        await fetch('/digital-human-studio/edit-templates', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({
            action: 'duplicate',
            id: sourceId,
            name: sourceName ? `${sourceName} · 派生` : undefined,
            spaceId: spaceId || undefined,
          }),
        }),
      )
      if (!res.ok || value?.success === false || !value?.spec) throw new Error(value?.error || '派生剪辑模板失败')
      setEditDetailSpec(value.spec)
      setEditDetailJson(JSON.stringify(value.spec, null, 2))
      setEditDetailOpen(true)
      setNotice(`已派生新剪辑模板「${value.spec.name}」（ID：${value.spec.id}）。`)
      setEditPage(1)
      await loadEditTemplates(1)
    } catch (e) {
      setError(e instanceof Error ? e.message : '派生剪辑模板失败')
    } finally {
      setBusy(false)
    }
  }

  const handleDeleteEditTemplate = async (spec: any) => {
    if (!spec?.id || busy) return
    if (spec.source === 'builtin') {
      setError('官方内置模板不可直接删除，请先「复制派生」后编辑自定义副本。')
      return
    }
    if (!window.confirm(`确定删除剪辑模板「${spec.name || spec.id}」？`)) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const { res, value } = await readJson(
        await fetch('/digital-human-studio/edit-templates', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ action: 'delete', id: spec.id }),
        }),
      )
      if (!res.ok || value?.success === false) throw new Error(value?.error || '删除剪辑模板失败')
      setEditDetailOpen(false)
      setEditDetailSpec(null)
      setNotice(`已删除剪辑模板「${spec.name || spec.id}」。`)
      await loadEditTemplates(editPage)
    } catch (e) {
      setError(e instanceof Error ? e.message : '删除剪辑模板失败')
    } finally {
      setBusy(false)
    }
  }

  const handleExportEditTemplateJson = (spec: any) => {
    if (!spec) return
    const blob = new Blob([JSON.stringify(spec, null, 2)], { type: 'application/json;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${spec.id || 'edit-template'}.json`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    setNotice(`已导出协议文件 ${spec.id || 'edit-template'}.json。`)
  }

  const handleImportEditTemplateJson = async () => {
    if (!editImportJson.trim() || busy) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const parsed = JSON.parse(editImportJson)
      const { res, value } = await readJson(
        await fetch('/digital-human-studio/edit-templates', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ action: 'import', spec: parsed }),
        }),
      )
      if (!res.ok || value?.success === false) throw new Error(value?.error || '导入剪辑模板协议失败')
      setEditImportOpen(false)
      setEditImportJson('')
      const importedList = Array.isArray(value?.specs) ? value.specs : (value?.spec ? [value.spec] : [])
      const firstSpec = importedList[0]
      setNotice(importedList.length > 1
        ? `已批量导入 ${importedList.length} 个剪辑模板。`
        : `已导入剪辑模板「${firstSpec?.name || firstSpec?.id || '新模板'}」。`)
      setEditPage(1)
      await loadEditTemplates(1)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'JSON 格式或协议校验失败')
    } finally {
      setBusy(false)
    }
  }

  const openCustomDetail = useCallback(async (id: string) => {
    setError('')
    setReuseNote('')
    setNewTrigger('')
    setNewLesson('')
    try {
      const { res, value } = await readJson(
        await fetch(`/digital-human-studio/templates/get?id=${encodeURIComponent(id)}`, { credentials: 'same-origin' }),
      )
      if (!live.current) return
      if (!res.ok || value?.success === false) throw new Error(value?.error || '读取模板详情失败')
      setDetail(value.item as TemplateDetail)
      setDetailOpen(true)
    } catch (e) {
      if (live.current) setError(e instanceof Error ? e.message : '读取模板详情失败')
    }
  }, [])

  useEffect(() => {
    live.current = true
    void loadCatalog()
    void loadList()
    void loadEditSchema()
    return () => {
      live.current = false
    }
  }, [loadCatalog, loadList, loadEditSchema])

  useEffect(() => {
    void loadEditTemplates(editPage)
  }, [loadEditTemplates, editPage])

  const handleUseBuiltin = async (tpl: BuiltinTemplateItem, presetId?: string, fontId?: string, customTitle?: string) => {
    if (!onAskAi) return
    const presetName = presetId ? presets.find((p) => p.id === presetId)?.name : ''
    const fontName = fontId ? fonts.find((f) => f.id === fontId)?.name : ''
    const prompt = [
      `请使用内置母版「${tpl.name}」（${tpl.id}）为「${companyName || '当前公司'}」制作一条竖屏短视频。`,
      customTitle?.trim() ? `主题参考：${customTitle.trim()}` : '',
      presetName ? `视觉色卡：${presetName}` : '',
      fontName ? `字幕字体：${fontName}` : '',
      `请先给我确认选题与口播分段脚本，确认后再渲染成片。`,
    ].filter(Boolean).join('\n')
    try {
      await onAskAi(prompt)
      setPreviewBuiltin(null)
      setNotice(`已带入母版「${tpl.name}」打开 AI 创作对话。`)
    } catch (e) {
      setError(e instanceof Error ? e.message : '打开 AI 对话失败')
    }
  }

  const handleCreate = async () => {
    const name = draftName.trim()
    if (!name || busy) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const triggers = draftTriggers.split(/[,，、\n]+/).map((s) => s.trim()).filter(Boolean)
      const editableSlots = draftSlots
        .split(/[,，、\n]+/)
        .map((s) => s.trim())
        .filter(Boolean)
        .map((label) => ({
          label,
          kind: /动画|特效|动效/.test(label)
            ? 'animation'
            : /文案|口播|标题|字幕/.test(label)
              ? 'text'
              : /素材|视频|图片|音频/.test(label)
                ? 'media'
                : /色|样式|字体|风格/.test(label)
                  ? 'style'
                  : 'other',
        }))
      const steps = draftStepsText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map((detailLine, idx) => ({ order: idx + 1, title: `步骤 ${idx + 1}`, detail: detailLine }))

      const { res, value } = await readJson(
        await fetch('/digital-human-studio/templates/save', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({
            name,
            category: draftCategory,
            scope: draftScope,
            spaceId,
            status: 'active',
            description: draftDesc.trim() || `${name} 可复用制作模板`,
            triggers: triggers.length ? triggers : [name],
            editableSlots,
            steps,
            createdBy: 'user',
          }),
        }),
      )
      if (!res.ok || value?.success === false) throw new Error(value?.error || '创建模板失败')
      setDraftName('')
      setDraftTriggers('')
      setDraftDesc('')
      setDraftStepsText('')
      setCreateOpen(false)
      setNotice(`已存入模板「${name}」。`)
      await loadList()
    } catch (e) {
      setError(e instanceof Error ? e.message : '创建模板失败')
    } finally {
      setBusy(false)
    }
  }

  const evolveActive = async (patch: Record<string, unknown>, okMsg: string) => {
    if (!detail || busy) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const { res, value } = await readJson(
        await fetch('/digital-human-studio/templates/evolve', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ id: detail.id, ...patch }),
        }),
      )
      if (!res.ok || value?.success === false) throw new Error(value?.error || '更新模板失败')
      setDetail(value.item as TemplateDetail)
      setNotice(okMsg)
      await loadList()
    } catch (e) {
      setError(e instanceof Error ? e.message : '更新模板失败')
    } finally {
      setBusy(false)
    }
  }

  const handleDelete = async () => {
    if (!detail || busy) return
    if (!window.confirm(`确定删除模板「${detail.name}」？`)) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const { res, value } = await readJson(
        await fetch('/digital-human-studio/templates/remove', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ id: detail.id }),
        }),
      )
      if (!res.ok || value?.success === false) throw new Error(value?.error || '删除模板失败')
      setNotice(`已删除模板「${detail.name}」。`)
      setDetail(null)
      setDetailOpen(false)
      await loadList()
    } catch (e) {
      setError(e instanceof Error ? e.message : '删除模板失败')
    } finally {
      setBusy(false)
    }
  }

  const handleReuseCustom = async (tpl: TemplateSummary, note?: string) => {
    if (!onAskAi) return
    const slotLines = tpl.editableSlots?.length
      ? tpl.editableSlots.map((s, idx) => `${idx + 1}. ${s.label}${s.hint ? `（${s.hint}）` : ''}`).join('\n')
      : '1. 本次要替换的文案 / 动画样式 / 素材'
    const prompt = [
      `请使用我的模板「${tpl.name}」（ID：${tpl.id}）帮我做一条新视频。`,
      `1. 先调用 dh_template_get(id="${tpl.id}") 读取完整制作步骤与样式；`,
      `2. 保持模板结构和风格不变，本次替换内容：`,
      note?.trim() ? note.trim() : slotLines,
    ].join('\n')
    try {
      await onAskAi(prompt)
      setDetailOpen(false)
      setNotice(`已带入模板「${tpl.name}」打开 AI 创作对话。`)
    } catch (e) {
      setError(e instanceof Error ? e.message : '打开 AI 对话失败')
    }
  }

  const modalPreviewSrc = useMemo(() => {
    if (!previewBuiltin) return ''
    const params = new URLSearchParams()
    params.set('templateId', previewBuiltin.id)
    if (previewPresetId) params.set('presetId', previewPresetId)
    if (previewFontId) params.set('fontId', previewFontId)
    if (previewCustomTitle.trim()) params.set('title', previewCustomTitle.trim())
    if (companyName) params.set('companyName', companyName)
    return `/digital-human-studio/quick-build/template-preview?${params.toString()}`
  }, [previewBuiltin, previewPresetId, previewFontId, previewCustomTitle, companyName])

  return (
    <section className={css.root} aria-label="模板中心">
      {error ? <p className={css.bannerErr} role="alert">{error}</p> : null}
      {notice ? <p className={css.bannerOk} role="status">{notice}</p> : null}

      <div className={css.pageHead}>
        <div className={css.pageTitle}>
          <h1>模板</h1>
          <p>按创作形态分为「口播模板」「动画模板」与「我的流程模板」，统一协议索引，支持参考视频 AI 复刻。</p>
        </div>
        <div className={css.toolTabs} role="tablist" aria-label="模板大类">
          <button
            type="button"
            role="tab"
            aria-selected={mainTab === 'koubo'}
            className={mainTab === 'koubo' ? `${css.toolTab} ${css.toolTabOn}` : css.toolTab}
            onClick={() => setMainTab('koubo')}
          >
            口播模板（{editTotal || 12}）
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mainTab === 'animation'}
            className={mainTab === 'animation' ? `${css.toolTab} ${css.toolTabOn}` : css.toolTab}
            onClick={() => setMainTab('animation')}
          >
            动画模板（341+）
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mainTab === 'custom'}
            className={mainTab === 'custom' ? `${css.toolTab} ${css.toolTabOn}` : css.toolTab}
            onClick={() => setMainTab('custom')}
          >
            我的流程模板（{items.length}）
          </button>
        </div>
      </div>

      {/* Tab 0: 口播模板（EditTemplateSpec v1.0.0，真人/数字人口播包装） */}
      {mainTab === 'koubo' ? (
        <>
          <div className={css.topBar}>
            <div className={css.topLeft}>
              <div className={css.toolTabs} role="tablist" aria-label="剪辑模板档位">
                {([
                  ['', '全部'],
                  ['精致', '精致'],
                  ['简易', '简易'],
                ] as const).map(([val, label]) => (
                  <button
                    key={val || 'all'}
                    type="button"
                    role="tab"
                    aria-selected={editTierFilter === val}
                    className={editTierFilter === val ? `${css.toolTab} ${css.toolTabOn}` : css.toolTab}
                    onClick={() => {
                      setEditTierFilter(val)
                      setEditPage(1)
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <select
                className={css.select}
                aria-label="来源筛选"
                value={editSourceFilter}
                onChange={(e) => {
                  setEditSourceFilter(e.target.value as '' | 'builtin' | 'custom' | 'imported' | 'ai_cloned' | 'cloud')
                  setEditPage(1)
                }}
              >
                <option value="">全部来源</option>
                <option value="builtin">官方内置</option>
                <option value="custom">自定义派生</option>
                <option value="imported">JSON 导入</option>
                <option value="ai_cloned">AI 拆解</option>
                <option value="cloud">云端市场</option>
              </select>
              <input
                className={css.searchInput}
                value={editQuery}
                onChange={(e) => {
                  setEditQuery(e.target.value)
                  setEditPage(1)
                }}
                placeholder="搜索口播模板名称、标签或引擎主题"
                aria-label="搜索口播模板"
              />
            </div>
            <div className={css.topRight}>
              {editSchemaInfo ? (
                <span className={css.pill} title={editSchemaInfo.storageDir || ''}>
                  口播协议 v{editSchemaInfo.schemaVersion}
                </span>
              ) : null}
              {onAskAi ? (
                <button
                  type="button"
                  className={css.primary}
                  onClick={() => void onAskAi(`我想给「${companyName || '当前公司'}」新建一套专属口播模板。请先加载 edit-template-clone 技能，我马上发参考视频（或链接）和风格要求给你，帮我拆解并入库。`)}
                >
                  + 参考视频建模板
                </button>
              ) : null}
              <button type="button" className={css.ghost} onClick={() => setEditImportOpen(true)}>
                导入 JSON
              </button>
              <button type="button" className={css.ghost} disabled={editLoading} onClick={() => void loadEditTemplates(editPage)}>
                {editLoading ? '刷新中…' : '刷新'}
              </button>
            </div>
          </div>

          {editItems.length === 0 ? (
            <div className={css.emptyBox}>
              <b>{editLoading ? '正在加载剪辑模板索引…' : '没有匹配的剪辑模板'}</b>
              <small>可调整筛选条件，或点击右上角「导入 JSON」新增符合 EditTemplateSpec 协议的剪辑模板。</small>
            </div>
          ) : (
            <div className={css.galleryGrid}>
              {editItems.map((tpl) => (
                <article key={tpl.id} className={css.visualCard}>
                  <div
                    className={css.posterStage}
                    style={{ background: tpl.coverImageUrl || tpl.previewVideoUrl ? undefined : tpl.bgGradient }}
                    onClick={() => void openEditTemplateDetail(tpl.id)}
                  >
                    {tpl.previewVideoUrl ? (
                      <video
                        src={tpl.previewVideoUrl}
                        className={css.posterCoverImg}
                        autoPlay
                        muted
                        loop
                        playsInline
                        preload='metadata'
                      />
                    ) : tpl.coverImageUrl ? (
                      <img src={tpl.coverImageUrl} alt={tpl.name} className={css.posterCoverImg} />
                    ) : null}
                    {tpl.coverImageUrl || tpl.previewVideoUrl ? (
                      <div
                        style={{
                          position: 'absolute',
                          inset: 0,
                          zIndex: 1,
                          background:
                            'linear-gradient(180deg, rgba(0,0,0,0.52) 0%, rgba(0,0,0,0.12) 38%, rgba(0,0,0,0.72) 100%)',
                        }}
                      />
                    ) : null}
                    <div style={{ position: 'relative', zIndex: 2, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span className={css.stageBadge} style={{ position: 'static', borderColor: tpl.accent }}>
                        {tpl.displayNo} · {tpl.tier}
                      </span>
                      <span className={tpl.source === 'builtin' ? css.pill : `${css.pill} ${css.pillOk}`}>
                        {tpl.source === 'builtin' ? '内置' : '自定义'}
                      </span>
                    </div>
                    <div className={css.posterTitle} style={{ fontSize: 22 }}>
                      {tpl.posterBig || tpl.name}
                      {tpl.posterSub ? (
                        <div style={{ fontSize: 12, fontWeight: 400, opacity: 0.82, marginTop: 6 }}>{tpl.posterSub}</div>
                      ) : null}
                    </div>
                    <div className={css.posterFoot}>
                      <span>{tpl.engineTheme} · {tpl.layoutCount} 种镜头</span>
                      <span>复用 {tpl.useCount} 次</span>
                    </div>
                  </div>
                  <div className={css.visualCardBody}>
                    <h3 className={css.visualCardTitle}>{tpl.name}</h3>
                    <p className={css.visualCardSub}>{tpl.description || tpl.subtitle || '点击查看完整 JSON 协议与参数'}</p>
                    <div className={css.visualCardActions}>
                      <button type="button" className={css.ghost} onClick={() => void openEditTemplateDetail(tpl.id)}>
                        查看/编辑协议
                      </button>
                      <button
                        type="button"
                        className={css.primary}
                        disabled={busy}
                        onClick={() => void handleDuplicateEditTemplate(tpl.id, tpl.name)}
                      >
                        复制派生
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}

          {editTotal > editPageSize ? (
            <div className={css.topBar} style={{ marginTop: 14 }}>
              <div className={css.topLeft}>
                <small>第 {editPage} 页 · 共 {editTotal} 个剪辑模板（按需分页索引）</small>
              </div>
              <div className={css.topRight}>
                <button
                  type="button"
                  className={css.ghost}
                  disabled={editPage <= 1 || editLoading}
                  onClick={() => setEditPage((p) => Math.max(1, p - 1))}
                >
                  上一页
                </button>
                <button
                  type="button"
                  className={css.ghost}
                  disabled={!editHasMore || editLoading}
                  onClick={() => setEditPage((p) => p + 1)}
                >
                  下一页
                </button>
              </div>
            </div>
          ) : null}
        </>
      ) : mainTab === 'animation' ? (
        /* Tab 1: 动画模板 — 341 套代码动画风格库 + 9:16 实时动态成片母版 */
        <>
          <div className={css.topBar}>
            <div className={css.topLeft}>
              <div className={css.toolTabs} role="tablist" aria-label="动画模板视图">
                <button
                  type="button"
                  role="tab"
                  aria-selected={animSubTab === 'styles'}
                  className={animSubTab === 'styles' ? `${css.toolTab} ${css.toolTabOn}` : css.toolTab}
                  onClick={() => setAnimSubTab('styles')}
                >
                  代码动画风格（341）
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={animSubTab === 'builtins'}
                  className={animSubTab === 'builtins' ? `${css.toolTab} ${css.toolTabOn}` : css.toolTab}
                  onClick={() => setAnimSubTab('builtins')}
                >
                  9:16 动态成片母版（{builtins.length || 5}）
                </button>
              </div>
            </div>
            <div className={css.topRight}>
              {onAskAi ? (
                <button
                  type="button"
                  className={css.primary}
                  onClick={() => void onAskAi(`我想给「${companyName || '当前公司'}」用代码动画风格做一条 9:16 竖屏动画短视频，请先推荐 2-3 种最适合我们行业的动画模板风格。`)}
                >
                  让 AI 推荐动画风格
                </button>
              ) : null}
            </div>
          </div>
          {animSubTab === 'styles' ? (
            <DigitalHumanCodeAnimStudio
              spaceId={spaceId}
              companyName={companyName}
              onAskAi={onAskAi}
            />
          ) : (
        <div className={css.galleryGrid}>
          {builtins.map((tpl) => {
            const cardParams = new URLSearchParams()
            cardParams.set('templateId', tpl.id)
            if (companyName) cardParams.set('companyName', companyName)
            const cardSrc = `/digital-human-studio/quick-build/template-preview?${cardParams.toString()}`
            return (
              <article key={tpl.id} className={css.visualCard}>
                <div
                  className={css.phoneStage}
                  onClick={() => {
                    setPreviewBuiltin(tpl)
                    setPreviewPresetId('')
                    setPreviewFontId('')
                    setPreviewCustomTitle('')
                  }}
                >
                  <span className={css.stageBadge}>{ROUTE_LABELS[tpl.route] || '视频母版'}</span>
                  <PhoneLiveFrame src={cardSrc} title={tpl.name} />
                  <div className={css.stageHoverMask}>
                    <span className={css.stageHoverBtn}>放大预览 · 试色卡/字体</span>
                  </div>
                </div>
                <div className={css.visualCardBody}>
                  <h3 className={css.visualCardTitle}>{tpl.name}</h3>
                  <p className={css.visualCardSub}>{tpl.shortDesc}</p>
                  <div className={css.visualCardActions}>
                    <button
                      type="button"
                      className={css.ghost}
                      onClick={() => {
                        setPreviewBuiltin(tpl)
                        setPreviewPresetId('')
                        setPreviewFontId('')
                        setPreviewCustomTitle('')
                      }}
                    >
                      放大预览
                    </button>
                    <button
                      type="button"
                      className={css.primary}
                      disabled={!onAskAi}
                      onClick={() => void handleUseBuiltin(tpl)}
                    >
                      用这个做
                    </button>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
          )}
        </>
      ) : (
        /* Tab 2: 我的流程模板 — 跨步骤 SOP 视觉卡片画廊 + 详情弹窗 */
        <>
          <div className={css.topBar}>
            <div className={css.topLeft}>
              {spaces && spaces.length > 1 && onSelectSpace ? (
                <select
                  className={css.select}
                  aria-label="切换公司"
                  value={spaceId}
                  onChange={(e) => onSelectSpace(e.target.value)}
                >
                  {spaces.map((item) => (
                    <option key={item.id} value={item.id}>{item.name}</option>
                  ))}
                </select>
              ) : (
                <span className={css.companyBadge}>{companyName || '当前公司'}</span>
              )}

              <div className={css.toolTabs} role="tablist" aria-label="作用域筛选">
                {([
                  ['all', '全部'],
                  ['space', '本公司'],
                  ['global', '全局通用'],
                ] as const).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    role="tab"
                    aria-selected={scopeFilter === val}
                    className={scopeFilter === val ? `${css.toolTab} ${css.toolTabOn}` : css.toolTab}
                    onClick={() => setScopeFilter(val)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <input
                className={css.searchInput}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜索我的模板名称或关键词"
                aria-label="搜索模板"
              />
            </div>

            <div className={css.topRight}>
              <button type="button" className={css.ghost} disabled={loading} onClick={() => void loadList()}>
                {loading ? '刷新中…' : '刷新'}
              </button>
              <button type="button" className={css.primary} onClick={() => setCreateOpen((v) => !v)}>
                {createOpen ? '收起新建' : '+ 新建模板'}
              </button>
            </div>
          </div>

          {createOpen ? (
            <div className={css.createCard}>
              <div className={css.createGrid}>
                <label className={css.field}>
                  <span>模板名称 *</span>
                  <input
                    className={css.input}
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    placeholder="例如：老板观点红标题口播"
                  />
                </label>
                <label className={css.field}>
                  <span>触发关键词（逗号隔开）</span>
                  <input
                    className={css.input}
                    value={draftTriggers}
                    onChange={(e) => setDraftTriggers(e.target.value)}
                    placeholder="例如：观点红标题, 老板口播模板"
                  />
                </label>
                <label className={css.field}>
                  <span>分类</span>
                  <select
                    className={css.select}
                    value={draftCategory}
                    onChange={(e) => setDraftCategory(e.target.value as TemplateCategory)}
                  >
                    {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                </label>
                <label className={css.field}>
                  <span>作用域</span>
                  <select
                    className={css.select}
                    value={draftScope}
                    onChange={(e) => setDraftScope(e.target.value as TemplateScope)}
                  >
                    <option value="space">仅当前公司（{companyName || '当前公司'}）</option>
                    <option value="global">全局通用（所有公司可用）</option>
                  </select>
                </label>
              </div>
              <label className={css.field}>
                <span>模板说明</span>
                <input
                  className={css.input}
                  value={draftDesc}
                  onChange={(e) => setDraftDesc(e.target.value)}
                  placeholder="一句话说明成片效果与适用场景"
                />
              </label>
              <label className={css.field}>
                <span>制作步骤（每行一步）</span>
                <textarea
                  className={css.textarea}
                  value={draftStepsText}
                  onChange={(e) => setDraftStepsText(e.target.value)}
                  placeholder={'1. 按公司档案写 45 秒口播稿\n2. 套用固定字幕样式与背景音乐生成 9:16 成片'}
                />
              </label>
              <div className={css.topRight}>
                <button type="button" className={css.ghost} onClick={() => setCreateOpen(false)}>取消</button>
                <button type="button" className={css.primary} disabled={busy || !draftName.trim()} onClick={() => void handleCreate()}>
                  {busy ? '保存中…' : '保存模板'}
                </button>
              </div>
            </div>
          ) : null}

          {items.length === 0 ? (
            <div className={css.emptyBox}>
              <b>还没有保存过自定义模板</b>
              <small>
                在对话里做好一条满意的视频后，跟 AI 说「把这个效果存成我的模板」，就会自动沉淀到这里，下次直接一键复用。
              </small>
              <div className={css.topRight}>
                <button type="button" className={css.primary} onClick={() => setCreateOpen(true)}>+ 新建模板</button>
                {onAskAi ? (
                  <button
                    type="button"
                    className={css.ghost}
                    onClick={() => void onAskAi('帮我把最近一次满意的视频制作流程总结成一个可复用模板，存进模板中心。')}
                  >
                    让 AI 沉淀现有流程
                  </button>
                ) : null}
              </div>
            </div>
          ) : (
            <div className={css.galleryGrid}>
              {items.map((tpl) => (
                <article key={tpl.id} className={css.visualCard}>
                  <div className={css.posterStage} onClick={() => void openCustomDetail(tpl.id)}>
                    {tpl.coverUrl ? (
                      <img src={tpl.coverUrl} alt={tpl.name} className={css.posterCoverImg} />
                    ) : null}
                    <div style={{ position: 'relative', zIndex: 2, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span className={css.stageBadge} style={{ position: 'static' }}>
                        {CATEGORY_LABELS[tpl.category] || '自定义'}
                      </span>
                      <span
                        className={
                          tpl.status === 'active'
                            ? `${css.pill} ${css.pillOk}`
                            : tpl.status === 'draft'
                              ? `${css.pill} ${css.pillWarn}`
                              : css.pill
                        }
                      >
                        {STATUS_LABELS[tpl.status] || tpl.status}
                      </span>
                    </div>
                    <div className={css.posterTitle}>{tpl.name}</div>
                    <div className={css.posterFoot}>
                      <span>{tpl.scope === 'global' ? '全局通用' : '本公司'} · v{tpl.version}</span>
                      <span>复用 {tpl.useCount} 次</span>
                    </div>
                  </div>
                  <div className={css.visualCardBody}>
                    <h3 className={css.visualCardTitle}>{tpl.name}</h3>
                    <p className={css.visualCardSub}>{tpl.description || '点击查看制作步骤或直接套用'}</p>
                    <div className={css.visualCardActions}>
                      <button type="button" className={css.ghost} onClick={() => void openCustomDetail(tpl.id)}>
                        详情设置
                      </button>
                      <button
                        type="button"
                        className={css.primary}
                        disabled={!onAskAi}
                        onClick={() => void handleReuseCustom(tpl)}
                      >
                        用此模板
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}

      {/* 剪辑模板协议详情 & JSON 编辑器弹窗 */}
      {editDetailOpen && editDetailSpec ? (
        <div className={css.modalBackdrop} onClick={() => setEditDetailOpen(false)}>
          <div className={css.detailModal} onClick={(e) => e.stopPropagation()} style={{ maxWidth: 860 }}>
            <header className={css.detailHead}>
              <div className={css.detailHeadTitle}>
                <h2>
                  {editDetailSpec.name}
                  <span className={css.pill}>{editDetailSpec.tier || '精致'}</span>
                  <span className={css.pill}>v{editDetailSpec.version || 1}</span>
                  <span className={css.pill}>协议 {editDetailSpec.schemaVersion || '1.0.0'}</span>
                </h2>
                <small>
                  ID：{editDetailSpec.id} · 引擎：{editDetailSpec.render?.engineTheme || '—'} · 哈希：{String(editDetailSpec.contentHash || '').slice(0, 12) || '—'}
                  {editDetailSpec.parentId ? ` · 派生自 ${editDetailSpec.parentId}` : ''}
                </small>
                {editDetailSpec.description ? <p className={css.tplDesc}>{editDetailSpec.description}</p> : null}
              </div>
              <div className={css.topRight}>
                <button type="button" className={css.ghost} disabled={busy} onClick={() => void handleDuplicateEditTemplate(editDetailSpec.id, editDetailSpec.name)}>
                  复制派生
                </button>
                <button type="button" className={css.ghost} onClick={() => handleExportEditTemplateJson(editDetailSpec)}>
                  导出 JSON
                </button>
                {editDetailSpec.source !== 'builtin' ? (
                  <button type="button" className={`${css.ghost} ${css.ghostDanger}`} disabled={busy} onClick={() => void handleDeleteEditTemplate(editDetailSpec)}>
                    删除
                  </button>
                ) : null}
                <button type="button" className={css.ghost} onClick={() => setEditDetailOpen(false)}>
                  关闭
                </button>
              </div>
            </header>

            <div className={css.section}>
              <div className={css.sectionHead}>
                <b>协议摘要</b>
                <small>{editSchemaInfo?.storageDir ? `落盘目录：${editSchemaInfo.storageDir}` : '本地按需索引存储'}</small>
              </div>
              <div className={css.pillRow}>
                <span className={css.pill}>分类：{editDetailSpec.category || '—'}</span>
                <span className={css.pill}>镜头原语：{Array.isArray(editDetailSpec.director?.supportedLayouts) ? editDetailSpec.director.supportedLayouts.length : 0} 种</span>
                <span className={css.pill}>默认配乐：{editDetailSpec.audio?.bgmDefault === false ? '关' : '开'}</span>
                <span className={css.pill}>去气口：{editDetailSpec.audio?.removeSilenceDefault ? '开' : '关'}</span>
                <span className={css.pill}>人像抠像：{editDetailSpec.director?.needsMatte ? '需要' : '无需'}</span>
              </div>
            </div>

            <div className={css.section}>
              <div className={css.sectionHead}>
                <b>声明式模板协议（EditTemplateSpec JSON）</b>
                <small>修改后点击「校验并保存协议」立即生效并自动重建索引与内容哈希</small>
              </div>
              <textarea
                className={css.textarea}
                rows={18}
                value={editDetailJson}
                onChange={(e) => setEditDetailJson(e.target.value)}
                style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: 12, lineHeight: 1.5 }}
              />
              <div className={css.topRight} style={{ marginTop: 10 }}>
                <button type="button" className={css.ghost} onClick={() => setEditDetailJson(JSON.stringify(editDetailSpec, null, 2))}>
                  还原未保存改动
                </button>
                <button type="button" className={css.primary} disabled={busy} onClick={() => void handleSaveEditTemplateJson()}>
                  {busy ? '校验保存中…' : '校验并保存协议'}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* 导入剪辑模板 JSON 弹窗 */}
      {editImportOpen ? (
        <div className={css.modalBackdrop} onClick={() => setEditImportOpen(false)}>
          <div className={css.detailModal} onClick={(e) => e.stopPropagation()} style={{ maxWidth: 720 }}>
            <header className={css.detailHead}>
              <div className={css.detailHeadTitle}>
                <h2>导入剪辑模板协议（EditTemplateSpec JSON）</h2>
                <small>粘贴单个符合 EditTemplateSpec v1.0.0 规范的 JSON，自动校验并写入索引库</small>
              </div>
              <button type="button" className={css.ghost} onClick={() => setEditImportOpen(false)}>
                关闭
              </button>
            </header>
            <div className={css.section}>
              <textarea
                className={css.textarea}
                rows={14}
                value={editImportJson}
                onChange={(e) => setEditImportJson(e.target.value)}
                placeholder={'{\n  "schemaVersion": "1.0.0",\n  "id": "my_custom_tpl",\n  "name": "我的自定义剪辑模板",\n  "render": { "engineTheme": "collage_vlog" }\n}'}
                style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: 12, lineHeight: 1.5 }}
              />
              <div className={css.topRight} style={{ marginTop: 10 }}>
                <button type="button" className={css.ghost} onClick={() => setEditImportOpen(false)}>
                  取消
                </button>
                <button type="button" className={css.primary} disabled={busy || !editImportJson.trim()} onClick={() => void handleImportEditTemplateJson()}>
                  {busy ? '导入中…' : '校验并导入'}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* 内置母版放大预览 & 实时试色卡/字体弹窗 */}
      {previewBuiltin ? (
        <div className={css.modalBackdrop} onClick={() => setPreviewBuiltin(null)}>
          <div className={css.previewModal} onClick={(e) => e.stopPropagation()}>
            <div className={css.previewPhoneBig}>
              <iframe
                key={modalPreviewSrc}
                src={modalPreviewSrc}
                title={previewBuiltin.name}
                className={css.previewIframeBig}
              />
            </div>
            <div className={css.previewSide}>
              <div className={css.previewSideHead}>
                <div>
                  <h2>{previewBuiltin.name}</h2>
                  <p className={css.previewSideDesc}>{previewBuiltin.shortDesc}</p>
                </div>
                <button type="button" className={css.ghost} onClick={() => setPreviewBuiltin(null)}>
                  关闭
                </button>
              </div>

              {previewBuiltin.bestFor ? (
                <div className={css.field}>
                  <span>适用场景</span>
                  <div style={{ fontSize: 13, color: 'var(--ink)' }}>{previewBuiltin.bestFor}</div>
                </div>
              ) : null}

              <label className={css.field}>
                <span>实时切换视觉色卡</span>
                <select
                  className={css.select}
                  value={previewPresetId}
                  onChange={(e) => setPreviewPresetId(e.target.value)}
                >
                  <option value="">母版默认配色</option>
                  {presets.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </label>

              <label className={css.field}>
                <span>实时切换字幕字体</span>
                <select
                  className={css.select}
                  value={previewFontId}
                  onChange={(e) => setPreviewFontId(e.target.value)}
                >
                  <option value="">系统默认黑体</option>
                  {fonts.map((f) => (
                    <option key={f.id} value={f.id}>{f.name}</option>
                  ))}
                </select>
              </label>

              <label className={css.field}>
                <span>输入你的标题试看效果（选填）</span>
                <input
                  className={css.input}
                  value={previewCustomTitle}
                  onChange={(e) => setPreviewCustomTitle(e.target.value)}
                  placeholder="输入任意标题，左侧实时看排版效果…"
                />
              </label>

              <div className={css.previewSideFoot}>
                <button type="button" className={css.ghost} onClick={() => setPreviewBuiltin(null)}>
                  再看看别的
                </button>
                <button
                  type="button"
                  className={css.primary}
                  disabled={!onAskAi}
                  onClick={() => void handleUseBuiltin(previewBuiltin, previewPresetId, previewFontId, previewCustomTitle)}
                >
                  用这套效果做视频
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* 我的模板详情与高级设置弹窗 */}
      {detailOpen && detail ? (
        <div className={css.modalBackdrop} onClick={() => setDetailOpen(false)}>
          <div className={css.detailModal} onClick={(e) => e.stopPropagation()}>
            <header className={css.detailHead}>
              <div className={css.detailHeadTitle}>
                <h2>
                  {detail.name}
                  <span className={detail.status === 'active' ? `${css.pill} ${css.pillOk}` : detail.status === 'draft' ? `${css.pill} ${css.pillWarn}` : css.pill}>
                    {STATUS_LABELS[detail.status]}
                  </span>
                  <span className={css.pill}>v{detail.version}</span>
                </h2>
                <small>
                  复用 {detail.useCount} 次 · 更新于 {formatDate(detail.updatedAt)}
                </small>
                {detail.description ? <p className={css.tplDesc}>{detail.description}</p> : null}
              </div>

              <div className={css.topRight}>
                {detail.status !== 'active' ? (
                  <button
                    type="button"
                    className={css.primary}
                    disabled={busy}
                    onClick={() => void evolveActive({ status: 'active' }, '模板已启用。')}
                  >
                    启用
                  </button>
                ) : (
                  <button
                    type="button"
                    className={css.ghost}
                    disabled={busy}
                    onClick={() => void evolveActive({ status: 'disabled' }, '模板已停用。')}
                  >
                    停用
                  </button>
                )}
                <button
                  type="button"
                  className={css.ghost}
                  disabled={busy}
                  onClick={() =>
                    void evolveActive(
                      {
                        scope: detail.scope === 'global' ? 'space' : 'global',
                        spaceId: detail.scope === 'global' ? spaceId : '',
                      },
                      detail.scope === 'global' ? '已切换为当前公司专属。' : '已设为全局通用。',
                    )
                  }
                >
                  {detail.scope === 'global' ? '改为本公司' : '设为全局通用'}
                </button>
                <button type="button" className={`${css.ghost} ${css.ghostDanger}`} disabled={busy} onClick={() => void handleDelete()}>
                  删除
                </button>
                <button type="button" className={css.ghost} onClick={() => setDetailOpen(false)}>
                  关闭
                </button>
              </div>
            </header>

            <div className={css.reuseBox}>
              <div className={css.reuseBoxHead}>
                <b>一键套用此模板</b>
                <button
                  type="button"
                  className={css.primary}
                  disabled={!onAskAi}
                  onClick={() => void handleReuseCustom(detail, reuseNote)}
                >
                  用此模板创作
                </button>
              </div>
              <textarea
                className={css.textarea}
                rows={2}
                value={reuseNote}
                onChange={(e) => setReuseNote(e.target.value)}
                placeholder="可选：写一句这次想换什么主题或文案，留空则沿用默认结构"
              />
            </div>

            <div className={css.section}>
              <div className={css.sectionHead}>
                <b>触发关键词</b>
                <small>对话里提到这些词时 AI 会自动调用本模板</small>
              </div>
              <div className={css.pillRow}>
                {detail.triggers.map((kw) => (
                  <span key={kw} className={css.triggerPill}>
                    #{kw}
                    <button
                      type="button"
                      title="移除"
                      disabled={busy}
                      onClick={() => void evolveActive({ triggers: detail.triggers.filter((item) => item !== kw) }, `已移除「${kw}」。`)}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
              <div className={css.inlineAddRow}>
                <input
                  className={css.input}
                  value={newTrigger}
                  onChange={(e) => setNewTrigger(e.target.value)}
                  placeholder="新增触发词（多个用逗号隔开）"
                />
                <button
                  type="button"
                  className={css.ghost}
                  disabled={busy || !newTrigger.trim()}
                  onClick={() => {
                    const kw = newTrigger.trim()
                    if (!kw) return
                    setNewTrigger('')
                    void evolveActive({ addTriggers: kw }, `已添加触发词「${kw}」。`)
                  }}
                >
                  添加
                </button>
              </div>
            </div>

            {detail.editableSlots.length > 0 ? (
              <div className={css.section}>
                <div className={css.sectionHead}>
                  <b>可替换内容</b>
                  <small>{detail.editableSlots.length} 项</small>
                </div>
                <div className={css.slotGrid}>
                  {detail.editableSlots.map((slot) => (
                    <div key={slot.key} className={css.slotCard}>
                      <div className={css.slotCardTop}>
                        <b>{slot.label}</b>
                        <span className={css.pill}>{SLOT_KIND_LABELS[slot.kind || 'other'] || '参数'}</span>
                      </div>
                      {slot.hint ? <small>{slot.hint}</small> : null}
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            {detail.steps.length > 0 ? (
              <div className={css.section}>
                <div className={css.sectionHead}>
                  <b>制作步骤</b>
                  <small>共 {detail.steps.length} 步</small>
                </div>
                <div className={css.stepList}>
                  {detail.steps.map((step, idx) => (
                    <div key={`${step.order}-${idx}`} className={css.stepRow}>
                      <span className={css.stepNum}>{step.order || idx + 1}</span>
                      <div className={css.stepBody}>
                        <div className={css.stepBodyTop}><b>{step.title}</b></div>
                        <p>{step.detail}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            <div className={css.section}>
              <div className={css.sectionHead}>
                <b>优化记录（v{detail.version}）</b>
              </div>
              {detail.lessons.length > 0 ? (
                <div className={css.lessonList}>
                  {detail.lessons.map((item, idx) => (
                    <div key={`${item.at}-${idx}`} className={css.lessonRow}>
                      <span>v{item.version} · {item.note}</span>
                      <small>{formatDate(item.at)}</small>
                    </div>
                  ))}
                </div>
              ) : null}
              <div className={css.inlineAddRow}>
                <input
                  className={css.input}
                  value={newLesson}
                  onChange={(e) => setNewLesson(e.target.value)}
                  placeholder="补充一条效果偏好或注意事项"
                />
                <button
                  type="button"
                  className={css.ghost}
                  disabled={busy || !newLesson.trim()}
                  onClick={() => {
                    const text = newLesson.trim()
                    if (!text) return
                    setNewLesson('')
                    void evolveActive({ lesson: text }, '已记录优化偏好。')
                  }}
                >
                  追加
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  )
}
