import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { resolveDouyinHotStorageFile, runDouyinHotQuick, standaloneDouyinHotStatePath, type HotBoardKey, type HotTimeRange } from './douyin-hot.js'
export type { HotBoardKey, HotTimeRange }
import { checkDouyinIndexAuth, runDouyinIndex, standaloneDouyinIndexStatePath } from './douyin-index.js'
import { checkStandaloneCrawlerAuth, runIndustryHotboard } from './industry-hotboard.js'
import { resolveRuntimeConfig } from './mediacrawler-adapter.js'
import type { ClientBrief } from './spaces.js'

export type SearchPluginId = 'dy_hot' | 'dy_index' | 'dy' | 'xhs'

export type SearchPluginHealthStatus =
  | 'ready'
  | 'missing_cookie'
  | 'cookie_expired'
  | 'captcha_required'
  | 'env_missing'
  | 'error'

export interface SearchPluginStoreEntry {
  pluginId: SearchPluginId
  authorizedAt?: number
  lastCheckedAt?: number
  lastUsedAt?: number
  lastErrorCode?: SearchPluginHealthStatus | 'empty' | ''
  lastError?: string
  lastErrorAt?: number
  cookieSource?: 'storage_state' | 'cookie_file' | 'browser_data' | 'manual_cookie' | 'publish_douyin' | 'none'
  cookieCount?: number
  expiresAt?: number
}

interface SearchPluginStoreFile {
  version: 1
  updatedAt: number
  plugins: Partial<Record<SearchPluginId, SearchPluginStoreEntry>>
}

export interface SearchPluginStatusItem {
  pluginId: SearchPluginId
  name: string
  platformLabel: string
  status: SearchPluginHealthStatus
  ready: boolean
  statusLabel: string
  detail: string
  actionHint: string
  cookieSource: string
  cookieCount?: number
  authorizedAt?: number
  expiresAt?: number
  lastError?: string
  supportsManualCookie: boolean
}

export interface UnifiedPluginSearchTrace {
  pluginId: SearchPluginId | 'web'
  platform: string
  query: string
  status: 'ok' | 'missing_cookie' | 'cookie_expired' | 'captcha_required' | 'env_missing' | 'empty' | 'error'
  keywordCount: number
  videoCount: number
  note?: string
  actionHint?: string
}

export interface UnifiedPluginSearchResult {
  trace: UnifiedPluginSearchTrace
  keywords: string[]
  viralVideos: Array<{
    title: string
    platform: string
    metric?: string
    url?: string
    awemeId?: string
    author?: string
    diggCount?: number
    heat?: number
    publishDate?: string
    playUrl?: string
    boardLabels?: string[]
    playCount?: string
    fansCount?: string
    viralRatio?: string
    finishRate?: string
    followGain?: string
    matchedKeyword?: string
    matchedKeywords?: string[]
  }>
  hotBoards?: Partial<Record<HotBoardKey, UnifiedPluginSearchResult['viralVideos']>>
  timeRange?: HotTimeRange
  sourceTag?: string
}

const PLUGIN_META: Record<SearchPluginId, { name: string; platformLabel: string; domain: string; appName: string }> = {
  dy_hot: { name: '抖音热点宝', platformLabel: '抖音热点宝（douhot.douyin.com）', domain: '.douyin.com', appName: '抖音 App' },
  dy_index: { name: '抖音指数', platformLabel: '抖音指数（创作者中心）', domain: '.douyin.com', appName: '抖音 App' },
  dy: { name: '抖音行业榜', platformLabel: '抖音搜索插件', domain: '.douyin.com', appName: '抖音 App' },
  xhs: { name: '小红书行业榜', platformLabel: '小红书搜索插件', domain: '.xiaohongshu.com', appName: '小红书 App' },
}

export const ALL_SEARCH_PLUGIN_IDS: SearchPluginId[] = ['dy_hot', 'dy_index', 'dy']

export function searchPluginStorePath(): string {
  return join(homedir(), '.dsh', 'digital-human-studio', 'search-plugin-store.json')
}

const DY_HOT_CACHE_TTL_MS = 2 * 60 * 60 * 1000 // 2 小时关键词缓存
const DY_HOT_CACHE_MAX_ENTRIES = 160

interface DyHotKeywordCacheEntry {
  keyword: string
  timeRange: HotTimeRange
  cachedAt: number
  keywords: string[]
  viralVideos: UnifiedPluginSearchResult['viralVideos']
  hotBoards: Partial<Record<HotBoardKey, UnifiedPluginSearchResult['viralVideos']>>
}

const GENERIC_2CHAR_TOKENS = new Set([
  '开发', '系统', '平台', '服务', '公司', '管理', '方案', '设计', '软件', '工具',
  '教程', '方法', '技巧', '攻略', '指南', '推荐', '测评', '对比', '避坑', '干货',
  '经验', '分享', '运营', '推广', '营销', '引流', '获客', '变现', '创业', '赚钱',
  '老板', '行业', '市场', '客户', '流量', '视频', '直播', '带货', '怎么', '什么',
  '如何', '免费', '最新', '在线', '定制', '制作', '搭建', '价格', '费用', '排行',
  '榜单', '产品', '品牌', '项目', '内容', '账号', '爆款', '热门', '趋势', '揭秘',
  '解析', '教学', '实战', '案例', '日常', '生活', '记录', '好物', '神器', '必备',
])

function scoreKeywordMatch(blob: string, kw: string): number {
  const kwClean = kw.trim().replace(/\s+/g, '').toLowerCase()
  if (!kwClean || !blob) return 0
  if (blob.includes(kwClean)) return 10
  const subTokens = kw.trim().toLowerCase().split(/[\s,，、/+|·_-]+/).filter(t => t.length >= 2)
  let best = 0
  for (const tk of subTokens) {
    if (blob.includes(tk)) best = Math.max(best, tk.length >= 3 ? 8 : 5)
  }
  const cjkOnly = (kwClean.match(/[\u4e00-\u9fff]/g) || []).join('')
  if (cjkOnly.length === 4) {
    for (const half of [cjkOnly.slice(0, 2), cjkOnly.slice(2)]) {
      if (!GENERIC_2CHAR_TOKENS.has(half) && blob.includes(half)) best = Math.max(best, 5)
    }
  } else if (cjkOnly.length >= 5) {
    for (let i = 0; i <= cjkOnly.length - 3; i++) {
      if (blob.includes(cjkOnly.slice(i, i + 3))) best = Math.max(best, 6)
    }
    let hit2Specific = 0
    const seen2 = new Set<string>()
    for (let i = 0; i <= cjkOnly.length - 2; i++) {
      const g2 = cjkOnly.slice(i, i + 2)
      if (seen2.has(g2) || GENERIC_2CHAR_TOKENS.has(g2)) continue
      seen2.add(g2)
      if (blob.includes(g2)) hit2Specific += 1
    }
    if (hit2Specific >= 2) best = Math.max(best, 5)
  }
  return best
}

function matchVideoKeywords(title: string, author: string | undefined, kws: string[]): { matched: string[]; score: number } {
  const cleanKws = kws.map(k => String(k || '').trim()).filter(Boolean)
  if (!cleanKws.length) return { matched: [], score: 1 }
  const blob = `${title || ''} ${author || ''}`.replace(/\s+/g, '').toLowerCase()
  if (!blob) return { matched: [], score: 0 }
  const matched: string[] = []
  let maxScore = 0
  let totalScore = 0
  for (const kw of cleanKws) {
    const sc = scoreKeywordMatch(blob, kw)
    if (sc >= 3) {
      if (!matched.includes(kw)) matched.push(kw)
      maxScore = Math.max(maxScore, sc)
      totalScore += sc
    }
  }
  return { matched, score: maxScore > 0 ? maxScore * 10 + Math.min(totalScore, 30) : 0 }
}

interface DyHotKeywordCacheFile {
  version: 2
  updatedAt: number
  entries: Record<string, DyHotKeywordCacheEntry>
}

let dyHotCacheMem: DyHotKeywordCacheFile | null = null

function dyHotKeywordCachePath(): string {
  return join(homedir(), '.dsh', 'digital-human-studio', 'dy-hot-keyword-cache.json')
}

function dyHotCacheKey(timeRange: HotTimeRange, kw: string): string {
  return `${timeRange}::${kw.trim().toLowerCase()}`
}

function dyHotComboCacheKey(timeRange: HotTimeRange, kws: string[]): string {
  return `${timeRange}::combo::${kws.map(k => k.trim().toLowerCase()).sort().join('|')}`
}

function loadDyHotCache(): DyHotKeywordCacheFile {
  if (dyHotCacheMem) return dyHotCacheMem
  try {
    const p = dyHotKeywordCachePath()
    if (existsSync(p)) {
      const raw = JSON.parse(readFileSync(p, 'utf8'))
      if (raw && raw.version === 2 && raw.entries && typeof raw.entries === 'object') {
        dyHotCacheMem = raw as DyHotKeywordCacheFile
        return dyHotCacheMem
      }
    }
  } catch { /* ignore corrupt cache */ }
  dyHotCacheMem = { version: 2, updatedAt: Date.now(), entries: {} }
  return dyHotCacheMem
}

function saveDyHotCache(cache: DyHotKeywordCacheFile): void {
  const now = Date.now()
  const freshEntries: Array<[string, DyHotKeywordCacheEntry]> = []
  for (const [k, v] of Object.entries(cache.entries || {})) {
    if (v && typeof v.cachedAt === 'number' && now - v.cachedAt < DY_HOT_CACHE_TTL_MS) {
      freshEntries.push([k, v])
    }
  }
  freshEntries.sort((a, b) => b[1].cachedAt - a[1].cachedAt)
  cache.entries = Object.fromEntries(freshEntries.slice(0, DY_HOT_CACHE_MAX_ENTRIES))
  cache.updatedAt = now
  dyHotCacheMem = cache
  try {
    const p = dyHotKeywordCachePath()
    mkdirSync(dirname(p), { recursive: true })
    writeFileSync(p, JSON.stringify(cache), 'utf8')
  } catch { /* ignore disk write error */ }
}

function getFreshDyHotEntry(key: string): DyHotKeywordCacheEntry | null {
  const cache = loadDyHotCache()
  const entry = cache.entries[key]
  if (!entry || typeof entry.cachedAt !== 'number') return null
  if (Date.now() - entry.cachedAt >= DY_HOT_CACHE_TTL_MS) {
    delete cache.entries[key]
    return null
  }
  return entry
}

function mergeDyHotResults(parts: Array<Pick<DyHotKeywordCacheEntry, 'keywords' | 'viralVideos' | 'hotBoards'>>): {
  keywords: string[]
  viralVideos: UnifiedPluginSearchResult['viralVideos']
  hotBoards: Partial<Record<HotBoardKey, UnifiedPluginSearchResult['viralVideos']>>
} {
  const kwSet = new Set<string>()
  const seenTitle = new Map<string, UnifiedPluginSearchResult['viralVideos'][number]>()
  const viralVideos: UnifiedPluginSearchResult['viralVideos'] = []
  const boardKeys: HotBoardKey[] = ['total', 'low_fan', 'high_finish', 'high_follow', 'high_like']
  const hotBoards: Partial<Record<HotBoardKey, UnifiedPluginSearchResult['viralVideos']>> = {}

  for (const part of parts) {
    for (const w of part.keywords || []) {
      if (w && kwSet.size < 16) kwSet.add(w)
    }
    for (const v of part.viralVideos || []) {
      if (!v?.title) continue
      const prev = seenTitle.get(v.title)
      if (prev) {
        const mergedKws = Array.from(new Set([...(prev.matchedKeywords || []), ...(v.matchedKeywords || [])]))
        if (mergedKws.length) {
          prev.matchedKeywords = mergedKws
          prev.matchedKeyword = prev.matchedKeyword || mergedKws[0]
        }
        continue
      }
      const clone = { ...v, matchedKeywords: v.matchedKeywords ? [...v.matchedKeywords] : undefined }
      seenTitle.set(clone.title, clone)
      viralVideos.push(clone)
    }
  }

  for (const bKey of boardKeys) {
    const bSeen = new Map<string, UnifiedPluginSearchResult['viralVideos'][number]>()
    const cleaned: UnifiedPluginSearchResult['viralVideos'] = []
    for (const part of parts) {
      for (const v of part.hotBoards?.[bKey] || []) {
        if (!v?.title) continue
        const prev = bSeen.get(v.title)
        if (prev) {
          const mergedKws = Array.from(new Set([...(prev.matchedKeywords || []), ...(v.matchedKeywords || [])]))
          if (mergedKws.length) {
            prev.matchedKeywords = mergedKws
            prev.matchedKeyword = prev.matchedKeyword || mergedKws[0]
          }
          continue
        }
        const clone = { ...v, matchedKeywords: v.matchedKeywords ? [...v.matchedKeywords] : undefined }
        bSeen.set(clone.title, clone)
        cleaned.push(clone)
        if (cleaned.length >= 25) break
      }
      if (cleaned.length >= 25) break
    }
    if (cleaned.length > 0) hotBoards[bKey] = cleaned
  }

  return {
    keywords: Array.from(kwSet).slice(0, 12),
    viralVideos: viralVideos.slice(0, 30),
    hotBoards,
  }
}

function loadStore(): SearchPluginStoreFile {
  try {
    const p = searchPluginStorePath()
    if (!existsSync(p)) return { version: 1, updatedAt: Date.now(), plugins: {} }
    const raw = JSON.parse(readFileSync(p, 'utf8'))
    if (raw && raw.version === 1 && raw.plugins && typeof raw.plugins === 'object') {
      return raw as SearchPluginStoreFile
    }
  } catch { /* ignore corrupt store */ }
  return { version: 1, updatedAt: Date.now(), plugins: {} }
}

function saveStore(store: SearchPluginStoreFile): void {
  const p = searchPluginStorePath()
  mkdirSync(dirname(p), { recursive: true })
  store.updatedAt = Date.now()
  writeFileSync(p, JSON.stringify(store, null, 2), 'utf8')
}

function patchStoreEntry(pluginId: SearchPluginId, patch: Partial<SearchPluginStoreEntry>): SearchPluginStoreEntry {
  const store = loadStore()
  const prev = store.plugins[pluginId] || { pluginId }
  const next: SearchPluginStoreEntry = { ...prev, ...patch, pluginId, lastCheckedAt: Date.now() }
  store.plugins[pluginId] = next
  saveStore(store)
  return next
}

const CAPTCHA_RE = /验证码|captcha|滑块|slider|verify_check|安全验证|人机验证|risk_control|风控|访问太频繁|too many requests|rate.?limit/i
const LOGIN_EXPIRED_RE = /login_required|needs_login|未登录|请登录|登录态|cookie.*过期|expired|失效|401|扫码|qrcode|登录未完成|仍未登录/i
const ENV_MISSING_RE = /no_python|missing_runner|未找到内置|采集环境未就绪|Playwright/i
const RUNTIME_CRASH_RE = /ImportError|ModuleNotFoundError|AttributeError|SyntaxError|Traceback \(most recent call last\)/i

export function classifySearchPluginError(
  rawCode: string | undefined,
  rawError: string | undefined,
  hadExistingCookie: boolean,
): { status: SearchPluginHealthStatus; note: string; actionHint: string } {
  const blob = `${rawCode || ''} ${rawError || ''}`.trim()
  if (RUNTIME_CRASH_RE.test(blob)) {
    return {
      status: 'error',
      note: '采集插件运行异常（Python 模块导入失败）',
      actionHint: '插件脚本执行异常，非账号 Cookie 过期，请重试或查看诊断日志',
    }
  }
  if (CAPTCHA_RE.test(blob)) {
    return {
      status: 'captcha_required',
      note: '触发平台验证码或风控拦截',
      actionHint: '点击「过验证码/重新授权」，在弹出窗口完成滑块验证后自动恢复',
    }
  }
  if (ENV_MISSING_RE.test(blob)) {
    return {
      status: 'env_missing',
      note: '本地采集运行环境未就绪',
      actionHint: '请先在环境设置中初始化内置浏览器运行时',
    }
  }
  if (LOGIN_EXPIRED_RE.test(blob)) {
    if (hadExistingCookie) {
      return {
        status: 'cookie_expired',
        note: '账号 Cookie 已过期或登录态失效',
        actionHint: '点击「重新授权」扫码刷新 Cookie，或粘贴新 Cookie 存入库',
      }
    }
    return {
      status: 'missing_cookie',
      note: '尚未授权账号 Cookie',
      actionHint: '点击「扫码授权并入库」或「填 Cookie」完成授权',
    }
  }
  return {
    status: 'error',
    note: rawError ? rawError.slice(0, 80) : '插件请求异常或超时',
    actionHint: '可稍后点击「重新搜索」，若持续失败请重新授权账号',
  }
}

function inspectDouyinIndexStateFile(filePath: string): {
  exists: boolean
  valid: boolean
  expired: boolean
  cookieCount: number
  expiresAt?: number
  mtimeMs: number
} {
  if (!existsSync(filePath)) return { exists: false, valid: false, expired: false, cookieCount: 0, mtimeMs: 0 }
  try {
    const st = statSync(filePath)
    if (!st.isFile() || st.size <= 32) {
      return { exists: true, valid: false, expired: false, cookieCount: 0, mtimeMs: st.mtimeMs }
    }
    const raw = JSON.parse(readFileSync(filePath, 'utf8')) as {
      cookies?: Array<{ name?: string; value?: string; expires?: number }>
    }
    const cookies = Array.isArray(raw?.cookies) ? raw.cookies : []
    if (!cookies.length) {
      return { exists: true, valid: false, expired: false, cookieCount: 0, mtimeMs: st.mtimeMs }
    }
    const nowSec = Date.now() / 1000
    const timed = cookies.filter(c => typeof c?.expires === 'number' && c.expires > 0)
    const critical = timed.filter(c => /sessionid|sid_guard|passport_csrf|uid_tt/i.test(String(c.name || '')))
    const checkSet = critical.length > 0 ? critical : timed
    const allExpired = checkSet.length > 0 && checkSet.every(c => (c.expires || 0) < nowSec)
    const futureTimes = checkSet.map(c => c.expires || 0).filter(t => t > nowSec)
    const expiresAt = futureTimes.length ? Math.min(...futureTimes) * 1000 : undefined
    return {
      exists: true,
      valid: !allExpired,
      expired: allExpired,
      cookieCount: cookies.length,
      expiresAt,
      mtimeMs: st.mtimeMs,
    }
  } catch {
    return { exists: true, valid: false, expired: true, cookieCount: 0, mtimeMs: 0 }
  }
}

function crawlerCookieFilePath(pluginId: 'dy' | 'xhs'): { mcRoot: string; cookiePath: string; profileDir: string } {
  const resolved = resolveRuntimeConfig(undefined)
  const mcRoot = resolved.config.mediaCrawlerRoot || ''
  return {
    mcRoot,
    cookiePath: mcRoot ? join(mcRoot, pluginId === 'dy' ? '.douyin_cookies.txt' : '.xhs_cookies.txt') : '',
    profileDir: mcRoot ? join(mcRoot, 'browser_data', `${pluginId}_user_data_dir`) : '',
  }
}

/** Find newest valid Douyin Playwright storage.json from publish-studio accounts (reusable by dy_index & dy). */
function findPublishDouyinStorageFile(spaceId?: string): string {
  const spacesRoot = join(homedir(), '.dsh', 'publish-studio', 'spaces')
  if (!existsSync(spacesRoot)) return ''
  const spaceDirs: string[] = []
  if (spaceId && existsSync(join(spacesRoot, spaceId, 'account-files'))) {
    spaceDirs.push(join(spacesRoot, spaceId, 'account-files'))
  }
  try {
    for (const d of readdirSync(spacesRoot)) {
      const af = join(spacesRoot, d, 'account-files')
      if (!spaceDirs.includes(af) && existsSync(af)) spaceDirs.push(af)
    }
  } catch { /* ignore */ }
  let bestPath = ''
  let bestMtime = 0
  for (const dir of spaceDirs) {
    try {
      for (const name of readdirSync(dir)) {
        if (!name.endsWith('.storage.json')) continue
        const full = join(dir, name)
        const st = statSync(full)
        if (!st.isFile() || st.size < 64) continue
        const raw = JSON.parse(readFileSync(full, 'utf8')) as { cookies?: Array<{ domain?: string; name?: string }> }
        const cookies = Array.isArray(raw?.cookies) ? raw.cookies : []
        const hasDouyin = cookies.some(c => /douyin\.com/i.test(String(c?.domain || '')))
        if (!hasDouyin) continue
        const info = inspectDouyinIndexStateFile(full)
        if (info.valid && st.mtimeMs > bestMtime) {
          bestMtime = st.mtimeMs
          bestPath = full
        }
      }
    } catch { /* ignore */ }
  }
  return bestPath
}

export function inspectSearchPlugin(pluginId: SearchPluginId): SearchPluginStatusItem {
  const meta = PLUGIN_META[pluginId]
  const store = loadStore()
  const entry = store.plugins[pluginId]

  if (pluginId === 'dy_hot' || pluginId === 'dy_index') {
    const auth = checkDouyinIndexAuth()
    const publishDouyin = pluginId === 'dy_index' ? findPublishDouyinStorageFile() : ''
    const statePath = pluginId === 'dy_hot'
      ? resolveDouyinHotStorageFile()
      : (existsSync(auth.statePath) ? auth.statePath : publishDouyin)
    if (!auth.pythonReady) {
      return {
        pluginId,
        name: meta.name,
        platformLabel: meta.platformLabel,
        status: 'env_missing',
        ready: false,
        statusLabel: '环境未就绪',
        detail: '未检测到内置 Playwright 运行时',
        actionHint: '请先在环境设置中初始化内置浏览器运行时',
        cookieSource: 'none',
        supportsManualCookie: true,
      }
    }
    const inspected = inspectDouyinIndexStateFile(statePath)
    if (!inspected.exists || (!inspected.valid && !inspected.expired)) {
      return {
        pluginId,
        name: meta.name,
        platformLabel: meta.platformLabel,
        status: 'missing_cookie',
        ready: false,
        statusLabel: '缺少账号 Cookie',
        detail: pluginId === 'dy_hot'
          ? '尚未扫码授权抖音热点宝，无法抓取24小时热点话题榜与飙升词'
          : '尚未扫码授权抖音创作者中心，无法读取抖音指数',
        actionHint: '点击「扫码授权并入库」或「填 Cookie」，授权后下次直接调用',
        cookieSource: 'none',
        supportsManualCookie: true,
      }
    }
    if (inspected.expired) {
      return {
        pluginId,
        name: meta.name,
        platformLabel: meta.platformLabel,
        status: 'cookie_expired',
        ready: false,
        statusLabel: 'Cookie 已过期',
        detail: `已存 ${inspected.cookieCount} 条 Cookie 但核心登录态已过期`,
        actionHint: '点击「重新授权」刷新登录态，或粘贴新 Cookie 存入库',
        cookieSource: 'storage_state',
        cookieCount: inspected.cookieCount,
        authorizedAt: entry?.authorizedAt || inspected.mtimeMs,
        supportsManualCookie: true,
      }
    }
    // Check if a recent runtime error (newer than file mtime) flagged captcha or expired
    if (
      entry?.lastErrorCode &&
      (entry.lastErrorCode === 'cookie_expired' || entry.lastErrorCode === 'captcha_required') &&
      (entry.lastErrorAt || 0) > inspected.mtimeMs
    ) {
      const isCap = entry.lastErrorCode === 'captcha_required'
      return {
        pluginId,
        name: meta.name,
        platformLabel: meta.platformLabel,
        status: entry.lastErrorCode,
        ready: false,
        statusLabel: isCap ? '触发验证码风控' : 'Cookie 已过期',
        detail: entry.lastError || (isCap ? '上次搜索触发平台验证码' : '上次搜索提示登录态失效'),
        actionHint: isCap ? '点击「过验证码/重新授权」在弹窗完成验证' : '点击「重新授权」刷新登录态',
        cookieSource: 'storage_state',
        cookieCount: inspected.cookieCount,
        authorizedAt: entry.authorizedAt || inspected.mtimeMs,
        expiresAt: inspected.expiresAt,
        lastError: entry.lastError,
        supportsManualCookie: true,
      }
    }
    return {
      pluginId,
      name: meta.name,
      platformLabel: meta.platformLabel,
      status: 'ready',
      ready: true,
      statusLabel: '已授权入库',
      detail: `已保存 ${inspected.cookieCount} 条 Cookie，可直接实时检索`,
      actionHint: '可直接调用；若异常可点「刷新授权」',
      cookieSource: 'storage_state',
      cookieCount: inspected.cookieCount,
      authorizedAt: entry?.authorizedAt || inspected.mtimeMs,
      expiresAt: inspected.expiresAt,
      supportsManualCookie: true,
    }
  }

  // dy / xhs (MediaCrawler standalone)
  const paths = crawlerCookieFilePath(pluginId)
  const crawlerAuth = checkStandaloneCrawlerAuth(undefined, pluginId)
  if (!paths.mcRoot) {
    return {
      pluginId,
      name: meta.name,
      platformLabel: meta.platformLabel,
      status: 'env_missing',
      ready: false,
      statusLabel: '环境未就绪',
      detail: '采集插件目录未初始化',
      actionHint: '请先在环境设置中初始化采集插件',
      cookieSource: 'none',
      supportsManualCookie: false,
    }
  }

  let latestAuthMtime = 0
  let cookieCount: number | undefined
  if (paths.cookiePath && existsSync(paths.cookiePath)) {
    try {
      const st = statSync(paths.cookiePath)
      if (st.isFile() && st.size > 8) {
        latestAuthMtime = Math.max(latestAuthMtime, st.mtimeMs)
        const rawCookie = readFileSync(paths.cookiePath, 'utf8').trim()
        cookieCount = rawCookie.split(';').map(s => s.trim()).filter(Boolean).length
      }
    } catch { /* ignore */ }
  }
  if (paths.profileDir && existsSync(paths.profileDir)) {
    try {
      if (readdirSync(paths.profileDir).some(n => !n.startsWith('.'))) {
        latestAuthMtime = Math.max(latestAuthMtime, statSync(paths.profileDir).mtimeMs)
      }
    } catch { /* ignore */ }
  }
  const publishDouyin = pluginId === 'dy' ? findPublishDouyinStorageFile() : ''
  if (publishDouyin) {
    try { latestAuthMtime = Math.max(latestAuthMtime, statSync(publishDouyin).mtimeMs) } catch { /* ignore */ }
  }
  if (entry?.authorizedAt) {
    latestAuthMtime = Math.max(latestAuthMtime, entry.authorizedAt)
  }

  if (!crawlerAuth.ready && !publishDouyin) {
    return {
      pluginId,
      name: meta.name,
      platformLabel: meta.platformLabel,
      status: 'missing_cookie',
      ready: false,
      statusLabel: '缺少账号 Cookie',
      detail: pluginId === 'dy'
        ? '请先在「平台账号」授权抖音账号，将自动复用其 Cookie'
        : `尚未授权${meta.name}登录态，无法实时抓取该平台热点`,
      actionHint: pluginId === 'dy' ? '前往「平台账号」绑定并登录抖音账号即可自动复用' : '点击「扫码授权并入库」或「填 Cookie」',
      cookieSource: 'none',
      supportsManualCookie: true,
    }
  }

  const activeSource = publishDouyin ? 'publish_douyin' : crawlerAuth.source
  const errorMatchesCurrentSource = !publishDouyin || entry?.cookieSource === 'publish_douyin'
  if (
    errorMatchesCurrentSource &&
    entry?.lastErrorCode &&
    (entry.lastErrorCode === 'cookie_expired' || entry.lastErrorCode === 'captcha_required') &&
    (entry.lastErrorAt || 0) > latestAuthMtime
  ) {
    const isCap = entry.lastErrorCode === 'captcha_required'
    return {
      pluginId,
      name: meta.name,
      platformLabel: meta.platformLabel,
      status: entry.lastErrorCode,
      ready: false,
      statusLabel: isCap ? '触发验证码风控' : 'Cookie 已过期',
      detail: entry.lastError || (isCap ? '上次搜索触发滑块验证码或风控' : '上次搜索提示登录态已过期'),
      actionHint: publishDouyin ? '请前往「平台账号」重新登录抖音账号' : (isCap ? '点击「过验证码/重新授权」在弹窗完成验证' : '点击「重新授权」刷新登录态'),
      cookieSource: activeSource,
      cookieCount,
      authorizedAt: latestAuthMtime || undefined,
      lastError: entry.lastError,
      supportsManualCookie: true,
    }
  }

  return {
    pluginId,
    name: meta.name,
    platformLabel: meta.platformLabel,
    status: 'ready',
    ready: true,
    statusLabel: publishDouyin ? '复用抖音账号' : '已授权入库',
    detail: publishDouyin
      ? '已自动复用「平台账号」里已授权的抖音 Cookie，可直接实时检索'
      : (crawlerAuth.source === 'cookie_file'
          ? `已入库 Cookie（${cookieCount || 1} 项），可直接实时检索`
          : '已入库浏览器登录会话，可直接实时检索'),
    actionHint: '可直接调用；若失效请到「平台账号」重新登录抖音',
    cookieSource: activeSource,
    cookieCount,
    authorizedAt: latestAuthMtime || undefined,
    supportsManualCookie: true,
  }
}

export function getAllSearchPluginStatuses(): SearchPluginStatusItem[] {
  return ALL_SEARCH_PLUGIN_IDS.map(id => inspectSearchPlugin(id))
}

function parseRawCookieHeader(cookieText: string, domain: string): Array<{
  name: string
  value: string
  domain: string
  path: string
  expires: number
  httpOnly: boolean
  secure: boolean
  sameSite: 'Lax'
}> {
  const clean = cookieText.replace(/^cookie:\s*/i, '').replace(/[\r\n]+/g, ' ').trim()
  const pairs = clean.split(';').map(s => s.trim()).filter(Boolean)
  const expires = Math.floor(Date.now() / 1000) + 30 * 24 * 3600
  const result: Array<{
    name: string
    value: string
    domain: string
    path: string
    expires: number
    httpOnly: boolean
    secure: boolean
    sameSite: 'Lax'
  }> = []
  for (const pair of pairs) {
    const eq = pair.indexOf('=')
    if (eq <= 0) continue
    const name = pair.slice(0, eq).trim()
    const value = pair.slice(eq + 1).trim()
    if (!name || !value) continue
    result.push({
      name,
      value,
      domain,
      path: '/',
      expires,
      httpOnly: false,
      secure: true,
      sameSite: 'Lax',
    })
  }
  return result
}

export function saveSearchPluginCookie(pluginId: SearchPluginId, rawCookieInput: string): {
  success: boolean
  error?: string
  plugin: SearchPluginStatusItem
  plugins: SearchPluginStatusItem[]
} {
  const text = String(rawCookieInput || '').trim()
  if (text.length < 10) {
    return {
      success: false,
      error: 'Cookie 内容过短，请粘贴完整的浏览器 Cookie 字符串',
      plugin: inspectSearchPlugin(pluginId),
      plugins: getAllSearchPluginStatuses(),
    }
  }

  if (pluginId === 'dy_hot' || pluginId === 'dy_index') {
    const statePath = pluginId === 'dy_hot' ? standaloneDouyinHotStatePath() : standaloneDouyinIndexStatePath()
    mkdirSync(dirname(statePath), { recursive: true })
    let stateObj: any = null
    if (text.startsWith('{')) {
      try {
        const parsed = JSON.parse(text)
        if (Array.isArray(parsed?.cookies) && parsed.cookies.length > 0) {
          stateObj = parsed
        }
      } catch { /* fall through to header parser */ }
    }
    if (!stateObj) {
      const cookies = parseRawCookieHeader(text, '.douyin.com')
      if (!cookies.length) {
        return {
          success: false,
          error: '未能解析出有效 Cookie 键值对，请复制类似 key1=val1; key2=val2 的格式',
          plugin: inspectSearchPlugin(pluginId),
          plugins: getAllSearchPluginStatuses(),
        }
      }
      stateObj = { cookies, origins: [] }
    }
    writeFileSync(statePath, JSON.stringify(stateObj, null, 2), 'utf8')
    patchStoreEntry(pluginId, {
      authorizedAt: Date.now(),
      lastErrorCode: '',
      lastError: '',
      cookieSource: 'manual_cookie',
      cookieCount: stateObj.cookies.length,
    })
  } else {
    const paths = crawlerCookieFilePath(pluginId)
    if (!paths.mcRoot || !paths.cookiePath) {
      return {
        success: false,
        error: '采集插件运行目录未初始化，无法写入 Cookie 文件',
        plugin: inspectSearchPlugin(pluginId),
        plugins: getAllSearchPluginStatuses(),
      }
    }
    const cleaned = text.replace(/^cookie:\s*/i, '').replace(/[\r\n]+/g, ' ').trim()
    const pairs = cleaned.split(';').map(s => s.trim()).filter(s => s.includes('='))
    if (!pairs.length) {
      return {
        success: false,
        error: '未能解析出有效 Cookie 键值对，请复制类似 key1=val1; key2=val2 的格式',
        plugin: inspectSearchPlugin(pluginId),
        plugins: getAllSearchPluginStatuses(),
      }
    }
    mkdirSync(dirname(paths.cookiePath), { recursive: true })
    writeFileSync(paths.cookiePath, pairs.join('; '), 'utf8')
    patchStoreEntry(pluginId, {
      authorizedAt: Date.now(),
      lastErrorCode: '',
      lastError: '',
      cookieSource: 'manual_cookie',
      cookieCount: pairs.length,
    })
  }

  const plugin = inspectSearchPlugin(pluginId)
  return { success: true, plugin, plugins: getAllSearchPluginStatuses() }
}

export async function authorizeSearchPlugin(input: {
  pluginId: SearchPluginId
  spaceId: string
  spaceName?: string
  brief?: Partial<ClientBrief> | null
  keyword?: string
  mode?: 'browser' | 'cookie'
  cookieText?: string
}): Promise<{
  success: boolean
  error?: string
  plugin: SearchPluginStatusItem
  plugins: SearchPluginStatusItem[]
}> {
  const { pluginId, spaceId, spaceName, brief, keyword } = input
  if (input.mode === 'cookie') {
    return saveSearchPluginCookie(pluginId, input.cookieText || '')
  }

  const kw = String(keyword || '').trim() || '短视频'
  try {
    if (pluginId === 'dy_hot') {
      const r = await runDouyinHotQuick({
        keywords: [kw],
        headless: false,
        timeoutSec: 45,
      })
      if (r.success) {
        patchStoreEntry(pluginId, {
          authorizedAt: Date.now(),
          lastUsedAt: Date.now(),
          lastErrorCode: '',
          lastError: '',
          cookieSource: 'storage_state',
        })
        return { success: true, plugin: inspectSearchPlugin(pluginId), plugins: getAllSearchPluginStatuses() }
      }
      const cls = classifySearchPluginError(r.code, r.error, Boolean(resolveDouyinHotStorageFile()))
      patchStoreEntry(pluginId, {
        lastErrorCode: cls.status,
        lastError: cls.note,
        lastErrorAt: Date.now(),
      })
      return {
        success: false,
        error: `${cls.note}（${cls.actionHint}）`,
        plugin: inspectSearchPlugin(pluginId),
        plugins: getAllSearchPluginStatuses(),
      }
    }

    if (pluginId === 'dy_index') {
      const r = await runDouyinIndex({
        spaceId,
        spaceName,
        brief,
        keyword: kw,
        headless: false,
      })
      if (r.success) {
        patchStoreEntry(pluginId, {
          authorizedAt: Date.now(),
          lastUsedAt: Date.now(),
          lastErrorCode: '',
          lastError: '',
          cookieSource: 'storage_state',
        })
        return { success: true, plugin: inspectSearchPlugin(pluginId), plugins: getAllSearchPluginStatuses() }
      }
      const cls = classifySearchPluginError(r.code, r.error, existsSync(standaloneDouyinIndexStatePath()))
      patchStoreEntry(pluginId, {
        lastErrorCode: cls.status,
        lastError: cls.note,
        lastErrorAt: Date.now(),
      })
      return {
        success: false,
        error: `${cls.note}（${cls.actionHint}）`,
        plugin: inspectSearchPlugin(pluginId),
        plugins: getAllSearchPluginStatuses(),
      }
    }

    // dy or xhs
    const r = await runIndustryHotboard({
      spaceId,
      spaceName,
      brief,
      keywords: kw,
      platform: pluginId,
      maxNotes: 3,
      headless: false,
    })
    const authAfter = checkStandaloneCrawlerAuth(undefined, pluginId)
    if (r.success) {
      patchStoreEntry(pluginId, {
        authorizedAt: Date.now(),
        lastUsedAt: Date.now(),
        lastErrorCode: '',
        lastError: '',
        cookieSource: authAfter.source === 'none' ? 'browser_data' : authAfter.source,
      })
      return { success: true, plugin: inspectSearchPlugin(pluginId), plugins: getAllSearchPluginStatuses() }
    }
    const rawErr = [r.task?.detail, r.task?.error].filter(Boolean).join(' ') || '授权未完成'
    const cls = classifySearchPluginError(r.task?.code, rawErr, authAfter.ready)
    patchStoreEntry(pluginId, {
      lastErrorCode: cls.status,
      lastError: cls.note,
      lastErrorAt: Date.now(),
    })
    return {
      success: false,
      error: `${cls.note}（${cls.actionHint}）`,
      plugin: inspectSearchPlugin(pluginId),
      plugins: getAllSearchPluginStatuses(),
    }
  } catch (err: any) {
    const cls = classifySearchPluginError(undefined, err?.message, false)
    patchStoreEntry(pluginId, {
      lastErrorCode: cls.status,
      lastError: cls.note,
      lastErrorAt: Date.now(),
    })
    return {
      success: false,
      error: err?.message || cls.note,
      plugin: inspectSearchPlugin(pluginId),
      plugins: getAllSearchPluginStatuses(),
    }
  }
}

export interface SearchPluginQrSessionSnapshot {
  sessionId: string
  pluginId: SearchPluginId
  name: string
  platformLabel: string
  appName: string
  status: 'starting' | 'waiting_scan' | 'succeeded' | 'failed' | 'cancelled'
  qrDataUrl?: string
  qrUpdatedAt?: number
  message: string
  error?: string
  plugins?: SearchPluginStatusItem[]
}

interface InternalQrSession extends SearchPluginQrSessionSnapshot {
  qrFile: string
  createdAt: number
}

const qrSessions = new Map<string, InternalQrSession>()

function cleanupQrFile(qrFile: string): void {
  try {
    if (qrFile && existsSync(qrFile)) unlinkSync(qrFile)
  } catch { /* ignore */ }
}

function toQrSnapshot(s: InternalQrSession): SearchPluginQrSessionSnapshot {
  return {
    sessionId: s.sessionId,
    pluginId: s.pluginId,
    name: s.name,
    platformLabel: s.platformLabel,
    appName: s.appName,
    status: s.status,
    qrDataUrl: s.qrDataUrl,
    qrUpdatedAt: s.qrUpdatedAt,
    message: s.message,
    error: s.error,
    plugins: s.plugins,
  }
}

function pruneOldQrSessions(): void {
  const cutoff = Date.now() - 15 * 60 * 1000
  for (const [id, sess] of qrSessions.entries()) {
    if (sess.createdAt < cutoff) {
      cleanupQrFile(sess.qrFile)
      qrSessions.delete(id)
    }
  }
}

export function startSearchPluginQrSession(input: {
  pluginId: SearchPluginId
  spaceId: string
  spaceName?: string
  brief?: Partial<ClientBrief> | null
  keyword?: string
}): SearchPluginQrSessionSnapshot {
  pruneOldQrSessions()
  const { pluginId, spaceId, spaceName, brief, keyword } = input
  const meta = PLUGIN_META[pluginId]
  const sessionId = `qr_${Date.now().toString(36)}_${randomUUID().slice(0, 8)}`
  const qrDir = join(tmpdir(), 'dh-qr-sessions')
  mkdirSync(qrDir, { recursive: true })
  const qrFile = join(qrDir, `${sessionId}.json`)
  const kw = String(keyword || '').trim() || '短视频'

  const sess: InternalQrSession = {
    sessionId,
    pluginId,
    name: meta.name,
    platformLabel: meta.platformLabel,
    appName: meta.appName,
    status: 'starting',
    message: `正在获取「${meta.platformLabel}」登录二维码，请稍候…`,
    qrFile,
    createdAt: Date.now(),
  }
  qrSessions.set(sessionId, sess)

  const runTask = async () => {
    try {
      if (pluginId === 'dy_hot') {
        const r = await runDouyinHotQuick({
          keywords: [kw],
          headless: true,
          qrOutFile: qrFile,
          timeoutSec: 300,
        })
        if (sess.status === 'cancelled') return
        if (r.success) {
          patchStoreEntry(pluginId, {
            authorizedAt: Date.now(),
            lastUsedAt: Date.now(),
            lastErrorCode: '',
            lastError: '',
            cookieSource: 'storage_state',
          })
          sess.status = 'succeeded'
          sess.message = `「${meta.platformLabel}」扫码登录成功，凭据已自动入库！`
          sess.plugins = getAllSearchPluginStatuses()
          return
        }
        const cls = classifySearchPluginError(r.code, r.error, Boolean(resolveDouyinHotStorageFile()))
        patchStoreEntry(pluginId, {
          lastErrorCode: cls.status,
          lastError: cls.note,
          lastErrorAt: Date.now(),
        })
        sess.status = 'failed'
        sess.error = `${cls.note}（${cls.actionHint}）`
        sess.message = sess.error
        sess.plugins = getAllSearchPluginStatuses()
        return
      }

      if (pluginId === 'dy_index') {
        const r = await runDouyinIndex({
          spaceId,
          spaceName,
          brief,
          keyword: kw,
          headless: true,
          qrOutFile: qrFile,
        })
        if (sess.status === 'cancelled') return
        if (r.success) {
          patchStoreEntry(pluginId, {
            authorizedAt: Date.now(),
            lastUsedAt: Date.now(),
            lastErrorCode: '',
            lastError: '',
            cookieSource: 'storage_state',
          })
          sess.status = 'succeeded'
          sess.message = `「${meta.platformLabel}」扫码登录成功，凭据已自动入库！`
          sess.plugins = getAllSearchPluginStatuses()
          return
        }
        const cls = classifySearchPluginError(r.code, r.error, existsSync(standaloneDouyinIndexStatePath()))
        patchStoreEntry(pluginId, {
          lastErrorCode: cls.status,
          lastError: cls.note,
          lastErrorAt: Date.now(),
        })
        sess.status = 'failed'
        sess.error = `${cls.note}（${cls.actionHint}）`
        sess.message = sess.error
        sess.plugins = getAllSearchPluginStatuses()
        return
      }

      // dy or xhs
      const r = await runIndustryHotboard({
        spaceId,
        spaceName,
        brief,
        keywords: kw,
        platform: pluginId,
        maxNotes: 1,
        headless: true,
        qrOutFile: qrFile,
      })
      if (sess.status === 'cancelled') return
      const authAfter = checkStandaloneCrawlerAuth(undefined, pluginId)
      if (r.success) {
        patchStoreEntry(pluginId, {
          authorizedAt: Date.now(),
          lastUsedAt: Date.now(),
          lastErrorCode: '',
          lastError: '',
          cookieSource: authAfter.source === 'none' ? 'browser_data' : authAfter.source,
        })
        sess.status = 'succeeded'
        sess.message = `「${meta.platformLabel}」扫码登录成功，凭据已自动入库！`
        sess.plugins = getAllSearchPluginStatuses()
        return
      }
      const rawErr = [r.task?.detail, r.task?.error].filter(Boolean).join(' ') || '扫码授权未完成'
      const cls = classifySearchPluginError(r.task?.code, rawErr, authAfter.ready)
      patchStoreEntry(pluginId, {
        lastErrorCode: cls.status,
        lastError: cls.note,
        lastErrorAt: Date.now(),
      })
      sess.status = 'failed'
      sess.error = `${cls.note}（${cls.actionHint}）`
      sess.message = sess.error
      sess.plugins = getAllSearchPluginStatuses()
    } catch (err: any) {
      if (sess.status === 'cancelled') return
      const cls = classifySearchPluginError(undefined, err?.message, false)
      patchStoreEntry(pluginId, {
        lastErrorCode: cls.status,
        lastError: cls.note,
        lastErrorAt: Date.now(),
      })
      sess.status = 'failed'
      sess.error = err?.message || cls.note
      sess.message = sess.error || cls.note
      sess.plugins = getAllSearchPluginStatuses()
    } finally {
      cleanupQrFile(qrFile)
    }
  }

  void runTask()
  return toQrSnapshot(sess)
}

export function getSearchPluginQrSession(sessionId: string): SearchPluginQrSessionSnapshot | null {
  const sess = qrSessions.get(sessionId)
  if (!sess) return null
  if (sess.status === 'starting' || sess.status === 'waiting_scan') {
    try {
      if (existsSync(sess.qrFile)) {
        const raw = JSON.parse(readFileSync(sess.qrFile, 'utf8')) as { dataUrl?: string; updatedAt?: number }
        if (raw && typeof raw.dataUrl === 'string' && raw.dataUrl.startsWith('data:image/')) {
          sess.qrDataUrl = raw.dataUrl
          sess.qrUpdatedAt = typeof raw.updatedAt === 'number' ? raw.updatedAt : Date.now()
          sess.status = 'waiting_scan'
          sess.message = `请打开「${sess.appName}」扫描下方二维码，登录「${sess.platformLabel}」`
        }
      }
    } catch { /* ignore partial read */ }
  }
  return toQrSnapshot(sess)
}

export function cancelSearchPluginQrSession(sessionId: string): SearchPluginQrSessionSnapshot | null {
  const sess = qrSessions.get(sessionId)
  if (!sess) return null
  sess.status = 'cancelled'
  sess.message = '已取消扫码授权'
  cleanupQrFile(sess.qrFile)
  return toQrSnapshot(sess)
}

function withPluginTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label}超时（>${Math.round(ms / 1000)}s）`)), ms)
    promise.then(
      v => { clearTimeout(timer); resolve(v) },
      e => { clearTimeout(timer); reject(e) },
    )
  })
}

export async function executeSearchPlugin(input: {
  pluginId: SearchPluginId
  spaceId: string
  spaceName?: string
  brief?: Partial<ClientBrief> | null
  query: string
  queries?: string[]
  timeRange?: HotTimeRange
  forceRefresh?: boolean
}): Promise<UnifiedPluginSearchResult> {
  const { pluginId, spaceId, spaceName, brief, query, queries } = input
  const meta = PLUGIN_META[pluginId]
  const preStatus = inspectSearchPlugin(pluginId)

  if (!preStatus.ready) {
    return {
      keywords: [],
      viralVideos: [],
      trace: {
        pluginId,
        platform: meta.name,
        query,
        status: preStatus.status === 'ready' ? 'error' : preStatus.status,
        keywordCount: 0,
        videoCount: 0,
        note: preStatus.detail,
        actionHint: preStatus.actionHint,
      },
    }
  }

  const keywords: string[] = []
  const viralVideos: UnifiedPluginSearchResult['viralVideos'] = []

  try {
    if (pluginId === 'dy_hot') {
      const activeTimeRange: HotTimeRange = input.timeRange || '7d'
      const activeKws = Array.from(new Set((queries && queries.length ? queries : [query]).map(s => String(s || '').trim()).filter(Boolean))).slice(0, 6)
      const targetKws = activeKws.length ? activeKws : [query]
      const queryDisplay = targetKws.join(' / ') || query

      // 2 小时本地关键词缓存：优先单关键词粒度命中，其次整组关键词组合命中
      const cachedParts: DyHotKeywordCacheEntry[] = []
      let missKws: string[] = [...targetKws]
      if (!input.forceRefresh) {
        const hitKws: string[] = []
        const nextMiss: string[] = []
        for (const kw of targetKws) {
          const hit = getFreshDyHotEntry(dyHotCacheKey(activeTimeRange, kw))
          if (hit && (hit.viralVideos.length > 0 || hit.keywords.length > 0)) {
            cachedParts.push(hit)
            hitKws.push(kw)
          } else {
            nextMiss.push(kw)
          }
        }
        missKws = nextMiss
        if (missKws.length > 0 && targetKws.length > 1) {
          const comboHit = getFreshDyHotEntry(dyHotComboCacheKey(activeTimeRange, targetKws))
          if (comboHit && (comboHit.viralVideos.length > 0 || comboHit.keywords.length > 0)) {
            cachedParts.length = 0
            cachedParts.push(comboHit)
            missKws = []
          }
        }
        if (missKws.length === 0 && cachedParts.length > 0) {
          const merged = mergeDyHotResults(cachedParts)
          const ok = merged.keywords.length > 0 || merged.viralVideos.length > 0
          return {
            keywords: merged.keywords,
            viralVideos: merged.viralVideos,
            hotBoards: merged.hotBoards,
            timeRange: activeTimeRange,
            sourceTag: ok ? '抖音热点宝（5榜混合 · 缓存）' : undefined,
            trace: {
              pluginId,
              platform: '抖音热点宝（5榜混合）',
              query: queryDisplay,
              status: ok ? 'ok' : 'empty',
              keywordCount: merged.keywords.length,
              videoCount: merged.viralVideos.length,
              note: `命中 2 小时缓存（${targetKws.length} 个词秒开；点「重新搜索」可强制刷新）`,
            },
          }
        }
      }

      const kwTimeoutSec = 40 + Math.max(0, missKws.length - 1) * 18
      const pluginTimeoutMs = (55 + Math.max(0, missKws.length - 1) * 20) * 1000
      const r = await withPluginTimeout(
        runDouyinHotQuick({ keywords: missKws, timeRange: activeTimeRange, headless: true, timeoutSec: kwTimeoutSec }),
        pluginTimeoutMs,
        meta.name,
      )
      if (r?.success && r.data) {
        const qTokens = (activeKws.length ? activeKws : [query]).join(' ').toLowerCase().split(/[\s,，、]+/).map(s => s.trim()).filter(s => s.length >= 2)
        const scoreMatch = (text: string) => qTokens.some(tk => text.toLowerCase().includes(tk)) ? 1 : 0
        const rawTopicWords = [
          ...(r.data.topics || []).map(t => String(t?.word || '').trim()),
          ...(r.data.searchWords || []).map(t => String(t?.word || '').trim()),
          ...(r.data.contentWords || []).map(w => String(w?.word || '').trim()),
        ].filter(w => w.length >= 2)
        const uniqWords = Array.from(new Set(rawTopicWords))
        uniqWords.sort((a, b) => scoreMatch(b) - scoreMatch(a))
        for (const w of uniqWords.slice(0, 12)) keywords.push(w)

        const rawVideos = (r.data.mixedVideos && r.data.mixedVideos.length > 0)
          ? r.data.mixedVideos
          : [
              ...(r.data.boards?.high_finish || []),
              ...(r.data.boards?.total || []),
              ...(r.data.boards?.low_fan || []),
              ...(r.data.boards?.high_follow || []),
              ...(r.data.boards?.high_like || []),
            ]
        const isAudioOrMusicUrl = (u?: string): boolean => {
          const s = String(u || '').trim()
          if (!s) return false
          if (/\.(?:mp3|m4a|aac|wav|ogg|flac)(?:$|[?#])/i.test(s)) return true
          const low = s.toLowerCase()
          if (
            low.includes('mime_type=audio') ||
            low.includes('media_type=audio') ||
            low.includes('track=audio') ||
            low.includes('/ies-music/') ||
            low.includes('/music/') ||
            low.includes('music_id=')
          ) {
            return true
          }
          return low.includes('cdn-tos') && (low.includes('music') || low.includes('audio') || low.includes('bgm'))
        }
        const extractAwemeId = (rawId?: string, rawUrl?: string): string | undefined => {
          const id = String(rawId || '').trim()
          if (/^\d{15,22}$/.test(id)) return id
          const m = String(rawUrl || '').match(/(?:\/video\/|\/note\/|[?&](?:item_id|aweme_id|modal_id)=)(\d{15,22})/)
          return m ? m[1] : undefined
        }
        const normalizeDouyinVideoUrl = (rawUrl?: string, awemeId?: string): string | undefined => {
          if (awemeId && /^\d{15,22}$/.test(awemeId)) {
            return `https://www.douyin.com/video/${awemeId}`
          }
          const u = String(rawUrl || '').trim()
          if (!u || isAudioOrMusicUrl(u)) return undefined
          if (/^https?:\/\/(?:(?:www|m)\.douyin\.com\/(?:video|note)\/|(?:www\.)?iesdouyin\.com\/share\/video\/|v\.douyin\.com\/)/i.test(u)) {
            return u
          }
          return undefined
        }
        const sanitizeHotVideo = (v: any, fallbackBoardLabel?: string): UnifiedPluginSearchResult['viralVideos'][number] | null => {
          const title = String(v?.title || '').trim()
          if (!title) return null
          const author = typeof v?.author === 'string' && v.author ? v.author : undefined
          const kwCheck = missKws.filter(Boolean).length > 0
            ? matchVideoKeywords(title, author, missKws)
            : { matched: [] as string[], score: 1 }
          if (missKws.filter(Boolean).length > 0 && kwCheck.score <= 0) return null
          const rawUrl = typeof v?.url === 'string' ? v.url.trim() : ''
          const awemeId = extractAwemeId(typeof v?.awemeId === 'string' ? v.awemeId : undefined, rawUrl)
          if (isAudioOrMusicUrl(rawUrl) && !awemeId) return null
          const safeUrl = normalizeDouyinVideoUrl(rawUrl, awemeId)
          const rawPlayUrl = typeof v?.playUrl === 'string' ? v.playUrl.trim() : ''
          const safePlayUrl = rawPlayUrl && !isAudioOrMusicUrl(rawPlayUrl) ? rawPlayUrl : undefined
          const boardLabels = Array.isArray(v?.boardLabels) && v.boardLabels.length > 0
            ? v.boardLabels
            : (fallbackBoardLabel ? [fallbackBoardLabel] : undefined)
          const metricParts: string[] = []
          if (v?.likedCount) metricParts.push(`赞 ${v.likedCount}`)
          else if (v?.playCount) metricParts.push(`播放 ${v.playCount}`)
          if (boardLabels?.length) metricParts.push(boardLabels.slice(0, 2).join('/'))
          return {
            title: title.slice(0, 80),
            platform: boardLabels?.length ? `抖音热点宝 · ${boardLabels.slice(0, 2).join('/')}` : '抖音热点宝',
            metric: metricParts.join(' · ') || undefined,
            url: safeUrl,
            awemeId,
            author,
            diggCount: typeof v?.diggNum === 'number' && v.diggNum > 0 ? v.diggNum : undefined,
            heat: typeof v?.heat === 'number' && v.heat > 0 ? v.heat : undefined,
            publishDate: typeof v?.publishDate === 'string' && v.publishDate ? v.publishDate : undefined,
            playUrl: safePlayUrl,
            boardLabels,
            playCount: typeof v?.playCount === 'string' && v.playCount ? v.playCount : undefined,
            fansCount: typeof v?.fansCount === 'string' && v.fansCount ? v.fansCount : undefined,
            viralRatio: typeof v?.viralRatio === 'string' && v.viralRatio ? v.viralRatio : undefined,
            finishRate: typeof v?.finishRate === 'string' && v.finishRate ? v.finishRate : undefined,
            followGain: typeof v?.followGain === 'string' && v.followGain ? v.followGain : undefined,
            matchedKeyword: kwCheck.matched[0] || undefined,
            matchedKeywords: kwCheck.matched.length ? kwCheck.matched : undefined,
          }
        }
        const seenTitle = new Map<string, UnifiedPluginSearchResult['viralVideos'][number]>()
        for (const v of rawVideos) {
          const item = sanitizeHotVideo(v)
          if (!item) continue
          const prev = seenTitle.get(item.title)
          if (prev) {
            const mergedKws = Array.from(new Set([...(prev.matchedKeywords || []), ...(item.matchedKeywords || [])]))
            if (mergedKws.length) {
              prev.matchedKeywords = mergedKws
              prev.matchedKeyword = prev.matchedKeyword || mergedKws[0]
            }
            continue
          }
          seenTitle.set(item.title, item)
          viralVideos.push(item)
          if (viralVideos.length >= 30) break
        }
        const boardLabelMap: Record<HotBoardKey, string> = {
          total: '视频总榜',
          low_fan: '低粉爆款',
          high_finish: '高完播率',
          high_follow: '高涨粉率',
          high_like: '高点赞率',
        }
        const hotBoards: Partial<Record<HotBoardKey, UnifiedPluginSearchResult['viralVideos']>> = {}
        for (const bKey of (['total', 'low_fan', 'high_finish', 'high_follow', 'high_like'] as HotBoardKey[])) {
          const rawList = r.data.boards?.[bKey]
          if (!Array.isArray(rawList) || rawList.length === 0) continue
          const bSeen = new Map<string, UnifiedPluginSearchResult['viralVideos'][number]>()
          const cleaned: UnifiedPluginSearchResult['viralVideos'] = []
          for (const v of rawList) {
            const item = sanitizeHotVideo(v, boardLabelMap[bKey])
            if (!item) continue
            const prev = bSeen.get(item.title)
            if (prev) {
              const mergedKws = Array.from(new Set([...(prev.matchedKeywords || []), ...(item.matchedKeywords || [])]))
              if (mergedKws.length) {
                prev.matchedKeywords = mergedKws
                prev.matchedKeyword = prev.matchedKeyword || mergedKws[0]
              }
              continue
            }
            bSeen.set(item.title, item)
            cleaned.push(item)
            if (cleaned.length >= 25) break
          }
          if (cleaned.length > 0) hotBoards[bKey] = cleaned
        }
        patchStoreEntry(pluginId, { lastUsedAt: Date.now(), lastErrorCode: '', lastError: '' })
        const freshOk = keywords.length > 0 || viralVideos.length > 0
        if (freshOk) {
          const cache = loadDyHotCache()
          const now = Date.now()
          const boardKeys: HotBoardKey[] = ['total', 'low_fan', 'high_finish', 'high_follow', 'high_like']
          if (missKws.length === 1) {
            const kw = missKws[0]
            cache.entries[dyHotCacheKey(activeTimeRange, kw)] = {
              keyword: kw,
              timeRange: activeTimeRange,
              cachedAt: now,
              keywords: [...keywords],
              viralVideos: [...viralVideos],
              hotBoards: { ...hotBoards },
            }
          } else {
            for (const kw of missKws) {
              const kwLow = kw.toLowerCase()
              const matchVideo = (v: UnifiedPluginSearchResult['viralVideos'][number]) => {
                const kws = v.matchedKeywords?.length ? v.matchedKeywords : (v.matchedKeyword ? [v.matchedKeyword] : [])
                return kws.some(x => x.trim().toLowerCase() === kwLow)
              }
              const kwVideos = viralVideos.filter(matchVideo)
              const kwBoards: Partial<Record<HotBoardKey, UnifiedPluginSearchResult['viralVideos']>> = {}
              for (const bKey of boardKeys) {
                const list = (hotBoards[bKey] || []).filter(matchVideo)
                if (list.length > 0) kwBoards[bKey] = list
              }
              if (kwVideos.length > 0) {
                cache.entries[dyHotCacheKey(activeTimeRange, kw)] = {
                  keyword: kw,
                  timeRange: activeTimeRange,
                  cachedAt: now,
                  keywords: [...keywords],
                  viralVideos: kwVideos,
                  hotBoards: kwBoards,
                }
              }
            }
            cache.entries[dyHotComboCacheKey(activeTimeRange, missKws)] = {
              keyword: missKws.join(' / '),
              timeRange: activeTimeRange,
              cachedAt: now,
              keywords: [...keywords],
              viralVideos: [...viralVideos],
              hotBoards: { ...hotBoards },
            }
          }
          saveDyHotCache(cache)
        }

        const finalMerged = cachedParts.length > 0
          ? mergeDyHotResults([...cachedParts, { keywords, viralVideos, hotBoards }])
          : { keywords, viralVideos, hotBoards }
        const ok = finalMerged.keywords.length > 0 || finalMerged.viralVideos.length > 0
        const hitCount = targetKws.length - missKws.length
        return {
          keywords: finalMerged.keywords,
          viralVideos: finalMerged.viralVideos,
          hotBoards: finalMerged.hotBoards,
          timeRange: activeTimeRange,
          sourceTag: ok ? '抖音热点宝（5榜混合）' : undefined,
          trace: {
            pluginId,
            platform: '抖音热点宝（5榜混合）',
            query: queryDisplay,
            status: ok ? 'ok' : 'empty',
            keywordCount: finalMerged.keywords.length,
            videoCount: finalMerged.viralVideos.length,
            note: ok
              ? (hitCount > 0
                  ? `${hitCount} 个词命中 2 小时缓存 + ${missKws.length} 个词实时检索，已按关键词相关性过滤`
                  : (targetKws.length > 1 ? `已检索 ${targetKws.length} 个关键词并按相关性过滤（已缓存 2 小时）` : '已按关键词相关性过滤并混合 5 榜数据（已缓存 2 小时）'))
              : '抖音热点宝未检索到与当前关键词直接相关的爆款视频（已自动过滤无关公共总榜内容）',
          },
        }
      }
      const cls = classifySearchPluginError(r?.code, r?.error, true)
      patchStoreEntry(pluginId, { lastErrorCode: cls.status, lastError: cls.note, lastErrorAt: Date.now() })
      return {
        keywords: [],
        viralVideos: [],
        trace: {
          pluginId,
          platform: meta.name,
          query: activeKws.join(' / ') || query,
          status: cls.status === 'ready' ? 'error' : cls.status,
          keywordCount: 0,
          videoCount: 0,
          note: cls.note,
          actionHint: cls.actionHint,
        },
      }
    }

    if (pluginId === 'dy_index') {
      const publishDouyin = findPublishDouyinStorageFile(spaceId)
      const r = await withPluginTimeout(
        runDouyinIndex({
          spaceId,
          spaceName,
          brief,
          keyword: query,
          headless: true,
          ...(publishDouyin ? { storageFile: publishDouyin } : {}),
        }),
        24_000,
        meta.name,
      )
      if (r?.success && r.snapshot) {
        for (const rk of (r.snapshot.relatedKeywords || []).slice(0, 10)) {
          const w = String(rk?.word || '').trim()
          if (w.length >= 2) keywords.push(w)
        }
        for (const hv of (r.snapshot.hotVideos || []).slice(0, 6)) {
          const title = String(hv?.title || '').trim()
          if (!title) continue
          const likes = Number(hv?.likedCount || 0)
          viralVideos.push({
            title: title.slice(0, 60),
            platform: '抖音指数',
            metric: likes >= 10000 ? `赞 ${(likes / 10000).toFixed(1)}w` : (likes > 0 ? `赞 ${likes}` : undefined),
            url: typeof hv?.url === 'string' ? hv.url : undefined,
          })
        }
        patchStoreEntry(pluginId, { lastUsedAt: Date.now(), lastErrorCode: '', lastError: '' })
        const ok = keywords.length > 0 || viralVideos.length > 0
        return {
          keywords,
          viralVideos,
          sourceTag: ok ? '抖音指数（实时）' : undefined,
          trace: {
            pluginId,
            platform: meta.name,
            query: r.snapshot.keyword || query,
            status: ok ? 'ok' : 'empty',
            keywordCount: keywords.length,
            videoCount: viralVideos.length,
            note: ok ? undefined : '已连接但该词暂无关联结果',
          },
        }
      }
      const cls = classifySearchPluginError(r?.code, r?.error, true)
      patchStoreEntry(pluginId, { lastErrorCode: cls.status, lastError: cls.note, lastErrorAt: Date.now() })
      return {
        keywords: [],
        viralVideos: [],
        trace: {
          pluginId,
          platform: meta.name,
          query,
          status: cls.status === 'ready' ? 'error' : cls.status,
          keywordCount: 0,
          videoCount: 0,
          note: cls.note,
          actionHint: cls.actionHint,
        },
      }
    }

    // dy / xhs (for dy, automatically reuse authorized publish-studio Douyin account cookie)
    const publishDouyinCookie = pluginId === 'dy' ? findPublishDouyinStorageFile(spaceId) : ''
    const r = await withPluginTimeout(
      runIndustryHotboard({
        spaceId,
        spaceName,
        brief,
        keywords: query,
        platform: pluginId,
        maxNotes: 6,
        headless: true,
        ...(publishDouyinCookie ? { cookieFile: publishDouyinCookie } : {}),
      }),
      90_000,
      meta.name,
    )
    if (r?.success && r.board) {
      for (const h of (r.board.hits || []).slice(0, 6)) {
        const title = String(h?.title || '').trim()
        if (!title) continue
        const likes = Number(h?.likedCount || 0)
        viralVideos.push({
          title: title.slice(0, 60),
          platform: meta.name,
          metric: likes >= 10000 ? `赞 ${(likes / 10000).toFixed(1)}w` : (likes > 0 ? `赞 ${likes}` : undefined),
          url: typeof h?.url === 'string' ? h.url : undefined,
        })
        const hashMatches = title.match(/#([\u4e00-\u9fa5A-Za-z0-9]{2,14})/g) || []
        for (const hm of hashMatches.slice(0, 3)) {
          const clean = hm.replace(/^#/, '').trim()
          if (clean.length >= 2) keywords.push(clean)
        }
      }
      for (const d of ((r.board as any)?.topicPlan?.directions || []).slice(0, 3)) {
        if (d?.title) keywords.push(String(d.title).trim().slice(0, 20))
      }
      patchStoreEntry(pluginId, {
        lastUsedAt: Date.now(),
        lastErrorCode: '',
        lastError: '',
        ...(publishDouyinCookie ? { cookieSource: 'publish_douyin' } : {}),
      })
      const ok = keywords.length > 0 || viralVideos.length > 0
      return {
        keywords,
        viralVideos,
        sourceTag: ok ? `${meta.name}（实时）` : undefined,
        trace: {
          pluginId,
          platform: meta.name,
          query: r.board.query || query,
          status: ok ? 'ok' : 'empty',
          keywordCount: keywords.length,
          videoCount: viralVideos.length,
          note: ok ? undefined : '已搜索但未命中匹配内容',
        },
      }
    }
    const rawErr = [r?.task?.detail, r?.task?.error].filter(Boolean).join(' ') || '抓取失败'
    const cls = classifySearchPluginError(r?.task?.code, rawErr, true)
    patchStoreEntry(pluginId, {
      lastErrorCode: cls.status,
      lastError: cls.note,
      lastErrorAt: Date.now(),
      ...(publishDouyinCookie ? { cookieSource: 'publish_douyin' } : {}),
    })
    return {
      keywords: [],
      viralVideos: [],
      trace: {
        pluginId,
        platform: meta.name,
        query,
        status: cls.status === 'ready' ? 'error' : cls.status,
        keywordCount: 0,
        videoCount: 0,
        note: cls.note,
        actionHint: cls.actionHint,
      },
    }
  } catch (err: any) {
    const cls = classifySearchPluginError(undefined, err?.message, true)
    patchStoreEntry(pluginId, { lastErrorCode: cls.status, lastError: cls.note, lastErrorAt: Date.now() })
    return {
      keywords: [],
      viralVideos: [],
      trace: {
        pluginId,
        platform: meta.name,
        query,
        status: cls.status === 'ready' ? 'error' : cls.status,
        keywordCount: 0,
        videoCount: 0,
        note: cls.note,
        actionHint: cls.actionHint,
      },
    }
  }
}
