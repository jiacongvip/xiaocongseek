import { callModel, defaultModelInfo, extractJson } from '../work-copy.js'
import {
  getEditTemplateManifest,
  type EditAssetRef,
  type EditSubtitleItem,
  type ScopedAssetPool,
  type StoryboardIR,
  type StoryboardShotIR,
} from './storyboard-ir.js'

function pickCompactAssetCatalog(pool: ScopedAssetPool) {
  // 精选高辨识度代表素材，避免目录过长导致推理模型消耗过多思考 token
  const customStickers = pool.stickers.filter(s => s.custom).slice(0, 6)
  const builtinStickers = pool.stickers
    .filter(s => !s.custom && /(角标-|图标-|步骤圆标-0[1-4]|向下引导箭头-白)/.test(s.name))
    .slice(0, 12)
  const stickers = [...customStickers, ...builtinStickers].slice(0, 14)
  const brolls = pool.broll
    .filter(b => !/(快闪黑场|闪白转场|百叶窗)/.test(b.name))
    .slice(0, 10)
  const sfx = pool.sfx
    .filter(s => /(swoosh|whoosh|sparkle|riser|pop|outro|ding|impact)/i.test(s.name))
    .slice(0, 6)
  return {
    stickers,
    brolls,
    sfx,
    companyImages: pool.company_images.slice(0, 8),
    companyLogos: pool.company_logos.slice(0, 3),
  }
}

/**
 * 将过密的逐句字幕合并为约 4~5.5 秒的语义短块，缩短输入上下文并稳定模型推理速度。
 */
function buildCompactSubtitleTimeline(subtitles: EditSubtitleItem[], windowDurSec: number): string {
  if (subtitles.length <= 28) {
    return subtitles
      .map((s, idx) => `${idx}: [${s.start.toFixed(1)}-${s.end.toFixed(1)}s] ${s.text}`)
      .join('\n')
  }
  const targetBlockSec = windowDurSec > 65 ? 5.0 : 4.0
  const blocks: Array<{ start: number; end: number; texts: string[] }> = []
  for (const s of subtitles) {
    const prev = blocks[blocks.length - 1]
    if (prev && (s.end - prev.start) <= targetBlockSec && prev.texts.join('').length < 48) {
      prev.end = s.end
      prev.texts.push(s.text)
    } else {
      blocks.push({ start: s.start, end: s.end, texts: [s.text] })
    }
  }
  return blocks
    .map((b, idx) => `${idx}: [${b.start.toFixed(1)}-${b.end.toFixed(1)}s] ${b.texts.join('，')}`)
    .join('\n')
}

/**
 * 解析 AI 导演返回的分镜 JSON；若输出在末尾被截断，自动逐个提取已完整闭合的 shot 对象。
 */
export function parseDirectorShots(text: string): any[] {
  const parsed = extractJson(text)
  if (Array.isArray(parsed?.shots) && parsed.shots.length > 0) {
    return parsed.shots
  }
  if (Array.isArray(parsed) && parsed.length > 0) {
    return parsed
  }

  // 截断抢救：从 "shots": [ 之后逐个提取完整闭合的 {...} 镜头对象
  const raw = String(text || '')
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)(?:```|$)/)
  const body = fenced ? fenced[1] : raw
  const shotsKeyIdx = body.search(/"shots"\s*:\s*\[/)
  const arrStart = shotsKeyIdx >= 0 ? body.indexOf('[', shotsKeyIdx) : body.indexOf('[')
  if (arrStart < 0) return []

  const salvaged: any[] = []
  let depth = 0
  let inString = false
  let escaped = false
  let objStart = -1

  for (let i = arrStart + 1; i < body.length; i++) {
    const ch = body[i]
    if (inString) {
      if (escaped) {
        escaped = false
      } else if (ch === '\\') {
        escaped = true
      } else if (ch === '"') {
        inString = false
      }
      continue
    }
    if (ch === '"') {
      inString = true
      continue
    }
    if (ch === '{') {
      if (depth === 0) objStart = i
      depth += 1
    } else if (ch === '}') {
      depth -= 1
      if (depth === 0 && objStart >= 0) {
        const chunk = body.slice(objStart, i + 1)
        try {
          const obj = JSON.parse(chunk.replace(/,\s*([}\]])/g, '$1'))
          if (obj && typeof obj === 'object' && (obj.layout || obj.headline || obj.start !== undefined)) {
            salvaged.push(obj)
          }
        } catch { /* skip malformed object */ }
        objStart = -1
      }
    } else if (ch === ']' && depth === 0) {
      break
    }
  }
  return salvaged.length >= 2 ? salvaged : []
}

/**
 * 校验解析出的分镜是否真正覆盖了当前时间窗口，防止截断后仅剩 3 镜却把最后一镜拉长到 120 秒。
 */
export function hasAdequateCoverage(
  shots: any[],
  winStart: number,
  winEnd: number,
): boolean {
  const winDur = Math.max(1, winEnd - winStart)
  if (!Array.isArray(shots) || shots.length === 0) return false
  const minRequiredShots = winDur >= 35 ? Math.max(3, Math.floor(winDur / 16)) : Math.max(1, Math.floor(winDur / 15))
  if (shots.length < minRequiredShots) return false

  let maxEnd = winStart
  for (const s of shots) {
    const e = Number(s?.end)
    if (Number.isFinite(e) && e > maxEnd) maxEnd = e
  }
  const coveredRatio = (Math.min(winEnd, maxEnd) - winStart) / winDur
  const uncoveredTail = winEnd - maxEnd
  // 覆盖率至少达到 72%，且未覆盖尾部不超过 16 秒
  return coveredRatio >= 0.72 && uncoveredTail <= Math.max(16, winDur * 0.28)
}

interface TimelineWindow {
  index: number
  total: number
  start: number
  end: number
  subtitles: EditSubtitleItem[]
}

/**
 * 长视频（>75s）按字幕边界切分为 50~60s 的多幕窗口并行编排，彻底消除推理模型长输出截断。
 */
function splitIntoTimelineWindows(subtitles: EditSubtitleItem[], durationSec: number): TimelineWindow[] {
  if (durationSec <= 75) {
    return [{ index: 0, total: 1, start: 0, end: durationSec, subtitles }]
  }
  const numWindows = Math.max(2, Math.min(5, Math.ceil(durationSec / 55)))
  const targetSpan = durationSec / numWindows
  const boundaries: number[] = [0]

  for (let w = 1; w < numWindows; w++) {
    const ideal = w * targetSpan
    // 找距离 ideal 最近的字幕结束点作为自然切分边界
    let bestSplit = ideal
    let bestDist = Infinity
    for (const sub of subtitles) {
      const d = Math.abs(sub.end - ideal)
      if (d < bestDist && sub.end > boundaries[w - 1] + 15 && sub.end < durationSec - 15) {
        bestDist = d
        bestSplit = sub.end
      }
    }
    boundaries.push(Number(bestSplit.toFixed(2)))
  }
  boundaries.push(Number(durationSec.toFixed(2)))

  const windows: TimelineWindow[] = []
  for (let w = 0; w < numWindows; w++) {
    const start = boundaries[w]
    const end = boundaries[w + 1]
    const winSubs = subtitles.filter(s => {
      const mid = (s.start + s.end) * 0.5
      return mid >= start - 0.05 && mid <= end + 0.05
    })
    windows.push({
      index: w,
      total: numWindows,
      start,
      end,
      subtitles: winSubs.length > 0 ? winSubs : subtitles.filter(s => s.end > start && s.start < end),
    })
  }
  return windows
}

/**
 * 插件 4：大模型 AI 剪辑导演插件
 * 输入：模板能力清单 + 标准化字幕时间轴 + 严格隔离后的真实素材池
 * 输出：标准化 StoryboardIR（含提炼后的完整金句标题、节奏分镜、精准匹配的素材路径）
 */
export async function planStoryboardWithAiDirector(
  ctx: any,
  opts: {
    runId: string
    templateId: string
    videoPath: string
    durationSec: number
    topTitle: string
    bottomTitle: string
    rawScript: string
    subtitles: EditSubtitleItem[]
    assetPool: ScopedAssetPool
  },
): Promise<StoryboardIR> {
  const manifest = getEditTemplateManifest(opts.templateId)
  const { stickers, brolls, sfx, companyImages, companyLogos } = pickCompactAssetCatalog(opts.assetPool)

  const stickerById = new Map<string, EditAssetRef>(opts.assetPool.stickers.map(x => [x.id, x]))
  const stickerByName = new Map<string, EditAssetRef>(opts.assetPool.stickers.map(x => [x.name, x]))
  const brollById = new Map<string, EditAssetRef>(opts.assetPool.broll.map(x => [x.id, x]))
  const brollByName = new Map<string, EditAssetRef>(opts.assetPool.broll.map(x => [x.name, x]))
  const sfxById = new Map<string, EditAssetRef>(opts.assetPool.sfx.map(x => [x.id, x]))
  const sfxByName = new Map<string, EditAssetRef>(opts.assetPool.sfx.map(x => [x.name, x]))
  const companyById = new Map<string, EditAssetRef>([...opts.assetPool.company_images, ...opts.assetPool.company_logos].map(x => [x.id, x]))

  // 仅当存在真实公司产品/门店图时才向 AI 导演开放 material_showcase
  const availableLayouts = manifest.supportedLayouts.filter(
    l => l !== 'material_showcase' || companyImages.length > 0,
  )

  const defaultResult = (shots: StoryboardShotIR[], mode: 'llm' | 'fallback'): StoryboardIR => ({
    version: '1.0',
    runId: opts.runId,
    templateId: opts.templateId,
    videoPath: opts.videoPath,
    durationSec: opts.durationSec,
    topTitle: opts.topTitle,
    bottomTitle: opts.bottomTitle,
    directorMode: mode,
    subtitles: opts.subtitles,
    shots,
  })

  if (!defaultModelInfo(ctx) || opts.subtitles.length === 0 || manifest.supportedLayouts.length <= 1) {
    return defaultResult([], 'fallback')
  }

  const layoutGuide = availableLayouts
    .map(l => {
      const w = manifest.layoutWeights?.[l]
      const wNote = typeof w === 'number' && w > 0 ? `（建议占比约 ${Math.round(w * 100)}%）` : ''
      return `- ${l}${wNote}: ${manifest.layoutDescriptions[l] || l}`
    })
    .join('\n')

  const pMin = Number(manifest.pacing?.minShotSec ?? 5.0)
  const pMax = Number(manifest.pacing?.maxShotSec ?? 8.5)
  const pHook = Number(manifest.pacing?.hookDurationSec ?? 4.0)
  const pBreath = Math.max(35, Math.min(60, Math.round(Number(manifest.pacing?.breathingRatio ?? 0.4) * 100)))
  const extraRulesBlock = Array.isArray(manifest.rules) && manifest.rules.length > 0
    ? `\n模板专属硬规则：\n${manifest.rules.map((r, i) => `- ${i + 1}. ${r}`).join('\n')}`
    : ''

  const stickerList = stickers.map(s => `${s.id}|${s.name}`).join(', ') || '无'
  const brollList = brolls.map(b => `${b.id}|${b.name}`).join(', ') || '无'
  const sfxList = sfx.map(s => `${s.id}|${s.name}`).join(', ') || '无'
  const companyImgList = companyImages.map(c => `${c.id}|${c.name}${c.summary ? `(${c.summary.slice(0, 18)})` : ''}`).join(', ') || '无'
  const logoList = companyLogos.map(c => `${c.id}|${c.name}`).join(', ') || '无'

  const windows = splitIntoTimelineWindows(opts.subtitles, opts.durationSec)

  const planWindow = async (win: TimelineWindow): Promise<any[]> => {
    const winDur = Math.max(2, win.end - win.start)
    const isFirst = win.index === 0
    const isLast = win.index === win.total - 1
    const shotMin = Math.max(3, Math.floor(winDur / Math.max(pMax, 9.0)))
    const shotMax = Math.max(shotMin + 1, Math.min(12, Math.ceil(winDur / Math.max(pMin, 5.0))))
    const subTimelineText = buildCompactSubtitleTimeline(win.subtitles, winDur)

    const winLayouts = availableLayouts.filter(l => {
      if (l === 'hook_sticker' && !isFirst) return false
      if (l === 'outro_brand' && (!isLast || opts.durationSec < 12)) return false
      return true
    })

    const isPipTemplate = availableLayouts.some(l => l.startsWith('pip_')) && !availableLayouts.includes('hook_sticker')
    const openingRule = isPipTemplate
      ? (isFirst
          ? `- 第 1 镜固定从 ${win.start.toFixed(1)}s 起，时长约 ${Math.max(3.0, pHook).toFixed(1)}~${(pHook + 1.5).toFixed(1)} 秒，优先用 pip_circle_top 或 studio_clean 开场；`
          : `- 第 1 镜从 ${win.start.toFixed(1)}s 起，从 6 种 pip_* 画中画排版与 studio_clean 中自然切换；`)
      : (isFirst
          ? `- 第 1 镜固定从 ${win.start.toFixed(1)}s 起，时长约 ${Math.max(2.5, pHook - 0.5).toFixed(1)}~${(pHook + 0.5).toFixed(1)} 秒，layout 用 hook_sticker；`
          : `- 第 1 镜从 ${win.start.toFixed(1)}s 起，不要用 hook_sticker；`)
    const closingRule = isPipTemplate
      ? `- 最后一镜结束于 ${win.end.toFixed(1)}s，优先用 studio_clean 或 pip_frosted_corner 收尾。`
      : (isLast && opts.durationSec >= 12
          ? `- 最后一镜结束于 ${win.end.toFixed(1)}s（时长 4~6 秒），可用 outro_brand。`
          : `- 最后一镜结束于 ${win.end.toFixed(1)}s，不要用 outro_brand。`)
    const stockRuleShort = isPipTemplate
      ? '- 实景画面补位：所有 pip_* 画中画镜头都需要配图或空镜做底图/内容区！优先填匹配的公司图 companyImgId；没有匹配公司图时，请务必填 2~3 词英文 stockQuery（如 "modern office desk", "coffee shop", "city skyline"）与 stockKind（"video" 或 "photo"），避免上下出现重复人像。'
      : '- 实景画面补位：当讲到具体生活/门店/消费场景且本地公司图不匹配时，对 broll_ambient 或 beige_cards 留空 brollId，填 2~3 词英文 stockQuery（如 "breakfast shop", "mobile payment", "people queue"）与 stockKind（"video" 或 "photo"），每幕建议填 2~3 个。'
    const exampleLayout = isPipTemplate
      ? (isFirst ? 'pip_circle_top' : 'pip_split_top_person')
      : (isFirst ? 'hook_sticker' : 'broll_ambient')

    let lastReason = ''
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const compactMode = attempt === 2
        const systemPrompt = compactMode
          ? `你是短视频 AI 剪辑导演。不要冗长分析，直接快速输出合法 JSON（无 markdown 代码块）。
任务：为时间段 ${win.start.toFixed(1)}s ~ ${win.end.toFixed(1)}s（共 ${winDur.toFixed(1)}s）编排 ${shotMin}~${shotMax} 个首尾衔接的分镜，必须完整覆盖到 ${win.end.toFixed(1)}s！
规则：
${openingRule}
- 中间每镜 ${pMin.toFixed(1)}~${pMax.toFixed(1)}s，交替穿插约 ${pBreath}% 的 studio_clean 与其它可选版式，不相邻重复花哨版式；
${closingRule}
${stockRuleShort}
- 每镜仅输出：start, end, layout, headline(4~10字完整短句), lines(1~2条<=14字)；可选字段(chapterLabel, stepNum, metricWord, stickerId, brollId, companyImgId, sfxId, stockQuery, stockKind)为空时直接省略。
示例：{"shots":[{"start":${win.start.toFixed(1)},"end":${Math.min(win.end, win.start + 5).toFixed(1)},"layout":"${exampleLayout}","headline":"一碗免费粥怎么赚钱","lines":["表面送粥不赚钱","利润全藏在配餐里"],"stockQuery":"chinese breakfast porridge","stockKind":"video"}]}`
          : `你是顶级短视频 AI 剪辑导演。请为「${manifest.name}」模板编排克制、高级、有呼吸感的分镜 JSON（直接输出合法 JSON，不要 markdown 代码块或多余思考）。
风格要求：${manifest.directorStyleHint}${extraRulesBlock}

严格遵守以下规则：
1. 本次负责时间段：${win.start.toFixed(1)}s 到 ${win.end.toFixed(1)}s（共 ${winDur.toFixed(1)}s），编排 ${shotMin}~${shotMax} 个镜头，必须完整覆盖到 ${win.end.toFixed(1)}s，首尾无缝衔接：
   ${openingRule}
   - 中间每镜时长控制在 ${pMin.toFixed(1)}~${pMax.toFixed(1)} 秒，穿插约 ${pBreath}%（至少 35%）的 studio_clean 干净呼吸镜头，绝不相邻重复同一种花哨版式；
   ${closingRule}
2. headline（4~10字）和 lines（1~2条，每条<=14字）必须是完整通顺的短句，严禁把两句残片硬拼在一起。
3. 仅当该镜真有具体金额/折扣/比例数字（如「18块」「99元」「25万」「80%」）且可选版式含 data_metric 时才用 data_metric 并填 metricWord。
4. 实景素材优先（提升画面丰富度）：
   - 若本地公司实拍图与台词高度匹配，优先填 companyImgId；
   - ${isPipTemplate ? '每个 pip_* 画中画/分屏镜头都必须尽量配真实场景画面（companyImgId 或 brollId 或 2~3 词英文 stockQuery + stockKind:"video"/"photo"），避免内容区空缺！' : '若本地公司实拍图没有对应场景，请对本幕中 2~3 个 broll_ambient（配 stockKind:"video"）或 beige_cards（配 stockKind:"photo"）镜头留空 brollId，并填写精准的 2~3 词英文 stockQuery 从免费在线图库/视频库自动拉取真实实拍画面！'}
   - 仅抽象金句/data_metric 镜头使用本地渐变空镜（brollId）；studio_clean 和 data_metric 不要配 stickerId。
5. 紧凑输出：必填 start, end, layout, headline, lines；可选字段（chapterLabel, stepNum, metricWord, stickerId, brollId, companyImgId, sfxId, stockQuery, stockKind）为空时直接省略，不要输出空字符串或 reason。`

        const userPrompt = compactMode
          ? `标题：${opts.topTitle}
本段范围：${win.start.toFixed(1)}s ~ ${win.end.toFixed(1)}s（第 ${win.index + 1}/${win.total} 幕）
字幕：
${subTimelineText}
可选版式：${winLayouts.join(', ')}
本地空镜：${brolls.slice(0, 6).map(b => `${b.id}|${b.name}`).join(', ') || '无'}
公司实拍图：${companyImages.slice(0, 5).map(c => `${c.id}|${c.name}`).join(', ') || '无'}`
          : `视频标题：${opts.topTitle}
本段范围：${win.start.toFixed(1)}s ~ ${win.end.toFixed(1)}s（第 ${win.index + 1}/${win.total} 幕，全片 ${opts.durationSec.toFixed(1)}s）
本段字幕时间轴：
${subTimelineText}

可选镜头版式：
${layoutGuide}

可选贴纸：${stickerList}
可选动态空镜：${brollList}
可选音效：${sfxList}
公司实拍图：${companyImgList}
公司 Logo：${logoList}`

        const res = await callModel(ctx, {
          system: systemPrompt,
          user: userPrompt,
          maxTokens: 6000,
          taskKey: 'editDirector',
        })

        const shots = parseDirectorShots(res.text)
        if (hasAdequateCoverage(shots, win.start, win.end)) {
          return shots
        }
        const maxEnd = shots.reduce((mx, s) => Math.max(mx, Number(s?.end) || 0), win.start)
        lastReason = `第 ${win.index + 1}/${win.total} 幕第 ${attempt} 次覆盖不足（shots=${shots.length}, maxEnd=${maxEnd.toFixed(1)}s/${win.end.toFixed(1)}s）`
        console.warn(`[ai-director] ${lastReason}`)
      } catch (err: any) {
        lastReason = `第 ${win.index + 1}/${win.total} 幕第 ${attempt} 次异常：${err instanceof Error ? err.message : String(err)}`
        console.warn(`[ai-director] ${lastReason}`)
      }
    }
    console.warn(`[ai-director] 第 ${win.index + 1}/${win.total} 幕两次尝试均未达标：${lastReason}`)
    return []
  }

  // 多幕并行编排，既提速又彻底避免单次长输出被截断
  const windowResults = await Promise.all(windows.map(win => planWindow(win)))
  const rawShots: any[] = []
  for (let w = 0; w < windows.length; w++) {
    const win = windows[w]
    const wShots = windowResults[w]
    if (wShots.length === 0) {
      // 任何一幕彻底失败时，整体回退规则兜底，绝不把前一幕的最后一个镜头硬拉几十秒
      console.warn(`[ai-director] 第 ${w + 1}/${windows.length} 幕无有效分镜，降级为规则兜底`)
      return defaultResult([], 'fallback')
    }
    // 钳制每幕内部时间戳到本幕窗口范围，保证跨幕无缝衔接
    for (let i = 0; i < wShots.length; i++) {
      const item = { ...wShots[i] }
      const rawStart = Number(item.start)
      const rawEnd = Number(item.end)
      item.start = i === 0
        ? win.start
        : Math.max(win.start, Math.min(win.end - 0.5, Number.isFinite(rawStart) ? rawStart : win.start + i * pMin))
      item.end = i === wShots.length - 1
        ? win.end
        : Math.max(item.start + 1.0, Math.min(win.end, Number.isFinite(rawEnd) ? rawEnd : item.start + 5.5))
      rawShots.push(item)
    }
  }

  if (!hasAdequateCoverage(rawShots, 0, opts.durationSec)) {
    console.warn(`[ai-director] 汇总分镜覆盖率不足（shots=${rawShots.length}, duration=${opts.durationSec.toFixed(1)}s），降级规则兜底`)
    return defaultResult([], 'fallback')
  }

  try {
    const validLayoutSet = new Set(availableLayouts)
    const normalizedShots: StoryboardShotIR[] = []
    let stepCounter = 0

    for (let i = 0; i < rawShots.length; i++) {
      const item = rawShots[i] || {}
      let layout = String(item.layout || 'studio_clean').trim()
      if (!validLayoutSet.has(layout)) layout = 'studio_clean'
      if (i > 0 && layout === 'hook_sticker') layout = 'studio_clean'

      const sStart = i === 0 ? 0 : Math.max(0, Number(item.start ?? normalizedShots[i - 1]?.end ?? 0))
      const sEnd = i === rawShots.length - 1
        ? opts.durationSec
        : Math.max(sStart + 1.0, Math.min(opts.durationSec, Number(item.end ?? sStart + 5.5)))

      const rawLines: string[] = Array.isArray(item.lines)
        ? item.lines.map((x: any) => String(x || '').trim()).filter(Boolean).slice(0, 3)
        : []

      const headline = String(item.headline || rawLines[0] || opts.topTitle).trim().slice(0, 12)
      let metricWord = String(item.metricWord || '').trim().slice(0, 8)
      if (layout === 'data_metric' && (!metricWord || /^(一个|一次|一天|一层|一种|一点)$/.test(metricWord))) {
        layout = 'broll_ambient'
        metricWord = ''
      }

      if (layout === 'chapter_card') stepCounter += 1
      const stepNum = Number(item.stepNum || 0) > 0 ? Number(item.stepNum) : (layout === 'chapter_card' ? stepCounter : i + 1)
      const chapterLabel = String(item.chapterLabel || (layout === 'chapter_card' ? `第${stepNum}层` : '')).trim().slice(0, 6)

      const sid = String(item.stickerId || '').trim()
      const pickedSticker = (layout === 'studio_clean' || layout === 'data_metric')
        ? undefined
        : (stickerById.get(sid) || stickerByName.get(sid))

      const rawStockQuery = String(item.stockQuery || '').trim().slice(0, 60)
      const bid = String(item.brollId || '').trim()
      const explicitBroll = brollById.get(bid) || brollByName.get(bid)
      // 若导演显式给了实景 stockQuery，优先留空 broll_path 让在线视频库（Pexels/Pixabay）补位实拍空镜
      const preferOnlineBroll = Boolean(rawStockQuery && layout === 'broll_ambient')
      const pickedBroll = (layout === 'broll_ambient' || layout === 'data_metric')
        ? (preferOnlineBroll ? undefined : (explicitBroll || (rawStockQuery ? undefined : brolls[i % Math.max(1, brolls.length)])))
        : undefined

      const cid = String(item.companyImgId || '').trim()
      let pickedCompany = companyById.get(cid)
      if (layout === 'material_showcase' && (!pickedCompany || pickedCompany.kind !== 'company_image')) {
        layout = 'beige_cards'
        pickedCompany = undefined
      }
      // 仅当已命中真实公司图，或非实景空镜已指定本地空镜时才跳过在线检索
      const finalStockQuery = pickedCompany ? '' : (preferOnlineBroll ? rawStockQuery : (explicitBroll ? '' : rawStockQuery))
      if (layout === 'outro_brand' && pickedCompany && pickedCompany.kind !== 'company_logo') {
        pickedCompany = companyLogos[0]
      }

      const sfxId = String(item.sfxId || '').trim()
      const pickedSfx = (i > 0 && layout !== 'studio_clean')
        ? (sfxById.get(sfxId) || sfxByName.get(sfxId) || sfx[0])
        : undefined

      normalizedShots.push({
        index: i,
        layout,
        start: Number(sStart.toFixed(3)),
        end: Number(sEnd.toFixed(3)),
        headline,
        chapter_label: chapterLabel || `要点 0${Math.min(9, stepNum)}`,
        step_num: stepNum,
        metric_word: metricWord,
        lines: rawLines.length > 0 ? rawLines : [headline],
        summary: rawLines.join(' '),
        sticker_path: pickedSticker?.path || '',
        sticker_name: pickedSticker?.name || '',
        broll_path: pickedBroll?.path || '',
        broll_name: pickedBroll?.name || '',
        company_img_path: pickedCompany?.path || '',
        company_img_name: pickedCompany?.name || '',
        sfx_path: pickedSfx?.path || '',
        stock_query: finalStockQuery,
        stock_kind: String(item.stockKind || 'photo').trim().slice(0, 20),
        director_reason: String(item.reason || '').trim(),
      })
    }

    // 保证相邻时间轴严丝合缝，且跨幕衔接处不相邻重复同一花哨版式
    for (let i = 0; i < normalizedShots.length - 1; i++) {
      normalizedShots[i].end = normalizedShots[i + 1].start
      if (normalizedShots[i].end <= normalizedShots[i].start + 0.3) {
        normalizedShots[i].end = Number((normalizedShots[i].start + 0.5).toFixed(3))
        normalizedShots[i + 1].start = normalizedShots[i].end
      }
      if (normalizedShots[i].layout !== 'studio_clean' && normalizedShots[i + 1].layout === normalizedShots[i].layout) {
        normalizedShots[i + 1].layout = 'studio_clean'
      }
    }
    if (normalizedShots.length > 0) {
      normalizedShots[normalizedShots.length - 1].end = Number(opts.durationSec.toFixed(3))
    }

    return defaultResult(normalizedShots, 'llm')
  } catch (err: any) {
    console.warn('[ai-director] normalize failed:', err instanceof Error ? err.message : String(err))
    return defaultResult([], 'fallback')
  }
}
