/**
 * remote-config.ts —— 客户端统一远端配置热更新中心
 *
 * 通过后端接口（默认 `${xiaocongApiBase}/api/client/studio-config`，可自定义 URL）一次性下发并控制：
 *   1. editTemplates / disabledTemplateIds   —— 第 7 步剪辑模板热更新（新增/修改/下架）
 *   2. coverStyles / disabledCoverStyleIds   —— 第 8 步封面风格与参考图热更新（新增/修改/下架）
 *   3. publicAssets                          —— 公共素材库全分类增删改（音乐/音效/贴纸/空镜/字体/片头片尾/换景/换装/封面）
 *   4. aiNodeModels                          —— 快速构建 8 个 AI 节点默认模型分配（支持锁定或允许用户覆盖）
 *   5. stockMediaKeys                        —— Pexels / Pixabay 免费在线素材库 Key 下发
 *
 * 特性：
 *   - 本地磁盘缓存（~/.dsh/remote-studio-config.json），断网/超时自动无缝回退，绝不阻塞主流程
 *   - 远端公共素材统一以 `remote_<id>.<ext>` 前缀落盘：后台新增自动下载、修改自动更新标签/名称、后台删除自动清理本地缓存（绝不误删用户自己上传的素材）
 *   - 支持 ETag / version 校验与 10 分钟节流缓存，也支持手动 force 立即刷新
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, extname, join } from 'node:path'

export type RemotePublicAssetCategory =
  | 'music'
  | 'sfx'
  | 'stickers'
  | 'broll'
  | 'fonts'
  | 'intro_outro'
  | 'restyle_bg'
  | 'restyle_outfit'
  | 'covers'

const VALID_ASSET_CATEGORIES = new Set<RemotePublicAssetCategory>([
  'music',
  'sfx',
  'stickers',
  'broll',
  'fonts',
  'intro_outro',
  'restyle_bg',
  'restyle_outfit',
  'covers',
])

export interface RemoteCoverStyleItem {
  id: string
  name: string
  note?: string
  tags?: string[]
  /** 封面参考图/底图 URL（支持直链图片，AI 生图或预览卡片可直接展示） */
  url?: string
  referenceImageUrl?: string
  sortWeight?: number
  disabled?: boolean
  cover?: {
    badge?: string
    layout?: string
    titleColor?: string
    accentColor?: string
    strokeColor?: string
    bgGradient?: [string, string]
    badgeBg?: string
    badgeColor?: string
    subtitleColor?: string
    kind?: 'preset' | 'image'
    promptHint?: string
  }
}

export interface RemotePublicAssetItem {
  id: string
  category: RemotePublicAssetCategory
  name: string
  url: string
  ext?: string
  tags?: string[]
  note?: string
  disabled?: boolean
}

export interface RemoteMediaAssetItem {
  id: string
  name: string
  url: string
  ext?: string
  tags?: string[]
  note?: string
}

export interface RemoteStudioConfigPayload {
  version?: string | number
  updatedAt?: number | string
  editTemplates?: any[]
  disabledTemplateIds?: string[]
  coverStyles?: RemoteCoverStyleItem[]
  disabledCoverStyleIds?: string[]
  publicAssets?: {
    /** 下架/隐藏内置素材 ID 列表（如 builtin:music:xxx、builtin:sfx:xxx、builtin:cover-style-05） */
    disabledIds?: string[]
    /** 后端托管的公共素材全量有效列表（增量下载新增项；从此列表移除或设 disabled:true 时自动删除本地 remote_* 缓存） */
    items?: RemotePublicAssetItem[]
  }
  aiNodeModels?: {
    routing?: Record<string, string>
    lockUserOverride?: boolean
  }
  stockMediaKeys?: {
    pexelsApiKey?: string
    pixabayApiKey?: string
    lockUserOverride?: boolean
  }
  /** 兼容旧格式：简写 music / sfx 列表 */
  remoteAssets?: {
    music?: RemoteMediaAssetItem[]
    sfx?: RemoteMediaAssetItem[]
  }
}

export interface RemoteStudioConfigSnapshot {
  sourceUrl: string
  etag?: string
  fetchedAt: number
  payload: RemoteStudioConfigPayload
}

export interface RemoteSyncResult {
  ok: boolean
  skipped?: boolean
  sourceUrl: string
  version?: string | number
  fetchedAt: number
  counts: {
    editTemplates: number
    disabledTemplateIds: number
    coverStyles: number
    publicAssets: number
    disabledPublicAssetIds: number
    aiNodeModels: number
    hasStockKeys: boolean
    downloadedAssets: number
    removedAssets: number
  }
  error?: string
}

const DEFAULT_API_ORIGIN = (process.env.XIAOCONG_NEW_API_BASE || '').trim() || 'https://xiaocongapi.azheteng.cn'
const REMOTE_CACHE_PATH = join(homedir(), '.dsh', 'remote-studio-config.json')
const STUDIO_CONFIG_PATH = join(homedir(), '.dsh', 'digital-human-studio.json')
const PUBLIC_ASSETS_ROOT = join(homedir(), '.dsh', 'public-assets')
const PUBLIC_CATALOG_PATH = join(PUBLIC_ASSETS_ROOT, 'catalog.json')
const SYNC_TTL_MS = 10 * 60 * 1000

let memorySnapshot: RemoteStudioConfigSnapshot | null = null
let memoryLoaded = false
let inFlightSync: Promise<RemoteSyncResult> | null = null
let onTemplatesSyncedHook: ((templates: any[], disabledIds: string[]) => void) | null = null

export function registerRemoteTemplatesSyncHook(fn: (templates: any[], disabledIds: string[]) => void): void {
  onTemplatesSyncedHook = fn
  const snap = readCachedRemoteStudioConfig()
  if (snap?.payload) {
    try {
      fn(
        Array.isArray(snap.payload.editTemplates) ? snap.payload.editTemplates : [],
        Array.isArray(snap.payload.disabledTemplateIds) ? snap.payload.disabledTemplateIds : [],
      )
    } catch { /* ignore */ }
  }
}

function readStudioJson(): Record<string, any> {
  try {
    if (!existsSync(STUDIO_CONFIG_PATH)) return {}
    return JSON.parse(readFileSync(STUDIO_CONFIG_PATH, 'utf8')) || {}
  } catch {
    return {}
  }
}

export function resolveRemoteConfigUrl(customUrl?: string): { url: string; token: string } {
  const cfg = readStudioJson()
  const token = String(cfg?.newApiToken || '').trim()
  const explicit = String(customUrl || cfg?.remoteConfigUrl || process.env.XIAOCONG_STUDIO_CONFIG_URL || '').trim()
  if (explicit && /^https?:\/\//i.test(explicit)) {
    return { url: explicit, token }
  }
  const rawBase = String(cfg?.newApiBaseUrl || DEFAULT_API_ORIGIN).trim().replace(/\/+$/, '')
  const origin = rawBase.replace(/\/v1$/i, '')
  return { url: `${origin}/api/client/studio-config`, token }
}

export function saveRemoteConfigUrl(url: string): void {
  const cfg = readStudioJson()
  const clean = String(url || '').trim()
  if (clean) cfg.remoteConfigUrl = clean
  else delete cfg.remoteConfigUrl
  mkdirSync(dirname(STUDIO_CONFIG_PATH), { recursive: true })
  writeFileSync(STUDIO_CONFIG_PATH, JSON.stringify(cfg, null, 2), 'utf8')
}

export function readCachedRemoteStudioConfig(): RemoteStudioConfigSnapshot | null {
  if (memoryLoaded) return memorySnapshot
  memoryLoaded = true
  try {
    if (!existsSync(REMOTE_CACHE_PATH)) return null
    const parsed = JSON.parse(readFileSync(REMOTE_CACHE_PATH, 'utf8'))
    if (parsed && typeof parsed === 'object' && parsed.payload && typeof parsed.payload === 'object') {
      memorySnapshot = parsed as RemoteStudioConfigSnapshot
      return memorySnapshot
    }
  } catch { /* ignore */ }
  return null
}

function writeCachedSnapshot(snap: RemoteStudioConfigSnapshot): void {
  memorySnapshot = snap
  memoryLoaded = true
  try {
    mkdirSync(dirname(REMOTE_CACHE_PATH), { recursive: true })
    writeFileSync(REMOTE_CACHE_PATH, JSON.stringify(snap, null, 2), 'utf8')
  } catch { /* ignore */ }
}

export function getRemoteAiNodeModels(): { routing: Record<string, string>; lockUserOverride: boolean } {
  const snap = readCachedRemoteStudioConfig()
  const block = snap?.payload?.aiNodeModels
  if (!block || typeof block !== 'object') {
    return { routing: {}, lockUserOverride: false }
  }
  const routing: Record<string, string> = {}
  if (block.routing && typeof block.routing === 'object') {
    for (const [k, v] of Object.entries(block.routing)) {
      const clean = String(v || '').trim()
      if (clean) routing[k] = clean
    }
  }
  return {
    routing,
    lockUserOverride: Boolean(block.lockUserOverride),
  }
}

export function getRemoteStockMediaKeys(): { pexelsApiKey: string; pixabayApiKey: string; lockUserOverride: boolean } {
  const snap = readCachedRemoteStudioConfig()
  const block = snap?.payload?.stockMediaKeys
  if (!block || typeof block !== 'object') {
    return { pexelsApiKey: '', pixabayApiKey: '', lockUserOverride: false }
  }
  return {
    pexelsApiKey: String(block.pexelsApiKey || '').trim(),
    pixabayApiKey: String(block.pixabayApiKey || '').trim(),
    lockUserOverride: Boolean(block.lockUserOverride),
  }
}

export function getRemoteCoverStyles(): { items: RemoteCoverStyleItem[]; disabledIds: string[] } {
  const snap = readCachedRemoteStudioConfig()
  const rawItems = Array.isArray(snap?.payload?.coverStyles) ? snap!.payload.coverStyles! : []
  const disabledIds = Array.isArray(snap?.payload?.disabledCoverStyleIds)
    ? snap!.payload.disabledCoverStyleIds!.map(x => String(x || '').trim()).filter(Boolean)
    : []
  const items = rawItems
    .filter(item => item && typeof item === 'object' && String(item.id || '').trim() && !item.disabled)
    .map(item => ({
      ...item,
      id: String(item.id).trim(),
      name: String(item.name || item.id).trim(),
      url: String(item.referenceImageUrl || item.url || '').trim(),
      referenceImageUrl: String(item.referenceImageUrl || item.url || '').trim(),
      tags: Array.isArray(item.tags) ? item.tags.map(t => String(t || '').trim()).filter(Boolean) : [],
      note: String(item.note || '').trim(),
    }))
    .sort((a, b) => Number(b.sortWeight ?? 100) - Number(a.sortWeight ?? 100))
  return { items, disabledIds }
}

export function getRemoteDisabledPublicAssetIds(): Set<string> {
  const snap = readCachedRemoteStudioConfig()
  const out = new Set<string>()
  const fromPublic = Array.isArray(snap?.payload?.publicAssets?.disabledIds)
    ? snap!.payload.publicAssets!.disabledIds!
    : []
  const fromCovers = Array.isArray(snap?.payload?.disabledCoverStyleIds)
    ? snap!.payload.disabledCoverStyleIds!
    : []
  for (const id of [...fromPublic, ...fromCovers]) {
    const clean = String(id || '').trim()
    if (clean) out.add(clean)
  }
  return out
}

export function getRemoteEditTemplatesConfig(): { items: any[]; disabledIds: string[] } {
  const snap = readCachedRemoteStudioConfig()
  const items = Array.isArray(snap?.payload?.editTemplates) ? snap!.payload.editTemplates! : []
  const disabledIds = Array.isArray(snap?.payload?.disabledTemplateIds)
    ? snap!.payload.disabledTemplateIds!.map(x => String(x || '').trim()).filter(Boolean)
    : []
  return { items, disabledIds }
}

function defaultExtForCategory(category: RemotePublicAssetCategory): string {
  if (category === 'music') return '.mp3'
  if (category === 'sfx') return '.wav'
  if (category === 'broll' || category === 'intro_outro') return '.mp4'
  if (category === 'fonts') return '.ttf'
  return '.png'
}

function loadPublicCatalogSafe(): Record<string, any> {
  try {
    if (!existsSync(PUBLIC_CATALOG_PATH)) return {}
    return JSON.parse(readFileSync(PUBLIC_CATALOG_PATH, 'utf8')) || {}
  } catch {
    return {}
  }
}

function savePublicCatalogSafe(catalog: Record<string, any>): void {
  try {
    mkdirSync(PUBLIC_ASSETS_ROOT, { recursive: true })
    writeFileSync(PUBLIC_CATALOG_PATH, JSON.stringify(catalog, null, 2), 'utf8')
  } catch { /* ignore */ }
}

/**
 * 同步远端公共素材库（支持全分类增、改、删）：
 * - 远端新增的素材自动下载为 `~/.dsh/public-assets/<category>/remote_<id><ext>`
 * - 远端修改名称/标签/备注自动更新到 `catalog.json`
 * - 远端移除或标记 `disabled: true` 的素材，自动删除本地对应的 `remote_*` 缓存文件（绝不触碰用户本地上传的非 `remote_` 文件）
 */
async function syncRemotePublicAssets(payload: RemoteStudioConfigPayload): Promise<{ downloaded: number; removed: number }> {
  const hasPublicBlock = Boolean(payload.publicAssets && Array.isArray(payload.publicAssets.items))
  const hasLegacyBlock = Boolean(payload.remoteAssets && (Array.isArray(payload.remoteAssets.music) || Array.isArray(payload.remoteAssets.sfx)))
  if (!hasPublicBlock && !hasLegacyBlock) {
    return { downloaded: 0, removed: 0 }
  }

  const normalizedItems: RemotePublicAssetItem[] = []
  if (hasPublicBlock) {
    for (const raw of payload.publicAssets!.items!) {
      if (!raw || typeof raw !== 'object' || raw.disabled) continue
      const cat = String(raw.category || '').trim() as RemotePublicAssetCategory
      if (!VALID_ASSET_CATEGORIES.has(cat)) continue
      const id = String(raw.id || '').trim()
      const url = String(raw.url || '').trim()
      if (!id || !url || !/^https?:\/\//i.test(url)) continue
      normalizedItems.push({
        id,
        category: cat,
        name: String(raw.name || id).trim(),
        url,
        ext: raw.ext,
        tags: Array.isArray(raw.tags) ? raw.tags.map(t => String(t || '').trim()).filter(Boolean) : [],
        note: String(raw.note || '').trim(),
      })
    }
  }
  if (hasLegacyBlock) {
    for (const m of payload.remoteAssets?.music || []) {
      if (!m?.id || !m?.url) continue
      normalizedItems.push({ ...m, category: 'music' })
    }
    for (const s of payload.remoteAssets?.sfx || []) {
      if (!s?.id || !s?.url) continue
      normalizedItems.push({ ...s, category: 'sfx' })
    }
  }

  let downloaded = 0
  let removed = 0
  const expectedFilesByCat = new Map<RemotePublicAssetCategory, Set<string>>()
  for (const cat of VALID_ASSET_CATEGORIES) {
    expectedFilesByCat.set(cat, new Set<string>())
  }

  const catalog = loadPublicCatalogSafe()
  let catalogDirty = false

  for (const item of normalizedItems.slice(0, 200)) {
    const safeId = item.id.replace(/[^a-zA-Z0-9_-]/g, '_')
    const urlExt = extname(basename(item.url.split('?')[0] || '')).toLowerCase()
    const rawExt = String(item.ext || urlExt || defaultExtForCategory(item.category)).toLowerCase()
    const safeExt = rawExt.startsWith('.') ? rawExt : `.${rawExt}`
    const fileName = `remote_${safeId}${safeExt}`
    const dir = join(PUBLIC_ASSETS_ROOT, item.category)
    mkdirSync(dir, { recursive: true })
    const targetPath = join(dir, fileName)
    expectedFilesByCat.get(item.category)!.add(fileName)

    if (!existsSync(targetPath)) {
      try {
        const ctrl = new AbortController()
        const timer = setTimeout(() => ctrl.abort(), 20_000)
        const resp = await fetch(item.url, { signal: ctrl.signal }).finally(() => clearTimeout(timer))
        if (resp.ok) {
          const buf = Buffer.from(await resp.arrayBuffer())
          if (buf.length > 128) {
            writeFileSync(targetPath, buf)
            downloaded += 1
          }
        }
      } catch { /* ignore single download error */ }
    }

    const catalogKey = `custom:${item.category}:${fileName}`
    const nextMeta = {
      name: item.name,
      tags: item.tags && item.tags.length > 0 ? item.tags : ['云端素材'],
      note: item.note || '',
    }
    if (JSON.stringify(catalog[catalogKey] || {}) !== JSON.stringify(nextMeta)) {
      catalog[catalogKey] = nextMeta
      catalogDirty = true
    }
  }

  // 若后台传了 publicAssets.items，自动清理已从后台删除的 remote_* 缓存文件
  if (hasPublicBlock) {
    for (const cat of VALID_ASSET_CATEGORIES) {
      const dir = join(PUBLIC_ASSETS_ROOT, cat)
      if (!existsSync(dir)) continue
      const keep = expectedFilesByCat.get(cat)!
      try {
        for (const fname of readdirSync(dir)) {
          if (!fname.startsWith('remote_')) continue
          if (!keep.has(fname)) {
            try {
              unlinkSync(join(dir, fname))
              removed += 1
              const catalogKey = `custom:${cat}:${fname}`
              if (catalog[catalogKey]) {
                delete catalog[catalogKey]
                catalogDirty = true
              }
            } catch { /* ignore */ }
          }
        }
      } catch { /* ignore */ }
    }
  }

  if (catalogDirty) {
    savePublicCatalogSafe(catalog)
  }
  return { downloaded, removed }
}

function summarizeCounts(payload: RemoteStudioConfigPayload, downloadedAssets = 0, removedAssets = 0): RemoteSyncResult['counts'] {
  return {
    editTemplates: Array.isArray(payload.editTemplates) ? payload.editTemplates.length : 0,
    disabledTemplateIds: Array.isArray(payload.disabledTemplateIds) ? payload.disabledTemplateIds.length : 0,
    coverStyles: Array.isArray(payload.coverStyles) ? payload.coverStyles.length : 0,
    publicAssets: Array.isArray(payload.publicAssets?.items) ? payload.publicAssets!.items!.length : 0,
    disabledPublicAssetIds: Array.isArray(payload.publicAssets?.disabledIds) ? payload.publicAssets!.disabledIds!.length : 0,
    aiNodeModels: payload.aiNodeModels?.routing ? Object.keys(payload.aiNodeModels.routing).length : 0,
    hasStockKeys: Boolean(payload.stockMediaKeys?.pexelsApiKey || payload.stockMediaKeys?.pixabayApiKey),
    downloadedAssets,
    removedAssets,
  }
}

export async function syncRemoteStudioConfig(opts?: { force?: boolean; customUrl?: string }): Promise<RemoteSyncResult> {
  if (inFlightSync && !opts?.force) return inFlightSync
  const cached = readCachedRemoteStudioConfig()
  const { url, token } = resolveRemoteConfigUrl(opts?.customUrl)

  if (!opts?.force && cached && cached.sourceUrl === url && (Date.now() - cached.fetchedAt) < SYNC_TTL_MS) {
    return {
      ok: true,
      skipped: true,
      sourceUrl: url,
      version: cached.payload.version,
      fetchedAt: cached.fetchedAt,
      counts: summarizeCounts(cached.payload, 0, 0),
    }
  }

  const run = (async (): Promise<RemoteSyncResult> => {
    try {
      const headers: Record<string, string> = {
        accept: 'application/json',
      }
      if (token) headers.authorization = `Bearer ${token}`
      if (!opts?.force && cached?.etag && cached.sourceUrl === url) {
        headers['if-none-match'] = cached.etag
      }
      const ctrl = new AbortController()
      const timer = setTimeout(() => ctrl.abort(), 6_000)
      const resp = await fetch(url, { method: 'GET', headers, signal: ctrl.signal }).finally(() => clearTimeout(timer))

      if (resp.status === 304 && cached) {
        cached.fetchedAt = Date.now()
        writeCachedSnapshot(cached)
        return {
          ok: true,
          skipped: true,
          sourceUrl: url,
          version: cached.payload.version,
          fetchedAt: cached.fetchedAt,
          counts: summarizeCounts(cached.payload, 0, 0),
        }
      }

      if (!resp.ok) {
        return {
          ok: false,
          sourceUrl: url,
          fetchedAt: cached?.fetchedAt || 0,
          counts: summarizeCounts(cached?.payload || {}, 0, 0),
          error: `HTTP ${resp.status}`,
        }
      }

      const raw: any = await resp.json()
      const payload: RemoteStudioConfigPayload = (raw && typeof raw === 'object' && raw.data && typeof raw.data === 'object' && !Array.isArray(raw.data))
        ? raw.data
        : raw
      if (!payload || typeof payload !== 'object') {
        return {
          ok: false,
          sourceUrl: url,
          fetchedAt: cached?.fetchedAt || 0,
          counts: summarizeCounts(cached?.payload || {}, 0, 0),
          error: '远端配置返回格式无效',
        }
      }

      const snap: RemoteStudioConfigSnapshot = {
        sourceUrl: url,
        etag: resp.headers.get('etag') || undefined,
        fetchedAt: Date.now(),
        payload,
      }
      writeCachedSnapshot(snap)

      if (onTemplatesSyncedHook) {
        try {
          onTemplatesSyncedHook(
            Array.isArray(payload.editTemplates) ? payload.editTemplates : [],
            Array.isArray(payload.disabledTemplateIds) ? payload.disabledTemplateIds : [],
          )
        } catch { /* ignore */ }
      }

      const assetSync = await syncRemotePublicAssets(payload).catch(() => ({ downloaded: 0, removed: 0 }))
      return {
        ok: true,
        sourceUrl: url,
        version: payload.version,
        fetchedAt: snap.fetchedAt,
        counts: summarizeCounts(payload, assetSync.downloaded, assetSync.removed),
      }
    } catch (e: any) {
      return {
        ok: false,
        sourceUrl: url,
        fetchedAt: cached?.fetchedAt || 0,
        counts: summarizeCounts(cached?.payload || {}, 0, 0),
        error: e?.name === 'AbortError' ? '连接超时（已使用本地缓存）' : String(e?.message || '同步失败'),
      }
    } finally {
      inFlightSync = null
    }
  })()

  inFlightSync = run
  return run
}
