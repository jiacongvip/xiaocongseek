import { existsSync, readdirSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export type MixcutMusic = {
  id:
    | 'lively'
    | 'steady'
    | 'story_startup'
    | 'story_betrayal'
    | 'story_monologue'
    | 'story_memory'
    | 'story_hardship'
    | 'story_mentor'
    | 'story_ambition'
  name: string
  file: string
  /** Timeline gain under the voice. */
  volume: number
  /** Mood & usage note shown in Public Assets & BGM pickers. */
  note?: string
  /** Search keywords for mood matching. */
  keywords?: string[]
}

/** Original beds shipped with the plugin. Customers pick by the plain name. */
export const MIXCUT_MUSIC: MixcutMusic[] = [
  { id: 'lively', name: '热闹一点', file: 'lively.mp3', volume: 0.45, note: '轻快热闹 · 适合干货/步骤/资讯', keywords: ['热闹', '轻快', '欢快', '无歌词', '干货'] },
  { id: 'steady', name: '稳一点', file: 'steady.mp3', volume: 0.45, note: '稳重舒缓 · 适合口播/深度拆解', keywords: ['稳', '舒缓', '安静', '无歌词', '口播'] },
  { id: 'story_startup', name: '创业史 · 温暖叙事', file: 'story_startup.mp3', volume: 0.38, note: '人设故事 · 温暖走心创业历程 / 成长叙事', keywords: ['创业', '创业史', '温暖', '叙事', '人设', '故事', '成长', '面会菜'] },
  { id: 'story_betrayal', name: '背叛 · 伤感弦乐', file: 'story_betrayal.mp3', volume: 0.36, note: '人设故事 · 信任崩塌 / 合伙散场 / 失落低谷', keywords: ['背叛', '伤感', '弦乐', '失落', '低谷', '合伙', '人设', '故事'] },
  { id: 'story_monologue', name: '内心独白 · 沉静钢琴', file: 'story_monologue.mp3', volume: 0.36, note: '人设故事 · 深夜独白 / 真诚剖白 / 走心反思', keywords: ['内心独白', '独白', '钢琴', '沉静', '走心', '反思', '安静', '人设'] },
  { id: 'story_memory', name: '故事回忆 · 湖畔钢琴', file: 'story_memory.mp3', volume: 0.36, note: '人设故事 · 往事回忆 / 青春怀旧 / 温柔倾诉', keywords: ['回忆', '故事回忆', '湖畔', '钢琴', '怀旧', '往事', '温柔', '贝加尔湖'] },
  { id: 'story_hardship', name: '苦难经历 · 深情提琴', file: 'story_hardship.mp3', volume: 0.36, note: '人设故事 · 负债低谷 / 咬牙硬扛 / 苦尽甘来', keywords: ['苦难', '苦难经历', '提琴', '悲伤', '深情', '低谷', '逆袭', '人设'] },
  { id: 'story_mentor', name: '贵人相助 · 史诗压迫', file: 'story_mentor.mp3', volume: 0.38, note: '人设故事 · 命运转折 / 贵人指路 / 破局高光', keywords: ['贵人', '贵人相助', '史诗', '压迫', '转折', '高光', '大气', '诸神降临'] },
  { id: 'story_ambition', name: '励志激情 · 凌云燃曲', file: 'story_ambition.mp3', volume: 0.40, note: '人设故事 · 逆风翻盘 / 热血冲锋 / 励志结尾', keywords: ['励志', '激情', '燃曲', '热血', '翻盘', '凌云', '正能量', '励志激情'] },
]

export function musicChoiceMenu(): string {
  return '热闹一点 / 稳一点 / 创业史 / 背叛 / 内心独白 / 故事回忆 / 苦难经历 / 贵人相助 / 励志激情 / 先不要'
}

export function pickMixcutMusic(wanted = ''): MixcutMusic | 'none' | undefined {
  const key = String(wanted || '').trim()
  if (!key) return undefined
  if (/先不要|不要音乐|不用音乐|别放音乐|无音乐|^不要$|^不用$|^none$/i.test(key)) return 'none'
  const lower = key.toLowerCase()
  if (lower === 'lively' || key.includes('热闹')) return MIXCUT_MUSIC[0]
  if (lower === 'steady' || key.includes('稳一点') || key === '稳') return MIXCUT_MUSIC[1]
  return MIXCUT_MUSIC.find(
    item =>
      item.id === lower
      || item.name === key
      || item.name.includes(key)
      || (item.keywords || []).some(k => key.includes(k)),
  )
}

export function mixcutMusicFile(item: MixcutMusic): string {
  return join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'music', item.file)
}

export function mixcutMusicReady(item: MixcutMusic): boolean {
  return existsSync(mixcutMusicFile(item))
}

const AUDIO_EXT = new Set(['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac'])

export type MusicHit = {
  name: string
  path: string
  source: 'builtin' | 'shelf' | 'cabinet'
  note: string
  score: number
}

export type MusicCandidate = {
  name: string
  path: string
  note?: string
}

/** Local shelf the shop can drop its own tracks into. Not the internet. */
export function mixcutMusicShelf(): string {
  return join(homedir(), '.dsh', 'music')
}

function moodWords(query: string): string[] {
  const text = query.toLowerCase()
  const words = new Set<string>()
  const add = (group: string[]) => { for (const word of group) words.add(word) }
  if (/热闹|欢快|轻快|活泼|带劲|upbeat|lively|happy/.test(text)) add(['热闹', '欢快', '轻快', '活泼', 'lively', 'upbeat'])
  if (/稳|舒缓|安静|轻柔|calm|steady|soft/.test(text)) add(['稳', '舒缓', '安静', 'steady', 'calm'])
  for (const part of text.split(/[\s,，、/]+/)) {
    const token = part.trim()
    if (token) words.add(token)
  }
  return [...words]
}

function scoreMusic(name: string, note: string, query: string): number {
  const hay = `${name} ${note}`.toLowerCase()
  const words = moodWords(query)
  if (words.length === 0) return 1
  let score = 0
  for (const word of words) {
    if (hay.includes(word)) score += 3
  }
  return score
}

function walkAudio(root: string, depth: number, out: MusicCandidate[]): void {
  if (depth < 0 || out.length >= 200 || !existsSync(root)) return
  let names: string[] = []
  try { names = readdirSync(root) } catch { return }
  for (const name of names) {
    if (name.startsWith('.')) continue
    const path = join(root, name)
    let info: ReturnType<typeof statSync>
    try { info = statSync(path) } catch { continue }
    if (info.isDirectory()) walkAudio(path, depth - 1, out)
    else if (AUDIO_EXT.has(extname(name).toLowerCase())) out.push({ name, path })
    if (out.length >= 200) return
  }
}

export function isSupportedAudioExt(filename: string): boolean {
  return AUDIO_EXT.has(extname(String(filename || '')).toLowerCase())
}

/**
 * Find a bed from the two shipped tracks, ~/.dsh/music, and this company's audio cabinet.
 * Does not search or download from the internet.
 */
export function findMixcutMusic(query = '', cabinet: MusicCandidate[] = [], limit = 12): {
  query: string
  shelf: string
  recommended: MusicHit | null
  hits: MusicHit[]
} {
  const hits: MusicHit[] = []
  for (const item of MIXCUT_MUSIC) {
    const path = mixcutMusicFile(item)
    if (!existsSync(path)) continue
    const note = item.note || (item.id === 'lively' ? '热闹 轻快 无歌词' : '稳 舒缓 无歌词')
    const searchNote = `${note} ${(item.keywords || []).join(' ')}`.trim()
    hits.push({ name: item.name, path, source: 'builtin', note, score: scoreMusic(item.name, searchNote, query) })
  }
  const shelf: MusicCandidate[] = []
  walkAudio(mixcutMusicShelf(), 2, shelf)
  for (const item of shelf) {
    const note = '曲库'
    const base = scoreMusic(item.name, note, query)
    hits.push({ name: basename(item.name), path: item.path, source: 'shelf', note, score: base > 0 ? base + 1 : 0 })
  }
  for (const item of cabinet) {
    if (!item.path || !existsSync(item.path)) continue
    const note = String(item.note || '素材柜')
    const base = scoreMusic(item.name, `${note} 素材柜`, query)
    hits.push({ name: item.name, path: item.path, source: 'cabinet', note, score: base > 0 ? base + 1 : 0 })
  }
  hits.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, 'zh'))
  const recommended = hits.find(item => item.score > 0) ?? null
  const cap = Math.max(1, Math.min(200, Number(limit) || 12))
  return { query: query.trim(), shelf: mixcutMusicShelf(), recommended, hits: hits.slice(0, cap) }
}
