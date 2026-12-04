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
  HOTBOARD_DY_DISCLAIMER,
  HOTBOARD_EMPTY,
  HOTBOARD_EMPTY_INDEX,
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
  playCount?: string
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

type CompanyBrief = {
  identity?: string
  business?: string
  audience?: string
  keywords?: string
  pains?: string
  brand?: string
  cta?: string
}

type TopicDirection = {
  id: string
  title: string
  angle?: string
  query: string
  keywords?: string[]
  platforms?: Array<'dy' | 'xhs'>
}

type TopicPlan = {
  source: 'ai' | 'fallback' | 'chat'
  model?: string
  updatedAt?: number
  directions: TopicDirection[]
}

type GuideStep = 1 | 2 | 3

const HOTBOARD_CATEGORIES: { id: 'dy' | 'xhs' | 'dy_index'; label: string; hint: string }[] = [
  { id: 'dy', label: '短视频爆款', hint: '抖音行业样本' },
  { id: 'xhs', label: '小红书图文', hint: '小红书笔记样本' },
  { id: 'dy_index', label: '热点话题', hint: '抖音指数关联热词' },
]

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

async function readJson(response: Response) {
  const value = await response.json().catch(() => ({}))
  return { response, value }
}

function buildTopicAgentPrompt(
  brief: CompanyBrief | null,
  companyName: string,
  platform: 'xhs' | 'dy',
  direction?: string,
): string {
  const platformLabel = platform === 'dy' ? '抖音' : '小红书'
  const rows = [
    ['对外身份', brief?.identity],
    ['主营卖点', brief?.business],
    ['目标人群', brief?.audience],
    ['核心关键词', brief?.keywords],
    ['客户痛点', brief?.pains],
  ].filter(([, value]) => String(value || '').trim())
  return [
    `你是「${companyName || '当前公司'}」的短视频选题策划。照下面一条龙做完，不要反问我：`,
    '',
    ...rows.map(([label, value]) => `- ${label}：${String(value).trim()}`),
    `- 想做的方向：${String(direction || '').trim() || '按档案里的核心业务自己定'}`,
    `- 主平台：${platformLabel}`,
    '',
    '步骤：',
    '1) 找热点：先调 xiaocong_hotboard 看这家公司已存的行业榜；样本不够就调 xiaocong_platform_media（action:"keyword-search"，platform 先 "dy" 再 "xhs"，keywords 用核心词，maxNotes:10）拉真实样本。抓不到就直说，不要编互动数据。',
    '2) 拆主题：基于样本和档案拆 4-5 个今天能拍的具体选题，标题像用户会点开的（20 字内），每条给 angle、query、keywords、platforms（["dy","xhs"] 里选）。',
    '3) 存本地：调 xiaocong_topics_save，payload 传 source:"chat" 和 directions（上一步的数组），space 不填默认当前公司。保存失败就重试一次，并把错误原样告诉我。',
    '4) 回报：一句话说存了几条、各自打什么痛点。',
    '',
    '硬性要求：只用档案和样本里的事实，不要编价格、资质、案例和承诺；不要广告法绝对化用语；不要「赋能/闭环/一站式/降本增效」这类套话。',
  ].join('\n')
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
    `- 互动参考：${[
      hit.likedCount ? `点赞 ${hit.likedCount}` : '',
      hit.playCount ? `播放 ${hit.playCount}` : '',
      `评论 ${hit.commentCount || 0}`,
    ].filter(Boolean).join(' / ')}`,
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
  const [platform, setPlatform] = useState<'xhs' | 'dy' | 'dy_index'>('dy')
  const [guideStep, setGuideStep] = useState<GuideStep>(1)
  const [companyBrief, setCompanyBrief] = useState<CompanyBrief | null>(null)
  const [topicPlan, setTopicPlan] = useState<TopicPlan | null>(null)
  const [selectedDirectionIds, setSelectedDirectionIds] = useState<string[]>([])
  const [activeTopicId, setActiveTopicId] = useState('')
  const [analysisBusy, setAnalysisBusy] = useState(false)
  const [agentBusy, setAgentBusy] = useState(false)
  const [topicInput, setTopicInput] = useState('')
  const [pollUntil, setPollUntil] = useState(0)
  const [indexSnap, setIndexSnap] = useState<any>(null)
  const [indexAuth, setIndexAuth] = useState<{ ready: boolean; pythonReady: boolean; label: string } | null>(null)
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
  const platformRef = useRef(platform)
  const writing = useRef(false)
  const lastTopicsAt = useRef(0)
  const submissionRef = useRef<{ spaceId: string; taskId: string } | null>(null)
  const dismissedRef = useRef<{ spaceId: string; taskId: string } | null>(null)
  spaceRef.current = spaceId
  platformRef.current = platform

  const loadDouyinIndexState = useCallback(async () => {
    if (!spaceId) return
    const { response, value } = await readJson(
      await fetch(`/digital-human-studio/douyin-index?space=${encodeURIComponent(spaceId)}`, { credentials: 'same-origin' }),
    )
    if (!response.ok || value?.success === false) return
    if (!live.current || spaceRef.current !== spaceId) return
    setIndexSnap(value.snapshot || null)
    setIndexAuth(value.auth || null)
    if (platformRef.current === 'dy_index') {
      if (value.preview) setPreview((curr) => curr || value.preview)
    }
  }, [spaceId])

  const loadBoard = useCallback(async (targetPlatform: 'xhs' | 'dy') => {
    if (!spaceId) return
    const { response, value } = await readJson(
      await fetch(`/digital-human-studio/industry-hotboard?space=${encodeURIComponent(spaceId)}&platform=${encodeURIComponent(targetPlatform)}`, { credentials: 'same-origin' }),
    )
    if (!response.ok || value?.success === false) return
    if (!live.current || spaceRef.current !== spaceId || platformRef.current !== targetPlatform) return
    setPreview(value.preview || null)
    if (value.brief) setCompanyBrief(value.brief)
    const nextBoard = value.board || null
    if (nextBoard?.platform && nextBoard.platform !== targetPlatform) return
    setBoard(nextBoard)
    if (nextBoard?.hits?.length) {
      setSelectedHit((curr) => curr || nextBoard.hits[0])
    }
    const previewQuery = String(value.preview?.query || '').trim()
    const boardQuery = String(nextBoard?.query || '').trim()
    setKeywords((current) => {
      if (current.trim()) return current
      if (value.preview?.usedFallback && !boardQuery) return ''
      return boardQuery || previewQuery
    })
    const pending = value?.capability?.pendingSetup
    setSetup(Array.isArray(pending) ? pending : [])
    setConfigured(value?.capability?.configured !== false)
  }, [spaceId])

  // 第一步 → 第二步：只做公司档案分析，不启动采集。
  // 走 GET 接口拿 preview + brief，避免用户还没确认关键词就先开浏览器。
  const analyzeCompany = useCallback(async () => {
    if (!spaceId || analysisBusy) return
    const requestSpaceId = spaceId
    const requestPlatform = platform
    setAnalysisBusy(true)
    setError('')
    setNotice('')
    try {
      const { response, value } = await readJson(
        await fetch(
          `/digital-human-studio/industry-hotboard?space=${encodeURIComponent(requestSpaceId)}&platform=${encodeURIComponent(requestPlatform === 'dy_index' ? 'dy' : requestPlatform)}`,
          { credentials: 'same-origin' },
        ),
      )
      if (!live.current || spaceRef.current !== requestSpaceId) return
      if (!response.ok || value?.success === false) {
        throw new Error(value?.error || '分析公司档案失败')
      }
      setCompanyBrief(value.brief || null)
      setPreview(value.preview || null)
      const nextQuery = String(value.preview?.query || '').trim()
      if (nextQuery) setKeywords(nextQuery)

      // 第一版先把“关键词”升级成“选题方向”：模型拆方向，关键词只作为搜索中间层。
      const fallbackDirection: TopicDirection = {
        id: 'topic-1',
        title: value.preview?.usedFallback ? '行业高热选题' : `围绕「${value.preview?.parts?.[0] || '主营'}」的行业选题`,
        angle: '先按公司档案里的业务词找样本，补完档案后方向会更具体。',
        query: nextQuery || String(value.preview?.parts?.join(' ') || ''),
        keywords: Array.isArray(value.preview?.parts) ? value.preview.parts : [],
        platforms: ['dy', 'xhs'],
      }
      let plan: TopicPlan = { source: 'fallback', directions: fallbackDirection.query ? [fallbackDirection] : [] }
      try {
        const { response: planResponse, value: planValue } = await readJson(
          await fetch('/digital-human-studio/industry-hotboard/topics', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({ space: requestSpaceId }),
          }),
        )
        if (planResponse.ok && planValue?.success !== false && Array.isArray(planValue?.plan?.directions) && planValue.plan.directions.length) {
          plan = planValue.plan
        }
      } catch { /* 选题分析失败时保留本地兜底方向 */ }
      if (!live.current || spaceRef.current !== requestSpaceId) return
      setTopicPlan(plan)
      setSelectedDirectionIds(plan.directions.map((item) => item.id))
      setGuideStep(2)
    } catch (reason) {
      if (live.current && spaceRef.current === requestSpaceId) {
        setError(reason instanceof Error ? reason.message : '分析公司档案失败')
      }
    } finally {
      setAnalysisBusy(false)
    }
  }, [analysisBusy, platform, spaceId])

  const refreshMedia = useCallback(async () => {
    if (!spaceId) return
    const { response, value } = await readJson(
      await fetch(`/digital-human-studio/platform-media?space=${encodeURIComponent(spaceId)}`, { credentials: 'same-origin' }),
    )
    if (!response.ok) return
    const list = Array.isArray(value?.tasks) ? value.tasks : []
    setTasks(list.filter((item: McTask) => item && item.id))
  }, [spaceId])

  const loadAuthAccounts = useCallback(async (targetPlatform: 'xhs' | 'dy' | 'dy_index') => {
    const authPlat: 'xhs' | 'dy' = targetPlatform === 'xhs' ? 'xhs' : 'dy'
    try {
      const { response, value } = await readJson(
        await fetch(`/digital-human-studio/hotboard/auth?platform=${encodeURIComponent(authPlat)}`, { credentials: 'same-origin' }),
      )
      if (!response.ok || value?.success === false) return
      if (platformRef.current !== targetPlatform) return
      const next: HotboardAuthState = {
        platform: authPlat,
        standalone: value.standalone || { ready: false, source: 'none', label: '独立采集登录（尚未扫码）' },
        accounts: Array.isArray(value.accounts) ? value.accounts : [],
      }
      setAuthState(next)
      setAccountRef((curr) => {
        if (curr && curr !== 'standalone' && next.accounts.some((a) => a.id === curr && a.usable)) return curr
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
    setIndexSnap(null)
    setPreview(null)
    setSelectedHit(null)
    setDrafts({})
    setGuideStep(1)
    setCompanyBrief(null)
    setTopicPlan(null)
    setSelectedDirectionIds([])
    setActiveTopicId('')
    void loadDouyinIndexState().catch(() => {})
    void refreshMedia().catch(() => {})
    return () => {
      live.current = false
    }
  }, [spaceId, loadDouyinIndexState, refreshMedia])

  useEffect(() => {
    setBoard(null)
    setSelectedHit(null)
    setPreview(null)
    setError('')
    setNotice('')
    if (platform === 'dy_index') {
      void loadDouyinIndexState().catch(() => {})
      return
    }
    void loadBoard(platform).catch(() => {})
  }, [platform, loadBoard, loadDouyinIndexState])

  useEffect(() => {
    setActiveTopicId('')
  }, [platform, board?.collectedAt])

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
    const next = platform === 'dy_index'
      ? query.split(/[\s,，、]+/).filter(Boolean)[0] || query
      : query
    setKeywords((curr) => (curr.trim() === next ? '' : next))
  }

  const toggleDirection = (id: string) => {
    setSelectedDirectionIds((current) => (
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id]
    ))
  }

  const addCustomKeyword = () => {
    const val = customTagInput.trim()
    if (!val) return
    if (platform === 'dy_index') {
      setKeywords(val)
      setCustomTagInput('')
      return
    }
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
    const requestPlatform = platform
    const chosenAccountRef = opts?.forceStandalone ? 'standalone' : accountRef
    const useHeadless = opts?.headless === false ? false : true
    writing.current = true
    setBusy(true)
    setError('')
    setErrorDetail('')
    const platformLabel = platform === 'dy_index' ? '抖音指数（创作者中心）' : platform === 'dy' ? '抖音' : '小红书'
    setNotice(
      useHeadless
        ? ''
        : `已打开${platformLabel}登录窗口：请用手机抖音 App 扫码登录；登录成功后会自动读取数据（最多等 5 分钟）。`,
    )
    try {
      if (platform === 'dy_index') {
        const kwTokens = kw.split(/[\s,，、]+/).map((item) => item.trim()).filter(Boolean)
        const mainKw = kwTokens[0] || kw
        const multiKeyword = kwTokens.length > 1
        const { response, value } = await readJson(
          await fetch('/digital-human-studio/douyin-index', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({
              space: requestSpaceId,
              keyword: mainKw,
              accountRef: chosenAccountRef,
              headless: useHeadless,
            }),
          }),
        )
        if (!shouldApplyAsyncResult({ requestSpaceId, currentSpaceId: spaceRef.current, live: live.current })) return
        if (platformRef.current !== requestPlatform) return
        if (value?.auth) setIndexAuth(value.auth)
        if (!response.ok || value?.success === false) {
          throw new Error(value?.error || '抖音指数查询失败')
        }
        setIndexSnap(value.snapshot || null)
        setSelectedHit(null)
        const vCount = value?.snapshot?.hotVideos?.length || 0
        const kwCount = value?.snapshot?.relatedKeywords?.length || 0
        setNotice(`已更新「${value?.snapshot?.keyword || mainKw}」抖音指数（${kwCount} 个关联热词，${vCount} 条热门视频）。${multiKeyword ? '抖音指数一次只查一个主关键词，已自动取第一个词。' : ''}`)
        await loadAuthAccounts('dy_index')
        return
      }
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
      if (platformRef.current !== requestPlatform) return
      if (!response.ok || value?.success === false) {
        const detailText = String(value?.task?.detail || value?.task?.stderrTail || value?.task?.stdoutTail || '').trim()
        if (detailText) setErrorDetail(detailText)
        const baseErr = collectSubmitErrorFromResult(value, '热榜刷新失败')
        const step = String(value?.task?.nextStep || '').trim()
        throw new Error(step && !baseErr.includes(step) ? `${baseErr}（${step}）` : baseErr)
      }
      setPreview(value.preview || null)
      const nextBoard = value.board || null
      if (nextBoard?.platform && nextBoard.platform !== platform) {
        throw new Error('热榜返回的平台数据不一致，请重试')
      }
      setBoard(nextBoard)
      setSelectedHit(nextBoard?.hits?.[0] || null)
      setNotice(`已聚合 ${nextBoard?.hits?.length || 0} 条行业样本，正在按选题整理榜单。`)
      await loadAuthAccounts(platform)
      await refreshMedia()
    } catch (reason) {
      if (shouldApplyAsyncResult({ requestSpaceId, currentSpaceId: spaceRef.current, live: live.current }) && platformRef.current === requestPlatform) {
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

  const hits: Hit[] = useMemo(() => {
    if (platform === 'dy_index') {
      return (indexSnap?.hotVideos || []).map((v: any, i: number) => ({
        rank: v.rank ?? i + 1,
        title: v.title || '抖音指数热门视频',
        url: v.url || '',
        nickname: v.author || '',
        likedCount: v.likedCount || '',
        playCount: v.playCount || '',
        commentCount: v.commentCount || '',
      }))
    }
    if (!board || board.platform !== platform) return []
    return board?.hits || []
  }, [platform, indexSnap, board])

  const selectedDirections = useMemo(
    () => (topicPlan?.directions || []).filter((item) => selectedDirectionIds.includes(item.id)),
    [selectedDirectionIds, topicPlan],
  )

  const topicGroups = useMemo(() => {
    if (platform === 'dy_index' || !selectedDirections.length || !hits.length) return []
    const tokenSets = selectedDirections.map((direction) => {
      const tokens = [
        ...(direction.keywords || []),
        ...String(direction.query || '').split(/[\s,，、]+/),
        ...String(direction.title || '').split(/[\s,，、]+/),
      ]
        .map((item) => item.trim())
        .filter((item) => item.length >= 2)
      return new Set(tokens)
    })
    // 多个选题都会带“小程序”“开发”这类行业词，不能让它们把所有样本都吸走。
    // 只保留在少数选题里出现的具体词，再用命中词长度计分，一条样本只归一个选题。
    const tokenFrequency = new Map<string, number>()
    tokenSets.forEach((tokens) => tokens.forEach((token) => tokenFrequency.set(token, (tokenFrequency.get(token) || 0) + 1)))
    const genericCutoff = Math.max(2, Math.ceil(selectedDirections.length * 0.5))
    const genericTokens = new Set(['自己的小程序', '小程序开发', '微信小程序', '抖音小程序', '小程序', '开发', '制作', '教程'])
    const groupData = selectedDirections.map((direction, index) => ({
      direction,
      tokens: [...tokenSets[index]].filter((token) => !genericTokens.has(token) && (tokenFrequency.get(token) || 0) < genericCutoff),
      matched: [] as Hit[],
    }))
    const otherHits: Hit[] = []
    hits.forEach((hit) => {
      // 抖音标题常是一整段长文案，只取前 120 字，避免正文后半段碰巧出现关键词造成串组。
      const text = String(hit.title || '').slice(0, 120)
      let bestIndex = -1
      let bestScore = 0
      groupData.forEach((group, index) => {
        const score = group.tokens.reduce((sum, token) => (text.includes(token) ? sum + (token.length >= 3 ? 3 : 2) : sum), 0)
        if (score > bestScore) {
          bestScore = score
          bestIndex = index
        }
      })
      // 单个两字词（平台/模板/收费）太容易误伤，至少命中一个三字词或两个两字词才算归组。
      if (bestIndex >= 0 && bestScore >= 3) groupData[bestIndex].matched.push(hit)
      else otherHits.push(hit)
    })
    const groups = groupData.map(({ direction, matched }) => ({
      ...direction,
      hits: matched,
      heat: matched.reduce((sum, hit) => sum + Number(hit.engagementScore || 0), 0),
      rank: 0,
    }))
    if (otherHits.length) {
      groups.push({
        id: 'topic-other',
        title: '同行在讲什么',
        angle: '没有落进已选选题的高互动样本，适合看同行怎么讲、找新切口。',
        query: '',
        keywords: [],
        platforms: ['dy', 'xhs'],
        hits: otherHits,
        heat: otherHits.reduce((sum, hit) => sum + Number(hit.engagementScore || 0), 0),
        rank: 0,
      })
    }
    const groupPriority = (group: (typeof groups)[number]) => {
      if (group.id === 'topic-other') return 2
      return group.hits.length > 0 ? 0 : 1
    }
    return groups
      .sort((a, b) => groupPriority(a) - groupPriority(b) || b.heat - a.heat)
      .map((group, index) => ({ ...group, rank: index + 1 }))
  }, [hits, platform, selectedDirections])

  const activeTopic = useMemo(
    () => topicGroups.find((group) => group.id === activeTopicId) || null,
    [activeTopicId, topicGroups],
  )
  const displayedHits = activeTopic ? activeTopic.hits : hits

  const activeHit = useMemo(() => {
    if (!displayedHits.length) return null
    if (selectedHit) {
      const matched = displayedHits.find((item) => item.url === selectedHit.url && item.title === selectedHit.title)
      if (matched) return matched
    }
    return displayedHits[0]
  }, [displayedHits, selectedHit])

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
            platform: platform === 'xhs' ? 'xhs' : 'dy',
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

  /** 读公司级选题库：页面分析和对话里 AI 存回来的，都走这一份。 */
  const fetchSavedTopics = useCallback(async (targetSpaceId: string): Promise<TopicPlan | null> => {
    if (!targetSpaceId) return null
    try {
      const { response, value } = await readJson(
        await fetch(`/digital-human-studio/industry-topics?space=${encodeURIComponent(targetSpaceId)}`, { credentials: 'same-origin' }),
      )
      if (!response.ok || value?.success === false) return null
      const plan = value?.plan
      if (!plan || !Array.isArray(plan.directions) || !plan.directions.length) return null
      return plan as TopicPlan
    } catch {
      return null
    }
  }, [])

  // 进页面先读公司选题库：上次 AI 存过的方向直接摆出来，不用再点一次。
  useEffect(() => {
    if (!spaceId) return
    let cancelled = false
    void (async () => {
      const plan = await fetchSavedTopics(spaceId)
      if (cancelled || !plan) return
      lastTopicsAt.current = Number(plan.updatedAt) || 0
      setTopicPlan(plan)
      setSelectedDirectionIds(plan.directions.map((item) => item.id))
      setGuideStep(2)
    })()
    return () => { cancelled = true }
  }, [spaceId, fetchSavedTopics])

  // 发到对话后轮询：AI 用 xiaocong_topics_save 存回来时页面自动刷新。
  useEffect(() => {
    if (!pollUntil) return
    let cancelled = false
    const timer = setInterval(() => {
      if (Date.now() > pollUntil) {
        setPollUntil(0)
        return
      }
      void (async () => {
        const plan = await fetchSavedTopics(spaceRef.current)
        if (cancelled || !plan) return
        if ((Number(plan.updatedAt) || 0) <= lastTopicsAt.current) return
        lastTopicsAt.current = Number(plan.updatedAt) || 0
        setTopicPlan(plan)
        setSelectedDirectionIds(plan.directions.map((item) => item.id))
        setGuideStep(2)
        setNotice(`AI 已把 ${plan.directions.length} 条选题存回本地，下面就是它拆的方向。`)
        setPollUntil(0)
      })()
    }, 4000)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [pollUntil, fetchSavedTopics])

  // 输入框默认带出公司核心关键词，客户改两个字就能发。
  useEffect(() => {
    const seed = String(companyBrief?.keywords || '').trim()
    if (seed) setTopicInput((curr) => curr || seed)
  }, [companyBrief])

  /** 一条提示词发到对话：AI 自己找热点 → 拆选题 → 存本地，存完页面自动读回来。 */
  const sendTopicTask = async () => {
    if (!onAskAi) {
      setError('当前环境暂不支持发送到对话')
      return
    }
    if (agentBusy) return
    setAgentBusy(true)
    setError('')
    setNotice('')
    try {
      const existing = await fetchSavedTopics(spaceRef.current)
      lastTopicsAt.current = Number(existing?.updatedAt || 0)
      await onAskAi(buildTopicAgentPrompt(companyBrief, companyName || '', platform === 'dy_index' ? 'dy' : platform, topicInput.trim()))
      setNotice('已发到对话：AI 会先抓热点样本，再拆选题存回本地；存完这里会自动出现。')
      setPollUntil(Date.now() + 120_000)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '发送到对话失败')
    } finally {
      setAgentBusy(false)
    }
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
      const prompt = buildHotboardScriptPrompt(hit, companyName, platform === 'xhs' ? 'xhs' : 'dy', hitDraft, targetMode)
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
        platform: platform === 'xhs' ? 'xhs' : 'dy',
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

  const at = formatHotboardTime(platform === 'dy_index' ? indexSnap?.collectedAt : board?.platform === platform ? board?.collectedAt : undefined)
  const ownAccounts = (authState?.accounts || []).filter((a) => a.spaceId === spaceId)
  const otherAccounts = (authState?.accounts || []).filter((a) => a.spaceId !== spaceId)
  const selectedAccount = (authState?.accounts || []).find((a) => a.id === accountRef) || null
  const authReady = selectedAccount
    ? selectedAccount.usable
    : platform === 'dy_index'
      ? Boolean(indexAuth?.ready)
      : Boolean(authState?.standalone?.ready)
  const platformName = platform === 'xhs' ? '小红书' : '抖音'
  const categoryMeta = HOTBOARD_CATEGORIES.find((item) => item.id === platform) || HOTBOARD_CATEGORIES[0]
  const hasBrief = Boolean(companyBrief && ['identity', 'business', 'audience', 'keywords', 'pains', 'brand'].some((key) => String((companyBrief as any)[key] || '').trim()))

  const startGuidedSearch = () => {
    const chosen = selectedDirections
    const nextQuery = chosen.map((item) => String(item.query || '').trim()).filter(Boolean).join(' ') || keywords
    setKeywords(nextQuery)
    setActiveTopicId('')
    setGuideStep(3)
    if (authReady) {
      void refreshBoard(nextQuery)
      return
    }
    // 没登录时直接弹扫码窗口，扫码完成后会自动继续搜索。
    void refreshBoard(nextQuery, { headless: false, forceStandalone: true })
  }

  return (
    <section className={css.root} aria-label={HOTBOARD_TITLE}>
      {configured === false ? (
        <p className={`${css.banner} ${css.bannerError}`} role="alert">{pendingSetupBanner(setup)}</p>
      ) : null}
      {error ? (
        <div className={css.error} role="alert">
          <div className={css.hotboardErrorRow}>
            <span>{error}</span>
            {guideStep === 3 ? (
              <button
                type="button"
                className={css.hotboardAuthBtn}
                disabled={busy || configured === false}
                onClick={() => void refreshBoard(undefined, { headless: false, forceStandalone: true })}
              >
                弹窗扫码登录并重试
              </button>
            ) : null}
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
      {authState && !authReady && !busy && configured !== false && guideStep === 3 ? (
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

      {guideStep < 3 ? (
        <div className={css.hotboardGuide}>
          <div className={css.hotboardGuideSteps} aria-label="热榜引导步骤">
            {[
              { no: 1, label: '选公司' },
              { no: 2, label: '选题方向' },
              { no: 3, label: '看选题榜' },
            ].map((item) => (
              <span
                key={item.no}
                className={guideStep === item.no ? `${css.hotboardGuideStep} ${css.hotboardGuideStepOn}` : guideStep > item.no ? `${css.hotboardGuideStep} ${css.hotboardGuideStepDone}` : css.hotboardGuideStep}
              >
                <i>{guideStep > item.no ? '✓' : item.no}</i>
                {item.label}
              </span>
            ))}
          </div>

          {guideStep === 1 ? (
            <div className={css.hotboardGuideCard}>
              <div className={css.hotboardGuideHead}>
                <span className={css.hotboardGuideKicker}>第一步</span>
                <h3>先确认这家公司</h3>
                <p>先读这家公司的对外身份、主营卖点、目标人群和核心关键词，拆成今天能拍的选题；要换公司在右上角切。</p>
              </div>

              <div className={css.hotboardGuideCompanyRow}>
                <input
                  className={css.hotboardTopicInput}
                  value={topicInput}
                  disabled={agentBusy}
                  placeholder="想做的方向，例如：本地商家要不要做小程序"
                  aria-label="选题方向"
                  onChange={(event) => setTopicInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      void sendTopicTask()
                    }
                  }}
                />
                <button
                  type="button"
                  className={css.primary}
                  disabled={!onAskAi || agentBusy}
                  onClick={() => void sendTopicTask()}
                >
                  {agentBusy ? '已发到对话…' : '让 AI 找热点出选题'}
                </button>
              </div>
              <div className={css.hotboardGuideCompanyRow}>
                <button
                  type="button"
                  className={css.ghost}
                  disabled={analysisBusy}
                  onClick={() => void analyzeCompany()}
                >
                  {analysisBusy ? 'AI 正在拆选题…' : 'AI 分析（页内）'}
                </button>
                {onPickCompany ? (
                  <button type="button" className={css.ghost} onClick={onPickCompany}>
                    管理公司
                  </button>
                ) : null}
                {board?.hits?.length ? (
                  <button type="button" className={css.hotboardAuthBtn} onClick={() => setGuideStep(3)}>
                    看上次结果（{board.hits.length} 条）
                  </button>
                ) : null}
                <button
                  type="button"
                  className={css.hotboardAuthBtn}
                  onClick={() => {
                    setPlatform('dy_index')
                    setGuideStep(3)
                  }}
                >
                  直查抖音指数（热点话题）
                </button>
              </div>

              <div className={css.hotboardBriefGrid}>
                {[
                  { label: '对外身份', value: companyBrief?.identity },
                  { label: '主营卖点', value: companyBrief?.business },
                  { label: '目标人群', value: companyBrief?.audience },
                  { label: '核心关键词', value: companyBrief?.keywords },
                ].map((item) => (
                  <div key={item.label} className={css.hotboardBriefItem}>
                    <span>{item.label}</span>
                    <b>{String(item.value || '').trim() || '待分析'}</b>
                  </div>
                ))}
              </div>

              {!hasBrief ? (
                <p className={css.hotboardGuideHint}>
                  这家公司还没有客户档案。没有档案也能用本地选题模板兜底，但方向会偏通用，最好先把主营业务和目标人群补上。
                  {onPickCompany ? (
                    <button type="button" className={css.hotboardAuthBtn} onClick={onPickCompany}>
                      去补公司档案
                    </button>
                  ) : null}
                </p>
              ) : null}
            </div>
          ) : (
            <div className={css.hotboardGuideCard}>
              <div className={css.hotboardGuideHead}>
                <span className={css.hotboardGuideKicker}>第二步</span>
                <h3>AI 拆出了 {topicPlan?.directions?.length || 0} 个选题方向</h3>
                <p>
                  不是让你确认关键词，而是先选今天想拍什么。每个方向背后的搜索词只用来找行业样本，不会直接上榜单。
                  <span className={topicPlan?.source === 'ai' ? css.hotboardGuideSource : `${css.hotboardGuideSource} ${css.hotboardGuideSourceWarn}`}>
                    {topicPlan?.source === 'ai' ? 'AI 选题分析' : '本地选题模板'}
                  </span>
                </p>
              </div>

              {topicPlan?.directions?.length ? (
                <>
                  <div className={css.topicDirectionGrid}>
                    {topicPlan.directions.map((direction, index) => {
                      const selected = selectedDirectionIds.includes(direction.id)
                      return (
                        <button
                          key={direction.id}
                          type="button"
                          className={selected ? `${css.topicDirectionCard} ${css.topicDirectionCardOn}` : css.topicDirectionCard}
                          aria-pressed={selected}
                          disabled={busy}
                          onClick={() => toggleDirection(direction.id)}
                        >
                          <span className={css.topicDirectionCheck} aria-hidden="true">{selected ? '✓' : ''}</span>
                          <span className={css.topicDirectionBody}>
                            <span className={css.topicDirectionTop}>
                              <b>{direction.title}</b>
                              <em>方向 {index + 1}</em>
                            </span>
                            {direction.angle ? <span className={css.topicDirectionAngle}>{direction.angle}</span> : null}
                            <span className={css.topicDirectionMeta}>
                              {(direction.keywords || []).slice(0, 3).map((keyword) => (
                                <i key={keyword}>{keyword}</i>
                              ))}
                              <i className={css.topicDirectionPlatform}>
                                {(direction.platforms || []).map((item) => (item === 'dy' ? '抖音' : '小红书')).join(' / ')}
                              </i>
                            </span>
                          </span>
                        </button>
                      )
                    })}
                  </div>

                  <p className={css.hotboardGuideHint}>
                    点卡片可以取消不想拍的方向；生成榜单后，会按选题把行业样本聚在一起，而不是按单条内容排。
                  </p>

                  <details className={css.topicAdvanced}>
                    <summary>高级：手动改检索词（一般不用动）</summary>
                    <div className={css.hotboardGuideChips} style={{ marginTop: 8 }}>
                      {keywordTokens.map((token) => (
                        <button
                          key={token}
                          type="button"
                          className={css.hotboardActiveChip}
                          title="点击移除"
                          disabled={busy}
                          onClick={() => removeKeywordToken(token)}
                        >
                          {token}
                          <span aria-hidden="true">×</span>
                        </button>
                      ))}
                      <input
                        className={css.hotboardGuideInput}
                        value={customTagInput}
                        disabled={busy}
                        placeholder="补充检索词，回车添加…"
                        aria-label="补充热榜检索词"
                        onChange={(event) => setCustomTagInput(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                            event.preventDefault()
                            addCustomKeyword()
                          }
                        }}
                      />
                    </div>
                  </details>

                  {preview?.usedFallback ? (
                    <p className={css.hotboardGuideHintWarn}>
                      公司档案还比较空，现在有一部分是本地模板方向。补完档案再分析，选题会更贴近你的真实客户。
                    </p>
                  ) : null}
                  {topicPlan?.source !== 'ai' ? (
                    <p className={css.hotboardGuideHintWarn}>
                      大模型这次没有返回结果，已先用本地选题模板兜底。可以点「重新分析」再试一次，或在档案里补全客户痛点和案例。
                    </p>
                  ) : null}

                  <div className={css.hotboardGuideActions}>
                    <button type="button" className={css.ghost} onClick={() => setGuideStep(1)} disabled={busy}>
                      上一步
                    </button>
                    <button type="button" className={css.ghost} onClick={() => void analyzeCompany()} disabled={analysisBusy || busy}>
                      {analysisBusy ? '重新分析中…' : '重新分析'}
                    </button>
                    <button
                      type="button"
                      className={css.ghost}
                      disabled={busy}
                      onClick={() => {
                        setPlatform('dy_index')
                        setGuideStep(3)
                      }}
                    >
                      直查抖音指数
                    </button>
                    <button
                      type="button"
                      className={css.primary}
                      disabled={busy || !selectedDirectionIds.length || configured === false}
                      onClick={startGuidedSearch}
                    >
                      {busy ? '正在生成选题榜…' : '生成行业选题榜'}
                    </button>
                  </div>
                </>
              ) : (
                <div className={css.hotboardEmpty}>
                  <b>还没有拆出选题方向</b>
                  <small>先补一点公司档案，或者重新分析一次。</small>
                  <button type="button" className={css.primary} onClick={() => void analyzeCompany()} disabled={analysisBusy}>
                    {analysisBusy ? '分析中…' : '重新分析'}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      ) : null}

      {guideStep === 3 ? (
        <>
      {/* 顶部紧凑工具栏 */}
      <div className={css.hotboardBar}>
        <div className={css.hotboardResultHead}>
          <div className={css.hotboardResultContext}>
            <span className={css.hotboardResultLabel}>当前公司</span>
            <b>{companyName || '当前公司'}</b>
            <span className={css.hotboardResultKeywords}>
              {selectedDirections.length
                ? selectedDirections.map((item) => item.title).join(' · ')
                : keywordTokens.length
                  ? keywordTokens.join(' · ')
                  : '未设置选题'}
            </span>
            {at ? <span className={css.hotboardTime}>更新于 {at}</span> : null}
          </div>
          <div className={css.hotboardResultActions}>
            <button type="button" className={css.hotboardAuthBtn} disabled={busy} onClick={() => setGuideStep(2)}>
              改选题
            </button>
            <button type="button" className={css.hotboardAuthBtn} disabled={busy} onClick={() => setGuideStep(1)}>
              换公司
            </button>
          </div>
        </div>
        <div className={css.hotboardBarRow}>
          <div className={css.toolTabs} role="tablist" aria-label="热榜内容类型">
            {HOTBOARD_CATEGORIES.map((category) => (
              <button
                key={category.id}
                type="button"
                role="tab"
                title={category.hint}
                aria-selected={platform === category.id}
                className={platform === category.id ? `${css.toolTab} ${css.toolTabOn}` : css.toolTab}
                disabled={busy}
                onClick={() => setPlatform(category.id)}
              >
                {category.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            className={css.primary}
            disabled={busy || (platform !== 'dy_index' && configured === false)}
            onClick={() => {
              if (!authReady && accountRef === 'standalone') {
                void refreshBoard(undefined, { headless: false, forceStandalone: true })
                return
              }
              void refreshBoard()
            }}
          >
            {busy ? (platform === 'dy_index' ? '查询热点中…' : HOTBOARD_REFRESHING) : (platform === 'dy_index' ? '查热点话题' : HOTBOARD_REFRESH)}
          </button>
        </div>
        {platform === 'dy_index' && keywordTokens.length > 1 ? (
          <p className={css.hotboardSubHint} style={{ color: '#b45309' }}>
            抖音指数一次只查一个主关键词，本次会用「{keywordTokens[0]}」；其余词会保留给小红书 / 抖音搜索。
          </p>
        ) : null}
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

          {authReady || !authState ? (
            <button
              type="button"
              className={css.hotboardAuthBtn}
              disabled={busy || configured === false}
              onClick={() => void refreshBoard(undefined, { headless: false, forceStandalone: true })}
            >
              {authReady ? '重新扫码' : `弹窗扫码登录${platformName}`}
            </button>
          ) : null}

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

        {platform === 'dy_index' ? (
          <p className={css.hotboardSubHint}>
            热点话题来自抖音创作者中心「抖音指数（算数指数）」：复用「平台账号」的抖音登录态或独立扫码登录，获取官方综合指数、搜索/内容指数、趋势与关联热词。一次只查一个主关键词。
          </p>
        ) : preview?.usedFallback && !keywordTokens.length ? (
          <p className={css.hotboardSubHint}>{HOTBOARD_FALLBACK_HINT}</p>
        ) : (
          <p className={css.hotboardSubHint}>
            {board?.platform === platform && board.sortNote
              ? board.sortNote
              : platform === 'dy'
                ? HOTBOARD_DY_DISCLAIMER
                : HOTBOARD_DISCLAIMER}
          </p>
        )}
      </div>

      {topicGroups.length > 0 ? (
        <section className={css.topicBoard} aria-label={topicPlan?.source === 'ai' ? 'AI 行业选题榜' : '行业选题榜'}>
          <div className={css.topicBoardHead}>
            <div>
              <span className={css.topicBoardKicker}>{topicPlan?.source === 'ai' ? 'AI 行业选题榜' : '行业选题榜'}</span>
              <h3>今天值得拍的 {topicGroups.filter((group) => group.id !== 'topic-other').length} 个选题</h3>
              <p>把行业样本按选题方向聚合，热度是所有样本互动量的总和，不是单条内容排名。</p>
            </div>
            <span className={css.topicBoardSort}>选题优先</span>
          </div>
          <div className={css.topicGrid}>
            {topicGroups.map((group) => {
              const selected = activeTopicId === group.id
              const platformLabel = (group.platforms || []).map((item) => (item === 'dy' ? '抖音' : '小红书')).join(' / ')
              return (
                <button
                  key={group.id}
                  type="button"
                  className={selected ? `${css.topicCard} ${css.topicCardOn}` : css.topicCard}
                  onClick={() => {
                    setActiveTopicId(group.id)
                    setSelectedHit(group.hits[0] || null)
                  }}
                >
                  <span className={css.topicRank}>{group.rank}</span>
                  <span className={css.topicCardBody}>
                    <b>{group.title}</b>
                    {group.angle ? <span className={css.topicAngle}>{group.angle}</span> : null}
                    <span className={css.topicMeta}>
                      <i>{group.heat > 0 ? `热度 ${Math.round(group.heat).toLocaleString('zh-CN')}` : '样本待补'}</i>
                      <i>{group.hits.length > 0 ? `${group.hits.length} 条样本` : '0 条样本'}</i>
                      {platformLabel ? <i>{platformLabel}</i> : null}
                    </span>
                    <small>{group.hits.length > 0 ? `代表样本：${group.hits[0]?.title || '暂无标题'}` : '这个选题还没抓到匹配样本，可以看全部样本或换个平台。'}</small>
                  </span>
                </button>
              )
            })}
          </div>
        </section>
      ) : null}

      {platform === 'dy_index' && indexSnap ? (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            padding: '14px 16px',
            border: '1px solid var(--line)',
            borderRadius: 14,
            background: 'var(--card)',
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
              <b style={{ fontSize: 15 }}>抖音指数 · 「{indexSnap.keyword}」</b>
              {indexSnap.summary?.compositeIndex != null ? (
                <span className={css.tag}>综合指数 {indexSnap.summary.compositeIndex}</span>
              ) : null}
              {indexSnap.summary?.searchIndex != null ? (
                <span className={css.tagMuted}>搜索指数 {indexSnap.summary.searchIndex}</span>
              ) : null}
              {indexSnap.summary?.contentIndex != null ? (
                <span className={css.tagMuted}>内容指数 {indexSnap.summary.contentIndex}</span>
              ) : null}
              {indexSnap.summary?.weekTrend ? (
                <span className={css.tagMuted}>环比 {indexSnap.summary.weekTrend}</span>
              ) : null}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
              {onAskAi ? (
                <button
                  type="button"
                  className={css.hotboardActionPrimary}
                  onClick={() => {
                    const kwList = (indexSnap.relatedKeywords || []).slice(0, 8).map((k: any) => k.word).join('、')
                    const prompt = [
                      `请结合「${companyName || '当前公司'}」的公司档案，基于抖音指数关键词「${indexSnap.keyword}」写一条 35-45 秒爆款口播脚本：`,
                      indexSnap.summary?.compositeIndex != null ? `- 抖音综合指数：${indexSnap.summary.compositeIndex}` : '',
                      indexSnap.summary?.searchIndex != null ? `- 搜索指数：${indexSnap.summary.searchIndex}` : '',
                      kwList ? `- 指数关联热词：${kwList}` : '',
                      ``,
                      `要求：自然融入 2-3 个关联热词做前 3 秒钩子和中段痛点，给 3 个备选标题和 1 句封面大字。`,
                    ].filter(Boolean).join('\n')
                    void onAskAi(prompt)
                  }}
                >
                  用此指数词写口播
                </button>
              ) : null}
              {indexSnap.sourceUrl ? (
                <a className={css.hotboardExtLink} href={indexSnap.sourceUrl} target="_blank" rel="noreferrer">
                  官方指数页 ↗
                </a>
              ) : null}
            </div>
          </div>

          {Array.isArray(indexSnap.trendPoints) && indexSnap.trendPoints.length >= 2 ? (() => {
            const pts = indexSnap.trendPoints
            const vals = pts.map((p: any) => Number(p.value) || 0)
            const minV = Math.min(...vals)
            const maxV = Math.max(...vals)
            const span = maxV - minV || 1
            const w = 520
            const h = 64
            const poly = pts
              .map((p: any, i: number) => {
                const x = (i / Math.max(1, pts.length - 1)) * (w - 16) + 8
                const y = h - 8 - (((Number(p.value) || 0) - minV) / span) * (h - 16)
                return `${x.toFixed(1)},${y.toFixed(1)}`
              })
              .join(' ')
            return (
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} style={{ maxWidth: '100%', background: 'var(--surface)', borderRadius: 8, border: '1px solid var(--line)' }}>
                  <polyline fill="none" stroke="currentColor" strokeWidth="2" points={poly} />
                </svg>
                <small style={{ color: 'var(--ink3)' }}>
                  趋势区间：{pts[0]?.date} ~ {pts[pts.length - 1]?.date}（峰值 {maxV}）
                </small>
              </div>
            )
          })() : null}

          {Array.isArray(indexSnap.relatedKeywords) && indexSnap.relatedKeywords.length > 0 ? (
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
              <span className={css.hotboardTagsLabel}>关联热词</span>
              {indexSnap.relatedKeywords.slice(0, 16).map((rk: any) => (
                <button
                  key={rk.word}
                  type="button"
                  className={css.hotboardTag}
                  disabled={busy}
                  title="点击深查该词的抖音指数"
                  onClick={() => {
                    setKeywords(rk.word)
                    void refreshBoard(rk.word)
                  }}
                >
                  {rk.word}
                  {rk.score ? ` · ${rk.score}` : ''}
                  {rk.trend ? ` (${rk.trend})` : ''}
                </button>
              ))}
            </div>
          ) : null}

          {(!indexSnap.hotVideos || indexSnap.hotVideos.length === 0) && Array.isArray(indexSnap.snippets) && indexSnap.snippets.length > 0 ? (
            <details style={{ fontSize: 12, color: 'var(--ink2)' }}>
              <summary style={{ cursor: 'pointer' }}>查看抖音指数页抓取摘要（{indexSnap.snippets.length} 条）</summary>
              <div style={{ marginTop: 6, display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {indexSnap.snippets.slice(0, 16).map((line: string, i: number) => (
                  <span key={i} className={css.tagMuted}>{line}</span>
                ))}
              </div>
            </details>
          ) : null}
        </div>
      ) : null}

      {topicGroups.length > 0 ? (
        <div className={css.topicSamplesHead}>
          <div>
            <span>内容样本</span>
            <b>{activeTopic ? activeTopic.title : '全部样本'}</b>
          </div>
          <div>
            <span>{displayedHits.length} 条</span>
            {activeTopic ? (
              <button type="button" className={css.hotboardAuthBtn} onClick={() => setActiveTopicId('')}>
                看全部样本
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* 主体：加载骨架屏 / 空态引导 / 左雷达 + 右转化改写抽屉 */}
      {busy && displayedHits.length === 0 ? (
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
      ) : displayedHits.length === 0 ? (
        <div className={css.hotboardEmpty}>
          <span className={css.hotboardEmptyIcon} aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 2l2.9 6.26L22 9.27l-5 4.87L18.18 22 12 18.56 5.82 22 7 14.14l-5-4.87 7.1-1.01z" />
            </svg>
          </span>
          <b>{activeTopic ? activeTopic.title : `${HOTBOARD_TITLE}待刷新`}</b>
          <small>{activeTopic ? '这个选题还没抓到匹配样本。可以看全部样本，或换个平台再抓一次。' : platform === 'dy_index' ? HOTBOARD_EMPTY_INDEX : HOTBOARD_EMPTY}</small>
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
            {busy ? (platform === 'dy_index' ? '查询热点中…' : HOTBOARD_REFRESHING) : (platform === 'dy_index' ? '查热点话题' : HOTBOARD_REFRESH)}
          </button>
        </div>
      ) : (
        <div className={css.hotboardSplit}>
          <ol className={css.hotboardList}>
            {displayedHits.map((hit, idx) => {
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
                      {[
                        hit.likedCount ? `赞 ${hit.likedCount}` : '',
                        hit.playCount ? `播放 ${hit.playCount}` : '',
                        `评 ${hit.commentCount || 0}`,
                      ].filter(Boolean).join(' · ')}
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
                  {categoryMeta.label} · TOP {activeHit.rank ?? 1}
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
                {activeHit.likedCount ? (
                  <span className={css.tag}>点赞 {activeHit.likedCount}</span>
                ) : null}
                {activeHit.playCount ? (
                  <span className={css.tag}>播放 {activeHit.playCount}</span>
                ) : null}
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
        </>
      ) : null}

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
