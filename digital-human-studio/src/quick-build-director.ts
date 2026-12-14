import { callModel, defaultModelInfo, extractJson } from './work-copy.js'
import type { QuickBuildAudioMode, QuickBuildBgmOption, QuickBuildVoiceOption } from './quick-build-audio.js'
import { QUICK_BUILD_TEMPLATES, getTemplateSpec, type QuickBuildTemplateId, type QuickBuildThemeKey } from './quick-build-templates.js'

export interface DirectorPlan {
  templateId: QuickBuildTemplateId
  templateName: string
  route: 'animation' | 'digital_human' | 'hybrid'
  routeLabel: string
  reason: string
  palette: {
    theme: QuickBuildThemeKey
    accent: string
  }
  audio: {
    mode: QuickBuildAudioMode
    voiceOptionId: string
    voiceId: string
    voiceName: string
    voiceInstruction: string
    bgmId: string
    bgmName: string
    bgmPath: string
    bgmVolume: number
  }
  pacing: 'fast' | 'medium' | 'steady'
  outputSpec: string
  spec: string
  publicAssets?: {
    presetId?: string
    presetName?: string
    customPalette?: {
      bg: string
      surface: string
      text: string
      accent: string
    }
    fontId?: string
    fontName?: string
    outroId?: string
    outroName?: string
  }
  avatarId?: string
  avatarName?: string
  avatarModelCode?: string
  maxAvatarModel?: string
  xproModel?: string
  bgStyleLabel?: string
  bgPrompt?: string
  bgImageUrl?: string
  outfitStyleLabel?: string
  outfitPrompt?: string
  outfitImageUrl?: string
  fusedAvatarUrl?: string
}

const ROUTE_LABELS: Record<'animation' | 'digital_human' | 'hybrid', string> = {
  animation: '纯代码动画',
  digital_human: '纯数字人口播',
  hybrid: '数字人 + 动画混剪',
}

export const AUDIO_MODE_LABELS: Record<QuickBuildAudioMode, string> = {
  bgm_only: '纯背景音乐（逐字默读）',
  voice_with_bgm: '人声配音 + 轻柔 BGM 混音',
  voice_only: '纯人声口播（无 BGM）',
}

export async function runAiDirector(
  ctx: any,
  input: {
    companyName: string
    hasDigitalHuman: boolean
    avatarName?: string
    preferredVoiceId?: string
    preferredMusic?: string
    topicInput: string
    topicTitle: string
    topicAngle: string
    voices: QuickBuildVoiceOption[]
    bgms: QuickBuildBgmOption[]
    revisionFeedback?: string
    forceTemplateId?: QuickBuildTemplateId
    forceAudioMode?: QuickBuildAudioMode
  },
): Promise<DirectorPlan> {
  const allowedTemplates = input.hasDigitalHuman
    ? QUICK_BUILD_TEMPLATES
    : QUICK_BUILD_TEMPLATES.filter(t => t.route === 'animation')

  const defaultVoice =
    input.voices.find(v => input.preferredVoiceId && (v.id === input.preferredVoiceId || v.voiceId === input.preferredVoiceId))
    || input.voices.find(v => v.isDefault)
    || input.voices[0]

  const defaultBgm =
    input.bgms.find(b => input.preferredMusic && (b.id === input.preferredMusic || b.name === input.preferredMusic))
    || input.bgms[0]

  let pickedTemplateId: QuickBuildTemplateId = input.forceTemplateId || 'T1'
  let pickedTheme: QuickBuildThemeKey | undefined
  let pickedAccent: string | undefined
  let pickedAudioMode: QuickBuildAudioMode | undefined = input.forceAudioMode
  let pickedVoiceOptionId = ''
  let pickedBgmId = ''
  let pickedPacing: 'fast' | 'medium' | 'steady' = 'medium'
  let reason = ''

  const combined = `${input.topicInput} ${input.topicTitle} ${input.topicAngle} ${input.revisionFeedback || ''}`

  if (!input.forceTemplateId && defaultModelInfo(ctx)) {
    try {
      const tplListText = allowedTemplates.map(t => `- ${t.id}（${t.name}）：适合 ${t.bestFor}；默认音频 ${t.defaultAudioMode}`).join('\n')
      const voiceListText = input.voices.map(v => `- ${v.id}：${v.name}`).join('\n') || '无'
      const bgmListText = input.bgms.map(b => `- ${b.id}：${b.name}（${b.note}）`).join('\n') || '无'

      const res = await callModel(ctx, {
        system: `你是短视频 AI 导演。请从给定的真实母版库、音色库、BGM 曲库中为当前选题挑出最佳拍摄方案。只输出合法 JSON，不要 markdown 代码块。
格式：{"templateId":"T1","theme":"dark_news","accent":"#ef4444","audioMode":"bgm_only","voiceOptionId":"","bgmId":"lively","pacing":"medium","reason":"40字以内说明为什么选这套母版与音频"}
规则：
1. templateId 必须从可选母版列表里选；新闻大事件/快讯/单屏逐字优先选 T1；第一步第二步第三步实操教程优先选 T2（若用户明确要单屏逐字播报则选 T1）；强观点反差选 T3；有数字人且偏口播选 T4，既要人设又要步骤演示选 T5。
2. theme 只能是 dark_news / warm_editorial / black_gold / clean_light。
3. audioMode 只能是 bgm_only（新闻单屏逐字配乐）/ voice_with_bgm（人声配音+轻音乐）/ voice_only（纯人声）。数字人模板（T4/T5）必须用 voice_with_bgm 或 voice_only。`,
        user: `公司：${input.companyName}（${input.hasDigitalHuman ? `已配数字人「${input.avatarName || '默认'}」` : '无数字人'}）
用户输入主题：${input.topicInput || '（自动选题）'}
整理后选题：${input.topicTitle}
切入角度：${input.topicAngle}
${input.revisionFeedback ? `用户修改意见：${input.revisionFeedback}\n` : ''}
可选母版：
${tplListText}

可选音色：
${voiceListText}

可选真实 BGM：
${bgmListText}`,
        maxTokens: 600,
        taskKey: 'planDirector',
      })
      const parsed = extractJson(res.text)
      if (parsed && typeof parsed === 'object') {
        const candTpl = String(parsed.templateId || '').trim() as QuickBuildTemplateId
        if (allowedTemplates.some(t => t.id === candTpl)) pickedTemplateId = candTpl
        const candTheme = String(parsed.theme || '').trim() as QuickBuildThemeKey
        if (['dark_news', 'warm_editorial', 'black_gold', 'clean_light'].includes(candTheme)) pickedTheme = candTheme
        if (typeof parsed.accent === 'string' && /^#[0-9a-fA-F]{6}$/.test(parsed.accent.trim())) {
          pickedAccent = parsed.accent.trim()
        }
        const candAudio = String(parsed.audioMode || '').trim() as QuickBuildAudioMode
        if (!pickedAudioMode && ['bgm_only', 'voice_with_bgm', 'voice_only'].includes(candAudio)) {
          pickedAudioMode = candAudio
        }
        if (typeof parsed.voiceOptionId === 'string') pickedVoiceOptionId = parsed.voiceOptionId.trim()
        if (typeof parsed.bgmId === 'string') pickedBgmId = parsed.bgmId.trim()
        if (['fast', 'medium', 'steady'].includes(String(parsed.pacing))) {
          pickedPacing = parsed.pacing
        }
        if (typeof parsed.reason === 'string' && parsed.reason.trim()) {
          reason = parsed.reason.trim()
        }
      }
    } catch { /* smart fallback below */ }
  }

  // Deterministic guard & fallback when LLM is unavailable or forced
  if (!allowedTemplates.some(t => t.id === pickedTemplateId)) {
    if (/新闻|大事件|快讯|播报|动态|逐字|单屏|一个画面/.test(combined)) pickedTemplateId = 'T1'
    else if (/第一步|第二步|步骤|怎么开|开通|教程|清单|避坑/.test(combined)) pickedTemplateId = 'T2'
    else if (input.hasDigitalHuman) pickedTemplateId = /拆解|流程|对比|方案/.test(combined) ? 'T5' : 'T4'
    else pickedTemplateId = 'T3'
  }

  const tpl = getTemplateSpec(pickedTemplateId)
  let audioMode: QuickBuildAudioMode = pickedAudioMode || tpl.defaultAudioMode
  if ((tpl.route === 'digital_human' || tpl.route === 'hybrid') && audioMode === 'bgm_only') {
    audioMode = 'voice_with_bgm'
  }
  if (/纯音乐|不要配音|不用配音|只要音乐|配音乐/.test(combined) && tpl.route === 'animation') {
    audioMode = 'bgm_only'
  }

  const voice =
    input.voices.find(v => v.id === pickedVoiceOptionId || v.voiceId === pickedVoiceOptionId)
    || defaultVoice
    || { id: '', voiceId: '', name: '默认音色', source: 'preset' as const, instruction: '自然口播语气，清晰流畅。' }

  const bgm =
    input.bgms.find(b => b.id === pickedBgmId || b.name === pickedBgmId)
    || defaultBgm
    || { id: '', name: '无可用曲库', path: '', source: 'builtin' as const, note: '' }

  const theme = pickedTheme || tpl.defaultTheme
  const accent = pickedAccent || tpl.defaultAccent
  const bgmVolume = audioMode === 'bgm_only' ? 0.55 : 0.16

  if (!reason) {
    reason = `AI 导演按选题体裁选中「${tpl.name}」，音频采用「${AUDIO_MODE_LABELS[audioMode]}」${audioMode !== 'voice_only' && bgm.name ? `（曲目：${bgm.name}）` : ''}。`
  }

  return {
    templateId: tpl.id,
    templateName: tpl.name,
    route: tpl.route,
    routeLabel: ROUTE_LABELS[tpl.route],
    reason,
    palette: { theme, accent },
    audio: {
      mode: audioMode,
      voiceOptionId: audioMode === 'bgm_only' ? '' : voice.id,
      voiceId: audioMode === 'bgm_only' ? '' : voice.voiceId,
      voiceName: audioMode === 'bgm_only' ? '纯音乐（无人声配音）' : voice.name,
      voiceInstruction: voice.instruction,
      bgmId: audioMode === 'voice_only' ? '' : bgm.id,
      bgmName: audioMode === 'voice_only' ? '无背景音乐' : bgm.name,
      bgmPath: audioMode === 'voice_only' ? '' : bgm.path,
      bgmVolume,
    },
    pacing: pickedPacing,
    outputSpec: tpl.outputSpec,
    spec: `${tpl.id} · ${AUDIO_MODE_LABELS[audioMode]}${audioMode !== 'voice_only' && bgm.name ? ` · BGM「${bgm.name}」` : ''}`,
  }
}
