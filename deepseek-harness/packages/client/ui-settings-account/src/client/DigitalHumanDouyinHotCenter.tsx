// @ts-nocheck — 抖音热点中心 AI 智能调研工作台
import { useCallback, useEffect, useMemo, useState } from 'react'
import css from './DigitalHumanDouyinHotCenter.module.css'

type HotBoardKey = 'low_fan' | 'high_follow' | 'high_finish' | 'total'
type HotTimeRange = '1h' | '1d' | '3d' | '7d'
type DataViewTab = HotBoardKey | 'content_words' | 'hot_accounts'

interface HotVideoItem {
  rank: number
  board: HotBoardKey
  title: string
  author?: string
  fansCount?: string
  fansNum?: number
  playCount?: string
  playNum?: number
  likedCount?: string
  commentCount?: string
  followGain?: string
  finishRate?: string
  viralRatio?: number
  url?: string
  publishTime?: string
}

interface HotContentWord {
  word: string
  surgeIndex?: string
  surgeNum?: number
  trendPoints?: number[]
}

interface HotAccountItem {
  rank: number
  name: string
  category?: string
  fansCount?: string
  likeIncrease?: string
  isDarkHorse?: boolean
  profileUrl?: string
}

interface HotRecommendedTopic {
  title: string
  angle: string
  hook?: string
  referenceTitle?: string
  suggestedTemplate?: string
  query: string
  keywords: string[]
}

interface HotRecommendedCreator {
  name: string
  fansCount?: string
  likeIncrease?: string
  reason: string
  profileUrl?: string
}

interface HotResearchAnswer {
  summary: string
  opportunity: string
  patterns: string[]
  recommendedTopics: HotRecommendedTopic[]
  recommendedCreators: HotRecommendedCreator[]
  model?: string
  generatedAt: number
}

interface HotResearchData {
  collectedAt: number
  boards: Record<HotBoardKey, HotVideoItem[]>
  contentWords: HotContentWord[]
  hotAccounts: HotAccountItem[]
  topics: Array<{ word: string; score?: string }>
  searchWords: Array<{ word: string; score?: string }>
}

interface HotResearchTask {
  id: string
  spaceId: string
  spaceName: string
  trigger: 'auto_ai' | 'custom' | 'chat_ai'
  status: 'planning' | 'collecting' | 'analyzing' | 'done' | 'failed' | 'login_required'
  stageText: string
  category: string
  keywords: string[]
  timeRange: HotTimeRange
  createdAt: number
  updatedAt: number
  completedAt?: number
  error?: string
  code?: string
  data?: HotResearchData
  answer?: HotResearchAnswer
}

export interface DigitalHumanDouyinHotCenterProps {
  spaceId: string
  companyName: string
  spaces: Array<{ id: string; name: string }>
  onSelectSpace?: (spaceId: string) => void
  onOpenWatchlist?: () => void
  onOpenHotboard?: () => void
  onQuickBuild?: (topic: string) => void
  onAskAi?: (prompt: string) => void
}

const TIME_OPTIONS: Array<{ value: HotTimeRange; label: string }> = [
  { value: '1h', label: '近1小时' },
  { value: '1d', label: '近1天' },
  { value: '3d', label: '近3天' },
  { value: '7d', label: '近7天' },
]

const STATUS_META: Record<HotResearchTask['status'], { label: string; cls: string }> = {
  planning: { label: 'AI 出词中', cls: css.pillWarn },
  collecting: { label: '采集中', cls: css.pillWarn },
  analyzing: { label: 'AI 解答中', cls: css.pillWarn },
  done: { label: '已完成', cls: css.pillOk },
  login_required: { label: '需扫码登录', cls: css.pillErr },
  failed: { label: '失败', cls: css.pillErr },
}

const TRIGGER_LABEL: Record<HotResearchTask['trigger'], string> = {
  auto_ai: 'AI自动',
  custom: '自定义',
  chat_ai: '对话AI',
}

function formatTimeShort(ts?: number): string {
  if (!ts) return '—'
  const d = new Date(ts)
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  const hh = String(d.getHours()).padStart(2, '0')
  const mi = String(d.getMinutes()).padStart(2, '0')
  return `${mm}-${dd} ${hh}:${mi}`
}

function Sparkline({ points, seed }: { points?: number[]; seed: string }) {
  const vals = useMemo(() => {
    if (Array.isArray(points) && points.length >= 3) return points
    // Visual trend fallback shape when API only returns scalar surge index
    let h = 0
    for (let i = 0; i < seed.length; i += 1) h = (h * 31 + seed.charCodeAt(i)) % 997
    return Array.from({ length: 12 }, (_, idx) => {
      const wave = Math.sin((idx + (h % 5)) * 0.7) * 18 + Math.cos(idx * 1.1) * 10
      return Math.max(12, 32 + idx * 3.5 + wave)
    })
  }, [points, seed])

  const min = Math.min(...vals)
  const max = Math.max(...vals)
  const span = max - min || 1
  const w = 160
  const h = 42
  const coords = vals.map((v, i) => {
    const x = (i / Math.max(1, vals.length - 1)) * w
    const y = h - 4 - ((v - min) / span) * (h - 10)
    return `${x.toFixed(1)},${y.toFixed(1)}`
  })
  const linePath = `M ${coords.join(' L ')}`
  const areaPath = `${linePath} L ${w},${h} L 0,${h} Z`
  const gradId = `spark_${seed.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8)}_${vals.length}`

  return (
    <svg className={css.sparkline} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ef4466" stopOpacity="0.32" />
          <stop offset="100%" stopColor="#ef4466" stopOpacity="0.02" />
        </linearGradient>
      </defs>
      <path d={areaPath} fill={`url(#${gradId})`} />
      <path d={linePath} fill="none" stroke="#ef4466" strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  )
}

export function DigitalHumanDouyinHotCenter({
  spaceId,
  companyName,
  spaces,
  onSelectSpace,
  onOpenWatchlist,
  onOpenHotboard,
  onQuickBuild,
  onAskAi,
}: DigitalHumanDouyinHotCenterProps) {
  const [tasks, setTasks] = useState<HotResearchTask[]>([])
  const [selectedId, setSelectedId] = useState<string>('')
  const [keywordsInput, setKeywordsInput] = useState<string>('')
  const [categoryInput, setCategoryInput] = useState<string>('')
  const [timeRange, setTimeRange] = useState<HotTimeRange>('1d')
  const [dataTab, setDataTab] = useState<DataViewTab>('low_fan')
  const [authReady, setAuthReady] = useState<boolean>(false)
  const [busy, setBusy] = useState<boolean>(false)
  const [suggesting, setSuggesting] = useState<boolean>(false)
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)
  const [savedTopics, setSavedTopics] = useState<Record<string, boolean>>({})
  const [watchedNames, setWatchedNames] = useState<Record<string, boolean>>({})

  const loadTasks = useCallback(async () => {
    try {
      const res = await fetch(`/digital-human-studio/douyin-hot?space=${encodeURIComponent(spaceId)}`)
      const json = await res.json()
      if (!json?.success) return
      const list: HotResearchTask[] = Array.isArray(json.tasks) ? json.tasks : []
      setTasks(list)
      setAuthReady(Boolean(json.auth?.hasStandaloneState))
      setSelectedId((prev) => (prev && list.some((t) => t.id === prev) ? prev : (list[0]?.id || '')))
    } catch {
      /* ignore transient poll error */
    }
  }, [spaceId])

  useEffect(() => {
    void loadTasks()
  }, [loadTasks])

  const hasRunning = useMemo(
    () => tasks.some((t) => t.status === 'planning' || t.status === 'collecting' || t.status === 'analyzing'),
    [tasks],
  )

  useEffect(() => {
    if (!hasRunning) return
    const timer = setInterval(() => {
      void loadTasks()
    }, 2500)
    return () => clearInterval(timer)
  }, [hasRunning, loadTasks])

  const selectedTask = useMemo(
    () => tasks.find((t) => t.id === selectedId) || tasks[0] || null,
    [tasks, selectedId],
  )

  const handleSuggestKeywords = async () => {
    setSuggesting(true)
    setNotice(null)
    try {
      const res = await fetch('/digital-human-studio/douyin-hot', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ space: spaceId, action: 'suggest-keywords' }),
      })
      const json = await res.json()
      if (!json?.success) throw new Error(json?.error || 'AI 出词失败')
      if (Array.isArray(json.keywords) && json.keywords.length) {
        setKeywordsInput(json.keywords.join('、'))
      }
      if (json.category) setCategoryInput(String(json.category))
      setNotice({ kind: 'ok', text: json.reasoning || 'AI 已根据当前公司档案生成调研词' })
    } catch (err: any) {
      setNotice({ kind: 'err', text: err?.message || 'AI 出词失败' })
    } finally {
      setSuggesting(false)
    }
  }

  const handleStartTask = async (opts?: { headless?: boolean; keywords?: string[]; category?: string }) => {
    setBusy(true)
    setNotice(null)
    try {
      const kws = opts?.keywords ?? keywordsInput.split(/[,，、\s]+/).map((s) => s.trim()).filter(Boolean)
      const res = await fetch('/digital-human-studio/douyin-hot', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          space: spaceId,
          action: 'start',
          keywords: kws,
          category: opts?.category ?? categoryInput,
          timeRange,
          headless: opts?.headless === false ? false : true,
        }),
      })
      const json = await res.json()
      if (!json?.success) throw new Error(json?.error || '发起热点调研失败')
      if (Array.isArray(json.tasks)) setTasks(json.tasks)
      if (json.task?.id) setSelectedId(json.task.id)
      setNotice({
        kind: 'ok',
        text: opts?.headless === false
          ? '已打开浏览器窗口，请扫码登录抖音热点中心，登录后会自动完成采集与 AI 解答。'
          : (kws.length ? `已发起「${kws.join('、')}」调研任务，后台采集中…` : '已发起 AI 自动出词调研任务，后台执行中…'),
      })
    } catch (err: any) {
      setNotice({ kind: 'err', text: err?.message || '发起任务失败' })
    } finally {
      setBusy(false)
    }
  }

  const handleDeleteTask = async (taskId: string) => {
    try {
      const res = await fetch('/digital-human-studio/douyin-hot', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ space: spaceId, action: 'delete', taskId }),
      })
      const json = await res.json()
      if (json?.success && Array.isArray(json.tasks)) {
        setTasks(json.tasks)
        if (selectedId === taskId) setSelectedId(json.tasks[0]?.id || '')
      }
    } catch {
      /* ignore */
    }
  }

  const handleSaveTopic = async (topic: HotRecommendedTopic) => {
    try {
      const res = await fetch('/digital-human-studio/douyin-hot', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ space: spaceId, action: 'save-topic', topic }),
      })
      const json = await res.json()
      if (!json?.success) throw new Error(json?.error || '保存选题失败')
      setSavedTopics((prev) => ({ ...prev, [topic.title]: true }))
      setNotice({ kind: 'ok', text: `已将「${topic.title}」存入本公司选题库` })
    } catch (err: any) {
      setNotice({ kind: 'err', text: err?.message || '保存选题失败' })
    }
  }

  const handleWatchCreator = async (payload: { name: string; note?: string; profileUrl?: string; sampleTitle?: string; sampleUrl?: string; likedCount?: string }) => {
    if (!payload.name) return
    try {
      const res = await fetch('/digital-human-studio/douyin-hot', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ space: spaceId, action: 'watch-creator', ...payload }),
      })
      const json = await res.json()
      if (!json?.success) throw new Error(json?.error || '加入对标盯盘失败')
      setWatchedNames((prev) => ({ ...prev, [payload.name]: true }))
      setNotice({ kind: 'ok', text: `已将「${payload.name}」加入本公司对标盯盘` })
    } catch (err: any) {
      setNotice({ kind: 'err', text: err?.message || '加入对标盯盘失败' })
    }
  }

  const handleCreateWithTemplate = (topic: HotRecommendedTopic) => {
    if (!onAskAi) return
    const prompt = [
      `请基于抖音热点中心刚刚调研出的爆款选题，为「${companyName}」创作一条短视频：`,
      `- 选题标题：${topic.title}`,
      `- 切入角度：${topic.angle}`,
      topic.hook ? `- 前3秒钩子：${topic.hook}` : '',
      topic.referenceTitle ? `- 参考爆款样本：${topic.referenceTitle}` : '',
      topic.suggestedTemplate ? `- 优先套用模板中心模板：${topic.suggestedTemplate}` : '',
      '请先给出完整分镜/文案确认，再执行制作。',
    ].filter(Boolean).join('\n')
    onAskAi(prompt)
  }

  const boardVideos = useMemo(() => {
    if (!selectedTask?.data) return []
    if (dataTab === 'content_words' || dataTab === 'hot_accounts') return []
    return selectedTask.data.boards?.[dataTab] || []
  }, [selectedTask, dataTab])

  return (
    <div className={css.root}>
      {/* 顶部控制栏：公司切换 + AI 自动出词 + 关键词输入 + 时间窗 + 发起任务/扫码登录 */}
      <div className={css.topBar}>
        <div className={css.topLeft}>
          <select
            className={css.select}
            value={spaceId}
            aria-label="切换公司"
            onChange={(e) => onSelectSpace?.(e.target.value)}
          >
            {spaces.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>

          <select
            className={css.select}
            value={timeRange}
            aria-label="统计时间范围"
            onChange={(e) => setTimeRange(e.target.value as HotTimeRange)}
          >
            {TIME_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>

          <input
            type="text"
            className={css.input}
            value={keywordsInput}
            onChange={(e) => setKeywordsInput(e.target.value)}
            placeholder="留空则 AI 自动根据公司行业出词，或输入关键词（逗号分隔）"
          />

          <button
            type="button"
            className={css.ghost}
            disabled={suggesting || busy}
            onClick={() => { void handleSuggestKeywords() }}
          >
            {suggesting ? '出词中…' : 'AI 自动出词'}
          </button>
        </div>

        <div className={css.topRight}>
          <button
            type="button"
            className={css.ghost}
            disabled={busy}
            title="打开浏览器扫码登录抖音热点中心并自动保存登录态"
            onClick={() => { void handleStartTask({ headless: false }) }}
          >
            {authReady ? '重新扫码登录' : '扫码登录热点中心'}
          </button>
          <button
            type="button"
            className={css.primary}
            disabled={busy}
            onClick={() => { void handleStartTask({ headless: true }) }}
          >
            {busy ? '提交中…' : 'AI 一键调研'}
          </button>
        </div>
      </div>

      {notice && (
        <div className={notice.kind === 'ok' ? css.bannerOk : css.bannerErr}>
          <span>{notice.text}</span>
          <button type="button" className={css.miniBtn} onClick={() => setNotice(null)}>知道了</button>
        </div>
      )}

      <div className={css.grid}>
        {/* 左侧：任务记录 */}
        <aside className={css.sidebar}>
          <div className={css.sidebarHead}>
            <span>任务记录 ({tasks.length})</span>
            <button type="button" className={css.miniBtn} onClick={() => { void loadTasks() }}>刷新</button>
          </div>

          {tasks.length === 0 ? (
            <div className={css.emptyBox}>
              <b>暂无调研任务</b>
              <small>点击右上角「AI 一键调研」，AI 会读公司档案自动出词并搜集低粉爆款、飙升内容词与黑马账号。</small>
            </div>
          ) : (
            <div className={css.taskList}>
              {tasks.map((task) => {
                const st = STATUS_META[task.status] || STATUS_META.failed
                const active = selectedTask?.id === task.id
                const lowCount = task.data?.boards?.low_fan?.length || 0
                const wordCount = task.data?.contentWords?.length || 0
                return (
                  <div
                    key={task.id}
                    className={active ? `${css.taskCard} ${css.taskCardOn}` : css.taskCard}
                    onClick={() => setSelectedId(task.id)}
                  >
                    <div className={css.taskCardTop}>
                      <span className={css.taskTitle} title={task.keywords.join('、') || task.category || 'AI 自动调研'}>
                        {task.keywords.length ? task.keywords.join(' / ') : (task.category || 'AI 自动出词调研')}
                      </span>
                      <span className={st.cls}>{st.label}</span>
                    </div>
                    <div className={css.taskMeta}>
                      <span>{TRIGGER_LABEL[task.trigger]} · {TIME_OPTIONS.find((x) => x.value === task.timeRange)?.label || task.timeRange}</span>
                      <span>{formatTimeShort(task.createdAt)}</span>
                    </div>
                    {task.status === 'done' && (
                      <div className={css.taskMeta}>
                        <span>低粉爆款 {lowCount} 条 · 趋势词 {wordCount} 个</span>
                      </div>
                    )}
                    <div className={css.taskActions} onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        className={css.miniBtn}
                        disabled={busy}
                        onClick={() => { void handleStartTask({ headless: true, keywords: task.keywords, category: task.category }) }}
                      >
                        重跑
                      </button>
                      <button
                        type="button"
                        className={css.miniBtn}
                        onClick={() => { void handleDeleteTask(task.id) }}
                      >
                        删除
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </aside>

        {/* 右侧：AI 对应解答 + 数据展示 */}
        <section className={css.mainStage}>
          {!selectedTask ? (
            <div className={css.emptyBox}>
              <b>抖音热点中心 AI 智能调研台</b>
              <small>
                支持自动读取「{companyName}」公司档案推导关键词，一键采集抖音热点中心的
                低粉爆款视频榜、高涨粉率视频榜、高完播率视频榜、内容词趋势与热门黑马账号，
                并由 AI 直接给出能落地的爆款选题解答。
              </small>
              <button
                type="button"
                className={css.primary}
                disabled={busy}
                onClick={() => { void handleStartTask({ headless: true }) }}
              >
                立即发起首次 AI 调研
              </button>
            </div>
          ) : (
            <>
              {/* 运行中 / 登录提示 / 失败提示 */}
              {(selectedTask.status === 'planning' || selectedTask.status === 'collecting' || selectedTask.status === 'analyzing') && (
                <div className={css.bannerWarn}>
                  <span>{selectedTask.stageText || '任务正在执行中，页面会自动刷新结果…'}</span>
                  <span className={css.pillWarn}>{STATUS_META[selectedTask.status].label}</span>
                </div>
              )}

              {selectedTask.status === 'login_required' && (
                <div className={css.bannerErr}>
                  <span>{selectedTask.error || '需要扫码登录抖音热点中心才能抓取榜单数据'}</span>
                  <button
                    type="button"
                    className={css.miniBtnPrimary}
                    disabled={busy}
                    onClick={() => {
                      void handleStartTask({
                        headless: false,
                        keywords: selectedTask.keywords,
                        category: selectedTask.category,
                      })
                    }}
                  >
                    扫码登录并继续采集
                  </button>
                </div>
              )}

              {selectedTask.status === 'failed' && (
                <div className={css.bannerErr}>
                  <span>{selectedTask.error || '本次采集失败，请重试'}</span>
                  <button
                    type="button"
                    className={css.miniBtn}
                    disabled={busy}
                    onClick={() => {
                      void handleStartTask({
                        headless: true,
                        keywords: selectedTask.keywords,
                        category: selectedTask.category,
                      })
                    }}
                  >
                    重新执行
                  </button>
                </div>
              )}

              {/* AI 对应解答区 */}
              {selectedTask.answer && (
                <div className={css.answerCard}>
                  <div className={css.sectionHead}>
                    <h3>AI 对应解答 · {selectedTask.keywords.join(' / ') || selectedTask.category}</h3>
                    <div className={css.topRight}>
                      {onOpenHotboard && (
                        <button type="button" className={css.miniBtn} onClick={onOpenHotboard}>查看选题库</button>
                      )}
                      {onOpenWatchlist && (
                        <button type="button" className={css.miniBtn} onClick={onOpenWatchlist}>去对标盯盘</button>
                      )}
                    </div>
                  </div>

                  <p className={css.summaryText}>{selectedTask.answer.summary}</p>
                  {selectedTask.answer.opportunity && (
                    <div className={css.opportunityBox}>
                      <b>以小博大机会：</b>{selectedTask.answer.opportunity}
                    </div>
                  )}

                  {selectedTask.answer.patterns?.length > 0 && (
                    <ul className={css.patternList}>
                      {selectedTask.answer.patterns.map((p, idx) => (
                        <li key={idx}>{p}</li>
                      ))}
                    </ul>
                  )}

                  {selectedTask.answer.recommendedTopics?.length > 0 && (
                    <div className={css.topicGrid}>
                      {selectedTask.answer.recommendedTopics.map((topic, idx) => (
                        <div key={idx} className={css.topicCard}>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                            <h4>{topic.title}</h4>
                            <p>{topic.angle}</p>
                            {topic.hook && <div className={css.topicHook}>前3秒钩子：{topic.hook}</div>}
                            {topic.referenceTitle && (
                              <div className={css.topicHook}>参考样本：{topic.referenceTitle}</div>
                            )}
                          </div>
                          <div className={css.topicFoot}>
                            <button
                              type="button"
                              className={css.miniBtn}
                              disabled={savedTopics[topic.title]}
                              onClick={() => { void handleSaveTopic(topic) }}
                            >
                              {savedTopics[topic.title] ? '已存选题库' : '+ 存选题库'}
                            </button>
                            {onQuickBuild && (
                              <button
                                type="button"
                                className={css.miniBtn}
                                onClick={() => onQuickBuild(topic.title)}
                              >
                                去快速构建
                              </button>
                            )}
                            {onAskAi && (
                              <button
                                type="button"
                                className={css.miniBtnPrimary}
                                onClick={() => handleCreateWithTemplate(topic)}
                              >
                                套模板创作
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* 采集数据展示区 */}
              {selectedTask.data && (
                <div className={css.dataCard}>
                  <div className={css.sectionHead}>
                    <div className={css.subTabs} role="tablist" aria-label="热点数据维度">
                      {([
                        ['low_fan', `低粉爆款 (${selectedTask.data.boards.low_fan.length})`],
                        ['high_follow', `高涨粉率 (${selectedTask.data.boards.high_follow.length})`],
                        ['high_finish', `高完播率 (${selectedTask.data.boards.high_finish.length})`],
                        ['total', `视频总榜 (${selectedTask.data.boards.total.length})`],
                        ['content_words', `内容词趋势 (${selectedTask.data.contentWords.length})`],
                        ['hot_accounts', `热门账号 (${selectedTask.data.hotAccounts.length})`],
                      ] as const).map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          role="tab"
                          aria-selected={dataTab === key}
                          className={dataTab === key ? `${css.subTab} ${css.subTabOn}` : css.subTab}
                          onClick={() => setDataTab(key)}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    <span className={css.pill}>采集于 {formatTimeShort(selectedTask.data.collectedAt)}</span>
                  </div>

                  {/* 视频榜单视图 */}
                  {dataTab !== 'content_words' && dataTab !== 'hot_accounts' && (
                    boardVideos.length === 0 ? (
                      <div className={css.emptyBox}>
                        <b>当前榜单暂无样本</b>
                        <small>抖音热点中心部分子榜需要登录创作者账号后才返回数据，可点击右上角「重新扫码登录」后重试。</small>
                      </div>
                    ) : (
                      <div className={css.videoGrid}>
                        {boardVideos.map((v, idx) => (
                          <div key={`${v.title}_${idx}`} className={css.videoRow}>
                            <div className={css.videoRowLeft}>
                              <span className={idx < 3 ? `${css.rankBadge} ${css.rankTop}` : css.rankBadge}>
                                {v.rank || idx + 1}
                              </span>
                              <div className={css.videoInfo}>
                                <div className={css.videoTitle}>{v.title}</div>
                                <div className={css.videoStats}>
                                  {v.author && <span>作者：{v.author}</span>}
                                  {v.fansCount && <span>粉丝指数：{v.fansCount}</span>}
                                  {v.playCount && <span>播放：{v.playCount}</span>}
                                  {v.likedCount && <span>点赞：{v.likedCount}</span>}
                                  {v.viralRatio ? <span className={css.pillHot}>爆粉比 {v.viralRatio}x</span> : null}
                                  {v.publishTime && <span>{v.publishTime}</span>}
                                </div>
                              </div>
                            </div>
                            <div className={css.videoActions}>
                              {v.author && (
                                <button
                                  type="button"
                                  className={css.miniBtn}
                                  disabled={watchedNames[v.author]}
                                  onClick={() => {
                                    void handleWatchCreator({
                                      name: v.author!,
                                      note: `来自抖音热点中心（${v.title.slice(0, 24)}）`,
                                      sampleTitle: v.title,
                                      sampleUrl: v.url,
                                      likedCount: v.likedCount,
                                    })
                                  }}
                                >
                                  {watchedNames[v.author] ? '已盯盘' : '+ 盯盘'}
                                </button>
                              )}
                              {v.url && (
                                <a className={css.miniBtn} href={v.url} target="_blank" rel="noreferrer" style={{ display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}>
                                  原视频
                                </a>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )
                  )}

                  {/* 内容词趋势视图（SVG Sparkline 面积图） */}
                  {dataTab === 'content_words' && (
                    selectedTask.data.contentWords.length === 0 ? (
                      <div className={css.emptyBox}>
                        <b>暂无飙升内容词样本</b>
                        <small>请确认热点中心已登录后重跑本任务。</small>
                      </div>
                    ) : (
                      <div className={css.wordGrid}>
                        {selectedTask.data.contentWords.map((cw, idx) => (
                          <div key={`${cw.word}_${idx}`} className={css.wordCard}>
                            <div className={css.wordCardTop}>
                              <b>{cw.word}</b>
                              <button
                                type="button"
                                className={css.miniBtn}
                                onClick={() => {
                                  setKeywordsInput(cw.word)
                                  void handleStartTask({ headless: true, keywords: [cw.word], category: selectedTask.category })
                                }}
                              >
                                深挖
                              </button>
                            </div>
                            <div className={css.wordSurge}>
                              飙升指数：{cw.surgeIndex || '飙升中'}
                            </div>
                            <Sparkline points={cw.trendPoints} seed={cw.word} />
                          </div>
                        ))}
                      </div>
                    )
                  )}

                  {/* 热门账号（数据观测）视图 */}
                  {dataTab === 'hot_accounts' && (
                    selectedTask.data.hotAccounts.length === 0 ? (
                      <div className={css.emptyBox}>
                        <b>暂无热门账号数据</b>
                        <small>请确认热点中心已登录后重跑本任务。</small>
                      </div>
                    ) : (
                      <div className={css.tableWrap}>
                        <table className={css.table}>
                          <thead>
                            <tr>
                              <th style={{ width: 56 }}>排名</th>
                              <th>账号</th>
                              <th>粉丝指数</th>
                              <th>新增点赞</th>
                              <th>标签</th>
                              <th style={{ width: 120 }}>操作</th>
                            </tr>
                          </thead>
                          <tbody>
                            {selectedTask.data.hotAccounts.map((acc, idx) => (
                              <tr key={`${acc.name}_${idx}`}>
                                <td>{acc.rank || idx + 1}</td>
                                <td>
                                  <b>{acc.name}</b>
                                  {acc.category ? <span className={css.pill} style={{ marginLeft: 6 }}>{acc.category}</span> : null}
                                </td>
                                <td>{acc.fansCount || '—'}</td>
                                <td>{acc.likeIncrease || '—'}</td>
                                <td>
                                  {acc.isDarkHorse ? <span className={css.pillHot}>低粉黑马</span> : <span className={css.pill}>垂类热门</span>}
                                </td>
                                <td>
                                  <button
                                    type="button"
                                    className={css.miniBtnPrimary}
                                    disabled={watchedNames[acc.name]}
                                    onClick={() => {
                                      void handleWatchCreator({
                                        name: acc.name,
                                        note: acc.isDarkHorse ? '抖音热点中心低粉黑马账号' : '抖音热点中心热门账号',
                                        profileUrl: acc.profileUrl,
                                        likedCount: acc.likeIncrease,
                                      })
                                    }}
                                  >
                                    {watchedNames[acc.name] ? '已加入盯盘' : '+ 加入盯盘'}
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )
                  )}
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  )
}
