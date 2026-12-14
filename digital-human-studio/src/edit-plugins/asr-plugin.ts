import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { EditSubtitleItem } from './storyboard-ir.js'

export interface RawAsrSegment {
  start: number
  end: number
  text: string
}

export interface AsrPluginResult {
  segments: RawAsrSegment[]
  subtitles: EditSubtitleItem[]
  asrMatched: boolean
  fromCache: boolean
}

const ASR_CACHE_DIR = join(homedir(), '.dsh', 'edit-plugin-cache', 'asr')

function asrCachePath(videoPath: string): string {
  const st = statSync(videoPath)
  const key = createHash('sha1')
    .update(`${videoPath}|${st.mtimeMs}|${st.size}|whisper_v2`)
    .digest('hex')
    .slice(0, 20)
  return join(ASR_CACHE_DIR, `${key}.json`)
}

export function pickSubtitleKeyword(txt: string): string {
  const clean = String(txt || '').replace(/[，。！？、,.!?；;：:“”""''（）()《》\s]/g, '')
  const m = clean.match(
    /[0-9]+(?:\.[0-9]+)?[块元万千百折倍%]|[二十三四五六七八九百千万][一二三四五六七八九十百千万]*[块元折倍成%]|满[一二三四五六七八九十0-9]+减[一二三四五六七八九十0-9]+/,
  )
  if (m && m[0].length >= 2 && m[0].length <= 6) return m[0]
  return ''
}

function splitNaturally(s: string): string[] {
  const trimmed = String(s || '').trim()
  if (!trimmed) return []
  // 1) 优先按原文真实标点断句
  const byPunc = trimmed
    .split(/[，。！？、,.!?；;：:\n]+/)
    .map(p => p.trim())
    .filter(Boolean)
  const merged: string[] = []
  for (const piece of byPunc) {
    if (merged.length > 0 && piece.length <= 3 && (merged[merged.length - 1].length + piece.length) <= 13) {
      merged[merged.length - 1] = `${merged[merged.length - 1]}${piece}`
    } else if (merged.length > 0 && merged[merged.length - 1].length <= 3 && (merged[merged.length - 1].length + piece.length) <= 13) {
      merged[merged.length - 1] = `${merged[merged.length - 1]}${piece}`
    } else {
      merged.push(piece)
    }
  }
  // 2) 超长句只在自然语义边界切分，绝不从数字/金额/英文词中间劈开
  const out: string[] = []
  const queue = [...merged]
  while (queue.length > 0) {
    const seg = queue.shift()!
    if (seg.length <= 14) {
      out.push(seg)
      continue
    }
    const mid = Math.ceil(seg.length / 2)
    const minIdx = Math.max(4, mid - 3)
    const maxIdx = Math.min(seg.length - 4, mid + 3)
    const breakAfter = ['的', '了', '吗', '呢', '吧', '啊', '呀', '着', '过', '块', '元', '张', '层', '圈', '券']
    const breakBefore = ['就', '但', '把', '用', '让', '给', '再', '还', '都', '也', '在', '是', '第', '满']
    const isInsideToken = (idx: number) =>
      /[0-9A-Za-z.]/.test(seg[idx - 1] || '') && /[0-9A-Za-z.]/.test(seg[idx] || '')
    let cut = -1
    for (let i = minIdx; i <= maxIdx; i += 1) {
      if (!isInsideToken(i) && breakAfter.includes(seg[i - 1])) {
        cut = i
        break
      }
    }
    if (cut === -1) {
      for (let i = minIdx; i <= maxIdx; i += 1) {
        if (!isInsideToken(i) && breakBefore.includes(seg[i])) {
          cut = i
          break
        }
      }
    }
    if (cut === -1) {
      cut = mid
      while (cut < seg.length - 2 && isInsideToken(cut)) cut += 1
    }
    const left = seg.slice(0, cut).trim()
    const right = seg.slice(cut).trim()
    if (left) queue.unshift(right)
    if (left) {
      if (left.length <= 14) out.push(left)
      else queue.unshift(left)
    }
  }
  return out.filter(Boolean)
}

function splitScriptToClauses(rawScript: string, fallbackTitle: string): string[] {
  const pieces = splitNaturally(rawScript)
  return pieces.length > 0 ? pieces : [fallbackTitle.slice(0, 12)]
}

/** 将阿拉伯数字与中文常用数字归一化，方便 Whisper（常输出 18/4/8）与原稿（常写 十八/四/八）精准匹配 */
function normalizeForAlign(s: string): string {
  const numMap: Record<string, string> = {
    '0': '零', '1': '一', '2': '二', '3': '三', '4': '四',
    '5': '五', '6': '六', '7': '七', '8': '八', '9': '九',
  }
  return String(s || '')
    .toLowerCase()
    .replace(/[0-9]/g, d => numMap[d] || d)
}

function alignClausesWithAsr(
  asrSegments: RawAsrSegment[],
  rawScript: string,
  fallbackTitle: string,
  totalDur: number,
): EditSubtitleItem[] {
  const finalClauses = splitScriptToClauses(rawScript, fallbackTitle)
  const subtitleItems: EditSubtitleItem[] = []

  if (asrSegments.length > 0) {
    // 构建「无标点字符 → 原文下标」映射表，滑动窗口对齐 ASR 后保留原文真实标点与正确用字
    const cleanChars: string[] = []
    const origIdxMap: number[] = []
    const puncRe = /[，。！？、,.!?；;：:“”""''（）()《》【】\[\]\s]/
    for (let i = 0; i < rawScript.length; i += 1) {
      const ch = rawScript[i]
      if (!puncRe.test(ch)) {
        cleanChars.push(ch)
        origIdxMap.push(i)
      }
    }
    const cleanScript = cleanChars.join('')
    const normScript = normalizeForAlign(cleanScript)
    let scriptCursor = 0

    const charOverlap = (a: string, b: string): number => {
      if (!a || !b) return 0
      const freq = new Map<string, number>()
      for (const ch of b) freq.set(ch, (freq.get(ch) || 0) + 1)
      let hits = 0
      for (const ch of a) {
        const c = freq.get(ch) || 0
        if (c > 0) {
          hits += 1
          freq.set(ch, c - 1)
        }
      }
      return hits / Math.max(a.length, b.length)
    }

    const alignWithRawScript = (asrText: string): string => {
      const cleanAsr = normalizeForAlign(asrText.replace(new RegExp(puncRe.source, 'g'), ''))
      if (!cleanAsr || !normScript || scriptCursor >= normScript.length) return asrText

      let bestScore = 0
      let bestStart = scriptCursor
      let bestEnd = scriptCursor
      const maxStart = Math.min(normScript.length - 1, scriptCursor + Math.max(14, Math.floor(cleanAsr.length * 0.6)))
      const minLen = Math.max(2, Math.floor(cleanAsr.length * 0.72))
      const maxLen = Math.ceil(cleanAsr.length * 1.32) + 3

      for (let s = scriptCursor; s <= maxStart; s += 1) {
        const upperL = Math.min(normScript.length - s, maxLen)
        for (let l = minLen; l <= upperL; l += 1) {
          const cand = normScript.slice(s, s + l)
          let score = charOverlap(cleanAsr, cand) - (s - scriptCursor) * 0.012
          const endOrig = origIdxMap[s + l - 1]
          const nextChar = rawScript[endOrig + 1]
          if (nextChar && puncRe.test(nextChar)) score += 0.08
          if (score > bestScore) {
            bestScore = score
            bestStart = s
            bestEnd = s + l
          }
        }
      }

      if (bestScore >= 0.36 && bestEnd > bestStart) {
        scriptCursor = bestEnd
        const origStart = origIdxMap[bestStart]
        const origEnd = origIdxMap[bestEnd - 1] + 1
        return rawScript.slice(origStart, origEnd).trim()
      }
      return asrText
    }

    for (const seg of asrSegments) {
      const alignedWithPunc = alignWithRawScript(seg.text)
      const segStart = Number(seg.start.toFixed(2))
      const segEnd = Number(Math.max(segStart + 0.3, seg.end).toFixed(2))
      const pieces = splitNaturally(alignedWithPunc)
      if (pieces.length <= 1) {
        const txt = pieces[0] || alignedWithPunc.replace(/[，。！？、,.!?；;：:\s]+$/g, '')
        if (txt) {
          subtitleItems.push({
            text: txt,
            start: segStart,
            end: segEnd,
            keyword: pickSubtitleKeyword(txt),
            layered: false,
          })
        }
      } else {
        const totalLen = Math.max(1, pieces.reduce((a, b) => a + b.length, 0))
        let cur = segStart
        pieces.forEach((p, idx) => {
          const dur = ((segEnd - segStart) * p.length) / totalLen
          const st = Number(cur.toFixed(2))
          const ed = idx === pieces.length - 1
            ? segEnd
            : Number(Math.min(segEnd, cur + dur).toFixed(2))
          cur = ed
          subtitleItems.push({
            text: p,
            start: st,
            end: Math.max(Number((st + 0.25).toFixed(2)), ed),
            keyword: pickSubtitleKeyword(p),
            layered: false,
          })
        })
      }
    }
    return subtitleItems
  }

  // 仅在语音转写不可用时，按字数比例兜底分配
  const speechStart = 0.08
  const speechEnd = Math.max(1.5, totalDur - 0.12)
  const speechSpan = Math.max(1, speechEnd - speechStart)
  const totalChars = Math.max(1, finalClauses.reduce((acc, s) => acc + Math.max(1, s.replace(/\s+/g, '').length), 0))
  let cursor = speechStart
  return finalClauses.map((txt, idx) => {
    const w = Math.max(1, txt.replace(/\s+/g, '').length)
    const segDur = (w / totalChars) * speechSpan
    const st = Number(cursor.toFixed(2))
    const ed = idx === finalClauses.length - 1
      ? Number(Math.min(totalDur, speechEnd).toFixed(2))
      : Number(Math.min(totalDur, cursor + segDur).toFixed(2))
    cursor = Math.max(cursor + 0.12, ed)
    return {
      text: txt,
      start: st,
      end: Math.max(Number((st + 0.25).toFixed(2)), ed),
      keyword: pickSubtitleKeyword(txt),
      layered: false,
    }
  })
}

/**
 * 插件 1：Whisper ASR 字幕与口型时间轴对齐插件（按视频文件指纹缓存，换模板秒级复用）
 */
export async function runAsrSubtitlePlugin(opts: {
  videoPath: string
  totalDur: number
  rawScript: string
  fallbackTitle: string
  vcFetch?: (path: string, body?: any, method?: string, baseUrl?: string) => Promise<{ ok: boolean; status?: number; data?: any; error?: string }>
}): Promise<AsrPluginResult> {
  const { videoPath, totalDur, rawScript, fallbackTitle, vcFetch } = opts
  let segments: RawAsrSegment[] = []
  let fromCache = false

  if (existsSync(videoPath)) {
    try {
      const cPath = asrCachePath(videoPath)
      if (existsSync(cPath)) {
        const cached = JSON.parse(readFileSync(cPath, 'utf8'))
        if (Array.isArray(cached?.segments) && cached.segments.length > 0) {
          segments = cached.segments
          fromCache = true
        }
      }
    } catch {
      // ignore corrupted cache
    }
  }

  if (segments.length === 0 && vcFetch) {
    try {
      const tr = await vcFetch('/xcy/transcribe', { path: videoPath, language: 'zh', max_chars: 80 }, 'POST')
      const segs = Array.isArray(tr?.data?.segments)
        ? tr.data.segments
        : (Array.isArray(tr?.data?.data?.segments) ? tr.data.data.segments : [])
      segments = segs
        .map((s: any) => ({
          start: Math.max(0, Number(s?.start ?? 0)),
          end: Math.min(totalDur, Number(s?.end ?? 0)),
          text: String(s?.text || '').trim(),
        }))
        .filter((s: RawAsrSegment) => s.end > s.start && s.text.length > 0)
      if (segments.length > 0 && existsSync(videoPath)) {
        try {
          mkdirSync(ASR_CACHE_DIR, { recursive: true })
          writeFileSync(asrCachePath(videoPath), JSON.stringify({ segments, cachedAt: Date.now() }, null, 2), 'utf8')
        } catch {
          // ignore cache write failure
        }
      }
    } catch {
      // fallback to proportional timing
    }
  }

  const subtitles = alignClausesWithAsr(segments, rawScript, fallbackTitle, totalDur)
  return {
    segments,
    subtitles,
    asrMatched: segments.length > 0,
    fromCache,
  }
}
