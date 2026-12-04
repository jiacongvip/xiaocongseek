// @ts-nocheck — 工作台「模板中心」：AI 自增长任务模板库
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import css from './DigitalHumanTemplateCenter.module.css'

type TemplateScope = 'space' | 'global'
type TemplateStatus = 'active' | 'draft' | 'disabled'
type TemplateCategory = 'video' | 'code-anim' | 'digital-human' | 'mixcut' | 'copy' | 'other'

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

export function DigitalHumanTemplateCenter({
  spaceId,
  companyName,
  spaces,
  onSelectSpace,
  onAskAi,
}: Props) {
  const [items, setItems] = useState<TemplateSummary[]>([])
  const [selectedId, setSelectedId] = useState('')
  const [detail, setDetail] = useState<TemplateDetail | null>(null)
  const [scopeFilter, setScopeFilter] = useState<'all' | 'space' | 'global'>('all')
  const [statusFilter, setStatusFilter] = useState<'all' | TemplateStatus>('all')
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

  // 详情内快捷操作
  const [reuseNote, setReuseNote] = useState('')
  const [newTrigger, setNewTrigger] = useState('')
  const [newLesson, setNewLesson] = useState('')
  const live = useRef(true)

  const loadList = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams()
      if (spaceId) params.set('space', spaceId)
      params.set('includeGlobal', scopeFilter === 'space' ? '0' : '1')
      params.set('includeDisabled', '1')
      if (statusFilter !== 'all') params.set('status', statusFilter)
      if (query.trim()) params.set('query', query.trim())
      const { res, value } = await readJson(
        await fetch(`/digital-human-studio/templates?${params.toString()}`, { credentials: 'same-origin' }),
      )
      if (!live.current) return
      if (!res.ok || value?.success === false) throw new Error(value?.error || '读取模板中心失败')
      let rows: TemplateSummary[] = Array.isArray(value?.items) ? value.items : []
      if (scopeFilter === 'global') rows = rows.filter((r) => r.scope === 'global')
      setItems(rows)
      setSelectedId((curr) => (curr && rows.some((r) => r.id === curr) ? curr : rows[0]?.id || ''))
    } catch (e) {
      if (live.current) setError(e instanceof Error ? e.message : '读取模板中心失败')
    } finally {
      if (live.current) setLoading(false)
    }
  }, [spaceId, scopeFilter, statusFilter, query])

  const loadDetail = useCallback(async (id: string) => {
    if (!id) {
      setDetail(null)
      return
    }
    try {
      const { res, value } = await readJson(
        await fetch(`/digital-human-studio/templates/get?id=${encodeURIComponent(id)}`, { credentials: 'same-origin' }),
      )
      if (!live.current) return
      if (!res.ok || value?.success === false) {
        setDetail(null)
        return
      }
      setDetail(value.item as TemplateDetail)
    } catch {
      if (live.current) setDetail(null)
    }
  }, [])

  useEffect(() => {
    live.current = true
    void loadList()
    return () => {
      live.current = false
    }
  }, [loadList])

  useEffect(() => {
    setReuseNote('')
    setNewTrigger('')
    setNewLesson('')
    void loadDetail(selectedId)
  }, [selectedId, loadDetail])

  const handleCreate = async () => {
    const name = draftName.trim()
    if (!name || busy) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const triggers = draftTriggers
        .split(/[,，、\n]+/)
        .map((s) => s.trim())
        .filter(Boolean)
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
        .map((detailLine, idx) => ({
          order: idx + 1,
          title: `步骤 ${idx + 1}`,
          detail: detailLine,
        }))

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
      setNotice(`已存入模板「${name}」，AI 对话里提到触发词就会自动命中。`)
      await loadList()
      if (value?.id) setSelectedId(value.id)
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
    if (!window.confirm(`确定删除模板「${detail.name}」？删除后 AI 将不再命中此模板。`)) return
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
      setSelectedId('')
      await loadList()
    } catch (e) {
      setError(e instanceof Error ? e.message : '删除模板失败')
    } finally {
      setBusy(false)
    }
  }

  const handleReuseWithAi = async () => {
    if (!detail || !onAskAi) return
    const slotLines = detail.editableSlots.length
      ? detail.editableSlots.map((s, idx) => `${idx + 1}. ${s.label}${s.hint ? `（${s.hint}）` : ''}`).join('\n')
      : '1. 本次要替换的文案 / 动画样式 / 素材'
    const prompt = [
      `请使用模板中心里的模板「${detail.name}」（ID：${detail.id}）帮我直接做一条新内容。`,
      ``,
      `执行要求：`,
      `1. 先调用 dh_template_get(id="${detail.id}") 读取完整制作步骤、动画骨架、剪辑参数和历史经验（lessons）；`,
      `2. 严格沿用模板里的固定流程与样式，不要重头另起炉灶；`,
      `3. 本次只替换以下内容：`,
      reuseNote.trim() ? reuseNote.trim() : slotLines,
      ``,
      `如果这次微调后的效果更好，做完后可以顺手用 dh_template_evolve 把新经验沉淀回这个模板。`,
    ].join('\n')
    try {
      await onAskAi(prompt)
      setNotice('已新开 AI 对话并预填模板复用指令，确认要改的动画或文案后点发送即可。')
    } catch (e) {
      setError(e instanceof Error ? e.message : '打开 AI 对话失败')
    }
  }

  const activeCount = useMemo(() => items.filter((i) => i.status === 'active').length, [items])
  const draftCount = useMemo(() => items.filter((i) => i.status === 'draft').length, [items])

  return (
    <section className={css.root} aria-label="模板中心">
      {error ? <p className={css.bannerErr} role="alert">{error}</p> : null}
      {notice ? <p className={css.bannerOk} role="status">{notice}</p> : null}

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
              ['all', '全部可见'],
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

          <div className={css.toolTabs} role="tablist" aria-label="状态筛选">
            {([
              ['all', `全部 ${items.length}`],
              ['active', `已启用 ${activeCount}`],
              ['draft', `待确认 ${draftCount}`],
              ['disabled', '已停用'],
            ] as const).map(([val, label]) => (
              <button
                key={val}
                type="button"
                role="tab"
                aria-selected={statusFilter === val}
                className={statusFilter === val ? `${css.toolTab} ${css.toolTabOn}` : css.toolTab}
                onClick={() => setStatusFilter(val)}
              >
                {label}
              </button>
            ))}
          </div>

          <input
            className={css.searchInput}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜模板名 / 触发词 / 动画风格"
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
                placeholder="例如：老板观点红标题口播 + L42 数据插片"
              />
            </label>
            <label className={css.field}>
              <span>触发关键词（逗号隔开，AI 看到这些词自动提取模板）</span>
              <input
                className={css.input}
                value={draftTriggers}
                onChange={(e) => setDraftTriggers(e.target.value)}
                placeholder="例如：观点红标题, 老板口播模板, 数据对比动画"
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
            <span>下次复用只改哪些槽位（逗号隔开）</span>
            <input
              className={css.input}
              value={draftSlots}
              onChange={(e) => setDraftSlots(e.target.value)}
              placeholder="例如：口播文案, 代码动画风格, 片头大字, 实拍素材"
            />
          </label>
          <label className={css.field}>
            <span>模板说明</span>
            <input
              className={css.input}
              value={draftDesc}
              onChange={(e) => setDraftDesc(e.target.value)}
              placeholder="一句话说明产出效果、画幅和适用场景"
            />
          </label>
          <label className={css.field}>
            <span>制作过程步骤（每行一步）</span>
            <textarea
              className={css.textarea}
              value={draftStepsText}
              onChange={(e) => setDraftStepsText(e.target.value)}
              placeholder={'1. 按公司档案写 45 秒观点口播稿并配音\n2. 中段用 L42 风格生成 5 秒数据对比代码动画插片\n3. 合成为 9:16 成片，配关键词标色字幕与自动轻快 BGM'}
            />
          </label>
          <div className={css.topRight}>
            <button type="button" className={css.ghost} onClick={() => setCreateOpen(false)}>取消</button>
            <button type="button" className={css.primary} disabled={busy || !draftName.trim()} onClick={() => void handleCreate()}>
              {busy ? '保存中…' : '存入模板中心'}
            </button>
          </div>
        </div>
      ) : null}

      {items.length === 0 ? (
        <div className={css.emptyBox}>
          <b>模板中心还是空的</b>
          <small>
            在对话里做好一条满意的视频或代码动画后，直接跟 AI 说「把这个过程做成模板，触发词叫 XXX」，AI 就会自动把步骤、动画骨架和可替换槽位存到这里。下次提到触发词，AI 会自动提取出来复用。
          </small>
          <div className={css.topRight}>
            <button type="button" className={css.primary} onClick={() => setCreateOpen(true)}>+ 手动建第一个模板</button>
            {onAskAi ? (
              <button
                type="button"
                className={css.ghost}
                onClick={() => void onAskAi('帮我把最近一次满意的视频制作流程总结成一个可复用模板，设好触发词和下次只改动画/文案的可替换槽位，然后调用 dh_template_save 存进模板中心。')}
              >
                让 AI 沉淀现有流程
              </button>
            ) : null}
          </div>
        </div>
      ) : (
        <div className={css.layout}>
          <aside className={css.listCol} aria-label="模板列表">
            {items.map((tpl) => {
              const on = tpl.id === selectedId
              return (
                <article
                  key={tpl.id}
                  className={on ? `${css.tplCard} ${css.tplCardOn}` : css.tplCard}
                  onClick={() => setSelectedId(tpl.id)}
                >
                  <div className={css.tplCardTop}>
                    <b>{tpl.name}</b>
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
                  {tpl.description ? <p className={css.tplDesc}>{tpl.description}</p> : null}
                  {tpl.triggers.length > 0 ? (
                    <div className={css.pillRow}>
                      {tpl.triggers.slice(0, 4).map((kw) => (
                        <span key={kw} className={css.pill}>#{kw}</span>
                      ))}
                    </div>
                  ) : null}
                  <div className={css.cardFoot}>
                    <span>
                      {tpl.scope === 'global' ? '全局' : '本公司'} · {CATEGORY_LABELS[tpl.category] || tpl.category} · v{tpl.version}
                    </span>
                    <span>复用 {tpl.useCount} 次</span>
                  </div>
                </article>
              )
            })}
          </aside>

          {detail ? (
            <div className={css.detailCol}>
              <header className={css.detailHead}>
                <div className={css.detailHeadTitle}>
                  <h2>
                    {detail.name}
                    <span className={detail.status === 'active' ? `${css.pill} ${css.pillOk}` : detail.status === 'draft' ? `${css.pill} ${css.pillWarn}` : css.pill}>
                      {STATUS_LABELS[detail.status]}
                    </span>
                    <span className={css.pill}>v{detail.version}</span>
                    <span className={css.pill}>{detail.scope === 'global' ? '全局通用' : '本公司专属'}</span>
                    {detail.createdBy === 'ai' ? <span className={css.pill}>AI 沉淀</span> : null}
                  </h2>
                  <small>
                    ID: {detail.id} · 复用 {detail.useCount} 次 · 更新于 {formatDate(detail.updatedAt)}
                  </small>
                  {detail.description ? <p className={css.tplDesc}>{detail.description}</p> : null}
                </div>

                <div className={css.topRight}>
                  {detail.status !== 'active' ? (
                    <button
                      type="button"
                      className={css.primary}
                      disabled={busy}
                      onClick={() => void evolveActive({ status: 'active' }, '模板已启用，AI 将按触发词自动命中。')}
                    >
                      启用模板
                    </button>
                  ) : (
                    <button
                      type="button"
                      className={css.ghost}
                      disabled={busy}
                      onClick={() => void evolveActive({ status: 'disabled' }, '模板已停用，AI 暂不会自动命中。')}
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
                        detail.scope === 'global' ? '已切换为当前公司专属模板。' : '已设为全局通用模板，所有公司都能命中。',
                      )
                    }
                  >
                    {detail.scope === 'global' ? '改为本公司' : '设为全局通用'}
                  </button>
                  <button type="button" className={`${css.ghost} ${css.ghostDanger}`} disabled={busy} onClick={() => void handleDelete()}>
                    删除
                  </button>
                </div>
              </header>

              <div className={css.reuseBox}>
                <div className={css.reuseBoxHead}>
                  <b>一键复用（只改这次要换的动画或文案）</b>
                  <button
                    type="button"
                    className={css.primary}
                    disabled={!onAskAi}
                    onClick={() => void handleReuseWithAi()}
                  >
                    用此模板创作 →
                  </button>
                </div>
                <textarea
                  className={css.textarea}
                  rows={2}
                  value={reuseNote}
                  onChange={(e) => setReuseNote(e.target.value)}
                  placeholder="可选：写一句这次要改什么，例如「把中段动画换成 L42 数据柱状图，口播主题改成新品发布」；留空则按可替换槽位预填"
                />
              </div>

              <div className={css.section}>
                <div className={css.sectionHead}>
                  <b>触发关键词（AI 自动唤醒条件）</b>
                  <small>对话里提到任意触发词，AI 自动提取本模板</small>
                </div>
                <div className={css.pillRow}>
                  {detail.triggers.length === 0 ? (
                    <span className={css.pill}>暂未设置触发词</span>
                  ) : (
                    detail.triggers.map((kw) => (
                      <span key={kw} className={css.triggerPill}>
                        #{kw}
                        <button
                          type="button"
                          title="移除触发词"
                          disabled={busy}
                          onClick={() =>
                            void evolveActive(
                              { triggers: detail.triggers.filter((item) => item !== kw) },
                              `已移除触发词「${kw}」。`,
                            )
                          }
                        >
                          ×
                        </button>
                      </span>
                    ))
                  )}
                </div>
                <div className={css.inlineAddRow}>
                  <input
                    className={css.input}
                    value={newTrigger}
                    onChange={(e) => setNewTrigger(e.target.value)}
                    placeholder="新增触发词（多个用逗号隔开），如：数据对比片头, 红标题口播"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && newTrigger.trim()) {
                        const kw = newTrigger.trim()
                        setNewTrigger('')
                        void evolveActive({ addTriggers: kw }, `已添加触发词「${kw}」。`)
                      }
                    }}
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
                    添加触发词
                  </button>
                </div>
              </div>

              {detail.editableSlots.length > 0 ? (
                <div className={css.section}>
                  <div className={css.sectionHead}>
                    <b>可替换槽位（下次复用只改这里）</b>
                    <small>{detail.editableSlots.length} 个可变项</small>
                  </div>
                  <div className={css.slotGrid}>
                    {detail.editableSlots.map((slot) => (
                      <div key={slot.key} className={css.slotCard}>
                        <div className={css.slotCardTop}>
                          <b>{slot.label}</b>
                          <span className={css.pill}>{SLOT_KIND_LABELS[slot.kind || 'other'] || '参数'}</span>
                        </div>
                        {slot.defaultValue ? <small>默认：{slot.defaultValue}</small> : null}
                        {slot.hint ? <small>{slot.hint}</small> : null}
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              {detail.steps.length > 0 ? (
                <div className={css.section}>
                  <div className={css.sectionHead}>
                    <b>制作过程骨架</b>
                    <small>共 {detail.steps.length} 步</small>
                  </div>
                  <div className={css.stepList}>
                    {detail.steps.map((step, idx) => (
                      <div key={`${step.order}-${idx}`} className={css.stepRow}>
                        <span className={css.stepNum}>{step.order || idx + 1}</span>
                        <div className={css.stepBody}>
                          <div className={css.stepBodyTop}>
                            <b>{step.title}</b>
                            {step.tool ? <span className={css.pill}>{step.tool}</span> : null}
                          </div>
                          <p>{step.detail}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              {detail.codeAnim ? (
                <div className={css.section}>
                  <div className={css.sectionHead}>
                    <b>代码动画骨架</b>
                    <small>
                      {[
                        detail.codeAnim.styleId ? `风格 ${detail.codeAnim.styleId}` : '',
                        detail.codeAnim.orientation === 'horizontal' ? '横屏 16:9' : detail.codeAnim.orientation === 'vertical' ? '竖屏 9:16' : '',
                        detail.codeAnim.duration ? `${detail.codeAnim.duration}s` : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </small>
                  </div>
                  {detail.codeAnim.note ? <p className={css.tplDesc}>{detail.codeAnim.note}</p> : null}
                  {detail.codeAnim.htmlTemplate ? (
                    <details>
                      <summary style={{ cursor: 'pointer', fontSize: 12, color: 'var(--ink2)' }}>
                        查看已保存的 HTML 动画骨架（{detail.codeAnim.htmlTemplate.length} 字符）
                      </summary>
                      <pre className={css.codePreview}>{detail.codeAnim.htmlTemplate.slice(0, 4000)}</pre>
                    </details>
                  ) : null}
                </div>
              ) : null}

              {detail.recipe ? (
                <div className={css.section}>
                  <div className={css.sectionHead}>
                    <b>剪辑配方骨架（Recipe）</b>
                    <small>{detail.slots ? `${detail.slots} 个素材槽` : '已绑定配方'}</small>
                  </div>
                  <details>
                    <summary style={{ cursor: 'pointer', fontSize: 12, color: 'var(--ink2)' }}>
                      查看已脱敏的 Recipe JSON
                    </summary>
                    <pre className={css.codePreview}>{JSON.stringify(detail.recipe, null, 2).slice(0, 4000)}</pre>
                  </details>
                </div>
              ) : null}

              <div className={css.section}>
                <div className={css.sectionHead}>
                  <b>AI 自动学习经验（v{detail.version}）</b>
                  <small>每次复用调优后不断积累，下次自动避坑</small>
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
                ) : (
                  <small style={{ color: 'var(--ink3)', fontSize: 12 }}>还没有沉淀经验，下面可手动补一条或让 AI 复用后自动追加。</small>
                )}
                <div className={css.inlineAddRow}>
                  <input
                    className={css.input}
                    value={newLesson}
                    onChange={(e) => setNewLesson(e.target.value)}
                    placeholder="追加一条经验/偏好，如：中段动画控制在 4 秒内，字幕必须用 anim_pill"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && newLesson.trim()) {
                        const text = newLesson.trim()
                        setNewLesson('')
                        void evolveActive({ lesson: text }, '已记录经验，模板版本已升级。')
                      }
                    }}
                  />
                  <button
                    type="button"
                    className={css.ghost}
                    disabled={busy || !newLesson.trim()}
                    onClick={() => {
                      const text = newLesson.trim()
                      if (!text) return
                      setNewLesson('')
                      void evolveActive({ lesson: text }, '已记录经验，模板版本已升级。')
                    }}
                  >
                    追加经验
                  </button>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      )}
    </section>
  )
}
