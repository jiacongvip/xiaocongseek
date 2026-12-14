import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { StoryboardIR, StoryboardShotIR } from './storyboard-ir.js'

export type OnlineMediaKind = 'video' | 'photo' | 'illustration'

export interface OnlineMediaResult {
  provider: 'pexels' | 'pixabay' | 'openverse'
  kind: OnlineMediaKind
  query: string
  path: string
  name: string
  fromCache: boolean
}

export interface StockApiConfig {
  pexelsApiKey: string
  pixabayApiKey: string
}

const STOCK_CACHE_DIR = join(homedir(), '.dsh', 'edit-plugin-cache', 'stock')

export function readStockApiConfig(): StockApiConfig {
  let fileCfg: Record<string, any> = {}
  try {
    const cfgPath = join(homedir(), '.dsh', 'digital-human-studio.json')
    if (existsSync(cfgPath)) {
      fileCfg = JSON.parse(readFileSync(cfgPath, 'utf8')) || {}
    }
  } catch {
    fileCfg = {}
  }
  return {
    pexelsApiKey: String(fileCfg.pexelsApiKey || process.env.PEXELS_API_KEY || '').trim(),
    pixabayApiKey: String(fileCfg.pixabayApiKey || process.env.PIXABAY_API_KEY || '').trim(),
  }
}

function stockCachePath(provider: string, kind: OnlineMediaKind, query: string, ext: string): string {
  const key = createHash('sha1')
    .update(`${provider}|${kind}|${query.trim().toLowerCase()}|portrait_v1`)
    .digest('hex')
    .slice(0, 20)
  return join(STOCK_CACHE_DIR, `${provider}_${kind}_${key}${ext}`)
}

async function downloadToCache(url: string, destPath: string, timeoutMs = 18_000): Promise<boolean> {
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Xiaocongseek/1.0 (stock-media-plugin)' },
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (!res.ok) return false
    const buf = Buffer.from(await res.arrayBuffer())
    if (buf.length < 1024) return false
    mkdirSync(STOCK_CACHE_DIR, { recursive: true })
    writeFileSync(destPath, buf)
    return true
  } catch {
    return false
  }
}

async function fetchFromPexels(
  query: string,
  kind: OnlineMediaKind,
  apiKey: string,
): Promise<OnlineMediaResult | null> {
  if (!apiKey || kind === 'illustration') return null
  const ext = kind === 'video' ? '.mp4' : '.jpg'
  const cached = stockCachePath('pexels', kind, query, ext)
  if (existsSync(cached)) {
    return { provider: 'pexels', kind, query, path: cached, name: `Pexels:${query}`, fromCache: true }
  }

  try {
    if (kind === 'video') {
      const url = `https://api.pexels.com/videos/search?query=${encodeURIComponent(query)}&orientation=portrait&per_page=5`
      const res = await fetch(url, {
        headers: { Authorization: apiKey },
        signal: AbortSignal.timeout(10_000),
      })
      if (!res.ok) return null
      const data: any = await res.json()
      const videos: any[] = Array.isArray(data?.videos) ? data.videos : []
      for (const v of videos) {
        const files: any[] = Array.isArray(v?.video_files) ? v.video_files : []
        const picked =
          files.find(f => f?.file_type === 'video/mp4' && Number(f?.height) >= 960 && Number(f?.height) <= 1920 && Number(f?.width) <= 1080)
          || files.find(f => f?.file_type === 'video/mp4' && f?.link)
        if (picked?.link && await downloadToCache(String(picked.link), cached, 22_000)) {
          return { provider: 'pexels', kind: 'video', query, path: cached, name: `Pexels:${query}`, fromCache: false }
        }
      }
    } else {
      const url = `https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&orientation=portrait&per_page=5`
      const res = await fetch(url, {
        headers: { Authorization: apiKey },
        signal: AbortSignal.timeout(10_000),
      })
      if (!res.ok) return null
      const data: any = await res.json()
      const photos: any[] = Array.isArray(data?.photos) ? data.photos : []
      for (const p of photos) {
        const link = String(p?.src?.large2x || p?.src?.large || p?.src?.original || '').trim()
        if (link && await downloadToCache(link, cached)) {
          return { provider: 'pexels', kind: 'photo', query, path: cached, name: `Pexels:${query}`, fromCache: false }
        }
      }
    }
  } catch {
    return null
  }
  return null
}

async function fetchFromPixabay(
  query: string,
  kind: OnlineMediaKind,
  apiKey: string,
): Promise<OnlineMediaResult | null> {
  if (!apiKey) return null
  const ext = kind === 'video' ? '.mp4' : (kind === 'illustration' ? '.png' : '.jpg')
  const cached = stockCachePath('pixabay', kind, query, ext)
  if (existsSync(cached)) {
    return { provider: 'pixabay', kind, query, path: cached, name: `Pixabay:${query}`, fromCache: true }
  }

  const lang = /[\u4e00-\u9fff]/.test(query) ? 'zh' : 'en'
  try {
    if (kind === 'video') {
      const url = `https://pixabay.com/api/videos/?key=${encodeURIComponent(apiKey)}&q=${encodeURIComponent(query)}&lang=${lang}&safesearch=true&per_page=5`
      const res = await fetch(url, { signal: AbortSignal.timeout(10_000) })
      if (!res.ok) return null
      const data: any = await res.json()
      const hits: any[] = Array.isArray(data?.hits) ? data.hits : []
      for (const h of hits) {
        const link = String(h?.videos?.medium?.url || h?.videos?.small?.url || '').trim()
        if (link && await downloadToCache(link, cached, 22_000)) {
          return { provider: 'pixabay', kind: 'video', query, path: cached, name: `Pixabay:${query}`, fromCache: false }
        }
      }
    } else {
      const imageType = kind === 'illustration' ? 'illustration' : 'photo'
      const url = `https://pixabay.com/api/?key=${encodeURIComponent(apiKey)}&q=${encodeURIComponent(query)}&lang=${lang}&image_type=${imageType}&safesearch=true&per_page=5`
      const res = await fetch(url, { signal: AbortSignal.timeout(10_000) })
      if (!res.ok) return null
      const data: any = await res.json()
      const hits: any[] = Array.isArray(data?.hits) ? data.hits : []
      for (const h of hits) {
        const link = String(h?.largeImageURL || h?.webformatURL || '').trim()
        if (link && await downloadToCache(link, cached)) {
          return { provider: 'pixabay', kind, query, path: cached, name: `Pixabay:${query}`, fromCache: false }
        }
      }
    }
  } catch {
    return null
  }
  return null
}

async function fetchFromOpenverse(
  query: string,
  kind: OnlineMediaKind,
): Promise<OnlineMediaResult | null> {
  if (kind === 'video') return null
  const cached = stockCachePath('openverse', kind, query, '.jpg')
  if (existsSync(cached)) {
    return { provider: 'openverse', kind, query, path: cached, name: `Openverse:${query}`, fromCache: true }
  }

  try {
    const category = kind === 'illustration' ? 'illustration' : 'photograph'
    const url = `https://api.openverse.org/v1/images/?q=${encodeURIComponent(query)}&license_type=commercial&category=${category}&page_size=6`
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Xiaocongseek/1.0 (stock-media-plugin)' },
      signal: AbortSignal.timeout(10_000),
    })
    if (!res.ok) return null
    const data: any = await res.json()
    const results: any[] = Array.isArray(data?.results) ? data.results : []
    for (const item of results) {
      const link = String(item?.url || item?.thumbnail || '').trim()
      if (!link || /\.svg(\?|$)/i.test(link)) continue
      if (await downloadToCache(link, cached, 16_000)) {
        return { provider: 'openverse', kind, query, path: cached, name: `Openverse:${query}`, fromCache: false }
      }
    }
  } catch {
    return null
  }
  return null
}

/**
 * 插件 11：免费在线素材检索插件（纯免费图库/视频库，不调用任何收费 AI 生图）
 * 优先级：Pexels（竖屏实拍视频/图）→ Pixabay（中英文图/视频/插画）→ Openverse（免 Key 免费商用 CC 图库）
 * 所有命中结果按查询词指纹持久化缓存在 ~/.dsh/edit-plugin-cache/stock/，同类题材下次 0 耗时复用。
 */
export async function searchOnlineMedia(
  query: string,
  kind: OnlineMediaKind = 'photo',
): Promise<OnlineMediaResult | null> {
  const q = String(query || '').trim()
  if (!q) return null
  const cfg = readStockApiConfig()

  const fromPexels = await fetchFromPexels(q, kind, cfg.pexelsApiKey)
  if (fromPexels) return fromPexels

  const fromPixabay = await fetchFromPixabay(q, kind, cfg.pixabayApiKey)
  if (fromPixabay) return fromPixabay

  return await fetchFromOpenverse(q, kind)
}

/**
 * 为 AI 导演生成的 StoryboardIR 补齐免费在线素材（并发拉取，提速且按时长放宽上限）：
 * - 对带有 `stock_query` 且缺少本地公司图/空镜的镜头自动并发拉取并绑定真实本地缓存路径；
 * - 长视频按时长自动放宽至最多 8 个实景视频/图片，所有结果按查询词缓存下次 0 耗时复用。
 */
export async function hydrateStoryboardOnlineMedia(
  storyboard: StoryboardIR,
  opts?: { maxDownloads?: number },
): Promise<{ storyboard: StoryboardIR; hydratedCount: number; providers: string[] }> {
  const defaultMax = Math.min(8, Math.max(3, Math.round((Number(storyboard.durationSec) || 60) / 20)))
  const maxDownloads = Math.max(1, Math.min(8, Number(opts?.maxDownloads ?? defaultMax)))
  const providers = new Set<string>()

  const tasks: Array<{ idx: number; mode: 'broll' | 'card'; query: string; kind: OnlineMediaKind }> = []
  for (let i = 0; i < storyboard.shots.length && tasks.length < maxDownloads; i++) {
    const shot = storyboard.shots[i]
    const query = String(shot.stock_query || '').trim()
    if (!query) continue
    const wantKind = (String(shot.stock_kind || 'photo').trim() as OnlineMediaKind) || 'photo'
    const needsBroll = (shot.layout === 'broll_ambient' || shot.layout === 'data_metric') && !shot.broll_path
    const needsCardImg = (shot.layout === 'material_showcase' || shot.layout === 'beige_cards' || shot.layout === 'chapter_card') && !shot.company_img_path
    if (needsBroll) {
      tasks.push({ idx: i, mode: 'broll', query, kind: 'video' })
    } else if (needsCardImg) {
      tasks.push({ idx: i, mode: 'card', query, kind: wantKind === 'illustration' ? 'illustration' : 'photo' })
    }
  }

  const results = await Promise.all(
    tasks.map(async t => {
      const hit = await searchOnlineMedia(t.query, t.kind)
      return { ...t, hit }
    }),
  )

  const nextShots: StoryboardShotIR[] = storyboard.shots.map(s => ({ ...s }))
  let hydratedCount = 0
  for (const r of results) {
    if (!r.hit) continue
    hydratedCount += 1
    providers.add(r.hit.provider)
    if (r.mode === 'broll') {
      nextShots[r.idx] = {
        ...nextShots[r.idx],
        broll_path: r.hit.path,
        broll_name: r.hit.name,
      }
    } else {
      nextShots[r.idx] = {
        ...nextShots[r.idx],
        layout: nextShots[r.idx].layout === 'beige_cards' ? 'material_showcase' : nextShots[r.idx].layout,
        company_img_path: r.hit.path,
        company_img_name: r.hit.name,
      }
    }
  }

  return {
    storyboard: { ...storyboard, shots: nextShots },
    hydratedCount,
    providers: Array.from(providers),
  }
}
