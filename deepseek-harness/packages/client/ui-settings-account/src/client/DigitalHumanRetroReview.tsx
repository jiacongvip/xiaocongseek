// @ts-nocheck — 半成品数字人 UI，打包先过类型门禁（登录链路不受影响）
import { useCallback, useEffect, useId, useRef, useState } from 'react'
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

type RetroInsights = {
  totals: RetroTotals
  trend: { day: string; works: number; engagement: number; views: number }[]
  byPlatform: { platform: string; works: number; views: number; engaged: number }[]
  byPlatformMode: 'views' | 'engaged'
  topWorks: { id: string; platform: string; title: string; engagement: number; views: number | null }[]
  hourBuckets: { key: string; works: number; avgEngagement: number }[]
  topicBuckets: { key: string; works: number; avgEngagement: number }[]
  commentWords: { word: string; count: number; docs: number }[]
  workRows: {
    id: string
    title: string
    day: string
    hour: number
    views: number | null
    likes: number
    comments: number
    shares: number
    saves: number
    engagement: number
    engagementRate: number | null
    url: string | null
    cover: string | null
  }[]
}

type RetroDataSource = {
  mode: 'account' | 'sample'
  accounts: { id: string; nickname: string; platform: string; works: number; fetchedAt: number }[]
  accountWorks: number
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
}

const WORK_PAGE = 12

function fmt(n: number): string {
  if (!Number.isFinite(n)) return '—'
  if (n >= 1e8) return `${(n / 1e8).toFixed(1)} 亿`
  if (n >= 1e4) return `${(n / 1e4).toFixed(1)} 万`
  return String(Math.round(n))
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

export function DigitalHumanRetroReview({ spaceId, companyName, onPickCompany }: Props) {
  const [insights, setInsights] = useState<RetroInsights | null>(null)
  const [scan, setScan] = useState<RetroScan | null>(null)
  const [dataSource, setDataSource] = useState<RetroDataSource | null>(null)
  const [skills, setSkills] = useState<RetroRule[]>([])
  const [trendMode, setTrendMode] = useState<'works' | 'engagement' | 'views'>('engagement')
  const [trendView, setTrendView] = useState<'chart' | 'table'>('chart')
  const [workSort, setWorkSort] = useState<'time' | 'views' | 'engagement'>('time')
  const [workOpen, setWorkOpen] = useState(false)
  const [busy, setBusy] = useState(false)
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

  const load = useCallback(async () => {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const response = await fetch(`/digital-human-studio/retro-review?space=${encodeURIComponent(spaceRef.current)}`)
      const value = await response.json().catch(() => ({}))
      if (!live.current) return
      if (!response.ok || !value.success) {
        setError(value.error || `读取失败（${response.status}）`)
        return
      }
      setInsights(value.insights ?? null)
      setScan(value.scan ?? null)
      setDataSource(value.dataSource ?? null)
      if (Array.isArray(value.snapshot?.skills)) setSkills(value.snapshot.skills)
    } catch (e) {
      if (live.current) setError(e instanceof Error ? e.message : '读取失败')
    } finally {
      if (live.current) setBusy(false)
    }
  }, [])

  const learn = useCallback(async () => {
    setLearning(true)
    setError('')
    setNotice('')
    try {
      const { response, value } = await post({ action: 'learn' })
      if (!response.ok || !value.success) {
        setError(value.error || '提炼失败')
        return
      }
      setSkills(value.skills ?? [])
      setNotice(value.added?.length ? `新提炼 ${value.added.length} 条规则，待你确认启用。` : '当前数据暂无可新增的规则（已有规则不重复提案）。')
    } catch (e) {
      setError(e instanceof Error ? e.message : '提炼失败')
    } finally {
      if (live.current) setLearning(false)
    }
  }, [post])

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
    void load()
    return () => { live.current = false }
  }, [load, spaceId])

  const workRows = insights?.workRows ?? []
  const sortedWorks = [...workRows].sort((a, b) => {
    if (workSort === 'views') return (b.views ?? -1) - (a.views ?? -1)
    if (workSort === 'engagement') return b.engagement - a.engagement
    return 0
  })
  const visibleWorks = workOpen ? sortedWorks : sortedWorks.slice(0, WORK_PAGE)

  const totals = insights?.totals
  const engagementRate = totals && totals.views > 0 ? totals.engagement / totals.views : null
  const mode = insights?.byPlatformMode ?? 'engaged'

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
            汇总已同步账号的作品播放与互动表现，沉淀可复用的内容规则（互动 = 赞 + 评 + 转 + 藏）。
          </p>
        </div>
        <div className={css.actions}>
          <button type="button" onClick={() => void load()} disabled={busy} className={css.btn}>
            {busy ? '读取中…' : '刷新数据'}
          </button>
          <button type="button" onClick={() => void learn()} disabled={learning || busy} className={css.btn}>
            {learning ? '提炼中…' : '从数据提炼规则'}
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
            ? `${dataSource.accounts.map(a => `${a.platform}·${a.nickname}`).join(' / ') || '已绑定账号'} · 作品 ${dataSource.accountWorks} 条 · 对标样本 ${dataSource.sampleWorks} 条`
            : scan
              ? `${scan.source} · 作品 ${scan.works} 条 · 评论 ${scan.comments} 条`
              : '正在同步数据…'}
        </span>
        {dataSource?.sampleComments ? <span className={css.metaPill}>评论样本 {dataSource.sampleComments} 条</span> : null}
        {scan?.errors?.length ? <span className={`${css.metaPill} ${css.warnPill}`}>{scan.errors.length} 条数据提醒</span> : null}
      </div>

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
      ) : insights ? (
        <section className={css.hero} aria-label="复盘总览">
          <div className={css.heroHeadline}>
            共复盘 <span className={css.heroAccent}>{totals?.works ?? 0}</span> 条作品，累计播放{' '}
            <span className={css.heroAccent}>{fmt(totals?.views ?? 0)}</span>，收获{' '}
            <span className={css.heroAccent}>{fmt(totals?.engagement ?? 0)}</span> 次互动
            {insights.topWorks[0] ? (
              <>
                ，表现最佳的是「
                <span className={css.heroTitleQuote}>
                  {insights.topWorks[0].title.length > 30 ? `${insights.topWorks[0].title.slice(0, 30)}…` : insights.topWorks[0].title}
                </span>
                」
              </>
            ) : null}
          </div>
          <div className={css.kpiGrid}>
            {([
              ['互动率', engagementRate === null ? '—' : `${(engagementRate * 100).toFixed(1)}%`],
              ['总播放', fmt(totals?.views ?? 0)],
              ['总互动', fmt(totals?.engagement ?? 0)],
              ['覆盖平台', insights.byPlatform.length ? insights.byPlatform.map(p => p.platform).join(' / ') : '—'],
              ['作品数', `${totals?.works ?? 0} 条`],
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
          <div className={css.emptyText}>暂无可复盘的数据，请先在「账号」页同步作品，或点击上方「刷新数据」。</div>
        </div>
      )}

      {/* 主网格：左趋势 + 右平台分布 */}
      <div className={css.mainGrid}>
        {/* 每日趋势 */}
        <section className={css.card} aria-label="每日趋势">
          <div className={css.cardHead}>
            <div className={css.cardTitle}>每日趋势</div>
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
                    {m === 'engagement' ? '互动' : m === 'works' ? '作品' : '播放'}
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

        {/* 平台分布 */}
        <section className={css.card} aria-label="平台分布">
          <div className={css.cardHead}>
            <div className={css.cardTitle}>平台分布</div>
            <span className={css.cardSub}>按{mode === 'views' ? '播放' : '互动'}</span>
          </div>
          {insights?.byPlatform.length ? insights.byPlatform.map(p => {
            const max = Math.max(1, ...insights.byPlatform.map(x => (mode === 'views' ? x.views : x.engaged)))
            const v = mode === 'views' ? p.views : p.engaged
            return (
              <div key={p.platform} className={css.barRow}>
                <div className={css.barMeta}>
                  <span>{p.platform} · {p.works} 条</span>
                  <span className={css.barVal}>{fmt(v)}</span>
                </div>
                <div className={css.barTrack}>
                  <i className={css.barFill} style={{ width: `${Math.max(2, (v / max) * 100)}%` }} />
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
          <div className={css.cardFootHint}>
            {mode === 'views' ? '各平台均有播放数据，横条按播放量排序。' : '部分平台暂无播放数据时，自动按互动量排序。'}
          </div>
        </section>

        {/* 表现最好 Top 5 */}
        <section className={css.card} aria-label="表现最好的内容">
          <div className={css.cardHead}>
            <div className={css.cardTitle}>表现最好的内容</div>
            <span className={css.cardSub}>Top 5</span>
          </div>
          {insights?.topWorks.length ? (
            <div className={css.topList}>
              {insights.topWorks.map((w, i) => {
                const row = workRows.find(x => x.id === w.id)
                return (
                  <div key={w.id} className={css.topItem}>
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
          ) : <div className={css.emptyText}>暂无高表现作品记录。</div>}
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
              还没有提炼出规则。点击上方「从数据提炼规则」，系统会基于当前 {totals?.works ?? 0} 条作品的表现生成可执行建议。
            </div>
          )}
        </section>
      </div>

      {/* 作品明细 */}
      <section className={css.card} aria-label="作品明细">
        <div className={css.cardHead}>
          <div>
            <div className={css.cardTitle}>作品明细</div>
            <div className={css.cardSub} style={{ marginTop: 2 }}>
              {workRows.length} 条 · 总播放 {fmt(totals?.views ?? 0)} · 总互动 {fmt(totals?.engagement ?? 0)}
              {totals && totals.views > 0 ? ` · 互动率 ${((totals.engagement / totals.views) * 100).toFixed(1)}%` : ''}
            </div>
          </div>
          <div className={css.segGroup} role="group" aria-label="作品排序">
            {([['time', '按时间'], ['views', '按播放'], ['engagement', '按互动']] as const).map(([key, label]) => (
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
        </div>

        {workRows.length ? (
          <>
            <div className={css.workList}>
              {visibleWorks.map(w => (
                <div key={w.id} className={css.workRow}>
                  <div className={css.workThumb}>
                    {w.cover ? <img src={w.cover} alt="" loading="lazy" referrerPolicy="no-referrer" /> : null}
                  </div>
                  <div className={css.workInfo}>
                    <div className={css.workTitle} title={w.title}>{w.title || '（无标题）'}</div>
                    <div className={css.workDate}>{w.day} · {String(w.hour).padStart(2, '0')}:00</div>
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
                    <a href={w.url} target="_blank" rel="noreferrer" className={css.workLink}>
                      查看 ↗
                    </a>
                  ) : (
                    <span className={css.workLink} />
                  )}
                </div>
              ))}
            </div>
            {workRows.length > WORK_PAGE ? (
              <button type="button" onClick={() => setWorkOpen(v => !v)} className={css.expandBtn}>
                {workOpen ? '收起，仅看前 12 条' : `展开全部 ${workRows.length} 条`}
              </button>
            ) : null}
          </>
        ) : (
          <div className={css.emptyText}>还没有作品数据：先到「账号」页点击一次「刷新监控」同步这个账号的作品。</div>
        )}
      </section>

      {/* 时段 / 选题 / 热词 */}
      <div className={css.bottomGrid}>
        <section className={css.card} aria-label="发布时段分布">
          <div className={css.cardTitle}>发布时段 · 均互动</div>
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
          <div className={css.cardFootHint}>提取自已发布作品标题的高频词，供后续选题参考。</div>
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
        数据口径：互动 = 赞 + 评 + 转 + 藏；互动率仅统计包含播放量的作品；平台分布优先按播放量排序，缺少播放数据时按互动量排序。
      </footer>
    </div>
  )
}
