/**
 * 对标博主盯盘库（per-space 持久化 + 复用已接通的 MediaCrawler 搜索同步最新高互动作品）
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { isSpaceId, spaceAssetRoot } from './spaces.js'
import {
  runPlatformKeywordSearch,
  type KeywordSearchHit,
  type McPlatform,
  type MediaCrawlerBrowserMode,
  type MediaCrawlerRuntimeConfig,
  type McTask,
  type CliRunner,
} from './mediacrawler-adapter.js'

export type WatchPlatform = 'xhs' | 'dy'

export type WatchedVideoStructure = {
  hook: string
  body: string
  cta: string
}

export type WatchedVideo = {
  id: string
  title: string
  url?: string
  nickname?: string
  likedCount?: string
  commentCount?: string
  engagementScore: number
  collectedAt: number
  isSurge?: boolean
  structure: WatchedVideoStructure
}

export type WatchedCreator = {
  id: string
  name: string
  platform: WatchPlatform
  note?: string
  profileUrl?: string
  addedAt: number
  lastSyncedAt?: number
  videos: WatchedVideo[]
}

export type CreatorWatchlistSnapshot = {
  version: 1
  spaceId: string
  creators: WatchedCreator[]
}

function parseCount(value: unknown): number {
  if (value == null || value === '') return 0
  const raw = String(value).replace(/,/g, '').trim()
  if (raw.endsWith('w') || raw.endsWith('W') || raw.endsWith('万')) {
    const num = Number(raw.slice(0, -1))
    return Number.isFinite(num) ? Math.round(num * 10000) : 0
  }
  const n = Number(raw)
  return Number.isFinite(n) ? n : 0
}

export function inferVideoStructure(title: string, engagementScore: number): WatchedVideoStructure {
  const clean = String(title || '').trim() || '未命名热门作品'
  const hasQuestion = /[？?为什么怎么到底吗]/.test(clean)
  const hasWarn = /[避坑千万别踩坑后悔骗局套路]/.test(clean)
  const hasNumber = /[0-9一二三四五六七八九十]+/.test(clean)

  const hook = hasWarn
    ? `前 3 秒反向警醒：直接围绕「${clean.slice(0, 18)}」制造损失厌恶，留住正在做决策的精准客户`
    : hasQuestion
      ? `前 3 秒痛点设问：抛出一线高频疑问「${clean.slice(0, 18)}」，触发评论区共鸣与停留`
      : `前 3 秒场景切入：用直观结论或结果画面抛出「${clean.slice(0, 18)}」，快速筛选同城/垂直人群`

  const body = hasNumber
    ? '中段清单拆解：按步骤或对比维度拆出 2-3 个具体判断标准，用实拍细节或真实对比建立行家信任'
    : '中段案例论证：结合真实客户场景讲清“为什么会这样 + 正确做法是什么”，节奏紧凑不讲空话'

  const cta = engagementScore >= 3000
    ? '结尾强互动承接：高互动爆款适合在结尾留明确扣词（如“扣 1 领对照清单”），把公域流量转进私信'
    : '结尾轻引导沉淀：引导收藏对照或评论区留下具体需求，自然承接到自家产品与服务'

  return { hook, body, cta }
}

function creatorWatchlistPath(spaceId: string): string {
  if (!isSpaceId(spaceId)) throw new Error('非法空间')
  return join(spaceAssetRoot(spaceId), 'creator-watchlist.json')
}

export function loadCreatorWatchlist(spaceId: string): CreatorWatchlistSnapshot {
  const path = creatorWatchlistPath(spaceId)
  if (!existsSync(path)) {
    return { version: 1, spaceId, creators: [] }
  }
  try {
    const raw = JSON.parse(readFileSync(path, 'utf8'))
    if (!raw || !Array.isArray(raw.creators)) {
      return { version: 1, spaceId, creators: [] }
    }
    const creators: WatchedCreator[] = raw.creators
      .filter((item: any) => item && typeof item === 'object' && String(item.name || '').trim())
      .map((item: any) => ({
        id: String(item.id || `cr_${Date.now()}`),
        name: String(item.name || '').trim(),
        platform: item.platform === 'dy' ? 'dy' : 'xhs',
        note: item.note ? String(item.note).trim() : undefined,
        profileUrl: item.profileUrl ? String(item.profileUrl).trim() : undefined,
        addedAt: Number(item.addedAt) || Date.now(),
        lastSyncedAt: Number(item.lastSyncedAt) || undefined,
        videos: Array.isArray(item.videos)
          ? item.videos.map((v: any, idx: number) => {
            const score = Number(v.engagementScore) || (parseCount(v.likedCount) + parseCount(v.commentCount))
            const title = String(v.title || '热门作品').trim()
            return {
              id: String(v.id || `vid_${idx}`),
              title,
              url: v.url ? String(v.url).trim() : undefined,
              nickname: v.nickname ? String(v.nickname).trim() : undefined,
              likedCount: v.likedCount != null ? String(v.likedCount) : undefined,
              commentCount: v.commentCount != null ? String(v.commentCount) : undefined,
              engagementScore: score,
              collectedAt: Number(v.collectedAt) || Date.now(),
              isSurge: Boolean(v.isSurge),
              structure: v.structure?.hook ? v.structure : inferVideoStructure(title, score),
            }
          })
          : [],
      }))
    return { version: 1, spaceId, creators }
  } catch {
    return { version: 1, spaceId, creators: [] }
  }
}

export function saveCreatorWatchlist(spaceId: string, snapshot: CreatorWatchlistSnapshot): void {
  const path = creatorWatchlistPath(spaceId)
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, JSON.stringify(snapshot, null, 2), 'utf8')
}

export function addWatchedCreator(
  spaceId: string,
  input: {
    name: string
    platform?: WatchPlatform
    note?: string
    profileUrl?: string
    sampleTitle?: string
    sampleUrl?: string
    likedCount?: string
    commentCount?: string
  },
): { snapshot: CreatorWatchlistSnapshot; creator: WatchedCreator; existed: boolean } {
  const name = String(input.name || '').trim()
  if (!name) throw new Error('请输入对标博主名称或关键词')
  const platform: WatchPlatform = input.platform === 'dy' ? 'dy' : 'xhs'
  const snapshot = loadCreatorWatchlist(spaceId)

  const existing = snapshot.creators.find(
    (c) => c.name.toLowerCase() === name.toLowerCase() && c.platform === platform,
  )

  const maybeSampleVideo = (): WatchedVideo | null => {
    const title = String(input.sampleTitle || '').trim()
    if (!title) return null
    const score = parseCount(input.likedCount) + parseCount(input.commentCount)
    return {
      id: `v_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title,
      url: input.sampleUrl ? String(input.sampleUrl).trim() : undefined,
      nickname: name,
      likedCount: input.likedCount != null ? String(input.likedCount) : undefined,
      commentCount: input.commentCount != null ? String(input.commentCount) : undefined,
      engagementScore: score,
      collectedAt: Date.now(),
      isSurge: score >= 3000,
      structure: inferVideoStructure(title, score),
    }
  }

  if (existing) {
    if (input.note && !existing.note) existing.note = String(input.note).trim()
    if (input.profileUrl && !existing.profileUrl) existing.profileUrl = String(input.profileUrl).trim()
    const sample = maybeSampleVideo()
    if (sample && !existing.videos.some((v) => v.title === sample.title || (sample.url && v.url === sample.url))) {
      existing.videos = [sample, ...existing.videos].slice(0, 15)
    }
    saveCreatorWatchlist(spaceId, snapshot)
    return { snapshot, creator: existing, existed: true }
  }

  const sample = maybeSampleVideo()
  const creator: WatchedCreator = {
    id: `cr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name,
    platform,
    note: input.note ? String(input.note).trim() : undefined,
    profileUrl: input.profileUrl ? String(input.profileUrl).trim() : undefined,
    addedAt: Date.now(),
    videos: sample ? [sample] : [],
  }
  snapshot.creators = [creator, ...snapshot.creators].slice(0, 30)
  saveCreatorWatchlist(spaceId, snapshot)
  return { snapshot, creator, existed: false }
}

export function removeWatchedCreator(spaceId: string, creatorId: string): CreatorWatchlistSnapshot {
  const snapshot = loadCreatorWatchlist(spaceId)
  snapshot.creators = snapshot.creators.filter((c) => c.id !== creatorId)
  saveCreatorWatchlist(spaceId, snapshot)
  return snapshot
}

function mapHitsToWatchedVideos(hits: KeywordSearchHit[] | undefined, creatorName: string): WatchedVideo[] {
  const list = Array.isArray(hits) ? hits : []
  const lower = creatorName.toLowerCase()
  const exact = list.filter((h) => String(h.nickname || '').toLowerCase().includes(lower))
  const chosen = exact.length >= 2 ? exact : list
  const now = Date.now()
  const mapped = chosen.slice(0, 10).map((hit, idx) => {
    const score =
      parseCount(hit.likedCount) +
      parseCount(hit.commentCount) +
      parseCount(hit.shareCount) +
      parseCount(hit.collectedCount)
    const title = String(hit.title || '热门作品').trim()
    return {
      id: hit.awemeId ? `aw_${hit.awemeId}` : `v_${now}_${idx}`,
      title,
      url: hit.url ? String(hit.url).trim() : undefined,
      nickname: hit.nickname ? String(hit.nickname).trim() : creatorName,
      likedCount: hit.likedCount != null ? String(hit.likedCount) : undefined,
      commentCount: hit.commentCount != null ? String(hit.commentCount) : undefined,
      engagementScore: score,
      collectedAt: now,
      isSurge: false,
      structure: inferVideoStructure(title, score),
    }
  })

  const avg = mapped.length
    ? mapped.reduce((sum, item) => sum + item.engagementScore, 0) / mapped.length
    : 0
  return mapped
    .sort((a, b) => b.engagementScore - a.engagementScore)
    .map((item) => ({
      ...item,
      isSurge: item.engagementScore >= Math.max(2000, Math.round(avg * 1.45)),
    }))
}

export async function syncWatchedCreator(input: {
  spaceId: string
  creatorId: string
  maxNotes?: number
  browserMode?: MediaCrawlerBrowserMode
  cdpPort?: number
  cookieFile?: string
  headless?: boolean
  pluginConfig?: Partial<MediaCrawlerRuntimeConfig>
  runner?: CliRunner
}): Promise<{
  success: boolean
  snapshot: CreatorWatchlistSnapshot
  creator?: WatchedCreator
  task?: McTask
  error?: string
  code?: string
  nextStep?: string
}> {
  const snapshot = loadCreatorWatchlist(input.spaceId)
  const creator = snapshot.creators.find((c) => c.id === input.creatorId)
  if (!creator) {
    return { success: false, snapshot, error: '未找到该对标博主' }
  }
  // Search hits only expose a masked nickname on Douyin (e.g. 自*). Searching that
  // string can never resolve the author; creator mode needs the homepage URL.
  const maskedName = /[*＊]/.test(creator.name)
  if (maskedName && !creator.profileUrl) {
    return {
      success: false,
      snapshot,
      creator,
      code: 'creator_profile_required',
      error: `平台只返回了打码昵称「${creator.name}」，按昵称定位不到本人。请先补上该作者的主页链接，再同步最新作品。`,
      nextStep: '点「补主页链接」，粘贴抖音/小红书作者主页地址后重新同步。',
    }
  }
  const result = await runPlatformKeywordSearch({
    spaceId: input.spaceId,
    platform: creator.platform as McPlatform,
    keywords: creator.name,
    creatorUrl: creator.profileUrl,
    maxNotes: Math.min(10, Math.max(3, Number(input.maxNotes || 8) || 8)),
    browserMode: input.browserMode,
    cdpPort: input.cdpPort,
    cookieFile: input.cookieFile,
    headless: input.headless,
    pluginConfig: input.pluginConfig,
    runner: input.runner,
  })
  if (!result.success) {
    return {
      success: false,
      snapshot,
      creator,
      task: result.task,
      error: result.task?.error || '同步该博主作品失败',
    }
  }
  const nextVideos = mapHitsToWatchedVideos(result.task.searchHits, creator.name)
  if (nextVideos.length) {
    creator.videos = nextVideos
    // Creator mode returns the real profile nickname; replace a masked search-name.
    if (maskedName) {
      const realName = nextVideos.find((video) => video.nickname && !/[*＊]/.test(video.nickname))?.nickname
      if (realName) creator.name = realName
    }
  }
  creator.lastSyncedAt = Date.now()
  saveCreatorWatchlist(input.spaceId, snapshot)
  return { success: true, snapshot, creator, task: result.task }
}
