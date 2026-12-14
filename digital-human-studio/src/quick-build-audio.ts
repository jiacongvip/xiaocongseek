import { execFile } from 'node:child_process'
import { existsSync, statSync } from 'node:fs'
import { promisify } from 'node:util'
import { MIXCUT_MUSIC, findMixcutMusic, mixcutMusicFile } from './mixcut-music.js'
import { MIXCUT_VOICES } from './mixcut-voices.js'
import { listCustomPublicVoices } from './public-assets.js'
import { resolveFfmpegBin } from './quick-build-engine.js'

const execFileAsync = promisify(execFile)

export type QuickBuildAudioMode = 'bgm_only' | 'voice_with_bgm' | 'voice_only'

export interface QuickBuildVoiceOption {
  id: string
  voiceId: string
  name: string
  source: 'cloned' | 'preset'
  instruction: string
  isDefault?: boolean
}

export interface QuickBuildBgmOption {
  id: string
  name: string
  path: string
  source: 'builtin' | 'shelf'
  note: string
  removable: boolean
  sizeBytes?: number
}

export function listVoiceOptions(clonedVoices: Array<{ id: string; passportId?: string; name: string; raw?: any }>): QuickBuildVoiceOption[] {
  const out: QuickBuildVoiceOption[] = []
  const seenVoiceIds = new Set<string>()
  for (let i = 0; i < clonedVoices.length; i += 1) {
    const v = clonedVoices[i]
    const resolvedVoiceId = String(v.passportId || v.raw?.passportId || v.id || '').trim()
    if (resolvedVoiceId) seenVoiceIds.add(resolvedVoiceId)
    out.push({
      id: `cloned:${v.id}`,
      voiceId: resolvedVoiceId,
      name: `${v.name}（克隆音色）`,
      source: 'cloned',
      instruction: '自然口播语气，清晰流畅，像真人在聊天。',
      isDefault: Boolean(v.raw?.isDefault) || i === 0,
    })
  }
  for (const p of MIXCUT_VOICES) {
    seenVoiceIds.add(p.voiceId)
    out.push({
      id: p.id,
      voiceId: p.voiceId,
      name: `${p.name}（预设·${p.sex}）`,
      source: 'preset',
      instruction: p.instruction,
      isDefault: false,
    })
  }
  for (const cv of listCustomPublicVoices()) {
    const vid = String(cv.voice?.voiceId || '').trim()
    if (!vid || seenVoiceIds.has(vid)) continue
    seenVoiceIds.add(vid)
    const sexLabel = cv.voice?.sex && cv.voice.sex !== '通用' ? `·${cv.voice.sex}` : ''
    out.push({
      id: cv.id,
      voiceId: vid,
      name: `${cv.name}（公共${sexLabel}）`,
      source: 'preset',
      instruction: cv.voice?.instruction || cv.note || '自然口播语气，清晰流畅。',
      isDefault: false,
    })
  }
  return out
}

export function listBgmOptions(): QuickBuildBgmOption[] {
  const out: QuickBuildBgmOption[] = []
  const seen = new Set<string>()
  for (const item of MIXCUT_MUSIC) {
    const file = mixcutMusicFile(item)
    if (!existsSync(file)) continue
    seen.add(file)
    let sizeBytes: number | undefined
    try { sizeBytes = statSync(file).size } catch { /* ignore */ }
    out.push({
      id: item.id,
      name: item.name,
      path: file,
      source: 'builtin',
      note: item.note || (item.id === 'lively' ? '轻快热闹 · 适合干货/步骤/资讯' : '稳重舒缓 · 适合口播/深度拆解'),
      removable: false,
      sizeBytes,
    })
  }
  const found = findMixcutMusic('', [], 200)
  for (const hit of found.hits) {
    if (!hit.path || seen.has(hit.path) || !existsSync(hit.path)) continue
    seen.add(hit.path)
    let sizeBytes: number | undefined
    try { sizeBytes = statSync(hit.path).size } catch { /* ignore */ }
    out.push({
      id: `shelf:${hit.name}`,
      name: hit.name.replace(/\.[^.]+$/, ''),
      path: hit.path,
      source: 'shelf',
      note: '本机曲库',
      removable: true,
      sizeBytes,
    })
  }
  return out
}

export function resolveBgmFileById(bgmId: string): QuickBuildBgmOption | undefined {
  const target = String(bgmId || '').trim()
  if (!target) return undefined
  return listBgmOptions().find(b => b.id === target)
}

export async function prepareBgmOnlyAudio(
  bgmPath: string,
  durationSec: number,
  volume: number,
  outPath: string,
): Promise<boolean> {
  if (!bgmPath || !existsSync(bgmPath)) return false
  const dur = Math.max(4, Math.round(durationSec))
  const fadeOutStart = Math.max(1, dur - 1.2)
  const vol = Math.max(0.08, Math.min(1, volume || 0.55))
  try {
    await execFileAsync(resolveFfmpegBin(), [
      '-y',
      '-stream_loop', '-1',
      '-i', bgmPath,
      '-t', String(dur),
      '-af', `volume=${vol.toFixed(2)},afade=t=in:st=0:d=0.6,afade=t=out:st=${fadeOutStart.toFixed(1)}:d=1.2`,
      '-c:a', 'aac',
      '-b:a', '128k',
      outPath,
    ], { timeout: 60_000 })
    return existsSync(outPath) && statSync(outPath).size > 1000
  } catch {
    return false
  }
}

export async function mixVoiceAndBgm(
  voicePath: string,
  bgmPath: string,
  bgmVolume: number,
  outPath: string,
): Promise<boolean> {
  if (!voicePath || !existsSync(voicePath) || !bgmPath || !existsSync(bgmPath)) return false
  const vol = Math.max(0.05, Math.min(0.45, bgmVolume || 0.16))
  try {
    await execFileAsync(resolveFfmpegBin(), [
      '-y',
      '-i', voicePath,
      '-stream_loop', '-1',
      '-i', bgmPath,
      '-filter_complex', `[1:a]volume=${vol.toFixed(2)},afade=t=in:st=0:d=0.5[bgm];[0:a][bgm]amix=inputs=2:duration=first:dropout_transition=1.5[out]`,
      '-map', '[out]',
      '-c:a', 'aac',
      '-b:a', '128k',
      outPath,
    ], { timeout: 90_000 })
    return existsSync(outPath) && statSync(outPath).size > 1000
  } catch {
    return false
  }
}

export async function muxVideoAndAudio(videoPath: string, audioPath: string, outPath: string): Promise<boolean> {
  try {
    await execFileAsync(resolveFfmpegBin(), [
      '-y',
      '-i', videoPath,
      '-i', audioPath,
      '-map', '0:v:0',
      '-map', '1:a:0',
      '-c:v', 'copy',
      '-c:a', 'aac',
      '-b:a', '128k',
      '-shortest',
      outPath,
    ], { timeout: 120_000 })
    return existsSync(outPath) && statSync(outPath).size > 1000
  } catch {
    return false
  }
}

export async function synthesizeFallbackAmbientBgm(durationSec: number, outPath: string): Promise<boolean> {
  try {
    const dur = Math.max(5, Math.round(durationSec))
    await execFileAsync(resolveFfmpegBin(), [
      '-y',
      '-f', 'lavfi',
      '-i', `aevalsrc=0.05*sin(2*PI*220*t)+0.035*sin(2*PI*330*t)*(0.5+0.5*sin(2*PI*1.5*t)):s=44100:d=${dur}`,
      '-af', `afade=t=in:st=0:d=0.8,afade=t=out:st=${Math.max(1, dur - 1)}:d=1`,
      '-c:a', 'aac',
      '-b:a', '128k',
      outPath,
    ], { timeout: 30_000 })
    return existsSync(outPath) && statSync(outPath).size > 1000
  } catch {
    return false
  }
}
