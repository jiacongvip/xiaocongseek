import { execFile } from 'node:child_process'
import {
  copyFileSync,
  createReadStream,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { basename, dirname, extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { isSupportedAudioExt, mixcutMusicShelf } from './mixcut-music.js'
import { isPathInside } from './platform.js'
import { MIXCUT_VOICES } from './mixcut-voices.js'
import { BUILTIN_COVERS, BUILTIN_EMOTIONS, BUILTIN_PRESETS, BUILTIN_SYSTEM_FONTS } from './public-assets-builtins.js'
import { listBgmOptions, resolveBgmFileById } from './quick-build-audio.js'
import { listSfx, sfxPath } from './sfx.js'
import { getRemoteCoverStyles, getRemoteDisabledPublicAssetIds } from './remote-config.js'

const execFileAsync = promisify(execFile)

const HERE = dirname(fileURLToPath(import.meta.url))
const PLUGIN_ROOT = resolve(HERE, '..')
const BUILTIN_FONTS_DIR = join(PLUGIN_ROOT, 'assets', 'fonts')
const BUILTIN_STICKERS_DIR = join(PLUGIN_ROOT, 'assets', 'stickers')
const BUILTIN_BROLL_DIR = join(PLUGIN_ROOT, 'assets', 'broll')
const BUILTIN_INTRO_OUTRO_DIR = join(PLUGIN_ROOT, 'assets', 'intro-outro')
const PUBLIC_ASSETS_ROOT = join(homedir(), '.dsh', 'public-assets')
const CATALOG_FILE = join(PUBLIC_ASSETS_ROOT, 'catalog.json')
const PRESETS_FILE = join(PUBLIC_ASSETS_ROOT, 'presets.json')
const VOICES_FILE = join(PUBLIC_ASSETS_ROOT, 'voices.json')
const EMOTIONS_FILE = join(PUBLIC_ASSETS_ROOT, 'emotions.json')
const VOICE_PREVIEWS_DIR = join(PUBLIC_ASSETS_ROOT, 'voice-previews')

export type PublicAssetCategory = 'voices' | 'emotions' | 'music' | 'sfx' | 'restyle_bg' | 'restyle_outfit' | 'stickers' | 'fonts' | 'broll' | 'intro_outro' | 'presets' | 'covers'

export interface PublicAssetMeta {
  tags?: string[]
  note?: string
  updatedAt?: number
}

export interface VisualPresetConfig {
  bg: string
  surface: string
  text: string
  accent: string
  titleStyle: string
  sampleHeadline?: string
}

export interface VoiceAssetConfig {
  voiceId: string
  sex?: '男' | '女' | '通用'
  instruction: string
  kind: 'preset' | 'sample'
}

export interface EmotionWeights {
  calm: number
  happy: number
  sad: number
  angry: number
  afraid: number
  disgusted: number
  melancholic: number
  surprised: number
}

export interface EmotionAssetConfig {
  instruction: string
  tone?: string
  emoWeights?: EmotionWeights
  kind: 'preset' | 'sample'
}

export interface PublicAssetItem {
  id: string
  category: PublicAssetCategory
  name: string
  fileName: string
  source: 'builtin' | 'custom'
  removable: boolean
  sizeBytes: number
  ext: string
  mediaType?: 'audio' | 'image' | 'video' | 'font' | 'preset' | 'voice' | 'emotion' | 'cover'
  durationSec?: number
  tags: string[]
  note: string
  url: string
  preset?: VisualPresetConfig
  voice?: VoiceAssetConfig
  emotion?: EmotionAssetConfig
  cover?: {
    badge: string
    layout: string
    titleColor: string
    accentColor: string
    strokeColor: string
    bgGradient: [string, string]
    badgeBg: string
    badgeColor: string
    subtitleColor: string
    kind: 'preset' | 'sample'
  }
  fontFamily?: string
  fontWeight?: number | string
  fontStyle?: string
  letterSpacing?: string
}

interface StoredPreset {
  id: string
  name: string
  tags?: string[]
  note?: string
  preset: VisualPresetConfig
  updatedAt?: number
}

export interface StoredVoice {
  id: string
  name: string
  tags?: string[]
  note?: string
  voice: VoiceAssetConfig
  updatedAt?: number
}

export interface StoredEmotion {
  id: string
  name: string
  tags?: string[]
  note?: string
  emotion: EmotionAssetConfig
  updatedAt?: number
}

const VALID_CATEGORIES = new Set<PublicAssetCategory>(['voices', 'emotions', 'music', 'sfx', 'restyle_bg', 'restyle_outfit', 'stickers', 'fonts', 'broll', 'intro_outro', 'presets', 'covers'])
const STICKER_EXTS = new Set(['.png', '.webp', '.gif', '.svg', '.jpg', '.jpeg'])
const FONT_EXTS = new Set(['.ttf', '.otf', '.woff2', '.woff'])
const VIDEO_EXTS = new Set(['.mp4', '.mov', '.webm', '.mkv'])
const INTRO_OUTRO_EXTS = new Set(['.mp4', '.mov', '.webm', '.mkv', '.png', '.webp', '.jpg', '.jpeg'])
const MAX_UPLOAD_BYTES = 50 * 1024 * 1024
const MAX_VIDEO_UPLOAD_BYTES = 150 * 1024 * 1024



export function isValidCategory(value: unknown): value is PublicAssetCategory {
  return typeof value === 'string' && VALID_CATEGORIES.has(value as PublicAssetCategory)
}

export function getPublicAssetDir(category: PublicAssetCategory): string {
  if (category === 'music') {
    const dir = mixcutMusicShelf()
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
    return dir
  }
  if (category === 'presets') {
    if (!existsSync(PUBLIC_ASSETS_ROOT)) mkdirSync(PUBLIC_ASSETS_ROOT, { recursive: true })
    return PUBLIC_ASSETS_ROOT
  }
  const folderName = category === 'intro_outro' ? 'intro-outro' : category
  const dir = join(PUBLIC_ASSETS_ROOT, folderName)
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  return dir
}

export function ensurePublicAssetDirs(): Record<PublicAssetCategory, string> {
  return {
    voices: getPublicAssetDir('voices'),
    emotions: getPublicAssetDir('emotions'),
    music: getPublicAssetDir('music'),
    sfx: getPublicAssetDir('sfx'),
    restyle_bg: getPublicAssetDir('restyle_bg'),
    restyle_outfit: getPublicAssetDir('restyle_outfit'),
    stickers: getPublicAssetDir('stickers'),
    fonts: getPublicAssetDir('fonts'),
    broll: getPublicAssetDir('broll'),
    intro_outro: getPublicAssetDir('intro_outro'),
    presets: getPublicAssetDir('presets'),
    covers: getPublicAssetDir('covers'),
  }
}

function isSupportedExtForCategory(category: PublicAssetCategory, filename: string): boolean {
  const ext = extname(filename).toLowerCase()
  if (category === 'music' || category === 'sfx' || category === 'voices' || category === 'emotions') return isSupportedAudioExt(filename)
  if (category === 'stickers' || category === 'restyle_bg' || category === 'restyle_outfit' || category === 'covers') return STICKER_EXTS.has(ext)
  if (category === 'fonts') return FONT_EXTS.has(ext)
  if (category === 'broll') return VIDEO_EXTS.has(ext)
  if (category === 'intro_outro') return INTRO_OUTRO_EXTS.has(ext)
  return false
}

function allowedExtHint(category: PublicAssetCategory): string {
  if (category === 'music' || category === 'sfx' || category === 'voices' || category === 'emotions') return 'mp3 / wav / m4a / aac / flac / ogg / opus'
  if (category === 'stickers' || category === 'restyle_bg' || category === 'restyle_outfit' || category === 'covers') return 'png / webp / gif / svg / jpg'
  if (category === 'fonts') return 'ttf / otf / woff2 / woff'
  if (category === 'broll') return 'mp4 / mov / webm / mkv'
  if (category === 'intro_outro') return 'mp4 / mov / webm / mkv / png / webp / jpg'
  return 'json'
}

function mimeForExt(ext: string): string {
  switch (ext.toLowerCase()) {
    case '.mp3':
      return 'audio/mpeg'
    case '.wav':
      return 'audio/wav'
    case '.m4a':
      return 'audio/mp4'
    case '.aac':
      return 'audio/aac'
    case '.flac':
      return 'audio/flac'
    case '.ogg':
    case '.opus':
      return 'audio/ogg'
    case '.png':
      return 'image/png'
    case '.webp':
      return 'image/webp'
    case '.gif':
      return 'image/gif'
    case '.svg':
      return 'image/svg+xml'
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg'
    case '.ttf':
      return 'font/ttf'
    case '.otf':
      return 'font/otf'
    case '.woff2':
      return 'font/woff2'
    case '.woff':
      return 'font/woff'
    case '.mp4':
      return 'video/mp4'
    case '.mov':
      return 'video/quicktime'
    case '.webm':
      return 'video/webm'
    case '.mkv':
      return 'video/x-matroska'
    default:
      return 'application/octet-stream'
  }
}

function loadCustomPresets(): StoredPreset[] {
  try {
    if (!existsSync(PRESETS_FILE)) return []
    const parsed = JSON.parse(readFileSync(PRESETS_FILE, 'utf8'))
    if (!Array.isArray(parsed)) return []
    return parsed.filter((p) => p && typeof p.id === 'string' && typeof p.name === 'string' && p.preset)
  } catch {
    return []
  }
}

function saveCustomPresets(presets: StoredPreset[]): void {
  if (!existsSync(PUBLIC_ASSETS_ROOT)) mkdirSync(PUBLIC_ASSETS_ROOT, { recursive: true })
  writeFileSync(PRESETS_FILE, JSON.stringify(presets, null, 2), 'utf8')
}

export function listCustomPublicVoices(): StoredVoice[] {
  try {
    if (!existsSync(VOICES_FILE)) return []
    const parsed = JSON.parse(readFileSync(VOICES_FILE, 'utf8'))
    if (!Array.isArray(parsed)) return []
    return parsed.filter((v) => v && typeof v.id === 'string' && typeof v.name === 'string' && v.voice)
  } catch {
    return []
  }
}

function saveCustomVoices(voices: StoredVoice[]): void {
  if (!existsSync(PUBLIC_ASSETS_ROOT)) mkdirSync(PUBLIC_ASSETS_ROOT, { recursive: true })
  writeFileSync(VOICES_FILE, JSON.stringify(voices, null, 2), 'utf8')
}

export function listCustomPublicEmotions(): StoredEmotion[] {
  try {
    if (!existsSync(EMOTIONS_FILE)) return []
    const parsed = JSON.parse(readFileSync(EMOTIONS_FILE, 'utf8'))
    if (!Array.isArray(parsed)) return []
    return parsed.filter((e) => e && typeof e.id === 'string' && typeof e.name === 'string' && e.emotion)
  } catch {
    return []
  }
}

function saveCustomEmotions(emotions: StoredEmotion[]): void {
  if (!existsSync(PUBLIC_ASSETS_ROOT)) mkdirSync(PUBLIC_ASSETS_ROOT, { recursive: true })
  writeFileSync(EMOTIONS_FILE, JSON.stringify(emotions, null, 2), 'utf8')
}

function voicePreviewFilePath(id: string): string {
  const safe = id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80)
  return join(VOICE_PREVIEWS_DIR, `${safe}.mp3`)
}

function clampWeight(val: unknown): number {
  const n = Number(val)
  if (!Number.isFinite(n) || n <= 0) return 0
  return Math.round(Math.min(1, n) * 100) / 100
}

function sanitizeEmoWeights(raw: any): EmotionWeights {
  return {
    calm: clampWeight(raw?.calm),
    happy: clampWeight(raw?.happy),
    sad: clampWeight(raw?.sad),
    angry: clampWeight(raw?.angry),
    afraid: clampWeight(raw?.afraid),
    disgusted: clampWeight(raw?.disgusted),
    melancholic: clampWeight(raw?.melancholic),
    surprised: clampWeight(raw?.surprised),
  }
}

function sanitizeHexColor(raw: unknown, fallback: string): string {
  const s = String(raw || '').trim()
  return /^#[0-9a-fA-F]{3,8}$/.test(s) ? s : fallback
}

function mediaTypeForExt(category: PublicAssetCategory, ext: string): PublicAssetItem['mediaType'] {
  if (category === 'music' || category === 'sfx' || category === 'voices' || category === 'emotions') return 'audio'
  if (category === 'fonts') return 'font'
  if (category === 'presets') return 'preset'
  if (VIDEO_EXTS.has(ext.toLowerCase())) return 'video'
  return 'image'
}

function loadCatalog(): Record<string, PublicAssetMeta> {
  try {
    if (!existsSync(CATALOG_FILE)) return {}
    const parsed = JSON.parse(readFileSync(CATALOG_FILE, 'utf8'))
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, PublicAssetMeta>
    }
    return {}
  } catch {
    return {}
  }
}

function saveCatalog(catalog: Record<string, PublicAssetMeta>): void {
  if (!existsSync(PUBLIC_ASSETS_ROOT)) mkdirSync(PUBLIC_ASSETS_ROOT, { recursive: true })
  writeFileSync(CATALOG_FILE, JSON.stringify(catalog, null, 2), 'utf8')
}

function makeAssetUrl(category: PublicAssetCategory, id: string): string {
  return `/digital-human-studio/public-assets/file?category=${encodeURIComponent(category)}&id=${encodeURIComponent(id)}`
}

function safeFileSize(filePath: string): number {
  try {
    return statSync(filePath).size
  } catch {
    return 0
  }
}

function listCustomFiles(category: PublicAssetCategory, dir: string, catalog: Record<string, PublicAssetMeta>): PublicAssetItem[] {
  if (!existsSync(dir)) return []
  let entries: string[] = []
  try {
    entries = readdirSync(dir)
  } catch {
    return []
  }
  const items: PublicAssetItem[] = []
  for (const fileName of entries) {
    if (fileName.startsWith('.')) continue
    if (!isSupportedExtForCategory(category, fileName)) continue
    const fullPath = join(dir, fileName)
    let st
    try {
      st = statSync(fullPath)
      if (!st.isFile() || st.size === 0) continue
    } catch {
      continue
    }
    const id = `user:${fileName}`
    const ext = extname(fileName).toLowerCase()
    const meta = catalog[id] || {}
    items.push({
      id,
      category,
      name: basename(fileName, ext),
      fileName,
      source: 'custom',
      removable: true,
      sizeBytes: st.size,
      ext,
      mediaType: mediaTypeForExt(category, ext),
      tags: Array.isArray(meta.tags) ? meta.tags : [],
      note: typeof meta.note === 'string' ? meta.note : '',
      url: makeAssetUrl(category, id),
    })
  }
  return items.sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN'))
}

function listBuiltinFiles(category: PublicAssetCategory, dir: string, catalog: Record<string, PublicAssetMeta>): PublicAssetItem[] {
  if (!existsSync(dir)) return []
  let entries: string[] = []
  try {
    entries = readdirSync(dir)
  } catch {
    return []
  }
  const items: PublicAssetItem[] = []
  for (const fileName of entries) {
    if (fileName.startsWith('.')) continue
    if (!isSupportedExtForCategory(category, fileName)) continue
    const fullPath = join(dir, fileName)
    let st
    try {
      st = statSync(fullPath)
      if (!st.isFile() || st.size === 0) continue
    } catch {
      continue
    }
    const id = `builtin:${fileName}`
    const ext = extname(fileName).toLowerCase()
    const meta = catalog[id] || {}
    items.push({
      id,
      category,
      name: basename(fileName, ext),
      fileName,
      source: 'builtin',
      removable: false,
      sizeBytes: st.size,
      ext,
      mediaType: mediaTypeForExt(category, ext),
      tags: Array.isArray(meta.tags) ? meta.tags : [],
      note: typeof meta.note === 'string' ? meta.note : '',
      url: makeAssetUrl(category, id),
    })
  }
  return items.sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN'))
}

export function listPublicAssetsByCategory(category: PublicAssetCategory, catalog = loadCatalog()): PublicAssetItem[] {
  const disabledIds = getRemoteDisabledPublicAssetIds()
  const rawItems = listPublicAssetsByCategoryRaw(category, catalog)
  if (disabledIds.size === 0) return rawItems
  return rawItems.filter(item => !disabledIds.has(item.id) && !disabledIds.has(item.fileName))
}

function listPublicAssetsByCategoryRaw(category: PublicAssetCategory, catalog = loadCatalog()): PublicAssetItem[] {
  if (category === 'voices') {
    const builtins: PublicAssetItem[] = MIXCUT_VOICES.map((v) => {
      const id = `builtin:voice-${v.id}`
      const meta = catalog[id] || {}
      const previewPath = voicePreviewFilePath(id)
      const hasPreview = existsSync(previewPath) && safeFileSize(previewPath) > 512
      return {
        id,
        category: 'voices',
        name: v.name,
        fileName: `${v.id}.voice`,
        source: 'builtin',
        removable: false,
        sizeBytes: hasPreview ? safeFileSize(previewPath) : 0,
        ext: '.voice',
        mediaType: 'voice',
        tags: Array.isArray(meta.tags) && meta.tags.length > 0 ? meta.tags : [v.sex === '女' ? '女声' : '男声', '内置音色'],
        note: typeof meta.note === 'string' && meta.note ? meta.note : v.instruction,
        url: hasPreview ? makeAssetUrl('voices', id) : '',
        voice: {
          voiceId: v.voiceId,
          sex: v.sex,
          instruction: v.instruction,
          kind: 'preset',
        },
      }
    })
    const customPresets: PublicAssetItem[] = listCustomPublicVoices().map((v) => {
      const meta = catalog[v.id] || {}
      const previewPath = voicePreviewFilePath(v.id)
      const hasPreview = existsSync(previewPath) && safeFileSize(previewPath) > 512
      return {
        id: v.id,
        category: 'voices',
        name: v.name,
        fileName: `${v.id}.voice`,
        source: 'custom',
        removable: true,
        sizeBytes: hasPreview ? safeFileSize(previewPath) : 0,
        ext: '.voice',
        mediaType: 'voice',
        tags: Array.isArray(meta.tags) && meta.tags.length > 0 ? meta.tags : v.tags || [],
        note: typeof meta.note === 'string' && meta.note ? meta.note : v.note || v.voice.instruction || '',
        url: hasPreview ? makeAssetUrl('voices', v.id) : '',
        voice: v.voice,
      }
    })
    const customSamples: PublicAssetItem[] = listCustomFiles('voices', getPublicAssetDir('voices'), catalog).map((item) => ({
      ...item,
      tags: item.tags.length > 0 ? item.tags : ['干声样本'],
      note: item.note || '本地干声参考音频，可用于声音克隆或 IndexTTS2 配音参考',
      voice: {
        voiceId: '',
        sex: '通用',
        instruction: item.note || '参考该干声样本音色自然口播',
        kind: 'sample',
      },
    }))
    return [...builtins, ...customPresets, ...customSamples]
  }

  if (category === 'emotions') {
    const builtins: PublicAssetItem[] = BUILTIN_EMOTIONS.map((e) => {
      const meta = catalog[e.id] || {}
      return {
        id: e.id,
        category: 'emotions',
        name: e.name,
        fileName: `${e.id}.json`,
        source: 'builtin',
        removable: false,
        sizeBytes: 0,
        ext: '.json',
        mediaType: 'emotion',
        tags: Array.isArray(meta.tags) && meta.tags.length > 0 ? meta.tags : e.tags,
        note: typeof meta.note === 'string' && meta.note ? meta.note : e.note,
        url: '',
        emotion: {
          instruction: e.emotion.instruction,
          tone: e.emotion.tone,
          emoWeights: e.emotion.emoWeights,
          kind: 'preset',
        },
      }
    })
    const customPresets: PublicAssetItem[] = listCustomPublicEmotions().map((e) => {
      const meta = catalog[e.id] || {}
      return {
        id: e.id,
        category: 'emotions',
        name: e.name,
        fileName: `${e.id}.json`,
        source: 'custom',
        removable: true,
        sizeBytes: 0,
        ext: '.json',
        mediaType: 'emotion',
        tags: Array.isArray(meta.tags) && meta.tags.length > 0 ? meta.tags : e.tags || [],
        note: typeof meta.note === 'string' && meta.note ? meta.note : e.note || '',
        url: '',
        emotion: e.emotion,
      }
    })
    const customSamples: PublicAssetItem[] = listCustomFiles('emotions', getPublicAssetDir('emotions'), catalog).map((item) => ({
      ...item,
      tags: item.tags.length > 0 ? item.tags : ['情感音频参考'],
      note: item.note || '配音情感参考音频片段，可用于情绪模仿与参考配音',
      emotion: {
        instruction: item.note || '参考该段音频的情绪、语速与重音节奏进行配音',
        tone: '音频参考',
        kind: 'sample',
      },
    }))
    return [...builtins, ...customPresets, ...customSamples]
  }

  if (category === 'music') {
    const bgms = listBgmOptions()
    return bgms.map((b) => {
      const meta = catalog[b.id] || {}
      const fileName = basename(b.path)
      const ext = extname(b.path).toLowerCase() || '.mp3'
      const source: 'builtin' | 'custom' = b.source === 'builtin' ? 'builtin' : 'custom'
      const defaultTags = source === 'builtin' ? ['内置曲库'] : []
      return {
        id: b.id,
        category: 'music',
        name: b.name,
        fileName,
        source,
        removable: b.removable,
        sizeBytes: b.sizeBytes || safeFileSize(b.path),
        ext,
        tags: Array.isArray(meta.tags) && meta.tags.length > 0 ? meta.tags : defaultTags,
        note: typeof meta.note === 'string' && meta.note ? meta.note : b.note || '',
        url: makeAssetUrl('music', b.id),
      }
    })
  }

  if (category === 'sfx') {
    const builtins: PublicAssetItem[] = []
    for (const s of listSfx()) {
      const fullPath = sfxPath(s.id)
      if (!fullPath) continue
      const id = `builtin:${s.id}`
      const meta = catalog[id] || {}
      const ext = extname(s.file).toLowerCase() || '.wav'
      const defaultTag = s.id.split('_')[0] || '内置音效'
      builtins.push({
        id,
        category: 'sfx',
        name: s.id,
        fileName: s.file,
        source: 'builtin',
        removable: false,
        sizeBytes: safeFileSize(fullPath),
        ext,
        durationSec: s.dur,
        tags: Array.isArray(meta.tags) && meta.tags.length > 0 ? meta.tags : [defaultTag],
        note: typeof meta.note === 'string' && meta.note ? meta.note : s.use || '',
        url: makeAssetUrl('sfx', id),
      })
    }
    const customs = listCustomFiles('sfx', getPublicAssetDir('sfx'), catalog)
    return [...builtins, ...customs]
  }

  if (category === 'restyle_bg') {
    return listCustomFiles('restyle_bg', getPublicAssetDir('restyle_bg'), catalog)
  }

  if (category === 'restyle_outfit') {
    return listCustomFiles('restyle_outfit', getPublicAssetDir('restyle_outfit'), catalog)
  }

  if (category === 'covers') {
    const remoteCovers = getRemoteCoverStyles()
    const disabledSet = new Set(remoteCovers.disabledIds)
    const remoteOverrideIds = new Set(remoteCovers.items.map(r => r.id))
    const remoteItems: PublicAssetItem[] = remoteCovers.items.map((r) => {
      const imgUrl = String(r.referenceImageUrl || r.url || '').trim()
      const c = r.cover || {}
      return {
        id: r.id,
        category: 'covers',
        name: r.name,
        fileName: `${r.id}.json`,
        source: 'builtin',
        removable: false,
        sizeBytes: 0,
        ext: 'cover',
        mediaType: 'cover',
        tags: Array.isArray(r.tags) && r.tags.length ? r.tags : ['云端风格'],
        note: r.note || '',
        url: imgUrl,
        cover: {
          badge: c.badge || '精选风格',
          layout: c.layout || 'bottom_bold',
          titleColor: c.titleColor || '#FFFFFF',
          accentColor: c.accentColor || '#FACC15',
          strokeColor: c.strokeColor || '#18181B',
          bgGradient: (Array.isArray(c.bgGradient) && c.bgGradient.length === 2 ? c.bgGradient : ['#334155', '#0F172A']) as [string, string],
          badgeBg: c.badgeBg || '#FACC15',
          badgeColor: c.badgeColor || '#18181B',
          subtitleColor: c.subtitleColor || '#FDE68A',
          kind: (String(c.kind || '') === 'image' || String(c.kind || '') === 'sample' || (!c.kind && imgUrl)) ? 'sample' : 'preset',
        },
      }
    })
    const builtins: PublicAssetItem[] = BUILTIN_COVERS
      .filter(c => !disabledSet.has(c.id) && !remoteOverrideIds.has(c.id))
      .map((c) => {
        const meta = catalog[c.id] || {}
        return {
          id: c.id,
          category: 'covers',
          name: c.name,
          fileName: `${c.id}.json`,
          source: 'builtin',
          removable: false,
          sizeBytes: 0,
          ext: 'cover',
          mediaType: 'cover',
          tags: Array.isArray(meta.tags) && meta.tags.length ? meta.tags : c.tags,
          note: typeof meta.note === 'string' && meta.note ? meta.note : c.note,
          url: '',
          cover: { ...c.cover, kind: 'preset' },
        }
      })
    const customFiles = listCustomFiles('covers', getPublicAssetDir('covers'), catalog).map((item) => ({
      ...item,
      mediaType: 'cover' as const,
      cover: {
        badge: '自定义风格',
        layout: 'bottom_bold',
        titleColor: '#FFFFFF',
        accentColor: '#FACC15',
        strokeColor: '#18181B',
        bgGradient: ['#27272A', '#18181B'] as [string, string],
        badgeBg: '#FACC15',
        badgeColor: '#18181B',
        subtitleColor: '#FDE68A',
        kind: 'sample' as const,
      },
    }))
    return [...remoteItems, ...builtins, ...customFiles]
  }

  if (category === 'stickers') {
    return [
      ...listBuiltinFiles('stickers', BUILTIN_STICKERS_DIR, catalog),
      ...listCustomFiles('stickers', getPublicAssetDir('stickers'), catalog),
    ]
  }

  if (category === 'broll') {
    return [
      ...listBuiltinFiles('broll', BUILTIN_BROLL_DIR, catalog),
      ...listCustomFiles('broll', getPublicAssetDir('broll'), catalog),
    ]
  }

  if (category === 'intro_outro') {
    return [
      ...listBuiltinFiles('intro_outro', BUILTIN_INTRO_OUTRO_DIR, catalog),
      ...listCustomFiles('intro_outro', getPublicAssetDir('intro_outro'), catalog),
    ]
  }

  if (category === 'presets') {
    const customPresets = loadCustomPresets()
    const toItem = (p: StoredPreset, source: 'builtin' | 'custom'): PublicAssetItem => {
      const meta = catalog[p.id] || {}
      return {
        id: p.id,
        category: 'presets',
        name: p.name,
        fileName: `${p.id}.json`,
        source,
        removable: source === 'custom',
        sizeBytes: 0,
        ext: '.json',
        mediaType: 'preset',
        tags: Array.isArray(meta.tags) && meta.tags.length > 0 ? meta.tags : p.tags || [],
        note: typeof meta.note === 'string' && meta.note ? meta.note : p.note || '',
        url: '',
        preset: p.preset,
      }
    }
    return [
      ...BUILTIN_PRESETS.map((p) => toItem(p, 'builtin')),
      ...customPresets.map((p) => toItem(p, 'custom')),
    ]
  }

  // fonts
  const builtins: PublicAssetItem[] = []
  if (existsSync(BUILTIN_FONTS_DIR)) {
    try {
      for (const fileName of readdirSync(BUILTIN_FONTS_DIR)) {
        if (fileName.startsWith('.') || !isSupportedExtForCategory('fonts', fileName)) continue
        const fullPath = join(BUILTIN_FONTS_DIR, fileName)
        const st = statSync(fullPath)
        if (!st.isFile() || st.size === 0) continue
        const id = `builtin:${fileName}`
        const ext = extname(fileName).toLowerCase()
        const meta = catalog[id] || {}
        const displayName = fileName === 'NotoSansSC-Black.otf' ? '思源粗黑' : basename(fileName, ext)
        builtins.push({
          id,
          category: 'fonts',
          name: displayName,
          fileName,
          source: 'builtin',
          removable: false,
          sizeBytes: st.size,
          ext,
          mediaType: 'font',
          tags: Array.isArray(meta.tags) && meta.tags.length > 0 ? meta.tags : ['内置字幕字体'],
          note: typeof meta.note === 'string' && meta.note ? meta.note : '系统内置粗黑体，适合大字标题与字幕',
          url: makeAssetUrl('fonts', id),
        })
      }
    } catch {
      // ignore read errors
    }
  }
  for (const sf of BUILTIN_SYSTEM_FONTS) {
    const meta = catalog[sf.id] || {}
    builtins.push({
      id: sf.id,
      category: 'fonts',
      name: sf.name,
      fileName: `${sf.name}.font`,
      source: 'builtin',
      removable: false,
      sizeBytes: 0,
      ext: '.font',
      mediaType: 'font',
      tags: Array.isArray(meta.tags) && meta.tags.length > 0 ? meta.tags : sf.tags,
      note: typeof meta.note === 'string' && meta.note ? meta.note : sf.note,
      url: '',
      fontFamily: sf.fontFamily,
      fontWeight: sf.fontWeight,
      fontStyle: sf.fontStyle,
      letterSpacing: sf.letterSpacing,
    })
  }
  const customs = listCustomFiles('fonts', getPublicAssetDir('fonts'), catalog)
  return [...builtins, ...customs]
}

export function resolvePublicAssetFile(category: PublicAssetCategory, id: string): string | undefined {
  if (!id) return undefined
  if (category === 'music') {
    return resolveBgmFileById(id)?.path
  }
  if (category === 'voices' && (id.startsWith('builtin:voice-') || id.startsWith('user:voice-'))) {
    const preview = voicePreviewFilePath(id)
    if (existsSync(preview)) return preview
    return undefined
  }
  if (id.startsWith('builtin:')) {
    const key = id.slice('builtin:'.length)
    if (category === 'sfx') return sfxPath(key)
    const builtinDir =
      category === 'fonts'
        ? BUILTIN_FONTS_DIR
        : category === 'stickers'
          ? BUILTIN_STICKERS_DIR
          : category === 'broll'
            ? BUILTIN_BROLL_DIR
            : category === 'intro_outro'
              ? BUILTIN_INTRO_OUTRO_DIR
              : ''
    if (builtinDir) {
      const safeName = basename(key)
      const fullPath = resolve(builtinDir, safeName)
      if (isPathInside(builtinDir, fullPath) && existsSync(fullPath)) return fullPath
    }
    return undefined
  }
  if (id.startsWith('user:')) {
    const fileName = basename(id.slice('user:'.length))
    if (!fileName || fileName.startsWith('.')) return undefined
    const userDir = resolve(getPublicAssetDir(category))
    const fullPath = resolve(userDir, fileName)
    if (isPathInside(userDir, fullPath) && existsSync(fullPath)) return fullPath
  }
  return undefined
}

function readRawBody(req: any, maxBytes: number): Promise<Buffer> {
  return new Promise((resolveBuf, reject) => {
    const chunks: Buffer[] = []
    let total = 0
    let done = false
    req.on('data', (chunk: Buffer) => {
      if (done) return
      total += chunk.length
      if (total > maxBytes) {
        done = true
        reject(new Error(`文件超过限制（最大 ${Math.round(maxBytes / 1024 / 1024)}MB）`))
        try {
          req.destroy()
        } catch {}
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (done) return
      done = true
      resolveBuf(Buffer.concat(chunks))
    })
    req.on('error', (err: any) => {
      if (done) return
      done = true
      reject(err)
    })
  })
}

function sanitizeFileName(raw: string): string {
  const cleaned = basename(raw.trim()).replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
  return cleaned.replace(/^\.+/, '')
}

function uniqueDestPath(dir: string, fileName: string): { fileName: string; fullPath: string } {
  const ext = extname(fileName)
  const stem = basename(fileName, ext) || 'asset'
  let candidate = `${stem}${ext}`
  let fullPath = join(dir, candidate)
  let n = 1
  while (existsSync(fullPath)) {
    candidate = `${stem}-${n}${ext}`
    fullPath = join(dir, candidate)
    n += 1
  }
  return { fileName: candidate, fullPath }
}

export function listLocalRestyleAssets(): {
  scenes: Array<{ id: string; name: string; url: string }>
  outfits: Array<{ id: string; name: string; url: string }>
} {
  const catalog = loadCatalog()
  const scenes = listPublicAssetsByCategory('restyle_bg', catalog).map((item) => ({
    id: `publocal-bg-${item.id}`,
    name: item.name,
    url: item.url,
  }))
  const outfits = listPublicAssetsByCategory('restyle_outfit', catalog).map((item) => ({
    id: `publocal-outfit-${item.id}`,
    name: item.name,
    url: item.url,
  }))
  return { scenes, outfits }
}

function buildAllSummary(
  categoryFilter?: PublicAssetCategory,
  cloudStyle?: { scenes: Array<{ id: string; name: string; url: string }>; outfits: Array<{ id: string; name: string; url: string }> } | null,
) {
  const catalog = loadCatalog()
  const dirs = ensurePublicAssetDirs()
  const toCloudItems = (
    category: 'restyle_bg' | 'restyle_outfit',
    rows: Array<{ id: string; name: string; url: string }>,
  ): PublicAssetItem[] =>
    rows
      .filter((row) => row && row.url)
      .map((row, idx) => {
        const id = `cloud:${category}:${String(row.id || idx)}`
        const meta = catalog[id] || {}
        const rawExt = extname(String(row.url || '').split('?')[0] || '').toLowerCase()
        const ext = STICKER_EXTS.has(rawExt) ? rawExt : '.jpg'
        return {
          id,
          category,
          name: String(row.name || (category === 'restyle_bg' ? `背景模板 ${idx + 1}` : `服装模板 ${idx + 1}`)).trim(),
          fileName: basename(String(row.url || '').split('?')[0] || `${id}${ext}`),
          source: 'builtin',
          removable: false,
          sizeBytes: 0,
          ext,
          mediaType: 'image',
          tags: Array.isArray(meta.tags) ? meta.tags : [],
          note: typeof meta.note === 'string' ? meta.note : '',
          url: String(row.url).trim(),
        }
      })
  const byCat: Record<PublicAssetCategory, PublicAssetItem[]> = {
    voices: listPublicAssetsByCategory('voices', catalog),
    emotions: listPublicAssetsByCategory('emotions', catalog),
    music: listPublicAssetsByCategory('music', catalog),
    sfx: listPublicAssetsByCategory('sfx', catalog),
    restyle_bg: [
      ...toCloudItems('restyle_bg', Array.isArray(cloudStyle?.scenes) ? cloudStyle!.scenes : []),
      ...listPublicAssetsByCategory('restyle_bg', catalog),
    ],
    restyle_outfit: [
      ...toCloudItems('restyle_outfit', Array.isArray(cloudStyle?.outfits) ? cloudStyle!.outfits : []),
      ...listPublicAssetsByCategory('restyle_outfit', catalog),
    ],
    stickers: listPublicAssetsByCategory('stickers', catalog),
    fonts: listPublicAssetsByCategory('fonts', catalog),
    broll: listPublicAssetsByCategory('broll', catalog),
    intro_outro: listPublicAssetsByCategory('intro_outro', catalog),
    presets: listPublicAssetsByCategory('presets', catalog),
    covers: listPublicAssetsByCategory('covers', catalog),
  }
  const counts = {
    voices: byCat.voices.length,
    emotions: byCat.emotions.length,
    music: byCat.music.length,
    sfx: byCat.sfx.length,
    restyle_bg: byCat.restyle_bg.length,
    restyle_outfit: byCat.restyle_outfit.length,
    stickers: byCat.stickers.length,
    fonts: byCat.fonts.length,
    broll: byCat.broll.length,
    intro_outro: byCat.intro_outro.length,
    presets: byCat.presets.length,
    covers: byCat.covers.length,
    all:
      byCat.voices.length +
      byCat.emotions.length +
      byCat.music.length +
      byCat.sfx.length +
      byCat.restyle_bg.length +
      byCat.restyle_outfit.length +
      byCat.stickers.length +
      byCat.fonts.length +
      byCat.broll.length +
      byCat.intro_outro.length +
      byCat.presets.length +
      byCat.covers.length,
  }
  const items = categoryFilter
    ? byCat[categoryFilter]
    : [
        ...byCat.voices,
        ...byCat.emotions,
        ...byCat.music,
        ...byCat.sfx,
        ...byCat.restyle_bg,
        ...byCat.restyle_outfit,
        ...byCat.stickers,
        ...byCat.fonts,
        ...byCat.broll,
        ...byCat.intro_outro,
        ...byCat.presets,
        ...byCat.covers,
      ]
  return { dirs, counts, items }
}

function expandUserPath(raw: string): string {
  const s = String(raw || '').trim()
  if (!s) return ''
  if (s === '~') return homedir()
  if (s.startsWith('~/')) return join(homedir(), s.slice(2))
  return resolve(s)
}

export function updatePublicAssetMeta(id: string, rawTags: unknown, rawNote: unknown): { id: string; tags: string[]; note: string } {
  const cleanId = String(id || '').trim()
  const tags = Array.isArray(rawTags)
    ? Array.from(new Set(rawTags.map((t) => String(t || '').trim()).filter(Boolean).slice(0, 12)))
    : typeof rawTags === 'string'
      ? Array.from(new Set(rawTags.split(/[,，、\s]+/).map((t) => t.trim()).filter(Boolean).slice(0, 12)))
      : []
  const note = typeof rawNote === 'string' ? rawNote.trim().slice(0, 200) : ''
  const catalog = loadCatalog()
  catalog[cleanId] = { tags, note, updatedAt: Date.now() }
  saveCatalog(catalog)
  return { id: cleanId, tags, note }
}

export function importLocalFileToPublicAssets(opts: {
  sourcePath: string
  category: PublicAssetCategory
  outputName?: string
  tags?: string[]
  note?: string
}) {
  const { category } = opts
  if (category === 'presets') throw new Error('视觉预设不支持文件导入')
  const src = expandUserPath(opts.sourcePath)
  if (!src || !existsSync(src)) throw new Error(`找不到源文件：${opts.sourcePath}`)
  const ext = extname(src).toLowerCase()
  const desiredBase = opts.outputName ? sanitizeFileName(opts.outputName) : ''
  const rawName = desiredBase ? (extname(desiredBase) ? desiredBase : `${desiredBase}${ext}`) : sanitizeFileName(basename(src))
  if (!rawName || !isSupportedExtForCategory(category, rawName)) {
    throw new Error(`不支持的文件格式（${ext || '未知'}），当前分类支持：${allowedExtHint(category)}`)
  }
  const targetDir = getPublicAssetDir(category)
  const { fileName, fullPath } = uniqueDestPath(targetDir, rawName)
  copyFileSync(src, fullPath)
  const itemId = category === 'music' ? `shelf:${fileName}` : `user:${fileName}`
  if ((opts.tags && opts.tags.length > 0) || (opts.note && opts.note.trim())) {
    updatePublicAssetMeta(itemId, opts.tags || [], opts.note || '')
  }
  const summary = buildAllSummary(category)
  const added = summary.items.find((item) => item.id === itemId) || null
  return { added, ...summary }
}

export type ExtractAudioTargetCategory = 'music' | 'sfx' | 'voices' | 'emotions'

function normalizeExtractCategory(raw: unknown): ExtractAudioTargetCategory {
  if (raw === 'sfx' || raw === 'voices' || raw === 'emotions') return raw
  return 'music'
}

export async function extractAudioFromVideoToPublicAssets(opts: {
  sourcePath: string
  category: ExtractAudioTargetCategory
  outputName?: string
  startSec?: number
  durationSec?: number
  mode?: 'full' | 'instrumental'
  tags?: string[]
  note?: string
  ffmpegPath?: string | null
}) {
  const src = expandUserPath(opts.sourcePath)
  if (!src || !existsSync(src)) throw new Error(`找不到源视频文件：${opts.sourcePath}`)
  const ffmpeg = opts.ffmpegPath || 'ffmpeg'
  const category = normalizeExtractCategory(opts.category)
  const outExt = category === 'sfx' ? '.wav' : '.mp3'
  const rawStem = opts.outputName?.trim() || basename(src, extname(src)) || 'extracted-audio'
  const safeStem = sanitizeFileName(rawStem).replace(/\.[^.]+$/, '') || 'extracted-audio'
  const mode: 'full' | 'instrumental' =
    opts.mode === 'instrumental' && (category === 'music' || category === 'sfx') ? 'instrumental' : 'full'
  const suffix = mode === 'instrumental' ? '-伴奏' : ''
  const targetDir = getPublicAssetDir(category)
  const { fileName, fullPath } = uniqueDestPath(targetDir, `${safeStem}${suffix}${outExt}`)

  const buildArgs = (withVocalReduce: boolean): string[] => {
    const args: string[] = ['-hide_banner', '-loglevel', 'error', '-y']
    if (typeof opts.startSec === 'number' && Number.isFinite(opts.startSec) && opts.startSec > 0) {
      args.push('-ss', String(opts.startSec))
    }
    args.push('-i', src)
    if (typeof opts.durationSec === 'number' && Number.isFinite(opts.durationSec) && opts.durationSec > 0) {
      args.push('-t', String(opts.durationSec))
    }
    args.push('-vn')
    if (withVocalReduce) {
      args.push('-af', 'stereotools=mlev=0.015625:slev=1:sbal=0:mmp=0')
    }
    if (category === 'sfx') {
      args.push('-ar', '44100', '-c:a', 'pcm_s16le', fullPath)
    } else if (category === 'voices' || category === 'emotions') {
      args.push('-ac', '1', '-ar', '24000', '-b:a', '128k', fullPath)
    } else {
      args.push('-ac', '2', '-ar', '44100', '-b:a', '192k', fullPath)
    }
    return args
  }

  let modeUsed: 'full' | 'instrumental' = mode
  try {
    await execFileAsync(ffmpeg, buildArgs(mode === 'instrumental'), { timeout: 180_000 })
  } catch (err: any) {
    if (mode === 'instrumental') {
      modeUsed = 'full'
      await execFileAsync(ffmpeg, buildArgs(false), { timeout: 180_000 })
    } else {
      const detail = String(err?.stderr || err?.message || '').trim().slice(-240)
      throw new Error(`从视频提取音频失败${detail ? `：${detail}` : ''}`)
    }
  }

  if (!existsSync(fullPath) || statSync(fullPath).size < 1024) {
    try { if (existsSync(fullPath)) unlinkSync(fullPath) } catch {}
    throw new Error('视频中没有可用音轨，或截取片段过短')
  }

  const itemId = category === 'music' ? `shelf:${fileName}` : `user:${fileName}`
  const defaultNote =
    category === 'voices'
      ? '从视频提取的干声样本，可用于声音克隆或配音音色参考'
      : category === 'emotions'
        ? '从视频提取的配音情感参考音频片段'
        : modeUsed === 'instrumental'
          ? '从视频去人声提取的背景伴奏'
          : '从视频提取的音频'
  const defaultTags =
    category === 'voices'
      ? ['视频提取', '干声样本']
      : category === 'emotions'
        ? ['视频提取', '情感音频参考']
        : modeUsed === 'instrumental'
          ? ['视频提取', '去人声伴奏']
          : ['视频提取']
  const finalTags = opts.tags && opts.tags.length > 0 ? opts.tags : defaultTags
  const finalNote = opts.note?.trim() || defaultNote
  updatePublicAssetMeta(itemId, finalTags, finalNote)

  const summary = buildAllSummary(category)
  const added = summary.items.find((item) => item.id === itemId) || null
  return { added, modeUsed, ...summary }
}

export function registerPublicAssetsRoutes(deps: {
  register: (path: string, handler: (req: any, res: any) => Promise<void> | void) => (() => void) | undefined
  sendJson: (res: any, status: number, body: unknown) => void
  readJson: (req: any) => Promise<any>
  sameOrigin: (req: any) => boolean
  resolveFfmpeg?: () => string | null
  synthesizeVoicePreview?: (opts: { voiceId: string; instruction?: string; text?: string }) => Promise<Buffer>
  fetchCloudStyleLibrary?: () => Promise<{ scenes: Array<{ id: string; name: string; url: string }>; outfits: Array<{ id: string; name: string; url: string }> }>
}) {
  const { register, sendJson, readJson, sameOrigin, resolveFfmpeg, synthesizeVoicePreview, fetchCloudStyleLibrary } = deps
  const disposers: Array<(() => void) | undefined> = []
  let cloudStyleCache: { at: number; data: { scenes: Array<{ id: string; name: string; url: string }>; outfits: Array<{ id: string; name: string; url: string }> } } | null = null
  const getCloudStyle = async () => {
    if (!fetchCloudStyleLibrary) return { scenes: [], outfits: [] }
    if (cloudStyleCache && Date.now() - cloudStyleCache.at < 60_000) return cloudStyleCache.data
    try {
      const data = await fetchCloudStyleLibrary()
      cloudStyleCache = { at: Date.now(), data }
      return data
    } catch {
      return cloudStyleCache?.data || { scenes: [], outfits: [] }
    }
  }
  const buildSummary = async (categoryFilter?: PublicAssetCategory) => {
    const cloud = await getCloudStyle()
    return buildAllSummary(categoryFilter, cloud)
  }

  // 1. 列出公共素材
  disposers.push(
    register('/digital-human-studio/public-assets/list', async (req, res) => {
      if (String(req.method || 'GET').toUpperCase() !== 'GET') {
        sendJson(res, 405, { success: false, error: '用 GET' })
        return
      }
      const parsed = new URL(req.url || '/', 'http://127.0.0.1')
      const catParam = parsed.searchParams.get('category') || 'all'
      const category = catParam === 'all' ? undefined : isValidCategory(catParam) ? catParam : undefined
      if (catParam !== 'all' && !category) {
        sendJson(res, 400, { success: false, error: '无效的素材分类' })
        return
      }
      const data = await buildSummary(category)
      sendJson(res, 200, { success: true, ...data })
    }),
  )

  // 2. 流式读取素材文件（音频支持 Range，图片与字体直出）
  disposers.push(
    register('/digital-human-studio/public-assets/file', async (req, res) => {
      if (String(req.method || 'GET').toUpperCase() !== 'GET') {
        sendJson(res, 405, { success: false, error: '用 GET' })
        return
      }
      const parsed = new URL(req.url || '/', 'http://127.0.0.1')
      const catParam = parsed.searchParams.get('category') || ''
      const id = parsed.searchParams.get('id') || ''
      if (!isValidCategory(catParam) || !id) {
        sendJson(res, 400, { success: false, error: '缺少 category 或 id' })
        return
      }
      const filePath = resolvePublicAssetFile(catParam, id)
      if (!filePath || !existsSync(filePath)) {
        sendJson(res, 404, { success: false, error: '素材文件不存在' })
        return
      }
      const st = statSync(filePath)
      const ext = extname(filePath).toLowerCase()
      const mime = mimeForExt(ext)
      const rangeHeader = String(req.headers?.range || '')
      const supportsRange = catParam === 'music' || catParam === 'sfx' || catParam === 'voices' || catParam === 'emotions' || catParam === 'broll' || VIDEO_EXTS.has(ext)
      if (rangeHeader && supportsRange) {
        const m = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim())
        if (m) {
          const start = m[1] ? Number(m[1]) : 0
          const end = m[2] ? Math.min(Number(m[2]), st.size - 1) : st.size - 1
          if (start >= 0 && start <= end && end < st.size) {
            res.writeHead(206, {
              'Content-Type': mime,
              'Content-Range': `bytes ${start}-${end}/${st.size}`,
              'Accept-Ranges': 'bytes',
              'Content-Length': String(end - start + 1),
              'Cache-Control': 'no-store',
            })
            createReadStream(filePath, { start, end }).pipe(res)
            return
          }
        }
      }
      res.writeHead(200, {
        'Content-Type': mime,
        'Accept-Ranges': 'bytes',
        'Content-Length': String(st.size),
        'Cache-Control': catParam === 'fonts' || catParam === 'stickers' || catParam === 'restyle_bg' || catParam === 'restyle_outfit' || catParam === 'covers' ? 'private, max-age=300' : 'no-store',
      })
      createReadStream(filePath).pipe(res)
    }),
  )

  // 3. 上传素材文件（原始二进制流）
  disposers.push(
    register('/digital-human-studio/public-assets/upload', async (req, res) => {
      if (String(req.method || 'GET').toUpperCase() !== 'POST') {
        sendJson(res, 405, { success: false, error: '用 POST' })
        return
      }
      if (!sameOrigin(req)) {
        sendJson(res, 403, { success: false, error: '跨源请求被拒绝' })
        return
      }
      const catHeader = String(req.headers?.['x-category'] || '').trim()
      if (!isValidCategory(catHeader) || catHeader === 'presets') {
        sendJson(res, 400, { success: false, error: '当前分类不支持文件上传' })
        return
      }
      let rawName = ''
      try {
        rawName = decodeURIComponent(String(req.headers?.['x-file-name'] || ''))
      } catch {
        rawName = String(req.headers?.['x-file-name'] || '')
      }
      const safeName = sanitizeFileName(rawName)
      if (!safeName || !isSupportedExtForCategory(catHeader, safeName)) {
        sendJson(res, 400, {
          success: false,
          error: `不支持的文件格式，当前分类支持：${allowedExtHint(catHeader)}`,
        })
        return
      }
      const maxBytes = catHeader === 'broll' || catHeader === 'intro_outro' ? MAX_VIDEO_UPLOAD_BYTES : MAX_UPLOAD_BYTES
      let buf: Buffer
      try {
        buf = await readRawBody(req, maxBytes)
      } catch (err: any) {
        sendJson(res, 413, { success: false, error: String(err?.message || '上传失败') })
        return
      }
      if (!buf.length) {
        sendJson(res, 400, { success: false, error: '文件内容为空' })
        return
      }
      const targetDir = getPublicAssetDir(catHeader)
      const { fileName, fullPath } = uniqueDestPath(targetDir, safeName)
      writeFileSync(fullPath, buf)
      const summary = await buildSummary(catHeader)
      const added =
        summary.items.find((item) => item.id === `user:${fileName}` || item.id === `shelf:${fileName}`) || null
      sendJson(res, 200, { success: true, added, ...summary })
    }),
  )

  // 3b. 保存自定义视觉预设（花字 + 色卡）
  disposers.push(
    register('/digital-human-studio/public-assets/preset/save', async (req, res) => {
      if (String(req.method || 'GET').toUpperCase() !== 'POST') {
        sendJson(res, 405, { success: false, error: '用 POST' })
        return
      }
      if (!sameOrigin(req)) {
        sendJson(res, 403, { success: false, error: '跨源请求被拒绝' })
        return
      }
      const body = await readJson(req)
      const name = String(body?.name || '').trim().slice(0, 48)
      if (!name) {
        sendJson(res, 400, { success: false, error: '请填写预设名称' })
        return
      }
      const existingId = typeof body?.id === 'string' && body.id.startsWith('user:preset-') ? body.id : ''
      const id = existingId || `user:preset-${Date.now().toString(36)}`
      const rawTags: unknown[] = Array.isArray(body?.tags) ? body.tags : []
      const tags = Array.from(
        new Set(
          rawTags
            .map((t) => String(t || '').trim())
            .filter(Boolean)
            .slice(0, 12),
        ),
      )
      const note = typeof body?.note === 'string' ? body.note.trim().slice(0, 200) : ''
      const preset: VisualPresetConfig = {
        bg: sanitizeHexColor(body?.preset?.bg, '#ffffff'),
        surface: sanitizeHexColor(body?.preset?.surface, '#f3f4f6'),
        text: sanitizeHexColor(body?.preset?.text, '#111827'),
        accent: sanitizeHexColor(body?.preset?.accent, '#2563eb'),
        titleStyle: String(body?.preset?.titleStyle || '粗黑大字 + 主题高亮').trim().slice(0, 60),
        sampleHeadline: String(body?.preset?.sampleHeadline || '短视频爆款标题效果预览').trim().slice(0, 60),
      }
      const list = loadCustomPresets()
      const idx = list.findIndex((p) => p.id === id)
      const record: StoredPreset = { id, name, tags, note, preset, updatedAt: Date.now() }
      if (idx >= 0) list[idx] = record
      else list.unshift(record)
      saveCustomPresets(list)
      const summary = buildAllSummary('presets')
      sendJson(res, 200, { success: true, id, ...summary })
    }),
  )

  // 3c. 保存自定义公共音色（云端预设/共享 voiceId）
  disposers.push(
    register('/digital-human-studio/public-assets/voice/save', async (req, res) => {
      if (String(req.method || 'GET').toUpperCase() !== 'POST') {
        sendJson(res, 405, { success: false, error: '用 POST' })
        return
      }
      if (!sameOrigin(req)) {
        sendJson(res, 403, { success: false, error: '跨源请求被拒绝' })
        return
      }
      const body = await readJson(req)
      const name = String(body?.name || '').trim().slice(0, 48)
      const voiceId = String(body?.voiceId || body?.voice?.voiceId || '').trim().slice(0, 120)
      if (!name) {
        sendJson(res, 400, { success: false, error: '请填写音色名称' })
        return
      }
      if (!voiceId) {
        sendJson(res, 400, { success: false, error: '请填写云端音色 ID（voiceId）' })
        return
      }
      const existingId = typeof body?.id === 'string' && body.id.startsWith('user:voice-') ? body.id : ''
      const id = existingId || `user:voice-${Date.now().toString(36)}`
      const rawSex = String(body?.sex || body?.voice?.sex || '通用').trim()
      const sex: '男' | '女' | '通用' = rawSex === '男' ? '男' : rawSex === '女' ? '女' : '通用'
      const instruction = String(body?.instruction || body?.voice?.instruction || '自然口播语气，清晰流畅，不要播音腔。').trim().slice(0, 200)
      const rawTags: unknown[] = Array.isArray(body?.tags) ? body.tags : []
      const tags = Array.from(
        new Set(
          rawTags
            .map((t) => String(t || '').trim())
            .filter(Boolean)
            .slice(0, 12),
        ),
      )
      const note = typeof body?.note === 'string' && body.note.trim() ? body.note.trim().slice(0, 200) : instruction
      const list = listCustomPublicVoices()
      const idx = list.findIndex((v) => v.id === id)
      const record: StoredVoice = {
        id,
        name,
        tags: tags.length ? tags : [sex === '通用' ? '公共音色' : `${sex}声`, '自定义音色'],
        note,
        voice: { voiceId, sex, instruction, kind: 'preset' },
        updatedAt: Date.now(),
      }
      if (idx >= 0) list[idx] = record
      else list.unshift(record)
      saveCustomVoices(list)
      const summary = buildAllSummary('voices')
      sendJson(res, 200, { success: true, id, ...summary })
    }),
  )

  // 3d. 在线合成并缓存公共音色试听音频
  disposers.push(
    register('/digital-human-studio/public-assets/voice/preview', async (req, res) => {
      if (String(req.method || 'GET').toUpperCase() !== 'POST') {
        sendJson(res, 405, { success: false, error: '用 POST' })
        return
      }
      if (!sameOrigin(req)) {
        sendJson(res, 403, { success: false, error: '跨源请求被拒绝' })
        return
      }
      const body = await readJson(req)
      const id = String(body?.id || '').trim()
      if (!id) {
        sendJson(res, 400, { success: false, error: '缺少音色 id' })
        return
      }
      const allVoices = listPublicAssetsByCategory('voices')
      const target = allVoices.find((v) => v.id === id)
      if (!target) {
        sendJson(res, 404, { success: false, error: '找不到该公共音色' })
        return
      }
      if (target.voice?.kind === 'sample' && target.url) {
        sendJson(res, 200, { success: true, url: target.url, cached: true })
        return
      }
      const previewPath = voicePreviewFilePath(id)
      const force = Boolean(body?.force)
      if (!force && existsSync(previewPath) && safeFileSize(previewPath) > 512) {
        sendJson(res, 200, { success: true, url: makeAssetUrl('voices', id), cached: true })
        return
      }
      if (!synthesizeVoicePreview || !target.voice?.voiceId) {
        sendJson(res, 400, { success: false, error: '当前音色暂不支持在线试听，请先登录 XiaocongAPI 或上传本地音频样本' })
        return
      }
      try {
        const sampleText = String(body?.text || '').trim() || `你好，我是${target.name}，这是公共音色试听效果，自然清晰，适合短视频口播。`
        const audioBuf = await synthesizeVoicePreview({
          voiceId: target.voice.voiceId,
          instruction: target.voice.instruction || target.note,
          text: sampleText,
        })
        if (!audioBuf || audioBuf.length < 512) {
          sendJson(res, 500, { success: false, error: '试听音频生成失败，请稍后重试' })
          return
        }
        if (!existsSync(VOICE_PREVIEWS_DIR)) mkdirSync(VOICE_PREVIEWS_DIR, { recursive: true })
        writeFileSync(previewPath, audioBuf)
        sendJson(res, 200, { success: true, url: `${makeAssetUrl('voices', id)}&t=${Date.now()}`, cached: false })
      } catch (err: any) {
        sendJson(res, 400, { success: false, error: String(err?.message || '生成试听音频失败') })
      }
    }),
  )

  // 3e. 保存自定义配音情感参考预设
  disposers.push(
    register('/digital-human-studio/public-assets/emotion/save', async (req, res) => {
      if (String(req.method || 'GET').toUpperCase() !== 'POST') {
        sendJson(res, 405, { success: false, error: '用 POST' })
        return
      }
      if (!sameOrigin(req)) {
        sendJson(res, 403, { success: false, error: '跨源请求被拒绝' })
        return
      }
      const body = await readJson(req)
      const name = String(body?.name || '').trim().slice(0, 48)
      const instruction = String(body?.instruction || body?.emotion?.instruction || '').trim().slice(0, 260)
      if (!name) {
        sendJson(res, 400, { success: false, error: '请填写情感参考名称' })
        return
      }
      if (!instruction) {
        sendJson(res, 400, { success: false, error: '请填写配音语气与情绪指导词' })
        return
      }
      const existingId = typeof body?.id === 'string' && body.id.startsWith('user:emo-') ? body.id : ''
      const id = existingId || `user:emo-${Date.now().toString(36)}`
      const tone = String(body?.tone || body?.emotion?.tone || '自定义情绪').trim().slice(0, 24)
      const emoWeights = sanitizeEmoWeights(body?.emoWeights || body?.emotion?.emoWeights)
      const rawTags: unknown[] = Array.isArray(body?.tags) ? body.tags : []
      const tags = Array.from(
        new Set(
          rawTags
            .map((t) => String(t || '').trim())
            .filter(Boolean)
            .slice(0, 12),
        ),
      )
      const note = typeof body?.note === 'string' ? body.note.trim().slice(0, 200) : ''
      const list = listCustomPublicEmotions()
      const idx = list.findIndex((e) => e.id === id)
      const record: StoredEmotion = {
        id,
        name,
        tags: tags.length ? tags : [tone],
        note: note || instruction,
        emotion: { instruction, tone, emoWeights, kind: 'preset' },
        updatedAt: Date.now(),
      }
      if (idx >= 0) list[idx] = record
      else list.unshift(record)
      saveCustomEmotions(list)
      const summary = buildAllSummary('emotions')
      sendJson(res, 200, { success: true, id, ...summary })
    }),
  )

  // 4. 更新标签与备注
  disposers.push(
    register('/digital-human-studio/public-assets/meta', async (req, res) => {
      if (String(req.method || 'GET').toUpperCase() !== 'POST') {
        sendJson(res, 405, { success: false, error: '用 POST' })
        return
      }
      if (!sameOrigin(req)) {
        sendJson(res, 403, { success: false, error: '跨源请求被拒绝' })
        return
      }
      const body = await readJson(req)
      const id = typeof body?.id === 'string' ? body.id.trim() : ''
      if (!id) {
        sendJson(res, 400, { success: false, error: '缺少素材 id' })
        return
      }
      const rawTags: unknown[] = Array.isArray(body?.tags) ? body.tags : []
      const tags = Array.from(
        new Set(
          rawTags
            .map((t) => String(t || '').trim())
            .filter(Boolean)
            .slice(0, 12),
        ),
      )
      const note = typeof body?.note === 'string' ? body.note.trim().slice(0, 200) : ''
      const catalog = loadCatalog()
      catalog[id] = { tags, note, updatedAt: Date.now() }
      saveCatalog(catalog)
      sendJson(res, 200, { success: true, id, tags, note })
    }),
  )

  // 5. 删除自定义素材（禁止删除内置素材）
  disposers.push(
    register('/digital-human-studio/public-assets/delete', async (req, res) => {
      if (String(req.method || 'GET').toUpperCase() !== 'POST') {
        sendJson(res, 405, { success: false, error: '用 POST' })
        return
      }
      if (!sameOrigin(req)) {
        sendJson(res, 403, { success: false, error: '跨源请求被拒绝' })
        return
      }
      const body = await readJson(req)
      const category = body?.category
      const id = typeof body?.id === 'string' ? body.id.trim() : ''
      if (!isValidCategory(category) || !id) {
        sendJson(res, 400, { success: false, error: '缺少 category 或 id' })
        return
      }
      if (category === 'presets') {
        if (!id.startsWith('user:')) {
          sendJson(res, 400, { success: false, error: '内置视觉预设不可删除' })
          return
        }
        const list = loadCustomPresets()
        const next = list.filter((p) => p.id !== id)
        if (next.length === list.length) {
          sendJson(res, 404, { success: false, error: '预设不存在' })
          return
        }
        saveCustomPresets(next)
        const catalog = loadCatalog()
        if (catalog[id]) {
          delete catalog[id]
          saveCatalog(catalog)
        }
        const summary = buildAllSummary('presets')
        sendJson(res, 200, { success: true, ...summary })
        return
      }
      if (category === 'voices' && id.startsWith('user:voice-')) {
        const list = listCustomPublicVoices()
        const next = list.filter((v) => v.id !== id)
        if (next.length === list.length) {
          sendJson(res, 404, { success: false, error: '音色不存在' })
          return
        }
        saveCustomVoices(next)
        try {
          const pv = voicePreviewFilePath(id)
          if (existsSync(pv)) unlinkSync(pv)
        } catch {}
        const catalog = loadCatalog()
        if (catalog[id]) {
          delete catalog[id]
          saveCatalog(catalog)
        }
        const summary = buildAllSummary('voices')
        sendJson(res, 200, { success: true, ...summary })
        return
      }
      if (category === 'emotions' && id.startsWith('user:emo-')) {
        const list = listCustomPublicEmotions()
        const next = list.filter((e) => e.id !== id)
        if (next.length === list.length) {
          sendJson(res, 404, { success: false, error: '情感参考不存在' })
          return
        }
        saveCustomEmotions(next)
        const catalog = loadCatalog()
        if (catalog[id]) {
          delete catalog[id]
          saveCatalog(catalog)
        }
        const summary = buildAllSummary('emotions')
        sendJson(res, 200, { success: true, ...summary })
        return
      }
      const isUserMusic = category === 'music' && id.startsWith('shelf:')
      if (!id.startsWith('user:') && !isUserMusic) {
        sendJson(res, 400, { success: false, error: '内置素材不可删除' })
        return
      }
      const fileName = basename(id.replace(/^(user|shelf):/, ''))
      const userDir = resolve(getPublicAssetDir(category))
      const fullPath = resolve(userDir, fileName)
      if (!isPathInside(userDir, fullPath) || !existsSync(fullPath)) {
        sendJson(res, 404, { success: false, error: '素材文件不存在' })
        return
      }
      unlinkSync(fullPath)
      const catalog = loadCatalog()
      if (catalog[id]) {
        delete catalog[id]
        saveCatalog(catalog)
      }
      const summary = await buildSummary(category)
      sendJson(res, 200, { success: true, ...summary })
    }),
  )

  // 5b. 从视频提取音频（BGM 或音效，支持完整原声 / 去人声伴奏 + 起止时间截取）
  disposers.push(
    register('/digital-human-studio/public-assets/extract-audio', async (req, res) => {
      if (String(req.method || 'GET').toUpperCase() !== 'POST') {
        sendJson(res, 405, { success: false, error: '用 POST' })
        return
      }
      if (!sameOrigin(req)) {
        sendJson(res, 403, { success: false, error: '跨源请求被拒绝' })
        return
      }
      const ffmpegPath = resolveFfmpeg ? resolveFfmpeg() : null
      const ct = String(req.headers?.['content-type'] || '').toLowerCase()
      if (ct.includes('application/json')) {
        try {
          const body = await readJson(req)
          const category = normalizeExtractCategory(body?.category)
          const result = await extractAudioFromVideoToPublicAssets({
            sourcePath: String(body?.sourcePath || ''),
            category,
            outputName: typeof body?.outputName === 'string' ? body.outputName : undefined,
            startSec: body?.startSec !== undefined && body?.startSec !== '' ? Number(body.startSec) : undefined,
            durationSec: body?.durationSec !== undefined && body?.durationSec !== '' ? Number(body.durationSec) : undefined,
            mode: body?.mode === 'instrumental' ? 'instrumental' : 'full',
            tags: Array.isArray(body?.tags) ? body.tags : undefined,
            note: typeof body?.note === 'string' ? body.note : undefined,
            ffmpegPath,
          })
          sendJson(res, 200, { success: true, ...result })
        } catch (err: any) {
          sendJson(res, 400, { success: false, error: String(err?.message || '提取音频失败') })
        }
        return
      }

      const decodeHdr = (key: string) => {
        const raw = String(req.headers?.[key] || '')
        try { return decodeURIComponent(raw) } catch { return raw }
      }
      const category = normalizeExtractCategory(decodeHdr('x-category'))
      const rawName = sanitizeFileName(decodeHdr('x-file-name') || 'video.mp4')
      const outputName = decodeHdr('x-output-name').trim() || basename(rawName, extname(rawName))
      const mode = decodeHdr('x-mode') === 'instrumental' ? 'instrumental' : 'full'
      const startRaw = decodeHdr('x-start-sec').trim()
      const durRaw = decodeHdr('x-duration-sec').trim()
      const startSec = startRaw ? Number(startRaw) : undefined
      const durationSec = durRaw ? Number(durRaw) : undefined
      const tags = decodeHdr('x-tags').split(/[,，、\s]+/).map((t) => t.trim()).filter(Boolean)
      const note = decodeHdr('x-note').trim()

      let buf: Buffer
      try {
        buf = await readRawBody(req, MAX_VIDEO_UPLOAD_BYTES)
      } catch (err: any) {
        sendJson(res, 413, { success: false, error: String(err?.message || '视频文件过大（最大 150MB）') })
        return
      }
      if (!buf.length) {
        sendJson(res, 400, { success: false, error: '视频文件为空' })
        return
      }
      const tmpDir = mkdtempSync(join(tmpdir(), 'dsh-pub-extract-'))
      const tmpVideo = join(tmpDir, rawName || 'input.mp4')
      try {
        writeFileSync(tmpVideo, buf)
        const result = await extractAudioFromVideoToPublicAssets({
          sourcePath: tmpVideo,
          category,
          outputName,
          startSec,
          durationSec,
          mode,
          tags,
          note,
          ffmpegPath,
        })
        sendJson(res, 200, { success: true, ...result })
      } catch (err: any) {
        sendJson(res, 500, { success: false, error: String(err?.message || '从视频提取音频失败') })
      } finally {
        try { rmSync(tmpDir, { recursive: true, force: true }) } catch {}
      }
    }),
  )

  // 6. 在 Finder 中打开本地目录
  disposers.push(
    register('/digital-human-studio/public-assets/open-folder', async (req, res) => {
      if (String(req.method || 'GET').toUpperCase() !== 'POST') {
        sendJson(res, 405, { success: false, error: '用 POST' })
        return
      }
      if (!sameOrigin(req)) {
        sendJson(res, 403, { success: false, error: '跨源请求被拒绝' })
        return
      }
      const body = await readJson(req)
      const category = isValidCategory(body?.category) ? body.category : 'music'
      const dir = getPublicAssetDir(category)
      try {
        await execFileAsync('open', [dir])
        sendJson(res, 200, { success: true, dir })
      } catch (err: any) {
        sendJson(res, 500, { success: false, error: String(err?.message || '打开目录失败'), dir })
      }
    }),
  )

  return disposers
}
