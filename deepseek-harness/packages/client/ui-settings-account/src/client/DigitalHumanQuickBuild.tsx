// @ts-nocheck — 快速构建：4 步向导 + 6 步审核/自动生视频流水线
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import css from './DigitalHumanQuickBuild.module.css'
import { PostEditTimelineEditor } from './PostEditTimelineEditor'
import { TalkingHeadPostEdit } from './TalkingHeadPostEdit'

type BuildMode = 'template' | 'chat' | 'post_edit'
type ProductionTrack = 'auto' | 'clone' | 'viral_template' | 'animation' | 'digital_human'
type AnimSubMode = 'dynamic' | 'builtin' | 'code_anim'
type PipelineLayout = 'timeline' | 'tabs' | 'stack'
type CopyPlatform = 'douyin' | 'xiaohongshu' | 'shipinhao'
type PromptTab = 'external' | 'internal' | 'mcp'

interface CustomTemplateItem {
  id: string
  name: string
  description?: string
  category?: string
  scope?: string
  version?: number
  useCount?: number
  codeAnimStyleId?: string
  coverUrl?: string
  tags?: string[]
}

interface CodeAnimItem {
  id: string
  name: string
  series: string
  category?: string
  summary?: string
  suitable?: string
  hasLivePreview?: boolean
  previewUrl?: string
  stillUrl?: string
}

interface CompanySummary {
  id: string
  name: string
  hasDigitalHuman: boolean
  hasVoice: boolean
  avatarCount: number
  voiceCount: number
  avatarName?: string
  avatarId?: string
  voiceName?: string
  voiceId?: string
  briefFilled: boolean
  summary: string
}

interface ScriptSegment {
  part: string
  visual: string
  text: string
  words: number
  estSec: number
}

interface PlatformCopy {
  title: string
  body: string
  tags: string[]
}

interface VideoVersion {
  version: string
  label: string
  route: string
  routeLabel: string
  filePath: string
  durationSec: number
  sizeBytes: number
  createdAt: number
  note?: string
}

interface RevisionPlan {
  fromStep: number
  feedback: string
  issues: string[]
  actions: string[]
  target: 2 | 3 | 4 | 5
  targetName: string
  forceRoute?: 'animation' | 'digital_human' | 'hybrid'
}

interface StepState {
  index: number
  key: string
  title: string
  subtitle: string
  status: 'pending' | 'running' | 'awaiting_review' | 'done' | 'failed'
  detail?: string
  error?: string
}

interface DirectorPlan {
  templateId: 'T1' | 'T2' | 'T3' | 'T4' | 'T5'
  templateName: string
  route: string
  routeLabel: string
  reason: string
  palette: { theme: string; accent: string }
  audio: {
    mode: 'bgm_only' | 'voice_with_bgm' | 'voice_only'
    voiceOptionId: string
    voiceId: string
    voiceName: string
    bgmId: string
    bgmName: string
    bgmVolume: number
  }
  pacing: string
  outputSpec: string
  spec: string
  avatarId?: string
  avatarName?: string
  avatarModelCode?: string
  maxAvatarModel?: string
  xproModel?: string
  publicAssets?: {
    presetId?: string
    presetName?: string
    fontId?: string
    fontName?: string
    outroId?: string
    outroName?: string
  }
}

interface QuickBuildCatalog {
  bgmShelfDir?: string
  templates: Array<{ id: string; name: string; shortDesc: string; route: string; defaultAudioMode: string; outputSpec?: string }>
  customTemplates?: CustomTemplateItem[]
  codeAnimTotal?: number
  codeAnimSeries?: Array<{ code: string; label: string; count: number }>
  codeAnimFeatured?: CodeAnimItem[]
  avatars?: Array<{ id: string; name: string; modelCode?: string; isDefault?: boolean; coverUrl?: string; width?: number; height?: number; mediaType?: 'image' | 'video'; durationSec?: number; hasPublicVideo?: boolean }>
  voices: Array<{ id: string; voiceId: string; name: string; source: string }>
  bgms: Array<{ id: string; name: string; source: string; note: string; removable?: boolean; sizeBytes?: number }>
  presets?: Array<{ id: string; name: string; source: string; note: string; preset?: { bg: string; accent: string; text: string } }>
  fonts?: Array<{ id: string; name: string; source: string; note: string }>
  introOutros?: Array<{ id: string; name: string; mediaType?: string; note: string }>
  audioModes: Array<{ id: string; label: string }>
}

interface ReferenceVideoAnalysis {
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
  recommendedTemplateId?: 'T1' | 'T2' | 'T3'
  recommendedTemplateName?: string
  isDark: boolean
  bgHex: string
  surfaceHex: string
  textHex: string
  accentHex: string
  analysisSteps?: Array<{ step: string; result: string }>
  cloneBlueprint?: {
    scriptAction: string
    visualAction: string
    renderAction: string
    nextAction: string
  }
  summary: string
  transcript?: {
    text: string
    segmentCount: number
    segments?: Array<{ start?: number; end?: number; text: string }>
    language?: string
    charCount?: number
    charsPerSec?: number
    speechRateLabel?: string
  }
  transcriptStatus?: 'ok' | 'skipped' | 'degraded'
  transcriptNote?: string
  scriptDeconstruction?: {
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
  visualAnalysis?: {
    status: 'ok' | 'degraded'
    keyframes: Array<{ sec: number; label: string; dataUrl: string }>
    layoutType: string
    subtitleStyle: string
    visualHighlights: string[]
    note?: string
  }
}

interface QuickBuildChatLogItem {
  at: number
  stage: string
  detail?: string
  status?: 'running' | 'done' | 'failed' | 'info'
}

interface QuickBuildChatTask {
  format: 'dh_anim' | 'pure_anim' | 'dh_only' | 'auto_mix'
  formatLabel: string
  idea: string
  refText?: string
  duration: '30s' | '60s' | '90s'
  confirmFirst: boolean
  avatarId?: string
  avatarName?: string
  avatarType?: 'photo' | 'video'
  modelTier?: string
  voiceKey?: string
  voiceId?: string
  voiceName?: string
  voiceEngine?: 'auto' | 'niwa' | 'indextts'
  voiceSpeed?: number
  voiceEmotionId?: string
  voiceEmotionName?: string
  launchedAt?: number
  promptSent?: string
  stageText?: string
  progress?: number
  logs?: QuickBuildChatLogItem[]
  outputVideoPath?: string
  outputWorkId?: string
}

interface QuickBuildRun {
  id: string
  spaceId: string
  companyName: string
  topicInput: string
  reviewMode: boolean
  runMode?: 'template' | 'chat'
  wizardStep?: number
  chatTask?: QuickBuildChatTask
  createdAt?: number
  updatedAt?: number
  referenceAnalysis?: ReferenceVideoAnalysis
  status: 'running' | 'awaiting_review' | 'failed' | 'completed' | 'cancelled'
  currentStep: number
  companySnapshot: CompanySummary
  hotTopicsUsed: string[]
  topicResult?: {
    title: string
    angle: string
    hotSource: string
    hook: string
    keyPoints: string[]
    selectedCandidateId?: string
    candidates?: Array<{
      id: string
      title: string
      angle: string
      hotSource: string
      hook: string
      keyPoints: string[]
      searchKeyword?: string
      viralRef?: string
      recommended?: boolean
    }>
    researchEvidence?: {
      searchKeywords: string[]
      viralVideos: Array<{ title: string; platform: string; metric?: string; url?: string; awemeId?: string; author?: string; diggCount?: number; heat?: number; publishDate?: string; playUrl?: string }>
      webHits: Array<{ title: string; snippet?: string; url?: string }>
      sourcesUsed: string[]
    }
  }
  directorPlan?: DirectorPlan
  routeResult?: {
    route: string
    routeLabel: string
    visualStyle?: string
    visualStyleLabel?: string
    templateId?: string
    templateName: string
    styleId: string
    reason: string
    spec: string
    outputSpec: string
  }
  scriptResult?: {
    segments: ScriptSegment[]
    totalWords: number
    totalEstSec: number
    pacingWarning?: string
  }
  renderResult?: {
    subStep: string
    progress: number
    audioNote?: string
    fallbackAvailable?: boolean
  }
  copyResult?: {
    douyin: PlatformCopy
    xiaohongshu: PlatformCopy
    shipinhao: PlatformCopy
  }
  customCopy?: {
    title?: string
    body?: string
    mode?: string
    styleLabel?: string
  }
  preSynthesizedVoiceover?: {
    path?: string
    audioUrl?: string
    localUrl?: string
    durationSec?: number
    voiceId?: string
    voiceName?: string
    speed?: number
    emotionLabel?: string
  }
  versions: VideoVersion[]
  activeVersion?: string
  revisionCount: number
  lastRevision?: RevisionPlan
  importedWorkId?: string
  importedLocalPath?: string
  postEdit?: {
    status?: string
    templateId?: string
    templateLabel?: string
    taskId?: string
    progress?: number
    stageText?: string
    outputVideoPath?: string
    outputVersion?: string
    jianyingDraftPath?: string
    projectPath?: string
    error?: string
    updatedAt?: number
    pluginSummary?: {
      activePlugins: string[]
      directorMode?: string
      asrFromCache?: boolean
      silenceSavedSec?: number
      faceZoneDetected?: boolean
      audioMode?: string
      onlineMediaCount?: number
      onlineMediaProviders?: string[]
      qcStatus?: string
      qcSummary?: string
    }
  }
  steps: StepState[]
}

interface PostEditSubtitleItem {
  start: number
  end: number
  text: string
  keyword?: string
  sfx?: string
}

interface PostEditPlan {
  runId?: string
  templateId: string
  topTitle: string
  bottomTitle: string
  durationSec: number
  asrMatched?: boolean
  sourceVersion: string
  sourceVideoPath: string
  subtitleItems: PostEditSubtitleItem[]
}

interface PostEditStylePreset {
  id: string
  no: string
  name: string
  tier: '精致' | '简易'
  theme: 'collage_vlog' | 'trendy_bilingual_red' | 'trendy_red' | 'trendy_gold' | 'trendy_cyan' | 'serif_behind'
  bgmDefault: boolean
  removeSilenceDefault: boolean
  posterBig: string
  posterSub: string
  bgGradient: string
  accentColor: string
  desc: string
}

const POST_EDIT_STYLES: PostEditStylePreset[] = [
  {
    id: 'collage_vlog',
    no: '01',
    name: '裂纸拼贴 · 大V混剪',
    tier: '精致',
    theme: 'collage_vlog',
    bgmDefault: true,
    removeSilenceDefault: false,
    posterBig: '大V混剪',
    posterSub: '贴纸抠像 · 撕纸网点 · 多镜切换',
    bgGradient: 'linear-gradient(155deg, #2d2015 0%, #7a4b1f 46%, #18130e 100%)',
    accentColor: '#f59e0b',
    desc: '6种大V镜头自动交替：粗白描边贴纸人像、背后镂空大字、揉皱纸张竖排大字+圆形画中画、半调网点撕纸+黑白重影、米白卡片堆叠，音画精准同步。',
  },
  {
    id: 'chijin_red',
    no: '02',
    name: '赤金品牌志',
    tier: '精致',
    theme: 'trendy_red',
    bgmDefault: true,
    removeSilenceDefault: true,
    posterBig: '网感包装',
    posterSub: '剪辑手法 · 高级红',
    bgGradient: 'linear-gradient(155deg, #421210 0%, #8f221b 45%, #160c0c 100%)',
    accentColor: '#f97316',
    desc: '强冲击赤红花字与关键词爆闪，抓前三秒完播率，适合观点输出与带货引流。',
  },
  {
    id: 'jiaopian_cyan',
    no: '03',
    name: '胶片记忆馆',
    tier: '精致',
    theme: 'trendy_cyan',
    bgmDefault: true,
    removeSilenceDefault: false,
    posterBig: '电影质感',
    posterSub: '极简白青 · 叙事节奏',
    bgGradient: 'linear-gradient(155deg, #0f2933 0%, #1d596b 48%, #0d161b 100%)',
    accentColor: '#38bdf8',
    desc: '清新电影感白青色标题条，呼吸感字幕排版，适合故事讲述、品牌创始人自述。',
  },
  {
    id: 'liezhi_red',
    no: '04',
    name: '裂纸拼贴志',
    tier: '简易',
    theme: 'trendy_red',
    bgmDefault: true,
    removeSilenceDefault: true,
    posterBig: '快节奏',
    posterSub: '智能去气口 · 爽感',
    bgGradient: 'linear-gradient(155deg, #332417 0%, #7c4d25 46%, #171310 100%)',
    accentColor: '#fb923c',
    desc: '自动剪除停顿气口，紧凑字幕卡点推进，轻量高效适合日更口播。',
  },
  {
    id: 'mojin_gold',
    no: '05',
    name: '墨金数据志',
    tier: '精致',
    theme: 'trendy_gold',
    bgmDefault: true,
    removeSilenceDefault: true,
    posterBig: '智能剪辑',
    posterSub: '数据金句 · 权威感',
    bgGradient: 'linear-gradient(155deg, #1b221a 0%, #485b35 46%, #111510 100%)',
    accentColor: '#eab308',
    desc: '数字与金句高亮强化，适合行业拆解、算账分析与专业顾问类账号。',
  },
  {
    id: 'shishi_red',
    no: '06',
    name: '时事长镜头',
    tier: '精致',
    theme: 'trendy_red',
    bgmDefault: false,
    removeSilenceDefault: true,
    posterBig: '剪辑手法',
    posterSub: '热点速评 · 强焦点',
    bgGradient: 'linear-gradient(155deg, #3b1318 0%, #7d1f2a 48%, #151014 100%)',
    accentColor: '#ef4444',
    desc: '新闻热点大标题压屏，人声清晰无干扰配乐，突出观点锐度。',
  },
  {
    id: 'xinghuan_cyan',
    no: '07',
    name: '星环絮语',
    tier: '简易',
    theme: 'trendy_cyan',
    bgmDefault: true,
    removeSilenceDefault: false,
    posterBig: '科技蓝调',
    posterSub: '清爽字幕 · AI/效率',
    bgGradient: 'linear-gradient(155deg, #181a38 0%, #373c85 48%, #0e1022 100%)',
    accentColor: '#60a5fa',
    desc: '现代科技感蓝紫调性，清晰易读，适合软件、AI 工具与效率测评。',
  },
  {
    id: 'shanhe_gold',
    no: '08',
    name: '山河手账',
    tier: '精致',
    theme: 'trendy_gold',
    bgmDefault: true,
    removeSilenceDefault: false,
    posterBig: '留白美学',
    posterSub: '温润衬线 · 慢节奏',
    bgGradient: 'linear-gradient(155deg, #2b261c 0%, #5c5138 48%, #161410 100%)',
    accentColor: '#d97706',
    desc: '舒缓手账排版与柔和氛围配乐，适合生活方式、文旅与文化访谈。',
  },
  {
    id: 'juhao_red',
    no: '09',
    name: '巨号清单志',
    tier: '精致',
    theme: 'trendy_red',
    bgmDefault: true,
    removeSilenceDefault: true,
    posterBig: '干货清单',
    posterSub: '结构化分点 · 收藏向',
    bgGradient: 'linear-gradient(155deg, #271a1c 0%, #592e33 48%, #131112 100%)',
    accentColor: '#f43f5e',
    desc: '分点结构清晰突出，引导观众点赞收藏，适合“3个方法/5个避坑”类脚本。',
  },
  {
    id: 'wucheng_cyan',
    no: '10',
    name: '雾城映像',
    tier: '简易',
    theme: 'trendy_cyan',
    bgmDefault: false,
    removeSilenceDefault: false,
    posterBig: '极简口播',
    posterSub: '原声直出 · 干净字幕',
    bgGradient: 'linear-gradient(155deg, #1c2830 0%, #3b5362 48%, #11161a 100%)',
    accentColor: '#22d3ee',
    desc: '克制干净的基础字幕与上下标题，不做多余特效，最贴近真实分享感。',
  },
  {
    id: 'liubai_gold',
    no: '11',
    name: '留白序章',
    tier: '简易',
    theme: 'trendy_gold',
    bgmDefault: true,
    removeSilenceDefault: false,
    posterBig: '轻包装',
    posterSub: '优雅金线 · 访谈感',
    bgGradient: 'linear-gradient(155deg, #222325 0%, #44474d 48%, #121315 100%)',
    accentColor: '#fbbf24',
    desc: '低调高级的浅灰黑底与细金标题，适配多数商业与专业知识口播。',
  },
  {
    id: 'jiujian_cyan',
    no: '12',
    name: '旧笺温言',
    tier: '简易',
    theme: 'trendy_cyan',
    bgmDefault: true,
    removeSilenceDefault: true,
    posterBig: '温暖叙事',
    posterSub: '轻快剪辑 · 情感共鸣',
    bgGradient: 'linear-gradient(155deg, #2c2017 0%, #614632 48%, #17120e 100%)',
    accentColor: '#34d399',
    desc: '柔和暖调配轻快节奏剪辑，适合日常感悟、老板随笔与客户案例分享。',
  },
  {
    id: 'koubo_serif_behind',
    no: '13',
    name: '字在人后 · 思源宋大字',
    tier: '精致',
    theme: 'serif_behind',
    bgmDefault: true,
    removeSilenceDefault: true,
    posterBig: '字在人后',
    posterSub: '人像抠像压字 · 思源粗宋 · 烫金字幕',
    bgGradient: 'linear-gradient(155deg, #1f170f 0%, #5c3f18 48%, #0f0d0a 100%)',
    accentColor: '#e2b45c',
    desc: '招牌竖屏口播风格：超大思源粗宋压在人像肩后，搭配烫金渐变关键词字幕，开场即有电影大片感。',
  },
  {
    id: 'trendy_bilingual_red',
    no: '14',
    name: '网感口播 · 高级红双语',
    tier: '精致',
    theme: 'trendy_bilingual_red',
    bgmDefault: true,
    removeSilenceDefault: true,
    posterBig: '高级红双语',
    posterSub: '中英双语 · 错落分层 · 金句缩放',
    bgGradient: 'linear-gradient(155deg, #4a0d12 0%, #a81c23 48%, #16090a 100%)',
    accentColor: '#a81c23',
    desc: '双行反色高级红标题 + 自动中英双语字幕 + 错落分层重点句 + 关键词红字白边弹动与金句缩放，100% 本地极速出片并同步剪映草稿。',
  },
  {
    id: 'pip_six_layouts',
    no: '15',
    name: '人物画中画 · 六镜排版',
    tier: '精致',
    theme: 'collage_vlog',
    bgmDefault: true,
    removeSilenceDefault: true,
    posterBig: '六镜画中画',
    posterSub: '圆形/圆角方框画中画 · 上下分屏 · 磨砂角标',
    bgGradient: 'linear-gradient(155deg, #102436 0%, #1d4e6e 48%, #0d131a 100%)',
    accentColor: '#38bdf8',
    desc: '6 种口播人物画中画与分屏构图自动切换：顶圆画中画、双圆聚焦、上画下方、上人下画分屏、磨砂角标与上画下圆，干净高级不疲劳。',
  },
  {
    id: 'kinetic_subtitle_pro',
    no: '16',
    name: '高级感花字 · 节奏口播',
    tier: '精致',
    theme: 'trendy_red',
    bgmDefault: true,
    removeSilenceDefault: true,
    posterBig: '高级花字',
    posterSub: '红白撞色强调 · 节奏去气口 · 爆款音效点缀',
    bgGradient: 'linear-gradient(155deg, #2b0f12 0%, #7a1820 48%, #111114 100%)',
    accentColor: '#ef4444',
    desc: '高对比红白重点词放大叠压 + 自动压缩口播气口 + 匹配高频口播转场与按键/水滴音效，纯口播也能抓眼有节奏。',
  },
]

export interface DigitalHumanQuickBuildProps {
  activeSpaceId: string
  prefillTopic?: string
  onConsumePrefill?: () => void
  resumeRunId?: string
  onConsumeResumeRun?: () => void
  onSuspendToBackground?: (runId: string) => void
  onTaskUpdated?: () => void
  onSelectSpace?: (spaceId: string) => void
  onOpenWorks?: (spaceId: string) => void
  onOpenIpAssets?: (spaceId: string) => void
  onOpenPublicAssets?: () => void
  onOpenPlatformAccounts?: (spaceId?: string) => void
  onAskAi?: (prompt: string, spaceId: string) => void
}

const SHORT_NAMES: Record<number, string> = {
  1: '公司资产',
  2: '热点选题',
  3: '匹配形态',
  4: '生成脚本',
  5: '渲染合成',
  6: '预览入库',
  7: '剪辑模板',
}

function stepStatusLabel(status: StepState['status']): string {
  if (status === 'done') return '已完成'
  if (status === 'running') return '执行中…'
  if (status === 'awaiting_review') return '待审核'
  if (status === 'failed') return '执行失败'
  return '等待中'
}

export function DigitalHumanQuickBuild({
  activeSpaceId,
  prefillTopic,
  onConsumePrefill,
  resumeRunId,
  onConsumeResumeRun,
  onSuspendToBackground,
  onTaskUpdated,
  onSelectSpace,
  onOpenWorks,
  onOpenIpAssets,
  onOpenPublicAssets,
  onOpenPlatformAccounts,
  onAskAi,
}: DigitalHumanQuickBuildProps) {
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3 | 4 | 5 | 6 | 7 | 8>(1)
  // Step 8: 标题与封面
  const [coverStyles, setCoverStyles] = useState<Array<{
    id: string
    name: string
    note: string
    tags: string[]
    url: string
    source: 'builtin' | 'custom'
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
  }>>([])
  const [coverStylesLoading, setCoverStylesLoading] = useState(false)
  const [coverMode, setCoverMode] = useState<'style' | 'custom'>('style')
  const [selectedCoverStyleId, setSelectedCoverStyleId] = useState('')
  const [coverTitleText, setCoverTitleText] = useState('')
  const [coverPlatform, setCoverPlatform] = useState<'douyin' | 'xiaohongshu' | 'shipinhao'>('douyin')
  const [coverPlatforms, setCoverPlatforms] = useState<Record<'douyin' | 'xiaohongshu' | 'shipinhao', { title: string; body: string; tags: string[] }>>({
    douyin: { title: '', body: '', tags: [] },
    xiaohongshu: { title: '', body: '', tags: [] },
    shipinhao: { title: '', body: '', tags: [] },
  })
  const [coverPromptText, setCoverPromptText] = useState('')
  const [coverModelUsed, setCoverModelUsed] = useState('')
  const [coverGeneratingTitle, setCoverGeneratingTitle] = useState(false)
  const [coverCustomBgUrl, setCoverCustomBgUrl] = useState('')
  const [coverAiBgGenerating, setCoverAiBgGenerating] = useState(false)
  const [coverGenerating, setCoverGenerating] = useState(false)
  const [coverSavingToWorks, setCoverSavingToWorks] = useState(false)
  const [coverSavedWorkId, setCoverSavedWorkId] = useState('')
  const [coverError, setCoverError] = useState('')
  const [coverResult, setCoverResult] = useState<{
    url: string
    path: string
    fileName: string
    title: string
    styleName: string
    createdAt: number
  } | null>(null)
  const [coverHistory, setCoverHistory] = useState<Array<{
    id: string
    url: string
    path: string
    fileName: string
    title: string
    styleName: string
    createdAt: number
  }>>([])
  const [coverHistoryOpen, setCoverHistoryOpen] = useState(false)
  const coverUploadInputRef = useRef<HTMLInputElement | null>(null)
  // Step 7: 剪辑模板（大V风格选片墙 + 剪辑进度 + 成片对比与剪映草稿）
  const [editStyles, setEditStyles] = useState<PostEditStylePreset[]>(POST_EDIT_STYLES)
  const [editStylesTotal, setEditStylesTotal] = useState<number>(POST_EDIT_STYLES.length)
  const [postEditFilter, setPostEditFilter] = useState<'all' | 'lite' | 'pro'>('all')
  const [postEditStyleId, setPostEditStyleId] = useState<string>('collage_vlog')
  const [postEditViewMode, setPostEditViewMode] = useState<'wall' | 'progress' | 'result' | 'editor'>('wall')
  const [postEditPlan, setPostEditPlan] = useState<PostEditPlan | null>(null)
  const [postEditPlanning, setPostEditPlanning] = useState(false)
  const [postEditTopTitle, setPostEditTopTitle] = useState('')
  const [postEditBottomTitle, setPostEditBottomTitle] = useState('')
  const postEditPlanReqSeqRef = useRef(0)
  const [postEditBgm, setPostEditBgm] = useState(true)
  const [postEditRemoveSilence, setPostEditRemoveSilence] = useState(true)
  const [postEditExportDraft, setPostEditExportDraft] = useState(true)
  const [postEditConfigOpen, setPostEditConfigOpen] = useState(false)
  const [postEditPluginsOpen, setPostEditPluginsOpen] = useState(false)
  const [postEditPreviewStyleId, setPostEditPreviewStyleId] = useState<string | null>(null)
  const [postEditRendering, setPostEditRendering] = useState(false)
  const [postEditProgress, setPostEditProgress] = useState(0)
  const [postEditStageText, setPostEditStageText] = useState('正在准备风格剪辑资源...')
  const [postEditTaskId, setPostEditTaskId] = useState('')
  const [postEditError, setPostEditError] = useState('')
  const [postEditCompareMode, setPostEditCompareMode] = useState<'edited' | 'raw'>('edited')
  // Step 5: 配音合成（音色库 + 语速 + 情绪 + 整篇配音试听）
  const [voiceoverItems, setVoiceoverItems] = useState<Array<{
    key: string
    id: string
    name: string
    subtitle: string
    voiceId: string
    instruction: string
    previewUrl?: string
    publicAssetId?: string
    voiceKind?: 'preset' | 'cloned' | 'sample'
    source: 'company' | 'public'
  }>>([])
  const [voiceoverEmotions, setVoiceoverEmotions] = useState<Array<{
    id: string
    name: string
    instruction: string
    kind?: 'preset' | 'sample'
  }>>([])
  const [voiceoverLoading, setVoiceoverLoading] = useState(false)
  const [voiceoverSearch, setVoiceoverSearch] = useState('')
  const [selectedVoiceKey, setSelectedVoiceKey] = useState('')
  const [voiceoverEngine, setVoiceoverEngine] = useState<'auto' | 'niwa' | 'indextts'>('auto')
  const [voiceoverSpeed, setVoiceoverSpeed] = useState(1.0)
  const [selectedEmotionId, setSelectedEmotionId] = useState('natural')
  const [voiceoverTitle, setVoiceoverTitle] = useState('')
  const [voiceoverScript, setVoiceoverScript] = useState('')
  const [voiceoverSourceMeta, setVoiceoverSourceMeta] = useState<{
    mode?: string
    styleLabel?: string
    sourceVideo?: any
  } | null>(null)
  const [voiceoverSynthesizing, setVoiceoverSynthesizing] = useState(false)
  const [voiceoverError, setVoiceoverError] = useState('')
  const [voiceoverResult, setVoiceoverResult] = useState<{
    path: string
    audioUrl: string
    localUrl: string
    durationSec: number
    voiceId: string
    voiceName: string
    emotionName: string
    speed: number
    instruction: string
    createdAt: number
  } | null>(null)
  const [voiceoverHistory, setVoiceoverHistory] = useState<Array<{
    id: string
    path: string
    audioUrl: string
    localUrl: string
    durationSec: number
    voiceId: string
    voiceName: string
    emotionName: string
    speed: number
    instruction: string
    title: string
    createdAt: number
  }>>([])
  const [voiceoverHistoryOpen, setVoiceoverHistoryOpen] = useState(false)
  const [playingVoicePreviewId, setPlayingVoicePreviewId] = useState<string | null>(null)
  const voicePreviewAudioRef = useRef<HTMLAudioElement | null>(null)
  const voiceUploadInputRef = useRef<HTMLInputElement | null>(null)
  const [voiceUploading, setVoiceUploading] = useState(false)
  const [voiceRecordOpen, setVoiceRecordOpen] = useState(false)
  const [voiceRecordName, setVoiceRecordName] = useState('')
  const [voiceRecordScriptIdx, setVoiceRecordScriptIdx] = useState(0)
  const [voiceRecordScriptText, setVoiceRecordScriptText] = useState('')
  const [voiceRecordStatus, setVoiceRecordStatus] = useState<'idle' | 'recording' | 'recorded'>('idle')
  const [voiceRecordSeconds, setVoiceRecordSeconds] = useState(0)
  const [voiceRecordLevels, setVoiceRecordLevels] = useState<number[]>(() => Array(16).fill(4))
  const [voiceRecordBlob, setVoiceRecordBlob] = useState<Blob | null>(null)
  const [voiceRecordPreviewUrl, setVoiceRecordPreviewUrl] = useState('')
  const [voiceRecordError, setVoiceRecordError] = useState('')
  const voiceRecStreamRef = useRef<MediaStream | null>(null)
  const voiceRecCtxRef = useRef<AudioContext | null>(null)
  const voiceRecProcessorRef = useRef<ScriptProcessorNode | null>(null)
  const voiceRecAnalyserRef = useRef<AnalyserNode | null>(null)
  const voiceRecChunksRef = useRef<Float32Array[]>([])
  const voiceRecSampleRateRef = useRef<number>(44100)
  const voiceRecTimerRef = useRef<any>(null)
  const voiceRecRafRef = useRef<number | null>(null)
  const [voiceoverMode, setVoiceoverMode] = useState<'script' | 'result'>('script')
  const [voiceoverProgress, setVoiceoverProgress] = useState(0)
  const [voiceoverProgressHint, setVoiceoverProgressHint] = useState('正在合成整篇配音...')
  const voiceoverProgressTimerRef = useRef<any>(null)
  const voiceoverPlayerRef = useRef<HTMLAudioElement | null>(null)
  const voiceWaveRef = useRef<HTMLDivElement | null>(null)
  const [voiceoverPlaying, setVoiceoverPlaying] = useState(false)
  const [voiceoverCurrentTime, setVoiceoverCurrentTime] = useState(0)
  const [voiceoverDuration, setVoiceoverDuration] = useState(0)
  const [voiceoverScrubbing, setVoiceoverScrubbing] = useState(false)
  const [voiceoverScrubRatio, setVoiceoverScrubRatio] = useState<number | null>(null)
  const [voiceoverHoverRatio, setVoiceoverHoverRatio] = useState<number | null>(null)
  const [voiceoverEmotionPickerOpen, setVoiceoverEmotionPickerOpen] = useState(false)

  useEffect(() => {
    if (!voiceoverPlaying || voiceoverScrubbing) return
    let rafId = 0
    const tick = () => {
      const el = voiceoverPlayerRef.current
      if (el && !el.paused) {
        setVoiceoverCurrentTime(el.currentTime)
      }
      rafId = requestAnimationFrame(tick)
    }
    rafId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafId)
  }, [voiceoverPlaying, voiceoverScrubbing])
  // Step 4: 出选题（1 导入公司资料 → 2 搜索数据 → 3 选热点关键词 → 4 选择最终主题）
  const [researchLoading, setResearchLoading] = useState(false)
  const [researchError, setResearchError] = useState('')
  const [researchProgress, setResearchProgress] = useState<{
    percent: number
    stage: string
    detail?: string
    logs?: Array<{ text: string; status: 'running' | 'done' | 'warn' | 'error'; at?: number }>
  } | null>(null)
  const researchProgressTimerRef = useRef<any>(null)
  const [researchData, setResearchData] = useState<{
    companySummary?: { companyName: string; business?: string; industry?: string; hasBrief?: boolean; avatarCount?: number; voiceCount?: number; avatarNames?: string[] }
    seedKeywords: string[]
    hotKeywords: string[]
    keywordSource?: 'ai' | 'fallback'
    keywordModel?: string
    keywordError?: string
    timeRange?: '1h' | '1d' | '3d' | '7d'
    viralVideos: Array<{ title: string; platform: string; metric?: string; url?: string; awemeId?: string; author?: string; diggCount?: number; heat?: number; publishDate?: string; playUrl?: string; boardLabels?: string[]; playCount?: string; fansCount?: string; viralRatio?: string; finishRate?: string; followGain?: string; matchedKeyword?: string; matchedKeywords?: string[] }>
    hotBoards?: Partial<Record<'total' | 'low_fan' | 'high_finish' | 'high_follow' | 'high_like', Array<{ title: string; platform: string; metric?: string; url?: string; awemeId?: string; author?: string; diggCount?: number; heat?: number; publishDate?: string; playUrl?: string; boardLabels?: string[]; playCount?: string; fansCount?: string; viralRatio?: string; finishRate?: string; followGain?: string; matchedKeyword?: string; matchedKeywords?: string[] }>>>
    webHits: Array<{ title: string; snippet?: string; url?: string }>
    sourcesUsed: string[]
    platformTrace?: Array<{ pluginId?: string; platform: string; query: string; status: 'ok' | 'missing_cookie' | 'cookie_expired' | 'captcha_required' | 'env_missing' | 'empty' | 'error'; keywordCount: number; videoCount: number; note?: string; actionHint?: string }>
    candidates: Array<{ id: string; title: string; angle: string; hotSource: string; hook: string; keyPoints: string[]; searchKeyword?: string; viralRef?: string; recommended?: boolean }>
  } | null>(null)
  const [pluginStatuses, setPluginStatuses] = useState<Array<{
    pluginId: 'dy_hot' | 'dy_index' | 'dy' | 'xhs'
    name: string
    platformLabel: string
    status: 'ready' | 'missing_cookie' | 'cookie_expired' | 'captcha_required' | 'env_missing' | 'error'
    ready: boolean
    statusLabel: string
    detail: string
    actionHint: string
    cookieSource: string
    cookieCount?: number
    authorizedAt?: number
    expiresAt?: number
    lastError?: string
    supportsManualCookie: boolean
  }>>([])
  const [pluginStatusLoading, setPluginStatusLoading] = useState(false)
  const [authorizingPluginId, setAuthorizingPluginId] = useState<string>('')
  const [cookieEditPluginId, setCookieEditPluginId] = useState<string>('')
  const [cookieDraftText, setCookieDraftText] = useState<string>('')
  const [pluginNotice, setPluginNotice] = useState<string>('')
  const [pluginError, setPluginError] = useState<string>('')
  const [authPromptOpen, setAuthPromptOpen] = useState<boolean>(false)
  const [qrSession, setQrSession] = useState<{
    sessionId: string
    pluginId: 'dy_hot' | 'dy_index' | 'dy' | 'xhs'
    name: string
    platformLabel: string
    appName: string
    status: 'starting' | 'waiting_scan' | 'succeeded' | 'failed' | 'cancelled'
    qrDataUrl?: string
    message: string
    error?: string
  } | null>(null)
  const [customKwInput, setCustomKwInput] = useState<string>('')
  const [searchExecuted, setSearchExecuted] = useState<boolean>(false)
  const [selectedHotKeywords, setSelectedHotKeywords] = useState<string[]>([])
  const [hotTimeRange, setHotTimeRange] = useState<'1h' | '1d' | '3d' | '7d'>('7d')
  const [activeHotBoard, setActiveHotBoard] = useState<'all' | 'total' | 'low_fan' | 'high_finish' | 'high_follow' | 'high_like'>('all')
  const [activeKeywordFilter, setActiveKeywordFilter] = useState<string>('all')
  const [hotFilterOpen, setHotFilterOpen] = useState<boolean>(false)
  const [selectedHotVideos, setSelectedHotVideos] = useState<string[]>([])
  const [focusedHotVideoKey, setFocusedHotVideoKey] = useState<string>('')
  const [originalModalVideo, setOriginalModalVideo] = useState<any | null>(null)
  const [originalStyleKey, setOriginalStyleKey] = useState<'solve' | 'recommend' | 'reveal' | 'case' | 'question'>('solve')
  const [originalPersona, setOriginalPersona] = useState<string>('')
  const [customPersonaInput, setCustomPersonaInput] = useState<string>('')
  const [showCustomPersonaInput, setShowCustomPersonaInput] = useState<boolean>(false)
  const [copyGenProgress, setCopyGenProgress] = useState<{ mode: 'imitate' | 'original'; percent: number; stageText: string; styleLabel?: string } | null>(null)
  const [copyPreview, setCopyPreview] = useState<{
    id: string
    mode: 'imitate' | 'original'
    styleKey?: 'solve' | 'recommend' | 'reveal' | 'case' | 'question'
    styleLabel: string
    persona: string
    title: string
    body: string
    sourceVideo: any
    sourceRank: number
    createdAt: number
  } | null>(null)
  const [copyHistory, setCopyHistory] = useState<Array<{
    id: string
    mode: 'imitate' | 'original'
    styleKey?: 'solve' | 'recommend' | 'reveal' | 'case' | 'question'
    styleLabel: string
    persona: string
    title: string
    body: string
    sourceVideo: any
    sourceRank: number
    createdAt: number
  }>>([])
  const [copyHistoryOpen, setCopyHistoryOpen] = useState<boolean>(false)
  const [copyPreviewCopied, setCopyPreviewCopied] = useState<boolean>(false)
  const [copyEditingBody, setCopyEditingBody] = useState<boolean>(false)
  const [legalReviewState, setLegalReviewState] = useState<{
    status: 'idle' | 'running' | 'done' | 'error'
    percent: number
    issues: Array<{ id: string; original: string; replacement: string; reason: string; category: string; severity: 'high' | 'medium' }>
    summary?: string
    error?: string
  }>({ status: 'idle', percent: 0, issues: [] })
  const [pickedTopicId, setPickedTopicId] = useState<string>('')
  const [customFinalTitle, setCustomFinalTitle] = useState<string>('')
  const [topicRefineHint, setTopicRefineHint] = useState<string>('')
  const [detailTopicCand, setDetailTopicCand] = useState<{ id: string; title: string; angle: string; hotSource: string; hook: string; keyPoints: string[]; searchKeyword?: string; viralRef?: string; recommended?: boolean } | null>(null)
  const [refreshModalOpen, setRefreshModalOpen] = useState<boolean>(false)
  const [transcriptModalVideo, setTranscriptModalVideo] = useState<{ title: string; platform: string; metric?: string; url?: string; awemeId?: string; author?: string; diggCount?: number; publishDate?: string; playUrl?: string } | null>(null)
  const [transcriptCache, setTranscriptCache] = useState<Record<string, { text: string; charCount: number; durationSec?: number; videoUrl?: string }>>({})
  const [transcriptLoading, setTranscriptLoading] = useState<boolean>(false)
  const [transcriptProgress, setTranscriptProgress] = useState<{ percent: number; stage: string; detail?: string; videoUrl?: string } | null>(null)
  const transcriptProgressTimerRef = useRef<any>(null)
  const transcriptFileInputRef = useRef<HTMLInputElement | null>(null)
  const [transcriptManualMode, setTranscriptManualMode] = useState<boolean>(false)
  const [transcriptManualDraft, setTranscriptManualDraft] = useState<string>('')
  const [transcriptSavingManual, setTranscriptSavingManual] = useState<boolean>(false)
  const [transcriptError, setTranscriptError] = useState<string>('')
  const [transcriptCopied, setTranscriptCopied] = useState<boolean>(false)
  const [topicSubStep, setTopicSubStep] = useState<1 | 2 | 3 | 4>(2)
  const [kwConfirmed, setKwConfirmed] = useState<boolean>(false)
  const [companies, setCompanies] = useState<CompanySummary[]>([])
  const [loadingCompanies, setLoadingCompanies] = useState(true)
  const [selectedSpaceId, setSelectedSpaceId] = useState<string>(activeSpaceId || '')
  const [mode, setMode] = useState<BuildMode>('template')
  const [topicInput, setTopicInput] = useState<string>('')
  const [topicPillShaking, setTopicPillShaking] = useState<boolean>(false)
  const [topicIdeaIdx, setTopicIdeaIdx] = useState<number>(0)
  const [reviewMode, setReviewMode] = useState<boolean>(true)
  const [chatOpts, setChatOpts] = useState({
    useBrief: true,
    useHot: true,
    allowMcp: true,
    reviewBeforeImport: true,
  })

  // Step 3/4 unified production track & guided options (shared by Template & Chat modes)
  const [track, setTrack] = useState<ProductionTrack>('auto')
  const [cloneSourceType, setCloneSourceType] = useState<'' | 'file' | 'url'>('')
  const [refVideo, setRefVideo] = useState<{ fileName: string; filePath: string; sizeBytes: number } | null>(null)
  const [refAnalysis, setRefAnalysis] = useState<ReferenceVideoAnalysis | null>(null)
  const [refAnalyzing, setRefAnalyzing] = useState<boolean>(false)
  const [refAnalysisError, setRefAnalysisError] = useState<string>('')
  const [refProgress, setRefProgress] = useState<{ percent: number; stage: string; detail?: string } | null>(null)
  const refProgressTimerRef = useRef<any>(null)
  const [refUrl, setRefUrl] = useState<string>('')
  const [refUploading, setRefUploading] = useState<boolean>(false)
  const [refDragOver, setRefDragOver] = useState<boolean>(false)
  const [cloneSaveTemplate, setCloneSaveTemplate] = useState<boolean>(true)
  const [cloneCopyMode, setCloneCopyMode] = useState<'migrate_business' | 'rewrite_original'>('migrate_business')
  const [cloneModalOpen, setCloneModalOpen] = useState<'' | 'report' | 'url_guide'>('')
  const [cloneTranscriptDraft, setCloneTranscriptDraft] = useState<string>('')
  const [cloneExtractingUrl, setCloneExtractingUrl] = useState<boolean>(false)
  const [cloneExtractError, setCloneExtractError] = useState<string>('')
  const refFileInputRef = useRef<HTMLInputElement | null>(null)
  const [selectedCustomTplId, setSelectedCustomTplId] = useState<string>('')
  const [animSubMode, setAnimSubMode] = useState<'' | AnimSubMode>('')
  const [selectedBuiltinTplId, setSelectedBuiltinTplId] = useState<string>('T1')
  const [selectedCodeAnim, setSelectedCodeAnim] = useState<CodeAnimItem | null>(null)
  const [codeAnimPickerOpen, setCodeAnimPickerOpen] = useState<boolean>(true)
  const [codeAnimSeriesFilter, setCodeAnimSeriesFilter] = useState<string>('')
  const [codeAnimQuery, setCodeAnimQuery] = useState<string>('')
  const [codeAnimList, setCodeAnimList] = useState<CodeAnimItem[]>([])
  const [codeAnimLoading, setCodeAnimLoading] = useState<boolean>(false)
  const [previewCodeAnim, setPreviewCodeAnim] = useState<CodeAnimItem | null>(null)
  const [dhTemplateId, setDhTemplateId] = useState<'' | 'T4' | 'T5'>('')
  const [showStyleFineTune, setShowStyleFineTune] = useState<boolean>(false)
  const [showModeOpts, setShowModeOpts] = useState<boolean>(false)
  const [step3PresetId, setStep3PresetId] = useState<string>('')
  const [step3FontId, setStep3FontId] = useState<string>('')
  const [step3AudioMode, setStep3AudioMode] = useState<string>('')
  const [step3BgmId, setStep3BgmId] = useState<string>('')
  const [step3PreviewTplId, setStep3PreviewTplId] = useState<string>('')

  const effectiveAnimMode: AnimSubMode = animSubMode || 'dynamic'
  const effectiveDhTpl: 'T4' | 'T5' = dhTemplateId || 'T4'

  // Active run & persisted resume
  const [run, setRun] = useState<QuickBuildRun | null>(null)
  const [resumableRun, setResumableRun] = useState<QuickBuildRun | null>(null)
  const [layout, setLayout] = useState<PipelineLayout>('timeline')
  const [focusedStep, setFocusedStep] = useState<number>(1)
  const [copyTab, setCopyTab] = useState<CopyPlatform>('douyin')
  const [selectedVersion, setSelectedVersion] = useState<string>('')
  const [promptTab, setPromptTab] = useState<PromptTab>('external')

  // 对话式生视频 · AI 创作启动台（方案 B：直达软件主 AI 对话）
  const [chatLaunchFormat, setChatLaunchFormat] = useState<'dh_anim' | 'pure_anim' | 'dh_only' | 'auto_mix'>('dh_anim')
  const [chatLaunchIdea, setChatLaunchIdea] = useState<string>('')
  const [chatLaunchDuration, setChatLaunchDuration] = useState<'30s' | '60s' | '90s'>('60s')
  const [chatLaunchConfirmFirst, setChatLaunchConfirmFirst] = useState<boolean>(true)
  const [directorMcpOpen, setDirectorMcpOpen] = useState<boolean>(false)
  const [directorAvatarId, setDirectorAvatarId] = useState<string>('')
  const [directorVoiceId, setDirectorVoiceId] = useState<string>('')
  const [chatLaunchMaxModel, setChatLaunchMaxModel] = useState<'Max1.0' | 'Max2.0' | 'Max3.0'>('Max2.0')
  const [chatLaunchXproModel, setChatLaunchXproModel] = useState<'XPro1.0' | 'XPro2.0' | 'XPro3.0' | 'XPro4.0'>('XPro2.0')
  const [directorRefOpen, setDirectorRefOpen] = useState<boolean>(false)
  const [directorRefText, setDirectorRefText] = useState<string>('')
  const [chatLaunchedNotice, setChatLaunchedNotice] = useState<boolean>(false)
  const [draftRunId, setDraftRunId] = useState<string>('')
  const [chatTaskRefreshing, setChatTaskRefreshing] = useState<boolean>(false)
  const [chatTaskSpecOpen, setChatTaskSpecOpen] = useState<boolean>(false)
  const [chatTaskPromptTab, setChatTaskPromptTab] = useState<'internal' | 'external'>('internal')
  const [chatTaskSaving, setChatTaskSaving] = useState<boolean>(false)

  // AI Director catalog & Step 3 lightweight override
  const [catalog, setCatalog] = useState<QuickBuildCatalog | null>(null)
  const [selectedTopicId, setSelectedTopicId] = useState<string>('')
  const [showStep4Packaging, setShowStep4Packaging] = useState<boolean>(false)
  const [avatarSearch, setAvatarSearch] = useState<string>('')
  const [dhAvatarTab, setDhAvatarTab] = useState<'photo' | 'video'>('photo')
  const [dhHelpOpen, setDhHelpOpen] = useState<boolean>(false)
  const [dhPhotoUploading, setDhPhotoUploading] = useState<boolean>(false)
  const dhPhotoInputRef = useRef<HTMLInputElement | null>(null)
  const [dhVideoUploading, setDhVideoUploading] = useState<boolean>(false)
  const dhVideoInputRef = useRef<HTMLInputElement | null>(null)
  const [dhEditModal, setDhEditModal] = useState<null | 'bg' | 'outfit'>(null)
  const [dhModalTab, setDhModalTab] = useState<'library' | 'upload' | 'custom'>('library')
  const [dhModalPickedId, setDhModalPickedId] = useState<string>('')
  const [dhModalUploadDataUrl, setDhModalUploadDataUrl] = useState<string>('')
  const [dhModalUploadName, setDhModalUploadName] = useState<string>('')
  const [dhModalCustomText, setDhModalCustomText] = useState<string>('')
  const [dhFusing, setDhFusing] = useState<boolean>(false)
  const [dhFuseError, setDhFuseError] = useState<string>('')
  const [dhUpscaling, setDhUpscaling] = useState<boolean>(false)
  const [dhSavingAvatar, setDhSavingAvatar] = useState<boolean>(false)
  const [dhRenamingAvatarId, setDhRenamingAvatarId] = useState<string>('')
  const [dhRenameDraft, setDhRenameDraft] = useState<string>('')
  const [dhRenamingBusy, setDhRenamingBusy] = useState<boolean>(false)
  const [dhPreviewAvatar, setDhPreviewAvatar] = useState<null | {
    avatarId: string
    name: string
    imageUrl: string
    originalUrl?: string
    isFused?: boolean
    tags?: string[]
  }>(null)
  const [dhPreviewMode, setDhPreviewMode] = useState<'fused' | 'original'>('fused')
  const dhModalFileInputRef = useRef<HTMLInputElement | null>(null)
  const [dhStyleLib, setDhStyleLib] = useState<{
    scenes: { id: string; name: string; url: string; source: 'public' | 'company' }[]
    outfits: { id: string; name: string; url: string; source: 'public' | 'company' }[]
  }>({ scenes: [], outfits: [] })
  const [dhStyleLibLoading, setDhStyleLibLoading] = useState<boolean>(false)
  const [dhStyleLibError, setDhStyleLibError] = useState<string>('')
  const dhStyleLibLoadedKeyRef = useRef<string>('')

  const loadDhStyleLibrary = useCallback(async (spaceId?: string, force = false) => {
    const key = String(spaceId || '').trim() || '_default_'
    if (!force && dhStyleLibLoadedKeyRef.current === key) return
    setDhStyleLibLoading(true)
    setDhStyleLibError('')
    try {
      const [pubRes, matRes] = await Promise.all([
        fetch('/digital-human-studio/style-library').then(r => r.json().catch(() => null)).catch(() => null),
        spaceId
          ? fetch(`/digital-human-studio/materials?space=${encodeURIComponent(spaceId)}`).then(r => r.json().catch(() => null)).catch(() => null)
          : Promise.resolve(null),
      ])
      const normPub = (raw: any, prefix: string) => (Array.isArray(raw) ? raw : [])
        .filter((it: any) => it && it.url)
        .map((it: any, idx: number) => ({
          id: `${prefix}-pub-${String(it.id || idx)}`,
          name: String(it.name || (prefix === 'scene' ? `背景模板 ${idx + 1}` : `服装模板 ${idx + 1}`)).trim(),
          url: String(it.url).trim(),
          source: 'public' as const,
        }))
      const matItems = Array.isArray(matRes?.items) ? matRes.items : []
      const normOwn = (slot: 'scene' | 'outfit') => matItems
        .filter((it: any) => it && it.slot === slot && it.kind === 'image' && it.url)
        .map((it: any, idx: number) => ({
          id: `${slot}-own-${String(it.id || idx)}`,
          name: String(it.name || (slot === 'scene' ? `企业场景 ${idx + 1}` : `企业服装 ${idx + 1}`)).trim(),
          url: String(it.url).trim(),
          source: 'company' as const,
        }))
      const scenes = [...normPub(pubRes?.scenes, 'scene'), ...normOwn('scene')]
      const outfits = [...normPub(pubRes?.outfits, 'outfit'), ...normOwn('outfit')]
      setDhStyleLib({ scenes, outfits })
      if (pubRes?.success === false && !scenes.length && !outfits.length) {
        setDhStyleLibError(String(pubRes?.error || '公共造型素材库暂不可用'))
      } else {
        dhStyleLibLoadedKeyRef.current = key
      }
    } catch (e: any) {
      setDhStyleLibError(e?.message || '素材库读取失败')
    } finally {
      setDhStyleLibLoading(false)
    }
  }, [])

  useEffect(() => {
    if (wizardStep === 6 || dhEditModal) {
      void loadDhStyleLibrary(run?.spaceId || selectedSpaceId)
    }
  }, [wizardStep, dhEditModal, run?.spaceId, selectedSpaceId, loadDhStyleLibrary])
  const [step3VoicePlaying, setStep3VoicePlaying] = useState<boolean>(false)
  const step3VoiceAudioRef = useRef<HTMLAudioElement | null>(null)
  const [directorOverride, setDirectorOverride] = useState<{
    avatarId: string
    templateId: string
    audioMode: string
    voiceOptionId: string
    bgmId: string
    presetId: string
    fontId: string
    outroId: string
    bgStyleLabel?: string
    bgPrompt?: string
    bgThumbUrl?: string
    bgImageUrl?: string
    outfitStyleLabel?: string
    outfitPrompt?: string
    outfitThumbUrl?: string
    outfitImageUrl?: string
    fusedAvatarUrl?: string
    hdApplied?: boolean
    maxAvatarModel?: string
    xproModel?: string
  } | null>(null)
  const directorSyncKeyRef = useRef<string>('')

  // Local BGM library manager & preview
  const [bgmManagerOpen, setBgmManagerOpen] = useState<boolean>(false)
  const [tplPreviewOpen, setTplPreviewOpen] = useState<boolean>(false)
  const [bgmUploading, setBgmUploading] = useState<boolean>(false)
  const [playingBgmId, setPlayingBgmId] = useState<string>('')
  const bgmAudioRef = useRef<HTMLAudioElement | null>(null)
  const bgmFileInputRef = useRef<HTMLInputElement | null>(null)
  const bgmAutoSelectRef = useRef<boolean>(false)

  // Editable script segments in Step 4
  const [draftSegments, setDraftSegments] = useState<ScriptSegment[]>([])
  const draftRunKeyRef = useRef<string>('')

  // Universal inline revision state
  const [revOpenStep, setRevOpenStep] = useState<number | null>(null)
  const [revFeedback, setRevFeedback] = useState<string>('')
  const [revBusy, setRevBusy] = useState<boolean>(false)
  const [revPlan, setRevPlan] = useState<RevisionPlan | null>(null)

  const [busy, setBusy] = useState<boolean>(false)
  const [notice, setNotice] = useState<string>('')
  const [error, setError] = useState<string>('')

  const selectedCompany = useMemo(
    () => companies.find(c => c.id === selectedSpaceId) || companies[0] || null,
    [companies, selectedSpaceId],
  )

  // Load companies + check if there is an active/recent run to resume
  const loadCompaniesAndRuns = useCallback(async () => {
    setLoadingCompanies(true)
    try {
      const res = await fetch('/digital-human-studio/quick-build/companies', { cache: 'no-store' })
      const data = await res.json()
      if (data?.success && Array.isArray(data.companies)) {
        setCompanies(data.companies)
        const targetId = selectedSpaceId || activeSpaceId || data.activeSpaceId || data.companies[0]?.id || ''
        if (targetId) {
          setSelectedSpaceId(targetId)
          const rRes = await fetch(`/digital-human-studio/quick-build/runs?space=${encodeURIComponent(targetId)}`, { cache: 'no-store' })
          const rData = await rRes.json()
          if (rData?.success && Array.isArray(rData.runs) && rData.runs.length) {
            const latest = rData.runs[0] as QuickBuildRun
            if (latest.status === 'running' || latest.status === 'awaiting_review' || latest.status === 'failed') {
              setResumableRun(latest)
            }
          }
        }
      }
    } catch (e: any) {
      setError(e?.message || '读取公司列表失败')
    } finally {
      setLoadingCompanies(false)
    }
  }, [activeSpaceId, selectedSpaceId])

  useEffect(() => {
    void loadCompaniesAndRuns()
  }, [])

  // Handle prefill topic from Hot Center / Hotboard
  useEffect(() => {
    if (prefillTopic && prefillTopic.trim()) {
      setTopicInput(prefillTopic.trim())
      setMode('template')
      setTrack('auto')
      setWizardStep(3)
      onConsumePrefill?.()
    }
  }, [prefillTopic, onConsumePrefill])

  // Resume a suspended/background run from the global task rail
  useEffect(() => {
    if (!resumeRunId || !resumeRunId.trim()) return
    let cancelled = false
    void (async () => {
      try {
        const res = await fetch(`/digital-human-studio/quick-build/run?id=${encodeURIComponent(resumeRunId.trim())}`, { cache: 'no-store' })
        const data = await res.json()
        if (!cancelled && data?.success && data?.run) {
          const loaded = data.run as QuickBuildRun
          setRun(loaded)
          setDraftRunId(loaded.id)
          setResumableRun(null)
          if (loaded.spaceId) setSelectedSpaceId(loaded.spaceId)
          if (loaded.runMode === 'chat') {
            const ct = loaded.chatTask
            const isPostEdit = ct?.format === 'post_edit'
            setMode(isPostEdit ? 'post_edit' : 'chat')
            if (ct?.format && !isPostEdit) setChatLaunchFormat(ct.format)
            if (typeof ct?.idea === 'string') setChatLaunchIdea(ct.idea)
            if (typeof ct?.refText === 'string') setDirectorRefText(ct.refText)
            if (ct?.avatarId) setDirectorAvatarId(ct.avatarId)
            if (ct?.avatarType === 'photo' || ct?.avatarType === 'video') setDhAvatarTab(ct.avatarType)
            if (ct?.modelTier && ct.modelTier.startsWith('Max')) setChatLaunchMaxModel(ct.modelTier as 'Max1.0' | 'Max2.0' | 'Max3.0')
            if (ct?.modelTier && ct.modelTier.startsWith('XPro')) setChatLaunchXproModel(ct.modelTier as 'XPro1.0' | 'XPro2.0' | 'XPro3.0' | 'XPro4.0')
            if (ct?.voiceKey) setSelectedVoiceKey(ct.voiceKey)
            if (ct?.voiceId) setDirectorVoiceId(ct.voiceId)
            if (ct?.voiceEngine) setVoiceoverEngine(ct.voiceEngine)
            if (typeof ct?.voiceSpeed === 'number') setVoiceoverSpeed(ct.voiceSpeed)
            if (ct?.voiceEmotionId) setSelectedEmotionId(ct.voiceEmotionId)
            if (ct?.duration) setChatLaunchDuration(ct.duration)
            if (typeof ct?.confirmFirst === 'boolean') setChatLaunchConfirmFirst(ct.confirmFirst)
            if (loaded.spaceId) void reloadCatalog(loaded.spaceId)
            if (ct?.launchedAt) {
              setChatLaunchedNotice(true)
              setChatTaskSpecOpen(false)
              setWizardStep(7)
            } else if (ct?.promptSent || Number(loaded.wizardStep || 0) >= 7) {
              setChatLaunchedNotice(false)
              setChatTaskPromptTab('internal')
              setChatTaskSpecOpen(true)
              setWizardStep(7)
            } else {
              const targetStep = Math.max(2, Math.min(6, Number(loaded.wizardStep || 3))) as 2 | 3 | 4 | 5 | 6
              if (targetStep === 6 && !isPostEdit) void loadVoiceoverAssets()
              setWizardStep(targetStep)
            }
          } else {
            setMode('template')
            const hasPipelineStarted = Boolean(loaded.steps?.some(s => s.status === 'done' || s.status === 'running') || loaded.versions?.length)
            if (!hasPipelineStarted && loaded.wizardStep && loaded.wizardStep < 6) {
              setWizardStep(Math.max(2, Math.min(5, loaded.wizardStep)) as 2 | 3 | 4 | 5)
            } else {
              setWizardStep(6)
            }
          }
          setError('')
          setNotice('')
        }
      } catch {
        // ignore
      } finally {
        if (!cancelled) onConsumeResumeRun?.()
      }
    })()
    return () => { cancelled = true }
  }, [resumeRunId, onConsumeResumeRun])

  // Poll active run while running
  useEffect(() => {
    if (!run || run.status !== 'running') return
    const timer = setInterval(async () => {
      try {
        const res = await fetch(`/digital-human-studio/quick-build/run?id=${encodeURIComponent(run.id)}`, { cache: 'no-store' })
        const data = await res.json()
        if (data?.success && data.run) {
          setRun(data.run)
        }
      } catch { /* ignore transient poll errors */ }
    }, 1500)
    return () => clearInterval(timer)
  }, [run?.id, run?.status])

  // Load template / voice / BGM catalog when active run space changes
  const reloadCatalog = useCallback(async (spaceOverride?: string) => {
    const spId = spaceOverride || run?.spaceId || selectedSpaceId
    if (!spId) return
    try {
      const r = await fetch(`/digital-human-studio/quick-build/catalog?space=${encodeURIComponent(spId)}`, { cache: 'no-store' })
      const data = await r.json()
      if (data?.success) {
        setCatalog({
          bgmShelfDir: data.bgmShelfDir || '',
          templates: data.templates || [],
          customTemplates: data.customTemplates || [],
          codeAnimTotal: data.codeAnimTotal || 0,
          codeAnimSeries: data.codeAnimSeries || [],
          codeAnimFeatured: data.codeAnimFeatured || [],
          avatars: data.avatars || [],
          voices: data.voices || [],
          bgms: data.bgms || [],
          presets: data.presets || [],
          fonts: data.fonts || [],
          introOutros: data.introOutros || [],
          audioModes: data.audioModes || [],
        })
        if (Array.isArray(data.codeAnimFeatured) && data.codeAnimFeatured.length && !codeAnimSeriesFilter && !codeAnimQuery) {
          setCodeAnimList(data.codeAnimFeatured)
        }
      }
    } catch { /* ignore */ }
  }, [run?.spaceId, selectedSpaceId, codeAnimSeriesFilter, codeAnimQuery])

  // Search / filter 341 built-in code animations when user explores code_anim submode
  useEffect(() => {
    if (track !== 'animation' || animSubMode !== 'code_anim') return
    let active = true
    const timer = setTimeout(async () => {
      setCodeAnimLoading(true)
      try {
        const params = new URLSearchParams()
        params.set('limit', '36')
        if (codeAnimSeriesFilter) params.set('series', codeAnimSeriesFilter)
        if (codeAnimQuery.trim()) params.set('query', codeAnimQuery.trim())
        if (!codeAnimSeriesFilter && !codeAnimQuery.trim()) params.set('featured', '1')
        const r = await fetch(`/digital-human-studio/code-anim/styles?${params.toString()}`, { cache: 'no-store' })
        const data = await r.json()
        if (active && data?.success && Array.isArray(data.items)) {
          setCodeAnimList(data.items)
        }
      } catch { /* ignore */ } finally {
        if (active) setCodeAnimLoading(false)
      }
    }, 180)
    return () => { active = false; clearTimeout(timer) }
  }, [track, animSubMode, codeAnimSeriesFilter, codeAnimQuery])

  const stopRefProgressPoll = useCallback(() => {
    if (refProgressTimerRef.current) {
      clearInterval(refProgressTimerRef.current)
      refProgressTimerRef.current = null
    }
  }, [])

  const startRefProgressPoll = useCallback((jobId: string) => {
    stopRefProgressPoll()
    const tick = async () => {
      try {
        const r = await fetch(`/digital-human-studio/quick-build/reference/progress?jobId=${encodeURIComponent(jobId)}`)
        const d = await r.json()
        if (d?.success && d.progress) {
          setRefProgress({ percent: Number(d.progress.percent) || 0, stage: String(d.progress.stage || ''), detail: d.progress.detail })
          if (d.progress.done) stopRefProgressPoll()
        }
      } catch {
        /* ignore poll glitch */
      }
    }
    void tick()
    refProgressTimerRef.current = setInterval(() => { void tick() }, 450)
  }, [stopRefProgressPoll])

  useEffect(() => () => stopRefProgressPoll(), [stopRefProgressPoll])

  const extractCloneUrlTranscript = async (rawUrl: string) => {
    const url = rawUrl.trim()
    if (!url) return
    setCloneExtractingUrl(true)
    setCloneExtractError('')
    try {
      const res = await fetch('/digital-human-studio/quick-build/video-transcript', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ shareUrl: url, title: '对标爆款链接' }),
      })
      const data = await res.json()
      if (!res.ok || !data?.success || !data?.text) {
        throw new Error(data?.error || '暂未能从该链接自动提取口播文案，可直接手动粘贴原文案')
      }
      const text = String(data.text).trim()
      setCloneTranscriptDraft(text)
      setTranscriptCache(prev => ({
        ...prev,
        [url]: { text, charCount: Number(data.charCount || text.length), durationSec: Number(data.durationSec || 0) },
      }))
    } catch (e: any) {
      setCloneExtractError(e?.message || '链接口播文案提取失败，可直接粘贴原文案继续')
    } finally {
      setCloneExtractingUrl(false)
    }
  }

  const handleUploadRefVideo = async (file?: File | null) => {
    if (!file) return
    const jobId = `ref-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
    setRefUploading(true)
    setRefAnalyzing(true)
    setRefAnalysis(null)
    setRefAnalysisError('')
    setCloneTranscriptDraft('')
    setCloneExtractError('')
    setRefProgress({ percent: 5, stage: '正在上传参考视频…' })
    setError('')
    setNotice('')
    startRefProgressPoll(jobId)
    try {
      const res = await fetch('/digital-human-studio/quick-build/reference/upload', {
        method: 'POST',
        headers: {
          'content-type': file.type || 'application/octet-stream',
          'x-file-name': encodeURIComponent(file.name),
          'x-job-id': jobId,
        },
        body: file,
      })
      const data = await res.json()
      if (!res.ok || !data?.success) throw new Error(data?.error || '上传参考视频失败')
      setRefVideo({ fileName: data.fileName || file.name, filePath: data.filePath, sizeBytes: data.sizeBytes || file.size })
      if (data.analysis) {
        setRefAnalysis(data.analysis)
        const extractedText = String(data.analysis?.transcript?.text || '').trim()
        setCloneTranscriptDraft(extractedText)
        if (!extractedText) {
          setCloneExtractError('该视频未识别到清晰人声口播，可点击「重新提取」或在下方直接补充原文案')
        }
        setNotice(`已完成拆解并提取原文案「${data.fileName || file.name}」`)
      } else {
        setRefAnalysisError(data.analysisError || '未返回拆解结果，可点击「重新拆解」重试')
        setNotice(`已导入参考视频「${data.fileName || file.name}」`)
      }
      setWizardStep(4)
      setTopicSubStep(3)
    } catch (e: any) {
      setError(e?.message || '上传参考视频失败')
    } finally {
      stopRefProgressPoll()
      setRefUploading(false)
      setRefAnalyzing(false)
      setRefProgress(null)
    }
  }

  const handleReanalyzeRefVideo = async () => {
    if (!refVideo?.filePath) return
    const jobId = `ref-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
    setRefAnalyzing(true)
    setRefAnalysisError('')
    setCloneExtractError('')
    setRefProgress({ percent: 8, stage: '正在启动视频拆解…' })
    startRefProgressPoll(jobId)
    try {
      const res = await fetch('/digital-human-studio/quick-build/reference/analyze', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ filePath: refVideo.filePath, fileName: refVideo.fileName, jobId }),
      })
      const data = await res.json()
      if (!res.ok || !data?.success || !data.analysis) throw new Error(data?.error || '重新拆解失败')
      setRefAnalysis(data.analysis)
      const extractedText = String(data.analysis?.transcript?.text || '').trim()
      if (extractedText) setCloneTranscriptDraft(extractedText)
      setNotice(`已完成拆解「${refVideo.fileName}」`)
    } catch (e: any) {
      setRefAnalysisError(e?.message || '视频拆解失败')
    } finally {
      stopRefProgressPoll()
      setRefAnalyzing(false)
      setRefProgress(null)
    }
  }

  const buildProductionPlan = useCallback(() => {
    const pickedCustom = (catalog?.customTemplates || []).find(t => t.id === selectedCustomTplId)
    const forceTemplateId =
      track === 'animation' && effectiveAnimMode === 'builtin'
        ? selectedBuiltinTplId
        : track === 'digital_human'
          ? effectiveDhTpl
          : undefined
    return {
      track,
      ...(track === 'clone' && cloneSourceType === 'file' && refVideo ? { referenceVideoPath: refVideo.filePath, referenceVideoName: refVideo.fileName, cloneCopyMode } : {}),
      ...(track === 'clone' && cloneSourceType === 'url' && refUrl.trim() ? { referenceUrl: refUrl.trim() } : {}),
      ...(track === 'clone' ? { cloneSaveTemplate } : {}),
      ...(track === 'viral_template' && pickedCustom ? { customTemplateId: pickedCustom.id, customTemplateName: pickedCustom.name } : {}),
      ...(forceTemplateId ? { forceTemplateId } : {}),
      ...(track === 'animation' && effectiveAnimMode === 'code_anim' && selectedCodeAnim ? { codeAnimStyleId: selectedCodeAnim.id, codeAnimStyleName: selectedCodeAnim.name } : {}),
      ...(track === 'animation' && effectiveAnimMode === 'dynamic' ? { dynamicStoryboard: true } : {}),
      ...(step3PresetId ? { presetId: step3PresetId } : {}),
      ...(step3FontId ? { fontId: step3FontId } : {}),
      ...(step3BgmId ? { bgmId: step3BgmId } : {}),
      ...(step3AudioMode ? { audioMode: step3AudioMode } : {}),
    }
  }, [
    track, cloneSourceType, refVideo, refUrl, cloneSaveTemplate, cloneCopyMode, selectedCustomTplId, catalog?.customTemplates,
    effectiveAnimMode, selectedBuiltinTplId, selectedCodeAnim, effectiveDhTpl,
    step3PresetId, step3FontId, step3BgmId, step3AudioMode,
  ])

  useEffect(() => {
    void reloadCatalog()
  }, [reloadCatalog])

  const stopBgmPreview = useCallback(() => {
    if (bgmAudioRef.current) {
      bgmAudioRef.current.pause()
      bgmAudioRef.current.src = ''
      bgmAudioRef.current = null
    }
    setPlayingBgmId('')
  }, [])

  useEffect(() => () => { stopBgmPreview() }, [stopBgmPreview])

  const toggleBgmPreview = (bgmId: string) => {
    if (!bgmId) return
    if (playingBgmId === bgmId) {
      stopBgmPreview()
      return
    }
    stopBgmPreview()
    const audio = new Audio(`/digital-human-studio/quick-build/bgm/preview?id=${encodeURIComponent(bgmId)}&t=${Date.now()}`)
    bgmAudioRef.current = audio
    setPlayingBgmId(bgmId)
    audio.onended = () => setPlayingBgmId(cur => (cur === bgmId ? '' : cur))
    audio.onerror = () => {
      setPlayingBgmId(cur => (cur === bgmId ? '' : cur))
      setError('试听该音频失败，请检查文件是否损坏')
    }
    void audio.play().catch(() => {
      setPlayingBgmId(cur => (cur === bgmId ? '' : cur))
    })
  }

  const stopStep3VoicePreview = () => {
    if (step3VoiceAudioRef.current) {
      try {
        step3VoiceAudioRef.current.pause()
        step3VoiceAudioRef.current.currentTime = 0
      } catch {
        // ignore
      }
    }
    setStep3VoicePlaying(false)
  }

  const toggleStep3VoicePreview = (url: string) => {
    const clean = String(url || '').trim()
    if (!clean) return
    if (step3VoicePlaying && step3VoiceAudioRef.current) {
      stopStep3VoicePreview()
      return
    }
    if (!step3VoiceAudioRef.current) {
      step3VoiceAudioRef.current = new Audio()
    }
    const audio = step3VoiceAudioRef.current
    audio.src = clean
    audio.onended = () => setStep3VoicePlaying(false)
    audio.onerror = () => setStep3VoicePlaying(false)
    setStep3VoicePlaying(true)
    void audio.play().catch(() => setStep3VoicePlaying(false))
  }

  const handleUploadQuickPhotoAvatar = async (file: File) => {
    if (!file) return
    setDhPhotoUploading(true)
    setError('')
    setNotice('')
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result || ''))
        reader.onerror = () => reject(new Error('读取图片文件失败'))
        reader.readAsDataURL(file)
      })
      const spId = run?.spaceId || selectedSpaceId || activeSpaceId || 'default'
      const cleanName = file.name.replace(/\.[^.]+$/, '').trim() || '照片数字人'
      const res = await fetch('/digital-human-studio/quick-build/avatar/upload-photo', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ spaceId: spId, name: cleanName, dataUrl }),
      })
      const data = await res.json()
      if (!res.ok || !data?.success || !data?.avatar) {
        throw new Error(data?.error || '上传照片数字人失败')
      }
      const added = data.avatar
      setCatalog(prev => {
        if (!prev) return prev
        const rest = (prev.avatars || []).filter(a => a.id !== added.id)
        return { ...prev, avatars: [added, ...rest] }
      })
      setDirectorOverride(prev => prev ? { ...prev, avatarId: added.id, templateId: 'T4' } : prev)
      setDirectorAvatarId(added.id)
      setDhAvatarTab('photo')
      setNotice(`已上传照片数字人「${added.name}」并同步至七牛云`)
      void reloadCatalog(spId)
    } catch (e: any) {
      setError(e?.message || '上传照片数字人失败')
    } finally {
      setDhPhotoUploading(false)
    }
  }

  const handleUploadQuickVideoAvatar = async (file: File) => {
    if (file.size > 150 * 1024 * 1024) {
      setError('底片视频不能超过 150MB，建议 10~60 秒正面清晰口播视频')
      return
    }
    setDhVideoUploading(true)
    setError('')
    try {
      const spId = run?.spaceId || selectedSpaceId || activeSpaceId || 'default'
      const res = await fetch(`/digital-human-studio/quick-build/avatar/upload-video?space=${encodeURIComponent(spId)}`, {
        method: 'POST',
        headers: {
          'content-type': file.type || 'video/mp4',
          'x-file-name': encodeURIComponent(file.name),
        },
        body: file,
      })
      const data = await res.json()
      if (!res.ok || !data?.success || !data?.avatar) {
        throw new Error(data?.error || '上传 Max 视频形象失败')
      }
      const added = data.avatar
      setCatalog(prev => {
        if (!prev) return prev
        const rest = (prev.avatars || []).filter(a => a.id !== added.id)
        return { ...prev, avatars: [added, ...rest] }
      })
      setDirectorOverride(prev => prev ? {
        ...prev,
        avatarId: added.id,
        templateId: 'T4',
        maxAvatarModel: prev.maxAvatarModel || 'Max2.0',
      } : prev)
      setDirectorAvatarId(added.id)
      setDhAvatarTab('video')
      setNotice(`已上传 Max 免克隆视频形象「${added.name}」并同步至七牛云`)
      void reloadCatalog(spId)
    } catch (e: any) {
      setError(e?.message || '上传 Max 视频形象失败')
    } finally {
      setDhVideoUploading(false)
    }
  }

  const triggerBgmUpload = (autoSelect = false) => {
    bgmAutoSelectRef.current = autoSelect
    if (bgmFileInputRef.current) {
      bgmFileInputRef.current.value = ''
      bgmFileInputRef.current.click()
    }
  }

  const handleUploadBgmFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return
    setBgmUploading(true)
    setError('')
    setNotice('')
    let uploadedCount = 0
    let lastAddedId = ''
    let latestBgms: QuickBuildCatalog['bgms'] | null = null
    let latestDir = ''
    try {
      for (const file of Array.from(files)) {
        const res = await fetch('/digital-human-studio/quick-build/bgm/upload', {
          method: 'POST',
          headers: {
            'content-type': file.type || 'application/octet-stream',
            'x-file-name': encodeURIComponent(file.name),
          },
          body: file,
        })
        const data = await res.json()
        if (!res.ok || !data?.success) {
          throw new Error(data?.error || `上传「${file.name}」失败`)
        }
        uploadedCount += 1
        if (data.added?.id) lastAddedId = data.added.id
        if (Array.isArray(data.bgms)) latestBgms = data.bgms
        if (data.bgmShelfDir) latestDir = data.bgmShelfDir
      }
      if (latestBgms) {
        setCatalog(prev => prev ? { ...prev, bgms: latestBgms!, bgmShelfDir: latestDir || prev.bgmShelfDir } : prev)
      } else {
        await reloadCatalog()
      }
      if (bgmAutoSelectRef.current && lastAddedId) {
        setDirectorOverride(prev => prev ? { ...prev, bgmId: lastAddedId } : prev)
      }
      setNotice(`已添加 ${uploadedCount} 首背景音乐到本机曲库`)
    } catch (e: any) {
      setError(e?.message || '上传背景音乐失败')
    } finally {
      setBgmUploading(false)
      bgmAutoSelectRef.current = false
    }
  }

  const handleDeleteBgm = async (bgmId: string, bgmName: string) => {
    setError('')
    setNotice('')
    if (playingBgmId === bgmId) stopBgmPreview()
    try {
      const res = await fetch('/digital-human-studio/quick-build/bgm/delete', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id: bgmId }),
      })
      const data = await res.json()
      if (!res.ok || !data?.success) throw new Error(data?.error || '删除失败')
      const nextBgms = Array.isArray(data.bgms) ? data.bgms : []
      setCatalog(prev => prev ? { ...prev, bgms: nextBgms } : prev)
      setDirectorOverride(prev => (prev && prev.bgmId === bgmId ? { ...prev, bgmId: nextBgms[0]?.id || '' } : prev))
      setNotice(`已从本机曲库删除「${bgmName}」`)
    } catch (e: any) {
      setError(e?.message || '删除背景音乐失败')
    }
  }

  const handleOpenBgmFolder = async () => {
    try {
      const res = await fetch('/digital-human-studio/quick-build/bgm/open-folder', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({}),
      })
      const data = await res.json()
      if (!res.ok || !data?.success) throw new Error(data?.error || '打开曲库文件夹失败')
    } catch (e: any) {
      setError(e?.message || '打开曲库文件夹失败')
    }
  }

  // Sync focused step, director override, draft segments, and active version when run updates
  useEffect(() => {
    if (!run) return
    setFocusedStep(run.currentStep || 1)
    if (run.activeVersion) {
      setSelectedVersion(prev => (run.versions.some(v => v.version === prev) ? prev : run.activeVersion || ''))
    }
    const dirKey = `${run.id}:${run.revisionCount}:${run.directorPlan?.templateId || ''}:${run.directorPlan?.audio?.mode || ''}:${run.directorPlan?.avatarId || run.companySnapshot.avatarId || ''}`
    if (run.directorPlan && directorSyncKeyRef.current !== dirKey) {
      directorSyncKeyRef.current = dirKey
      const initAvatarId = run.directorPlan.route === 'animation'
        ? ''
        : (run.directorPlan.avatarId || run.companySnapshot.avatarId || '')
      setDirectorOverride({
        avatarId: initAvatarId,
        templateId: run.directorPlan.templateId,
        audioMode: run.directorPlan.audio.mode,
        voiceOptionId: run.directorPlan.audio.voiceOptionId || '',
        bgmId: run.directorPlan.audio.bgmId || '',
        presetId: run.directorPlan.publicAssets?.presetId || '',
        fontId: run.directorPlan.publicAssets?.fontId || '',
        outroId: run.directorPlan.publicAssets?.outroId || '',
        maxAvatarModel: run.directorPlan.maxAvatarModel || 'Max2.0',
        xproModel: run.directorPlan.xproModel || 'XPro2.0',
      })
    }
    const segKey = `${run.id}:${run.revisionCount}:${run.scriptResult?.totalWords || 0}`
    if (run.scriptResult?.segments && draftRunKeyRef.current !== segKey) {
      draftRunKeyRef.current = segKey
      setDraftSegments(run.scriptResult.segments)
    }
  }, [run])

  const liveScriptStats = useMemo(() => {
    const segs = draftSegments.map(s => {
      const words = String(s.text || '').replace(/\s+/g, '').length
      const estSec = Math.max(3, Math.round(words / 4.2))
      return { ...s, words, estSec }
    })
    const totalWords = segs.reduce((a, b) => a + b.words, 0)
    const totalEstSec = segs.reduce((a, b) => a + b.estSec, 0)
    const longSeg = segs.find(s => s.estSec > 18)
    let warning = ''
    if (totalEstSec > 55) warning = `全片预计 ${totalEstSec} 秒，偏长可能拉低完播率，建议精简到 35–50 秒以内。`
    else if (longSeg) warning = `「${longSeg.part}」预计 ${longSeg.estSec} 秒，单段偏长，建议精简保持节奏。`
    return { segs, totalWords, totalEstSec, warning }
  }, [draftSegments])

  const loadSearchPluginStatuses = async () => {
    setPluginStatusLoading(true)
    try {
      const res = await fetch('/digital-human-studio/quick-build/search-plugins/status', { cache: 'no-store' })
      const data = await res.json()
      if (data?.success && Array.isArray(data.plugins)) {
        setPluginStatuses(data.plugins)
        return data.plugins
      }
    } catch { /* ignore */ } finally {
      setPluginStatusLoading(false)
    }
    return []
  }

  const handleAuthorizePlugin = async (pluginId: 'dy_hot' | 'dy_index' | 'dy' | 'xhs', mode: 'browser' | 'cookie') => {
    if (!selectedCompany) return
    setAuthorizingPluginId(pluginId)
    setPluginError('')
    if (mode === 'browser') {
      setPluginNotice('正在软件内获取该平台的登录二维码，请稍候…')
      try {
        const res = await fetch('/digital-human-studio/quick-build/search-plugins/qr-start', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            spaceId: selectedCompany.id,
            pluginId,
            keyword: topicInput.trim() || selectedCompany.name,
          }),
        })
        const data = await res.json()
        if (!res.ok || !data?.success || !data?.session) {
          setPluginNotice('')
          setPluginError(data?.error || '启动扫码授权失败，请重试')
          setAuthorizingPluginId('')
          return
        }
        setQrSession(data.session)
        setPluginNotice('')
      } catch (e: any) {
        setPluginNotice('')
        setPluginError(e?.message || '启动扫码授权失败')
        setAuthorizingPluginId('')
      }
      return
    }

    setPluginNotice('正在校验并保存 Cookie 到本地凭据库…')
    try {
      const res = await fetch('/digital-human-studio/quick-build/search-plugins/authorize', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          spaceId: selectedCompany.id,
          pluginId,
          keyword: topicInput.trim() || selectedCompany.name,
          mode,
          cookieText: cookieDraftText.trim(),
        }),
      })
      const data = await res.json()
      if (Array.isArray(data?.plugins)) setPluginStatuses(data.plugins)
      if (!res.ok || !data?.success) {
        setPluginNotice('')
        setPluginError(data?.error || '授权未完成，请重试')
        return
      }
      setCookieEditPluginId('')
      setCookieDraftText('')
      setPluginNotice(`「${data?.plugin?.name || pluginId}」已授权并存入本地凭据库，下次可直接调用！`)
    } catch (e: any) {
      setPluginNotice('')
      setPluginError(e?.message || '授权请求失败')
    } finally {
      setAuthorizingPluginId('')
    }
  }

  const handleCancelQrSession = async () => {
    const sid = qrSession?.sessionId
    setQrSession(null)
    setAuthorizingPluginId('')
    setPluginNotice('')
    if (!sid) return
    try {
      await fetch('/digital-human-studio/quick-build/search-plugins/qr-cancel', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sessionId: sid }),
      })
    } catch { /* ignore */ }
  }

  useEffect(() => {
    if (!qrSession || (qrSession.status !== 'starting' && qrSession.status !== 'waiting_scan')) return
    let stopped = false
    const timer = setInterval(async () => {
      try {
        const res = await fetch(`/digital-human-studio/quick-build/search-plugins/qr-status?sessionId=${encodeURIComponent(qrSession.sessionId)}`, { cache: 'no-store' })
        const data = await res.json()
        if (stopped || !data?.success || !data?.session) return
        const s = data.session
        if (s.status === 'succeeded') {
          if (Array.isArray(s.plugins)) setPluginStatuses(s.plugins)
          setPluginNotice(`「${s.platformLabel || s.name}」已扫码授权并存入本地凭据库，下次可直接调用！`)
          setPluginError('')
          setQrSession(null)
          setAuthorizingPluginId('')
          return
        }
        if (s.status === 'failed') {
          if (Array.isArray(s.plugins)) setPluginStatuses(s.plugins)
          setPluginNotice('')
          setPluginError(s.error || s.message || '扫码授权未完成，请重试')
          setQrSession(null)
          setAuthorizingPluginId('')
          return
        }
        if (s.status === 'cancelled') {
          setQrSession(null)
          setAuthorizingPluginId('')
          return
        }
        setQrSession(s)
      } catch { /* ignore transient poll errors */ }
    }, 1200)
    return () => {
      stopped = true
      clearInterval(timer)
    }
  }, [qrSession?.sessionId, qrSession?.status])

  const stopResearchProgressPoll = useCallback(() => {
    if (researchProgressTimerRef.current) {
      clearInterval(researchProgressTimerRef.current)
      researchProgressTimerRef.current = null
    }
  }, [])

  const startResearchProgressPoll = useCallback((jobId: string) => {
    stopResearchProgressPoll()
    const tick = async () => {
      try {
        const r = await fetch(`/digital-human-studio/quick-build/topic-research/progress?jobId=${encodeURIComponent(jobId)}`, { cache: 'no-store' })
        const d = await r.json()
        if (d?.success && d.progress) {
          setResearchProgress({
            percent: Number(d.progress.percent) || 0,
            stage: String(d.progress.stage || ''),
            detail: d.progress.detail,
            logs: Array.isArray(d.progress.logs) ? d.progress.logs : [],
          })
          if (d.progress.done) stopResearchProgressPoll()
        }
      } catch { /* ignore transient poll glitch */ }
    }
    void tick()
    researchProgressTimerRef.current = setInterval(() => { void tick() }, 400)
  }, [stopResearchProgressPoll])

  useEffect(() => () => stopResearchProgressPoll(), [stopResearchProgressPoll])

  const stopTranscriptProgressPoll = useCallback(() => {
    if (transcriptProgressTimerRef.current) {
      clearInterval(transcriptProgressTimerRef.current)
      transcriptProgressTimerRef.current = null
    }
  }, [])

  const startTranscriptProgressPoll = useCallback((jobId: string) => {
    stopTranscriptProgressPoll()
    const tick = async () => {
      try {
        const r = await fetch(`/digital-human-studio/quick-build/video-transcript/progress?jobId=${encodeURIComponent(jobId)}`, { cache: 'no-store' })
        const d = await r.json()
        if (d?.success && d.progress) {
          const serverPct = Number(d.progress.percent) || 0
          setTranscriptProgress(prev => ({
            percent: Math.max(serverPct, prev?.percent ?? 0),
            stage: String(d.progress.stage || prev?.stage || '正在提取原文案…'),
            detail: d.progress.detail ?? prev?.detail,
            videoUrl: d.progress.videoUrl ?? prev?.videoUrl,
          }))
          if (d.progress.done) stopTranscriptProgressPoll()
          return
        }
      } catch { /* ignore transient poll glitch */ }
      setTranscriptProgress(prev => {
        if (!prev) return prev
        const cap = prev.percent < 60 ? 58 : 91
        if (prev.percent >= cap) return prev
        return { ...prev, percent: Math.min(cap, prev.percent + 1) }
      })
    }
    void tick()
    transcriptProgressTimerRef.current = setInterval(() => { void tick() }, 450)
  }, [stopTranscriptProgressPoll])

  useEffect(() => () => stopTranscriptProgressPoll(), [stopTranscriptProgressPoll])

  const extractTranscriptFor = async (v: any, opts?: { force?: boolean }) => {
    if (!v) return
    const vKey = v.awemeId || v.url || v.title
    setTranscriptModalVideo(v)
    setTranscriptError('')
    setTranscriptCopied(false)
    setTranscriptManualMode(false)
    if (!opts?.force && transcriptCache[vKey]?.text) return
    const jobId = `trs-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
    setTranscriptLoading(true)
    setTranscriptProgress({
      percent: 8,
      stage: '正在准备提取原视频口播文案…',
      detail: '自动依次尝试高速直链 → 抖音视频流解析 → 本地离线语音转写',
    })
    startTranscriptProgressPoll(jobId)
    try {
      const trRes = await fetch('/digital-human-studio/quick-build/video-transcript', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          jobId,
          awemeId: v.awemeId,
          playUrl: v.playUrl,
          shareUrl: v.url,
          title: v.title,
          force: Boolean(opts?.force),
        }),
      })
      const trData = await trRes.json()
      if (!trRes.ok || !trData?.success) {
        throw new Error(trData?.error || '提取原文案失败')
      }
      setTranscriptProgress(prev => ({ percent: 100, stage: '提取完成', videoUrl: trData.videoUrl || prev?.videoUrl }))
      setTranscriptCache(prev => ({
        ...prev,
        [vKey]: {
          text: String(trData.text || ''),
          charCount: Number(trData.charCount || String(trData.text || '').length),
          durationSec: Number(trData.durationSec || 0),
          videoUrl: trData.videoUrl || prev[vKey]?.videoUrl,
        },
      }))
    } catch (err: any) {
      setTranscriptError(err?.message || '提取原文案失败')
    } finally {
      stopTranscriptProgressPoll()
      setTranscriptLoading(false)
      setTranscriptProgress(null)
    }
  }

  const handleUploadTranscriptFile = async (file?: File | null) => {
    if (!file || !transcriptModalVideo) return
    const v = transcriptModalVideo
    const vKey = v.awemeId || v.url || v.title
    const jobId = `trsu-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
    setTranscriptError('')
    setTranscriptManualMode(false)
    setTranscriptLoading(true)
    setTranscriptProgress({
      percent: 10,
      stage: '正在上传本地视频/音频文件…',
      detail: file.name,
    })
    startTranscriptProgressPoll(jobId)
    try {
      const trRes = await fetch('/digital-human-studio/quick-build/video-transcript/upload', {
        method: 'POST',
        headers: {
          'content-type': file.type || 'application/octet-stream',
          'x-job-id': jobId,
          'x-file-name': encodeURIComponent(file.name),
          'x-aweme-id': String(v.awemeId || ''),
          'x-share-url': encodeURIComponent(String(v.url || '')),
          'x-title': encodeURIComponent(String(v.title || '')),
        },
        body: file,
      })
      const trData = await trRes.json()
      if (!trRes.ok || !trData?.success) {
        throw new Error(trData?.error || '上传并转写本地视频失败')
      }
      setTranscriptCache(prev => ({
        ...prev,
        [vKey]: {
          text: String(trData.text || ''),
          charCount: Number(trData.charCount || String(trData.text || '').length),
          durationSec: Number(trData.durationSec || 0),
          videoUrl: trData.videoUrl || prev[vKey]?.videoUrl,
        },
      }))
    } catch (err: any) {
      setTranscriptError(err?.message || '上传并转写本地视频失败')
    } finally {
      stopTranscriptProgressPoll()
      setTranscriptLoading(false)
      setTranscriptProgress(null)
    }
  }

  const handleSaveManualTranscript = async () => {
    if (!transcriptModalVideo) return
    const trimmed = transcriptManualDraft.trim()
    if (!trimmed) return
    const v = transcriptModalVideo
    const vKey = v.awemeId || v.url || v.title
    setTranscriptSavingManual(true)
    setTranscriptError('')
    try {
      const trRes = await fetch('/digital-human-studio/quick-build/video-transcript', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          awemeId: v.awemeId,
          playUrl: v.playUrl,
          shareUrl: v.url,
          title: v.title,
          manualText: trimmed,
        }),
      })
      const trData = await trRes.json()
      if (!trRes.ok || !trData?.success) {
        throw new Error(trData?.error || '保存原文案失败')
      }
      setTranscriptCache(prev => ({
        ...prev,
        [vKey]: {
          text: trimmed,
          charCount: trimmed.length,
          durationSec: prev[vKey]?.durationSec || 0,
          videoUrl: trData.videoUrl || prev[vKey]?.videoUrl,
        },
      }))
      setTranscriptManualMode(false)
    } catch (err: any) {
      setTranscriptError(err?.message || '保存原文案失败')
    } finally {
      setTranscriptSavingManual(false)
    }
  }

  const getEffectiveViralVideos = () => {
    if (!researchData) return []
    const allMap = new Map<string, (typeof researchData.viralVideos)[number]>()
    for (const v of researchData.viralVideos || []) {
      const k = v.awemeId || v.url || v.title
      if (k && !allMap.has(k)) allMap.set(k, v)
    }
    for (const list of Object.values(researchData.hotBoards || {})) {
      if (!Array.isArray(list)) continue
      for (const v of list) {
        const k = v.awemeId || v.url || v.title
        if (k && !allMap.has(k)) allMap.set(k, v)
      }
    }
    if (selectedHotVideos.length > 0) {
      const picked = selectedHotVideos.map(k => allMap.get(k)).filter(Boolean) as typeof researchData.viralVideos
      if (picked.length > 0) return picked
    }
    if (activeHotBoard !== 'all') {
      const boardList = researchData.hotBoards?.[activeHotBoard]
      if (Array.isArray(boardList) && boardList.length > 0) return boardList
    }
    return researchData.viralVideos || []
  }

  const runTopicResearch = async (
    overrideKeywords?: string[],
    stage: 'keywords' | 'search' | 'topics' = 'search',
    opts?: { refineHint?: string; excludeTitles?: string[]; timeRange?: '1h' | '1d' | '3d' | '7d'; forceRefresh?: boolean },
  ) => {
    if (!selectedCompany) return
    const jobId = `tr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
    const kwPreview = (overrideKeywords ?? selectedHotKeywords).join('、') || topicInput.trim() || selectedCompany.name
    const activeTimeRange = opts?.timeRange ?? hotTimeRange
    const effectiveVideos = stage === 'topics' ? getEffectiveViralVideos() : (researchData?.viralVideos || [])
    const step3RefCount = effectiveVideos.length + (researchData?.webHits?.length || 0)
    setResearchLoading(true)
    setResearchError('')
    setResearchProgress({
      percent: 8,
      stage: stage === 'keywords'
        ? '正在导入公司资料并准备调用 AI 出词…'
        : stage === 'topics'
          ? (step3RefCount > 0 ? `正在融合第 3 步 ${step3RefCount} 条热点与公司档案出主题…` : '正在汇总热点数据并准备调用 AI 出主题…')
          : '正在启动已授权平台插件搜索实时热点…',
      detail: stage === 'keywords'
        ? `公司：「${selectedCompany.name}」· 主题：「${topicInput.trim() || '按公司业务延伸'}」`
        : `本次聚焦词：${kwPreview}`,
      logs: [{
        text: stage === 'keywords'
          ? `开始导入公司资料「${selectedCompany.name}」`
          : stage === 'topics'
            ? (step3RefCount > 0 ? `已打包第 3 步 ${step3RefCount} 条热点参考，准备结合公司档案出主题` : `开始整理「${kwPreview}」的热点检索依据`)
            : `开始检查已授权平台并准备搜索「${kwPreview}」`,
        status: 'running',
      }],
    })
    startResearchProgressPoll(jobId)
    try {
      const productionPlan = buildProductionPlan()
      const res = await fetch('/digital-human-studio/quick-build/topic-research', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          jobId,
          spaceId: selectedCompany.id,
          topic: topicInput.trim(),
          selectedKeywords: overrideKeywords ?? selectedHotKeywords,
          stage,
          timeRange: activeTimeRange,
          forceRefresh: Boolean(opts?.forceRefresh),
          skipLiveCrawl: stage !== 'search',
          productionPlan,
          ...(stage === 'topics' && researchData ? {
            searchContext: {
              viralVideos: effectiveVideos,
              webHits: researchData.webHits || [],
              hotKeywords: researchData.hotKeywords || [],
              sourcesUsed: researchData.sourcesUsed || [],
            },
          } : {}),
          ...(opts?.refineHint ? { refineHint: opts.refineHint } : {}),
          ...(opts?.excludeTitles?.length ? { excludeTitles: opts.excludeTitles } : {}),
          ...(track === 'clone' && refAnalysis ? { referenceAnalysis: refAnalysis } : {}),
        }),
      })
      const data = await res.json()
      if (!res.ok || !data?.success) throw new Error(data?.error || '热点选题检索失败')
      const hotKws: string[] = Array.isArray(data.hotKeywords) ? data.hotKeywords : []
      const cands = Array.isArray(data.candidates) ? data.candidates : []
      if (Array.isArray(data.pluginStatuses)) {
        setPluginStatuses(data.pluginStatuses)
      }
      setResearchData(prev => ({
        companySummary: data.companySummary || prev?.companySummary,
        seedKeywords: Array.isArray(data.seedKeywords) && data.seedKeywords.length ? data.seedKeywords : (prev?.seedKeywords || []),
        hotKeywords: stage === 'keywords'
          ? hotKws
          : (hotKws.length ? Array.from(new Set([...(prev?.hotKeywords || []), ...hotKws])) : (prev?.hotKeywords || [])),
        keywordSource: stage === 'keywords' ? (data.keywordSource || prev?.keywordSource) : prev?.keywordSource,
        keywordModel: stage === 'keywords' ? (data.keywordModel || '') : prev?.keywordModel,
        keywordError: stage === 'keywords' ? (data.keywordError || '') : prev?.keywordError,
        timeRange: stage === 'search' ? (data.timeRange || activeTimeRange) : prev?.timeRange,
        viralVideos: stage === 'keywords'
          ? (prev?.viralVideos || [])
          : stage === 'search'
            ? (Array.isArray(data.viralVideos) ? data.viralVideos : [])
            : (Array.isArray(data.viralVideos) && data.viralVideos.length ? data.viralVideos : (prev?.viralVideos || [])),
        hotBoards: stage === 'search'
          ? (data.hotBoards && typeof data.hotBoards === 'object' ? data.hotBoards : {})
          : prev?.hotBoards,
        webHits: stage === 'keywords' ? (prev?.webHits || []) : (Array.isArray(data.webHits) && data.webHits.length ? data.webHits : (prev?.webHits || [])),
        sourcesUsed: stage === 'keywords' ? (prev?.sourcesUsed || []) : (Array.isArray(data.sourcesUsed) && data.sourcesUsed.length ? data.sourcesUsed : (prev?.sourcesUsed || [])),
        platformTrace: stage === 'keywords' ? (prev?.platformTrace || []) : (Array.isArray(data.platformTrace) && data.platformTrace.length ? data.platformTrace : (prev?.platformTrace || [])),
        candidates: cands.length ? cands : (prev?.candidates || []),
      }))
      if (stage === 'keywords' && hotKws.length) {
        setSelectedHotKeywords(hotKws.slice(0, 3))
      }
      if (stage === 'search') {
        setSearchExecuted(true)
        setActiveHotBoard('all')
        setActiveKeywordFilter('all')
        setSelectedHotVideos([])
      }
      const primary = cands.find((c: any) => c.recommended) || cands[0]
      if (primary) {
        setPickedTopicId(primary.id)
        setCustomFinalTitle('')
      }
    } catch (e: any) {
      setResearchError(e?.message || '热点选题检索失败')
    } finally {
      stopResearchProgressPoll()
      setResearchLoading(false)
      setResearchProgress(null)
    }
  }

  const enterTopicResearchStep = async () => {
    setWizardStep(4)
    setTopicSubStep(2)
    setSearchExecuted(false)
    setKwConfirmed(false)
    setSelectedHotKeywords([])
    setActiveHotBoard('all')
    setActiveKeywordFilter('all')
    setSelectedHotVideos([])
    setPickedTopicId('')
    setCustomFinalTitle('')
    setTopicRefineHint('')
    setDetailTopicCand(null)
    setRefreshModalOpen(false)
    setTranscriptModalVideo(null)
    setTranscriptError('')
    setCustomKwInput('')
    setPluginNotice('')
    setPluginError('')
    setAuthPromptOpen(false)
    setResearchData(null)
    // 第 1 步导入公司资料秒完成并上色，直接进入第 2 步快速出关键词（不弹任何登录/二维码窗口）
    void loadSearchPluginStatuses()
    await runTopicResearch([], 'keywords')
  }

  const ORIGINAL_STYLES: Array<{
    key: 'solve' | 'recommend' | 'reveal' | 'case' | 'question'
    num: string
    label: string
    desc: string
    example: string
  }> = [
    { key: 'solve', num: '01', label: '解题型', desc: '先摆问题，再一步步给解法', example: '「预算不到两万想做小程序，按这 3 步核价至少少花一半冤枉钱」' },
    { key: 'recommend', num: '02', label: '推荐型', desc: '清单式安利，看完就想囤', example: '「实体店搭私域最稳的 3 个模块，少装一个都容易白干」' },
    { key: 'reveal', num: '03', label: '揭秘型', desc: '讲内幕、造反差，勾好奇', example: '「同一套多商户系统，有人报五万有人报二十万，差价根本不在功能」' },
    { key: 'case', num: '04', label: '案例型', desc: '真人真事，加上完整过程', example: '「上周有个开连锁店的老板，差点花八万买了个连源码都拿不走的壳」' },
    { key: 'question', num: '05', label: '疑问型', desc: '连环设问，逼出共鸣', example: '「同样叫多商户商城，为什么报价能差出十倍？你问过这 4 个问题吗？」' },
  ]

  const runCopyGeneration = async (
    video: any,
    rankNum: number,
    mode: 'imitate' | 'original',
    opts?: { styleKey?: 'solve' | 'recommend' | 'reveal' | 'case' | 'question'; persona?: string; previousTitle?: string },
  ) => {
    if (!selectedCompany || !video) return
    const styleDef = ORIGINAL_STYLES.find(s => s.key === (opts?.styleKey || originalStyleKey)) || ORIGINAL_STYLES[4]
    const personaText = (opts?.persona ?? originalPersona).trim()
    const stageSteps = mode === 'imitate'
      ? ['拆解原文结构…', '提取高完播节奏与钩子…', '结合公司业务去 AI 味重写…', '打磨口播短句与收尾…']
      : [`套用「${styleDef.label}」写法…`, '注入人设口吻与核心痛点…', '翻译具体卖点与生活细节…', '去 AI 味精修与口播校准…']
    setOriginalModalVideo(null)
    setCopyPreview(null)
    setCopyHistoryOpen(false)
    setCopyEditingBody(false)
    setLegalReviewState({ status: 'idle', percent: 0, issues: [] })
    setWizardStep(4)
    setTopicSubStep(4)
    setCopyGenProgress({ mode, percent: 12, stageText: stageSteps[0], styleLabel: styleDef.label })
    let pct = 12
    const timer = setInterval(() => {
      pct = Math.min(92, pct + (pct < 55 ? 9 : 4))
      const stepIdx = Math.min(stageSteps.length - 1, Math.floor((pct / 95) * stageSteps.length))
      setCopyGenProgress(prev => prev ? { ...prev, percent: pct, stageText: stageSteps[stepIdx] } : null)
    }, 450)
    try {
      const vKey = video.awemeId || video.url || video.title
      let srcTranscript = String(video.transcript || transcriptCache[vKey]?.text || '').trim()
      if (!srcTranscript && (video.awemeId || video.url || video.playUrl)) {
        setCopyGenProgress({ mode, percent: 16, stageText: '正在提取参考视频原文案…', styleLabel: styleDef.label })
        try {
          const trRes = await fetch('/digital-human-studio/quick-build/video-transcript', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ awemeId: video.awemeId, playUrl: video.playUrl, shareUrl: video.url, title: video.title }),
          })
          const trData = await trRes.json()
          if (trRes.ok && trData?.success && trData?.text) {
            srcTranscript = String(trData.text)
            setTranscriptCache(prev => ({
              ...prev,
              [vKey]: {
                text: srcTranscript,
                charCount: Number(trData.charCount || srcTranscript.length),
                durationSec: Number(trData.durationSec || 0),
                videoUrl: trData.videoUrl || prev[vKey]?.videoUrl,
              },
            }))
          }
        } catch { /* 无原片直链时直接按标题结构生成 */ }
      }
      const res = await fetch('/digital-human-studio/quick-build/copy-generate', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          spaceId: selectedCompany.id,
          mode,
          styleKey: mode === 'original' ? styleDef.key : undefined,
          persona: personaText,
          previousTitle: opts?.previousTitle,
          sourceVideo: {
            title: video.title,
            author: video.author,
            url: video.url,
            awemeId: video.awemeId,
            playUrl: video.playUrl,
            metric: video.metric,
            rank: rankNum,
            transcript: srcTranscript,
            extraPrompt: video.extraPrompt || '',
          },
        }),
      })
      const data = await res.json()
      if (!res.ok || !data?.success) throw new Error(data?.error || '文案生成失败')
      clearInterval(timer)
      setCopyGenProgress({ mode, percent: 100, stageText: '生成完成', styleLabel: styleDef.label })
      const created = {
        id: `cp-${Date.now().toString(36)}`,
        mode,
        styleKey: mode === 'original' ? styleDef.key : undefined,
        styleLabel: data.styleLabel || (mode === 'original' ? styleDef.label : '沿用原文结构'),
        persona: data.persona || personaText || '默认口吻',
        title: String(data.title || video.title),
        body: String(data.body || ''),
        sourceVideo: { ...video, transcript: srcTranscript || video.transcript || '' },
        sourceRank: rankNum,
        createdAt: Date.now(),
      }
      setTimeout(() => {
        setCopyGenProgress(null)
        setCopyPreview(created)
        setCopyHistory(prev => [created, ...prev].slice(0, 12))
      }, 180)
    } catch (e: any) {
      clearInterval(timer)
      setCopyGenProgress(null)
      setResearchError(e?.message || 'AI 文案生成失败')
    }
  }

  const runCopyLegalReview = async () => {
    if (!copyPreview || legalReviewState.status === 'running') return
    setCopyEditingBody(false)
    setLegalReviewState({ status: 'running', percent: 15, issues: [] })
    let pct = 15
    const timer = setInterval(() => {
      pct = Math.min(92, pct + 11)
      setLegalReviewState(prev => prev.status === 'running' ? { ...prev, percent: pct } : prev)
    }, 320)
    try {
      const res = await fetch('/digital-human-studio/quick-build/copy-legal-review', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: copyPreview.title, body: copyPreview.body }),
      })
      const data = await res.json()
      if (!res.ok || !data?.success) throw new Error(data?.error || 'AI 法务审查失败')
      clearInterval(timer)
      setLegalReviewState({
        status: 'done',
        percent: 100,
        issues: Array.isArray(data.issues) ? data.issues : [],
        summary: data.summary,
      })
    } catch (e: any) {
      clearInterval(timer)
      setLegalReviewState({ status: 'error', percent: 0, issues: [], error: e?.message || '法务审查失败' })
    }
  }

  const applyLegalReplacement = (issueId?: string) => {
    if (!copyPreview || !legalReviewState.issues.length) return
    const targets = issueId
      ? legalReviewState.issues.filter(i => i.id === issueId)
      : legalReviewState.issues
    if (!targets.length) return
    let nextTitle = copyPreview.title
    let nextBody = copyPreview.body
    for (const iss of targets) {
      if (!iss.original) continue
      nextTitle = nextTitle.split(iss.original).join(iss.replacement)
      nextBody = nextBody.split(iss.original).join(iss.replacement)
    }
    const remaining = legalReviewState.issues.filter(i => !targets.some(t => t.id === i.id))
    setCopyPreview({ ...copyPreview, title: nextTitle, body: nextBody })
    setLegalReviewState(prev => ({
      ...prev,
      issues: remaining,
      summary: remaining.length > 0
        ? `剩余 ${remaining.length} 处风险表述，点标记可单独替换`
        : '全部风险词已替换完成，可安心配音成片',
    }))
  }

  const formatVoiceDateLabel = (iso?: string, fallback?: string) => {
    if (iso) {
      const d = new Date(iso)
      if (!Number.isNaN(d.getTime())) {
        return `${d.getMonth() + 1}月${d.getDate()}日上传`
      }
    }
    return fallback || '公共音色库'
  }

  const formatVoiceDuration = (sec: number) => {
    const s = Math.max(1, Math.round(sec))
    const m = Math.floor(s / 60)
    const r = s % 60
    return `${m}:${String(r).padStart(2, '0')}`
  }

  const stopVoicePreview = useCallback(() => {
    if (voicePreviewAudioRef.current) {
      try {
        voicePreviewAudioRef.current.pause()
        voicePreviewAudioRef.current.src = ''
      } catch { /* ignore */ }
      voicePreviewAudioRef.current = null
    }
    setPlayingVoicePreviewId(null)
  }, [])

  useEffect(() => () => {
    stopVoicePreview()
    if (voiceoverProgressTimerRef.current) {
      clearInterval(voiceoverProgressTimerRef.current)
      voiceoverProgressTimerRef.current = null
    }
  }, [stopVoicePreview])

  const loadVoiceoverAssets = useCallback(async () => {
    setVoiceoverLoading(true)
    try {
      const [vRes, eRes] = await Promise.all([
        fetch('/digital-human-studio/public-assets/list?category=voices', { cache: 'no-store' }).catch(() => null),
        fetch('/digital-human-studio/public-assets/list?category=emotions', { cache: 'no-store' }).catch(() => null),
      ])
      const vJson = vRes && vRes.ok ? await vRes.json().catch(() => null) : null
      const eJson = eRes && eRes.ok ? await eRes.json().catch(() => null) : null

      const merged: Array<{
        key: string
        id: string
        name: string
        subtitle: string
        voiceId: string
        instruction: string
        previewUrl?: string
        publicAssetId?: string
        source: 'company' | 'public'
      }> = []
      const seenVoiceIds = new Set<string>()

      if (selectedCompany?.voiceId) {
        const vid = String(selectedCompany.voiceId).trim()
        if (vid) {
          seenVoiceIds.add(vid)
          merged.push({
            key: `company:${vid}`,
            id: vid,
            name: selectedCompany.voiceName || `${selectedCompany.name} 专属音色`,
            subtitle: '公司绑定音色',
            voiceId: vid,
            instruction: '自然口播语气，清晰流畅，不要播音腔。',
            source: 'company',
          })
        }
      }

      for (const cv of catalog?.voices || []) {
        const vid = String(cv.voiceId || cv.id || '').trim()
        if (!vid || seenVoiceIds.has(vid)) continue
        seenVoiceIds.add(vid)
        merged.push({
          key: `catalog:${vid}`,
          id: cv.id || vid,
          name: cv.name || vid,
          subtitle: cv.source === 'company' ? '公司音色库' : '可用音色',
          voiceId: vid,
          instruction: '自然口播语气，清晰流畅，不要播音腔。',
          source: 'company',
        })
      }

      const pubVoices: any[] = Array.isArray(vJson?.items) ? vJson.items : []
      for (const item of pubVoices) {
        const vid = String(item?.voice?.voiceId || '').trim()
        const itemId = String(item?.id || '').trim()
        if (!itemId) continue
        if (vid && seenVoiceIds.has(vid)) continue
        if (vid) seenVoiceIds.add(vid)
        const isSample = item?.voice?.kind === 'sample'
        merged.push({
          key: `public:${itemId}`,
          id: itemId,
          name: String(item?.name || itemId),
          subtitle: isSample
            ? '参考音频 · AutoDL (IndexTTS2)'
            : formatVoiceDateLabel(item?.createdAt, item?.source === 'builtin' ? '内置公共音色' : '公共音色库'),
          voiceId: vid,
          instruction: String(item?.voice?.instruction || item?.note || '自然口播语气，清晰流畅，不要播音腔。'),
          previewUrl: item?.url ? String(item.url) : undefined,
          publicAssetId: itemId,
          voiceKind: isSample ? 'sample' : 'preset',
          source: 'public',
        })
      }

      setVoiceoverItems(merged)
      setSelectedVoiceKey(prev => {
        if (prev && merged.some(m => m.key === prev)) return prev
        const firstSynth = merged.find(m => Boolean(m.voiceId) || m.voiceKind === 'sample')
        return firstSynth?.key || merged[0]?.key || ''
      })

      const pubEmotions: any[] = Array.isArray(eJson?.items) ? eJson.items : []
      setVoiceoverEmotions(
        pubEmotions
          .filter(e => e?.id && e?.name)
          .map(e => ({
            id: String(e.id),
            name: String(e.name),
            instruction: String(e?.emotion?.instruction || e?.note || ''),
            kind: e?.emotion?.kind === 'sample' ? 'sample' : 'preset',
          })),
      )
    } finally {
      setVoiceoverLoading(false)
    }
  }, [selectedCompany, catalog?.voices])

  const handlePreviewVoiceItem = async (item: {
    key: string
    name: string
    previewUrl?: string
    publicAssetId?: string
  }) => {
    if (playingVoicePreviewId === item.key) {
      stopVoicePreview()
      return
    }
    stopVoicePreview()
    setVoiceoverError('')
    try {
      let playUrl = item.previewUrl || ''
      if (!playUrl && item.publicAssetId) {
        const res = await fetch('/digital-human-studio/public-assets/voice/preview', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ id: item.publicAssetId }),
        })
        const data = await res.json().catch(() => null)
        if (!res.ok || !data?.success || !data?.url) {
          throw new Error(data?.error || '该音色暂不支持试听')
        }
        playUrl = String(data.url)
        setVoiceoverItems(prev => prev.map(v => v.key === item.key ? { ...v, previewUrl: playUrl } : v))
      }
      if (!playUrl) {
        setVoiceoverError(`「${item.name}」暂无试听样本，可直接点击下方「开始配音」合成试听。`)
        return
      }
      const audio = new Audio(playUrl)
      voicePreviewAudioRef.current = audio
      setPlayingVoicePreviewId(item.key)
      audio.onended = () => setPlayingVoicePreviewId(null)
      audio.onerror = () => {
        setPlayingVoicePreviewId(null)
        setVoiceoverError(`「${item.name}」试听音频加载失败`)
      }
      await audio.play()
    } catch (e: any) {
      setPlayingVoicePreviewId(null)
      setVoiceoverError(e?.message || '试听失败')
    }
  }

  const VOICE_RECORD_SCRIPTS: Array<{ label: string; text: string }> = [
    {
      label: '标准口播版（推荐 · 约10秒）',
      text: '大家好，今天来和大家聊一个特别实在的话题。不管做什么行业，把产品做好只是第一步，更重要的是让真正需要你的人看见你、信任你。放轻松，用平时聊天的语气自然说出来就好。',
    },
    {
      label: '商业分享版（约12秒）',
      text: '很多老板问我，为什么同样的产品，别人拍一条视频就能来几十个咨询，自己拍却没人看？其实差别不在设备有多贵，而在前十秒有没有把客户最关心的问题讲透。',
    },
    {
      label: '温和讲解版（约10秒）',
      text: '清晨的阳光洒在窗台上，泡一杯热茶，整理好今天要做的三件小事。节奏不用太快，把每一句想表达的话清晰、平稳地说出来，声音自然就会有温度。',
    },
    {
      label: '活力种草版（约10秒）',
      text: '家人们，这个细节我一定要提醒你们！之前我自己也踩过不少坑，后来才发现，只要把核心流程理顺了，效率直接翻倍，省下来的时间和成本全都是真金白银。',
    },
  ]

  const encodeMonoPcmWav = (chunks: Float32Array[], sampleRate: number): Blob => {
    const totalLength = chunks.reduce((acc, c) => acc + c.length, 0)
    const buffer = new ArrayBuffer(44 + totalLength * 2)
    const view = new DataView(buffer)
    const writeStr = (offset: number, str: string) => {
      for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i))
    }
    writeStr(0, 'RIFF')
    view.setUint32(4, 36 + totalLength * 2, true)
    writeStr(8, 'WAVE')
    writeStr(12, 'fmt ')
    view.setUint32(16, 16, true)
    view.setUint16(20, 1, true)
    view.setUint16(22, 1, true)
    view.setUint32(24, sampleRate, true)
    view.setUint32(28, sampleRate * 2, true)
    view.setUint16(32, 2, true)
    view.setUint16(34, 16, true)
    writeStr(36, 'data')
    view.setUint32(40, totalLength * 2, true)
    let offset = 44
    for (const chunk of chunks) {
      for (let i = 0; i < chunk.length; i++) {
        const s = Math.max(-1, Math.min(1, chunk[i]))
        view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true)
        offset += 2
      }
    }
    return new Blob([buffer], { type: 'audio/wav' })
  }

  const uploadVoiceBlob = async (blob: Blob | File, fileName: string) => {
    setVoiceUploading(true)
    setVoiceoverError('')
    try {
      const res = await fetch('/digital-human-studio/public-assets/upload', {
        method: 'POST',
        headers: {
          'x-category': 'voices',
          'x-file-name': encodeURIComponent(fileName),
          'content-type': 'application/octet-stream',
        },
        body: blob,
      })
      const data = await res.json().catch(() => null)
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || '上传音色失败')
      }
      const added = data?.added || data?.item
      await loadVoiceoverAssets()
      if (added?.id) {
        setSelectedVoiceKey(`public:${added.id}`)
      }
      setNotice(`已保存参考音色「${added?.name || fileName}」，合成时将自动走 AutoDL (IndexTTS2)`)
      return true
    } catch (e: any) {
      setVoiceoverError(e?.message || '上传音色失败')
      return false
    } finally {
      setVoiceUploading(false)
      if (voiceUploadInputRef.current) voiceUploadInputRef.current.value = ''
    }
  }

  const handleUploadVoiceFile = async (files: FileList | null) => {
    const file = files?.[0]
    if (!file) return
    await uploadVoiceBlob(file, file.name)
  }

  const cleanupVoiceRecorder = () => {
    if (voiceRecTimerRef.current) {
      clearInterval(voiceRecTimerRef.current)
      voiceRecTimerRef.current = null
    }
    if (voiceRecRafRef.current != null) {
      cancelAnimationFrame(voiceRecRafRef.current)
      voiceRecRafRef.current = null
    }
    if (voiceRecProcessorRef.current) {
      try { voiceRecProcessorRef.current.disconnect() } catch {}
      voiceRecProcessorRef.current.onaudioprocess = null
      voiceRecProcessorRef.current = null
    }
    if (voiceRecAnalyserRef.current) {
      try { voiceRecAnalyserRef.current.disconnect() } catch {}
      voiceRecAnalyserRef.current = null
    }
    if (voiceRecCtxRef.current) {
      try { void voiceRecCtxRef.current.close() } catch {}
      voiceRecCtxRef.current = null
    }
    if (voiceRecStreamRef.current) {
      for (const t of voiceRecStreamRef.current.getTracks()) {
        try { t.stop() } catch {}
      }
      voiceRecStreamRef.current = null
    }
    setVoiceRecordLevels(Array(16).fill(4))
  }

  const openVoiceRecordModal = () => {
    stopVoicePreview()
    cleanupVoiceRecorder()
    if (voiceRecordPreviewUrl) {
      try { URL.revokeObjectURL(voiceRecordPreviewUrl) } catch {}
    }
    const now = new Date()
    const stamp = `${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`
    setVoiceRecordName(`我的声音_${stamp}`)
    setVoiceRecordScriptIdx(0)
    setVoiceRecordScriptText(VOICE_RECORD_SCRIPTS[0].text)
    setVoiceRecordStatus('idle')
    setVoiceRecordSeconds(0)
    setVoiceRecordBlob(null)
    setVoiceRecordPreviewUrl('')
    setVoiceRecordError('')
    setVoiceRecordOpen(true)
  }

  const closeVoiceRecordModal = () => {
    cleanupVoiceRecorder()
    if (voiceRecordPreviewUrl) {
      try { URL.revokeObjectURL(voiceRecordPreviewUrl) } catch {}
    }
    setVoiceRecordPreviewUrl('')
    setVoiceRecordBlob(null)
    setVoiceRecordStatus('idle')
    setVoiceRecordOpen(false)
  }

  const startVoiceRecording = async () => {
    stopVoicePreview()
    cleanupVoiceRecorder()
    if (voiceRecordPreviewUrl) {
      try { URL.revokeObjectURL(voiceRecordPreviewUrl) } catch {}
      setVoiceRecordPreviewUrl('')
    }
    setVoiceRecordBlob(null)
    setVoiceRecordError('')
    if (!navigator.mediaDevices?.getUserMedia) {
      setVoiceRecordError('当前环境不支持麦克风录音，请点击下方改用「上传本地音频文件」')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      })
      voiceRecStreamRef.current = stream
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext
      const ctx: AudioContext = new AudioCtx()
      voiceRecCtxRef.current = ctx
      voiceRecSampleRateRef.current = ctx.sampleRate || 44100
      const source = ctx.createMediaStreamSource(stream)
      const analyser = ctx.createAnalyser()
      analyser.fftSize = 64
      voiceRecAnalyserRef.current = analyser
      const processor = ctx.createScriptProcessor(4096, 1, 1)
      voiceRecProcessorRef.current = processor
      voiceRecChunksRef.current = []
      processor.onaudioprocess = (ev) => {
        const input = ev.inputBuffer.getChannelData(0)
        voiceRecChunksRef.current.push(new Float32Array(input))
      }
      source.connect(analyser)
      analyser.connect(processor)
      processor.connect(ctx.destination)

      const startedAt = Date.now()
      setVoiceRecordSeconds(0)
      setVoiceRecordStatus('recording')
      voiceRecTimerRef.current = setInterval(() => {
        setVoiceRecordSeconds(Math.floor((Date.now() - startedAt) / 1000))
      }, 250)

      const freqData = new Uint8Array(analyser.frequencyBinCount)
      const tickMeter = () => {
        if (!voiceRecAnalyserRef.current) return
        voiceRecAnalyserRef.current.getByteFrequencyData(freqData)
        const bars: number[] = []
        for (let i = 0; i < 16; i++) {
          const val = freqData[i] || 0
          bars.push(Math.max(4, Math.min(26, Math.round((val / 255) * 26))))
        }
        setVoiceRecordLevels(bars)
        voiceRecRafRef.current = requestAnimationFrame(tickMeter)
      }
      voiceRecRafRef.current = requestAnimationFrame(tickMeter)
    } catch (e: any) {
      cleanupVoiceRecorder()
      const msg = e?.name === 'NotAllowedError'
        ? '未获得麦克风权限，请在系统设置/浏览器中允许麦克风访问后重试'
        : (e?.message || '无法打开麦克风，请检查设备连接')
      setVoiceRecordError(msg)
    }
  }

  const stopVoiceRecording = () => {
    const chunks = voiceRecChunksRef.current.slice()
    const sampleRate = voiceRecSampleRateRef.current || 44100
    cleanupVoiceRecorder()
    if (chunks.length === 0) {
      setVoiceRecordStatus('idle')
      setVoiceRecordError('未录到有效声音，请重新点击话筒朗读')
      return
    }
    const wavBlob = encodeMonoPcmWav(chunks, sampleRate)
    const url = URL.createObjectURL(wavBlob)
    setVoiceRecordBlob(wavBlob)
    setVoiceRecordPreviewUrl(url)
    setVoiceRecordStatus('recorded')
  }

  const handleSaveRecordedVoice = async () => {
    if (!voiceRecordBlob) return
    const cleanName = (voiceRecordName || '我的录音音色').trim().replace(/[\\/:*?"<>|]/g, '_')
    const fileName = cleanName.toLowerCase().endsWith('.wav') ? cleanName : `${cleanName}.wav`
    const ok = await uploadVoiceBlob(voiceRecordBlob, fileName)
    if (ok) {
      closeVoiceRecordModal()
    } else {
      setVoiceRecordError('保存录音音色失败，请确认后端服务正常运行后重试')
    }
  }

  const enterVoiceoverStep = useCallback(async (seed?: {
    title?: string
    body?: string
    mode?: string
    styleLabel?: string
    sourceVideo?: any
  }) => {
    stopVoicePreview()
    setVoiceoverError('')
    const runBody = run?.customCopy?.body?.trim()
      || (run?.scriptResult?.segments?.length ? run.scriptResult.segments.map(s => s.text).join('\n\n') : '')
      || run?.copyResult?.douyin?.body?.trim()
      || ''
    const runTitle = run?.customCopy?.title?.trim()
      || run?.topicResult?.title?.trim()
      || run?.copyResult?.douyin?.title?.trim()
      || run?.topicInput?.trim()
      || ''
    const nextTitle = (seed?.title || copyPreview?.title || voiceoverTitle || runTitle || topicInput || '').trim()
    const nextBody = (seed?.body || copyPreview?.body || voiceoverScript || runBody || '').trim()
    if (nextTitle) setVoiceoverTitle(nextTitle)
    if (nextBody) {
      if (nextBody !== voiceoverScript.trim()) setVoiceoverMode('script')
      setVoiceoverScript(nextBody)
    }
    if (!seed && !voiceoverResult && run?.preSynthesizedVoiceover) {
      const vo = run.preSynthesizedVoiceover
      setVoiceoverResult({
        path: vo.path || '',
        audioUrl: vo.audioUrl || '',
        localUrl: vo.localUrl || '',
        durationSec: vo.durationSec || 0,
        voiceId: vo.voiceId || '',
        voiceName: vo.voiceName || '',
        speed: vo.speed || 1,
        instruction: vo.instruction || '',
      })
      if (vo.localUrl || vo.audioUrl || vo.path) setVoiceoverMode('result')
    }
    if (seed && (seed.mode || seed.styleLabel || seed.sourceVideo)) {
      setVoiceoverSourceMeta({
        mode: seed.mode,
        styleLabel: seed.styleLabel,
        sourceVideo: seed.sourceVideo,
      })
    } else if (copyPreview) {
      setVoiceoverSourceMeta({
        mode: copyPreview.mode,
        styleLabel: copyPreview.styleLabel,
        sourceVideo: copyPreview.sourceVideo,
      })
    }
    setWizardStep(5)
    await loadVoiceoverAssets()
  }, [run, copyPreview, voiceoverTitle, voiceoverScript, voiceoverResult, topicInput, loadVoiceoverAssets, stopVoicePreview])

  const stopVoiceoverPlayer = useCallback(() => {
    if (voiceoverPlayerRef.current) {
      try {
        voiceoverPlayerRef.current.pause()
        voiceoverPlayerRef.current.currentTime = 0
      } catch { /* ignore */ }
    }
    setVoiceoverPlaying(false)
    setVoiceoverCurrentTime(0)
  }, [])

  const handleSynthesizeVoice = async (overrideEmotionId?: string) => {
    if (!selectedCompany) {
      setVoiceoverError('请先选择公司空间')
      return
    }
    const text = voiceoverScript.trim()
    if (!text) {
      setVoiceoverError('请先填写待配音文案')
      return
    }
    const emotionId = overrideEmotionId ?? selectedEmotionId
    const activeVoice = voiceoverItems.find(v => v.key === selectedVoiceKey) || voiceoverItems[0]
    const activeEmotion = voiceoverEmotions.find(e => e.id === emotionId)
    const emotionName = activeEmotion?.name || '自然'
    const instruction = activeEmotion?.instruction || activeVoice?.instruction || '自然口播语气，清晰流畅，不要播音腔。'
    stopVoicePreview()
    stopVoiceoverPlayer()
    setVoiceoverEmotionPickerOpen(false)
    setVoiceoverSynthesizing(true)
    setVoiceoverError('')
    setVoiceoverProgress(0)
    setVoiceoverProgressHint('正在合成整篇配音...')

    if (voiceoverProgressTimerRef.current) {
      clearInterval(voiceoverProgressTimerRef.current)
      voiceoverProgressTimerRef.current = null
    }
    const startedAt = Date.now()
    voiceoverProgressTimerRef.current = setInterval(() => {
      const elapsed = (Date.now() - startedAt) / 1000
      const pct = Math.min(94, Math.round(94 * (1 - Math.exp(-elapsed / 5.5))))
      setVoiceoverProgress(pct)
      if (pct >= 72) {
        setVoiceoverProgressHint(Math.abs(voiceoverSpeed - 1.0) > 0.01 ? '正在调整语速与音频响度...' : '正在优化音质与尾音细节...')
      } else if (pct >= 32) {
        setVoiceoverProgressHint('正在按音色与情绪生成口播节奏...')
      }
    }, 180)

    try {
      const res = await fetch('/digital-human-studio/tts', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          space: selectedCompany.id,
          text,
          engine: voiceoverEngine,
          ...(activeVoice?.voiceId ? { voice_id: activeVoice.voiceId } : {}),
          ...(activeVoice?.voiceId ? { model_type: /^\d+$/.test(String(activeVoice.voiceId)) ? 1 : 2 } : {}),
          ...(activeVoice?.publicAssetId ? { public_voice_id: activeVoice.publicAssetId } : {}),
          ...(emotionId && emotionId !== 'natural' ? { emotion_id: emotionId } : {}),
          ...(activeVoice?.name ? { voice: activeVoice.name } : {}),
          instruction,
          speed: voiceoverSpeed,
        }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || '配音合成失败')
      }
      if (voiceoverProgressTimerRef.current) {
        clearInterval(voiceoverProgressTimerRef.current)
        voiceoverProgressTimerRef.current = null
      }
      setVoiceoverProgress(100)
      setVoiceoverProgressHint('配音合成完成')
      await new Promise(resolve => setTimeout(resolve, 260))
      const synth = {
        path: String(data.path || ''),
        audioUrl: String(data.audio_url || ''),
        localUrl: String(data.local_url || data.audio_url || ''),
        durationSec: Number(data.duration || 0),
        voiceId: String(data.voiceId || activeVoice?.voiceId || ''),
        voiceName: String(data.voice || activeVoice?.name || '默认音色'),
        emotionName,
        speed: Number(data.speed || voiceoverSpeed),
        instruction: String(data.instruction || instruction),
        createdAt: Date.now(),
      }
      setVoiceoverResult(synth)
      setVoiceoverDuration(synth.durationSec)
      setVoiceoverCurrentTime(0)
      setVoiceoverMode('result')
      setVoiceoverHistory(prev => [
        {
          id: `vo-${Date.now()}`,
          ...synth,
          title: voiceoverTitle.trim() || '未命名文案',
        },
        ...prev.slice(0, 14),
      ])
    } catch (e: any) {
      if (voiceoverProgressTimerRef.current) {
        clearInterval(voiceoverProgressTimerRef.current)
        voiceoverProgressTimerRef.current = null
      }
      setVoiceoverError(e?.message || '配音合成失败，请检查音色配置或稍后重试')
    } finally {
      if (voiceoverProgressTimerRef.current) {
        clearInterval(voiceoverProgressTimerRef.current)
        voiceoverProgressTimerRef.current = null
      }
      setVoiceoverSynthesizing(false)
    }
  }

  const loadCoverStyles = useCallback(async () => {
    setCoverStylesLoading(true)
    const fallbackStyles = [
      { id: 'builtin:cover-style-05', name: '标题封面风格 5', note: '底部大号白字+亮黄编号角标', tags: ['职场', '干货'], url: '', source: 'builtin' as const, cover: { badge: '01 干货进阶', layout: 'bottom_bold', titleColor: '#FFFFFF', accentColor: '#FACC15', strokeColor: '#18181B', bgGradient: ['#5B4636', '#1F1A17'] as [string, string], badgeBg: '#FACC15', badgeColor: '#18181B', subtitleColor: '#FDE68A', kind: 'preset' as const } },
      { id: 'builtin:cover-style-10', name: '标题封面风格 10', note: '大字报深度拆解风格', tags: ['大字报', '高点击'], url: '', source: 'builtin' as const, cover: { badge: '深度拆解', layout: 'side_vertical', titleColor: '#FFFFFF', accentColor: '#F97316', strokeColor: '#111827', bgGradient: ['#475569', '#0F172A'] as [string, string], badgeBg: '#F97316', badgeColor: '#FFFFFF', subtitleColor: '#E2E8F0', kind: 'preset' as const } },
      { id: 'builtin:cover-style-12', name: '标题封面风格 12', note: '暖调书房质感+上下呼应大标题', tags: ['书房', 'IP口播'], url: '', source: 'builtin' as const, cover: { badge: '实战笔记', layout: 'top_yellow', titleColor: '#FEF3C7', accentColor: '#F59E0B', strokeColor: '#292524', bgGradient: ['#785233', '#291D14'] as [string, string], badgeBg: '#1C1917', badgeColor: '#FBBF24', subtitleColor: '#FDE68A', kind: 'preset' as const } },
      { id: 'builtin:cover-style-14', name: '标题封面风格 14', note: '顶部高亮明黄粗体描边字', tags: ['爆款黄字', '避坑'], url: '', source: 'builtin' as const, cover: { badge: '避坑必看', layout: 'center_banner', titleColor: '#FDE047', accentColor: '#EF4444', strokeColor: '#18181B', bgGradient: ['#92400E', '#18181B'] as [string, string], badgeBg: '#EF4444', badgeColor: '#FFFFFF', subtitleColor: '#FFFFFF', kind: 'preset' as const } },
      { id: 'builtin:cover-style-18', name: '标题封面风格 18', note: '杂志封面排版+红色重点词', tags: ['杂志风', '高级感'], url: '', source: 'builtin' as const, cover: { badge: '专题观点', layout: 'magazine_red', titleColor: '#FFFFFF', accentColor: '#EF4444', strokeColor: '#111827', bgGradient: ['#334155', '#0F172A'] as [string, string], badgeBg: '#DC2626', badgeColor: '#FFFFFF', subtitleColor: '#FCA5A5', kind: 'preset' as const } },
      { id: 'builtin:cover-style-22', name: '标题封面风格 22', note: '极简通透白字+轻量副标', tags: ['清新', '极简'], url: '', source: 'builtin' as const, cover: { badge: '每日分享', layout: 'clean_card', titleColor: '#FFFFFF', accentColor: '#38BDF8', strokeColor: '#1E293B', bgGradient: ['#64748B', '#1E293B'] as [string, string], badgeBg: 'rgba(15, 23, 42, 0.78)', badgeColor: '#FFFFFF', subtitleColor: '#BAE6FD', kind: 'preset' as const } },
      { id: 'builtin:cover-style-03', name: '标题封面风格 3', note: '顶部亮黄主标+金句收尾', tags: ['黄字金句', '强互动'], url: '', source: 'builtin' as const, cover: { badge: '热门话题', layout: 'top_yellow', titleColor: '#FACC15', accentColor: '#FFFFFF', strokeColor: '#09090B', bgGradient: ['#3F3F46', '#18181B'] as [string, string], badgeBg: '#FACC15', badgeColor: '#09090B', subtitleColor: '#FFFFFF', kind: 'preset' as const } },
      { id: 'builtin:cover-style-04', name: '标题封面风格 4', note: '红底醒目标签+橙黄主标题', tags: ['热点快讯', '高转化'], url: '', source: 'builtin' as const, cover: { badge: '最新速递', layout: 'news_alert', titleColor: '#FFFFFF', accentColor: '#FB923C', strokeColor: '#18181B', bgGradient: ['#7C2D12', '#18181B'] as [string, string], badgeBg: '#EA580C', badgeColor: '#FFFFFF', subtitleColor: '#FED7AA', kind: 'preset' as const } },
    ]
    try {
      const res = await fetch('/digital-human-studio/public-assets/list?category=covers', { cache: 'no-store' }).catch(() => null)
      const data = res && res.ok ? await res.json().catch(() => null) : null
      const remoteList = Array.isArray(data?.items) ? data.items : []
      const list = remoteList.length > 0 ? remoteList : fallbackStyles
      setCoverStyles(list)
      setSelectedCoverStyleId(prev => (prev && list.some((s: any) => s.id === prev) ? prev : list[0]?.id || ''))
    } finally {
      setCoverStylesLoading(false)
    }
  }, [])

  const enterCoverStep = useCallback(async () => {
    stopVoicePreview()
    stopVoiceoverPlayer()
    setCoverError('')
    const seedTitle = (voiceoverTitle || run?.customCopy?.title || run?.topicResult?.title || copyPreview?.title || topicInput || '').trim()
    if (!coverTitleText.trim() && seedTitle) {
      setCoverTitleText(seedTitle)
    }
    setWizardStep(8)
    await loadCoverStyles()
  }, [voiceoverTitle, run, copyPreview, topicInput, coverTitleText, loadCoverStyles, stopVoicePreview, stopVoiceoverPlayer])

  const syncCoverTitleFromPlatform = (plat: 'douyin' | 'xiaohongshu' | 'shipinhao', map = coverPlatforms) => {
    const item = map[plat]
    if (!item) return
    const tagLine = (item.tags || []).map(t => (t.startsWith('#') ? t : `#${t}`)).join(' ')
    setCoverTitleText([item.title, tagLine].filter(Boolean).join('\n'))
  }

  const updateActivePlatformTitleText = (text: string) => {
    setCoverTitleText(text)
    const lines = text.split(/\n/).map(s => s.trim()).filter(Boolean)
    const first = (lines[0] || '').replace(/#\S+/g, '').trim()
    const tags = Array.from(new Set((text.match(/#[^\s#]+/g) || []).map(t => t.trim())))
    setCoverPlatforms(prev => ({
      ...prev,
      [coverPlatform]: {
        ...prev[coverPlatform],
        title: first,
        tags,
      },
    }))
  }

  const handleGenerateCoverTitle = async () => {
    setCoverGeneratingTitle(true)
    setCoverError('')
    const rawTopic = (coverTitleText.split(/\n/)[0] || voiceoverTitle || run?.topicResult?.title || topicInput || '').replace(/#\S+/g, '').trim()
    const scriptText = voiceoverScript.trim()
      || run?.customCopy?.body?.trim()
      || (run?.scriptResult?.segments?.length ? run.scriptResult.segments.map(s => s.text).join('\n') : '')
      || copyPreview?.body?.trim()
      || ''
    try {
      const res = await fetch('/digital-human-studio/cover/generate-title', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          space: selectedCompany?.id || run?.spaceId || '',
          topic: rawTopic,
          script: scriptText,
          companyName: selectedCompany?.name || '',
        }),
      }).catch(() => null)
      const data = res && res.ok ? await res.json().catch(() => null) : null
      if (data?.success && (data.platforms || data.combinedText || data.title)) {
        const p = data.platforms || {}
        const nextMap: Record<'douyin' | 'xiaohongshu' | 'shipinhao', { title: string; body: string; tags: string[] }> = {
          douyin: {
            title: String(p.douyin?.title || data.title || rawTopic || ''),
            body: String(p.douyin?.body || scriptText || ''),
            tags: Array.isArray(p.douyin?.tags) ? p.douyin.tags : (Array.isArray(data.tags) ? data.tags : []),
          },
          xiaohongshu: {
            title: String(p.xiaohongshu?.title || data.title || rawTopic || ''),
            body: String(p.xiaohongshu?.body || scriptText || ''),
            tags: Array.isArray(p.xiaohongshu?.tags) ? p.xiaohongshu.tags : (Array.isArray(data.tags) ? data.tags : []),
          },
          shipinhao: {
            title: String(p.shipinhao?.title || data.title || rawTopic || ''),
            body: String(p.shipinhao?.body || scriptText || ''),
            tags: Array.isArray(p.shipinhao?.tags) ? p.shipinhao.tags : (Array.isArray(data.tags) ? data.tags : []),
          },
        }
        setCoverPlatforms(nextMap)
        if (data.coverPrompt) setCoverPromptText(String(data.coverPrompt))
        if (data.modelUsed) setCoverModelUsed(String(data.modelUsed))
        syncCoverTitleFromPlatform(coverPlatform, nextMap)
        return
      }
      // 后端尚未重启时，本地即时提炼三平台标题与话题标签
      const firstLine = scriptText.split(/[。！？!?\n]/).map(s => s.trim()).filter(s => s.length >= 6)[0] || ''
      const base = (rawTopic || firstLine || `${selectedCompany?.name || '老板'}必看实操干货`).slice(0, 22)
      const full = `${rawTopic} ${scriptText} ${selectedCompany?.name || ''}`
      const tags: string[] = []
      const rules: Array<[RegExp, string]> = [
        [/小程序|软件|开发|系统/, '#小程序开发'],
        [/AI|人工智能|智能体/, '#AI实战'],
        [/实体店|门店|老板|烘焙|餐饮|会员/, '#实体店经营'],
        [/短视频|抖音|视频号|小红书|流量/, '#短视频获客'],
        [/私域|复购|留存|微信/, '#私域变现'],
        [/避坑|踩坑|算账|成本/, '#商业思维'],
      ]
      for (const [re, tag] of rules) {
        if (re.test(full) && !tags.includes(tag)) tags.push(tag)
        if (tags.length >= 4) break
      }
      for (const fb of ['#老板思维', '#干货分享', '#实体店引流']) {
        if (tags.length >= 3) break
        if (!tags.includes(fb)) tags.push(fb)
      }
      const fallbackMap: Record<'douyin' | 'xiaohongshu' | 'shipinhao', { title: string; body: string; tags: string[] }> = {
        douyin: { title: base, body: scriptText || base, tags },
        xiaohongshu: { title: `${base}｜拆解看懂不踩坑`, body: scriptText || base, tags },
        shipinhao: { title: `${base}，老板必看`, body: scriptText || base, tags },
      }
      setCoverPlatforms(fallbackMap)
      syncCoverTitleFromPlatform(coverPlatform, fallbackMap)
    } finally {
      setCoverGeneratingTitle(false)
    }
  }

  const resolveCurrentCoverAvatarUrl = () => {
    if (directorOverride?.fusedAvatarUrl) return directorOverride.fusedAvatarUrl
    const avatars = catalog?.avatars || []
    const targetId = directorOverride?.avatarId || run?.directorPlan?.avatarId || run?.companySnapshot?.avatarId || ''
    const matched = targetId ? avatars.find(a => a.id === targetId && a.coverUrl) : null
    if (matched?.coverUrl) return matched.coverUrl
    const firstWithCover = avatars.find(a => a.coverUrl)
    return firstWithCover?.coverUrl || ''
  }

  const handleGenerateAiCoverImage = async () => {
    const headline = (coverTitleText.split(/\n/)[0] || voiceoverTitle || run?.topicResult?.title || topicInput || '').replace(/#\S+/g, '').trim()
    if (!headline) {
      setCoverError('请先填写或生成标题，再由 AI 生成封面')
      return
    }
    setCoverAiBgGenerating(true)
    setCoverError('')
    try {
      const activeStyle = coverStyles.find(s => s.id === selectedCoverStyleId) || coverStyles[0]
      const avatarRefUrl = resolveCurrentCoverAvatarUrl()
      const styleRefUrl = activeStyle?.url || ''
      const res = await fetch('/digital-human-studio/cover/generate-image', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          space: selectedCompany?.id || run?.spaceId || '',
          title: headline,
          coverPrompt: coverPromptText,
          styleName: activeStyle?.name || '',
          styleDesc: activeStyle?.note || '',
          styleReferenceImage: styleRefUrl,
          avatarImage: avatarRefUrl,
          includeTitle: true,
          aspectRatio: '3:4',
        }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok || !data?.success || !data?.url) {
        setCoverError(data?.error || 'AI 生成封面失败，请先在「设置 → 快速构建 AI 节点模型分配」配置封面图片生成模型')
        return
      }
      const genUrl = String(data.url)
      setCoverCustomBgUrl(genUrl)
      const nextCover = {
        url: genUrl,
        path: '',
        fileName: `ai_cover_${Date.now()}.png`,
        title: headline,
        styleName: activeStyle?.name || 'AI 参考风格封面',
        createdAt: Date.now(),
      }
      setCoverResult(nextCover)
      setCoverHistory(prev => [{ id: `cv-${Date.now()}`, ...nextCover }, ...prev.slice(0, 11)])
      const refDesc = [data.usedStyleRef ? '选中风格图' : '', data.usedAvatarRef ? '当前数字人形象' : ''].filter(Boolean).join(' + ')
      setNotice(`已由 ${data.modelUsed || '图片模型'}${refDesc ? `（参考 ${refDesc}）` : ''} 生成封面，点击下方「生成封面并入库」即可入库`)
    } catch (e: any) {
      setCoverError(e?.message || 'AI 生成封面失败')
    } finally {
      setCoverAiBgGenerating(false)
    }
  }

  const handleSaveCoverToWorks = async (overrideCoverUrl?: string) => {
    const headline = (coverTitleText.split(/\n/)[0] || voiceoverTitle || run?.topicResult?.title || topicInput || '').replace(/#\S+/g, '').trim()
    const coverUrl = overrideCoverUrl || coverResult?.url || coverCustomBgUrl || ''
    if (!headline && !coverUrl) {
      setCoverError('请先生成标题文案或封面再入库')
      return false
    }
    setCoverSavingToWorks(true)
    setCoverError('')
    try {
      const lines = coverTitleText.split(/\n/).map(s => s.trim()).filter(Boolean)
      const activeTags = Array.from(new Set((coverTitleText.match(/#[^\s#]+/g) || []).map(t => t.trim())))
      const fallbackBody = voiceoverScript.trim()
        || run?.customCopy?.body?.trim()
        || (run?.scriptResult?.segments?.length ? run.scriptResult.segments.map(s => s.text).join('\n') : '')
        || copyPreview?.body?.trim()
        || ''
      const mergedPlatforms = {
        douyin: {
          title: coverPlatform === 'douyin' ? (headline || coverPlatforms.douyin.title) : (coverPlatforms.douyin.title || headline),
          body: coverPlatforms.douyin.body || fallbackBody,
          tags: coverPlatform === 'douyin' && activeTags.length ? activeTags : coverPlatforms.douyin.tags,
        },
        xiaohongshu: {
          title: coverPlatform === 'xiaohongshu' ? (headline || coverPlatforms.xiaohongshu.title) : (coverPlatforms.xiaohongshu.title || headline),
          body: coverPlatforms.xiaohongshu.body || fallbackBody,
          tags: coverPlatform === 'xiaohongshu' && activeTags.length ? activeTags : coverPlatforms.xiaohongshu.tags,
        },
        shipinhao: {
          title: coverPlatform === 'shipinhao' ? (headline || coverPlatforms.shipinhao.title) : (coverPlatforms.shipinhao.title || headline),
          body: coverPlatforms.shipinhao.body || fallbackBody,
          tags: coverPlatform === 'shipinhao' && activeTags.length ? activeTags : coverPlatforms.shipinhao.tags,
        },
      }
      const res = await fetch('/digital-human-studio/cover/save-to-works', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          space: selectedCompany?.id || run?.spaceId || '',
          workId: run?.importedWorkId || coverSavedWorkId || '',
          title: headline || lines[0] || '',
          body: mergedPlatforms[coverPlatform]?.body || fallbackBody,
          tags: activeTags,
          coverUrl,
          platforms: mergedPlatforms,
        }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok || !data?.success) {
        setCoverError(data?.error || '写入作品库失败，请重启后端后重试')
        return false
      }
      if (data.workId) setCoverSavedWorkId(String(data.workId))
      setNotice(data.updated ? '已同步更新三平台标题文案与封面到作品库' : '已将三平台标题文案与封面写入作品库')
      return true
    } catch (e: any) {
      setCoverError(e?.message || '写入作品库失败')
      return false
    } finally {
      setCoverSavingToWorks(false)
    }
  }

  const handleGenerateCover = async () => {
    const activeStyle = coverStyles.find(s => s.id === selectedCoverStyleId) || coverStyles[0]
    const lines = coverTitleText.split(/\n/).map(s => s.trim()).filter(Boolean)
    const headline = (lines[0] || voiceoverTitle || run?.topicResult?.title || topicInput || '爆款口播封面').replace(/#\S+/g, '').trim()
    const tagLine = lines.slice(1).join(' ').trim()
    if (!headline) {
      setCoverError('请先填写标题与话题')
      return
    }
    setCoverGenerating(true)
    setCoverError('')
    try {
      const avatarRefUrl = resolveCurrentCoverAvatarUrl()
      const styleRefUrl = activeStyle?.url || ''
      // 选中了带参考图的封面风格卡时，直接调用生图模型：以风格图 + 当前数字人形象为参考图，替换成我们的标题和人物
      if (coverMode === 'style' && styleRefUrl) {
        const res = await fetch('/digital-human-studio/cover/generate-image', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            space: selectedCompany?.id || run?.spaceId || '',
            title: headline,
            coverPrompt: coverPromptText,
            styleName: activeStyle?.name || '',
            styleDesc: activeStyle?.note || '',
            styleReferenceImage: styleRefUrl,
            avatarImage: avatarRefUrl,
            includeTitle: true,
            aspectRatio: '3:4',
          }),
        })
        const data = await res.json().catch(() => null)
        if (!res.ok || !data?.success || !data?.url) {
          throw new Error(data?.error || 'AI 参考风格生成封面失败，请检查生图模型配置')
        }
        const genUrl = String(data.url)
        const nextCover = {
          url: genUrl,
          path: '',
          fileName: `ai_cover_${Date.now()}.png`,
          title: headline,
          styleName: activeStyle?.name || 'AI 风格封面',
          createdAt: Date.now(),
        }
        setCoverResult(nextCover)
        setCoverHistory(prev => [{ id: `cv-${Date.now()}`, ...nextCover }, ...prev.slice(0, 11)])
        await handleSaveCoverToWorks(genUrl)
        return
      }

      const canvas = document.createElement('canvas')
      canvas.width = 1080
      canvas.height = 1440
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('浏览器不支持画布渲染')

      const cv = activeStyle?.cover || {
        badge: '干货分享',
        layout: 'bottom_bold',
        titleColor: '#FFFFFF',
        accentColor: '#FACC15',
        strokeColor: '#18181B',
        bgGradient: ['#475569', '#0F172A'] as [string, string],
        badgeBg: '#FACC15',
        badgeColor: '#18181B',
        subtitleColor: '#FDE68A',
      }

      const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height)
      grad.addColorStop(0, cv.bgGradient[0] || '#475569')
      grad.addColorStop(1, cv.bgGradient[1] || '#0F172A')
      ctx.fillStyle = grad
      ctx.fillRect(0, 0, canvas.width, canvas.height)

      const bgSrc = (coverMode === 'custom' && coverCustomBgUrl) ? coverCustomBgUrl : (activeStyle?.url || coverCustomBgUrl || '')
      if (bgSrc) {
        await new Promise<void>(resolveImg => {
          const img = new Image()
          img.crossOrigin = 'anonymous'
          img.onload = () => {
            const scale = Math.max(canvas.width / img.width, canvas.height / img.height)
            const dw = img.width * scale
            const dh = img.height * scale
            ctx.drawImage(img, (canvas.width - dw) / 2, (canvas.height - dh) / 2, dw, dh)
            resolveImg()
          }
          img.onerror = () => resolveImg()
          img.src = bgSrc
        })
      }

      const scrim = ctx.createLinearGradient(0, 0, 0, canvas.height)
      scrim.addColorStop(0, 'rgba(0,0,0,0.28)')
      scrim.addColorStop(0.42, 'rgba(0,0,0,0.08)')
      scrim.addColorStop(1, 'rgba(0,0,0,0.78)')
      ctx.fillStyle = scrim
      ctx.fillRect(0, 0, canvas.width, canvas.height)

      // Top-left badge
      const badgeText = cv.badge || '精选干货'
      ctx.font = 'bold 38px "PingFang SC", "Microsoft YaHei", sans-serif'
      const bw = ctx.measureText(badgeText).width + 52
      const bh = 68
      ctx.fillStyle = cv.badgeBg || '#FACC15'
      ctx.beginPath()
      ctx.roundRect(68, 76, bw, bh, 18)
      ctx.fill()
      ctx.fillStyle = cv.badgeColor || '#18181B'
      ctx.textBaseline = 'middle'
      ctx.fillText(badgeText, 94, 76 + bh / 2 + 2)

      // Wrap headline cleanly into up to 3 lines
      ctx.font = '900 94px "PingFang SC", "Microsoft YaHei", sans-serif'
      const maxLineW = canvas.width - 136
      const wrapped: string[] = []
      let curr = ''
      for (const ch of Array.from(headline)) {
        const test = curr + ch
        if (ctx.measureText(test).width > maxLineW && curr) {
          wrapped.push(curr)
          curr = ch
          if (wrapped.length >= 2) break
        } else {
          curr = test
        }
      }
      if (curr) wrapped.push(curr)
      const displayLines = wrapped.slice(0, 3)
      const lineH = 122
      const isTopLayout = cv.layout === 'top_yellow' || cv.layout === 'center_banner'
      const startY = isTopLayout ? 270 : (canvas.height - 150 - displayLines.length * lineH)

      ctx.textBaseline = 'top'
      ctx.lineJoin = 'round'
      ctx.lineWidth = 18
      ctx.strokeStyle = cv.strokeColor || '#18181B'
      displayLines.forEach((ln, i) => {
        const y = startY + i * lineH
        ctx.strokeText(ln, 68, y)
        ctx.fillStyle = i === 0 ? (cv.titleColor || '#FFFFFF') : (cv.accentColor || '#FACC15')
        ctx.fillText(ln, 68, y)
      })

      if (tagLine) {
        ctx.font = '600 36px "PingFang SC", "Microsoft YaHei", sans-serif'
        ctx.fillStyle = cv.subtitleColor || '#FDE68A'
        ctx.fillText(tagLine.slice(0, 34), 68, canvas.height - 108)
      }

      const dataUrl = canvas.toDataURL('image/png')
      const saveRes = await fetch('/digital-human-studio/cover/save', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          space: selectedCompany?.id || run?.spaceId || '',
          dataUrl,
          title: headline,
          styleName: activeStyle?.name || '自定义封面',
          runId: run?.id || '',
        }),
      }).catch(() => null)
      const saveData = saveRes && saveRes.ok ? await saveRes.json().catch(() => null) : null
      const nextCover = {
        url: String(saveData?.success && saveData?.url ? saveData.url : dataUrl),
        path: String(saveData?.path || ''),
        fileName: String(saveData?.fileName || `cover_${Date.now()}.png`),
        title: headline,
        styleName: activeStyle?.name || '自定义封面',
        createdAt: Date.now(),
      }
      setCoverResult(nextCover)
      setCoverHistory(prev => [{ id: `cv-${Date.now()}`, ...nextCover }, ...prev.slice(0, 11)])
      void handleSaveCoverToWorks(nextCover.url)
    } catch (e: any) {
      setCoverError(e?.message || '生成封面失败')
    } finally {
      setCoverGenerating(false)
    }
  }

  const launchVideoWithVoiceover = (skipVoiceover = false, sourceRun?: QuickBuildRun | null) => {
    const sr = sourceRun || run
    const fallbackBody = sr?.customCopy?.body?.trim()
      || (sr?.scriptResult?.segments?.length ? sr.scriptResult.segments.map(s => s.text).join('\n\n') : '')
    const title = voiceoverTitle.trim() || copyPreview?.title || sr?.customCopy?.title || sr?.topicResult?.title || sr?.topicInput || topicInput.trim() || '口播视频'
    const body = voiceoverScript.trim() || copyPreview?.body || fallbackBody || ''
    const srcMeta = voiceoverSourceMeta || copyPreview
    const effectiveVo = voiceoverResult || sr?.preSynthesizedVoiceover
    void startTemplateRun({
      title,
      angle: srcMeta?.mode === 'imitate' ? '爆款结构仿写' : `原创 · ${srcMeta?.styleLabel || '口播文案'}`,
      hotSource: srcMeta?.sourceVideo?.isCloneRef
        ? `爆款复刻 · ${srcMeta?.sourceVideo?.title?.slice(0, 20) || '对标视频'}`
        : srcMeta?.sourceVideo?.title
          ? `抖音热点宝 · ${srcMeta.sourceVideo.title.slice(0, 20)}`
          : '配音合成直出',
      hook: body.split(/[。！？!?\n]/)[0] || title,
      keyPoints: ['爆款钩子开场', '核心痛点与拆解', '口播实操收尾'],
      ...(body ? {
        customCopy: {
          title,
          body,
          mode: srcMeta?.mode || sr?.customCopy?.mode,
          styleLabel: srcMeta?.styleLabel || sr?.customCopy?.styleLabel,
        },
      } : {}),
      ...(!skipVoiceover && effectiveVo ? {
        voiceover: {
          path: effectiveVo.path,
          audioUrl: effectiveVo.audioUrl,
          localUrl: effectiveVo.localUrl,
          durationSec: effectiveVo.durationSec,
          voiceId: effectiveVo.voiceId,
          voiceName: effectiveVo.voiceName,
          speed: effectiveVo.speed,
          instruction: effectiveVo.instruction,
        },
      } : {}),
    })
  }

  const lastHydratedRunIdRef = useRef<string>('')

  const hydrateWizardFromRun = useCallback((sourceRun?: QuickBuildRun | null, force = false) => {
    const sr = sourceRun || run
    if (!sr) return
    const isNewRun = lastHydratedRunIdRef.current !== sr.id
    const fullBody = sr.customCopy?.body?.trim()
      || (sr.scriptResult?.segments?.length ? sr.scriptResult.segments.map(s => s.text).join('\n\n') : '')
      || sr.copyResult?.douyin?.body?.trim()
      || ''
    const fullTitle = sr.customCopy?.title?.trim()
      || sr.topicResult?.title?.trim()
      || sr.copyResult?.douyin?.title?.trim()
      || sr.topicInput?.trim()
      || ''

    // Step 3: 主题输入
    const topicSeed = sr.topicInput?.trim() || fullTitle
    if (topicSeed && (force || !topicInput.trim())) {
      setTopicInput(topicSeed)
    }

    // Step 4: 选题 & 口播文案预览
    if (fullBody && (force || !copyPreview || (isNewRun && copyPreview.id.startsWith('restored-')))) {
      setCopyPreview({
        id: `restored-${sr.id}`,
        mode: sr.customCopy?.mode === 'imitate' ? 'imitate' : 'original',
        styleLabel: sr.customCopy?.styleLabel || sr.topicResult?.hotSource || '已保存口播文案',
        persona: sr.companyName || '',
        title: fullTitle || '口播文案',
        body: fullBody,
        sourceVideo: null,
        sourceRank: 1,
        createdAt: sr.createdAt || Date.now(),
      })
      setTopicSubStep(4)
    }
    if ((sr.topicResult || fullTitle) && (force || !researchData)) {
      const ev = sr.topicResult?.researchEvidence
      const restoredCands = (sr.topicResult?.candidates && sr.topicResult.candidates.length > 0)
        ? sr.topicResult.candidates
        : (fullTitle ? [{
            id: sr.topicResult?.selectedCandidateId || `restored-cand-${sr.id}`,
            title: fullTitle,
            angle: sr.topicResult?.angle || '',
            hotSource: sr.topicResult?.hotSource || '已保存选题',
            hook: sr.topicResult?.hook || (fullBody ? fullBody.split(/[。！？!?\n]/)[0] : ''),
            keyPoints: sr.topicResult?.keyPoints || [],
            recommended: true,
          }] : [])
      const restoredKws = ev?.searchKeywords?.length
        ? ev.searchKeywords
        : (sr.hotTopicsUsed?.length ? sr.hotTopicsUsed : (fullTitle ? [fullTitle.slice(0, 12)] : []))
      setResearchData({
        companySummary: sr.companySnapshot ? {
          companyName: sr.companySnapshot.name || sr.companyName,
          hasBrief: sr.companySnapshot.briefFilled,
          avatarCount: sr.companySnapshot.avatarCount,
          voiceCount: sr.companySnapshot.voiceCount,
        } : undefined,
        seedKeywords: restoredKws,
        hotKeywords: restoredKws,
        viralVideos: ev?.viralVideos || [],
        webHits: ev?.webHits || [],
        sourcesUsed: ev?.sourcesUsed || [],
        candidates: restoredCands,
      })
      if (restoredKws.length > 0) {
        setSelectedHotKeywords(prev => (prev.length ? prev : restoredKws.slice(0, 6)))
        setKwConfirmed(true)
      }
      if (ev?.viralVideos?.length || restoredCands.length) {
        setSearchExecuted(true)
      }
      if (restoredCands.length > 0) {
        setPickedTopicId(sr.topicResult?.selectedCandidateId || restoredCands[0].id)
      }
      if (fullTitle && !customFinalTitle.trim()) {
        setCustomFinalTitle(fullTitle)
      }
    }

    // Step 5: 配音合成文案与已合成音频
    if (fullTitle && (force || !voiceoverTitle.trim())) setVoiceoverTitle(fullTitle)
    if (fullBody && (force || !voiceoverScript.trim())) setVoiceoverScript(fullBody)
    if (sr.preSynthesizedVoiceover && (force || !voiceoverResult)) {
      const vo = sr.preSynthesizedVoiceover
      setVoiceoverResult({
        path: vo.path || '',
        audioUrl: vo.audioUrl || '',
        localUrl: vo.localUrl || '',
        durationSec: vo.durationSec || 0,
        voiceId: vo.voiceId || '',
        voiceName: vo.voiceName || '',
        speed: vo.speed || 1,
        instruction: vo.instruction || '',
      })
      if (vo.localUrl || vo.audioUrl || vo.path) {
        setVoiceoverMode('result')
      } else if (fullBody) {
        setVoiceoverMode('script')
      }
    } else if (fullBody && !voiceoverResult) {
      setVoiceoverMode('script')
    }

    lastHydratedRunIdRef.current = sr.id
  }, [run, topicInput, copyPreview, researchData, customFinalTitle, voiceoverTitle, voiceoverScript, voiceoverResult])

  // Auto-hydrate upstream wizard steps (3/4/5) whenever a run is loaded or resumed
  useEffect(() => {
    if (run) {
      hydrateWizardFromRun(run)
    }
  }, [run?.id])

  const returnToStep5FromRun = (sourceRun?: QuickBuildRun | null) => {
    const sr = sourceRun || run
    if (sr) hydrateWizardFromRun(sr)
    setWizardStep(5)
    void loadVoiceoverAssets()
  }

  const startTemplateRun = async (confirmedTopic?: {
    title: string
    angle: string
    hotSource: string
    hook: string
    keyPoints: string[]
    selectedCandidateId?: string
    candidates?: any[]
    researchEvidence?: any
    customCopy?: { title: string; body: string; mode?: string; styleLabel?: string }
    voiceover?: {
      path?: string
      audioUrl?: string
      localUrl?: string
      durationSec?: number
      voiceId?: string
      voiceName?: string
      speed?: number
      instruction?: string
    }
  }) => {
    if (!selectedCompany) return
    setBusy(true)
    setError('')
    setNotice('')
    setRevOpenStep(null)
    setRevPlan(null)
    try {
      const productionPlan = buildProductionPlan()
      const res = await fetch('/digital-human-studio/quick-build/start', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          ...(draftRunId ? { draftRunId } : {}),
          spaceId: selectedCompany.id,
          topic: (confirmedTopic?.title || topicInput).trim(),
          reviewMode,
          productionPlan,
          ...(confirmedTopic ? { selectedTopic: confirmedTopic, selectedKeywords: selectedHotKeywords } : {}),
          ...(confirmedTopic?.customCopy ? { customCopy: confirmedTopic.customCopy } : {}),
          ...(confirmedTopic?.voiceover ? { voiceover: confirmedTopic.voiceover } : {}),
        }),
      })
      const data = await res.json()
      if (!res.ok || !data?.success) throw new Error(data?.error || '启动失败')
      setCopyPreview(null)
      setRun(data.run)
      if (data.run?.id) setDraftRunId(data.run.id)
      setResumableRun(null)
      setWizardStep(6)
      onSelectSpace?.(selectedCompany.id)
      onTaskUpdated?.()
    } catch (e: any) {
      setError(e?.message || '启动流水线失败')
    } finally {
      setBusy(false)
    }
  }

  const handleConfirmStep = async (stepIndex: number, opts?: { skipStep4Review?: boolean; overrideDirector?: any }) => {
    if (!run) return
    if (stepIndex === 3) stopStep3VoicePreview()
    setBusy(true)
    setError('')
    setRevOpenStep(null)
    setRevPlan(null)
    const effectiveOverride = opts?.overrideDirector || directorOverride
    try {
      const res = await fetch('/digital-human-studio/quick-build/confirm', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          runId: run.id,
          stepIndex,
          ...(stepIndex === 2 && selectedTopicId ? { selectedCandidateId: selectedTopicId } : {}),
          ...((stepIndex === 3 || stepIndex === 4) && effectiveOverride ? { directorOverride: effectiveOverride } : {}),
          ...(stepIndex === 3 && opts?.skipStep4Review ? { skipStep4Review: true } : {}),
          ...(stepIndex === 4 ? { segments: liveScriptStats.segs } : {}),
        }),
      })
      const data = await res.json()
      if (!res.ok || !data?.success) throw new Error(data?.error || '确认失败')
      setRun(data.run)
    } catch (e: any) {
      setError(e?.message || '确认步骤失败')
    } finally {
      setBusy(false)
    }
  }

  const handleToggleRunMode = async (nextReview: boolean) => {
    setReviewMode(nextReview)
    if (!run) return
    try {
      const res = await fetch('/digital-human-studio/quick-build/mode', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ runId: run.id, reviewMode: nextReview }),
      })
      const data = await res.json()
      if (data?.success && data.run) setRun(data.run)
    } catch { /* ignore */ }
  }

  const handleAskRevisePlan = async (fromStep: number) => {
    if (!run || !revFeedback.trim()) return
    setRevBusy(true)
    setError('')
    try {
      const res = await fetch('/digital-human-studio/quick-build/revise-plan', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ runId: run.id, fromStep, feedback: revFeedback.trim() }),
      })
      const data = await res.json()
      if (!res.ok || !data?.success) throw new Error(data?.error || '生成修改方案失败')
      setRevPlan(data.plan)
    } catch (e: any) {
      setError(e?.message || '生成修改方案失败')
    } finally {
      setRevBusy(false)
    }
  }

  const handleConfirmRevision = async () => {
    if (!run || !revPlan) return
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/digital-human-studio/quick-build/confirm-revision', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ runId: run.id, plan: revPlan }),
      })
      const data = await res.json()
      if (!res.ok || !data?.success) throw new Error(data?.error || '执行修改失败')
      setRun(data.run)
      setRevOpenStep(null)
      setRevFeedback('')
      setRevPlan(null)
    } catch (e: any) {
      setError(e?.message || '执行修改失败')
    } finally {
      setBusy(false)
    }
  }

  const handleRetryStep = async (stepIndex: number, fallbackRoute?: 'animation') => {
    if (!run) return
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/digital-human-studio/quick-build/retry', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ runId: run.id, stepIndex, ...(fallbackRoute ? { fallbackRoute } : {}) }),
      })
      const data = await res.json()
      if (!res.ok || !data?.success) throw new Error(data?.error || '重试失败')
      setRun(data.run)
    } catch (e: any) {
      setError(e?.message || '重试失败')
    } finally {
      setBusy(false)
    }
  }

  const handleCancelRun = async () => {
    if (!run) return
    try {
      const res = await fetch('/digital-human-studio/quick-build/cancel', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ runId: run.id }),
      })
      const data = await res.json()
      if (data?.success && data.run) setRun(data.run)
    } catch { /* ignore */ }
  }

  const handleImportWork = async (versionOverride?: string) => {
    if (!run) return
    setBusy(true)
    setError('')
    try {
      const ver = versionOverride || selectedVersion || run.activeVersion || 'v1'
      const res = await fetch('/digital-human-studio/quick-build/import', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ runId: run.id, version: ver }),
      })
      const data = await res.json()
      if (!res.ok || !data?.success) throw new Error(data?.error || '入库失败')
      setRun(data.run)
      setNotice(`已正式入库到「${run.companyName}」成片库（${ver}）`)
    } catch (e: any) {
      setError(e?.message || '成片入库失败')
    } finally {
      setBusy(false)
    }
  }

  const handleOpenLocalFile = async (filePath?: string) => {
    if (!filePath) return
    try {
      await fetch('/digital-human-studio/quick-build/open-file', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ path: filePath }),
      })
    } catch { /* ignore */ }
  }

  // 切换任务时立即清空上一条视频缓存的字幕与标题状态，防止跨任务串台
  useEffect(() => {
    postEditPlanReqSeqRef.current += 1
    setPostEditPlan(null)
    setPostEditTopTitle('')
    setPostEditBottomTitle('')
    setPostEditError('')
  }, [run?.id])

  useEffect(() => {
    if (wizardStep !== 7) return
    let cancelled = false
    ;(async () => {
      try {
        const params = new URLSearchParams({ page: '1', pageSize: '60', sort: 'featured' })
        if (activeSpaceId) params.set('space', activeSpaceId)
        const res = await fetch(`/digital-human-studio/edit-templates?${params.toString()}`, { credentials: 'same-origin' })
        const data = await res.json().catch(() => null)
        if (cancelled || !res.ok || !data?.success || !Array.isArray(data.items) || data.items.length === 0) return
        const mapped: PostEditStylePreset[] = data.items.map((item: any, idx: number) => ({
          id: String(item.id || `tpl_${idx}`),
          no: String(item.displayNo || String(idx + 1).padStart(2, '0')),
          name: String(item.name || item.id),
          tier: item.tier === '简易' ? '简易' : '精致',
          theme: (item.engineTheme === 'collage_vlog' || item.engineTheme === 'trendy_bilingual_red' || item.engineTheme === 'trendy_red' || item.engineTheme === 'trendy_gold' || item.engineTheme === 'trendy_cyan' || item.engineTheme === 'serif_behind')
            ? item.engineTheme
            : 'collage_vlog',
          bgmDefault: item.bgmDefault !== false,
          removeSilenceDefault: item.removeSilenceDefault !== false,
          posterBig: String(item.posterBig || item.name || ''),
          posterSub: String(item.posterSub || item.subtitle || ''),
          bgGradient: String(item.bgGradient || 'linear-gradient(155deg,#1f232c 0%,#0f1116 100%)'),
          accentColor: String(item.accent || '#F59E0B'),
          desc: String(item.description || item.subtitle || ''),
        }))
        setEditStyles(mapped)
        setEditStylesTotal(Number(data.total || mapped.length))
      } catch { /* fallback to POST_EDIT_STYLES */ }
    })()
    return () => { cancelled = true }
  }, [wizardStep, activeSpaceId])

  const loadPostEditPlan = async (targetRun: QuickBuildRun, styleId?: string): Promise<PostEditPlan | null> => {
    const picked = editStyles.find(s => s.id === (styleId || postEditStyleId)) || editStyles[0] || POST_EDIT_STYLES[0]
    const sourceVer = targetRun.versions.find(v => v.route !== 'post_edit') || targetRun.versions[0]
    if (!postEditPlan || postEditPlan.runId !== targetRun.id || postEditPlan.sourceVideoPath !== sourceVer?.filePath) {
      setPostEditPlan(null)
      setPostEditTopTitle('')
      setPostEditBottomTitle('')
    }
    const reqSeq = ++postEditPlanReqSeqRef.current
    setPostEditPlanning(true)
    setPostEditError('')
    try {
      const res = await fetch('/digital-human-studio/quick-build/edit/plan', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ runId: targetRun.id, templateId: picked.id }),
      })
      const data = await res.json()
      if (!res.ok || !data?.success || !data?.plan) {
        throw new Error(data?.error || '生成剪辑时间线失败')
      }
      const loadedPlan: PostEditPlan = { ...data.plan, runId: data.plan.runId || targetRun.id }
      if (reqSeq !== postEditPlanReqSeqRef.current) return null
      setPostEditPlan(loadedPlan)
      setPostEditTopTitle(String(loadedPlan.topTitle || ''))
      setPostEditBottomTitle(String(loadedPlan.bottomTitle || ''))
      return loadedPlan
    } catch (e: any) {
      if (reqSeq === postEditPlanReqSeqRef.current) {
        setPostEditError(e?.message || '加载剪辑字幕时间线失败')
      }
      return null
    } finally {
      if (reqSeq === postEditPlanReqSeqRef.current) {
        setPostEditPlanning(false)
      }
    }
  }

  const enterPostEditStep = (targetRun?: QuickBuildRun | null, forceWall = false) => {
    const r = targetRun || run
    if (!r || !r.versions?.length) return
    setPostEditError('')
    setWizardStep(7)
    const editedVer = [...r.versions].reverse().find(v => v.route === 'post_edit')
    if (!forceWall && r.postEdit?.status === 'rendering' && r.postEdit?.taskId) {
      setPostEditTaskId(r.postEdit.taskId)
      setPostEditProgress(Number(r.postEdit.progress || 8))
      setPostEditStageText(r.postEdit.stageText || '正在编排分镜结构与转场节奏...')
      setPostEditRendering(true)
      setPostEditViewMode('progress')
    } else if (!forceWall && editedVer) {
      setSelectedVersion(editedVer.version)
      setPostEditCompareMode('edited')
      setPostEditViewMode('result')
    } else {
      setPostEditViewMode('wall')
    }
    const sourceVer = r.versions.find(v => v.route !== 'post_edit') || r.versions[0]
    if (!postEditPlan || postEditPlan.runId !== r.id || postEditPlan.sourceVideoPath !== sourceVer?.filePath) {
      void loadPostEditPlan(r)
    }
  }

  const startPostEditRender = async () => {
    if (!run) return
    const picked = editStyles.find(s => s.id === postEditStyleId)
    if (!picked) {
      setPostEditError('请先选择一款剪辑风格')
      return
    }
    setPostEditError('')
    setPostEditRendering(true)
    setPostEditProgress(0)
    setPostEditStageText('正在准备风格剪辑资源...')
    setPostEditViewMode('progress')
    try {
      const sourceVer = run.versions.find(v => v.route !== 'post_edit') || run.versions[0]
      const planValid = Boolean(
        postEditPlan
        && postEditPlan.runId === run.id
        && postEditPlan.sourceVideoPath === sourceVer?.filePath
        && Array.isArray(postEditPlan.subtitleItems)
        && postEditPlan.subtitleItems.length > 0,
      )
      let activePlan: PostEditPlan | null = planValid ? postEditPlan : null
      if (!activePlan) {
        setPostEditStageText('正在提取本条视频的语音字幕时间轴...')
        activePlan = await loadPostEditPlan(run, picked.id)
      }
      if (!activePlan) {
        throw new Error('提取本条视频的字幕时间轴失败，请重试')
      }
      const effectiveTopTitle = planValid
        ? (postEditTopTitle.trim() || activePlan.topTitle || run.customCopy?.title || run.topicResult?.title || '')
        : (activePlan.topTitle || run.customCopy?.title || run.topicResult?.title || '')
      const effectiveBottomTitle = planValid
        ? (postEditBottomTitle.trim() || activePlan.bottomTitle || '')
        : (activePlan.bottomTitle || '')
      const res = await fetch('/digital-human-studio/quick-build/edit/render', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          runId: run.id,
          planRunId: activePlan.runId || run.id,
          templateId: picked.id,
          topTitle: effectiveTopTitle,
          bottomTitle: effectiveBottomTitle,
          subtitleItems: activePlan.subtitleItems || [],
          bgmEnabled: postEditBgm,
          removeSilence: postEditRemoveSilence,
          exportJianyingDraft: postEditExportDraft,
        }),
      })
      const data = await res.json()
      if (!res.ok || !data?.success || !data?.taskId) {
        throw new Error(data?.error || '提交剪辑任务失败')
      }
      if (data.run) setRun(data.run)
      setPostEditTaskId(String(data.taskId))
      setPostEditProgress(6)
      setPostEditStageText('正在编排分镜结构与转场节奏...')
    } catch (e: any) {
      setPostEditRendering(false)
      setPostEditViewMode('wall')
      setPostEditError(e?.message || '启动剪辑失败')
    }
  }

  const cancelPostEditRender = async () => {
    if (run && postEditTaskId) {
      try {
        await fetch('/digital-human-studio/quick-build/edit/cancel', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ runId: run.id, taskId: postEditTaskId }),
        })
      } catch { /* ignore */ }
    }
    setPostEditRendering(false)
    setPostEditTaskId('')
    setPostEditViewMode('wall')
  }

  useEffect(() => {
    if (!postEditRendering || !postEditTaskId || !run?.id) return
    let cancelled = false
    const poll = async () => {
      try {
        const res = await fetch(
          `/digital-human-studio/quick-build/edit/status?runId=${encodeURIComponent(run.id)}&taskId=${encodeURIComponent(postEditTaskId)}`,
          { cache: 'no-store' },
        )
        const data = await res.json()
        if (cancelled) return
        if (!res.ok || !data?.success) return
        if (data.run) setRun(data.run)
        const pct = Math.max(0, Math.min(100, Number(data.progress ?? 0)))
        setPostEditProgress(prev => (data.status === 'done' ? 100 : Math.max(prev, pct)))
        if (data.stageText) {
          setPostEditStageText(String(data.stageText))
        } else if (pct < 20) {
          setPostEditStageText('正在准备风格剪辑资源...')
        } else if (pct < 55) {
          setPostEditStageText('正在编排分镜结构与转场节奏...')
        } else if (pct < 85) {
          setPostEditStageText('正在合成花字字幕与音效配乐...')
        } else {
          setPostEditStageText('正在封装高清成片与剪映草稿...')
        }
        if (data.status === 'done') {
          setPostEditRendering(false)
          setPostEditTaskId('')
          setPostEditProgress(100)
          if (data.outputVersion) setSelectedVersion(String(data.outputVersion))
          setPostEditCompareMode('edited')
          setPostEditViewMode('result')
          setNotice('剪辑模板成片已生成，可对比原片或直接入库')
        } else if (data.status === 'failed' || data.status === 'error' || data.status === 'cancelled' || data.status === 'idle') {
          setPostEditRendering(false)
          setPostEditTaskId('')
          setPostEditViewMode('wall')
          setPostEditError(data.error || data.stageText || (data.status === 'cancelled' ? '已取消剪辑' : '剪辑渲染失败'))
        }
      } catch { /* retry next tick */ }
    }
    void poll()
    const timer = window.setInterval(poll, 1500)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [postEditRendering, postEditTaskId, run?.id])

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setNotice(`已复制${label}`)
    } catch {
      setNotice('复制失败，请手动选中复制')
    }
  }

  // Build 3-tab prompts & summary chips for Chat mode (Step 4B), accurately reflecting Step 3 choices
  const chatPromptBundle = useMemo(() => {
    const cName = selectedCompany?.name || '当前公司'
    const cId = selectedCompany?.id || ''
    const dhStatus = selectedCompany?.hasDigitalHuman
      ? `已配数字人「${selectedCompany.avatarName}」（avatarId: ${selectedCompany.avatarId || '默认'}${selectedCompany.voiceName ? `，音色：${selectedCompany.voiceName}` : ''}）`
      : '无数字人形象（自动走非数字人路线）'
    const topicStr = topicInput.trim() || '（留空：请先读取公司档案与近期热点，提出 3 个高转化选题方向让我选）'
    const pickedCustom = (catalog?.customTemplates || []).find(t => t.id === selectedCustomTplId)
    const pickedBuiltin = (catalog?.templates || []).find(t => t.id === (track === 'digital_human' ? effectiveDhTpl : selectedBuiltinTplId))
    const pickedPreset = (catalog?.presets || []).find(p => p.id === step3PresetId)
    const pickedFont = (catalog?.fonts || []).find(f => f.id === step3FontId)
    const pickedBgm = (catalog?.bgms || []).find(b => b.id === step3BgmId)
    const pickedAudioLabel = (catalog?.audioModes || []).find(a => a.id === step3AudioMode)?.label

    const trackLabelMap: Record<ProductionTrack, string> = {
      auto: 'AI 自动匹配形态',
      clone: '扒同款复刻',
      viral_template: '复用爆款 / 我的模板',
      animation: '动画 / 动态分镜',
      digital_human: '数字人口播 / 混剪',
    }

    const chips: string[] = [`路线：${trackLabelMap[track]}`]
    const routeSpecLines: string[] = [`- 选定制作路线：${trackLabelMap[track]}`]
    let step3Directive = '自动判断最适合的呈现形态（纯动画 / 纯数字人 / 混剪）并写出 35–45 秒分段口播脚本，等我确认。'
    const extraMcpLines: string[] = []

    if (track === 'clone') {
      if (cloneSourceType === 'file' && refVideo) {
        chips.push(`参考视频：${refVideo.fileName}`)
        routeSpecLines.push(`- 本地参考视频路径：${refVideo.filePath}（${refVideo.fileName}）`)
      }
      if (cloneSourceType === 'url' && refUrl.trim()) {
        chips.push('已填参考链接')
        routeSpecLines.push(`- 对标视频链接：${refUrl.trim()}`)
      }
      if (cloneSaveTemplate) {
        chips.push('完成后存为同款模板')
        routeSpecLines.push('- 沉淀要求：复刻满意后，调用 dh_template_save 将拆解出的风格配方存进模板中心。')
      }
      const refHint = cloneSourceType === 'file' && refVideo
        ? `（${refVideo.filePath}）`
        : cloneSourceType === 'url' && refUrl.trim()
          ? `（${refUrl.trim()}）`
          : ''
      step3Directive = `先对参考视频${refHint}做拉片拆解：分析前 3 秒钩子、切镜节奏、口播/空镜/动效比例、字幕花字与 BGM 情绪；然后严格保留这套节奏和视觉风格，用我的主题写出新脚本，等我确认后再复刻渲染。`
      extraMcpLines.push(
        '  - dh_template_save                将扒下来的同款风格配方沉淀为可复用模板',
        '  - xiaocong_render / dh_quick_edit 按同款字幕花字与节奏合成 9:16 成片',
      )
    } else if (track === 'viral_template') {
      if (pickedCustom) {
        chips.push(`模板：${pickedCustom.name}`)
        routeSpecLines.push(`- 指定模板：「${pickedCustom.name}」（ID: ${pickedCustom.id}）`)
        step3Directive = `先调用 dh_template_get(id="${pickedCustom.id}") 读取模板完整制作步骤、可替换槽位与样式规则；保持模板风格不变，只围绕本次主题替换文案与素材，确认脚本后渲染。`
      } else {
        routeSpecLines.push('- 指定模板：请先调用模板列表接口展示可用模板让我挑一个。')
        step3Directive = '先列出当前公司和全局可用的爆款模板让我选定，再按模板结构出脚本与成片。'
      }
      extraMcpLines.push('  - dh_template_get(id)             读取指定模板的完整制作步骤、槽位与配方骨架')
    } else if (track === 'animation') {
      if (effectiveAnimMode === 'dynamic') {
        chips.push('动态分镜组合')
        routeSpecLines.push('- 画面策略：动态分镜组合（前 3 秒高抓眼钩子 + 中段按每句文案自动调用 341 套代码动效/数据拆解/空镜 + 结尾引导，不要全片死板套同一静态卡片）')
        step3Directive = '按「动态分镜组合」设计脚本：把视频拆成 3–5 个视觉段落，为每段指定最匹配的动效类型（从内置 341 套代码动效库检索挑选）与节奏，等我确认后逐段渲染合成。'
        extraMcpLines.push(
          '  - GET /digital-human-studio/code-anim/styles   检索内置 341 套代码动效风格',
          '  - POST /digital-human-studio/code-anim/render  将 HTML/Canvas 动效渲染为 1080×1920 视频',
        )
      } else if (effectiveAnimMode === 'code_anim' && selectedCodeAnim) {
        chips.push(`动效：${selectedCodeAnim.id} ${selectedCodeAnim.name}`)
        routeSpecLines.push(`- 指定代码动效风格：${selectedCodeAnim.id}「${selectedCodeAnim.name}」`)
        step3Directive = `读取内置代码动效风格 ${selectedCodeAnim.id}（「${selectedCodeAnim.name}」）的完整提示词与视觉规范，严格沿用该风格的配色、材质和动效语法编写分段脚本与动画代码，确认后渲染。`
        extraMcpLines.push(
          `  - GET /digital-human-studio/code-anim/style?id=${selectedCodeAnim.id}  读取该风格完整提示词`,
          '  - POST /digital-human-studio/code-anim/render  渲染 1080×1920 竖屏成片',
        )
      } else {
        const tId = pickedBuiltin?.id || selectedBuiltinTplId || 'T1'
        const tName = pickedBuiltin?.name || tId
        chips.push(`母版：${tName}`)
        routeSpecLines.push(`- 指定内置母版：${tId}「${tName}」`)
        step3Directive = `严格按照内置母版 ${tId}（「${tName}」）的排版结构输出分段脚本（每段字数与停留时长匹配母版节奏），确认后渲染成片。`
      }
    } else if (track === 'digital_human') {
      const tName = pickedBuiltin?.name || (effectiveDhTpl === 'T5' ? 'T5 数字人 + 动效混剪' : 'T4 数字人口播 + 清晰字幕')
      chips.push(effectiveDhTpl === 'T5' ? '数字人 + 动效混剪' : '纯数字人口播')
      routeSpecLines.push(`- 数字人方案：${effectiveDhTpl}「${tName}」`)
      if (selectedCompany?.avatarId) routeSpecLines.push(`- 绑定形象：${selectedCompany.avatarName}（avatarId: ${selectedCompany.avatarId}）`)
      if (selectedCompany?.voiceId) routeSpecLines.push(`- 绑定音色：${selectedCompany.voiceName}（voiceId: ${selectedCompany.voiceId}）`)
      step3Directive = effectiveDhTpl === 'T5'
        ? '按「数字人 + 动效混剪（T5）」设计脚本：开头与结尾用数字人出镜增强信任，中段穿插清晰动效要点卡/空镜拆解，确认后调用数字人合成并混剪。'
        : '按「纯数字人口播（T4）」写自然口语化第一人称脚本（避免书面腔），配清晰大字幕，确认后调用数字人任务渲染。'
    }

    if (pickedPreset) {
      chips.push(`色卡：${pickedPreset.name}`)
      routeSpecLines.push(`- 视觉色卡：${pickedPreset.name}（ID: ${pickedPreset.id}）`)
    }
    if (pickedFont) {
      chips.push(`字体：${pickedFont.name}`)
      routeSpecLines.push(`- 字幕字体：${pickedFont.name}（ID: ${pickedFont.id}）`)
    }
    if (pickedAudioLabel) {
      chips.push(`音频：${pickedAudioLabel}`)
      routeSpecLines.push(`- 音频模式：${pickedAudioLabel}`)
    }
    if (pickedBgm) {
      chips.push(`BGM：${pickedBgm.name}`)
      routeSpecLines.push(`- 背景音乐：${pickedBgm.name}（ID: ${pickedBgm.id}）`)
    }

    const collabReqs = [
      chatOpts.useBrief ? '读取公司档案与卖点' : '',
      chatOpts.useHot ? '结合近期行业热点选题' : '',
      chatOpts.allowMcp ? '直接调用小葱 MCP 工具完成渲染与合成' : '仅输出脚本方案不自动渲染',
      chatOpts.reviewBeforeImport ? '成片渲染完成后必须先让我预览审核，同意后再入库' : '',
    ].filter(Boolean).join('；')

    const guideFormat = track === 'clone' ? 'clone' : track === 'viral_template' ? 'viral_template' : track === 'animation' ? 'pure_anim' : track === 'digital_human' ? (effectiveDhTpl === 'T5' ? 'dh_anim' : 'dh_only') : 'auto_mix'
    const external = `你已接入本机 Xiaocongseek（小葱）全流程视频创作与发布 MCP 服务（服务名：xiaocongseek，地址：http://127.0.0.1:18846/api/v1/mcp）。请先调用 xiaocong_task_guide(format="${guideFormat}", space="${cId}") 获取本次任务所需工具清单与资产上下文，再协助我为「${cName}」制作一条高完播竖屏短视频。

【基础上下文】
- 目标公司：${cName}（spaceId: ${cId}）
- 资产状态：${dhStatus}
- 本次主题：${topicStr}
- 协作要求：${collabReqs || '按默认流程协作'}

【本次选定的出片方案】
${routeSpecLines.join('\n')}

【执行步骤】
1. 先调用公司档案与资产查询工具，核对「${cName}」的卖点与可用数字人/音色。
2. 结合主题与热点给出选题方向与前 3 秒钩子，等我确认。
3. ${step3Directive}
4. 渲染 1080×1920 竖屏成片并生成抖音/小红书/视频号三平台发布文案，让我审核后再执行入库。`

    const internal = `请基于「${cName}」（spaceId: ${cId}）的公司档案与当前可用资产（${dhStatus}），按我选好的方案帮我做一条竖屏短视频：
- 主题：${topicStr}
${routeSpecLines.join('\n')}
- 执行要求：${step3Directive}${chatOpts.reviewBeforeImport ? ' 每一步等我确认后再继续，成片审核通过后再入库。' : ''}`

    const mcp = `# 小葱（Xiaocongseek）MCP 控制文档摘要
- 目标空间（spaceId）：${cId}（${cName}）
- 当前路线：${trackLabelMap[track]}
- 常用工作台接口：
  1. GET  /digital-human-studio/quick-build/companies          读取公司档案与数字人/音色资产状态
  2. GET  /digital-human-studio/quick-build/catalog            读取母版、341套动效、自定义模板、色卡、字体与曲库
  3. POST /digital-human-studio/quick-build/start              发起 6 步快速构建任务（支持传入 productionPlan）
  4. POST /digital-human-studio/quick-build/confirm            确认当前待审核步骤并推进下一步
  5. POST /digital-human-studio/quick-build/revise-plan        提交客户打回意见，生成 AI 修改方案
  6. POST /digital-human-studio/quick-build/import             审核通过后将指定版本正式入库到成片库${extraMcpLines.length ? `
- 本路线推荐调用：
${extraMcpLines.join('\n')}` : ''}`

    return { external, internal, mcp, chips }
  }, [
    selectedCompany, topicInput, chatOpts, track, refVideo, refUrl, cloneSaveTemplate,
    selectedCustomTplId, catalog, animSubMode, selectedBuiltinTplId, selectedCodeAnim,
    dhTemplateId, step3PresetId, step3FontId, step3BgmId, step3AudioMode,
  ])
  const chatPrompts = chatPromptBundle

  const directorActiveAvatar = useMemo(() => {
    const list = catalog?.avatars || []
    if (!list.length) return null
    return list.find(a => a.id === directorAvatarId) || list.find(a => a.id === selectedCompany?.avatarId) || list[0]
  }, [catalog, directorAvatarId, selectedCompany])

  const directorActiveVoice = useMemo(() => {
    const list = catalog?.voices || []
    if (!list.length) return null
    return list.find(v => v.id === directorVoiceId) || list.find(v => v.id === selectedCompany?.voiceId) || list[0]
  }, [catalog, directorVoiceId, selectedCompany])

  const upsertDraftRun = async (opts?: {
    wizardStep?: number
    mode?: BuildMode
    action?: 'save' | 'launch_chat'
    promptSent?: string
  }): Promise<QuickBuildRun | null> => {
    const spId = selectedCompany?.id || selectedSpaceId
    if (!spId) return null
    const targetMode = opts?.mode || mode
    const avIsPhoto = Boolean(directorActiveAvatar && (String(directorActiveAvatar.modelCode || '').toUpperCase() === 'XPRO' || String(directorActiveAvatar.id || '').startsWith('xpro-')))
    const avIsMax = Boolean(directorActiveAvatar && String(directorActiveAvatar.modelCode || '').toUpperCase() === 'MAX')
    const avModelTier = avIsMax ? chatLaunchMaxModel : (avIsPhoto ? chatLaunchXproModel : (directorActiveAvatar?.modelCode || ''))
    const pickedVoiceItem = voiceoverItems.find(v => v.key === selectedVoiceKey) || voiceoverItems[0]
    const pickedEmotion = voiceoverEmotions.find(e => e.id === selectedEmotionId)
    try {
      const res = await fetch('/digital-human-studio/quick-build/draft/upsert', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          ...(draftRunId ? { runId: draftRunId } : {}),
          spaceId: spId,
          mode: targetMode,
          wizardStep: opts?.wizardStep ?? wizardStep,
          action: opts?.action || 'save',
          topic: targetMode === 'chat' ? chatLaunchIdea.trim() : topicInput.trim(),
          ...(targetMode === 'chat' ? {
            chatTask: {
              format: chatLaunchFormat,
              idea: chatLaunchIdea.trim(),
              refText: directorRefText.trim(),
              duration: chatLaunchDuration,
              confirmFirst: chatLaunchConfirmFirst,
              avatarId: directorActiveAvatar?.id || '',
              avatarName: directorActiveAvatar?.name || '',
              avatarType: avIsPhoto ? 'photo' : 'video',
              modelTier: avModelTier,
              voiceKey: pickedVoiceItem?.key || selectedVoiceKey || '',
              voiceId: pickedVoiceItem?.voiceId || directorActiveVoice?.id || '',
              voiceName: pickedVoiceItem?.name || directorActiveVoice?.name || '',
              voiceEngine: voiceoverEngine,
              voiceSpeed: voiceoverSpeed,
              voiceEmotionId: selectedEmotionId,
              voiceEmotionName: pickedEmotion?.name || '自然',
              ...(opts?.promptSent ? { promptSent: opts.promptSent } : {}),
            },
          } : {}),
        }),
      })
      const data = await res.json().catch(() => null)
      if (res.ok && data?.success && data?.run) {
        const saved = data.run as QuickBuildRun
        if (saved.id && saved.id !== draftRunId) setDraftRunId(saved.id)
        if (opts?.action === 'launch_chat' || opts?.promptSent || Number(opts?.wizardStep || 0) >= 7) setRun(saved)
        onTaskUpdated?.()
        return saved
      }
    } catch { /* ignore transient draft save errors */ }
    return null
  }

  const refreshActiveChatRun = async () => {
    const targetId = run?.id || draftRunId
    if (!targetId) return
    setChatTaskRefreshing(true)
    try {
      const res = await fetch(`/digital-human-studio/quick-build/run?id=${encodeURIComponent(targetId)}`, { cache: 'no-store' })
      const data = await res.json().catch(() => null)
      if (res.ok && data?.success && data?.run) {
        setRun(data.run)
        onTaskUpdated?.()
      }
    } catch { /* ignore */ } finally {
      setChatTaskRefreshing(false)
    }
  }

  const buildChatLaunchPrompt = (forExternal = false, overrideRunId?: string) => {
    const targetRunId = String(overrideRunId || run?.id || draftRunId || '').trim()
    const formatMap: Record<'dh_anim' | 'pure_anim' | 'dh_only' | 'auto_mix', { label: string; instruction: string }> = {
      dh_anim: {
        label: '数字人 + 动画风格讲解',
        instruction: '开场和收尾由数字人出镜主讲，中段核心原理、对比或流程用动画风格画面讲透（动画画面自带文字展示，仅数字人口播段配字幕）。',
      },
      pure_anim: {
        label: '纯动画风格讲解（无需真人出镜）',
        instruction: '全程使用口播配音搭配分段动画与信息图讲解，动画画面本身承载文字与重点，全程不叠外挂字幕。',
      },
      dh_only: {
        label: '纯数字人口播',
        instruction: '聚焦高密度数字人口播表达，配好节奏与清晰字幕重点。',
      },
      auto_mix: {
        label: 'AI 自动匹配最佳形态',
        instruction: '结合当前主题与公司业务，自主搭配最出彩的画面形态（数字人、动画讲解或素材混剪均可）。',
      },
    }
    const durMap: Record<'30s' | '60s' | '90s', string> = {
      '30s': '约 30 秒（短平快强冲击）',
      '60s': '约 45~60 秒（标准爆款节奏）',
      '90s': '约 75~90 秒（深度干货讲透）',
    }
    const fmt = formatMap[chatLaunchFormat]
    const cName = selectedCompany?.name || '当前公司'
    const ideaTxt = chatLaunchIdea.trim() || `结合「${cName}」的核心业务，帮我策划并制作一条高完播短视频`
    const avIsPhoto = Boolean(directorActiveAvatar && (String(directorActiveAvatar.modelCode || '').toUpperCase() === 'XPRO' || String(directorActiveAvatar.id || '').startsWith('xpro-')))
    const avIsMax = Boolean(directorActiveAvatar && String(directorActiveAvatar.modelCode || '').toUpperCase() === 'MAX')
    const avModelTier = avIsMax ? chatLaunchMaxModel : (avIsPhoto ? chatLaunchXproModel : '')
    const pickedVoiceItem = voiceoverItems.find(v => v.key === selectedVoiceKey) || voiceoverItems[0]
    const pickedEmotion = voiceoverEmotions.find(e => e.id === selectedEmotionId)
    const voiceName = pickedVoiceItem?.name || directorActiveVoice?.name || '自动匹配合适音色'
    const voiceDesc = `${voiceName}（语速 ${voiceoverSpeed.toFixed(1)}x，${pickedEmotion?.name || '自然'}）`

    const specLines = [
      ...(targetRunId ? [`关联任务 ID：${targetRunId}`] : []),
      `所属公司：${cName}`,
      `视频形态：${fmt.label} — ${fmt.instruction}`,
      `目标时长：${durMap[chatLaunchDuration]}`,
      ...(chatLaunchFormat === 'pure_anim'
        ? []
        : [`数字人形象：${directorActiveAvatar ? `${directorActiveAvatar.name}（${avIsPhoto ? '图片数字人' : '视频数字人'}${avModelTier ? ` · ${avModelTier}` : ''}）` : '自动选择当前公司形象'}`]),
      `配音音色：${voiceDesc}`,
      `协作方式：${chatLaunchConfirmFirst ? '先给我看简明分镜方案（每镜画面形态、时长与口播台词），我确认后再开始生成并合成成片。' : '直接按以上方向开始策划、配音、生成画面并合成完整竖屏成片。'}`,
    ]

    const reportSpec = targetRunId
      ? `【任务读取与进度/成片回写】\n- 读取完整任务明细：调用 dh_toolbox(action="get_task", input={ runId: "${targetRunId}" })\n- 更新进度与汇报素材：每完成一个节点或产出配音(voice)、数字人(avatar)、动画卡/画面(visual)、空镜(broll)、字幕(subtitle)时，调用 dh_toolbox(action="report_task", input={ runId: "${targetRunId}", stage, detail, progress, status: "running", artifacts: [{ kind, label, path, note }] })\n- 回写最终成片：成片合成完成后，调用 dh_toolbox(action="report_task", input={ runId: "${targetRunId}", stage: "成片已完成", progress: 100, status: "completed", outputVideoPath: "<最终成片本地路径>", artifacts: [{ kind: "video", label: "最终成片", path: "<最终成片本地路径>" }] })`
      : ''

    const baseBlock = [
      `帮我制作一条短视频：`,
      ideaTxt,
      specLines.map(l => `- ${l}`).join('\n'),
      directorRefText.trim() ? `参考文案 / 素材：\n${directorRefText.trim()}` : '',
      reportSpec,
    ].filter(Boolean).join('\n\n')

    if (forExternal) {
      return `${baseBlock}\n\n你已接入本机 Xiaocongseek（小葱）全流程视频创作与发布 MCP 服务（服务名：xiaocongseek，地址：http://127.0.0.1:18846/api/v1/mcp）。请先调用 xiaocong_task_guide(format="${chatLaunchFormat}") 获取精简工具清单与制作规范，并严格按上方关联任务 ID（${targetRunId || '当前任务'}）读取明细、同步进度素材并回写最终成片。`
    }
    return baseBlock
  }

  const handleSaveChatTask = async () => {
    if (!selectedCompany) {
      setError('请先选择公司空间')
      return
    }
    setChatTaskSaving(true)
    setError('')
    try {
      const initial = await upsertDraftRun({ mode: 'chat', wizardStep: 7, action: 'save' })
      const finalRunId = initial?.id || draftRunId || ''
      const compiled = buildChatLaunchPrompt(false, finalRunId)
      const saved = await upsertDraftRun({ mode: 'chat', wizardStep: 7, action: 'save', promptSent: compiled })
      if (saved) setRun(saved)
      setChatTaskPromptTab('internal')
      setChatTaskSpecOpen(true)
      setWizardStep(7)
    } finally {
      setChatTaskSaving(false)
    }
  }

  const handleLaunchMainAiChat = async () => {
    if (!onAskAi || !selectedCompany) {
      setError('当前环境未挂载主 AI 对话入口，可点击左侧按钮复制提示词使用')
      return
    }
    const launched = await upsertDraftRun({ mode: 'chat', wizardStep: 7, action: 'launch_chat' })
    const finalRunId = launched?.id || draftRunId || ''
    const compiled = buildChatLaunchPrompt(false, finalRunId)
    if (finalRunId) {
      const saved = await upsertDraftRun({ mode: 'chat', wizardStep: 7, action: 'save', promptSent: compiled })
      if (saved) setRun(saved)
    }
    const fmtName = chatLaunchFormat === 'dh_anim'
      ? '数字人 + 动画风格讲解'
      : chatLaunchFormat === 'pure_anim'
        ? '纯动画风格讲解'
        : chatLaunchFormat === 'dh_only'
          ? '纯数字人口播'
          : '自由混剪'
    const shortDispatch = `请执行我刚为「${selectedCompany.name}」创建的视频创作任务（任务 ID：${finalRunId || '当前任务'}，形态：${fmtName}${chatLaunchIdea.trim() ? `，主题：${chatLaunchIdea.trim().slice(0, 40)}` : ''}）。请先调用 dh_toolbox(action="get_task", input={ runId: "${finalRunId}" }) 读取我的全部配置和明细，再${chatLaunchConfirmFirst ? '给我看简明分镜方案确认后开始制作' : '直接开始制作'}；每产出配音、数字人、动画卡/画面或最终成片，请务必调用 dh_toolbox(action="report_task", input={ runId: "${finalRunId}", stage, detail, progress, status, artifacts, outputVideoPath }) 实时同步进度、素材与成片到该任务中。`
    setChatLaunchedNotice(true)
    setChatTaskSpecOpen(false)
    setWizardStep(7)
    onAskAi(shortDispatch, selectedCompany.id)
  }

  // Render universal inline revision panel
  const renderRevisionBox = (stepIndex: number) => {
    if (revOpenStep !== stepIndex) return null
    return (
      <div className={css.revBox}>
        <div className={css.field}>
          <label className={css.fieldLabel}>哪里不满意？直接告诉 AI 你想怎么改</label>
          <textarea
            className={css.textarea}
            placeholder="例如：开头不够抓人，换成更具体的痛点反差；或者改成纯代码动画不要数字人；或者节奏再紧一点控制在 35 秒内…"
            value={revFeedback}
            onChange={e => setRevFeedback(e.target.value)}
          />
        </div>
        <div className={css.footRight}>
          <button
            type="button"
            className={css.btnGhost}
            onClick={() => { setRevOpenStep(null); setRevPlan(null); setRevFeedback('') }}
          >
            取消
          </button>
          <button
            type="button"
            className={css.btnPrimary}
            disabled={revBusy || !revFeedback.trim()}
            onClick={() => { void handleAskRevisePlan(stepIndex) }}
          >
            {revBusy ? 'AI 正在分析并出方案…' : '让 AI 出修改方案'}
          </button>
        </div>
        {revPlan && (
          <div className={css.revPlanBox}>
            <div className={css.revPlanTitle}>AI 收集到的问题</div>
            <ul className={css.revList}>
              {revPlan.issues.map((it, i) => <li key={i}>{it}</li>)}
            </ul>
            <div className={css.revPlanTitle}>拟定修改方案（将回退至：{revPlan.targetName}）</div>
            <ul className={css.revList}>
              {revPlan.actions.map((ac, i) => <li key={i}>{ac}</li>)}
            </ul>
            <div className={css.footRight}>
              <button
                type="button"
                className={css.btnPrimary}
                disabled={busy}
                onClick={() => { void handleConfirmRevision() }}
              >
                {busy ? '正在回退重做…' : '确认方案，开始修改'}
              </button>
            </div>
          </div>
        )}
      </div>
    )
  }

  // Render a single pipeline step card
  const renderStepCard = (step: StepState) => {
    if (!run) return null
    const isReview = step.status === 'awaiting_review'
    const isFailed = step.status === 'failed'
    const isDone = step.status === 'done'
    const cardCls = (step.index === 3 && isReview)
      ? css.dhStudioShell
      : [
          css.stepCard,
          isReview ? css.stepCardReview : '',
          isFailed ? css.stepCardFailed : '',
        ].filter(Boolean).join(' ')

    const badgeCls = [
      css.badge,
      isReview ? css.badgeReview : '',
      isDone ? css.badgeDone : '',
      isFailed ? css.badgeFailed : '',
    ].filter(Boolean).join(' ')

    const activeVer = run.versions.find(v => v.version === (selectedVersion || run.activeVersion)) || run.versions[run.versions.length - 1]
    const videoSrc = activeVer
      ? `/digital-human-studio/quick-build/video?runId=${encodeURIComponent(run.id)}&version=${encodeURIComponent(activeVer.version)}&t=${activeVer.createdAt}`
      : ''

    return (
      <div key={step.index} className={cardCls}>
        {!(step.index === 3 && isReview) && (
          <div className={css.stepHead}>
            <div>
              <h3 className={css.stepTitle}>{step.index === 3 ? '3. 选择数字人与模板' : step.title}</h3>
              <p className={css.stepSub}>{step.index === 3 ? '已选好数字人形象与视频模板' : step.subtitle}</p>
            </div>
            <span className={badgeCls}>{stepStatusLabel(step.status)}</span>
          </div>
        )}

        {step.error && (
          <div className={css.errorBox}>{step.error}</div>
        )}

        {step.status === 'running' && (() => {
          const stepPct = step.index === 5
            ? Math.min(98, Math.max(8, Number(run.renderResult?.progress) || 15))
            : 58
          const stepMsg = step.index === 5
            ? (run.renderResult?.subStep || step.detail || '正在渲染与合成视频…')
            : (step.detail || `正在执行「${step.title}」…`)
          return (
            <div className={css.stageProgressBox} style={{ marginBottom: 12 }}>
              <div className={css.stageProgressHead}>
                <span className={css.stageProgressTitle}>{stepMsg}</span>
                <span className={css.stageProgressPct}>{stepPct}%</span>
              </div>
              <div className={css.progressTrack}>
                <div className={css.progressFill} style={{ width: `${stepPct}%` }} />
              </div>
              <div className={css.stageProgressDetail}>
                {step.index === 5 && run.renderResult?.audioNote
                  ? `音频处理：${run.renderResult.audioNote}`
                  : step.subtitle}
              </div>
            </div>
          )
        })()}

        {/* Step 1 Content */}
        {step.index === 1 && (
          <div className={css.kvList}>
            <div className={css.kvRow}>
              <span className={css.kvKey}>目标公司</span>
              <span className={css.kvVal}>{run.companySnapshot.name}</span>
            </div>
            <div className={css.kvRow}>
              <span className={css.kvKey}>数字人资产</span>
              <span className={css.kvVal}>
                {run.companySnapshot.hasDigitalHuman
                  ? `已配数字人「${run.companySnapshot.avatarName}」（共 ${run.companySnapshot.avatarCount} 个形象，${run.companySnapshot.voiceCount} 个音色）`
                  : '无数字人形象 · 自动走纯代码动画路线'}
                {!run.companySnapshot.hasDigitalHuman && onOpenIpAssets && (
                  <>
                    {' '}
                    <button type="button" className={css.linkBtn} onClick={() => onOpenIpAssets(run.spaceId)}>
                      去 IP 资产配置
                    </button>
                  </>
                )}
              </span>
            </div>
            <div className={css.kvRow}>
              <span className={css.kvKey}>近期热点</span>
              <span className={css.kvVal}>
                {run.hotTopicsUsed.length ? run.hotTopicsUsed.join(' / ') : '暂无历史热点，直接基于公司档案与用户输入切入'}
              </span>
            </div>
            {run.referenceAnalysis && (
              <div style={{ marginTop: 6 }}>
                <div className={css.analysisCard}>
                  <div className={css.analysisHead}>
                    <span className={css.analysisTitle}>对标爆款视频拆解结果 · {run.referenceAnalysis.fileName}</span>
                    <span className={`${css.badge} ${css.badgeDone}`}>已注入流水线</span>
                  </div>
                  <div className={css.analysisMetricGrid}>
                    <div className={css.analysisMetricBox}>
                      <span className={css.analysisMetricLabel}>视频规格</span>
                      <span className={css.analysisMetricValue}>
                        {run.referenceAnalysis.durationSec}秒 · {run.referenceAnalysis.width}×{run.referenceAnalysis.height}
                      </span>
                      <span className={css.analysisMetricSub}>
                        {Math.round(run.referenceAnalysis.fps)}fps · {run.referenceAnalysis.hasAudio ? '含原声' : '无音轨'}
                      </span>
                    </div>
                    <div className={css.analysisMetricBox}>
                      <span className={css.analysisMetricLabel}>切镜节奏</span>
                      <span className={css.analysisMetricValue}>{run.referenceAnalysis.pacingLabel}</span>
                      <span className={css.analysisMetricSub}>共检测到 {run.referenceAnalysis.cutCount} 次切镜</span>
                    </div>
                    <div className={css.analysisMetricBox}>
                      <span className={css.analysisMetricLabel}>提取色卡（{run.referenceAnalysis.isDark ? '深色高对比' : '明亮清爽'}）</span>
                      <div className={css.swatchRow}>
                        <span className={css.swatchItem}><span className={css.swatchDot} style={{ background: run.referenceAnalysis.bgHex }} />底色 {run.referenceAnalysis.bgHex}</span>
                        <span className={css.swatchItem}><span className={css.swatchDot} style={{ background: run.referenceAnalysis.accentHex }} />强调 {run.referenceAnalysis.accentHex}</span>
                      </div>
                    </div>
                    <div className={css.analysisMetricBox}>
                      <span className={css.analysisMetricLabel}>复刻母版匹配</span>
                      <span className={css.analysisMetricValue}>{run.referenceAnalysis.recommendedTemplateName || '自动匹配母版'}</span>
                      <span className={css.analysisMetricSub}>第 3 步与第 4 步已自动沿用此节奏与色卡</span>
                    </div>
                    {run.referenceAnalysis.scriptDeconstruction?.status === 'ok' && (
                      <div className={css.analysisMetricBox}>
                        <span className={css.analysisMetricLabel}>前 3 秒钩子 · {run.referenceAnalysis.scriptDeconstruction.hookType}</span>
                        <span className={css.analysisMetricValue}>{run.referenceAnalysis.scriptDeconstruction.hook3s}</span>
                        <span className={css.analysisMetricSub}>
                          {run.referenceAnalysis.scriptDeconstruction.structureFormula.join(' → ')}
                        </span>
                      </div>
                    )}
                    {run.referenceAnalysis.transcript?.speechRateLabel && (
                      <div className={css.analysisMetricBox}>
                        <span className={css.analysisMetricLabel}>原片口播语速</span>
                        <span className={css.analysisMetricValue}>{run.referenceAnalysis.transcript.speechRateLabel}</span>
                        <span className={css.analysisMetricSub}>
                          共 {run.referenceAnalysis.transcript.charCount || run.referenceAnalysis.transcript.text.length} 字 · {run.referenceAnalysis.transcript.segmentCount} 句
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Step 2 Content: Real search evidence + selectable AI topic candidates */}
        {step.index === 2 && run.topicResult && (() => {
          const tr = run.topicResult
          const candidates = tr.candidates || []
          const activeCandId = selectedTopicId && candidates.some(c => c.id === selectedTopicId)
            ? selectedTopicId
            : (tr.selectedCandidateId || candidates[0]?.id || '')
          const ev = tr.researchEvidence
          const canPick = step.status === 'awaiting_review' && candidates.length > 1
          return (
            <div className={css.topicStepWrap}>
              {ev && (ev.searchKeywords.length > 0 || ev.viralVideos.length > 0 || ev.webHits.length > 0) && (
                <div className={css.topicEvidenceBox}>
                  <div className={css.topicEvidenceHead}>
                    <span>实时检索依据</span>
                    {ev.sourcesUsed.length > 0 && (
                      <span className={css.topicEvidenceSrc}>{ev.sourcesUsed.join(' · ')}</span>
                    )}
                  </div>
                  {ev.searchKeywords.length > 0 && (
                    <div className={css.topicKeywordRow}>
                      <span className={css.topicSubLabel}>高热搜索词</span>
                      <div className={css.topicKeywordChips}>
                        {ev.searchKeywords.slice(0, 6).map((kw, i) => (
                          <span key={i} className={css.topicKeywordChip}>#{kw}</span>
                        ))}
                      </div>
                    </div>
                  )}
                  {(ev.viralVideos.length > 0 || ev.webHits.length > 0) && (
                    <div className={css.topicRefList}>
                      {ev.viralVideos.slice(0, 3).map((v, i) => (
                        <div key={`v-${i}`} className={css.topicRefItem}>
                          <span className={css.topicRefTag}>{v.platform}{v.metric ? ` · ${v.metric}` : ''}</span>
                          <span className={css.topicRefTitle}>{v.title}</span>
                        </div>
                      ))}
                      {ev.viralVideos.length < 3 && ev.webHits.slice(0, 3 - ev.viralVideos.length).map((w, i) => (
                        <div key={`w-${i}`} className={css.topicRefItem}>
                          <span className={css.topicRefTag}>全网热议</span>
                          <span className={css.topicRefTitle}>{w.title}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {canPick ? (
                <div className={css.topicCandList}>
                  <div className={css.topicCandHint}>AI 已结合公司资料与实时热搜选出 {candidates.length} 个候选选题，点选一个确认继续：</div>
                  {candidates.map((cand, idx) => {
                    const picked = cand.id === activeCandId
                    return (
                      <button
                        key={cand.id}
                        type="button"
                        className={picked ? `${css.topicCandCard} ${css.topicCandCardActive}` : css.topicCandCard}
                        onClick={() => setSelectedTopicId(cand.id)}
                      >
                        <div className={css.topicCandTop}>
                          <span className={picked ? `${css.topicRadio} ${css.topicRadioActive}` : css.topicRadio} />
                          <strong className={css.topicCandTitle}>{idx + 1}. {cand.title}</strong>
                          {cand.recommended && <span className={css.topicRecBadge}>AI 首推</span>}
                          {cand.searchKeyword && <span className={css.topicKwBadge}>热词：{cand.searchKeyword}</span>}
                        </div>
                        <div className={css.topicCandMeta}>
                          <div><span>来源：</span>{cand.hotSource}</div>
                          <div><span>切入：</span>{cand.angle}</div>
                          <div><span>前 3 秒：</span>{cand.hook}</div>
                        </div>
                      </button>
                    )
                  })}
                </div>
              ) : (
                <div className={css.kvList}>
                  <div className={css.kvRow}>
                    <span className={css.kvKey}>最终选题</span>
                    <span className={css.kvVal}><strong>{tr.title}</strong></span>
                  </div>
                  <div className={css.kvRow}>
                    <span className={css.kvKey}>热点来源</span>
                    <span className={css.kvVal}>{tr.hotSource}</span>
                  </div>
                  <div className={css.kvRow}>
                    <span className={css.kvKey}>切入角度</span>
                    <span className={css.kvVal}>{tr.angle}</span>
                  </div>
                  <div className={css.kvRow}>
                    <span className={css.kvKey}>前 3 秒钩子</span>
                    <span className={css.kvVal}>{tr.hook}</span>
                  </div>
                </div>
              )}
            </div>
          )
        })()}

        {/* Step 3 Content: 1:1 Reference-style Digital Human Studio (图片数字人 / 视频数字人 + 01 选择形象 + 02 额外需求) */}
        {step.index === 3 && (run.directorPlan || run.routeResult) && (() => {
          const dp = run.directorPlan
          const avatars = catalog?.avatars || []
          const isPhotoAvatar = (a: { modelCode?: string; id?: string }) =>
            String(a.modelCode || '').toUpperCase() === 'XPRO' || String(a.id || '').startsWith('xpro-')
          const photoAvatars = avatars.filter(isPhotoAvatar)
          const videoAvatars = avatars.filter(a => !isPhotoAvatar(a))
          const activeList = dhAvatarTab === 'photo' ? photoAvatars : videoAvatars
          const defaultAvatarId = dp?.avatarId || run.companySnapshot.avatarId || activeList[0]?.id || avatars[0]?.id || ''
          const ov = directorOverride || (dp ? {
            avatarId: dp.route === 'animation' ? '' : defaultAvatarId,
            templateId: dp.templateId,
            audioMode: dp.audio.mode,
            voiceOptionId: dp.audio.voiceOptionId || '',
            bgmId: dp.audio.bgmId || '',
            presetId: dp.publicAssets?.presetId || '',
            fontId: dp.publicAssets?.fontId || '',
            outroId: dp.publicAssets?.outroId || '',
            maxAvatarModel: dp.maxAvatarModel || 'Max2.0',
            xproModel: dp.xproModel || 'XPro2.0',
          } : null)
          const preVoice = run.preSynthesizedVoiceover
          const preVoiceUrl = preVoice?.localUrl || preVoice?.audioUrl || ''
          const hasReadyVoiceOrCopy = Boolean(preVoiceUrl || run.customCopy?.body?.trim())

          if (!isReview || !ov) {
            return (
              <div className={css.kvList}>
                {dp?.route !== 'animation' && (dp?.avatarName || run.companySnapshot.avatarName) && (
                  <div className={css.kvRow}>
                    <span className={css.kvKey}>数字人形象</span>
                    <span className={css.kvVal}>{dp?.avatarName || run.companySnapshot.avatarName}</span>
                  </div>
                )}
                <div className={css.kvRow}>
                  <span className={css.kvKey}>所选模板</span>
                  <span className={css.kvVal}>
                    <span className={css.pillDark}>{dp?.routeLabel || run.routeResult?.routeLabel}</span>
                    {dp?.templateName || run.routeResult?.templateName}
                  </span>
                </div>
              </div>
            )
          }

          const filteredAvatars = avatarSearch.trim()
            ? activeList.filter(a => a.name.toLowerCase().includes(avatarSearch.trim().toLowerCase()))
            : activeList
          const activeAvatar = activeList.find(a => a.id === ov.avatarId) || activeList[0] || avatars.find(a => a.id === ov.avatarId) || avatars[0]
          const activeIsPhoto = Boolean(activeAvatar && isPhotoAvatar(activeAvatar))
          const activeIsMax = Boolean(activeAvatar && String(activeAvatar.modelCode || '').toUpperCase() === 'MAX')
          const activeMaxModel = ov.maxAvatarModel || 'Max2.0'
          const activeXproModel = ov.xproModel || 'XPro2.0'
          const activeModelTier = activeIsMax ? activeMaxModel : (activeIsPhoto ? activeXproModel : '')
          const bgLibraryList = dhStyleLib.scenes
          const outfitLibraryList = dhStyleLib.outfits
          const pickedBg = bgLibraryList.find(b => (ov.bgImageUrl && b.url === ov.bgImageUrl) || (ov.bgStyleLabel && b.name === ov.bgStyleLabel))
          const pickedOutfit = outfitLibraryList.find(o => (ov.outfitImageUrl && o.url === ov.outfitImageUrl) || (ov.outfitStyleLabel && o.name === ov.outfitStyleLabel))
          const hasBgApplied = Boolean(ov.bgStyleLabel || ov.bgPrompt || ov.bgImageUrl)
          const hasOutfitApplied = Boolean(ov.outfitStyleLabel || ov.outfitPrompt || ov.outfitImageUrl)
          const hasHdApplied = Boolean(ov.hdApplied)
          const activeDisplayCover = ov.fusedAvatarUrl || activeAvatar?.coverUrl || ''

          const handleSwitchAvatarTab = (tab: 'photo' | 'video') => {
            setDhAvatarTab(tab)
            const list = tab === 'photo' ? photoAvatars : videoAvatars
            const nextAvId = list[0]?.id || ''
            setDirectorOverride({
              ...ov,
              avatarId: nextAvId,
              templateId: 'T4',
              audioMode: ov.audioMode === 'bgm_only' ? 'voice_with_bgm' : ov.audioMode,
              ...(tab === 'video' ? { bgStyleLabel: '', bgPrompt: '', bgThumbUrl: '', bgImageUrl: '', outfitStyleLabel: '', outfitPrompt: '', outfitThumbUrl: '', outfitImageUrl: '', fusedAvatarUrl: '', hdApplied: false } : {}),
            })
          }

          const handlePickAvatar = (avatarId: string) => {
            const same = avatarId === ov.avatarId
            setDirectorOverride({
              ...ov,
              avatarId,
              templateId: 'T4',
              audioMode: ov.audioMode === 'bgm_only' ? 'voice_with_bgm' : ov.audioMode,
              fusedAvatarUrl: same ? ov.fusedAvatarUrl : '',
              hdApplied: same ? ov.hdApplied : false,
            })
          }

          const openAvatarPreview = (av: typeof activeAvatar, isPicked: boolean) => {
            if (!av) return
            const fusedUrl = isPicked ? (ov.fusedAvatarUrl || '') : ''
            const imgUrl = fusedUrl || av.coverUrl || ''
            if (!imgUrl) return
            const tags: string[] = []
            if (isPicked && hasBgApplied) tags.push(`背景：${ov.bgStyleLabel || '自定义'}`)
            if (isPicked && hasOutfitApplied) tags.push(`服装：${ov.outfitStyleLabel || '自定义'}`)
            if (isPicked && hasHdApplied) tags.push('4K 高清')
            setDhPreviewMode(fusedUrl ? 'fused' : 'original')
            setDhPreviewAvatar({
              avatarId: av.id,
              name: av.name,
              imageUrl: imgUrl,
              originalUrl: av.coverUrl || '',
              isFused: Boolean(fusedUrl),
              tags,
            })
          }

          const startRenameAvatar = (avatarId: string, currentName: string) => {
            setDhRenamingAvatarId(avatarId)
            setDhRenameDraft(currentName)
          }

          const commitRenameAvatar = async (avatarId: string, currentName: string) => {
            const nextName = dhRenameDraft.trim().slice(0, 32)
            setDhRenamingAvatarId('')
            if (!nextName || nextName === currentName.trim() || dhRenamingBusy) return
            setDhRenamingBusy(true)
            setError('')
            try {
              const res = await fetch('/digital-human-studio/quick-build/avatar/rename', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({
                  spaceId: run.spaceId,
                  avatarId,
                  name: nextName,
                }),
              })
              const data = await res.json()
              if (!res.ok || !data?.success) {
                throw new Error(data?.error || '重命名形象失败')
              }
              setCatalog(prev => {
                if (!prev) return prev
                return {
                  ...prev,
                  avatars: (prev.avatars || []).map(a => a.id === avatarId ? { ...a, name: nextName } : a),
                }
              })
              setDhPreviewAvatar(prev => (prev && prev.avatarId === avatarId) ? { ...prev, name: nextName } : prev)
              setNotice(`已将形象重命名为「${nextName}」`)
            } catch (e: any) {
              setError(e?.message || '重命名形象失败')
            } finally {
              setDhRenamingBusy(false)
            }
          }

          const openDhStyleModal = (kind: 'bg' | 'outfit') => {
            setDhEditModal(kind)
            setDhModalTab('library')
            setDhFuseError('')
            setDhModalUploadDataUrl('')
            setDhModalUploadName('')
            void loadDhStyleLibrary(run?.spaceId || selectedSpaceId)
            if (kind === 'bg') {
              setDhModalPickedId(pickedBg?.id || '')
              setDhModalCustomText(pickedBg ? '' : (ov.bgPrompt || ''))
            } else {
              setDhModalPickedId(pickedOutfit?.id || '')
              setDhModalCustomText(pickedOutfit ? '' : (ov.outfitPrompt || ''))
            }
          }

          const handleDhModalFilePick = async (file: File) => {
            try {
              const bitmap = await createImageBitmap(file)
              const scale = Math.min(1, 900 / Math.max(bitmap.width, bitmap.height))
              const w = Math.max(1, Math.round(bitmap.width * scale))
              const h = Math.max(1, Math.round(bitmap.height * scale))
              const canvas = document.createElement('canvas')
              canvas.width = w
              canvas.height = h
              const ctx = canvas.getContext('2d')
              if (!ctx) throw new Error('浏览器暂不支持画布压缩')
              ctx.drawImage(bitmap, 0, 0, w, h)
              setDhModalUploadDataUrl(canvas.toDataURL('image/jpeg', 0.86))
              setDhModalUploadName(file.name.replace(/\.[^.]+$/, '').trim() || '自定义图片')
              setDhFuseError('')
            } catch {
              const reader = new FileReader()
              reader.onload = () => {
                setDhModalUploadDataUrl(String(reader.result || ''))
                setDhModalUploadName(file.name.replace(/\.[^.]+$/, '').trim() || '自定义图片')
                setDhFuseError('')
              }
              reader.readAsDataURL(file)
            }
          }

          const runLiveAvatarFusion = async (nextOv: typeof ov, extra?: { bgImageDataUrl?: string; outfitImageDataUrl?: string }) => {
            if (!activeAvatar) return
            setDhFusing(true)
            setDhFuseError('')
            try {
              const res = await fetch('/digital-human-studio/quick-build/avatar/fuse', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({
                  spaceId: run.spaceId,
                  avatarId: activeAvatar.id,
                  avatarImgUrl: activeAvatar.coverUrl || '',
                  bgPrompt: nextOv.bgPrompt || '',
                  bgImageUrl: nextOv.bgImageUrl || '',
                  bgImageDataUrl: extra?.bgImageDataUrl || '',
                  outfitPrompt: nextOv.outfitPrompt || '',
                  outfitImageUrl: nextOv.outfitImageUrl || '',
                  outfitImageDataUrl: extra?.outfitImageDataUrl || '',
                }),
              })
              const data = await res.json()
              if (!res.ok || !data?.success || !data?.fusedUrl) {
                throw new Error(data?.error || 'AI 换景/换装融合失败')
              }
              setDirectorOverride({
                ...nextOv,
                avatarId: activeAvatar.id,
                fusedAvatarUrl: data.fusedUrl,
                hdApplied: false,
                ...(data.bgImageUrl ? { bgImageUrl: data.bgImageUrl } : {}),
                ...(data.outfitImageUrl ? { outfitImageUrl: data.outfitImageUrl } : {}),
              })
              setNotice('已完成形象效果融合，已自动用于本次生成；如需长期复用可点击「存为我的形象」')
            } catch (e: any) {
              setDhFuseError(e?.message || 'AI 融合失败，请重试或换一张参考图')
            } finally {
              setDhFusing(false)
            }
          }

          const handleUpscaleAvatar4K = async () => {
            if (!activeAvatar || dhFusing || dhUpscaling) return
            const sourceUrl = ov.fusedAvatarUrl || activeAvatar.coverUrl || ''
            if (!sourceUrl) {
              setError('当前形象没有可高清化的图片')
              return
            }
            setDhUpscaling(true)
            setError('')
            try {
              const res = await fetch('/digital-human-studio/quick-build/avatar/upscale', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({
                  spaceId: run.spaceId,
                  avatarId: activeAvatar.id,
                  avatarImgUrl: sourceUrl,
                }),
              })
              const data = await res.json()
              if (!res.ok || !data?.success || !data?.hdUrl) {
                throw new Error(data?.error || '图片 4K 高清化失败')
              }
              setDirectorOverride({
                ...ov,
                avatarId: activeAvatar.id,
                fusedAvatarUrl: data.hdUrl,
                hdApplied: true,
              })
              setNotice('已完成图片 4K 高清增强，已自动用于本次生成，也可点击「存为我的形象」长期复用')
            } catch (e: any) {
              setError(e?.message || '图片 4K 高清化失败，请重试')
            } finally {
              setDhUpscaling(false)
            }
          }

          const handleRestoreHd = async () => {
            if (!activeAvatar) return
            const hasStyle = Boolean(ov.bgPrompt || ov.bgImageUrl || ov.outfitPrompt || ov.outfitImageUrl)
            if (!hasStyle) {
              setDirectorOverride({ ...ov, fusedAvatarUrl: '', hdApplied: false })
              return
            }
            await runLiveAvatarFusion({ ...ov, hdApplied: false })
          }

          const handleSaveFusedAsAvatar = async (imageUrlOverride?: string) => {
            const targetUrl = String(imageUrlOverride || ov.fusedAvatarUrl || '').trim()
            if (!targetUrl || dhSavingAvatar) return
            setDhSavingAvatar(true)
            setError('')
            setDhFuseError('')
            try {
              const suffixParts: string[] = []
              if (ov.bgStyleLabel) suffixParts.push(ov.bgStyleLabel)
              if (ov.outfitStyleLabel) suffixParts.push(ov.outfitStyleLabel)
              if (ov.hdApplied) suffixParts.push('4K高清')
              const baseName = (activeAvatar?.name || '数字人形象').trim()
              const derivedName = suffixParts.length > 0 ? `${baseName}-${suffixParts.join('·')}` : `${baseName}-新形象`
              const res = await fetch('/digital-human-studio/quick-build/avatar/save-fused', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({
                  spaceId: run.spaceId,
                  name: derivedName,
                  imageUrl: targetUrl,
                }),
              })
              const data = await res.json()
              if (!res.ok || !data?.success || !data?.avatar) {
                throw new Error(data?.error || '保存到我的形象失败')
              }
              const added = data.avatar
              setCatalog(prev => {
                if (!prev) return prev
                const rest = (prev.avatars || []).filter(a => a.id !== added.id)
                return { ...prev, avatars: [added, ...rest] }
              })
              setDirectorOverride({
                ...ov,
                avatarId: added.id,
                templateId: 'T4',
                bgStyleLabel: '',
                bgPrompt: '',
                bgThumbUrl: '',
                bgImageUrl: '',
                outfitStyleLabel: '',
                outfitPrompt: '',
                outfitThumbUrl: '',
                outfitImageUrl: '',
                fusedAvatarUrl: '',
                hdApplied: false,
              })
              setDhAvatarTab('photo')
              setDhEditModal(null)
              setDhPreviewAvatar(null)
              setNotice(`已保存到「我的形象」：${added.name}，并已自动选中`)
              if (run?.spaceId) void reloadCatalog(run.spaceId)
            } catch (e: any) {
              const msg = e?.message || '保存到我的形象失败'
              setError(msg)
              setDhFuseError(msg)
            } finally {
              setDhSavingAvatar(false)
            }
          }

          const handleConfirmDhModal = async () => {
            if (!dhEditModal) return
            const isBg = dhEditModal === 'bg'
            let label = ''
            let prompt = ''
            let thumbUrl = ''
            let imageUrl = ''
            let imageDataUrl = ''
            if (dhModalTab === 'library') {
              const list = isBg ? bgLibraryList : outfitLibraryList
              const item = list.find(x => x.id === dhModalPickedId)
              if (!item) return
              label = item.name
              thumbUrl = item.url
              imageUrl = item.url
            } else if (dhModalTab === 'upload') {
              if (!dhModalUploadDataUrl) return
              label = dhModalUploadName || (isBg ? '自定义背景图' : '自定义服装图')
              thumbUrl = dhModalUploadDataUrl
              imageDataUrl = dhModalUploadDataUrl
            } else {
              const txt = dhModalCustomText.trim()
              if (!txt) return
              label = txt.length > 10 ? `${txt.slice(0, 10)}…` : txt
              prompt = txt
            }
            const nextOv = isBg
              ? { ...ov, bgStyleLabel: label, bgPrompt: prompt, bgThumbUrl: thumbUrl, bgImageUrl: imageUrl }
              : { ...ov, outfitStyleLabel: label, outfitPrompt: prompt, outfitThumbUrl: thumbUrl, outfitImageUrl: imageUrl }
            await runLiveAvatarFusion(nextOv, isBg ? { bgImageDataUrl: imageDataUrl } : { outfitImageDataUrl: imageDataUrl })
          }

          const handleRestoreStyle = async (kind: 'bg' | 'outfit') => {
            const nextOv = kind === 'bg'
              ? { ...ov, bgStyleLabel: '', bgPrompt: '', bgThumbUrl: '', bgImageUrl: '' }
              : { ...ov, outfitStyleLabel: '', outfitPrompt: '', outfitThumbUrl: '', outfitImageUrl: '' }
            const stillHasOther = kind === 'bg'
              ? Boolean(nextOv.outfitPrompt || nextOv.outfitImageUrl)
              : Boolean(nextOv.bgPrompt || nextOv.bgImageUrl)
            if (!stillHasOther) {
              setDirectorOverride({ ...nextOv, fusedAvatarUrl: '', hdApplied: false })
              return
            }
            await runLiveAvatarFusion(nextOv)
          }

          const durationLabel = preVoice?.durationSec ? formatVoiceDuration(preVoice.durationSec) : ''
          const ctaTitle = busy ? '正在启动生成…' : '生成口播视频'
          const ctaMetaParts = [
            durationLabel ? `约 ${durationLabel}` : '',
            activeAvatar?.name || '请选择形象',
            activeModelTier,
          ].filter(Boolean)

          return (
            <div className={css.dhStudio}>
              <input
                ref={dhPhotoInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                style={{ display: 'none' }}
                onChange={e => {
                  const file = e.target.files?.[0]
                  e.target.value = ''
                  if (file) void handleUploadQuickPhotoAvatar(file)
                }}
              />
              <input
                ref={dhVideoInputRef}
                type="file"
                accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.m4v,.webm"
                style={{ display: 'none' }}
                onChange={e => {
                  const file = e.target.files?.[0]
                  e.target.value = ''
                  if (file) void handleUploadQuickVideoAvatar(file)
                }}
              />

              {/* Top Studio Header Bar (1:1 Reference Style) */}
              <div className={css.dhTopBar}>
                <div className={css.dhTopLeft}>
                  <button
                    type="button"
                    className={css.dhCircleBtn}
                    title="返回第 5 步配音合成"
                    onClick={() => {
                      stopStep3VoicePreview()
                      returnToStep5FromRun(run)
                    }}
                  >
                    ‹
                  </button>
                  <span className={css.dhBrandTitle}>
                    <span className={css.dhDot} />
                    数字人
                  </span>
                  <div className={css.dhModeSwitch}>
                    <button
                      type="button"
                      className={`${css.dhModeTab} ${dhAvatarTab === 'photo' ? css.dhModeTabActive : ''}`}
                      onClick={() => handleSwitchAvatarTab('photo')}
                    >
                      图片数字人
                    </button>
                    <button
                      type="button"
                      className={`${css.dhModeTab} ${dhAvatarTab === 'video' ? css.dhModeTabActive : ''}`}
                      onClick={() => handleSwitchAvatarTab('video')}
                    >
                      视频数字人
                    </button>
                  </div>
                </div>

                <div className={css.dhTopRight}>
                  {preVoiceUrl ? (
                    <>
                      <span className={css.dhVoiceReadyText}>
                        配音已就绪{durationLabel ? ` · ${durationLabel}` : ''}
                      </span>
                      <button
                        type="button"
                        className={css.dhCircleBtn}
                        title="数字人使用说明"
                        onClick={() => setDhHelpOpen(v => !v)}
                      >
                        ?
                      </button>
                      <button
                        type="button"
                        className={`${css.dhCircleBtn} ${step3VoicePlaying ? css.dhCircleBtnActive : ''}`}
                        title={step3VoicePlaying ? '暂停试听配音' : '试听已就绪配音'}
                        onClick={() => toggleStep3VoicePreview(preVoiceUrl)}
                      >
                        {step3VoicePlaying ? '❚❚' : '▶'}
                      </button>
                    </>
                  ) : (
                    <span className={css.dhVoiceReadyText}>请选择数字人形象</span>
                  )}
                </div>
              </div>

              {dhHelpOpen && (
                <div className={css.dhHelpTip}>
                  <strong>图片数字人（XPro）</strong>：上传一张清晰正脸照片即可直接驱动口播，支持 1.0/2.0 档位及更换背景和服装；<strong>视频数字人（Max 免克隆 / VPro / Pro）</strong>：可直接上传一段真人视频免克隆驱动（支持 Max 1.0 / 2.0 / 3.0 高清档位），也可选用已克隆的视频形象。
                </div>
              )}

              {/* Section 01: Portrait Avatar Picker */}
              <div className={css.dhSecBlock}>
                <div className={css.dhSecHead}>
                  <div className={css.dhSecTitleRow}>
                    <span className={css.dhSecNum}>01</span>
                    <span className={css.dhSecTitle}>选择形象</span>
                    <span className={css.dhSecDesc}>
                      {dhAvatarTab === 'photo'
                        ? '用一张正脸照片生成口播数字人，可更换背景和服装。'
                        : '直接上传真人底片视频免克隆生成（Max 1.0/2.0/3.0 高清），或选用已克隆形象。'}
                    </span>
                  </div>
                  <div className={css.dhSearchWrap}>
                    <span className={css.dhSearchIcon}>⌕</span>
                    <input
                      type="text"
                      className={css.dhSearchInput}
                      placeholder="搜索形象"
                      value={avatarSearch}
                      onChange={e => setAvatarSearch(e.target.value)}
                    />
                  </div>
                </div>

                <div className={css.dhPortraitRow}>
                  {dhAvatarTab === 'photo' ? (
                    <button
                      type="button"
                      className={css.dhAddPortraitCard}
                      disabled={dhPhotoUploading}
                      onClick={() => dhPhotoInputRef.current?.click()}
                    >
                      <span className={css.dhAddPlus}>{dhPhotoUploading ? '…' : '+'}</span>
                      <span className={css.dhAddLabel}>{dhPhotoUploading ? '上传中…' : '上传照片'}</span>
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        className={css.dhAddPortraitCard}
                        disabled={dhVideoUploading}
                        title="上传一段真人正面视频，免克隆直接用 Max 1.0/2.0/3.0 驱动口播"
                        onClick={() => dhVideoInputRef.current?.click()}
                      >
                        <span className={css.dhAddPlus}>{dhVideoUploading ? '…' : '+'}</span>
                        <span className={css.dhAddLabel}>{dhVideoUploading ? '上传中…' : '上传视频 (Max)'}</span>
                      </button>
                      {onOpenIpAssets && (
                        <button
                          type="button"
                          className={css.dhAddPortraitCard}
                          onClick={() => onOpenIpAssets(run.spaceId)}
                        >
                          <span className={css.dhAddPlus}>+</span>
                          <span className={css.dhAddLabel}>克隆形象</span>
                        </button>
                      )}
                    </>
                  )}

                  {filteredAvatars.map(av => {
                    const isPicked = activeAvatar?.id === av.id
                    const initial = (av.name || '人').slice(0, 1)
                    const shownCover = (isPicked && ov.fusedAvatarUrl) ? ov.fusedAvatarUrl : av.coverUrl
                    const isMax = String(av.modelCode || '').toUpperCase() === 'MAX'
                    return (
                      <div
                        key={av.id}
                        role="button"
                        tabIndex={0}
                        className={css.dhPortraitItem}
                        onClick={() => handlePickAvatar(av.id)}
                        onDoubleClick={() => openAvatarPreview(av, isPicked)}
                        onKeyDown={e => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            handlePickAvatar(av.id)
                          }
                        }}
                      >
                        <div className={`${css.dhPortraitFrame} ${isPicked ? css.dhPortraitFrameActive : ''}`}>
                          {shownCover ? (
                            <img src={shownCover} alt={av.name} className={css.dhPortraitImg} />
                          ) : (
                            <div className={css.dhPortraitFallback}>{initial}</div>
                          )}
                          {shownCover && (
                            <button
                              type="button"
                              className={css.dhZoomPreviewBtn}
                              title="点击放大预览"
                              onClick={e => {
                                e.stopPropagation()
                                openAvatarPreview(av, isPicked)
                              }}
                            >
                              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                                <circle cx="11" cy="11" r="7" />
                                <path d="M21 21l-4.35-4.35" />
                                <path d="M11 8v6M8 11h6" />
                              </svg>
                            </button>
                          )}
                          {isPicked && <span className={css.dhCheckBadge}>✓</span>}
                          {isPicked && ov.fusedAvatarUrl && (
                            <span className={css.dhPortraitFusedPill}>已改效果</span>
                          )}
                        </div>
                        {dhRenamingAvatarId === av.id ? (
                          <input
                            type="text"
                            className={css.dhPortraitRenameInput}
                            value={dhRenameDraft}
                            maxLength={32}
                            autoFocus
                            onFocus={e => e.currentTarget.select()}
                            onClick={e => e.stopPropagation()}
                            onDoubleClick={e => e.stopPropagation()}
                            onChange={e => setDhRenameDraft(e.target.value)}
                            onBlur={() => { void commitRenameAvatar(av.id, av.name) }}
                            onKeyDown={e => {
                              e.stopPropagation()
                              if (e.key === 'Enter') {
                                e.preventDefault()
                                e.currentTarget.blur()
                              } else if (e.key === 'Escape') {
                                e.preventDefault()
                                setDhRenamingAvatarId('')
                              }
                            }}
                          />
                        ) : (
                          <div
                            className={css.dhPortraitNameRow}
                            title={`${av.name}（点击改名）`}
                            onClick={e => {
                              e.stopPropagation()
                              startRenameAvatar(av.id, av.name)
                            }}
                            onDoubleClick={e => e.stopPropagation()}
                          >
                            <span className={css.dhPortraitName}>{av.name}</span>
                            <button
                              type="button"
                              className={css.dhPortraitEditBtn}
                              title="修改形象名称"
                              onClick={e => {
                                e.stopPropagation()
                                startRenameAvatar(av.id, av.name)
                              }}
                            >
                              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M12 20h9" />
                                <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                              </svg>
                            </button>
                          </div>
                        )}
                        <div className={css.dhPortraitSub}>
                          {isPhotoAvatar(av)
                            ? '照片生成'
                            : isMax
                              ? (av.durationSec ? `Max免克隆 · ${Math.round(av.durationSec)}s` : 'Max 免克隆')
                              : (av.modelCode || '视频形象')}
                        </div>
                      </div>
                    )
                  })}

                  {activeList.length === 0 && (
                    <div className={css.dhEmptyInline}>
                      {dhAvatarTab === 'photo'
                        ? '暂无照片数字人，点击左侧「上传照片」即可添加。'
                        : '暂无视频数字人，点击左侧「上传视频 (Max)」免克隆添加，或前往「克隆形象」。'}
                    </div>
                  )}
                  {activeList.length > 0 && filteredAvatars.length === 0 && (
                    <div className={css.dhEmptyInline}>未找到匹配「{avatarSearch}」的形象</div>
                  )}
                </div>
              </div>

              {/* Model Quality Tier Picker for Max / XPro avatars */}
              {(activeIsMax || activeIsPhoto) && (
                <div className={css.dhSecBlock}>
                  <div className={css.dhSecHead}>
                    <div className={css.dhSecTitleRow}>
                      <span className={css.dhSecNum}>{activeIsPhoto ? '02' : '02'}</span>
                      <span className={css.dhSecTitle}>模型清晰度档位</span>
                      <span className={css.dhSecDesc}>
                        {activeIsMax
                          ? 'Max 免克隆支持 1.0 / 2.0 / 3.0 档位，默认 2.0 高清。'
                          : 'XPro 照片数字人支持 1.0 快速 / 2.0 标准 / 3.0 2K / 4.0 4K，默认 2.0 标准。'}
                      </span>
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, paddingTop: 4 }}>
                    {(activeIsMax
                      ? [
                          { id: 'Max1.0', title: 'Max 1.0', desc: '标准画质 · 速度快' },
                          { id: 'Max2.0', title: 'Max 2.0', desc: '高清画质 · 推荐' },
                          { id: 'Max3.0', title: 'Max 3.0', desc: '超清细节 · 质感佳' },
                        ]
                      : [
                          { id: 'XPro1.0', title: 'XPro 1.0', desc: '快速模式' },
                          { id: 'XPro2.0', title: 'XPro 2.0', desc: '标准模式 · 推荐' },
                          { id: 'XPro3.0', title: 'XPro 3.0', desc: '2K 高清分辨率' },
                          { id: 'XPro4.0', title: 'XPro 4.0', desc: '4K 超清分辨率' },
                        ]
                    ).map(tier => {
                      const picked = activeIsMax ? activeMaxModel === tier.id : activeXproModel === tier.id
                      return (
                        <button
                          key={tier.id}
                          type="button"
                          onClick={() => {
                            setDirectorOverride({
                              ...ov,
                              ...(activeIsMax ? { maxAvatarModel: tier.id } : { xproModel: tier.id }),
                            })
                          }}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 8,
                            padding: '8px 14px',
                            borderRadius: 12,
                            border: picked ? '1.5px solid var(--qb-primary, #18181b)' : '1px solid var(--qb-line, #e4e4e7)',
                            background: picked ? 'var(--qb-primary, #18181b)' : 'var(--qb-card, #ffffff)',
                            color: picked ? 'var(--qb-primary-fg, #ffffff)' : 'var(--qb-ink, #18181b)',
                            cursor: 'pointer',
                            fontSize: 13,
                            fontWeight: picked ? 600 : 500,
                            transition: 'all 0.15s ease',
                          }}
                        >
                          <span>{tier.title}</span>
                          <span style={{ fontSize: 11, opacity: picked ? 0.8 : 0.6 }}>{tier.desc}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Section 02: 额外需求 可选 (更换背景 / 更换服装) */}
              {dhAvatarTab === 'photo' && (
                <div className={css.dhSecBlock}>
                  <div className={css.dhSecHead}>
                    <div className={css.dhSecTitleRow}>
                      <span className={css.dhSecNum}>{activeIsPhoto ? '03' : '02'}</span>
                      <span className={css.dhSecTitle}>额外需求</span>
                      <span className={css.dhSecDesc}>可选</span>
                    </div>
                  </div>

                  <div className={`${css.dhCardGrid} ${css.dhCardGrid3}`}>
                    {/* Card 1: 更换背景 */}
                    <div className={`${css.dhFeatureCard} ${hasBgApplied ? css.dhFeatureCardApplied : ''}`} onClick={() => openDhStyleModal('bg')}>
                      <div className={`${css.dhSwatchThumb} ${hasBgApplied ? css.dhSwatchThumbActive : ''}`}>
                        {(ov.bgThumbUrl || pickedBg?.url) ? (
                          <img src={ov.bgThumbUrl || pickedBg?.url} alt="背景" className={css.dhSwatchThumbImg} />
                        ) : (
                          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="3" /><circle cx="8.5" cy="8.5" r="1.5" /><path d="M21 15l-5-5L5 21" /></svg>
                        )}
                      </div>
                      <div className={css.dhCardBody}>
                        <div className={css.dhCardTitleRow}>
                          <span className={css.dhCardTitle}>更换背景</span>
                        </div>
                        <div className={css.dhCardSub}>
                          {hasBgApplied ? `已选：${ov.bgStyleLabel || '自定义背景'}` : '未更换（保持原图背景）'}
                        </div>
                      </div>
                      <div className={css.dhCardActions} onClick={e => e.stopPropagation()}>
                        {hasBgApplied && (
                          <button
                            type="button"
                            className={css.dhGhostTextBtn}
                            disabled={dhFusing}
                            onClick={() => { void handleRestoreStyle('bg') }}
                          >
                            还原
                          </button>
                        )}
                        <button
                          type="button"
                          className={css.dhPillActionBtn}
                          disabled={dhFusing}
                          onClick={() => openDhStyleModal('bg')}
                        >
                          {hasBgApplied ? '换一个' : '选择背景'}
                        </button>
                      </div>
                    </div>

                    {/* Card 2: 更换服装 */}
                    <div className={`${css.dhFeatureCard} ${hasOutfitApplied ? css.dhFeatureCardApplied : ''}`} onClick={() => openDhStyleModal('outfit')}>
                      <div className={`${css.dhSwatchThumb} ${css.dhSwatchThumbOutfit} ${hasOutfitApplied ? css.dhSwatchThumbActive : ''}`}>
                        {(ov.outfitThumbUrl || pickedOutfit?.url) ? (
                          <img src={ov.outfitThumbUrl || pickedOutfit?.url} alt="服装" className={css.dhSwatchThumbImgContain} />
                        ) : (
                          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M20.38 3.46L16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23z" /></svg>
                        )}
                      </div>
                      <div className={css.dhCardBody}>
                        <div className={css.dhCardTitleRow}>
                          <span className={css.dhCardTitle}>更换服装</span>
                        </div>
                        <div className={css.dhCardSub}>
                          {hasOutfitApplied ? `已选：${ov.outfitStyleLabel || '自定义服装'}` : '未更换（保持原图服装）'}
                        </div>
                      </div>
                      <div className={css.dhCardActions} onClick={e => e.stopPropagation()}>
                        {hasOutfitApplied && (
                          <button
                            type="button"
                            className={css.dhGhostTextBtn}
                            disabled={dhFusing}
                            onClick={() => { void handleRestoreStyle('outfit') }}
                          >
                            还原
                          </button>
                        )}
                        <button
                          type="button"
                          className={css.dhPillActionBtn}
                          disabled={dhFusing || dhUpscaling}
                          onClick={() => openDhStyleModal('outfit')}
                        >
                          {hasOutfitApplied ? '换一个' : '选择服装'}
                        </button>
                      </div>
                    </div>

                    {/* Card 3: 图片高清化 (4K) */}
                    <div
                      className={`${css.dhFeatureCard} ${hasHdApplied ? css.dhFeatureCardApplied : ''}`}
                      onClick={() => { if (!dhUpscaling && !dhFusing) void handleUpscaleAvatar4K() }}
                    >
                      <div className={`${css.dhSwatchThumb} ${hasHdApplied ? css.dhSwatchThumbActive : ''}`}>
                        {hasHdApplied && ov.fusedAvatarUrl ? (
                          <img src={ov.fusedAvatarUrl} alt="4K 高清" className={css.dhSwatchThumbImg} />
                        ) : (
                          <span className={css.dhHdBadgeIcon}>4K</span>
                        )}
                      </div>
                      <div className={css.dhCardBody}>
                        <div className={css.dhCardTitleRow}>
                          <span className={css.dhCardTitle}>图片高清化</span>
                          <span className={css.dhHdTag}>4K</span>
                        </div>
                        <div className={css.dhCardSub}>
                          {dhUpscaling
                            ? 'AI 正在进行 4K 超清修复（约 15–30 秒）…'
                            : hasHdApplied
                              ? '已应用 4K 高清增强（可存为我的形象）'
                              : '将当前形象图提升至 4K 超清质感'}
                        </div>
                      </div>
                      <div className={css.dhCardActions} onClick={e => e.stopPropagation()}>
                        {hasHdApplied && (
                          <button
                            type="button"
                            className={css.dhGhostTextBtn}
                            disabled={dhFusing || dhUpscaling}
                            onClick={() => { void handleRestoreHd() }}
                          >
                            还原
                          </button>
                        )}
                        <button
                          type="button"
                          className={css.dhPillActionBtn}
                          disabled={dhFusing || dhUpscaling || !activeAvatar}
                          onClick={() => { void handleUpscaleAvatar4K() }}
                        >
                          {dhUpscaling ? '高清化中…' : (hasHdApplied ? '重新高清' : '一键 4K 高清')}
                        </button>
                      </div>
                    </div>
                  </div>

                  {ov.fusedAvatarUrl && (
                    <div className={css.dhFusedResultBar}>
                      <div className={css.dhFusedResultLeft}>
                        <img
                          src={ov.fusedAvatarUrl}
                          alt="当前效果图"
                          className={css.dhFusedResultThumb}
                          onClick={() => openAvatarPreview(activeAvatar, true)}
                        />
                        <div className={css.dhFusedResultInfo}>
                          <div className={css.dhFusedResultTitle}>
                            <span className={css.dhFusedResultDot} />
                            已生成新效果图，点击下方「生成口播视频」将直接使用此图
                          </div>
                          <div className={css.dhFusedResultSub}>
                            {[
                              hasBgApplied ? `背景：${ov.bgStyleLabel || '自定义'}` : '',
                              hasOutfitApplied ? `服装：${ov.outfitStyleLabel || '自定义'}` : '',
                              hasHdApplied ? '4K 高清增强' : '',
                            ].filter(Boolean).join(' · ') || '已应用效果处理'}
                            {' · '}如需以后反复使用，可一键存入「我的形象」
                          </div>
                        </div>
                      </div>
                      <div className={css.dhFusedResultActions}>
                        <button
                          type="button"
                          className={css.dhPillActionBtn}
                          onClick={() => openAvatarPreview(activeAvatar, true)}
                        >
                          放大预览
                        </button>
                        <button
                          type="button"
                          className={css.dhSaveAvatarPrimaryBtn}
                          disabled={dhSavingAvatar || dhFusing || dhUpscaling}
                          onClick={() => { void handleSaveFusedAsAvatar() }}
                        >
                          {dhSavingAvatar ? '保存中…' : '+ 存为我的形象'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* 1:1 更换背景 / 更换服装 弹窗 */}
              {dhEditModal && (() => {
                const isBg = dhEditModal === 'bg'
                const list = isBg ? bgLibraryList : outfitLibraryList
                const canApply = dhModalTab === 'library'
                  ? Boolean(dhModalPickedId)
                  : dhModalTab === 'upload'
                    ? Boolean(dhModalUploadDataUrl)
                    : Boolean(dhModalCustomText.trim())
                const pickedPresetItem = list.find(x => x.id === dhModalPickedId)
                const footerHint = dhFuseError
                  ? dhFuseError
                  : dhFusing
                    ? (isBg ? 'AI 正在将背景自然融合到当前形象中（约 15–30 秒）…' : 'AI 正在为当前形象换装（约 15–30 秒）…')
                    : dhModalTab === 'library'
                      ? (pickedPresetItem ? `已选：${pickedPresetItem.name}` : (isBg ? '从素材库里选一张背景' : '从素材库里选一套服装'))
                      : dhModalTab === 'upload'
                        ? (dhModalUploadDataUrl ? `已上传：${dhModalUploadName}` : (isBg ? '上传一张你自己的背景参考图' : '上传一张你自己的服装参考图'))
                        : (dhModalCustomText.trim() ? '将按你的文字描述生成融合效果' : (isBg ? '用文字描述你想要的背景场景' : '用文字描述你想换的服装穿搭'))

                return (
                  <div className={css.dhModalBackdrop} onClick={() => { if (!dhFusing) setDhEditModal(null) }}>
                    <div className={css.dhModalCard} onClick={e => e.stopPropagation()}>
                      <input
                        ref={dhModalFileInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        style={{ display: 'none' }}
                        onChange={e => {
                          const f = e.target.files?.[0]
                          e.target.value = ''
                          if (f) handleDhModalFilePick(f)
                        }}
                      />
                      <div className={css.dhModalHead}>
                        <div>
                          <div className={css.dhModalEyebrow}>
                            <span className={css.dhDot} />
                            <span>图片数字人</span>
                            <span className={css.dhModalEyebrowEn}>{isBg ? 'BACKGROUND' : 'OUTFIT'}</span>
                          </div>
                          <h3 className={css.dhModalTitle}>{isBg ? '让形象更贴合场景' : '给形象换一身衣服'}</h3>
                          <p className={css.dhModalSub}>五官、发型与姿态会尽量保持不变</p>
                        </div>
                        <button
                          type="button"
                          className={css.dhCircleBtn}
                          disabled={dhFusing}
                          onClick={() => setDhEditModal(null)}
                        >
                          ×
                        </button>
                      </div>

                      <div className={css.dhModalBody}>
                        <div className={css.dhModalPreviewCol}>
                          <div
                            className={css.dhModalPreviewFrame}
                            style={{ cursor: activeDisplayCover ? 'zoom-in' : 'default' }}
                            onClick={() => { if (activeDisplayCover) openAvatarPreview(activeAvatar, true) }}
                          >
                            <span className={css.dhModalPreviewBadge}>
                              {ov.fusedAvatarUrl ? '效果图 · 已用于本次生成' : '当前形象'}
                            </span>
                            {activeDisplayCover ? (
                              <img src={activeDisplayCover} alt={activeAvatar?.name || '当前形象'} className={css.dhModalPreviewImg} />
                            ) : (
                              <div className={css.dhPortraitFallback}>{(activeAvatar?.name || '人').slice(0, 1)}</div>
                            )}
                            {dhFusing && (
                              <div className={css.dhModalFusingMask}>
                                <div className={css.dhModalFusingSpinner} />
                                <span>AI 正在融合效果…</span>
                              </div>
                            )}
                          </div>
                          {ov.fusedAvatarUrl && (
                            <div className={css.dhModalSaveBar}>
                              <button
                                type="button"
                                className={css.dhModalSaveAvatarBtn}
                                disabled={dhSavingAvatar || dhFusing}
                                onClick={() => { void handleSaveFusedAsAvatar() }}
                              >
                                {dhSavingAvatar ? '保存中…' : '+ 存为我的形象'}
                              </button>
                              <span className={css.dhModalSaveHint}>已自动用于本次视频生成，存入形象库后可长期复用</span>
                            </div>
                          )}
                        </div>

                        <div className={css.dhModalRightCol}>
                          <div className={css.dhModalSegTrack}>
                            <button
                              type="button"
                              className={`${css.dhModalSegBtn} ${dhModalTab === 'library' ? css.dhModalSegBtnActive : ''}`}
                              onClick={() => setDhModalTab('library')}
                            >
                              <span className={css.dhModalSegTitle}>{isBg ? '背景库' : '服装库'}</span>
                              <span className={css.dhModalSegSub}>{isBg ? '挑一张现成场景' : '挑一套现成造型'}</span>
                            </button>
                            <button
                              type="button"
                              className={`${css.dhModalSegBtn} ${dhModalTab === 'upload' ? css.dhModalSegBtnActive : ''}`}
                              onClick={() => setDhModalTab('upload')}
                            >
                              <span className={css.dhModalSegTitle}>{isBg ? '上传背景' : '上传服装'}</span>
                              <span className={css.dhModalSegSub}>用自己的图片</span>
                            </button>
                            <button
                              type="button"
                              className={`${css.dhModalSegBtn} ${dhModalTab === 'custom' ? css.dhModalSegBtnActive : ''}`}
                              onClick={() => setDhModalTab('custom')}
                            >
                              <span className={css.dhModalSegTitle}>自定义</span>
                              <span className={css.dhModalSegSub}>用文字描述</span>
                            </button>
                          </div>

                          {dhModalTab === 'library' && (
                            dhStyleLibLoading && !list.length ? (
                              <div className={css.dhModalGrid}>
                                {Array.from({ length: 8 }).map((_, idx) => (
                                  <div key={idx} className={css.dhModalTileSkeleton} />
                                ))}
                              </div>
                            ) : list.length > 0 ? (
                              <div className={css.dhModalGrid}>
                                {list.map(item => {
                                  const selected = dhModalPickedId === item.id
                                  return (
                                    <button
                                      key={item.id}
                                      type="button"
                                      className={`${css.dhModalTile} ${isBg ? css.dhModalTileBg : css.dhModalTileOutfit} ${selected ? css.dhModalTileActive : ''}`}
                                      onClick={() => setDhModalPickedId(item.id)}
                                    >
                                      <img
                                        src={item.url}
                                        alt={item.name}
                                        loading="lazy"
                                        className={isBg ? css.dhModalTileImg : css.dhModalTileImgContain}
                                      />
                                      <span className={css.dhModalTilePill}>{item.name}</span>
                                      {selected && <span className={css.dhModalTileCheck}>✓</span>}
                                    </button>
                                  )
                                })}
                              </div>
                            ) : (
                              <div className={css.dhModalEmptyLib}>
                                <strong>{dhStyleLibError || (isBg ? '公共背景库暂无素材' : '公共服装库暂无素材')}</strong>
                                <span>可直接上传参考图，或切换到「自定义」用文字描述效果</span>
                                <div className={css.dhModalEmptyActions}>
                                  <button type="button" className={css.dhPillActionBtn} onClick={() => { void loadDhStyleLibrary(run?.spaceId || selectedSpaceId, true) }}>
                                    重新拉取素材库
                                  </button>
                                  <button type="button" className={css.dhPillActionBtn} onClick={() => setDhModalTab('upload')}>
                                    {isBg ? '上传背景' : '上传服装'}
                                  </button>
                                </div>
                              </div>
                            )
                          )}

                          {dhModalTab === 'upload' && (
                            <div className={css.dhModalUploadBox} onClick={() => dhModalFileInputRef.current?.click()}>
                              {dhModalUploadDataUrl ? (
                                <div className={css.dhModalUploadPreviewWrap}>
                                  <img src={dhModalUploadDataUrl} alt={dhModalUploadName} className={css.dhModalUploadPreviewImg} />
                                  <div className={css.dhModalUploadMeta}>
                                    <strong>{dhModalUploadName}</strong>
                                    <span>点击重新选择图片</span>
                                  </div>
                                </div>
                              ) : (
                                <>
                                  <span className={css.dhAddPlus}>+</span>
                                  <strong className={css.dhModalUploadTitle}>{isBg ? '点击上传背景图片' : '点击上传服装图片'}</strong>
                                  <span className={css.dhModalUploadHint}>支持 JPG / PNG / WebP，AI 会自动保留人物五官并融合参考图</span>
                                </>
                              )}
                            </div>
                          )}

                          {dhModalTab === 'custom' && (
                            <div className={css.dhModalCustomBox}>
                              <textarea
                                className={css.dhModalTextarea}
                                placeholder={isBg
                                  ? '例如：现代极简科技感办公室，身后是柔和自然窗光和虚化绿植…'
                                  : '例如：深蓝色修身商务西装外套，内搭纯白圆领 T 恤，干练自然…'}
                                value={dhModalCustomText}
                                onChange={e => setDhModalCustomText(e.target.value)}
                              />
                            </div>
                          )}

                          <div className={css.dhModalFoot}>
                            <span className={dhFuseError ? css.dhModalFootErr : css.dhModalFootHint}>{footerHint}</span>
                            <div className={css.dhModalFootBtns}>
                              <button
                                type="button"
                                className={css.dhModalCancelBtn}
                                disabled={dhFusing}
                                onClick={() => setDhEditModal(null)}
                              >
                                {ov.fusedAvatarUrl ? '完成使用' : '取消'}
                              </button>
                              <button
                                type="button"
                                className={css.dhModalConfirmBtn}
                                disabled={dhFusing || !canApply}
                                onClick={() => { void handleConfirmDhModal() }}
                              >
                                {dhFusing ? '融合中…' : (isBg ? '替换背景' : '替换服装')}
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )
              })()}

              {/* 形象大图预览弹窗 */}
              {dhPreviewAvatar && (() => {
                const canCompare = Boolean(dhPreviewAvatar.isFused && dhPreviewAvatar.originalUrl && dhPreviewAvatar.originalUrl !== dhPreviewAvatar.imageUrl)
                const displayUrl = (canCompare && dhPreviewMode === 'original') ? (dhPreviewAvatar.originalUrl || dhPreviewAvatar.imageUrl) : dhPreviewAvatar.imageUrl
                return (
                  <div className={css.dhLightboxBackdrop} onClick={() => setDhPreviewAvatar(null)}>
                    <div className={css.dhLightboxCard} onClick={e => e.stopPropagation()}>
                      <div className={css.dhLightboxHead}>
                        <div className={css.dhLightboxTitleWrap}>
                          {dhRenamingAvatarId === dhPreviewAvatar.avatarId ? (
                            <input
                              type="text"
                              className={css.dhLightboxRenameInput}
                              value={dhRenameDraft}
                              maxLength={32}
                              autoFocus
                              onFocus={e => e.currentTarget.select()}
                              onChange={e => setDhRenameDraft(e.target.value)}
                              onBlur={() => { void commitRenameAvatar(dhPreviewAvatar.avatarId, dhPreviewAvatar.name) }}
                              onKeyDown={e => {
                                if (e.key === 'Enter') {
                                  e.preventDefault()
                                  e.currentTarget.blur()
                                } else if (e.key === 'Escape') {
                                  e.preventDefault()
                                  setDhRenamingAvatarId('')
                                }
                              }}
                            />
                          ) : (
                            <>
                              <strong className={css.dhLightboxTitle}>{dhPreviewAvatar.name}</strong>
                              <button
                                type="button"
                                className={css.dhLightboxRenameBtn}
                                title="修改形象名称"
                                onClick={() => startRenameAvatar(dhPreviewAvatar.avatarId, dhPreviewAvatar.name)}
                              >
                                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                                  <path d="M12 20h9" />
                                  <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                                </svg>
                                改名
                              </button>
                            </>
                          )}
                          {dhPreviewAvatar.tags && dhPreviewAvatar.tags.length > 0 && (
                            <div className={css.dhLightboxTags}>
                              {dhPreviewAvatar.tags.map((t, i) => (
                                <span key={i} className={css.dhLightboxTag}>{t}</span>
                              ))}
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          className={css.dhCircleBtn}
                          onClick={() => setDhPreviewAvatar(null)}
                        >
                          ×
                        </button>
                      </div>

                      <div className={css.dhLightboxImgWrap}>
                        <img src={displayUrl} alt={dhPreviewAvatar.name} className={css.dhLightboxImg} />
                      </div>

                      <div className={css.dhLightboxFoot}>
                        {canCompare ? (
                          <div className={css.dhLightboxSwitch}>
                            <button
                              type="button"
                              className={`${css.dhLightboxSwitchBtn} ${dhPreviewMode === 'fused' ? css.dhLightboxSwitchBtnActive : ''}`}
                              onClick={() => setDhPreviewMode('fused')}
                            >
                              效果图
                            </button>
                            <button
                              type="button"
                              className={`${css.dhLightboxSwitchBtn} ${dhPreviewMode === 'original' ? css.dhLightboxSwitchBtnActive : ''}`}
                              onClick={() => setDhPreviewMode('original')}
                            >
                              原图对比
                            </button>
                          </div>
                        ) : (
                          <span className={css.dhLightboxHint}>点击空白处或右上角关闭预览</span>
                        )}
                        <div className={css.dhLightboxActions}>
                          {dhPreviewAvatar.isFused && (
                            <button
                              type="button"
                              className={css.dhSaveAvatarPrimaryBtn}
                              disabled={dhSavingAvatar}
                              onClick={() => { void handleSaveFusedAsAvatar(dhPreviewAvatar.imageUrl) }}
                            >
                              {dhSavingAvatar ? '保存中…' : '+ 存为我的形象'}
                            </button>
                          )}
                          <button
                            type="button"
                            className={css.dhModalCancelBtn}
                            onClick={() => setDhPreviewAvatar(null)}
                          >
                            关闭
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )
              })()}

              {/* Bottom Centered Hero Dark Pill CTA */}
              <div className={css.dhHeroCtaWrap}>
                <button
                  type="button"
                  className={css.dhHeroCtaBtn}
                  disabled={busy || dhFusing || dhUpscaling || dhSavingAvatar || dhVideoUploading || dhPhotoUploading || !activeAvatar}
                  onClick={() => {
                    const finalOverride = activeAvatar
                      ? {
                          ...ov,
                          avatarId: activeAvatar.id,
                          templateId: 'T4',
                          maxAvatarModel: activeMaxModel,
                          xproModel: activeXproModel,
                        }
                      : ov
                    setDirectorOverride(finalOverride)
                    void handleConfirmStep(3, {
                      skipStep4Review: true,
                      overrideDirector: finalOverride,
                    })
                  }}
                >
                  <span className={css.dhHeroCtaSpacer} aria-hidden="true" />
                  <span className={css.dhHeroCtaText}>
                    <span className={css.dhHeroCtaTitle}>{ctaTitle}</span>
                    <span className={css.dhHeroCtaSub}>{ctaMetaParts.join(' · ')}</span>
                  </span>
                  <span className={css.voiceNextArrowBox}>→</span>
                </button>
              </div>
            </div>
          )
        })()}

        {/* Step 4 Content: Flexible Editable Script + Word Count / Estimated Duration */}
        {step.index === 4 && run.scriptResult && (
          <>
            <div className={css.metricsBar}>
              <span>共 <strong>{liveScriptStats.segs.length}</strong> 段 · 全片 <strong>{liveScriptStats.totalWords}</strong> 字 · 预计时长 <strong>约 {liveScriptStats.totalEstSec} 秒</strong></span>
              <span>可自由改标题、改文案或增删段落，也可以点「打回修改」让 AI 按你的结构重写</span>
            </div>
            {liveScriptStats.warning && (
              <div className={css.pacingWarn}>{liveScriptStats.warning}</div>
            )}
            <div className={css.scriptList}>
              {liveScriptStats.segs.map((seg, idx) => (
                <div key={idx} className={css.scriptSeg}>
                  <div className={css.scriptSegHead}>
                    {isReview ? (
                      <input
                        type="text"
                        className={css.scriptPartInput}
                        value={seg.part}
                        onChange={e => {
                          const val = e.target.value
                          setDraftSegments(prev => prev.map((item, i) => (i === idx ? { ...item, part: val } : item)))
                        }}
                      />
                    ) : (
                      <span className={css.scriptPart}>{seg.part}</span>
                    )}
                    <div className={css.footRight}>
                      <span className={css.scriptStat}>{seg.words} 字 · 约 {seg.estSec} 秒</span>
                      {isReview && liveScriptStats.segs.length > 1 && (
                        <button
                          type="button"
                          className={css.linkBtn}
                          onClick={() => setDraftSegments(prev => prev.filter((_, i) => i !== idx))}
                        >
                          删除
                        </button>
                      )}
                    </div>
                  </div>
                  {isReview ? (
                    <input
                      type="text"
                      className={css.scriptVisualInput}
                      value={seg.visual}
                      placeholder="画面呈现提示…"
                      onChange={e => {
                        const val = e.target.value
                        setDraftSegments(prev => prev.map((item, i) => (i === idx ? { ...item, visual: val } : item)))
                      }}
                    />
                  ) : (
                    <div className={css.scriptVisual}>画面：{seg.visual}</div>
                  )}
                  {isReview ? (
                    <textarea
                      className={css.scriptInput}
                      value={seg.text}
                      onChange={e => {
                        const val = e.target.value
                        setDraftSegments(prev => prev.map((item, i) => (i === idx ? { ...item, text: val } : item)))
                      }}
                    />
                  ) : (
                    <div className={css.kvVal}>{seg.text}</div>
                  )}
                </div>
              ))}
            </div>
            {isReview && (
              <div style={{ marginBottom: 14 }}>
                <button
                  type="button"
                  className={css.btnGhost}
                  onClick={() => setDraftSegments(prev => [
                    ...prev,
                    { part: `第 ${prev.length + 1} 段`, visual: '同屏逐字出现', text: '', words: 0, estSec: 3 },
                  ])}
                >
                  + 新增一段
                </button>
              </div>
            )}
            {(() => {
              const dp = run.directorPlan
              const ov = directorOverride || (dp ? {
                avatarId: dp.avatarId || run.companySnapshot.avatarId || '',
                templateId: dp.templateId,
                audioMode: dp.audio.mode,
                voiceOptionId: dp.audio.voiceOptionId || '',
                bgmId: dp.audio.bgmId || '',
                presetId: dp.publicAssets?.presetId || '',
                fontId: dp.publicAssets?.fontId || '',
                outroId: dp.publicAssets?.outroId || '',
              } : null)
              if (!dp && !ov) return null
              const allowedTemplates = (catalog?.templates || []).filter(
                t => run.companySnapshot.hasDigitalHuman || t.route === 'animation',
              )
              const selectedTpl = allowedTemplates.find(t => t.id === ov?.templateId)
              const isDhTpl = selectedTpl ? selectedTpl.route !== 'animation' : (dp?.route !== 'animation')
              const curAudioMode = ov?.audioMode || dp?.audio.mode || 'voice_with_bgm'
              const audioModeLabel = (catalog?.audioModes?.find(m => m.id === curAudioMode)?.label) || dp?.spec || '人声配音 + 轻柔 BGM'
              const voiceLabel = (catalog?.voices?.find(v => v.id === ov?.voiceOptionId)?.name) || dp?.audio.voiceName || run.companySnapshot.voiceName || '默认音色'
              const bgmLabel = (catalog?.bgms?.find(b => b.id === ov?.bgmId)?.name) || dp?.audio.bgmName || '自动配乐'
              return (
                <div style={{ marginBottom: 14 }}>
                  <div className={css.collapseBar}>
                    <span>
                      配音与视觉包装：{audioModeLabel}
                      {curAudioMode !== 'bgm_only' ? ` · ${voiceLabel}` : ''}
                      {curAudioMode !== 'voice_only' ? ` · ${bgmLabel}` : ''}
                    </span>
                    <button
                      type="button"
                      className={css.btnGhostSm}
                      onClick={() => setShowStep4Packaging(v => !v)}
                    >
                      {showStep4Packaging ? '收起' : '调整配音 / 视觉包装'}
                    </button>
                  </div>
                  {showStep4Packaging && (
                    <div className={css.kvList} style={{ marginTop: 10 }}>
                      <div className={css.kvRow}>
                        <span className={css.kvKey}>音频方案</span>
                        <span className={css.kvVal}>
                          {isReview && ov && (catalog?.audioModes?.length || 0) > 0 ? (
                            <select
                              className={css.select}
                              value={curAudioMode}
                              onChange={e => setDirectorOverride({ ...ov, audioMode: e.target.value })}
                            >
                              {(catalog?.audioModes || []).filter(m => !isDhTpl || m.id !== 'bgm_only').map(m => (
                                <option key={m.id} value={m.id}>{m.label}</option>
                              ))}
                            </select>
                          ) : audioModeLabel}
                        </span>
                      </div>
                      {curAudioMode !== 'bgm_only' && (
                        <div className={css.kvRow}>
                          <span className={css.kvKey}>配音音色</span>
                          <span className={css.kvVal}>
                            {isReview && ov && (catalog?.voices?.length || 0) > 0 ? (
                              <select
                                className={css.select}
                                value={ov.voiceOptionId || catalog?.voices?.[0]?.id || ''}
                                onChange={e => setDirectorOverride({ ...ov, voiceOptionId: e.target.value })}
                              >
                                {(catalog?.voices || []).map(v => (
                                  <option key={v.id} value={v.id}>{v.name}</option>
                                ))}
                              </select>
                            ) : voiceLabel}
                          </span>
                        </div>
                      )}
                      {curAudioMode !== 'voice_only' && (
                        <div className={css.kvRow}>
                          <span className={css.kvKey}>背景音乐</span>
                          <span className={css.kvVal}>
                            {isReview && ov && (catalog?.bgms?.length || 0) > 0 ? (
                              <div className={css.bgmInlineRow}>
                                <select
                                  className={css.select}
                                  value={ov.bgmId || catalog?.bgms?.[0]?.id || ''}
                                  onChange={e => setDirectorOverride({ ...ov, bgmId: e.target.value })}
                                >
                                  {(catalog?.bgms || []).map(b => (
                                    <option key={b.id} value={b.id}>{b.name}（{b.note}）</option>
                                  ))}
                                </select>
                                <button
                                  type="button"
                                  className={css.btnGhostSm}
                                  onClick={() => toggleBgmPreview(ov.bgmId || catalog?.bgms?.[0]?.id || '')}
                                >
                                  {playingBgmId === (ov.bgmId || catalog?.bgms?.[0]?.id || '') ? '停止' : '试听'}
                                </button>
                                <button
                                  type="button"
                                  className={css.btnGhostSm}
                                  disabled={bgmUploading}
                                  onClick={() => triggerBgmUpload(true)}
                                >
                                  {bgmUploading ? '上传中…' : '上传 BGM'}
                                </button>
                                <button
                                  type="button"
                                  className={css.linkBtn}
                                  onClick={() => (onOpenPublicAssets ? onOpenPublicAssets() : setBgmManagerOpen(v => !v))}
                                >
                                  管理曲库
                                </button>
                              </div>
                            ) : bgmLabel}
                          </span>
                        </div>
                      )}
                      <div className={css.kvRow}>
                        <span className={css.kvKey}>视觉色卡</span>
                        <span className={css.kvVal}>
                          {isReview && ov ? (
                            <div className={css.bgmInlineRow}>
                              <select
                                className={css.select}
                                value={ov.presetId}
                                onChange={e => setDirectorOverride({ ...ov, presetId: e.target.value })}
                              >
                                <option value="">跟随模板默认配色</option>
                                {(catalog?.presets || []).map(p => (
                                  <option key={p.id} value={p.id}>{p.name}{p.note ? `（${p.note.slice(0, 14)}）` : ''}</option>
                                ))}
                              </select>
                              {onOpenPublicAssets && (
                                <button type="button" className={css.linkBtn} onClick={onOpenPublicAssets}>
                                  去公共素材库
                                </button>
                              )}
                            </div>
                          ) : (
                            dp?.publicAssets?.presetName || '跟随模板默认配色'
                          )}
                        </span>
                      </div>
                      <div className={css.kvRow}>
                        <span className={css.kvKey}>字幕字体</span>
                        <span className={css.kvVal}>
                          {isReview && ov ? (
                            <select
                              className={css.select}
                              value={ov.fontId}
                              onChange={e => setDirectorOverride({ ...ov, fontId: e.target.value })}
                            >
                              <option value="">系统默认无衬线字体</option>
                              {(catalog?.fonts || []).map(f => (
                                <option key={f.id} value={f.id}>{f.name}</option>
                              ))}
                            </select>
                          ) : (
                            dp?.publicAssets?.fontName || '系统默认字体'
                          )}
                        </span>
                      </div>
                      <div className={css.kvRow}>
                        <span className={css.kvKey}>片尾落版</span>
                        <span className={css.kvVal}>
                          {isReview && ov ? (
                            <select
                              className={css.select}
                              value={ov.outroId}
                              onChange={e => setDirectorOverride({ ...ov, outroId: e.target.value })}
                            >
                              <option value="">不附加片尾</option>
                              {(catalog?.introOutros || []).map(o => (
                                <option key={o.id} value={o.id}>{o.name}（{o.mediaType === 'image' ? '静态尾帧 2.5s' : '视频片尾'}）</option>
                              ))}
                            </select>
                          ) : (
                            dp?.publicAssets?.outroName || '不附加片尾'
                          )}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              )
            })()}
          </>
        )}

        {/* Step 5 Content: Render Progress / Failure Fallback */}
        {step.index === 5 && (
          <div className={css.kvList}>
            <div className={css.kvRow}>
              <span className={css.kvKey}>渲染状态</span>
              <span className={css.kvVal}>
                {run.renderResult?.subStep || step.detail || '等待脚本确认后开始渲染'}
                {step.status === 'running' && run.renderResult?.progress ? `（${run.renderResult.progress}%）` : ''}
              </span>
            </div>
            {run.renderResult?.audioNote && (
              <div className={css.kvRow}>
                <span className={css.kvKey}>配音说明</span>
                <span className={css.kvVal}>{run.renderResult.audioNote}</span>
              </div>
            )}
          </div>
        )}

        {/* Step 6 Content: Real 9:16 Video Preview + v1/v2 Switcher + 3-Platform Copy */}
        {step.index === 6 && run.versions.length > 0 && (
          <div className={css.previewGrid}>
            <div className={css.phoneWrap}>
              <div className={css.phoneFrame}>
                {videoSrc && (
                  <video
                    key={videoSrc}
                    className={css.videoEl}
                    src={videoSrc}
                    controls
                    playsInline
                    preload="metadata"
                  />
                )}
              </div>
              {activeVer && (() => {
                const curIdx = run.versions.findIndex(v => v.version === activeVer.version)
                const latestVer = run.versions[run.versions.length - 1]?.version
                return (
                  <div className={css.dhVerDock}>
                    {run.versions.length > 1 && (
                      <>
                        <div className={css.dhVerDockHead}>
                          <div className={css.dhVerDockTitleWrap}>
                            <span className={css.dhVerDockLabel}>成片版本</span>
                            <span className={css.dhVerCountBadge}>共 {run.versions.length} 版</span>
                          </div>
                          <div className={css.dhVerStepBtns}>
                            <button
                              type="button"
                              className={css.dhVerStepBtn}
                              disabled={curIdx <= 0}
                              title="上一版"
                              onClick={() => curIdx > 0 && setSelectedVersion(run.versions[curIdx - 1].version)}
                            >
                              ‹
                            </button>
                            <button
                              type="button"
                              className={css.dhVerStepBtn}
                              disabled={curIdx < 0 || curIdx >= run.versions.length - 1}
                              title="下一版"
                              onClick={() => curIdx >= 0 && curIdx < run.versions.length - 1 && setSelectedVersion(run.versions[curIdx + 1].version)}
                            >
                              ›
                            </button>
                          </div>
                        </div>
                        <div className={css.dhVerGrid}>
                          {run.versions.map(v => {
                            const isOn = activeVer.version === v.version
                            const isLatest = v.version === latestVer
                            return (
                              <button
                                key={v.version}
                                type="button"
                                title={`${v.label}（${v.durationSec}s）`}
                                className={`${css.dhVerChip} ${isOn ? css.dhVerChipActive : ''}`}
                                onClick={() => setSelectedVersion(v.version)}
                              >
                                <span>{v.version}</span>
                                {isLatest && !isOn && <span className={css.dhVerLatestDot} />}
                              </button>
                            )
                          })}
                        </div>
                      </>
                    )}
                    <div className={`${css.dhVerMetaRow} ${run.versions.length > 1 ? css.dhVerMetaRowDivider : ''}`}>
                      <span className={css.dhVerMetaLabel} title={activeVer.routeLabel + (activeVer.note ? ` · ${activeVer.note}` : '')}>
                        {activeVer.routeLabel}
                      </span>
                      <span className={css.dhVerMetaSpecs}>
                        {activeVer.durationSec}s · {(activeVer.sizeBytes / 1024 / 1024).toFixed(1)} MB
                      </span>
                    </div>
                  </div>
                )
              })()}
            </div>

            {run.copyResult && (
              <div className={css.copyPanel}>
                <div className={css.segRow}>
                  {([
                    ['douyin', '抖音文案'],
                    ['xiaohongshu', '小红书文案'],
                    ['shipinhao', '视频号文案'],
                  ] as Array<[CopyPlatform, string]>).map(([k, label]) => (
                    <button
                      key={k}
                      type="button"
                      className={copyTab === k ? `${css.segBtn} ${css.segBtnActive}` : css.segBtn}
                      onClick={() => setCopyTab(k)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className={css.copyBox}>
                  <div className={css.copyTitle}>{run.copyResult[copyTab].title}</div>
                  <div className={css.copyBody}>{run.copyResult[copyTab].body}</div>
                  <div className={css.tagRow}>
                    {run.copyResult[copyTab].tags.map((t, i) => (
                      <span key={i} className={css.tag}>#{t.replace(/^#/, '')}</span>
                    ))}
                  </div>
                  <div className={css.footRight}>
                    <button
                      type="button"
                      className={css.btnGhost}
                      onClick={() => {
                        const c = run.copyResult![copyTab]
                        void copyText(`${c.title}\n\n${c.body}\n\n${c.tags.map(t => `#${t.replace(/^#/, '')}`).join(' ')}`, '发布文案')
                      }}
                    >
                      复制当前平台文案
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Inline Universal Revision Box */}
        {renderRevisionBox(step.index)}

        {/* Post-import loop banner */}
        {step.index === 6 && run.importedWorkId && (
          <div className={css.doneBanner}>
            <span>成片已正式入库到「{run.companyName}」成片库（{run.activeVersion || 'v1'}）</span>
            <div className={css.footRight}>
              {run.importedLocalPath && (
                <button
                  type="button"
                  className={css.btnGhost}
                  onClick={() => { void handleOpenLocalFile(run.importedLocalPath) }}
                >
                  打开本地文件
                </button>
              )}
              {onOpenWorks && (
                <button
                  type="button"
                  className={css.btnPrimary}
                  onClick={() => onOpenWorks(run.spaceId)}
                >
                  去成片库查看
                </button>
              )}
            </div>
          </div>
        )}

        {/* Step Footer Actions (hidden for Step 3 review which has its own hero CTA) */}
        {(isReview || isFailed) && !(step.index === 3 && isReview) && (
          <div className={css.stepFoot}>
            <div className={css.fieldHint}>
              {step.index === 6
                ? '预览满意后点击确认入库；如需调整形象或配音，可返回上一步。'
                : isFailed
                  ? '可重试当前步骤，或切换降级路线继续。'
                  : '确认无误后推进下一步；有意见直接点击打回修改。'}
            </div>
            <div className={css.footRight}>
              {isFailed && (
                <>
                  {step.index === 5 && run.renderResult?.fallbackAvailable && (
                    <button
                      type="button"
                      className={css.btnGhost}
                      disabled={busy}
                      onClick={() => { void handleRetryStep(5, 'animation') }}
                    >
                      改用纯代码动画渲染
                    </button>
                  )}
                  <button
                    type="button"
                    className={css.btnPrimary}
                    disabled={busy}
                    onClick={() => { void handleRetryStep(step.index) }}
                  >
                    {busy ? '重试中…' : '重试当前步骤'}
                  </button>
                </>
              )}
              {isReview && (
                <>
                  {step.index < 6 ? (
                    <>
                      <button
                        type="button"
                        className={css.btnGhost}
                        disabled={busy}
                        onClick={() => {
                          setRevOpenStep(revOpenStep === step.index ? null : step.index)
                          setRevPlan(null)
                        }}
                      >
                        打回修改
                      </button>
                      <button
                        type="button"
                        className={css.btnPrimary}
                        disabled={busy}
                        onClick={() => { void handleConfirmStep(step.index) }}
                      >
                        {busy ? '推进中…' : step.index === 2 ? '确认选题，选择模板' : step.index === 3 ? '确认模板，生成脚本' : '确认脚本，开始渲染'}
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        className={css.btnGhost}
                        disabled={busy}
                        onClick={() => { launchVideoWithVoiceover(false, run) }}
                      >
                        上一步
                      </button>
                      <button
                        type="button"
                        className={css.btnPrimary}
                        disabled={busy}
                        onClick={() => { void handleImportWork() }}
                      >
                        {busy ? '正在入库…' : `确认入库（${activeVer?.version || 'v1'}）`}
                      </button>
                    </>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </div>
    )
  }

  const doneCount = run ? run.steps.filter(s => s.status === 'done').length : 0
  const pct = run ? Math.round(((doneCount + (run.status === 'running' ? 0.4 : 0)) / 6) * 100) : 0

  return (
    <div className={css.wrap}>
      <input
        ref={bgmFileInputRef}
        type="file"
        accept=".mp3,.wav,.m4a,.aac,.ogg,.flac,audio/*"
        multiple
        style={{ display: 'none' }}
        onChange={e => { void handleUploadBgmFiles(e.target.files) }}
      />

      {/* Top Wizard Breadcrumb: 8-step for template mode, 5/6-step for chat mode */}
      <div className={css.topBar}>
        <div className={css.wizardNav}>
          {(mode === 'post_edit'
            ? ([
                [1, '1 选公司'],
                [2, '2 选方式'],
                [3, '3 导入原片'],
                [4, '4 删废话与标重点'],
                [5, '5 选字幕与画面'],
                [6, '6 派单给 AI'],
                ...((wizardStep === 7 || run?.chatTask?.launchedAt || run?.chatTask?.promptSent) ? ([[7, '7 任务与素材']] as Array<[7, string]>) : []),
              ] as Array<[1 | 2 | 3 | 4 | 5 | 6 | 7, string]>)
            : mode === 'chat'
            ? (chatLaunchFormat === 'pure_anim'
                ? ([
                    [1, '1 选公司'],
                    [2, '2 选方式'],
                    [3, '3 选形态'],
                    [4, '4 说想法'],
                    [6, '5 配音与参数'],
                    ...((wizardStep === 7 || run?.chatTask?.launchedAt || run?.chatTask?.promptSent) ? ([[7, '6 任务与素材']] as Array<[7, string]>) : []),
                  ] as Array<[1 | 2 | 3 | 4 | 5 | 6 | 7, string]>)
                : ([
                    [1, '1 选公司'],
                    [2, '2 选方式'],
                    [3, '3 选形态'],
                    [4, '4 说想法'],
                    [5, '5 选数字人'],
                    [6, '6 配音与参数'],
                    ...((wizardStep === 7 || run?.chatTask?.launchedAt || run?.chatTask?.promptSent) ? ([[7, '7 任务与素材']] as Array<[7, string]>) : []),
                  ] as Array<[1 | 2 | 3 | 4 | 5 | 6 | 7, string]>))
            : ([
                [1, '1 选公司'],
                [2, '2 选方式'],
                [3, '3 录主题'],
                [4, track === 'clone' ? '4 写文案' : '4 出选题'],
                [5, '5 配音合成'],
                [6, '6 生成数字人'],
                [7, '7 剪辑模板'],
                [8, '8 标题与封面'],
              ] as Array<[1 | 2 | 3 | 4 | 5 | 6 | 7 | 8, string]>)
          ).map(([idx, label]) => (
            <button
              key={idx}
              type="button"
              disabled={mode === 'template' && ((idx === 6 && !run) || (idx === 7 && (!run || !run.versions?.length)))}
              className={[
                css.wizardStep,
                wizardStep === idx ? css.wizardStepActive : '',
                wizardStep > idx ? css.wizardStepDone : '',
              ].filter(Boolean).join(' ')}
              onClick={() => {
                if (mode === 'post_edit') {
                  setWizardStep(idx)
                  return
                }
                if (mode === 'chat') {
                  if ((idx === 5 || idx === 6) && selectedCompany?.id) void reloadCatalog(selectedCompany.id)
                  if (idx === 6) void loadVoiceoverAssets()
                  setWizardStep(idx)
                  return
                }
                if (run && idx >= 3 && idx <= 5) {
                  hydrateWizardFromRun(run)
                }
                if (idx === 7) {
                  if (run && run.versions?.length) enterPostEditStep(run)
                  return
                }
                if (idx === 8) {
                  void enterCoverStep()
                  return
                }
                if (idx === 4 && track === 'clone') {
                  if (copyPreview || copyGenProgress || run?.customCopy?.body || run?.scriptResult?.segments?.length) {
                    setTopicSubStep(4)
                    setWizardStep(4)
                  }
                  return
                }
                if (idx === 4) {
                  const hasRunTopicOrCopy = Boolean(run?.customCopy?.body || run?.scriptResult?.segments?.length || run?.topicResult?.title)
                  if (hasRunTopicOrCopy) {
                    setTopicSubStep(4)
                    setWizardStep(4)
                    return
                  }
                  if (!researchData && !researchLoading) {
                    enterTopicResearchStep()
                    return
                  }
                  setWizardStep(4)
                  return
                }
                if (idx === 5) {
                  if (run && (!voiceoverScript.trim() || !voiceoverResult)) {
                    returnToStep5FromRun(run)
                    return
                  }
                  void enterVoiceoverStep()
                  return
                }
                if (idx <= 5 || run) setWizardStep(idx)
              }}
            >
              {label}
            </button>
          ))}
        </div>
        {run && mode === 'template' && (wizardStep === 6 || wizardStep === 7 || wizardStep === 8) && (
          <div className={css.footRight}>
            <button
              type="button"
              className={css.btnGhost}
              onClick={() => { setWizardStep(1); setRun(null); setNotice(''); setError('') }}
            >
              新建一条视频
            </button>
          </div>
        )}
      </div>

      {/* Lightweight BGM Library Manager Drawer */}
      {bgmManagerOpen && (
        <div className={css.bgmPanel}>
          <div className={css.bgmPanelHead}>
            <div>
              <div className={css.bgmPanelTitle}>本机背景音乐库（共 {catalog?.bgms?.length || 0} 首）</div>
              <div className={css.bgmPanelSub}>
                目录：{catalog?.bgmShelfDir || '~/.dsh/music'} · 支持 .mp3 / .wav / .m4a / .aac / .ogg / .flac，上传后第 3 步与 AI 导演会自动识别
              </div>
            </div>
            <div className={css.footRight}>
              <button
                type="button"
                className={css.btnGhostSm}
                disabled={bgmUploading}
                onClick={() => triggerBgmUpload(Boolean(run && run.currentStep === 3 && run.status === 'awaiting_review'))}
              >
                {bgmUploading ? '上传中…' : '上传音频'}
              </button>
              <button
                type="button"
                className={css.btnGhostSm}
                onClick={() => { void handleOpenBgmFolder() }}
              >
                打开曲库文件夹
              </button>
              <button
                type="button"
                className={css.btnGhostSm}
                onClick={() => { void reloadCatalog() }}
              >
                刷新
              </button>
              <button
                type="button"
                className={css.linkBtn}
                onClick={() => { stopBgmPreview(); setBgmManagerOpen(false) }}
              >
                关闭
              </button>
            </div>
          </div>
          <div className={css.bgmList}>
            {(catalog?.bgms || []).map(b => {
              const isPlaying = playingBgmId === b.id
              const isPicked = Boolean(directorOverride && directorOverride.bgmId === b.id)
              const sizeLabel = b.sizeBytes ? `${(b.sizeBytes / 1024 / 1024).toFixed(1)} MB` : ''
              return (
                <div key={b.id} className={css.bgmRow}>
                  <div className={css.bgmRowMeta}>
                    <span className={css.bgmRowName}>{b.name}</span>
                    <span className={b.source === 'builtin' ? css.assetTag : `${css.assetTag} ${css.assetTagReady}`}>
                      {b.source === 'builtin' ? '内置' : '本机曲库'}
                    </span>
                    <span className={css.bgmRowNote}>
                      {b.note}{sizeLabel ? ` · ${sizeLabel}` : ''}
                    </span>
                  </div>
                  <div className={css.footRight}>
                    <button
                      type="button"
                      className={css.btnGhostSm}
                      onClick={() => toggleBgmPreview(b.id)}
                    >
                      {isPlaying ? '停止' : '试听'}
                    </button>
                    {run && run.currentStep === 3 && run.status === 'awaiting_review' && directorOverride && (
                      <button
                        type="button"
                        className={css.btnGhostSm}
                        disabled={isPicked}
                        onClick={() => {
                          setDirectorOverride({ ...directorOverride, bgmId: b.id })
                          setNotice(`已选用背景音乐「${b.name}」`)
                        }}
                      >
                        {isPicked ? '已选用' : '选用'}
                      </button>
                    )}
                    {b.removable && (
                      <button
                        type="button"
                        className={css.linkBtn}
                        onClick={() => { void handleDeleteBgm(b.id, b.name) }}
                      >
                        删除
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Resumable background run banner */}
      {resumableRun && wizardStep < 6 && (
        <div className={css.resumeBar}>
          <div
            className={css.resumeInfo}
            title={`上次未完成任务：${resumableRun.companyName} · ${resumableRun.topicResult?.title || resumableRun.topicInput || '自动选题'}（第 ${resumableRun.currentStep} / 6 步）`}
          >
            <span className={css.resumeDot} aria-hidden="true" />
            <span className={css.resumeText}>
              上次未完成任务：
              <span className={css.resumeTitle}>
                {resumableRun.companyName} · {resumableRun.topicResult?.title || resumableRun.topicInput || '自动选题'}
              </span>
            </span>
            <span className={css.resumeStepBadge}>第 {resumableRun.currentStep} / 6 步</span>
          </div>
          <div className={css.resumeActions}>
            <button
              type="button"
              className={css.btnGhost}
              onClick={() => setResumableRun(null)}
            >
              忽略
            </button>
            <button
              type="button"
              className={css.btnPrimary}
              onClick={() => {
                setRun(resumableRun)
                setSelectedSpaceId(resumableRun.spaceId)
                setReviewMode(resumableRun.reviewMode)
                setMode('template')
                setWizardStep(6)
                setResumableRun(null)
              }}
            >
              继续上次任务
            </button>
          </div>
        </div>
      )}

      {notice && <div className={css.notice}>{notice}</div>}
      {error && <div className={css.errorBox}>{error}</div>}

      {/* STEP 1: Select Company */}
      {wizardStep === 1 && (
        <>
          <div className={css.hero}>
            <h1 className={css.heroTitle}>先选一家公司</h1>
            <p className={css.heroSub}>系统会自动读取该公司的档案卖点、数字人形象与音色状态，决定可用呈现形态。</p>
          </div>

          {loadingCompanies ? (
            <div className={css.notice}>正在读取公司与资产状态…</div>
          ) : companies.length === 0 ? (
            <div className={css.notice}>还没有公司档案，请先在左侧「公司」中创建一家公司。</div>
          ) : (
            <div className={css.companyGrid}>
              {companies.map(comp => {
                const isSel = selectedCompany?.id === comp.id
                return (
                  <div
                    key={comp.id}
                    role="button"
                    tabIndex={0}
                    className={isSel ? `${css.companyCard} ${css.companyCardSelected}` : css.companyCard}
                    onClick={() => {
                      setSelectedSpaceId(comp.id)
                      onSelectSpace?.(comp.id)
                    }}
                    onKeyDown={e => { if (e.key === 'Enter') setSelectedSpaceId(comp.id) }}
                  >
                    <div className={css.companyHead}>
                      <span className={css.companyName}>{comp.name}</span>
                      <span className={comp.hasDigitalHuman ? `${css.assetTag} ${css.assetTagReady}` : css.assetTag}>
                        {comp.hasDigitalHuman ? '已配数字人 · 三形态可选' : '无数字人 · 自动纯动画'}
                      </span>
                    </div>
                    <div className={css.companyDesc}>{comp.summary}</div>
                    <div className={css.companyFoot}>
                      <span>
                        {comp.hasDigitalHuman
                          ? `形象：${comp.avatarName}${comp.hasVoice ? ` · 音色：${comp.voiceName}` : ''}`
                          : '未配置数字人形象'}
                      </span>
                      {!comp.hasDigitalHuman && onOpenIpAssets && (
                        <button
                          type="button"
                          className={css.linkBtn}
                          onClick={e => { e.stopPropagation(); onOpenIpAssets(comp.id) }}
                        >
                          去配数字人
                        </button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}

          <div className={css.actionBar}>
            <span className={css.fieldHint}>
              {selectedCompany ? `已选：${selectedCompany.name}` : '请选择一家公司'}
            </span>
            <button
              type="button"
              className={css.btnPrimary}
              disabled={!selectedCompany}
              onClick={() => {
                void upsertDraftRun({ wizardStep: 2 })
                setWizardStep(2)
              }}
            >
              下一步，选方式
            </button>
          </div>
        </>
      )}

      {/* STEP 2: Select Mode */}
      {wizardStep === 2 && (
        <>
          <div className={css.hero}>
            <h1 className={css.heroTitle}>选择构建方式</h1>
            <p className={css.heroSub}>为「{selectedCompany?.name}」制作视频，想直接走 6 步流水线还是用对话协作？</p>
          </div>

          <div className={css.modeGrid}>
            <button
              type="button"
              className={mode === 'template' ? `${css.modeCard} ${css.modeCardSelected}` : css.modeCard}
              onClick={() => setMode('template')}
            >
              <span className={css.modeEyebrow}>推荐 · 一站式出片</span>
              <span className={css.modeTitle}>模板化生视频</span>
              <span className={css.modeDesc}>按 6 步标准化流水线自动完成：读资产 → 融合热点 → Agent 选形态 → 写脚本 → 渲染成片 → 预览审核入库。</span>
              <ul className={css.modeList}>
                <li>支持「审核模式」逐步把关，也支持「自动模式」直出预览</li>
                <li>每一步均可打回输入意见，AI 出修改方案确认后再重做</li>
                <li>成片入库前强制预览，支持 v1 / v2 版本对比</li>
              </ul>
            </button>

            <button
              type="button"
              className={mode === 'chat' ? `${css.modeCard} ${css.modeCardSelected}` : css.modeCard}
              onClick={() => setMode('chat')}
            >
              <span className={css.modeEyebrow}>AI 自由创作 · 形态不设限</span>
              <span className={css.modeTitle}>对话式生视频</span>
              <span className={css.modeDesc}>不走固定模板流程，直接把需求交给软件主 AI 对话：自由做出数字人口播、数字人+动画讲解、纯动画讲解或混剪成片。</span>
              <ul className={css.modeList}>
                <li>支持 4 种自由形态：数字人 / 数字人+动画 / 纯动画讲解 / 自由混剪</li>
                <li>自动注入公司档案、形象与音色 ID，直达主 AI 对话调工具出片</li>
                <li>同时支持一键复制给豆包 / WorkBuddy（含 MCP 控制文档）</li>
              </ul>
            </button>

            <button
              type="button"
              className={mode === 'post_edit' ? `${css.modeCard} ${css.modeCardSelected}` : css.modeCard}
              onClick={() => setMode('post_edit')}
            >
              <span className={css.modeEyebrow}>高频实拍 · 原片直出成片</span>
              <span className={css.modeTitle}>口播原片 AI 精修</span>
              <span className={css.modeDesc}>已经用手机或相机拍好口播视频？直接丢进来：自动去废话卡顿、看图选字幕样式、自由组合图表动画/线上空镜/产品图，一键派单精修。</span>
              <ul className={css.modeList}>
                <li>离线体检原片逐字稿，自动标出疑似口误与高转化金句</li>
                <li>实时 9:16 预览字幕效果，直接叠加「公共素材 · 花字与色卡」品牌色</li>
                <li>图表动画、线上空镜、自拍门店/产品图可多选自由混用</li>
              </ul>
            </button>
          </div>

          <div className={css.actionBar}>
            <button type="button" className={css.btnGhost} onClick={() => setWizardStep(1)}>
              上一步
            </button>
            <button
              type="button"
              className={css.btnPrimary}
              onClick={() => {
                if (mode === 'post_edit') {
                  setWizardStep(3)
                  return
                }
                void upsertDraftRun({ mode, wizardStep: 3 })
                if (mode === 'chat') {
                  setChatLaunchedNotice(false)
                  if (selectedCompany?.id) void reloadCatalog(selectedCompany.id)
                  setWizardStep(3)
                } else {
                  setWizardStep(3)
                }
              }}
            >
              {mode === 'post_edit' ? '下一步，导入原片' : mode === 'chat' ? '下一步，选形态' : '下一步，录主题'}
            </button>
          </div>
        </>
      )}

      {/* POST-EDIT MODE (Steps 3~6 map to 1~4; Step 7 uses unified Task & Assets Board) */}
      {wizardStep >= 3 && wizardStep <= 6 && mode === 'post_edit' && selectedCompany && (
        <TalkingHeadPostEdit
          companyId={selectedCompany.id}
          companyName={selectedCompany.name}
          step={Math.max(1, Math.min(4, wizardStep - 2)) as 1 | 2 | 3 | 4}
          onStepChange={s => setWizardStep((s + 2) as any)}
          onBackToMode={() => setWizardStep(2)}
          onAskAi={onAskAi}
          onTaskUpdated={onTaskUpdated}
          onTaskLaunched={launchedRun => {
            setRun(launchedRun)
            setDraftRunId(launchedRun.id)
            setWizardStep(7)
          }}
          onOpenPublicAssets={onOpenPublicAssets}
        />
      )}

      {/* STEP 3: 录主题（我有主题 / 爆款复刻） */}
      {wizardStep === 3 && mode === 'template' && (
        <>
          <input
            ref={refFileInputRef}
            type="file"
            accept=".mp4,.mov,.webm,.mkv,.m4v,video/*"
            style={{ display: 'none' }}
            onChange={e => { void handleUploadRefVideo(e.target.files?.[0]) }}
          />

          {(() => {
            const isClone = track === 'clone'
            const trackReady =
              !isClone ||
              (cloneSourceType === 'file' && Boolean(refVideo)) ||
              (cloneSourceType === 'url' && Boolean(refUrl.trim()))
            const cloneSourceVideo = {
              title:
                topicInput.trim() ||
                refAnalysis?.scriptDeconstruction?.coreAngle ||
                refAnalysis?.scriptDeconstruction?.hook3s ||
                refVideo?.fileName?.replace(/\.[^.]+$/, '') ||
                '对标爆款视频',
              url: cloneSourceType === 'url' ? refUrl.trim() : '',
              author: refVideo ? '本地上传对标' : '对标爆款链接',
              transcript: refAnalysis?.transcript?.text || '',
              isCloneRef: true,
            }

            return (
              <>
                <div className={`${css.formCard} ${css.topicUnifiedCard}`}>
                  {/* 一级切换：居中胶囊分段开关 */}
                  <div className={css.topicModeSegWrap}>
                    <div className={css.topicModeSegTrack} role="tablist" aria-label="起题方式">
                      <button
                        type="button"
                        role="tab"
                        aria-selected={!isClone}
                        className={!isClone ? `${css.topicModeSegBtn} ${css.topicModeSegBtnActive}` : css.topicModeSegBtn}
                        onClick={() => setTrack('auto')}
                      >
                        <span className={css.topicModeSegDot} />
                        <span>我有主题</span>
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={isClone}
                        className={isClone ? `${css.topicModeSegBtn} ${css.topicModeSegBtnActive}` : css.topicModeSegBtn}
                        onClick={() => {
                          setTrack('clone')
                          if (!cloneSourceType) setCloneSourceType('file')
                        }}
                      >
                        <span className={css.topicModeSegDot} />
                        <span>爆款复刻</span>
                      </button>
                    </div>
                  </div>

                  {/* 二级操作面板：清晰区分当前模式下的具体操作 */}
                  {!isClone ? (() => {
                    const summaryText = selectedCompany?.summary || ''
                    const ideaPool = summaryText.includes('小程序') || summaryText.includes('软件') || summaryText.includes('商城')
                      ? ['小程序软件开发', '实体店私域小程序怎么搭', '外卖折扣卡小程序变现', '视频号 POI 挂载获客', '定制开发避坑指南']
                      : [selectedCompany?.name ? `${selectedCompany.name}核心卖点拆解` : '行业爆款获客玩法', '实体店私域获客怎么落地', '同城引流高转化选题', '新手入行避坑指南']
                    const triggerShakeSwitch = () => {
                      const nextIdea = ideaPool[topicIdeaIdx % ideaPool.length]
                      setTopicIdeaIdx(i => i + 1)
                      setTopicInput(nextIdea)
                      setTopicPillShaking(false)
                      requestAnimationFrame(() => {
                        setTopicPillShaking(true)
                        setTimeout(() => setTopicPillShaking(false), 460)
                      })
                    }
                    return (
                      <div className={css.topicPillStage}>
                        <div className={topicPillShaking ? `${css.topicPillBar} ${css.topicPillBarShake}` : css.topicPillBar}>
                          <input
                            type="text"
                            className={css.topicPillInput}
                            placeholder="输入想拍的行业或主题，例如：小程序软件开发（留空自动推荐）"
                            value={topicInput}
                            onChange={e => setTopicInput(e.target.value)}
                            onKeyDown={e => {
                              if (e.key === 'Enter' && !busy && trackReady) {
                                e.preventDefault()
                                void enterTopicResearchStep()
                              }
                            }}
                          />
                          <button
                            type="button"
                            className={css.topicPillGoBtn}
                            disabled={busy || !trackReady}
                            title="开始找爆款选题"
                            onClick={() => { void enterTopicResearchStep() }}
                          >
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                              <line x1="5" y1="12" x2="19" y2="12" />
                              <polyline points="13 6 19 12 13 18" />
                            </svg>
                          </button>
                        </div>
                        <button
                          type="button"
                          className={css.topicPillHintBtn}
                          title="点击摇一摇切换推荐主题"
                          onClick={triggerShakeSwitch}
                        >
                          <span className={topicPillShaking ? `${css.topicPillSpinIcon} ${css.topicPillSpinIconActive}` : css.topicPillSpinIcon}>
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                              <path d="M3 3v5h5" />
                              <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
                              <path d="M16 16h5v5" />
                            </svg>
                          </span>
                          <span>我会给你一批近期跑得比较好的选题，并把原文案一并附上。</span>
                        </button>
                      </div>
                    )
                  })() : (
                    <>
                      <div className={css.topicModePanel}>
                        {cloneSourceType === 'file' && refVideo ? (
                          <>
                            <div className={css.topicPanelHeader}>
                              <span className={css.topicPanelTitle}>已导入对标视频</span>
                              <span className={css.topicPanelHint}>系统已自动提取节奏、配色与口播结构</span>
                            </div>
                            <div className={`${css.cloneSummaryCard} ${css.topicPanelInput}`}>
                              <div className={css.cloneSummaryMain}>
                                <div className={css.cloneSummaryTop}>
                                  <span className={`${css.badge} ${refAnalysis ? css.badgeDone : ''}`}>
                                    {refAnalyzing ? '拆解中…' : refAnalysis ? '拆解完成' : '已导入'}
                                  </span>
                                  <strong className={css.cloneSummaryFile}>{refVideo.fileName}</strong>
                                  <span className={css.cloneSummarySize}>（{(refVideo.sizeBytes / 1024 / 1024).toFixed(1)} MB）</span>
                                </div>
                                {refAnalysis && (
                                  <div className={css.cloneSummaryMeta}>
                                    <span>{refAnalysis.durationSec}s · {refAnalysis.width}×{refAnalysis.height}</span>
                                    <span>·</span>
                                    <span>{refAnalysis.cutCount + 1} 镜（均 {refAnalysis.avgShotSec}s）</span>
                                    {refAnalysis.transcript?.speechRateLabel && (
                                      <>
                                        <span>·</span>
                                        <span>{refAnalysis.transcript.speechRateLabel}</span>
                                      </>
                                    )}
                                    {refAnalysis.scriptDeconstruction?.status === 'ok' && refAnalysis.scriptDeconstruction.hookType && (
                                      <>
                                        <span>·</span>
                                        <span>钩子：{refAnalysis.scriptDeconstruction.hookType}</span>
                                      </>
                                    )}
                                    <span>·</span>
                                    <span>{refAnalysis.recommendedTemplateName || '自动匹配母版'}</span>
                                    <span className={css.cloneSummarySwatches}>
                                      <span className={css.swatchDot} style={{ background: refAnalysis.bgHex }} title={`底色 ${refAnalysis.bgHex}`} />
                                      <span className={css.swatchDot} style={{ background: refAnalysis.accentHex }} title={`强调色 ${refAnalysis.accentHex}`} />
                                    </span>
                                  </div>
                                )}
                                {refAnalyzing && (
                                  <div className={css.refProgressWrap}>
                                    <div className={css.refProgressTop}>
                                      <span className={css.refProgressStage}>{refProgress?.stage || '正在逐帧扫描切镜节奏、提取主色调并识别口播与钩子…'}</span>
                                      <span className={css.refProgressPct}>{Math.min(100, Math.max(5, refProgress?.percent ?? 10))}%</span>
                                    </div>
                                    <div className={css.progressTrack}>
                                      <div className={css.progressFill} style={{ width: `${Math.min(100, Math.max(5, refProgress?.percent ?? 10))}%` }} />
                                    </div>
                                  </div>
                                )}
                              </div>
                              <div className={css.footRight}>
                                {refAnalysis && (
                                  <button type="button" className={css.btnPrimarySm} onClick={() => setCloneModalOpen('report')}>
                                    查看拆解说明
                                  </button>
                                )}
                                <button type="button" className={css.btnGhostSm} disabled={refAnalyzing} onClick={() => { void handleReanalyzeRefVideo() }}>
                                  {refAnalyzing ? '拆解中…' : '重新拆解'}
                                </button>
                                <button
                                  type="button"
                                  className={css.btnGhostSm}
                                  onClick={() => {
                                    setRefVideo(null)
                                    setRefAnalysis(null)
                                    setRefAnalysisError('')
                                    setCloneSourceType('file')
                                  }}
                                >
                                  更换对标
                                </button>
                              </div>
                            </div>
                          </>
                        ) : (
                          <>
                            <div className={css.topicPanelHeader}>
                              <span className={css.topicPanelTitle}>提供对标爆款</span>
                              <div className={css.subSegBar} role="tablist" aria-label="对标来源">
                                <button
                                  type="button"
                                  role="tab"
                                  aria-selected={cloneSourceType !== 'url'}
                                  className={cloneSourceType !== 'url' ? `${css.subSegBtn} ${css.subSegBtnActive}` : css.subSegBtn}
                                  onClick={() => setCloneSourceType('file')}
                                >
                                  视频上传（推荐）
                                </button>
                                <button
                                  type="button"
                                  role="tab"
                                  aria-selected={cloneSourceType === 'url'}
                                  className={cloneSourceType === 'url' ? `${css.subSegBtn} ${css.subSegBtnActive}` : css.subSegBtn}
                                  onClick={() => setCloneSourceType('url')}
                                >
                                  爆款链接
                                </button>
                              </div>
                            </div>

                            {cloneSourceType !== 'url' ? (
                              <>
                                <div
                                  className={refDragOver ? `${css.dropZone} ${css.dropZoneDrag} ${css.topicPanelInput}` : `${css.dropZone} ${css.topicPanelInput}`}
                                  onClick={() => refFileInputRef.current?.click()}
                                  onDragOver={e => { e.preventDefault(); setRefDragOver(true) }}
                                  onDragLeave={() => setRefDragOver(false)}
                                  onDrop={e => {
                                    e.preventDefault()
                                    setRefDragOver(false)
                                    const f = e.dataTransfer?.files?.[0]
                                    if (f) void handleUploadRefVideo(f)
                                  }}
                                >
                                  <div className={css.dropZoneText}>
                                    <strong>{refUploading ? '正在上传并深度拆解（节奏 → 色卡 → 关键帧 → 口播与钩子骨架）…' : '把爆款视频拖到这里，或点击选择文件'}</strong>
                                    <small>支持 MP4 / MOV / WEBM（最大 150MB），上传后自动逐帧拆解节奏、配色与口播钩子</small>
                                  </div>
                                  <button type="button" className={css.btnGhostSm} disabled={refUploading}>选择视频</button>
                                </div>
                                {(refUploading || refAnalyzing) && (
                                  <div className={css.refProgressWrap}>
                                    <div className={css.refProgressTop}>
                                      <span className={css.refProgressStage}>{refProgress?.stage || '正在上传并启动视频拆解…'}</span>
                                      <span className={css.refProgressPct}>{Math.min(100, Math.max(5, refProgress?.percent ?? 5))}%</span>
                                    </div>
                                    <div className={css.progressTrack}>
                                      <div className={css.progressFill} style={{ width: `${Math.min(100, Math.max(5, refProgress?.percent ?? 5))}%` }} />
                                    </div>
                                  </div>
                                )}
                              </>
                            ) : (
                              <div className={css.field}>
                                <div className={css.labelWithAction}>
                                  <span className={css.topicPanelHint}>支持抖音 / 小红书 / 视频号分享链接，可直接提取口播原文案进入仿写或原创</span>
                                  <button type="button" className={css.linkBtn} onClick={() => setCloneModalOpen('url_guide')}>
                                    链接模式说明
                                  </button>
                                </div>
                                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                                  <input
                                    type="text"
                                    className={`${css.input} ${css.topicPanelInput}`}
                                    style={{ flex: 1 }}
                                    placeholder="粘贴分享链接或视频网址…"
                                    value={refUrl}
                                    onChange={e => setRefUrl(e.target.value)}
                                  />
                                  {refUrl.trim() && (
                                    <button
                                      type="button"
                                      className={css.btnGhostSm}
                                      onClick={() => { void extractTranscriptFor(cloneSourceVideo) }}
                                    >
                                      查看原文案
                                    </button>
                                  )}
                                </div>
                              </div>
                            )}
                          </>
                        )}

                        {refAnalysisError && (
                          <div className={css.errorBox}>{refAnalysisError}</div>
                        )}

                      </div>
                    </>
                  )}
                </div>

                <div className={css.actionBar}>
                  <button type="button" className={css.btnGhost} onClick={() => setWizardStep(2)}>
                    上一步
                  </button>
                  <div className={css.footRight}>
                    {isClone ? (
                      <button
                        type="button"
                        className={css.btnPrimary}
                        disabled={busy || !trackReady || refUploading || refAnalyzing}
                        onClick={() => {
                          if (cloneSourceType === 'url' && refUrl.trim()) {
                            const cached = transcriptCache[refUrl.trim()]?.text || ''
                            if (cached && !cloneTranscriptDraft.trim()) setCloneTranscriptDraft(cached)
                            setWizardStep(4)
                            setTopicSubStep(3)
                            if (!cached && !cloneTranscriptDraft.trim()) {
                              void extractCloneUrlTranscript(refUrl.trim())
                            }
                          } else {
                            const existing = refAnalysis?.transcript?.text || ''
                            if (existing && !cloneTranscriptDraft.trim()) setCloneTranscriptDraft(existing)
                            setWizardStep(4)
                            setTopicSubStep(3)
                          }
                        }}
                      >
                        {refUploading || refAnalyzing ? '正在拆解并提取文案…' : '下一步：提取文案 →'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className={css.btnGhost}
                        disabled={busy || !trackReady}
                        onClick={enterTopicResearchStep}
                      >
                        下一步，出选题
                      </button>
                    )}
                  </div>
                </div>
              </>
            )
          })()}
        </>
      )}

      {/* STEP 4: 出选题（1 导入公司资料 → 2 出关键词 → 3 搜索热点 → 4 出主题） */}
      {wizardStep === 4 && mode === 'template' && (() => {
        const cands = researchData?.candidates || []
        const pickedCand = cands.find(c => c.id === pickedTopicId) || cands[0]
        const finalTitle = (customFinalTitle.trim() || pickedCand?.title || topicInput.trim()).trim()
        const douyinPlugins = pluginStatuses.filter(p => p.pluginId !== 'xhs')
        const readyPluginCount = douyinPlugins.filter(p => p.ready).length
        const needAuthPlugins = douyinPlugins.filter(p => !p.ready && p.status !== 'env_missing')
        const step1Done = Boolean(selectedCompany)
        const step2Done = Boolean(!researchLoading && (kwConfirmed || topicSubStep > 2) && (selectedHotKeywords.length > 0 || (researchData?.hotKeywords?.length || 0) > 0))
        const step3Done = Boolean(!researchLoading && (searchExecuted || topicSubStep > 3))
        const step4Done = Boolean(copyPreview && !copyGenProgress)

        const toggleKw = (kw: string) => {
          setSelectedHotKeywords(prev => prev.includes(kw) ? prev.filter(x => x !== kw) : [...prev, kw].slice(0, 6))
        }
        const addCustomKw = () => {
          const val = customKwInput.trim().replace(/^#/, '')
          if (val.length < 2) return
          setResearchData(prev => prev
            ? { ...prev, hotKeywords: Array.from(new Set([val, ...(prev.hotKeywords || [])])) }
            : prev)
          setSelectedHotKeywords(prev => (prev.includes(val) ? prev : [...prev, val].slice(0, 6)))
          setCustomKwInput('')
        }
        const goToSearchStep = async () => {
          setKwConfirmed(true)
          setTopicSubStep(3)
          setAuthPromptOpen(false)
          void loadSearchPluginStatuses()
          await runTopicResearch(selectedHotKeywords, 'search')
        }
        const goToTopicsStep = async () => {
          setTopicSubStep(4)
          await runTopicResearch(selectedHotKeywords, 'topics')
        }
        const qrLabelFor = (pl: { pluginId: 'dy_hot' | 'dy_index' | 'dy' | 'xhs'; status: string }) => {
          if (pl.pluginId === 'dy_hot') {
            return {
              appTip: '将在软件内展示「抖音热点宝（douhot.douyin.com）」登录二维码，请用「抖音 App」扫码',
              btnText: pl.status === 'captcha_required' ? '过验证码（抖音热点宝）' : pl.status === 'cookie_expired' ? '重新登录抖音热点宝（抖音码）' : '登录抖音热点宝（抖音码）',
            }
          }
          if (pl.pluginId === 'dy_index') {
            return {
              appTip: '将在软件内展示「抖音创作者中心」登录二维码，请用「抖音 App」扫码',
              btnText: pl.status === 'captcha_required' ? '过验证码（抖音创作者中心）' : pl.status === 'cookie_expired' ? '重新登录抖音创作者中心（抖音码）' : '登录抖音创作者中心（抖音码）',
            }
          }
          return {
            appTip: '将在软件内展示「抖音网页版」登录二维码，请用「抖音 App」扫码',
            btnText: pl.status === 'captcha_required' ? '过验证码（抖音网页版）' : pl.status === 'cookie_expired' ? '重新登录抖音（抖音码）' : '登录抖音（抖音码）',
          }
        }

        // 第 4 步「写文案」内容渲染（在统一卡片与顶部 4 步进度条内呈现，样式保持一致）
        const renderCopyStep4 = () => {
          if (copyGenProgress) {
            const totalTicks = 48
            const activeIdx = Math.min(totalTicks - 1, Math.max(0, Math.round((copyGenProgress.percent / 100) * (totalTicks - 1))))
            return (
              <div className={css.copyGenPage} style={{ minHeight: 340 }}>
                <div className={css.copyGenStage}>
                  <div className={css.copyGenModeLabel}>
                    <span className={css.copyGenModeLine} />
                    <span>{copyGenProgress.mode === 'imitate' ? '正在仿写' : '正在原创'}</span>
                    <span className={css.copyGenModeLine} />
                  </div>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
                    <span className={css.copyGenPercent}>{copyGenProgress.percent}</span>
                    <span style={{ fontSize: 22, fontWeight: 600, color: 'var(--qb-ink3)' }}>%</span>
                  </div>
                  <div className={css.copyGenTicks}>
                    {Array.from({ length: totalTicks }).map((_, idx) => (
                      <span
                        key={`tk-${idx}`}
                        className={`${css.copyGenTick} ${idx < activeIdx ? css.copyGenTickFilled : ''} ${idx === activeIdx ? css.copyGenTickCursor : ''}`}
                      />
                    ))}
                  </div>
                  <div style={{ fontSize: 13.5, color: 'var(--qb-ink2)' }}>{copyGenProgress.stageText}</div>
                </div>
              </div>
            )
          }
          if (!copyPreview) {
            return (
              <div
                style={{
                  border: '1px dashed var(--qb-line)',
                  borderRadius: 12,
                  padding: '36px 20px',
                  textAlign: 'center',
                  background: 'var(--qb-surface)',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 12,
                }}
              >
                <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--qb-ink)' }}>还没有生成文案</div>
                <div style={{ fontSize: 12.5, color: 'var(--qb-ink3)' }}>
                  {track === 'clone'
                    ? '请先在「提取文案」步骤确认对标原文案，再点击右侧「仿写」或「原创」开始写文案'
                    : '请先在第 3 步「挑爆款」里点选任意一条热门视频，点击右侧卡片的「仿写」或「原创」开始写文案'}
                </div>
                <button
                  type="button"
                  className={css.btnPrimary}
                  onClick={() => setTopicSubStep(3)}
                >
                  {track === 'clone' ? '返回提取文案' : '去第 3 步挑爆款'}
                </button>
              </div>
            )
          }
          const charCount = copyPreview.body.replace(/\s+/g, '').length
          const estSec = Math.max(10, Math.round(charCount / 4.5))
          const issues = legalReviewState.issues || []
          const renderHighlightedBody = () => {
            if (!issues.length) return copyPreview.body
            const sorted = [...issues].sort((a, b) => b.original.length - a.original.length)
            const escaped = sorted.map(i => i.original.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).filter(Boolean)
            if (!escaped.length) return copyPreview.body
            const re = new RegExp(`(${escaped.join('|')})`, 'g')
            const parts = copyPreview.body.split(re)
            return parts.map((part, idx) => {
              const hit = sorted.find(i => i.original === part)
              if (!hit) return <span key={`p-${idx}`}>{part}</span>
              return (
                <span
                  key={`r-${idx}`}
                  className={css.copyRiskMark}
                  title={`${hit.category}：${hit.reason}（点击替换为「${hit.replacement}」）`}
                  onClick={e => {
                    e.stopPropagation()
                    applyLegalReplacement(hit.id)
                  }}
                >
                  {part}
                </span>
              )
            })
          }
          const launchVideoFromCopy = () => {
            void startTemplateRun({
              title: copyPreview.title,
              angle: copyPreview.mode === 'imitate' ? '爆款结构仿写' : `原创 · ${copyPreview.styleLabel}`,
              hotSource: copyPreview.sourceVideo?.isCloneRef
                ? `爆款复刻 · ${copyPreview.sourceVideo?.title?.slice(0, 20) || '对标视频'}`
                : `抖音热点宝 · ${copyPreview.sourceVideo?.title?.slice(0, 20) || '爆款参考'}`,
              hook: copyPreview.body.split(/[。！？!?\n]/)[0] || copyPreview.title,
              keyPoints: ['爆款钩子开场', '核心痛点与拆解', '口播实操收尾'],
              customCopy: {
                title: copyPreview.title,
                body: copyPreview.body,
                mode: copyPreview.mode,
                styleLabel: copyPreview.styleLabel,
              },
            })
          }
          return (
            <div className={css.copyPreviewPage}>
              <div className={css.copyPreviewTop}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <button
                    type="button"
                    className={css.copyBackCircle}
                    title={track === 'clone' ? '返回提取文案' : '返回挑爆款'}
                    onClick={() => {
                      setCopyHistoryOpen(false)
                      setTopicSubStep(3)
                    }}
                  >
                    ‹
                  </button>
                  <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#f97316' }} />
                  <strong style={{ fontSize: 17, color: 'var(--qb-ink)' }}>文案预览</strong>
                  <span className={css.hotRowMetricTag}>
                    {copyPreview.mode === 'imitate' ? '仿写' : `原创 · ${copyPreview.styleLabel}`}
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <button
                    type="button"
                    className={css.btnGhostSm}
                    onClick={() => setCopyHistoryOpen(v => !v)}
                  >
                    历史文案 ({copyHistory.length})
                  </button>
                  <button
                    type="button"
                    className={css.btnGhostSm}
                    onClick={() => {
                      const full = `${copyPreview.title}\n\n${copyPreview.body}`
                      void navigator.clipboard?.writeText(full).then(() => {
                        setCopyPreviewCopied(true)
                        setTimeout(() => setCopyPreviewCopied(false), 1800)
                      })
                    }}
                  >
                    {copyPreviewCopied ? '已复制 ✓' : '复制全文'}
                  </button>
                </div>
              </div>

              {copyHistoryOpen && copyHistory.length > 0 && (
                <div className={css.copyHistoryDrawer}>
                  {copyHistory.map(h => (
                    <button
                      key={h.id}
                      type="button"
                      className={css.copySideToolRow}
                      style={{ border: h.id === copyPreview.id ? '1px solid var(--qb-primary)' : '1px solid var(--qb-line)', padding: '8px 12px' }}
                      onClick={() => {
                        setCopyPreview(h)
                        setLegalReviewState({ status: 'idle', percent: 0, issues: [] })
                        setCopyHistoryOpen(false)
                      }}
                    >
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontSize: 13, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{h.title}</div>
                        <div style={{ fontSize: 11.5, color: 'var(--qb-ink3)' }}>
                          {h.mode === 'imitate' ? '仿写' : `原创 · ${h.styleLabel}`} · {h.body.replace(/\s+/g, '').length} 字
                        </div>
                      </div>
                      <span style={{ fontSize: 11.5, color: 'var(--qb-ink3)' }}>{h.id === copyPreview.id ? '当前' : '切换'}</span>
                    </button>
                  ))}
                </div>
              )}

              <div className={css.copyPreviewGrid}>
                <div className={css.copyPreviewEditorCard}>
                  {legalReviewState.status === 'running' && (
                    <div className={`${css.copyLegalBanner} ${css.copyLegalBannerScanning}`}>
                      <span>AI 法务审查中，正在比对违禁词库… ({legalReviewState.percent}%)</span>
                      <div style={{ width: 120, height: 4, borderRadius: 99, background: 'var(--qb-line)', overflow: 'hidden' }}>
                        <div style={{ width: `${legalReviewState.percent}%`, height: '100%', background: 'linear-gradient(90deg, var(--qb-ink), #f97316)', transition: 'width 0.25s ease' }} />
                      </div>
                    </div>
                  )}
                  {legalReviewState.status === 'done' && issues.length > 0 && (
                    <div className={`${css.copyLegalBanner} ${css.copyLegalBannerWarn}`}>
                      <span>🛡 {legalReviewState.summary || `发现 ${issues.length} 处风险表述，仅供参考，点标记可单独替换`}</span>
                      <button
                        type="button"
                        className={css.btnPrimary}
                        style={{ padding: '4px 12px', fontSize: 12 }}
                        onClick={() => applyLegalReplacement()}
                      >
                        全部替换
                      </button>
                    </div>
                  )}
                  {legalReviewState.status === 'done' && issues.length === 0 && (
                    <div className={`${css.copyLegalBanner} ${css.copyLegalBannerOk}`}>
                      <span>✓ {legalReviewState.summary || '未发现明显违禁词或高危风险表述，可安心配音成片'}</span>
                    </div>
                  )}
                  {legalReviewState.status === 'error' && (
                    <div className={`${css.copyLegalBanner} ${css.copyLegalBannerWarn}`}>
                      <span>{legalReviewState.error}</span>
                    </div>
                  )}

                  <div className={css.copyPreviewBody}>
                    <span style={{ fontSize: 11, letterSpacing: '0.12em', color: 'var(--qb-ink3)' }}>TITLE</span>
                    <input
                      type="text"
                      className={css.copyTitleInput}
                      value={copyPreview.title}
                      onChange={e => setCopyPreview({ ...copyPreview, title: e.target.value })}
                    />
                    {issues.length > 0 && !copyEditingBody ? (
                      <div
                        className={css.copyBodyHighlight}
                        onClick={() => setCopyEditingBody(true)}
                      >
                        {renderHighlightedBody()}
                      </div>
                    ) : (
                      <textarea
                        className={css.copyBodyTextarea}
                        value={copyPreview.body}
                        onChange={e => setCopyPreview({ ...copyPreview, body: e.target.value })}
                      />
                    )}
                  </div>

                  <div className={css.copyPreviewFoot}>
                    <span>{charCount} / 1000 字 · 预计口播约 {estSec} 秒</span>
                    <button
                      type="button"
                      className={css.btnGhostSm}
                      onClick={() => setCopyEditingBody(v => !v)}
                    >
                      {issues.length > 0 ? (copyEditingBody ? '返回风险标红视图' : '点正文即可修改') : '可直接点击编辑正文'}
                    </button>
                  </div>
                </div>

                <div className={css.copyPreviewSide}>
                  <div className={css.copySideCard}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <span style={{ fontSize: 11.5, color: 'var(--qb-ink3)' }}>生成依据</span>
                      <span className={css.hotDetailRankBadge}>
                        {copyPreview.sourceVideo?.isCloneRef ? '对标爆款' : `NO.${String(copyPreview.sourceRank || 1).padStart(2, '0')}`}
                      </span>
                    </div>
                    <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--qb-ink)', lineHeight: 1.45 }}>
                      {copyPreview.sourceVideo?.title}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--qb-ink3)' }}>
                      {copyPreview.mode === 'imitate' ? '仿写 · 沿用原文结构' : `原创 · ${copyPreview.styleLabel} · ${copyPreview.persona}`}
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 4 }}>
                      <button
                        type="button"
                        className={css.btnGhostSm}
                        onClick={() => void runCopyGeneration(copyPreview.sourceVideo, copyPreview.sourceRank, copyPreview.mode, { styleKey: copyPreview.styleKey, persona: copyPreview.persona, previousTitle: copyPreview.title })}
                      >
                        ↻ 再生成一版
                      </button>
                      <button
                        type="button"
                        className={css.btnGhostSm}
                        onClick={() => setOriginalModalVideo({ ...copyPreview.sourceVideo, _rank: copyPreview.sourceRank })}
                      >
                        ✦ 换个写法
                      </button>
                    </div>
                  </div>

                  <div className={css.copySideCard}>
                    <button
                      type="button"
                      className={css.copySideToolRow}
                      disabled={legalReviewState.status === 'running'}
                      onClick={() => void runCopyLegalReview()}
                    >
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                        <span style={{ fontSize: 13.5, fontWeight: 700 }}>🛡 AI 法务审查</span>
                        <span style={{ fontSize: 11.5, color: 'var(--qb-ink3)' }}>
                          {legalReviewState.status === 'running'
                            ? `审查中 ${legalReviewState.percent}%`
                            : legalReviewState.status === 'done'
                              ? (issues.length > 0 ? `${issues.length} 处风险词，建议修改` : '已通过，未发现高危词')
                              : '检查违禁词与敏感表述'}
                        </span>
                      </div>
                      {legalReviewState.status === 'done' && issues.length > 0 ? (
                        <span className={css.copyRiskBadge}>{issues.length} 处</span>
                      ) : (
                        <span style={{ color: 'var(--qb-ink3)', fontSize: 15 }}>›</span>
                      )}
                    </button>

                    <div style={{ height: 1, background: 'var(--qb-line)' }} />

                    <button
                      type="button"
                      className={css.copySideToolRow}
                      disabled={busy}
                      onClick={launchVideoFromCopy}
                    >
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                        <span style={{ fontSize: 13.5, fontWeight: 700 }}>🎬 一键产出视频</span>
                        <span style={{ fontSize: 11.5, color: 'var(--qb-ink3)' }}>基于这篇文案直接成片</span>
                      </div>
                      <span style={{ color: 'var(--qb-ink3)', fontSize: 15 }}>›</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    className={css.copyCtaBtn}
                    disabled={busy}
                    onClick={() => {
                      void enterVoiceoverStep({
                        title: copyPreview.title,
                        body: copyPreview.body,
                        mode: copyPreview.mode,
                        styleLabel: copyPreview.styleLabel,
                        sourceVideo: copyPreview.sourceVideo,
                      })
                    }}
                  >
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                      <span style={{ fontSize: 14.5, fontWeight: 700 }}>{busy ? '正在进入配音…' : '前往配音 / 生成视频'}</span>
                      <span style={{ fontSize: 11.5, opacity: 0.72 }}>用你的音色，把这篇文案读出来</span>
                    </div>
                    <span style={{ color: '#f97316', fontSize: 18, fontWeight: 700 }}>→</span>
                  </button>
                </div>
              </div>
            </div>
          )
        }

        return (
          <>
            <div className={css.hero}>
              <h1 className={css.heroTitle}>{track === 'clone' ? '爆款复刻写文案' : '选爆款写文案'}</h1>
              <p className={css.heroSub}>
                {track === 'clone'
                  ? `${selectedCompany?.name} · 1 导入对标爆款 → 2 提取文案 → 3 写文案`
                  : `${selectedCompany?.name} · 1 导入公司资料 → 2 选关键词 → 3 挑爆款 → 4 写文案`}
              </p>
            </div>

            <div className={css.formCard}>
              {/* 顶部进度条：爆款复刻 3 步（对标爆款 → 提取文案 → 写文案），我有主题走 4 步找爆款写文案 */}
              {track === 'clone' ? (
                <div className={css.topicSubStepper}>
                  <button
                    type="button"
                    className={`${css.topicSubPill} ${css.topicSubPillDone}`}
                    onClick={() => setWizardStep(3)}
                  >
                    <span>✓</span>
                    <span>对标爆款</span>
                  </button>
                  <span className={css.cloneFlowArrow} aria-hidden="true">→</span>
                  <button
                    type="button"
                    className={`${css.topicSubPill} ${topicSubStep !== 4 ? css.topicSubPillActive : css.topicSubPillDone}`}
                    onClick={() => setTopicSubStep(3)}
                  >
                    <span>{topicSubStep === 4 ? '✓' : '2'}</span>
                    <span>提取文案</span>
                  </button>
                  <span className={css.cloneFlowArrow} aria-hidden="true">→</span>
                  <button
                    type="button"
                    className={`${css.topicSubPill} ${topicSubStep === 4 ? css.topicSubPillActive : (step4Done ? css.topicSubPillDone : '')}`}
                    onClick={() => setTopicSubStep(4)}
                  >
                    <span>{step4Done && topicSubStep !== 4 ? '✓' : '3'}</span>
                    <span>写文案</span>
                  </button>
                </div>
              ) : (
                <div className={css.topicSubStepper}>
                  <button
                    type="button"
                    className={`${css.topicSubPill} ${topicSubStep === 1 ? css.topicSubPillActive : (step1Done ? css.topicSubPillDone : '')}`}
                    onClick={() => setTopicSubStep(1)}
                  >
                    <span>{step1Done && topicSubStep !== 1 ? '✓' : '1'}</span>
                    <span>导入公司资料</span>
                  </button>
                  <span className={css.cloneFlowArrow} aria-hidden="true">→</span>
                  <button
                    type="button"
                    className={`${css.topicSubPill} ${topicSubStep === 2 ? css.topicSubPillActive : (step2Done ? css.topicSubPillDone : '')}`}
                    onClick={() => setTopicSubStep(2)}
                  >
                    <span>{step2Done && topicSubStep !== 2 ? '✓' : '2'}</span>
                    <span>选关键词</span>
                  </button>
                  <span className={css.cloneFlowArrow} aria-hidden="true">→</span>
                  <button
                    type="button"
                    className={`${css.topicSubPill} ${topicSubStep === 3 ? css.topicSubPillActive : (step3Done ? css.topicSubPillDone : '')}`}
                    onClick={() => { setTopicSubStep(3); void loadSearchPluginStatuses() }}
                  >
                    <span>{step3Done && topicSubStep !== 3 ? '✓' : '3'}</span>
                    <span>挑爆款</span>
                  </button>
                  <span className={css.cloneFlowArrow} aria-hidden="true">→</span>
                  <button
                    type="button"
                    className={`${css.topicSubPill} ${topicSubStep === 4 ? css.topicSubPillActive : (step4Done ? css.topicSubPillDone : '')}`}
                    onClick={() => setTopicSubStep(4)}
                  >
                    <span>{step4Done && topicSubStep !== 4 ? '✓' : '4'}</span>
                    <span>写文案</span>
                  </button>
                </div>
              )}

              {researchError && <div className={css.errorBox}>{researchError}</div>}

              {track === 'clone' && topicSubStep !== 4 ? (() => {
                const activeTranscript = (cloneTranscriptDraft || refAnalysis?.transcript?.text || (cloneSourceType === 'url' && refUrl.trim() ? transcriptCache[refUrl.trim()]?.text : '') || '').trim()
                const trCharCount = activeTranscript.replace(/\s+/g, '').length
                const trEstSec = trCharCount > 0 ? Math.max(5, Math.round(trCharCount / 4.5)) : 0
                const cloneSourceVideo = {
                  title:
                    refAnalysis?.scriptDeconstruction?.coreAngle ||
                    refAnalysis?.scriptDeconstruction?.hook3s ||
                    (activeTranscript ? activeTranscript.slice(0, 36) : '') ||
                    refVideo?.fileName?.replace(/\.[^.]+$/, '') ||
                    '对标爆款视频',
                  url: cloneSourceType === 'url' ? refUrl.trim() : '',
                  author: refVideo ? '本地上传对标' : '对标爆款链接',
                  transcript: activeTranscript,
                  extraPrompt: topicInput.trim(),
                  isCloneRef: true,
                }
                return (
                  <div className={css.copyPreviewPage}>
                    <div className={css.copyPreviewTop}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#f97316' }} />
                        <strong style={{ fontSize: 17, color: 'var(--qb-ink)' }}>提取出的对标原文案</strong>
                        <span className={css.hotRowMetricTag}>
                          {cloneSourceType === 'url' ? '爆款链接' : '本地视频'}
                        </span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        {refAnalysis && (
                          <button type="button" className={css.btnGhostSm} onClick={() => setCloneModalOpen('report')}>
                            查看拆解报告
                          </button>
                        )}
                        <button
                          type="button"
                          className={css.btnGhostSm}
                          disabled={refAnalyzing || cloneExtractingUrl}
                          onClick={() => {
                            if (cloneSourceType === 'url' && refUrl.trim()) void extractCloneUrlTranscript(refUrl.trim())
                            else void handleReanalyzeRefVideo()
                          }}
                        >
                          {refAnalyzing || cloneExtractingUrl ? '提取中…' : '重新提取'}
                        </button>
                        <button
                          type="button"
                          className={css.btnGhostSm}
                          disabled={!activeTranscript}
                          onClick={() => {
                            if (!activeTranscript) return
                            void navigator.clipboard?.writeText(activeTranscript)
                            setNotice('已复制提取的原文案')
                          }}
                        >
                          复制原文案
                        </button>
                      </div>
                    </div>

                    <div className={css.copyPreviewGrid}>
                      <div className={css.copyPreviewEditorCard}>
                        {(refAnalyzing || cloneExtractingUrl) && (
                          <div className={`${css.copyLegalBanner} ${css.copyLegalBannerScanning}`}>
                            <span>{refProgress?.stage || '正在从对标视频中提取口播原文案…'}</span>
                            {refProgress?.percent ? <span>{Math.min(100, Math.max(5, refProgress.percent))}%</span> : null}
                          </div>
                        )}
                        {(cloneExtractError || refAnalysisError) && !refAnalyzing && !cloneExtractingUrl && (
                          <div className={`${css.copyLegalBanner} ${css.copyLegalBannerWarn}`}>
                            <span>{cloneExtractError || refAnalysisError}</span>
                          </div>
                        )}
                        <div className={css.copyPreviewBody}>
                          {(refAnalysis?.scriptDeconstruction?.hook3s || refAnalysis?.scriptDeconstruction?.coreAngle) && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '10px 12px', borderRadius: 10, background: 'var(--qb-surface)', border: '1px solid var(--qb-line)' }}>
                              {refAnalysis.scriptDeconstruction.coreAngle && (
                                <div style={{ fontSize: 12.5, color: 'var(--qb-ink)' }}>
                                  <span style={{ color: 'var(--qb-ink3)', marginRight: 6 }}>核心主题：</span>
                                  <strong>{refAnalysis.scriptDeconstruction.coreAngle}</strong>
                                </div>
                              )}
                              {refAnalysis.scriptDeconstruction.hook3s && (
                                <div style={{ fontSize: 12.5, color: 'var(--qb-ink2)' }}>
                                  <span style={{ color: 'var(--qb-ink3)', marginRight: 6 }}>前 3 秒钩子：</span>
                                  <span>{refAnalysis.scriptDeconstruction.hook3s}</span>
                                </div>
                              )}
                            </div>
                          )}
                          <textarea
                            className={css.copyBodyTextarea}
                            style={{ minHeight: 280 }}
                            placeholder="这里展示从对标视频提取出的完整口播原文案；如有语音识别错别字可直接修改，后续仿写和原创都会严格基于这份文案创作…"
                            value={cloneTranscriptDraft}
                            onChange={e => setCloneTranscriptDraft(e.target.value)}
                          />
                        </div>
                        <div className={css.copyPreviewFoot}>
                          <span>
                            {trCharCount > 0 ? `共 ${trCharCount} 字 · 预计口播约 ${trEstSec} 秒` : '暂无原文案内容，可直接粘贴或点击「重新提取」'}
                          </span>
                          <span>仿写与原创均会基于此原文案参考生成</span>
                        </div>
                      </div>

                      <div className={css.copyPreviewSide}>
                        <div className={css.copySideCard}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                            <span style={{ fontSize: 11.5, color: 'var(--qb-ink3)' }}>对标来源</span>
                            <span className={css.hotDetailRankBadge}>对标爆款</span>
                          </div>
                          <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--qb-ink)', lineHeight: 1.45, wordBreak: 'break-all' }}>
                            {refVideo ? refVideo.fileName : (refUrl.trim() || '对标爆款视频')}
                          </div>
                          {refAnalysis && (
                            <div style={{ fontSize: 12, color: 'var(--qb-ink3)', display: 'flex', flexWrap: 'wrap', gap: '4px 8px' }}>
                              <span>{refAnalysis.durationSec}s · {refAnalysis.width}×{refAnalysis.height}</span>
                              <span>{refAnalysis.cutCount + 1} 镜（均 {refAnalysis.avgShotSec}s）</span>
                              {refAnalysis.transcript?.speechRateLabel && <span>{refAnalysis.transcript.speechRateLabel}</span>}
                              {refAnalysis.scriptDeconstruction?.hookType && <span>钩子：{refAnalysis.scriptDeconstruction.hookType}</span>}
                            </div>
                          )}
                        </div>

                        <div className={css.copySideCard}>
                          <label style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--qb-ink)' }}>补充要求（选填）</label>
                          <textarea
                            className={css.textarea}
                            style={{ minHeight: 86, fontSize: 12.5 }}
                            placeholder="例如：结合我们业务补充案例 / 语气更犀利；留空则直接紧扣左侧提取出的原文案创作"
                            value={topicInput}
                            onChange={e => setTopicInput(e.target.value)}
                          />
                        </div>

                        <div className={css.hotDetailActions} style={{ marginTop: 4 }}>
                          <button
                            type="button"
                            className={css.hotDetailImitateBtn}
                            disabled={busy || refAnalyzing || cloneExtractingUrl || Boolean(copyGenProgress) || !activeTranscript}
                            onClick={() => { void runCopyGeneration(cloneSourceVideo, 1, 'imitate') }}
                          >
                            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', lineHeight: 1.25 }}>
                              <span style={{ fontSize: 13.5, fontWeight: 700 }}>仿写</span>
                              <span style={{ fontSize: 10.5, color: 'var(--qb-ink3)' }}>沿用原文结构</span>
                            </div>
                          </button>
                          <button
                            type="button"
                            className={css.hotDetailOriginalBtn}
                            disabled={busy || refAnalyzing || cloneExtractingUrl || Boolean(copyGenProgress) || !activeTranscript}
                            onClick={() => {
                              setOriginalModalVideo({ ...cloneSourceVideo, _rank: 1 })
                              setShowCustomPersonaInput(false)
                            }}
                          >
                            <span style={{ color: '#f97316', fontSize: 12 }}>✦</span>
                            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', lineHeight: 1.25 }}>
                              <span style={{ fontSize: 13.5, fontWeight: 700 }}>原创</span>
                              <span style={{ fontSize: 10.5, opacity: 0.72 }}>选写法 · 选口吻</span>
                            </div>
                            <span style={{ color: '#f97316', fontSize: 13 }}>→</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )
              })() : researchLoading ? (
                <div className={css.stageProgressBox}>
                  <div className={css.stageProgressHead}>
                    <span className={css.stageProgressTitle}>
                      {researchProgress?.stage || (
                        topicSubStep === 2
                          ? `正在以「${topicInput.trim() || selectedCompany?.name}」为主生成搜索关键词…`
                          : topicSubStep === 4
                            ? `正在结合关键词「${selectedHotKeywords.join('、')}」与热点数据生成候选主题…`
                            : `正在用关键词「${selectedHotKeywords.join('、') || topicInput.trim()}」调用已授权平台插件搜索实时热点…`
                      )}
                    </span>
                    <span className={css.stageProgressPct}>
                      {Math.min(100, Math.max(5, researchProgress?.percent ?? 10))}%
                    </span>
                  </div>
                  <div className={css.progressTrack}>
                    <div
                      className={css.progressFill}
                      style={{ width: `${Math.min(100, Math.max(5, researchProgress?.percent ?? 10))}%` }}
                    />
                  </div>
                  {researchProgress?.detail && (
                    <div className={css.stageProgressDetail}>{researchProgress.detail}</div>
                  )}
                  {Array.isArray(researchProgress?.logs) && researchProgress.logs.length > 0 && (
                    <div className={css.stageProgressLogs}>
                      {researchProgress.logs.map((log, idx) => {
                        const itemCls = log.status === 'done'
                          ? `${css.stageProgressLogItem} ${css.stageProgressLogDone}`
                          : log.status === 'running'
                            ? `${css.stageProgressLogItem} ${css.stageProgressLogRunning}`
                            : log.status === 'warn'
                              ? `${css.stageProgressLogItem} ${css.stageProgressLogWarn}`
                              : `${css.stageProgressLogItem} ${css.stageProgressLogErr}`
                        const icon = log.status === 'done' ? '✓' : log.status === 'running' ? '⋯' : log.status === 'warn' ? '⚠' : '✕'
                        return (
                          <div key={`plog-${idx}`} className={itemCls}>
                            <span className={css.stageProgressIcon}>{icon}</span>
                            <span>{log.text}</span>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              ) : topicSubStep === 1 ? (
                /* 小步骤 1：导入公司资料 */
                <>
                  <div className={css.topicPanelHeader}>
                    <span className={css.topicPanelTitle}>第 1 步：已导入公司资料</span>
                    <span className={css.topicPanelHint}>
                      {topicInput.trim() ? `客户主题（优先）：「${topicInput.trim().slice(0, 24)}」` : '未输入主题 · 将结合公司业务推荐'}
                    </span>
                  </div>
                  <div className={css.researchCompanyGrid}>
                    <span>公司：<strong>{researchData?.companySummary?.companyName || selectedCompany?.name || '默认'}</strong></span>
                    {researchData?.companySummary?.business && (
                      <span>业务：<strong>{researchData.companySummary.business.slice(0, 64)}</strong></span>
                    )}
                    <span>
                      数字人资产：<strong>{researchData?.companySummary?.avatarCount ?? selectedCompany?.avatarCount ?? 0} 个形象 · {researchData?.companySummary?.voiceCount ?? selectedCompany?.voiceCount ?? 0} 个音色</strong>
                    </span>
                  </div>
                </>
              ) : topicSubStep === 2 ? (
                /* 小步骤 2：出关键词（AI 衍生 + 勾选 + 自定义补充） */
                <>
                  <div className={css.topicPanelHeader}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span className={css.topicPanelTitle}>第 2 步：确认要搜索的关键词（客户主题为主）</span>
                      {researchData?.keywordSource === 'ai' ? (
                        <span
                          style={{
                            fontSize: 12,
                            fontWeight: 500,
                            padding: '2px 8px',
                            borderRadius: 999,
                            background: 'var(--qb-success-bg)',
                            color: 'var(--qb-success)',
                            border: '1px solid var(--qb-success-line)',
                          }}
                        >
                          AI 生成 · {researchData.keywordModel || 'AI'}
                        </span>
                      ) : researchData?.keywordSource === 'fallback' ? (
                        <span
                          style={{
                            fontSize: 12,
                            fontWeight: 500,
                            padding: '2px 8px',
                            borderRadius: 999,
                            background: 'var(--qb-warn-bg)',
                            color: 'var(--qb-warn)',
                            border: '1px solid var(--qb-warn-line)',
                          }}
                        >
                          本地拆词降级
                        </span>
                      ) : null}
                    </div>
                    <div className={css.footRight}>
                      <span className={css.topicPanelHint}>已选 {selectedHotKeywords.length} 个词</span>
                      <button
                        type="button"
                        className={css.btnGhostSm}
                        disabled={researchLoading}
                        onClick={() => { void runTopicResearch([], 'keywords') }}
                      >
                        重新出词
                      </button>
                    </div>
                  </div>
                  {researchData?.keywordSource === 'fallback' && researchData?.keywordError && (
                    <div
                      style={{
                        fontSize: 12,
                        color: 'var(--qb-warn)',
                        background: 'var(--qb-warn-bg)',
                        border: '1px solid var(--qb-warn-line)',
                        borderRadius: 8,
                        padding: '8px 12px',
                        marginBottom: 10,
                      }}
                    >
                      当前为本地拆词结果（未成功使用 AI 接口）：{researchData.keywordError}
                    </div>
                  )}

                  {researchData?.hotKeywords?.length ? (
                    <div className={css.kwChipWrap}>
                      {researchData.hotKeywords.map(kw => {
                        const active = selectedHotKeywords.includes(kw)
                        return (
                          <button
                            key={kw}
                            type="button"
                            className={active ? `${css.kwChip} ${css.kwChipActive}` : css.kwChip}
                            onClick={() => toggleKw(kw)}
                          >
                            <span>{active ? '✓' : '+'}</span>
                            <span>#{kw}</span>
                          </button>
                        )
                      })}
                    </div>
                  ) : (
                    <div className={css.topicPanelHint}>当前模式无需额外搜索词，可直接进入下一步。</div>
                  )}

                  <div className={css.kwAddRow}>
                    <input
                      type="text"
                      className={css.pluginCookieInput}
                      placeholder="补充自定义搜索关键词（回车或点击添加）…"
                      value={customKwInput}
                      onChange={e => setCustomKwInput(e.target.value)}
                      onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addCustomKw() } }}
                    />
                    <button type="button" className={css.btnGhostSm} onClick={addCustomKw}>
                      + 添加关键词
                    </button>
                  </div>
                </>
              ) : topicSubStep === 3 ? (
                /* 小步骤 3：搜索抖音实时热点（本页不做授权，直接跳转至平台账号管理页授权） */
                <>
                  <div className={css.topicPanelHeader}>
                    <span className={css.topicPanelTitle}>第 3 步：搜索抖音热点</span>
                    <div className={css.footRight}>
                      <button
                        type="button"
                        className={css.btnGhostSm}
                        style={hotFilterOpen || activeKeywordFilter !== 'all' ? { borderColor: 'var(--qb-ink)', color: 'var(--qb-ink)', background: 'var(--qb-surface)' } : undefined}
                        onClick={() => setHotFilterOpen(v => !v)}
                      >
                        {hotFilterOpen
                          ? '收起筛选 ▴'
                          : `筛选 · ${activeKeywordFilter !== 'all' ? `#${activeKeywordFilter} · ` : ''}${hotTimeRange === '1h' ? '近1小时' : hotTimeRange === '1d' ? '近1天' : hotTimeRange === '3d' ? '近3天' : '近7天'} ▾`}
                      </button>
                      {onOpenPlatformAccounts && (
                        <button
                          type="button"
                          className={css.btnGhostSm}
                          onClick={() => onOpenPlatformAccounts(selectedCompany?.id || activeSpaceId)}
                        >
                          去账号管理授权 →
                        </button>
                      )}
                      <button
                        type="button"
                        className={css.btnGhostSm}
                        disabled={researchLoading}
                        onClick={() => { void runTopicResearch(selectedHotKeywords, 'search', { forceRefresh: searchExecuted }) }}
                      >
                        {searchExecuted ? '重新搜索' : '开始搜索'}
                      </button>
                    </div>
                  </div>

                  {/* 精简总览条：搜索词 + 抖音源状态合一，避免多层胶囊堆叠 */}
                  {(() => {
                    const traceItems = (researchData?.platformTrace?.length
                      ? researchData.platformTrace.filter((pt: any) =>
                          pt.pluginId !== 'xhs'
                          && !String(pt.platform || '').includes('小红书')
                          && !(pt.pluginId === 'web' && pt.status !== 'ok'))
                      : douyinPlugins.map(p => ({
                          pluginId: p.pluginId,
                          platform: p.name,
                          query: selectedHotKeywords[0] || '',
                          status: p.ready ? 'empty' : p.status,
                          keywordCount: 0,
                          videoCount: 0,
                          note: p.ready ? '已就绪' : p.statusLabel,
                          actionHint: p.actionHint,
                        })))
                    const extraHotKeywords = (researchData?.hotKeywords || [])
                      .filter(kw => !selectedHotKeywords.includes(kw))
                      .slice(0, 8)
                    const hotBoardsMap = researchData?.hotBoards || {}
                    const hasBoardVideos = Object.values(hotBoardsMap).some((arr: any) => Array.isArray(arr) && arr.length > 0)
                    const hasRefs = (researchData?.viralVideos?.length || 0) > 0 || hasBoardVideos || (researchData?.webHits?.length || 0) > 0
                    const boardTabsDef: Array<{ key: 'all' | 'total' | 'low_fan' | 'high_finish' | 'high_follow' | 'high_like'; label: string; count: number }> = [
                      { key: 'all', label: '全部混合', count: researchData?.viralVideos?.length || 0 },
                      { key: 'total', label: '视频总榜', count: hotBoardsMap.total?.length || 0 },
                      { key: 'low_fan', label: '低粉爆款', count: hotBoardsMap.low_fan?.length || 0 },
                      { key: 'high_finish', label: '高完播率', count: hotBoardsMap.high_finish?.length || 0 },
                      { key: 'high_follow', label: '高涨粉率', count: hotBoardsMap.high_follow?.length || 0 },
                      { key: 'high_like', label: '高点赞率', count: hotBoardsMap.high_like?.length || 0 },
                    ].filter(t => t.key === 'all' || t.count > 0)
                    const effectiveTabKey = boardTabsDef.some(t => t.key === activeHotBoard) ? activeHotBoard : 'all'
                    const boardVideos = effectiveTabKey === 'all'
                      ? (researchData?.viralVideos || [])
                      : (hotBoardsMap[effectiveTabKey] || [])
                    const activeVideos = activeKeywordFilter === 'all'
                      ? boardVideos
                      : boardVideos.filter((v: any) => {
                          const kws = Array.isArray(v.matchedKeywords) ? v.matchedKeywords : (v.matchedKeyword ? [v.matchedKeyword] : [])
                          if (kws.includes(activeKeywordFilter)) return true
                          if (kws.length === 0) return String(v.title || '').toLowerCase().includes(activeKeywordFilter.toLowerCase())
                          return false
                        })
                    const displayedVideos = activeVideos.slice(0, 30)
                    const displayedKeys = displayedVideos.map(v => v.awemeId || v.url || v.title)
                    const allDisplayedChecked = displayedKeys.length > 0 && displayedKeys.every(k => selectedHotVideos.includes(k))
                    const toggleVideoSelection = (vKey: string) => {
                      setSelectedHotVideos(prev => prev.includes(vKey) ? prev.filter(k => k !== vKey) : [...prev, vKey])
                    }
                    const toggleSelectAllDisplayed = () => {
                      if (allDisplayedChecked) {
                        setSelectedHotVideos(prev => prev.filter(k => !displayedKeys.includes(k)))
                      } else {
                        setSelectedHotVideos(prev => Array.from(new Set([...prev, ...displayedKeys])))
                      }
                    }

                    return (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                        {hotFilterOpen && (
                        <div
                          style={{
                            background: 'var(--qb-surface)',
                            border: '1px solid var(--qb-line)',
                            borderRadius: 10,
                            padding: '10px 14px',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 8,
                          }}
                        >
                          {selectedHotKeywords.length > 0 && (
                            <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '6px 8px' }}>
                              <span style={{ fontSize: 12, color: 'var(--qb-ink3)', minWidth: 44 }}>搜索词</span>
                              <button
                                type="button"
                                className={activeKeywordFilter === 'all' ? `${css.hotFilterPill} ${css.hotFilterPillActive}` : css.hotFilterPill}
                                onClick={() => setActiveKeywordFilter('all')}
                              >
                                全部词
                              </button>
                              {selectedHotKeywords.map((sk, idx) => (
                                <button
                                  key={`sk-${idx}`}
                                  type="button"
                                  className={activeKeywordFilter === sk ? `${css.hotFilterPill} ${css.hotFilterPillActive}` : css.hotFilterPill}
                                  onClick={() => setActiveKeywordFilter(prev => prev === sk ? 'all' : sk)}
                                >
                                  #{sk}
                                </button>
                              ))}
                            </div>
                          )}

                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              flexWrap: 'wrap',
                              gap: '6px 14px',
                              paddingTop: selectedHotKeywords.length > 0 ? 6 : 0,
                              borderTop: selectedHotKeywords.length > 0 ? '1px solid var(--qb-line)' : 'none',
                            }}
                          >
                            <span style={{ fontSize: 12, color: 'var(--qb-ink3)', minWidth: 44 }}>抖音源</span>
                            {traceItems.map((pt: any, idx: number) => {
                              const isErr = pt.status === 'cookie_expired' || pt.status === 'captcha_required' || pt.status === 'error'
                              const isWarn = pt.status === 'missing_cookie'
                              const isOk = pt.status === 'ok'
                              const dotColor = isOk ? 'var(--qb-success)' : isErr ? 'var(--qb-danger)' : isWarn ? 'var(--qb-warn)' : 'var(--qb-ink3)'
                              const shortDetail = isOk
                                ? `${pt.keywordCount}词 / ${pt.videoCount}条`
                                : isErr
                                  ? '需重新授权'
                                  : isWarn
                                    ? '未授权'
                                    : (pt.note === '已就绪' ? '已就绪' : '无直接命中')
                              const clickable = Boolean(pt.pluginId && pt.pluginId !== 'web' && (isErr || isWarn))
                              return (
                                <span
                                  key={`pt-${idx}`}
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 5,
                                    fontSize: 12,
                                    color: isErr ? 'var(--qb-danger)' : 'var(--qb-ink)',
                                    cursor: clickable ? 'pointer' : 'default',
                                  }}
                                  title={clickable ? '点击前往平台账号管理页授权' : (pt.actionHint || pt.note || '')}
                                  onClick={() => {
                                    if (clickable && onOpenPlatformAccounts) {
                                      onOpenPlatformAccounts(selectedCompany?.id || activeSpaceId)
                                    }
                                  }}
                                >
                                  <span style={{ width: 6, height: 6, borderRadius: '50%', background: dotColor, flexShrink: 0 }} />
                                  <span style={{ fontWeight: 500 }}>{pt.platform}</span>
                                  <span style={{ color: isErr ? 'var(--qb-danger)' : 'var(--qb-ink3)' }}>{shortDetail}</span>
                                </span>
                              )
                            })}
                          </div>

                          <div className={css.hotFilterBar}>
                            <span className={css.hotFilterLabel}>时间</span>
                            {([
                              ['1h', '近1小时'],
                              ['1d', '近1天'],
                              ['3d', '近3天'],
                              ['7d', '近7天'],
                            ] as Array<['1h' | '1d' | '3d' | '7d', string]>).map(([trKey, trLabel]) => {
                              const active = hotTimeRange === trKey
                              return (
                                <button
                                  key={trKey}
                                  type="button"
                                  disabled={researchLoading}
                                  className={active ? `${css.hotFilterPill} ${css.hotFilterPillActive}` : css.hotFilterPill}
                                  onClick={() => {
                                    if (trKey === hotTimeRange && searchExecuted) return
                                    setHotTimeRange(trKey)
                                    if (searchExecuted || hasRefs) {
                                      void runTopicResearch(selectedHotKeywords, 'search', { timeRange: trKey })
                                    }
                                  }}
                                >
                                  {trLabel}
                                </button>
                              )
                            })}
                          </div>
                        </div>
                        )}

                        {hasRefs ? (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                            {((researchData?.viralVideos?.length || 0) > 0 || hasBoardVideos) && (() => {
                              const focusedIdx = Math.max(0, displayedVideos.findIndex(v => (v.awemeId || v.url || v.title) === focusedHotVideoKey))
                              const focusedVideo = displayedVideos[focusedIdx] || displayedVideos[0]
                              const openTranscriptFor = async (v: any) => {
                                await extractTranscriptFor(v)
                              }
                              const fKey = focusedVideo ? (focusedVideo.awemeId || focusedVideo.url || focusedVideo.title) : ''
                              const fCached = fKey ? transcriptCache[fKey] : undefined
                              const fHeat = focusedVideo && typeof focusedVideo.heat === 'number' && focusedVideo.heat > 0 ? Math.min(100, Math.max(8, focusedVideo.heat)) : Math.max(12, 100 - focusedIdx * 4)
                              const fBigMetric = focusedVideo
                                ? (typeof focusedVideo.diggCount === 'number' && focusedVideo.diggCount > 0
                                    ? (focusedVideo.diggCount >= 10000 ? `${(focusedVideo.diggCount / 10000).toFixed(2).replace(/\.?0+$/, '')}w` : String(focusedVideo.diggCount))
                                    : (focusedVideo.playCount || focusedVideo.metric || '-'))
                                : '-'
                              const fBigLabel = focusedVideo && typeof focusedVideo.diggCount === 'number' && focusedVideo.diggCount > 0 ? '点赞' : '播放/互动'
                              return (
                                <div className={css.hotSplitLayout}>
                                  <div className={css.hotBoardBox}>
                                    <div className={css.hotBoardTabs}>
                                      {boardTabsDef.map(tab => {
                                        const isActive = effectiveTabKey === tab.key
                                        return (
                                          <button
                                            key={tab.key}
                                            type="button"
                                            className={isActive ? `${css.hotBoardTab} ${css.hotBoardTabActive}` : css.hotBoardTab}
                                            onClick={() => setActiveHotBoard(tab.key)}
                                          >
                                            <span>{tab.label}</span>
                                            <span className={css.hotBoardTabCount}>{tab.count}</span>
                                          </button>
                                        )
                                      })}
                                    </div>
                                    <div className={css.hotBoardHead}>
                                      <span>排名</span>
                                      <span>热门视频</span>
                                      <span>热度</span>
                                      <span style={{ textAlign: 'right' }}>互动/播放</span>
                                    </div>
                                    {displayedVideos.map((v, i) => {
                                      const rankStr = String(i + 1).padStart(2, '0')
                                      const isTop3 = i < 3
                                      const heatPct = typeof v.heat === 'number' && v.heat > 0 ? Math.min(100, Math.max(8, v.heat)) : Math.max(12, 100 - i * 4)
                                      const likesText = typeof v.diggCount === 'number' && v.diggCount > 0
                                        ? (v.diggCount >= 10000 ? `${(v.diggCount / 10000).toFixed(2).replace(/\.?0+$/, '')}w赞` : `${v.diggCount}赞`)
                                        : (v.playCount ? `播 ${v.playCount}` : (v.metric || '-'))
                                      const subMeta = [
                                        v.author ? `@${v.author}` : '',
                                        v.publishDate || '',
                                        v.fansCount ? `粉 ${v.fansCount}` : '',
                                        v.viralRatio ? `爆款 ${v.viralRatio}` : '',
                                        v.finishRate ? `完播 ${v.finishRate}` : '',
                                        v.followGain ? `涨粉 ${v.followGain}` : '',
                                      ].filter(Boolean).join(' · ')
                                      const vKey = v.awemeId || v.url || v.title
                                      const isFocused = vKey === fKey
                                      return (
                                        <div
                                          key={`rv-${effectiveTabKey}-${i}`}
                                          className={`${css.hotBoardRow} ${isFocused ? css.hotBoardRowFocused : ''}`}
                                          style={{ cursor: 'pointer' }}
                                          onClick={() => setFocusedHotVideoKey(vKey)}
                                        >
                                          <span className={isTop3 ? `${css.hotBoardRank} ${css.hotBoardRankTop}` : css.hotBoardRank}>{rankStr}</span>
                                          <div className={css.hotBoardTitleCol}>
                                            {v.url ? (
                                              <a href={v.url} target="_blank" rel="noreferrer" className={css.hotBoardTitle} title={v.title} onClick={e => e.stopPropagation()}>
                                                {v.title}
                                              </a>
                                            ) : (
                                              <span className={css.hotBoardTitle} title={v.title}>{v.title}</span>
                                            )}
                                            {subMeta && <span className={css.hotBoardSub}>{subMeta}</span>}
                                            {((effectiveTabKey === 'all' && (v.boardLabels?.length || 0) > 0) || v.matchedKeywords?.[0] || v.matchedKeyword) && (
                                              <div className={css.hotRowTagList}>
                                                {effectiveTabKey === 'all' && v.boardLabels?.slice(0, 2).map((bl, bi) => (
                                                  <span key={`bl-${bi}`} className={css.hotRowMetricTag}>{bl}</span>
                                                ))}
                                                {((v.matchedKeywords && v.matchedKeywords[0]) || v.matchedKeyword) && (
                                                  <span className={css.hotRowMetricTag}>#{v.matchedKeywords?.[0] || v.matchedKeyword}</span>
                                                )}
                                              </div>
                                            )}
                                          </div>
                                          <div className={css.hotBoardHeatCol} title={`热度 ${heatPct}`}>
                                            <div className={css.hotBoardBarTrack}>
                                              <div
                                                className={isTop3 ? `${css.hotBoardBarFill} ${css.hotBoardBarFillTop}` : css.hotBoardBarFill}
                                                style={{ width: `${heatPct}%` }}
                                              />
                                            </div>
                                          </div>
                                          <span className={css.hotBoardLikes}>{likesText}</span>
                                        </div>
                                      )
                                    })}
                                  </div>

                                  {focusedVideo && (
                                    <div className={css.hotDetailCard}>
                                      <span className={css.hotDetailRankBadge}>NO.{String(focusedIdx + 1).padStart(2, '0')}</span>
                                      <h3 className={css.hotDetailTitle}>{focusedVideo.title}</h3>
                                      <div className={css.hotDetailMetrics}>
                                        <div>
                                          <div className={css.hotDetailMetricLabel}>{fBigLabel}</div>
                                          <div className={css.hotDetailBigNum}>{fBigMetric}</div>
                                        </div>
                                        <div style={{ flex: 1, minWidth: 0 }}>
                                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--qb-ink3)', marginBottom: 6 }}>
                                            <span>热度</span>
                                            <span>{fHeat}</span>
                                          </div>
                                          <div className={css.hotBoardBarTrack}>
                                            <div className={`${css.hotBoardBarFill} ${css.hotBoardBarFillTop}`} style={{ width: `${fHeat}%` }} />
                                          </div>
                                        </div>
                                      </div>
                                      <button
                                        type="button"
                                        className={css.hotDetailCopyBtn}
                                        onClick={() => void openTranscriptFor(focusedVideo)}
                                      >
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                                          <span style={{ fontSize: 13, fontWeight: 600 }}>查看原文案</span>
                                          <span style={{ fontSize: 11.5, color: 'var(--qb-ink3)' }}>
                                            {fCached?.text ? `约 ${fCached.charCount} 字 · 可复制` : '点击提取原视频口播文案'}
                                          </span>
                                        </div>
                                        <span style={{ color: 'var(--qb-ink3)', fontSize: 15 }}>›</span>
                                      </button>
                                      <div className={css.hotDetailActions}>
                                        <button
                                          type="button"
                                          className={css.hotDetailImitateBtn}
                                          disabled={Boolean(copyGenProgress)}
                                          onClick={() => void runCopyGeneration(focusedVideo, focusedIdx + 1, 'imitate')}
                                        >
                                          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', lineHeight: 1.25 }}>
                                            <span style={{ fontSize: 13.5, fontWeight: 700 }}>仿写</span>
                                            <span style={{ fontSize: 10.5, color: 'var(--qb-ink3)' }}>沿用原文结构</span>
                                          </div>
                                        </button>
                                        <button
                                          type="button"
                                          className={css.hotDetailOriginalBtn}
                                          disabled={Boolean(copyGenProgress)}
                                          onClick={() => {
                                            setOriginalModalVideo({ ...focusedVideo, _rank: focusedIdx + 1 })
                                            setShowCustomPersonaInput(false)
                                          }}
                                        >
                                          <span style={{ color: '#f97316', fontSize: 13 }}>✦</span>
                                          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', lineHeight: 1.25 }}>
                                            <span style={{ fontSize: 13.5, fontWeight: 700 }}>原创</span>
                                            <span style={{ fontSize: 10.5, opacity: 0.72 }}>选写法 · 选口吻</span>
                                          </div>
                                          <span style={{ color: '#f97316', fontSize: 14 }}>→</span>
                                        </button>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              )
                            })()}
                            {(researchData?.webHits?.length || 0) > 0 && (
                              <div className={css.researchRefList}>
                                {(researchData?.webHits || []).slice(0, 3).map((w, i) => (
                                  <div key={`rw-${i}`} className={css.researchRefRow}>
                                    <span className={css.researchRefBadge}>全网参考</span>
                                    <span>{w.title}</span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        ) : (
                          <div
                            style={{
                              border: '1px dashed var(--qb-line)',
                              borderRadius: 10,
                              padding: '18px 16px',
                              textAlign: 'center',
                              background: 'var(--qb-surface)',
                            }}
                          >
                            <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--qb-ink)', marginBottom: 4 }}>
                              {searchExecuted ? '暂未抓到匹配的热门视频' : '尚未执行热点搜索'}
                            </div>
                            <div style={{ fontSize: 12, color: 'var(--qb-ink3)' }}>
                              {searchExecuted
                                ? '如需补充抖音登录态，可点右上角「去账号管理授权」后再重搜，或返回上一步调整关键词'
                                : '点击右上角「开始搜索」直接检索，如需管理抖音账号可前往「去账号管理授权」'}
                            </div>
                          </div>
                        )}

                      </div>
                    )
                  })()}
                </>
              ) : (
                /* 小步骤 4：写文案（仿写/原创进度 + 文案预览 + AI 法务审查） */
                renderCopyStep4()
              )}
            </div>


            <div className={css.actionBar}>
              <button
                type="button"
                className={css.btnGhost}
                onClick={() => {
                  if (track === 'clone') {
                    if (topicSubStep === 4) setTopicSubStep(3)
                    else setWizardStep(3)
                  }
                  else if (topicSubStep === 4) setTopicSubStep(3)
                  else if (topicSubStep === 3) setTopicSubStep(2)
                  else setWizardStep(3)
                }}
              >
                {track === 'clone'
                  ? (topicSubStep === 4 ? '返回提取文案' : '返回对标爆款')
                  : topicSubStep === 4 ? '返回挑爆款' : topicSubStep === 3 ? '返回选关键词' : '上一步'}
              </button>
              <div className={css.footRight}>
                {track === 'clone' ? (
                  topicSubStep !== 4 ? (
                    copyPreview ? (
                      <button
                        type="button"
                        className={css.btnPrimary}
                        onClick={() => setTopicSubStep(4)}
                      >
                        进入第 3 步：写文案 →
                      </button>
                    ) : (
                      <span style={{ fontSize: 12, color: 'var(--qb-ink3)' }}>
                        确认左侧提取的原文案后，在右侧点击「仿写」或「原创」进入写文案
                      </span>
                    )
                  ) : null
                ) : topicSubStep < 3 ? (
                  <button
                    type="button"
                    className={css.btnPrimary}
                    disabled={researchLoading || Boolean(authorizingPluginId)}
                    onClick={() => {
                      if (topicSubStep === 1) setTopicSubStep(2)
                      else void goToSearchStep()
                    }}
                  >
                    {topicSubStep === 1 ? '下一步：选关键词' : '下一步：挑爆款'}
                  </button>
                ) : topicSubStep === 3 ? (
                  copyPreview ? (
                    <button
                      type="button"
                      className={css.btnPrimary}
                      onClick={() => setTopicSubStep(4)}
                    >
                      进入第 4 步：写文案 →
                    </button>
                  ) : (
                    <span style={{ fontSize: 12, color: 'var(--qb-ink3)' }}>
                      点左侧任意爆款视频，在右侧卡片点击「仿写」或「原创」进入写文案
                    </span>
                  )
                ) : null}
              </div>
            </div>
          </>
        )
      })()}

      {/* STEP 5: 配音合成 */}
      {wizardStep === 5 && mode === 'template' && (() => {
        const scriptText = voiceoverScript.trim()
        const charCount = scriptText.replace(/\s+/g, '').length
        const estSec = Math.max(1, Math.round(charCount / (4.4 * voiceoverSpeed)))
        const estLabel = formatVoiceDuration(estSec)
        const q = voiceoverSearch.trim().toLowerCase()
        const filteredVoices = q
          ? voiceoverItems.filter(v =>
              v.name.toLowerCase().includes(q) || v.subtitle.toLowerCase().includes(q),
            )
          : voiceoverItems
        const activeVoice = voiceoverItems.find(v => v.key === selectedVoiceKey) || voiceoverItems[0]
        const isResultView = voiceoverMode === 'result' && Boolean(voiceoverResult)
        const totalTicks = 56
        const activeTickIdx = Math.min(totalTicks - 1, Math.floor((voiceoverProgress / 100) * totalTicks))

        const waveCount = 56
        const waveSeed = voiceoverResult?.createdAt || 1024
        const waveHeights = Array.from({ length: waveCount }, (_, i) => {
          const n = Math.sin((i + 1) * 0.72 + (waveSeed % 97)) * 0.5 + Math.cos((i + 3) * 1.45) * 0.35 + 0.5
          return Math.max(16, Math.min(92, Math.round(20 + Math.abs(n) * 62)))
        })
        const totalDur = voiceoverDuration || voiceoverResult?.durationSec || 0
        const playRatio = totalDur > 0 ? Math.max(0, Math.min(1, voiceoverCurrentTime / totalDur)) : 0
        const effectiveRatio = voiceoverScrubRatio ?? playRatio
        const displayCurrentTime = voiceoverScrubRatio !== null ? voiceoverScrubRatio * totalDur : voiceoverCurrentTime
        const indicatorRatio = voiceoverScrubRatio ?? voiceoverHoverRatio
        const fileExt = (() => {
          const src = (voiceoverResult?.path || voiceoverResult?.localUrl || '').split('?')[0]
          const m = src.match(/\.([a-z0-9]{2,5})$/i)
          return m ? m[1].toUpperCase() : 'MP3'
        })()
        const toggleResultPlayback = () => {
          const el = voiceoverPlayerRef.current
          if (!el) return
          stopVoicePreview()
          if (el.paused) {
            void el.play().catch(() => {})
          } else {
            el.pause()
          }
        }
        const getWaveRatioFromClientX = (clientX: number) => {
          const rect = voiceWaveRef.current?.getBoundingClientRect()
          if (!rect || rect.width <= 0) return 0
          return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width))
        }
        const seekResultAudioByRatio = (ratio: number, autoPlay: boolean) => {
          const el = voiceoverPlayerRef.current
          if (!el) return
          const dur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : totalDur
          if (dur <= 0) return
          const clamped = Math.max(0, Math.min(1, ratio))
          const nextTime = clamped * dur
          el.currentTime = nextTime
          setVoiceoverCurrentTime(nextTime)
          if (autoPlay && el.paused) {
            stopVoicePreview()
            void el.play().catch(() => {})
          }
        }
        const handleWavePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
          if (e.button !== 0 && e.pointerType === 'mouse') return
          e.preventDefault()
          try {
            e.currentTarget.setPointerCapture(e.pointerId)
          } catch { /* ignore */ }
          const ratio = getWaveRatioFromClientX(e.clientX)
          setVoiceoverScrubbing(true)
          setVoiceoverScrubRatio(ratio)
          setVoiceoverHoverRatio(ratio)
          seekResultAudioByRatio(ratio, true)
        }
        const handleWavePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
          const ratio = getWaveRatioFromClientX(e.clientX)
          setVoiceoverHoverRatio(ratio)
          if (voiceoverScrubbing) {
            setVoiceoverScrubRatio(ratio)
            seekResultAudioByRatio(ratio, false)
          }
        }
        const handleWavePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
          if (!voiceoverScrubbing) return
          try {
            if (e.currentTarget.hasPointerCapture(e.pointerId)) {
              e.currentTarget.releasePointerCapture(e.pointerId)
            }
          } catch { /* ignore */ }
          const ratio = getWaveRatioFromClientX(e.clientX)
          setVoiceoverScrubbing(false)
          setVoiceoverScrubRatio(null)
          seekResultAudioByRatio(ratio, true)
        }
        const handleWavePointerLeave = () => {
          if (!voiceoverScrubbing) {
            setVoiceoverHoverRatio(null)
          }
        }

        if (voiceoverSynthesizing) {
          return (
            <div className={css.voicePage}>
              <div className={css.voiceGenStage}>
                <div className={css.voiceGenTopRow}>
                  <span className={css.voiceGenLine} />
                  <span className={css.voiceGenLabel}>正在生成配音</span>
                  <span className={css.voiceGenLine} />
                </div>
                <div className={css.voiceGenPctRow}>
                  <span className={css.voiceGenPctNum}>{voiceoverProgress}</span>
                  <span className={css.voiceGenPctUnit}>%</span>
                </div>
                <div className={css.voiceGenTicks} aria-label={`配音合成进度 ${voiceoverProgress}%`}>
                  {Array.from({ length: totalTicks }, (_, idx) => (
                    <span
                      key={idx}
                      className={[
                        css.voiceGenTick,
                        idx < activeTickIdx ? css.voiceGenTickDone : '',
                        idx === activeTickIdx ? css.voiceGenTickActive : '',
                      ].filter(Boolean).join(' ')}
                    />
                  ))}
                </div>
                <div className={css.voiceGenHint}>{voiceoverProgressHint}</div>
              </div>
            </div>
          )
        }

        return (
          <div className={css.voicePage}>
            <input
              ref={voiceUploadInputRef}
              type="file"
              accept=".mp3,.wav,.m4a,.aac,.flac,.ogg,.opus"
              style={{ display: 'none' }}
              onChange={e => { void handleUploadVoiceFile(e.target.files) }}
            />

            <div className={css.voiceHeader}>
              <div className={css.voiceHeaderLeft}>
                <button
                  type="button"
                  className={css.copyBackCircle}
                  title={isResultView ? '返回编辑文案' : '返回文案预览'}
                  onClick={() => {
                    stopVoicePreview()
                    stopVoiceoverPlayer()
                    if (isResultView) {
                      setVoiceoverMode('script')
                    } else {
                      setWizardStep(4)
                    }
                  }}
                >
                  ‹
                </button>
                <span className={css.voiceDot} />
                <span className={css.voiceTitle}>配音合成</span>
                <span className={css.voicePill}>{charCount} 字 · 整篇配音</span>
              </div>
              <button
                type="button"
                className={css.voiceHistoryBtn}
                title={voiceoverHistory.length > 0 ? `查看历史配音（${voiceoverHistory.length}）` : '暂无历史配音'}
                onClick={() => setVoiceoverHistoryOpen(v => !v)}
              >
                <span style={{ fontSize: 15 }}>▷</span>
                {voiceoverHistory.length > 0 && (
                  <span className={css.voiceHistoryCount}>{voiceoverHistory.length}</span>
                )}
              </button>
            </div>

            {voiceoverHistoryOpen && voiceoverHistory.length > 0 && (
              <div className={css.voiceResultCard} style={{ marginBottom: 14 }}>
                <div className={css.voiceResultTop}>
                  <span style={{ fontSize: 13, fontWeight: 700 }}>本次会话历史配音（{voiceoverHistory.length}）</span>
                  <button
                    type="button"
                    className={css.btnGhost}
                    onClick={() => setVoiceoverHistoryOpen(false)}
                  >
                    收起
                  </button>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8 }}>
                  {voiceoverHistory.map(h => (
                    <div
                      key={h.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        padding: '8px 10px',
                        borderRadius: 10,
                        background: 'var(--qb-surface-2, rgba(0,0,0,0.03))',
                      }}
                    >
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontSize: 13, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {h.voiceName} · {h.emotionName || '自然'} · {h.speed.toFixed(1)}x · {formatVoiceDuration(h.durationSec)}
                        </div>
                        <div style={{ fontSize: 11.5, opacity: 0.65, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {h.title}
                        </div>
                      </div>
                      <audio controls src={h.localUrl || h.audioUrl} style={{ height: 32, maxWidth: 240 }} />
                      <button
                        type="button"
                        className={css.btnGhost}
                        onClick={() => {
                          stopVoiceoverPlayer()
                          setVoiceoverResult({
                            path: h.path,
                            audioUrl: h.audioUrl,
                            localUrl: h.localUrl,
                            durationSec: h.durationSec,
                            voiceId: h.voiceId,
                            voiceName: h.voiceName,
                            emotionName: h.emotionName || '自然',
                            speed: h.speed,
                            instruction: h.instruction,
                            createdAt: h.createdAt,
                          })
                          setVoiceoverDuration(h.durationSec)
                          setVoiceoverMode('result')
                          setVoiceoverHistoryOpen(false)
                        }}
                      >
                        使用此版
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className={css.voiceGrid}>
              {/* Left: Voice Library */}
              <div className={css.voiceLeftCard}>
                <div className={css.voicePanelHead}>
                  <span>选择音色</span>
                  <span>
                    {voiceoverItems.length} 个
                    {onOpenPublicAssets && (
                      <>
                        {' · '}
                        <button
                          type="button"
                          className={css.voicePanelManageBtn}
                          onClick={onOpenPublicAssets}
                        >
                          管理
                        </button>
                      </>
                    )}
                  </span>
                </div>

                <div className={css.voiceSearchWrap}>
                  <span className={css.voiceSearchIcon}>⌕</span>
                  <input
                    type="text"
                    className={css.voiceSearchInput}
                    placeholder="搜索音色"
                    value={voiceoverSearch}
                    onChange={e => setVoiceoverSearch(e.target.value)}
                  />
                </div>

                <div className={css.voiceList}>
                  {voiceoverLoading && voiceoverItems.length === 0 ? (
                    <div style={{ fontSize: 12.5, opacity: 0.6, padding: '20px 8px', textAlign: 'center' }}>
                      正在加载音色库…
                    </div>
                  ) : filteredVoices.length === 0 ? (
                    <div style={{ fontSize: 12.5, opacity: 0.6, padding: '20px 8px', textAlign: 'center' }}>
                      未找到匹配音色
                    </div>
                  ) : (
                    filteredVoices.map(v => {
                      const active = v.key === (activeVoice?.key || '')
                      const playing = playingVoicePreviewId === v.key
                      return (
                        <div
                          key={v.key}
                          className={[css.voiceItem, active ? css.voiceItemActive : ''].filter(Boolean).join(' ')}
                          onClick={() => setSelectedVoiceKey(v.key)}
                        >
                          <button
                            type="button"
                            className={css.voicePlayBtn}
                            title={playing ? '停止试听' : '试听音色'}
                            onClick={e => {
                              e.stopPropagation()
                              void handlePreviewVoiceItem(v)
                            }}
                          >
                            {playing ? '■' : '▶'}
                          </button>
                          <div className={css.voiceItemMeta}>
                            <div className={css.voiceItemName}>{v.name}</div>
                            <div className={css.voiceItemSub}>{v.subtitle}</div>
                          </div>
                          {active && <span className={css.voiceActiveBadge}>使用中</span>}
                        </div>
                      )
                    })
                  )}
                </div>

                <div className={css.voiceUploadSplit}>
                  <button
                    type="button"
                    className={`${css.voiceUploadBtn} ${css.voiceUploadBtnRecord}`}
                    disabled={voiceUploading}
                    onClick={() => openVoiceRecordModal()}
                  >
                    <span>🎙</span>
                    <span>{voiceUploading ? '上传中…' : '录音克隆'}</span>
                  </button>
                  <button
                    type="button"
                    className={css.voiceUploadBtn}
                    disabled={voiceUploading}
                    onClick={() => voiceUploadInputRef.current?.click()}
                  >
                    <span>↑</span>
                    <span>{voiceUploading ? '上传中…' : '上传文件'}</span>
                  </button>
                </div>
              </div>

              {/* Right: Either Script Editor OR Post-Synthesis Result Card */}
              {isResultView && voiceoverResult ? (
                <div className={css.voiceRightCol}>
                  <audio
                    ref={voiceoverPlayerRef}
                    src={voiceoverResult.localUrl || voiceoverResult.audioUrl}
                    preload="metadata"
                    onLoadedMetadata={e => {
                      const dur = e.currentTarget.duration
                      if (Number.isFinite(dur) && dur > 0) setVoiceoverDuration(dur)
                    }}
                    onTimeUpdate={e => setVoiceoverCurrentTime(e.currentTarget.currentTime)}
                    onPlay={() => setVoiceoverPlaying(true)}
                    onPause={() => setVoiceoverPlaying(false)}
                    onEnded={() => {
                      setVoiceoverPlaying(false)
                      setVoiceoverCurrentTime(0)
                    }}
                  />

                  <div className={css.voiceResultMainCard}>
                    <div className={css.voiceScriptHead}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0, whiteSpace: 'nowrap' }}>
                        <span className={css.voiceDot} />
                        <span className={css.voiceScriptLabel}>配音成品</span>
                        <span className={css.voiceScriptEn}>VOICE OVER</span>
                        <button
                          type="button"
                          className={css.voiceEditScriptLink}
                          onClick={() => {
                            stopVoiceoverPlayer()
                            setVoiceoverMode('script')
                          }}
                        >
                          编辑文案
                        </button>
                      </div>
                      <span
                        className={css.voiceScriptMeta}
                        title={`${voiceoverResult.voiceName} · ${voiceoverResult.emotionName || '自然'} · ${voiceoverResult.speed.toFixed(1)}x · ${formatVoiceDuration(totalDur || 1)}`}
                      >
                        {voiceoverResult.voiceName} · {(voiceoverResult.emotionName || '自然').length > 8 ? `${(voiceoverResult.emotionName || '自然').slice(0, 6)}…` : (voiceoverResult.emotionName || '自然')} · {voiceoverResult.speed.toFixed(1)}x · {formatVoiceDuration(totalDur || 1)}
                      </span>
                    </div>

                    <div className={css.voicePlayerWrap}>
                      <button
                        type="button"
                        className={css.voiceBigPlayBtn}
                        title={voiceoverPlaying ? '暂停播放' : '播放配音'}
                        onClick={toggleResultPlayback}
                      >
                        {voiceoverPlaying ? '❚❚' : '▶'}
                      </button>
                      <div className={css.voiceWaveArea}>
                        <div
                          ref={voiceWaveRef}
                          className={[css.voiceWaveBars, voiceoverScrubbing ? css.voiceWaveBarsScrubbing : ''].filter(Boolean).join(' ')}
                          role="slider"
                          aria-label="音频播放进度"
                          aria-valuemin={0}
                          aria-valuemax={Math.round(totalDur || 0)}
                          aria-valuenow={Math.round(displayCurrentTime)}
                          title="点击或按住拖动波形，从任意位置开始播放"
                          onPointerDown={handleWavePointerDown}
                          onPointerMove={handleWavePointerMove}
                          onPointerUp={handleWavePointerEnd}
                          onPointerCancel={handleWavePointerEnd}
                          onPointerLeave={handleWavePointerLeave}
                        >
                          {waveHeights.map((h, idx) => {
                            const barPos = (idx + 0.5) / waveCount
                            const played = barPos <= effectiveRatio
                            const preview = !voiceoverScrubbing && voiceoverHoverRatio !== null && !played && barPos <= voiceoverHoverRatio
                            return (
                              <span
                                key={idx}
                                className={[
                                  css.voiceWaveBar,
                                  played ? css.voiceWaveBarPlayed : '',
                                  preview ? css.voiceWaveBarPreview : '',
                                ].filter(Boolean).join(' ')}
                                style={{ height: `${h}%` }}
                              />
                            )
                          })}
                          {(effectiveRatio > 0 || voiceoverScrubbing) && (
                            <span
                              className={css.voiceWavePlayhead}
                              style={{ left: `${effectiveRatio * 100}%` }}
                              aria-hidden="true"
                            >
                              <span className={css.voiceWavePlayheadDot} />
                            </span>
                          )}
                          {indicatorRatio !== null && totalDur > 0 && (
                            <span
                              className={css.voiceWaveHoverGuide}
                              style={{ left: `${indicatorRatio * 100}%` }}
                              aria-hidden="true"
                            >
                              <span className={css.voiceWaveTooltip}>
                                {indicatorRatio > 0 ? formatVoiceDuration(indicatorRatio * totalDur) : '0:00'}
                              </span>
                            </span>
                          )}
                        </div>
                        <div className={css.voiceTimeRow}>
                          <span className={css.voiceTimeCurrent}>
                            {displayCurrentTime > 0 ? formatVoiceDuration(displayCurrentTime) : '0:00'}
                          </span>
                          <span>{formatVoiceDuration(totalDur || 1)}</span>
                        </div>
                      </div>
                    </div>

                    <div className={css.voiceControlBar}>
                      <div className={css.voiceSpeedRow}>
                        <span className={css.voiceSpeedLabel}>语速</span>
                        <span className={css.voiceSpeedPill}>{voiceoverSpeed.toFixed(1)}x</span>
                        <div className={css.voiceSliderWrap}>
                          <input
                            type="range"
                            min={0.5}
                            max={2.0}
                            step={0.1}
                            value={voiceoverSpeed}
                            className={css.voiceSlider}
                            onChange={e => setVoiceoverSpeed(Number(e.target.value))}
                          />
                          <div className={css.voiceSliderTicks}>
                            <span>0.5x 慢</span>
                            <span>1.0x 正常</span>
                            <span>2.0x 快</span>
                          </div>
                        </div>
                        <span className={css.voiceSpeedHint}>重新配音后生效</span>
                      </div>
                      <div className={css.voiceParamRow}>
                        <div className={css.voiceParamGroup}>
                          <span className={css.voiceParamLabel}>模型</span>
                          <div
                            className={css.voiceEngineSeg}
                            role="radiogroup"
                            aria-label="配音模型"
                            title="自动模式下，参考音频/情感音频走 AutoDL (IndexTTS2)，预设/克隆音色走 NiwaAI"
                          >
                            {([
                              ['auto', '自动'],
                              ['niwa', 'NiwaAI'],
                              ['indextts', 'AutoDL'],
                            ] as const).map(([val, label]) => (
                              <button
                                key={val}
                                type="button"
                                role="radio"
                                aria-checked={voiceoverEngine === val}
                                className={[css.voiceEngineBtn, voiceoverEngine === val ? css.voiceEngineBtnActive : ''].filter(Boolean).join(' ')}
                                onClick={() => setVoiceoverEngine(val)}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                        </div>
                        <div className={css.voiceParamGroup}>
                          <span className={css.voiceParamLabel}>情绪</span>
                          <div className={css.voiceEmotionPill}>
                            <select
                              className={css.voiceEmotionSelect}
                              value={selectedEmotionId}
                              onChange={e => setSelectedEmotionId(e.target.value)}
                            >
                              <option value="natural">自然</option>
                              {voiceoverEmotions.map(em => (
                                <option key={em.id} value={em.id} title={em.name}>
                                  {em.name.length > 14 ? `${em.name.slice(0, 12)}…` : em.name}{em.kind === 'sample' ? ' · 音频' : ''}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className={css.voiceActionRow}>
                    <button
                      type="button"
                      className={css.voiceActionCard}
                      onClick={() => setVoiceoverEmotionPickerOpen(v => !v)}
                    >
                      <span className={css.voiceActionIcon}>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <line x1="4" y1="21" x2="4" y2="14" />
                          <line x1="4" y1="10" x2="4" y2="3" />
                          <line x1="12" y1="21" x2="12" y2="12" />
                          <line x1="12" y1="8" x2="12" y2="3" />
                          <line x1="20" y1="21" x2="20" y2="16" />
                          <line x1="20" y1="12" x2="20" y2="3" />
                          <line x1="1" y1="14" x2="7" y2="14" />
                          <line x1="9" y1="8" x2="15" y2="8" />
                          <line x1="17" y1="16" x2="23" y2="16" />
                        </svg>
                      </span>
                      <span className={css.voiceActionMeta}>
                        <span className={css.voiceActionTitle}>调整情绪</span>
                        <span className={css.voiceActionSub}>整篇表达 · 重新配音</span>
                      </span>
                    </button>
                    <button
                      type="button"
                      className={css.voiceActionCard}
                      onClick={() => { void handleSynthesizeVoice() }}
                    >
                      <span className={css.voiceActionIcon}>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M21 12a9 9 0 1 1-2.64-6.36" />
                          <polyline points="21 3 21 9 15 9" />
                        </svg>
                      </span>
                      <span className={css.voiceActionMeta}>
                        <span className={css.voiceActionTitle}>重新配音</span>
                        <span className={css.voiceActionSub}>按当前音色、情绪与语速</span>
                      </span>
                    </button>
                    <a
                      href={voiceoverResult.localUrl || voiceoverResult.audioUrl}
                      download={`${(voiceoverTitle.trim() || 'voiceover').slice(0, 30)}.${fileExt.toLowerCase()}`}
                      className={css.voiceActionCard}
                    >
                      <span className={css.voiceActionIcon}>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                          <polyline points="7 10 12 15 17 10" />
                          <line x1="12" y1="15" x2="12" y2="3" />
                        </svg>
                      </span>
                      <span className={css.voiceActionMeta}>
                        <span className={css.voiceActionTitle}>下载音频</span>
                        <span className={css.voiceActionSub}>{fileExt} · {formatVoiceDuration(totalDur || 1)}</span>
                      </span>
                    </a>
                  </div>

                  {voiceoverEmotionPickerOpen && (
                    <div className={css.voiceEmotionDrawer}>
                      <span style={{ fontSize: 12.5, fontWeight: 600, marginRight: 4 }}>选择情绪并重新配音：</span>
                      {[{ id: 'natural', name: '自然' }, ...voiceoverEmotions].map(em => (
                        <button
                          key={em.id}
                          type="button"
                          className={[css.voiceEmotionChip, selectedEmotionId === em.id ? css.voiceEmotionChipActive : ''].filter(Boolean).join(' ')}
                          onClick={() => {
                            setSelectedEmotionId(em.id)
                            void handleSynthesizeVoice(em.id)
                          }}
                        >
                          {em.name}
                        </button>
                      ))}
                    </div>
                  )}

                  <div className={css.voiceRightCta}>
                    <button
                      type="button"
                      className={css.voiceStartBtn}
                      disabled={busy}
                      onClick={() => {
                        stopVoiceoverPlayer()
                        launchVideoWithVoiceover(false)
                      }}
                    >
                      <span className={css.voiceStartIconBox} style={{ color: '#ffffff' }}>
                        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                          <circle cx="12" cy="7" r="4" />
                        </svg>
                      </span>
                      <span className={css.voiceStartText}>
                        <span className={css.voiceStartTitle}>
                          {busy
                            ? '正在进入成片流程…'
                            : track === 'animation'
                              ? '前往生成视频'
                              : '前往生成数字人'}
                        </span>
                        <span className={css.voiceStartSub}>
                          {track === 'animation'
                            ? '带着这条配音，生成动效口播视频'
                            : '带着这条配音，生成数字人口播视频'}
                        </span>
                      </span>
                      <span className={css.voiceNextArrowBox}>→</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className={css.voiceRightCard}>
                  <div className={css.voiceScriptHead}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span className={css.voiceDot} />
                      <span className={css.voiceScriptLabel}>待配音文案</span>
                      <span className={css.voiceScriptEn}>SCRIPT</span>
                      {voiceoverResult && (
                        <button
                          type="button"
                          className={css.voiceEditScriptLink}
                          onClick={() => setVoiceoverMode('result')}
                        >
                          查看配音成品 →
                        </button>
                      )}
                    </div>
                    <span className={css.voiceScriptMeta}>
                      {charCount} 字 · 预计 {estLabel}
                    </span>
                  </div>

                  <div className={css.voiceScriptBody}>
                    <div className={css.voiceScriptTitleRow}>
                      <input
                        type="text"
                        className={css.voiceScriptTitleInput}
                        placeholder="输入视频标题"
                        value={voiceoverTitle}
                        onChange={e => setVoiceoverTitle(e.target.value)}
                      />
                      <span className={css.voiceTitleNoReadTag}>仅展示 · 不配音</span>
                    </div>
                    <textarea
                      className={css.voiceScriptTextarea}
                      placeholder="在此粘贴或编辑待配音的口播文案…"
                      value={voiceoverScript}
                      onChange={e => setVoiceoverScript(e.target.value)}
                    />
                  </div>

                  <div className={css.voiceControlBar}>
                    <div className={css.voiceSpeedRow}>
                      <span className={css.voiceSpeedLabel}>语速</span>
                      <span className={css.voiceSpeedPill}>{voiceoverSpeed.toFixed(1)}x</span>
                      <div className={css.voiceSliderWrap}>
                        <input
                          type="range"
                          min={0.5}
                          max={2.0}
                          step={0.1}
                          value={voiceoverSpeed}
                          className={css.voiceSlider}
                          onChange={e => setVoiceoverSpeed(Number(e.target.value))}
                        />
                        <div className={css.voiceSliderTicks}>
                          <span>0.5x 慢</span>
                          <span>1.0x 正常</span>
                          <span>2.0x 快</span>
                        </div>
                      </div>
                      <span className={css.voiceSpeedHint}>整篇配音使用此语速</span>
                    </div>
                    <div className={css.voiceParamRow}>
                      <div className={css.voiceParamGroup}>
                        <span className={css.voiceParamLabel}>模型</span>
                        <div
                          className={css.voiceEngineSeg}
                          role="radiogroup"
                          aria-label="配音模型"
                          title="自动模式下，参考音频/情感音频走 AutoDL (IndexTTS2)，预设/克隆音色走 NiwaAI"
                        >
                          {([
                            ['auto', '自动'],
                            ['niwa', 'NiwaAI'],
                            ['indextts', 'AutoDL'],
                          ] as const).map(([val, label]) => (
                            <button
                              key={val}
                              type="button"
                              role="radio"
                              aria-checked={voiceoverEngine === val}
                              className={[css.voiceEngineBtn, voiceoverEngine === val ? css.voiceEngineBtnActive : ''].filter(Boolean).join(' ')}
                              onClick={() => setVoiceoverEngine(val)}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className={css.voiceParamGroup}>
                        <span className={css.voiceParamLabel}>情绪</span>
                        <div className={css.voiceEmotionPill}>
                          <select
                            className={css.voiceEmotionSelect}
                            value={selectedEmotionId}
                            onChange={e => setSelectedEmotionId(e.target.value)}
                          >
                            <option value="natural">自然</option>
                            {voiceoverEmotions.map(em => (
                              <option key={em.id} value={em.id} title={em.name}>
                                {em.name.length > 14 ? `${em.name.slice(0, 12)}…` : em.name}{em.kind === 'sample' ? ' · 音频' : ''}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {voiceoverError && (
              <div className={css.error} style={{ marginTop: 12 }}>
                {voiceoverError}
              </div>
            )}

            {!isResultView && (() => {
              const activeEmo = voiceoverEmotions.find(e => e.id === selectedEmotionId)
              const willUseIndexTts = voiceoverEngine === 'indextts' || (
                voiceoverEngine === 'auto' && (activeVoice?.voiceKind === 'sample' || activeEmo?.kind === 'sample')
              )
              const engineLabel = willUseIndexTts ? 'AutoDL · IndexTTS2' : 'NiwaAI'
              return (
              <div className={css.voiceCtaArea}>
                <button
                  type="button"
                  className={css.voiceStartBtn}
                  disabled={!scriptText}
                  onClick={() => { void handleSynthesizeVoice() }}
                >
                  <span className={css.voiceStartIconBox}>|||||</span>
                  <span className={css.voiceStartText}>
                    <span className={css.voiceStartTitle}>开始配音</span>
                    <span className={css.voiceStartSub}>
                      用「{activeVoice?.name || '默认音色'}」· {engineLabel} 合成 · 约 {estLabel}
                    </span>
                  </span>
                  <span className={css.voiceNextArrowBox}>→</span>
                </button>

                <button
                  type="button"
                  className={css.voiceSkipLink}
                  disabled={busy}
                  onClick={() => launchVideoWithVoiceover(true)}
                >
                  跳过单独配音，直接进入生成数字人 →
                </button>
              </div>
              )
            })()}
          </div>
        )
      })()}

      {/* STEP 6A: Clean Full-Width Digital Human Step (Select -> Generate -> Preview, no legacy 6-step sidebar) */}
      {wizardStep === 6 && mode === 'template' && run && (() => {
        const step3 = run.steps.find(s => s.index === 3)
        const step5 = run.steps.find(s => s.index === 5)
        const step6 = run.steps.find(s => s.index === 6)
        const activeStep = run.steps.find(s => s.index === run.currentStep) || step6 || step3 || run.steps[0]

        // 1. Choosing Avatar & Template (Reference-style Studio)
        if (step3 && step3.status === 'awaiting_review' && run.currentStep === 3) {
          return renderStepCard(step3)
        }

        // 1b. Brief sub-second init before Step 3 studio is ready (never mislabel as "generating video")
        if (run.status === 'running' && run.currentStep <= 3) {
          return (
            <div className={css.dhStudioShell}>
              <div className={css.dhStudio}>
                <div className={css.dhTopBar}>
                  <div className={css.dhTopLeft}>
                    <button
                      type="button"
                      className={css.dhCircleBtn}
                      title="返回第 5 步配音合成"
                      onClick={() => returnToStep5FromRun(run)}
                    >
                      ‹
                    </button>
                    <span className={css.dhBrandTitle}>
                      <span className={css.dhDot} />
                      数字人
                    </span>
                  </div>
                </div>
                <div className={css.dhProgressStage}>
                  <div className={css.dhProgressTitle}>正在加载数字人形象与模板…</div>
                  <div className={css.dhProgressHint}>请稍候片刻</div>
                </div>
              </div>
            </div>
          )
        }

        // 2. Generating / Rendering Progress (1:1 minimalist tick-bar stage)
        if (run.status === 'running' && run.currentStep >= 4) {
          const isAnim = run.directorPlan?.route === 'animation'
          const rawPct = typeof run.renderResult?.progress === 'number' ? run.renderResult.progress : 0
          const renderPct = Math.min(99, Math.max(0, Math.round(rawPct)))
          const totalTicks = 60
          const activeIdx = Math.min(totalTicks - 1, Math.max(0, Math.round((renderPct / 100) * (totalTicks - 1))))
          const statusText = run.renderResult?.subStep
            || (run.currentStep <= 4 ? '正在准备数字人生成资源...' : '正在生成数字人视频...')
          return (
            <div className={css.dhStudioShell}>
              <div className={css.dhStudio}>
                <div className={css.dhTopBar}>
                  <div className={css.dhTopLeft}>
                    <button
                      type="button"
                      className={css.dhCircleBtn}
                      title="返回第 5 步配音合成"
                      onClick={() => returnToStep5FromRun(run)}
                    >
                      ‹
                    </button>
                    <span className={css.dhBrandTitle}>
                      <span className={css.dhDot} />
                      {isAnim ? '动效视频生成中' : '数字人视频生成中'}
                    </span>
                  </div>
                  <div className={css.dhTopRight}>
                    <button
                      type="button"
                      className={css.dhPillActionBtn}
                      title="保持后台继续生成，随时可从左侧任务栏点开查看进度"
                      onClick={() => {
                        const suspendedId = run.id
                        setResumableRun(run)
                        setRun(null)
                        setWizardStep(1)
                        setNotice('任务已挂起到左侧「任务栏」，后台继续生成中，随时点击可回来查看进度')
                        onSuspendToBackground?.(suspendedId)
                      }}
                    >
                      后台挂起
                    </button>
                    <button type="button" className={css.dhPillActionBtn} onClick={() => { void handleCancelRun() }}>
                      取消生成
                    </button>
                  </div>
                </div>

                <div className={css.dhTickProgressStage}>
                  <div className={css.dhTickHeader}>
                    <span className={css.dhTickHeaderLine} />
                    <span>{isAnim ? '正在生成动效视频' : '正在生成数字人视频'}</span>
                    <span className={css.dhTickHeaderLine} />
                  </div>

                  <div className={css.dhTickPercentWrap}>
                    <span className={css.dhTickPercentNum}>{renderPct}</span>
                    <span className={css.dhTickPercentUnit}>%</span>
                  </div>

                  <div className={css.dhTickTrack} role="progressbar" aria-valuenow={renderPct} aria-valuemin={0} aria-valuemax={100}>
                    {Array.from({ length: totalTicks }).map((_, idx) => (
                      <span
                        key={`dh-tk-${idx}`}
                        className={`${css.dhTickBar} ${idx < activeIdx ? css.dhTickBarFilled : ''} ${idx === activeIdx ? css.dhTickBarCursor : ''}`}
                      />
                    ))}
                  </div>

                  <div className={css.dhTickStatus}>{statusText}</div>
                </div>
              </div>
            </div>
          )
        }

        // 3. Error / Failed State (Clean full-width recovery card)
        if (run.status === 'failed') {
          const failedStep = run.steps.find(s => s.status === 'failed') || step5 || activeStep
          return (
            <div className={css.dhStudioShell}>
              <div className={css.dhStudio}>
                <div className={css.dhTopBar}>
                  <div className={css.dhTopLeft}>
                    <button
                      type="button"
                      className={css.dhCircleBtn}
                      title="返回第 5 步配音合成"
                      onClick={() => returnToStep5FromRun(run)}
                    >
                      ‹
                    </button>
                    <span className={css.dhBrandTitle}>
                      <span className={css.dhDot} />
                      生成异常
                    </span>
                  </div>
                  <div className={css.dhTopRight}>
                    <button
                      type="button"
                      className={css.dhPillActionBtn}
                      disabled={busy}
                      onClick={() => { launchVideoWithVoiceover(false) }}
                    >
                      重选形象与模板
                    </button>
                  </div>
                </div>

                <div className={css.dhProgressStage}>
                  <div className={css.dhErrorBanner}>
                    {failedStep?.error || '视频渲染失败，请重试或切换其他数字人形象 / 纯动效模式。'}
                  </div>
                  <div className={css.dhErrorActions}>
                    <button
                      type="button"
                      className={css.btnGhost}
                      disabled={busy}
                      onClick={() => { launchVideoWithVoiceover(false) }}
                    >
                      返回重选形象
                    </button>
                    {failedStep?.index === 5 && (
                      <button
                        type="button"
                        className={css.btnGhost}
                        disabled={busy}
                        onClick={() => { void handleRetryStep(5, 'animation') }}
                      >
                        改用纯动效渲染
                      </button>
                    )}
                    <button
                      type="button"
                      className={css.btnPrimary}
                      disabled={busy}
                      onClick={() => { void handleRetryStep(failedStep?.index || 5) }}
                    >
                      {busy ? '重试中…' : '重试当前步骤'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )
        }

        // 4. Preview & Import (Step 6) — Only Digital Human / Raw Versions (post_edit belongs in Step 7)
        if (activeStep.index === 6 && run.versions.length > 0) {
          const dhVersions = run.versions.filter(v => v.route !== 'post_edit')
          const visibleDhVersions = dhVersions.length > 0 ? dhVersions : run.versions
          const previewVer = visibleDhVersions.find(v => v.version === selectedVersion) || visibleDhVersions[visibleDhVersions.length - 1]
          const previewVideoSrc = previewVer
            ? `/digital-human-studio/quick-build/video?runId=${encodeURIComponent(run.id)}&version=${encodeURIComponent(previewVer.version)}&t=${previewVer.createdAt}`
            : ''
          const displayTitle = run.customCopy?.title?.trim() || run.topicResult?.title?.trim() || run.topicInput?.trim() || run.copyResult?.douyin?.title || '口播成片'
          const displayBody = run.customCopy?.body?.trim()
            || (run.scriptResult?.segments?.length ? run.scriptResult.segments.map(s => s.text).join('\n\n') : '')
            || run.copyResult?.douyin?.body?.trim()
            || ''
          const isImported = Boolean(run.importedWorkId && previewVer && run.activeVersion === previewVer.version)
          return (
            <div className={css.dhStudioShell}>
              <div className={css.dhStudio}>
                <div className={css.dhTopBar}>
                  <div className={css.dhTopLeft}>
                    <button
                      type="button"
                      className={css.dhCircleBtn}
                      title="返回上一步：重选数字人形象"
                      disabled={busy}
                      onClick={() => { launchVideoWithVoiceover(false, run) }}
                    >
                      ‹
                    </button>
                    <span className={css.dhBrandTitle}>
                      <span className={isImported ? css.dhDotDone : css.dhDot} />
                      {isImported ? '数字人成片已入库' : '数字人成片预览'}
                    </span>
                    <span className={`${css.dhPreviewStatusBadge} ${isImported ? css.dhPreviewStatusDone : ''}`}>
                      {isImported ? `已入库 · ${previewVer?.version || 'v1'}` : `数字人原片 · ${previewVer?.version || 'v1'}`}
                    </span>
                  </div>
                  <div className={css.dhTopRight}>
                    <button
                      type="button"
                      className={css.dhPillActionBtn}
                      disabled={busy}
                      onClick={() => returnToStep5FromRun(run)}
                    >
                      返回配音合成
                    </button>
                    <button
                      type="button"
                      className={css.dhPillActionBtn}
                      disabled={busy}
                      onClick={() => { launchVideoWithVoiceover(false, run) }}
                    >
                      重选形象再生成
                    </button>
                  </div>
                </div>

                <div className={css.dhPreviewStage}>
                  <div className={css.dhPreviewVideoCol}>
                    <div className={css.dhPreviewPhoneFrame}>
                      <div className={css.dhPreviewPhone}>
                        {previewVideoSrc && (
                          <video
                            key={previewVideoSrc}
                            className={css.dhPreviewVideo}
                            src={previewVideoSrc}
                            controls
                            playsInline
                            preload="metadata"
                          />
                        )}
                      </div>
                    </div>
                    {previewVer && (() => {
                      const curIdx = visibleDhVersions.findIndex(v => v.version === previewVer.version)
                      const latestVer = visibleDhVersions[visibleDhVersions.length - 1]?.version
                      return (
                        <div className={css.dhVerDock}>
                          {visibleDhVersions.length > 1 && (
                            <>
                              <div className={css.dhVerDockHead}>
                                <div className={css.dhVerDockTitleWrap}>
                                  <span className={css.dhVerDockLabel}>数字人版本</span>
                                  <span className={css.dhVerCountBadge}>共 {visibleDhVersions.length} 版</span>
                                </div>
                                <div className={css.dhVerStepBtns}>
                                  <button
                                    type="button"
                                    className={css.dhVerStepBtn}
                                    disabled={curIdx <= 0}
                                    title="上一版"
                                    onClick={() => curIdx > 0 && setSelectedVersion(visibleDhVersions[curIdx - 1].version)}
                                  >
                                    ‹
                                  </button>
                                  <button
                                    type="button"
                                    className={css.dhVerStepBtn}
                                    disabled={curIdx < 0 || curIdx >= visibleDhVersions.length - 1}
                                    title="下一版"
                                    onClick={() => curIdx >= 0 && curIdx < visibleDhVersions.length - 1 && setSelectedVersion(visibleDhVersions[curIdx + 1].version)}
                                  >
                                    ›
                                  </button>
                                </div>
                              </div>
                              <div className={css.dhVerGrid}>
                                {visibleDhVersions.map(v => {
                                  const isOn = previewVer.version === v.version
                                  const isLatest = v.version === latestVer
                                  return (
                                    <button
                                      key={v.version}
                                      type="button"
                                      title={`${v.label}（${v.durationSec}s）`}
                                      className={`${css.dhVerChip} ${isOn ? css.dhVerChipActive : ''}`}
                                      onClick={() => setSelectedVersion(v.version)}
                                    >
                                      <span>{v.version}</span>
                                      {isLatest && !isOn && <span className={css.dhVerLatestDot} />}
                                    </button>
                                  )
                                })}
                              </div>
                            </>
                          )}
                          <div className={`${css.dhVerMetaRow} ${visibleDhVersions.length > 1 ? css.dhVerMetaRowDivider : ''}`}>
                            <span className={css.dhVerMetaLabel} title={previewVer.routeLabel + (previewVer.note ? ` · ${previewVer.note}` : '')}>
                              {previewVer.routeLabel}
                            </span>
                            <span className={css.dhVerMetaSpecs}>
                              {previewVer.durationSec}s · {(previewVer.sizeBytes / 1024 / 1024).toFixed(1)} MB
                            </span>
                          </div>
                        </div>
                      )
                    })()}
                  </div>

                  <div className={css.dhPreviewCopyCol}>
                    <div className={css.dhPreviewCopyHead}>
                      <div className={css.dhPreviewSegTrack}>
                        <span className={`${css.dhPreviewSegBtn} ${css.dhPreviewSegBtnOn}`} style={{ cursor: 'default' }}>
                          原始文案
                        </span>
                      </div>
                      <button
                        type="button"
                        className={css.dhPreviewCopyBtn}
                        onClick={() => {
                          void copyText(`${displayTitle}\n\n${displayBody}`, '原始文案')
                        }}
                      >
                        复制原始文案
                      </button>
                    </div>

                    <div className={css.dhPreviewCopyCard}>
                      <div className={css.dhPreviewCopyTitleRow}>
                        <div className={css.dhPreviewCopyTitle}>{displayTitle}</div>
                        <span className={css.dhPreviewCharBadge}>{displayBody.replace(/\s+/g, '').length} 字</span>
                      </div>
                      <div className={css.dhPreviewCopyBody}>{displayBody}</div>
                    </div>
                  </div>
                </div>

                {isImported ? (
                  <div className={css.dhPreviewFoot}>
                    <div className={css.dhPreviewImportedMsg}>
                      <span className={css.dhDotDone} />
                      成片已正式入库到「{run.companyName}」成片库（{previewVer?.version || 'v1'}）
                    </div>
                    <div className={css.dhPreviewFootBtns}>
                      <button
                        type="button"
                        className={css.dhPreviewBackBtn}
                        disabled={busy}
                        onClick={() => { launchVideoWithVoiceover(false, run) }}
                      >
                        ← 上一步
                      </button>
                      <button
                        type="button"
                        className={css.dhModalCancelBtn}
                        onClick={() => enterPostEditStep(run)}
                      >
                        剪辑模板包装 →
                      </button>
                      {run.importedLocalPath && (
                        <button
                          type="button"
                          className={css.dhModalCancelBtn}
                          onClick={() => { void handleOpenLocalFile(run.importedLocalPath) }}
                        >
                          打开本地文件
                        </button>
                      )}
                      {onOpenWorks && (
                        <button
                          type="button"
                          className={css.dhModalConfirmBtn}
                          onClick={() => onOpenWorks(run.spaceId)}
                        >
                          去成片库查看
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className={css.dhPreviewFoot}>
                    <span className={css.dhPreviewFootHint}>
                      可直接入库纯口播，或进入第 7 步套用大V剪辑模板（自动加花字字幕、配乐并导出剪映草稿）。
                    </span>
                    <div className={css.dhPreviewFootBtns}>
                      <button
                        type="button"
                        className={css.dhPreviewBackBtn}
                        disabled={busy}
                        onClick={() => { launchVideoWithVoiceover(false, run) }}
                      >
                        ← 上一步
                      </button>
                      <button
                        type="button"
                        className={css.dhModalCancelBtn}
                        disabled={busy}
                        onClick={() => { void handleImportWork(previewVer?.version) }}
                      >
                        {busy ? '正在入库…' : `直接入库（${previewVer?.version || 'v1'}）`}
                      </button>
                      <button
                        type="button"
                        className={css.dhModalConfirmBtn}
                        disabled={busy}
                        onClick={() => enterPostEditStep(run)}
                      >
                        下一步 · 剪辑模板 →
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )
        }

        // Fallback for any other active step — full-width without old sidebar
        return (
          <div className={css.dhStudioShell}>
            <div className={css.dhStudio}>
              <div className={css.dhTopBar}>
                <div className={css.dhTopLeft}>
                  <button
                    type="button"
                    className={css.dhCircleBtn}
                    title="返回第 5 步配音合成"
                    onClick={() => returnToStep5FromRun(run)}
                  >
                    ‹
                  </button>
                  <span className={css.dhBrandTitle}>
                    <span className={css.dhDot} />
                    {run.status === 'completed' ? '成片已入库' : '成片预览与入库'}
                  </span>
                </div>
                <div className={css.dhTopRight}>
                  <button
                    type="button"
                    className={css.dhPillActionBtn}
                    disabled={busy}
                    onClick={() => { launchVideoWithVoiceover(false, run) }}
                  >
                    重选形象再生成
                  </button>
                </div>
              </div>
              {renderStepCard(activeStep)}
            </div>
          </div>
        )
      })()}

      {/* STEP 7: Post-Edit Template Studio (Style Wall / Progress / Result) */}
      {wizardStep === 7 && mode === 'template' && run && (() => {
        const filteredStyles = editStyles.filter(s => {
          if (postEditFilter === 'lite') return s.tier === '简易'
          if (postEditFilter === 'pro') return s.tier === '精致'
          return true
        })
        const liteCount = editStyles.filter(s => s.tier === '简易').length
        const proCount = editStyles.filter(s => s.tier === '精致').length
        const selectedStyle = editStyles.find(s => s.id === postEditStyleId) || null
        const previewStyle = postEditPreviewStyleId
          ? editStyles.find(s => s.id === postEditPreviewStyleId) || null
          : null
        const row1 = filteredStyles.filter((_, i) => i % 2 === 0)
        const row2 = filteredStyles.filter((_, i) => i % 2 === 1)
        const rawVer = run.versions.find(v => v.route !== 'post_edit') || run.versions[0]
        const editedVersions = run.versions.filter(v => v.route === 'post_edit')
        const editedVer = editedVersions.find(v => v.version === selectedVersion) || editedVersions[editedVersions.length - 1]
        const activeCompareVer = (postEditCompareMode === 'edited' && editedVer) ? editedVer : rawVer
        const compareVideoUrl = activeCompareVer
          ? `/digital-human-studio/quick-build/video?runId=${encodeURIComponent(run.id)}&version=${encodeURIComponent(activeCompareVer.version)}&t=${activeCompareVer.createdAt}`
          : ''
        const totalTicks = 60
        const filledTicks = Math.max(0, Math.min(totalTicks - 1, Math.round((postEditProgress / 100) * (totalTicks - 1))))
        const rawScriptText = String(
          run.customCopy?.body
          || run.scriptResult?.segments?.map(s => s.spokenText).filter(Boolean).join('\n\n')
          || '',
        ).trim()
        const rawTitleText = String(
          run.customCopy?.title || run.topicResult?.title || run.topicInput || '',
        ).trim()

        const renderStyleCard = (s: PostEditStylePreset, keySuffix?: string) => {
          const isSel = postEditStyleId === s.id
          return (
            <div
              key={keySuffix ? `${s.id}-${keySuffix}` : s.id}
              role="button"
              tabIndex={0}
              className={[css.editStyleCard, isSel ? css.editStyleCardSelected : ''].filter(Boolean).join(' ')}
              style={{ background: s.bgGradient }}
              onClick={() => {
                if (isSel) {
                  setPostEditStyleId('')
                } else {
                  setPostEditStyleId(s.id)
                  setPostEditBgm(s.bgmDefault)
                  setPostEditRemoveSilence(s.removeSilenceDefault)
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  setPostEditStyleId(isSel ? '' : s.id)
                }
              }}
            >
              <span className={css.editStyleCardNum}>{s.no}</span>
              <div className={css.editStylePosterArt}>
                <div className={css.editStylePosterBig} style={{ textShadow: `0 4px 18px ${s.accentColor}55` }}>
                  {s.posterBig}
                </div>
                <div className={css.editStylePosterSub}>{s.posterSub}</div>
              </div>
              <button
                type="button"
                className={css.editStylePlayDot}
                title={`预览「${s.name}」风格说明`}
                onClick={(e) => {
                  e.stopPropagation()
                  setPostEditPreviewStyleId(s.id)
                }}
              >
                ▶
              </button>
              <div className={css.editStyleCardFoot}>
                <div className={css.editStyleCardName}>{s.name}</div>
                <div className={css.editStyleCardTags}>
                  <span className={[
                    css.editStyleTierBadge,
                    s.tier === '精致' ? css.editStyleTierPro : css.editStyleTierLite,
                  ].join(' ')}>
                    {s.tier}
                  </span>
                  <span className={css.editStyleKindTag}>口播</span>
                </div>
              </div>
            </div>
          )
        }

        // 7B: Frosted Rendering Progress Stage
        if (postEditViewMode === 'progress') {
          return (
            <div className={css.editShell}>
              <div className={css.editProgStage}>
                <div className={css.editProgTopBar}>
                  <button
                    type="button"
                    className={css.dhPillActionBtn}
                    onClick={() => { void cancelPostEditRender() }}
                  >
                    取消剪辑
                  </button>
                </div>

                <div className={css.editProgLabelRow}>
                  <span className={css.editProgLabelLine} />
                  <span>正 在 剪 辑</span>
                  <span className={css.editProgLabelLine} />
                </div>

                <div className={css.editProgPctRow}>
                  <span className={css.editProgPctNum}>{Math.round(postEditProgress)}</span>
                  <span className={css.editProgPctUnit}>%</span>
                </div>

                <div className={css.editProgTicks} aria-label={`剪辑进度 ${Math.round(postEditProgress)}%`}>
                  {Array.from({ length: totalTicks }).map((_, i) => (
                    <span
                      key={i}
                      className={[
                        css.editProgTick,
                        i < filledTicks ? css.editProgTickDone : '',
                        i === filledTicks ? css.editProgTickCursor : '',
                      ].filter(Boolean).join(' ')}
                    />
                  ))}
                </div>

                <div className={css.editProgHint}>{postEditStageText || '正在准备风格剪辑资源...'}</div>
              </div>
            </div>
          )
        }

        // 7D: Visual 5-Track Post-Edit Timeline Editor
        if (postEditViewMode === 'editor' && editedVer) {
          const editedVideoUrl = `/digital-human-studio/quick-build/video?runId=${encodeURIComponent(run.id)}&version=${encodeURIComponent(editedVer.version)}&t=${editedVer.createdAt}`
          return (
            <div className={css.editShell}>
              <PostEditTimelineEditor
                runId={run.id}
                baseVersion={editedVer.version}
                videoUrl={editedVideoUrl}
                onBack={() => setPostEditViewMode('result')}
                onSubmittedReRender={(taskId, updatedRun) => {
                  if (updatedRun) setRun(updatedRun)
                  if (updatedRun?.postEdit?.status === 'done') {
                    setPostEditTaskId(taskId)
                    setPostEditProgress(100)
                    setPostEditStageText(updatedRun.postEdit.stageText || '背景音乐已快速替换完成')
                    setPostEditRendering(false)
                    setPostEditViewMode('result')
                    setNotice('背景音乐已快速替换完成（未重新渲染画面）')
                    return
                  }
                  setPostEditTaskId(taskId)
                  setPostEditProgress(8)
                  setPostEditStageText('正在按你的修改重新渲染成片…')
                  setPostEditRendering(true)
                  setPostEditViewMode('progress')
                }}
              />
            </div>
          )
        }

        // 7C: Post-Edit Result & A/B Comparison
        if (postEditViewMode === 'result' && editedVer) {
          const isEditedImported = Boolean(run.importedWorkId && run.activeVersion === editedVer.version)
          return (
            <div className={css.dhStudioShell}>
              <div className={css.dhStudio}>
                <div className={css.dhTopBar}>
                  <div className={css.dhTopLeft}>
                    <button
                      type="button"
                      className={css.dhCircleBtn}
                      title="返回风格选片墙"
                      onClick={() => setPostEditViewMode('wall')}
                    >
                      ‹
                    </button>
                    <span className={css.dhBrandTitle}>
                      <span className={isEditedImported ? css.dhDotDone : css.dhDot} />
                      {isEditedImported ? '剪辑成片已入库' : '剪辑成片预览'}
                    </span>
                    <span className={`${css.dhPreviewStatusBadge} ${isEditedImported ? css.dhPreviewStatusDone : ''}`}>
                      {editedVer.version} · {editedVer.routeLabel || run.postEdit?.templateLabel || selectedStyle?.name || '剪辑模板'}
                    </span>
                  </div>
                  <div className={css.dhTopRight}>
                    <button
                      type="button"
                      className={css.dhPillActionBtn}
                      onClick={() => setPostEditViewMode('editor')}
                    >
                      编辑成片
                    </button>
                    <button
                      type="button"
                      className={css.dhPillActionBtn}
                      onClick={() => setPostEditViewMode('wall')}
                    >
                      换个风格再剪
                    </button>
                    {run.postEdit?.jianyingDraftPath && (
                      <button
                        type="button"
                        className={css.dhPillActionBtn}
                        onClick={() => { void handleOpenLocalFile(run.postEdit?.jianyingDraftPath) }}
                      >
                        打开剪映草稿目录
                      </button>
                    )}
                  </div>
                </div>

                <div className={css.dhPreviewStage}>
                  <div className={css.dhPreviewVideoCol}>
                    <div className={css.dhPreviewPhoneFrame}>
                      <div className={css.dhPreviewPhone}>
                        {compareVideoUrl && (
                          <video
                            key={compareVideoUrl}
                            src={compareVideoUrl}
                            controls
                            playsInline
                            preload="metadata"
                            className={css.dhPreviewVideo}
                          />
                        )}
                      </div>
                    </div>
                    <div className={css.dhPreviewVerRow}>
                      <button
                        type="button"
                        className={`${css.dhPreviewVerBtn} ${postEditCompareMode === 'edited' ? css.dhPreviewVerBtnOn : ''}`}
                        onClick={() => {
                          setPostEditCompareMode('edited')
                          setSelectedVersion(editedVer.version)
                        }}
                      >
                        剪辑成片（{editedVer.version}）
                      </button>
                      {rawVer && (
                        <button
                          type="button"
                          className={`${css.dhPreviewVerBtn} ${postEditCompareMode === 'raw' ? css.dhPreviewVerBtnOn : ''}`}
                          onClick={() => {
                            setPostEditCompareMode('raw')
                            setSelectedVersion(rawVer.version)
                          }}
                        >
                          数字人原片（{rawVer.version}）
                        </button>
                      )}
                    </div>
                    {activeCompareVer && (() => {
                      const showEditedPicker = postEditCompareMode === 'edited' && editedVersions.length > 1
                      const curIdx = editedVersions.findIndex(v => v.version === editedVer.version)
                      const latestEditedVer = editedVersions[editedVersions.length - 1]?.version
                      const metaTitle = postEditCompareMode === 'edited'
                        ? (editedVer.routeLabel || run.postEdit?.templateLabel || '剪辑模板成片')
                        : (rawVer?.routeLabel || '纯数字人口播')
                      return (
                        <div className={css.dhVerDock}>
                          {showEditedPicker && (
                            <>
                              <div className={css.dhVerDockHead}>
                                <div className={css.dhVerDockTitleWrap}>
                                  <span className={css.dhVerDockLabel}>剪辑版本</span>
                                  <span className={css.dhVerCountBadge}>共 {editedVersions.length} 版</span>
                                </div>
                                <div className={css.dhVerStepBtns}>
                                  <button
                                    type="button"
                                    className={css.dhVerStepBtn}
                                    disabled={curIdx <= 0}
                                    title="上一版"
                                    onClick={() => curIdx > 0 && setSelectedVersion(editedVersions[curIdx - 1].version)}
                                  >
                                    ‹
                                  </button>
                                  <button
                                    type="button"
                                    className={css.dhVerStepBtn}
                                    disabled={curIdx < 0 || curIdx >= editedVersions.length - 1}
                                    title="下一版"
                                    onClick={() => curIdx >= 0 && curIdx < editedVersions.length - 1 && setSelectedVersion(editedVersions[curIdx + 1].version)}
                                  >
                                    ›
                                  </button>
                                </div>
                              </div>
                              <div className={css.dhVerGrid}>
                                {editedVersions.map(v => {
                                  const isOn = editedVer.version === v.version
                                  const isLatest = v.version === latestEditedVer
                                  return (
                                    <button
                                      key={v.version}
                                      type="button"
                                      title={`${v.label}（${v.durationSec}s）`}
                                      className={`${css.dhVerChip} ${isOn ? css.dhVerChipActive : ''}`}
                                      onClick={() => {
                                        setPostEditCompareMode('edited')
                                        setSelectedVersion(v.version)
                                      }}
                                    >
                                      <span>{v.version}</span>
                                      {isLatest && !isOn && <span className={css.dhVerLatestDot} />}
                                    </button>
                                  )
                                })}
                              </div>
                            </>
                          )}
                          <div className={`${css.dhVerMetaRow} ${showEditedPicker ? css.dhVerMetaRowDivider : ''}`}>
                            <span className={css.dhVerMetaLabel} title={metaTitle}>{metaTitle}</span>
                            <span className={css.dhVerMetaSpecs}>
                              {Math.round(activeCompareVer.durationSec || 0)}s · {((activeCompareVer.sizeBytes || 0) / (1024 * 1024)).toFixed(1)} MB
                            </span>
                          </div>
                        </div>
                      )
                    })()}
                  </div>

                  <div className={css.dhPreviewCopyCol}>
                    <div className={css.dhPreviewCopyHead}>
                      <div className={css.dhPreviewSegTrack}>
                        <span className={`${css.dhPreviewSegBtn} ${css.dhPreviewSegBtnOn}`} style={{ cursor: 'default' }}>
                          原始文案
                        </span>
                      </div>
                      <button
                        type="button"
                        className={css.dhPreviewCopyBtn}
                        onClick={() => { void copyText(`${rawTitleText ? rawTitleText + '\n\n' : ''}${rawScriptText}`, '原始文案') }}
                      >
                        复制原始文案
                      </button>
                    </div>
                    <div className={css.dhPreviewCopyCard}>
                      <div className={css.dhPreviewCopyTitleRow}>
                        <div className={css.dhPreviewCopyTitle}>{rawTitleText || '未命名口播'}</div>
                        <span className={css.dhPreviewCharBadge}>{rawScriptText.replace(/\s+/g, '').length} 字</span>
                      </div>
                      <div className={css.dhPreviewCopyBody}>{rawScriptText || '暂无原始文案'}</div>
                    </div>
                    {run.postEdit?.jianyingDraftPath && (
                      <div className={css.dhPreviewFootHint} style={{ marginTop: 10 }}>
                        已同步导出剪映草稿：{run.postEdit.jianyingDraftPath}
                      </div>
                    )}
                    {run.postEdit?.pluginSummary && (
                      <div className={css.postEditPipelineCard}>
                        <div className={css.postEditPipelineHead}>
                          <span className={css.postEditPipelineTitle}>
                            剪辑插件管线（{run.postEdit.pluginSummary.activePlugins.length} 项已生效）
                          </span>
                          <button
                            type="button"
                            className={css.postEditPipelineToggle}
                            onClick={() => setPostEditPluginsOpen(v => !v)}
                          >
                            {postEditPluginsOpen ? '收起清单 ▴' : '展开清单 ▾'}
                          </button>
                        </div>
                        <div className={css.postEditPipelineBadges}>
                          <span className={`${css.pipeBadge} ${run.postEdit.pluginSummary.directorMode === 'llm' ? css.pipeOk : css.pipeWarn}`}>
                            AI导演：{run.postEdit.pluginSummary.directorMode === 'llm' ? '大模型编排' : '规则兜底'}
                          </span>
                          {Number(run.postEdit.pluginSummary.silenceSavedSec || 0) > 0 && (
                            <span className={`${css.pipeBadge} ${css.pipeInfo}`}>
                              气口精剪：省 {Number(run.postEdit.pluginSummary.silenceSavedSec).toFixed(1)}s
                            </span>
                          )}
                          {run.postEdit.pluginSummary.faceZoneDetected && (
                            <span className={`${css.pipeBadge} ${css.pipeAccent}`}>
                              人脸安全区已对齐
                            </span>
                          )}
                          {run.postEdit.pluginSummary.audioMode === 'master_duck_loudnorm' && (
                            <span className={`${css.pipeBadge} ${css.pipeInfo}`}>
                              -14 LUFS 闪避母带
                            </span>
                          )}
                          {Number(run.postEdit.pluginSummary.onlineMediaCount || 0) > 0 && (
                            <span
                              title={(run.postEdit.pluginSummary.onlineMediaProviders || []).join(' / ')}
                              className={`${css.pipeBadge} ${css.pipeAccent}`}
                            >
                              在线素材：+{Number(run.postEdit.pluginSummary.onlineMediaCount)}
                            </span>
                          )}
                          {run.postEdit.pluginSummary.qcStatus && (
                            <span
                              title={run.postEdit.pluginSummary.qcSummary || ''}
                              className={`${css.pipeBadge} ${run.postEdit.pluginSummary.qcStatus === 'pass' ? css.pipeOk : css.pipeWarn}`}
                            >
                              质检：{run.postEdit.pluginSummary.qcSummary || (run.postEdit.pluginSummary.qcStatus === 'pass' ? '通过' : run.postEdit.pluginSummary.qcStatus)}
                            </span>
                          )}
                        </div>
                        {postEditPluginsOpen && (
                          <div className={css.postEditPipelineList}>
                            {run.postEdit.pluginSummary.activePlugins.map(name => (
                              <span key={name} className={css.postEditPipelineChip}>
                                ✓ {name}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className={css.dhPreviewFoot}>
                  <div className={css.dhPreviewFootLeft}>
                    <button
                      type="button"
                      className={css.dhPreviewBackBtn}
                      onClick={() => setPostEditViewMode('wall')}
                    >
                      ← 换个风格
                    </button>
                    <button
                      type="button"
                      className={css.dhPreviewBackBtn}
                      onClick={() => setPostEditViewMode('editor')}
                    >
                      编辑成片
                    </button>
                  </div>
                  <div className={css.dhPreviewFootRight}>
                    {isEditedImported && onOpenWorks ? (
                      <button
                        type="button"
                        className={css.dhPreviewBackBtn}
                        onClick={() => onOpenWorks(run.spaceId)}
                      >
                        去成片库查看
                      </button>
                    ) : (
                      <button
                        type="button"
                        className={css.dhPreviewBackBtn}
                        disabled={busy}
                        onClick={() => {
                          setSelectedVersion(editedVer.version)
                          void handleImportWork(editedVer.version)
                        }}
                      >
                        {busy ? '正在入库…' : `确认入库（${editedVer.version}）`}
                      </button>
                    )}
                    <button
                      type="button"
                      className={css.dhModalConfirmBtn}
                      onClick={() => { void enterCoverStep() }}
                    >
                      前往标题与封面 →
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )
        }

        // 7A: Style Poster Wall Showcase
        return (
          <div className={css.editShell}>
            <div className={css.editHeader}>
              <div className={css.editHeaderLeft}>
                <button
                  type="button"
                  className={css.dhCircleBtn}
                  title="返回第 6 步数字人预览"
                  onClick={() => setWizardStep(6)}
                >
                  ‹
                </button>
              </div>
              <h1 className={css.editHeroTitle}>用大V的视频风格，帮你剪视频。</h1>
              <div className={css.editHeaderRight}>
                {editedVer && (
                  <button
                    type="button"
                    className={css.dhPillActionBtn}
                    onClick={() => setPostEditViewMode('result')}
                  >
                    查看已剪成片（{editedVer.version}）
                  </button>
                )}
                <button
                  type="button"
                  className={css.dhCircleBtn}
                  title="标题、配乐与字幕时间线微调"
                  onClick={() => setPostEditConfigOpen(v => !v)}
                >
                  ⚙
                </button>
                <button
                  type="button"
                  className={css.dhCircleBtn}
                  title="重新识别语音并刷新字幕时间线"
                  disabled={postEditPlanning}
                  onClick={() => { void loadPostEditPlan(run) }}
                >
                  {postEditPlanning ? '…' : '↺'}
                </button>
              </div>
            </div>

            {postEditError && (
              <div style={{ color: '#ef4444', fontSize: 13, textAlign: 'center', marginBottom: 4 }}>
                {postEditError}
              </div>
            )}

            <div className={css.editWallStage}>
              <div className={css.editWallFilterBar}>
                <button
                  type="button"
                  className={[css.editWallFilterBtn, postEditFilter === 'all' ? css.editWallFilterBtnOn : ''].filter(Boolean).join(' ')}
                  onClick={() => setPostEditFilter('all')}
                >
                  全部 <span className={css.editWallFilterCount}>{editStylesTotal || editStyles.length}</span>
                </button>
                <button
                  type="button"
                  className={[css.editWallFilterBtn, postEditFilter === 'lite' ? css.editWallFilterBtnOn : ''].filter(Boolean).join(' ')}
                  onClick={() => setPostEditFilter('lite')}
                >
                  简易 <span className={css.editWallFilterCount}>{liteCount}</span>
                </button>
                <button
                  type="button"
                  className={[css.editWallFilterBtn, postEditFilter === 'pro' ? css.editWallFilterBtnOn : ''].filter(Boolean).join(' ')}
                  onClick={() => setPostEditFilter('pro')}
                >
                  精致 <span className={css.editWallFilterCount}>{proCount}</span>
                </button>
              </div>

              <div className={css.editWallPipelineWrap}>
                <button
                  type="button"
                  onClick={() => setPostEditPluginsOpen(v => !v)}
                  className={css.editWallPipelineBtn}
                >
                  <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#22c55e', display: 'inline-block' }} />
                  <span>
                    剪辑插件管线：{selectedStyle?.theme === 'collage_vlog' ? '11/11 全部挂载' : '4/11 基础挂载（选裂纸拼贴享全套 AI 插件）'}
                  </span>
                  <span style={{ color: '#f5c248' }}>{postEditPluginsOpen ? '▴' : '▾'}</span>
                </button>
                {postEditPluginsOpen && (
                  <div className={css.editWallPipelinePopover}>
                    {(selectedStyle?.theme === 'collage_vlog'
                      ? ['Whisper字幕对齐', '视觉抠像', 'AI剪辑导演', '素材池隔离', '素材视觉打标', '在线素材检索', '气口精剪', '人脸安全区', '动效原语', '音频闪避混音', '自动质检']
                      : ['Whisper字幕对齐', '基础花字模板', '音频混音', '自动质检']
                    ).map(name => (
                      <span
                        key={name}
                        style={{
                          padding: '2px 8px',
                          borderRadius: 999,
                          background: 'rgba(34,197,94,0.14)',
                          color: '#86efac',
                          fontSize: 11,
                        }}
                      >
                        ✓ {name}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {(() => {
                const buildLoopGroup = (items: PostEditStylePreset[]) => {
                  if (items.length === 0) return []
                  const repeat = Math.max(1, Math.ceil(8 / items.length))
                  const out: PostEditStylePreset[] = []
                  for (let r = 0; r < repeat; r += 1) out.push(...items)
                  return out
                }
                const loopRow1 = buildLoopGroup(row1)
                const loopRow2 = buildLoopGroup(row2.length > 0 ? row2 : row1)
                return (
                  <div className={css.editWallTiltWrap}>
                    <div className={css.editWallRow}>
                      <div className={[css.editWallMarqueeTrack, css.editWallMarqueeLeft].join(' ')}>
                        <div className={css.editWallMarqueeGroup}>
                          {loopRow1.map((s, idx) => renderStyleCard(s, `r1a-${idx}`))}
                        </div>
                        <div className={css.editWallMarqueeGroup} aria-hidden="true">
                          {loopRow1.map((s, idx) => renderStyleCard(s, `r1b-${idx}`))}
                        </div>
                      </div>
                    </div>
                    <div className={[css.editWallRow, css.editWallRowOffset].join(' ')}>
                      <div className={[css.editWallMarqueeTrack, css.editWallMarqueeRight].join(' ')}>
                        <div className={css.editWallMarqueeGroup}>
                          {loopRow2.map((s, idx) => renderStyleCard(s, `r2a-${idx}`))}
                        </div>
                        <div className={css.editWallMarqueeGroup} aria-hidden="true">
                          {loopRow2.map((s, idx) => renderStyleCard(s, `r2b-${idx}`))}
                        </div>
                      </div>
                    </div>
                  </div>
                )
              })()}

              <div className={css.editWallHintPill}>
                <span className={css.editWallHintDot} />
                <span>悬停暂停查看 · 点击选中，再点取消 · 点 ▶ 预览</span>
              </div>

              <button
                type="button"
                className={css.editWallAllBtn}
                onClick={() => setPostEditConfigOpen(v => !v)}
              >
                <span>{postEditConfigOpen ? '收起参数设置' : '字幕与包装设置'}</span>
                <span>{editStylesTotal || editStyles.length}</span>
                <span>→</span>
              </button>
            </div>

            {postEditConfigOpen && (
              <div className={css.editConfigPanel}>
                <div className={css.editConfigHead}>
                  <div className={css.editConfigTitle}>
                    标题花字、配乐与字幕时间线
                    {postEditPlan ? `（${postEditPlan.subtitleItems.length} 句 · ${postEditPlan.asrMatched ? 'ASR 精准对齐' : '智能句读对齐'}）` : ''}
                  </div>
                  <button
                    type="button"
                    className={css.dhPillActionBtn}
                    onClick={() => setPostEditConfigOpen(false)}
                  >
                    收起
                  </button>
                </div>
                <div className={css.editConfigGrid}>
                  <div>
                    <label style={{ display: 'block', fontSize: 12, opacity: 0.72, marginBottom: 6 }}>顶部主标题（贴片大字）</label>
                    <input
                      type="text"
                      className={css.input}
                      value={postEditTopTitle}
                      onChange={e => setPostEditTopTitle(e.target.value)}
                      placeholder="例如：烘焙店18块办会员"
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: 12, opacity: 0.72, marginBottom: 6 }}>副标题 / 引导语</label>
                    <input
                      type="text"
                      className={css.input}
                      value={postEditBottomTitle}
                      onChange={e => setPostEditBottomTitle(e.target.value)}
                      placeholder="例如：老板在算什么账？"
                    />
                  </div>
                </div>
                <div className={css.editToggleRow}>
                  <button
                    type="button"
                    className={[css.editTogglePill, postEditBgm ? css.editTogglePillOn : ''].filter(Boolean).join(' ')}
                    onClick={() => setPostEditBgm(v => !v)}
                  >
                    {postEditBgm ? '✓ 自动配乐 BGM' : '关闭自动配乐'}
                  </button>
                  <button
                    type="button"
                    className={[css.editTogglePill, postEditRemoveSilence ? css.editTogglePillOn : ''].filter(Boolean).join(' ')}
                    onClick={() => setPostEditRemoveSilence(v => !v)}
                  >
                    {postEditRemoveSilence ? '✓ 智能去除停顿气口' : '保留原始停顿节奏'}
                  </button>
                  <button
                    type="button"
                    className={[css.editTogglePill, postEditExportDraft ? css.editTogglePillOn : ''].filter(Boolean).join(' ')}
                    onClick={() => setPostEditExportDraft(v => !v)}
                  >
                    {postEditExportDraft ? '✓ 同步导出剪映草稿' : '仅导出成片 MP4'}
                  </button>
                </div>
                {postEditPlan?.subtitleItems?.length ? (
                  <div className={css.editSubTimelineList}>
                    {postEditPlan.subtitleItems.slice(0, 12).map((item, idx) => (
                      <div key={idx} className={css.editSubTimelineRow}>
                        <span className={css.editSubTime}>
                          {item.start.toFixed(1)}s - {item.end.toFixed(1)}s
                        </span>
                        <span>{item.text}</span>
                        {item.keyword && <span className={css.editSubKw}>{item.keyword}</span>}
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            )}

            <div className={css.editCtaWrap}>
              <button
                type="button"
                className={css.editHeroCta}
                disabled={!selectedStyle || postEditRendering}
                onClick={() => { void startPostEditRender() }}
              >
                <div className={css.editHeroCtaText}>
                  <div className={css.editHeroCtaTitle}>开始剪辑</div>
                  <div className={css.editHeroCtaSub}>
                    {selectedStyle
                      ? `已选 No.${selectedStyle.no} · ${selectedStyle.name} · ${selectedStyle.tier}`
                      : '请先在上方选片墙中点击一款风格'}
                  </div>
                </div>
                <span className={css.editHeroCtaArrow}>→</span>
              </button>

              <button
                type="button"
                className={css.editSkipLink}
                onClick={() => setWizardStep(6)}
              >
                <span>🎵 不剪辑，直接用口播视频 →</span>
              </button>
            </div>

            {previewStyle && (
              <div
                style={{
                  position: 'fixed',
                  inset: 0,
                  zIndex: 1200,
                  background: 'rgba(0, 0, 0, 0.62)',
                  backdropFilter: 'blur(8px)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: 20,
                }}
                onClick={() => setPostEditPreviewStyleId(null)}
              >
                <div
                  style={{
                    width: 'min(420px, 92vw)',
                    borderRadius: 20,
                    overflow: 'hidden',
                    background: '#16161a',
                    border: '1px solid rgba(255,255,255,0.12)',
                    color: '#fff',
                    boxShadow: '0 24px 60px rgba(0,0,0,0.55)',
                  }}
                  onClick={e => e.stopPropagation()}
                >
                  <div style={{ padding: '28px 24px', background: previewStyle.bgGradient, textAlign: 'center' }}>
                    <div style={{ fontSize: 12, opacity: 0.78, marginBottom: 8 }}>No.{previewStyle.no} · {previewStyle.tier} · 口播</div>
                    <div style={{ fontSize: 34, fontWeight: 900, letterSpacing: 1 }}>{previewStyle.posterBig}</div>
                    <div style={{ fontSize: 13, opacity: 0.88, marginTop: 6 }}>{previewStyle.posterSub}</div>
                  </div>
                  <div style={{ padding: '18px 22px 20px' }}>
                    <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 8 }}>{previewStyle.name}</div>
                    <div style={{ fontSize: 13, lineHeight: 1.6, color: 'rgba(255,255,255,0.75)', marginBottom: 16 }}>
                      {previewStyle.desc}
                    </div>
                    <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                      <button
                        type="button"
                        className={css.dhModalCancelBtn}
                        onClick={() => setPostEditPreviewStyleId(null)}
                      >
                        关闭
                      </button>
                      <button
                        type="button"
                        className={css.dhModalConfirmBtn}
                        onClick={() => {
                          setPostEditStyleId(previewStyle.id)
                          setPostEditBgm(previewStyle.bgmDefault)
                          setPostEditRemoveSilence(previewStyle.removeSilenceDefault)
                          setPostEditPreviewStyleId(null)
                        }}
                      >
                        选用此风格
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )
      })()}

      {/* STEP 8: 标题与封面 */}
      {wizardStep === 8 && mode === 'template' && (() => {
        const activeStyle = coverStyles.find(s => s.id === selectedCoverStyleId) || coverStyles[0]
        const lines = coverTitleText.split(/\n/).map(s => s.trim()).filter(Boolean)
        const mainHeadline = (lines[0] || voiceoverTitle || run?.topicResult?.title || topicInput || '爆款口播封面标题').replace(/#\S+/g, '').trim()
        const charCount = coverTitleText.replace(/\s+/g, '').length
        const portraitFallback = coverCustomBgUrl || ''

        return (
          <div className={css.coverPage}>
            <input
              ref={coverUploadInputRef}
              type="file"
              accept=".png,.jpg,.jpeg,.webp,image/*"
              style={{ display: 'none' }}
              onChange={e => {
                const f = e.target.files?.[0]
                if (!f) return
                const reader = new FileReader()
                reader.onload = () => {
                  if (typeof reader.result === 'string') {
                    setCoverCustomBgUrl(reader.result)
                    setCoverMode('custom')
                  }
                }
                reader.readAsDataURL(f)
                e.target.value = ''
              }}
            />

            <div className={css.coverTopBar}>
              <div className={css.coverTopLeft}>
                <button
                  type="button"
                  className={css.coverBackBtn}
                  onClick={() => {
                    if (run && run.versions?.length) setWizardStep(7)
                    else if (run) setWizardStep(6)
                    else setWizardStep(5)
                  }}
                >
                  ‹ 返回
                </button>
                <h1 className={css.coverHeading}>
                  标题与<span className={css.coverHeadingHighlight}>封面</span>。
                </h1>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <button
                  type="button"
                  className={css.btnGhost}
                  title="在设置中配置标题文案模型与封面图片生成模型"
                  onClick={() => {
                    window.dispatchEvent(new CustomEvent('xiaocong:open-setup'))
                  }}
                >
                  ⚙ 配置模型
                </button>
                <button
                  type="button"
                  className={css.voiceHistoryBtn}
                  title={coverHistory.length > 0 ? `已生成封面（${coverHistory.length}）` : '暂无历史封面'}
                  onClick={() => setCoverHistoryOpen(v => !v)}
                >
                  <span style={{ fontSize: 14 }}>▷</span>
                  {coverHistory.length > 0 && (
                    <span className={css.voiceHistoryCount}>{coverHistory.length}</span>
                  )}
                </button>
              </div>
            </div>

            {coverHistoryOpen && coverHistory.length > 0 && (
              <div className={css.coverResultPanel} style={{ gap: 14 }}>
                <div style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: 13.5, fontWeight: 700 }}>本次会话历史封面（{coverHistory.length}）</span>
                  <button type="button" className={css.btnGhost} onClick={() => setCoverHistoryOpen(false)}>收起</button>
                </div>
                <div style={{ display: 'flex', gap: 12, overflowX: 'auto', width: '100%' }}>
                  {coverHistory.map(h => (
                    <div
                      key={h.id}
                      style={{ flex: '0 0 110px', display: 'flex', flexDirection: 'column', gap: 6, cursor: 'pointer' }}
                      onClick={() => {
                        setCoverResult(h)
                        setCoverHistoryOpen(false)
                      }}
                    >
                      <img src={h.url} alt={h.title} style={{ width: 110, aspectRatio: '3 / 4', objectFit: 'cover', borderRadius: 10 }} />
                      <span style={{ fontSize: 11, color: 'var(--qb-ink3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{h.styleName}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 01 标题与多平台发布文案 */}
            <div className={css.coverSectionHead}>
              <span className={css.coverSectionNum}>01</span>
              <span className={css.coverSectionTitle}>标题与多平台发布文案</span>
              <div className={css.coverModeSeg}>
                {([
                  ['douyin', '抖音'],
                  ['xiaohongshu', '小红书'],
                  ['shipinhao', '视频号'],
                ] as const).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className={[css.coverModeBtn, coverPlatform === key ? css.coverModeBtnActive : ''].filter(Boolean).join(' ')}
                    onClick={() => {
                      setCoverPlatform(key)
                      if (coverPlatforms[key]?.title || coverPlatforms[key]?.tags?.length) {
                        syncCoverTitleFromPlatform(key)
                      }
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className={css.coverTitleCard}>
              <div className={css.coverTitleMetaRow}>
                {charCount > 0 ? `已输入标题与话题 · ${charCount} 字` : '等待输入标题与话题 · 0 字'}
                {coverModelUsed ? ` · 模型：${coverModelUsed}` : ''}
              </div>
              <textarea
                className={css.coverTitleTextarea}
                placeholder="写下标题和话题，或让 AI 一键生成抖音 / 小红书 / 视频号三平台标题与发布文案"
                value={coverTitleText}
                onChange={e => updateActivePlatformTitleText(e.target.value)}
              />
              <textarea
                className={css.coverTitleTextarea}
                style={{ minHeight: 74, fontSize: 13.5, fontWeight: 400, borderTop: '1px solid var(--qb-border-soft)', paddingTop: 10, marginTop: 4 }}
                placeholder="当前平台发布正文/简介（点击「生成标题与文案」自动适配当前平台，入库后可在作品库直接复用）"
                value={coverPlatforms[coverPlatform]?.body || ''}
                onChange={e => {
                  const val = e.target.value
                  setCoverPlatforms(prev => ({
                    ...prev,
                    [coverPlatform]: { ...prev[coverPlatform], body: val },
                  }))
                }}
              />
              <div className={css.coverTitleFoot}>
                <span style={{ fontSize: 12, color: 'var(--qb-ink3)' }}>
                  第一行作为封面主标题，切换上方标签可编辑抖音 / 小红书 / 视频号独立文案并统一入库
                </span>
                <button
                  type="button"
                  className={css.coverAiTitleBtn}
                  disabled={coverGeneratingTitle}
                  onClick={() => { void handleGenerateCoverTitle() }}
                >
                  <span>✦</span>
                  <span>{coverGeneratingTitle ? '正在生成三平台文案…' : '生成标题与文案'}</span>
                </button>
              </div>
            </div>

            {/* 02 封面 */}
            <div className={css.coverSectionHead}>
              <span className={css.coverSectionNum}>02</span>
              <span className={css.coverSectionTitle}>封面</span>
              <div className={css.coverModeSeg}>
                <button
                  type="button"
                  className={[css.coverModeBtn, coverMode === 'style' ? css.coverModeBtnActive : ''].filter(Boolean).join(' ')}
                  onClick={() => setCoverMode('style')}
                >
                  风格选择
                </button>
                <button
                  type="button"
                  className={[css.coverModeBtn, coverMode === 'custom' ? css.coverModeBtnActive : ''].filter(Boolean).join(' ')}
                  onClick={() => setCoverMode('custom')}
                >
                  自定义封面
                </button>
              </div>
              <button
                type="button"
                className={css.btnGhost}
                style={{ marginLeft: 'auto' }}
                disabled={coverAiBgGenerating}
                onClick={() => { void handleGenerateAiCoverImage() }}
              >
                {coverAiBgGenerating ? '✦ AI 正在绘制封面底图…' : '✦ AI 生成封面底图'}
              </button>
            </div>

            {coverMode === 'style' ? (
              <div className={css.coverStyleStrip}>
                {coverStylesLoading && coverStyles.length === 0 ? (
                  <div style={{ padding: '24px 12px', fontSize: 13, color: 'var(--qb-ink3)' }}>正在加载封面风格库…</div>
                ) : (
                  coverStyles.map(style => {
                    const active = style.id === (activeStyle?.id || '')
                    const cv = style.cover
                    const bgGrad = cv?.bgGradient
                      ? `linear-gradient(160deg, ${cv.bgGradient[0]}, ${cv.bgGradient[1]})`
                      : 'linear-gradient(160deg, #334155, #0f172a)'
                    const bgImg = style.url || portraitFallback
                    return (
                      <button
                        key={style.id}
                        type="button"
                        className={[css.coverStyleCard, active ? css.coverStyleCardActive : ''].filter(Boolean).join(' ')}
                        style={{ background: bgGrad }}
                        onClick={() => setSelectedCoverStyleId(style.id)}
                      >
                        {bgImg && <img src={bgImg} alt={style.name} className={css.coverStyleImg} />}
                        <div className={css.coverStyleScrim} />
                        {active && <span className={css.coverStyleCheck}>✓</span>}
                        <span
                          style={{
                            position: 'relative',
                            zIndex: 2,
                            alignSelf: 'flex-start',
                            padding: '3px 8px',
                            borderRadius: 6,
                            fontSize: 10.5,
                            fontWeight: 700,
                            background: cv?.badgeBg || '#FACC15',
                            color: cv?.badgeColor || '#18181B',
                          }}
                        >
                          {cv?.badge || '封面风格'}
                        </span>
                        <div style={{ position: 'relative', zIndex: 2, width: '100%', display: 'flex', flexDirection: 'column', gap: 6 }}>
                          <div
                            style={{
                              fontSize: 15,
                              fontWeight: 800,
                              lineHeight: 1.25,
                              color: cv?.titleColor || '#FFFFFF',
                              textShadow: `0 2px 8px ${cv?.strokeColor || '#000000'}`,
                              display: '-webkit-box',
                              WebkitLineClamp: 3,
                              WebkitBoxOrient: 'vertical',
                              overflow: 'hidden',
                            }}
                          >
                            {mainHeadline}
                          </div>
                          <span className={css.coverStyleNamePill}>{style.name}</span>
                        </div>
                      </button>
                    )
                  })
                )}
                {onOpenPublicAssets && (
                  <button
                    type="button"
                    className={css.coverMoreCard}
                    onClick={onOpenPublicAssets}
                  >
                    <span style={{ fontSize: 12, color: 'var(--qb-ink3)', textAlign: 'center' }}>管理或上传更多风格</span>
                    <span className={css.coverMorePill}>更多风格 →</span>
                  </button>
                )}
              </div>
            ) : (
              <div className={css.coverCustomBox}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                  {coverCustomBgUrl ? (
                    <img
                      src={coverCustomBgUrl}
                      alt="自定义底图"
                      style={{ width: 92, aspectRatio: '3 / 4', objectFit: 'cover', borderRadius: 12, border: '1px solid var(--qb-line)' }}
                    />
                  ) : (
                    <div
                      style={{
                        width: 92,
                        aspectRatio: '3 / 4',
                        borderRadius: 12,
                        background: 'rgba(15, 23, 42, 0.06)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 12,
                        color: 'var(--qb-ink3)',
                      }}
                    >
                      3:4 底图
                    </div>
                  )}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--qb-ink)' }}>
                      上传人物写真或视频截图作为封面底图
                    </span>
                    <span style={{ fontSize: 12.5, color: 'var(--qb-ink3)' }}>
                      支持 PNG / JPG / WebP，生成封面时会自动叠加上方标题与所选排版风格
                    </span>
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  {coverCustomBgUrl && (
                    <button type="button" className={css.btnGhost} onClick={() => setCoverCustomBgUrl('')}>
                      清除底图
                    </button>
                  )}
                  <button type="button" className={css.btnPrimary} onClick={() => coverUploadInputRef.current?.click()}>
                    {coverCustomBgUrl ? '更换底图' : '+ 上传底图'}
                  </button>
                </div>
              </div>
            )}

            {coverError && <div className={css.error}>{coverError}</div>}

            {coverResult && (
              <div className={css.coverResultPanel}>
                <img src={coverResult.url} alt={coverResult.title} className={css.coverResultPreview} />
                <div style={{ flex: 1, minWidth: 220, display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--qb-ink)' }}>封面已生成 · {coverResult.styleName}</div>
                  <div style={{ fontSize: 13, color: 'var(--qb-ink2)', whiteSpace: 'pre-wrap', lineHeight: 1.5 }}>
                    {coverTitleText || coverResult.title}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginTop: 6 }}>
                    <a
                      href={coverResult.url}
                      download={coverResult.fileName}
                      className={css.btnPrimary}
                      style={{ textDecoration: 'none' }}
                    >
                      下载高清封面
                    </a>
                    <button
                      type="button"
                      className={css.btnGhost}
                      onClick={() => {
                        if (coverTitleText.trim()) void navigator.clipboard?.writeText(coverTitleText.trim())
                        setNotice('已复制标题与话题到剪贴板')
                      }}
                    >
                      复制标题与话题
                    </button>
                    {onOpenWorks && (
                      <button type="button" className={css.btnGhost} onClick={() => onOpenWorks(selectedCompany?.id || run?.spaceId)}>
                        前往作品库 →
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

            <div className={css.coverCtaRow}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', justifyContent: 'center' }}>
                <button
                  type="button"
                  className={css.coverGenBtn}
                  disabled={coverGenerating || coverSavingToWorks || !mainHeadline}
                  onClick={() => { void handleGenerateCover() }}
                >
                  {coverGenerating ? '正在合成高清封面…' : coverSavingToWorks ? '正在写入作品库…' : coverResult ? '重新生成封面并入库' : '生成封面并入库'}
                </button>
                <button
                  type="button"
                  className={css.btnGhost}
                  disabled={coverSavingToWorks || !mainHeadline}
                  onClick={() => { void handleSaveCoverToWorks() }}
                >
                  {coverSavingToWorks ? '正在入库…' : '仅保存标题文案入库'}
                </button>
              </div>
              {coverSavedWorkId && (
                <span style={{ fontSize: 12, color: 'var(--qb-accent)' }}>✓ 已入库到作品库</span>
              )}
              {onOpenWorks && (
                <button type="button" className={css.voiceSkipLink} onClick={() => onOpenWorks(selectedCompany?.id || run?.spaceId)}>
                  {coverSavedWorkId ? '前往作品库查看 →' : '跳过封面，直接前往作品库 →'}
                </button>
              )}
            </div>
          </div>
        )
      })()}

      {/* STEP 3B (Chat Mode): 选择 AI 制作形态 */}
      {wizardStep === 3 && mode === 'chat' && (
        <>
          <div className={css.hero}>
            <h1 className={css.heroTitle}>选择 AI 制作形态</h1>
            <p className={css.heroSub}>为「{selectedCompany?.name || '默认公司'}」自由创作视频，不走固定模板限制，主 AI 会按你选的形态调度对应工具。</p>
          </div>

          <div className={css.chatFormatGrid}>
            {([
              {
                id: 'dh_anim' as const,
                badge: '推荐 · 混合形态',
                title: '数字人 + 动画风格讲解',
                desc: '数字人出镜主讲，关键对比、算账逻辑与步骤拆解自动穿插代码动画或动态信息图。',
              },
              {
                id: 'pure_anim' as const,
                badge: '无需真人出镜',
                title: '纯动画风格讲解',
                desc: '全程配音 + 动态信息图 / 代码动画 / 概念可视化讲透一件事，适合科普与产品演示。',
              },
              {
                id: 'dh_only' as const,
                badge: '灵活口播',
                title: '纯数字人口播',
                desc: '聚焦高密度口播表达，由 AI 自由把控节奏、情绪、重点字幕与包装，随时边聊边改。',
              },
              {
                id: 'auto_mix' as const,
                badge: '自由发挥',
                title: '自由混剪 / AI 自动决定',
                desc: '只说目标与想法，由 AI 自主组合数字人、动画、AI 生图与素材库 B-roll 出成片。',
              },
            ]).map(item => {
              const active = chatLaunchFormat === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`${css.chatFormatCard} ${active ? css.chatFormatCardActive : ''}`}
                  onClick={() => setChatLaunchFormat(item.id)}
                >
                  <div className={css.chatFormatTop}>
                    <span className={css.chatFormatBadge}>{item.badge}</span>
                    {active && <span className={css.chatFormatCheck}>✓</span>}
                  </div>
                  <strong className={css.chatFormatTitle}>{item.title}</strong>
                  <span className={css.chatFormatDesc}>{item.desc}</span>
                </button>
              )
            })}
          </div>

          <div className={css.actionBar}>
            <button type="button" className={css.btnGhost} onClick={() => setWizardStep(2)}>
              上一步
            </button>
            <button
              type="button"
              className={css.btnPrimary}
              onClick={() => {
                void upsertDraftRun({ mode: 'chat', wizardStep: 4 })
                setWizardStep(4)
              }}
            >
              下一步，说想法
            </button>
          </div>
        </>
      )}

      {/* STEP 4B (Chat Mode): 告诉 AI 你想做什么视频 */}
      {wizardStep === 4 && mode === 'chat' && (
        <>
          <div className={css.hero}>
            <h1 className={css.heroTitle}>告诉 AI 你想做什么视频</h1>
            <p className={css.heroSub}>
              当前形态：{
                chatLaunchFormat === 'dh_anim' ? '数字人 + 动画风格讲解'
                  : chatLaunchFormat === 'pure_anim' ? '纯动画风格讲解'
                    : chatLaunchFormat === 'dh_only' ? '纯数字人口播'
                      : '自由混剪 / AI 自动决定'
              } · 写清你想表达的观点或直接点下方灵感
            </p>
          </div>

          <div className={css.formCard}>
            <div className={css.chatLaunchSecHead}>
              <strong className={css.chatLaunchSecTitle}>创作想法</strong>
              <span className={css.chatLaunchSecDesc}>留空也可以，AI 会自动结合公司档案帮你策划选题</span>
              <button
                type="button"
                className={`${css.directorAttachBtn} ${directorRefText.trim() ? css.directorAttachBtnActive : ''}`}
                style={{ marginLeft: 'auto' }}
                onClick={() => setDirectorRefOpen(v => !v)}
              >
                {directorRefText.trim() ? '已附参考文案 / 链接' : '+ 附参考文案或链接'}
              </button>
            </div>
            <textarea
              className={css.chatLaunchTextarea}
              rows={4}
              placeholder="例如：做一条 50 秒视频，讲清楚花几千块买模板小程序为什么第二年客户都没了，开场用数字人出镜，中段切动画算账对比，最后引出我们的方案…"
              value={chatLaunchIdea}
              onChange={e => setChatLaunchIdea(e.target.value)}
            />
            <div className={css.chatIdeaChips}>
              {[
                `用「数字人+动画算账对比」拆解「${selectedCompany?.name || '我们业务'}」最核心的省钱/避坑点`,
                `做一个纯动画风格讲解视频，把「${selectedCompany?.name || '我们的产品'}」的工作流程 3 步讲透`,
                '做一条老板避坑口播，开头 3 秒强反差提问，中段给 3 条判断标准，自然收尾',
                '把传统做法痛点 vs 我们的新方案做成前后反差对比短片，节奏紧凑、画面有冲击力',
              ].map((idea, idx) => (
                <button
                  key={idx}
                  type="button"
                  className={css.directorFollowupChip}
                  onClick={() => setChatLaunchIdea(idea)}
                >
                  {idea}
                </button>
              ))}
            </div>
            {directorRefOpen && (
              <div className={css.directorRefBox}>
                <div className={css.directorRefHead}>
                  <span>参考文案 / 对标爆款链接（将自动注入主 AI 对话）</span>
                  <button type="button" className={css.dhGhostTextBtn} onClick={() => setDirectorRefOpen(false)}>收起</button>
                </div>
                <textarea
                  className={css.directorRefTextarea}
                  rows={3}
                  placeholder="贴入对标视频文案、产品资料或参考链接…"
                  value={directorRefText}
                  onChange={e => setDirectorRefText(e.target.value)}
                />
              </div>
            )}
          </div>

          <div className={css.actionBar}>
            <button type="button" className={css.btnGhost} onClick={() => setWizardStep(3)}>
              上一步
            </button>
            <button
              type="button"
              className={css.btnPrimary}
              onClick={() => {
                setChatLaunchedNotice(false)
                if (selectedCompany?.id) void reloadCatalog(selectedCompany.id)
                const nextStep = chatLaunchFormat === 'pure_anim' ? 6 : 5
                void upsertDraftRun({ mode: 'chat', wizardStep: nextStep })
                if (chatLaunchFormat === 'pure_anim') {
                  void loadVoiceoverAssets()
                }
                setWizardStep(nextStep)
              }}
            >
              {chatLaunchFormat === 'pure_anim' ? '下一步，配音与启动' : '下一步，选数字人'}
            </button>
          </div>
        </>
      )}

      {/* STEP 5B (Chat Mode): 单独的数字人形象与模型选择页（与模板模式保持一致，仅做选择不立即生成） */}
      {wizardStep === 5 && mode === 'chat' && (() => {
        const avatars = catalog?.avatars || []
        const isPhotoAvatar = (a: { modelCode?: string; id?: string }) =>
          String(a.modelCode || '').toUpperCase() === 'XPRO' || String(a.id || '').startsWith('xpro-')
        const photoAvatars = avatars.filter(isPhotoAvatar)
        const videoAvatars = avatars.filter(a => !isPhotoAvatar(a))
        const activeList = dhAvatarTab === 'photo' ? photoAvatars : videoAvatars
        const filteredAvatars = avatarSearch.trim()
          ? activeList.filter(a => a.name.toLowerCase().includes(avatarSearch.trim().toLowerCase()))
          : activeList
        const pickedAvatar = activeList.find(a => a.id === directorAvatarId) || activeList[0] || directorActiveAvatar || avatars[0]
        const activeIsPhoto = Boolean(pickedAvatar && isPhotoAvatar(pickedAvatar))
        const activeIsMax = Boolean(pickedAvatar && String(pickedAvatar.modelCode || '').toUpperCase() === 'MAX')

        const handleSwitchChatAvatarTab = (tab: 'photo' | 'video') => {
          setDhAvatarTab(tab)
          const list = tab === 'photo' ? photoAvatars : videoAvatars
          if (list[0]?.id) setDirectorAvatarId(list[0].id)
        }

        return (
          <div className={css.dhStudioShell}>
            <div className={css.dhStudio}>
              <input
                ref={dhPhotoInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                style={{ display: 'none' }}
                onChange={e => {
                  const file = e.target.files?.[0]
                  e.target.value = ''
                  if (file) void handleUploadQuickPhotoAvatar(file)
                }}
              />
              <input
                ref={dhVideoInputRef}
                type="file"
                accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.m4v,.webm"
                style={{ display: 'none' }}
                onChange={e => {
                  const file = e.target.files?.[0]
                  e.target.value = ''
                  if (file) void handleUploadQuickVideoAvatar(file)
                }}
              />

              {chatLaunchFormat === 'pure_anim' && (
                <div className={css.notice} style={{ marginBottom: 0 }}>
                  当前形态为「纯动画风格讲解」，无需数字人出镜，可直接点击右下角进入下一步。
                </div>
              )}

              <div className={css.dhTopBar}>
                <div className={css.dhTopLeft}>
                  <button
                    type="button"
                    className={css.dhCircleBtn}
                    title="返回上一步"
                    onClick={() => setWizardStep(4)}
                  >
                    ‹
                  </button>
                  <span className={css.dhBrandTitle}>
                    <span className={css.dhDot} />
                    选择数字人形象与模型
                  </span>
                  <div className={css.dhModeSwitch}>
                    <button
                      type="button"
                      className={`${css.dhModeTab} ${dhAvatarTab === 'photo' ? css.dhModeTabActive : ''}`}
                      onClick={() => handleSwitchChatAvatarTab('photo')}
                    >
                      图片数字人
                    </button>
                    <button
                      type="button"
                      className={`${css.dhModeTab} ${dhAvatarTab === 'video' ? css.dhModeTabActive : ''}`}
                      onClick={() => handleSwitchChatAvatarTab('video')}
                    >
                      视频数字人
                    </button>
                  </div>
                </div>
                <div className={css.dhTopRight}>
                  <span className={css.dhVoiceReadyText}>仅预选形象与清晰度档位，将传给主 AI 对话调用</span>
                </div>
              </div>

              <div className={css.dhSecBlock}>
                <div className={css.dhSecHead}>
                  <div className={css.dhSecTitleRow}>
                    <span className={css.dhSecNum}>01</span>
                    <span className={css.dhSecTitle}>选择形象</span>
                    <span className={css.dhSecDesc}>
                      {dhAvatarTab === 'photo'
                        ? '用一张正脸照片驱动口播（支持 XPro 1.0~4.0 档位）。'
                        : '选用真人视频形象或免克隆底片视频（支持 Max 1.0~3.0 档位）。'}
                    </span>
                  </div>
                  <div className={css.dhSearchWrap}>
                    <span className={css.dhSearchIcon}>⌕</span>
                    <input
                      type="text"
                      className={css.dhSearchInput}
                      placeholder="搜索形象"
                      value={avatarSearch}
                      onChange={e => setAvatarSearch(e.target.value)}
                    />
                  </div>
                </div>

                <div className={css.dhPortraitRow}>
                  {dhAvatarTab === 'photo' ? (
                    <button
                      type="button"
                      className={css.dhAddPortraitCard}
                      disabled={dhPhotoUploading}
                      onClick={() => dhPhotoInputRef.current?.click()}
                    >
                      <span className={css.dhAddPlus}>{dhPhotoUploading ? '…' : '+'}</span>
                      <span className={css.dhAddLabel}>{dhPhotoUploading ? '上传中…' : '上传照片'}</span>
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        className={css.dhAddPortraitCard}
                        disabled={dhVideoUploading}
                        title="上传一段真人正面视频，免克隆直接用 Max 1.0/2.0/3.0 驱动口播"
                        onClick={() => dhVideoInputRef.current?.click()}
                      >
                        <span className={css.dhAddPlus}>{dhVideoUploading ? '…' : '+'}</span>
                        <span className={css.dhAddLabel}>{dhVideoUploading ? '上传中…' : '上传视频 (Max)'}</span>
                      </button>
                      {onOpenIpAssets && selectedCompany?.id && (
                        <button
                          type="button"
                          className={css.dhAddPortraitCard}
                          onClick={() => onOpenIpAssets(selectedCompany.id)}
                        >
                          <span className={css.dhAddPlus}>+</span>
                          <span className={css.dhAddLabel}>克隆形象</span>
                        </button>
                      )}
                    </>
                  )}

                  {filteredAvatars.map(av => {
                    const isPicked = pickedAvatar?.id === av.id
                    const initial = (av.name || '人').slice(0, 1)
                    const isMax = String(av.modelCode || '').toUpperCase() === 'MAX'
                    return (
                      <div
                        key={av.id}
                        role="button"
                        tabIndex={0}
                        className={css.dhPortraitItem}
                        onClick={() => setDirectorAvatarId(av.id)}
                        onKeyDown={e => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            setDirectorAvatarId(av.id)
                          }
                        }}
                      >
                        <div className={`${css.dhPortraitFrame} ${isPicked ? css.dhPortraitFrameActive : ''}`}>
                          {av.coverUrl ? (
                            <img src={av.coverUrl} alt={av.name} className={css.dhPortraitImg} />
                          ) : (
                            <div className={css.dhPortraitFallback}>{initial}</div>
                          )}
                          {isPicked && <span className={css.dhCheckBadge}>✓</span>}
                        </div>
                        <div className={css.dhPortraitName} title={av.name}>{av.name}</div>
                        <div className={css.dhPortraitSub}>
                          {isPhotoAvatar(av)
                            ? '照片生成'
                            : isMax
                              ? (av.durationSec ? `Max免克隆 · ${Math.round(av.durationSec)}s` : 'Max 免克隆')
                              : (av.modelCode || '视频形象')}
                        </div>
                      </div>
                    )
                  })}

                  {activeList.length === 0 && (
                    <div className={css.dhEmptyInline}>
                      {dhAvatarTab === 'photo'
                        ? '暂无照片数字人，点击左侧「上传照片」即可添加。'
                        : '暂无视频数字人，点击左侧「上传视频 (Max)」免克隆添加，或前往「克隆形象」。'}
                    </div>
                  )}
                  {activeList.length > 0 && filteredAvatars.length === 0 && (
                    <div className={css.dhEmptyInline}>未找到匹配「{avatarSearch}」的形象</div>
                  )}
                </div>
              </div>

              {(activeIsMax || activeIsPhoto) && (
                <div className={css.dhSecBlock}>
                  <div className={css.dhSecHead}>
                    <div className={css.dhSecTitleRow}>
                      <span className={css.dhSecNum}>02</span>
                      <span className={css.dhSecTitle}>模型清晰度档位</span>
                      <span className={css.dhSecDesc}>
                        {activeIsMax
                          ? 'Max 免克隆支持 1.0 / 2.0 / 3.0 档位，默认 2.0 高清。'
                          : 'XPro 照片数字人支持 1.0 快速 / 2.0 标准 / 3.0 2K / 4.0 4K，默认 2.0 标准。'}
                      </span>
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, paddingTop: 4 }}>
                    {(activeIsMax
                      ? ([
                          { id: 'Max1.0' as const, title: 'Max 1.0', desc: '标准画质 · 速度快' },
                          { id: 'Max2.0' as const, title: 'Max 2.0', desc: '高清画质 · 推荐' },
                          { id: 'Max3.0' as const, title: 'Max 3.0', desc: '超清细节 · 质感佳' },
                        ])
                      : ([
                          { id: 'XPro1.0' as const, title: 'XPro 1.0', desc: '快速模式' },
                          { id: 'XPro2.0' as const, title: 'XPro 2.0', desc: '标准模式 · 推荐' },
                          { id: 'XPro3.0' as const, title: 'XPro 3.0', desc: '2K 高清分辨率' },
                          { id: 'XPro4.0' as const, title: 'XPro 4.0', desc: '4K 超清分辨率' },
                        ])
                    ).map(tier => {
                      const picked = activeIsMax ? chatLaunchMaxModel === tier.id : chatLaunchXproModel === tier.id
                      return (
                        <button
                          key={tier.id}
                          type="button"
                          onClick={() => {
                            if (activeIsMax) setChatLaunchMaxModel(tier.id as 'Max1.0' | 'Max2.0' | 'Max3.0')
                            else setChatLaunchXproModel(tier.id as 'XPro1.0' | 'XPro2.0' | 'XPro3.0' | 'XPro4.0')
                          }}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 8,
                            padding: '8px 14px',
                            borderRadius: 12,
                            border: picked ? '1.5px solid var(--qb-primary, #18181b)' : '1px solid var(--qb-line, #e4e4e7)',
                            background: picked ? 'var(--qb-primary, #18181b)' : 'var(--qb-card, #ffffff)',
                            color: picked ? 'var(--qb-primary-fg, #ffffff)' : 'var(--qb-ink, #18181b)',
                            cursor: 'pointer',
                            fontSize: 13,
                            fontWeight: picked ? 600 : 500,
                            transition: 'all 0.15s ease',
                          }}
                        >
                          <span>{tier.title}</span>
                          <span style={{ fontSize: 11, opacity: picked ? 0.8 : 0.6 }}>{tier.desc}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              <div className={css.actionBar}>
                <button type="button" className={css.btnGhost} onClick={() => setWizardStep(4)}>
                  上一步
                </button>
                <button
                  type="button"
                  className={css.btnPrimary}
                  onClick={() => {
                    if (pickedAvatar?.id && pickedAvatar.id !== directorAvatarId) {
                      setDirectorAvatarId(pickedAvatar.id)
                    }
                    setChatLaunchedNotice(false)
                    void upsertDraftRun({ mode: 'chat', wizardStep: 6 })
                    void loadVoiceoverAssets()
                    setWizardStep(6)
                  }}
                >
                  下一步，配音与启动
                </button>
              </div>
            </div>
          </div>
        )
      })()}

      {/* STEP 6B (Chat Mode): 同款配音音色工作台 + 节奏与启动主 AI 对话 */}
      {wizardStep === 6 && mode === 'chat' && (() => {
        const avIsPhoto = Boolean(directorActiveAvatar && (String(directorActiveAvatar.modelCode || '').toUpperCase() === 'XPRO' || String(directorActiveAvatar.id || '').startsWith('xpro-')))
        const avIsMax = Boolean(directorActiveAvatar && String(directorActiveAvatar.modelCode || '').toUpperCase() === 'MAX')
        const avModelTier = avIsMax ? chatLaunchMaxModel : (avIsPhoto ? chatLaunchXproModel : (directorActiveAvatar?.modelCode || ''))
        const fmtLabel =
          chatLaunchFormat === 'dh_anim' ? '数字人 + 动画风格讲解'
            : chatLaunchFormat === 'pure_anim' ? '纯动画风格讲解'
              : chatLaunchFormat === 'dh_only' ? '纯数字人口播'
                : '自由混剪 / AI 自动决定'
        const q = voiceoverSearch.trim().toLowerCase()
        const filteredVoices = q
          ? voiceoverItems.filter(v =>
              v.name.toLowerCase().includes(q) || v.subtitle.toLowerCase().includes(q),
            )
          : voiceoverItems
        const activeVoice = voiceoverItems.find(v => v.key === selectedVoiceKey) || voiceoverItems[0]

        return (
          <div className={css.voicePage}>
            <input
              ref={voiceUploadInputRef}
              type="file"
              accept=".mp3,.wav,.m4a,.aac,.flac,.ogg,.opus"
              style={{ display: 'none' }}
              onChange={e => { void handleUploadVoiceFile(e.target.files) }}
            />

            <div className={css.voiceHeader}>
              <div className={css.voiceHeaderLeft}>
                <button
                  type="button"
                  className={css.copyBackCircle}
                  title="返回上一步"
                  onClick={() => {
                    stopVoicePreview()
                    setWizardStep(chatLaunchFormat === 'pure_anim' ? 4 : 5)
                  }}
                >
                  ‹
                </button>
                <span className={css.voiceDot} />
                <span className={css.voiceTitle}>配音音色与启动主 AI</span>
                <span className={css.voicePill}>仅预选音色与参数 · 交给主 AI 创作</span>
              </div>
              <button
                type="button"
                className={`${css.directorGhostBtn} ${directorMcpOpen ? css.directorGhostBtnActive : ''}`}
                onClick={() => setDirectorMcpOpen(v => !v)}
              >
                外部 AI / MCP 文档
              </button>
            </div>

            {directorMcpOpen && (
              <div className={css.directorMcpDrawer} style={{ marginBottom: 14 }}>
                <div className={css.directorMcpHead}>
                  <div className={css.segRow}>
                    {([
                      ['external', '完整启动提示词'],
                      ['mcp', 'MCP 控制文档'],
                    ] as Array<['external' | 'mcp', string]>).map(([k, label]) => (
                      <button
                        key={k}
                        type="button"
                        className={promptTab === k ? `${css.segBtn} ${css.segBtnActive}` : css.segBtn}
                        onClick={() => setPromptTab(k)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <div className={css.directorMcpActions}>
                    <button
                      type="button"
                      className={css.btnGhost}
                      onClick={() => { void copyText(buildChatLaunchPrompt(true), '外部 AI 提示词（含 MCP 文档）') }}
                    >
                      一键复制（含 MCP）
                    </button>
                    <button
                      type="button"
                      className={css.directorGhostBtn}
                      onClick={() => setDirectorMcpOpen(false)}
                    >
                      收起
                    </button>
                  </div>
                </div>
                <div className={css.directorMcpBox}>
                  {promptTab === 'mcp' ? chatPrompts.mcp : buildChatLaunchPrompt(false)}
                </div>
              </div>
            )}

            <div className={css.voiceGrid}>
              {/* Left: 同款音色库卡片（支持搜索、试听、上传） */}
              <div className={css.voiceLeftCard}>
                <div className={css.voicePanelHead}>
                  <span>选择音色</span>
                  <span>
                    {voiceoverItems.length} 个
                    {onOpenPublicAssets && (
                      <>
                        {' · '}
                        <button
                          type="button"
                          className={css.voicePanelManageBtn}
                          onClick={onOpenPublicAssets}
                        >
                          管理
                        </button>
                      </>
                    )}
                  </span>
                </div>

                <div className={css.voiceSearchWrap}>
                  <span className={css.voiceSearchIcon}>⌕</span>
                  <input
                    type="text"
                    className={css.voiceSearchInput}
                    placeholder="搜索音色"
                    value={voiceoverSearch}
                    onChange={e => setVoiceoverSearch(e.target.value)}
                  />
                </div>

                <div className={css.voiceList}>
                  {voiceoverLoading && voiceoverItems.length === 0 ? (
                    <div style={{ fontSize: 12.5, opacity: 0.6, padding: '20px 8px', textAlign: 'center' }}>
                      正在加载音色库…
                    </div>
                  ) : filteredVoices.length === 0 ? (
                    <div style={{ fontSize: 12.5, opacity: 0.6, padding: '20px 8px', textAlign: 'center' }}>
                      未找到匹配音色
                    </div>
                  ) : (
                    filteredVoices.map(v => {
                      const active = v.key === (activeVoice?.key || '')
                      const playing = playingVoicePreviewId === v.key
                      return (
                        <div
                          key={v.key}
                          className={[css.voiceItem, active ? css.voiceItemActive : ''].filter(Boolean).join(' ')}
                          onClick={() => {
                            setSelectedVoiceKey(v.key)
                            if (v.voiceId) setDirectorVoiceId(v.voiceId)
                          }}
                        >
                          <button
                            type="button"
                            className={css.voicePlayBtn}
                            title={playing ? '停止试听' : '试听音色'}
                            onClick={e => {
                              e.stopPropagation()
                              void handlePreviewVoiceItem(v)
                            }}
                          >
                            {playing ? '■' : '▶'}
                          </button>
                          <div className={css.voiceItemMeta}>
                            <div className={css.voiceItemName}>{v.name}</div>
                            <div className={css.voiceItemSub}>{v.subtitle}</div>
                          </div>
                          {active && <span className={css.voiceActiveBadge}>使用中</span>}
                        </div>
                      )
                    })
                  )}
                </div>

                <div className={css.voiceUploadSplit}>
                  <button
                    type="button"
                    className={`${css.voiceUploadBtn} ${css.voiceUploadBtnRecord}`}
                    disabled={voiceUploading}
                    onClick={() => openVoiceRecordModal()}
                  >
                    <span>🎙</span>
                    <span>{voiceUploading ? '上传中…' : '录音克隆'}</span>
                  </button>
                  <button
                    type="button"
                    className={css.voiceUploadBtn}
                    disabled={voiceUploading}
                    onClick={() => voiceUploadInputRef.current?.click()}
                  >
                    <span>↑</span>
                    <span>{voiceUploading ? '上传中…' : '上传文件'}</span>
                  </button>
                </div>
              </div>

              {/* Right: 已选摘要 + 节奏/协作方式 + 语速/模型/情绪参数 */}
              <div className={css.voiceRightCard}>
                <div className={css.voiceScriptHead}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span className={css.voiceDot} />
                    <span className={css.voiceScriptLabel}>创作配置与启动</span>
                    <span className={css.voiceScriptEn}>AI LAUNCH</span>
                  </div>
                  <span className={css.voiceScriptMeta}>
                    {activeVoice ? activeVoice.name : 'AI 自动选音色'} · {voiceoverSpeed.toFixed(1)}x
                  </span>
                </div>

                <div style={{ padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 16, flex: 1 }}>
                  <div className={css.summaryStrip} style={{ margin: 0 }}>
                    <span className={css.summaryChip}>形态：{fmtLabel}</span>
                    {chatLaunchFormat === 'pure_anim' ? (
                      <span className={css.summaryChip}>数字人：无需出镜</span>
                    ) : (
                      <span className={css.summaryChip}>
                        数字人：{directorActiveAvatar ? `${directorActiveAvatar.name}${avModelTier ? ` · ${avModelTier}` : ''}` : 'AI 自动选择'}
                      </span>
                    )}
                    <button type="button" className={css.linkBtn} onClick={() => setWizardStep(3)}>
                      换形态
                    </button>
                    {chatLaunchFormat !== 'pure_anim' && (
                      <button type="button" className={css.linkBtn} onClick={() => setWizardStep(5)}>
                        换数字人
                      </button>
                    )}
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <span className={css.chatBindLabel}>目标时长</span>
                    <div className={css.chatPillGroup}>
                      {([
                        ['30s', '30 秒 · 短平快'],
                        ['60s', '45~60 秒 · 标准爆款'],
                        ['90s', '90 秒 · 深度讲透'],
                      ] as Array<['30s' | '60s' | '90s', string]>).map(([k, lbl]) => (
                        <button
                          key={k}
                          type="button"
                          className={`${css.chatPillOpt} ${chatLaunchDuration === k ? css.chatPillOptActive : ''}`}
                          onClick={() => setChatLaunchDuration(k)}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <span className={css.chatBindLabel}>协作方式</span>
                    <div className={css.chatPillGroup}>
                      <button
                        type="button"
                        className={`${css.chatPillOpt} ${chatLaunchConfirmFirst ? css.chatPillOptActive : ''}`}
                        onClick={() => setChatLaunchConfirmFirst(true)}
                      >
                        先看分镜再出片（推荐）
                      </button>
                      <button
                        type="button"
                        className={`${css.chatPillOpt} ${!chatLaunchConfirmFirst ? css.chatPillOptActive : ''}`}
                        onClick={() => setChatLaunchConfirmFirst(false)}
                      >
                        直接全自动出片
                      </button>
                    </div>
                  </div>

                  {chatLaunchedNotice && (
                    <div className={css.chatLaunchedTip}>
                      ✓ 已将完整创作指令（含公司档案、视频形态、数字人模型档位、音色与配音参数）发送到主 AI 对话窗口，请直接在主对话里和 AI 一起磨片出成片。
                    </div>
                  )}
                </div>

                <div className={css.voiceControlBar}>
                  <div className={css.voiceSpeedRow}>
                    <span className={css.voiceSpeedLabel}>语速</span>
                    <span className={css.voiceSpeedPill}>{voiceoverSpeed.toFixed(1)}x</span>
                    <div className={css.voiceSliderWrap}>
                      <input
                        type="range"
                        min={0.5}
                        max={2.0}
                        step={0.1}
                        value={voiceoverSpeed}
                        className={css.voiceSlider}
                        onChange={e => setVoiceoverSpeed(Number(e.target.value))}
                      />
                      <div className={css.voiceSliderTicks}>
                        <span>0.5x 慢</span>
                        <span>1.0x 正常</span>
                        <span>2.0x 快</span>
                      </div>
                    </div>
                    <span className={css.voiceSpeedHint}>传给主 AI 合成时使用</span>
                  </div>
                  <div className={css.voiceParamRow}>
                    <div className={css.voiceParamGroup}>
                      <span className={css.voiceParamLabel}>模型</span>
                      <div className={css.voiceEngineSeg} role="radiogroup" aria-label="配音模型">
                        {([
                          ['auto', '自动'],
                          ['niwa', 'NiwaAI'],
                          ['indextts', 'AutoDL'],
                        ] as const).map(([val, label]) => (
                          <button
                            key={val}
                            type="button"
                            role="radio"
                            aria-checked={voiceoverEngine === val}
                            className={[css.voiceEngineBtn, voiceoverEngine === val ? css.voiceEngineBtnActive : ''].filter(Boolean).join(' ')}
                            onClick={() => setVoiceoverEngine(val)}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className={css.voiceParamGroup}>
                      <span className={css.voiceParamLabel}>情绪</span>
                      <div className={css.voiceEmotionPill}>
                        <select
                          className={css.voiceEmotionSelect}
                          value={selectedEmotionId}
                          onChange={e => setSelectedEmotionId(e.target.value)}
                        >
                          <option value="natural">自然</option>
                          {voiceoverEmotions.map(em => (
                            <option key={em.id} value={em.id} title={em.name}>
                              {em.name.length > 14 ? `${em.name.slice(0, 12)}…` : em.name}{em.kind === 'sample' ? ' · 音频' : ''}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {voiceoverError && (
              <div className={css.error} style={{ marginTop: 12 }}>
                {voiceoverError}
              </div>
            )}

            <div className={css.actionBar} style={{ marginTop: 18 }}>
              <button
                type="button"
                className={css.btnGhost}
                onClick={() => {
                  stopVoicePreview()
                  setWizardStep(chatLaunchFormat === 'pure_anim' ? 4 : 5)
                }}
              >
                上一步
              </button>
              <div className={css.footRight}>
                <button
                  type="button"
                  className={css.chatLaunchPrimaryBtn}
                  disabled={chatTaskSaving}
                  onClick={() => {
                    stopVoicePreview()
                    void handleSaveChatTask()
                  }}
                >
                  {chatTaskSaving ? '正在保存任务配置…' : '保存配置，生成任务 →'}
                </button>
              </div>
            </div>
          </div>
        )
      })()}

      {/* STEP 7B (Chat & Post-Edit Mode): 任务明细确认、派单与 AI 汇报素材看板 */}
      {wizardStep === 7 && (mode === 'chat' || mode === 'post_edit') && (() => {
        const ct = run?.chatTask
        const status = run?.status || 'idle'
        const isRunning = status === 'running'
        const isDone = status === 'completed'
        const isFailed = status === 'failed'
        const isLaunched = Boolean(ct?.launchedAt || isRunning || isDone || isFailed)
        const pct = isDone ? 100 : Math.min(99, Math.max(0, Math.round(Number(ct?.progress ?? run?.renderResult?.progress ?? 15))))
        const stageText = ct?.stageText || run?.renderResult?.subStep || '已发送给主 AI 对话，等待 AI 读取任务并推进…'
        const logs = Array.isArray(ct?.logs) ? ct!.logs! : []
        const artifacts = Array.isArray(ct?.artifacts) ? ct!.artifacts! : []
        const peCfg = (ct?.postEditConfig && typeof ct.postEditConfig === 'object') ? (ct.postEditConfig as any) : null
        const latestVer = run?.versions?.length ? run.versions[run.versions.length - 1] : null
        const videoUrl = latestVer && run?.id
          ? `/digital-human-studio/quick-build/video?runId=${encodeURIComponent(run.id)}&version=${encodeURIComponent(latestVer.version)}&t=${latestVer.createdAt}`
          : ''
        const fmtLabel = ct?.formatLabel || (
          ct?.format === 'post_edit' || mode === 'post_edit' ? '口播原片 AI 精修'
            : chatLaunchFormat === 'dh_anim' ? '数字人 + 动画风格讲解'
              : chatLaunchFormat === 'pure_anim' ? '纯动画风格讲解'
                : chatLaunchFormat === 'dh_only' ? '纯数字人口播'
                  : '自由混剪 / AI 自动决定'
        )
        const internalPromptText = ct?.promptSent || (mode === 'chat' ? buildChatLaunchPrompt(false, run?.id || draftRunId) : '')
        const externalPromptText = mode === 'chat' ? buildChatLaunchPrompt(true, run?.id || draftRunId) : internalPromptText
        const activePromptText = (mode === 'chat' && chatTaskPromptTab === 'external') ? externalPromptText : internalPromptText
        const artifactKindMeta: Record<string, { icon: string; name: string }> = {
          avatar: { icon: '🧑‍💼', name: '数字人素材' },
          voice: { icon: '🎙', name: '配音音频' },
          visual: { icon: '🎬', name: '画面 / 动画卡' },
          broll: { icon: '🖼', name: '空镜 / 实拍素材' },
          subtitle: { icon: '💬', name: '字幕文件' },
          video: { icon: '✅', name: '最终成片' },
          other: { icon: '📎', name: '其他素材' },
        }
        return (
          <>
            <div className={css.hero} style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
              <div>
                <h1 className={css.heroTitle}>{isLaunched ? 'AI 任务进度与素材' : '任务已生成 · 确认并派单给 AI'}</h1>
                <p className={css.heroSub}>
                  {isLaunched
                    ? '你的完整配置已保存在此任务中，AI 会直接读取任务明细执行，并把产出的配音、数字人、动画卡、空镜与成片实时汇报到这里。'
                    : '你的全部配置与提示词已保存进当前任务中。你可以先核对或复制指令，再一键发给小葱 AI 自动制作；AI 产出的所有素材都会实时汇总在这里。'}
                </p>
              </div>
              <div className={css.footRight}>
                {isLaunched && (
                  <button
                    type="button"
                    className={css.btnGhost}
                    disabled={chatTaskRefreshing}
                    onClick={() => { void refreshActiveChatRun() }}
                  >
                    {chatTaskRefreshing ? '刷新中…' : '刷新进度与素材'}
                  </button>
                )}
                {onSuspendToBackground && (run?.id || draftRunId) && (
                  <button
                    type="button"
                    className={css.btnGhost}
                    onClick={() => onSuspendToBackground(run?.id || draftRunId)}
                  >
                    打开后台任务栏
                  </button>
                )}
              </div>
            </div>

            <div className={css.formCard}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                  <span className={`${css.badge} ${isDone ? css.badgeDone : isFailed ? css.badgeFailed : css.badgeReview}`}>
                    {isRunning ? `AI 执行中 ${pct}%` : isDone ? '已完成' : isFailed ? '执行异常' : !isLaunched ? '任务已保存 · 待派单' : '待确认'}
                  </span>
                  <strong style={{ fontSize: 15 }}>
                    {run?.topicInput || ct?.idea || `${selectedCompany?.name || '当前公司'} · AI 视频任务`}
                  </strong>
                </div>
                {isLaunched && internalPromptText && (
                  <button
                    type="button"
                    className={css.linkBtn}
                    onClick={() => setChatTaskSpecOpen(prev => !prev)}
                  >
                    {chatTaskSpecOpen ? '收起任务完整明细 ▴' : '查看任务完整提示词与明细 ▾'}
                  </button>
                )}
              </div>

              {isLaunched && (
                <div className={css.stageProgressBox} style={{ marginTop: 4 }}>
                  <div className={css.stageProgressHead}>
                    <span className={css.stageProgressTitle}>{stageText}</span>
                    <span className={css.stageProgressPct}>{pct}%</span>
                  </div>
                  <div className={css.progressTrack}>
                    <div className={css.progressFill} style={{ width: `${Math.max(4, pct)}%` }} />
                  </div>
                </div>
              )}

              {/* 任务已保存的配置摘要 */}
              <div className={css.summaryStrip} style={{ margin: 0 }}>
                {(run?.id || draftRunId) && (
                  <span className={css.summaryChip}>任务 ID：{run?.id || draftRunId}</span>
                )}
                <span className={css.summaryChip}>公司：{run?.companyName || selectedCompany?.name || '默认'}</span>
                <span className={css.summaryChip}>形态：{fmtLabel}</span>
                {peCfg ? (
                  <>
                    {peCfg.sourceVideo?.fileName && (
                      <span className={css.summaryChip}>原片：{peCfg.sourceVideo.fileName}</span>
                    )}
                    {peCfg.subtitleStyle?.name && (
                      <span className={css.summaryChip}>字幕：{peCfg.subtitleStyle.name}</span>
                    )}
                    {peCfg.brandColor?.hex && (
                      <span className={css.summaryChip}>品牌色：{peCfg.brandColor.name}</span>
                    )}
                    <span className={css.summaryChip}>
                      画面增强：{[
                        peCfg.visualSpices?.ai_anim ? '图表动画卡' : '',
                        peCfg.visualSpices?.online_broll ? '线上空镜' : '',
                        peCfg.visualSpices?.user_broll ? `自拍素材(${peCfg.brollFiles?.length || 0})` : '',
                      ].filter(Boolean).join(' + ') || '全程真人出镜'}
                    </span>
                  </>
                ) : (
                  <>
                    {ct?.format !== 'pure_anim' && (ct?.avatarName || directorActiveAvatar?.name) && (
                      <span className={css.summaryChip}>
                        数字人：{ct?.avatarName || directorActiveAvatar?.name}{ct?.modelTier ? ` · ${ct.modelTier}` : ''}
                      </span>
                    )}
                    {(ct?.voiceName || directorActiveVoice?.name) && (
                      <span className={css.summaryChip}>
                        音色：{ct?.voiceName || directorActiveVoice?.name}{ct?.voiceSpeed ? ` · ${ct.voiceSpeed.toFixed(1)}x` : ''}
                      </span>
                    )}
                  </>
                )}
              </div>

              {/* 任务里保存的完整提示词与配置明细（派单前默认展开，派单后可折叠查看） */}
              {(!isLaunched || chatTaskSpecOpen) && activePromptText && (
                <div
                  style={{
                    marginTop: 8,
                    borderRadius: 12,
                    border: '1px solid var(--qb-line, #e4e4e7)',
                    background: 'var(--qb-surface, rgba(15,23,42,0.03))',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      padding: '8px 12px',
                      borderBottom: '1px solid var(--qb-line, #e4e4e7)',
                      flexWrap: 'wrap',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      {mode === 'chat' ? (
                        <>
                          <button
                            type="button"
                            className={chatTaskPromptTab === 'internal' ? css.btnPrimary : css.btnGhost}
                            style={{ padding: '4px 10px', fontSize: 12, minHeight: 28 }}
                            onClick={() => setChatTaskPromptTab('internal')}
                          >
                            任务完整明细（内置 AI 自动读取）
                          </button>
                          <button
                            type="button"
                            className={chatTaskPromptTab === 'external' ? css.btnPrimary : css.btnGhost}
                            style={{ padding: '4px 10px', fontSize: 12, minHeight: 28 }}
                            onClick={() => setChatTaskPromptTab('external')}
                          >
                            外部 AI 指令（带 MCP）
                          </button>
                        </>
                      ) : (
                        <span style={{ fontSize: 12.5, fontWeight: 600 }}>任务完整提示词与明细</span>
                      )}
                    </div>
                    <button
                      type="button"
                      className={css.btnGhost}
                      style={{ padding: '4px 10px', fontSize: 12, minHeight: 28 }}
                      onClick={() => {
                        void copyText(
                          activePromptText,
                          chatTaskPromptTab === 'external' ? '外部 AI 指令（含 MCP）' : '任务完整提示词',
                        )
                      }}
                    >
                      复制指令
                    </button>
                  </div>
                  <div
                    style={{
                      padding: '12px 14px',
                      fontSize: 12.5,
                      lineHeight: 1.65,
                      whiteSpace: 'pre-wrap',
                      maxHeight: isLaunched ? 280 : 340,
                      overflowY: 'auto',
                    }}
                  >
                    {activePromptText}
                  </div>
                </div>
              )}

              {/* AI 已汇报的素材资产面板（数字人 / 配音 / 画面与动画卡 / 空镜 / 字幕 / 成片） */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <span className={css.chatBindLabel}>AI 已汇报素材（{artifacts.length} 项）</span>
                  <span style={{ fontSize: 11.5, opacity: 0.6 }}>数字人 · 配音 · 画面/动画卡 · 空镜 · 成片</span>
                </div>
                {artifacts.length === 0 ? (
                  <div
                    style={{
                      fontSize: 12.5,
                      opacity: 0.7,
                      padding: '14px 16px',
                      borderRadius: 11,
                      border: '1px dashed var(--qb-line-strong, #d4d4d8)',
                      background: 'var(--qb-surface, rgba(0,0,0,0.015))',
                    }}
                  >
                    {isLaunched
                      ? 'AI 产出配音音频、数字人画面、动画卡、空镜或成片后，会自动汇报并直接在这里预览。'
                      : '派单给 AI 开始制作后，AI 产出的配音音频、数字人画面、动画卡、空镜或最终成片都会实时汇报并展示在这里。'}
                  </div>
                ) : (
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
                      gap: 12,
                    }}
                  >
                    {[...artifacts].reverse().map(art => {
                      const meta = artifactKindMeta[art.kind] || artifactKindMeta.other
                      const mediaSrc = art.url
                        ? art.url
                        : (art.path && run?.id
                            ? `/digital-human-studio/quick-build/chat-task/artifact-file?runId=${encodeURIComponent(run.id)}&artifactId=${encodeURIComponent(art.id)}&t=${art.at}`
                            : '')
                      const ext = String(art.path || art.url || '').toLowerCase()
                      const isVideo = /\.(mp4|mov|webm|m4v)(\?|$)/.test(ext) || art.kind === 'video' || art.kind === 'avatar'
                      const isAudio = /\.(mp3|wav|m4a|aac|ogg)(\?|$)/.test(ext) || art.kind === 'voice'
                      const isImage = /\.(jpg|jpeg|png|webp|gif)(\?|$)/.test(ext)
                      const t = new Date(art.at)
                      const timeStr = `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`
                      return (
                        <div
                          key={art.id}
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 8,
                            padding: '12px',
                            borderRadius: 12,
                            border: '1px solid var(--qb-line, #e4e4e7)',
                            background: 'var(--qb-card, #ffffff)',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                            <span style={{ fontSize: 12, fontWeight: 700 }}>
                              {meta.icon} {meta.name}
                            </span>
                            <span style={{ fontSize: 11, opacity: 0.55 }}>{timeStr}</span>
                          </div>
                          <div style={{ fontSize: 13, fontWeight: 600, wordBreak: 'break-all' }}>{art.label}</div>
                          {mediaSrc && isAudio && (
                            <audio controls src={mediaSrc} style={{ width: '100%', height: 34 }} />
                          )}
                          {mediaSrc && isImage && (
                            <img
                              src={mediaSrc}
                              alt={art.label}
                              style={{ width: '100%', maxHeight: 180, objectFit: 'cover', borderRadius: 8 }}
                            />
                          )}
                          {mediaSrc && isVideo && !isAudio && !isImage && (
                            <video
                              controls
                              src={mediaSrc}
                              style={{ width: '100%', maxHeight: 200, borderRadius: 8, background: '#09090b' }}
                            />
                          )}
                          {art.note && <div style={{ fontSize: 12, opacity: 0.72 }}>{art.note}</div>}
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>

              {videoUrl && (
                <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>已生成最终成片预览（{latestVer?.label || latestVer?.version}）</div>
                  <video
                    controls
                    src={videoUrl}
                    style={{ width: '100%', maxHeight: 420, borderRadius: 12, background: '#09090b' }}
                  />
                  {onOpenWorks && selectedCompany?.id && (
                    <div>
                      <button type="button" className={css.btnGhost} onClick={() => onOpenWorks(selectedCompany.id)}>
                        前往成片库查看 →
                      </button>
                    </div>
                  )}
                </div>
              )}

              {(isLaunched || logs.length > 0) && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 6 }}>
                  <span className={css.chatBindLabel}>AI 执行记录（{logs.length} 条）</span>
                  {logs.length === 0 ? (
                    <div style={{ fontSize: 13, opacity: 0.65, padding: '12px 0' }}>
                      已发往主 AI 对话窗口，等待主 AI 汇报首个执行节点…
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {[...logs].reverse().map((lg, idx) => {
                        const t = new Date(lg.at)
                        const timeStr = `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}:${String(t.getSeconds()).padStart(2, '0')}`
                        return (
                          <div
                            key={`${lg.at}-${idx}`}
                            style={{
                              display: 'flex',
                              alignItems: 'flex-start',
                              justifyContent: 'space-between',
                              gap: 12,
                              padding: '10px 12px',
                              borderRadius: 10,
                              border: '1px solid var(--qb-line, #e4e4e7)',
                              background: 'var(--qb-surface-2, rgba(0,0,0,0.02))',
                            }}
                          >
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                              <span style={{ fontSize: 13, fontWeight: 600 }}>{lg.stage}</span>
                              {lg.detail && <span style={{ fontSize: 12.5, opacity: 0.75 }}>{lg.detail}</span>}
                            </div>
                            <span style={{ fontSize: 11.5, opacity: 0.55, whiteSpace: 'nowrap' }}>{timeStr}</span>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className={css.actionBar}>
              <button
                type="button"
                className={css.btnGhost}
                onClick={() => {
                  setDraftRunId('')
                  setRun(null)
                  setChatLaunchedNotice(false)
                  setWizardStep(1)
                }}
              >
                + 新建视频任务
              </button>
              <div className={css.footRight}>
                <button
                  type="button"
                  className={css.btnGhost}
                  onClick={() => setWizardStep(mode === 'post_edit' ? 5 : 6)}
                >
                  返回修改配置
                </button>
                {!isLaunched ? (
                  <>
                    {mode === 'chat' && (
                      <button
                        type="button"
                        className={css.btnGhost}
                        onClick={() => { void copyText(externalPromptText, '外部 AI 指令（含 MCP 文档）') }}
                      >
                        复制给外部 AI（豆包 / WorkBuddy）
                      </button>
                    )}
                    <button
                      type="button"
                      className={css.chatLaunchPrimaryBtn}
                      onClick={() => { void handleLaunchMainAiChat() }}
                    >
                      ✦ 发给小葱 AI 开始制作 →
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className={css.chatLaunchPrimaryBtn}
                    onClick={() => {
                      if (onAskAi && selectedCompany) {
                        const curRunId = run?.id || draftRunId || ''
                        onAskAi(
                          `请继续推进当前视频任务（任务 ID：${curRunId}，当前阶段：${stageText}），通过 dh_toolbox(action="get_task", input={ runId: "${curRunId}" }) 核对配置，并通过 dh_toolbox(action="report_task", input={ runId: "${curRunId}", stage, detail, progress, status, artifacts, outputVideoPath }) 把最新进度、素材和最终成片同步回写到该任务。`,
                          selectedCompany.id,
                        )
                      }
                    }}
                  >
                    回到主 AI 对话继续沟通 →
                  </button>
                )}
              </div>
            </div>
          </>
        )
      })()}

      {/* Step 3 / Pipeline 实时母版效果预览弹窗 */}
      {((tplPreviewOpen && run) || step3PreviewTplId) && (() => {
        const isStep3 = Boolean(step3PreviewTplId)
        const curTplId = isStep3
          ? step3PreviewTplId
          : (directorOverride?.templateId || run?.directorPlan?.templateId || run?.routeResult?.templateId || 'T1')
        const curPresetId = isStep3
          ? step3PresetId
          : (directorOverride?.presetId ?? run?.directorPlan?.publicAssets?.presetId ?? '')
        const curFontId = isStep3
          ? step3FontId
          : (directorOverride?.fontId ?? run?.directorPlan?.publicAssets?.fontId ?? '')
        const curTplName = catalog?.templates?.find(t => t.id === curTplId)?.name || run?.directorPlan?.templateName || curTplId
        const params = new URLSearchParams()
        params.set('templateId', curTplId)
        if (curPresetId) params.set('presetId', curPresetId)
        if (curFontId) params.set('fontId', curFontId)
        const titleTxt = isStep3 ? topicInput.trim() : (run?.topicResult?.title || run?.topicInput || '')
        if (titleTxt) params.set('title', titleTxt)
        const cName = isStep3 ? (selectedCompany?.name || '') : (run?.companyName || '')
        if (cName) params.set('companyName', cName)
        const previewSrc = `/digital-human-studio/quick-build/template-preview?${params.toString()}`
        const closeModal = () => { setTplPreviewOpen(false); setStep3PreviewTplId('') }
        return (
          <div className={css.tplModalBackdrop} onClick={closeModal}>
            <div className={css.tplModalCard} onClick={e => e.stopPropagation()}>
              <div className={css.tplModalHead}>
                <span className={css.tplModalTitle}>{curTplName}</span>
                <button type="button" className={css.btnGhostSm} onClick={closeModal}>
                  关闭
                </button>
              </div>
              <div className={css.tplModalPhone}>
                <iframe
                  key={previewSrc}
                  className={css.tplModalIframe}
                  src={previewSrc}
                  title="模板实时效果预览"
                />
              </div>
              <div className={css.fieldHint}>已自动套用你当前选择的色卡与字体，实际成片将按脚本时长动态渲染。</div>
            </div>
          </div>
        )
      })()}

      {/* 341 套代码动效实时预览弹窗 */}
      {previewCodeAnim && previewCodeAnim.previewUrl && (
        <div className={css.tplModalBackdrop} onClick={() => setPreviewCodeAnim(null)}>
          <div className={css.animModalCard} onClick={e => e.stopPropagation()}>
            <div className={css.tplModalHead}>
              <span className={css.tplModalTitle}>{previewCodeAnim.id} · {previewCodeAnim.name}</span>
              <div className={css.footRight}>
                <button
                  type="button"
                  className={css.btnPrimary}
                  style={{ padding: '5px 12px', fontSize: 12 }}
                  onClick={() => {
                    setSelectedCodeAnim(previewCodeAnim)
                    setPreviewCodeAnim(null)
                  }}
                >
                  选用这套动效
                </button>
                <button type="button" className={css.btnGhostSm} onClick={() => setPreviewCodeAnim(null)}>
                  关闭
                </button>
              </div>
            </div>
            <iframe
              key={previewCodeAnim.previewUrl}
              src={previewCodeAnim.previewUrl}
              title={previewCodeAnim.name}
              className={css.animModalFrame}
            />
            {previewCodeAnim.summary && <div className={css.fieldHint}>{previewCodeAnim.summary}</div>}
          </div>
        </div>
      )}

      {/* 扒同款复刻：拆解说明弹窗 */}
      {cloneModalOpen === 'report' && refAnalysis && (
        <div className={css.tplModalBackdrop} onClick={() => setCloneModalOpen('')}>
          <div className={css.reportModalCard} onClick={e => e.stopPropagation()}>
            <div className={css.tplModalHead}>
              <div className={css.cloneSummaryTop}>
                <span className={css.tplModalTitle}>爆款视频拆解说明 · {refAnalysis.fileName}</span>
                <span className={`${css.badge} ${css.badgeDone}`}>拆解完成</span>
              </div>
              <button type="button" className={css.btnGhostSm} onClick={() => setCloneModalOpen('')}>
                关闭
              </button>
            </div>

            {Array.isArray(refAnalysis.analysisSteps) && refAnalysis.analysisSteps.length > 0 && (
              <div>
                <div className={css.analysisSectionTitle}>一、系统刚刚做的分析过程</div>
                <div className={css.analysisProcessList}>
                  {refAnalysis.analysisSteps.map((st, idx) => (
                    <div key={idx} className={css.analysisProcessRow}>
                      <span className={css.analysisProcessStep}>✓ {st.step}</span>
                      <span className={css.analysisProcessVal}>{st.result}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div>
              <div className={css.analysisSectionTitle}>二、核心拆解结果</div>
              <div className={css.analysisMetricGrid}>
                <div className={css.analysisMetricBox}>
                  <span className={css.analysisMetricLabel}>视频时长与画幅</span>
                  <span className={css.analysisMetricValue}>{refAnalysis.durationSec} 秒 · {refAnalysis.width}×{refAnalysis.height}</span>
                  <span className={css.analysisMetricSub}>{Math.round(refAnalysis.fps)}fps · {refAnalysis.hasAudio ? '含原声音轨' : '无音轨'}</span>
                </div>
                <div className={css.analysisMetricBox}>
                  <span className={css.analysisMetricLabel}>切镜节奏判定</span>
                  <span className={css.analysisMetricValue}>{refAnalysis.pacingLabel}</span>
                  <span className={css.analysisMetricSub}>共检测到 {refAnalysis.cutCount} 次镜头切换</span>
                </div>
                <div className={css.analysisMetricBox}>
                  <span className={css.analysisMetricLabel}>提取主色调（{refAnalysis.isDark ? '深色高对比' : '明亮清爽'}）</span>
                  <div className={css.swatchRow}>
                    <span className={css.swatchItem}><span className={css.swatchDot} style={{ background: refAnalysis.bgHex }} />底色 {refAnalysis.bgHex}</span>
                    <span className={css.swatchItem}><span className={css.swatchDot} style={{ background: refAnalysis.surfaceHex }} />卡片 {refAnalysis.surfaceHex}</span>
                    <span className={css.swatchItem}><span className={css.swatchDot} style={{ background: refAnalysis.accentHex }} />强调 {refAnalysis.accentHex}</span>
                  </div>
                </div>
                <div className={css.analysisMetricBox}>
                  <span className={css.analysisMetricLabel}>自动匹配母版骨架</span>
                  <span className={css.analysisMetricValue}>{refAnalysis.recommendedTemplateName || '自动匹配母版'}</span>
                  <span className={css.analysisMetricSub}>进入流水线第 3 步仍可随时手动切换</span>
                </div>
              </div>
            </div>

            {refAnalysis.visualAnalysis && (
              <div>
                <div className={css.analysisSectionTitle}>三、关键帧画面与视觉识别</div>
                {refAnalysis.visualAnalysis.keyframes.length > 0 && (
                  <div className={css.keyframeGrid} style={{ marginBottom: 10 }}>
                    {refAnalysis.visualAnalysis.keyframes.map((kf, idx) => (
                      <div key={idx} className={css.keyframeCard}>
                        <img className={css.keyframeImg} src={kf.dataUrl} alt={kf.label} />
                        <div className={css.keyframeCap}>
                          <span>{kf.label}</span>
                          <span>{kf.sec}s</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                <div className={css.blueprintList}>
                  <div className={css.blueprintItem}><span className={css.blueprintKey}>画面版式：</span><span>{refAnalysis.visualAnalysis.layoutType}</span></div>
                  <div className={css.blueprintItem}><span className={css.blueprintKey}>字幕风格：</span><span>{refAnalysis.visualAnalysis.subtitleStyle}</span></div>
                  {refAnalysis.visualAnalysis.visualHighlights.length > 0 && (
                    <div className={css.blueprintItem}><span className={css.blueprintKey}>视觉亮点：</span><span>{refAnalysis.visualAnalysis.visualHighlights.join('；')}</span></div>
                  )}
                </div>
                {refAnalysis.visualAnalysis.note && (
                  <div className={css.degradedNote} style={{ marginTop: 6 }}>{refAnalysis.visualAnalysis.note}</div>
                )}
              </div>
            )}

            {refAnalysis.scriptDeconstruction && (
              <div>
                <div className={css.analysisSectionTitle}>四、口播话术与钩子骨架</div>
                {refAnalysis.scriptDeconstruction.status === 'ok' ? (
                  <div className={css.hookCard}>
                    <div className={css.cloneSummaryTop}>
                      <span className={css.badge}>钩子类型：{refAnalysis.scriptDeconstruction.hookType}</span>
                      {refAnalysis.scriptDeconstruction.toneStyle && (
                        <span className={css.badge}>表达调性：{refAnalysis.scriptDeconstruction.toneStyle}</span>
                      )}
                      {refAnalysis.transcript?.speechRateLabel && (
                        <span className={css.badge}>{refAnalysis.transcript.speechRateLabel}</span>
                      )}
                    </div>
                    {refAnalysis.scriptDeconstruction.hook3s && (
                      <div className={css.hookQuote}>前 3 秒钩子：{refAnalysis.scriptDeconstruction.hook3s}</div>
                    )}
                    {refAnalysis.scriptDeconstruction.coreAngle && (
                      <div className={css.blueprintItem}><span className={css.blueprintKey}>核心切入：</span><span>{refAnalysis.scriptDeconstruction.coreAngle}</span></div>
                    )}
                    {refAnalysis.scriptDeconstruction.structureFormula.length > 0 && (
                      <div className={css.formulaChain}>
                        {refAnalysis.scriptDeconstruction.structureFormula.map((stepTxt, i) => (
                          <span key={i} className={css.formulaChip}>
                            {i + 1}. {stepTxt}
                          </span>
                        ))}
                      </div>
                    )}
                    {refAnalysis.scriptDeconstruction.ctaStyle && (
                      <div className={css.blueprintItem}><span className={css.blueprintKey}>收口方式：</span><span>{refAnalysis.scriptDeconstruction.ctaStyle}</span></div>
                    )}
                    {refAnalysis.scriptDeconstruction.copywritingRules.length > 0 && (
                      <ul className={css.ruleList}>
                        {refAnalysis.scriptDeconstruction.copywritingRules.map((rule, i) => (
                          <li key={i}>{rule}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                ) : (
                  <div className={css.degradedNote}>
                    {refAnalysis.scriptDeconstruction.note || '未识别到口播话术，当前按画面节奏与色卡复刻'}
                  </div>
                )}
              </div>
            )}

            <div>
              <div className={css.analysisSectionTitle}>
                五、原片口播逐字稿
                {refAnalysis.transcript?.text && (
                  <span style={{ fontWeight: 400, marginLeft: 8, color: 'var(--qb-ink3)' }}>
                    {refAnalysis.transcript.charCount || refAnalysis.transcript.text.length} 字 · {refAnalysis.transcript.segmentCount} 句
                  </span>
                )}
              </div>
              {refAnalysis.transcript?.text ? (
                <div className={css.transcriptBox}>{refAnalysis.transcript.text}</div>
              ) : (
                <div className={css.degradedNote}>
                  {refAnalysis.transcriptNote || (refAnalysis.hasAudio ? '本机离线语音转写暂不可用，已自动降级保留画面、节奏与关键帧拆解' : '原视频无音轨，跳过口播转写')}
                </div>
              )}
            </div>

            {refAnalysis.cloneBlueprint && (
              <div>
                <div className={css.analysisSectionTitle}>六、接下来系统怎么帮你复刻</div>
                <div className={css.blueprintList}>
                  <div className={css.blueprintItem}><span className={css.blueprintKey}>1. 写脚本：</span><span>{refAnalysis.cloneBlueprint.scriptAction}</span></div>
                  <div className={css.blueprintItem}><span className={css.blueprintKey}>2. 套视觉：</span><span>{refAnalysis.cloneBlueprint.visualAction}</span></div>
                  <div className={css.blueprintItem}><span className={css.blueprintKey}>3. 渲成片：</span><span>{refAnalysis.cloneBlueprint.renderAction}</span></div>
                </div>
              </div>
            )}

            <div className={css.nextStepCallout}>
              接下来你只需要：{refAnalysis.cloneBlueprint?.nextAction || '关闭弹窗后在下方填写你想讲的新主题（可留空由 AI 定题），点击「开始快速构建」即可自动复刻。'}
            </div>

            <div className={css.footRight} style={{ justifyContent: 'flex-end' }}>
              <button type="button" className={css.btnPrimary} onClick={() => setCloneModalOpen('')}>
                知道了，去填主题
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 扒同款复刻：链接模式说明弹窗 */}
      {cloneModalOpen === 'url_guide' && (
        <div className={css.tplModalBackdrop} onClick={() => setCloneModalOpen('')}>
          <div className={css.reportModalCard} style={{ width: 'min(520px, 92vw)' }} onClick={e => e.stopPropagation()}>
            <div className={css.tplModalHead}>
              <span className={css.tplModalTitle}>链接模式处理过程与说明</span>
              <button type="button" className={css.btnGhostSm} onClick={() => setCloneModalOpen('')}>
                关闭
              </button>
            </div>
            <div className={css.blueprintList}>
              <div className={css.blueprintItem}><span className={css.blueprintKey}>1. 处理方式：</span><span>系统会记录你的对标链接，并结合下方主题与公司档案按高完播爆款节奏生成脚本和成片。</span></div>
              <div className={css.blueprintItem}><span className={css.blueprintKey}>2. 限制说明：</span><span>由于抖音/小红书防盗链限制，外链无法直接逐帧扫描切镜次数与取色；如需精准提取原片节奏和色卡，建议先下载视频到本地，再切换「我有本地视频文件」上传。</span></div>
              <div className={css.blueprintItem}><span className={css.blueprintKey}>3. 接下来：</span><span>粘贴链接后，在下方填写你的新主题（可留空），点击「开始快速构建」即可进入 6 步流水线。</span></div>
            </div>
            <div className={css.footRight} style={{ justifyContent: 'flex-end' }}>
              <button type="button" className={css.btnPrimary} onClick={() => setCloneModalOpen('')}>
                知道了
              </button>
            </div>
          </div>
        </div>
      )}

      {detailTopicCand && (
        <div className={css.tplModalBackdrop} onClick={() => setDetailTopicCand(null)}>
          <div className={css.reportModalCard} style={{ width: 'min(560px, 92vw)' }} onClick={e => e.stopPropagation()}>
            <div className={css.tplModalHead}>
              <span className={css.tplModalTitle}>选题参考与写作依据</span>
              <button type="button" className={css.btnGhostSm} onClick={() => setDetailTopicCand(null)}>
                关闭
              </button>
            </div>
            <div className={css.blueprintList}>
              <div className={css.blueprintItem}>
                <span className={css.blueprintKey}>主题标题：</span>
                <span>
                  <strong>{detailTopicCand.title}</strong>
                  {detailTopicCand.recommended ? '（AI 首推）' : ''}
                  {detailTopicCand.searchKeyword ? `  #${detailTopicCand.searchKeyword}` : ''}
                </span>
              </div>
              <div className={css.blueprintItem}>
                <span className={css.blueprintKey}>参考了什么：</span>
                <span>{detailTopicCand.viralRef || '基于第 3 步已选热词与公司业务定位'}</span>
              </div>
              <div className={css.blueprintItem}>
                <span className={css.blueprintKey}>为什么这样写：</span>
                <span>{detailTopicCand.hotSource}</span>
              </div>
              <div className={css.blueprintItem}>
                <span className={css.blueprintKey}>切入角度：</span>
                <span>{detailTopicCand.angle}</span>
              </div>
              <div className={css.blueprintItem}>
                <span className={css.blueprintKey}>前 3 秒开场：</span>
                <span>{detailTopicCand.hook}</span>
              </div>
              {detailTopicCand.keyPoints?.length ? (
                <div className={css.blueprintItem}>
                  <span className={css.blueprintKey}>内容要点：</span>
                  <span>{detailTopicCand.keyPoints.map((kp, i) => `${i + 1}. ${kp}`).join('；')}</span>
                </div>
              ) : null}
            </div>
            <div className={css.footRight} style={{ justifyContent: 'flex-end' }}>
              <button type="button" className={css.btnGhost} onClick={() => setDetailTopicCand(null)}>
                关闭
              </button>
              <button
                type="button"
                className={css.btnPrimary}
                onClick={() => {
                  setPickedTopicId(detailTopicCand.id)
                  setCustomFinalTitle('')
                  setDetailTopicCand(null)
                }}
              >
                选中这个主题
              </button>
            </div>
          </div>
        </div>
      )}

      {refreshModalOpen && (
        <div className={css.tplModalBackdrop} onClick={() => setRefreshModalOpen(false)}>
          <div className={css.reportModalCard} style={{ width: 'min(520px, 92vw)' }} onClick={e => e.stopPropagation()}>
            <div className={css.tplModalHead}>
              <span className={css.tplModalTitle}>换一批主题</span>
              <button type="button" className={css.btnGhostSm} onClick={() => setRefreshModalOpen(false)}>
                关闭
              </button>
            </div>
            <div className={css.field}>
              <label className={css.fieldLabel}>填写更换意见（选填，留空将自动避开当前主题重新生成 10 个新主题）</label>
              <textarea
                className={css.textarea}
                rows={3}
                placeholder="例如：更偏向算账对比 / 针对餐饮或美业实体店老板 / 突出源码交付不收年费 / 语气更犀利直接"
                value={topicRefineHint}
                onChange={e => setTopicRefineHint(e.target.value)}
                autoFocus
              />
            </div>
            <div className={css.footRight} style={{ justifyContent: 'flex-end' }}>
              <button type="button" className={css.btnGhost} onClick={() => setRefreshModalOpen(false)}>
                取消
              </button>
              <button
                type="button"
                className={css.btnPrimary}
                disabled={researchLoading}
                onClick={() => {
                  const prevTitles = (researchData?.candidates || []).map(c => c.title)
                  setRefreshModalOpen(false)
                  void runTopicResearch(selectedHotKeywords, 'topics', {
                    refineHint: topicRefineHint.trim(),
                    excludeTitles: prevTitles,
                  })
                }}
              >
                确认换一批
              </button>
            </div>
          </div>
        </div>
      )}

      {transcriptModalVideo && (() => {
        const vKey = transcriptModalVideo.awemeId || transcriptModalVideo.url || transcriptModalVideo.title
        const cachedCopy = transcriptCache[vKey]
        const likesLabel = typeof transcriptModalVideo.diggCount === 'number' && transcriptModalVideo.diggCount > 0
          ? (transcriptModalVideo.diggCount >= 10000 ? `${(transcriptModalVideo.diggCount / 10000).toFixed(2).replace(/\.?0+$/, '')}w 赞` : `${transcriptModalVideo.diggCount} 赞`)
          : (transcriptModalVideo.metric || '')
        const metaLine = [
          transcriptModalVideo.author ? `@${transcriptModalVideo.author}` : '',
          transcriptModalVideo.publishDate || '',
          likesLabel,
        ].filter(Boolean).join(' · ')
        const trPct = Math.min(100, Math.max(5, transcriptProgress?.percent ?? 10))
        const modalVideoUrl = cachedCopy?.videoUrl || transcriptProgress?.videoUrl || ''
        return (
          <div className={css.tplModalBackdrop} onClick={() => setTranscriptModalVideo(null)}>
            <div
              className={css.reportModalCard}
              style={{ width: modalVideoUrl ? 'min(920px, 94vw)' : 'min(600px, 92vw)', transition: 'width 0.2s ease' }}
              onClick={e => e.stopPropagation()}
            >
              <input
                ref={transcriptFileInputRef}
                type="file"
                accept=".mp4,.mov,.webm,.mkv,.m4v,.mp3,.wav,.m4a,.aac,.ogg,.flac,video/*,audio/*"
                style={{ display: 'none' }}
                onChange={e => {
                  const f = e.target.files?.[0]
                  e.target.value = ''
                  if (f) void handleUploadTranscriptFile(f)
                }}
              />
              <div className={css.tplModalHead}>
                <span className={css.tplModalTitle}>爆款视频原文案</span>
                <button type="button" className={css.btnGhostSm} onClick={() => setTranscriptModalVideo(null)}>
                  关闭
                </button>
              </div>
              <div style={{ display: 'flex', gap: 18, alignItems: 'stretch', flexWrap: 'wrap' }}>
                {modalVideoUrl && (
                  <div
                    style={{
                      width: 260,
                      flexShrink: 0,
                      background: '#0b0d12',
                      borderRadius: 12,
                      overflow: 'hidden',
                      border: '1px solid var(--qb-line)',
                      display: 'flex',
                      flexDirection: 'column',
                    }}
                  >
                    <video
                      key={modalVideoUrl}
                      src={modalVideoUrl}
                      controls
                      playsInline
                      preload="metadata"
                      style={{
                        width: '100%',
                        flex: 1,
                        minHeight: 360,
                        maxHeight: 480,
                        objectFit: 'contain',
                        background: '#000',
                        display: 'block',
                      }}
                    />
                    <div
                      style={{
                        padding: '7px 10px',
                        fontSize: 11.5,
                        color: 'rgba(255,255,255,0.72)',
                        background: 'rgba(15,17,22,0.92)',
                        borderTop: '1px solid rgba(255,255,255,0.08)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                      }}
                    >
                      <span>原视频已下载</span>
                      <span>点击播放</span>
                    </div>
                  </div>
                )}
                <div style={{ flex: 1, minWidth: 280, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--qb-ink)', lineHeight: 1.5 }}>
                  {transcriptModalVideo.title}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, fontSize: 12, color: 'var(--qb-ink3)' }}>
                  <span>{metaLine || '抖音热门视频'}</span>
                  {transcriptModalVideo.url && (
                    <a href={transcriptModalVideo.url} target="_blank" rel="noreferrer" style={{ color: 'var(--qb-ink2)', textDecoration: 'underline' }}>
                      打开原视频 ↗
                    </a>
                  )}
                </div>
              </div>

              {transcriptLoading ? (
                <div className={css.stageProgressBox}>
                  <div className={css.stageProgressHead}>
                    <span className={css.stageProgressTitle}>
                      {transcriptProgress?.stage || '正在下载视频音频并本地离线提取口播原文案…'}
                    </span>
                    <span className={css.stageProgressPct}>{trPct}%</span>
                  </div>
                  <div className={css.progressTrack}>
                    <div className={css.progressFill} style={{ width: `${trPct}%` }} />
                  </div>
                  {transcriptProgress?.detail && (
                    <div className={css.stageProgressDetail}>{transcriptProgress.detail}</div>
                  )}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingTop: 4, fontSize: 12, color: 'var(--qb-ink3)' }}>
                    <span>如原链较慢，可直接用兜底方式：</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <button
                        type="button"
                        className={css.btnGhostSm}
                        onClick={() => {
                          stopTranscriptProgressPoll()
                          setTranscriptLoading(false)
                          setTranscriptProgress(null)
                          setTranscriptManualDraft(cachedCopy?.text || '')
                          setTranscriptManualMode(true)
                        }}
                      >
                        手动粘贴原文案
                      </button>
                    </div>
                  </div>
                </div>
              ) : transcriptManualMode ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ fontSize: 12, color: 'var(--qb-ink3)' }}>
                    手动粘贴或修改原文案，保存后会自动缓存，后续点「仿写」将直接沿用这篇结构
                  </div>
                  <textarea
                    className={css.textarea}
                    style={{ minHeight: 170 }}
                    placeholder="将原视频口播文案粘贴到这里…"
                    value={transcriptManualDraft}
                    onChange={e => setTranscriptManualDraft(e.target.value)}
                  />
                  <div className={css.footRight} style={{ justifyContent: 'flex-end' }}>
                    <button
                      type="button"
                      className={css.btnGhostSm}
                      onClick={() => setTranscriptManualMode(false)}
                    >
                      取消
                    </button>
                    <button
                      type="button"
                      className={css.btnPrimary}
                      disabled={transcriptSavingManual || !transcriptManualDraft.trim()}
                      onClick={() => { void handleSaveManualTranscript() }}
                    >
                      {transcriptSavingManual ? '保存中…' : '保存为原文案'}
                    </button>
                  </div>
                </div>
              ) : transcriptError ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div className={css.hotBoardTranscriptBox} style={{ color: 'var(--qb-danger)' }}>
                    {transcriptError}
                  </div>
                  <div
                    style={{
                      background: 'var(--qb-surface)',
                      border: '1px solid var(--qb-line)',
                      borderRadius: 10,
                      padding: '12px 14px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                    }}
                  >
                    <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--qb-ink)' }}>
                      可用兜底方案（任选其一，保存后仿写自动沿用）：
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      <button
                        type="button"
                        className={css.btnGhostSm}
                        onClick={() => { void extractTranscriptFor(transcriptModalVideo, { force: true }) }}
                      >
                        ↻ 重新提取
                      </button>
                      <button
                        type="button"
                        className={css.btnGhostSm}
                        onClick={() => transcriptFileInputRef.current?.click()}
                      >
                        上传本地视频 / 音频转写
                      </button>
                      <button
                        type="button"
                        className={css.btnGhostSm}
                        onClick={() => {
                          setTranscriptManualDraft(cachedCopy?.text || '')
                          setTranscriptManualMode(true)
                        }}
                      >
                        手动粘贴原文案
                      </button>
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--qb-ink3)' }}>
                      也可直接关闭弹窗，点「仿写 / 原创」按标题结构直接生成文案，不受原文提取失败影响。
                    </div>
                  </div>
                </div>
              ) : cachedCopy?.text ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12, color: 'var(--qb-ink3)', gap: 8, flexWrap: 'wrap' }}>
                    <span>
                      约 {cachedCopy.charCount} 字{cachedCopy.durationSec ? ` · 时长约 ${Math.round(cachedCopy.durationSec)} 秒` : ''}
                    </span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      {!modalVideoUrl && (transcriptModalVideo.awemeId || transcriptModalVideo.url || transcriptModalVideo.playUrl) && (
                        <button
                          type="button"
                          className={css.btnGhostSm}
                          onClick={() => { void extractTranscriptFor(transcriptModalVideo, { force: true }) }}
                        >
                          下载原视频
                        </button>
                      )}
                      <button
                        type="button"
                        className={css.btnGhostSm}
                        onClick={() => transcriptFileInputRef.current?.click()}
                      >
                        上传视频重提
                      </button>
                      <button
                        type="button"
                        className={css.btnGhostSm}
                        onClick={() => {
                          setTranscriptManualDraft(cachedCopy.text)
                          setTranscriptManualMode(true)
                        }}
                      >
                        编辑 / 粘贴
                      </button>
                      <button
                        type="button"
                        className={css.btnGhostSm}
                        onClick={() => {
                          void navigator.clipboard?.writeText(cachedCopy.text).then(() => {
                            setTranscriptCopied(true)
                            setTimeout(() => setTranscriptCopied(false), 1800)
                          })
                        }}
                      >
                        {transcriptCopied ? '已复制 ✓' : '复制原文案'}
                      </button>
                    </div>
                  </div>
                  <div className={css.hotBoardTranscriptBox}>{cachedCopy.text}</div>
                </div>
              ) : null}

              {!transcriptManualMode && (() => {
                const modalRank = Math.max(1, (researchData?.viralVideos || []).findIndex(v => (v.awemeId || v.url || v.title) === vKey) + 1)
                return (
                  <div className={css.footRight} style={{ justifyContent: 'flex-end', alignItems: 'stretch', gap: 10 }}>
                    <button
                      type="button"
                      className={css.hotDetailImitateBtn}
                      style={{ padding: '8px 18px', minWidth: 112 }}
                      disabled={Boolean(copyGenProgress)}
                      onClick={() => {
                        const target = transcriptModalVideo
                        setTranscriptModalVideo(null)
                        void runCopyGeneration(target, modalRank, 'imitate')
                      }}
                    >
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', lineHeight: 1.25 }}>
                        <span style={{ fontSize: 13.5, fontWeight: 700 }}>仿写</span>
                        <span style={{ fontSize: 10.5, color: 'var(--qb-ink3)' }}>沿用原文结构</span>
                      </div>
                    </button>
                    <button
                      type="button"
                      className={css.hotDetailOriginalBtn}
                      style={{ padding: '8px 18px', minWidth: 138 }}
                      disabled={Boolean(copyGenProgress)}
                      onClick={() => {
                        const target = transcriptModalVideo
                        setTranscriptModalVideo(null)
                        setOriginalModalVideo({ ...target, _rank: modalRank })
                        setShowCustomPersonaInput(false)
                      }}
                    >
                      <span style={{ color: '#f97316', fontSize: 12 }}>✦</span>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', lineHeight: 1.25 }}>
                        <span style={{ fontSize: 13.5, fontWeight: 700 }}>原创</span>
                        <span style={{ fontSize: 10.5, opacity: 0.72 }}>选写法 · 选口吻</span>
                      </div>
                      <span style={{ color: '#f97316', fontSize: 13 }}>→</span>
                    </button>
                    <button
                      type="button"
                      className={css.btnGhost}
                      style={{ padding: '8px 16px' }}
                      onClick={() => setTranscriptModalVideo(null)}
                    >
                      关闭
                    </button>
                  </div>
                )
              })()}
                </div>
              </div>
            </div>
          </div>
        )
      })()}

      {/* 图 4：原创选写法弹窗 */}
      {originalModalVideo && (() => {
        const activeStyle = ORIGINAL_STYLES.find(s => s.key === originalStyleKey) || ORIGINAL_STYLES[4]
        const defaultPersonaLabel = researchData?.companySummary?.business
          ? `${selectedCompany?.name || '本账号'} · ${researchData.companySummary.business.slice(0, 18)}`
          : `${selectedCompany?.name || '本账号'}实战派口吻`
        const personaOptions = [defaultPersonaLabel, '一线老板大白话（直接讲避坑）', '行业老手揭秘口吻（客观拆价差）']
        return (
          <div className={css.tplModalBackdrop} onClick={() => setOriginalModalVideo(null)}>
            <div className={css.copyStyleModal} onClick={e => e.stopPropagation()}>
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12, color: 'var(--qb-ink3)' }}>
                    <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#f97316' }} />
                    <strong style={{ color: 'var(--qb-ink)' }}>选个写法</strong>
                    <span style={{ letterSpacing: '0.1em' }}>ORIGINAL</span>
                  </div>
                  <h2 style={{ margin: 0, fontSize: 22, fontWeight: 800, color: 'var(--qb-ink)' }}>挑一种写法，我按你的人设来写</h2>
                  <div style={{ fontSize: 12.5, color: 'var(--qb-ink3)' }}>原选题 · {originalModalVideo.title}</div>
                </div>
                <button type="button" className={css.btnGhostSm} onClick={() => setOriginalModalVideo(null)}>✕</button>
              </div>

              <div className={css.copyStyleGrid}>
                {ORIGINAL_STYLES.map(st => {
                  const isAct = st.key === originalStyleKey
                  return (
                    <button
                      key={st.key}
                      type="button"
                      className={isAct ? `${css.copyStyleCard} ${css.copyStyleCardActive}` : css.copyStyleCard}
                      onClick={() => setOriginalStyleKey(st.key)}
                    >
                      <span className={css.copyStyleNum}>{st.num}</span>
                      {isAct && <span className={css.copyStyleCheck}>✓</span>}
                      <span style={{ fontSize: 14.5, fontWeight: 700, marginTop: 4 }}>{st.label}</span>
                      <span style={{ fontSize: 11.5, lineHeight: 1.5, opacity: isAct ? 0.85 : 0.72 }}>{st.desc}</span>
                    </button>
                  )
                })}
              </div>

              <div className={css.copyStyleExample}>
                <span style={{ fontSize: 11, letterSpacing: '0.14em', color: 'var(--qb-ink3)', flexShrink: 0 }}>EXAMPLE</span>
                <span>{activeStyle.example}</span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 6, borderTop: '1px solid var(--qb-line)' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--qb-ink2)' }}>用谁的口吻</span>
                  <button
                    type="button"
                    className={css.btnGhostSm}
                    onClick={() => setShowCustomPersonaInput(v => !v)}
                  >
                    {showCustomPersonaInput ? '收起自定义' : '+ 新建人设'}
                  </button>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {personaOptions.map((pOpt, idx) => {
                    const active = (originalPersona || defaultPersonaLabel) === pOpt
                    return (
                      <button
                        key={`po-${idx}`}
                        type="button"
                        className={active ? `${css.copyPersonaChip} ${css.copyPersonaChipActive}` : css.copyPersonaChip}
                        onClick={() => setOriginalPersona(pOpt)}
                      >
                        {pOpt}
                      </button>
                    )
                  })}
                </div>
                {showCustomPersonaInput && (
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input
                      type="text"
                      className={css.input}
                      value={customPersonaInput}
                      onChange={e => setCustomPersonaInput(e.target.value)}
                      placeholder="例如：十年软件开发老兵，接地气、爱算账、不画大饼"
                    />
                    <button
                      type="button"
                      className={css.btnGhostSm}
                      onClick={() => {
                        if (customPersonaInput.trim()) {
                          setOriginalPersona(customPersonaInput.trim())
                          setShowCustomPersonaInput(false)
                        }
                      }}
                    >
                      应用
                    </button>
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingTop: 8 }}>
                <span style={{ fontSize: 12.5, color: 'var(--qb-ink3)' }}>
                  已选 <strong style={{ color: 'var(--qb-ink)' }}>{activeStyle.label}</strong> · {originalPersona || '默认口吻'}
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <button type="button" className={css.btnGhost} onClick={() => setOriginalModalVideo(null)}>取消</button>
                  <button
                    type="button"
                    className={css.btnPrimary}
                    onClick={() => void runCopyGeneration(originalModalVideo, originalModalVideo._rank || 1, 'original', { styleKey: originalStyleKey, persona: originalPersona || defaultPersonaLabel })}
                  >
                    开始生成 →
                  </button>
                </div>
              </div>
            </div>
          </div>
        )
      })()}

      {voiceRecordOpen && (
        <div className={css.tplModalBackdrop} onClick={() => { if (voiceRecordStatus !== 'recording') closeVoiceRecordModal() }}>
          <div className={css.voiceRecModal} onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12, color: 'var(--qb-ink3)' }}>
                  <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#f97316' }} />
                  <strong style={{ color: 'var(--qb-ink)' }}>现场录音克隆音色</strong>
                  <span style={{ letterSpacing: '0.08em' }}>VOICE RECORD</span>
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--qb-ink3)' }}>
                  请在安静环境下按下方文字自然朗读 6~15 秒，录完可直接试听并保存为参考音色
                </div>
              </div>
              <button type="button" className={css.btnGhostSm} onClick={() => closeVoiceRecordModal()}>✕</button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <label style={{ fontSize: 12, color: 'var(--qb-ink3)' }}>音色名称</label>
              <input
                type="text"
                className={css.voiceRecNameInput}
                value={voiceRecordName}
                onChange={e => setVoiceRecordName(e.target.value)}
                placeholder="例如：老板本音 / 干货口播声"
              />
            </div>

            <div className={css.voiceRecPromptCard}>
              <div className={css.voiceRecPromptHeader}>
                <span>朗读参考文字 · {VOICE_RECORD_SCRIPTS[voiceRecordScriptIdx]?.label || '自定义'}</span>
                <button
                  type="button"
                  className={css.btnGhostSm}
                  disabled={voiceRecordStatus === 'recording'}
                  onClick={() => {
                    const nextIdx = (voiceRecordScriptIdx + 1) % VOICE_RECORD_SCRIPTS.length
                    setVoiceRecordScriptIdx(nextIdx)
                    setVoiceRecordScriptText(VOICE_RECORD_SCRIPTS[nextIdx].text)
                  }}
                >
                  ↻ 换一段
                </button>
              </div>
              <textarea
                className={css.voiceRecPromptText}
                value={voiceRecordScriptText}
                onChange={e => setVoiceRecordScriptText(e.target.value)}
                placeholder="可自定义想朗读的文字..."
              />
            </div>

            <div className={css.voiceRecStage}>
              <button
                type="button"
                className={`${css.voiceRecMicBtn} ${voiceRecordStatus === 'recording' ? css.voiceRecMicBtnActive : ''}`}
                title={voiceRecordStatus === 'recording' ? '点击停止录音' : '点击开始录音'}
                onClick={() => {
                  if (voiceRecordStatus === 'recording') {
                    stopVoiceRecording()
                  } else {
                    void startVoiceRecording()
                  }
                }}
              >
                {voiceRecordStatus === 'recording' ? (
                  <span style={{ width: 22, height: 22, borderRadius: 5, background: '#fff', display: 'inline-block' }} />
                ) : (
                  <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                    <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                    <line x1="12" x2="12" y1="19" y2="22" />
                  </svg>
                )}
              </button>

              <div className={css.voiceRecTimer}>
                {String(Math.floor(voiceRecordSeconds / 60)).padStart(2, '0')}:{String(voiceRecordSeconds % 60).padStart(2, '0')}
              </div>

              {voiceRecordStatus === 'recording' && (
                <div className={css.voiceRecBars}>
                  {voiceRecordLevels.map((h, i) => (
                    <span key={i} className={css.voiceRecBar} style={{ height: `${h}px` }} />
                  ))}
                </div>
              )}

              <div style={{ fontSize: 12.5, color: 'var(--qb-ink3)', textAlign: 'center' }}>
                {voiceRecordStatus === 'recording'
                  ? '正在录音，请对着麦克风朗读上方文字，读完后点击红色方块停止'
                  : voiceRecordStatus === 'recorded'
                    ? '录音完成，可先试听效果，满意后点击右下角保存为音色'
                    : '点击橙色话筒开始录音（自动保存为标准 WAV 干声）'}
              </div>

              {voiceRecordStatus === 'recorded' && voiceRecordPreviewUrl && (
                <audio
                  controls
                  src={voiceRecordPreviewUrl}
                  style={{ width: '100%', height: 38, marginTop: 4 }}
                />
              )}
            </div>

            {voiceRecordError && (
              <div style={{ fontSize: 12.5, color: '#ef4444' }}>{voiceRecordError}</div>
            )}

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
              <button
                type="button"
                className={css.btnGhost}
                disabled={voiceRecordStatus === 'recording' || voiceUploading}
                onClick={() => {
                  closeVoiceRecordModal()
                  voiceUploadInputRef.current?.click()
                }}
              >
                ↑ 改用上传本地音频文件
              </button>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                {voiceRecordStatus === 'recorded' && (
                  <button
                    type="button"
                    className={css.btnGhost}
                    disabled={voiceUploading}
                    onClick={() => { void startVoiceRecording() }}
                  >
                    重录
                  </button>
                )}
                <button
                  type="button"
                  className={css.btnPrimary}
                  disabled={voiceRecordStatus !== 'recorded' || !voiceRecordBlob || voiceUploading}
                  onClick={() => { void handleSaveRecordedVoice() }}
                >
                  {voiceUploading ? '正在保存音色…' : '保存为我的音色'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

    </div>
  )
}
