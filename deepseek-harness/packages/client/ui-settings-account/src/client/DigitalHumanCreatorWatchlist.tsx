// @ts-nocheck — 对标博主盯盘工作台
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRecordRail } from './DigitalHumanRecordRail.tsx'
import { DigitalHumanStoryboardModal } from './DigitalHumanStoryboardModal.tsx'
import {
  SCRIPT_ANGLES,
  type ScriptAngleId,
  applySafeReplacements,
  buildFallbackDraftScript,
  detectRiskyWords,
  estimateSpokenDuration,
} from './script-radar-tools.ts'
import css from './DigitalHumanCreatorWatchlist.module.css'

type WatchPlatform = 'xhs' | 'dy'

type WatchedVideo = {
  id: string
  title: string
  url?: string
  nickname?: string
  likedCount?: string
  commentCount?: string
  engagementScore: number
  collectedAt: number
  isSurge?: boolean
  structure: {
    hook: string
    body: string
    cta: string
  }
}

type WatchedCreator = {
  id: string
  name: string
  platform: WatchPlatform
  note?: string
  profileUrl?: string
  addedAt: number
  lastSyncedAt?: number
  videos: WatchedVideo[]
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
  onOpenMaterials?: () => void
  onOpenHotboard?: () => void
  onAskAi?: (prompt: string) => void | Promise<unknown>
}

async function readJson(response: Response) {
  const value = await response.json().catch(() => ({}))
  return { response, value }
}

function formatSyncTime(ts?: number): string {
  if (!ts) return '尚未同步'
  try {
    return new Date(ts).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
  } catch {
    return '已同步'
  }
}

export function DigitalHumanCreatorWatchlist({
  spaceId,
  companyName,
  spaces,
  onSelectSpace,
  onOpenMaterials,
  onOpenHotboard,
  onAskAi,
}: Props) {
  const [creators, setCreators] = useState<WatchedCreator[]>([])
  const [selectedCreatorId, setSelectedCreatorId] = useState('')
  const [selectedVideoId, setSelectedVideoId] = useState('')
  const [viewMode, setViewMode] = useState<'single' | 'compare'>('single')
  const [addOpen, setAddOpen] = useState(false)
  const [newName, setNewName] = useState('')
  const [newPlatform, setNewPlatform] = useState<WatchPlatform>('xhs')
  const [newNote, setNewNote] = useState('')
  const [newProfileUrl, setNewProfileUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [syncingId, setSyncingId] = useState('')
  const [downloadBusyId, setDownloadBusyId] = useState('')
  const [rewriteBusy, setRewriteBusy] = useState(false)
  const [sendBusy, setSendBusy] = useState('')
  const [angle, setAngle] = useState<ScriptAngleId>('pain')
  const [drafts, setDrafts] = useState<Record<string, { script: string; fromAi?: boolean; model?: string }>>({})
  const [storyboardOpen, setStoryboardOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const live = useRef(true)

  const loadWatchlist = useCallback(async () => {
    if (!spaceId) return
    const { response, value } = await readJson(
      await fetch(`/digital-human-studio/creator-watchlist?space=${encodeURIComponent(spaceId)}`, { credentials: 'same-origin' }),
    )
    if (!live.current || !response.ok || value?.success === false) return
    const list: WatchedCreator[] = Array.isArray(value?.snapshot?.creators) ? value.snapshot.creators : []
    setCreators(list)
    setSelectedCreatorId((curr) => (curr && list.some((c) => c.id === curr) ? curr : list[0]?.id || ''))
  }, [spaceId])

  useEffect(() => {
    live.current = true
    setError('')
    setNotice('')
    setDrafts({})
    void loadWatchlist().catch(() => {})
    return () => {
      live.current = false
    }
  }, [spaceId, loadWatchlist])

  const activeCreator = useMemo(
    () => creators.find((c) => c.id === selectedCreatorId) || creators[0] || null,
    [creators, selectedCreatorId],
  )

  const activeVideo = useMemo(() => {
    if (!activeCreator?.videos?.length) return null
    return activeCreator.videos.find((v) => v.id === selectedVideoId) || activeCreator.videos[0]
  }, [activeCreator, selectedVideoId])

  useEffect(() => {
    if (activeCreator?.videos?.length) {
      setSelectedVideoId((curr) => (curr && activeCreator.videos.some((v) => v.id === curr) ? curr : activeCreator.videos[0].id))
    } else {
      setSelectedVideoId('')
    }
  }, [activeCreator])

  useRecordRail({
    title: '盯盘博主',
    empty: '还没有添加对标博主。',
    stamp: `${creators.length}:${selectedCreatorId}:${syncingId}`,
    items: creators.map((c) => ({
      id: c.id,
      title: c.name,
      meta: `${c.platform === 'dy' ? '抖音' : '小红书'} · ${c.videos.length} 条作品`,
      selected: activeCreator?.id === c.id,
      onClick: () => { setSelectedCreatorId(c.id); setViewMode('single') },
    })),
  })

  const openProfileEditor = (creator: WatchedCreator) => {
    setNewName(creator.name)
    setNewPlatform(creator.platform)
    setNewNote(creator.note || '')
    setNewProfileUrl(creator.profileUrl || '')
    setAddOpen(true)
  }

  const handleAddCreator = async () => {
    const name = newName.trim()
    const profileUrl = newProfileUrl.trim()
    if (!name || busy) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const { response, value } = await readJson(
        await fetch('/digital-human-studio/creator-watchlist', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({
            space: spaceId,
            action: 'add',
            name,
            platform: newPlatform,
            note: newNote.trim(),
            profileUrl,
          }),
        }),
      )
      if (!response.ok || value?.success === false) {
        throw new Error(value?.error || '添加对标博主失败')
      }
      const list: WatchedCreator[] = Array.isArray(value?.snapshot?.creators) ? value.snapshot.creators : []
      setCreators(list)
      if (value?.creator?.id) setSelectedCreatorId(value.creator.id)
      setNewName('')
      setNewNote('')
      setNewProfileUrl('')
      setAddOpen(false)
      setNotice(
        value.existed
          ? `「${name}」已在盯盘库中${profileUrl ? '，主页链接已更新' : '，已为你定位'}。`
          : `已将「${name}」加入盯盘库，点击“同步最新作品”即可拉取数据。`,
      )
    } catch (e) {
      setError(e instanceof Error ? e.message : '添加失败')
    } finally {
      setBusy(false)
    }
  }

  const handleRemoveCreator = async (creator: WatchedCreator) => {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const { response, value } = await readJson(
        await fetch('/digital-human-studio/creator-watchlist', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ space: spaceId, action: 'remove', creatorId: creator.id }),
        }),
      )
      if (!response.ok || value?.success === false) throw new Error(value?.error || '移除失败')
      const list: WatchedCreator[] = Array.isArray(value?.snapshot?.creators) ? value.snapshot.creators : []
      setCreators(list)
      if (selectedCreatorId === creator.id) setSelectedCreatorId(list[0]?.id || '')
      setNotice(`已移出对标博主「${creator.name}」。`)
    } catch (e) {
      setError(e instanceof Error ? e.message : '移除失败')
    } finally {
      setBusy(false)
    }
  }

  const handleSyncCreator = async (creator: WatchedCreator) => {
    if (syncingId) return
    if (!creator.profileUrl && /[*＊]/.test(creator.name)) {
      setError(`平台只返回了打码昵称「${creator.name}」，按昵称搜索定位不到本人。先补上作者主页链接，再同步最新作品。`)
      openProfileEditor(creator)
      return
    }
    setSyncingId(creator.id)
    setError('')
    setNotice('')
    try {
      const { response, value } = await readJson(
        await fetch('/digital-human-studio/creator-watchlist', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({
            space: spaceId,
            action: 'sync',
            creatorId: creator.id,
            maxNotes: 8,
            browserMode: 'standard',
          }),
        }),
      )
      if (!response.ok || value?.success === false) {
        throw new Error([value?.error, value?.nextStep].filter(Boolean).join(' ') || '同步该博主作品失败')
      }
      const list: WatchedCreator[] = Array.isArray(value?.snapshot?.creators) ? value.snapshot.creators : []
      setCreators(list)
      setSelectedCreatorId(creator.id)
      const count = value?.creator?.videos?.length || 0
      setNotice(`已同步「${creator.name}」的 ${count} 条高互动作品。`)
    } catch (e) {
      setError(e instanceof Error ? e.message : '同步失败')
    } finally {
      setSyncingId('')
    }
  }

  const handleSaveToMaterials = async (video: WatchedVideo) => {
    if (!video.url || downloadBusyId) return
    setDownloadBusyId(video.id)
    setError('')
    setNotice('')
    try {
      const { response, value } = await readJson(
        await fetch('/digital-human-studio/platform-media', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ space: spaceId, action: 'download', source: video.url, slot: 'product' }),
        }),
      )
      if (!response.ok || value?.success === false) throw new Error(value?.error || '入素材库失败')
      setNotice('已提交入库任务，完成后可在公司素材柜直接调用。')
    } catch (e) {
      setError(e instanceof Error ? e.message : '入素材库失败')
    } finally {
      setDownloadBusyId('')
    }
  }

  const draftKey = activeVideo ? `${activeVideo.id}::${angle}` : ''
  const currentDraft = useMemo(() => {
    if (!activeVideo) return { script: '' }
    if (drafts[draftKey]) return drafts[draftKey]
    return {
      script: buildFallbackDraftScript({
        title: activeVideo.title,
        companyName,
        angle,
        author: activeCreator?.name,
      }),
      fromAi: false,
    }
  }, [activeVideo, drafts, draftKey, companyName, angle, activeCreator])

  const riskyHits = useMemo(() => detectRiskyWords(currentDraft.script), [currentDraft.script])
  const spokenDuration = useMemo(() => estimateSpokenDuration(currentDraft.script), [currentDraft.script])

  const updateDraft = (script: string) => {
    if (!draftKey) return
    setDrafts((prev) => ({ ...prev, [draftKey]: { ...(prev[draftKey] || currentDraft), script } }))
  }

  const handleAiMimic = async () => {
    if (!activeVideo || !activeCreator || rewriteBusy) return
    setRewriteBusy(true)
    setError('')
    setNotice('')
    try {
      const { response, value } = await readJson(
        await fetch('/digital-human-studio/hotboard/rewrite', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({
            space: spaceId,
            title: activeVideo.title,
            author: activeCreator.name,
            platform: activeCreator.platform,
            angle,
            likedCount: activeVideo.likedCount,
            commentCount: activeVideo.commentCount,
            url: activeVideo.url || '',
            mode: 'watchlist',
          }),
        }),
      )
      if (!response.ok || value?.success === false) throw new Error(value?.error || 'AI 仿写失败')
      if (value.fallback || !value.script) {
        setNotice(value.reason || '当前未连大模型，已保留本地仿写骨架，可直接编辑。')
      } else {
        setDrafts((prev) => ({
          ...prev,
          [draftKey]: { script: value.script, fromAi: true, model: value.model || undefined },
        }))
        setNotice(`已按「${companyName || '当前公司'}」档案完成爆款仿写。`)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'AI 仿写失败')
    } finally {
      setRewriteBusy(false)
    }
  }

  const handleSendToProduction = async (mode: 'digital-human' | 'code-anim' | 'chat') => {
    if (!activeVideo || !onAskAi || sendBusy) return
    setSendBusy(mode)
    setError('')
    try {
      const prompt =
        mode === 'digital-human'
          ? `请直接使用以下对标仿写口播稿，为「${companyName || '当前公司'}」生成一条 9:16 竖屏数字人口播成片：\n\n参考爆款：${activeVideo.title}\n\n【口播正文】\n${currentDraft.script.trim()}`
          : mode === 'code-anim'
            ? `请用代码动画风格，为「${companyName || '当前公司'}」把下面这条对标仿写口播稿做成 9:16 竖屏动画成片：\n\n参考爆款：${activeVideo.title}\n\n【口播正文】\n${currentDraft.script.trim()}`
            : `请结合「${companyName || '当前公司'}」档案，帮我把对标博主「${activeCreator?.name || ''}」的爆款《${activeVideo.title}》做深度口播仿写与分镜优化。\n\n当前草稿：\n${currentDraft.script.trim()}`
      await onAskAi(prompt)
      setNotice('已发送到创作对话，AI 正在为你推进下一步制作。')
    } catch (e) {
      setError(e instanceof Error ? e.message : '发送失败')
    } finally {
      setSendBusy('')
    }
  }

  return (
    <section className={css.root} aria-label="对标博主盯盘">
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

          <div className={css.toolTabs} role="tablist" aria-label="盯盘视图">
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'single'}
              className={viewMode === 'single' ? `${css.toolTab} ${css.toolTabOn}` : css.toolTab}
              onClick={() => setViewMode('single')}
            >
              单博主拆解
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'compare'}
              className={viewMode === 'compare' ? `${css.toolTab} ${css.toolTabOn}` : css.toolTab}
              onClick={() => setViewMode('compare')}
            >
              多博主对比 ({creators.length})
            </button>
          </div>
        </div>

        <div className={css.topRight}>
          {onOpenHotboard ? (
            <button type="button" className={css.ghost} onClick={onOpenHotboard}>从热榜找博主</button>
          ) : null}
          {onOpenMaterials ? (
            <button type="button" className={css.ghost} onClick={onOpenMaterials}>去素材柜</button>
          ) : null}
          <button type="button" className={css.primary} onClick={() => setAddOpen((v) => !v)}>
            {addOpen ? '收起添加' : '+ 添加对标博主'}
          </button>
        </div>
      </div>

      {addOpen ? (
        <div className={css.addPanel}>
          <input
            className={css.input}
            value={newName}
            placeholder="输入对标博主昵称或细分账号关键词，如：老李说装修"
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') void handleAddCreator() }}
          />
          <div className={css.toolTabs}>
            <button
              type="button"
              className={newPlatform === 'xhs' ? `${css.toolTab} ${css.toolTabOn}` : css.toolTab}
              onClick={() => setNewPlatform('xhs')}
            >
              小红书
            </button>
            <button
              type="button"
              className={newPlatform === 'dy' ? `${css.toolTab} ${css.toolTabOn}` : css.toolTab}
              onClick={() => setNewPlatform('dy')}
            >
              抖音
            </button>
          </div>
          <input
            className={css.input}
            value={newProfileUrl}
            placeholder="作者主页链接（抖音/小红书主页地址；昵称打码时必填）"
            onChange={(e) => setNewProfileUrl(e.target.value)}
          />
          <input
            className={css.input}
            value={newNote}
            placeholder="备注（可选：如风格、主推品）"
            onChange={(e) => setNewNote(e.target.value)}
          />
          <button type="button" className={css.primary} disabled={busy || !newName.trim()} onClick={() => void handleAddCreator()}>
            {busy ? '保存中…' : '加入盯盘库'}
          </button>
        </div>
      ) : null}

      {creators.length === 0 ? (
        <div className={css.emptyBox}>
          <b>还没有盯盘对标博主</b>
          <small>
            把同行里做得好的头部账号加进来，持续追踪他们的新爆款、拆解前 3 秒钩子和中段结构，并一键仿写成适合「{companyName || '当前公司'}」的口播视频。
          </small>
          <div className={css.topRight}>
            <button type="button" className={css.primary} onClick={() => setAddOpen(true)}>+ 添加第一位对标博主</button>
            {onOpenHotboard ? (
              <button type="button" className={css.ghost} onClick={onOpenHotboard}>去热榜发现高互动作者</button>
            ) : null}
          </div>
        </div>
      ) : viewMode === 'compare' ? (
        <div className={css.compareTableWrap}>
          <table className={css.compareTable}>
            <thead>
              <tr>
                <th>对标博主</th>
                <th>平台</th>
                <th>已收录作品</th>
                <th>飙升爆款</th>
                <th>平均互动</th>
                <th>最高互动代表作</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {creators.map((c) => {
                const surgeCount = c.videos.filter((v) => v.isSurge).length
                const avgScore = c.videos.length
                  ? Math.round(c.videos.reduce((acc, v) => acc + v.engagementScore, 0) / c.videos.length)
                  : 0
                const topVideo = c.videos[0]
                return (
                  <tr key={c.id}>
                    <td><b>{c.name}</b>{c.note ? <div style={{ fontSize: 11, color: 'var(--ink3)' }}>{c.note}</div> : null}</td>
                    <td><span className={css.pill}>{c.platform === 'dy' ? '抖音' : '小红书'}</span></td>
                    <td>{c.videos.length} 条</td>
                    <td>{surgeCount > 0 ? <span className={css.surgePill}>{surgeCount} 条飙升</span> : '—'}</td>
                    <td>{avgScore}</td>
                    <td style={{ maxWidth: 260 }}>{topVideo ? topVideo.title : '待同步作品'}</td>
                    <td>
                      <div className={css.topLeft}>
                        <button
                          type="button"
                          className={css.miniBtn}
                          onClick={() => { setSelectedCreatorId(c.id); setViewMode('single') }}
                        >
                          拆解
                        </button>
                        <button
                          type="button"
                          className={css.miniBtnPrimary}
                          disabled={!!syncingId}
                          onClick={() => void handleSyncCreator(c)}
                        >
                          {syncingId === c.id ? '同步中…' : '同步'}
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className={css.grid}>
          <aside className={css.creatorSidebar} aria-label="对标博主列表">
            <div className={css.sidebarHead}>
              <span>已盯盘 ({creators.length})</span>
            </div>
            <div className={css.creatorList}>
              {creators.map((c) => {
                const surgeCount = c.videos.filter((v) => v.isSurge).length
                const on = activeCreator?.id === c.id
                return (
                  <div
                    key={c.id}
                    className={on ? `${css.creatorCard} ${css.creatorCardOn}` : css.creatorCard}
                    onClick={() => setSelectedCreatorId(c.id)}
                  >
                    <div className={css.creatorCardTop}>
                      <b>{c.name}</b>
                      <span className={css.pill}>{c.platform === 'dy' ? '抖音' : '小红书'}</span>
                    </div>
                    <div className={css.creatorCardMeta}>
                      <span>{c.videos.length} 条作品</span>
                      {surgeCount > 0 ? <span className={css.surgePill}>{surgeCount} 飙升</span> : null}
                    </div>
                  </div>
                )
              })}
            </div>
          </aside>

          {activeCreator ? (
            <div className={css.mainStage}>
              <div className={css.creatorHeader}>
                <div className={css.creatorHeaderInfo}>
                  <h3>
                    {activeCreator.name}
                    <span className={css.pill}>{activeCreator.platform === 'dy' ? '抖音' : '小红书'}</span>
                  </h3>
                  <small>
                    上次同步：{formatSyncTime(activeCreator.lastSyncedAt)}
                    {activeCreator.note ? ` · ${activeCreator.note}` : ''}
                    {activeCreator.profileUrl ? (
                      <span> · 已绑定主页</span>
                    ) : (
                      <button
                        type="button"
                        className={css.linkBtn}
                        onClick={() => openProfileEditor(activeCreator)}
                      >
                        {' '}· 补主页链接
                      </button>
                    )}
                  </small>
                </div>
                <div className={css.topRight}>
                  <button
                    type="button"
                    className={css.primary}
                    disabled={!!syncingId}
                    onClick={() => void handleSyncCreator(activeCreator)}
                  >
                    {syncingId === activeCreator.id ? '同步最新作品中…' : '同步最新作品'}
                  </button>
                  <button
                    type="button"
                    className={css.ghost}
                    disabled={busy}
                    onClick={() => void handleRemoveCreator(activeCreator)}
                  >
                    移除
                  </button>
                </div>
              </div>

              {activeCreator.videos.length === 0 ? (
                <div className={css.emptyBox}>
                  <b>「{activeCreator.name}」还没有同步作品</b>
                  <small>点击右上角「同步最新作品」，系统会通过内置采集能力拉取该博主最近高互动内容并自动拆解爆款结构。</small>
                  <button
                    type="button"
                    className={css.primary}
                    disabled={!!syncingId}
                    onClick={() => void handleSyncCreator(activeCreator)}
                  >
                    {syncingId === activeCreator.id ? '同步中…' : '立即同步作品'}
                  </button>
                </div>
              ) : (
                <div className={css.workSplit}>
                  <div className={css.videoList}>
                    {activeCreator.videos.map((video) => {
                      const on = activeVideo?.id === video.id
                      return (
                        <article
                          key={video.id}
                          className={on ? `${css.videoCard} ${css.videoCardOn}` : css.videoCard}
                          onClick={() => setSelectedVideoId(video.id)}
                        >
                          <div className={css.videoCardTitle}>{video.title}</div>
                          <div className={css.videoCardFoot}>
                            <span>
                              赞 {video.likedCount || 0} · 评 {video.commentCount || 0}
                              {video.isSurge ? ' · ' : ''}
                              {video.isSurge ? <span className={css.surgePill}>飙升爆款</span> : null}
                            </span>
                            <div className={css.topLeft} onClick={(e) => e.stopPropagation()}>
                              {video.url ? (
                                <button
                                  type="button"
                                  className={css.miniBtn}
                                  disabled={!!downloadBusyId}
                                  onClick={() => void handleSaveToMaterials(video)}
                                >
                                  {downloadBusyId === video.id ? '入库中…' : '入素材库'}
                                </button>
                              ) : null}
                            </div>
                          </div>
                        </article>
                      )
                    })}
                  </div>

                  {activeVideo ? (
                    <aside className={css.detailCard} aria-label="爆款结构拆解与一键仿写">
                      <div className={css.creatorCardTop}>
                        <b>爆款结构拆解</b>
                        {activeVideo.url ? (
                          <a href={activeVideo.url} target="_blank" rel="noreferrer" style={{ fontSize: 12, color: 'var(--ink2)' }}>
                            查看原视频 ↗
                          </a>
                        ) : null}
                      </div>

                      <div className={css.structBox}>
                        <div className={css.structRow}>
                          <b>前3秒钩子</b>
                          <span>{activeVideo.structure.hook}</span>
                        </div>
                        <div className={css.structRow}>
                          <b>中段论证</b>
                          <span>{activeVideo.structure.body}</span>
                        </div>
                        <div className={css.structRow}>
                          <b>结尾承接</b>
                          <span>{activeVideo.structure.cta}</span>
                        </div>
                      </div>

                      <div className={css.rewriteBox}>
                        <div className={css.rewriteHead}>
                          <div className={css.toolTabs} role="tablist" aria-label="仿写角度">
                            {SCRIPT_ANGLES.map((item) => (
                              <button
                                key={item.id}
                                type="button"
                                role="tab"
                                aria-selected={angle === item.id}
                                className={angle === item.id ? `${css.toolTab} ${css.toolTabOn}` : css.toolTab}
                                disabled={rewriteBusy}
                                onClick={() => setAngle(item.id)}
                              >
                                {item.label}
                              </button>
                            ))}
                          </div>
                          <button
                            type="button"
                            className={css.miniBtnPrimary}
                            disabled={rewriteBusy}
                            onClick={() => void handleAiMimic()}
                          >
                            {rewriteBusy ? 'AI 仿写中…' : 'AI 一键仿写'}
                          </button>
                        </div>

                        <textarea
                          className={css.textarea}
                          value={currentDraft.script}
                          onChange={(e) => updateDraft(e.target.value)}
                          rows={7}
                          aria-label="对标仿写口播稿"
                        />

                        <div className={css.videoCardFoot}>
                          <span>
                            {currentDraft.script.replace(/\s+/g, '').length} 字 · 约 {spokenDuration.label}
                            {currentDraft.fromAi ? ' · AI 仿写' : ' · 本地骨架'}
                          </span>
                          <div className={css.topLeft}>
                            <button type="button" className={css.miniBtn} onClick={() => setStoryboardOpen(true)}>
                              分镜 / 提词器
                            </button>
                            <button
                              type="button"
                              className={css.miniBtn}
                              onClick={async () => {
                                try {
                                  await navigator.clipboard.writeText(currentDraft.script)
                                  setCopied(true)
                                  setTimeout(() => setCopied(false), 1600)
                                } catch { /* ignore */ }
                              }}
                            >
                              {copied ? '已复制' : '复制'}
                            </button>
                          </div>
                        </div>

                        <div className={riskyHits.length > 0 ? css.complianceWarn : css.complianceOk}>
                          {riskyHits.length > 0 ? (
                            <>
                              <span>检测到 {riskyHits.length} 处限流风险词：{riskyHits.slice(0, 3).map((r) => `「${r.word}」`).join(' ')}</span>
                              <button
                                type="button"
                                className={css.complianceFixBtn}
                                onClick={() => {
                                  const { text, replacedCount } = applySafeReplacements(currentDraft.script)
                                  if (replacedCount > 0) {
                                    updateDraft(text)
                                    setNotice(`已自动替换 ${replacedCount} 处风险词。`)
                                  }
                                }}
                              >
                                一键安全替换
                              </button>
                            </>
                          ) : (
                            <span>违禁词检测通过，可直接用于拍摄或数字人合成</span>
                          )}
                        </div>
                      </div>

                      <div className={css.prodRow}>
                        <button
                          type="button"
                          className={css.primary}
                          disabled={!!sendBusy || !onAskAi}
                          onClick={() => void handleSendToProduction('digital-human')}
                        >
                          {sendBusy === 'digital-human' ? '发送中…' : '送数字人成片'}
                        </button>
                        <button
                          type="button"
                          className={css.ghost}
                          disabled={!!sendBusy || !onAskAi}
                          onClick={() => void handleSendToProduction('code-anim')}
                        >
                          {sendBusy === 'code-anim' ? '发送中…' : '做代码动画'}
                        </button>
                        <button
                          type="button"
                          className={css.ghost}
                          disabled={!!sendBusy || !onAskAi}
                          onClick={() => void handleSendToProduction('chat')}
                        >
                          {sendBusy === 'chat' ? '发送中…' : '发对话深写'}
                        </button>
                      </div>
                    </aside>
                  ) : null}
                </div>
              )}
            </div>
          ) : null}
        </div>
      )}

      <DigitalHumanStoryboardModal
        open={storyboardOpen}
        title={activeVideo?.title || '对标仿写口播'}
        companyName={companyName}
        script={currentDraft.script}
        onClose={() => setStoryboardOpen(false)}
      />
    </section>
  )
}
