import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { getCodeAnimStyle } from './code-anim.js'
import { MIXCUT_VOICES, pickMixcutVoice } from './mixcut-voices.js'
import { findMediaTool } from './platform.js'
import type { WorkflowTemplate } from './template-center.js'
import { callModel, defaultModelInfo, extractJson, usableModel } from './work-copy.js'

const execFileAsync = promisify(execFile)
const PLUGIN_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

export function resolveFfmpegBin(): string {
  return findMediaTool(PLUGIN_ROOT, 'ffmpeg') || 'ffmpeg'
}

export function resolveFfprobeBin(): string {
  const bundled = findMediaTool(PLUGIN_ROOT, 'ffprobe')
  if (bundled) return bundled
  const ff = findMediaTool(PLUGIN_ROOT, 'ffmpeg')
  if (ff) {
    const sibling = ff.replace(/ffmpeg(\.exe)?$/, 'ffprobe$1')
    if (existsSync(sibling)) return sibling
  }
  return 'ffprobe'
}

export interface MediaProbeInfo {
  durationSec: number
  width: number
  height: number
  fps: number
  hasAudio: boolean
  videoCodec: string
}

export async function probeMediaInfo(filePath: string): Promise<MediaProbeInfo> {
  const fallback: MediaProbeInfo = {
    durationSec: 0,
    width: 1080,
    height: 1920,
    fps: 24,
    hasAudio: false,
    videoCodec: '',
  }
  if (!filePath || !existsSync(filePath)) return fallback
  try {
    const { stdout } = await execFileAsync(resolveFfprobeBin(), [
      '-v', 'error',
      '-show_entries', 'format=duration:stream=codec_type,codec_name,width,height,r_frame_rate',
      '-of', 'json',
      filePath,
    ], { timeout: 15_000 })
    const parsed = JSON.parse(stdout || '{}')
    const streams: any[] = Array.isArray(parsed?.streams) ? parsed.streams : []
    const vStream = streams.find(s => s?.codec_type === 'video')
    const aStream = streams.find(s => s?.codec_type === 'audio')
    const durationSec = Math.max(0, Number(parsed?.format?.duration) || 0)
    let fps = 24
    if (vStream?.r_frame_rate && typeof vStream.r_frame_rate === 'string') {
      const [num, den] = vStream.r_frame_rate.split('/').map(Number)
      if (num > 0 && den > 0) fps = Math.round((num / den) * 10) / 10
    }
    return {
      durationSec: Math.round(durationSec * 10) / 10,
      width: Number(vStream?.width) || 1080,
      height: Number(vStream?.height) || 1920,
      fps: fps > 0 && fps <= 120 ? fps : 24,
      hasAudio: Boolean(aStream),
      videoCodec: String(vStream?.codec_name || ''),
    }
  } catch {
    return fallback
  }
}

export interface ReferenceTranscriptSummary {
  text: string
  segmentCount: number
  segments?: Array<{ start?: number; end?: number; text: string }>
  language?: string
  charCount?: number
  charsPerSec?: number
  speechRateLabel?: string
}

export interface ReferenceScriptDeconstruction {
  status: 'ok' | 'degraded'
  hook3s: string
  hookType: string
  coreAngle: string
  structureFormula: string[]
  ctaStyle: string
  toneStyle: string
  copywritingRules: string[]
  note?: string
}

export interface ReferenceVisualAnalysis {
  status: 'ok' | 'degraded'
  keyframes: Array<{ sec: number; label: string; dataUrl: string }>
  layoutType: string
  subtitleStyle: string
  visualHighlights: string[]
  note?: string
}

export interface ReferenceVideoAnalysis {
  filePath: string
  fileName: string
  durationSec: number
  width: number
  height: number
  fps: number
  hasAudio: boolean
  cutCount: number
  avgShotSec: number
  pacingStyle: 'fast_cut' | 'medium_rhythm' | 'steady_talk'
  pacingLabel: string
  recommendedTemplateId: 'T1' | 'T2' | 'T3'
  recommendedTemplateName: string
  isDark: boolean
  bgHex: string
  surfaceHex: string
  textHex: string
  accentHex: string
  analysisSteps: Array<{ step: string; result: string }>
  cloneBlueprint: {
    scriptAction: string
    visualAction: string
    renderAction: string
    nextAction: string
  }
  summary: string
  transcript?: ReferenceTranscriptSummary
  transcriptStatus?: 'ok' | 'skipped' | 'degraded'
  transcriptNote?: string
  scriptDeconstruction?: ReferenceScriptDeconstruction
  visualAnalysis?: ReferenceVisualAnalysis
  postEditSentences?: PostEditProofreadSentence[]
  proofreadByAi?: boolean
}

export interface PostEditProofreadSentence {
  start: number
  end: number
  text: string
  tag: 'normal' | 'gold' | 'cut'
  reason?: string
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0')
  return `#${clamp(r)}${clamp(g)}${clamp(b)}`
}

async function sampleDominantPalette(filePath: string, durationSec: number): Promise<{
  isDark: boolean
  bgHex: string
  surfaceHex: string
  textHex: string
  accentHex: string
}> {
  const fallback = {
    isDark: true,
    bgHex: '#10131a',
    surfaceHex: '#1b202c',
    textHex: '#f5f7fa',
    accentHex: '#f59e0b',
  }
  if (!existsSync(filePath)) return fallback
  const ffmpeg = resolveFfmpegBin()
  const samplePoints = durationSec > 3
    ? [durationSec * 0.15, durationSec * 0.45, durationSec * 0.75]
    : [0.2]

  let rSum = 0
  let gSum = 0
  let bSum = 0
  let count = 0
  let bestSat = -1
  let accentR = 245
  let accentG = 158
  let accentB = 11

  for (const ts of samplePoints) {
    try {
      const { stdout } = await execFileAsync(ffmpeg, [
        '-hide_banner', '-loglevel', 'error',
        '-ss', ts.toFixed(2),
        '-i', filePath,
        '-frames:v', '1',
        '-vf', 'scale=24:24:flags=area',
        '-f', 'rawvideo',
        '-pix_fmt', 'rgb24',
        'pipe:1',
      ], { timeout: 12_000, encoding: 'buffer', maxBuffer: 256 * 1024 } as any)
      const buf = Buffer.isBuffer(stdout) ? stdout : Buffer.from(stdout || '')
      for (let i = 0; i + 2 < buf.length; i += 3) {
        const r = buf[i]
        const g = buf[i + 1]
        const b = buf[i + 2]
        rSum += r
        gSum += g
        bSum += b
        count += 1
        const max = Math.max(r, g, b)
        const min = Math.min(r, g, b)
        const sat = max === 0 ? 0 : (max - min) / max
        const lum = 0.299 * r + 0.587 * g + 0.114 * b
        if (sat > bestSat && lum > 55 && lum < 235) {
          bestSat = sat
          accentR = r
          accentG = g
          accentB = b
        }
      }
    } catch { /* try next sample point */ }
  }

  if (count === 0) return fallback
  const avgR = rSum / count
  const avgG = gSum / count
  const avgB = bSum / count
  const avgLum = 0.299 * avgR + 0.587 * avgG + 0.114 * avgB
  const isDark = avgLum < 128

  const bgHex = isDark
    ? rgbToHex(avgR * 0.35 + 10, avgG * 0.35 + 12, avgB * 0.35 + 18)
    : rgbToHex(Math.min(250, avgR * 0.25 + 195), Math.min(250, avgG * 0.25 + 195), Math.min(250, avgB * 0.25 + 195))
  const surfaceHex = isDark
    ? rgbToHex(avgR * 0.45 + 22, avgG * 0.45 + 25, avgB * 0.45 + 34)
    : '#ffffff'
  const textHex = isDark ? '#f8fafc' : '#111827'
  const accentHex = bestSat > 0.22 ? rgbToHex(accentR, accentG, accentB) : (isDark ? '#f59e0b' : '#2563eb')
  return { isDark, bgHex, surfaceHex, textHex, accentHex }
}

export async function analyzeReferenceVideo(filePath: string, fileName?: string): Promise<ReferenceVideoAnalysis> {
  const probe = await probeMediaInfo(filePath)
  const durationSec = Math.max(1, probe.durationSec || 15)
  const ffmpeg = resolveFfmpegBin()

  let cutCount = 0
  try {
    const analyzeLimit = Math.min(90, durationSec)
    const { stderr } = await execFileAsync(ffmpeg, [
      '-hide_banner',
      '-t', analyzeLimit.toFixed(1),
      '-i', filePath,
      '-vf', "select='gt(scene,0.28)',showinfo",
      '-an',
      '-f', 'null',
      '-',
    ], { timeout: 25_000, maxBuffer: 4 * 1024 * 1024 })
    const matches = String(stderr || '').match(/pts_time:[0-9.]+/g)
    cutCount = matches ? matches.length : 0
  } catch {
    cutCount = 0
  }

  const shots = Math.max(1, cutCount + 1)
  const avgShotSec = Math.round((Math.min(90, durationSec) / shots) * 10) / 10
  const pacingStyle: ReferenceVideoAnalysis['pacingStyle'] =
    avgShotSec <= 2.6 ? 'fast_cut' : avgShotSec <= 5.5 ? 'medium_rhythm' : 'steady_talk'
  const pacingLabel =
    pacingStyle === 'fast_cut'
      ? `快节奏强切镜（均 ${avgShotSec} 秒/镜）`
      : pacingStyle === 'medium_rhythm'
        ? `中速节奏分段（均 ${avgShotSec} 秒/镜）`
        : `稳健长镜头口播（均 ${avgShotSec} 秒/镜）`

  const recommendedTemplateId: 'T1' | 'T2' | 'T3' =
    pacingStyle === 'fast_cut' ? 'T3' : pacingStyle === 'medium_rhythm' ? 'T2' : 'T1'
  const recommendedTemplateName =
    recommendedTemplateId === 'T3'
      ? 'T3 强观点 · 大字金句切屏'
      : recommendedTemplateId === 'T2'
        ? 'T2 实操步骤 / 避坑清单'
        : 'T1 单屏播报 · 逐字呈现'

  const palette = await sampleDominantPalette(filePath, durationSec)
  const name = fileName || filePath.split('/').pop() || '参考视频'

  const analysisSteps = [
    {
      step: '1. 探测基础参数',
      result: `${probe.width}×${probe.height} · 时长 ${durationSec} 秒 · ${Math.round(probe.fps)}fps · ${probe.hasAudio ? '含原声音轨' : '无音轨'}`,
    },
    {
      step: '2. 扫描切镜节奏',
      result: `检测到 ${cutCount} 次镜头切换（共 ${shots} 镜），平均 ${avgShotSec} 秒/镜，判定为「${pacingLabel}」`,
    },
    {
      step: '3. 提取关键帧色卡',
      result: `采样前/中/后三段画面，判定为${palette.isDark ? '深色高对比' : '明亮清爽'}风格（底色 ${palette.bgHex} / 强调色 ${palette.accentHex}）`,
    },
    {
      step: '4. 生成同款复刻配方',
      result: `已锁定推荐母版「${recommendedTemplateName}」，并将切镜频率与色卡写入下一步流水线`,
    },
  ]

  const cloneBlueprint = {
    scriptAction:
      pacingStyle === 'fast_cut'
        ? `脚本自动拆成 4–6 段短平快口播（每段 14–26 字），强化前 3 秒钩子并按约 ${Math.max(1.8, avgShotSec)} 秒一次的节奏切屏`
        : pacingStyle === 'medium_rhythm'
          ? `脚本自动拆成 4–5 段清晰逻辑分段（每段 22–36 字），节奏明快，适合干货拆解与清单表达`
          : `脚本自动拆成 3–4 段稳健口播，保持信息密度与完整叙述感，不频繁跳切`,
    visualAction: `自动套用提取出的${palette.isDark ? '深色高对比' : '明亮清爽'}配色（底色 ${palette.bgHex}、卡片 ${palette.surfaceHex}、强调色 ${palette.accentHex}）与同款动态花字节奏`,
    renderAction: `默认以「${recommendedTemplateName}」为骨架生成定制同款动效 HTML，输出 1080×1920 竖屏成片（第 3 步仍可随时手动微调母版/音色/BGM）`,
    nextAction: '在下方填好「这条视频想讲的新主题」（留空则由 AI 结合公司档案与近期热点定题），点击「开始快速构建」即可进入 6 步流水线复刻。',
  }

  const summary = `已拆解对标视频「${name}」：${durationSec}秒 · ${probe.width}×${probe.height} · ${Math.round(probe.fps)}fps · 检测到 ${cutCount} 次切镜（${pacingLabel}）· ${palette.isDark ? '深色高对比' : '明亮清爽'}主色调（底色 ${palette.bgHex} / 强调色 ${palette.accentHex}）`

  return {
    filePath,
    fileName: name,
    durationSec,
    width: probe.width,
    height: probe.height,
    fps: probe.fps,
    hasAudio: probe.hasAudio,
    cutCount,
    avgShotSec,
    pacingStyle,
    pacingLabel,
    recommendedTemplateId,
    recommendedTemplateName,
    ...palette,
    analysisSteps,
    cloneBlueprint,
    summary,
  }
}

export async function extractAnalysisKeyframes(
  filePath: string,
  durationSec: number,
): Promise<Array<{ sec: number; label: string; dataUrl: string }>> {
  if (!filePath || !existsSync(filePath)) return []
  const ffmpeg = resolveFfmpegBin()
  const safeDur = Math.max(1, durationSec || 10)
  const points = [
    { sec: Math.max(0.2, Math.min(safeDur - 0.2, safeDur * 0.12)), label: '开场前3秒' },
    { sec: Math.max(0.3, Math.min(safeDur - 0.2, safeDur * 0.48)), label: '中段主体' },
    { sec: Math.max(0.4, Math.min(safeDur - 0.15, safeDur * 0.82)), label: '结尾收口' },
  ]
  const frames: Array<{ sec: number; label: string; dataUrl: string }> = []
  for (const pt of points) {
    try {
      const { stdout } = await execFileAsync(ffmpeg, [
        '-hide_banner', '-loglevel', 'error',
        '-ss', pt.sec.toFixed(2),
        '-i', filePath,
        '-frames:v', '1',
        '-vf', 'scale=320:-2',
        '-q:v', '6',
        '-f', 'image2pipe',
        '-vcodec', 'mjpeg',
        'pipe:1',
      ], { timeout: 12_000, encoding: 'buffer', maxBuffer: 512 * 1024 } as any)
      const buf = Buffer.isBuffer(stdout) ? stdout : Buffer.from(stdout || '')
      if (buf.length > 200) {
        frames.push({
          sec: Math.round(pt.sec * 10) / 10,
          label: pt.label,
          dataUrl: `data:image/jpeg;base64,${buf.toString('base64')}`,
        })
      }
    } catch { /* skip failed frame */ }
  }
  return frames
}

export function analyzeTranscriptSpeechRate(text: string, durationSec: number): {
  charCount: number
  charsPerSec: number
  speechRateLabel: string
} {
  const clean = String(text || '').replace(/[\s\p{P}\p{S}]/gu, '')
  const charCount = clean.length
  const dur = Math.max(1, durationSec || 1)
  const charsPerSec = Math.round((charCount / dur) * 10) / 10
  const speechRateLabel = charsPerSec >= 4.6
    ? `快语速高密度（约 ${charsPerSec} 字/秒）`
    : charsPerSec >= 3.2
      ? `标准流畅口播（约 ${charsPerSec} 字/秒）`
      : charCount > 0
        ? `舒缓沉稳讲述（约 ${charsPerSec} 字/秒）`
        : '无有效口播'
  return { charCount, charsPerSec, speechRateLabel }
}

async function tryVisionRecognition(
  ctx: any,
  keyframes: Array<{ sec: number; label: string; dataUrl: string }>,
  base: ReferenceVideoAnalysis,
): Promise<{ layoutType: string; subtitleStyle: string; visualHighlights: string[] } | null> {
  const info = defaultModelInfo(ctx)
  if (!info || !keyframes.length) return null
  try {
    const llm = ctx.get('llm')
    const route = { provider: info.provider, model: usableModel(info.model) }
    const call = await llm.prepareCall({ provider: route.provider, model: route.model, maxTokens: 4000 }, undefined, (controls: unknown) => controls)
    const contentParts: any[] = [
      {
        type: 'text',
        text: `这是同一条 ${base.width}×${base.height} 短视频在开场/中段/结尾抽取的 ${keyframes.length} 张关键帧。请只输出合法 JSON（不要 markdown 代码块）：{"layoutType":"画面构图与版式(16字内，如真人出镜+底部大字幕/纯图文卡片/录屏演示)","subtitleStyle":"字幕或花字样式(16字内，如黄底黑字居中大花字/无明显字幕)","visualHighlights":["视觉亮点1(16字内)","视觉亮点2(16字内)","视觉亮点3(16字内)"]}`,
      },
      ...keyframes.map(f => ({
        type: 'image',
        image: f.dataUrl.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, ''),
        mediaType: 'image/jpeg',
      })),
    ]
    let text = ''
    for await (const chunk of call.stream({
      ...call.config,
      system: '你是短视频视觉拆解专家。只输出合法 JSON，不要解释。',
      messages: [{ role: 'user', content: contentParts, source: { kind: 'digital-human-studio' } }],
    })) {
      if (chunk.type === 'text-delta') text += chunk.text
      else if (chunk.type === 'finish' && ['error', 'aborted'].includes(chunk.reason?.kind)) {
        return null
      }
    }
    const parsed = extractJson(text)
    if (!parsed || typeof parsed !== 'object') return null
    const layoutType = String(parsed.layoutType || '').trim().slice(0, 32)
    const subtitleStyle = String(parsed.subtitleStyle || '').trim().slice(0, 32)
    const visualHighlights = Array.isArray(parsed.visualHighlights)
      ? parsed.visualHighlights.map((x: any) => String(x || '').trim()).filter(Boolean).slice(0, 4)
      : []
    if (!layoutType && !subtitleStyle && !visualHighlights.length) return null
    return {
      layoutType: layoutType || `${base.width >= base.height ? '横屏' : '竖屏'}${base.isDark ? '深色' : '浅色'}主画面`,
      subtitleStyle: subtitleStyle || '标准口播字幕样式',
      visualHighlights,
    }
  } catch {
    return null
  }
}

export async function enrichReferenceAnalysis(
  ctx: any,
  base: ReferenceVideoAnalysis,
  onProgress?: (p: { percent: number; stage: string; detail?: string }) => void,
): Promise<ReferenceVideoAnalysis> {
  onProgress?.({ percent: 54, stage: '正在抽取开场 / 中段 / 结尾关键帧…' })
  const keyframes = await extractAnalysisKeyframes(base.filePath, base.durationSec)

  onProgress?.({ percent: 66, stage: '正在测算口播语速并拆解前 3 秒钩子与话术骨架…' })
  // 1. Speech rate metrics on transcript
  let transcript = base.transcript
  if (transcript?.text && transcript.text.trim()) {
    const rate = analyzeTranscriptSpeechRate(transcript.text, base.durationSec)
    transcript = {
      ...transcript,
      ...rate,
    }
  }

  // 2. AI deconstruction of 3s hook + script skeleton
  let scriptDeconstruction: ReferenceScriptDeconstruction | undefined
  const transcriptText = String(transcript?.text || '').trim()
  if (transcriptText) {
    const firstSentence = transcriptText.split(/[。！？!?\n]/).map(s => s.trim()).find(Boolean) || transcriptText.slice(0, 28)
    if (defaultModelInfo(ctx)) {
      try {
        const res = await callModel(ctx, {
          system: '你是抖音/视频号爆款短视频内容拆解专家。请根据给定口播逐字稿，提炼可直接复刻的内容骨架与写作规则。只输出合法 JSON（不要 markdown 代码块或多余文字）：{"hook3s":"原片前3秒开场原话或提炼(36字内)","hookType":"钩子类型(10字内，如反常识痛点/数字冲击/身份代入/悬念提问/直接给结论)","coreAngle":"核心观点或切入角度(40字内)","structureFormula":["段1骨架(8字内)","段2骨架","段3骨架","段4骨架"],"ctaStyle":"结尾互动或转化方式(24字内，如无明显CTA则写自然金句收尾)","toneStyle":"语气与表达风格(18字内，如老板直爽聊天/干货快节奏/情绪共鸣)","copywritingRules":["可复用写作规则1(24字内)","可复用写作规则2(24字内)","可复用写作规则3(24字内)"]}',
          user: `视频时长：${base.durationSec}秒，切镜次数：${base.cutCount}次（${base.pacingLabel}），语速：${transcript?.speechRateLabel || '未知'}\n原片口播逐字稿：\n${transcriptText.slice(0, 2400)}`,
          maxTokens: 700,
        })
        const parsed = extractJson(res.text)
        if (parsed && typeof parsed === 'object') {
          const formula = Array.isArray(parsed.structureFormula)
            ? parsed.structureFormula.map((x: any) => String(x || '').trim()).filter(Boolean).slice(0, 6)
            : []
          const rules = Array.isArray(parsed.copywritingRules)
            ? parsed.copywritingRules.map((x: any) => String(x || '').trim()).filter(Boolean).slice(0, 4)
            : []
          scriptDeconstruction = {
            status: 'ok',
            hook3s: String(parsed.hook3s || firstSentence).trim().slice(0, 50),
            hookType: String(parsed.hookType || '开门见山型').trim().slice(0, 16),
            coreAngle: String(parsed.coreAngle || '聚焦单点痛点快速讲清结论').trim().slice(0, 60),
            structureFormula: formula.length ? formula : ['前3秒抓停刷', '中段展开核心逻辑', '结尾收口引导'],
            ctaStyle: String(parsed.ctaStyle || '结尾观点收束').trim().slice(0, 32),
            toneStyle: String(parsed.toneStyle || '口语直白、节奏明快').trim().slice(0, 24),
            copywritingRules: rules.length ? rules : ['短句口语表达，单句不超过18字', '开场直击问题不铺垫', '围绕同一核心观点推进'],
          }
        }
      } catch {
        /* fallback below */
      }
    }
    if (!scriptDeconstruction) {
      scriptDeconstruction = {
        status: 'degraded',
        hook3s: firstSentence.slice(0, 48),
        hookType: '开场直入型',
        coreAngle: '已提取原片口播逐字稿（大模型未就绪，按首句与节奏推断骨架）',
        structureFormula: ['开场抛话题', '主体展开说明', '结尾收束'],
        ctaStyle: '自然收尾',
        toneStyle: transcript?.speechRateLabel || '标准口播',
        copywritingRules: ['保持与原片一致的语速密度与分段节奏'],
        note: '当前未配置可用大模型或调用超时，已保留原片逐字稿与首句钩子',
      }
    }
  } else {
    scriptDeconstruction = {
      status: 'degraded',
      hook3s: '',
      hookType: '未识别',
      coreAngle: '',
      structureFormula: [],
      ctaStyle: '',
      toneStyle: '',
      copywritingRules: [],
      note: base.transcriptNote || (base.hasAudio ? '本机离线语音转写暂不可用，当前按画面节奏与色卡复刻' : '原视频无音轨，按画面节奏与色卡复刻'),
    }
  }

  onProgress?.({ percent: 82, stage: '正在识别关键帧画面版式与字幕风格…' })
  // 3. Optional multimodal visual recognition on 3 keyframes (fast graceful fallback)
  const vision = await tryVisionRecognition(ctx, keyframes, base)
  const orientationLabel = base.height >= base.width ? '9:16 竖屏信息流' : '横屏展示'
  const visualAnalysis: ReferenceVisualAnalysis = vision
    ? {
        status: 'ok',
        keyframes,
        layoutType: vision.layoutType,
        subtitleStyle: vision.subtitleStyle,
        visualHighlights: vision.visualHighlights,
      }
    : {
        status: 'degraded',
        keyframes,
        layoutType: `${orientationLabel} · ${base.isDark ? '深色高对比' : '明亮清爽'}主画面`,
        subtitleStyle: base.pacingStyle === 'fast_cut' ? '适合大字高对比动态花字' : '适合清晰稳健口播字幕',
        visualHighlights: [
          `采样 ${keyframes.length} 帧关键画面，主底色 ${base.bgHex}、强调色 ${base.accentHex}`,
          `${base.pacingLabel}，推荐匹配母版「${base.recommendedTemplateName}」`,
        ],
        note: '已抽取前/中/后关键帧缩略图（当前默认模型不支持识图，视觉版式由画面物理特征推断）',
      }

  onProgress?.({ percent: 94, stage: '正在生成同款复刻配方…' })
  // 4. Rebuild transparent analysisSteps, cloneBlueprint, and summary
  const shots = Math.max(1, base.cutCount + 1)
  const analysisSteps: Array<{ step: string; result: string }> = [
    {
      step: '1. 探测基础参数',
      result: `${base.width}×${base.height} · 时长 ${base.durationSec} 秒 · ${Math.round(base.fps)}fps · ${base.hasAudio ? '含原声音轨' : '无音轨'}`,
    },
    {
      step: '2. 扫描切镜节奏',
      result: `检测到 ${base.cutCount} 次镜头切换（共 ${shots} 镜），平均 ${base.avgShotSec} 秒/镜，判定为「${base.pacingLabel}」`,
    },
    {
      step: '3. 抽取关键帧与色卡',
      result: `抽取 ${keyframes.length} 张关键帧（前/中/后），${base.isDark ? '深色高对比' : '明亮清爽'}风格（底色 ${base.bgHex} / 强调色 ${base.accentHex}）`,
    },
    {
      step: '4. 离线语音转写与语速测算',
      result: transcriptText
        ? `转写成功（${transcript?.charCount || transcriptText.length} 字 · ${transcript?.segmentCount || 1} 句 · ${transcript?.speechRateLabel || ''}）`
        : (base.transcriptNote || (base.hasAudio ? '未检测到本地语音转写引擎，已跳过逐字稿' : '原片无音轨，跳过转写')),
    },
    {
      step: '5. 拆解前 3 秒钩子与话术骨架',
      result: scriptDeconstruction.status === 'ok'
        ? `钩子类型「${scriptDeconstruction.hookType}」· 结构：${scriptDeconstruction.structureFormula.join(' → ')}`
        : (scriptDeconstruction.note || '按切镜节奏推断结构'),
    },
    {
      step: '6. 识别画面版式与字幕风格',
      result: visualAnalysis.status === 'ok'
        ? `版式「${visualAnalysis.layoutType}」· 字幕「${visualAnalysis.subtitleStyle}」`
        : `版式推断「${visualAnalysis.layoutType}」（保留 ${keyframes.length} 张关键帧预览）`,
    },
    {
      step: '7. 生成同款复刻配方',
      result: `已锁定推荐母版「${base.recommendedTemplateName}」，并将节奏、色卡${scriptDeconstruction.status === 'ok' ? '与口播钩子骨架' : ''}写入下一步流水线`,
    },
  ]

  const cloneBlueprint = {
    ...base.cloneBlueprint,
    scriptAction: scriptDeconstruction.status === 'ok'
      ? `沿用原片「${scriptDeconstruction.hookType}」前 3 秒开场与「${scriptDeconstruction.structureFormula.join(' → ')}」结构骨架，匹配 ${transcript?.speechRateLabel || base.pacingLabel}，替换成你的新主题`
      : base.cloneBlueprint.scriptAction,
    visualAction: visualAnalysis.status === 'ok'
      ? `参考原片「${visualAnalysis.layoutType}」与「${visualAnalysis.subtitleStyle}」，套用提取出的${base.isDark ? '深色高对比' : '明亮清爽'}配色（底色 ${base.bgHex} / 强调色 ${base.accentHex}）`
      : base.cloneBlueprint.visualAction,
  }

  const summaryParts = [
    `已拆解对标视频「${base.fileName}」：${base.durationSec}秒 · ${base.width}×${base.height} · ${base.cutCount}次切镜（${base.pacingLabel}）`,
    transcript?.speechRateLabel ? `语速 ${transcript.speechRateLabel}` : '',
    scriptDeconstruction.status === 'ok' ? `钩子「${scriptDeconstruction.hookType}」` : '',
    `${base.isDark ? '深色高对比' : '明亮清爽'}色卡（${base.bgHex}/${base.accentHex}）`,
  ].filter(Boolean)

  onProgress?.({ percent: 100, stage: '拆解完成' })
  return {
    ...base,
    transcript,
    scriptDeconstruction,
    visualAnalysis,
    analysisSteps,
    cloneBlueprint,
    summary: summaryParts.join(' · '),
  }
}

export function isGatewayArtifactUrl(url: string): boolean {
  return /\/v1\/tasks\/.+\/artifacts\//.test(url) || /localhost|127\.0\.0\.1/.test(url)
}

export function extractTaskField(task: any, keys: string[]): string {
  if (!task || typeof task !== 'object') return ''
  const data = task.data && typeof task.data === 'object' && !Array.isArray(task.data)
    ? task.data as Record<string, unknown>
    : undefined
  const nested = data?.data && typeof data.data === 'object' && !Array.isArray(data.data)
    ? data.data as Record<string, unknown>
    : undefined
  for (const key of keys) {
    for (const candidate of [data?.[key], nested?.[key], task[key]]) {
      if (typeof candidate === 'string' && candidate.trim()) {
        const val = candidate.trim()
        if (!isGatewayArtifactUrl(val)) return val
      }
    }
  }
  return ''
}

export interface DigitalHumanPayloadPlan {
  modelCode: string
  audioModel: string
  voiceRef: string
  isClonedVoice: boolean
  audioBody: Record<string, unknown>
  buildVideoBody: (audioUrl: string) => Record<string, unknown>
}

export function buildDigitalHumanTaskPayloads(params: {
  avatarId: string
  avatarModelCode?: string
  avatarImgUrl?: string
  avatarVideoUrl?: string
  maxAvatarModel?: string
  xproModel?: string
  voiceId?: string
  voicePassportId?: string
  voiceIsCloned?: boolean
  voiceInstruction?: string
  text: string
}): DigitalHumanPayloadPlan {
  const modelCode = String(params.avatarModelCode || '').trim() || 'VPro'
  const upperModelCode = modelCode.toUpperCase()
  const isMaxModel = upperModelCode.includes('MAX')
  const isXproModel = upperModelCode.includes('XPRO')
  const audioModel = modelCode === 'VPro' || isXproModel || isMaxModel ? 'Pro' : modelCode
  const fallbackPreset = pickMixcutVoice('warm_boss') || MIXCUT_VOICES[0]
  const clonedRef = params.voiceIsCloned ? String(params.voicePassportId || params.voiceId || '').trim() : ''
  const presetRef = !params.voiceIsCloned ? String(params.voiceId || '').trim() : ''
  const selectedVoiceId = clonedRef || presetRef || fallbackPreset.voiceId
  const isClonedVoice = Boolean(clonedRef)
  const instruction = String(params.voiceInstruction || '').trim() || fallbackPreset.instruction
  const text = String(params.text || '').trim().slice(0, 4800)
  const imgUrl = String(params.avatarImgUrl || '').trim()
  const videoUrl = String(params.avatarVideoUrl || '').trim()
  const maxAvatarModel = String(params.maxAvatarModel || '').trim()
  const xproModel = String(params.xproModel || '').trim()

  const audioBody: Record<string, unknown> = {
    model: 'xdh-audio',
    model_code: audioModel,
    text,
    selected_voice_id: selectedVoiceId,
    instruction,
    model_type: isClonedVoice ? 2 : 1,
  }

  const buildVideoBody = (audioUrl: string): Record<string, unknown> => {
    const useMaxVideoUrl = Boolean(isMaxModel && videoUrl && /^https?:\/\//i.test(videoUrl))
    const body: Record<string, unknown> = {
      model: 'xdh-avatar-video',
      model_code: modelCode,
      text,
      audio_url: audioUrl,
    }
    if (!useMaxVideoUrl && params.avatarId) {
      body.selected_avatar_model_id = params.avatarId
    }
    if (selectedVoiceId) body.selected_voice_id = selectedVoiceId
    if (imgUrl && /^https?:\/\//i.test(imgUrl)) {
      body.img_url = imgUrl
    }
    if (useMaxVideoUrl) {
      body.video_url = videoUrl
    }
    if (isMaxModel && maxAvatarModel) {
      body.max_avatar_model = maxAvatarModel
    }
    if (isXproModel && xproModel) {
      body.xpro_model = xproModel
    }
    return body
  }

  return {
    modelCode,
    audioModel,
    voiceRef: selectedVoiceId,
    isClonedVoice,
    audioBody,
    buildVideoBody,
  }
}

export function extractHtmlDocument(raw: string): string {
  const text = String(raw || '').trim()
  if (!text) return ''
  const fenced = text.match(/```(?:html)?\s*([\s\S]*?)```/i)
  const candidate = fenced ? fenced[1].trim() : text
  const docIdx = candidate.search(/<!doctype\s+html|<html[\s>]/i)
  if (docIdx >= 0) {
    const endIdx = candidate.toLowerCase().lastIndexOf('</html>')
    return endIdx > docIdx ? candidate.slice(docIdx, endIdx + 7).trim() : candidate.slice(docIdx).trim()
  }
  return candidate
}

export function validateAnimHtml(html: string): { ok: boolean; reason?: string } {
  const s = String(html || '').trim()
  if (s.length < 500) return { ok: false, reason: '生成的 HTML 内容过短，不完整' }
  if (!/<!doctype\s+html|<html[\s>]/i.test(s) || !/<\/html>/i.test(s)) {
    return { ok: false, reason: '缺少完整的 <html>...</html> 结构' }
  }
  if (!/<script[\s>]/i.test(s) || !/<\/script>/i.test(s)) {
    return { ok: false, reason: '缺少 <script> 动画驱动代码' }
  }
  if (!/(window\.draw|window\.__draw|requestAnimationFrame)/.test(s)) {
    return { ok: false, reason: '未暴露 window.draw(t) 或动画驱动函数' }
  }
  if (/<(?:script|link|img)[^>]+(?:src|href)\s*=\s*["']https?:\/\//i.test(s)) {
    return { ok: false, reason: '包含外部 http(s) 资源引用，离线渲染会卡住或失败' }
  }
  return { ok: true }
}

export interface DynamicAnimHtmlOptions {
  mode: 'code_anim_style' | 'dynamic_storyboard' | 'viral_template' | 'clone_recipe'
  title: string
  companyName: string
  segments: Array<{ part: string; visual: string; text: string; estSec: number }>
  durationSec: number
  codeAnimStyleId?: string
  template?: WorkflowTemplate | null
  referenceAnalysis?: ReferenceVideoAnalysis | null
  customPalette?: { bg: string; surface: string; text: string; accent: string }
}

export async function generateDynamicAnimHtml(
  ctx: any,
  opts: DynamicAnimHtmlOptions,
): Promise<{ ok: boolean; html?: string; modeLabel: string; error?: string }> {
  if (!defaultModelInfo(ctx)) {
    return { ok: false, modeLabel: opts.mode, error: '当前未配置可用大模型，无法生成动态 HTML 动效' }
  }

  let styleSpecBlock = ''
  let modeLabel = '动态分镜组合'

  if (opts.mode === 'code_anim_style' && opts.codeAnimStyleId) {
    const spec = getCodeAnimStyle(opts.codeAnimStyleId, 'vertical')
    if (spec.success && spec.prompt) {
      modeLabel = `代码动效风格 ${spec.id}（${spec.name}）`
      styleSpecBlock = `【必须严格遵循的视觉与动效风格规范：${spec.id} ${spec.name}】\n${spec.prompt.slice(0, 3200)}\n`
    } else {
      modeLabel = `代码动效风格 ${opts.codeAnimStyleId}`
    }
  } else if (opts.mode === 'dynamic_storyboard') {
    modeLabel = '动态分镜组合（AI 自动配多场景动效）'
    styleSpecBlock = [
      '【动态分镜组合要求】',
      '- 严禁做成一整页静止卡片！必须为每一段脚本设计不同的分镜组件与流畅转场（缩放切镜、横滑、遮罩展开、数据条/步骤节点动画）。',
      '- 第 1 段（前 3 秒钩子）：强冲击力大字标题 + 动态背景几何/光效 + 醒目徽章，快速抓停刷。',
      '- 中间段：按每段内容自动变化布局（对比卡片、步骤进度条、重点数字放大、高亮关键词标签等），每段风格统一但版式不重复。',
      '- 最后一段：总结金句 + 清晰的行动引导卡片。',
    ].join('\n')
  } else if (opts.mode === 'viral_template' && opts.template) {
    modeLabel = `复用模板「${opts.template.name}」`
    const parts: string[] = [
      `【必须复用的已保存模板：${opts.template.name}】`,
      opts.template.description ? `模板说明：${opts.template.description}` : '',
    ]
    if (opts.template.codeAnim?.styleId) {
      const spec = getCodeAnimStyle(opts.template.codeAnim.styleId, 'vertical')
      if (spec.success && spec.prompt) {
        parts.push(`绑定动效风格 ${spec.id}（${spec.name}）：\n${spec.prompt.slice(0, 2400)}`)
      }
    }
    if (opts.template.steps.length) {
      parts.push(`模板步骤：\n${opts.template.steps.map(s => `${s.order}. ${s.title}：${s.detail}`).join('\n')}`)
    }
    if (opts.template.lessons.length) {
      parts.push(`历史优化经验：\n${opts.template.lessons.slice(-5).map(l => `- ${l.note}`).join('\n')}`)
    }
    styleSpecBlock = parts.filter(Boolean).join('\n')
  } else if (opts.mode === 'clone_recipe' && opts.referenceAnalysis) {
    const a = opts.referenceAnalysis
    modeLabel = `扒同款复刻（${a.pacingLabel}）`
    const va = a.visualAnalysis
    const sd = a.scriptDeconstruction
    styleSpecBlock = [
      `【扒同款视觉与节奏配方（来自真实对标视频分析）】`,
      `- 切镜节奏：${a.pacingLabel}（目标镜头切换频率约每 ${Math.max(1.8, Math.min(6, a.avgShotSec))} 秒一次视觉变化/转场）`,
      `- 色彩体系：${a.isDark ? '深色高对比' : '明亮清爽'}风格，主底色 ${a.bgHex}，卡片/层次色 ${a.surfaceHex}，主文字 ${a.textHex}，高光强调色 ${a.accentHex}`,
      va?.layoutType ? `- 画面版式参考：${va.layoutType}` : '',
      va?.subtitleStyle ? `- 字幕与花字风格参考：${va.subtitleStyle}` : '',
      va?.visualHighlights?.length ? `- 原片视觉亮点：${va.visualHighlights.join('；')}` : '',
      sd?.status === 'ok' && sd.toneStyle ? `- 表达调性与节奏：${sd.toneStyle}${sd.structureFormula?.length ? `（结构：${sd.structureFormula.join(' → ')}）` : ''}` : '',
      `- 画面质感：模拟真实爆款短视频的动态字幕/花字弹入、关键词高亮、进度指示器与强节奏切换。`,
    ].filter(Boolean).join('\n')
  }

  const paletteBlock = opts.customPalette
    ? `【用户指定配色】背景 ${opts.customPalette.bg}、卡片 ${opts.customPalette.surface}、文字 ${opts.customPalette.text}、强调色 ${opts.customPalette.accent}。`
    : ''

  const segText = opts.segments
    .map((s, idx) => `分段 ${idx + 1}（约 ${s.estSec} 秒）| 标题：${s.part} | 画面提示：${s.visual} | 正文：${s.text}`)
    .join('\n')

  const systemPrompt = [
    '你是顶级 HTML5 Canvas/SVG 短视频动效工程师。你只输出一份完整、可直接离线运行的单文件 HTML 代码（以 <!DOCTYPE html> 开头，</html> 结尾），不要输出任何解释文字。',
    '【硬性技术协议（违反会导致渲染失败）】',
    `1. 画布严格固定为 1080×1920 竖屏（body margin:0; overflow:hidden; width:1080px; height:1920px）。`,
    `2. 必须实现确定性时间驱动：在全局定义 window.__T_END = ${opts.durationSec}; 和 window.draw = function(t) { ... };，传入任意秒数 t (0 <= t <= ${opts.durationSec}) 时立刻把画面渲染到该时刻的精确状态（不要依赖 setInterval 或真实 Date.now() 推进主进度，否则逐帧截屏会静止！）。`,
    '3. 同时在页面加载后调用一次 window.draw(0)，确保首帧非空白。',
    '4. 绝对禁止任何外链资源（禁止 http/https 的 script、link、font、img），所有样式、SVG、Canvas 绘制和字体栈（PingFang SC, Hiragino Sans GB, Microsoft YaHei, sans-serif）全部内联自包含。',
    '5. 竖屏安全区纪律：顶部留 160px，底部留 300px（避开抖音/视频号底部文案与右侧互动栏），左右各留 68px 边距，所有中文大字清晰易读、禁止文字重叠或溢出屏幕。',
    '6. 动画质感必须达到商用级：使用缓动函数（easeOutCubic / easeOutBack）、微动背景、卡片进出场、关键词高亮与平滑切镜。',
  ].join('\n')

  let lastError = ''
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const retryNote = attempt > 0 && lastError
      ? `\n【上次输出校验失败，请修正】：${lastError}\n请确保输出完整 <!DOCTYPE html>...</html>，包含 window.__T_END 和 window.draw(t)，且无任何外部 URL。`
      : ''

    try {
      const res = await callModel(ctx, {
        system: systemPrompt,
        user: [
          styleSpecBlock,
          paletteBlock,
          `视频标题：${opts.title}`,
          `品牌/公司名：${opts.companyName}`,
          `总时长：${opts.durationSec} 秒`,
          `分镜脚本（共 ${opts.segments.length} 段）：\n${segText}`,
          retryNote,
        ].filter(Boolean).join('\n\n'),
        maxTokens: 7000,
      })
      const html = extractHtmlDocument(res.text)
      const check = validateAnimHtml(html)
      if (check.ok) {
        return { ok: true, html, modeLabel }
      }
      lastError = check.reason || 'HTML 校验未通过'
    } catch (err: any) {
      lastError = err instanceof Error ? err.message : String(err || '模型调用失败')
    }
  }

  return { ok: false, modeLabel, error: lastError || '动态动效 HTML 生成失败' }
}

export interface HybridOverlayClip {
  path: string
  startSec: number
  endSec: number
}

/**
 * T5 真混剪合成器：
 * 以数字人口播视频为底轨（保留 100% 连续口播人声，保证开头与结尾嘴型严格同步），
 * 在中段时间戳区间用 1080×1920 动效卡全屏切出覆盖画面，可选混入轻柔 BGM。
 */
export async function spliceHybridVideo(opts: {
  dhVideoPath: string
  overlays: HybridOverlayClip[]
  outPath: string
  bgmPath?: string
  bgmVolume?: number
}): Promise<{ ok: boolean; durationSec: number; error?: string }> {
  const { dhVideoPath, overlays, outPath, bgmPath, bgmVolume = 0.16 } = opts
  if (!existsSync(dhVideoPath)) {
    return { ok: false, durationSec: 0, error: '找不到数字人底片文件' }
  }
  const dhInfo = await probeMediaInfo(dhVideoPath)
  const durationSec = Math.max(1, dhInfo.durationSec || 15)
  const validOverlays = overlays.filter(o =>
    o.path && existsSync(o.path) && o.endSec > o.startSec + 0.3 && o.startSec < durationSec - 0.5,
  )
  const ffmpeg = resolveFfmpegBin()
  const hasBgm = Boolean(bgmPath && existsSync(bgmPath))

  try {
    mkdirSync(dirname(outPath), { recursive: true })
    const args: string[] = ['-y', '-i', dhVideoPath]
    for (const ov of validOverlays) {
      args.push('-i', ov.path)
    }
    const bgmInputIdx = hasBgm ? 1 + validOverlays.length : -1
    if (hasBgm && bgmPath) {
      args.push('-stream_loop', '-1', '-i', bgmPath)
    }

    const filterParts: string[] = [
      `[0:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,fps=24,format=yuv420p,setsar=1[base0]`,
    ]
    let currentV = 'base0'
    validOverlays.forEach((ov, i) => {
      const inpIdx = i + 1
      const ovLabel = `ov${i}`
      const nextV = `base${i + 1}`
      const st = Math.max(0.2, Math.min(durationSec - 0.5, ov.startSec))
      const en = Math.max(st + 0.3, Math.min(durationSec - 0.2, ov.endSec))
      filterParts.push(
        `[${inpIdx}:v]scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2,fps=24,format=yuv420p,setsar=1,setpts=PTS-STARTPTS+${st.toFixed(3)}/TB[${ovLabel}]`,
      )
      filterParts.push(
        `[${currentV}][${ovLabel}]overlay=0:0:enable='between(t,${st.toFixed(3)},${en.toFixed(3)})':eof_action=pass[${nextV}]`,
      )
      currentV = nextV
    })

    let audioMap = '0:a:0?'
    if (hasBgm && bgmInputIdx > 0 && dhInfo.hasAudio) {
      const vol = Math.max(0.05, Math.min(0.35, bgmVolume))
      filterParts.push(
        `[${bgmInputIdx}:a]volume=${vol.toFixed(2)},afade=t=in:st=0:d=0.5[bgm];[0:a][bgm]amix=inputs=2:duration=first:dropout_transition=1.5[aout]`,
      )
      audioMap = '[aout]'
    } else if (hasBgm && bgmInputIdx > 0 && !dhInfo.hasAudio) {
      const vol = Math.max(0.1, Math.min(0.6, bgmVolume))
      filterParts.push(`[${bgmInputIdx}:a]volume=${vol.toFixed(2)},afade=t=in:st=0:d=0.5[aout]`)
      audioMap = '[aout]'
    }

    args.push(
      '-filter_complex', filterParts.join(';'),
      '-map', `[${currentV}]`,
      '-map', audioMap,
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-crf', '21',
      '-pix_fmt', 'yuv420p',
      '-c:a', 'aac',
      '-ar', '44100',
      '-ac', '2',
      '-b:a', '128k',
      '-shortest',
      outPath,
    )

    await execFileAsync(ffmpeg, args, { timeout: 180_000 })
    if (!existsSync(outPath) || statSync(outPath).size < 2000) {
      return { ok: false, durationSec, error: '混剪合成未输出有效视频文件' }
    }
    const outProbe = await probeMediaInfo(outPath)
    return { ok: true, durationSec: outProbe.durationSec || durationSec }
  } catch (err: any) {
    return { ok: false, durationSec, error: err instanceof Error ? err.message : String(err || '混剪合成失败') }
  }
}

export function safeUnlink(filePath: string) {
  try {
    if (filePath && existsSync(filePath)) unlinkSync(filePath)
  } catch { /* ignore */ }
}

/**
 * 确定性合并过碎的 ASR 片段（避免按 14 字硬切把「微信小程序」「会不会写代码」劈开）
 */
function mergeFragmentedSegments(
  rawSegments: Array<{ start?: number; end?: number; text: string }>,
): Array<{ start: number; end: number; text: string }> {
  const cleaned = rawSegments
    .map(s => ({
      start: Math.max(0, Number(s.start ?? 0)),
      end: Math.max(0, Number(s.end ?? 0)),
      text: String(s.text || '').trim(),
    }))
    .filter(s => s.text.length > 0)

  if (cleaned.length <= 1) return cleaned

  const merged: Array<{ start: number; end: number; text: string }> = []
  for (const seg of cleaned) {
    const prev = merged[merged.length - 1]
    if (!prev) {
      merged.push({ ...seg })
      continue
    }
    const gap = Math.max(0, seg.start - prev.end)
    const prevEndsSentence = /[。！？!?]$/.test(prev.text)
    const combinedLen = prev.text.length + seg.text.length
    if (
      (!prevEndsSentence && gap <= 0.35 && combinedLen <= 34) ||
      (!prevEndsSentence && seg.text.length <= 5 && gap <= 0.6 && combinedLen <= 38)
    ) {
      prev.end = Math.max(prev.end, seg.end)
      prev.text = `${prev.text}${seg.text}`
    } else {
      merged.push({ ...seg })
    }
  }
  return merged
}

/**
 * 口播精修专用：AI 语义合并断句 + 同音错别字纠偏 + 口误/金句智能标注
 * 若模型未就绪或输出不合法，自动降级为确定性合并 + 规则标注，保证可用且不丢时间戳。
 */
export async function proofreadPostEditTranscript(
  ctx: any,
  rawSegments: Array<{ start?: number; end?: number; text: string }>,
  durationSec: number,
): Promise<{ proofreadByAi: boolean; sentences: PostEditProofreadSentence[] }> {
  const baseMerged = mergeFragmentedSegments(rawSegments)
  if (baseMerged.length === 0) {
    return { proofreadByAi: false, sentences: [] }
  }

  const buildFallback = (): { proofreadByAi: boolean; sentences: PostEditProofreadSentence[] } => {
    const cutRegex = /(重来|不对|说错了|停一下|卡壳|嗯…|呃…|^嗯[，,。\s]*$|^呃[，,。\s]*$|^那个[，,。\s]*$)/
    const goldRegex = /(\d+%|\d+块|\d+万|\d+倍|复购|成本|回本|核心|关键|真相|千万别|避坑|秘诀|记住|其实)/
    let goldCount = 0
    return {
      proofreadByAi: false,
      sentences: baseMerged.map((seg, idx) => {
        let tag: 'normal' | 'gold' | 'cut' = 'normal'
        let reason = ''
        if (cutRegex.test(seg.text) || (seg.text.length <= 3 && /^(嗯|呃|啊|哦|额|那个)/.test(seg.text))) {
          tag = 'cut'
          reason = '疑似口误或卡顿，建议删掉'
        } else if ((idx === 0 || goldRegex.test(seg.text)) && goldCount < 4) {
          tag = 'gold'
          goldCount++
          reason = idx === 0 ? '开头钩子句' : '核心观点/数据金句'
        }
        return {
          start: seg.start,
          end: seg.end > seg.start ? seg.end : Math.min(durationSec || seg.start + 2, seg.start + 2),
          text: seg.text,
          tag,
          ...(reason ? { reason } : {}),
        }
      }),
    }
  }

  if (!defaultModelInfo(ctx)) {
    return buildFallback()
  }

  const inputSegs = rawSegments
    .map(s => ({
      start: Math.max(0, Number(s.start ?? 0)),
      end: Math.max(0, Number(s.end ?? 0)),
      text: String(s.text || '').trim(),
    }))
    .filter(s => s.text.length > 0)
    .slice(0, 140)

  if (inputSegs.length === 0) return buildFallback()

  const numberedLines = inputSegs
    .map((s, i) => `[${i}|${s.start.toFixed(1)}-${s.end.toFixed(1)}] ${s.text}`)
    .join('\n')

  try {
    const res = await callModel(ctx, {
      system: [
        '你是短视频口播精修的文字校对与剪辑策划助手。下面是一段本机离线语音识别（ASR）输出的碎片段，存在两个常见问题：1）按字数硬切导致句子被劈成两半（例如「微信小」+「程序」）；2）存在同音错别字且缺少标点（例如「带码」应为「代码」、「翘带码」应为「敲代码」）。',
        '请你只输出合法 JSON 对象（不要 markdown 代码块、不要额外解释），格式严格如下：',
        '{"sentences":[{"from":0,"to":1,"text":"不懂代码，为什么也能做出微信小程序？","tag":"gold","reason":"开头反差钩子"}]}',
        '严格规则：',
        '1. 按自然语义把被劈开的相邻片段合并成完整通顺的口播句子，用 from 和 to（含两端）标明覆盖的原片段索引，必须按顺序覆盖全部片段，不遗漏不重叠。',
        '2. 仔细通读上下文，修正所有同音错别字（如 带码->代码、翘带码->敲代码、小程续->小程序、做不来->做出来 等）并补上自然中文标点（，。！？），但严禁改写说话人的原话或编造未说过的内容。',
        '3. tag 取值仅限 "normal" | "gold" | "cut"：',
        '   - "cut"：明显的口误重说、卡壳、无意义语气词/重复废话（如果没有就不要强行标 cut）；',
        '   - "gold"：挑选全片最有记忆点的 2~5 句开头钩子、反常识观点或数据金句；',
        '   - "normal"：其余正常口播句。',
        '4. reason 仅对 gold 和 cut 填写 12 字以内的简短理由，normal 留空字符串。',
      ].join('\n'),
      user: `视频总时长：${Math.round(durationSec)} 秒\n离线语音识别原始片段：\n${numberedLines}`,
      maxTokens: 6000,
    })

    const parsed = extractJson(res.text)
    const arr = Array.isArray(parsed)
      ? parsed
      : (parsed && typeof parsed === 'object' && Array.isArray((parsed as any).sentences) ? (parsed as any).sentences : null)
    if (!arr || arr.length === 0) return buildFallback()

    const out: PostEditProofreadSentence[] = []
    for (const item of arr) {
      if (!item || typeof item !== 'object') continue
      const fromIdx = Math.max(0, Math.min(inputSegs.length - 1, Math.floor(Number((item as any).from ?? 0))))
      const toIdx = Math.max(fromIdx, Math.min(inputSegs.length - 1, Math.floor(Number((item as any).to ?? fromIdx))))
      const text = String((item as any).text || '').trim()
      if (!text) continue
      const rawTag = String((item as any).tag || 'normal').trim()
      const tag: 'normal' | 'gold' | 'cut' = rawTag === 'gold' || rawTag === 'cut' ? rawTag : 'normal'
      const reason = String((item as any).reason || '').trim().slice(0, 24)
      const start = inputSegs[fromIdx].start
      const end = Math.max(start + 0.5, inputSegs[toIdx].end || start + 2)
      out.push({
        start,
        end,
        text,
        tag,
        ...(reason ? { reason } : {}),
      })
    }

    if (out.length === 0) return buildFallback()
    return { proofreadByAi: true, sentences: out }
  } catch {
    return buildFallback()
  }
}
