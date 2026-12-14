/**
 * Industry hotboard: reuse already-wired MediaCrawler --type search.
 * Xiaohongshu search defaults to SORT_TYPE=popularity_descending (most popular).
 * This is not a national 热搜词条榜 / Pro HomeFeed --type.
 */
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { isPathInside } from './platform.js'
import { isSpaceId, spaceAssetRoot, type ClientBrief } from './spaces.js'
import {
  resolveRuntimeConfig,
  runPlatformKeywordSearch,
  summarizeKeywordSearchSample,
  type KeywordSearchHit,
  type McPlatform,
  type MediaCrawlerBrowserMode,
  type MediaCrawlerRuntimeConfig,
  type McTask,
  type CliRunner,
} from './mediacrawler-adapter.js'

export const INDUSTRY_HOTBOARD_DISCLAIMER =
  '按这家公司的行业词搜最近最热的样本。用的是已经接上的爬虫搜索（小红书默认按最热排）。'

export const FALLBACK_INDUSTRY_PARTS = ['装修', '瓷砖'] as const

const INDUSTRY_LEXICON = [
  '卫生间翻新',
  '厨房翻新',
  '旧房改造',
  '全屋定制',
  '全屋瓷砖',
  '系统门窗',
  '通体大理石',
  '大理石瓷砖',
  '集成灶',
  '浴室柜',
  '淋浴房',
  '室内门',
  '铝门窗',
  '木地板',
  '定制家具',
  '家装',
  '装修',
  '建材',
  '整装',
  '局改',
  '岩板',
  '瓷砖',
  '地板',
  '墙板',
  '涂料',
  '乳胶漆',
  '卫浴',
  '马桶',
  '花洒',
  '橱柜',
  '厨电',
  '门窗',
  '木门',
  '吊顶',
  '灯具',
  '灯饰',
  '家具',
  '沙发',
  '床垫',
  '软装',
  '硬装',
].sort((a, b) => b.length - a.length)

const STOP = new Set([
  '公司',
  '店铺',
  '门店',
  '我们',
  '专业',
  '专注',
  '提供',
  '服务',
  '客户',
  '老板',
  '团队',
  '一家',
  '主营',
  '卖点',
  '对外',
  '身份',
  '口吻',
  '不要',
  '例如',
  '可以',
  '以及',
  '还有',
  '这个',
  '那个',
  '进行',
  '通过',
  '打造',
  '帮您',
  '帮助',
  '解决',
  '问题',
  '需求',
  '产品',
  '品牌',
  '厂家',
  '工厂',
  '有限',
  '责任',
  '集团',
  '股份',
  'studio',
  'default',
  '默认',
])

export type IndustryHotboardSource = 'override' | 'brief' | 'fallback'

export type IndustryHotboardPlatform = 'xhs' | 'dy'

export function isIndustryHotboardPlatform(value: unknown): value is IndustryHotboardPlatform {
  return value === 'xhs' || value === 'dy'
}

export type IndustryHotboardPreview = {
  query: string
  parts: string[]
  usedFallback: boolean
  source: IndustryHotboardSource
}

export type IndustryTopicDirection = {
  id: string
  title: string
  angle: string
  query: string
  keywords: string[]
  platforms: Array<'dy' | 'xhs'>
}

export type IndustryTopicPlan = {
  source: 'ai' | 'fallback'
  model?: string
  directions: IndustryTopicDirection[]
}

function cleanTopicText(value: unknown, max = 120): string {
  return String(value || '').replace(/\s+/g, ' ').trim().slice(0, max)
}

function normalizeTopicPlatforms(value: unknown): Array<'dy' | 'xhs'> {
  const raw = Array.isArray(value) ? value : []
  const picked = raw
    .map((item) => String(item || '').trim().toLowerCase())
    .map((item) => (item === 'douyin' || item === 'dy' || item === '抖音' ? 'dy' : item === 'xhs' || item === 'xiaohongshu' || item === '小红书' ? 'xhs' : ''))
    .filter(Boolean) as Array<'dy' | 'xhs'>
  return picked.length ? [...new Set(picked)] : ['dy', 'xhs']
}

function fallbackTopicDirections(brief: Partial<ClientBrief> | null | undefined, spaceName?: string): IndustryTopicDirection[] {
  const preview = resolveIndustryHotboardQuery({ spaceName, brief })
  const base = preview.parts[0] || '行业'
  const pains = String(brief?.pains || '')
    .split(/[\n\r/；;]+/)
    .map((item) => cleanTopicText(item, 50))
    .filter(Boolean)
  const themes: Array<{ title: string; angle: string; suffix: string[] }> = [
    {
      title: '模板小程序的隐形收费',
      angle: pains[0] ? `直接从客户原话里的坑切入：${pains[0]}` : '用“低价模板 + 后续加钱”的行业现象，筛出正在比价的客户。',
      suffix: ['模板', '收费', '坑'],
    },
    {
      title: '小程序做出来没人用',
      angle: pains[1] ? `击中第二个高频痛点：${pains[1]}` : '讲清楚“做完不等于有人用”，给出可执行的引流动作。',
      suffix: ['没人用', '引流', '获客'],
    },
    {
      title: '本地商家到底要不要做小程序',
      angle: `面向${brief?.audience ? cleanTopicText(brief.audience, 30) : '本地个体商家'}，用算账的方式讲清楚什么情况下值得做。`,
      suffix: ['本地', '商家', '值不值'],
    },
    {
      title: '自己的小程序和平台店铺有什么区别',
      angle: '用“客人和数据到底留在谁手里”做判断标准，适合建立信任和专业身份。',
      suffix: ['自己的小程序', '平台', '区别'],
    },
  ]
  return themes.map((item, index) => {
    const keywords = [...new Set([base, ...item.suffix].filter(Boolean))]
    return {
      id: `topic-${index + 1}`,
      title: item.title,
      angle: item.angle,
      query: keywords.join(' '),
      keywords,
      platforms: ['dy', 'xhs'] as Array<'dy' | 'xhs'>,
    }
  })
}

export function normalizeIndustryTopicPlan(
  raw: any,
  brief: Partial<ClientBrief> | null | undefined,
  spaceName?: string,
): IndustryTopicPlan {
  const rows = Array.isArray(raw?.directions)
    ? raw.directions
    : Array.isArray(raw?.topics)
      ? raw.topics
      : Array.isArray(raw?.data?.directions)
        ? raw.data.directions
        : []
  const directions: IndustryTopicDirection[] = []
  for (const [index, row] of rows.slice(0, 6).entries()) {
    if (!row || typeof row !== 'object') continue
    const title = cleanTopicText(row.title || row.topic || row.name, 32)
    if (!title) continue
    const rawKeywords = Array.isArray(row.keywords)
      ? row.keywords
      : String(row.query || '').split(/[\s,，、]+/)
    const keywords: string[] = [...new Set<string>(
      rawKeywords
        .map((item: any) => cleanTopicText(item, 16))
        .filter((item: string): item is string => Boolean(item)),
    )].slice(0, 6)
    const query = cleanTopicText(row.query || keywords.join(' '), 60)
    if (!query) continue
    directions.push({
      id: cleanTopicText(row.id, 48) || `topic-${index + 1}`,
      title,
      angle: cleanTopicText(row.angle || row.why || row.reason, 160),
      query,
      keywords: keywords.length ? keywords : query.split(/\s+/).filter(Boolean).slice(0, 6),
      platforms: normalizeTopicPlatforms(row.platforms || row.platform),
    })
    if (directions.length >= 5) break
  }
  if (directions.length >= 3) return { source: 'ai', directions }
  const fallback = fallbackTopicDirections(brief, spaceName)
  // 模型只给了 1-2 个方向时，用本地模板补齐，避免第二步空着。
  const merged = [...directions]
  for (const item of fallback) {
    if (merged.length >= 4) break
    if (merged.some((row) => row.title === item.title)) continue
    merged.push({ ...item, id: `topic-${merged.length + 1}` })
  }
  return { source: directions.length ? 'ai' : 'fallback', directions: merged.slice(0, 5) }
}

export function fallbackIndustryTopicPlan(
  brief: Partial<ClientBrief> | null | undefined,
  spaceName?: string,
): IndustryTopicPlan {
  return { source: 'fallback', directions: fallbackTopicDirections(brief, spaceName) }
}


export type IndustryHotHit = {
  rank: number
  title?: string
  url?: string
  awemeId?: string
  nickname?: string
  likedCount?: string
  commentCount?: string
  shareCount?: string
  collectedCount?: string
  engagementScore: number
  sourceKind: 'keyword_search'
}

export type IndustryHotboardSnapshot = {
  version: 1
  spaceId: string
  query: string
  parts: string[]
  usedFallback: boolean
  source: IndustryHotboardSource
  platform: McPlatform
  collectedAt: number
  officialHotSearch: false
  sourceKind: 'keyword_search'
  sortNote: string
  hits: IndustryHotHit[]
  taskId?: string
}

function joinQuery(parts: string[]): string {
  const kept: string[] = []
  for (const part of parts) {
    const next = kept.length ? `${kept.join(' ')} ${part}` : part
    if (next.length > 40) break
    kept.push(part)
  }
  return kept.join(' ') || String(parts[0] || '').slice(0, 40)
}

export function resolveIndustryHotboardQuery(input: {
  spaceName?: string
  brief?: Partial<ClientBrief> | null
  override?: string
}): IndustryHotboardPreview {
  const override = String(input.override || '').trim().replace(/\s+/g, ' ')
  if (override) {
    const query = override.slice(0, 40)
    const parts = query.split(/[\s,，、]+/).filter(Boolean).slice(0, 3)
    return { query, parts: parts.length ? parts : [query], usedFallback: false, source: 'override' }
  }
  // 公司档案里已经填过的「核心关键词/常带话题」优先级最高。
  // 老板自己写的词，比我们猜的行业词更贴近真实业务。
  const explicitKeywords = String(input.brief?.keywords || '')
    .split(/[\s,，、/|；;。.!！？?·\-—_#]+/)
    .map((token) => token.trim())
    .filter((token) => token.length >= 2 && token.length <= 12)
    .filter((token) => /[\u4e00-\u9fff]/.test(token))
    .filter((token, index, list) => list.indexOf(token) === index)
    .slice(0, 3)
  if (explicitKeywords.length) {
    return {
      query: joinQuery(explicitKeywords),
      parts: explicitKeywords,
      usedFallback: false,
      source: 'brief',
    }
  }
  const blob = [
    input.brief?.identity,
    input.brief?.business,
    input.brief?.brand,
    input.brief?.pains,
    input.brief?.proof,
    input.brief?.audience,
    input.spaceName,
  ]
    .map((value) => String(value || '').trim())
    .filter(Boolean)
    .join(' ')
  const lexiconHits: string[] = []
  for (const term of INDUSTRY_LEXICON) {
    if (!blob.includes(term)) continue
    if (lexiconHits.some((hit) => hit.includes(term))) continue
    const shorter = lexiconHits.findIndex((hit) => term.includes(hit))
    if (shorter >= 0) lexiconHits[shorter] = term
    else lexiconHits.push(term)
    if (lexiconHits.length >= 3) break
  }
  if (lexiconHits.length) {
    return { query: joinQuery(lexiconHits), parts: lexiconHits.slice(0, 3), usedFallback: false, source: 'brief' }
  }
  const tokens = blob
    .split(/[\s,，、/|；;。.!！？?·\-—_]+/)
    .map((token) => token.trim())
    .filter((token) => {
      if (token.length < 2 || token.length > 10) return false
      if (STOP.has(token)) return false
      if (/^[0-9a-zA-Z]+$/.test(token)) return false
      return /[\u4e00-\u9fff]/.test(token)
    })
  const uniq: string[] = []
  for (const token of tokens) {
    if (!uniq.includes(token)) uniq.push(token)
    if (uniq.length >= 3) break
  }
  if (uniq.length) {
    return { query: joinQuery(uniq), parts: uniq, usedFallback: false, source: 'brief' }
  }
  const parts = [...FALLBACK_INDUSTRY_PARTS]
  return { query: joinQuery(parts), parts, usedFallback: true, source: 'fallback' }
}

function parseCount(value: unknown): number {
  if (value == null || value === '') return 0
  const text = String(value).replace(/,/g, '').trim()
  const matched = text.match(/^([0-9]+(?:\.[0-9]+)?)\s*(万|w|W|亿|千|k|K)?\+?$/)
  if (!matched) return 0
  const base = Number(matched[1])
  if (!Number.isFinite(base)) return 0
  const unit = matched[2]
  const multiplier = unit === '万' || unit === 'w' || unit === 'W'
    ? 10_000
    : unit === '亿'
      ? 100_000_000
      : unit === '千' || unit === 'k' || unit === 'K'
        ? 1_000
        : 1
  return base * multiplier
}

export function rankIndustrySampleHits(hits: KeywordSearchHit[] | undefined): IndustryHotHit[] {
  const list = Array.isArray(hits) ? hits : []
  return list
    .map((hit) => {
      const liked = parseCount(hit.likedCount)
      const comment = parseCount(hit.commentCount)
      const share = parseCount(hit.shareCount)
      const collected = parseCount(hit.collectedCount)
      return {
        rank: 0,
        title: hit.title,
        url: hit.url,
        awemeId: hit.awemeId,
        nickname: hit.nickname,
        likedCount: hit.likedCount,
        commentCount: hit.commentCount,
        shareCount: hit.shareCount,
        collectedCount: hit.collectedCount,
        engagementScore: liked + comment + share + collected,
        sourceKind: 'keyword_search' as const,
      }
    })
    .sort((a, b) => b.engagementScore - a.engagementScore)
    .slice(0, 10)
    .map((row, index) => ({ ...row, rank: index + 1 }))
}

function legacyIndustryHotboardPath(spaceId: string): string {
  if (!isSpaceId(spaceId)) throw new Error('非法空间')
  return join(spaceAssetRoot(spaceId), 'industry-hotboard.json')
}

export function industryHotboardPath(spaceId: string, platform: IndustryHotboardPlatform = 'xhs'): string {
  if (!isSpaceId(spaceId)) throw new Error('非法空间')
  return join(spaceAssetRoot(spaceId), `industry-hotboard-${platform}.json`)
}

function normalizeLoadedBoard(raw: any, spaceId: string): IndustryHotboardSnapshot | null {
  if (!raw || raw.version !== 1 || !Array.isArray(raw.hits)) return null
  const platform: IndustryHotboardPlatform | null = raw.platform === 'dy' || raw.platform === 'dy_index'
    ? 'dy'
    : raw.platform === 'xhs'
      ? 'xhs'
      : null
  if (!platform) return null
  return {
    version: 1,
    spaceId,
    query: String(raw.query || ''),
    parts: Array.isArray(raw.parts) ? raw.parts.map((item: unknown) => String(item || '')).filter(Boolean) : [],
    usedFallback: !!raw.usedFallback,
    source: raw.source === 'override' || raw.source === 'brief' ? raw.source : 'fallback',
    platform,
    collectedAt: Number(raw.collectedAt) || 0,
    officialHotSearch: false,
    sourceKind: 'keyword_search',
    sortNote: String(raw.sortNote || ''),
    hits: rankIndustrySampleHits(raw.hits),
    taskId: raw.taskId ? String(raw.taskId) : undefined,
  }
}

export function loadIndustryHotboard(
  spaceId: string,
  platform: IndustryHotboardPlatform = 'xhs',
): IndustryHotboardSnapshot | null {
  const candidates = [industryHotboardPath(spaceId, platform)]
  // Before per-platform caches existed, every platform overwrote this one file.
  // Read it only when its recorded platform matches the requested one.
  const legacy = legacyIndustryHotboardPath(spaceId)
  if (existsSync(legacy)) candidates.push(legacy)
  for (const path of candidates) {
    if (!existsSync(path)) continue
    try {
      const raw = JSON.parse(readFileSync(path, 'utf8'))
      const board = normalizeLoadedBoard(raw, spaceId)
      if (board && board.platform === platform) return board
    } catch { /* try the next candidate */ }
  }
  return null
}

export function saveIndustryHotboard(spaceId: string, board: IndustryHotboardSnapshot): void {
  const platform = isIndustryHotboardPlatform(board.platform) ? board.platform : 'xhs'
  const path = industryHotboardPath(spaceId, platform)
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, JSON.stringify({ ...board, platform }, null, 2), 'utf8')
}

export function industryHotboardCapability() {
  return {
    industryHotBoard: {
      wiredInPlugin: true,
      officialHotSearch: false,
      availableInMediaCrawlerCli: true,
      crawlerType: 'search',
      defaultPlatform: 'xhs',
      xhsSort: 'popularity_descending',
      source: 'keyword_search',
      maxNotesCap: 10,
      downloadsMedia: false,
      downloadsComments: false,
      note: INDUSTRY_HOTBOARD_DISCLAIMER,
    },
  }
}

function sortNoteFor(platform: IndustryHotboardPlatform): string {
  if (platform === 'xhs') return '小红书搜索默认按最热排序，榜单再按赞评藏转综合互动排序'
  return '抖音搜索按关键词匹配，榜单按赞评藏转综合互动排序'
}

export function checkStandaloneCrawlerAuth(
  pluginConfig: Partial<MediaCrawlerRuntimeConfig> | undefined,
  platform: McPlatform,
): { ready: boolean; source: 'cookie_file' | 'browser_data' | 'none'; label: string } {
  const plat = platform === 'dy' ? 'dy' : 'xhs'
  const resolved = resolveRuntimeConfig(pluginConfig)
  const mcRoot = resolved.config.mediaCrawlerRoot
  if (!mcRoot) {
    return { ready: false, source: 'none', label: '独立扫码登录（采集环境未就绪）' }
  }
  const filePath = join(mcRoot, plat === 'dy' ? '.douyin_cookies.txt' : '.xhs_cookies.txt')
  if (existsSync(filePath)) {
    try {
      const st = statSync(filePath)
      if (st.isFile() && st.size > 8 && st.size < 200_000) {
        return {
          ready: true,
          source: 'cookie_file',
          label: plat === 'dy' ? '独立采集登录（抖音已就绪）' : '独立采集登录（小红书已就绪）',
        }
      }
    } catch { /* ignore */ }
  }
  const profileDir = join(mcRoot, 'browser_data', `${plat}_user_data_dir`)
  if (existsSync(profileDir)) {
    try {
      if (readdirSync(profileDir).some((n) => !n.startsWith('.'))) {
        return { ready: true, source: 'browser_data', label: '独立采集登录（已保存浏览器会话）' }
      }
    } catch { /* ignore */ }
  }
  return {
    ready: false,
    source: 'none',
    label: '独立采集登录（尚未扫码）',
  }
}

export async function runIndustryHotboard(input: {
  spaceId: string
  spaceName?: string
  brief?: Partial<ClientBrief> | null
  keywords?: string
  platform?: IndustryHotboardPlatform
  maxNotes?: number
  browserMode?: MediaCrawlerBrowserMode
  cdpPort?: number
  cookieFile?: string
  headless?: boolean
  qrOutFile?: string
  pluginConfig?: Partial<MediaCrawlerRuntimeConfig>
  runner?: CliRunner
}): Promise<{
  success: boolean
  preview: IndustryHotboardPreview
  board: IndustryHotboardSnapshot | null
  task: McTask
  capability: ReturnType<typeof industryHotboardCapability>
}> {
  const spaceId = String(input.spaceId || '').trim()
  if (!isSpaceId(spaceId)) throw new Error('非法空间')
  const platform: IndustryHotboardPlatform = input.platform === 'dy' ? 'dy' : 'xhs'
  const preview = resolveIndustryHotboardQuery({
    spaceName: input.spaceName,
    brief: input.brief,
    override: input.keywords,
  })
  const result = await runPlatformKeywordSearch({
    spaceId,
    platform,
    keywords: preview.query,
    maxNotes: input.maxNotes ?? 10,
    browserMode: input.browserMode,
    cdpPort: input.cdpPort,
    cookieFile: input.cookieFile,
    headless: input.qrOutFile ? true : (input.cookieFile ? true : input.headless),
    qrOutFile: input.qrOutFile,
    pluginConfig: input.pluginConfig,
    runner: input.runner,
  })
  const capability = industryHotboardCapability()
  if (!result.success) {
    return { success: false, preview, board: loadIndustryHotboard(spaceId, platform), task: result.task, capability }
  }
  const hits = rankIndustrySampleHits(result.task.searchHits)
  const board: IndustryHotboardSnapshot = {
    version: 1,
    spaceId,
    query: preview.query,
    parts: preview.parts,
    usedFallback: preview.usedFallback,
    source: preview.source,
    platform,
    collectedAt: result.task.collectedAt || Date.now(),
    officialHotSearch: false,
    sourceKind: 'keyword_search',
    sortNote: sortNoteFor(platform),
    hits,
    taskId: result.task.id,
  }
  if (!result.task.searchSampleAnalysis) {
    result.task.searchSampleAnalysis = summarizeKeywordSearchSample(result.task.searchHits, {
      keywords: preview.query,
      collectedAt: board.collectedAt,
    })
  }
  saveIndustryHotboard(spaceId, board)
  return { success: true, preview, board, task: result.task, capability }
}
