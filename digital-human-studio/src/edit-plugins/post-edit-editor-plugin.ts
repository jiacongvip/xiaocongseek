import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, extname, join, resolve } from 'node:path'
import { isPathInside } from '../platform.js'
import type { EditSubtitleItem, ScopedAssetPool, StoryboardIR, StoryboardShotIR } from './storyboard-ir.js'
import { getEditTemplateManifest } from './storyboard-ir.js'

export interface PostEditProjectSnapshot {
  version: string
  runId: string
  spaceId: string
  templateId: string
  templateLabel: string
  sourceVideoPath: string
  outputVideoPath?: string
  durationSec: number
  topTitle: string
  bottomTitle: string
  bgmEnabled: boolean
  bgmMode: 'auto' | 'custom' | 'off'
  bgmId?: string
  bgmPath?: string
  bgmName?: string
  bgmVolume: number
  removeSilence: boolean
  exportJianyingDraft: boolean
  storyboard: StoryboardIR
  updatedAt: number
}

export interface EditableLayoutOption {
  id: string
  label: string
  shortLabel: string
  description: string
}

const LAYOUT_LABELS: Record<string, { label: string; shortLabel: string }> = {
  hook_sticker: { label: '开场抠像贴纸', shortLabel: '抠像贴纸' },
  studio_clean: { label: '干净口播镜头', shortLabel: '干净口播' },
  chapter_card: { label: '杂志章节分点卡', shortLabel: '章节卡片' },
  data_metric: { label: '数据大字冲击', shortLabel: '数据大字' },
  broll_ambient: { label: '氛围空镜 + 抠像人像', shortLabel: '空镜混剪' },
  hollow_behind: { label: '背后镂空大字', shortLabel: '背后大字' },
  paper_vertical: { label: '揉皱纸竖排 + 圆框画中画', shortLabel: '竖排画中画' },
  warning_split: { label: '半调撕纸避坑警示', shortLabel: '撕纸警示' },
  beige_cards: { label: '米白要点卡片', shortLabel: '要点卡片' },
  material_showcase: { label: '实拍素材拍立得', shortLabel: '实拍展示' },
  outro_brand: { label: '结尾行动引导', shortLabel: '结尾收口' },
}

export function listEditableLayouts(templateId: string): EditableLayoutOption[] {
  const manifest = getEditTemplateManifest(templateId)
  return manifest.supportedLayouts.map(id => ({
    id,
    label: LAYOUT_LABELS[id]?.label || id,
    shortLabel: LAYOUT_LABELS[id]?.shortLabel || id,
    description: manifest.layoutDescriptions[id] || '',
  }))
}

function editProjectsDir(): string {
  const dir = join(homedir(), '.dsh', 'digital-human-assets', 'quick-build', 'edit-projects')
  mkdirSync(dir, { recursive: true })
  return dir
}

export function editUploadsDir(): string {
  const dir = join(homedir(), '.dsh', 'digital-human-assets', 'quick-build', 'edit-uploads')
  mkdirSync(dir, { recursive: true })
  return dir
}

function safeKey(raw: string): string {
  return String(raw || '').replace(/[^a-zA-Z0-9._-]/g, '_')
}

export function savePostEditProjectSnapshot(snapshot: PostEditProjectSnapshot, versionKey?: string): string {
  const dir = editProjectsDir()
  const ver = safeKey(versionKey || snapshot.version || 'latest')
  const rid = safeKey(snapshot.runId)
  const payload = JSON.stringify({ ...snapshot, version: versionKey || snapshot.version, updatedAt: Date.now() }, null, 2)
  const verPath = join(dir, `${rid}__${ver}.json`)
  const latestPath = join(dir, `${rid}__latest.json`)
  writeFileSync(verPath, payload, 'utf8')
  writeFileSync(latestPath, payload, 'utf8')
  return verPath
}

export function savePendingPostEditSnapshot(runId: string, taskId: string, snapshot: PostEditProjectSnapshot): void {
  const dir = editProjectsDir()
  const file = join(dir, `${safeKey(runId)}__pending_${safeKey(taskId)}.json`)
  writeFileSync(file, JSON.stringify({ ...snapshot, updatedAt: Date.now() }, null, 2), 'utf8')
}

export function finalizePendingPostEditSnapshot(
  runId: string,
  taskId: string,
  finalVersion: string,
  outputVideoPath: string,
): PostEditProjectSnapshot | null {
  const dir = editProjectsDir()
  const pendingFile = join(dir, `${safeKey(runId)}__pending_${safeKey(taskId)}.json`)
  if (!existsSync(pendingFile)) return null
  try {
    const raw = JSON.parse(readFileSync(pendingFile, 'utf8')) as PostEditProjectSnapshot
    const finalized: PostEditProjectSnapshot = {
      ...raw,
      version: finalVersion,
      outputVideoPath,
      updatedAt: Date.now(),
    }
    savePostEditProjectSnapshot(finalized, finalVersion)
    return finalized
  } catch {
    return null
  }
}

export function loadPostEditProjectSnapshot(runId: string, versionKey?: string): PostEditProjectSnapshot | null {
  const dir = editProjectsDir()
  const rid = safeKey(runId)
  const candidates: string[] = []
  if (versionKey) candidates.push(join(dir, `${rid}__${safeKey(versionKey)}.json`))
  candidates.push(join(dir, `${rid}__latest.json`))
  for (const fp of candidates) {
    if (!existsSync(fp)) continue
    try {
      const parsed = JSON.parse(readFileSync(fp, 'utf8')) as PostEditProjectSnapshot
      if (parsed && parsed.storyboard && Array.isArray(parsed.storyboard.shots)) {
        return parsed
      }
    } catch {
      // ignore corrupted snapshot and try fallback
    }
  }
  return null
}

/**
 * 为历史已渲染但尚未保存快照的成片自动构建可编辑分镜结构，保证旧版本也能直接点「编辑成片」。
 */
export function buildFallbackEditableSnapshot(opts: {
  runId: string
  spaceId: string
  version: string
  templateId: string
  templateLabel: string
  sourceVideoPath: string
  outputVideoPath?: string
  durationSec: number
  topTitle: string
  bottomTitle: string
  subtitles: EditSubtitleItem[]
  bgmEnabled: boolean
  removeSilence: boolean
  exportJianyingDraft: boolean
  assetPool?: ScopedAssetPool
}): PostEditProjectSnapshot {
  const manifest = getEditTemplateManifest(opts.templateId)
  const dur = Math.max(4, Number(opts.durationSec || 30))
  const subs = Array.isArray(opts.subtitles) ? opts.subtitles : []
  const isCollage = manifest.supportedLayouts.length > 1
  const shotCount = isCollage ? Math.max(4, Math.min(12, Math.round(dur / 6.5))) : Math.max(3, Math.min(8, Math.round(dur / 8)))
  const cycleLayouts = isCollage
    ? ['hook_sticker', 'studio_clean', 'chapter_card', 'studio_clean', 'data_metric', 'broll_ambient', 'paper_vertical', 'studio_clean', 'beige_cards', 'warning_split', 'studio_clean', 'outro_brand']
    : ['studio_clean']

  const shots: StoryboardShotIR[] = []
  const segDur = dur / shotCount
  for (let i = 0; i < shotCount; i += 1) {
    const start = Number((i * segDur).toFixed(2))
    const end = Number((i === shotCount - 1 ? dur : (i + 1) * segDur).toFixed(2))
    const segSubs = subs.filter(s => Number(s.start) < end && Number(s.end) > start)
    const firstText = String(segSubs[0]?.text || '').trim()
    const headline = i === 0
      ? (opts.topTitle || firstText.slice(0, 12) || '核心观点')
      : (firstText.slice(0, 12) || `片段 ${String(i + 1).padStart(2, '0')}`)
    const layout = isCollage
      ? (i === 0 ? 'hook_sticker' : i === shotCount - 1 ? 'outro_brand' : cycleLayouts[i % cycleLayouts.length])
      : 'studio_clean'

    const sticker = (isCollage && (layout === 'hook_sticker' || layout === 'outro_brand') && opts.assetPool?.stickers?.length)
      ? opts.assetPool.stickers[i % opts.assetPool.stickers.length]
      : undefined
    const broll = (isCollage && layout === 'broll_ambient' && opts.assetPool?.broll?.length)
      ? opts.assetPool.broll[i % opts.assetPool.broll.length]
      : undefined
    const compImg = (isCollage && layout === 'material_showcase' && opts.assetPool?.company_images?.length)
      ? opts.assetPool.company_images[i % opts.assetPool.company_images.length]
      : undefined

    shots.push({
      index: i + 1,
      layout,
      start,
      end,
      headline,
      lines: segSubs.slice(0, 3).map(s => String(s.text || '').trim()).filter(Boolean),
      ...(sticker ? { sticker_path: sticker.path, sticker_name: sticker.name } : {}),
      ...(broll ? { broll_path: broll.path, broll_name: broll.name } : {}),
      ...(compImg ? { company_img_path: compImg.path, company_img_name: compImg.name } : {}),
    })
  }

  return {
    version: opts.version,
    runId: opts.runId,
    spaceId: opts.spaceId,
    templateId: opts.templateId,
    templateLabel: opts.templateLabel,
    sourceVideoPath: opts.sourceVideoPath,
    outputVideoPath: opts.outputVideoPath,
    durationSec: dur,
    topTitle: opts.topTitle,
    bottomTitle: opts.bottomTitle,
    bgmEnabled: opts.bgmEnabled,
    bgmMode: opts.bgmEnabled ? 'auto' : 'off',
    bgmVolume: 0.14,
    removeSilence: opts.removeSilence,
    exportJianyingDraft: opts.exportJianyingDraft,
    storyboard: {
      version: '1.0',
      runId: opts.runId,
      templateId: opts.templateId,
      videoPath: opts.sourceVideoPath,
      durationSec: dur,
      topTitle: opts.topTitle,
      bottomTitle: opts.bottomTitle,
      directorMode: 'fallback',
      subtitles: subs,
      shots,
    },
    updatedAt: Date.now(),
  }
}

export function mediaUrlForLocalPath(filePath?: string): string {
  const p = String(filePath || '').trim()
  if (!p) return ''
  return `/digital-human-studio/quick-build/edit/media?path=${encodeURIComponent(p)}`
}

export function isAllowedEditMediaPath(rawPath: string): boolean {
  const p = resolve(String(rawPath || '').trim())
  if (!p || !existsSync(p)) return false
  try {
    if (!statSync(p).isFile()) return false
  } catch {
    return false
  }
  const home = homedir()
  const allowedRoots = [
    resolve(join(home, '.dsh')),
    resolve('/Applications/Xiaocongseek.app/Contents/Resources/xiaocong-plugins/digital-human-studio'),
    resolve(join(home, 'Desktop')),
  ]
  return allowedRoots.some(root => isPathInside(root, p, true))
}

export function detectMediaMime(filePath: string): string {
  const ext = extname(filePath).toLowerCase()
  const map: Record<string, string> = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.svg': 'image/svg+xml',
    '.mp4': 'video/mp4',
    '.mov': 'video/quicktime',
    '.webm': 'video/webm',
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.m4a': 'audio/mp4',
  }
  return map[ext] || 'application/octet-stream'
}

export function saveUploadedEditAsset(opts: {
  runId: string
  fileName: string
  kind: 'image' | 'video'
  data: Buffer
}): { path: string; name: string; kind: 'image' | 'video'; previewUrl: string } {
  const dir = editUploadsDir()
  const rawName = basename(opts.fileName || (opts.kind === 'video' ? 'clip.mp4' : 'asset.png'))
  const ext = extname(rawName) || (opts.kind === 'video' ? '.mp4' : '.png')
  const stem = rawName.slice(0, rawName.length - ext.length).replace(/[^a-zA-Z0-9\u4e00-\u9fa5._-]/g, '_').slice(0, 32) || 'asset'
  const outName = `${safeKey(opts.runId)}-${Date.now()}-${stem}${ext}`
  const outPath = join(dir, outName)
  writeFileSync(outPath, opts.data)
  return {
    path: outPath,
    name: rawName,
    kind: opts.kind,
    previewUrl: mediaUrlForLocalPath(outPath),
  }
}

export function sanitizeEditedStoryboard(raw: any, fallback: StoryboardIR): StoryboardIR {
  const rawShots = Array.isArray(raw?.shots) ? raw.shots : fallback.shots
  const shots: StoryboardShotIR[] = rawShots.map((s: any, idx: number) => ({
    index: idx + 1,
    layout: String(s?.layout || 'studio_clean').trim() || 'studio_clean',
    start: Number(s?.start ?? 0),
    end: Number(s?.end ?? 0),
    headline: String(s?.headline ?? '').trim(),
    ...(s?.chapter_label ? { chapter_label: String(s.chapter_label).trim() } : {}),
    ...(typeof s?.step_num === 'number' ? { step_num: s.step_num } : {}),
    ...(s?.metric_word ? { metric_word: String(s.metric_word).trim() } : {}),
    lines: Array.isArray(s?.lines) ? s.lines.map((l: any) => String(l ?? '').trim()).filter(Boolean) : [],
    ...(s?.summary ? { summary: String(s.summary).trim() } : {}),
    ...(s?.sticker_path ? { sticker_path: String(s.sticker_path).trim(), sticker_name: String(s.sticker_name || basename(String(s.sticker_path))) } : {}),
    ...(s?.broll_path ? { broll_path: String(s.broll_path).trim(), broll_name: String(s.broll_name || basename(String(s.broll_path))) } : {}),
    ...(s?.company_img_path ? { company_img_path: String(s.company_img_path).trim(), company_img_name: String(s.company_img_name || basename(String(s.company_img_path))) } : {}),
    ...(s?.sfx_path ? { sfx_path: String(s.sfx_path).trim() } : {}),
    ...(s?.director_reason ? { director_reason: String(s.director_reason).trim() } : {}),
  }))
  const rawSubs = Array.isArray(raw?.subtitles) ? raw.subtitles : fallback.subtitles
  const subtitles: EditSubtitleItem[] = rawSubs.map((it: any) => ({
    text: String(it?.text ?? '').trim(),
    start: Number(it?.start ?? 0),
    end: Number(it?.end ?? 0),
    ...(it?.keyword ? { keyword: String(it.keyword).trim() } : {}),
    ...(typeof it?.layered === 'boolean' ? { layered: it.layered } : {}),
  })).filter((it: EditSubtitleItem) => it.text.length > 0)

  return {
    version: '1.0',
    runId: fallback.runId,
    templateId: String(raw?.templateId || fallback.templateId),
    videoPath: fallback.videoPath,
    durationSec: Number(raw?.durationSec || fallback.durationSec),
    topTitle: String(raw?.topTitle ?? fallback.topTitle).trim(),
    bottomTitle: String(raw?.bottomTitle ?? fallback.bottomTitle).trim(),
    directorMode: fallback.directorMode,
    subtitles,
    shots,
  }
}
