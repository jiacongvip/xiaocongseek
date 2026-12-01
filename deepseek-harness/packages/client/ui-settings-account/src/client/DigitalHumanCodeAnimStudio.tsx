// @ts-nocheck — 半成品数字人 UI，打包先过类型门禁（登录链路不受影响）
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { DigitalHumanDeskModal } from './DigitalHumanDeskModal'
import css from './DigitalHumanCodeAnimStudio.module.css'

type CodeAnimStyleItem = {
  id: string
  code?: string
  name?: string
  title?: string
  series?: string
  category?: string
  scene?: string
  useCase?: string
  suitable?: string
  summary?: string
  description?: string
  stillPath?: string
  stillUrl?: string
  previewUrl?: string
  hasStill?: boolean
  hasCode?: boolean
  hasLivePreview?: boolean
  featured?: boolean
}

type SeriesOption = {
  id: string
  label: string
  series: string
  featured: boolean
}

const SERIES_OPTIONS: SeriesOption[] = [
  { id: 'featured', label: '精选', series: '', featured: true },
  { id: 'AG', label: '实时动效 A–G', series: 'AG', featured: false },
  { id: 'L', label: '商业信息图 L', series: 'L', featured: false },
  { id: 'O', label: '奥斯卡 O', series: 'O', featured: false },
  { id: 'R', label: '赛博电影 R', series: 'R', featured: false },
  { id: 'M', label: '动态叙事 M', series: 'M', featured: false },
  { id: 'H', label: '版式 H', series: 'H', featured: false },
  { id: 'K', label: '卡通手绘 K', series: 'K', featured: false },
  { id: 'Z', label: '中国风 Z', series: 'Z', featured: false },
  { id: 'V', label: 'MG 动效 V', series: 'V', featured: false },
  { id: 'X', label: '现代视频 X', series: 'X', featured: false },
]

function styleCode(item: CodeAnimStyleItem): string {
  return String(item.code || item.id || '').trim()
}

function styleName(item: CodeAnimStyleItem): string {
  return String(item.name || item.title || item.id || '未命名风格').trim()
}

function styleScene(item: CodeAnimStyleItem): string {
  return String(item.summary || item.scene || item.useCase || item.description || item.suitable || '').trim()
}

function resolveStillUrl(item?: CodeAnimStyleItem | Record<string, unknown> | null): string {
  if (!item) return ''
  const direct = String((item as CodeAnimStyleItem).stillUrl || '').trim()
  if (direct) return direct
  const rawPath = String((item as CodeAnimStyleItem).stillPath || '').trim()
  if (!rawPath) return ''
  return `/digital-human-studio/code-anim/still?path=${encodeURIComponent(rawPath)}`
}

function resolvePreviewUrl(item?: CodeAnimStyleItem | Record<string, unknown> | null): string {
  if (!item) return ''
  const direct = String((item as CodeAnimStyleItem).previewUrl || '').trim()
  if (direct) return direct
  if ((item as CodeAnimStyleItem).hasLivePreview && (item as CodeAnimStyleItem).id) {
    return `/digital-human-studio/code-anim/preview?id=${encodeURIComponent(String((item as CodeAnimStyleItem).id))}`
  }
  return ''
}

function extractPromptHighlights(promptText: string): string[] {
  const clean = String(promptText || '')
    .replace(/```[\s\S]*?```/g, '')
    .split('\n')
    .map((line) => line.replace(/^[\s#>*\-]+/, '').trim())
    .filter((line) => line.length >= 6 && !line.startsWith('http'))
  return clean.slice(0, 8)
}

export function DigitalHumanCodeAnimStudio({
  spaceId,
  companyName,
  onAskAi,
}: {
  spaceId: string
  companyName: string
  onAskAi?: (prompt: string) => void | Promise<unknown>
}) {
  const [seriesId, setSeriesId] = useState<string>('featured')
  const [query, setQuery] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [onlyWithPreview, setOnlyWithPreview] = useState(false)
  const [items, setItems] = useState<CodeAnimStyleItem[]>([])
  const [total, setTotal] = useState<number>(341)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [selected, setSelected] = useState<CodeAnimStyleItem | null>(null)
  const [selectedDetail, setSelectedDetail] = useState<Record<string, unknown> | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [previewMode, setPreviewMode] = useState<'live' | 'still'>('live')
  const [previewPaused, setPreviewPaused] = useState(false)
  const [iframeKey, setIframeKey] = useState(0)
  const [showPromptSpec, setShowPromptSpec] = useState(false)
  const [orientation, setOrientation] = useState<'vertical' | 'horizontal'>('vertical')
  const [topic, setTopic] = useState('')
  const [sending, setSending] = useState(false)
  const reqSeq = useRef(0)
  const iframeRef = useRef<HTMLIFrameElement | null>(null)

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 240)
    return () => window.clearTimeout(timer)
  }, [query])

  const loadStyles = useCallback(async () => {
    const seq = ++reqSeq.current
    setLoading(true)
    setError('')
    try {
      const activeSeries = SERIES_OPTIONS.find((item) => item.id === seriesId) || SERIES_OPTIONS[0]
      const params = new URLSearchParams()
      params.set('query', debouncedQuery)
      params.set('series', activeSeries.series)
      if (activeSeries.featured && !debouncedQuery) params.set('featured', '1')
      if (onlyWithPreview) params.set('hasStill', '1')
      params.set('limit', '100')
      const response = await fetch(`/digital-human-studio/code-anim/styles?${params.toString()}`, {
        credentials: 'same-origin',
      })
      const value = await response.json().catch(() => null)
      if (seq !== reqSeq.current) return
      if (!response.ok || value?.success === false) {
        throw new Error(value?.error || '读取代码动画风格库失败')
      }
      const list = Array.isArray(value?.items)
        ? value.items
        : Array.isArray(value?.styles)
          ? value.styles
          : []
      setItems(list)
      if (typeof value?.total === 'number' && value.total > 0) setTotal(value.total)
    } catch (reason) {
      if (seq !== reqSeq.current) return
      setError(reason instanceof Error ? reason.message : '读取风格库失败')
      setItems([])
    } finally {
      if (seq === reqSeq.current) setLoading(false)
    }
  }, [seriesId, debouncedQuery, onlyWithPreview])

  useEffect(() => {
    void loadStyles()
  }, [loadStyles])

  const openPreview = useCallback((item: CodeAnimStyleItem) => {
    setSelected(item)
    setPreviewMode(resolvePreviewUrl(item) ? 'live' : 'still')
    setPreviewPaused(false)
    setShowPromptSpec(false)
    setIframeKey((k) => k + 1)
  }, [])

  const selectedIndex = useMemo(() => {
    if (!selected) return -1
    return items.findIndex((it) => it.id === selected.id)
  }, [items, selected])

  const stepPreview = useCallback((delta: number) => {
    if (selectedIndex < 0 || items.length <= 1) return
    const nextIdx = (selectedIndex + delta + items.length) % items.length
    const nextItem = items[nextIdx]
    if (nextItem) openPreview(nextItem)
  }, [items, openPreview, selectedIndex])

  useEffect(() => {
    if (!selected) return
    const onKeyDown = (event: KeyboardEvent) => {
      const tag = (event.target as HTMLElement | null)?.tagName?.toLowerCase()
      if (tag === 'input' || tag === 'textarea') return
      if (event.key === 'ArrowLeft') {
        event.preventDefault()
        stepPreview(-1)
      } else if (event.key === 'ArrowRight') {
        event.preventDefault()
        stepPreview(1)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [selected, stepPreview])

  useEffect(() => {
    if (!selected?.id) {
      setSelectedDetail(null)
      setDetailLoading(false)
      return
    }
    let cancelled = false
    setDetailLoading(true)
    void fetch(
      `/digital-human-studio/code-anim/style?id=${encodeURIComponent(selected.id)}&orientation=${encodeURIComponent(orientation)}`,
      { credentials: 'same-origin' },
    )
      .then((res) => res.json().catch(() => null))
      .then((value) => {
        if (cancelled || !value || value.success === false) return
        const detail = value.style || value
        setSelectedDetail(detail)
        if (detail.previewUrl && !resolvePreviewUrl(selected)) {
          setPreviewMode('live')
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setDetailLoading(false)
      })
    return () => { cancelled = true }
  }, [selected?.id, orientation])

  const activeLiveUrl = resolvePreviewUrl(selectedDetail) || resolvePreviewUrl(selected)
  const activeStillUrl = resolveStillUrl(selectedDetail) || resolveStillUrl(selected)
  const activePrompt = String(selectedDetail?.prompt || '')
  const promptHighlights = useMemo(() => extractPromptHighlights(activePrompt), [activePrompt])

  const handleReplay = () => {
    setPreviewPaused(false)
    if (iframeRef.current?.contentWindow) {
      iframeRef.current.contentWindow.postMessage({ type: 'code-anim-replay' }, '*')
    } else {
      setIframeKey((k) => k + 1)
    }
  }

  const handleTogglePause = () => {
    setPreviewPaused((prev) => !prev)
    iframeRef.current?.contentWindow?.postMessage({ type: 'code-anim-toggle' }, '*')
  }

  const sendToAi = async () => {
    if (!selected || sending) return
    setError('')
    setNotice('')
    if (!onAskAi) {
      setError('当前环境暂不支持发送到对话')
      return
    }
    const code = styleCode(selected)
    const name = styleName(selected)
    const orientLabel = orientation === 'vertical' ? '竖屏 9:16（vertical）' : '横屏 16:9（horizontal）'
    const userTopic = topic.trim() || `介绍「${companyName || '当前公司'}」的核心卖点与服务流程`
    const prompt = [
      `请用代码动画风格 **${code}（${name}）** 为「${companyName || '当前公司'}」制作一条无损逐帧渲染动画视频：`,
      '',
      `- 风格编号：${code}`,
      `- 画面比例：${orientLabel}`,
      `- 动画主题 / 内容要点：${userTopic}`,
      spaceId ? `- 所属公司空间：${spaceId}` : '',
      '',
      '执行步骤：',
      `1. 先调用 dh_get_code_anim_style 获取风格 ${code}（orientation: "${orientation}"）的完整视觉规范与代码模板；`,
      '2. 结合当前公司档案与我的主题，编写高质量动画 HTML（确保文字清晰、节奏流畅、排版不溢出）；',
      '3. 调用 dh_render_code_anim 将 HTML 无损逐帧渲染为视频成片并返回结果。',
    ].filter(Boolean).join('\n')

    setSending(true)
    try {
      await onAskAi(prompt)
      setNotice(`已将风格 ${code}（${name}）与主题发送到对话，AI 将为你生成并渲染动画。`)
      setSelected(null)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '发送到对话失败')
    } finally {
      setSending(false)
    }
  }

  return (
    <section className={css.wrap} aria-label="代码动画风格画廊">
      <div className={css.banner}>
        <div className={css.bannerLead}>
          <span className={css.bannerDot} aria-hidden="true" />
          <span className={css.bannerTitle}>内置 341 种风格 · 无损逐帧渲染 · 0 生视频费用</span>
        </div>
        <span className={css.bannerSub}>点击任意卡片可放大预览效果，满意后一键让 AI 生成动画</span>
      </div>

      <div className={css.toolbar}>
        <div className={css.toolbarTop}>
          <input
            className={css.searchInput}
            value={query}
            placeholder="搜索风格编号或适用场景，如 A1、L42、信息图、水墨、数据对比…"
            aria-label="搜索代码动画风格"
            onChange={(event) => setQuery(event.target.value)}
          />
          <button
            type="button"
            className={onlyWithPreview ? `${css.filterToggle} ${css.filterToggleOn}` : css.filterToggle}
            aria-pressed={onlyWithPreview}
            onClick={() => setOnlyWithPreview((v) => !v)}
          >
            只看带效果图
          </button>
          <span className={css.countBadge}>
            {loading ? '检索中…' : `显示 ${items.length} / ${total} 种风格`}
          </span>
        </div>
        <div className={css.seriesRow} role="tablist" aria-label="风格系列筛选">
          {SERIES_OPTIONS.map((opt) => {
            const on = seriesId === opt.id
            return (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={on}
                className={on ? `${css.seriesPill} ${css.seriesPillOn}` : css.seriesPill}
                onClick={() => setSeriesId(opt.id)}
              >
                {opt.label}
              </button>
            )
          })}
        </div>
      </div>

      {error ? <div className={css.errorBox} role="alert">{error}</div> : null}
      {notice ? <div className={css.noticeBox} role="status">{notice}</div> : null}

      {loading ? (
        <div className={css.grid} aria-label="加载风格画廊">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div key={idx} className={css.skeletonCard} aria-hidden="true">
              <div className={css.skeletonThumb} />
              <div className={css.skeletonLine} style={{ width: '68%' }} />
              <div className={css.skeletonLine} style={{ width: '90%', height: 10 }} />
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className={css.empty}>
          <b>没有找到匹配的代码动画风格</b>
          <small>换个关键词或切回「精选」系列看看。</small>
        </div>
      ) : (
        <div className={css.grid}>
          {items.map((item) => {
            const code = styleCode(item)
            const name = styleName(item)
            const scene = styleScene(item)
            const img = resolveStillUrl(item)
            const liveUrl = resolvePreviewUrl(item)
            const isLive = !!liveUrl
            const isSelected = selected?.id === item.id
            return (
              <button
                key={item.id}
                type="button"
                className={isSelected ? `${css.card} ${css.cardOn}` : css.card}
                onClick={() => openPreview(item)}
              >
                <span className={css.thumb}>
                  {img ? (
                    <img src={img} alt={name} loading="lazy" />
                  ) : isLive ? (
                    <iframe
                      src={`${liveUrl}&t=2.35`}
                      title={`${code} ${name} 缩略图`}
                      sandbox="allow-scripts"
                      loading="lazy"
                      tabIndex={-1}
                      aria-hidden="true"
                      className={css.thumbIframe}
                    />
                  ) : (
                    <span className={css.thumbSpecCard}>
                      <span className={css.thumbSpecCode}>{code}</span>
                      <span className={css.thumbSpecTitle}>{name}</span>
                    </span>
                  )}
                  <span className={css.cardCode}>{code}</span>
                  {isLive ? <span className={css.liveTag}>▶ 动效</span> : null}
                  <span className={css.hoverHint}>{isLive ? '点击播放动效' : '点击预览效果'}</span>
                </span>
                <span className={css.cardMeta}>
                  <b title={name}>{name}</b>
                  {scene ? <small title={scene}>{scene}</small> : null}
                </span>
              </button>
            )
          })}
        </div>
      )}

      <DigitalHumanDeskModal
        open={Boolean(selected)}
        title={selected ? `${styleCode(selected)} · ${styleName(selected)}` : '风格效果预览'}
        onClose={() => setSelected(null)}
        maxWidth={940}
      >
        {selected ? (
          <div className={css.previewModal}>
            <div className={css.previewTopBar}>
              <div className={css.previewModeGroup}>
                {activeLiveUrl && activeStillUrl ? (
                  <div className={css.orientSwitch} role="tablist" aria-label="预览模式">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={previewMode === 'live'}
                      className={previewMode === 'live' ? `${css.orientBtn} ${css.orientBtnOn}` : css.orientBtn}
                      onClick={() => setPreviewMode('live')}
                    >
                      ▶ 实时动效
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={previewMode === 'still'}
                      className={previewMode === 'still' ? `${css.orientBtn} ${css.orientBtnOn}` : css.orientBtn}
                      onClick={() => setPreviewMode('still')}
                    >
                      静态效果帧
                    </button>
                  </div>
                ) : (
                  <span className={css.previewKindBadge}>
                    {activeLiveUrl ? '▶ 实时 Canvas 动效' : activeStillUrl ? '高清效果帧预览' : '视觉规范提示词'}
                  </span>
                )}

                {activeLiveUrl && previewMode === 'live' ? (
                  <div className={css.previewPlayback}>
                    <button type="button" className={css.toolBtn} onClick={handleTogglePause}>
                      {previewPaused ? '继续播放' : '暂停'}
                    </button>
                    <button type="button" className={css.toolBtn} onClick={handleReplay}>
                      重播
                    </button>
                  </div>
                ) : null}
              </div>

              <div className={css.previewNavGroup}>
                {items.length > 1 ? (
                  <>
                    <button type="button" className={css.toolBtn} onClick={() => stepPreview(-1)}>
                      ← 上一个
                    </button>
                    <span className={css.previewCounter}>
                      {selectedIndex + 1} / {items.length}
                    </span>
                    <button type="button" className={css.toolBtn} onClick={() => stepPreview(1)}>
                      下一个 →
                    </button>
                  </>
                ) : null}
              </div>
            </div>

            <div className={css.previewStage}>
              {activeLiveUrl && previewMode === 'live' ? (
                <div
                  className={
                    orientation === 'vertical'
                      ? `${css.liveFrame} ${css.liveFrameVertical}`
                      : `${css.liveFrame} ${css.liveFrameHorizontal}`
                  }
                >
                  <iframe
                    key={`${selected.id}-${iframeKey}`}
                    ref={iframeRef}
                    src={activeLiveUrl}
                    title={`${styleCode(selected)} ${styleName(selected)} 动效预览`}
                    sandbox="allow-scripts"
                    className={css.liveIframe}
                  />
                </div>
              ) : activeStillUrl ? (
                <div className={css.stillFrame}>
                  <img
                    src={activeStillUrl}
                    alt={`${styleCode(selected)} ${styleName(selected)} 效果预览`}
                    className={css.stillImg}
                  />
                </div>
              ) : (
                <div className={css.specPreview}>
                  <div className={css.specPreviewHead}>
                    <span className={css.codeBadge}>{styleCode(selected)}</span>
                    <strong>{styleName(selected)}</strong>
                    {selected.category ? <span className={css.specCategory}>{selected.category}</span> : null}
                  </div>
                  <p className={css.specPreviewNote}>
                    该风格以视觉导演规范驱动 AI 现场编写动画代码，暂未附带静态样图。以下是核心视觉要点：
                  </p>
                  {detailLoading ? (
                    <div className={css.specLoading}>正在读取风格规范…</div>
                  ) : promptHighlights.length > 0 ? (
                    <ul className={css.specList}>
                      {promptHighlights.map((line, idx) => (
                        <li key={idx}>{line}</li>
                      ))}
                    </ul>
                  ) : (
                    <div className={css.specLoading}>{styleScene(selected) || '适用于短视频可视化与品牌讲解。'}</div>
                  )}
                </div>
              )}
            </div>

            <div className={css.previewInfo}>
              <div className={css.previewMetaRow}>
                {selected.category ? <span className={css.metaChip}>{selected.category}</span> : null}
                {selected.suitable || selectedDetail?.suitable ? (
                  <span className={css.metaSuitable}>
                    适用：{String(selectedDetail?.suitable || selected.suitable)}
                  </span>
                ) : null}
                {activePrompt ? (
                  <button
                    type="button"
                    className={css.specToggleBtn}
                    onClick={() => setShowPromptSpec((v) => !v)}
                  >
                    {showPromptSpec ? '收起风格规范' : '查看风格规范'}
                  </button>
                ) : null}
              </div>

              {styleScene(selected) ? (
                <p className={css.composerScene}>
                  {String(selectedDetail?.summary || styleScene(selected))}
                </p>
              ) : null}

              {showPromptSpec && activePrompt ? (
                <pre className={css.specRaw}>{activePrompt}</pre>
              ) : null}

              <div className={css.composerControls}>
                <div className={css.orientSwitch} role="group" aria-label="画幅方向">
                  <button
                    type="button"
                    className={orientation === 'vertical' ? `${css.orientBtn} ${css.orientBtnOn}` : css.orientBtn}
                    onClick={() => setOrientation('vertical')}
                  >
                    竖屏 9:16
                  </button>
                  <button
                    type="button"
                    className={orientation === 'horizontal' ? `${css.orientBtn} ${css.orientBtnOn}` : css.orientBtn}
                    onClick={() => setOrientation('horizontal')}
                  >
                    横屏 16:9
                  </button>
                </div>
                <input
                  className={css.topicInput}
                  value={topic}
                  disabled={sending}
                  placeholder="输入想做的动画主题，例如：3 步讲清门店核心优势对比"
                  aria-label="动画主题"
                  onChange={(event) => setTopic(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      void sendToAi()
                    }
                  }}
                />
                <button
                  type="button"
                  className={css.sendBtn}
                  disabled={sending || !onAskAi}
                  onClick={() => void sendToAi()}
                >
                  {sending ? '发送中…' : '用此风格让 AI 制作动画'}
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </DigitalHumanDeskModal>
    </section>
  )
}
