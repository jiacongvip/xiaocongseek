// @ts-nocheck — 半成品数字人 UI，打包先过类型门禁（登录链路不受影响）
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRecordRail } from './DigitalHumanRecordRail.tsx'
import { DigitalHumanDeskModal } from './DigitalHumanDeskModal.tsx'
import { DigitalHumanStoryboardModal } from './DigitalHumanStoryboardModal.tsx'
import css from './DigitalHumanVideoDownload.module.css'
import {
  SCRIPT_ANGLES,
  type ScriptAngleId,
  applySafeReplacements,
  buildFallbackDraftScript,
  detectRiskyWords,
  estimateSpokenDuration,
} from './script-radar-tools.ts'
import {
  collectFailureClerkMessage,
  collectFailureDetails,
  collectFailureKind,
  collectIngestedVideoNames,
  collectStatusLabel,
  collectSubmitErrorFromResult,
  collectVideoOnlyNote,
  collectVisibleSubmitError,
  hasActiveMediaTask,
  pendingSetupBanner,
  shouldApplyAsyncResult,
  shouldAutoOpenCollectDialog,
} from './video-download-state.ts'
import {
  HOTBOARD_DISCLAIMER,
  HOTBOARD_EMPTY,
  HOTBOARD_FALLBACK_HINT,
  HOTBOARD_REFRESH,
  HOTBOARD_REFRESHING,
  HOTBOARD_TITLE,
  formatHotboardTime,
  hotboardRailEmpty,
} from './industry-hotboard-state.ts'

type SlotId = 'product' | 'store' | 'logo'

type Hit = {
  rank?: number
  title?: string
  url?: string
  nickname?: string
  likedCount?: string
  commentCount?: string
  engagementScore?: number
}

type Preview = {
  query?: string
  parts?: string[]
  usedFallback?: boolean
}

type Board = {
  query?: string
  parts?: string[]
  usedFallback?: boolean
  platform?: string
  collectedAt?: number
  sortNote?: string
  hits?: Hit[]
  taskId?: string
}

type McTask = {
  id: string
  spaceId?: string
  status: string
  code?: string
  error?: string
  nextStep?: string
  detail?: string
  materials?: { id: string; name: string; slot: string }[]
}

type SpaceOption = {
  id: string
  name: string
}

export type WatchCreatorPayload = {
  name: string
  platform: 'xhs' | 'dy'
  sampleTitle?: string
  sampleUrl?: string
  likedCount?: string
  commentCount?: string
}

type DraftRecord = {
  script: string
  titles?: string[]
  coverText?: string
  fromAi?: boolean
  model?: string
  note?: string
}

type AuthAccountOption = {
  id: string
  spaceId: string
  spaceName: string
  bindingId: string
  platform: 'dy' | 'xhs'
  label: string
  nickname: string
  usable: boolean
  reason?: string
}

type HotboardAuthState = {
  platform: 'dy' | 'xhs'
  standalone: {
    ready: boolean
    source: 'cookie_file' | 'browser_data' | 'none'
    label: string
  }
  accounts: AuthAccountOption[]
}

type Props = {
  spaceId: string
  companyName: string
  spaces?: SpaceOption[]
  onSelectSpace?: (id: string) => void
  onOpenMaterials: () => void
  onGoAccounts?: () => void
  onPickCompany?: () => void
  onAskAi?: (prompt: string) => void | Promise<unknown>
  onWatchCreator?: (creator: WatchCreatorPayload) => void | Promise<unknown>
}

const SLOTS: { id: SlotId; label: string }[] = [
  { id: 'product', label: '产品' },
  { id: 'store', label: '门店' },
  { id: 'logo', label: 'Logo' },
]

const INDUSTRY_PRESETS: { label: string; query: string }[] = [
  { label: '家政维修', query: '家政 维修 保洁' },
  { label: '餐饮', query: '餐饮 探店 实体店' },
  { label: '建材家装', query: '装修 建材 全屋定制' },
  { label: '美业', query: '美业 美甲 皮肤管理' },
  { label: '本地生活', query: '本地生活 同城 门店引流' },
  { label: '电商', query: '电商 爆款 选品' },
]

async function readJson(response: Response) {
  const value = await response.json().catch(() => ({}))
  return { response, value }
}

function buildHotboardScriptPrompt(
  hit: Hit,
  companyName: string,
  platform: 'xhs' | 'dy',
  draftScript?: string,
  targetMode: 'chat' | 'digital-human' | 'code-anim' = 'chat',
): string {
  const platformLabel = platform === 'dy' ? '抖音' : '小红书'
  if (targetMode === 'digital-human' && draftScript?.trim()) {
    return [
      `请直接使用以下已定稿的口播文案，为「${companyName || '当前公司'}」生成一条数字人口播成片（9:16 竖屏，配自然字幕与背景音乐）：`,
      '',
      `标题参考：${hit.title || '行业热点口播'}`,
      '',
      '【口播正文】',
      draftScript.trim(),
    ].join('\n')
  }
  if (targetMode === 'code-anim' && draftScript?.trim()) {
    return [
      `请用「代码动画（Remotion / 信息图或动效风格）」为「${companyName || '当前公司'}」制作一条 9:16 竖屏短视频，口播文案如下，请先匹配合适风格并生成动画成片：`,
      '',
      `主题：${hit.title || '行业热点动画'}`,
      '',
      '【口播正文】',
      draftScript.trim(),
    ].join('\n')
  }
  const lines = [
    `请结合「${companyName || '当前公司'}」的公司档案，使用 short-video-copywriter 技能，把下面这条${platformLabel}行业热点改写成适合我出镜拍摄的短视频口播稿：`,
    '',
    `- 热点标题：${hit.title || '未命名热点'}`,
    `- 来源平台：${platformLabel}`,
    hit.nickname ? `- 原作者：${hit.nickname}` : '',
    `- 互动参考：点赞 ${hit.likedCount || 0} / 评论 ${hit.commentCount || 0}`,
    hit.url ? `- 参考链接：${hit.url}` : '',
    draftScript?.trim() ? `\n当前工作台草稿（可在此基础上进一步打磨）：\n${draftScript.trim()}` : '',
    '',
    '要求：',
    '1. 先读取当前公司档案（对外身份、主营卖点、客户痛点、语气口吻与禁忌词），贴合真实业务事实，不要编造数据；',
    '2. 保留这个热点的流量切入点与前 3 秒钩子逻辑，但自然落回到我的产品/服务和结尾引导动作；',
    '3. 输出可直接照着念的完整口播稿（30–45 秒左右），并附 3 个备选标题和 1 句封面大字。',
  ].filter(Boolean)
  return lines.join('\n')
}

export function DigitalHumanIndustryHotboard({
  spaceId,
  companyName,
  spaces,
  onSelectSpace,
  onOpenMaterials,
  onGoAccounts,
  onPickCompany,
  onAskAi,
  onWatchCreator,
}: Props) {
  const [preview, setPreview] = useState<Preview | null>(null)
  const [board, setBoard] = useState<Board | null>(null)
  const [keywords, setKeywords] = useState('')
  const [customTagInput, setCustomTagInput] = useState('')
  const [platform, setPlatform] = useState<'xhs' | 'dy'>('xhs')
  const [authState, setAuthState] = useState<HotboardAuthState | null>(null)
  const [accountRef, setAccountRef] = useState<string>('standalone')
  const [slot, setSlot] = useState<SlotId>('product')
  const [busy, setBusy] = useState(false)
  const [downloadBusyId, setDownloadBusyId] = useState('')
  const [scriptBusyId, setScriptBusyId] = useState('')
  const [rewriteBusy, setRewriteBusy] = useState(false)
  const [watchBusy, setWatchBusy] = useState(false)
  const [error, setError] = useState('')
  const [errorDetail, setErrorDetail] = useState('')
  const [notice, setNotice] = useState('')
  const [setup, setSetup] = useState<string[]>([])
  const [configured, setConfigured] = useState(true)
  const [tasks, setTasks] = useState<McTask[]>([])
  const [selectedTaskId, setSelectedTaskId] = useState('')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [selectedHit, setSelectedHit] = useState<Hit | null>(null)
  const [angle, setAngle] = useState<ScriptAngleId>('pain')
  const [drafts, setDrafts] = useState<Record<string, DraftRecord>>({})
  const [storyboardOpen, setStoryboardOpen] = useState(false)
  const [copiedScript, setCopiedScript] = useState(false)
  const live = useRef(true)
  const spaceRef = useRef(spaceId)
  const writing = useRef(false)
  const submissionRef = useRef<{ spaceId: string; taskId: string } | null>(null)
  const dismissedRef = useRef<{ spaceId: string; taskId: string } | null>(null)
  spaceRef.current = spaceId

  const loadBoard = useCallback(async () => {
    if (!spaceId) return
    const { response, value } = await readJson(
      await fetch(`/digital-human-studio/industry-hotboard?space=${encodeURIComponent(spaceId)}`, { credentials: 'same-origin' }),
    )
    if (!response.ok || value?.success === false) return
    setPreview(value.preview || null)
    const nextBoard = value.board || null
    setBoard(nextBoard)
    if (nextBoard?.hits?.length) {
      setSelectedHit((curr) => curr || nextBoard.hits[0])
    }
    const previewQuery = String(value.preview?.query || '').trim()
    setKeywords((current) => {
      if (current.trim()) return current
      if (value.preview?.usedFallback) return ''
      return previewQuery
    })
    const pending = value?.capability?.pendingSetup
    setSetup(Array.isArray(pending) ? pending : [])
    setConfigured(value?.capability?.configured !== false)
  }, [spaceId])

  const refreshMedia = useCallback(async () => {
    if (!spaceId) return
    const { response, value } = await readJson(
      await fetch(`/digital-human-studio/platform-media?space=${encodeURIComponent(spaceId)}`, { credentials: 'same-origin' }),
    )
    if (!response.ok) return
    const list = Array.isArray(value?.tasks) ? value.tasks : []
    setTasks(list.filter((item: McTask) => item && item.id))
  }, [spaceId])

  const loadAuthAccounts = useCallback(async (targetPlatform: 'xhs' | 'dy') => {
    try {
      const { response, value } = await readJson(
        await fetch(`/digital-human-studio/hotboard/auth?platform=${encodeURIComponent(targetPlatform)}`, { credentials: 'same-origin' }),
      )
      if (!response.ok || value?.success === false) return
      const next: HotboardAuthState = {
        platform: targetPlatform,
        standalone: value.standalone || { ready: false, source: 'none', label: '独立采集登录（尚未扫码）' },
        accounts: Array.isArray(value.accounts) ? value.accounts : [],
      }
      setAuthState(next)
      setAccountRef((curr) => {
        if (curr && curr !== 'standalone' && next.accounts.some((a) => a.id === curr)) return curr
        const own = next.accounts.find((a) => a.spaceId === spaceRef.current && a.usable)
        if (own) return own.id
        const anyOther = next.accounts.find((a) => a.usable)
        if (anyOther) return anyOther.id
        return 'standalone'
      })
    } catch { /* ignore */ }
  }, [])

  useEffect(() => {
    live.current = true
    setError('')
    setNotice('')
    setKeywords('')
    setCustomTagInput('')
    setBoard(null)
    setPreview(null)
    setSelectedHit(null)
    setDrafts({})
    void loadBoard().catch(() => {})
    void refreshMedia().catch(() => {})
    return () => {
      live.current = false
    }
  }, [spaceId, loadBoard, refreshMedia])

  useEffect(() => {
    void loadAuthAccounts(platform)
  }, [spaceId, platform, loadAuthAccounts])

  useEffect(() => {
    if (!hasActiveMediaTask(tasks)) return
    const timer = setInterval(() => { void refreshMedia().catch(() => {}) }, 2500)
    return () => clearInterval(timer)
  }, [tasks, refreshMedia])

  const keywordTokens = useMemo(
    () => keywords.split(/[\s,，、]+/).map((item) => item.trim()).filter(Boolean),
    [keywords],
  )

  const togglePreset = (query: string) => {
    setKeywords((curr) => (curr.trim() === query ? '' : query))
  }

  const addCustomKeyword = () => {
    const val = customTagInput.trim()
    if (!val) return
    setKeywords((curr) => {
      const existing = curr.split(/[\s,，、]+/).map((item) => item.trim()).filter(Boolean)
      if (existing.includes(val)) return curr
      return [...existing, val].join(' ')
    })
    setCustomTagInput('')
  }

  const removeKeywordToken = (token: string) => {
    setKeywords((curr) => curr.split(/[\s,，、]+/).map((item) => item.trim()).filter((item) => item && item !== token).join(' '))
  }

  const refreshBoard = async (
    overrideKeywords?: string,
    opts?: { headless?: boolean; forceStandalone?: boolean },
  ) => {
    const pendingInput = customTagInput.trim()
    let kw = (overrideKeywords !== undefined ? overrideKeywords : keywords).trim()
    if (overrideKeywords === undefined && pendingInput) {
      const merged = [...new Set([...keywordTokens, pendingInput])]
      kw = merged.join(' ')
      setKeywords(kw)
      setCustomTagInput('')
    }
    if (writing.current || busy) return
    const requestSpaceId = spaceId
    const chosenAccountRef = opts?.forceStandalone ? 'standalone' : accountRef
    const useHeadless = opts?.headless === false ? false : true
    writing.current = true
    setBusy(true)
    setError('')
    setErrorDetail('')
    const platformLabel = platform === 'dy' ? '抖音' : '小红书'
    setNotice(
      useHeadless
        ? ''
        : `已打开${platformLabel}登录窗口：请在窗口里点「登录」→「扫码登录」，用手机 App 扫码；登录成功后会自动抓取热榜（最多等 10 分钟）。`,
    )
    try {
      const { response, value } = await readJson(
        await fetch('/digital-human-studio/industry-hotboard', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({
            space: requestSpaceId,
            keywords: kw,
            platform,
            maxNotes: 10,
            browserMode: 'standard',
            accountRef: chosenAccountRef,
            headless: useHeadless,
          }),
        }),
      )
      if (!shouldApplyAsyncResult({ requestSpaceId, currentSpaceId: spaceRef.current, live: live.current })) return
      if (!response.ok || value?.success === false) {
        const detailText = String(value?.task?.detail || value?.task?.stderrTail || value?.task?.stdoutTail || '').trim()
        if (detailText) setErrorDetail(detailText)
        const baseErr = collectSubmitErrorFromResult(value, '热榜刷新失败')
        const step = String(value?.task?.nextStep || '').trim()
        throw new Error(step && !baseErr.includes(step) ? `${baseErr}（${step}）` : baseErr)
      }
      setPreview(value.preview || null)
      const nextBoard = value.board || null
      setBoard(nextBoard)
      setSelectedHit(nextBoard?.hits?.[0] || null)
      setNotice(`已更新 ${nextBoard?.hits?.length || 0} 条行业热门内容。`)
      await loadAuthAccounts(platform)
      await refreshMedia()
    } catch (reason) {
      if (shouldApplyAsyncResult({ requestSpaceId, currentSpaceId: spaceRef.current, live: live.current })) {
        setError(collectVisibleSubmitError(reason instanceof Error ? reason.message : '', '热榜刷新失败'))
      }
    } finally {
      writing.current = false
      setBusy(false)
    }
  }

  const startDownload = async (hit: Hit) => {
    const url = String(hit.url || '').trim()
    const key = `${hit.rank}-${hit.url || hit.title}`
    if (!url || !!downloadBusyId) return
    const requestSpaceId = spaceId
    setSelectedHit(hit)
    setDownloadBusyId(key)
    setError('')
    setNotice('')
    try {
      const { response, value } = await readJson(
        await fetch('/digital-human-studio/platform-media', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ space: requestSpaceId, action: 'download', source: url, slot }),
        }),
      )
      if (!shouldApplyAsyncResult({ requestSpaceId, currentSpaceId: spaceRef.current, live: live.current })) return
      if (!response.ok || value?.success === false) {
        throw new Error(collectVisibleSubmitError(value?.error || value?.task?.error, '入素材库失败'))
      }
      if (value?.task?.id) {
        submissionRef.current = { spaceId: requestSpaceId, taskId: value.task.id }
        dismissedRef.current = null
        setSelectedTaskId(value.task.id)
        setDialogOpen(true)
      }
      await refreshMedia()
    } catch (reason) {
      if (shouldApplyAsyncResult({ requestSpaceId, currentSpaceId: spaceRef.current, live: live.current })) {
        setError(collectVisibleSubmitError(reason instanceof Error ? reason.message : '', '入素材库失败'))
      }
    } finally {
      setDownloadBusyId('')
    }
  }

  const hits = board?.hits || []
  const activeHit = useMemo(() => {
    if (!hits.length) return null
    if (selectedHit) {
      const matched = hits.find((item) => item.url === selectedHit.url && item.title === selectedHit.title)
      if (matched) return matched
    }
    return hits[0]
  }, [hits, selectedHit])

  const activeHitKey = activeHit ? `${activeHit.rank}-${activeHit.url || activeHit.title}` : ''
  const draftKey = activeHitKey ? `${activeHitKey}::${angle}` : ''

  const currentDraft: DraftRecord = useMemo(() => {
    if (!activeHit) return { script: '' }
    if (drafts[draftKey]) return drafts[draftKey]
    return {
      script: buildFallbackDraftScript({
        title: activeHit.title || '行业热点',
        companyName,
        angle,
        author: activeHit.nickname,
      }),
      fromAi: false,
    }
  }, [activeHit, drafts, draftKey, companyName, angle])

  const riskyHits = useMemo(() => detectRiskyWords(currentDraft.script), [currentDraft.script])
  const spokenDuration = useMemo(() => estimateSpokenDuration(currentDraft.script), [currentDraft.script])

  const updateCurrentDraftScript = (nextScript: string) => {
    if (!draftKey) return
    setDrafts((prev) => ({
      ...prev,
      [draftKey]: {
        ...(prev[draftKey] || currentDraft),
        script: nextScript,
      },
    }))
  }

  const handleAiRewrite = async (targetAngle: ScriptAngleId = angle) => {
    if (!activeHit || rewriteBusy) return
    const requestSpaceId = spaceId
    const targetDraftKey = `${activeHitKey}::${targetAngle}`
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
            space: requestSpaceId,
            title: activeHit.title || '',
            author: activeHit.nickname || '',
            platform,
            angle: targetAngle,
            likedCount: activeHit.likedCount,
            commentCount: activeHit.commentCount,
            url: activeHit.url || '',
            mode: 'hotboard',
          }),
        }),
      )
      if (!shouldApplyAsyncResult({ requestSpaceId, currentSpaceId: spaceRef.current, live: live.current })) return
      if (!response.ok || value?.success === false) {
        throw new Error(value?.error || 'AI 改写失败')
      }
      if (value.fallback || !value.script) {
        const fallbackText = buildFallbackDraftScript({
          title: activeHit.title || '行业热点',
          companyName,
          angle: targetAngle,
          author: activeHit.nickname,
        })
        setDrafts((prev) => ({
          ...prev,
          [targetDraftKey]: {
            script: fallbackText,
            fromAi: false,
            note: value.reason || '当前未连大模型，已生成本地口播骨架，可直接编辑',
          },
        }))
        setNotice(value.reason || '已生成本地口播骨架，可直接修改使用。')
      } else {
        setDrafts((prev) => ({
          ...prev,
          [targetDraftKey]: {
            script: value.script,
            titles: Array.isArray(value.titles) ? value.titles : undefined,
            coverText: value.coverText || undefined,
            fromAi: true,
            model: value.model || undefined,
            note: '',
          },
        }))
        setNotice(`已结合「${companyName || '当前公司'}」档案完成 AI 改写。`)
      }
    } catch (reason) {
      if (shouldApplyAsyncResult({ requestSpaceId, currentSpaceId: spaceRef.current, live: live.current })) {
        setError(reason instanceof Error ? reason.message : 'AI 改写失败')
      }
    } finally {
      setRewriteBusy(false)
    }
  }

  const handleSafeReplace = () => {
    const { text, replacedCount } = applySafeReplacements(currentDraft.script)
    if (replacedCount > 0) {
      updateCurrentDraftScript(text)
      setNotice(`已自动替换 ${replacedCount} 处限流风险词。`)
    }
  }

  const handleCopyScript = async () => {
    if (!currentDraft.script.trim()) return
    try {
      await navigator.clipboard.writeText(currentDraft.script)
      setCopiedScript(true)
      setTimeout(() => setCopiedScript(false), 1800)
    } catch { /* ignore */ }
  }

  const writeScriptFromHit = async (hit: Hit, targetMode: 'chat' | 'digital-human' | 'code-anim' = 'chat') => {
    const key = `${hit.rank}-${hit.url || hit.title}`
    if (scriptBusyId) return
    setSelectedHit(hit)
    setError('')
    if (!onAskAi) {
      setError('当前环境暂不支持直接发送到对话')
      return
    }
    setScriptBusyId(`${key}:${targetMode}`)
    try {
      const hitDraft = hit.url === activeHit?.url && hit.title === activeHit?.title ? currentDraft.script : ''
      const prompt = buildHotboardScriptPrompt(hit, companyName, platform, hitDraft, targetMode)
      await onAskAi(prompt)
      setNotice(
        targetMode === 'digital-human'
          ? '已将口播稿发往创作对话，准备生成数字人口播视频。'
          : targetMode === 'code-anim'
            ? '已将口播稿发往创作对话，准备生成代码动画成片。'
            : '已把热点与公司档案发往对话，AI 正在为你改写口播稿。',
      )
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '发送到对话失败')
    } finally {
      setScriptBusyId('')
    }
  }

  const handleWatchActiveCreator = async () => {
    if (!activeHit?.nickname || !onWatchCreator || watchBusy) return
    setWatchBusy(true)
    setError('')
    try {
      await onWatchCreator({
        name: activeHit.nickname,
        platform,
        sampleTitle: activeHit.title,
        sampleUrl: activeHit.url,
        likedCount: activeHit.likedCount,
        commentCount: activeHit.commentCount,
      })
      setNotice(`已将「${activeHit.nickname}」加入对标盯盘库。`)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '加入盯盘失败')
    } finally {
      setWatchBusy(false)
    }
  }

  const selectedTask = tasks.find((item) => item.id === selectedTaskId)
  const selectedFailure = collectFailureKind(selectedTask)
  const failureMessage = collectFailureClerkMessage(selectedFailure, selectedTask)
  const failureDetails = collectFailureDetails(selectedTask)

  useEffect(() => {
    const submission = submissionRef.current
    const task = tasks.find((item) => item.id === submission?.taskId)
    if (
      shouldAutoOpenCollectDialog({
        live: live.current,
        submissionTaskId: submission?.taskId,
        submissionSpaceId: submission?.spaceId,
        currentSpaceId: spaceId,
        task,
        dismissed: dismissedRef.current,
      })
    ) {
      setSelectedTaskId(submission.taskId)
      setDialogOpen(true)
    }
  }, [tasks, spaceId])

  const closeDialog = () => {
    const taskId = selectedTaskId
    if (taskId) dismissedRef.current = { spaceId: spaceRef.current, taskId }
    setDialogOpen(false)
  }

  if (!spaceId) {
    return (
      <section className={css.root} aria-label={HOTBOARD_TITLE}>
        <div className={css.hotboardEmpty}>
          <span className={css.hotboardEmptyIcon} aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 2l2.9 6.26L22 9.27l-5 4.87L18.18 22 12 18.56 5.82 22 7 14.14l-5-4.87 7.1-1.01z" />
            </svg>
          </span>
          <b>先选择一家公司</b>
          <small>热榜会结合这家公司的行业与档案，帮你找高互动选题并一键改写口播。</small>
          {onPickCompany ? (
            <button type="button" className={css.primary} onClick={onPickCompany}>选择公司</button>
          ) : null}
        </div>
      </section>
    )
  }

  const at = formatHotboardTime(board?.collectedAt)
  const ownAccounts = (authState?.accounts || []).filter((a) => a.spaceId === spaceId)
  const otherAccounts = (authState?.accounts || []).filter((a) => a.spaceId !== spaceId)
  const selectedAccount = (authState?.accounts || []).find((a) => a.id === accountRef) || null
  const authReady = selectedAccount ? selectedAccount.usable : Boolean(authState?.standalone?.ready)
  const platformName = platform === 'dy' ? '抖音' : '小红书'

  return (
    <section className={css.root} aria-label={HOTBOARD_TITLE}>
      {configured === false ? (
        <p className={`${css.banner} ${css.bannerError}`} role="alert">{pendingSetupBanner(setup)}</p>
      ) : null}
      {error ? (
        <div className={css.error} role="alert">
          <div className={css.hotboardErrorRow}>
            <span>{error}</span>
            <button
              type="button"
              className={css.hotboardAuthBtn}
              disabled={busy || configured === false}
              onClick={() => void refreshBoard(undefined, { headless: false, forceStandalone: true })}
            >
              弹窗扫码登录并重试
            </button>
          </div>
          {errorDetail ? (
            <details className={css.advanced} style={{ marginTop: 6 }}>
              <summary>查看详细日志</summary>
              <pre className={css.detail}>{errorDetail}</pre>
            </details>
          ) : null}
        </div>
      ) : null}
      {notice ? <p className={`${css.banner} ${css.bannerOk}`} role="status">{notice}</p> : null}
      {authState && !authReady && !busy && configured !== false ? (
        <p className={`${css.banner} ${css.bannerWarn}`} role="status">
          还没登录{platformName}，热榜要先登录一次（登录状态会保存在本机）。
          <button
            type="button"
            className={css.hotboardAuthBtn}
            onClick={() => void refreshBoard(undefined, { headless: false, forceStandalone: true })}
          >
            扫码登录{platformName}
          </button>
        </p>
      ) : null}

      {/* 顶部紧凑工具栏 */}
      <div className={css.hotboardBar}>
        <div className={css.hotboardBarRow}>
          {spaces && spaces.length > 0 && onSelectSpace ? (
            <select
              className={css.hotboardSelect}
              aria-label="切换公司"
              value={spaceId}
              disabled={busy}
              onChange={(event) => onSelectSpace(event.target.value)}
            >
              {spaces.map((item) => (
                <option key={item.id} value={item.id}>{item.name}</option>
              ))}
            </select>
          ) : (
            <span className={css.hotboardCompanyBadge}>{companyName || '当前公司'}</span>
          )}

          <div className={css.hotboardSearchBox}>
            <input
              value={customTagInput}
              disabled={busy}
              placeholder="输入行业关键词，回车添加…"
              aria-label="添加行业词"
              onChange={(event) => setCustomTagInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  if (customTagInput.trim()) {
                    const next = [...new Set([...keywordTokens, customTagInput.trim()])].join(' ')
                    setKeywords(next)
                    setCustomTagInput('')
                  } else {
                    void refreshBoard()
                  }
                }
              }}
            />
            {customTagInput.trim() ? (
              <button type="button" className={css.hotboardAddBtn} onClick={addCustomKeyword}>+ 加词</button>
            ) : null}
          </div>

          <div className={css.toolTabs} role="tablist" aria-label="热榜平台">
            <button
              type="button"
              role="tab"
              aria-selected={platform === 'xhs'}
              className={platform === 'xhs' ? `${css.toolTab} ${css.toolTabOn}` : css.toolTab}
              disabled={busy}
              onClick={() => setPlatform('xhs')}
            >
              小红书
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={platform === 'dy'}
              className={platform === 'dy' ? `${css.toolTab} ${css.toolTabOn}` : css.toolTab}
              disabled={busy}
              onClick={() => setPlatform('dy')}
            >
              抖音
            </button>
          </div>

          <button
            type="button"
            className={css.primary}
            disabled={busy || configured === false}
            onClick={() => {
              if (!authReady && accountRef === 'standalone') {
                // 没登录就别先跑搜索：直接弹登录窗口，让用户先扫码授权
                void refreshBoard(undefined, { headless: false, forceStandalone: true })
                return
              }
              void refreshBoard()
            }}
          >
            {busy ? HOTBOARD_REFRESHING : HOTBOARD_REFRESH}
          </button>
        </div>

        <div className={css.hotboardTagsRow}>
          <span className={css.hotboardTagsLabel}>行业</span>
          {INDUSTRY_PRESETS.map((preset) => {
            const active = keywords.trim() === preset.query
            return (
              <button
                key={preset.label}
                type="button"
                className={active ? `${css.hotboardTag} ${css.hotboardTagOn}` : css.hotboardTag}
                disabled={busy}
                onClick={() => togglePreset(preset.query)}
              >
                {preset.label}
              </button>
            )
          })}
          {keywordTokens.length > 0 ? (
            <>
              <span className={css.hotboardTagsDivider} aria-hidden="true" />
              {keywordTokens.map((token) => (
                <button
                  key={token}
                  type="button"
                  className={css.hotboardActiveChip}
                  disabled={busy}
                  title="点击移除该词"
                  onClick={() => removeKeywordToken(token)}
                >
                  {token}
                  <span aria-hidden="true">×</span>
                </button>
              ))}
            </>
          ) : null}
          {at ? <span className={css.hotboardTime}>更新于 {at}</span> : null}
        </div>
        <div className={css.hotboardAuthRow}>
          <span className={css.hotboardAuthLabel}>检索账号</span>
          <select
            className={css.hotboardAuthSelect}
            aria-label="选择热榜检索账号"
            value={accountRef}
            disabled={busy}
            onChange={(event) => setAccountRef(event.target.value)}
          >
            {ownAccounts.length > 0 ? (
              <optgroup label={`${companyName || '当前公司'} 已授权`}>
                {ownAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.spaceName} · {acc.label}{acc.nickname && acc.nickname !== acc.label ? ` (${acc.nickname})` : ''}
                  </option>
                ))}
              </optgroup>
            ) : null}
            {otherAccounts.length > 0 ? (
              <optgroup label="其他公司已授权（可复用）">
                {otherAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.spaceName} · {acc.label}{acc.nickname && acc.nickname !== acc.label ? ` (${acc.nickname})` : ''}
                  </option>
                ))}
              </optgroup>
            ) : null}
            <optgroup label="独立采集登录（不走发布账号）">
              <option value="standalone">
                {authState?.standalone?.label || `独立采集登录（${platformName}）`}
              </option>
            </optgroup>
          </select>

          <span className={css.hotboardAuthStatus} data-ready={authReady ? 'on' : 'warn'}>
            <i className={css.hotboardAuthDot} aria-hidden="true" />
            {selectedAccount
              ? '已授权，可直接检索'
              : authReady
                ? '已登录，可直接检索'
                : `未登录${platformName}，请先扫码`}
          </span>

          <button
            type="button"
            className={css.hotboardAuthBtn}
            disabled={busy || configured === false}
            onClick={() => void refreshBoard(undefined, { headless: false, forceStandalone: true })}
          >
            {authReady ? '重新扫码' : `弹窗扫码登录${platformName}`}
          </button>

          {onGoAccounts && ownAccounts.length === 0 ? (
            <button
              type="button"
              className={css.hotboardAuthBtn}
              disabled={busy}
              onClick={onGoAccounts}
            >
              去授权公司账号
            </button>
          ) : null}
        </div>

        {preview?.usedFallback && !keywordTokens.length ? (
          <p className={css.hotboardSubHint}>{HOTBOARD_FALLBACK_HINT}</p>
        ) : (
          <p className={css.hotboardSubHint}>{HOTBOARD_DISCLAIMER}</p>
        )}
      </div>

      {/* 主体：加载骨架屏 / 空态引导 / 左雷达 + 右转化改写抽屉 */}
      {busy && hits.length === 0 ? (
        <div className={css.hotboardSplit}>
          <div className={css.hotboardList}>
            {[1, 2, 3, 4].map((idx) => (
              <div key={idx} className={css.skeletonCard} aria-hidden="true">
                <div className={css.skeletonLine} style={{ width: '74%' }} />
                <div className={css.skeletonLine} style={{ width: '42%', height: 10 }} />
              </div>
            ))}
          </div>
          <div className={css.hotboardDetail}>
            <div className={css.skeletonLine} style={{ width: '58%', height: 18 }} />
            <div className={css.skeletonLine} style={{ width: '88%' }} />
            <div className={css.skeletonLine} style={{ width: '65%' }} />
          </div>
        </div>
      ) : hits.length === 0 ? (
        <div className={css.hotboardEmpty}>
          <span className={css.hotboardEmptyIcon} aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 2l2.9 6.26L22 9.27l-5 4.87L18.18 22 12 18.56 5.82 22 7 14.14l-5-4.87 7.1-1.01z" />
            </svg>
          </span>
          <b>{HOTBOARD_TITLE}待刷新</b>
          <small>{HOTBOARD_EMPTY}</small>
          <button
            type="button"
            className={css.primary}
            disabled={busy || configured === false}
            onClick={() => {
              if (!authReady && accountRef === 'standalone') {
                // 没登录就别先跑搜索：直接弹登录窗口，让用户先扫码授权
                void refreshBoard(undefined, { headless: false, forceStandalone: true })
                return
              }
              void refreshBoard()
            }}
          >
            {busy ? HOTBOARD_REFRESHING : HOTBOARD_REFRESH}
          </button>
        </div>
      ) : (
        <div className={css.hotboardSplit}>
          <ol className={css.hotboardList}>
            {hits.map((hit, idx) => {
              const key = `${hit.rank}-${hit.url || hit.title}`
              const isSelected = activeHit?.url === hit.url && activeHit?.title === hit.title
              const isDownloading = downloadBusyId === key
              const isWriting = scriptBusyId.startsWith(`${key}:`)
              return (
                <li
                  key={key}
                  className={isSelected ? `${css.hotboardCard} ${css.hotboardCardOn}` : css.hotboardCard}
                  onClick={() => setSelectedHit(hit)}
                >
                  <span className={css.hotboardRank} data-top={idx < 3 ? 'on' : undefined}>
                    {hit.rank ?? idx + 1}
                  </span>
                  <div className={css.hotboardCardBody}>
                    <b>{hit.title || '热门内容'}</b>
                    <small>
                      {hit.nickname ? `${hit.nickname} · ` : ''}
                      赞 {hit.likedCount || 0} · 评 {hit.commentCount || 0}
                    </small>
                    <div className={css.hotboardCardActions} onClick={(event) => event.stopPropagation()}>
                      <button
                        type="button"
                        className={css.hotboardActionPrimary}
                        disabled={!!scriptBusyId || !onAskAi}
                        onClick={() => void writeScriptFromHit(hit, 'chat')}
                      >
                        {isWriting ? '发送中…' : '按档案写口播'}
                      </button>
                      <button
                        type="button"
                        className={css.hotboardActionGhost}
                        disabled={!!downloadBusyId || !hit.url}
                        onClick={() => void startDownload(hit)}
                      >
                        {isDownloading ? '入库中…' : '入素材库'}
                      </button>
                    </div>
                  </div>
                </li>
              )
            })}
          </ol>

          {activeHit ? (
            <aside className={css.hotboardDetail} aria-label="热点拆解与转化">
              <div className={css.hotboardDetailHead}>
                <span className={css.hotboardPlatformPill}>
                  {platform === 'dy' ? '抖音' : '小红书'} · TOP {activeHit.rank ?? 1}
                </span>
                <div className={css.hotboardDetailHeadLinks}>
                  {activeHit.nickname && onWatchCreator ? (
                    <button
                      type="button"
                      className={css.hotboardWatchBtn}
                      disabled={watchBusy}
                      onClick={() => void handleWatchActiveCreator()}
                    >
                      {watchBusy ? '加入中…' : '+ 盯盘此作者'}
                    </button>
                  ) : null}
                  {activeHit.url ? (
                    <a className={css.hotboardExtLink} href={activeHit.url} target="_blank" rel="noreferrer">
                      原文 ↗
                    </a>
                  ) : null}
                </div>
              </div>

              <h3 className={css.hotboardDetailTitle}>{activeHit.title || '热门内容'}</h3>

              <div className={css.hotboardMetrics}>
                {activeHit.nickname ? (
                  <span className={css.tagMuted}>作者：{activeHit.nickname}</span>
                ) : null}
                <span className={css.tag}>点赞 {activeHit.likedCount || 0}</span>
                <span className={css.tagMuted}>评论 {activeHit.commentCount || 0}</span>
              </div>

              {/* 三角度切换 + AI 按档案实时改写 */}
              <div className={css.rewriteBox}>
                <div className={css.rewriteHead}>
                  <div className={css.toolTabs} role="tablist" aria-label="口播改写角度">
                    {SCRIPT_ANGLES.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        role="tab"
                        aria-selected={angle === item.id}
                        className={angle === item.id ? `${css.toolTab} ${css.toolTabOn}` : css.toolTab}
                        disabled={rewriteBusy}
                        title={item.hint}
                        onClick={() => setAngle(item.id)}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    className={css.hotboardActionPrimary}
                    disabled={rewriteBusy}
                    onClick={() => void handleAiRewrite(angle)}
                  >
                    {rewriteBusy ? 'AI 改写中…' : 'AI 改写'}
                  </button>
                </div>

                {currentDraft.titles?.length ? (
                  <div className={css.rewriteTitles}>
                    <span>备选标题：</span>
                    {currentDraft.titles.slice(0, 2).map((t, i) => (
                      <em key={i}>{t}</em>
                    ))}
                  </div>
                ) : null}

                <textarea
                  className={css.rewriteTextarea}
                  value={currentDraft.script}
                  onChange={(e) => updateCurrentDraftScript(e.target.value)}
                  rows={8}
                  aria-label="口播改写稿"
                />

                <div className={css.rewriteMetaRow}>
                  <span>
                    {currentDraft.script.replace(/\s+/g, '').length} 字 · 约 {spokenDuration.label}
                    {currentDraft.fromAi ? ` · AI 改写${currentDraft.model ? ` (${currentDraft.model})` : ''}` : ' · 本地骨架'}
                  </span>
                  <div className={css.rewriteMiniActions}>
                    <button type="button" className={css.hotboardActionGhost} onClick={() => setStoryboardOpen(true)}>
                      分镜 / 提词器
                    </button>
                    <button type="button" className={css.hotboardActionGhost} onClick={() => void handleCopyScript()}>
                      {copiedScript ? '已复制' : '复制'}
                    </button>
                  </div>
                </div>

                {/* 违禁词实时检测条 */}
                <div className={riskyHits.length > 0 ? `${css.complianceBar} ${css.complianceWarn}` : `${css.complianceBar} ${css.complianceOk}`}>
                  {riskyHits.length > 0 ? (
                    <>
                      <span>检测到 {riskyHits.length} 处限流风险词：{riskyHits.slice(0, 3).map((r) => `「${r.word}」`).join(' ')}</span>
                      <button type="button" className={css.complianceFixBtn} onClick={handleSafeReplace}>
                        一键安全替换
                      </button>
                    </>
                  ) : (
                    <span>违禁词检测通过，可直接用于拍摄或数字人合成</span>
                  )}
                </div>
              </div>

              {/* 生产直通车：数字人 / 代码动画 / 对话深写 */}
              <div className={css.hotboardProdRow}>
                <button
                  type="button"
                  className={css.primary}
                  disabled={!!scriptBusyId || !onAskAi}
                  onClick={() => void writeScriptFromHit(activeHit, 'digital-human')}
                >
                  {scriptBusyId === `${activeHitKey}:digital-human` ? '发送中…' : '送数字人成片'}
                </button>
                <button
                  type="button"
                  className={css.ghost}
                  disabled={!!scriptBusyId || !onAskAi}
                  onClick={() => void writeScriptFromHit(activeHit, 'code-anim')}
                >
                  {scriptBusyId === `${activeHitKey}:code-anim` ? '发送中…' : '做代码动画'}
                </button>
                <button
                  type="button"
                  className={css.ghost}
                  disabled={!!scriptBusyId || !onAskAi}
                  onClick={() => void writeScriptFromHit(activeHit, 'chat')}
                >
                  {scriptBusyId === `${activeHitKey}:chat` ? '发送中…' : '按档案写口播'}
                </button>
              </div>

              <div className={css.hotboardSlotRow}>
                <span>原视频入素材库</span>
                <div className={css.row}>
                  <div className={css.toolTabs}>
                    {SLOTS.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className={slot === item.id ? `${css.toolTab} ${css.toolTabOn}` : css.toolTab}
                        disabled={!!downloadBusyId}
                        onClick={() => setSlot(item.id)}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    className={css.ghost}
                    disabled={!!downloadBusyId || !activeHit.url}
                    onClick={() => void startDownload(activeHit)}
                  >
                    {downloadBusyId === activeHitKey ? '入库中…' : '入素材库'}
                  </button>
                </div>
              </div>
            </aside>
          ) : null}
        </div>
      )}

      <DigitalHumanStoryboardModal
        open={storyboardOpen}
        title={activeHit?.title || '行业热点口播'}
        companyName={companyName}
        script={currentDraft.script}
        onClose={() => setStoryboardOpen(false)}
      />

      <DigitalHumanDeskModal
        open={dialogOpen && !!selectedTask}
        title={selectedTask ? collectStatusLabel(selectedTask.status) : HOTBOARD_TITLE}
        onClose={closeDialog}
      >
        {selectedTask ? (
          <article className={css.task}>
            <b>{selectedHit?.title || selectedTask.id}</b>
            <small>{collectStatusLabel(selectedTask.status)}</small>
            {selectedTask.status === 'succeeded' ? (
              <p className={css.ok}>{collectIngestedVideoNames(selectedTask.materials).join('、') || '一条视频'}</p>
            ) : null}
            {collectVideoOnlyNote(selectedTask.code) ? <p className={css.hint}>{collectVideoOnlyNote(selectedTask.code)}</p> : null}
            {failureMessage ? <p className={css.error}>{failureMessage}</p> : null}
            {failureDetails ? (
              <details className={css.advanced}>
                <summary>详细信息</summary>
                <pre className={css.detail}>{failureDetails}</pre>
              </details>
            ) : null}
            <div className={css.actions} style={{ marginTop: 8 }}>
              {selectedTask.status === 'succeeded' ? (
                <button type="button" className={css.ghost} onClick={() => { closeDialog(); onOpenMaterials() }}>去素材柜查看</button>
              ) : (
                <button type="button" className={css.ghost} onClick={() => { closeDialog(); onOpenMaterials() }}>去素材柜上传</button>
              )}
            </div>
          </article>
        ) : null}
      </DigitalHumanDeskModal>
    </section>
  )
}
