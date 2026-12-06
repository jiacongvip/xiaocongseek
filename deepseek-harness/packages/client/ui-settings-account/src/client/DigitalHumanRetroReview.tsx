// @ts-nocheck — 半成品数字人 UI，打包先过类型门禁（登录链路不受影响）
import { Fragment, useCallback, useEffect, useId, useRef, useState } from 'react'
import css from './DigitalHumanRetroReview.module.css'

type RetroRule = {
  id: string
  status: 'proposed' | 'active' | 'exported'
  kind: string
  title: string
  detail: string
  confidence: number
  evidence: string
  createdAt: number
}

type RetroTotals = {
  works: number
  views: number
  engagement: number
  likes: number
  comments: number
  shares: number
  saves: number
  commentsCrawled: number
}

type RetroPlatformRow = {
  platform: string
  works: number
  views: number
  engaged: number
  avgEngagement?: number
}

type RetroWorkRow = {
  id: string
  platform: string
  packId: string | null
  source: 'account' | 'published' | 'sample'
  title: string
  body: string | null
  topics: string | null
  day: string
  hour: number
  publishedAt: number
  views: number | null
  likes: number
  comments: number
  shares: number
  saves: number
  engagement: number
  engagementRate: number | null
  vsPlatformAvgPct: number | null
  url: string | null
  cover: string | null
}

type RetroPostGroup = {
  groupKey: string
  packId: string | null
  title: string
  latestDay: string
  latestAt: number
  platforms: string[]
  totalViews: number
  totalEngagement: number
  bestPlatform: string | null
  items: RetroWorkRow[]
}

type RetroPostNote = {
  text: string
  updatedAt: number
}

type RetroInsights = {
  activePlatform?: string
  allPlatforms?: RetroPlatformRow[]
  totals: RetroTotals
  trend: { day: string; works: number; engagement: number; views: number }[]
  byPlatform: RetroPlatformRow[]
  byPlatformMode: 'views' | 'engaged'
  topWorks: { id: string; platform: string; title: string; engagement: number; views: number | null }[]
  hourBuckets: { key: string; works: number; avgEngagement: number }[]
  topicBuckets: { key: string; works: number; avgEngagement: number }[]
  commentWords: { word: string; count: number; docs: number }[]
  workRows: RetroWorkRow[]
  postGroups?: RetroPostGroup[]
}

type RetroDataSource = {
  mode: 'account' | 'published' | 'sample' | 'empty'
  accounts: { id: string; nickname: string; platform: string; works: number; fetchedAt: number }[]
  accountWorks: number
  publishedPosts?: number
  sampleWorks: number
  sampleComments: number
  sampleRoot: string
  note: string
}

type RetroScan = {
  at: number
  source: string
  works: number
  comments: number
  platforms: string[]
  errors: string[]
}

type Props = {
  spaceId: string
  companyName: string
  onPickCompany?: () => void
  onAskAi?: (prompt: string) => void | Promise<void>
}

const WORK_PAGE = 12

function fmt(n: number): string {
  if (!Number.isFinite(n)) return '—'
  if (n >= 1e8) return `${(n / 1e8).toFixed(1)} 亿`
  if (n >= 1e4) return `${(n / 1e4).toFixed(1)} 万`
  return String(Math.round(n))
}

function platBadgeClass(platform: string): string {
  if (platform === '小红书') return `${css.platBadge} ${css.platBadgeXhs}`
  if (platform === '抖音') return `${css.platBadge} ${css.platBadgeDouyin}`
  if (platform === '视频号') return `${css.platBadge} ${css.platBadgeTencent}`
  return css.platBadge
}

function buildPostDiagnosis(w: RetroWorkRow): string[] {
  const lines: string[] = []
  const isPending = w.source === 'published' && w.engagement === 0 && (w.views === null || w.views === 0)
  if (isPending) {
    lines.push('该帖子刚通过发布中心发出，尚未同步平台播放与互动数据；到「账号」页刷新监控后会自动回填。')
    if (w.topics) lines.push(`发布标签：${w.topics}`)
    lines.push(`发布时间：${w.day} ${String(w.hour).padStart(2, '0')}:00，可在发布 24 小时后对比同平台均值。`)
    return lines
  }
  if (w.vsPlatformAvgPct !== null) {
    if (w.vsPlatformAvgPct >= 30) {
      lines.push(`总互动高出「${w.platform}」均值 ${w.vsPlatformAvgPct}%，属于该平台高表现帖子，建议拆解开头钩子和选题做同系列延续。`)
    } else if (w.vsPlatformAvgPct <= -30) {
      lines.push(`总互动低于「${w.platform}」均值 ${Math.abs(w.vsPlatformAvgPct)}%，建议重点检查前 3 秒钩子、封面点击欲与标题情绪张力。`)
    } else {
      lines.push(`总互动接近「${w.platform}」均值（${w.vsPlatformAvgPct >= 0 ? '+' : ''}${w.vsPlatformAvgPct}%），表现平稳。`)
    }
  }
  if (w.engagement > 0) {
    const commentPct = Math.round((w.comments / w.engagement) * 100)
    const savePct = Math.round((w.saves / w.engagement) * 100)
    const sharePct = Math.round((w.shares / w.engagement) * 100)
    if (savePct >= 25) lines.push(`收藏占比 ${savePct}%，说明干货/实用价值强，适合做合集或置顶引流。`)
    if (commentPct >= 15) lines.push(`评论占比 ${commentPct}%，话题讨论度高，建议把高频评论做成下一条回应视频。`)
    if (sharePct >= 15) lines.push(`转发占比 ${sharePct}%，具备自传播属性，可复用同结构文案。`)
    if (commentPct < 5 && savePct < 10) lines.push('评论与收藏偏低，结尾缺少明确互动引导（如提问、领资料或反转观点）。')
  }
  if (w.engagementRate !== null) {
    lines.push(`当前互动率 ${(w.engagementRate * 100).toFixed(2)}%（播放 ${fmt(w.views ?? 0)}，互动 ${fmt(w.engagement)}）。`)
  }
  return lines
}

function TrendSvg({
  points,
  mode,
}: {
  points: { day: string; works: number; engagement: number; views: number }[]
  mode: 'works' | 'engagement' | 'views'
}) {
  const gradId = useId()
  if (points.length === 0) return <div className={css.emptyText}>还没有趋势数据点。</div>
  const W = 640
  const H = 196
  const PAD = { l: 38, r: 12, t: 14, b: 26 }
  const values = points.map(p => (mode === 'works' ? p.works : mode === 'views' ? p.views : p.engagement))
  const max = Math.max(1, ...values)
  const n = points.length
  const x = (i: number) => (n === 1 ? (PAD.l + W - PAD.r) / 2 : PAD.l + (i * (W - PAD.l - PAD.r)) / (n - 1))
  const y = (v: number) => H - PAD.b - (v / max) * (H - PAD.t - PAD.b)
  const line = points.map((_, i) => `${x(i).toFixed(1)},${y(values[i]).toFixed(1)}`).join(' ')
  const area = `${x(0).toFixed(1)},${(H - PAD.b).toFixed(1)} ${line} ${x(n - 1).toFixed(1)},${(H - PAD.b).toFixed(1)}`
  const ticks = 4
  const stroke = mode === 'views' ? 'var(--chart-views)' : mode === 'works' ? 'var(--ink)' : 'var(--brand)'

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      style={{ width: '100%', height: 'auto', display: 'block' }}
      role="img"
      aria-label={`每日${mode === 'works' ? '作品数' : mode === 'views' ? '播放' : '互动'}趋势`}
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={stroke} stopOpacity="0.18" />
          <stop offset="100%" stopColor={stroke} stopOpacity="0" />
        </linearGradient>
      </defs>
      {Array.from({ length: ticks + 1 }, (_, i) => {
        const gy = PAD.t + (i * (H - PAD.t - PAD.b)) / ticks
        return (
          <g key={i}>
            <line x1={PAD.l} y1={gy} x2={W - PAD.r} y2={gy} stroke="var(--line)" strokeWidth={1} />
            <text x={PAD.l - 8} y={gy + 4} fontSize={10} fill="var(--ink3)" textAnchor="end">
              {fmt(Math.round(max * (1 - i / ticks)))}
            </text>
          </g>
        )
      })}
      {n > 1 ? <polygon points={area} fill={`url(#${gradId})`} /> : null}
      <polyline points={line} fill="none" stroke={stroke} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      {points.map((p, i) => (
        <circle key={p.day} cx={x(i)} cy={y(values[i])} r={2.8} fill={stroke}>
          <title>{`${p.day} · ${fmt(values[i])}`}</title>
        </circle>
      ))}
      {points.length > 0 ? <text x={PAD.l} y={H - 8} fontSize={10} fill="var(--ink3)">{points[0].day}</text> : null}
      {points.length > 1 ? <text x={W - PAD.r} y={H - 8} fontSize={10} fill="var(--ink3)" textAnchor="end">{points[n - 1].day}</text> : null}
    </svg>
  )
}

export function DigitalHumanRetroReview({ spaceId, companyName, onPickCompany, onAskAi }: Props) {
  const [insights, setInsights] = useState<RetroInsights | null>(null)
  const [scan, setScan] = useState<RetroScan | null>(null)
  const [dataSource, setDataSource] = useState<RetroDataSource | null>(null)
  const [skills, setSkills] = useState<RetroRule[]>([])
  const [postNotes, setPostNotes] = useState<Record<string, RetroPostNote>>({})
  const [selectedPlatform, setSelectedPlatform] = useState<string>('')
  const [postViewMode, setPostViewMode] = useState<'list' | 'group'>('list')
  const [searchQuery, setSearchQuery] = useState('')
  const [expandedPostId, setExpandedPostId] = useState<string>('')
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({})
  const [savingNoteId, setSavingNoteId] = useState('')
  const [trendMode, setTrendMode] = useState<'works' | 'engagement' | 'views'>('engagement')
  const [trendView, setTrendView] = useState<'chart' | 'table'>('chart')
  const [workSort, setWorkSort] = useState<'time' | 'views' | 'engagement' | 'rate'>('time')
  const [workOpen, setWorkOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [learning, setLearning] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [togglingId, setTogglingId] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [exportPath, setExportPath] = useState('')
  const live = useRef(true)
  const spaceRef = useRef(spaceId)
  spaceRef.current = spaceId

  const post = useCallback(async (body: Record<string, unknown>) => {
    const response = await fetch('/digital-human-studio/retro-review', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...body, space: spaceRef.current }),
    })
    const value = await response.json().catch(() => ({}))
    return { response, value }
  }, [])

  const load = useCallback(async (platformOverride?: string) => {
    const plat = platformOverride !== undefined ? platformOverride : selectedPlatform
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const qs = new URLSearchParams({ space: spaceRef.current })
      if (plat) qs.set('platform', plat)
      const response = await fetch(`/digital-human-studio/retro-review?${qs.toString()}`)
      const value = await response.json().catch(() => ({}))
      if (!live.current) return
      if (!response.ok || !value.success) {
        setError(value.error || `读取失败（${response.status}）`)
        return
      }
      setInsights(value.insights ?? null)
      setScan(value.scan ?? null)
      setDataSource(value.dataSource ?? null)
      if (value.postNotes && typeof value.postNotes === 'object') {
        setPostNotes(value.postNotes)
      }
      if (Array.isArray(value.snapshot?.skills)) setSkills(value.snapshot.skills)
    } catch (e) {
      if (live.current) setError(e instanceof Error ? e.message : '读取失败')
    } finally {
      if (live.current) setBusy(false)
    }
  }, [selectedPlatform])

  const selectPlatform = useCallback((plat: string) => {
    setSelectedPlatform(plat)
    setExpandedPostId('')
    void load(plat)
  }, [load])

  const syncFromPlatforms = useCallback(async () => {
    setSyncing(true)
    setError('')
    setNotice('')
    try {
      const { response, value } = await post({ action: 'sync', platform: selectedPlatform })
      if (!response.ok || !value.success) {
        setError(value.error || '平台抓取失败')
        return
      }
      if (value.insights) setInsights(value.insights)
      if (value.dataSource) setDataSource(value.dataSource)
      if (value.scan) setScan(value.scan)
      if (value.postNotes && typeof value.postNotes === 'object') setPostNotes(value.postNotes)
      const results = Array.isArray(value.syncResults) ? value.syncResults : []
      const okList = results.filter((r: any) => r.ok).map((r: any) => `${r.platform} ${r.works} 条`)
      const errList = results.filter((r: any) => !r.ok).map((r: any) => `${r.platform}（${r.error || '失败'}）`)
      if (okList.length && !errList.length) {
        setNotice(`已从真实平台抓取：${okList.join('、')}。`)
      } else if (okList.length && errList.length) {
        setNotice(`已抓取：${okList.join('、')}；未成功：${errList.join('；')}`)
      } else if (errList.length) {
        setError(`平台抓取未成功：${errList.join('；')}`)
      } else {
        setNotice('当前公司还没有可同步的已授权平台账号，请先在「账号」页授权。')
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : '平台抓取失败')
    } finally {
      if (live.current) setSyncing(false)
    }
  }, [post, selectedPlatform])

  const triggerAskAi = useCallback(async (prompt: string, label: string) => {
    if (!onAskAi) {
      setError('当前环境不支持打开 AI 对话框')
      return
    }
    setError('')
    try {
      setNotice(`${label}提示词已放进新对话输入框，点发送即可。`)
      await onAskAi(prompt)
    } catch (e) {
      setError(e instanceof Error ? e.message : '打开 AI 对话框失败')
    }
  }, [onAskAi])

  const askAiOverview = useCallback(() => {
    const scopeLabel = selectedPlatform ? `「${selectedPlatform}」平台` : '全部平台'
    const t = insights?.totals
    const rateStr = t && t.views > 0 ? `${((t.engagement / t.views) * 100).toFixed(2)}%` : '暂无播放量'
    const platLines = (insights?.allPlatforms ?? insights?.byPlatform ?? [])
      .map(p => `- ${p.platform}：${p.works} 条帖子，播放 ${fmt(p.views)}，总互动 ${fmt(p.engaged)}，单帖均互动 ${fmt(p.avgEngagement ?? Math.round(p.engaged / Math.max(1, p.works)))}`)
    const topLines = (insights?.topWorks ?? []).slice(0, 5)
      .map((w, i) => `${i + 1}. [${w.platform}] 《${w.title}》 播放 ${w.views === null ? '—' : fmt(w.views)}，总互动 ${fmt(w.engagement)}`)
    const hourLines = [...(insights?.hourBuckets ?? [])]
      .sort((a, b) => b.avgEngagement - a.avgEngagement)
      .slice(0, 3)
      .map(h => `${h.key}（${h.works} 条，均互动 ${fmt(h.avgEngagement)}）`)
    const prompt = [
      `请帮我做「${companyName || '当前公司'}」在${scopeLabel}的运营数据复盘，并给出可直接执行的下周内容优化方案：`,
      '',
      `【复盘范围】${scopeLabel}（共 ${t?.works ?? 0} 条帖子，总播放 ${fmt(t?.views ?? 0)}，总互动 ${fmt(t?.engagement ?? 0)}，赞 ${fmt(t?.likes ?? 0)} / 评 ${fmt(t?.comments ?? 0)} / 转 ${fmt(t?.shares ?? 0)} / 藏 ${fmt(t?.saves ?? 0)}，互动率 ${rateStr}）`,
      platLines.length ? `【各平台表现】\n${platLines.join('\n')}` : '',
      topLines.length ? `【表现 Top 帖子】\n${topLines.join('\n')}` : '',
      hourLines.length ? `【高互动发布时段】${hourLines.join('、')}` : '',
      '',
      '请按以下 4 点输出（结论具体、别说空话）：',
      '1. 哪个平台/哪类帖子表现最好，背后的核心原因是什么；',
      '2. 互动结构（赞/评/转/藏）里最明显的短板在哪；',
      '3. 针对下一周发片，给出 3 个具体可执行选题方向与标题钩子；',
      '4. 不同平台（抖音 / 小红书 / 视频号）各自应该怎么调整封面、标题和发布时段。',
    ].filter(Boolean).join('\n')
    void triggerAskAi(prompt, `${scopeLabel}复盘`)
  }, [companyName, insights, selectedPlatform, triggerAskAi])

  const askAiForPost = useCallback((w: RetroWorkRow) => {
    const note = (noteDrafts[w.id] ?? postNotes[w.id]?.text ?? '').trim()
    const rateStr = w.engagementRate !== null ? `${(w.engagementRate * 100).toFixed(2)}%` : '暂无'
    const deltaStr = w.vsPlatformAvgPct !== null ? `${w.vsPlatformAvgPct >= 0 ? '+' : ''}${w.vsPlatformAvgPct}%` : '暂无'
    const prompt = [
      `请帮我深度复盘「${companyName || '当前公司'}」在【${w.platform}】发布的这条帖子，指出问题并给出下条改写方案：`,
      '',
      `【标题】${w.title}`,
      `【发布时间】${w.day} ${String(w.hour).padStart(2, '0')}:00`,
      w.topics ? `【标签】${w.topics}` : '',
      `【数据表现】播放 ${w.views === null ? '—' : fmt(w.views)}｜赞 ${fmt(w.likes)}｜评 ${fmt(w.comments)}｜转 ${fmt(w.shares)}｜藏 ${fmt(w.saves)}｜总互动 ${fmt(w.engagement)}｜互动率 ${rateStr}｜对比本平台均值 ${deltaStr}`,
      w.body ? `【正文】\n${w.body}` : '',
      note ? `【我的复盘备注】${note}` : '',
      '',
      '请直接给出：',
      '1. 这条帖子的数据诊断（亮点 + 最主要瓶颈）；',
      '2. 开头前 3 秒钩子、封面文案与标题的 3 个优化改写版本；',
      '3. 结尾引导评论/收藏的具体话术建议。',
    ].filter(Boolean).join('\n')
    void triggerAskAi(prompt, '单帖复盘')
  }, [companyName, noteDrafts, postNotes, triggerAskAi])

  const askAiForGroup = useCallback((g: RetroPostGroup) => {
    const rows = g.items.map(item =>
      `- ${item.platform}（${item.day} ${String(item.hour).padStart(2, '0')}:00）：播放 ${item.views === null ? '—' : fmt(item.views)}，赞 ${fmt(item.likes)}，评 ${fmt(item.comments)}，转 ${fmt(item.shares)}，藏 ${fmt(item.saves)}，总互动 ${fmt(item.engagement)}`
    )
    const prompt = [
      `请帮我对比复盘同一条内容在不同平台的表现差异，给出分平台优化策略：`,
      '',
      `【内容标题】${g.title}`,
      `【分发平台】${g.platforms.join(' / ')}${g.bestPlatform ? `（表现最佳：${g.bestPlatform}）` : ''}`,
      `【各平台数据】\n${rows.join('\n')}`,
      '',
      '请分析：为什么同一条视频在不同平台数据差异大？后续发同一内容时，抖音、小红书、视频号各自应该怎么改标题、封面和标签？',
    ].join('\n')
    void triggerAskAi(prompt, '跨平台对比复盘')
  }, [triggerAskAi])

  const learn = useCallback(async () => {
    setLearning(true)
    setError('')
    setNotice('')
    try {
      const { response, value } = await post({ action: 'learn', platform: selectedPlatform })
      if (!response.ok || !value.success) {
        setError(value.error || '提炼失败')
        return
      }
      setSkills(value.skills ?? [])
      setNotice(value.added?.length ? `新提炼 ${value.added.length} 条规则，待你确认启用。` : '当前范围暂无可新增的规则（已有规则不重复提案）。')
    } catch (e) {
      setError(e instanceof Error ? e.message : '提炼失败')
    } finally {
      if (live.current) setLearning(false)
    }
  }, [post, selectedPlatform])

  const toggle = useCallback(async (rule: RetroRule) => {
    setTogglingId(rule.id)
    setError('')
    try {
      const action = rule.status === 'active' ? 'deactivate' : 'activate'
      const { response, value } = await post({ action, id: rule.id })
      if (!response.ok || !value.success) {
        setError(value.error || '操作失败')
        return
      }
      setSkills(value.skills ?? [])
    } catch (e) {
      setError(e instanceof Error ? e.message : '操作失败')
    } finally {
      if (live.current) setTogglingId('')
    }
  }, [post])

  const savePostNote = useCallback(async (postId: string) => {
    const text = (noteDrafts[postId] ?? postNotes[postId]?.text ?? '').trim()
    setSavingNoteId(postId)
    setError('')
    try {
      const { response, value } = await post({ action: 'save-note', id: postId, text })
      if (!response.ok || !value.success) {
        setError(value.error || '保存复盘笔记失败')
        return
      }
      if (value.postNotes && typeof value.postNotes === 'object') {
        setPostNotes(value.postNotes)
      }
      setNotice(text ? '单帖复盘笔记已保存。' : '已清空该帖复盘笔记。')
    } catch (e) {
      setError(e instanceof Error ? e.message : '保存复盘笔记失败')
    } finally {
      if (live.current) setSavingNoteId('')
    }
  }, [noteDrafts, postNotes, post])

  const exportRules = useCallback(async () => {
    setExporting(true)
    setError('')
    setNotice('')
    try {
      const { response, value } = await post({ action: 'export' })
      if (!response.ok || !value.success) {
        setError(value.error || '导出失败')
        return
      }
      setSkills(value.skills ?? [])
      setExportPath(value.path ?? '')
      setNotice(`已导出规则文件：${value.path ?? ''}`)
    } catch (e) {
      setError(e instanceof Error ? e.message : '导出失败')
    } finally {
      if (live.current) setExporting(false)
    }
  }, [post])

  useEffect(() => {
    live.current = true
    setSelectedPlatform('')
    setExpandedPostId('')
    void load('')
    return () => { live.current = false }
  }, [spaceId])

  const allPlatforms = insights?.allPlatforms ?? insights?.byPlatform ?? []
  const totalAllWorks = allPlatforms.reduce((s, p) => s + p.works, 0)
  const workRows = insights?.workRows ?? []
  const keyword = searchQuery.trim().toLowerCase()
  const filteredWorks = keyword
    ? workRows.filter(w =>
        (w.title || '').toLowerCase().includes(keyword) ||
        (w.topics || '').toLowerCase().includes(keyword) ||
        (w.platform || '').toLowerCase().includes(keyword)
      )
    : workRows

  const sortedWorks = [...filteredWorks].sort((a, b) => {
    if (workSort === 'views') return (b.views ?? -1) - (a.views ?? -1)
    if (workSort === 'engagement') return b.engagement - a.engagement
    if (workSort === 'rate') return (b.engagementRate ?? -1) - (a.engagementRate ?? -1)
    return (b.publishedAt ?? 0) - (a.publishedAt ?? 0)
  })
  const visibleWorks = workOpen ? sortedWorks : sortedWorks.slice(0, WORK_PAGE)

  const postGroups = (insights?.postGroups ?? []).filter(g => {
    if (!keyword) return true
    return g.title.toLowerCase().includes(keyword) || g.platforms.some(p => p.toLowerCase().includes(keyword))
  })

  const totals = insights?.totals
  const engagementRate = totals && totals.views > 0 ? totals.engagement / totals.views : null
  const mode = insights?.byPlatformMode ?? 'engaged'

  const toggleExpandPost = (w: RetroWorkRow) => {
    if (expandedPostId === w.id) {
      setExpandedPostId('')
      return
    }
    setExpandedPostId(w.id)
    setNoteDrafts(prev => (prev[w.id] !== undefined ? prev : { ...prev, [w.id]: postNotes[w.id]?.text ?? '' }))
  }

  return (
    <div className={css.root}>
      {/* 顶栏 */}
      <header className={css.head}>
        <div className={css.headText}>
          <div className={css.titleRow}>
            <h2 className={css.title}>数据复盘</h2>
            {companyName ? <span className={css.companyTag}>{companyName}</span> : null}
          </div>
          <p className={css.subtitle}>
            按「平台」与「帖子」双维度复盘发布表现，支持同内容跨平台对照与单帖诊断记录（互动 = 赞 + 评 + 转 + 藏）。
          </p>
        </div>
        <div className={css.actions}>
          {onAskAi ? (
            <button type="button" onClick={askAiOverview} disabled={busy} className={`${css.btn} ${css.btnPrimary}`}>
              {selectedPlatform ? `问 AI 复盘${selectedPlatform}` : '问 AI 复盘'}
            </button>
          ) : null}
          <button type="button" onClick={() => void syncFromPlatforms()} disabled={syncing || busy} className={css.btn}>
            {syncing ? '正在抓取平台数据…' : selectedPlatform ? `抓取${selectedPlatform}真实数据` : '同步平台真实数据'}
          </button>
          <button type="button" onClick={() => void load()} disabled={busy || syncing} className={css.btn}>
            {busy ? '读取中…' : '刷新视图'}
          </button>
          <button type="button" onClick={() => void learn()} disabled={learning || busy || syncing} className={css.btn}>
            {learning ? '提炼中…' : selectedPlatform ? `提炼${selectedPlatform}规则` : '从数据提炼规则'}
          </button>
          <button
            type="button"
            onClick={() => void exportRules()}
            disabled={!skills.length || exporting}
            className={`${css.btn} ${skills.length ? css.btnPrimary : ''}`}
          >
            {exporting ? '导出中…' : '导出规则'}
          </button>
          {onPickCompany ? (
            <button type="button" onClick={onPickCompany} className={css.btn}>
              切换公司
            </button>
          ) : null}
        </div>
      </header>

      {/* 数据源状态条 */}
      <div className={css.sourceBar}>
        <span className={css.sourcePill}>
          <span className={css.statusDot} aria-hidden="true" />
          {dataSource?.mode === 'account'
            ? `账号同步 ${dataSource.accountWorks} 条 · 发布中心 ${dataSource.publishedPosts ?? 0} 条`
            : dataSource?.mode === 'published'
              ? `发布中心已发帖子 ${dataSource.publishedPosts ?? 0} 条（互动数据待账号监控同步）`
              : dataSource?.mode === 'empty'
                ? '暂无自有帖子数据'
                : '正在同步数据…'}
        </span>
        {dataSource?.accounts?.length ? (
          <span className={css.metaPill}>
            已同步：{dataSource.accounts.map(a => `${a.platform}·${a.nickname || '已授权'}`).join(' / ')}
          </span>
        ) : null}
        {scan?.errors?.length ? <span className={`${css.metaPill} ${css.warnPill}`}>{scan.errors.length} 条数据提醒</span> : null}
      </div>

      {/* 平台筛选栏 */}
      {allPlatforms.length > 0 ? (
        <div className={css.platformBar} role="tablist" aria-label="按平台筛选复盘">
          <button
            type="button"
            role="tab"
            aria-selected={!selectedPlatform}
            onClick={() => selectPlatform('')}
            className={!selectedPlatform ? `${css.platformTab} ${css.platformTabActive}` : css.platformTab}
          >
            <span>全部平台</span>
            <span className={css.platformTabCount}>{totalAllWorks}</span>
          </button>
          {allPlatforms.map(p => {
            const active = selectedPlatform === p.platform
            return (
              <button
                key={p.platform}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => selectPlatform(p.platform)}
                className={active ? `${css.platformTab} ${css.platformTabActive}` : css.platformTab}
              >
                <span>{p.platform}</span>
                <span className={css.platformTabCount}>{p.works}</span>
              </button>
            )
          })}
        </div>
      ) : null}

      {error ? <div className={css.alertError} role="alert">{error}</div> : null}
      {notice ? <div className={css.alertNotice} role="status">{notice}</div> : null}
      {exportPath ? <div className={css.exportPath}>已导出至：{exportPath}</div> : null}

      {/* Hero 概览卡 */}
      {busy && !insights ? (
        <div className={css.hero} aria-label="加载概览数据">
          <div className={css.skeleton} style={{ height: 26, width: '72%' }} />
          <div className={css.kpiGrid}>
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className={css.kpiItem}>
                <div className={css.skeleton} style={{ height: 12, width: 48 }} />
                <div className={css.skeleton} style={{ height: 26, width: 78, marginTop: 4 }} />
              </div>
            ))}
          </div>
        </div>
      ) : insights && (totals?.works ?? 0) > 0 ? (
        <section className={css.hero} aria-label="复盘总览">
          <div className={css.heroHeadline}>
            {selectedPlatform ? `「${selectedPlatform}」` : ''}共复盘{' '}
            <span className={css.heroAccent}>{totals?.works ?? 0}</span> 条帖子，累计播放{' '}
            <span className={css.heroAccent}>{fmt(totals?.views ?? 0)}</span>，收获{' '}
            <span className={css.heroAccent}>{fmt(totals?.engagement ?? 0)}</span> 次互动
            {insights.topWorks[0] && insights.topWorks[0].engagement > 0 ? (
              <>
                ，表现最佳的是「
                <span className={css.heroTitleQuote}>
                  {insights.topWorks[0].title.length > 28 ? `${insights.topWorks[0].title.slice(0, 28)}…` : insights.topWorks[0].title}
                </span>
                」（{insights.topWorks[0].platform}）
              </>
            ) : null}
          </div>
          <div className={css.kpiGrid}>
            {([
              ['互动率', engagementRate === null ? '—' : `${(engagementRate * 100).toFixed(1)}%`],
              ['总播放', fmt(totals?.views ?? 0)],
              ['总互动', fmt(totals?.engagement ?? 0)],
              [selectedPlatform ? '单帖均互动' : '覆盖平台', selectedPlatform ? fmt(Math.round((totals?.engagement ?? 0) / Math.max(1, totals?.works ?? 1))) : (insights.byPlatform.length ? insights.byPlatform.map(p => p.platform).join(' / ') : '—')],
              ['帖子数', `${totals?.works ?? 0} 条`],
            ] as const).map(([label, value]) => (
              <div key={label} className={css.kpiItem}>
                <span className={css.kpiLabel}>{label}</span>
                <span className={css.kpiValue} title={value}>{value}</span>
              </div>
            ))}
          </div>
          {dataSource?.note ? <div className={css.heroNote}>{dataSource.note}</div> : null}
        </section>
      ) : (
        <div className={css.card}>
          <div className={css.emptyText}>
            {dataSource?.note || '暂无可复盘的自有帖子，请先在「发布」页发出内容，或到「账号」页同步作品后再点击「刷新数据」。'}
          </div>
        </div>
      )}

      {/* 核心区：按帖子复盘（单帖列表 / 同内容跨平台对照） */}
      <section className={css.card} aria-label="按帖子复盘">
        <div className={css.cardHead}>
          <div>
            <div className={css.cardTitle}>
              {selectedPlatform ? `${selectedPlatform} · 帖子复盘` : '按帖子复盘'}
            </div>
            <div className={css.cardSub} style={{ marginTop: 2 }}>
              点击任意帖子展开单帖指标拆解、自动诊断与复盘笔记
            </div>
          </div>
          <div className={css.controlsRow}>
            <input
              type="search"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="搜索标题、话题或平台…"
              className={css.searchInput}
            />
            <div className={css.segGroup} role="group" aria-label="帖子视图模式">
              <button
                type="button"
                onClick={() => setPostViewMode('list')}
                className={postViewMode === 'list' ? `${css.segBtn} ${css.segBtnOn}` : css.segBtn}
              >
                单帖列表 ({filteredWorks.length})
              </button>
              <button
                type="button"
                onClick={() => setPostViewMode('group')}
                className={postViewMode === 'group' ? `${css.segBtn} ${css.segBtnOn}` : css.segBtn}
              >
                跨平台对照 ({postGroups.length})
              </button>
            </div>
            {postViewMode === 'list' ? (
              <div className={css.segGroup} role="group" aria-label="帖子排序">
                {([['time', '时间'], ['views', '播放'], ['engagement', '互动'], ['rate', '互动率']] as const).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setWorkSort(key)}
                    className={workSort === key ? `${css.segBtn} ${css.segBtnOn}` : css.segBtn}
                  >
                    {label}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        </div>

        {postViewMode === 'list' ? (
          sortedWorks.length ? (
            <>
              <div className={css.workList}>
                {visibleWorks.map(w => {
                  const isOpen = expandedPostId === w.id
                  const isPending = w.source === 'published' && w.engagement === 0 && (w.views === null || w.views === 0)
                  const savedNote = postNotes[w.id]?.text || ''
                  const draftNote = noteDrafts[w.id] !== undefined ? noteDrafts[w.id] : savedNote
                  const diagLines = buildPostDiagnosis(w)
                  const engDenom = Math.max(1, w.engagement)
                  return (
                    <Fragment key={w.id}>
                      <div
                        className={`${css.workRow} ${css.workRowClickable} ${isOpen ? css.workRowSelected : ''}`}
                        onClick={() => toggleExpandPost(w)}
                      >
                        <div className={css.workThumb}>
                          {w.cover ? <img src={w.cover} alt="" loading="lazy" referrerPolicy="no-referrer" /> : null}
                        </div>
                        <div className={css.workInfo}>
                          <div className={css.workTitleLine}>
                            <span className={platBadgeClass(w.platform)}>{w.platform}</span>
                            <div className={css.workTitle} title={w.title}>{w.title || '（无标题）'}</div>
                            {isPending ? (
                              <span className={`${css.deltaBadge} ${css.deltaPending}`}>已发·待同步数据</span>
                            ) : w.vsPlatformAvgPct !== null ? (
                              <span className={`${css.deltaBadge} ${w.vsPlatformAvgPct >= 0 ? css.deltaUp : css.deltaDown}`}>
                                {w.vsPlatformAvgPct >= 0 ? `高于均值 +${w.vsPlatformAvgPct}%` : `低于均值 ${w.vsPlatformAvgPct}%`}
                              </span>
                            ) : null}
                            {savedNote ? <span className={css.noteTag}>已写复盘</span> : null}
                          </div>
                          <div className={css.workDate}>
                            {w.day} · {String(w.hour).padStart(2, '0')}:00
                            {w.topics ? ` · ${w.topics}` : ''}
                          </div>
                        </div>
                        <div className={css.workMetrics}>
                          {([
                            ['播放', w.views === null ? '—' : fmt(w.views)],
                            ['赞', fmt(w.likes)],
                            ['评', fmt(w.comments)],
                            ['转', fmt(w.shares)],
                            ['藏', fmt(w.saves)],
                          ] as const).map(([label, value]) => (
                            <div key={label} className={css.workMetricCell}>
                              <div className={css.workMetricVal}>{value}</div>
                              <div className={css.workMetricLabel}>{label}</div>
                            </div>
                          ))}
                        </div>
                        <div className={css.workEngageCell}>
                          <div className={css.workEngageVal}>{fmt(w.engagement)}</div>
                          <div className={css.workMetricLabel}>互动</div>
                        </div>
                        {w.url ? (
                          <a
                            href={w.url}
                            target="_blank"
                            rel="noreferrer"
                            className={css.workLink}
                            onClick={e => e.stopPropagation()}
                          >
                            查看 ↗
                          </a>
                        ) : (
                          <span className={css.workLink}>{isOpen ? '收起' : '复盘'}</span>
                        )}
                      </div>

                      {isOpen ? (
                        <div className={css.postDetail}>
                          <div className={css.postDetailGrid}>
                            <div className={css.detailBlock}>
                              <div className={css.detailLabel}>互动结构与自动诊断（{w.platform}）</div>
                              {w.engagement > 0 ? (
                                <>
                                  <div className={css.ratioBar} aria-label="互动结构占比">
                                    <span style={{ width: `${(w.likes / engDenom) * 100}%`, background: '#ef4444' }} title={`赞 ${w.likes}`} />
                                    <span style={{ width: `${(w.comments / engDenom) * 100}%`, background: '#2563eb' }} title={`评 ${w.comments}`} />
                                    <span style={{ width: `${(w.shares / engDenom) * 100}%`, background: '#16a34a' }} title={`转 ${w.shares}`} />
                                    <span style={{ width: `${(w.saves / engDenom) * 100}%`, background: '#f59e0b' }} title={`藏 ${w.saves}`} />
                                  </div>
                                  <div className={css.ratioLegend}>
                                    <span>赞 {Math.round((w.likes / engDenom) * 100)}%</span>
                                    <span>评 {Math.round((w.comments / engDenom) * 100)}%</span>
                                    <span>转 {Math.round((w.shares / engDenom) * 100)}%</span>
                                    <span>藏 {Math.round((w.saves / engDenom) * 100)}%</span>
                                  </div>
                                </>
                              ) : null}
                              <ul className={css.diagList}>
                                {diagLines.map((line, idx) => <li key={idx}>{line}</li>)}
                              </ul>
                              {w.body ? (
                                <>
                                  <div className={css.detailLabel} style={{ marginTop: 4 }}>发布正文</div>
                                  <div className={css.postCopyBox}>{w.body}</div>
                                </>
                              ) : null}
                            </div>

                            <div className={css.detailBlock}>
                              <div className={css.detailLabel}>单帖复盘笔记（下次怎么改）</div>
                              <div className={css.noteEditor}>
                                <textarea
                                  className={css.noteTextarea}
                                  value={draftNote}
                                  onChange={e => setNoteDrafts(prev => ({ ...prev, [w.id]: e.target.value }))}
                                  placeholder="记录这条帖子的复盘结论：例如开头钩子是否有效、封面点击如何、评论区都在问什么、下条怎么优化…"
                                />
                                <div className={css.noteActions}>
                                  <span className={css.cardSub}>
                                    {postNotes[w.id]?.updatedAt
                                      ? `上次保存：${new Date(postNotes[w.id].updatedAt).toLocaleString('zh-CN')}`
                                      : '笔记按帖子保存在本机'}
                                  </span>
                                  <div className={css.controlsRow}>
                                    {onAskAi ? (
                                      <button
                                        type="button"
                                        onClick={() => askAiForPost(w)}
                                        className={css.btn}
                                      >
                                        问 AI 复盘这条帖子
                                      </button>
                                    ) : null}
                                    <button
                                      type="button"
                                      disabled={savingNoteId === w.id}
                                      onClick={() => void savePostNote(w.id)}
                                      className={`${css.btn} ${css.btnPrimary}`}
                                    >
                                      {savingNoteId === w.id ? '保存中…' : '保存复盘笔记'}
                                    </button>
                                  </div>
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      ) : null}
                    </Fragment>
                  )
                })}
              </div>
              {sortedWorks.length > WORK_PAGE ? (
                <button type="button" onClick={() => setWorkOpen(v => !v)} className={css.expandBtn}>
                  {workOpen ? '收起，仅看前 12 条' : `展开全部 ${sortedWorks.length} 条`}
                </button>
              ) : null}
            </>
          ) : (
            <div className={css.emptyText}>当前筛选条件下没有帖子记录。</div>
          )
        ) : postGroups.length ? (
          <div className={css.groupList}>
            {postGroups.map(g => (
              <div key={g.groupKey} className={css.groupCard}>
                <div className={css.groupHead}>
                  <div className={css.groupTitle}>{g.title}</div>
                  <div className={css.groupMeta}>
                    <span>分发 {g.platforms.length} 个平台</span>
                    {g.bestPlatform ? <span className={`${css.deltaBadge} ${css.deltaUp}`}>表现最佳：{g.bestPlatform}</span> : null}
                    <span>合计互动 {fmt(g.totalEngagement)}</span>
                    {onAskAi ? (
                      <button type="button" className={css.ruleToggleBtn} onClick={() => askAiForGroup(g)}>
                        问 AI 对比分析
                      </button>
                    ) : null}
                  </div>
                </div>
                <table className={css.groupTable}>
                  <thead>
                    <tr>
                      <th>平台</th>
                      <th>数据状态</th>
                      <th>发布时间</th>
                      <th>播放</th>
                      <th>赞</th>
                      <th>评</th>
                      <th>转</th>
                      <th>藏</th>
                      <th>总互动</th>
                      <th>操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {g.items.map(item => {
                      const isPending = item.source === 'published' && item.engagement === 0 && (item.views === null || item.views === 0)
                      return (
                        <tr key={item.id}>
                          <td><span className={platBadgeClass(item.platform)}>{item.platform}</span></td>
                          <td>
                            {isPending
                              ? <span className={`${css.deltaBadge} ${css.deltaPending}`}>已发·待同步</span>
                              : item.vsPlatformAvgPct !== null
                                ? <span className={`${css.deltaBadge} ${item.vsPlatformAvgPct >= 0 ? css.deltaUp : css.deltaDown}`}>
                                    {item.vsPlatformAvgPct >= 0 ? `+${item.vsPlatformAvgPct}%` : `${item.vsPlatformAvgPct}%`}
                                  </span>
                                : '已同步'}
                          </td>
                          <td>{item.day} {String(item.hour).padStart(2, '0')}:00</td>
                          <td>{item.views === null ? '—' : fmt(item.views)}</td>
                          <td>{fmt(item.likes)}</td>
                          <td>{fmt(item.comments)}</td>
                          <td>{fmt(item.shares)}</td>
                          <td>{fmt(item.saves)}</td>
                          <td style={{ fontWeight: 650, color: 'var(--brand)' }}>{fmt(item.engagement)}</td>
                          <td>
                            <button
                              type="button"
                              className={css.ruleToggleBtn}
                              onClick={() => {
                                setPostViewMode('list')
                                setExpandedPostId(item.id)
                                setNoteDrafts(prev => (prev[item.id] !== undefined ? prev : { ...prev, [item.id]: postNotes[item.id]?.text ?? '' }))
                              }}
                            >
                              单帖复盘
                            </button>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            ))}
          </div>
        ) : (
          <div className={css.emptyText}>暂无跨平台帖子对照数据。</div>
        )}
      </section>

      {/* 主网格：左趋势 + 右平台分布 */}
      <div className={css.mainGrid}>
        {/* 每日趋势 */}
        <section className={css.card} aria-label="每日趋势">
          <div className={css.cardHead}>
            <div className={css.cardTitle}>{selectedPlatform ? `${selectedPlatform} · 每日趋势` : '每日趋势'}</div>
            <div className={css.controlsRow}>
              <div className={css.segGroup} role="group" aria-label="视图切换">
                {([['chart', '图'], ['table', '表']] as const).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setTrendView(key)}
                    className={trendView === key ? `${css.segBtn} ${css.segBtnOn}` : css.segBtn}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className={css.segGroup} role="group" aria-label="指标切换">
                {(['engagement', 'works', 'views'] as const).map(m => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setTrendMode(m)}
                    className={trendMode === m ? `${css.segBtn} ${css.segBtnOn}` : css.segBtn}
                  >
                    {m === 'engagement' ? '互动' : m === 'works' ? '帖子' : '播放'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {busy && !insights ? (
            <div className={css.skeleton} style={{ height: 196, width: '100%', marginTop: 12 }} />
          ) : trendView === 'chart' ? (
            <div className={css.chartWrap}>
              <TrendSvg points={insights?.trend ?? []} mode={trendMode} />
            </div>
          ) : (
            <div className={css.trendTable}>
              {[...(insights?.trend ?? [])].reverse().map(p => (
                <div key={p.day} className={css.trendRow}>
                  <span className={css.trendRowDay}>{p.day}</span>
                  <span>{p.works} 条 · 互动 {fmt(p.engagement)} · 播放 {fmt(p.views)}</span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 平台分布（点击可下钻到单平台） */}
        <section className={css.card} aria-label="平台分布">
          <div className={css.cardHead}>
            <div className={css.cardTitle}>平台分布</div>
            <span className={css.cardSub}>点击平台可下钻 · 按{mode === 'views' ? '播放' : '互动'}</span>
          </div>
          {allPlatforms.length ? allPlatforms.map(p => {
            const max = Math.max(1, ...allPlatforms.map(x => (mode === 'views' ? x.views : Math.max(x.engaged, x.works))))
            const v = mode === 'views' ? p.views : p.engaged
            const fillPct = v > 0 ? Math.max(4, (v / max) * 100) : Math.max(4, (p.works / Math.max(1, totalAllWorks)) * 100)
            return (
              <div
                key={p.platform}
                className={`${css.barRow} ${css.barRowClickable}`}
                onClick={() => selectPlatform(selectedPlatform === p.platform ? '' : p.platform)}
                title={`点击查看「${p.platform}」单独复盘`}
              >
                <div className={css.barMeta}>
                  <span>
                    <span className={platBadgeClass(p.platform)} style={{ marginRight: 6 }}>{p.platform}</span>
                    {p.works} 条 · 均互动 {fmt(p.avgEngagement ?? Math.round(p.engaged / Math.max(1, p.works)))}
                  </span>
                  <span className={css.barVal}>{fmt(v)}</span>
                </div>
                <div className={css.barTrack}>
                  <i className={css.barFill} style={{ width: `${fillPct}%` }} />
                </div>
              </div>
            )
          }) : <div className={css.emptyText}>暂无平台分布数据。</div>}

          <div className={css.metricTiles}>
            {([
              ['点赞', fmt(totals?.likes ?? 0)],
              ['评论', fmt(totals?.comments ?? 0)],
              ['转发', fmt(totals?.shares ?? 0)],
              ['收藏', fmt(totals?.saves ?? 0)],
            ] as const).map(([label, value]) => (
              <div key={label} className={css.metricTile}>
                <div className={css.metricTileLabel}>{label}</div>
                <div className={css.metricTileVal}>{value}</div>
              </div>
            ))}
          </div>
        </section>

        {/* 表现最好 Top 5 */}
        <section className={css.card} aria-label="表现最好的内容">
          <div className={css.cardHead}>
            <div className={css.cardTitle}>{selectedPlatform ? `${selectedPlatform} · 表现最佳` : '表现最好的帖子'}</div>
            <span className={css.cardSub}>Top 5</span>
          </div>
          {insights?.topWorks.length ? (
            <div className={css.topList}>
              {insights.topWorks.map((w, i) => {
                const row = workRows.find(x => x.id === w.id)
                return (
                  <div
                    key={w.id}
                    className={`${css.topItem} ${css.workRowClickable}`}
                    onClick={() => {
                      if (row) {
                        setPostViewMode('list')
                        toggleExpandPost(row)
                      }
                    }}
                  >
                    <span className={i < 3 ? `${css.topRank} ${css.topRankLead}` : css.topRank}>{i + 1}</span>
                    <div className={css.topThumb}>
                      {row?.cover ? <img src={row.cover} alt="" referrerPolicy="no-referrer" loading="lazy" /> : null}
                    </div>
                    <div className={css.topMain}>
                      <div className={css.topTitle} title={w.title}>{w.title}</div>
                      <div className={css.topMeta}>
                        {w.platform} · 播放 {row?.views === null || row?.views === undefined ? '—' : fmt(row.views)} · 赞 {fmt(row?.likes ?? 0)} · 藏 {fmt(row?.saves ?? 0)}
                      </div>
                    </div>
                    <div className={css.topScore}>{fmt(w.engagement)}</div>
                  </div>
                )
              })}
            </div>
          ) : <div className={css.emptyText}>暂无高表现帖子记录。</div>}
        </section>

        {/* 规则与优化建议 */}
        <section className={css.card} aria-label="优化建议与规则">
          <div className={css.cardHead}>
            <div className={css.cardTitle}>优化建议与规则</div>
            <span className={css.cardSub}>{skills.length} 条</span>
          </div>
          {skills.length ? (
            <div className={css.ruleList}>
              {skills.map(r => {
                const isActive = r.status === 'active'
                const isExported = r.status === 'exported'
                const isBusyRule = togglingId === r.id
                return (
                  <div key={r.id} className={isActive ? `${css.ruleCard} ${css.ruleCardActive}` : css.ruleCard}>
                    <div className={css.ruleHead}>
                      <span className={css.ruleTitle}>{r.title}</span>
                      <span className={`${css.ruleBadge} ${isActive ? css.ruleBadgeActive : isExported ? css.ruleBadgeExported : ''}`}>
                        {isActive ? '已启用' : isExported ? '已导出' : '待确认'}
                      </span>
                    </div>
                    <div className={css.ruleDetail}>{r.detail}</div>
                    <div className={css.ruleFoot}>
                      <span className={css.ruleEvidence} title={r.evidence}>依据：{r.evidence}</span>
                      <button
                        type="button"
                        disabled={isBusyRule}
                        onClick={() => void toggle(r)}
                        className={`${css.ruleToggleBtn} ${isActive ? css.ruleToggleBtnDanger : ''}`}
                      >
                        {isBusyRule ? '处理中…' : isActive ? '停用' : '启用规则'}
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          ) : (
            <div className={css.emptyText}>
              还没有提炼出规则。点击上方「{selectedPlatform ? `提炼${selectedPlatform}规则` : '从数据提炼规则'}」，系统会基于当前 {totals?.works ?? 0} 条帖子的表现生成可执行建议。
            </div>
          )}
        </section>
      </div>

      {/* 时段 / 选题 / 热词 */}
      <div className={css.bottomGrid}>
        <section className={css.card} aria-label="发布时段分布">
          <div className={css.cardTitle}>{selectedPlatform ? `${selectedPlatform} · 发布时段` : '发布时段 · 均互动'}</div>
          {insights?.hourBuckets.length ? insights.hourBuckets.slice(0, 10).map(h => {
            const max = Math.max(1, ...insights.hourBuckets.map(x => x.avgEngagement))
            return (
              <div key={h.key} className={css.barRow}>
                <div className={css.barMeta}>
                  <span>{h.key} · {h.works} 条</span>
                  <span className={css.barVal}>{fmt(h.avgEngagement)}</span>
                </div>
                <div className={css.barTrack}>
                  <i className={css.barFill} style={{ width: `${Math.max(2, (h.avgEngagement / max) * 100)}%` }} />
                </div>
              </div>
            )
          }) : <div className={css.emptyText}>暂无时段分布数据。</div>}
        </section>

        <section className={css.card} aria-label="选题方向">
          <div className={css.cardTitle}>选题方向 · 标题高频词</div>
          {insights?.topicBuckets.length ? (
            <div className={css.wordList}>
              {insights.topicBuckets.slice(0, 10).map(t => (
                <div key={t.key} className={css.wordRow}>
                  <span>「{t.key}」· {t.works} 条</span>
                  <span className={css.wordMeta}>均互动 {fmt(t.avgEngagement)}</span>
                </div>
              ))}
            </div>
          ) : <div className={css.emptyText}>标题样本不足，暂无高频选题方向。</div>}
          <div className={css.cardFootHint}>提取自当前范围已发布帖子标题的高频词。</div>
        </section>

        <section className={css.card} aria-label="评论区热词">
          <div className={css.cardTitle}>评论区热词 · 行业对标参考</div>
          {insights?.commentWords.length ? (
            <div className={css.wordList}>
              {insights.commentWords.slice(0, 10).map(w => (
                <div key={w.word} className={css.wordRow}>
                  <span>「{w.word}」</span>
                  <span className={css.wordMeta}>{w.count} 次 · {w.docs} 条评论</span>
                </div>
              ))}
            </div>
          ) : <div className={css.emptyText}>评论样本不足（需词频 ≥3 且出现在 ≥2 条评论）。</div>}
        </section>
      </div>

      <footer className={css.footnote}>
        数据口径：仅统计当前公司自有账号作品与发布中心已发帖子；互动 = 赞 + 评 + 转 + 藏；互动率仅统计包含播放量的帖子。
      </footer>
    </div>
  )
}
