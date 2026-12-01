/**
 * 选题雷达脚本辅助工具：违禁词体检、一键安全替换、口播时长估算、分镜拍摄表生成与导出。
 * 纯前端零依赖，供热榜转化抽屉、对标博主盯盘仿写与公司规划共用。
 */

export type ScriptAngleId = 'pain' | 'case' | 'convert'

export const SCRIPT_ANGLES: Array<{ id: ScriptAngleId; label: string; hint: string }> = [
  { id: 'pain', label: '痛点避坑', hint: '先抛踩坑反常识钩子，再给避坑标准' },
  { id: 'case', label: '真实案例', hint: '结合客户真实场景与前后对比建立信任' },
  { id: 'convert', label: '转化引流', hint: '直给解决方案、透明价格与评论区引流' },
]

export type RiskyWordRule = {
  word: string
  replacement: string
  reason: string
  severity: '高风险' | '注意'
}

export type RiskyWordMatch = RiskyWordRule & { count: number }

export type StoryboardShot = {
  index: number
  timeRange: string
  shotType: string
  visualSuggestion: string
  captionKeyword: string
  spokenLine: string
}

export const COMPLIANCE_RULES: RiskyWordRule[] = [
  { word: '绝不', replacement: '坚决避免', reason: '绝对化承诺用语，易触发限流', severity: '高风险' },
  { word: '绝对', replacement: '通常更', reason: '广告法禁用绝对化词', severity: '高风险' },
  { word: '第一', replacement: '口碑靠前', reason: '极限词，容易判定违规推广', severity: '高风险' },
  { word: '根治', replacement: '系统改善', reason: '功效承诺类高风险词', severity: '高风险' },
  { word: '100%', replacement: '绝大多数', reason: '绝对比例表述易限流', severity: '高风险' },
  { word: '百分百', replacement: '高标准', reason: '绝对化表述', severity: '高风险' },
  { word: '最好', replacement: '很省心', reason: '「最」字极限词', severity: '注意' },
  { word: '最划算', replacement: '更省心划算', reason: '「最」字极限词', severity: '注意' },
  { word: '全网', replacement: '很多同城客户', reason: '夸大范围用语', severity: '注意' },
  { word: '彻底解决', replacement: '一步到位排查处理', reason: '绝对化效果承诺', severity: '注意' },
  { word: '彻底', replacement: '深度', reason: '绝对化修饰词', severity: '注意' },
  { word: '底价', replacement: '透明参考价', reason: '价格诱导类敏感词', severity: '注意' },
  { word: '保命', replacement: '实用避坑', reason: '夸大恐吓表述', severity: '注意' },
  { word: '骗局', replacement: '常见套路', reason: '易触发负面争议限流', severity: '注意' },
  { word: '黑心', replacement: '不规范', reason: '攻击性负面词', severity: '注意' },
  { word: '宰客', replacement: '临时加价', reason: '争议性词易降权', severity: '注意' },
  { word: '全额', replacement: '按约', reason: '赔付承诺敏感词', severity: '注意' },
  { word: '秒杀', replacement: '限时直降', reason: '促销诱导敏感词', severity: '注意' },
]

export function detectRiskyWords(script: string): RiskyWordMatch[] {
  if (!script.trim()) return []
  const matches: RiskyWordMatch[] = []
  const covered: Array<[number, number]> = []
  for (const rule of COMPLIANCE_RULES) {
    let idx = 0
    let count = 0
    while (idx < script.length) {
      const hit = script.indexOf(rule.word, idx)
      if (hit === -1) break
      const end = hit + rule.word.length
      if (!covered.some(([s, e]) => hit < e && end > s)) {
        covered.push([hit, end])
        count += 1
      }
      idx = end
    }
    if (count > 0) matches.push({ ...rule, count })
  }
  return matches
}

export function applySafeReplacements(
  script: string,
  targetWord?: string,
): { text: string; replacedCount: number } {
  if (targetWord) {
    const rule = COMPLIANCE_RULES.find((r) => r.word === targetWord)
    if (!rule || !script.includes(rule.word)) return { text: script, replacedCount: 0 }
    const parts = script.split(rule.word)
    return { text: parts.join(rule.replacement), replacedCount: parts.length - 1 }
  }
  let next = script
  let replacedCount = 0
  for (const rule of COMPLIANCE_RULES) {
    if (next.includes(rule.word)) {
      const parts = next.split(rule.word)
      replacedCount += parts.length - 1
      next = parts.join(rule.replacement)
    }
  }
  return { text: next, replacedCount }
}

export function estimateSpokenDuration(script: string): { chars: number; seconds: number; label: string } {
  const chars = script.replace(/\s+/g, '').length
  // 中文短视频口播正常语速约 4.2 字/秒
  const seconds = chars === 0 ? 0 : Math.max(8, Math.round(chars / 4.2))
  const label = seconds >= 60 ? `${Math.floor(seconds / 60)}分${seconds % 60}秒` : `${seconds}秒`
  return { chars, seconds, label }
}

function formatSec(sec: number): string {
  const safe = Math.max(0, Math.round(sec))
  const m = Math.floor(safe / 60)
  const s = safe % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

const SHOT_TEMPLATES: Array<{ shotType: string; visual: (company: string) => string }> = [
  { shotType: '近景抓人开场', visual: () => '主理人或数字人直视镜头近景，前 3 秒抛出反常识痛点钩子。' },
  { shotType: '现场实拍特写', visual: () => '切换产品细节、现场案例或数据对比图，用视觉反差放大痛点共鸣。' },
  { shotType: '标准动作演示', visual: (co) => `展示「${co}」的标准流程、资质背书或透明报价单，强化专业信任。` },
  { shotType: '前后效果对比', visual: () => '前后 50/50 画面对比或客户真实反馈截图，突出可验证结果。' },
  { shotType: '中景口播收口', visual: () => '回到中景口播收尾，画面底部弹出评论区关键词与预约引导花字。' },
]

function extractCaptionKeyword(sentence: string): string {
  const quoted = sentence.match(/「([^」]{2,10})」/)
  if (quoted && quoted[1]) return quoted[1]
  const cleaned = sentence.replace(/[，。！？、；：“”‘’（）()]/g, '').trim()
  return cleaned.slice(0, 10) + (cleaned.length > 10 ? '…' : '')
}

export function generateStoryboardShots(script: string, companyName: string): StoryboardShot[] {
  const sentences = script
    .split(/(?<=[。！？!?])/)
    .map((s) => s.trim())
    .filter(Boolean)
  if (sentences.length === 0) return []
  const count = Math.min(5, Math.max(3, sentences.length))
  const buckets = Array.from({ length: count }, () => '')
  sentences.forEach((sentence, idx) => {
    const bIdx = Math.min(count - 1, Math.floor((idx * count) / sentences.length))
    buckets[bIdx] = buckets[bIdx] ? `${buckets[bIdx]} ${sentence}` : sentence
  })
  const nonEmpty = buckets.filter(Boolean)
  const { seconds: totalSeconds } = estimateSpokenDuration(script)
  const totalChars = nonEmpty.reduce((sum, line) => sum + line.length, 0) || 1
  let cursor = 0
  return nonEmpty.map((line, idx) => {
    const isLast = idx === nonEmpty.length - 1
    const slice = isLast ? Math.max(4, totalSeconds - cursor) : Math.max(4, Math.round((line.length / totalChars) * totalSeconds))
    const endSec = isLast ? Math.max(cursor + 4, totalSeconds) : cursor + slice
    const tpl = SHOT_TEMPLATES[Math.min(idx, SHOT_TEMPLATES.length - 1)] ?? SHOT_TEMPLATES[0]!
    const shot: StoryboardShot = {
      index: idx + 1,
      timeRange: `${formatSec(cursor)}–${formatSec(endSec)}`,
      shotType: tpl.shotType,
      visualSuggestion: tpl.visual(companyName || '当前公司'),
      captionKeyword: extractCaptionKeyword(line),
      spokenLine: line,
    }
    cursor = endSec
    return shot
  })
}

export function exportStoryboardMarkdown(title: string, companyName: string, shots: StoryboardShot[]): string {
  return [
    `# 分镜拍摄脚本：${title}`,
    `- 适用公司档案：${companyName || '当前公司'}`,
    `- 镜头总数：${shots.length} 镜`,
    '',
    '| 镜号 | 时间轴 | 景别 | 画面建议 | 屏幕花字 | 口播台词 |',
    '| :--- | :--- | :--- | :--- | :--- | :--- |',
    ...shots.map(
      (s) => `| 0${s.index} | ${s.timeRange} | ${s.shotType} | ${s.visualSuggestion} | ${s.captionKeyword} | ${s.spokenLine} |`,
    ),
  ].join('\n')
}

export function buildFallbackDraftScript(input: {
  title: string
  companyName: string
  angle: ScriptAngleId
  platformLabel?: string
  author?: string
}): string {
  const co = input.companyName || '我们门店'
  const topic = input.title || '这个热门话题'
  const plat = input.platformLabel || '平台'
  if (input.angle === 'case') {
    return `最近${plat}上「${topic}」特别火，其实前两天我们「${co}」刚帮一位老客户处理过一模一样的情况。很多人一开始图省事，结果越折腾越费钱。我们按标准流程拆解排查后，不到半天就帮他把核心问题理顺了，预算还省了一大截。如果你也在纠结怎么选才不踩坑，评论区打个「方案」，我把同款实操清单发你一份。`
  }
  if (input.angle === 'convert') {
    return `刷到「${topic}」先别急着下单！如果你正打算找靠谱服务，记住这 3 条硬标准：报价提前写清、过程可随时查看、售后有明确兜底。我们「${co}」最近专门整理了一套透明参考方案，把常见隐形加价项全提前列明。想直接看报价和档期的朋友，评论区留言「报价」，我一对一发给你对比。`
  }
  return `为什么大家都在聊「${topic}」？说句大实话，90% 的人第一次碰这事都会踩同一个坑！表面看着便宜省事，其实最容易出问题的环节根本没人提前告诉你。我们在「${co}」一线服务这么多客户，总结出 3 步自查法，照着核对就能少走弯路。先点赞收藏，评论区告诉我你的情况，我直接帮你把关。`
}
