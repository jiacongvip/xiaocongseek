/**
 * 抖音热点中心 AI 智能调研模块（douhot.douyin.com）
 *
 * 闭环流程：
 * 1. AI 读当前公司档案 + 已有选题库，自动推导目标垂类与搜索关键词；
 * 2. 创建任务记录并调度 douyin_hot_runner.py 采集「低粉爆款 / 高涨粉率 / 高完播率 / 视频总榜 / 内容词趋势 / 热门黑马账号」；
 * 3. AI 结合公司档案与采集样本生成结构化「对应解答」（机会判断、爆款规律、可执行选题、黑马账号推荐）；
 * 4. 按公司空间持久化任务历史（hot-research-tasks.json），支持工作台与 MCP 对话双向复用。
 */
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Context } from '@deepseek-ai/cordis'
import { isSpaceId, spaceAssetRoot, type ClientBrief } from './spaces.js'
import { resolveIndustryHotboardQuery } from './industry-hotboard.js'
import { loadIndustryTopics, saveIndustryTopics } from './industry-topics.js'
import { addWatchedCreator } from './creator-watchlist.js'
import { callModel, defaultModelInfo, extractJson } from './work-copy.js'
import {
  checkDouyinIndexAuth,
  resolveDouyinIndexPython,
  standaloneDouyinIndexStatePath,
} from './douyin-index.js'

const PLUGIN_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const RUNNER_SCRIPT = join(PLUGIN_ROOT, 'tools', 'douyin_hot_runner.py')

export function standaloneDouyinHotStatePath(): string {
  return join(homedir(), '.dsh', 'digital-human-studio', 'douyin-hot-state.json')
}

export function resolveDouyinHotStorageFile(): string {
  const dedicated = standaloneDouyinHotStatePath()
  if (existsSync(dedicated)) return dedicated
  const shared = standaloneDouyinIndexStatePath()
  if (existsSync(shared)) return shared
  return ''
}

export type HotBoardKey = 'total' | 'low_fan' | 'high_finish' | 'high_follow' | 'high_like'
export type HotTimeRange = '1h' | '1d' | '3d' | '7d'

export type HotVideoItem = {
  rank: number
  board: HotBoardKey
  boards?: HotBoardKey[]
  boardLabels?: string[]
  title: string
  author?: string
  fansCount?: string
  fansNum?: number
  playCount?: string
  playNum?: number
  likedCount?: string
  diggNum?: number
  heat?: number
  commentCount?: string
  followGain?: string
  finishRate?: string
  viralRatio?: number
  coverUrl?: string
  url?: string
  playUrl?: string
  awemeId?: string
  publishTime?: string
  publishDate?: string
  matchedKeyword?: string
  matchedKeywords?: string[]
}

export type HotContentWord = {
  word: string
  surgeIndex?: string
  surgeNum?: number
  trendPoints?: number[]
}

export type HotAccountItem = {
  rank: number
  name: string
  category?: string
  avatarUrl?: string
  fansCount?: string
  fansNum?: number
  likeIncrease?: string
  likeIncreaseNum?: number
  isDarkHorse?: boolean
  profileUrl?: string
}

export type HotTagItem = {
  word: string
  score?: string
}

export type HotRecommendedTopic = {
  title: string
  angle: string
  hook?: string
  referenceTitle?: string
  suggestedTemplate?: string
  query: string
  keywords: string[]
}

export type HotRecommendedCreator = {
  name: string
  fansCount?: string
  likeIncrease?: string
  reason: string
  profileUrl?: string
}

export type HotResearchAnswer = {
  summary: string
  opportunity: string
  patterns: string[]
  recommendedTopics: HotRecommendedTopic[]
  recommendedCreators: HotRecommendedCreator[]
  model?: string
  generatedAt: number
}

export type HotResearchData = {
  collectedAt: number
  boards: Record<HotBoardKey, HotVideoItem[]>
  mixedVideos?: HotVideoItem[]
  contentWords: HotContentWord[]
  hotAccounts: HotAccountItem[]
  topics: HotTagItem[]
  searchWords: HotTagItem[]
  capturedApis?: string[]
}

export type HotResearchTask = {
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

type HotResearchStore = {
  version: 1
  spaceId: string
  tasks: HotResearchTask[]
}

function storePath(spaceId: string): string {
  if (!isSpaceId(spaceId)) throw new Error('非法空间')
  return join(spaceAssetRoot(spaceId), 'hot-research-tasks.json')
}

export function loadHotResearchTasks(spaceId: string): HotResearchTask[] {
  const file = storePath(spaceId)
  if (!existsSync(file)) return []
  try {
    const raw = JSON.parse(readFileSync(file, 'utf8')) as Partial<HotResearchStore>
    return Array.isArray(raw?.tasks) ? raw.tasks.slice(0, 30) : []
  } catch {
    return []
  }
}

function saveHotResearchTasks(spaceId: string, tasks: HotResearchTask[]): void {
  const file = storePath(spaceId)
  mkdirSync(dirname(file), { recursive: true })
  const payload: HotResearchStore = {
    version: 1,
    spaceId,
    tasks: tasks.slice(0, 30),
  }
  writeFileSync(file, JSON.stringify(payload, null, 2), 'utf8')
}

function upsertTask(spaceId: string, task: HotResearchTask): HotResearchTask {
  const list = loadHotResearchTasks(spaceId)
  const idx = list.findIndex((t) => t.id === task.id)
  if (idx >= 0) list[idx] = task
  else list.unshift(task)
  saveHotResearchTasks(spaceId, list)
  return task
}

export function deleteHotResearchTask(spaceId: string, taskId: string): HotResearchTask[] {
  const next = loadHotResearchTasks(spaceId).filter((t) => t.id !== taskId)
  saveHotResearchTasks(spaceId, next)
  return next
}

export function getHotResearchTask(spaceId: string, taskId: string): HotResearchTask | null {
  return loadHotResearchTasks(spaceId).find((t) => t.id === taskId) || null
}

/** 1) AI 根据公司档案自动推导垂类与热点中心调研关键词 */
export async function deriveHotResearchKeywords(
  ctx: Context,
  input: { spaceId: string; spaceName: string; brief?: Partial<ClientBrief> | null },
): Promise<{ category: string; keywords: string[]; reasoning: string; source: 'ai' | 'fallback' }> {
  const preview = resolveIndustryHotboardQuery({
    spaceName: input.spaceName,
    brief: input.brief,
  })
  const fallbackKeywords = Array.from(
    new Set([
      ...(preview.parts || []),
      ...String(input.brief?.keywords || '').split(/[,，、\s]+/).filter(Boolean),
    ]),
  ).slice(0, 5)
  const safeFallback = fallbackKeywords.length ? fallbackKeywords : [input.spaceName || '实体店经营']

  if (!defaultModelInfo(ctx)) {
    return {
      category: safeFallback[0],
      keywords: safeFallback,
      reasoning: '已根据公司档案核心业务自动提取调研词',
      source: 'fallback',
    }
  }

  const existingTopics = loadIndustryTopics(input.spaceId)?.directions?.map((d) => d.title) || []
  const system = [
    '你是短视频增长策略师，要帮一家企业去「抖音热点中心」搜索低粉爆款、高涨粉视频和飙升内容词。',
    '请根据公司档案，给出最精准的 1 个抖音垂类方向和 3-5 个适合搜爆款的中文短关键词（2-6字），避开已有选题重复词。',
    '只输出严格 JSON：{"category":"垂类","keywords":["词1","词2","词3"],"reasoning":"一句话说明为什么选这几个词"}',
  ].join('\n')
  const user = [
    `公司名称：${input.spaceName}`,
    `公司档案：${JSON.stringify(input.brief || {}, null, 0)}`,
    existingTopics.length ? `已有选题（尽量拓展新角度）：${existingTopics.join(' / ')}` : '',
  ].filter(Boolean).join('\n')

  try {
    const { text } = await callModel(ctx, { system, user, maxTokens: 500 })
    const parsed = extractJson(text) as any
    const kws = Array.isArray(parsed?.keywords)
      ? parsed.keywords.map((s: unknown) => String(s || '').trim()).filter(Boolean).slice(0, 5)
      : []
    if (kws.length) {
      return {
        category: String(parsed?.category || kws[0]).trim().slice(0, 20),
        keywords: kws,
        reasoning: String(parsed?.reasoning || 'AI 已结合公司行业与受众痛点生成调研词').trim().slice(0, 140),
        source: 'ai',
      }
    }
  } catch {
    /* fallback below */
  }
  return {
    category: safeFallback[0],
    keywords: safeFallback,
    reasoning: '已根据公司档案自动提取行业关键词',
    source: 'fallback',
  }
}

/** 2) 调用 Python Playwright 抓取抖音热点中心 */
async function runCollectorScript(input: {
  keywords: string[]
  category: string
  timeRange: HotTimeRange
  storageFile?: string
  saveStatePath?: string
  headless?: boolean
  quick?: boolean
  timeoutSec?: number
  qrOutFile?: string
}): Promise<{ success: boolean; code?: string; error?: string; data?: HotResearchData }> {
  const python = resolveDouyinIndexPython()
  if (!python) {
    return {
      success: false,
      code: 'no_python',
      error: '未找到内置 Playwright Python 运行时，请先在「平台账号」完成发布环境初始化。',
    }
  }
  if (!existsSync(RUNNER_SCRIPT)) {
    return { success: false, code: 'missing_runner', error: '缺少 douyin_hot_runner.py 采集脚本。' }
  }

  const defaultSaveState = input.saveStatePath || standaloneDouyinHotStatePath()
  const storageFile = String(input.storageFile || '').trim() || resolveDouyinHotStorageFile()
  const qrOutFile = String(input.qrOutFile || '').trim()
  const headed = input.headless === false && !qrOutFile

  const cliArgs = [
    RUNNER_SCRIPT,
    '--keywords',
    input.keywords.join(','),
    '--category',
    input.category || '',
    '--time-range',
    input.timeRange || '1d',
    '--timeout-sec',
    String(input.timeoutSec || (input.quick ? 25 : 45)),
    '--login-wait-sec',
    '300',
  ]
  if (storageFile) cliArgs.push('--storage-file', storageFile)
  if (!input.storageFile) cliArgs.push('--save-state', defaultSaveState)
  if (qrOutFile) cliArgs.push('--qr-out-file', qrOutFile)
  if (headed) cliArgs.push('--headed')
  if (input.quick) cliArgs.push('--quick')

  const env: NodeJS.ProcessEnv = { ...process.env }
  delete env.NODE_OPTIONS
  delete env.NODE_EXTRA_CA_CERTS
  const bp = join(homedir(), '.dsh', 'publish-studio', 'runtime', 'ms-playwright')
  if (!env.PLAYWRIGHT_BROWSERS_PATH && existsSync(bp)) {
    env.PLAYWRIGHT_BROWSERS_PATH = bp
  }

  const timeoutMs = (headed || qrOutFile) ? 360_000 : Math.max(120_000, (input.timeoutSec || 45) * 1000 + 30_000)
  const output = await new Promise<{ stdout: string; stderr: string; exitCode: number }>((resolve) => {
    const child = spawn(python, cliArgs, { env, stdio: ['ignore', 'pipe', 'pipe'] })
    let stdout = ''
    let stderr = ''
    const timer = setTimeout(() => {
      try { child.kill('SIGTERM') } catch { /* ignore */ }
    }, timeoutMs)
    child.stdout.on('data', (c) => { stdout += c.toString() })
    child.stderr.on('data', (c) => { stderr += c.toString() })
    child.on('error', (err) => {
      clearTimeout(timer)
      resolve({ stdout, stderr: err.message, exitCode: 1 })
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      resolve({ stdout, stderr, exitCode: code ?? 1 })
    })
  })

  const lines = output.stdout.trim().split('\n').filter(Boolean)
  let parsed: any = null
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    try {
      parsed = JSON.parse(lines[i])
      break
    } catch { /* ignore */ }
  }

  if (!parsed || parsed.success !== true) {
    return {
      success: false,
      code: String(parsed?.code || 'fetch_failed'),
      error: String(parsed?.error || output.stderr.trim().slice(-300) || '采集抖音热点中心失败'),
    }
  }

  const rawBoards = parsed.boards && typeof parsed.boards === 'object' ? parsed.boards : {}
  const data: HotResearchData = {
    collectedAt: Number(parsed.collectedAt) || Date.now(),
    boards: {
      total: Array.isArray(rawBoards.total) ? rawBoards.total : [],
      low_fan: Array.isArray(rawBoards.low_fan) ? rawBoards.low_fan : [],
      high_finish: Array.isArray(rawBoards.high_finish) ? rawBoards.high_finish : [],
      high_follow: Array.isArray(rawBoards.high_follow) ? rawBoards.high_follow : [],
      high_like: Array.isArray(rawBoards.high_like) ? rawBoards.high_like : [],
    },
    mixedVideos: Array.isArray(parsed.mixedVideos) ? parsed.mixedVideos : [],
    contentWords: Array.isArray(parsed.contentWords) ? parsed.contentWords : [],
    hotAccounts: Array.isArray(parsed.hotAccounts) ? parsed.hotAccounts : [],
    topics: Array.isArray(parsed.topics) ? parsed.topics : [],
    searchWords: Array.isArray(parsed.searchWords) ? parsed.searchWords : [],
    capturedApis: Array.isArray(parsed.capturedApis) ? parsed.capturedApis : [],
  }
  return { success: true, data }
}

/** 快速采集抖音热点宝（热点视频 5 榜混合：视频总榜/低粉爆款/高完播率/高涨粉率/高点赞率），供快速构建统一搜索插件调用 */
export async function runDouyinHotQuick(input: {
  keywords: string[]
  category?: string
  timeRange?: HotTimeRange
  headless?: boolean
  timeoutSec?: number
  qrOutFile?: string
}): Promise<{ success: boolean; code?: string; error?: string; data?: HotResearchData }> {
  const defaultTimeoutSec = 40 + Math.max(0, (input.keywords?.length || 1) - 1) * 18
  return runCollectorScript({
    keywords: input.keywords,
    category: input.category || '',
    timeRange: input.timeRange || '7d',
    headless: input.headless,
    quick: true,
    timeoutSec: input.timeoutSec || defaultTimeoutSec,
    qrOutFile: input.qrOutFile,
    saveStatePath: standaloneDouyinHotStatePath(),
  })
}

/** 3) AI 基于采集到的真实数据生成结构化「对应解答」 */
async function synthesizeHotAnswer(
  ctx: Context,
  input: {
    spaceName: string
    brief?: Partial<ClientBrief> | null
    category: string
    keywords: string[]
    data: HotResearchData
  },
): Promise<HotResearchAnswer> {
  const { data } = input
  const lowFan = data.boards.low_fan.slice(0, 8)
  const highFollow = data.boards.high_follow.slice(0, 6)
  const highFinish = data.boards.high_finish.slice(0, 6)
  const words = data.contentWords.slice(0, 10)
  const accounts = data.hotAccounts.slice(0, 8)

  const fallbackAnswer = (): HotResearchAnswer => {
    const topVid = lowFan[0] || highFollow[0] || data.boards.total[0]
    const topWord = words[0]?.word || input.keywords[0] || input.category
    return {
      summary: `本次围绕「${input.keywords.join(' / ')}」共采集低粉爆款 ${data.boards.low_fan.length} 条、高涨粉 ${data.boards.high_follow.length} 条、飙升内容词 ${data.contentWords.length} 个、热门账号 ${data.hotAccounts.length} 个。`,
      opportunity: topVid
        ? `当前最值得参考的是低粉/高转化样本「${topVid.title.slice(0, 28)}」，说明痛点直给、强反差结构在「${topWord}」方向最容易小号破圈。`
        : `建议围绕「${topWord}」的真实场景痛点，优先制作 65–75 秒低门槛极简商业绘本或实拍避坑视频。`,
      patterns: [
        '低粉爆款普遍前 3 秒直接抛出具体冲突或损失场景，不绕弯子。',
        '高涨粉率视频多带「三步解法 / 可直接收藏的清单」，给足实用价值。',
        '高完播视频画面节奏紧凑，配合清晰大字/UI 弹窗维持注意力。',
      ],
      recommendedTopics: input.keywords.slice(0, 3).map((kw, idx) => ({
        title: idx === 0
          ? `${kw}最容易踩的坑，别等亏了才明白`
          : idx === 1
            ? `为什么同行做${kw}能稳稳留客，你却留不住？`
            : `${kw}三步实操法，中小老板直接照搬`,
        angle: `结合「${input.spaceName}」真实业务痛点，借用低粉爆款的强冲突开场 + 三步可执行解法，结尾留高对比度互动提问。`,
        hook: `一上来直接点破「${kw}」最扎心的损失画面`,
        referenceTitle: lowFan[idx]?.title || highFollow[idx]?.title || '',
        suggestedTemplate: '极简商业绘本 · K4/K8 无口播短视频（75s）',
        query: kw,
        keywords: [kw, input.category].filter(Boolean),
      })),
      recommendedCreators: accounts.slice(0, 3).map((a) => ({
        name: a.name,
        fansCount: a.fansCount,
        likeIncrease: a.likeIncrease,
        reason: a.isDarkHorse ? '低粉高增黑马，近期单条爆款拉动明显，适合加入对标盯盘' : '本垂类近期新增点赞靠前，适合追踪其爆款选题结构',
        profileUrl: a.profileUrl,
      })),
      model: 'local-fallback',
      generatedAt: Date.now(),
    }
  }

  if (!defaultModelInfo(ctx)) return fallbackAnswer()

  const system = [
    '你是资深抖音短视频操盘手，正在根据刚刚从「抖音热点中心」采集到的真实榜单数据，给公司老板输出一份「可直接拿去拍的调研解答」。',
    '要求：说人话、有具体数据依据、不编造数据、每条推荐选题都必须能落地到这家公司的真实业务。',
    '只输出严格 JSON：',
    '{"summary":"2句总体发现","opportunity":"1句最值钱的以小博大机会判断","patterns":["爆款规律1","爆款规律2","爆款规律3"],"recommendedTopics":[{"title":"18字内爆款标题","angle":"结合本公司业务的切入角度与结构","hook":"前3秒钩子","referenceTitle":"参考的上榜爆款标题","suggestedTemplate":"推荐模板名（如极简商业绘本 · K4/K8 无口播短视频（75s））","query":"搜索词","keywords":["词1","词2"]}],"recommendedCreators":[{"name":"账号名","reason":"为什么值得加入对标盯盘"}]}',
  ].join('\n')

  const user = [
    `公司：${input.spaceName}`,
    `公司档案：${JSON.stringify(input.brief || {}, null, 0)}`,
    `调研垂类：${input.category}｜关键词：${input.keywords.join('、')}`,
    `低粉爆款样本：${JSON.stringify(lowFan.map((v) => ({ title: v.title, author: v.author, fans: v.fansCount, play: v.playCount, ratio: v.viralRatio })), null, 0)}`,
    `高涨粉样本：${JSON.stringify(highFollow.map((v) => ({ title: v.title, author: v.author, fans: v.fansCount, play: v.playCount })), null, 0)}`,
    `高完播样本：${JSON.stringify(highFinish.map((v) => ({ title: v.title, play: v.playCount })), null, 0)}`,
    `飙升内容词：${JSON.stringify(words.map((w) => ({ word: w.word, surge: w.surgeIndex })), null, 0)}`,
    `热门账号：${JSON.stringify(accounts.map((a) => ({ name: a.name, fans: a.fansCount, inc: a.likeIncrease, darkHorse: a.isDarkHorse })), null, 0)}`,
  ].join('\n')

  try {
    const { text, model } = await callModel(ctx, { system, user, maxTokens: 2000 })
    const parsed = extractJson(text) as any
    if (parsed && typeof parsed === 'object' && String(parsed.summary || '').trim()) {
      const fb = fallbackAnswer()
      return {
        summary: String(parsed.summary || fb.summary).trim(),
        opportunity: String(parsed.opportunity || fb.opportunity).trim(),
        patterns: Array.isArray(parsed.patterns) && parsed.patterns.length
          ? parsed.patterns.map((x: unknown) => String(x || '').trim()).filter(Boolean).slice(0, 5)
          : fb.patterns,
        recommendedTopics: Array.isArray(parsed.recommendedTopics) && parsed.recommendedTopics.length
          ? parsed.recommendedTopics.slice(0, 5).map((t: any, i: number) => ({
              title: String(t?.title || `选题 ${i + 1}`).trim().slice(0, 40),
              angle: String(t?.angle || '').trim().slice(0, 220),
              hook: String(t?.hook || '').trim().slice(0, 120),
              referenceTitle: String(t?.referenceTitle || '').trim().slice(0, 120),
              suggestedTemplate: String(t?.suggestedTemplate || '极简商业绘本 · K4/K8 无口播短视频（75s）').trim(),
              query: String(t?.query || input.keywords[0] || '').trim(),
              keywords: Array.isArray(t?.keywords) ? t.keywords.map((k: unknown) => String(k || '').trim()).filter(Boolean).slice(0, 5) : input.keywords.slice(0, 3),
            }))
          : fb.recommendedTopics,
        recommendedCreators: Array.isArray(parsed.recommendedCreators) && parsed.recommendedCreators.length
          ? parsed.recommendedCreators.slice(0, 5).map((c: any) => {
              const matched = accounts.find((a) => a.name === String(c?.name || '').trim())
              return {
                name: String(c?.name || '').trim(),
                fansCount: matched?.fansCount || '',
                likeIncrease: matched?.likeIncrease || '',
                reason: String(c?.reason || '值得追踪对标').trim().slice(0, 160),
                profileUrl: matched?.profileUrl || '',
              }
            }).filter((c: HotRecommendedCreator) => c.name)
          : fb.recommendedCreators,
        model: model || 'ai',
        generatedAt: Date.now(),
      }
    }
  } catch {
    /* fallback below */
  }
  return fallbackAnswer()
}

/** 发起一条完整的 AI 热点调研任务（立即返回任务 ID，后台异步跑采集+AI 解答） */
export async function startHotResearchTask(
  ctx: Context,
  input: {
    spaceId: string
    spaceName: string
    brief?: Partial<ClientBrief> | null
    trigger?: 'auto_ai' | 'custom' | 'chat_ai'
    keywords?: string[]
    category?: string
    timeRange?: HotTimeRange
    storageFile?: string
    headless?: boolean
    waitForComplete?: boolean
  },
): Promise<HotResearchTask> {
  const spaceId = String(input.spaceId || '').trim()
  if (!isSpaceId(spaceId)) throw new Error('非法空间')

  const now = Date.now()
  const taskId = `hot_${now}_${Math.random().toString(36).slice(2, 6)}`
  const timeRange: HotTimeRange = (['1h', '1d', '3d', '7d'] as const).includes(input.timeRange as any)
    ? (input.timeRange as HotTimeRange)
    : '1d'

  let keywords = Array.isArray(input.keywords)
    ? input.keywords.map((k) => String(k || '').trim()).filter(Boolean).slice(0, 5)
    : []
  let category = String(input.category || '').trim()

  const task: HotResearchTask = {
    id: taskId,
    spaceId,
    spaceName: input.spaceName || spaceId,
    trigger: input.trigger || (keywords.length ? 'custom' : 'auto_ai'),
    status: keywords.length ? 'collecting' : 'planning',
    stageText: keywords.length ? '正在采集抖音热点中心榜单与趋势词…' : 'AI 正在根据公司档案推导调研关键词…',
    category: category || '',
    keywords,
    timeRange,
    createdAt: now,
    updatedAt: now,
  }
  upsertTask(spaceId, task)

  const runPipeline = async (): Promise<HotResearchTask> => {
    try {
      if (!task.keywords.length) {
        const plan = await deriveHotResearchKeywords(ctx, {
          spaceId,
          spaceName: input.spaceName,
          brief: input.brief,
        })
        task.keywords = plan.keywords
        if (!task.category) task.category = plan.category
        task.status = 'collecting'
        task.stageText = `已出词「${task.keywords.join('、')}」，正在采集抖音热点中心…`
        task.updatedAt = Date.now()
        upsertTask(spaceId, task)
      }

      const collected = await runCollectorScript({
        keywords: task.keywords,
        category: task.category,
        timeRange: task.timeRange,
        storageFile: input.storageFile,
        headless: input.headless,
      })

      if (!collected.success || !collected.data) {
        task.status = collected.code === 'login_required' ? 'login_required' : 'failed'
        task.code = collected.code
        task.error = collected.error || '采集失败'
        task.stageText = task.status === 'login_required' ? '需要扫码登录抖音热点中心' : '采集未完成'
        task.updatedAt = Date.now()
        upsertTask(spaceId, task)
        return task
      }

      task.data = collected.data
      task.status = 'analyzing'
      task.stageText = '采集完成，AI 正在提炼低粉爆款规律与可执行选题解答…'
      task.updatedAt = Date.now()
      upsertTask(spaceId, task)

      task.answer = await synthesizeHotAnswer(ctx, {
        spaceName: input.spaceName,
        brief: input.brief,
        category: task.category || task.keywords[0] || '',
        keywords: task.keywords,
        data: collected.data,
      })
      task.status = 'done'
      task.stageText = '调研完成'
      task.completedAt = Date.now()
      task.updatedAt = Date.now()
      upsertTask(spaceId, task)
      return task
    } catch (err: any) {
      task.status = 'failed'
      task.error = err?.message || '热点调研任务执行异常'
      task.stageText = '执行失败'
      task.updatedAt = Date.now()
      upsertTask(spaceId, task)
      return task
    }
  }

  if (input.waitForComplete) {
    return await runPipeline()
  }
  void runPipeline()
  return task
}

function queryParamsOf(reqUrl: unknown): URLSearchParams {
  const raw = String(reqUrl || '')
  const idx = raw.indexOf('?')
  return new URLSearchParams(idx >= 0 ? raw.slice(idx + 1) : '')
}

export function registerDouyinHotRoutes(deps: {
  ctx: Context
  register: (path: string, handler: (req: any, res: any) => void | Promise<void>) => (() => void) | undefined
  sendJson: (res: any, status: number, body: unknown) => void
  readJson: (req: any) => Promise<any>
  sameOrigin: (req: any) => boolean
  isSpaceId: (id: string) => boolean
  getActiveSpaceId: () => string
  findSpace: (id: string) => { id: string; name: string; brief?: Partial<ClientBrief> } | undefined
  resolvePublishDouyinStorage: (accountRef: string) => string | undefined
}) {
  const { ctx, register, sendJson, readJson, sameOrigin, isSpaceId, getActiveSpaceId, findSpace, resolvePublishDouyinStorage } = deps

  return [
    register('/digital-human-studio/douyin-hot', async (req, res) => {
      const method = String(req.method || 'GET').toUpperCase()
      const q = queryParamsOf(req.url)
      const qSpace = String(q.get('space') || '').trim()
      const spaceId = isSpaceId(qSpace) ? qSpace : getActiveSpaceId()

      if (method === 'GET') {
        const sp = findSpace(spaceId)
        const preview = resolveIndustryHotboardQuery({ spaceName: sp?.name, brief: sp?.brief })
        sendJson(res, 200, {
          success: true,
          spaceId,
          tasks: loadHotResearchTasks(spaceId),
          auth: checkDouyinIndexAuth(),
          preview,
        })
        return
      }

      if (method !== 'POST') {
        sendJson(res, 405, { success: false, error: 'method not allowed' })
        return
      }
      if (!sameOrigin(req)) {
        sendJson(res, 403, { success: false, error: 'origin not allowed' })
        return
      }

      try {
        const body: any = await readJson(req)
        const targetSpaceId = isSpaceId(String(body?.space || '').trim()) ? String(body.space).trim() : spaceId
        const sp = findSpace(targetSpaceId)
        const action = String(body?.action || 'start').trim()

        if (action === 'suggest-keywords') {
          const suggestion = await deriveHotResearchKeywords(ctx, {
            spaceId: targetSpaceId,
            spaceName: sp?.name || targetSpaceId,
            brief: sp?.brief,
          })
          sendJson(res, 200, { success: true, spaceId: targetSpaceId, ...suggestion })
          return
        }

        if (action === 'delete') {
          const taskId = String(body?.taskId || body?.id || '').trim()
          const tasks = deleteHotResearchTask(targetSpaceId, taskId)
          sendJson(res, 200, { success: true, spaceId: targetSpaceId, tasks })
          return
        }

        if (action === 'save-topic') {
          const topic = body?.topic || {}
          const title = String(topic.title || '').trim()
          if (!title) throw new Error('缺少选题标题')
          const existing = loadIndustryTopics(targetSpaceId)
          const prev = existing?.directions || []
          const nextDirs = [
            {
              id: `topic-${Date.now().toString(36)}`,
              title,
              angle: String(topic.angle || '').trim(),
              query: String(topic.query || title).trim(),
              keywords: Array.isArray(topic.keywords) ? topic.keywords : [],
              platforms: ['dy' as const],
            },
            ...prev.filter((d) => d.title !== title),
          ].slice(0, 6)
          const saved = saveIndustryTopics(targetSpaceId, {
            source: 'ai',
            model: 'douyin-hot-research',
            updatedAt: Date.now(),
            directions: nextDirs,
          })
          sendJson(res, 200, { success: true, spaceId: targetSpaceId, plan: saved })
          return
        }

        if (action === 'watch-creator') {
          const added = addWatchedCreator(targetSpaceId, {
            name: String(body?.name || '').trim(),
            platform: 'dy',
            note: String(body?.note || '来自抖音热点中心黑马账号').trim(),
            profileUrl: String(body?.profileUrl || '').trim() || undefined,
            sampleTitle: String(body?.sampleTitle || '').trim() || undefined,
            sampleUrl: String(body?.sampleUrl || '').trim() || undefined,
            likedCount: body?.likedCount != null ? String(body.likedCount) : undefined,
          })
          sendJson(res, 200, { success: true, spaceId: targetSpaceId, ...added })
          return
        }

        // Default action: start research task
        const rawKeywords = Array.isArray(body?.keywords)
          ? body.keywords
          : String(body?.keywords || '')
              .split(/[,，、\s]+/)
              .map((s: string) => s.trim())
              .filter(Boolean)
        const accountRef = String(body?.accountRef || '').trim()
        const storageFile = accountRef && accountRef !== 'standalone'
          ? resolvePublishDouyinStorage(accountRef)
          : undefined

        const task = await startHotResearchTask(ctx, {
          spaceId: targetSpaceId,
          spaceName: sp?.name || targetSpaceId,
          brief: sp?.brief,
          trigger: body?.trigger === 'chat_ai' ? 'chat_ai' : rawKeywords.length ? 'custom' : 'auto_ai',
          keywords: rawKeywords,
          category: String(body?.category || '').trim(),
          timeRange: (body?.timeRange || '1d') as HotTimeRange,
          storageFile,
          headless: body?.headless === false ? false : true,
          waitForComplete: body?.waitForComplete === true,
        })

        sendJson(res, 200, {
          success: true,
          spaceId: targetSpaceId,
          task,
          tasks: loadHotResearchTasks(targetSpaceId),
          auth: checkDouyinIndexAuth(),
        })
      } catch (err: any) {
        sendJson(res, 400, { success: false, error: err?.message || '热点调研操作失败' })
      }
    }),
  ]
}
