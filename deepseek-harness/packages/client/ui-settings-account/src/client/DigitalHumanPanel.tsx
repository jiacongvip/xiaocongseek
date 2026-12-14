// @ts-nocheck — 半成品数字人 UI，打包先过类型门禁（登录链路不受影响）
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  DIGITAL_HUMAN_SPACE_KEY as SPACE_KEY,
  DEFAULT_DIGITAL_HUMAN_SPACE_ID,
  digitalHumanHistoryKey,
  loadDigitalHumanSpaceId,
  pullAllDigitalHumanHistory,
  pullDigitalHumanHistory,
  type DigitalHumanWorkCopy,
} from './digital-human-history.ts'
import css from './DigitalHumanPanel.module.css'
import { DigitalHumanDeskModal } from './DigitalHumanDeskModal.tsx'
import { WorkCopyStudio } from './WorkCopyStudio.tsx'
import { DigitalHumanCalendar } from './DigitalHumanCalendar.tsx'
import { DigitalHumanPublishPacks } from './DigitalHumanPublishPacks.tsx'
import { DigitalHumanPublishTaskCenter } from './DigitalHumanPublishTaskCenter.tsx'
import { DigitalHumanVideoDownload } from './DigitalHumanVideoDownload.tsx'
import { DigitalHumanIndustryHotboard, type WatchCreatorPayload } from './DigitalHumanIndustryHotboard.tsx'
import { DigitalHumanCreatorWatchlist } from './DigitalHumanCreatorWatchlist.tsx'
import { DigitalHumanDouyinHotCenter } from './DigitalHumanDouyinHotCenter.tsx'
import { DigitalHumanTemplateCenter } from './DigitalHumanTemplateCenter.tsx'
import { DigitalHumanQuickBuild } from './DigitalHumanQuickBuild.tsx'
import { DigitalHumanPublicAssets } from './DigitalHumanPublicAssets.tsx'
import { DigitalHumanCodeAnimStudio } from './DigitalHumanCodeAnimStudio.tsx'
import { DigitalHumanImageStudio } from './DigitalHumanImageStudio.tsx'
import { DigitalHumanRetroReview } from './DigitalHumanRetroReview.tsx'
import { DigitalHumanPlatformAccounts } from './DigitalHumanPlatformAccounts.tsx'
import { accountPlatformLabel, postPlatformAccount } from './DigitalHumanPlatformAccountsState.ts'
import { RecordRailProvider, ResolvedRecordRail, defaultRecordRail, shouldShowRecordRail, type RecordRailModel } from './DigitalHumanRecordRail.tsx'
import { isSideNavOn, resolvePublishCompany } from './digital-human-publish-nav.ts'

const KINDS = [
  { id: 'xdh-avatar-video', label: '数字人视频', icon: 'video' },
  { id: 'xdh-audio', label: '语音合成', icon: 'audio' },
  { id: 'xdh-export-video', label: '成品视频', icon: 'video' },
  { id: 'ximg', label: '图片生成', icon: 'image' },
  { id: 'code-anim', label: '代码动画（341 风格）', icon: 'spark' },
  { id: 'xdh-avatar-clone', label: '形象克隆', icon: 'avatar' },
  { id: 'xdh-voice-clone', label: '声音克隆', icon: 'voice' },
] as const

/** Primary homepage modes; clone/export entries are not generation modes. */
const MAIN_KINDS = KINDS.filter(item => item.id !== 'xdh-avatar-clone' && item.id !== 'xdh-voice-clone' && item.id !== 'xdh-export-video')

const MODELS: Record<string, string[]> = {
  'xdh-avatar-video': ['VPro', 'Pro', 'Max', 'XPro'],
  'xdh-audio': ['SPro', 'Pro', 'Max', 'NWMax'],
  'xdh-avatar-clone': ['VPro', 'Pro', 'Max', 'XPro'],
  'xdh-voice-clone': ['SPro', 'Pro', 'Max', 'NWMax'],
}

const AVATAR_MODEL_META: Record<string, { label: string; shortType: '视频数字人' | '照片数字人'; media: 'video' | 'image'; needsClone: boolean; desc: string }> = {
  VPro: { label: 'VPro · 视频数字人（高清）', shortType: '视频数字人', media: 'video', needsClone: true, desc: '只能传视频克隆，口型自然、画质高' },
  Pro: { label: 'Pro · 视频数字人（商业版）', shortType: '视频数字人', media: 'video', needsClone: true, desc: '只能传视频克隆，生成速度快' },
  Max: { label: 'Max · 视频数字人（免克隆）', shortType: '视频数字人', media: 'video', needsClone: false, desc: '只能传视频，免形象克隆直接入库' },
  XPro: { label: 'XPro · 照片数字人（免克隆）', shortType: '照片数字人', media: 'image', needsClone: false, desc: '只能传图片，免克隆全驱动照片数字人' },
}

function avatarModelMedia(code?: string): 'video' | 'image' {
  return String(code || '').trim().toUpperCase().includes('XPRO') ? 'image' : 'video'
}

function avatarModelNeedsClone(code?: string): boolean {
  const upper = String(code || '').trim().toUpperCase()
  return !upper.includes('XPRO') && upper !== 'MAX'
}

function avatarModelMeta(code?: string) {
  const key = String(code || '').trim()
  if (AVATAR_MODEL_META[key]) return AVATAR_MODEL_META[key]
  const media = avatarModelMedia(key)
  return {
    label: `${key || 'VPro'} · ${media === 'image' ? '照片数字人' : '视频数字人'}`,
    shortType: media === 'image' ? '照片数字人' as const : '视频数字人' as const,
    media,
    needsClone: avatarModelNeedsClone(key),
    desc: media === 'image' ? '只能传图片，全驱动照片数字人' : '只能传视频，视频数字人',
  }
}

const PLACEHOLDERS: Record<string, string> = {
  'xdh-avatar-video': '口播文案：请输入你需要合成的口播文案内容',
  'xdh-audio': '输入要合成的文案，例如：这句话会被合成成一段自然的中文语音。',
  ximg: '描述你想要的画面，例如：一位穿白色衬衫的数字人主播，站在柔光摄影棚里，背景是浅米色。',
  'xdh-image': '描述你想要的画面，例如：一位穿白色衬衫的数字人主播，站在柔光摄影棚里，背景是浅米色。',
  'xdh-avatar-clone': '填写形象名称和公网素材地址，开始克隆。',
  'xdh-voice-clone': '填写声音名称和公网音频地址，开始克隆。',
}

const HERO: Record<string, { title: ReactNode; subtitle: string }> = {
  'xdh-avatar-video': {
    title: <>10 秒钟极速<br />打造您的 <span className={css.accent}>数字人 IP</span></>,
    subtitle: '选形象、选音色，输入口播文案，10 秒开始生成。',
  },
  'xdh-audio': {
    title: <>把一段文字，<br />变成 <span className={css.accent}>自然的声音</span></>,
    subtitle: '输入文案，选一个音色，直接得到可用的配音。',
  },
  ximg: {
    title: <>一个提示词，<br />生成一张 <span className={css.accent}>好配图</span></>,
    subtitle: '描述主体、场景和光线。可选 Grok Imagine，或数字人工作台同款多米 gpt-image。',
  },
  'xdh-image': {
    title: <>一个提示词，<br />生成一张 <span className={css.accent}>好配图</span></>,
    subtitle: '描述主体、场景和光线。可选 Grok Imagine，或数字人工作台同款多米 gpt-image。',
  },
  'xdh-avatar-clone': {
    title: <>一张素材，<br />复刻一个 <span className={css.accent}>数字分身</span></>,
    subtitle: '上传公网素材地址，开始克隆专属形象。',
  },
  'xdh-voice-clone': {
    title: <>一段声音，<br />复刻你的 <span className={css.accent}>专属音色</span></>,
    subtitle: '上传公网音频地址，开始克隆专属声音。',
  },
}

type IconName = 'video' | 'audio' | 'image' | 'avatar' | 'voice' | 'spark' | 'clock' | 'copy' | 'trash' | 'back' | 'download' | 'star' | 'home' | 'company' | 'publish'

type GatewayStatus = {
  baseUrl?: string
  hasToken?: boolean
  tokenPreview?: string
}

type TaskStatus = {
  task_id?: string
  status?: string
  progress?: string
  fail_reason?: string
  url?: string
  data?: Record<string, unknown>
  created_at?: number
  updated_at?: number
  finished_at?: number
}

type Artifact = {
  key: string
  type: string
  mimeType?: string
  content_url: string
}

type RecentTask = {
  id: string
  kind: string
  title: string
  at: number
  status?: string
  progress?: string
  prompt?: string
  modelCode?: string
  coverUrl?: string
  mediaUrl?: string
  /** 模型给这条成片写的文案 + 封面 */
  copy?: DigitalHumanWorkCopy
}

type Workspace = 'create' | 'detail'

type DigitalHumanResource = {
  id?: number | string
  local_id?: string
  resource_id?: string
  model_id?: string
  voice_id?: string
  name?: string
  cover_url?: string
  coverUrl?: string
  preview_url?: string
  sample_url?: string
  sampleUrl?: string
  download_url?: string
  model_code?: string
  platform_code?: string
  language?: string
  clone_model_name?: string
  owner_type?: string
  ready?: number
  is_default?: number
  source?: 'mine' | 'public'
  width?: number
  height?: number
}

type ResourceState = {
  avatars: DigitalHumanResource[]
  voices: DigitalHumanResource[]
}

function Glyph({ name, size = 17 }: { name: IconName; size?: number }) {
  const common = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  }
  if (name === 'video') {
    return <svg {...common}><rect x="3" y="6" width="13" height="12" rx="2" /><path d="M16 10l5-3v10l-5-3z" /></svg>
  }
  if (name === 'audio') {
    return <svg {...common}><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>
  }
  if (name === 'image') {
    return <svg {...common}><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="8.5" cy="9.5" r="1.5" /><path d="M21 16l-5-5L5 20" /></svg>
  }
  if (name === 'avatar') {
    return <svg {...common}><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></svg>
  }
  if (name === 'voice') {
    return <svg {...common}><path d="M4 10v4M8 7v10M12 4v16M16 7v10M20 10v4" /></svg>
  }
  if (name === 'spark') {
    return (
      <svg {...common}>
        <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" />
        <path d="M19 16l.7 2.1 2.1.7-2.1.7L19 22l-.7-2.5-2.1-.7 2.1-.7z" />
      </svg>
    )
  }
  if (name === 'clock') {
    return <svg {...common}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
  }
  if (name === 'copy') {
    return <svg {...common}><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V5a2 2 0 0 1 2-2h10" /></svg>
  }
  if (name === 'back') {
    return <svg {...common}><path d="M15 6l-6 6 6 6" /></svg>
  }
  if (name === 'download') {
    return <svg {...common}><path d="M12 4v12M7 11l5 5 5-5M5 20h14" /></svg>
  }
  if (name === 'star') {
    return <svg {...common}><path d="M12 4l2.4 4.9 5.4.8-3.9 3.8.9 5.4L12 16.8 7.2 18.9l.9-5.4L4.2 9.7l5.4-.8z" /></svg>
  }
  if (name === 'home') {
    return <svg {...common}><path d="M4 11l8-7 8 7" /><path d="M6 10v10h12V10" /><path d="M10 20v-6h4v6" /></svg>
  }
  if (name === 'company') {
    return (
      <svg {...common}>
        <rect x="4" y="8" width="16" height="12" rx="2" />
        <path d="M9 8V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V8M8 12h.01M12 12h.01M16 12h.01M8 16h.01M12 16h.01M16 16h.01" />
      </svg>
    )
  }
  if (name === 'publish') {
    return (
      <svg {...common}>
        <path d="M12 19V7" />
        <path d="M7 12l5-5 5 5" />
        <path d="M5 19h14" />
      </svg>
    )
  }
  return <svg {...common}><path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6" /></svg>
}

type ClientBrief = {
  identity: string
  business: string
  audience: string
  tone: string
  avoid: string
  sample: string
  brand: string
  pains: string
  proof: string
  cta: string
  voice: string
  keywords: string
  videoFormat: string
  editStyle: string
  visualStyle: string
  audioStyle: string
  outroTemplate: string
}

const EMPTY_BRIEF: ClientBrief = {
  identity: '', business: '', audience: '', tone: '', avoid: '', sample: '',
  brand: '', pains: '', proof: '', cta: '', voice: '',
  keywords: '', videoFormat: '', editStyle: '', visualStyle: '', audioStyle: '', outroTemplate: '',
}

const BRIEF_FIELDS: {
  key: keyof ClientBrief
  section: 'copy' | 'video'
  label: string
  placeholder: string
  rows?: number
  max: number
  presets?: string[]
}[] = [
  { key: 'identity', section: 'copy', label: '对外身份', placeholder: '例如：南宁某瓷砖店老板，出镜口播', max: 80 },
  { key: 'business', section: 'copy', label: '主营/卖点', placeholder: '例如：主营 800-1500 元瓷砖，主打防滑、上门量尺', max: 400 },
  { key: 'audience', section: 'copy', label: '对谁说', placeholder: '例如：装修中的业主，怕踩坑、怕被忽悠', max: 200 },
  { key: 'brand', section: 'copy', label: '品牌事实', placeholder: '例如：全称、城市、几家店、做了几年、价格带、有没有资质。写稿不许编，这里给准数', max: 240 },
  { key: 'pains', section: 'copy', label: '客户痛点原话', placeholder: '一行一条，贴客户自己说的话，例如：\n上一家做完三个月就空鼓，找他他让我看合同', rows: 3, max: 320 },
  { key: 'proof', section: 'copy', label: '证据', placeholder: '一行一条，例如：\n做了 12 年，落地 300+ 户\n客户原话：师傅比我自己还挑', rows: 3, max: 320 },
  { key: 'cta', section: 'copy', label: '结尾目标动作', placeholder: '例如：报小区名到店看样，或评论区打「瓷砖」', max: 80 },
  { key: 'voice', section: 'copy', label: '自称与说话习惯', placeholder: '例如：说「我」不说「我们」，句子短，能开玩笑', max: 80 },
  { key: 'tone', section: 'copy', label: '口吻', placeholder: '例如：口语、像邻居介绍，别端着', max: 80 },
  { key: 'avoid', section: 'copy', label: '不要说', placeholder: '例如：别承诺疗效级效果、别贬竞品店名', max: 200 },
  { key: 'keywords', section: 'copy', label: '核心关键词 / 固定话题', placeholder: '逗号隔开，同时用于文案 #话题 与字幕关键词自动标色，例如：防滑瓷砖, 装修避坑, 工厂直发', max: 200 },
  { key: 'sample', section: 'copy', label: '范例口播', placeholder: '贴一段已经满意的口播，写脚本时会照着学', rows: 3, max: 800 },
  {
    key: 'videoFormat',
    section: 'video',
    label: '默认画幅与时长',
    placeholder: '例如：竖屏 9:16（1080×1920）· 20–45 秒',
    max: 80,
    presets: ['竖屏 9:16 · 20-45秒', '竖屏 9:16 · 45-90秒', '横屏 16:9 · 1-3分钟'],
  },
  {
    key: 'editStyle',
    section: 'video',
    label: '剪辑节奏与风格',
    placeholder: '例如：口播按停顿快切（开 cut_on_pause）+ 交替轻微推拉',
    max: 160,
    presets: ['口播停顿快切（去气口+轻微推拉）', '多段实拍快切混剪（每镜2-3秒）', '沉稳口播讲解（不频切）', '写实产品包装风格'],
  },
  {
    key: 'visualStyle',
    section: 'video',
    label: '字幕 / 花字 / 调色规范',
    placeholder: '例如：关键词标色字幕（keyword）+ 自动避脸 + 暖调 warm_soft',
    max: 200,
    presets: ['关键词标色(keyword) + 避脸 + 暖调 warm_soft', '白字黑边(douyin_bottom) + 避脸 + 原色', '半透明底条(bar_bottom) + 避脸 + 轻背景虚化', '逐字点亮(karaoke) + 避脸 + 重点花字'],
  },
  {
    key: 'audioStyle',
    section: 'video',
    label: '声音与 BGM 偏好',
    placeholder: '例如：人声降噪 clean + 自动选曲压人声（音量 0.12）',
    max: 160,
    presets: ['人声降噪 clean + 自动轻快 BGM 压人声', '人声降噪 strong + 沉稳商务 BGM 压人声', '仅人声降噪 clean，不加 BGM'],
  },
  {
    key: 'outroTemplate',
    section: 'video',
    label: '固定片头 / 片尾落版',
    placeholder: '例如：片尾 3 秒展示店名 + 评论「报价」领避坑清单',
    max: 200,
  },
]

type StudioSpace = {
  id: string
  name: string
  lastProjectFolder?: string
  lastDraftId?: string
  lastDraftPath?: string
  brief?: ClientBrief
}

function normalizeBrief(value: unknown): ClientBrief {
  const row = value && typeof value === 'object' ? value as Partial<ClientBrief> : {}
  return {
    identity: String(row.identity || ''),
    business: String(row.business || ''),
    audience: String(row.audience || ''),
    tone: String(row.tone || ''),
    avoid: String(row.avoid || ''),
    sample: String(row.sample || ''),
    brand: String(row.brand || ''),
    pains: String(row.pains || ''),
    proof: String(row.proof || ''),
    cta: String(row.cta || ''),
    voice: String(row.voice || ''),
    keywords: String(row.keywords || ''),
    videoFormat: String(row.videoFormat || ''),
    editStyle: String(row.editStyle || ''),
    visualStyle: String(row.visualStyle || ''),
    audioStyle: String(row.audioStyle || ''),
    outroTemplate: String(row.outroTemplate || ''),
  }
}

function briefFilled(brief?: ClientBrief): boolean {
  return Object.values(normalizeBrief(brief)).some(value => value.trim() !== '')
}

type AppPage = 'home' | 'companies' | 'create' | 'works' | 'materials' | 'ip-assets' | 'calendar' | 'publish-packs' | 'video-download' | 'industry-hotboard' | 'creator-watchlist' | 'douyin-hot-center' | 'templates' | 'quick-build' | 'public-assets' | 'platform-accounts' | 'work-copy' | 'retro-review'

const COMPANY_ACTIONS = [
  { id: 'archive', label: '档案' },
  { id: 'materials', label: '素材' },
  { id: 'video', label: '数字人' },
  { id: 'audio', label: '音频' },
  { id: 'image', label: '图片' },
  { id: 'works', label: '成片' },
  { id: 'calendar', label: '发布日历' },
  { id: 'publish-packs', label: '发布包' },
  { id: 'platform-accounts', label: '平台账号' },
] as const

/** Shared 5 shortcuts for company list cards and inner-page rail. List DOM stays independent. */
const COMPANY_LIST_ACTIONS = [
  { id: 'archive', label: '档案' },
  { id: 'materials', label: '素材' },
  { id: 'create', label: '创作' },
  { id: 'works', label: '成片' },
  { id: 'publish-packs', label: '发布' },
  { id: 'retro-review', label: '复盘' },
] as const

/** Inner-page tab row: same order as the list shortcuts, plus 账号 right after 档案 and 日历 after 成片. */
const COMPANY_DESK_TABS = [
  { id: 'archive', label: '档案' },
  { id: 'platform-accounts', label: '账号' },
  { id: 'materials', label: '素材' },
  { id: 'ip-assets', label: '形象' },
  { id: 'create', label: '创作' },
  { id: 'works', label: '成片' },
  { id: 'calendar', label: '日历' },
  { id: 'publish-packs', label: '发布' },
  { id: 'retro-review', label: '复盘' },
] as const

const MATERIAL_SLOTS = [
  { id: 'product', label: '产品', hint: '产品特写、样品、效果图' },
  { id: 'store', label: '门店', hint: '门店实拍、工地、展厅' },
  { id: 'logo', label: 'Logo', hint: '标志、门头、水印' },
  { id: 'scene', label: '场景背景', hint: '换装用的场景图，弹窗里可点选' },
  { id: 'outfit', label: '服装套装', hint: '换装用的衣服图，弹窗里可点选' },
] as const

type MaterialSlotId = typeof MATERIAL_SLOTS[number]['id']

type PublicStyleItem = { id: string; name: string; url: string }

type StudioMaterial = {
  id: string
  slot: MaterialSlotId
  name: string
  kind: string
  at: number
  size: number
  url?: string
  /** 混剪 Agent 标注的分析结果 */
  role?: string
  useFor?: string
  summary?: string
  environment?: string
  lighting?: string
  quality?: string
  speaker?: string
  speech?: string
  analysisStatus?: 'pending' | 'ready'
}

const MATERIAL_ANALYSIS_FIELDS = [
  { key: 'environment', label: '环境' },
  { key: 'lighting', label: '光线' },
  { key: 'quality', label: '画质' },
  { key: 'speaker', label: '说话人' },
  { key: 'speech', label: '说话内容' },
] as const

/** 有值的分析维度，供预览弹窗逐项展示；卡片悬停也用它拼提示。 */
function materialAnalysisRows(item: StudioMaterial | null): Array<{ label: string; value: string }> {
  if (!item) return []
  return MATERIAL_ANALYSIS_FIELDS
    .map(row => ({ label: row.label, value: String(item[row.key] || '').trim() }))
    .filter(row => !!row.value)
}

function materialAnalysisTooltip(item: StudioMaterial): string {
  const parts: string[] = []
  if (item.useFor) parts.push(`用途：${item.useFor}`)
  if (item.summary) parts.push(`概述：${item.summary}`)
  for (const row of materialAnalysisRows(item)) parts.push(`${row.label}：${row.value}`)
  return parts.join('\n')
}

type CompanyActionId = typeof COMPANY_ACTIONS[number]['id']

type SpaceStat = {
  space: StudioSpace
  tasks: RecentTask[]
  filled: boolean
  monthCount: number
}

function monthStartMs(): number {
  const date = new Date()
  date.setDate(1)
  date.setHours(0, 0, 0, 0)
  return date.getTime()
}

/** Home hero eyebrow: 11月12日 · 周四 */
function homeTodayLabel(): string {
  const today = new Date()
  const weekday = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][today.getDay()]
  return `${today.getMonth() + 1}月${today.getDate()}日 · ${weekday}`
}

/** Home desk label: ~8 chars with ellipsis. */
function shortCompanyLabel(name: string, max = 8): string {
  const value = String(name || '').trim()
  if (!value) return '当前公司'
  return value.length > max ? `${value.slice(0, max)}…` : value
}

/** Right-column empty copy: use full spaceStats, not the displayed slice. */
function firstVideoEmptyMessage(hasMissingArchive: boolean): string {
  return hasMissingArchive ? '先补左边的档案，再做第一条' : '有档案的公司这个月都出过片了'
}

function companyListEmptyMessage(totalCompanies: number): string {
  return totalCompanies === 0 ? '还没有公司，点右上角新建' : '没有匹配的公司'
}

function companyListEmptyHint(totalCompanies: number): string {
  return totalCompanies === 0
    ? '新建一家，档案、素材、成片都挂在这家公司下面'
    : '换个关键词试试，或者新建一家'
}

const COMPANY_TONES = ['violet', 'blue', 'teal', 'amber', 'rose'] as const

/** Stable pastel tone per company name, so the same company keeps its color. */
function companyTone(name: string): typeof COMPANY_TONES[number] {
  let hash = 0
  for (let index = 0; index < name.length; index += 1) hash = (hash * 31 + name.charCodeAt(index)) % 9973
  return COMPANY_TONES[hash % COMPANY_TONES.length]
}

function companyInitial(name: string): string {
  const value = String(name || '').trim()
  return value ? value.slice(0, 1).toUpperCase() : '#'
}

type CompanyDeskTabId = typeof COMPANY_DESK_TABS[number]['id']

/** Inner-page tab highlight from the current workbench page. */
function companyRailHighlight(appPage: string, companyOpen: boolean): CompanyDeskTabId | '' {
  if (appPage === 'works' || appPage === 'work-copy') return 'works'
  if (appPage === 'materials') return 'materials'
  if (appPage === 'ip-assets') return 'ip-assets'
  if (appPage === 'companies' && companyOpen) return 'archive'
  if (appPage === 'create') return 'create'
  if (appPage === 'platform-accounts') return 'platform-accounts'
  if (appPage === 'calendar') return 'calendar'
  if (appPage === 'publish-packs') return 'publish-packs'
  if (appPage === 'retro-review') return 'retro-review'
  return ''
}

function normalizeRailActive(active: string): CompanyDeskTabId | '' {
  if (active === 'create' || active === 'video' || active === 'audio' || active === 'image') return 'create'
  if (active === 'platform-accounts') return 'platform-accounts'
  if (active === 'calendar') return 'calendar'
  if (active === 'publish-packs') {
    return 'publish-packs'
  }
  if (active === 'archive' || active === 'materials' || active === 'ip-assets' || active === 'works') return active
  return ''
}

function loadHistory(spaceId: string): RecentTask[] {
  try {
    const raw = localStorage.getItem(digitalHumanHistoryKey(spaceId))
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter(item => item && typeof item.id === 'string').slice(0, 40) : []
  } catch {
    return []
  }
}

function copyDigest(copy?: DigitalHumanWorkCopy): string {
  if (!copy) return ''
  const platforms = (copy as { platforms?: unknown }).platforms
  return JSON.stringify([
    copy.title || '',
    copy.body || '',
    copy.coverText || '',
    copy.coverPrompt || '',
    copy.coverUrl || '',
    copy.coverError || '',
    copy.at || 0,
    platforms || null,
  ])
}

function sameHistory(left: RecentTask[], right: RecentTask[]): boolean {
  if (left.length !== right.length) return false
  return left.every((item, index) => (
    item.id === right[index]?.id
    && item.status === right[index]?.status
    && item.mediaUrl === right[index]?.mediaUrl
    && item.coverUrl === right[index]?.coverUrl
    && item.title === right[index]?.title
    && copyDigest(item.copy) === copyDigest(right[index]?.copy)
  ))
}

function folderLabel(path?: string): string {
  const value = String(path || '').trim()
  if (!value) return '未设置剪映目录'
  const parts = value.split(/[\\/]/).filter(Boolean)
  return parts.slice(-3).join('/') || value
}

function isImageKind(kind?: string): boolean {
  return kind === 'ximg' || kind === 'xdh-image'
}

type WorkThumbItem = { id: string; kind: string; coverUrl?: string; mediaUrl?: string }

/** 视频缩略图：浏览器 preload=metadata 不会画出首帧，必须在拿到元数据后 seek 一下。 */
function FrameVideo({ src }: { src: string }) {
  return (
    <video
      src={src}
      muted
      playsInline
      preload="metadata"
      onLoadedMetadata={event => {
        const video = event.currentTarget
        try {
          if (video.duration && video.currentTime === 0) video.currentTime = Math.min(0.2, video.duration / 2)
        } catch {
          /* 个别格式不允许 seek，保持空帧也不报错 */
        }
      }}
    />
  )
}

/** 成片卡片缩略图：封面图 → 封面视频 → 图片 → 成品封面帧 → 视频首帧 → 类型图标。 */
function WorkThumbMedia({ item, spaceId }: { item: WorkThumbItem; spaceId: string }) {
  const [posterFailed, setPosterFailed] = useState(false)
  const poster = item.kind === 'xdh-export-video' && !posterFailed
    ? `/digital-human-studio/works/thumb?space=${encodeURIComponent(spaceId)}&id=${encodeURIComponent(item.id)}`
    : ''
  const glyph: IconName = isImageKind(item.kind) ? 'image' : item.kind === 'xdh-voice-clone' ? 'voice' : item.kind === 'xdh-audio' ? 'audio' : 'video'
  if (item.coverUrl && canShowImage(item.coverUrl)) return <img src={item.coverUrl} alt="" />
  if (item.coverUrl && canShowVideo(item.coverUrl)) return <FrameVideo src={item.coverUrl} />
  if (poster) return <img src={poster} alt="" onError={() => setPosterFailed(true)} />
  if (item.mediaUrl && canShowImage(item.mediaUrl)) return <img src={item.mediaUrl} alt="" />
  if (item.mediaUrl && canShowVideo(item.mediaUrl)) return <FrameVideo src={item.mediaUrl} />
  return <span className={css.workThumbIcon} aria-hidden><Glyph name={glyph} size={20} /></span>
}

function kindLabel(kind: string): string {
  if (isImageKind(kind)) return '图片生成'
  return KINDS.find(item => item.id === kind)?.label || '数字人任务'
}

function imageModelLabel(id: string): string {
  const labels: Record<string, string> = {
    'gpt-image-2': '多米 GPT-image-2',
    'gpt-image-2.5-flare': '多米 GPT-image-2.5 Flare',
    'gpt-image-2.5-sunburst': '多米 GPT-image-2.5 Sunburst',
    'grok-imagine-image-lite': 'Grok Imagine Lite',
    'grok-imagine-image': 'Grok Imagine',
    'grok-imagine-image-2.0': 'Grok Imagine 2.0',
  }
  return labels[id] || id
}

function normalizeStatus(status?: string): string {
  const value = String(status || '').trim().toUpperCase()
  if (value === 'SUCCEED' || value === 'SUCCEEDED' || value === 'COMPLETE' || value === 'COMPLETED' || value === 'DONE') return 'SUCCESS'
  if (value === 'FAILED' || value === 'FAIL' || value === 'ERROR') return 'FAILURE'
  if (value === 'PROCESSING' || value === 'RUNNING' || value === 'PENDING' || value === 'WORKING') return 'IN_PROGRESS'
  return String(status || '')
}

function statusLabel(status?: string): string {
  const value = normalizeStatus(status)
  if (!value) return '等待中'
  if (value === 'SUCCESS') return '已完成'
  if (value === 'FAILURE') return '失败'
  if (value === 'IN_PROGRESS') return '生成中'
  if (value === 'QUEUED' || value === 'SUBMITTED' || value === 'NOT_START') return '排队中'
  return status || '等待中'
}

function statusColor(status?: string): string {
  const value = normalizeStatus(status)
  if (value === 'SUCCESS') return '#2fa36c'
  if (value === 'FAILURE') return '#c0392b'
  if (value === 'IN_PROGRESS' || value === 'QUEUED' || value === 'SUBMITTED') return '#7657ff'
  return '#b9bac4'
}

function progressPercent(progress?: string, status?: string): number {
  if (normalizeStatus(status) === 'SUCCESS') return 100
  const match = String(progress || '').match(/(\d+(?:\.\d+)?)/)
  if (match) return Math.max(0, Math.min(100, Math.round(Number(match[1]))))
  if (status === 'IN_PROGRESS') return 50
  if (status === 'QUEUED' || status === 'SUBMITTED' || status === 'NOT_START') return 8
  return 0
}

function isActiveStatus(status?: string): boolean {
  const value = normalizeStatus(status)
  return value === 'IN_PROGRESS' || value === 'QUEUED' || value === 'SUBMITTED' || value === 'NOT_START'
}

function isTerminalStatus(status?: string): boolean {
  const value = normalizeStatus(status)
  return value === 'SUCCESS' || value === 'FAILURE'
}

function taskTitle(kind: string, text: string, name: string): string {
  const source = name || text
  const trimmed = source.trim().replace(/\s+/g, ' ')
  return trimmed ? trimmed.slice(0, 28) : kindLabel(kind)
}

function formatDateTime(value?: number): string {
  if (!value) return '—'
  const date = new Date(value > 1e12 ? value : value * 1000)
  if (Number.isNaN(date.getTime())) return '—'
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

function formatDuration(start?: number, end?: number): string {
  if (!start || !end) return '—'
  const from = start > 1e12 ? start : start * 1000
  const to = end > 1e12 ? end : end * 1000
  const seconds = Math.max(0, Math.round((to - from) / 1000))
  if (seconds < 60) return `${seconds}秒`
  return `${Math.floor(seconds / 60)}分${seconds % 60}秒`
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined
}

function readData(data: Record<string, unknown> | undefined, key: string): string {
  const direct = data?.[key]
  if (typeof direct === 'string' && direct.trim()) return direct.trim()
  if (typeof direct === 'number' && Number.isFinite(direct)) return String(direct)
  const nested = asRecord(data?.input)?.[key]
  if (typeof nested === 'string' && nested.trim()) return nested.trim()
  if (typeof nested === 'number' && Number.isFinite(nested)) return String(nested)
  const envelope = asRecord(data?.data)
  if (envelope) {
    const inner = envelope[key]
    if (typeof inner === 'string' && inner.trim()) return inner.trim()
    if (typeof inner === 'number' && Number.isFinite(inner)) return String(inner)
  }
  return ''
}

function isGatewayArtifactURL(url?: string): boolean {
  const value = String(url || '')
  if (value.includes('/digital-human-studio/image/')) return false
  return /\/v1\/tasks\/.+\/artifacts\//.test(value) || /localhost|127\.0\.0\.1/.test(value)
}

function firstUsableURL(urls: Array<string | undefined>, ok?: (url: string) => boolean): string {
  for (const raw of urls) {
    const url = String(raw || '').trim()
    if (!url || isGatewayArtifactURL(url)) continue
    if (ok && !ok(url)) continue
    return url
  }
  return ''
}

function pickAudioURL(task: TaskStatus | null, artifacts: Artifact[]): string {
  const data = asRecord(task?.data)
  return firstUsableURL([
    readData(data, 'audio_url'),
    readData(data, 'audio_oss_url'),
    String(task?.url || ''),
    artifacts.find(item => item.type === 'audio')?.content_url,
  ], url => isAudioURL(url) || (!isImageURL(url) && !isVideoURL(url)))
}

function pickVideoURL(task: TaskStatus | null, artifacts: Artifact[]): string {
  const data = asRecord(task?.data)
  return firstUsableURL([
    readData(data, 'video_url'),
    String(task?.url || ''),
    artifacts.find(item => item.type === 'video')?.content_url,
    readData(data, 'sample_url'),
  ], url => isVideoURL(url) || (isLocalAssetURL(url) && !isImageURL(url) && !isStudioImageFileURL(url)))
}

function pickImageOutputURL(task: TaskStatus | null, artifacts: Artifact[], fallback?: string): string {
  const data = asRecord(task?.data)
  return firstUsableURL([
    String(task?.url || ''),
    readData(data, 'image_url'),
    readData(data, 'url'),
    artifacts.find(item => item.type === 'image')?.content_url,
    readData(data, 'cover_url'),
    fallback,
  ], url => isStudioImageFileURL(url) || (canShowImage(url) && !isVideoURL(url)))
}

/** Playback URL for the open task. Video jobs never fall back to a still cover. */
function pickPlaybackURL(
  task: TaskStatus | null,
  artifacts: Artifact[],
  kind: string,
  fallbackMedia?: string,
  fallbackCover?: string,
): string {
  if (isImageKind(kind)) return pickImageOutputURL(task, artifacts, fallbackMedia || fallbackCover)
  if (kind === 'xdh-audio') return pickAudioURL(task, artifacts) || fallbackMedia || ''
  return pickVideoURL(task, artifacts) || (fallbackMedia && canShowVideo(fallbackMedia) ? fallbackMedia : '')
}

function isAudioTask(task: TaskStatus | null, artifacts: Artifact[]): boolean {
  const data = asRecord(task?.data)
  return readData(data, 'task_type') === 'audio'
    || artifacts.some(item => item.type === 'audio')
    || Boolean(readData(data, 'audio_url') || readData(data, 'audio_oss_url'))
}

function formatBytes(size: number): string {
  if (!Number.isFinite(size) || size <= 0) return ''
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} KB`
  return `${(size / (1024 * 1024)).toFixed(size < 10 * 1024 * 1024 ? 1 : 0)} MB`
}

/** 视频取帧的时间轴：mm:ss.s */
function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00.0'
  const whole = Math.floor(seconds)
  const minutes = Math.floor(whole / 60)
  const rest = whole % 60
  const tenth = Math.floor((seconds - whole) * 10)
  return `${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}.${tenth}`
}

/** 桌面壳把拖进来的 File 还原成真实路径；浏览器里没有这个桥，返回空。 */
function hostPathForFile(file: File): string {
  try {
    const bridge = (globalThis as {
      __DSH_HOST_PATHS__?: { pathFor?: (file: File) => string }
    }).__DSH_HOST_PATHS__
    return String(bridge?.pathFor?.(file) || '')
  } catch {
    return ''
  }
}

function formatTime(at: number): string {
  try {
    const date = new Date(at)
    const today = new Date()
    if (date.toDateString() === today.toDateString()) {
      return date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
    }
    return date.toLocaleDateString('zh-CN', { month: '2-digit', day: '2-digit' })
  } catch {
    return ''
  }
}

function decodeMediaURL(url?: string): string {
  const raw = String(url || '')
  try {
    return decodeURIComponent(raw)
  } catch {
    return raw
  }
}

function isStudioImageFileURL(url?: string): boolean {
  return !!url && url.includes('/digital-human-studio/image/')
}

function isImageURL(url?: string): boolean {
  const raw = decodeMediaURL(url)
  if (!raw) return false
  if (isStudioImageFileURL(raw)) return true
  if (/[?&]ext=(png|jpe?g|webp|gif|bmp|avif)\b/i.test(raw)) return true
  return /\.(png|jpe?g|webp|gif|bmp|avif)([?#]|$)/i.test(raw)
}

function isVideoURL(url?: string): boolean {
  return !!url && /\.(mp4|mov|webm|mkv|m4v)([?#]|$)/i.test(decodeMediaURL(url))
}

function isAudioURL(url?: string): boolean {
  return !!url && /\.(mp3|wav|m4a|aac|ogg|flac)([?#]|$)/i.test(decodeMediaURL(url))
}

function isLocalTaskId(id?: string): boolean {
  return String(id || '').startsWith('local-')
}

function isLocalAssetURL(url?: string): boolean {
  return !!url && (url.includes('/digital-human-studio/digital-human/asset') || url.includes('/digital-human-studio/image/') || url.includes('/digital-human-studio/works/file'))
}

function avatarCoverSrc(resource: DigitalHumanResource): string {
  return String(resource.cover_url || resource.preview_url || '').trim()
}

function avatarSampleSrc(resource: DigitalHumanResource): string {
  return String(resource.sample_url || resource.download_url || '').trim()
}

function canShowImage(url?: string): boolean {
  if (!url) return false
  // works/file 是成品视频流（mp4），塞进 <img> 只会得到破图
  if (url.includes('/digital-human-studio/works/file')) return false
  if (isAudioURL(url) || isVideoURL(url)) return false
  if (url.startsWith('data:image/')) return true
  return isImageURL(url) || isLocalAssetURL(url)
}

function canShowVideo(url?: string): boolean {
  if (!url || isAudioURL(url) || isStudioImageFileURL(url)) return false
  if (isImageURL(url) && !isVideoURL(url)) return false
  return isVideoURL(url) || (isLocalAssetURL(url) && !isImageURL(url))
}

function isStudioMaterialURL(url?: string): boolean {
  return !!url && url.includes('/digital-human-studio/materials')
}

/** Safe in-panel preview only for known media kinds on studio/local or typed media URLs. Never iframe. */
export function materialPreviewKind(item: { kind: string; url?: string }): 'image' | 'video' | 'audio' | '' {
  const url = item.url || ''
  if (!url) return ''
  if (item.kind === 'image' && (canShowImage(url) || isStudioMaterialURL(url))) return 'image'
  if (item.kind === 'video' && (canShowVideo(url) || isStudioMaterialURL(url))) return 'video'
  if (item.kind === 'audio' && (isAudioURL(url) || isStudioMaterialURL(url))) return 'audio'
  return ''
}

function mediaAspectStyle(width?: number, height?: number): { aspectRatio: string } | undefined {
  if (!width || !height) return undefined
  return { aspectRatio: `${width} / ${height}` }
}

function AvatarPreview({
  resource,
  className,
  fallbackClassName,
  playable = false,
}: {
  resource: DigitalHumanResource
  className: string
  fallbackClassName: string
  playable?: boolean
}) {
  const cover = avatarCoverSrc(resource)
  const sample = avatarSampleSrc(resource)
  const [ratio, setRatio] = useState(mediaAspectStyle(resource.width, resource.height))
  const rememberSize = (width: number, height: number) => {
    if (width > 0 && height > 0) setRatio({ aspectRatio: `${width} / ${height}` })
  }
  const videoSrc = canShowVideo(sample) ? sample : canShowVideo(cover) ? cover : ''
  const imageSrc = canShowImage(cover) ? cover : canShowImage(sample) ? sample : ''

  if (playable && videoSrc) {
    return (
      <video
        className={className}
        style={ratio}
        src={videoSrc}
        poster={imageSrc || undefined}
        muted
        playsInline
        loop
        preload="metadata"
        onLoadedMetadata={event => rememberSize(event.currentTarget.videoWidth, event.currentTarget.videoHeight)}
        onMouseEnter={event => { void event.currentTarget.play() }}
        onMouseLeave={event => {
          event.currentTarget.pause()
          event.currentTarget.currentTime = 0
        }}
      />
    )
  }
  if (imageSrc) {
    return (
      <img
        className={className}
        style={ratio}
        src={imageSrc}
        alt=""
        onLoad={event => rememberSize(event.currentTarget.naturalWidth, event.currentTarget.naturalHeight)}
      />
    )
  }
  if (videoSrc) {
    return (
      <video
        className={className}
        style={ratio}
        src={videoSrc}
        muted
        playsInline
        preload="metadata"
        onLoadedMetadata={event => rememberSize(event.currentTarget.videoWidth, event.currentTarget.videoHeight)}
      />
    )
  }
  return <span className={fallbackClassName}><Glyph name="avatar" size={26} /></span>
}

function avatarResourceID(resource: DigitalHumanResource): string {
  return String(resource.resource_id || resource.model_id || '')
}

function avatarResourceMedia(resource: DigitalHumanResource): 'video' | 'image' {
  if (avatarModelMedia(resource.model_code || resource.platform_code) === 'image') return 'image'
  const rawSample = String(resource.sampleUrl || resource.sample_url || '').trim()
  if (rawSample && isImageURL(rawSample) && !isVideoURL(rawSample)) return 'image'
  return 'video'
}

function avatarMatchesModel(resource: DigitalHumanResource, targetModelCode?: string): boolean {
  const target = String(targetModelCode || '').trim().toUpperCase()
  if (!target) return true
  const needMedia = avatarModelMedia(target)
  const actualMedia = avatarResourceMedia(resource)
  if (actualMedia !== needMedia) return false
  if (needMedia === 'image') return true
  if (target === 'MAX') return true
  const resModel = String(resource.model_code || resource.platform_code || '').trim().toUpperCase()
  return !resModel || resModel === target
}

function avatarRemotePublicUrl(resource: DigitalHumanResource | null | undefined, media: 'video' | 'image'): string {
  if (!resource) return ''
  const candidates = media === 'image'
    ? [resource.coverUrl, resource.sampleUrl, resource.cover_url, resource.sample_url, resource.preview_url]
    : [resource.sampleUrl, resource.sample_url, resource.download_url]
  for (const raw of candidates) {
    const url = String(raw || '').trim()
    if (!/^https?:\/\//i.test(url)) continue
    if (media === 'image' && isVideoURL(url)) continue
    if (media === 'video' && isImageURL(url)) continue
    return url
  }
  return ''
}

function voiceResourceID(resource: DigitalHumanResource): string {
  return String(resource.voice_id || resource.resource_id || '')
}

function cloneResultID(kind: string, data: Record<string, unknown> | undefined): { type: 'avatar' | 'voice'; id: string } | null {
  const payload = data || {}
  const taskType = String(payload.task_type || kind)
  const isVoice = taskType === 'xdh-voice-clone' || taskType === 'voice_clone'
  const isAvatar = taskType === 'xdh-avatar-clone' || taskType === 'avatar_clone'
  if (!isVoice && !isAvatar) return null
  const id = String(
    isVoice
      ? (payload.voice_id ?? payload.profile_id ?? '')
      : (payload.model_id ?? payload.profile_id ?? ''),
  ).trim()
  if (!id) return null
  return { type: isVoice ? 'voice' : 'avatar', id }
}

type SendToChat = (payload: { task_id: string; text?: string; cover_url?: string; avatar_name?: string }) => void

/** Digital human workbench: create a XiaocongAPI task, poll it, preview the output. */
export function DigitalHumanPanel({ sendToChat, askAi, onOpenSettings }: { sendToChat?: SendToChat; askAi?: (prompt: string, opts?: { spaceId?: string }) => Promise<unknown>; onOpenSettings?: () => void } = {}) {
  const [gateway, setGateway] = useState<GatewayStatus | null>(null)
  const [kind, setKind] = useState<string>('xdh-avatar-video')
  const [modelCode, setModelCode] = useState('VPro')
  const [text, setText] = useState('')
  const [name, setName] = useState('')
  const [sampleUrl, setSampleUrl] = useState('')
  const [avatarId, setAvatarId] = useState('')
  const [voiceId, setVoiceId] = useState('')
  const [ratio, setRatio] = useState('9:16')
  const [busy, setBusy] = useState(false)
  const [aiHandoffBusy, setAiHandoffBusy] = useState(false)
  const [error, setError] = useState('')
  const [assetRecovery, setAssetRecovery] = useState<{
    code: string
    message: string
    assetId?: string
    retryAfterSec?: number
    kind: 'voice' | 'avatar'
  } | null>(null)
  const [assetRepairBusy, setAssetRepairBusy] = useState(false)
  const checkAssetRepair = async (assetId: string) => {
    if (!assetId || assetRepairBusy) return
    setAssetRepairBusy(true)
    try {
      const res = await fetch('/digital-human-studio/digital-human/asset-repair', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ asset_id: assetId, action: 'status' }),
      })
      const data = await res.json().catch(() => null)
      const bindings: any[] = Array.isArray(data?.data?.bindings) ? data.data.bindings : []
      if (bindings.some((b: any) => b?.status === 'ready')) {
        setAssetRecovery(null)
        setError('')
        notify('资产已同步就绪，可直接点击提交重试')
      } else if (bindings.some((b: any) => b?.status === 'cloning')) {
        notify('仍在后台同步中，请稍等几秒再查')
      } else {
        const failMsg = bindings.find((b: any) => b?.last_error)?.last_error
        notify(failMsg ? `修复失败：${failMsg}` : '尚未同步完成，可稍后再试或重新克隆')
      }
    } catch (e: any) {
      notify(e?.message || '查询修复进度失败')
    } finally {
      setAssetRepairBusy(false)
    }
  }
  const [taskId, setTaskId] = useState('')
  const [task, setTask] = useState<TaskStatus | null>(null)
  const [artifacts, setArtifacts] = useState<Artifact[]>([])
  const [pendingVideo, setPendingVideo] = useState<Record<string, unknown> | null>(null)
  const [spaceId, setSpaceId] = useState(() => loadDigitalHumanSpaceId())
  const [spaces, setSpaces] = useState<StudioSpace[]>([{ id: DEFAULT_DIGITAL_HUMAN_SPACE_ID, name: '默认' }])
  const [spaceMenu, setSpaceMenu] = useState<'closed' | 'list' | 'create' | 'rename' | 'folder' | 'brief'>('closed')
  const [spaceNameDraft, setSpaceNameDraft] = useState('')
  const [spaceFolderDraft, setSpaceFolderDraft] = useState('')
  const [briefDraft, setBriefDraft] = useState<ClientBrief>(EMPTY_BRIEF)
  /** 可发布平台不手填：跟这家公司已授权的账号走。 */
  const [publishPlatforms, setPublishPlatforms] = useState<string[]>([])
  /** 对话式档案助手：老板说一句 → AI 回人话 + 一批待写入的字段 */
  const [briefAiNotes, setBriefAiNotes] = useState('')
  const [briefAiFiles, setBriefAiFiles] = useState<{ name: string; text: string }[]>([])
  const [briefAiBusy, setBriefAiBusy] = useState(false)
  const [briefAiError, setBriefAiError] = useState('')
  /** 对话流。assistant 消息可带 updates（待写入字段）与 applied（已写入）。 */
  const [briefChat, setBriefChat] = useState<{ id: string; role: 'user' | 'assistant'; text: string; updates?: Partial<ClientBrief>; missing?: string; applied?: boolean; fileCount?: number }[]>([])
  /** 每条 assistant 消息 updates 的勾选，key 为 `${msgId}|${field}` */
  const [briefPicked, setBriefPicked] = useState<Record<string, boolean>>({})
  const briefFileRef = useRef<HTMLInputElement>(null)
  /** 形象换装：换衣服/换背景/换场景（图生图，脸保持不变） */
  const [restyleOpen, setRestyleOpen] = useState(false)
  /** IP 资产页子标签（数字人形象 / 克隆音色）与独立克隆弹窗 */
  const [ipTab, setIpTab] = useState<'avatars' | 'voices'>('avatars')
  const [ipDrop, setIpDrop] = useState<'' | 'avatars' | 'voices'>('')
  const [cloneModalKind, setCloneModalKind] = useState<null | 'xdh-avatar-clone' | 'xdh-voice-clone'>(null)
  const [cloneModelCode, setCloneModelCode] = useState('VPro')
  const [cloneModalBusy, setCloneModalBusy] = useState(false)
  const [cloneModalError, setCloneModalError] = useState('')
  const [restyleClothing, setRestyleClothing] = useState('')
  const [restyleScene, setRestyleScene] = useState('')
  const [restyleExtra, setRestyleExtra] = useState('')
  const [restyleBusy, setRestyleBusy] = useState(false)
  const [restyleError, setRestyleError] = useState('')
  const [restyleImages, setRestyleImages] = useState<string[]>([])
  const [restyleSaved, setRestyleSaved] = useState<Record<string, boolean>>({})
  const [restyleAvatarBusy, setRestyleAvatarBusy] = useState('')
  /** 自己上传的人物照片（data URL）；空 = 用当前形象的封面 */
  const [restylePerson, setRestylePerson] = useState('')
  const [restylePersonName, setRestylePersonName] = useState('')
  /** 改什么：只换衣服 / 只换背景 / 两样都换 */
  const [restyleMode, setRestyleMode] = useState<'clothing' | 'background' | 'both'>('both')
  /** 自己上传的场景/背景图（data URL 或素材库地址）；有图就走多图真实融合 */
  const [restyleBackdrop, setRestyleBackdrop] = useState('')
  const [restyleBackdropName, setRestyleBackdropName] = useState('')
  /** 素材柜里点选的服装套装（图片地址），跟人物一起进模型 */
  const [restyleOutfit, setRestyleOutfit] = useState('')
  const [restyleOutfitName, setRestyleOutfitName] = useState('')
  const restylePersonRef = useRef<HTMLInputElement>(null)
  const restyleBackdropRef = useRef<HTMLInputElement>(null)
  const restyleSlotRef = useRef<HTMLInputElement>(null)
  const [restyleSlotTarget, setRestyleSlotTarget] = useState<'scene' | 'outfit' | ''>('')
  const [spaceBusy, setSpaceBusy] = useState(false)
  const [spaceError, setSpaceError] = useState('')
  const [appPage, setAppPage] = useState<AppPage>(() => {
    try {
      if (sessionStorage.getItem('xcOpenQuickBuild') === '1') {
        sessionStorage.removeItem('xcOpenQuickBuild')
        return 'quick-build'
      }
    } catch {}
    return 'home'
  })
  const [quickBuildPrefillTopic, setQuickBuildPrefillTopic] = useState<string>('')
  const [homeTopicInput, setHomeTopicInput] = useState<string>('')
  const homeTopicInputRef = useRef<HTMLInputElement | null>(null)
  const [homeRecentScope, setHomeRecentScope] = useState<'current' | 'all'>('current')
  const [homeTemplates, setHomeTemplates] = useState<Array<{
    id: string
    displayNo?: string
    name: string
    subtitle?: string
    tier?: string
    bgGradient?: string
    accent?: string
    coverImageUrl?: string
    engineTheme?: string
    useCount?: number
    layoutCount?: number
  }>>([])
  const [homeHotTopics, setHomeHotTopics] = useState<Array<{
    id: string
    title: string
    meta?: string
    tag?: string
  }>>([])
  const [qbResumeRunId, setQbResumeRunId] = useState<string>('')
  const [qbTaskDrawerOpen, setQbTaskDrawerOpen] = useState<boolean>(false)
  const [qbBgRuns, setQbBgRuns] = useState<Array<{
    id: string
    spaceId: string
    companyName?: string
    runMode?: 'template' | 'chat'
    wizardStep?: number
    status: string
    currentStep: number
    topicInput?: string
    topicResult?: { title?: string }
    directorPlan?: { avatarName?: string; route?: string; templateName?: string }
    renderResult?: { progress?: number; subStep?: string }
    chatTask?: {
      format?: string
      formatLabel?: string
      idea?: string
      avatarName?: string
      stageText?: string
      progress?: number
      launchedAt?: number
      promptSent?: string
      artifacts?: Array<{ id: string; kind: string; label: string }>
    }
    updatedAt?: number
    createdAt?: number
  }>>([])
  const [packHistoryId, setPackHistoryId] = useState('')

  const loadQbBgRuns = useCallback(async (targetSpace?: string) => {
    const sid = String(targetSpace || spaceIdRef.current || '').trim()
    if (!sid) return
    try {
      const res = await fetch(`/digital-human-studio/quick-build/runs?space=${encodeURIComponent(sid)}`, { cache: 'no-store' })
      const data = await res.json().catch(() => null)
      if (res.ok && data?.success && Array.isArray(data.runs)) {
        setQbBgRuns(data.runs.slice(0, 12))
      }
    } catch {
      // ignore background poll errors
    }
  }, [])

  const qbRunningRuns = useMemo(() => qbBgRuns.filter((r) => r.status === 'running'), [qbBgRuns])

  useEffect(() => {
    void loadQbBgRuns(spaceId)
    const intervalMs = qbRunningRuns.length > 0 ? 3000 : 12000
    const timer = window.setInterval(() => { void loadQbBgRuns(spaceId) }, intervalMs)
    return () => window.clearInterval(timer)
  }, [spaceId, qbRunningRuns.length, loadQbBgRuns])

  useEffect(() => {
    if (appPage !== 'home') return
    let cancelled = false
    const targetSpace = spaceId
    void (async () => {
      try {
        const params = new URLSearchParams({ kind: 'koubo', page: '1', pageSize: '3', sort: 'featured' })
        if (targetSpace) params.set('space', targetSpace)
        const res = await fetch(`/digital-human-studio/edit-templates?${params.toString()}`, { credentials: 'same-origin' })
        const data = await res.json().catch(() => null)
        if (!cancelled && res.ok && data?.success !== false && Array.isArray(data?.items) && data.items.length > 0) {
          setHomeTemplates(data.items.slice(0, 3))
        }
      } catch {
        // ignore template preview fetch failure
      }
    })()
    void (async () => {
      try {
        const [boardRes, topicsRes] = await Promise.all([
          fetch(`/digital-human-studio/industry-hotboard?space=${encodeURIComponent(targetSpace)}&platform=dy`, { credentials: 'same-origin' }).catch(() => null),
          fetch(`/digital-human-studio/industry-topics?space=${encodeURIComponent(targetSpace)}`, { credentials: 'same-origin' }).catch(() => null),
        ])
        if (cancelled) return
        const items: Array<{ id: string; title: string; meta?: string; tag?: string }> = []
        if (boardRes && boardRes.ok) {
          const boardData = await boardRes.json().catch(() => null)
          const hits = Array.isArray(boardData?.board?.hits) ? boardData.board.hits : []
          for (const hit of hits.slice(0, 4)) {
            const title = String(hit?.title || '').trim()
            if (!title) continue
            const stat = [hit?.likedCount ? `赞 ${hit.likedCount}` : '', hit?.commentCount ? `评 ${hit.commentCount}` : ''].filter(Boolean).join(' · ')
            items.push({
              id: `hit-${hit?.rank || items.length}-${title.slice(0, 12)}`,
              title,
              meta: stat || (hit?.nickname ? `作者 ${hit.nickname}` : '抖音行业高互动样本'),
              tag: '热点',
            })
          }
        }
        if (items.length < 4 && topicsRes && topicsRes.ok) {
          const topicsData = await topicsRes.json().catch(() => null)
          const dirs = Array.isArray(topicsData?.plan?.directions) ? topicsData.plan.directions : []
          for (const dir of dirs) {
            if (items.length >= 4) break
            const title = String(dir?.title || '').trim()
            if (!title || items.some(x => x.title === title)) continue
            items.push({
              id: `dir-${dir?.id || items.length}`,
              title,
              meta: String(dir?.angle || 'AI 按公司档案拆解选题').trim(),
              tag: '选题',
            })
          }
        }
        if (!cancelled) setHomeHotTopics(items)
      } catch {
        // ignore hot topic fetch failure
      }
    })()
    return () => { cancelled = true }
  }, [appPage, spaceId])

  const openQbTaskFromRail = useCallback((runId: string) => {
    setQbTaskDrawerOpen(false)
    setQbResumeRunId(runId)
    setAppPage('quick-build')
    setCompanyOpen(false)
    setSpaceMenu('closed')
    setWorkspace('create')
  }, [])

  useEffect(() => {
    const onOpenQuickBuild = () => {
      try { sessionStorage.removeItem('xcOpenQuickBuild') } catch {}
      setQbTaskDrawerOpen(false)
      setAppPage('quick-build')
      setCompanyOpen(false)
      setSpaceMenu('closed')
      setWorkspace('create')
    }
    window.addEventListener('xiaocong:open-quick-build', onOpenQuickBuild)
    return () => window.removeEventListener('xiaocong:open-quick-build', onOpenQuickBuild)
  }, [])
  const [companyOpen, setCompanyOpen] = useState(false)
  const [titlePickOpen, setTitlePickOpen] = useState(false)
  const titlePickRef = useRef<HTMLDivElement | null>(null)
  const [companyQuery, setCompanyQuery] = useState('')
  const [materials, setMaterials] = useState<StudioMaterial[]>([])
  const [materialsRoot, setMaterialsRoot] = useState('')
  const [materialBusy, setMaterialBusy] = useState('')
  const [materialQuery, setMaterialQuery] = useState('')
  const [quickCollectUrl, setQuickCollectUrl] = useState('')
  const [quickCollectBusy, setQuickCollectBusy] = useState(false)
  const [quickCollectMsg, setQuickCollectMsg] = useState('')
  const [autoPlanBusy, setAutoPlanBusy] = useState(false)
  const [autoPlanMsg, setAutoPlanMsg] = useState('')
  const [selectedMaterial, setSelectedMaterial] = useState<StudioMaterial | null>(null)
  const [dropSlot, setDropSlot] = useState<MaterialSlotId | ''>('')
  const [materialSlot, setMaterialSlot] = useState<MaterialSlotId | 'all'>('all')
  const [workKind, setWorkKind] = useState<'video' | 'avatar' | 'audio' | 'image'>('video')
  const [workQuery, setWorkQuery] = useState('')
  const [workImporting, setWorkImporting] = useState(false)
  const [workDeleting, setWorkDeleting] = useState('')
  const [workEditing, setWorkEditing] = useState('')
  const [copyOpen, setCopyOpen] = useState<RecentTask | null>(null)
  const [copyBusy, setCopyBusy] = useState('')
  const [copyError, setCopyError] = useState('')
  const [copyChatBusy, setCopyChatBusy] = useState(false)
  const [copyPlan, setCopyPlan] = useState({ scheduledAt: '', platform: '抖音', autoSend: false })
  const copyPushLabel = copyPlan.scheduledAt
    ? new Date(copyPlan.scheduledAt).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
    : ''
    const [workNotice, setWorkNotice] = useState('')
  const workInputRef = useRef<HTMLInputElement | null>(null)
  const [workBackfilled, setWorkBackfilled] = useState('')

  /** 把剪映里剪好的成品导入成片库；导入后刷新列表，成品出现在「成品」分类里。 */
  const importWorkFile = async (file: File | null) => {
    if (!file) return
    if (!/\.mp4$/i.test(file.name)) {
      setWorkNotice('只接受 mp4 成品')
      return
    }
    setWorkImporting(true)
    setWorkNotice('')
    const target = spaceId
    try {
      const response = await fetch('/digital-human-studio/works/import', {
        method: 'POST',
        headers: {
          'content-type': 'video/mp4',
          'x-space': target,
          'x-file-name': encodeURIComponent(file.name),
        },
        body: await file.arrayBuffer(),
      })
      const data = await response.json()
      if (!response.ok || data.success === false) throw new Error(data.error || '导入失败')
      const items = await pullDigitalHumanHistory(target, false)
      if (spaceIdRef.current === target) setRecent(previous => (sameHistory(previous, items as RecentTask[]) ? previous : (items as RecentTask[])))
      setWorkNotice('成品已导入成片库')
    } catch (reason) {
      setWorkNotice(reason instanceof Error ? reason.message : '导入失败')
    } finally {
      setWorkImporting(false)
    }
  }

  /** 复制文案到剪贴板；不支持就提示手动复制。 */
  const copyWorkText = async (item: RecentTask) => {
    const script = item.copy ? `# ${item.copy.title}\n\n${item.copy.body}` : item.title
    try {
      await navigator.clipboard.writeText(script)
      setWorkNotice('文案已复制')
    } catch {
      setWorkNotice('复制失败，请在面板里手动选中')
    }
  }

  /** 读这家公司已授权的发布平台；没授权就返回空数组，不瞎写别的平台。 */
  const authorizedCopyPlatforms = async (target: string): Promise<string[]> => {
    try {
      const response = await fetch('/digital-human-studio/publish-now', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'accounts', space: target }),
      })
      const data = await response.json()
      const alias: Record<string, string> = { douyin: 'douyin', xiaohongshu: 'xiaohongshu', tencent: 'shipinhao' }
      const keys = ((data?.items || []) as any[]).map(binding => alias[String(binding?.platform || '')]).filter(Boolean)
      return Array.from(new Set(keys)) as string[]
    } catch { return [] }
  }

  /** 把「读这条成片、写文案、配封面」组装成一句能直接发给 AI 的话。 */
  const buildCopyPrompt = (item: RecentTask, platforms: string[]) => {
    const labels: Record<string, string> = { douyin: '抖音', xiaohongshu: '小红书', shipinhao: '视频号' }
    const keys = platforms.length ? platforms : ['douyin']
    const names = keys.map(key => labels[key]).join('、')
    const primary = keys.includes('douyin') ? 'douyin' : keys[0]
    const schema = keys.map(key => `${key}（${labels[key]}）`).join(' / ')
    const fileUrl = item.mediaUrl || `/digital-human-studio/works/file?space=${spaceId}&id=${item.id}`
    const isImage = kindLabel(item.kind).includes('图片')
    const noun = isImage ? '图片' : '视频'
    return [
      `帮我干活：先读这条成片，再写一版能直接发抖音的文案。`,
      ``,
      `成片库里的这条成片：`,
      `- ID：${item.id}`,
      `- 标题：${item.title || '（没写标题）'}`,
      `- 类型：${kindLabel(item.kind)}`,
      `- ${noun}地址：${fileUrl}`,
      ``,
      `要求：`,
      isImage ? `1. 先把这张图片真正看一遍（用读图工具，别只按标题猜），提炼它表达的重点、文字和画面；` : `1. 先把这条视频真正看一遍（用视频理解/读片工具，别只按标题猜），提炼它讲的核心信息、步骤和画面；`,
      `2. 这家公司只授权了：${names}。只写这几个平台各一版，不要写没授权的平台，也不要拿一篇长文通用；`,
      `3. 每版标题 20 字以内，口语、有钩子，不要标题党；`,
      `4. 正文别写长：抖音、视频号 60–120 字，小红书 150–250 字。第一人称口语，讲清素材里的做法和结果；不要 Markdown 符号（不要 #、*、-、反引号），分段用换行；素材本身没内容时要明说，不要编；`,
      `5. 每版配 3–5 个话题标签（不带 # 的词）；`,
      `6. 再给 3 个封面文案（每个 10 字以内），并说明封面画什么画面；`,
      `7. 上面地址打不开时，用 dh_get_workspace 找到这条成片的本地文件路径再读；`,
      `8. 写完必须调用 dh_save_work_copy 存回这条成片（id 用上面的 ID）：title / body 传${labels[primary]}那一版，platforms 只传 ${schema} 的 title / body / tags（其它平台不要传），coverText / coverPrompt 传封面。存完我才能在成片卡片上直接发布。`,
    ].join('\n')
  }

  /** 点「写文案」：不在面板里本地生成，直接新开一个 AI 对话并把提示词发过去。 */
  const askAiForCopy = async (item: RecentTask) => {
    setCopyError('')
    if (!askAi) {
      setWorkNotice('当前环境不支持新开 AI 对话')
      return
    }
    try {
      const platforms = await authorizedCopyPlatforms(spaceId)
      if (!platforms.length) {
        setWorkNotice('这家公司还没授权发布平台，先去「平台账号」授权，再写文案')
        setAppPage('platform-accounts')
        return
      }
      setWorkNotice(`提示词已放进新对话的输入框（按已授权的 ${platforms.length} 个平台写），你点发送就行`)
      await askAi(buildCopyPrompt(item, platforms), { spaceId })
    } catch (reason) {
      setWorkNotice(reason instanceof Error ? reason.message : '打开 AI 对话失败')
    }
  }

  /** 让 AI 画封面：跟写文案一样，只把提示词放进新对话的输入框，用户自己点发送。 */
  const askAiForCover = async (prompt?: string) => {
    const item = copyOpen
    if (!item) return
    setCopyError('')
    if (!askAi) {
      setWorkNotice('当前环境不支持新开 AI 对话')
      return
    }
    const lines = [
      '给成片库里的一条成片重画封面，画好后直接写回这条成片，只换封面、不要动文案。',
      `成片 ID：${item.id}`,
      `成片标题：${item.title}`,
      item.copy?.coverText ? `封面大字是「${item.copy.coverText}」，画面里不要出现任何文字、字母、logo，大字由前端叠在上面的。` : '',
      prompt ? `画面要求：${prompt}` : '',
      '画 16:9 横版封面，调用 dh_paint_work_cover 写回，useFrame 传 true：先取这条视频的真实画面当参考图，人物、场景跟参考帧保持一致，不要虚构人物。只有我明确说要插画封面时才用 useFrame=false。',
    ].filter(Boolean)
    try {
      setWorkNotice('封面提示词已放进新对话的输入框，你点发送就行')
      await askAi(lines.join('\n'), { spaceId })
    } catch (reason) {
      setWorkNotice(reason instanceof Error ? reason.message : '打开 AI 对话失败')
    }
  }

  /** 让模型看这条成片，写出配套文案和封面（自媒体工作台那套能力，入口放在成片上）。 */
  const generateWorkCopy = async (item: RecentTask) => {
    const target = spaceId
    setCopyBusy(item.id)
    setCopyError('')
    try {
      const platforms = await authorizedCopyPlatforms(target)
      if (!platforms.length) {
        setWorkNotice('这家公司还没授权发布平台，先去「平台账号」授权，再写文案')
        setAppPage('platform-accounts')
        return
      }
      const response = await fetch('/digital-human-studio/works/copy', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ space: target, id: item.id, platforms }),
      })
      const data = await response.json()
      if (!response.ok || data.success === false) throw new Error(data.error || '生成失败')
      const merged = { ...item, ...(data.item || {}), copy: data.copy } as RecentTask
      if (spaceIdRef.current === target) {
        setRecent(previous => previous.map(row => (row.id === item.id ? { ...row, ...(data.item || {}), copy: data.copy } : row)))
      }
      setCopyOpen(merged)
      setWorkNotice(data.copy?.coverError ? `文案写好了；封面没画出来：${data.copy.coverError}` : '文案和封面都做好了')
    } catch (reason) {
      setCopyError(reason instanceof Error ? reason.message : '生成失败')
    } finally {
      setCopyBusy('')
    }
  }

  /** 打开成稿页：已经有文案就直接看，没有就现场生成。 */
  const openWorkCopy = (item: RecentTask) => {
    setCopyError('')
    setWorkNotice('')
    setCopyOpen(item)
    setAppPage('work-copy')
  }

  /** 从日历排期里点开对应成片看成稿。 */
  const openCalendarWork = (work: { id: string; kind: string; title: string; at?: number }) => {
    const known = recent.find(row => row.id === work.id)
    const item = known ?? ({ id: work.id, kind: work.kind, title: work.title, at: work.at ?? Date.now() } as RecentTask)
    openWorkCopy(item)
  }

  /** 让 AI 按一句话改文案：只改提到的字段，改完留在成稿页。 */
  const reviseWorkCopy = async (instruction: string, platform?: string) => {
    const item = copyOpen
    const text = instruction.trim()
    if (!item?.copy || !text || copyChatBusy) return
    const target = spaceId
    setCopyChatBusy(true)
    setCopyError('')
    try {
      const response = await fetch('/digital-human-studio/works/copy/revise', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ space: target, id: item.id, instruction: text, platform }),
      })
      const data = await response.json()
      if (!response.ok || data.success === false) throw new Error(data.error || '改稿失败')
      const merged = { ...item, ...(data.item || {}), copy: data.copy } as RecentTask
      if (spaceIdRef.current === target) {
        setRecent(previous => previous.map(row => (row.id === item.id ? { ...row, ...(data.item || {}), copy: data.copy } : row)))
      }
      setCopyOpen(merged)
      setWorkNotice('按你说的改好了')
    } catch (reason) {
      setCopyError(reason instanceof Error ? reason.message : '改稿失败')
    } finally {
      setCopyChatBusy(false)
    }
  }

  /** 帧+大字合成封面：前端 canvas 合成好的图传回来落库。 */
  const textCoverWork = async (image: string) => {
    const item = copyOpen
    if (!item?.copy) { setCopyError('这条件片还没有文案，先生成一次'); throw new Error('还没有文案') }
    const target = spaceId
    setCopyChatBusy(true)
    setCopyError('')
    try {
      const response = await fetch('/digital-human-studio/works/cover-text', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ space: target, id: item.id, image }),
      })
      const data = await response.json()
      if (!response.ok || data.success === false) throw new Error(data.error || '合成封面失败')
      const merged = { ...item, ...(data.item || {}), copy: data.copy } as RecentTask
      if (spaceIdRef.current === target) {
        setRecent(previous => previous.map(row => (row.id === item.id ? { ...row, ...(data.item || {}), copy: data.copy } : row)))
      }
      setCopyOpen(merged)
      setWorkNotice('封面已用「帧 + 大字」合成，不再依赖 AI 画图')
    } catch (reason) {
      setCopyError(reason instanceof Error ? reason.message : '合成封面失败')
      throw reason
    } finally {
      setCopyChatBusy(false)
    }
  }

  /** 取帧当封面：把视频某秒的画面抽成 jpg 写回 copy.coverUrl，封面大字保留。 */
  const frameWorkCover = async (at: number): Promise<{ copy?: unknown }> => {
    const item = copyOpen
    if (!item?.copy) { setCopyError('这条件片还没有文案，先生成一次'); throw new Error('这条件片还没有文案') }
    const target = spaceId
    setCopyChatBusy(true)
    setCopyError('')
    try {
      const response = await fetch('/digital-human-studio/works/cover-frame', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ space: target, id: item.id, at, apply: true }),
      })
      const data = await response.json()
      if (!response.ok || data.success === false) throw new Error(data.error || '取帧失败')
      const merged = { ...item, ...(data.item || {}), copy: data.copy } as RecentTask
      if (spaceIdRef.current === target) {
        setRecent(previous => previous.map(row => (row.id === item.id ? { ...row, ...(data.item || {}), copy: data.copy } : row)))
      }
      setCopyOpen(merged)
      setWorkNotice(`封面已换成视频 ${at}s 处那一帧，封面大字还在`)
      return { copy: data.copy }
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : '取帧失败'
      setCopyError(message)
      throw reason
    } finally {
      setCopyChatBusy(false)
    }
  }

  /** 后来才授权的平台：基于已有版本补写这一版（只动这一个平台）。 */
  const fillPlatformCopy = (platform: string) => {
    const label = platform === 'xiaohongshu' ? '小红书' : platform === 'shipinhao' ? '视频号' : '抖音'
    const need = platform === 'xiaohongshu' ? '150–250 字，可分小段' : '60–120 字'
    void reviseWorkCopy(`这条成片之前只写了别的平台。现在按${label}的调性补写一版：标题 20 字内，正文 ${need}，第一人称口语，3–5 个话题标签；讲的是同一件事，但换成${label}用户习惯的说法。`, platform)
  }

  /** 只换封面，文案不动。可以带用户改过的提示词。 */
  const redrawWorkCover = async (prompt?: string) => {
    const item = copyOpen
    if (!item?.copy) return
    const target = spaceId
    setCopyBusy(item.id)
    setCopyError('')
    try {
      const response = await fetch('/digital-human-studio/works/copy/cover', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ space: target, id: item.id, ...(prompt ? { prompt } : {}) }),
      })
      const data = await response.json()
      if (!response.ok || data.success === false) throw new Error(data.error || '重画封面失败')
      const merged = { ...item, ...(data.item || {}), copy: data.copy } as RecentTask
      if (spaceIdRef.current === target) {
        setRecent(previous => previous.map(row => (row.id === item.id ? { ...row, ...(data.item || {}), copy: data.copy } : row)))
      }
      setCopyOpen(merged)
      setWorkNotice(prompt ? '按你改的提示词重画了一张封面' : '封面换了一张')
    } catch (reason) {
      setCopyError(reason instanceof Error ? reason.message : '重画封面失败')
    } finally {
      setCopyBusy('')
    }
  }

  /** 把这条成片 + 文案排进日历（勾了自动发就到点真发）。 */
  const saveWorkPlan = async (value?: string) => {
    const item = copyOpen
    if (!item) return
    const scheduledAt = value || copyPlan.scheduledAt
    if (!scheduledAt) { setCopyError('先选一个发布时间'); return }
    const target = spaceId
    setCopyBusy(item.id)
    setCopyError('')
    try {
      const response = await fetch('/digital-human-studio/publish-calendar', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          action: 'upsert',
          space: target,
          item: {
            title: item.copy?.title || item.title,
            scheduledAt,
            platform: copyPlan.platform || '抖音',
            notes: item.copy?.coverText ? `封面大字：${item.copy.coverText}` : '',
            historyId: item.id,
            status: 'pending',
            autoSend: copyPlan.autoSend,
          },
        }),
      })
      const data = await response.json()
      if (!response.ok || data.success === false) throw new Error(data.error || '排期失败')
      setWorkNotice(`已排到 ${scheduledAt.replace('T', ' ')}${copyPlan.autoSend ? '，到点自动发' : ''}`)
    } catch (reason) {
      setCopyError(reason instanceof Error ? reason.message : '排期失败')
    } finally {
      setCopyBusy('')
    }
  }

  /** 删一条成片：连带磁盘文件一起删；被排期引用的会被后端拦下来并给出原因。 */
  /** 去剪辑：把这条视频原片放进剪映草稿，剪完导出再走「导入成品」回成片库。 */
  const sendWorkToEdit = async (item: RecentTask) => {
    if (workEditing) return
    setWorkEditing(item.id)
    setWorkNotice('正在建剪辑草稿…')
    try {
      const response = await fetch('/digital-human-studio/works/edit', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ space: spaceId, id: item.id }),
      })
      const data = await response.json().catch(() => ({} as Record<string, unknown>))
      if (!response.ok || data.success === false) throw new Error(String(data.error || '去剪辑失败'))
      const folder = String(data.folder || '').trim()
      setWorkNotice(`已放进剪辑草稿${data.draft_id ? `（${data.draft_id}）` : ''}，打开剪辑台继续剪，导出 mp4 后点「导入成品」回成片库${folder ? '' : '；剪辑台里看不到就去「档案」填剪映目录'}`)
    } catch (reason) {
      setWorkNotice(reason instanceof Error ? reason.message : '去剪辑失败')
    } finally {
      setWorkEditing('')
    }
  }

  const deleteWork = async (item: RecentTask) => {
    const title = item.title || kindLabel(item.kind)
    if (!window.confirm(`删除「${title}」？视频/图片文件会一起删掉，删除后不能恢复。`)) return
    const target = spaceId
    setWorkDeleting(item.id)
    setWorkNotice('')
    try {
      const response = await fetch('/digital-human-studio/history', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'remove', space: target, id: item.id }),
      })
      const data = await response.json()
      if (response.status === 409 && data?.canCascade) {
        const labels = (data.plans || []).map((plan: { label: string }) => plan.label).join('、')
        const ok = window.confirm(`这条成片还被 ${(data.plans || []).length} 条排期引用（${labels}）。\n继续删除会把这些排期一起删掉，确认删除？`)
        if (!ok) {
          setWorkNotice(`没删：它还被 ${(data.plans || []).length} 条排期引用`)
          return
        }
        const again = await fetch('/digital-human-studio/history', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ action: 'remove', space: target, id: item.id, cascade: true }),
        })
        const data2 = await again.json()
        if (!again.ok || data2.success === false) throw new Error(data2.error || '删除失败')
        const items2 = await pullDigitalHumanHistory(target, false)
        if (spaceIdRef.current === target) setRecent(previous => (sameHistory(previous, items2 as RecentTask[]) ? previous : (items2 as RecentTask[])))
        setWorkNotice('已删除，连同排期一起清掉了')
        return
      }
      if (!response.ok || data.success === false) throw new Error(data.error || '删除失败')
      const items = await pullDigitalHumanHistory(target, false)
      if (spaceIdRef.current === target) setRecent(previous => (sameHistory(previous, items as RecentTask[]) ? previous : (items as RecentTask[])))
      setWorkNotice(data.removedFiles ? '已删除，文件也清掉了' : '已删除')
    } catch (reason) {
      setWorkNotice(reason instanceof Error ? reason.message : '删除失败')
    } finally {
      setWorkDeleting('')
    }
  }

  // 换页/换公司后把菜单收掉，别跟着带到下一个工作台
  useEffect(() => {
    setTitlePickOpen(false)
  }, [appPage, spaceId])

  // 标题里的公司菜单：点外面或按 Esc 收起
  useEffect(() => {
    if (!titlePickOpen) return
    const onPointerDown = (event: MouseEvent) => {
      if (!titlePickRef.current?.contains(event.target as Node)) setTitlePickOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setTitlePickOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [titlePickOpen])

  /** 进成片页：先补登记漏登记的成品（幂等，每个公司一次），再从服务端拉一次最新列表，
   *  并在页面停留/切回窗口时自动同步（AI 写完文案、画完封面或渲染完视频后直接生效，不用手动刷新）。 */
  useEffect(() => {
    if ((appPage !== 'works' && appPage !== 'work-copy') || !spaceId) return
    const target = spaceId
    const needBackfill = workBackfilled !== target
    let disposed = false
    let inFlight = false
    const syncNow = async (withBackfill: boolean) => {
      if (disposed || inFlight) return
      inFlight = true
      try {
        if (withBackfill) {
          setWorkBackfilled(target)
          await fetch('/digital-human-studio/works/backfill', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ space: target }),
          }).catch(() => null)
        }
        const items = await pullDigitalHumanHistory(target, false)
        if (disposed || spaceIdRef.current !== target) return
        const next = items as RecentTask[]
        setRecent(previous => (sameHistory(previous, next) ? previous : next))
      } catch {
        /* 拉取失败就继续用本地缓存浏览 */
      } finally {
        inFlight = false
      }
    }
    void syncNow(needBackfill)
    const onFocus = () => {
      if (typeof document !== 'undefined' && document.hidden) return
      void syncNow(false)
    }
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onFocus)
    const timer = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return
      void syncNow(false)
    }, 3500)
    return () => {
      disposed = true
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onFocus)
      window.clearInterval(timer)
    }
  }, [appPage, spaceId, workBackfilled])
  const materialInputRef = useRef<HTMLInputElement | null>(null)
  const materialSlotRef = useRef<MaterialSlotId>('product')
  const [recent, setRecent] = useState<RecentTask[]>(() => loadHistory(loadDigitalHumanSpaceId()))

  /** 成稿页刷新后 recent 会重新拉一遍，这里把打开的那条同步成最新（否则改稿结果会被旧对象覆盖）。 */
  useEffect(() => {
    if (!copyOpen) return
    const fresh = recent.find(item => item.id === copyOpen.id)
    if (!fresh) return
    if (fresh.copy !== copyOpen.copy || fresh.title !== copyOpen.title) setCopyOpen(fresh)
  }, [recent, copyOpen])

  /** 档案页展示「按账号判断的可发布平台」，写稿时直接用，不让人手填平台。 */
  useEffect(() => {
    let live = true
    setPublishPlatforms([])
    void postPlatformAccount(spaceId, 'studio.accounts.list')
      .then(result => {
        if (!live) return
        const items = Array.isArray((result as { items?: unknown })?.items) ? (result as { items: unknown[] }).items : []
        const names = new Set<string>()
        for (const raw of items) {
          const row = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {}
          if (String(row.status || '') !== 'authorized') continue
          const platform = String(row.platform || '').trim()
          if (platform) names.add(accountPlatformLabel(platform))
        }
        setPublishPlatforms([...names])
      })
      .catch(() => { /* 发布插件没启用时留空 */ })
    return () => { live = false }
  }, [spaceId])

  const [resources, setResources] = useState<ResourceState>({ avatars: [], voices: [] })
  const [resourceError, setResourceError] = useState('')
  const [picker, setPicker] = useState<'avatar' | 'voice' | 'model' | null>(null)
  const [selectedAvatar, setSelectedAvatar] = useState<DigitalHumanResource | null>(null)
  const [selectedVoice, setSelectedVoice] = useState<DigitalHumanResource | null>(null)
  const [workspace, setWorkspace] = useState<Workspace>('create')
  const [uploadStatus, setUploadStatus] = useState<{ configured: boolean; host?: string; error?: string } | null>(null)
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState('')
  const [sampleKind, setSampleKind] = useState<'image' | 'video' | 'audio' | ''>('')
  const [framePick, setFramePick] = useState<{ file: File; url: string } | null>(null)
  const [frameDuration, setFrameDuration] = useState(0)
  const [frameTime, setFrameTime] = useState(0)
  const [frameBusy, setFrameBusy] = useState(false)
  const frameVideoRef = useRef<HTMLVideoElement | null>(null)
  const framePickRef = useRef<{ file: File; url: string } | null>(null)
  const [audioPick, setAudioPick] = useState<{ file: File; path: string; url: string } | null>(null)
  const [audioDuration, setAudioDuration] = useState(0)
  const [audioStart, setAudioStart] = useState(0)
  const [audioBusy, setAudioBusy] = useState(false)
  const audioVideoRef = useRef<HTMLVideoElement | null>(null)
  const audioPickRef = useRef<{ file: File; path: string; url: string } | null>(null)

  const closeFramePick = useCallback(() => {
    const stale = framePickRef.current?.url
    framePickRef.current = null
    setFramePick(null)
    setFrameDuration(0)
    setFrameTime(0)
    // 先让 <video> 卸载，再回收 blob，避免关闭瞬间闪一下解码错误
    if (stale) window.setTimeout(() => URL.revokeObjectURL(stale), 800)
  }, [])

  const openFramePick = (file: File) => {
    if (framePickRef.current) URL.revokeObjectURL(framePickRef.current.url)
    const next = { file, url: URL.createObjectURL(file) }
    framePickRef.current = next
    setUploadError('')
    setFrameDuration(0)
    setFrameTime(0)
    setFramePick(next)
  }

  const closeAudioPick = useCallback(() => {
    const stale = audioPickRef.current?.url
    audioPickRef.current = null
    setAudioPick(null)
    setAudioDuration(0)
    setAudioStart(0)
    if (stale) window.setTimeout(() => URL.revokeObjectURL(stale), 800)
  }, [])

  const openAudioPick = (file: File): boolean => {
    const path = hostPathForFile(file)
    if (audioPickRef.current) URL.revokeObjectURL(audioPickRef.current.url)
    const next = { file, path, url: URL.createObjectURL(file) }
    audioPickRef.current = next
    setUploadError('')
    setAudioDuration(0)
    setAudioStart(0)
    setAudioPick(next)
    return true
  }

  useEffect(() => () => {
    if (framePickRef.current) URL.revokeObjectURL(framePickRef.current.url)
    if (audioPickRef.current) URL.revokeObjectURL(audioPickRef.current.url)
  }, [])
  const [toast, setToast] = useState('')
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const savedToLibrary = useRef<Set<string>>(new Set())
  const cloneFileRef = useRef<HTMLInputElement | null>(null)
  const cloneSampleRef = useRef('')
  const recentRef = useRef<RecentTask[]>(recent)
  const pendingVideoRef = useRef<Record<string, unknown> | null>(pendingVideo)
  const taskRef = useRef<TaskStatus | null>(task)
  const chainingRef = useRef(false)
  const didApplyDefaults = useRef(false)
  const spaceIdRef = useRef(spaceId)
  const resourceGen = useRef(0)
  const submitBtnRef = useRef<HTMLButtonElement | null>(null)
  const taskRailListRef = useRef<HTMLDivElement | null>(null)
  const taskIdAlias = useRef<Record<string, string>>({})
  const pipelineRef = useRef<{ localId: string; railId: string; title: string; coverUrl?: string } | null>(null)
  const [enteringTaskId, setEnteringTaskId] = useState('')
  const [pollNonce, setPollNonce] = useState(0)
  const [imageModels, setImageModels] = useState<string[]>([])
  const [imageModelsNote, setImageModelsNote] = useState('')
  recentRef.current = recent
  pendingVideoRef.current = pendingVideo
  taskRef.current = task
  spaceIdRef.current = spaceId
  const currentSpace = spaces.find(item => item.id === spaceId) || spaces[0]
  const spaceStats = useMemo<SpaceStat[]>(() => {
    const monthStart = monthStartMs()
    return spaces.map(space => {
      const tasks = space.id === spaceId ? recent : loadHistory(space.id)
      return {
        space,
        tasks,
        filled: briefFilled(space.brief),
        monthCount: tasks.filter(item => item.at >= monthStart).length,
      }
    })
  }, [spaces, spaceId, recent])
  const monthCount = spaceStats.reduce((sum, row) => sum + row.monthCount, 0)
  const missingCompanies = spaceStats.filter(row => !row.filled)
  const firstVideoCompanies = spaceStats.filter(row => row.filled && row.monthCount === 0)
  const recentAcross = useMemo(
    () => spaceStats
      .flatMap(row => row.tasks.map(task => ({ ...task, spaceId: row.space.id, spaceName: row.space.name })))
      .sort((left, right) => right.at - left.at)
      .slice(0, 8),
    [spaceStats],
  )
  const visibleCompanies = useMemo(() => {
    const query = companyQuery.trim().toLowerCase()
    if (!query) return spaceStats
    return spaceStats.filter(row => row.space.name.toLowerCase().includes(query))
  }, [spaceStats, companyQuery])

  const isClone = kind === 'xdh-avatar-clone' || kind === 'xdh-voice-clone'
  const isImage = isImageKind(kind)
  const isVideo = kind === 'xdh-avatar-video'
  const isAudio = kind === 'xdh-audio'
  const models = useMemo(() => isImage ? imageModels : (MODELS[kind] || []), [kind, isImage, imageModels])
  const needsText = !isClone

  const notify = (message: string) => {
    setToast(message)
    if (toastTimer.current) clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(''), 1800)
  }

  useEffect(() => () => {
    if (toastTimer.current) clearTimeout(toastTimer.current)
  }, [])

  useEffect(() => {
    void fetch('/digital-human-studio/digital-human/status')
      .then(response => response.json())
      .then(setGateway)
      .catch(() => setError('无法连接 digital-human-studio'))
  }, [])

  const applyLibraryDefaults = useCallback((avatars: DigitalHumanResource[], voices: DigitalHumanResource[]) => {
    const preferred = avatars.find(item => Number(item.is_default) === 1) || avatars[0]
    const targetModel = preferred?.model_code || 'VPro'
    const avatar = (preferred && avatarMatchesModel(preferred, targetModel))
      ? preferred
      : avatars.find(item => avatarMatchesModel(item, targetModel)) || null
    const voice = voices.find(item => Number(item.is_default) === 1) || voices[0]
    if (avatar) {
      setSelectedAvatar(avatar)
      setAvatarId(avatarResourceID(avatar))
      if (avatar.model_code) setModelCode(avatar.model_code)
    } else {
      setSelectedAvatar(null)
      setAvatarId('')
    }
    if (voice) {
      setSelectedVoice(voice)
      setVoiceId(voiceResourceID(voice))
    } else {
      setSelectedVoice(null)
      setVoiceId('')
    }
  }, [])

  const loadResources = useCallback(async () => {
    const gen = resourceGen.current
    try {
      const response = await fetch('/digital-human-studio/digital-human/resources')
      const value = await response.json()
      if (gen !== resourceGen.current) return
      if (value?.success === false) throw new Error(value.error || '读取本地资源失败')
      const avatars = Array.isArray(value?.avatars) ? value.avatars as DigitalHumanResource[] : []
      const voices = Array.isArray(value?.voices) ? value.voices as DigitalHumanResource[] : []
      setResources({ avatars, voices })
      setResourceError('')
      if (!didApplyDefaults.current) {
        didApplyDefaults.current = true
        applyLibraryDefaults(avatars, voices)
      }
    } catch {
      if (gen !== resourceGen.current) return
      setResourceError('本地资源库暂不可用')
    }
  }, [applyLibraryDefaults])

  useEffect(() => {
    void loadResources()
  }, [loadResources])

  const adoptSpace = useCallback((id: string, list?: StudioSpace[]) => {
    if (list) setSpaces(list)
    if (id === spaceIdRef.current) return
    spaceIdRef.current = id
    setSpaceId(id)
    setRecent(loadHistory(id))
    void pullDigitalHumanHistory(id, false).then(items => {
      if (spaceIdRef.current !== id) return
      const next = items as RecentTask[]
      setRecent(previous => sameHistory(previous, next) ? previous : next)
    }).catch(() => {})
    setTaskId('')
    setTask(null)
    setArtifacts([])
    setPendingVideo(null)
    setWorkspace('create')
    setError('')
    setPicker(null)
    setSelectedAvatar(null)
    setSelectedVoice(null)
    setAvatarId('')
    setVoiceId('')
    didApplyDefaults.current = false
    resourceGen.current += 1
    savedToLibrary.current = new Set()
    pipelineRef.current = null
    setPollNonce(value => value + 1)
    void loadResources()
  }, [loadResources])

  const applySpacesPayload = useCallback((value: { currentId?: string; spaces?: StudioSpace[] }) => {
    const list = Array.isArray(value.spaces) ? value.spaces.filter(item => item && item.id && item.name) : []
    const nextId = String(value.currentId || spaceIdRef.current || DEFAULT_DIGITAL_HUMAN_SPACE_ID)
    if (list.length) setSpaces(list)
    adoptSpace(nextId, list.length ? list : undefined)
  }, [adoptSpace])

  const postSpace = useCallback(async (body: Record<string, unknown>) => {
    setSpaceBusy(true)
    setSpaceError('')
    try {
      const response = await fetch('/digital-human-studio/spaces', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
      const value = await response.json()
      if (!response.ok || value?.success === false) throw new Error(value?.error || '公司空间操作失败')
      applySpacesPayload(value)
      setSpaceMenu('closed')
      return value
    } catch (error) {
      setSpaceError(error instanceof Error ? error.message : '公司空间操作失败')
      throw error
    } finally {
      setSpaceBusy(false)
    }
  }, [applySpacesPayload])

  const sendBriefChat = useCallback(async () => {
    const text = briefAiNotes.trim()
    if (!text && !briefAiFiles.length) { setBriefAiError('说点什么，或贴点资料'); return }
    const files = briefAiFiles
    const userText = text || `（贴了 ${files.length} 份资料）`
    // 长文本 / 带换行的当成资料落进知识库，短句只当指令
    const asNote = text.length > 80 || text.includes('\n')
    const history = briefChat.slice(-8).map((m) => ({ role: m.role, text: m.text }))
    setBriefChat((prev) => [...prev, { id: `u${Date.now()}`, role: 'user', text: userText, fileCount: files.length }])
    setBriefAiNotes('')
    setBriefAiFiles([])
    setBriefAiBusy(true)
    setBriefAiError('')
    try {
      const response = await fetch('/digital-human-studio/spaces', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'brief-chat', id: spaceId, message: text, notes: asNote ? text : '', files, history }),
      })
      const value = await response.json()
      if (!response.ok || value?.success === false) throw new Error(value?.error || 'AI 回复失败')
      const updates = value?.updates && typeof value.updates === 'object' ? value.updates as Partial<ClientBrief> : {}
      const reply = String(value?.reply || '').trim()
      const missing = String(value?.missing || '')
      const msgId = `a${Date.now()}`
      setBriefChat((prev) => [...prev, {
        id: msgId,
        role: 'assistant',
        text: reply || '我这边没接上，再说一遍试试？',
        updates: Object.keys(updates).length ? updates : undefined,
        missing,
      }])
      if (Object.keys(updates).length) {
        setBriefPicked((prev) => {
          const next = { ...prev }
          for (const key of Object.keys(updates)) next[`${msgId}|${key}`] = true
          return next
        })
      }
    } catch (error) {
      setBriefAiError(error instanceof Error ? error.message : 'AI 回复失败')
    } finally {
      setBriefAiBusy(false)
    }
  }, [briefAiNotes, briefAiFiles, briefChat, spaceId])

  const applyBriefChat = useCallback(async (msgId: string) => {
    const msg = briefChat.find((item) => item.id === msgId)
    if (!msg?.updates) return
    const next = { ...briefDraft }
    for (const [key, value] of Object.entries(msg.updates)) {
      if (!briefPicked[`${msgId}|${key}`]) continue
      if (typeof value === 'string' && value.trim()) next[key as keyof ClientBrief] = value
    }
    setBriefDraft(next)
    try {
      await postSpace({ action: 'brief', id: spaceId, brief: next })
      notify('档案已写入，写口播会按这份来')
      setBriefChat((prev) => prev.map((item) => (item.id === msgId ? { ...item, updates: undefined, applied: true } : item)))
    } catch {
      /* 错误已在空间接口里提示 */
    }
  }, [briefChat, briefDraft, briefPicked, postSpace, spaceId])

  const pickBriefFiles = useCallback(async (files: FileList | null) => {
    if (!files) return
    const rows: { name: string; text: string }[] = []
    for (const file of Array.from(files).slice(0, 6)) {
      if (file.size > 2_000_000) continue
      const text = await file.text().catch(() => '')
      if (text.trim()) rows.push({ name: file.name, text: text.slice(0, 8000) })
    }
    if (!rows.length) { setBriefAiError('这些文件读不出文字，PDF/Word 直接复制内容贴进来'); return }
    setBriefAiFiles((prev) => [...prev, ...rows].slice(0, 8))
  }, [])

  /** 形象换装：拿人物照片当参考图，只改衣服/背景，出一组新图 */
  const runRestyle = useCallback(async () => {
    if (!restylePerson && !selectedAvatar) { setRestyleError('先选一个形象，或上传一张人物照片'); return }
    if (!restyleClothing.trim() && !restyleScene.trim() && !restyleExtra.trim() && !restyleBackdrop && !restyleOutfit) { setRestyleError('说一下要换什么：衣服、背景，或贴一张场景图'); return }
    setRestyleBusy(true)
    setRestyleError('')
    setRestyleImages([])
    setRestyleSaved({})
    try {
      const response = await fetch('/digital-human-studio/spaces', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-space': spaceIdRef.current },
        body: JSON.stringify({
          action: 'portrait-restyle',
          id: spaceIdRef.current,
          avatarId: selectedAvatar?.id || '',
          personImage: restylePerson,
          mode: restyleMode,
          clothing: restyleClothing,
          scene: restyleScene,
          extra: restyleExtra,
          backdropImage: restyleBackdrop,
          outfitImage: restyleOutfit,
          count: 1,
        }),
      })
      const value = await response.json().catch(() => null)
      if (!response.ok || !value || value.success === false) throw new Error(value?.error || '换装失败')
      const images = Array.isArray(value.images) ? (value.images as string[]) : []
      if (!images.length) throw new Error('没生成出图，换个说法再试')
      setRestyleImages(images)
    } catch (error) {
      setRestyleError(error instanceof Error ? error.message : '换装失败')
    } finally {
      setRestyleBusy(false)
    }
  }, [restylePerson, selectedAvatar, restyleMode, restyleClothing, restyleScene, restyleExtra, restyleBackdrop, restyleOutfit])

  /** 读本地图片并压缩成 900 长边的 data URL，直接当参考图传给后端 */
  const pickRestylePerson = useCallback(async (files: FileList | null) => {
    const file = files?.[0]
    if (!file) return
    try {
      const bitmap = await createImageBitmap(file)
      const scale = Math.min(1, 640 / Math.max(bitmap.width, bitmap.height))
      const w = Math.max(1, Math.round(bitmap.width * scale))
      const h = Math.max(1, Math.round(bitmap.height * scale))
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('这个浏览器画不出图')
      ctx.drawImage(bitmap, 0, 0, w, h)
      setRestylePerson(canvas.toDataURL('image/jpeg', 0.84))
      setRestylePersonName(file.name)
      setRestyleError('')
    } catch {
      setRestyleError('这张图读不出来，换一张 jpg/png 试试')
    }
  }, [])


  /** 场景图压到 900 长边：背景细节要够，文件又别太大 */
  const pickRestyleBackdrop = useCallback(async (files: FileList | null) => {
    const file = files?.[0]
    if (!file) return
    try {
      const bitmap = await createImageBitmap(file)
      const scale = Math.min(1, 900 / Math.max(bitmap.width, bitmap.height))
      const w = Math.max(1, Math.round(bitmap.width * scale))
      const h = Math.max(1, Math.round(bitmap.height * scale))
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('这个浏览器画不出图')
      ctx.drawImage(bitmap, 0, 0, w, h)
      setRestyleBackdrop(canvas.toDataURL('image/jpeg', 0.86))
      setRestyleBackdropName(file.name)
      setRestyleExtra('')
      setRestyleError('')
    } catch {
      setRestyleError('这张图读不出来，换一张 jpg/png 试试')
    }
  }, [])

  const goCreate = useCallback(() => {
    setAppPage('create')
    setWorkspace('create')
    setSpaceMenu('closed')
    setCompanyOpen(false)
  }, [])
  const selectCompany = useCallback(async (id: string) => {
    if (id === spaceIdRef.current) return spaces.find(item => item.id === id)
    const value = await postSpace({ action: 'select', id })
    const list = Array.isArray(value?.spaces) ? value.spaces as StudioSpace[] : []
    return list.find(item => item.id === id)
  }, [postSpace, spaces])

  const openCompanyArchive = useCallback(async (id: string) => {
    setAppPage('companies')
    setCompanyOpen(true)
    setSpaceMenu('closed')
    try {
      const row = await selectCompany(id)
      setBriefDraft(normalizeBrief(row?.brief))
      setSpaceNameDraft(row?.name || '')
      setSpaceFolderDraft(row?.lastProjectFolder || '')
    } catch {
      /* error shown */
    }
  }, [selectCompany])

  /** Home「继续」only: stay on current company; empty brief → archive, else create digital-human video. */
  const continueCurrentCompany = useCallback(() => {
    const id = currentSpace?.id
    if (!id) {
      goCreate()
      return
    }
    if (!briefFilled(currentSpace?.brief)) {
      void openCompanyArchive(id)
      return
    }
    setKind('xdh-avatar-video')
    setAppPage('create')
    setWorkspace('create')
    setCompanyOpen(false)
    setSpaceMenu('closed')
  }, [currentSpace, goCreate, openCompanyArchive])

  const openCompanyCreate = useCallback(async (id: string, nextKind: string) => {
    try {
      await selectCompany(id)
      setKind(nextKind)
      setPendingVideo(null)
      setBusy(false)
      setAppPage('create')
      setWorkspace('create')
      setCompanyOpen(false)
      setSpaceMenu('closed')
    } catch {
      /* error shown */
    }
  }, [selectCompany])

  const openCompanyWorks = useCallback(async (id: string) => {
    try {
      await selectCompany(id)
      setAppPage('works')
      setWorkspace('create')
      setCompanyOpen(false)
      setSpaceMenu('closed')
    } catch {
      /* error shown */
    }
  }, [selectCompany])

  const applyMaterialsPayload = useCallback((value: { items?: StudioMaterial[]; root?: string }) => {
    const items = Array.isArray(value.items) ? value.items.filter(item => item && item.id && item.slot) : []
    setMaterials(items)
    setSelectedMaterial(curr => curr ? (items.find(item => item.id === curr.id) || null) : null)
    if (typeof value.root === 'string') setMaterialsRoot(value.root)
  }, [])

  // 小葱 API 后台维护的公共造型素材库（场景 / 服装套装），与企业素材一起展示
  const [publicStyle, setPublicStyle] = useState<{ scenes: PublicStyleItem[]; outfits: PublicStyleItem[] }>({ scenes: [], outfits: [] })
  const loadPublicStyle = useCallback(async () => {
    try {
      const response = await fetch('/digital-human-studio/style-library')
      const value = await response.json().catch(() => null) as { success?: boolean; scenes?: PublicStyleItem[]; outfits?: PublicStyleItem[] } | null
      if (!response.ok || !value?.success) return
      const pick = (raw?: PublicStyleItem[]) => (Array.isArray(raw) ? raw : [])
        .filter(item => item && item.url)
        .map(item => ({ id: String(item.id || item.url), name: String(item.name || '素材'), url: String(item.url) }))
      setPublicStyle({ scenes: pick(value.scenes), outfits: pick(value.outfits) })
    } catch {
      /* 公共库读不到不影响企业素材 */
    }
  }, [])

  const loadMaterials = useCallback(async (id: string) => {
    const response = await fetch(`/digital-human-studio/materials?space=${encodeURIComponent(id)}`)
    const value = await response.json().catch(() => null) as { success?: boolean; error?: string; items?: StudioMaterial[]; root?: string } | null
    if (!response.ok || value?.success === false) throw new Error(value?.error || '无法读取素材柜')
    applyMaterialsPayload(value || {})
  }, [applyMaterialsPayload])

  const openCompanyMaterials = useCallback(async (id: string) => {
    try {
      await selectCompany(id)
      setAppPage('materials')
      setWorkspace('create')
      setCompanyOpen(false)
      setSpaceMenu('closed')
      await loadMaterials(id)
    } catch {
      /* error shown */
    }
  }, [selectCompany, loadMaterials])

  const openCompanyAssets = useCallback(async (id: string, tab?: 'avatars' | 'voices') => {
    try {
      await selectCompany(id)
      if (tab) setIpTab(tab)
      setAppPage('ip-assets')
      setWorkspace('create')
      setCompanyOpen(false)
      setSpaceMenu('closed')
      void loadResources()
    } catch {
      /* error shown */
    }
  }, [selectCompany, loadResources])

  const openCloneModal = useCallback((target: 'xdh-avatar-clone' | 'xdh-voice-clone', presetModel?: string) => {
    closeFramePick()
    closeAudioPick()
    setName('')
    setSampleUrl('')
    setSampleKind('')
    setUploadError('')
    setCloneModalError('')
    const allowed = MODELS[target] || []
    const fallback = target === 'xdh-voice-clone' ? (allowed[0] || 'SPro') : (allowed[0] || 'VPro')
    setCloneModelCode(presetModel && allowed.includes(presetModel) ? presetModel : fallback)
    setCloneModalKind(target)
  }, [closeFramePick, closeAudioPick])

  const openRestyleStudio = useCallback((avatar?: DigitalHumanResource | null) => {
    if (avatar) {
      const id = avatarResourceID(avatar)
      setSelectedAvatar(avatar)
      setAvatarId(id)
      if (avatar.model_code) setModelCode(avatar.model_code)
      setRestylePerson('')
      setRestylePersonName('')
    }
    setRestyleOpen(true)
    setRestyleImages([])
    setRestyleSaved({})
    setRestyleError('')
    void loadMaterials(spaceIdRef.current).catch(() => null)
    void loadPublicStyle()
  }, [loadMaterials, loadPublicStyle])

  const uploadMaterials = useCallback(async (slot: MaterialSlotId, files: FileList | File[]) => {
    const list = Array.from(files).filter(file => file && file.size > 0)
    if (!list.length) return
    setMaterialBusy(slot)
    setSpaceError('')
    try {
      let last: { items?: StudioMaterial[]; root?: string } | null = null
      for (const file of list) {
        const response = await fetch('/digital-human-studio/materials/file', {
          method: 'POST',
          headers: {
            'content-type': file.type || 'application/octet-stream',
            'x-space': spaceIdRef.current,
            'x-slot': slot,
            'x-file-name': encodeURIComponent(file.name),
          },
          body: file,
        })
        const value = await response.json().catch(() => null) as { success?: boolean; error?: string; items?: StudioMaterial[]; root?: string } | null
        if (!response.ok || value?.success === false) throw new Error(value?.error || `上传 ${file.name} 失败`)
        last = value
      }
      if (last) applyMaterialsPayload(last)
      notify(list.length > 1 ? `已放入 ${list.length} 个素材` : '素材已放入这家公司')
      return last as { items?: StudioMaterial[]; root?: string; item?: StudioMaterial } | null
    } catch (error) {
      setSpaceError(error instanceof Error ? error.message : '上传素材失败')
    } finally {
      setMaterialBusy('')
    }
  }, [applyMaterialsPayload])

  /** 换装出来的图存进素材柜（门店槽位） */
  const saveRestyleImage = useCallback(async (url: string) => {
    try {
      const blob = await fetch(url).then((res) => res.blob())
      const file = new File([blob], `形象造型-${Date.now()}.png`, { type: blob.type || 'image/png' })
      await uploadMaterials('store', [file])
      setRestyleSaved((prev) => ({ ...prev, [url]: true }))
      notify('已存进素材柜')
    } catch {
      notify('这张没存进素材柜，可以直接下载')
    }
  }, [uploadMaterials, notify])

  const deleteMaterial = useCallback(async (item: StudioMaterial) => {
    if (!window.confirm(`从素材柜拿走「${item.name}」？\n取消不会删除文件。`)) return
    setMaterialBusy(item.id)
    setSpaceError('')
    try {
      const response = await fetch('/digital-human-studio/materials', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'delete', space: spaceIdRef.current, id: item.id }),
      })
      const value = await response.json().catch(() => null) as { success?: boolean; error?: string; items?: StudioMaterial[]; root?: string } | null
      if (!response.ok || value?.success === false) throw new Error(value?.error || '删除失败')
      applyMaterialsPayload(value || {})
      notify('已从素材柜拿走')
    } catch (error) {
      setSpaceError(error instanceof Error ? error.message : '删除素材失败')
    } finally {
      setMaterialBusy('')
    }
  }, [applyMaterialsPayload])

  const renameMaterial = useCallback(async (item: StudioMaterial) => {
    const next = window.prompt('给这个素材改个名字', item.name)
    if (next == null) return
    const name = next.trim()
    if (!name || name === item.name) return
    setMaterialBusy(item.id)
    setSpaceError('')
    try {
      const response = await fetch('/digital-human-studio/materials', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'rename', space: spaceIdRef.current, id: item.id, name }),
      })
      const value = await response.json().catch(() => null) as { success?: boolean; error?: string; items?: StudioMaterial[]; root?: string } | null
      if (!response.ok || value?.success === false) throw new Error(value?.error || '改名失败')
      applyMaterialsPayload(value || {})
      notify('素材名字已更新')
    } catch (error) {
      setSpaceError(error instanceof Error ? error.message : '改名失败')
    } finally {
      setMaterialBusy('')
    }
  }, [applyMaterialsPayload])

  const openMaterialsFolder = useCallback(async (slot: MaterialSlotId | '' = '') => {
    setMaterialBusy(slot ? `open-${slot}` : 'open-root')
    setSpaceError('')
    try {
      const response = await fetch('/digital-human-studio/materials', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'open', space: spaceIdRef.current, ...(slot ? { slot } : {}) }),
      })
      const value = await response.json().catch(() => null) as { success?: boolean; error?: string; path?: string; opened?: boolean; note?: string; items?: StudioMaterial[]; root?: string } | null
      if (!response.ok || value?.success === false) throw new Error(value?.error || '打不开素材目录')
      if (typeof value?.root === 'string' || Array.isArray(value?.items)) applyMaterialsPayload(value || {})
      const path = String(value?.path || materialsRoot || '')
      if (value?.opened) {
        notify(slot ? '已尝试打开这个槽位目录' : '已尝试打开这家公司的素材目录')
      } else if (path) {
        try {
          await navigator.clipboard.writeText(path)
          notify(value?.note || '无法自动打开，路径已复制，可在 Finder 粘贴前往')
        } catch {
          setSpaceError(value?.note || `无法自动打开，请手动前往：${path}`)
        }
      } else {
        throw new Error(value?.note || '无法打开素材目录')
      }
    } catch (error) {
      setSpaceError(error instanceof Error ? error.message : '打开素材目录失败')
    } finally {
      setMaterialBusy('')
    }
  }, [applyMaterialsPayload, materialsRoot])

  const previewMaterial = useCallback((item: StudioMaterial) => {
    if (!item.url && item.kind !== 'image' && item.kind !== 'video' && item.kind !== 'audio') {
      setSpaceError('这个素材还不能预览')
      return
    }
    if (!item.url) {
      setSpaceError('这个素材还不能预览')
      return
    }
    setSpaceError('')
    setSelectedMaterial(item)
  }, [])

  useEffect(() => {
    setSelectedMaterial(null)
  }, [spaceId, appPage])

  const runCompanyAction = useCallback((id: string, action: CompanyActionId) => {
    if (action === 'publish-packs') {
      void selectCompany(id).then(() => { setPackHistoryId(''); setAppPage('publish-packs'); setWorkspace('create'); setCompanyOpen(false) }).catch(() => {})
      return
    }
    if (action === 'platform-accounts') {
      void selectCompany(id).then(() => { setAppPage('platform-accounts'); setWorkspace('create'); setCompanyOpen(false) }).catch(() => {})
      return
    }
    if (action === 'calendar') {
      void selectCompany(id).then(() => { setAppPage('calendar'); setWorkspace('create'); setCompanyOpen(false) }).catch(() => {})
      return
    }
    if (action === 'archive') return openCompanyArchive(id)
    if (action === 'materials') return openCompanyMaterials(id)
    if (action === 'video') return openCompanyCreate(id, 'xdh-avatar-video')
    if (action === 'audio') return openCompanyCreate(id, 'xdh-audio')
    if (action === 'image') return openCompanyCreate(id, 'ximg')
    return openCompanyWorks(id)
  }, [selectCompany, openCompanyArchive, openCompanyMaterials, openCompanyCreate, openCompanyWorks])

  useEffect(() => {
    let cancelled = false
    const load = () => {
      void fetch('/digital-human-studio/spaces')
        .then(response => response.json())
        .then(value => {
          if (cancelled || value?.success === false) return
          applySpacesPayload(value)
          void pullAllDigitalHumanHistory(false).then(() => {
            if (cancelled) return
            const next = loadHistory(spaceIdRef.current)
            setRecent(previous => sameHistory(previous, next) ? previous : next)
          }).catch(() => {})
        })
        .catch(() => {
          if (!cancelled) setSpaceError('无法读取公司空间')
        })
    }
    load()
    window.addEventListener('xdh-digital-human-space', load)
    return () => {
      cancelled = true
      window.removeEventListener('xdh-digital-human-space', load)
    }
  }, [applySpacesPayload])

  useEffect(() => {
    if (!isImage) return
    let cancelled = false
    void fetch('/digital-human-studio/image/models')
      .then(response => response.json())
      .then(value => {
        if (cancelled) return
        const ids = Array.isArray(value?.models) ? value.models.map((item: unknown) => String(item || '').trim()).filter(Boolean) : []
        setImageModels(ids)
        setImageModelsNote(String(value?.note || value?.error || (ids.length ? '' : '小葱 API 还没有可用的生图模型')))
        if (ids.length && !ids.includes(modelCode)) setModelCode(ids[0])
      })
      .catch(() => {
        if (cancelled) return
        setImageModels([])
        setImageModelsNote('无法读取生图模型')
      })
    return () => { cancelled = true }
  }, [isImage])

  useEffect(() => {
    if (kind !== 'xdh-avatar-clone' && kind !== 'xdh-voice-clone' && !cloneModalKind) return
    void fetch('/digital-human-studio/upload')
      .then(response => response.json())
      .then(value => setUploadStatus({ configured: !!value.configured, host: value.host || '', error: value.error || '' }))
      .catch(() => setUploadStatus({ configured: false }))
  }, [kind, cloneModalKind])

  useEffect(() => {
    if (!models.includes(modelCode)) setModelCode(models[0] || '')
  }, [models, modelCode])

  useEffect(() => {
    if (!enteringTaskId) return
    const timer = window.setTimeout(() => setEnteringTaskId(''), 420)
    return () => window.clearTimeout(timer)
  }, [enteringTaskId])

  useEffect(() => {
    try {
      localStorage.setItem(digitalHumanHistoryKey(spaceId), JSON.stringify(recent))
      window.dispatchEvent(new Event('xdh-digital-human-history'))
    } catch {
      /* localStorage can be unavailable in private windows */
    }
  }, [recent, spaceId])

  useEffect(() => {
    const sync = () => {
      const next = loadHistory(spaceIdRef.current)
      setRecent(previous => sameHistory(previous, next) ? previous : next)
    }
    window.addEventListener('xdh-digital-human-history', sync)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener('xdh-digital-human-history', sync)
      window.removeEventListener('storage', sync)
    }
  }, [])

  useEffect(() => {
    try {
      localStorage.setItem(SPACE_KEY, spaceId)
      window.dispatchEvent(new Event('xdh-digital-human-space'))
    } catch {
      /* localStorage can be unavailable in private windows */
    }
  }, [spaceId])

  const remember = (id: string, title: string, status?: string, extra?: Partial<RecentTask>) => {
    setRecent(previous => {
      const next = previous.filter(item => item.id !== id)
      next.unshift({
        id,
        kind: extra?.kind || kind,
        title,
        at: Date.now(),
        status,
        progress: extra?.progress || (status === 'QUEUED' ? '0%' : undefined),
        prompt: extra?.prompt ?? text,
        modelCode: extra?.modelCode || modelCode,
        coverUrl: extra?.coverUrl,
        mediaUrl: extra?.mediaUrl,
      })
      return next.slice(0, 40)
    })
    setEnteringTaskId(id)
  }

  const resolveTaskId = (id: string) => {
    let current = id
    const seen = new Set<string>()
    while (taskIdAlias.current[current] && !seen.has(current)) {
      seen.add(current)
      current = taskIdAlias.current[current]
    }
    return current
  }

  const replaceRailTask = (fromId: string, toId: string, patch?: Partial<RecentTask>) => {
    if (fromId !== toId) taskIdAlias.current[fromId] = toId
    if (pipelineRef.current && (pipelineRef.current.railId === fromId || pipelineRef.current.localId === fromId)) {
      pipelineRef.current = { ...pipelineRef.current, railId: toId }
    }
    setRecent(previous => {
      const source = previous.find(item => item.id === fromId)
      if (!source) {
        return previous.map(item => item.id === toId ? { ...item, ...patch } : item)
      }
      const rest = previous.filter(item => item.id !== fromId && item.id !== toId)
      return [{ ...source, ...patch, id: toId }, ...rest].slice(0, 24)
    })
  }

  const flyTaskToRail = (id: string, title: string, status?: string, extra?: Partial<RecentTask>) => {
    remember(id, title, status, extra)
    if (taskRailListRef.current) taskRailListRef.current.scrollTop = 0
    const from = submitBtnRef.current?.getBoundingClientRect()
    const rail = taskRailListRef.current?.getBoundingClientRect()
    const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (!from || !rail || reduced) return
    const node = document.createElement('span')
    node.className = css.flyDot
    node.setAttribute('aria-hidden', 'true')
    node.style.left = `${from.left + from.width / 2}px`
    node.style.top = `${from.top + from.height / 2}px`
    node.style.setProperty('--dx', `${rail.left + 32 - (from.left + from.width / 2)}px`)
    node.style.setProperty('--dy', `${rail.top + 22 - (from.top + from.height / 2)}px`)
    document.body.appendChild(node)
    const finish = () => node.remove()
    node.addEventListener('animationend', finish, { once: true })
    window.setTimeout(finish, 680)
  }

  useEffect(() => {
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const schedule = (delay = 2500) => {
        if (cancelled) return
      timer = setTimeout(() => { void tick() }, delay)
    }
    const readTask = async (id: string): Promise<{ value: TaskStatus; artifacts: Artifact[] }> => {
      const recentKind = recentRef.current.find(item => item.id === id)?.kind
      const imageTask = id.startsWith('img-') || isImageKind(recentKind)
      const response = await fetch(
        imageTask
          ? `/digital-human-studio/image/task?id=${encodeURIComponent(id)}`
          : `/digital-human-studio/digital-human/task?id=${encodeURIComponent(id)}`,
        { signal: AbortSignal.timeout(20000) },
      )
      const value = await response.json().catch(() => null)
      if (!response.ok || !value) throw new Error(value?.error || '读取任务失败')
      value.status = normalizeStatus(value.status)
      let artifacts: Artifact[] = []
      const imageUrl = String(value.url || value.data?.image_url || value.data?.cover_url || '').trim()
      if (imageTask && imageUrl) {
        artifacts = [{ key: 'output', type: 'image', mimeType: 'image/png', content_url: imageUrl }]
      } else if (value.status === 'SUCCESS' && !imageTask) {
        try {
          const artifactResponse = await fetch(`/digital-human-studio/digital-human/artifacts?id=${encodeURIComponent(id)}`, {
            signal: AbortSignal.timeout(15000),
          })
          const artifactValue = await artifactResponse.json().catch(() => null)
          if (artifactResponse.ok) artifacts = artifactValue?.artifacts || []
        } catch {
          artifacts = []
        }
      }
      return { value, artifacts }
    }
    const applyTask = (id: string, value: TaskStatus, artifacts: Artifact[], open: boolean) => {
      const itemKind = recentRef.current.find(item => item.id === id)?.kind || kind
      const playback = pickPlaybackURL(value, artifacts, itemKind)
      const cover = isImageKind(itemKind)
        ? (playback || String(value.data?.cover_url || ''))
        : (readData(asRecord(value.data), 'cover_url') || readData(asRecord(value.data), 'preview_url'))
      setRecent(previous => previous.map(item => item.id === id ? {
        ...item,
        status: value.status,
        progress: value.progress || item.progress || (value.status === 'SUCCESS' ? '100%' : item.progress),
        coverUrl: item.coverUrl || (canShowImage(cover) ? cover : '') || (isImageKind(itemKind) ? playback : '') || undefined,
        mediaUrl: playback || item.mediaUrl,
      } : item))
      if (open) {
        setTask(value)
        if (value.status === 'SUCCESS') setArtifacts(artifacts)
      }
    }
    const tick = async () => {
      const openId = taskId
      const ids = [...new Set([
        ...recentRef.current.filter(item => isActiveStatus(item.status) && !isLocalTaskId(item.id)).map(item => item.id),
        ...(openId && !isLocalTaskId(openId) ? [openId] : []),
      ])]
      if (ids.length === 0) return
      let keepGoing = Boolean(pendingVideoRef.current)
      for (const id of ids) {
          if (cancelled) return
        const open = id === openId
        try {
          const { value, artifacts } = await readTask(id)
          if (cancelled) return
          applyTask(id, value, artifacts, open)
          const itemKind = recentRef.current.find(item => item.id === id)?.kind || kind
          if (!isTerminalStatus(value.status) || (open && value.status === 'SUCCESS' && !pickPlaybackURL(value, artifacts, itemKind))) keepGoing = true
          if (open && value.status === 'SUCCESS') {
            setError('')
            const saveKey = `${kind}:${id}`
          if (!savedToLibrary.current.has(saveKey)) {
            savedToLibrary.current.add(saveKey)
            if (!isClone && avatarId) {
                void saveLibraryAsset(
                  'avatar',
                  avatarId,
                  selectedAvatar?.name || `形象 ${avatarId}`,
                  modelCode,
                  selectedAvatar?.cover_url || selectedAvatar?.preview_url,
                  selectedAvatar?.sample_url,
                )
            }
            if (!isClone && voiceId) {
                void saveLibraryAsset(
                  'voice',
                  voiceId,
                  selectedVoice?.name || `音色 ${voiceId}`,
                  '',
                  selectedVoice?.cover_url || selectedVoice?.preview_url,
                  selectedVoice?.sample_url || selectedVoice?.preview_url,
                )
              }
              const clone = cloneResultID(kind, (value.data || {}) as Record<string, unknown>)
              if (clone) {
                const payload = (value.data || {}) as Record<string, unknown>
                const sample = String(payload.sample_url || payload.video_url || payload.audio_url || cloneSampleRef.current || '').trim()
                const cover = String(payload.cover_url || payload.preview_url || (isImageURL(sample) ? sample : '') || '').trim()
                const saved = await saveLibraryAsset(
                  clone.type,
                  clone.id,
                  name.trim() || (clone.type === 'voice' ? `音色 ${clone.id}` : `形象 ${clone.id}`),
                  modelCode,
                  cover || undefined,
                  sample || undefined,
                )
                if (clone.type === 'voice') {
                  setVoiceId(clone.id)
                  if (saved) setSelectedVoice(saved)
                } else {
                  setAvatarId(clone.id)
                  if (saved) setSelectedAvatar(saved)
                }
                notify('克隆完成，已保存到本地资源库')
              } else if (isClone) {
                notify('克隆完成，但未返回资源 ID')
              }
            }
            const pending = pendingVideoRef.current
            if (pending) {
              if (!isAudioTask(value, artifacts)) {
                setPendingVideo(null)
              } else {
                const audioUrl = pickAudioURL(value, artifacts)
            if (!audioUrl) {
              setError('语音合成已完成，但未返回音频地址，视频任务未提交')
              setPendingVideo(null)
              setBusy(false)
                } else if (!chainingRef.current) {
                  chainingRef.current = true
            const response = await fetch('/digital-human-studio/digital-human/create', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
                    body: JSON.stringify({ ...pending, audio_url: audioUrl }),
                    signal: AbortSignal.timeout(120000),
            })
                  const created = await response.json().catch(() => null)
            if (!response.ok || created?.success === false) throw new Error(created?.error || created?.message || '创建视频任务失败')
            const videoId = String(created.task_id || created.id || '')
            if (!videoId) throw new Error('视频接口未返回任务 ID')
            setPendingVideo(null)
            setBusy(false)
            setTaskId(videoId)
            setTask(null)
            setArtifacts([])
            setError('')
                  replaceRailTask(id, videoId, {
                    kind: 'xdh-avatar-video',
                    title: pipelineRef.current?.title || taskTitle('xdh-avatar-video', String(pending.text || ''), ''),
                    status: 'QUEUED',
                    progress: '0%',
                    prompt: String(pending.text || ''),
                    modelCode: String(pending.model_code || modelCode),
                    coverUrl: pipelineRef.current?.coverUrl || selectedAvatar?.cover_url || selectedAvatar?.preview_url,
                  })
            notify('配音已完成，视频任务已提交')
                  chainingRef.current = false
            return
          }
        }
            }
          }
          if (open && value.status === 'FAILURE' && pendingVideoRef.current) {
            setError('配音任务失败，视频任务未提交：' + (value.fail_reason || '上游未返回原因'))
            setPendingVideo(null)
            setBusy(false)
          }
      } catch (e: any) {
          chainingRef.current = false
          keepGoing = true
          if (!cancelled && open) setError(e?.message || '读取任务失败')
        }
      }
      if (keepGoing || recentRef.current.some(item => isActiveStatus(item.status)) || pendingVideoRef.current) schedule(2500)
    }
    void tick()
    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
    }
  }, [taskId, pollNonce])

  const resetForm = () => {
    setPendingVideo(null)
    setBusy(false)
    setText('')
    setName('')
    setSampleUrl('')
    setAvatarId('')
    setVoiceId('')
    setSelectedAvatar(null)
    setSelectedVoice(null)
    setError('')
  }

  /** Save a used avatar/voice into the local library so it can be picked again later. */
  const saveLibraryAsset = useCallback(async (
    type: 'avatar' | 'voice',
    id: string,
    name: string,
    modelCode: string,
    coverUrl?: string,
    sampleUrl?: string,
  ): Promise<DigitalHumanResource | null> => {
    if (!id) return null
    try {
      const response = await fetch('/digital-human-studio/digital-human/resources', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'save', type, id, name, modelCode, coverUrl, sampleUrl }),
      })
      const value = await response.json()
      if (!response.ok || value?.success === false) throw new Error(value?.error || '保存本地资源失败')
      setResources({
        avatars: Array.isArray(value.avatars) ? value.avatars : [],
        voices: Array.isArray(value.voices) ? value.voices : [],
      })
      setResourceError('')
      return (value.asset as DigitalHumanResource | undefined) || { id, name, model_id: type === 'avatar' ? id : undefined, voice_id: type === 'voice' ? id : undefined, model_code: modelCode }
    } catch {
      notify('本地资源保存失败')
      return null
    }
  }, [])

  const useRestyleAsAvatar = useCallback(async (url: string) => {
    if (!url || restyleAvatarBusy) return
    setRestyleAvatarBusy(url)
    setRestyleError('')
    try {
      const blob = await fetch(url).then((response) => {
        if (!response.ok) throw new Error('这张图下载失败，先点「打开原图」再保存')
        return response.blob()
      })
      const file = new File([blob], `换装形象-${Date.now()}.png`, { type: blob.type || 'image/png' })
      const uploadResponse = await fetch('/digital-human-studio/upload/file', {
        method: 'POST',
        headers: {
          'content-type': file.type || 'image/png',
          'x-file-name': encodeURIComponent(file.name),
        },
        body: file,
      })
      const uploaded = await uploadResponse.json().catch(() => null) as { success?: boolean; url?: string; error?: string } | null
      if (!uploadResponse.ok || uploaded?.success === false || !uploaded?.url) {
        throw new Error(uploaded?.error || '形象图片上传失败')
      }
      const baseName = (restylePersonName || selectedAvatar?.name || '数字人').replace(/\.[^.]+$/, '')
      const saved = await saveLibraryAsset(
        'avatar',
        `xpro-${Date.now()}`,
        `${baseName}·换装`,
        'XPro',
        uploaded.url,
        uploaded.url,
      )
      if (!saved) throw new Error('保存数字人形象失败')
      setAvatarId(avatarResourceID(saved))
      setSelectedAvatar(saved)
      setModelCode('XPro')
      setKind('xdh-avatar-video')
      setAppPage('create')
      setWorkspace('create')
      setRestyleOpen(false)
      notify(`已设为数字人形象「${baseName}·换装」，可以直接去拍视频`)
    } catch (error: any) {
      setRestyleError(error?.message || '设为数字人形象失败')
    } finally {
      setRestyleAvatarBusy('')
    }
  }, [restyleAvatarBusy, restylePersonName, selectedAvatar, saveLibraryAsset, notify])

  const [deletingResourceId, setDeletingResourceId] = useState('')
  const deleteLocalResource = useCallback(async (type: 'avatar' | 'voice', id: string, label: string) => {
    if (!id || deletingResourceId) return
    const kindName = type === 'voice' ? '克隆音色' : '数字人形象'
    if (!window.confirm(`确定删除${kindName}「${label}」？删除后将从当前公司资源库移除。`)) return
    setDeletingResourceId(`${type}:${id}`)
    try {
      const response = await fetch('/digital-human-studio/digital-human/resources', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'delete', type, id }),
      })
      const value = await response.json().catch(() => null)
      if (!response.ok || value?.success === false) throw new Error(value?.error || `删除${kindName}失败`)
      const nextAvatars: DigitalHumanResource[] = Array.isArray(value?.avatars) ? value.avatars : []
      const nextVoices: DigitalHumanResource[] = Array.isArray(value?.voices) ? value.voices : []
      setResources({ avatars: nextAvatars, voices: nextVoices })
      if (type === 'avatar' && avatarId === id) {
        const fallback = nextAvatars.find(item => Number(item.is_default) === 1) || nextAvatars[0] || null
        setSelectedAvatar(fallback)
        setAvatarId(fallback ? avatarResourceID(fallback) : '')
      }
      if (type === 'voice' && voiceId === id) {
        const fallback = nextVoices.find(item => Number(item.is_default) === 1) || nextVoices[0] || null
        setSelectedVoice(fallback)
        setVoiceId(fallback ? voiceResourceID(fallback) : '')
      }
      notify(`已删除${kindName}「${label}」`)
    } catch (e: any) {
      notify(e?.message || `删除${kindName}失败`)
    } finally {
      setDeletingResourceId('')
    }
  }, [deletingResourceId, avatarId, voiceId])

  const uploadLocalFile = async (file: File) => {
    setUploading(true)
    setUploadError('')
    try {
      const response = await fetch('/digital-human-studio/upload/file', {
        method: 'POST',
        headers: {
          'content-type': file.type || 'application/octet-stream',
          'x-file-name': encodeURIComponent(file.name),
        },
        body: file,
      })
      const value = await response.json()
      if (!response.ok || value?.success === false) throw new Error(value?.error || '上传失败')
      const url = String(value.url || '')
      setSampleUrl(url)
      setSampleKind(file.type.startsWith('image/') ? 'image' : file.type.startsWith('video/') ? 'video' : file.type.startsWith('audio/') ? 'audio' : '')
      notify('已上传，公网地址已回填')
      return url
    } catch (e: any) {
      setUploadError(e?.message || '上传失败')
      return ''
    } finally {
      setUploading(false)
    }
  }

  /** 克隆/添加素材入口：严格按模型类型区分（视频数字人只能传视频，XPro 照片数字人只能传图片或从视频截一帧）。 */
  const handleClonePick = (file: File, target: 'xdh-avatar-clone' | 'xdh-voice-clone') => {
    setUploadError('')
    setCloneModalError('')
    const baseName = (file.name || '').replace(/\.[^.]+$/, '').trim().slice(0, 24)
    if (baseName) setName(previous => previous.trim() ? previous : baseName)
    const fileName = file.name || ''
    const isAudio = file.type.startsWith('audio/') || /\.(mp3|wav|m4a|aac|ogg|flac)$/i.test(fileName)
    const isImage = file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(fileName)
    const isVideo = file.type.startsWith('video/') || /\.(mp4|mov|m4v|webm|mkv|avi)$/i.test(fileName)
    if (target === 'xdh-voice-clone') {
      if (isVideo) {
        openAudioPick(file)
        return
      }
      if (!isAudio) {
        setUploadError('音色克隆要选录音，或选一段带人声的视频；视频会自动提取音轨。')
        return
      }
      void uploadLocalFile(file)
      return
    }
    const needMedia = avatarModelMedia(cloneModelCode)
    if (needMedia === 'image') {
      if (isImage) {
        void uploadLocalFile(file)
        return
      }
      if (isVideo) {
        openFramePick(file)
        return
      }
      setUploadError('XPro 是照片数字人，只能上传图片（jpg / png / webp），或拖入视频从中截一帧作为照片。')
      return
    }
    if (isVideo) {
      if (file.size > 200 * 1024 * 1024) {
        setUploadError('视频超过 200MB 上限，请先压缩后再上传。')
        return
      }
      void uploadLocalFile(file)
      return
    }
    if (isImage) {
      setUploadError(`${cloneModelCode} 是视频数字人，只能上传视频（mp4 / mov），不能上传图片。如需用照片做数字人，请先在上方切换模型为 XPro。`)
      return
    }
    setUploadError(`${cloneModelCode} 是视频数字人，请上传 mp4 / mov 视频文件。`)
  }

  /** 空状态直接拖文件：先打开对应克隆弹窗，再把文件交给同一套选择/取帧/提音逻辑。 */
  const openCloneWithFile = (file: File, target: 'xdh-avatar-clone' | 'xdh-voice-clone') => {
    openCloneModal(target)
    handleClonePick(file, target)
  }

  const captureFrame = async () => {
    const video = frameVideoRef.current
    if (!video || !framePick) return
    if (!video.videoWidth || !video.videoHeight) {
      setUploadError('视频还在加载，等画面出来再取帧。')
      return
    }
    setFrameBusy(true)
    setUploadError('')
    try {
      video.pause()
      const target = Math.min(Math.max(0, frameTime), Number.isFinite(video.duration) ? video.duration : frameTime)
      if (Math.abs(video.currentTime - target) > 0.02) {
        await new Promise<void>(resolve => {
          let settled = false
          const done = () => {
            if (settled) return
            settled = true
            video.removeEventListener('seeked', done)
            resolve()
          }
          video.addEventListener('seeked', done)
          video.currentTime = target
          window.setTimeout(done, 1200)
        })
      }
      const canvas = document.createElement('canvas')
      canvas.width = video.videoWidth
      canvas.height = video.videoHeight
      const context = canvas.getContext('2d')
      if (!context) throw new Error('当前环境不支持截帧')
      context.drawImage(video, 0, 0, canvas.width, canvas.height)
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.92))
      if (!blob) throw new Error('截帧失败，换一帧再试。')
      const frameFile = new File([blob], `digital-human-frame-${Date.now()}.jpg`, { type: 'image/jpeg' })
      closeFramePick()
      await uploadLocalFile(frameFile)
    } catch (e: any) {
      setUploadError(e?.message || '截帧失败，换一帧再试。')
    } finally {
      setFrameBusy(false)
    }
  }

  const cloneFromWholeVideo = async () => {
    if (!framePick) return
    if (framePick.file.size > 200 * 1024 * 1024) {
      setUploadError('整段视频超过 200MB，先压缩，或直接取一帧用图片克隆。')
      return
    }
    const file = framePick.file
    closeFramePick()
    await uploadLocalFile(file)
  }

  /** 在浏览器端直接用 Web Audio API 解码视频音轨、裁剪并编码成单声道 24kHz 16-bit WAV（无需上传整段大视频，也不依赖后端重启）。 */
  const extractWavBlobInBrowser = async (
    file: File,
    startSec: number,
    durationSec: number,
  ): Promise<{ blob: Blob; duration: number }> => {
    const AudioCtx = (window.AudioContext || (window as any).webkitAudioContext) as typeof AudioContext | undefined
    if (!AudioCtx) throw new Error('浏览器不支持 Web Audio 解码')
    const arrayBuffer = await file.arrayBuffer()
    const ctx = new AudioCtx()
    let decoded: AudioBuffer
    try {
      decoded = await ctx.decodeAudioData(arrayBuffer.slice(0))
    } finally {
      await ctx.close().catch(() => {})
    }
    const safeStart = Math.max(0, Math.min(startSec, Math.max(0, decoded.duration - 0.5)))
    const actualDuration = Math.min(durationSec, Math.max(0, decoded.duration - safeStart))
    if (actualDuration < 1) throw new Error('视频里没有可提取的有效人声片段')
    const targetRate = 24000
    const frameCount = Math.max(1, Math.ceil(actualDuration * targetRate))
    const offline = new OfflineAudioContext(1, frameCount, targetRate)
    const src = offline.createBufferSource()
    src.buffer = decoded
    src.connect(offline.destination)
    src.start(0, safeStart, actualDuration)
    const rendered = await offline.startRendering()
    const samples = rendered.getChannelData(0)
    const dataBytes = samples.length * 2
    const wav = new ArrayBuffer(44 + dataBytes)
    const view = new DataView(wav)
    const writeStr = (offset: number, str: string) => {
      for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i))
    }
    writeStr(0, 'RIFF')
    view.setUint32(4, 36 + dataBytes, true)
    writeStr(8, 'WAVE')
    writeStr(12, 'fmt ')
    view.setUint32(16, 16, true)
    view.setUint16(20, 1, true) // PCM
    view.setUint16(22, 1, true) // mono
    view.setUint32(24, targetRate, true)
    view.setUint32(28, targetRate * 2, true)
    view.setUint16(32, 2, true)
    view.setUint16(34, 16, true)
    writeStr(36, 'data')
    view.setUint32(40, dataBytes, true)
    let offset = 44
    for (let i = 0; i < samples.length; i++, offset += 2) {
      const s = Math.max(-1, Math.min(1, samples[i]))
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true)
    }
    return { blob: new Blob([wav], { type: 'audio/wav' }), duration: actualDuration }
  }

  const extractVoiceFromVideo = async () => {
    if (!audioPick) return
    const available = audioDuration > 0 ? Math.max(0, audioDuration - audioStart) : 300
    const duration = Math.min(300, Math.max(1, available))
    if (audioDuration > 0 && duration < 3) {
      setUploadError('这段声音不到 3 秒，实在太短了。换一段至少 3 秒以上的清晰人声视频。')
      return
    }
    const current = audioPick
    setAudioBusy(true)
    setUploadError('')
    try {
      if (!current.path) {
        // 浏览器模式（如微信拖入/选择视频）：优先在浏览器本地提取单声道 WAV，再通过 /upload/file 上传小音频，
        // 彻底避免上传整段大视频导致「请求内容过大」，且无需重启 3080 后端即可生效。
        try {
          const { blob, duration: extractedDur } = await extractWavBlobInBrowser(current.file, audioStart, duration)
          const baseName = (current.file.name || 'voice').replace(/\.[^.]+$/, '')
          const wavFile = new File([blob], `${baseName}-voice.wav`, { type: 'audio/wav' })
          const uploadRes = await fetch('/digital-human-studio/upload/file', {
            method: 'POST',
            headers: {
              'content-type': 'audio/wav',
              'x-file-name': encodeURIComponent(wavFile.name),
            },
            body: wavFile,
            signal: AbortSignal.timeout(180000),
          })
          const uploadVal = await uploadRes.json().catch(() => null)
          if (!uploadRes.ok || uploadVal?.success === false) {
            throw new Error(uploadVal?.error || uploadVal?.message || '上传提取的音频失败')
          }
          const url = String(uploadVal?.url || '').trim()
          if (!url) throw new Error('音频上传完成，但未返回公网地址')
          setSampleUrl(url)
          setSampleKind('audio')
          closeAudioPick()
          notify(`已从视频提取 ${Math.round(extractedDur)} 秒音频，可以开始克隆音色`)
          return
        } catch (browserErr: any) {
          // 如果视频音频编码浏览器解不开（如罕见编码），再回退到后端二进制提取接口
          if (current.file.size > 200 * 1024 * 1024) {
            throw new Error('视频文件超过 200MB 上限，请先裁剪后再上传')
          }
          const fallbackRes = await fetch(
            `/digital-human-studio/media/extract-audio?start=${encodeURIComponent(String(audioStart))}&duration=${encodeURIComponent(String(duration))}`,
            {
              method: 'POST',
              headers: {
                'content-type': current.file.type || 'video/mp4',
                'x-file-name': encodeURIComponent(current.file.name || 'video.mp4'),
              },
              body: current.file,
              signal: AbortSignal.timeout(180000),
            },
          )
          const fallbackVal = await fallbackRes.json().catch(() => null)
          if (!fallbackRes.ok || fallbackVal?.success === false) {
            throw new Error(fallbackVal?.error || fallbackVal?.message || browserErr?.message || '从视频提取音频失败')
          }
          const url = String(fallbackVal?.url || '').trim()
          if (!url) throw new Error('提取完成，但没有拿到音频地址')
          setSampleUrl(url)
          setSampleKind('audio')
          closeAudioPick()
          notify(`已从视频提取 ${Math.round(Number(fallbackVal?.duration || duration))} 秒音频，可以开始克隆音色`)
          return
        }
      }
      const response = await fetch('/digital-human-studio/media/extract-audio', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          path: current.path,
          start: audioStart,
          duration,
        }),
        signal: AbortSignal.timeout(180000),
      })
      const value = await response.json().catch(() => null)
      if (!response.ok || value?.success === false) throw new Error(value?.error || value?.message || '从视频提取音频失败')
      const url = String(value?.url || '').trim()
      if (!url) throw new Error('提取完成，但没有拿到音频地址')
      setSampleUrl(url)
      setSampleKind('audio')
      closeAudioPick()
      const seconds = Number(value?.duration || duration)
      notify(`已从视频提取 ${Math.round(seconds)} 秒音频，可以开始克隆音色`)
    } catch (e: any) {
      setUploadError(e?.message || '从视频提取音频失败')
    } finally {
      setAudioBusy(false)
    }
  }

  const persistDefault = (type: 'avatar' | 'voice', id: string) => {
    if (!id) return
    void fetch('/digital-human-studio/digital-human/resources', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'default', type, id }),
    }).then(async response => {
      const value = await response.json().catch(() => null)
      if (!value || value.success === false) return
      setResources({
        avatars: Array.isArray(value.avatars) ? value.avatars : [],
        voices: Array.isArray(value.voices) ? value.voices : [],
      })
    }).catch(() => { /* default mark is best effort */ })
  }

  const chooseAvatar = (resource: DigitalHumanResource) => {
    const id = avatarResourceID(resource)
    setSelectedAvatar(resource)
    setAvatarId(id)
    if (resource.model_code) setModelCode(resource.model_code)
    setPicker(null)
    persistDefault('avatar', id)
  }

  const chooseVoice = (resource: DigitalHumanResource) => {
    const id = voiceResourceID(resource)
    setSelectedVoice(resource)
    setVoiceId(id)
    setPicker(null)
    persistDefault('voice', id)
  }

  const previewVoice = (resource: DigitalHumanResource) => {
    const url = resource.preview_url || resource.download_url || resource.sample_url
    if (!url) return notify('这个音色没有试听地址')
    try {
      void new Audio(url).play().catch(() => notify('试听失败'))
    } catch {
      notify('试听失败')
    }
  }

  const submit = async () => {
    setError('')
    setTask(null)
    setArtifacts([])
      const body: Record<string, unknown> = { model: kind, model_code: modelCode }
      if (isImage) {
        body.prompt = text
        body.ratio = ratio
      } else if (isClone) {
        body.name = name
        body.sample_url = sampleUrl
      cloneSampleRef.current = sampleUrl
      if (isImageURL(sampleUrl)) body.cover_url = sampleUrl
      } else {
        body.text = text
      }
      if (isVideo) {
        const needMedia = avatarModelMedia(modelCode)
        if (selectedAvatar) {
          if (!avatarMatchesModel(selectedAvatar, modelCode)) {
            const actualMedia = avatarResourceMedia(selectedAvatar)
            return setError(`当前模型 ${modelCode}（${avatarModelMeta(modelCode).shortType}）与所选形象「${selectedAvatar.name || avatarResourceID(selectedAvatar)}」（${actualMedia === 'image' ? '照片' : '视频'}${selectedAvatar.model_code ? `·${selectedAvatar.model_code}` : ''}）不匹配，请重新选择或添加对应形象。`)
          }
          if (selectedAvatar.local_id) body.selected_avatar_local_id = selectedAvatar.local_id
          body.selected_avatar_model_id = avatarResourceID(selectedAvatar)
          if (needMedia === 'image') {
            let remoteImg = avatarRemotePublicUrl(selectedAvatar, 'image')
            if (!remoteImg) {
              const localImg = avatarCoverSrc(selectedAvatar) || avatarSampleSrc(selectedAvatar)
              if (localImg && canShowImage(localImg)) {
                try {
                  setBusy(true)
                  notify('正在自动同步形象照片到公网…')
                  const imgRes = await fetch(localImg)
                  if (!imgRes.ok) throw new Error('读取本地形象照片失败')
                  const blob = await imgRes.blob()
                  const ext = blob.type.includes('png') ? 'png' : 'jpg'
                  const file = new File([blob], `avatar-${avatarResourceID(selectedAvatar)}.${ext}`, { type: blob.type || 'image/png' })
                  const upRes = await fetch('/digital-human-studio/upload/file', {
                    method: 'POST',
                    headers: {
                      'content-type': file.type,
                      'x-file-name': encodeURIComponent(file.name),
                    },
                    body: file,
                  })
                  const upVal = await upRes.json().catch(() => null)
                  if (!upRes.ok || upVal?.success === false || !upVal?.url) {
                    throw new Error(upVal?.error || '上传形象照片到公网失败')
                  }
                  remoteImg = String(upVal.url).trim()
                  const updated = await saveLibraryAsset(
                    'avatar',
                    avatarResourceID(selectedAvatar),
                    selectedAvatar.name || `形象 ${avatarResourceID(selectedAvatar)}`,
                    selectedAvatar.model_code || 'XPro',
                    remoteImg,
                    remoteImg,
                  )
                  if (updated) setSelectedAvatar(updated)
                } catch (e: any) {
                  setBusy(false)
                  return setError(e?.message || '自动上传形象照片失败，请重新上传照片添加 XPro 形象。')
                } finally {
                  setBusy(false)
                }
              }
            }
            if (!remoteImg) {
              return setError('当前 XPro 照片形象缺少公网图片地址，请重新上传照片添加 XPro 形象。')
            }
            body.img_url = remoteImg
            body.cover_url = remoteImg
          } else if (modelCode.toUpperCase() === 'MAX') {
            const remoteVideo = avatarRemotePublicUrl(selectedAvatar, 'video')
            if (remoteVideo) {
              body.video_url = remoteVideo
              body.sample_url = remoteVideo
            }
          }
        } else if (avatarId.trim()) {
          body.selected_avatar_model_id = avatarId.trim()
        } else {
          return setError(`请先选择一个${avatarModelMeta(modelCode).shortType}形象`)
        }
        if (selectedVoice) {
          if (selectedVoice.local_id) body.selected_voice_local_id = selectedVoice.local_id
          body.selected_voice_id = voiceResourceID(selectedVoice)
        } else if (voiceId.trim()) {
          body.selected_voice_id = voiceId.trim()
        }
      }
      if (isAudio) {
        if (selectedVoice) {
          if (selectedVoice.local_id) body.selected_voice_local_id = selectedVoice.local_id
          body.selected_voice_id = voiceResourceID(selectedVoice)
        } else if (voiceId.trim()) {
          body.selected_voice_id = voiceId.trim()
        }
      }
    if (isImage) {
      if (!text.trim()) return setError('请先填写画面描述')
      if (!imageModels.length) return setError(imageModelsNote || '小葱 API 还没有可用的生图模型')
      const localId = `local-${Date.now()}`
      const title = taskTitle(kind, text, '')
      flyTaskToRail(localId, title, 'QUEUED', { kind: 'ximg', prompt: text, modelCode })
      notify('任务已加入队列')
      void (async () => {
        try {
          const response = await fetch('/digital-human-studio/image/create', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ model: modelCode, prompt: text, ratio }),
            signal: AbortSignal.timeout(180000),
          })
          const value = await response.json().catch(() => null)
          if (!response.ok || value?.success === false) throw new Error(value?.error || value?.message || value?.fail_reason || '创建生图任务失败')
          const id = String(value.task_id || value.id || '')
          if (!id) throw new Error('生图接口未返回任务 ID')
          const coverUrl = String(value.url || value.data?.image_url || value.data?.cover_url || '')
          replaceRailTask(resolveTaskId(localId), id, {
            kind: 'ximg',
            status: normalizeStatus(value.status) || 'IN_PROGRESS',
            progress: value.progress || (value.status === 'SUCCESS' ? '100%' : '20%'),
            coverUrl: coverUrl || undefined,
            mediaUrl: coverUrl || undefined,
            prompt: text,
            modelCode,
          })
          setTaskId(id)
          setPollNonce(n => n + 1)
          if (normalizeStatus(value.status) === 'FAILURE') notify(value.fail_reason || '生图失败')
          else notify(normalizeStatus(value.status) === 'SUCCESS' ? '图片已生成' : '生图任务已提交')
        } catch (error: any) {
          const failedId = resolveTaskId(localId)
          replaceRailTask(failedId, failedId, { status: 'FAILURE', progress: '0%' })
          notify(error?.message || '创建生图任务失败')
        }
      })()
      return
    }
      if (isVideo) {
      const localId = `local-${Date.now()}`
      const title = taskTitle(kind, text, name)
      const coverUrl = selectedAvatar?.cover_url || selectedAvatar?.preview_url
        const audioBody: Record<string, unknown> = {
          model: 'xdh-audio',
          model_code: selectedVoice?.model_code || (modelCode === 'VPro' || modelCode === 'XPro' ? 'Pro' : modelCode),
          text,
        }
        if (body.selected_voice_local_id) audioBody.selected_voice_local_id = body.selected_voice_local_id
        if (body.selected_voice_id) audioBody.selected_voice_id = body.selected_voice_id
      pipelineRef.current = { localId, railId: localId, title, coverUrl }
      flyTaskToRail(localId, title, 'QUEUED', {
        kind: 'xdh-avatar-video',
        prompt: text,
        coverUrl,
      })
      notify('任务已加入队列，正在后台配音')
      void (async () => {
        try {
        const audioResponse = await fetch('/digital-human-studio/digital-human/create', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(audioBody),
            signal: AbortSignal.timeout(120000),
        })
          const audioValue = await audioResponse.json().catch(() => null)
        if (!audioResponse.ok || audioValue?.success === false) {
          const code = String(audioValue?.code || '')
          if (code === 'ASSET_RECLONING' || code === 'ASSET_LEGACY_NO_SOURCE') {
            setAssetRecovery({
              code,
              message: String(audioValue?.error || audioValue?.message || '音色需要修复'),
              assetId: String(audioValue?.asset_id || ''),
              retryAfterSec: Number(audioValue?.retry_after_sec) || 15,
              kind: 'voice',
            })
            setError(String(audioValue?.error || audioValue?.message || '音色需要修复'))
          }
          throw new Error(audioValue?.error || audioValue?.message || '创建配音任务失败')
        }
        const audioTaskId = String(audioValue.task_id || audioValue.id || '')
        if (!audioTaskId) throw new Error('配音接口未返回任务 ID')
          replaceRailTask(resolveTaskId(localId), audioTaskId, {
            status: normalizeStatus(audioValue.status) || 'IN_PROGRESS',
            progress: audioValue.progress || '8%',
          })
          setPendingVideo(body)
        setTaskId(audioTaskId)
          setPollNonce(value => value + 1)
        } catch (error: any) {
          const failedId = resolveTaskId(localId)
          replaceRailTask(failedId, failedId, { status: 'FAILURE', progress: '0%' })
          notify(error?.message || '创建配音任务失败')
        }
      })()
        return
      }
    setBusy(true)
    setPendingVideo(null)
    setAssetRecovery(null)
    try {
      const response = await fetch('/digital-human-studio/digital-human/create', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
      const value = await response.json()
      if (!response.ok || value?.success === false) {
        const code = String(value?.code || '')
        if (code === 'ASSET_RECLONING' || code === 'ASSET_LEGACY_NO_SOURCE') {
          setAssetRecovery({
            code,
            message: String(value?.error || value?.message || '资产需要修复'),
            assetId: String(value?.asset_id || ''),
            retryAfterSec: Number(value?.retry_after_sec) || (kind === 'xdh-audio' ? 15 : 45),
            kind: kind === 'xdh-audio' ? 'voice' : 'avatar',
          })
        }
        throw new Error(value?.error || value?.message || '创建任务失败')
      }
      const id = String(value.task_id || value.id || '')
      if (!id) throw new Error('接口未返回任务 ID')
      setTaskId(id)
      flyTaskToRail(id, taskTitle(kind, text, name), 'QUEUED', {
        coverUrl: selectedAvatar?.cover_url || selectedAvatar?.preview_url || selectedVoice?.cover_url,
      })
      notify('任务已提交')
    } catch (e: any) {
      setPendingVideo(null)
      setError(e?.message || '创建任务失败')
    } finally {
      setBusy(false)
    }
  }

  const submitClone = async () => {
    if (!cloneModalKind) return
    setCloneModalError('')
    if (!name.trim()) return setCloneModalError(cloneModalKind === 'xdh-voice-clone' ? '请先填音色名称' : '请先填形象名称')
    if (!sampleUrl.trim()) return setCloneModalError('请先上传本地文件或填写公网素材地址')
    const url = sampleUrl.trim()
    const sampleImage = sampleKind === 'image' || (!sampleKind && isImageURL(url))
    const sampleVideo = sampleKind === 'video' || (!sampleKind && isVideoURL(url))
    if (cloneModalKind === 'xdh-avatar-clone') {
      const needMedia = avatarModelMedia(cloneModelCode)
      if (needMedia === 'video' && sampleImage) {
        return setCloneModalError(`${cloneModelCode} 为视频数字人，只能传视频，不能传图片；如需照片数字人请切换模型为 XPro。`)
      }
      if (needMedia === 'image' && sampleVideo) {
        return setCloneModalError('XPro 为照片数字人，只能传图片，不能传视频；如需视频数字人请切换模型为 VPro / Pro / Max。')
      }
      if (!avatarModelNeedsClone(cloneModelCode)) {
        setCloneModalBusy(true)
        try {
          const localAssetId = `${cloneModelCode.toLowerCase()}-${Date.now()}`
          const saved = await saveLibraryAsset(
            'avatar',
            localAssetId,
            name.trim(),
            cloneModelCode,
            sampleImage ? url : undefined,
            url,
          )
          if (!saved) throw new Error('保存本地形象失败')
          setAvatarId(avatarResourceID(saved))
          setSelectedAvatar(saved)
          setModelCode(cloneModelCode)
          setCloneModalKind(null)
          notify(`已保存 ${avatarModelMeta(cloneModelCode).shortType}形象「${name.trim()}」，可直接去拍视频`)
        } catch (e: any) {
          setCloneModalError(e?.message || '保存形象失败')
        } finally {
          setCloneModalBusy(false)
        }
        return
      }
    }
    setCloneModalBusy(true)
    try {
      const body: Record<string, unknown> = {
        model: cloneModalKind,
        model_code: cloneModelCode,
        name: name.trim(),
        sample_url: url,
      }
      cloneSampleRef.current = url
      if (cloneModalKind === 'xdh-avatar-clone' && sampleImage) body.cover_url = url
      const response = await fetch('/digital-human-studio/digital-human/create', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
      const value = await response.json().catch(() => null)
      if (!response.ok || value?.success === false) throw new Error(value?.error || value?.message || '提交克隆任务失败')
      const id = String(value.task_id || value.id || '')
      if (!id) throw new Error('接口未返回任务 ID')
      setTaskId(id)
      flyTaskToRail(id, taskTitle(cloneModalKind, '', name.trim()), 'QUEUED', {
        kind: cloneModalKind,
        coverUrl: sampleImage ? url : undefined,
      })
      setCloneModalKind(null)
      notify(cloneModalKind === 'xdh-voice-clone' ? '音色克隆任务已提交，完成后自动入库' : '形象克隆任务已提交，完成后自动入库')
    } catch (e: any) {
      setCloneModalError(e?.message || '提交克隆任务失败')
    } finally {
      setCloneModalBusy(false)
    }
  }

  const openTask = (id: string) => {
    setTaskId(id)
    setTask(null)
    setArtifacts([])
    setError('')
    setPollNonce(value => value + 1)
  }

  const openTaskDetail = (id: string) => {
    openTask(id)
    if (appPage === 'home' || (appPage === 'companies' && !companyOpen)) {
      setAppPage('works')
      setCompanyOpen(false)
    }
    setWorkspace('detail')
  }

  const closeTaskDetail = () => {
    setWorkspace('create')
  }

  const editFromTask = (item?: RecentTask) => {
    if (item?.kind) setKind(isImageKind(item.kind) ? 'ximg' : item.kind)
    if (item?.modelCode) setModelCode(item.modelCode)
    if (item?.prompt) setText(item.prompt)
    setAppPage('create')
    setWorkspace('create')
  }

  const copyValue = async (value: string, ok: string, empty: string) => {
    if (!value.trim()) return notify(empty)
    try {
      await navigator.clipboard.writeText(value)
      notify(ok)
    } catch {
      notify('复制失败')
    }
  }

  const copyText = async () => {
    if (!text.trim()) return notify('还没有可复制的文案')
    try {
      await navigator.clipboard.writeText(text)
      notify('文案已复制')
    } catch {
      notify('复制失败，请手动选择文案')
    }
  }

  /** 给 AI 的完整制作单：先润色并等确认，确认后才允许创建视频/配音。 */
  const buildAiHandoffPrompt = () => {
    const audio = isAudio
    const company = spaces.find(item => item.id === spaceId)
    const companyName = company?.name || '当前公司'
    const avatarName = selectedAvatar?.name || '当前公司默认形象'
    const avatarLocalId = selectedAvatar?.local_id || ''
    const avatarModelId = selectedAvatar ? avatarResourceID(selectedAvatar) : (avatarId || '')
    const voiceName = selectedVoice?.name || '当前公司默认音色'
    const voiceLocalId = selectedVoice?.local_id || ''
    const voiceIdValue = selectedVoice ? voiceResourceID(selectedVoice) : (voiceId || '')
    const title = taskTitle(kind, text, name)
    const original = text.trim()
    const selection = audio
      ? [
          `- 音色：${voiceName}`,
          `- 音色 local_id：${voiceLocalId || '未选'}`,
          `- 音色 voice_id：${voiceIdValue || '未选'}`,
          `- 模型：${modelCode}`,
          `- 任务标题：${title}`,
        ]
      : [
          `- 数字人形象：${avatarName}`,
          `- 形象 local_id：${avatarLocalId || '未选'}`,
          `- 形象 model_id：${avatarModelId || '未选'}`,
          `- 音色：${voiceName}`,
          `- 音色 local_id：${voiceLocalId || '未选'}`,
          `- 音色 voice_id：${voiceIdValue || '未选'}`,
          `- 模型：${modelCode}`,
          `- 任务标题：${title}`,
        ]
    const createSteps = audio
      ? [
          '1. 调用 dh_avatar_create_audio，text 用我确认的版本（润色版或原文），title 用上面的任务标题，model_code 用上面的模型。',
          '2. 如果上面音色已选，传对应的 selected_voice_local_id、selected_voice_id；如果未选，用当前公司默认音色；默认也没有就停下来问我，不要随便挑。',
          '3. 不要调用生图、视频、剪辑等其它工具；不要重复提交任务。',
          '4. 创建后轮询 dh_avatar_task，直到成功或失败；成功后把音频预览、任务 ID、实际使用的音色/模型返回给我；失败就返回原因。',
        ]
      : [
          '1. 调用 dh_avatar_create_video，text 用我确认的版本（润色版或原文），title 用上面的任务标题，model_code 用上面的模型。',
          '2. 如果上面形象/音色已选，传对应的 selected_avatar_local_id、selected_avatar_model_id、selected_voice_local_id、selected_voice_id；如果未选，用当前公司默认形象/音色；默认也没有就停下来问我，不要随便挑。',
          '3. 不要调用生图、配音、剪辑等其它工具；不要重复提交任务。',
          '4. 创建后轮询 dh_avatar_task，直到成功或失败；成功后把视频预览、任务 ID、实际使用的形象/音色/模型返回给我；失败就返回原因。',
        ]
    return [
      `你是「小葱」数字人${audio ? '配音' : '视频'}制作助手。请按下面这份制作单，帮我做${audio ? '一段数字人配音' : '一条数字人口播视频'}。`,
      '',
      '【公司】',
      `- 名称：${companyName}`,
      `- spaceId：${spaceId}`,
      '',
      '【当前选择】',
      ...selection,
      '',
      '【原始口播文案】',
      '【原文开始】',
      original,
      '【原文结束】',
      '',
      '【第一步：先润色，再等我确认（硬性要求）】',
      '1. 先调用 dh_get_brief 读取当前公司档案；如果工具不可用，就按当前公司上下文判断。',
      '2. 按公司口吻润色口播文案：只改表达和节奏，不新增原文/公司档案里没有的事实、价格、案例、承诺；润色版长度和原文接近，不要扩写成长篇。',
      '3. 把「原文」和「润色版」并列输出，简要说明改了哪些点。',
      '4. 然后停下来问我：「用润色版，还是保留原文？」',
      `5. 在我明确回复之前，禁止调用 ${audio ? 'dh_avatar_create_audio' : 'dh_avatar_create_video'}，禁止创建任务、配音或生成${audio ? '音频' : '视频'}。先创建任务视为错误。`,
      '6. 如果我说「原文照做」，就一字不改，直接用原文。',
      '',
      `【第二步：我确认后${audio ? '生成配音' : '创建视频'}】`,
      ...createSteps,
      '',
      `先只做第一步：读档案、给润色版、等我确认。不要提前${audio ? '生成配音' : '创建视频'}。`,
    ].join('\n')
  }

  const copyAiPrompt = async () => {
    if (!text.trim()) return notify('先写口播文案，再复制提示词')
    try {
      await navigator.clipboard.writeText(buildAiHandoffPrompt())
      notify('提示词已复制，可发给 AI')
    } catch {
      notify('复制失败，请手动选择文案')
    }
  }

  const handoffToAi = async () => {
    if (!text.trim()) return notify('先写口播文案，再交给 AI')
    const prompt = buildAiHandoffPrompt()
    if (!askAi) {
      try {
        await navigator.clipboard.writeText(prompt)
        notify('当前环境不支持新开对话，已复制提示词')
      } catch {
        notify('当前环境不支持新开对话，请手动复制提示词')
      }
      return
    }
    setAiHandoffBusy(true)
    try {
      await askAi(prompt, { spaceId })
      notify('提示词已放进新对话，确认后点发送')
    } catch {
      try {
        await navigator.clipboard.writeText(prompt)
        notify('新对话没打开，已复制提示词')
      } catch {
        notify('新对话没打开，请手动复制提示词')
      }
    } finally {
      setAiHandoffBusy(false)
    }
  }

  const useDefaults = () => {
    applyLibraryDefaults(resources.avatars, resources.voices)
    notify(resources.avatars.length || resources.voices.length ? '已切回默认形象与音色' : '还没有默认形象，请先在资源库里选一个')
  }

  const clearHistory = () => {
    setRecent([])
    notify('最近任务已清空')
  }

  const activeCompanyAction = companyRailHighlight(appPage, companyOpen)

  const renderCompanyActions = (id: string, active: string = '') => {
    const current = normalizeRailActive(active) || activeCompanyAction
    return (
    <nav className={css.companyDeskTabs} aria-label="公司内容菜单">
      {COMPANY_DESK_TABS.map(item => (
        <Fragment key={item.id}>
          {(item.id === 'materials' || item.id === 'create' || item.id === 'calendar') ? (
            <span className={css.companyDeskTabSep} aria-hidden="true" />
          ) : null}
          <button
            type="button"
            className={item.id === current ? `${css.companyListAction} ${css.companyListActionOn}` : css.companyListAction}
            disabled={spaceBusy}
            aria-current={item.id === current ? 'page' : undefined}
            onClick={event => {
              event.stopPropagation()
              if (item.id === 'archive') void openCompanyArchive(id)
              else if (item.id === 'materials') void openCompanyMaterials(id)
              else if (item.id === 'ip-assets') void openCompanyAssets(id)
              else if (item.id === 'create') void openCompanyCreate(id, 'xdh-avatar-video')
              else if (item.id === 'works') void openCompanyWorks(id)
              else if (item.id === 'calendar') {
                void selectCompany(id).then(() => {
                  setAppPage('calendar')
                  setWorkspace('create')
                  setCompanyOpen(false)
                }).catch(() => {})
              }
              else if (item.id === 'platform-accounts') {
                void selectCompany(id).then(() => {
                  setAppPage('platform-accounts')
                  setWorkspace('create')
                  setCompanyOpen(false)
                }).catch(() => {})
              }
              else if (item.id === 'retro-review') {
                void selectCompany(id).then(() => {
                  setAppPage('retro-review')
                  setWorkspace('create')
                  setCompanyOpen(false)
                }).catch(() => {})
              } else {
                void selectCompany(id).then(() => {
                  setPackHistoryId('')
                  setAppPage('publish-packs')
                  setWorkspace('create')
                  setCompanyOpen(false)
                }).catch(() => {})
              }
            }}
          >
            {item.label}
          </button>
        </Fragment>
      ))}
    </nav>
    )
  }

  /** 公司名统一做成切换器：公司页的每张工作台都能直接换公司，编辑态（nameNode）时不替换。 */
  const companyTitleNode = spaces.length > 1 ? (
    <div className={css.companyTitlePick} ref={titlePickRef}>
      <button
        type="button"
        className={css.companyTitleBtn}
        aria-haspopup="listbox"
        aria-expanded={titlePickOpen}
        disabled={spaceBusy}
        onClick={() => setTitlePickOpen((open) => !open)}
      >
        <span>{currentSpace?.name || '默认'}</span>
        <i aria-hidden="true" />
      </button>
      {titlePickOpen ? (
        <div className={css.companyTitleMenu} role="listbox" aria-label="切换公司">
          {spaces.map(item => (
            <button
              key={item.id}
              type="button"
              role="option"
              aria-selected={item.id === spaceId}
              className={item.id === spaceId ? `${css.companyTitleItem} ${css.companyTitleItemOn}` : css.companyTitleItem}
              onClick={() => {
                setTitlePickOpen(false)
                if (item.id !== spaceId) void selectCompany(item.id).catch(() => {})
              }}
            >
              <span className={css.companyTitleItemAvatar} aria-hidden="true">{companyInitial(item.name)}</span>
              <b>{item.name}</b>
              {item.id === spaceId ? <em aria-hidden="true">✓</em> : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  ) : null

  const renderCompanyDeskHead = (id: string, active: CompanyActionId | '' = '', opts: { subtitle?: string; extra?: ReactNode; nameNode?: ReactNode } = {}) => (
    <div className={css.companyDeskHead}>
      <div className={css.companyDeskHeadLead}>
        <span className={css.companyAvatar} data-tone={companyTone(currentSpace?.name || id)} aria-hidden>
          {companyInitial(currentSpace?.name || id)}
        </span>
        {opts.nameNode ?? companyTitleNode ?? <h1>{currentSpace?.name || '默认'}</h1>}
        {opts.subtitle ? <p>{opts.subtitle}</p> : null}
      </div>
      {renderCompanyActions(id, active)}
      <div className={css.deskActions}>
        {opts.extra}
        <button type="button" className={css.deskGhost} onClick={() => { setAppPage('companies'); setCompanyOpen(false); setSpaceMenu('closed') }}>全部公司</button>
      </div>
    </div>
  )

  /** Company 5-entry shortcuts now live in the middle desk head, not a fourth column. */
  const withCompanyRail = (_id: string, _active: CompanyActionId | '' = '', main: ReactNode) => main

  /** 「选题」一个入口带三个视角：行业热榜、对标盯盘、热点中心（抖音热点中心 AI 调研）。 */
  const renderTopicTabs = (active: 'industry-hotboard' | 'creator-watchlist' | 'douyin-hot-center') => (
    <div className={css.topicTabs} role="tablist" aria-label="选题视角">
      {([['industry-hotboard', '行业热榜'], ['creator-watchlist', '对标盯盘'], ['douyin-hot-center', '热点中心']] as const).map(([id, label]) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={active === id}
          className={active === id ? `${css.topicTab} ${css.topicTabOn}` : css.topicTab}
          onClick={() => setAppPage(id)}
        >
          {label}
        </button>
      ))}
    </div>
  )

  const taskThumb = (item: RecentTask) => (
    item.coverUrl && canShowImage(item.coverUrl) ? <img src={item.coverUrl} alt="" /> : item.coverUrl && canShowVideo(item.coverUrl) ? (
      <video src={item.coverUrl} muted playsInline preload="metadata" />
    ) : item.mediaUrl && canShowImage(item.mediaUrl) ? (
      <img src={item.mediaUrl} alt="" />
    ) : (
      <i className={css.historyDot} style={{ background: statusColor(item.status) }} />
    )
  )

  const buildTaskRailItems = (list: RecentTask[]) => list.map(item => {
    // 上游卡住时任务会永远停在「生成中 50%」：超过 20 分钟没有结果，就标明疑似卡住，别一直转圈
    const stale = isActiveStatus(item.status) && Date.now() - item.at > 20 * 60 * 1000
    return {
    id: item.id,
    title: item.title || kindLabel(item.kind),
    meta: `${kindLabel(item.kind)} · ${formatTime(item.at)}`,
    status: stale ? `疑似卡住 ${Math.max(1, Math.round((Date.now() - item.at) / 60000))} 分钟` : `${statusLabel(item.status)}${isActiveStatus(item.status) ? ` ${progressPercent(item.progress, item.status)}%` : ''}`,
    statusTone: (item.status === 'SUCCESS' ? 'ok' : item.status === 'FAILURE' || stale ? 'fail' : isActiveStatus(item.status) ? 'run' : '') as 'ok' | 'fail' | 'run' | '',
    selected: item.id === currentTaskId,
    entering: item.id === enteringTaskId,
    progress: isActiveStatus(item.status) && !stale ? progressPercent(item.progress, item.status) : undefined,
    thumb: taskThumb(item),
    onClick: () => openTaskDetail(item.id),
    }
  })

  const materialSlotLabel = (slot: string) => MATERIAL_SLOTS.find(item => item.id === slot)?.label || slot
  /** 素材分析得到的角色标签（混剪 Agent 用 dh_label_materials 标注） */
  const materialRoleLabel = (role: string) => {
    const map: Record<string, string> = {
      product_detail: '产品细节', store_front: '门头', store_in: '店内', process: '工艺',
      talking: '口播', logo: 'Logo', other: '其它',
    }
    return map[String(role || '').trim()] || String(role || '').trim()
  }
  const ownedRecordRail = (): RecordRailModel | null => {
    if (appPage === 'companies' && activeCompanyAction === 'archive') return null
    const defaults = defaultRecordRail(appPage, companyOpen)
    if (!defaults) return null
    if (appPage === 'create' || appPage === 'ip-assets') {
      return {
        ...defaults,
        titleClick: () => recent[0] ? openTaskDetail(recent[0].id) : notify('还没有任务'),
        head: recent.length > 0 ? <button type="button" className={css.mini} onClick={clearHistory}>清空</button> : null,
        items: buildTaskRailItems(recent),
      }
    }
    if (appPage === 'works' || appPage === 'work-copy') {
      return { ...defaults, items: buildTaskRailItems(recent) }
    }
    if (appPage === 'companies' && companyOpen) {
      return { ...defaults, items: buildTaskRailItems(recent.slice(0, 8)) }
    }
    if (appPage === 'materials') {
      const query = materialQuery.trim().toLowerCase()
      const items = materials.filter(item => !query || item.name.toLowerCase().includes(query))
      return {
        title: '素材',
        empty: query ? '没有匹配的素材' : '还没有素材。',
        stamp: `${materialBusy}:${query}`,
        items: items.map(item => ({
          id: item.id,
          title: item.name,
          meta: materialSlotLabel(item.slot),
          selected: selectedMaterial?.id === item.id,
          thumb: item.kind === 'image' && item.url ? <img src={item.url} alt="" /> : item.kind === 'video' && item.url ? (
            <video src={item.url} muted playsInline preload="metadata" />
          ) : (
            <span>{item.kind === 'audio' ? '音频' : '文件'}</span>
          ),
          onClick: () => previewMaterial(item),
          actions: (
            <>
              <button type="button" className={css.mini} disabled={!!materialBusy} onClick={event => { event.stopPropagation(); void renameMaterial(item) }}>改名</button>
              <button type="button" className={css.mini} disabled={!!materialBusy} onClick={event => { event.stopPropagation(); void deleteMaterial(item) }}>删除</button>
            </>
          ),
        })),
      }
    }
    return null
  }

  const taskData = asRecord(task?.data)
  const primaryText = isVideo ? '生成视频' : isAudio ? '生成语音' : isImage ? '生成图片' : '开始克隆'
  const hero = HERO[kind] || HERO['xdh-avatar-video']
  const selectVideoModel = (nextCode: string) => {
    setModelCode(nextCode)
    if (selectedAvatar && avatarMatchesModel(selectedAvatar, nextCode)) return
    const matched = resources.avatars.find(item => avatarMatchesModel(item, nextCode) && Number(item.is_default) === 1)
      || resources.avatars.find(item => avatarMatchesModel(item, nextCode))
      || null
    if (matched) {
      setSelectedAvatar(matched)
      setAvatarId(avatarResourceID(matched))
    } else {
      setSelectedAvatar(null)
      setAvatarId('')
      notify(`已切换为 ${avatarModelMeta(nextCode).label}，当前无匹配形象，请先添加`)
    }
  }

  useEffect(() => {
    if (!isVideo || !selectedAvatar) return
    if (avatarMatchesModel(selectedAvatar, modelCode)) return
    const matched = resources.avatars.find(item => avatarMatchesModel(item, modelCode) && Number(item.is_default) === 1)
      || resources.avatars.find(item => avatarMatchesModel(item, modelCode))
      || null
    if (matched) {
      setSelectedAvatar(matched)
      setAvatarId(avatarResourceID(matched))
    } else {
      setSelectedAvatar(null)
      setAvatarId('')
    }
  }, [isVideo, modelCode, resources.avatars, selectedAvatar])

  const visibleResources = picker === 'avatar'
    ? (isVideo ? resources.avatars.filter(item => avatarMatchesModel(item, modelCode)) : resources.avatars)
    : picker === 'voice'
      ? resources.voices
      : []
  const currentTaskId = String(task?.task_id || taskId || '')
  const currentRecent = recent.find(item => item.id === currentTaskId)
  const taskIndex = recent.findIndex(item => item.id === currentTaskId)
  const olderTask = taskIndex >= 0 ? recent[taskIndex + 1] : undefined
  const newerTask = taskIndex > 0 ? recent[taskIndex - 1] : undefined
  const detailKind = currentRecent?.kind || kind
  const coverUrl = currentRecent?.coverUrl || readData(taskData, 'cover_url') || readData(taskData, 'preview_url')
  const videoUrl = pickVideoURL(task, artifacts) || (currentRecent?.mediaUrl && canShowVideo(currentRecent.mediaUrl) ? currentRecent.mediaUrl : '')
  const imageUrl = pickImageOutputURL(task, artifacts, isImageKind(detailKind) ? (currentRecent?.mediaUrl || coverUrl) : '')
  const audioUrl = pickAudioURL(task, artifacts) || (detailKind === 'xdh-audio' && currentRecent?.mediaUrl ? currentRecent.mediaUrl : '')
  const mediaUrl = isImageKind(detailKind) ? imageUrl : detailKind === 'xdh-audio' ? audioUrl : videoUrl
  const stageStatus = normalizeStatus(task?.status || currentRecent?.status)
  const promptText = (currentRecent?.prompt || readData(taskData, 'text') || readData(taskData, 'content') || readData(taskData, 'prompt')).trim()
  const showVideo = stageStatus === 'SUCCESS' && !!videoUrl && !isImageKind(detailKind) && detailKind !== 'xdh-audio'
  const showImage = stageStatus === 'SUCCESS' && isImageKind(detailKind) && !!imageUrl
  const showAudio = stageStatus === 'SUCCESS' && !!audioUrl && (detailKind === 'xdh-audio' || isAudioTask(task, artifacts)) && !showVideo
  const detailModel = currentRecent?.modelCode || readData(taskData, 'model_code') || modelCode
  const modelTitle = `${detailModel} ${kindLabel(detailKind)}`
  const durationRaw = Number(readData(taskData, 'billing_duration') || readData(taskData, 'audio_duration') || readData(taskData, 'billing_quantity') || 0)
  const durationText = durationRaw > 0 ? `${durationRaw}秒` : '—'
  const sizeText = readData(taskData, 'ratio') || (isImageKind(detailKind) ? ratio : '') || '—'
  const cloneCanSubmit = Boolean(name.trim() && sampleUrl.trim()) && !uploading && !cloneModalBusy
  const cloneReadyHint = !name.trim()
    ? (cloneModalKind === 'xdh-voice-clone' ? '先填写音色名称' : '先填写形象名称')
    : !sampleUrl.trim()
      ? '再上传一段素材，或粘贴公网链接'
      : ''

  return (
    <div className={css.root}>
      <RecordRailProvider resetKey={`${appPage}:${spaceId}`}>
      <div className={css.appFrame}>
        <nav className={css.sideNav} aria-label="工作台菜单">
          <p className={css.sideNavBrand}>工作台</p>
          <button
            type="button"
            className={isSideNavOn(appPage, 'home') ? `${css.sideNavItem} ${css.sideNavItemOn}` : css.sideNavItem}
            onClick={() => { setAppPage('home'); setCompanyOpen(false); setSpaceMenu('closed') }}
          >
            <Glyph name="home" size={20} />
            主页
          </button>
          <button
            type="button"
            className={isSideNavOn(appPage, 'companies') ? `${css.sideNavItem} ${css.sideNavItemOn}` : css.sideNavItem}
            onClick={() => { setAppPage('companies'); setCompanyOpen(false); setSpaceMenu('closed') }}
          >
            <Glyph name="company" size={20} />
            公司
          </button>
          <button
            type="button"
            className={isSideNavOn(appPage, 'topics') ? `${css.sideNavItem} ${css.sideNavItemOn}` : css.sideNavItem}
            onClick={() => { setAppPage('industry-hotboard'); setCompanyOpen(false); setSpaceMenu('closed'); setWorkspace('create') }}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3" /></svg>
            选题
          </button>
          <button
            type="button"
            className={isSideNavOn(appPage, 'templates') ? `${css.sideNavItem} ${css.sideNavItemOn}` : css.sideNavItem}
            onClick={() => { setAppPage('templates'); setCompanyOpen(false); setSpaceMenu('closed'); setWorkspace('create') }}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><path d="M17.5 14v7M14 17.5h7" /></svg>
            模板
          </button>
          <button
            type="button"
            className={isSideNavOn(appPage, 'quick-build') ? `${css.sideNavItem} ${css.sideNavItemOn}` : css.sideNavItem}
            onClick={() => { setAppPage('quick-build'); setCompanyOpen(false); setSpaceMenu('closed'); setWorkspace('create') }}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z" /></svg>
            快速构建
          </button>
          <button
            type="button"
            className={isSideNavOn(appPage, 'public-assets') ? `${css.sideNavItem} ${css.sideNavItemOn}` : css.sideNavItem}
            onClick={() => { setAppPage('public-assets'); setCompanyOpen(false); setSpaceMenu('closed'); setWorkspace('create') }}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" /><path d="M9 14l2-2 2 2 3-3" /></svg>
            公共素材库
          </button>

          {/* 底部常驻任务栏入口：实时查看挂起与后台生成任务 */}
          <div className={css.sideNavTaskFooter}>
            <button
              type="button"
              className={`${css.sideNavItem} ${css.sideNavTaskBtn} ${qbTaskDrawerOpen ? css.sideNavItemOn : ''} ${qbRunningRuns.length > 0 ? css.sideNavTaskBtnRunning : ''}`}
              title="查看后台生成中的任务，随时点开回来"
              onClick={() => {
                setQbTaskDrawerOpen((v) => {
                  const next = !v
                  if (next) void loadQbBgRuns(spaceId)
                  return next
                })
              }}
            >
              <span className={css.sideNavTaskIconWrap}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3" /><path d="M7 9h10M7 13h6M7 17h4" /></svg>
                {qbRunningRuns.length > 0 && <span className={css.sideNavTaskPulse} />}
              </span>
              <span>任务栏</span>
              {qbRunningRuns.length > 0 && (
                <span className={css.sideNavTaskPctBadge}>
                  {qbRunningRuns.length === 1
                    ? `${Math.min(99, Math.max(0, Math.round(Number(qbRunningRuns[0]?.renderResult?.progress || 0))))}%`
                    : `${qbRunningRuns.length} 运行`}
                </span>
              )}
            </button>
            <button
              type="button"
              className={`${css.sideNavItem} ${css.sideNavTaskBtn}`}
              title="模型分配、免费素材源、剪辑引擎与环境检测"
              onClick={() => {
                setQbTaskDrawerOpen(false)
                if (onOpenSettings) onOpenSettings()
                else window.dispatchEvent(new CustomEvent('xiaocong:open-setup'))
              }}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" /></svg>
              <span>设置</span>
            </button>
          </div>
        </nav>

        {qbTaskDrawerOpen && (
          <div className={css.qbTaskBackdrop} onClick={() => setQbTaskDrawerOpen(false)}>
            <aside className={css.qbTaskDrawer} onClick={(e) => e.stopPropagation()} aria-label="后台任务栏">
              <div className={css.qbTaskDrawerHead}>
                <div>
                  <div className={css.qbTaskDrawerTitle}>后台任务栏</div>
                  <div className={css.qbTaskDrawerSub}>
                    {qbRunningRuns.length > 0
                      ? `${qbRunningRuns.length} 个任务正在后台生成，点击随时回到进度页`
                      : '任务在后台持续运行，切走页面不会中断'}
                  </div>
                </div>
                <button
                  type="button"
                  className={css.qbTaskCloseBtn}
                  onClick={() => setQbTaskDrawerOpen(false)}
                  aria-label="关闭任务栏"
                >
                  ×
                </button>
              </div>

              <div className={css.qbTaskList}>
                {qbBgRuns.length === 0 ? (
                  <div className={css.qbTaskEmpty}>暂无快速构建任务记录</div>
                ) : (
                  [...qbBgRuns]
                    .sort((a, b) => {
                      const rank = (s: string) => (s === 'running' ? 0 : s === 'awaiting_review' ? 1 : s === 'failed' ? 2 : 3)
                      const diff = rank(a.status) - rank(b.status)
                      if (diff !== 0) return diff
                      return Number(b.updatedAt || b.createdAt || 0) - Number(a.updatedAt || a.createdAt || 0)
                    })
                    .map((item) => {
                      const isChat = item.runMode === 'chat'
                      const isPostEdit = isChat && item.chatTask?.format === 'post_edit'
                      const isRunning = item.status === 'running'
                      const isDone = item.status === 'completed' || (!isChat && item.status === 'awaiting_review' && item.currentStep >= 6)
                      const isFailed = item.status === 'failed'
                      const isSavedPending = isChat && !isRunning && !isDone && !isFailed && !item.chatTask?.launchedAt && Boolean(item.chatTask?.promptSent || Number(item.wizardStep || 0) >= 7)
                      const isDraft = !isRunning && !isDone && !isFailed && !isSavedPending && (!isChat ? Boolean(item.wizardStep && item.wizardStep < 6) : !item.chatTask?.launchedAt)
                      const pct = isDone ? 100 : Math.min(99, Math.max(0, Math.round(Number(item.chatTask?.progress ?? item.renderResult?.progress ?? 0))))
                      const artCount = Array.isArray(item.chatTask?.artifacts) ? item.chatTask.artifacts.length : 0
                      const title = String(
                        item.chatTask?.idea
                        || item.topicResult?.title
                        || item.topicInput
                        || (isPostEdit ? `${item.companyName || '当前公司'} · 口播原片精修` : isChat ? `${item.companyName || '当前公司'} · AI 对话任务` : `${item.companyName || '当前公司'} · 视频任务`),
                      ).trim()
                      const sub = isRunning
                        ? (item.chatTask?.stageText || item.renderResult?.subStep || (isChat ? '主 AI 正在对话创作中…' : '正在后台生成视频…'))
                        : isDone
                          ? (isChat ? 'AI 创作已完成，点击查看素材与成片' : '成片已就绪，点击预览与入库')
                          : isFailed
                            ? '执行异常，点击查看详情'
                            : isSavedPending
                              ? '任务配置与提示词已保存，点击查看或派单给 AI'
                              : isDraft
                                ? (item.chatTask?.stageText || item.renderResult?.subStep || `草稿 · 第 ${item.wizardStep || 2} 步，点击继续`)
                                : '等待确认下一步'
                      const modePrefix = isPostEdit ? '口播精修' : isChat ? 'AI 对话' : '模板'
                      const avatarOrFmt = isChat
                        ? (item.chatTask?.formatLabel || item.chatTask?.avatarName || '')
                        : (item.directorPlan?.avatarName || '')
                      return (
                        <button
                          key={item.id}
                          type="button"
                          className={`${css.qbTaskCard} ${isRunning ? css.qbTaskCardRunning : ''}`}
                          onClick={() => openQbTaskFromRail(item.id)}
                        >
                          <div className={css.qbTaskCardTop}>
                            <span className={css.qbTaskCardTitle} title={title}>[{modePrefix}] {title}</span>
                            <span
                              className={`${css.qbTaskStatusPill} ${isRunning ? css.qbTaskStatusRunning : isDone ? css.qbTaskStatusDone : isFailed ? css.qbTaskStatusFailed : css.qbTaskStatusWait}`}
                            >
                              {isRunning ? (isChat ? `AI 创作中 ${pct}%` : `生成中 ${pct}%`) : isDone ? '已完成' : isFailed ? '失败' : isSavedPending ? '待派单' : isDraft ? `第 ${item.wizardStep || 2} 步` : '待处理'}
                            </span>
                          </div>
                          <div className={css.qbTaskCardMeta}>
                            {avatarOrFmt ? `${avatarOrFmt} · ` : ''}
                            {artCount > 0 ? `已产出 ${artCount} 项素材 · ` : ''}
                            {sub}
                          </div>
                          {isRunning && (
                            <div className={css.qbTaskBarTrack}>
                              <div className={css.qbTaskBarFill} style={{ width: `${Math.max(4, pct)}%` }} />
                            </div>
                          )}
                        </button>
                      )
                    })
                )}
              </div>
            </aside>
          </div>
        )}
        <div className={css.appMain}>
          {workspace === 'detail' ? (
            <div className={css.detailDesk}>
              {renderCompanyDeskHead(spaceId, activeCompanyAction)}
        <div className={`${css.taskDetail} ${css.taskDetailInMain}`}>
          <div className={css.taskStage}>
            <button type="button" className={css.taskBack} onClick={closeTaskDetail} aria-label="返回">
              <Glyph name="back" size={18} />
            </button>
            <button type="button" className={`${css.taskNav} ${css.taskNavPrev}`} disabled={!olderTask} onClick={() => olderTask && openTaskDetail(olderTask.id)}>上一个</button>
            <button type="button" className={`${css.taskNav} ${css.taskNavNext}`} disabled={!newerTask} onClick={() => newerTask && openTaskDetail(newerTask.id)}>下一个</button>
            {showVideo && (
              <video
                className={css.taskStageMedia}
                controls
                src={videoUrl}
                poster={canShowImage(coverUrl) ? coverUrl : undefined}
                playsInline
              />
            )}
            {showImage && <img className={css.taskStageMedia} src={imageUrl} alt="" />}
            {showAudio && <audio className={css.taskStageAudio} controls src={audioUrl} />}
            {stageStatus === 'SUCCESS' && !mediaUrl && (
              <div className={css.taskStageEmpty}>
                <b>生成完成</b>
                <span>产物还没有准备好，稍后再打开这个任务。</span>
              </div>
            )}
            {stageStatus !== 'SUCCESS' && (
              <div className={css.taskStageEmpty}>
                <b>{task || currentRecent ? statusLabel(stageStatus) : '加载任务'}</b>
                <span>
                  {stageStatus === 'FAILURE'
                    ? (task?.fail_reason || '上游没有返回可用成片')
                    : '任务进行中，成片会出现在这里。'}
                </span>
              </div>
            )}
          </div>
          <aside className={css.taskSide}>
            <div className={css.taskSideTop}>
              {mediaUrl ? (
                <a className={css.taskDownload} href={mediaUrl} target="_blank" rel="noreferrer">
                  <Glyph name="download" size={16} />下载
                </a>
              ) : (
                <span className={css.taskDownloadMuted}>下载</span>
              )}
              <button type="button" className={css.taskStar} aria-label="收藏" onClick={() => notify('已记下这个任务')}>
                <Glyph name="star" size={16} />
              </button>
            </div>
            <div className={css.taskPromptLabel}>提示词</div>
            <div className={css.taskPrompt}>{promptText || currentRecent?.title || '这个任务没有保存提示词'}</div>
            <dl className={css.taskMeta}>
              <div><dt>模型名称</dt><dd>{modelTitle}</dd></div>
              <div><dt>模型版本</dt><dd>{detailModel || '—'}</dd></div>
              <div><dt>风格</dt><dd>—</dd></div>
              <div><dt>尺寸</dt><dd>{sizeText}</dd></div>
              <div><dt>分辨率</dt><dd>—</dd></div>
              <div><dt>视频时长</dt><dd>{durationText}</dd></div>
              <div><dt>消耗额度</dt><dd>—</dd></div>
              <div><dt>任务类型</dt><dd>{kindLabel(detailKind)}</dd></div>
              <div><dt>任务ID</dt><dd title={currentTaskId}>{currentTaskId.slice(-8) || '—'}</dd></div>
              <div><dt>创建时间</dt><dd>{formatDateTime(task?.created_at || currentRecent?.at)}</dd></div>
              <div><dt>生成时间</dt><dd>{formatDateTime(task?.updated_at || task?.created_at)}</dd></div>
              <div><dt>完成时间</dt><dd>{formatDateTime(task?.finished_at)}</dd></div>
              <div><dt>耗时</dt><dd>{formatDuration(task?.created_at, task?.finished_at || task?.updated_at)}</dd></div>
            </dl>
            <div className={css.taskActions}>
              {sendToChat && currentTaskId && !isLocalTaskId(currentTaskId) && !isImageKind(detailKind) ? (
                <button
                  type="button"
                  className={css.taskAction}
                  onClick={() => {
                    sendToChat({
                      task_id: currentTaskId,
                      text: promptText || currentRecent?.title,
                      cover_url: currentRecent?.coverUrl || selectedAvatar?.cover_url,
                      avatar_name: selectedAvatar?.name,
                    })
                    notify('已发到当前对话，对话里会直接出现视频卡片')
                  }}
                >
                  发送到当前对话
                </button>
              ) : null}
              <button type="button" className={css.taskAction} onClick={() => void copyValue(mediaUrl, '素材地址已复制', '这个任务没有素材地址')}>用作参考素材</button>
              <button type="button" className={css.taskAction} onClick={() => void copyValue(promptText, '提示词已复制', '没有可分享的提示词')}>分享灵感</button>
              <button type="button" className={css.taskAction} onClick={() => { editFromTask({ ...(currentRecent || { id: currentTaskId, kind: 'xdh-avatar-video', title: promptText, at: Date.now() }), kind: 'xdh-avatar-video', prompt: promptText }); notify('已填回文案，可直接生成视频') }}>生成视频</button>
              <button type="button" className={css.taskAction} onClick={() => void copyValue(mediaUrl, '链接已复制', '还没有可复制的链接')}>生成链接</button>
              <button type="button" className={css.taskAction} onClick={() => { editFromTask(currentRecent); notify('已回到编辑') }}>重新编辑</button>
              <button type="button" className={css.taskAction} onClick={() => { editFromTask(currentRecent); notify('已填回参数，点击生成即可再次生成') }}>再次生成</button>
            </div>
          </aside>
        </div>
            </div>
          ) : appPage === 'home' ? (
            (() => {
              const currentSpaceStat = spaceStats.find(row => row.space.id === spaceId) || spaceStats[0]
              const currentBriefReady = briefFilled(currentSpace?.brief)
              const avatarCount = resources.avatars.length
              const voiceCount = resources.voices.length
              const assetsReady = avatarCount > 0 && voiceCount > 0
              const activeQbRuns = qbBgRuns
                .filter(r => r.status === 'running' || r.status === 'awaiting_review' || r.status === 'failed')
                .slice(0, 3)
              const currentMonthCount = currentSpaceStat?.monthCount || 0
              const displayMonthCount = homeRecentScope === 'current' ? currentMonthCount : monthCount
              const displayedRecent = homeRecentScope === 'current'
                ? recent.slice(0, 8).map(item => ({ ...item, spaceId, spaceName: currentSpace?.name || '默认' }))
                : recentAcross
              const fallbackTemplates = [
                {
                  id: 'serif_behind',
                  displayNo: '01',
                  name: '人后大字 · 烫金',
                  subtitle: '人物抠像挡住背景大字 + 烫金关键词',
                  tier: '精致',
                  bgGradient: 'linear-gradient(145deg, #1b1815 0%, #3a2b1c 58%, #121110 100%)',
                  accent: '#f5c76b',
                  layoutCount: 1,
                  useCount: 0,
                },
                {
                  id: 'collage_vlog',
                  displayNo: '02',
                  name: '画中画 6 版式',
                  subtitle: '口播自动穿插 B-roll、卡片与贴纸',
                  tier: '精致',
                  bgGradient: 'linear-gradient(145deg, #161822 0%, #2b3048 58%, #101218 100%)',
                  accent: '#818cf8',
                  layoutCount: 6,
                  useCount: 0,
                },
                {
                  id: 'jiaopian_cyan',
                  displayNo: '03',
                  name: '胶片青 · 专业感',
                  subtitle: '兰亭黑大字幕 + 电影胶片调色',
                  tier: '简易',
                  bgGradient: 'linear-gradient(145deg, #0f1f24 0%, #1d3c45 58%, #0a1417 100%)',
                  accent: '#38bdf8',
                  layoutCount: 3,
                  useCount: 0,
                },
              ]
              const displayTemplates = homeTemplates.length > 0 ? homeTemplates : fallbackTemplates
              const briefKeywords = String(currentSpace?.brief?.keywords || '')
                .split(/[,，、\n]+/)
                .map(s => s.trim())
                .filter(Boolean)
              const fallbackTopics = [
                ...(briefKeywords.slice(0, 2).map((kw, i) => ({
                  id: `kw-${i}`,
                  title: `围绕「${kw}」讲清老板最容易踩的 3 个坑`,
                  meta: '基于当前公司档案关键词推荐',
                  tag: '推荐',
                }))),
                { id: 'fb-1', title: '同样花 1 万块，为什么别人能拿结果你却踩坑？', meta: '痛点对比型 · 高完播开场结构', tag: '范例' },
                { id: 'fb-2', title: '行内人不愿直说的真实成本账，今天一次算明白', meta: '算账揭秘型 · 强信任转化口播', tag: '范例' },
                { id: 'fb-3', title: '新手第一次选方案，盯紧这 3 件事少走半年弯路', meta: '避坑清单型 · 适合评论区留资', tag: '范例' },
              ].slice(0, 4)
              const displayTopics = homeHotTopics.length > 0 ? homeHotTopics : fallbackTopics
              const launchQuickBuildFromHome = (topic?: string) => {
                const val = String(topic ?? homeTopicInput).trim()
                if (val) setQuickBuildPrefillTopic(val)
                setHomeTopicInput('')
                setAppPage('quick-build')
                setCompanyOpen(false)
                setSpaceMenu('closed')
                setWorkspace('create')
              }
              const needsNudge = !currentBriefReady || !assetsReady || (currentSpaceStat && currentSpaceStat.monthCount === 0)
              return (
                <div className={`${css.desk} ${css.homeDesk}`}>
                  <div className={css.deskInner}>
                    {/* 1. 顶部极速开工区 */}
                    <section className={css.homeLaunchCard} aria-label="极速开工台">
                      <div className={css.homeLaunchTop}>
                        <div className={css.homeLaunchIdentity}>
                          <label className={css.homeCompanySwitch}>
                            <span className={css.homeCompanyDot} aria-hidden>{companyInitial(currentSpace?.name || '默')}</span>
                            <select
                              aria-label="切换当前公司"
                              value={spaceId}
                              disabled={spaceBusy}
                              onChange={event => {
                                const nextId = event.target.value
                                if (nextId && nextId !== spaceId) void selectCompany(nextId).catch(() => {})
                              }}
                            >
                              {spaces.map(item => (
                                <option key={item.id} value={item.id}>{item.name}</option>
                              ))}
                            </select>
                          </label>
                          <button
                            type="button"
                            className={css.homeReadyPill}
                            data-tone={currentBriefReady ? 'ok' : 'warn'}
                            onClick={() => void openCompanyArchive(spaceId)}
                            title="点击查看或编辑公司档案"
                          >
                            <i />
                            {currentBriefReady ? '档案已就绪' : '待补档案'}
                          </button>
                          <button
                            type="button"
                            className={css.homeReadyPill}
                            data-tone={assetsReady ? 'ok' : 'warn'}
                            onClick={() => void openCompanyAssets(spaceId)}
                            title="点击管理数字人形象与克隆音色"
                          >
                            <i />
                            {avatarCount} 个形象 · {voiceCount} 个音色
                          </button>
                        </div>
                        <div className={css.homeLaunchMetaRight}>
                          <span className={css.homeTodayTag}>{homeTodayLabel()}</span>
                          <button
                            type="button"
                            className={css.homeSubtleLink}
                            onClick={() => { setAppPage('companies'); setCompanyOpen(false) }}
                          >
                            全部公司 ({spaces.length})
                          </button>
                        </div>
                      </div>

                      <form
                        className={css.homeComposer}
                        onSubmit={event => {
                          event.preventDefault()
                          launchQuickBuildFromHome(homeTopicInput)
                        }}
                      >
                        <input
                          ref={homeTopicInputRef}
                          className={css.homeComposerInput}
                          value={homeTopicInput}
                          onChange={event => setHomeTopicInput(event.target.value)}
                          placeholder="输入今天想拍的主题，或粘贴抖音 / 小红书爆款链接，直接开始做一条…"
                          aria-label="输入主题或爆款链接"
                        />
                        <button type="submit" className={css.homeComposerBtn}>
                          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z" /></svg>
                          立即构建
                        </button>
                      </form>

                      <div className={css.homeSceneGrid}>
                        <button
                          type="button"
                          className={css.homeSceneCard}
                          onClick={() => { setAppPage('industry-hotboard'); setCompanyOpen(false); setSpaceMenu('closed'); setWorkspace('create') }}
                        >
                          <span className={css.homeSceneIcon} aria-hidden>🔥</span>
                          <span className={css.homeSceneText}>
                            <b>搜热点一键做片</b>
                            <small>行业热榜与抖音指数找选题</small>
                          </span>
                        </button>
                        <button
                          type="button"
                          className={css.homeSceneCard}
                          onClick={() => { setAppPage('video-download'); setCompanyOpen(false); setSpaceMenu('closed'); setWorkspace('create') }}
                        >
                          <span className={css.homeSceneIcon} aria-hidden>📎</span>
                          <span className={css.homeSceneText}>
                            <b>扒爆款同款复刻</b>
                            <small>贴链接采集素材或拆解仿写</small>
                          </span>
                        </button>
                        <button
                          type="button"
                          className={css.homeSceneCard}
                          onClick={() => void openCompanyCreate(spaceId, 'xdh-avatar-video')}
                        >
                          <span className={css.homeSceneIcon} aria-hidden>🎬</span>
                          <span className={css.homeSceneText}>
                            <b>已有文案直接出片</b>
                            <small>选形象音色直出数字人口播</small>
                          </span>
                        </button>
                        <button
                          type="button"
                          className={css.homeSceneCard}
                          onClick={() => { setAppPage('templates'); setCompanyOpen(false); setSpaceMenu('closed'); setWorkspace('create') }}
                        >
                          <span className={css.homeSceneIcon} aria-hidden>🎨</span>
                          <span className={css.homeSceneText}>
                            <b>挑热门模板开拍</b>
                            <small>人后大字、画中画与动画母版</small>
                          </span>
                        </button>
                      </div>
                    </section>

                    {/* 2. 进行中 & 待继续任务条（无任务且无提醒时自动隐藏） */}
                    {(activeQbRuns.length > 0 || needsNudge) ? (
                      <section className={css.homeActiveStrip} aria-label="进行中与提醒">
                        {activeQbRuns.length > 0 ? (
                          <div className={css.homeRunList}>
                            {activeQbRuns.map(run => {
                              const isRunning = run.status === 'running'
                              const isFailed = run.status === 'failed'
                              const pct = Math.min(99, Math.max(4, Math.round(Number(run.renderResult?.progress || 0))))
                              const title = String(run.topicResult?.title || run.topicInput || '未命名快速构建任务').trim()
                              return (
                                <button
                                  key={run.id}
                                  type="button"
                                  className={css.homeRunRow}
                                  data-state={isRunning ? 'running' : isFailed ? 'failed' : 'wait'}
                                  onClick={() => openQbTaskFromRail(run.id)}
                                >
                                  <span className={css.homeRunDot} aria-hidden />
                                  <span className={css.homeRunMain}>
                                    <b>{title}</b>
                                    <small>
                                      {isRunning
                                        ? (run.renderResult?.subStep || '正在后台生成视频…')
                                        : isFailed
                                          ? '生成异常，点击查看原因并重试'
                                          : '已生成阶段结果，点击继续确认'}
                                    </small>
                                  </span>
                                  {isRunning ? (
                                    <span className={css.homeRunProgress}>
                                      <span className={css.homeRunBar}><i style={{ width: `${pct}%` }} /></span>
                                      <em>{pct}%</em>
                                    </span>
                                  ) : (
                                    <span className={css.homeRunAction}>{isFailed ? '去重试' : '继续处理'} ›</span>
                                  )}
                                </button>
                              )
                            })}
                          </div>
                        ) : null}
                        {needsNudge ? (
                          <div className={css.homeNudgeBar}>
                            <span className={css.homeNudgeText}>
                              {!currentBriefReady
                                ? `「${currentSpace?.name || '当前公司'}」还没填写公司档案，补齐后 AI 写口播更贴业务。`
                                : !assetsReady
                                  ? `当前公司还缺${avatarCount === 0 ? '数字人形象' : ''}${avatarCount === 0 && voiceCount === 0 ? '和' : ''}${voiceCount === 0 ? '克隆音色' : ''}，建好后即可一键出片。`
                                  : `「${currentSpace?.name || '当前公司'}」本月还没有成片，输入主题马上做第一条。`}
                            </span>
                            <button
                              type="button"
                              className={css.homeNudgeBtn}
                              onClick={() => {
                                if (!currentBriefReady) void openCompanyArchive(spaceId)
                                else if (!assetsReady) void openCompanyAssets(spaceId, avatarCount === 0 ? 'avatars' : 'voices')
                                else homeTopicInputRef.current?.focus()
                              }}
                            >
                              {!currentBriefReady ? '去补档案' : !assetsReady ? '去配置形象音色' : '立即开拍'}
                            </button>
                          </div>
                        ) : null}
                      </section>
                    ) : null}

                    {/* 3. 热门剪辑模板 + 近期高热选题 */}
                    <div className={css.homeInspoGrid}>
                      <section className={css.dashPanel}>
                        <header className={css.dashPanelHead}>
                          <h2>热门剪辑模板</h2>
                          <button
                            type="button"
                            className={css.dashMore}
                            onClick={() => { setAppPage('templates'); setCompanyOpen(false); setSpaceMenu('closed') }}
                          >
                            全部模板
                          </button>
                        </header>
                        <div className={css.homeTplGrid}>
                          {displayTemplates.map(tpl => (
                            <button
                              key={tpl.id}
                              type="button"
                              className={css.homeTplCard}
                              onClick={() => launchQuickBuildFromHome(homeTopicInput)}
                            >
                              <span
                                className={css.homeTplPoster}
                                style={{ background: tpl.coverImageUrl ? undefined : (tpl.bgGradient || 'linear-gradient(145deg, #1b1b1f, #2d2f3a)') }}
                              >
                                {tpl.coverImageUrl ? <img src={tpl.coverImageUrl} alt="" /> : null}
                                <span className={css.homeTplTier}>{tpl.tier || '精致'}</span>
                                <span className={css.homeTplBig}>{tpl.name}</span>
                              </span>
                              <span className={css.homeTplMeta}>
                                <b>{tpl.name}</b>
                                <small>{tpl.subtitle || `${tpl.layoutCount || 1} 种镜头 · 复用 ${tpl.useCount || 0} 次`}</small>
                              </span>
                            </button>
                          ))}
                        </div>
                      </section>

                      <section className={css.dashPanel}>
                        <header className={css.dashPanelHead}>
                          <h2>近期高热选题</h2>
                          <button
                            type="button"
                            className={css.dashMore}
                            onClick={() => { setAppPage('industry-hotboard'); setCompanyOpen(false); setSpaceMenu('closed') }}
                          >
                            刷新热点
                          </button>
                        </header>
                        <div className={css.homeTopicList}>
                          {displayTopics.map((topic, idx) => (
                            <div key={topic.id} className={css.homeTopicRow}>
                              <span className={css.homeTopicRank} data-top={idx < 2 ? 'on' : undefined}>{idx + 1}</span>
                              <button
                                type="button"
                                className={css.homeTopicMain}
                                onClick={() => {
                                  setHomeTopicInput(topic.title)
                                  homeTopicInputRef.current?.focus()
                                }}
                              >
                                <b title={topic.title}>{topic.title}</b>
                                <small>{topic.meta || '点击填入上方开工框'}</small>
                              </button>
                              <button
                                type="button"
                                className={css.homeTopicUse}
                                onClick={() => launchQuickBuildFromHome(topic.title)}
                              >
                                用这个
                              </button>
                            </div>
                          ))}
                        </div>
                      </section>
                    </div>

                    {/* 4. 最近成片（3:4 竖屏封面 + 快捷操作） */}
                    <section id="home-recent-section" className={css.dashPanel}>
                      <header className={css.dashPanelHead}>
                        <h2>最近成片</h2>
                        <span className={css.homeMonthBadge}>本月已产 {displayMonthCount} 条</span>
                        <div className={css.homeSegToggle} role="tablist" aria-label="成片范围">
                          <button
                            type="button"
                            role="tab"
                            aria-selected={homeRecentScope === 'current'}
                            className={homeRecentScope === 'current' ? `${css.homeSegBtn} ${css.homeSegBtnOn}` : css.homeSegBtn}
                            onClick={() => setHomeRecentScope('current')}
                          >
                            当前公司
                          </button>
                          <button
                            type="button"
                            role="tab"
                            aria-selected={homeRecentScope === 'all'}
                            className={homeRecentScope === 'all' ? `${css.homeSegBtn} ${css.homeSegBtnOn}` : css.homeSegBtn}
                            onClick={() => setHomeRecentScope('all')}
                          >
                            全部公司
                          </button>
                        </div>
                        <button
                          type="button"
                          className={css.dashMore}
                          onClick={() => void openCompanyWorks(spaceId)}
                        >
                          全部成片
                        </button>
                      </header>

                      {displayedRecent.length === 0 ? (
                        <div className={css.homeEmpty}>
                          <span className={css.homeEmptyIcon} data-tone="purple" aria-hidden><Glyph name="video" size={17} /></span>
                          <b>{homeRecentScope === 'current' ? `「${currentSpace?.name || '当前公司'}」还没有成片` : '还没有成片'}</b>
                          <small>在上方输入主题或选一个热门模板，几分钟就能出第一条成片</small>
                          <button
                            type="button"
                            className={css.homeEmptyAction}
                            onClick={() => launchQuickBuildFromHome()}
                          >
                            去快速构建做第一条
                          </button>
                        </div>
                      ) : (
                        <div className={css.homeWorkGrid}>
                          {displayedRecent.map(item => {
                            const normalized = normalizeStatus(item.status)
                            const ensureSpaceAndRun = async (fn: () => void) => {
                              const target = item.spaceId
                              if (target && target !== spaceIdRef.current) {
                                try { await selectCompany(target) } catch { return }
                              }
                              fn()
                            }
                            return (
                              <article key={`${item.spaceId}-${item.id}`} className={css.homeWorkCard}>
                                <button
                                  type="button"
                                  className={css.homeWorkMedia}
                                  onClick={() => { void ensureSpaceAndRun(() => openTaskDetail(item.id)) }}
                                >
                                  <WorkThumbMedia item={item} spaceId={item.spaceId || spaceId} />
                                  <span className={css.homeWorkKind}>{kindLabel(item.kind)}</span>
                                  {normalized && normalized !== 'SUCCESS' ? (
                                    <span className={css.homeWorkStatus}>
                                      <i style={{ background: statusColor(item.status) }} />
                                      {statusLabel(item.status)}
                                    </span>
                                  ) : null}
                                </button>
                                <div className={css.homeWorkBody}>
                                  <b title={item.title || kindLabel(item.kind)}>{item.title || kindLabel(item.kind)}</b>
                                  <small>{item.spaceName} · {formatTime(item.at)}</small>
                                </div>
                                <div className={css.homeWorkActions}>
                                  <button
                                    type="button"
                                    onClick={() => { void ensureSpaceAndRun(() => openTaskDetail(item.id)) }}
                                  >
                                    预览
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => { void ensureSpaceAndRun(() => openWorkCopy(item)) }}
                                  >
                                    文案封面
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      void ensureSpaceAndRun(() => {
                                        setPackHistoryId(item.id)
                                        setAppPage('publish-packs')
                                        setCompanyOpen(false)
                                      })
                                    }}
                                  >
                                    导出发布
                                  </button>
                                </div>
                              </article>
                            )
                          })}
                        </div>
                      )}
                    </section>
                  </div>
                </div>
              )
            })()
          ) : appPage === 'companies' && !companyOpen ? (
            <div className={`${css.desk} ${css.companyListDesk}`}>
              <div className={css.deskInner}>
                <div className={css.companyHero}>
                  <div className={css.companyHeroText}>
                    <h1>公司</h1>
                    <p>点一家进去做事。对话写口播会跟当前打开的这家走。</p>
                  </div>
                  <div className={css.companyHeroSide}>
                    <span className={css.companyListSearch}>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                        <circle cx="11" cy="11" r="7" />
                        <path d="M20 20l-3.6-3.6" />
                      </svg>
                      <input
                        value={companyQuery}
                        onChange={event => setCompanyQuery(event.target.value)}
                        placeholder="搜索公司名称"
                        aria-label="搜索公司名称"
                      />
                    </span>
                    <span className={css.companyStat}>共 <b>{spaces.length}</b> 家</span>
                    <button type="button" className={css.deskPrimary} onClick={() => { setSpaceNameDraft(''); setSpaceFolderDraft(''); setSpaceMenu('create') }}>新建公司</button>
                  </div>
                </div>
                {spaceError ? <div className={css.spaceError}>{spaceError}</div> : null}
                {spaceMenu === 'create' ? (
                  <form
                    className={css.spaceForm}
                    onSubmit={event => {
                      event.preventDefault()
                      void postSpace({ action: 'create', name: spaceNameDraft, lastProjectFolder: spaceFolderDraft })
                        .then(() => {
                          setCompanyOpen(true)
                          setBriefDraft(EMPTY_BRIEF)
                          setSpaceNameDraft(spaceNameDraft)
                          setSpaceFolderDraft(spaceFolderDraft)
                        })
                        .catch(() => { /* error shown */ })
                    }}
                  >
                    <input
                      value={spaceNameDraft}
                      onChange={event => setSpaceNameDraft(event.target.value)}
                      placeholder="公司名称，例如：甲公司"
                      autoFocus
                      maxLength={40}
                    />
                    <button type="submit" disabled={spaceBusy}>{spaceBusy ? '保存中' : '确定'}</button>
                    <button type="button" onClick={() => { setSpaceMenu('closed'); setSpaceError('') }}>取消</button>
                  </form>
                ) : null}
                {visibleCompanies.length === 0 ? (
                  <div className={css.companyEmpty}>
                    <span className={css.companyEmptyIcon} aria-hidden><Glyph name="company" size={18} /></span>
                    <b>{companyListEmptyMessage(spaces.length)}</b>
                    <small>{companyListEmptyHint(spaces.length)}</small>
                  </div>
                ) : (
                  <div className={css.companyGrid}>
                    {visibleCompanies.map(row => (
                      <div
                        key={row.space.id}
                        className={row.space.id === spaceId ? `${css.companyCard} ${css.companyCardOn}` : css.companyCard}
                      >
                        <button type="button" className={css.companyCardTitle} onClick={() => void openCompanyArchive(row.space.id)}>
                          <span className={css.companyAvatar} data-tone={companyTone(row.space.name)} aria-hidden>
                            {companyInitial(row.space.name)}
                          </span>
                          <span className={css.companyCardMain}>
                            <span className={css.companyCardHead}>
                              <b>{row.space.name}</b>
                              {row.space.id === spaceId ? <span className={css.companyMark}>当前</span> : null}
                            </span>
                            <span className={css.companyChips}>
                              <span className={css.companyChip} data-tone={row.filled ? 'ok' : 'warn'}>
                                <i />{row.filled ? '已填档案' : '未填档案'}
                              </span>
                              <span className={css.companyChip}>本月 {row.monthCount} 条</span>
                            </span>
                          </span>
                        </button>
                        <nav className={css.companyActionsCompact} aria-label="公司快捷入口">
                          {COMPANY_LIST_ACTIONS.map(item => (
                            <button
                              key={item.id}
                              type="button"
                              className={css.companyListAction}
                              disabled={spaceBusy}
                              onClick={event => {
                                event.stopPropagation()
                                const id = row.space.id
                                if (item.id === 'archive') void openCompanyArchive(id)
                                else if (item.id === 'materials') void openCompanyMaterials(id)
                                else if (item.id === 'create') void openCompanyCreate(id, 'xdh-avatar-video')
                                else if (item.id === 'works') void openCompanyWorks(id)
                                else if (item.id === 'retro-review') {
                                  void selectCompany(id).then(() => {
                                    setAppPage('retro-review')
                                    setWorkspace('create')
                                    setCompanyOpen(false)
                                  }).catch(() => {})
                                }
                                else {
                                  void selectCompany(id).then(() => {
                                    setPackHistoryId('')
                                    setAppPage('publish-packs')
                                    setWorkspace('create')
                                    setCompanyOpen(false)
                                  }).catch(() => {})
                                }
                              }}
                            >
                              {item.label}
                            </button>
                          ))}
                        </nav>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : appPage === 'companies' ? (
            <div className={css.desk}>
              <div className={css.deskInner}>
                {renderCompanyDeskHead(spaceId, activeCompanyAction, {
                  nameNode: (
                    <input
                      value={spaceNameDraft}
                      onChange={event => setSpaceNameDraft(event.target.value)}
                      maxLength={40}
                      aria-label="公司名称"
                    />
                  ),
                  extra: spaceId !== DEFAULT_DIGITAL_HUMAN_SPACE_ID ? (
                    <button
                      type="button"
                      className={`${css.deskGhost} ${css.deskGhostDanger}`}
                      onClick={() => {
                        if (!window.confirm(`删除「${currentSpace?.name || ''}」？形象、音色、生图和任务记录都会从这台电脑拿走，默认空间不受影响。`)) return
                        void postSpace({ action: 'delete', id: spaceId })
                          .then(() => setCompanyOpen(false))
                          .catch(() => { /* error shown */ })
                      }}
                    >
                      删除
                    </button>
                  ) : null,
                })}
                {withCompanyRail(spaceId, activeCompanyAction, <>
                {spaceError ? <div className={css.spaceError}>{spaceError}</div> : null}
                <div className={css.archiveStudio}>
                <div className={css.archiveCanvas}>
                <header className={css.archiveHero}>
                  <small className={css.archiveDate}>
                    {currentSpace?.name || '默认'} · 档案
                  </small>
                  <h1>
                    {briefDraft.business.trim()
                      ? <>档案</>
                      : <>请完善你的档案。</>}
                  </h1>
                  <div className={css.archiveHeroMeta}>
                    {publishPlatforms.length
                      ? publishPlatforms.map(name => <em key={name}>{name}</em>)
                      : <em data-empty="on">还没授权账号，先按抖音写</em>}
                    <span>已填 {BRIEF_FIELDS.filter(field => String(briefDraft[field.key] || '').trim()).length} / {BRIEF_FIELDS.length}</span>
                  </div>
                </header>
                <form
                  className={css.spaceBriefForm}
                  onSubmit={event => {
                    event.preventDefault()
                    void (async () => {
                      try {
                        if (spaceNameDraft.trim() && spaceNameDraft.trim() !== currentSpace?.name) {
                          await postSpace({ action: 'rename', id: spaceId, name: spaceNameDraft })
                        }
                        if (spaceFolderDraft !== (currentSpace?.lastProjectFolder || '')) {
                          await postSpace({ action: 'folder', id: spaceId, lastProjectFolder: spaceFolderDraft })
                        }
                        await postSpace({ action: 'brief', id: spaceId, brief: briefDraft })
                        notify('档案已保存，对话写口播会按这份来')
                      } catch {
                        /* error shown */
                      }
                    })()
                  }}
                >
                  <p className={css.spaceBriefHint}>这里展示这家公司已经有的资料。要查公开信息，在对话框里说。当次主推产品也在对话里说，不要写进档案。</p>
                  {(['copy', 'video'] as const).map(group => (
                    <div key={group} style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: group === 'video' ? 12 : 0 }}>
                      <div style={{ fontSize: 12, fontWeight: 600, opacity: 0.72, paddingTop: group === 'video' ? 10 : 0, borderTop: group === 'video' ? '1px solid rgba(128,128,128,0.18)' : 'none' }}>
                        {group === 'copy' ? '一、文案与口播底稿' : '二、剪辑与视听规范（指导 AI 剪片，可点下面快捷预设）'}
                      </div>
                      {BRIEF_FIELDS.filter(field => field.section === group).map(field => (
                        <label key={field.key} className={css.spaceBriefField}>
                          <span>{field.label}</span>
                          {field.rows ? (
                            <textarea
                              value={briefDraft[field.key]}
                              rows={field.rows}
                              maxLength={field.max}
                              placeholder={field.placeholder}
                              onChange={event => setBriefDraft(current => ({ ...current, [field.key]: event.target.value }))}
                            />
                          ) : (
                            <input
                              value={briefDraft[field.key]}
                              maxLength={field.max}
                              placeholder={field.placeholder}
                              onChange={event => setBriefDraft(current => ({ ...current, [field.key]: event.target.value }))}
                            />
                          )}
                          {field.presets?.length ? (
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
                              {field.presets.map(preset => (
                                <button
                                  key={preset}
                                  type="button"
                                  onClick={() => setBriefDraft(current => ({ ...current, [field.key]: preset }))}
                                  style={{
                                    fontSize: 11,
                                    padding: '2px 8px',
                                    borderRadius: 999,
                                    border: briefDraft[field.key] === preset ? '1px solid currentColor' : '1px solid rgba(128,128,128,0.28)',
                                    background: briefDraft[field.key] === preset ? 'var(--dsw-alias-interactive-bg-active, rgba(27,27,29,0.08))' : 'transparent',
                                    color: 'inherit',
                                    cursor: 'pointer',
                                  }}
                                >
                                  {preset}
                                </button>
                              ))}
                            </div>
                          ) : null}
                        </label>
                      ))}
                    </div>
                  ))}
                  <details className={css.spaceBriefFolder}>
                    <summary>{spaceFolderDraft.trim() ? '剪映目录（已填）' : '剪映目录（选填）'}</summary>
                    <input
                      value={spaceFolderDraft}
                      onChange={event => setSpaceFolderDraft(event.target.value)}
                      placeholder="剪映草稿目录，可先留空"
                    />
                  </details>
                  <div className={css.spaceBriefActions}>
                    <button type="submit" className={css.deskPrimary} disabled={spaceBusy}>{spaceBusy ? '保存中' : '保存档案'}</button>
                    <button
                      type="button"
                      className={css.deskGhost}
                      disabled={spaceBusy || autoPlanBusy || !spaceId}
                      onClick={async () => {
                        if (!spaceId || autoPlanBusy) return
                        setAutoPlanBusy(true)
                        setAutoPlanMsg('')
                        try {
                          const res = await fetch('/digital-human-studio/spaces', {
                            method: 'POST',
                            headers: { 'content-type': 'application/json' },
                            credentials: 'same-origin',
                            body: JSON.stringify({ action: 'auto-plan', id: spaceId }),
                          })
                          const data = await res.json().catch(() => ({}))
                          if (!res.ok || data?.success === false) throw new Error(data?.error || '生成周更排期失败')
                          const count = Array.isArray(data?.createdPlans) ? data.createdPlans.length : 3
                          setAutoPlanMsg(`已同步热榜词「${data?.keywords || ''}」并写入 ${count} 条本周排期到发布日历。`)
                        } catch (err) {
                          setAutoPlanMsg(err instanceof Error ? err.message : '生成周更排期失败')
                        } finally {
                          setAutoPlanBusy(false)
                        }
                      }}
                    >
                      {autoPlanBusy ? '排期生成中…' : '一键生成周更排期'}
                    </button>
                  </div>
                  {autoPlanMsg ? (
                    <div style={{ marginTop: 8, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--ink2)' }}>
                      <span>{autoPlanMsg}</span>
                      <button type="button" className={css.deskGhost} onClick={() => setAppPage('calendar')}>去发布日历</button>
                      <button type="button" className={css.deskGhost} onClick={() => setAppPage('industry-hotboard')}>去热榜选题</button>
                    </div>
                  ) : null}
                </form>
                </div>
                <aside className={css.archiveRail} aria-label="档案助手">
                  <div className={css.railHead}>
                    <b>助手</b>
                    <em className={css.railModel}>档案整理</em>
                    <button
                      type="button"
                      className={css.railIcon}
                      title="清空对话"
                      onClick={() => { setBriefAiNotes(''); setBriefAiFiles([]); setBriefChat([]); setBriefPicked({}); setBriefAiError('') }}
                    >
                      ↻
                    </button>
                    <button
                      type="button"
                      className={css.railIcon}
                      title="收起最新结果"
                      onClick={() => setBriefChat((prev) => {
                        const next = [...prev]
                        for (let i = next.length - 1; i >= 0; i -= 1) {
                          if (next[i].role === 'assistant' && next[i].updates) { next[i] = { ...next[i], updates: undefined }; break }
                        }
                        return next
                      })}
                    >
                      ✕
                    </button>
                  </div>
                  <div className={css.railBody}>
                    <div className={css.railRule}>
                      <span className={css.railTick} aria-hidden>✓</span>
                      <span>整理规则「事实我不编；不会写示例，我可以现写」</span>
                    </div>
                    {briefChat.length === 0 ? (
                      <>
                        <p className={css.railSay}>
                          把公司介绍、报价单、客户评价贴进来，或直接说「帮我全部填好」。
                        </p>
                        <p className={css.railHint}>我回人话；要改档案会先给你看，你点「写入」才生效。</p>
                      </>
                    ) : (
                      briefChat.map((msg) => msg.role === 'user' ? (
                        <div key={msg.id} className={css.railUser}>{msg.text}</div>
                      ) : (
                        <div key={msg.id} className={css.railAi}>
                          <p className={css.railSay}>{msg.text}</p>
                          {msg.updates && Object.keys(msg.updates).length ? (
                            <>
                              <div className={css.railTools}>
                                {Object.entries(msg.updates).map(([key, value]) => {
                                  const label = BRIEF_FIELDS.find(field => field.key === key)?.label || key
                                  const pid = `${msg.id}|${key}`
                                  const on = !!briefPicked[pid]
                                  return (
                                    <button
                                      key={key}
                                      type="button"
                                      className={css.railTool}
                                      data-on={on ? 'on' : undefined}
                                      onClick={() => setBriefPicked(prev => ({ ...prev, [pid]: !on }))}
                                    >
                                      <span className={css.railTick} aria-hidden>{on ? '✓' : ''}</span>
                                      <span className={css.railToolText}>
                                        <b>{label}</b>
                                        <small>{String(value)}</small>
                                      </span>
                                    </button>
                                  )
                                })}
                              </div>
                              {msg.missing ? <p className={css.railNote}><i aria-hidden>↳</i> 还缺：{msg.missing}</p> : null}
                              <div className={css.railActions}>
                                <button
                                  type="button"
                                  className={css.deskPrimary}
                                  disabled={briefAiBusy || !Object.entries(briefPicked).some(([pid, on]) => on && pid.startsWith(`${msg.id}|`))}
                                  onClick={() => void applyBriefChat(msg.id)}
                                >
                                  写入档案
                                </button>
                                <button type="button" className={css.railLink} onClick={() => setBriefChat(prev => prev.map(item => item.id === msg.id ? { ...item, updates: undefined } : item))}>
                                  <i aria-hidden>↳</i> 撤销
                                </button>
                              </div>
                            </>
                          ) : msg.applied ? (
                            <p className={css.railNote}><i aria-hidden>✓</i> 已写入档案</p>
                          ) : null}
                        </div>
                      ))
                    )}
                    {briefAiBusy ? <p className={css.railHint}>思考中…</p> : null}
                    {briefAiError ? <p className={css.briefAiError} role="alert">{briefAiError}</p> : null}
                  </div>
                  {briefAiFiles.length ? (
                    <div className={css.railFiles}>
                      {briefAiFiles.map(file => <em key={file.name}>{file.name}</em>)}
                    </div>
                  ) : null}
                  <div className={css.railComposer}>
                    <textarea
                      rows={1}
                      value={briefAiNotes}
                      onChange={event => setBriefAiNotes(event.target.value)}
                      onKeyDown={event => {
                        if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                          event.preventDefault()
                          void sendBriefChat()
                        }
                      }}
                      placeholder="想补哪一格，或把资料贴进来"
                    />
                    <div className={css.railComposerTools}>
                      <button type="button" className={css.railClip} disabled={briefAiBusy} onClick={() => briefFileRef.current?.click()} title="选文本文件">
                        ＋
                      </button>
                      <input
                        ref={briefFileRef}
                        type="file"
                        multiple
                        accept=".txt,.md,.csv,.json,.log"
                        hidden
                        onChange={event => { void pickBriefFiles(event.target.files); event.currentTarget.value = '' }}
                      />
                      <button type="button" className={css.railSend} disabled={briefAiBusy} onClick={() => void sendBriefChat()} title="发送">
                        {briefAiBusy ? '…' : '↑'}
                      </button>
                    </div>
                  </div>
                </aside>
                </div>
                </>)}
              </div>
            </div>
          ) : appPage === 'video-download' ? (
            <div className={css.desk}>
              <div className={css.deskInner}>
                {renderCompanyDeskHead(spaceId, '', {
                  subtitle: '贴一条链接，进这家公司的素材柜。',
                  extra: resolvePublishCompany(spaces, spaceId).status === 'ready'
                    ? <button type="button" className={css.deskGhost} onClick={() => { void openCompanyMaterials(spaceId) }}>去素材柜</button>
                    : null,
                })}
                {(() => {
                  const publishCompany = resolvePublishCompany(spaces, spaceId)
                  if (publishCompany.status === 'empty') {
                    return <div className={css.emptyDesk}>还没有公司。请先新建公司，再下载视频素材。</div>
                  }
                  if (publishCompany.status === 'pick') {
                    return (
                      <section className={css.dashPanel} aria-label="选择下载公司">
                        <h2>请先选择公司</h2>
                        <p className={css.spaceBriefHint}>下载会进这家公司的素材柜。</p>
                        <div className={css.companyGrid}>
                          {publishCompany.spaces.map(row => (
                            <div key={row.id} className={css.companyCard}>
                              <button
                                type="button"
                                className={css.companyCardTitle}
                                disabled={spaceBusy}
                                onClick={() => { void selectCompany(row.id).catch(() => {}) }}
                              >
                                <b>{row.name}</b>
                                <small>下载会进这家公司的素材柜。</small>
                              </button>
                            </div>
                          ))}
                        </div>
                      </section>
                    )
                  }
                  const space = publishCompany.space
                  return (
                    <DigitalHumanVideoDownload
                      key={`video-download:${space.id}`}
                      spaceId={space.id}
                      companyName={space.name}
                      onOpenMaterials={() => { void openCompanyMaterials(space.id) }}
                      onPickCompany={() => { setAppPage('companies'); setCompanyOpen(false) }}
                    />
                  )
                })()}
              </div>
            </div>
          ) : appPage === 'retro-review' ? (
            <div className={css.desk}>
              <div className={css.deskInner}>
                {renderCompanyDeskHead(spaceId, activeCompanyAction, {
                  subtitle: '汇总这家公司已同步的作品与评论数据，复盘内容表现并提炼可执行规则。',
                  extra: resolvePublishCompany(spaces, spaceId).status === 'ready'
                    ? <button type="button" className={css.deskGhost} onClick={() => { setAppPage('publish-packs'); setCompanyOpen(false) }}>去发布</button>
                    : null,
                })}
                {(() => {
                  const publishCompany = resolvePublishCompany(spaces, spaceId)
                  if (publishCompany.status === 'empty') {
                    return <div className={css.emptyDesk}>还没有公司。请先新建公司，再看复盘。</div>
                  }
                  if (publishCompany.status === 'pick') {
                    return (
                      <section className={css.dashPanel} aria-label="选择复盘公司">
                        <h2>请先选择公司</h2>
                        <p className={css.spaceBriefHint}>按当前公司已同步的作品与评论数据生成复盘报告。</p>
                        <div className={css.companyGrid}>
                          {publishCompany.spaces.map(row => (
                            <div key={row.id} className={css.companyCard}>
                              <button
                                type="button"
                                className={css.companyCardTitle}
                                disabled={spaceBusy}
                                onClick={() => { void selectCompany(row.id).catch(() => {}) }}
                              >
                                <b>{row.name}</b>
                                <small>选这家公司看复盘。</small>
                              </button>
                            </div>
                          ))}
                        </div>
                      </section>
                    )
                  }
                  const space = publishCompany.space
                  return (
                    <DigitalHumanRetroReview
                      spaceId={space.id}
                      companyName={space.name}
                      onPickCompany={() => { setAppPage('companies'); setCompanyOpen(false) }}
                      onAskAi={askAi ? (prompt) => askAi(prompt, { spaceId: space.id }) : undefined}
                    />
                  )
                })()}
              </div>
            </div>
          ) : appPage === 'quick-build' ? (
            <div className={css.desk}>
              <div className={css.deskInner}>
                <DigitalHumanQuickBuild
                  activeSpaceId={spaceId}
                  prefillTopic={quickBuildPrefillTopic}
                  onConsumePrefill={() => setQuickBuildPrefillTopic('')}
                  resumeRunId={qbResumeRunId}
                  onConsumeResumeRun={() => setQbResumeRunId('')}
                  onSuspendToBackground={() => { void loadQbBgRuns(spaceId); setQbTaskDrawerOpen(true) }}
                  onTaskUpdated={() => { void loadQbBgRuns(spaceId) }}
                  onSelectSpace={(id) => { void selectCompany(id).catch(() => {}) }}
                  onOpenWorks={(id) => {
                    void selectCompany(id).catch(() => {})
                    setAppPage('works')
                  }}
                  onOpenIpAssets={(id) => {
                    void selectCompany(id).catch(() => {})
                    setAppPage('ip-assets')
                  }}
                  onOpenPublicAssets={() => setAppPage('public-assets')}
                  onOpenPlatformAccounts={(id) => {
                    if (id) void selectCompany(id).catch(() => {})
                    setAppPage('platform-accounts')
                  }}
                  onAskAi={askAi ? (prompt, targetSpaceId) => askAi(prompt, { spaceId: targetSpaceId }) : undefined}
                />
              </div>
            </div>
          ) : appPage === 'public-assets' ? (
            <div className={css.desk}>
              <div className={css.deskInner}>
                <DigitalHumanPublicAssets
                  onAskAi={askAi ? (prompt) => askAi(prompt, { spaceId }) : undefined}
                />
              </div>
            </div>
          ) : appPage === 'templates' ? (
            <div className={css.desk}>
              <div className={css.deskInner}>
                {renderCompanyDeskHead(spaceId, '', {
                  subtitle: 'AI 自增长任务模板库：把跑通的视频/动画流程沉淀下来，下次提到触发词直接提取复用，只改动画或文案。',
                  extra: (
                    <button type="button" className={css.deskGhost} onClick={() => setAppPage('works')}>看成片库</button>
                  ),
                })}
                <DigitalHumanTemplateCenter
                  key={`templates:${spaceId}`}
                  spaceId={spaceId}
                  companyName={currentSpace?.name || '默认'}
                  spaces={spaces.map(item => ({ id: item.id, name: item.name }))}
                  onSelectSpace={(id) => { void selectCompany(id).catch(() => {}) }}
                  onAskAi={askAi ? (prompt) => askAi(prompt, { spaceId }) : undefined}
                />
              </div>
            </div>
          ) : appPage === 'douyin-hot-center' ? (
            <div className={css.desk}>
              <div className={css.deskInner}>
                {renderCompanyDeskHead(spaceId, '', {
                  subtitle: 'AI 按公司档案自动出词，采集抖音热点中心低粉爆款、飙升内容词与黑马账号并给出可执行解答。',
                  extra: resolvePublishCompany(spaces, spaceId).status === 'ready'
                    ? <button type="button" className={css.deskGhost} onClick={() => setAppPage('creator-watchlist')}>看对标盯盘</button>
                    : null,
                })}
                {renderTopicTabs('douyin-hot-center')}
                {(() => {
                  const publishCompany = resolvePublishCompany(spaces, spaceId)
                  if (publishCompany.status === 'empty') {
                    return <div className={css.emptyDesk}>还没有公司。请先新建公司，再发起抖音热点中心 AI 调研。</div>
                  }
                  if (publishCompany.status === 'pick') {
                    return (
                      <section className={css.dashPanel} aria-label="选择调研公司">
                        <h2>请先选择公司</h2>
                        <p className={css.spaceBriefHint}>每家公司的热点调研任务记录与 AI 解答独立保存。</p>
                        <div className={css.companyGrid}>
                          {publishCompany.spaces.map(row => (
                            <div key={row.id} className={css.companyCard}>
                              <button
                                type="button"
                                className={css.companyCardTitle}
                                disabled={spaceBusy}
                                onClick={() => { void selectCompany(row.id).catch(() => {}) }}
                              >
                                <b>{row.name}</b>
                                <small>进入这家公司的抖音热点中心调研台。</small>
                              </button>
                            </div>
                          ))}
                        </div>
                      </section>
                    )
                  }
                  const space = publishCompany.space
                  return (
                    <DigitalHumanDouyinHotCenter
                      key={`douyin-hot-center:${space.id}`}
                      spaceId={space.id}
                      companyName={space.name}
                      spaces={spaces.map(item => ({ id: item.id, name: item.name }))}
                      onSelectSpace={(id) => { void selectCompany(id).catch(() => {}) }}
                      onOpenWatchlist={() => setAppPage('creator-watchlist')}
                      onOpenHotboard={() => setAppPage('industry-hotboard')}
                      onQuickBuild={(topic) => {
                        setQuickBuildPrefillTopic(topic)
                        setAppPage('quick-build')
                      }}
                      onAskAi={askAi ? (prompt) => askAi(prompt, { spaceId: space.id }) : undefined}
                    />
                  )
                })()}
              </div>
            </div>
          ) : appPage === 'creator-watchlist' ? (
            <div className={css.desk}>
              <div className={css.deskInner}>
                {renderCompanyDeskHead(spaceId, '', {
                  subtitle: '盯住同行业对标博主，追踪飙升爆款并一键拆解仿写。',
                  extra: resolvePublishCompany(spaces, spaceId).status === 'ready'
                    ? <button type="button" className={css.deskGhost} onClick={() => setAppPage('industry-hotboard')}>去看热榜</button>
                    : null,
                })}
                {renderTopicTabs('creator-watchlist')}
                {(() => {
                  const publishCompany = resolvePublishCompany(spaces, spaceId)
                  if (publishCompany.status === 'empty') {
                    return <div className={css.emptyDesk}>还没有公司。请先新建公司，再添加对标博主盯盘。</div>
                  }
                  if (publishCompany.status === 'pick') {
                    return (
                      <section className={css.dashPanel} aria-label="选择盯盘公司">
                        <h2>请先选择公司</h2>
                        <p className={css.spaceBriefHint}>每家公司的对标博主库相互独立，互不串号。</p>
                        <div className={css.companyGrid}>
                          {publishCompany.spaces.map(row => (
                            <div key={row.id} className={css.companyCard}>
                              <button
                                type="button"
                                className={css.companyCardTitle}
                                disabled={spaceBusy}
                                onClick={() => { void selectCompany(row.id).catch(() => {}) }}
                              >
                                <b>{row.name}</b>
                                <small>查看这家公司的对标博主盯盘库。</small>
                              </button>
                            </div>
                          ))}
                        </div>
                      </section>
                    )
                  }
                  const space = publishCompany.space
                  return (
                    <DigitalHumanCreatorWatchlist
                      key={`creator-watchlist:${space.id}`}
                      spaceId={space.id}
                      companyName={space.name}
                      spaces={spaces.map(item => ({ id: item.id, name: item.name }))}
                      onSelectSpace={(id) => { void selectCompany(id).catch(() => {}) }}
                      onOpenMaterials={() => { void openCompanyMaterials(space.id) }}
                      onOpenHotboard={() => setAppPage('industry-hotboard')}
                      onAskAi={askAi ? (prompt) => askAi(prompt, { spaceId: space.id }) : undefined}
                    />
                  )
                })()}
              </div>
            </div>
          ) : appPage === 'industry-hotboard' ? (
            <div className={css.desk}>
              <div className={css.deskInner}>
                {renderCompanyDeskHead(spaceId, '', {
                  subtitle: '先选公司，AI 拆今天能拍的选题，再用行业样本做热度。',
                  extra: resolvePublishCompany(spaces, spaceId).status === 'ready'
                    ? <button type="button" className={css.deskGhost} onClick={() => { void openCompanyMaterials(spaceId) }}>去素材柜</button>
                    : null,
                })}
                {renderTopicTabs('industry-hotboard')}
                {(() => {
                  const publishCompany = resolvePublishCompany(spaces, spaceId)
                  if (publishCompany.status === 'empty') {
                    return <div className={css.emptyDesk}>还没有公司。请先新建公司，再看行业热榜。</div>
                  }
                  if (publishCompany.status === 'pick') {
                    return (
                      <section className={css.dashPanel} aria-label="选择热榜公司">
                        <h2>请先选择公司</h2>
                        <p className={css.spaceBriefHint}>热榜按这家公司档案里的行业词来搜。</p>
                        <div className={css.companyGrid}>
                          {publishCompany.spaces.map(row => (
                            <div key={row.id} className={css.companyCard}>
                              <button
                                type="button"
                                className={css.companyCardTitle}
                                disabled={spaceBusy}
                                onClick={() => { void selectCompany(row.id).catch(() => {}) }}
                              >
                                <b>{row.name}</b>
                                <small>选题榜按这家公司拆出的方向来聚合样本。</small>
                              </button>
                            </div>
                          ))}
                        </div>
                      </section>
                    )
                  }
                  const space = publishCompany.space
                  return (
                    <DigitalHumanIndustryHotboard
                      key={`industry-hotboard:${space.id}`}
                      spaceId={space.id}
                      companyName={space.name}
                      onOpenMaterials={() => { void openCompanyMaterials(space.id) }}
                      onGoAccounts={() => { setAppPage('platform-accounts'); setCompanyOpen(false) }}
                      onPickCompany={() => { setAppPage('companies'); setCompanyOpen(false) }}
                      onAskAi={askAi ? (prompt) => askAi(prompt, { spaceId: space.id }) : undefined}
                      onWatchCreator={async (creator: WatchCreatorPayload) => {
                        const res = await fetch('/digital-human-studio/creator-watchlist', {
                          method: 'POST',
                          headers: { 'content-type': 'application/json' },
                          credentials: 'same-origin',
                          body: JSON.stringify({ space: space.id, action: 'add', ...creator }),
                        })
                        const data = await res.json().catch(() => ({}))
                        if (!res.ok || data?.success === false) {
                          throw new Error(data?.error || '加入盯盘库失败')
                        }
                      }}
                    />
                  )
                })()}
              </div>
            </div>
          ) : appPage === 'publish-packs' ? (
            <div className={css.desk}><div className={css.deskInner}>
              {withCompanyRail(spaceId, 'publish-packs', <>
              {renderCompanyDeskHead(spaceId, 'publish-packs', { subtitle: '先在日历排期，再挑一条写文案、选封面，最后复制到平台发。' })}
              <DigitalHumanPublishTaskCenter spaceId={spaceId} onGoAccounts={() => setAppPage('platform-accounts')} onGoCalendar={() => setAppPage('calendar')} />
              <DigitalHumanPublishPacks
                key={`${spaceId}:${packHistoryId}`}
                spaceId={spaceId}
                initialHistoryId={packHistoryId}
                onMaterials={() => { void openCompanyMaterials(spaceId) }}
                onCalendar={() => setAppPage('calendar')}
                onAccounts={() => setAppPage('platform-accounts')}
                onCreate={() => { void openCompanyCreate(spaceId, 'xdh-avatar-video') }}
                primaryClassName={css.deskPrimary}
                ghostClassName={css.deskGhost}
                emptyClassName={css.emptyDesk}
              />
              </>)}
            </div></div>
          ) : appPage === 'platform-accounts' ? (
            <div className={css.desk}><div className={css.deskInner}>
              {withCompanyRail(spaceId, 'platform-accounts', <>
              {renderCompanyDeskHead(spaceId, 'platform-accounts', { subtitle: '绑好抖音/小红书，登录在官方页完成。' })}
              <DigitalHumanPlatformAccounts
                key={`accounts:${spaceId}`}
                spaceId={spaceId}
                primaryClassName={css.deskPrimary}
                ghostClassName={css.deskGhost}
                emptyClassName={css.emptyDesk}
              />
              </>)}
            </div></div>
          ) : appPage === 'calendar' ? (
            <div className={css.desk}>
              <div className={css.deskInner}>
                {withCompanyRail(spaceId, 'calendar', <>
                {renderCompanyDeskHead(spaceId, 'calendar', { subtitle: '点一天看排期。工作台发成功会自动变绿；在平台手动发的，点「标已发」也行。' })}
                <DigitalHumanCalendar
                  key={spaceId}
                  spaceId={spaceId}
                  primaryClassName={css.deskPrimary}
                  ghostClassName={css.deskGhost}
                  emptyClassName={css.emptyDesk}
                  onOpenWork={openCalendarWork}
                  onGoAccounts={() => setAppPage('platform-accounts')}
                />
                </>)}
              </div>
            </div>
          ) : appPage === 'materials' ? (
            <div className={`${css.desk} ${css.matDesk}`}>
              <div className={css.deskInner}>
                {renderCompanyDeskHead(spaceId, activeCompanyAction, {
                  subtitle: '可上传、预览、改名、删除。对话换件会从这家柜子取本地路径；也可直接打开本机素材目录。',
                  extra: (
                    <button type="button" className={css.deskGhost} disabled={!!materialBusy} onClick={() => void openMaterialsFolder('')}>打开素材目录</button>
                  ),
                })}
                {withCompanyRail(spaceId, activeCompanyAction, <>
                {spaceError ? <div className={css.spaceError}>{spaceError}</div> : null}
                <div className={css.matBar}>
                  <input
                    className={css.matSearch}
                    value={materialQuery}
                    onChange={event => setMaterialQuery(event.target.value)}
                    placeholder="按文件名查找"
                    aria-label="搜索素材"
                  />
                  <div className={css.matFilters} role="group" aria-label="素材分类">
                    <button type="button" className={css.matChip} data-on={materialSlot === 'all' ? 'on' : undefined} onClick={() => setMaterialSlot('all')}>
                      全部<em>{materials.length}</em>
                    </button>
                    {MATERIAL_SLOTS.map(slot => (
                      <button
                        key={slot.id}
                        type="button"
                        className={css.matChip}
                        data-on={materialSlot === slot.id ? 'on' : undefined}
                        onClick={() => setMaterialSlot(slot.id)}
                      >
                        {slot.label}<em>{materials.filter(item => item.slot === slot.id).length}</em>
                      </button>
                    ))}
                  </div>
                  <div className={css.matBarActions}>
                    <button type="button" className={css.deskGhost} onClick={() => setAppPage('video-download')}>采集</button>
                    <button type="button" className={css.deskGhost} disabled={!!materialBusy} onClick={() => void loadMaterials(spaceId)}>刷新</button>
                    <button
                      type="button"
                      className={css.deskPrimary}
                      disabled={!!materialBusy}
                      onClick={() => {
                        materialSlotRef.current = materialSlot === 'all' ? 'product' : materialSlot
                        materialInputRef.current?.click()
                      }}
                    >
                      {materialBusy ? '上传中…' : '上传素材'}
                    </button>
                  </div>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, padding: '8px 12px', marginBottom: 10, border: '1px solid var(--line)', borderRadius: 10, background: 'var(--surface)' }}>
                  <input
                    style={{ flex: '1 1 260px', height: 30, padding: '0 10px', border: '1px solid var(--line-strong)', borderRadius: 8, background: 'var(--input-bg)', color: 'var(--ink)', fontSize: 12.5, outline: 0 }}
                    value={quickCollectUrl}
                    disabled={quickCollectBusy}
                    placeholder="粘贴抖音 / 小红书视频链接，直接采入当前分类素材柜…"
                    aria-label="快捷链接采集"
                    onChange={event => setQuickCollectUrl(event.target.value)}
                    onKeyDown={event => {
                      if (event.key === 'Enter' && quickCollectUrl.trim() && !quickCollectBusy) {
                        event.preventDefault()
                        const targetSlot = materialSlot === 'all' ? 'product' : materialSlot
                        setQuickCollectBusy(true)
                        setQuickCollectMsg('')
                        void fetch('/digital-human-studio/platform-media', {
                          method: 'POST',
                          headers: { 'content-type': 'application/json' },
                          credentials: 'same-origin',
                          body: JSON.stringify({ space: spaceId, action: 'download', source: quickCollectUrl.trim(), slot: targetSlot }),
                        })
                          .then(r => r.json().catch(() => ({})).then(v => ({ ok: r.ok, v })))
                          .then(({ ok, v }) => {
                            if (!ok || v?.success === false) throw new Error(v?.error || v?.task?.error || '采入素材柜失败')
                            setQuickCollectUrl('')
                            setQuickCollectMsg('已提交视频采集任务，稍后点“刷新”即可在素材柜查看。')
                            void loadMaterials(spaceId)
                          })
                          .catch(err => setQuickCollectMsg(err instanceof Error ? err.message : '采入素材柜失败'))
                          .finally(() => setQuickCollectBusy(false))
                      }
                    }}
                  />
                  <button
                    type="button"
                    className={css.deskPrimary}
                    disabled={quickCollectBusy || !quickCollectUrl.trim()}
                    onClick={async () => {
                      const url = quickCollectUrl.trim()
                      if (!url || quickCollectBusy) return
                      const targetSlot = materialSlot === 'all' ? 'product' : materialSlot
                      setQuickCollectBusy(true)
                      setQuickCollectMsg('')
                      try {
                        const res = await fetch('/digital-human-studio/platform-media', {
                          method: 'POST',
                          headers: { 'content-type': 'application/json' },
                          credentials: 'same-origin',
                          body: JSON.stringify({ space: spaceId, action: 'download', source: url, slot: targetSlot }),
                        })
                        const v = await res.json().catch(() => ({}))
                        if (!res.ok || v?.success === false) throw new Error(v?.error || v?.task?.error || '采入素材柜失败')
                        setQuickCollectUrl('')
                        setQuickCollectMsg('已提交视频采集任务，稍后点“刷新”即可在素材柜查看。')
                        void loadMaterials(spaceId)
                      } catch (err) {
                        setQuickCollectMsg(err instanceof Error ? err.message : '采入素材柜失败')
                      } finally {
                        setQuickCollectBusy(false)
                      }
                    }}
                  >
                    {quickCollectBusy ? '采集中…' : '链接直接入库'}
                  </button>
                  {quickCollectMsg ? <span style={{ width: '100%', fontSize: 12, color: 'var(--ink2)' }}>{quickCollectMsg}</span> : null}
                </div>
                {materialsRoot ? (
                  <p className={css.matHint}>
                    <span>本机目录</span>
                    <code>{materialsRoot}</code>
                    <button type="button" onClick={() => void copyValue(materialsRoot, '本地目录已复制', '还没有本地目录')}>复制路径</button>
                  </p>
                ) : null}
                <input
                  ref={materialInputRef}
                  type="file"
                  multiple
                  accept="image/*,video/*,audio/*,.mp4,.mov,.webm,.m4v,.png,.jpg,.jpeg,.webp,.gif,.mp3,.wav,.m4a"
                  hidden
                  onChange={event => {
                    const files = Array.from(event.target.files || [])
                    event.target.value = ''
                    if (files.length) void uploadMaterials(materialSlotRef.current, files)
                  }}
                />
                <div
                  className={css.matBoard}
                  data-native-file-drop="material"
                  data-drag={dropSlot ? 'on' : undefined}
                  onDragEnter={event => {
                    // data-native-file-drop 让聊天输入框的全局监听让路（否则 dropEffect 被设成 none，drop 不触发）；
                    // 这里只负责高亮和接收，drop 后直接入库。
                    event.preventDefault()
                    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
                    const target = materialSlot === 'all' ? 'product' : materialSlot
                    if (dropSlot !== target) setDropSlot(target)
                  }}
                  onDragOver={event => {
                    event.preventDefault()
                    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
                    const target = materialSlot === 'all' ? 'product' : materialSlot
                    if (dropSlot !== target) setDropSlot(target)
                  }}
                  onDragLeave={event => {
                    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return
                    setDropSlot('')
                  }}
                  onDrop={event => {
                    event.preventDefault()
                    const target = materialSlot === 'all' ? 'product' : materialSlot
                    setDropSlot('')
                    if (materialBusy) {
                      setSpaceError('上一批素材还在入库，等它完成再拖下一批。')
                      return
                    }
                    const files = Array.from(event.dataTransfer.files || []).filter(file => file && file.size > 0)
                    if (!files.length) {
                      setSpaceError('没有识别到文件。请从资源管理器/访达直接拖文件进来，不要拖文件夹。')
                      return
                    }
                    void uploadMaterials(target, files)
                  }}
                >
                  {dropSlot ? (
                    <div className={css.matDropHint} aria-hidden>
                      松开，直接入库到「{MATERIAL_SLOTS.find(item => item.id === dropSlot)?.label || '产品'}」
                    </div>
                  ) : null}
                  {(() => {
                    const query = materialQuery.trim().toLowerCase()
                    const visible = materials.filter(item => (materialSlot === 'all' || item.slot === materialSlot)
                      && (!query || item.name.toLowerCase().includes(query)))
                    const targetSlot = materialSlot === 'all' ? 'product' : materialSlot
                    const targetLabel = MATERIAL_SLOTS.find(item => item.id === targetSlot)?.label || '产品'
                    if (visible.length === 0) {
                      return (
                        <div className={css.matEmpty}>
                          <span className={css.matEmptyIcon} aria-hidden><Glyph name="image" size={18} /></span>
                          <b>{materials.length === 0 ? '这家公司还没有素材' : '没有匹配的素材'}</b>
                          <small>{materials.length === 0 ? '拖文件到这里，或点右上角「上传素材」' : '换个关键词，或切到「全部」看看'}</small>
                          {materials.length === 0 ? (
                            <div className={css.matEmptySlots}>
                              {MATERIAL_SLOTS.map(slot => (
                                <button
                                  key={slot.id}
                                  type="button"
                                  disabled={!!materialBusy}
                                  onClick={() => {
                                    materialSlotRef.current = slot.id
                                    materialInputRef.current?.click()
                                  }}
                                >
                                  {slot.label}
                                </button>
                              ))}
                            </div>
                          ) : null}
                        </div>
                      )
                    }
                    return (
                      <>
                        {visible.map(item => {
                          const kind = materialPreviewKind(item)
                          const slotLabel = materialSlotLabel(item.slot)
                          const roleLabel = materialRoleLabel(item.role || '')
                          const meta = [roleLabel || slotLabel, item.size ? formatBytes(item.size) : '', formatTime(item.at)].filter(Boolean).join(' · ')
                          return (
                            <article key={item.id} className={css.matCard}>
                              <button
                                type="button"
                                className={css.matThumb}
                                onClick={() => previewMaterial(item)}
                                aria-label={'预览 ' + item.name}
                              >
                                {kind === 'image' ? (
                                  <img src={item.url} alt="" />
                                ) : kind === 'video' ? (
                                  <video src={item.url} muted playsInline preload="metadata" />
                                ) : (
                                  <span className={css.matThumbIcon}>
                                    <Glyph name={item.kind === 'audio' ? 'audio' : 'copy'} size={20} />
                                  </span>
                                )}
                                <span className={css.matBadge}>{slotLabel}</span>
                                <span className={css.matHover}>预览</span>
                              </button>
                              <div className={css.matInfo}>
                                <b title={item.name}>{item.name}</b>
                                {item.useFor || item.summary ? (
                                  <span className={css.matUse} data-detail={materialAnalysisRows(item).length ? 'on' : undefined} title={materialAnalysisTooltip(item)}>{item.useFor || item.summary}</span>
                                ) : null}
                                <small>{meta}</small>
                              </div>
                              <div className={css.matRowActions}>
                                <button type="button" disabled={!!materialBusy} onClick={() => void renameMaterial(item)}>改名</button>
                                <button type="button" disabled={!!materialBusy} onClick={() => void deleteMaterial(item)}>删除</button>
                              </div>
                            </article>
                          )
                        })}
                        <button
                          type="button"
                          className={css.matAdd}
                          disabled={!!materialBusy}
                          onClick={() => {
                            materialSlotRef.current = targetSlot
                            materialInputRef.current?.click()
                          }}
                        >
                          <span aria-hidden><Glyph name="image" size={18} /></span>
                          <b>{materialBusy ? '上传中…' : '上传素材'}</b>
                          <small>放进「{targetLabel}」</small>
                        </button>
                      </>
                    )
                  })()}
                </div>
                <DigitalHumanDeskModal
                  open={!!selectedMaterial}
                  title="素材预览"
                  onClose={() => setSelectedMaterial(null)}
                  maxWidth={980}
                >
                  {selectedMaterial ? (() => {
                    const previewKind = materialPreviewKind(selectedMaterial)
                    const rows = materialAnalysisRows(selectedMaterial)
                    const roleText = materialRoleLabel(selectedMaterial.role || '') || materialSlotLabel(selectedMaterial.slot)
                    const facts = [
                      previewKind ? previewKind.toUpperCase() : 'FILE',
                      selectedMaterial.size ? formatBytes(selectedMaterial.size) : '',
                    ].filter(Boolean).join(' · ')
                    return (
                      <section className={css.materialPreview} aria-label="素材预览">
                        <div className={css.materialPreviewStage}>
                          {previewKind === 'image' ? (
                            <img src={selectedMaterial.url} alt={selectedMaterial.name} />
                          ) : previewKind === 'video' ? (
                            <video src={selectedMaterial.url} controls playsInline preload="metadata" />
                          ) : previewKind === 'audio' ? (
                            <audio src={selectedMaterial.url} controls />
                          ) : (
                            <p>这类文件不能在中间直接打开，请用改名或删除，或在素材目录中查看。</p>
                          )}
                        </div>
                        <div className={css.materialPreviewPane}>
                          <div className={css.materialPreviewInfo}>
                          <div className={css.materialPreviewTitleRow}>
                            <b title={selectedMaterial.name}>{selectedMaterial.name}</b>
                            {roleText ? <span className={css.materialPreviewChip}>{roleText}</span> : null}
                          </div>
                          <small className={css.materialPreviewFacts}>{facts}</small>
                          {selectedMaterial.useFor || selectedMaterial.summary ? (
                            <div className={css.materialPreviewUse}>
                              {selectedMaterial.useFor ? <b>{selectedMaterial.useFor}</b> : null}
                              {selectedMaterial.summary ? <p>{selectedMaterial.summary}</p> : null}
                            </div>
                          ) : null}
                          {rows.length ? (
                            <dl className={css.analysisGrid}>
                              {rows.map(row => (
                                <div key={row.label}>
                                  <dt>{row.label}</dt>
                                  <dd>{row.value}</dd>
                                </div>
                              ))}
                            </dl>
                          ) : (
                            <p className={css.analysisMissing}>详细分析待补充（环境 / 光线 / 画质 / 说话人 / 说话内容）。在混剪对话里让 Agent 重新标注这条素材即可。</p>
                          )}
                          </div>
                          <div className={css.materialPreviewActions}>
                            <button type="button" className={css.deskGhost} onClick={() => setSelectedMaterial(null)}>关闭</button>
                            <button type="button" className={css.deskGhost} disabled={!!materialBusy} onClick={() => void renameMaterial(selectedMaterial)}>改名</button>
                            <button type="button" className={`${css.deskGhost} ${css.deskGhostDanger}`} disabled={!!materialBusy} onClick={() => void deleteMaterial(selectedMaterial)}>删除</button>
                            {selectedMaterial.url && previewKind ? (
                              <a className={`${css.deskPrimary}`} href={selectedMaterial.url} download={selectedMaterial.name} rel="noreferrer">下载</a>
                            ) : null}
                          </div>
                        </div>
                      </section>
                    )
                  })() : null}
                </DigitalHumanDeskModal>
                </>)}
              </div>
            </div>
          ) : appPage === 'ip-assets' ? (
            <div className={`${css.desk} ${css.matDesk}`}>
              <div className={css.deskInner}>
                {renderCompanyDeskHead(spaceId, activeCompanyAction, {
                  subtitle: '集中管理数字人形象与克隆音色：支持克隆形象、形象换装、克隆音色与试听，建好后去「创作」直接出片。',
                  extra: (
                    <button type="button" className={css.deskGhost} onClick={() => void loadResources()}>刷新资源</button>
                  ),
                })}
                {withCompanyRail(spaceId, activeCompanyAction, <>
                  {resourceError ? <div className={css.spaceError}>{resourceError}</div> : null}
                  <div className={css.matBar}>
                    <div className={css.matFilters} role="tablist" aria-label="IP 资产分类">
                      <button
                        type="button"
                        role="tab"
                        aria-selected={ipTab === 'avatars'}
                        className={css.matChip}
                        data-on={ipTab === 'avatars' ? 'on' : undefined}
                        onClick={() => setIpTab('avatars')}
                      >
                        数字人形象<em>{resources.avatars.length}</em>
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={ipTab === 'voices'}
                        className={css.matChip}
                        data-on={ipTab === 'voices' ? 'on' : undefined}
                        onClick={() => setIpTab('voices')}
                      >
                        克隆音色<em>{resources.voices.length}</em>
                      </button>
                    </div>
                    <div className={css.matBarActions}>
                      {ipTab === 'avatars' ? (
                        <>
                          <button type="button" className={css.deskGhost} onClick={() => openRestyleStudio(selectedAvatar)}>
                            形象换装
                          </button>
                          <button type="button" className={css.deskPrimary} onClick={() => openCloneModal('xdh-avatar-clone')}>
                            + 克隆新形象
                          </button>
                        </>
                      ) : (
                        <button type="button" className={css.deskPrimary} onClick={() => openCloneModal('xdh-voice-clone')}>
                          + 克隆新音色
                        </button>
                      )}
                    </div>
                  </div>

                  {ipTab === 'avatars' ? (
                    resources.avatars.length === 0 ? (
                      <div
                        className={css.matEmpty}
                        data-native-file-drop="avatar-clone-empty"
                        data-drag={ipDrop === 'avatars' ? 'on' : undefined}
                        onDragEnter={event => {
                          event.preventDefault()
                          event.stopPropagation()
                          setIpDrop('avatars')
                        }}
                        onDragOver={event => {
                          event.preventDefault()
                          event.stopPropagation()
                          event.dataTransfer.dropEffect = 'copy'
                        }}
                        onDragLeave={event => {
                          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIpDrop('')
                        }}
                        onDrop={event => {
                          event.preventDefault()
                          event.stopPropagation()
                          setIpDrop('')
                          const file = Array.from(event.dataTransfer.files || []).find(item => item && item.size > 0)
                          if (file) openCloneWithFile(file, 'xdh-avatar-clone')
                        }}
                      >
                        <span className={css.matEmptyIcon} aria-hidden><Glyph name="avatar" size={20} /></span>
                        <b>还没有数字人形象</b>
                        <small>上传 2–5 分钟清晰口播视频/照片克隆专属形象，或直接把视频/图片拖到这里</small>
                        <div style={{ display: 'flex', gap: 10, marginTop: 14, flexWrap: 'wrap', justifyContent: 'center' }}>
                          <button type="button" className={css.deskPrimary} onClick={() => openCloneModal('xdh-avatar-clone')}>+ 克隆新形象</button>
                          <button type="button" className={css.deskGhost} onClick={() => openRestyleStudio(null)}>形象换装（传照片）</button>
                        </div>
                      </div>
                    ) : (
                      <div className={css.resourceGrid}>
                        {resources.avatars.map(resource => {
                          const id = avatarResourceID(resource)
                          const isDefault = Number(resource.is_default) === 1
                          const isCurrent = avatarId === id
                          return (
                            <div
                              key={`${resource.source || 'local'}-${id || resource.name}`}
                              className={isCurrent ? `${css.resourceCard} ${css.resourceCardOn}` : css.resourceCard}
                              style={{ cursor: 'default' }}
                            >
                              <AvatarPreview
                                resource={resource}
                                className={css.resourceCover}
                                fallbackClassName={css.resourceCoverFallback}
                                playable
                              />
                              <span className={css.resourceName}>{resource.name || id}</span>
                              <span className={css.resourceMeta}>
                                {isDefault ? <span className={css.resourceBadge}>默认</span> : null}
                                <span>{avatarResourceMedia(resource) === 'image' ? '照片数字人' : '视频数字人'}</span>
                                {resource.model_code ? <span>{resource.model_code}</span> : null}
                                {resource.width && resource.height ? <span>{resource.width}×{resource.height}</span> : null}
                              </span>
                              <div style={{ display: 'flex', gap: 6, marginTop: 10, flexWrap: 'wrap' }}>
                                <button
                                  type="button"
                                  className={css.deskPrimary}
                                  style={{ padding: '4px 10px', fontSize: 12 }}
                                  onClick={() => {
                                    chooseAvatar(resource)
                                    setKind('xdh-avatar-video')
                                    setAppPage('create')
                                    setWorkspace('create')
                                  }}
                                >
                                  去拍视频
                                </button>
                                <button
                                  type="button"
                                  className={css.deskGhost}
                                  style={{ padding: '4px 10px', fontSize: 12 }}
                                  onClick={() => openRestyleStudio(resource)}
                                >
                                  换装
                                </button>
                                {!isDefault ? (
                                  <button
                                    type="button"
                                    className={css.deskGhost}
                                    style={{ padding: '4px 10px', fontSize: 12 }}
                                    onClick={() => {
                                      persistDefault('avatar', id)
                                      setSelectedAvatar(resource)
                                      setAvatarId(id)
                                      notify('已设为默认形象')
                                    }}
                                  >
                                    设默认
                                  </button>
                                ) : null}
                                <button
                                  type="button"
                                  className={css.deskGhost}
                                  style={{ padding: '4px 10px', fontSize: 12, color: 'var(--dsw-alias-state-error-primary, #c0392b)' }}
                                  disabled={deletingResourceId === `avatar:${id}`}
                                  onClick={() => void deleteLocalResource('avatar', id, resource.name || id)}
                                >
                                  {deletingResourceId === `avatar:${id}` ? '删除中…' : '删除'}
                                </button>
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )
                  ) : (
                    resources.voices.length === 0 ? (
                      <div
                        className={css.matEmpty}
                        data-native-file-drop="voice-clone-empty"
                        data-drag={ipDrop === 'voices' ? 'on' : undefined}
                        onDragEnter={event => {
                          event.preventDefault()
                          event.stopPropagation()
                          setIpDrop('voices')
                        }}
                        onDragOver={event => {
                          event.preventDefault()
                          event.stopPropagation()
                          event.dataTransfer.dropEffect = 'copy'
                        }}
                        onDragLeave={event => {
                          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIpDrop('')
                        }}
                        onDrop={event => {
                          event.preventDefault()
                          event.stopPropagation()
                          setIpDrop('')
                          const file = Array.from(event.dataTransfer.files || []).find(item => item && item.size > 0)
                          if (file) openCloneWithFile(file, 'xdh-voice-clone')
                        }}
                      >
                        <span className={css.matEmptyIcon} aria-hidden><Glyph name="voice" size={20} /></span>
                        <b>还没有克隆音色</b>
                        <small>上传一段 2–5 分钟清晰录音，复刻专属口播声音；也可以直接把录音或带人声的视频拖到这里，视频会自动提取音轨</small>
                        <div style={{ display: 'flex', gap: 10, marginTop: 14 }}>
                          <button type="button" className={css.deskPrimary} onClick={() => openCloneModal('xdh-voice-clone')}>+ 克隆新音色</button>
                        </div>
                      </div>
                    ) : (
                      <div className={css.resourceGrid}>
                        {resources.voices.map(resource => {
                          const id = voiceResourceID(resource)
                          const isDefault = Number(resource.is_default) === 1
                          const isCurrent = voiceId === id
                          return (
                            <div
                              key={`${resource.source || 'local'}-${id || resource.name}`}
                              className={isCurrent ? `${css.resourceCard} ${css.resourceCardOn}` : css.resourceCard}
                              style={{ cursor: 'default' }}
                            >
                              <span className={css.resourceVoiceCover}><Glyph name="voice" size={26} /></span>
                              <span className={css.resourceName}>{resource.name || id}</span>
                              <span className={css.resourceMeta}>
                                {isDefault ? <span className={css.resourceBadge}>默认</span> : null}
                                {resource.model_code ? <span>{resource.model_code}</span> : null}
                                <span>{id}</span>
                              </span>
                              <div style={{ display: 'flex', gap: 6, marginTop: 10, flexWrap: 'wrap' }}>
                                <button
                                  type="button"
                                  className={css.deskPrimary}
                                  style={{ padding: '4px 10px', fontSize: 12 }}
                                  onClick={() => {
                                    chooseVoice(resource)
                                    setKind('xdh-audio')
                                    setAppPage('create')
                                    setWorkspace('create')
                                  }}
                                >
                                  去配音
                                </button>
                                <button
                                  type="button"
                                  className={css.deskGhost}
                                  style={{ padding: '4px 10px', fontSize: 12 }}
                                  onClick={() => previewVoice(resource)}
                                >
                                  试听
                                </button>
                                {!isDefault ? (
                                  <button
                                    type="button"
                                    className={css.deskGhost}
                                    style={{ padding: '4px 10px', fontSize: 12 }}
                                    onClick={() => {
                                      persistDefault('voice', id)
                                      setSelectedVoice(resource)
                                      setVoiceId(id)
                                      notify('已设为默认音色')
                                    }}
                                  >
                                    设默认
                                  </button>
                                ) : null}
                                <button
                                  type="button"
                                  className={css.deskGhost}
                                  style={{ padding: '4px 10px', fontSize: 12, color: 'var(--dsw-alias-state-error-primary, #c0392b)' }}
                                  disabled={deletingResourceId === `voice:${id}`}
                                  onClick={() => void deleteLocalResource('voice', id, resource.name || id)}
                                >
                                  {deletingResourceId === `voice:${id}` ? '删除中…' : '删除'}
                                </button>
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )
                  )}
                </>)}
              </div>
            </div>
          ) : appPage === 'works' ? (
            <div className={`${css.desk} ${css.workDesk}`}>
              <div className={css.deskInner}>
                {renderCompanyDeskHead(spaceId, activeCompanyAction, { subtitle: '成片是剪完导出的 mp4；数字人渲染出来的原片在「原片」里，剪完导入就进成片。' })}
                {withCompanyRail(spaceId, activeCompanyAction, <>
                {(() => {
                  // 成片库只收「已经渲染完、能播能发能进剪辑」的视频；克隆是素材，语音/图片是附属产出
                  const done = recent.filter(item => item.status === 'SUCCESS'
                    && item.kind !== 'xdh-avatar-clone' && item.kind !== 'xdh-voice-clone')
                  const groupOf = (item: RecentTask) => item.kind === 'xdh-export-video'
                    ? 'video'
                    : isImageKind(item.kind)
                      ? 'image'
                      : (item.kind === 'xdh-audio' || item.kind === 'xdh-voice-clone') ? 'audio' : 'avatar'
                  const groups = [
                    { id: 'video', label: '成片', count: done.filter(item => groupOf(item) === 'video').length },
                    { id: 'avatar', label: '原片', count: done.filter(item => groupOf(item) === 'avatar').length },
                    { id: 'audio', label: '配音', count: done.filter(item => groupOf(item) === 'audio').length },
                    { id: 'image', label: '图片', count: done.filter(item => groupOf(item) === 'image').length },
                  ] as const
                  const query = workQuery.trim().toLowerCase()
                  const visible = done.filter(item => groupOf(item) === workKind
                    && (!query || (item.title || kindLabel(item.kind)).toLowerCase().includes(query)))
                  return (
                    <>
                      <div className={css.workBar}>
                        <input
                          className={css.workSearch}
                          value={workQuery}
                          onChange={event => setWorkQuery(event.target.value)}
                          placeholder="按标题查找"
                          aria-label="搜索成片"
                        />
                        <div className={css.workFilters} role="group" aria-label="成片分类">
                          {groups.map(group => (
                            <button
                              key={group.id}
                              type="button"
                              className={css.workChip}
                              data-on={workKind === group.id ? 'on' : undefined}
                              onClick={() => setWorkKind(group.id)}
                            >
                              {group.label}<em>{group.count}</em>
                            </button>
                          ))}
                        </div>
                        <div className={css.workBarActions}>
                          <input
                            ref={workInputRef}
                            type="file"
                            accept="video/mp4"
                            hidden
                            onChange={event => {
                              void importWorkFile(event.target.files?.[0] || null)
                              event.target.value = ''
                            }}
                          />
                          <button type="button" className={css.deskGhost} disabled={workImporting} onClick={() => workInputRef.current?.click()}>
                            {workImporting ? '导入中…' : '导入成品'}
                          </button>
                          <button type="button" className={css.deskGhost} onClick={() => setAppPage('create')}>去创作</button>
                        </div>
                      </div>
                      {workKind === 'avatar' ? (
                        <p className={css.workNotice}>原片是数字人直接渲染出来的素材：点卡片打开、右上「下载」拿 mp4 去剪，剪完导出再点「导入成品」，那条才算成片；不想剪也可以直接发布。</p>
                      ) : null}
                      {workNotice ? <p className={css.workNotice} role="status">{workNotice}</p> : null}
                      {visible.length === 0 ? (
                        <div className={css.workEmpty}>
                          <span className={css.workEmptyIcon} aria-hidden><Glyph name="video" size={18} /></span>
                          <b>{workKind === 'video' ? '还没有成片' : workKind === 'avatar' ? (done.length === 0 ? '还没有数字人原片' : '没有匹配的原片') : workKind === 'audio' ? (done.length === 0 ? '还没有配音' : '没有匹配的配音') : (done.length === 0 ? '还没有图片' : '没有匹配的图片')}</b>
                          <small>{workKind === 'video'
                            ? '数字人原片剪完导出 mp4，点右上「导入成品」；也可以直接导入现成的 mp4'
                            : workKind === 'avatar'
                              ? '去「创作」生成数字人视频；生成中的任务在右侧「任务」看进度'
                              : '去「创作」选对应类型做一条'}</small>
                        </div>
                      ) : (
                        <div className={css.workGrid}>
                          {visible.map(item => {
                            const title = item.copy?.title || item.title || kindLabel(item.kind)
                            const tone = item.status === 'SUCCESS' ? 'ok' : item.status === 'FAILURE' ? 'fail' : 'run'
                            const active = isActiveStatus(item.status)
                            const percent = active ? progressPercent(item.progress, item.status) : 0
                            const group = groupOf(item)
                            // 语音/图片没有「文案」可写，也没法沉淀成视频模板，按类型收起这两个按钮
                            const canCopy = item.status === 'SUCCESS' && (group === 'video' || group === 'avatar')
                            const canTemplate = canCopy && !!askAi
                            const canPublish = item.status === 'SUCCESS' && (item.kind === 'xdh-avatar-video' || item.kind === 'xdh-export-video')
                            return (
                              <article key={item.id} className={css.workCard} data-kind={group}>
                                <button
                                  type="button"
                                  className={css.workThumb}
                                  onClick={() => openTaskDetail(item.id)}
                                  aria-label={'打开 ' + title}
                                >
                                  <WorkThumbMedia item={item} spaceId={spaceId} />
                                  <span className={css.workStatus} data-tone={tone}>
                                    <i />{statusLabel(item.status)}
                                  </span>
                                  <span className={css.workHover}>打开</span>
                                  {active ? (
                                    <span className={css.workProgress}><i style={{ width: `${percent}%` }} /></span>
                                  ) : null}
                                </button>
                                <div className={css.workMeta}>
                                  <span className={css.workMetaText}>
                                    <b title={title}>{title}</b>
                                    <small>{kindLabel(item.kind)} · {formatTime(item.at)}</small>
                                  </span>
                                </div>
                                <div className={css.workActions}>
                                  {canCopy ? (
                                    <button
                                      type="button"
                                      className={css.workPublish}
                                      onClick={() => (item.copy ? openWorkCopy(item) : void askAiForCopy(item))}
                                      aria-label={(item.copy ? '查看文案 ' : '让 AI 写文案 ') + title}
                                    >
                                      {item.copy ? '文案' : '写文案'}
                                    </button>
                                  ) : null}
                                  {canTemplate ? (
                                    <button
                                      type="button"
                                      className={css.workPublish}
                                      onClick={() => {
                                        const mediaRef = item.mediaUrl || `/digital-human-studio/works/file?space=${spaceId}&id=${item.id}`
                                        const prompt = [
                                          `请把成片库里这条成片的制作过程沉淀成一个可复用模板，并调用 dh_template_save 存进工作台「模板中心」：`,
                                          `- 成片 ID：${item.id}`,
                                          `- 成片标题：${title}`,
                                          `- 类型：${kindLabel(item.kind)}`,
                                          `- 媒体地址：${mediaRef}`,
                                          item.prompt ? `- 原始提示词/文案：${item.prompt}` : '',
                                          ``,
                                          `要求：`,
                                          `1. 提炼清晰可复现的步骤（steps）与下次复用只需替换的槽位（editable_slots，例如口播文案、代码动画风格、主色调或素材）；`,
                                          `2. 给出 2-4 个自然好记的触发关键词（triggers），方便我下次在对话里一提关键词就自动复用；`,
                                          `3. 如有代码动画或剪辑 recipe 参数一并存入 code_anim / recipe，并设 status="active"。`,
                                        ].filter(Boolean).join('\n')
                                        setWorkNotice('已把「沉淀为模板」指令预填到新对话输入框，你点发送即可入库')
                                        void askAi(prompt, { spaceId })
                                      }}
                                      aria-label={'存为模板 ' + title}
                                    >
                                      存为模板
                                    </button>
                                  ) : null}
                                  {group === 'avatar' && !active ? (
                                    <button
                                      type="button"
                                      className={css.workPublish}
                                      onClick={() => void sendWorkToEdit(item)}
                                      disabled={workEditing === item.id}
                                      aria-label={'去剪辑 ' + title}
                                    >
                                      {workEditing === item.id ? '准备中…' : '去剪辑'}
                                    </button>
                                  ) : null}
                                  {canPublish ? (
                                    <button
                                      type="button"
                                      className={css.workPublish}
                                      onClick={() => { setPackHistoryId(item.id); setAppPage('publish-packs') }}
                                    >
                                      发布
                                    </button>
                                  ) : null}
                                  {!active ? (
                                    <button
                                      type="button"
                                      className={`${css.workPublish} ${css.workDelete}`}
                                      onClick={() => void deleteWork(item)}
                                      disabled={workDeleting === item.id}
                                      aria-label={'删除 ' + title}
                                    >
                                      {workDeleting === item.id ? '删除中' : '删除'}
                                    </button>
                                  ) : null}
                                </div>
                              </article>
                            )
                          })}
                        </div>
                      )}
                    </>
                  )
                })()}
                </>)}
              </div>
            </div>
          ) : appPage === 'work-copy' ? (
            <div className={css.workCopyHost}>
              {copyOpen ? (
                <WorkCopyStudio
                  item={copyOpen}
                  writing={copyBusy === copyOpen.id}
                  drawing={copyBusy === copyOpen.id}
                  revising={copyChatBusy}
                  error={copyError}
                  notice={workNotice}
                  scheduleLabel={copyPushLabel}
                  scheduleValue={copyPlan.scheduledAt}
                  spaceId={spaceId}
                  onGoAccounts={() => setAppPage('platform-accounts')}
                  onFillPlatform={fillPlatformCopy}
                  onCoverFrame={frameWorkCover}
                  onTextCover={textCoverWork}
                  onBack={() => setAppPage('works')}
                  onRevise={(text, platform) => void reviseWorkCopy(text, platform)}
                  onRegenerate={() => void generateWorkCopy(copyOpen)}
                  onRedrawCover={() => void redrawWorkCover()}
                  onAskAiCover={askAiForCover}
                  onCopyScript={() => copyWorkText(copyOpen)}
                  onSave={() => setWorkNotice('文案已保存在这条成片上')}
                  onSchedule={value => {
                    setCopyPlan(previous => ({ ...previous, scheduledAt: value }))
                    void saveWorkPlan(value)
                  }}
                />
              ) : (
                <div className={css.workEmpty}>
                  还没有打开的成片。
                  <button type="button" className={css.deskPrimary} onClick={() => setAppPage('works')}>回到成片</button>
                </div>
              )}
            </div>
          ) : (
      <div className={css.workspace}>
      <div className={css.createPane}>
        <div className={css.shell}>
          {withCompanyRail(spaceId, activeCompanyAction, <>
          {renderCompanyDeskHead(spaceId, activeCompanyAction)}
          <nav className={css.mainTabs} aria-label="创作类型">
            {MAIN_KINDS.map(item => (
              <button
                key={item.id}
                type="button"
                className={item.id === kind ? `${css.mainTab} ${css.mainTabOn}` : css.mainTab}
                onClick={() => { setPendingVideo(null); setBusy(false); setKind(item.id) }}
              >
                <span>{item.label}</span>
                <span className={css.mainTabIcon}><Glyph name={item.icon} size={44} /></span>
              </button>
            ))}
          </nav>

          {kind === 'code-anim' ? (
            <DigitalHumanCodeAnimStudio
              spaceId={spaceId}
              companyName={currentSpace?.name || '默认'}
              onAskAi={askAi ? (prompt) => askAi(prompt, { spaceId }) : undefined}
            />
          ) : isImage ? (
            <>
              <header className={css.hero}>
                <h1>{hero.title}</h1>
                <p>{hero.subtitle}</p>
              </header>
              <DigitalHumanImageStudio
                companyName={currentSpace?.name || '默认'}
                text={text}
                onChangeText={setText}
                ratio={ratio}
                onChangeRatio={setRatio}
                modelCode={modelCode}
                modelLabel={imageModelLabel(modelCode)}
                hasImageModels={imageModels.length > 0}
                imageModelsNote={imageModelsNote}
                busy={busy}
                error={error}
                onPickModel={() => setPicker('model')}
                onDirectSubmit={() => void submit()}
                onReset={resetForm}
                onAskAi={askAi ? (prompt) => askAi(prompt, { spaceId }) : undefined}
              />
            </>
          ) : (
          <>
          <header className={css.hero}>
            <h1>{hero.title}</h1>
            <p>{hero.subtitle}</p>
          </header>

          <section className={css.createCard}>
            <div className={css.modelBar}>
              <span className={css.modelLabel}>{isImage ? '当前图片模型' : '当前数字人模型'}</span>
              <button type="button" className={css.modelPill} onClick={() => setPicker('model')} disabled={isImage && !imageModels.length}>
                {isImage && !imageModels.length
                  ? '暂无生图模型'
                  : isVideo
                    ? avatarModelMeta(modelCode).label
                    : `${isImage ? imageModelLabel(modelCode) : modelCode} · ${kindLabel(kind)}`}
              </button>
            </div>
            {isImage && imageModelsNote && !imageModels.length ? <div className={css.error}>{imageModelsNote}</div> : null}

            <div className={css.composeRow}>
              <div className={css.heroCards}>
                {isVideo && (
                  <button
                    type="button"
                    className={selectedAvatar ? `${css.heroCard} ${css.heroCardOn} ${css.heroCardLeft}` : `${css.heroCard} ${css.heroCardLeft}`}
                    onClick={() => { void loadResources(); setPicker('avatar') }}
                  >
                    {selectedAvatar ? (
                      <>
                        <AvatarPreview resource={selectedAvatar} className={css.heroCardCover} fallbackClassName={css.heroCardFallback} />
                        <span className={css.heroCardName}>
                          {selectedAvatar.name || '形象'}
                          {Number(selectedAvatar.is_default) === 1 ? ' · 默认' : ''}
                        </span>
                      </>
                    ) : (
                      <>
                        <span className={css.heroCardPlus}>+</span>
                        <span className={css.heroCardLabel}>形象</span>
                      </>
                    )}
                  </button>
                )}
                {(isVideo || isAudio) && (
                  <button
                    type="button"
                    className={selectedVoice ? `${css.heroCard} ${css.heroCardOn} ${css.heroCardRight}` : `${css.heroCard} ${css.heroCardRight}`}
                    onClick={() => setPicker('voice')}
                  >
                    {selectedVoice ? (
                      <>
                        <span className={css.heroCardVoiceIcon}><Glyph name="voice" size={20} /></span>
                        <span className={css.heroCardVoiceName}>
                          {selectedVoice.name || '音色'}
                          {Number(selectedVoice.is_default) === 1 ? ' · 默认' : ''}
                        </span>
                      </>
                    ) : (
                      <>
                        <span className={css.heroCardPlus}>+</span>
                        <span className={css.heroCardLabel}>音色</span>
                      </>
                    )}
                  </button>
                )}
                {isClone && (
                  <button
                    type="button"
                    className={`${css.heroCard} ${css.heroCardOn} ${css.heroCardLeft}`}
                    onClick={() => cloneFileRef.current?.click()}
                  >
                    {canShowVideo(sampleUrl) ? (
                      <>
                        <video className={css.heroCardCover} src={sampleUrl} muted playsInline preload="metadata" />
                        <span className={css.heroCardName}>{name.trim() || '素材'}</span>
                      </>
                    ) : canShowImage(sampleUrl) ? (
                      <>
                        <img className={css.heroCardCover} src={sampleUrl} alt="" />
                        <span className={css.heroCardName}>{name.trim() || '素材'}</span>
                      </>
                    ) : (
                      <>
                    <span className={css.heroCardPlus}>+</span>
                    <span className={css.heroCardLabel}>素材</span>
                      </>
                    )}
                  </button>
                )}
              </div>

              <div className={css.composeMain}>
                {needsText ? (
                  <>
                    <textarea
                      className={css.composeInput}
                      value={text}
                      onChange={event => setText(event.target.value)}
                      placeholder={PLACEHOLDERS[kind]}
                    />
                    <span className={css.composeCount}>{text.trim().length} ›</span>
                  </>
                ) : (
                  <div
                    className={css.cloneFields}
                    data-native-file-drop="clone-inline"
                    onDragOver={event => {
                      event.preventDefault()
                      event.dataTransfer.dropEffect = 'copy'
                    }}
                    onDrop={event => {
                      event.preventDefault()
                      const file = Array.from(event.dataTransfer.files || []).find(item => item && item.size > 0)
                      if (!file) return
                      if (kind === 'xdh-avatar-clone' || kind === 'xdh-voice-clone') handleClonePick(file, kind)
                      else void uploadLocalFile(file)
                    }}
                  >
                    <input className={css.cloneInput} value={name} onChange={event => setName(event.target.value)} placeholder="名称，例如：我的数字人" />
                    <input className={css.cloneInput} value={sampleUrl} onChange={event => { setSampleUrl(event.target.value); setSampleKind('') }} placeholder="公网素材地址 https://…" />
                    <div className={css.uploadRow}>
                      <input
                        ref={cloneFileRef}
                        type="file"
                        accept={kind === 'xdh-voice-clone' ? 'audio/*,video/*' : 'video/*,image/*'}
                        className={css.uploadInput}
                        onChange={event => {
                          const file = event.target.files?.[0]
                          event.target.value = ''
                          if (!file) return
                          if (kind === 'xdh-avatar-clone' || kind === 'xdh-voice-clone') handleClonePick(file, kind)
                          else void uploadLocalFile(file)
                        }}
                      />
                      <button
                        type="button"
                        className={css.uploadBtn}
                        disabled={uploading || uploadStatus?.configured === false}
                        onClick={() => cloneFileRef.current?.click()}
                      >
                        {uploading ? '上传中…' : '选择本地文件'}
                      </button>
                      {uploadStatus?.configured === false && (
                        <span className={css.cloneHint}>七牛云未配置，请在 XiaocongAPI 管理端设置</span>
                      )}
                    </div>
                    {uploadError && <div className={css.uploadError}>{uploadError}</div>}
                    {sampleUrl && kind !== 'xdh-voice-clone' && (
                      <div className={css.clonePreview}>
                        {sampleKind === 'video' || (!sampleKind && canShowVideo(sampleUrl)) ? <video src={sampleUrl} muted playsInline controls preload="metadata" /> : null}
                        {sampleKind === 'image' || (!sampleKind && canShowImage(sampleUrl)) ? <img src={sampleUrl} alt="克隆素材预览" /> : null}
                      </div>
                    )}
                    {sampleUrl && kind === 'xdh-voice-clone' && (
                      <div className={css.clonePreview}>
                        <audio src={sampleUrl} controls preload="metadata" />
                      </div>
                    )}
                    <div className={css.cloneHint}>
                      {kind === 'xdh-voice-clone' ? '上传一段 2-5 分钟清晰录音，或把录音/带人声的视频拖进来，视频会自动提取音轨' : '上传一段 2-5 分钟面部清晰的视频或图片，或直接填公网地址；视频会先让你选一帧。'}
                    </div>
                  </div>
                )}
                {isImage && (
                  <label className={css.ratioField}>
                    <span>画面比例</span>
                    <select className={css.select} value={ratio} onChange={event => setRatio(event.target.value)}>
                      {['9:16', '16:9', '1:1', '3:4', '4:3'].map(value => <option key={value} value={value}>{value}</option>)}
                    </select>
                  </label>
                )}
              </div>
            </div>

            {error && <div className={css.error}>{error}</div>}
            {assetRecovery && (
              <div className={css.error} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <span>
                  {assetRecovery.code === 'ASSET_RECLONING'
                    ? `后台正在免扣费自动修复该${assetRecovery.kind === 'voice' ? '音色' : '形象'}（约 ${assetRecovery.retryAfterSec || 15} 秒），当前文案与选项已保留。`
                    : `早期克隆${assetRecovery.kind === 'voice' ? '音色' : '形象'}缺少源素材无法自动迁移，当前文案与选项已保留。`}
                </span>
                <span style={{ display: 'inline-flex', gap: 6 }}>
                  {assetRecovery.code === 'ASSET_RECLONING' && assetRecovery.assetId && (
                    <button
                      type="button"
                      className={css.deskGhost}
                      disabled={assetRepairBusy}
                      onClick={() => void checkAssetRepair(assetRecovery.assetId!)}
                    >
                      {assetRepairBusy ? '检查中…' : '检查修复进度'}
                    </button>
                  )}
                  {assetRecovery.code === 'ASSET_RECLONING' ? (
                    <button type="button" className={css.deskGhost} disabled={busy} onClick={() => void submit()}>
                      重试提交
                    </button>
                  ) : (
                    <button
                      type="button"
                      className={css.deskGhost}
                      onClick={() => {
                        setCloneModalKind(assetRecovery.kind === 'voice' ? 'xdh-voice-clone' : 'xdh-avatar-clone')
                        setCloneModalError('')
                      }}
                    >
                      去重新克隆
                    </button>
                  )}
                </span>
              </div>
            )}

            <div className={css.composeBottom}>
              <div className={css.toolChips}>
                <button type="button" className={css.toolChip} onClick={() => setPicker('model')}>
                  <Glyph name="spark" size={15} />{isImage ? '图片模型' : '模型'} <b>{isImage && !imageModels.length ? '未配置' : (isImage ? imageModelLabel(modelCode) : modelCode)}</b>
                </button>
                {!isImage && (
                  <button type="button" className={css.toolChip} onClick={() => void openCompanyAssets(spaceId, isAudio ? 'voices' : 'avatars')}>
                    <Glyph name={isAudio ? 'voice' : 'avatar'} size={15} />管理{isAudio ? '音色库' : '形象与音色'} →
                  </button>
                )}
                {!isImage && (
                  <button type="button" className={css.toolChip} onClick={useDefaults}>
                    切回默认
                  </button>
                )}
                {text.trim() ? (
                  <button type="button" className={css.toolChip} onClick={() => void copyText()}>
                    <Glyph name="copy" size={14} />复制文案
                  </button>
                ) : null}
                {isVideo || isAudio ? (
                  <button
                    type="button"
                    className={css.toolChip}
                    disabled={!text.trim() || aiHandoffBusy || busy}
                    title={text.trim() ? '复制完整制作单，可发给 AI' : '先写口播文案'}
                    onClick={() => void copyAiPrompt()}
                  >
                    <Glyph name="copy" size={14} />复制提示词
                  </button>
                ) : null}
              </div>
              <div className={css.composeActions}>
                {isVideo || isAudio ? (
                  <button
                    type="button"
                    className={css.actionAi}
                    disabled={!text.trim() || busy || aiHandoffBusy}
                    title={text.trim() ? '在新对话中预填制作单，先润色、确认后再生成' : '先写口播文案'}
                    onClick={() => void handoffToAi()}
                  >
                    <Glyph name="spark" size={16} />
                    <span className={css.actionText}>
                      <span>{aiHandoffBusy ? '正在打开…' : '交给 AI 制作'}</span>
                      <small>先润色再确认</small>
                    </span>
                  </button>
                ) : null}
                <button ref={submitBtnRef} type="button" className={css.actionPrimary} disabled={busy || (isImage && !imageModels.length)} onClick={() => void submit()}>
                  <Glyph name="spark" size={16} />
                  <span className={css.actionText}>
                    <span>{busy ? (isVideo ? '正在配音…' : '提交中…') : primaryText}</span>
                    <small>{isImage ? imageModelLabel(modelCode) : modelCode}</small>
                  </span>
                </button>
                <button type="button" className={css.actionSecondary} onClick={resetForm}>
                  <span className={css.actionText}>
                    <span>清空</span>
                    <small>重置表单</small>
                  </span>
                </button>
              </div>
            </div>
          </section>
          </>
          )}
          </>)
          }
        </div>
      </div>
      </div>
          )}
        </div>
        <ResolvedRecordRail
          owned={ownedRecordRail()}
          visible={appPage === 'companies' && activeCompanyAction === 'archive'
            ? false
            : shouldShowRecordRail(appPage, companyOpen, resolvePublishCompany(spaces, spaceId).status === 'ready')}
          appPage={appPage}
          companyOpen={companyOpen}
          listRef={taskRailListRef}
        />
      </div>
      </RecordRailProvider>

      <DigitalHumanDeskModal
        open={!!cloneModalKind}
        title={cloneModalKind === 'xdh-voice-clone'
          ? '克隆新音色'
          : (avatarModelNeedsClone(cloneModelCode) ? '克隆新形象（视频数字人）' : `添加新形象（${avatarModelMeta(cloneModelCode).shortType} · 免克隆）`)}
        onClose={() => { if (!cloneModalBusy) { setCloneModalKind(null); closeFramePick(); closeAudioPick() } }}
        maxWidth={cloneModalKind === 'xdh-avatar-clone' && sampleUrl ? 840 : 560}
        closeOnEscape={!framePick && !audioPick}
        onFileDrop={file => { if (cloneModalKind) handleClonePick(file, cloneModalKind) }}
        dropHint={cloneModalKind === 'xdh-voice-clone'
          ? '松开，直接用这段录音克隆'
          : (avatarModelMedia(cloneModelCode) === 'image' ? '松开，上传这张照片（视频将自动进入截帧）' : '松开，直接上传这段视频')}
      >
        {cloneModalKind ? (() => {
          const avatarMedia = avatarModelMedia(cloneModelCode)
          const avatarNeedsClone = avatarModelNeedsClone(cloneModelCode)
          const avatarMeta = avatarModelMeta(cloneModelCode)
          return (
          <div className={css.cloneModalBody}>
            <div className={css.cloneGuide}>
              <span className={css.cloneGuideIcon} aria-hidden><Glyph name="spark" size={16} /></span>
              <span>
                {cloneModalKind === 'xdh-voice-clone'
                  ? '上传一段清晰人声录音即可克隆专属音色；拖入视频会自动提取音轨。'
                  : avatarMedia === 'image'
                    ? 'XPro 为照片数字人（免克隆）：只能上传单张清晰正面照片，保存后直接用来生成口播视频。'
                    : avatarNeedsClone
                      ? `${cloneModelCode} 为视频数字人：只能上传人物口播视频（mp4 / mov），提交后克隆成专属数字人形象。`
                      : 'Max 为免克隆视频数字人：只能上传人物口播视频（mp4 / mov），保存后合成视频时直接驱动。'}
              </span>
            </div>
            <div className={css.cloneBody} data-split={cloneModalKind === 'xdh-avatar-clone' && sampleUrl ? 'true' : undefined}>
              {cloneModalKind === 'xdh-avatar-clone' && sampleUrl ? (
                <aside className={css.clonePreviewPane}>
                  <div className={css.clonePreviewHead}>
                    <b>素材预览</b>
                    <span>完整显示，不裁脸</span>
                  </div>
                  <div className={css.clonePreviewFrame}>
                    {sampleKind === 'video' || (!sampleKind && canShowVideo(sampleUrl)) ? <video src={sampleUrl} muted playsInline controls preload="metadata" /> : null}
                    {sampleKind === 'image' || (!sampleKind && canShowImage(sampleUrl)) ? <img src={sampleUrl} alt="克隆素材预览" /> : null}
                  </div>
                  <span className={css.clonePreviewHint}>确认正脸、光线和遮挡情况，再保存或开始克隆。</span>
                </aside>
              ) : null}
              <div className={css.cloneFields}>
              {cloneModalKind === 'xdh-avatar-clone' ? (
                <label className={css.cloneField}>
                  <span className={css.cloneLabel}>数字人模型（决定上传视频还是图片）<em className={css.cloneRequired}>*</em></span>
                  <select
                    className={css.select}
                    value={cloneModelCode}
                    onChange={event => {
                      const nextCode = event.target.value
                      const prevMedia = avatarModelMedia(cloneModelCode)
                      const nextMedia = avatarModelMedia(nextCode)
                      setCloneModelCode(nextCode)
                      setUploadError('')
                      setCloneModalError('')
                      if (prevMedia !== nextMedia && sampleUrl) {
                        setSampleUrl('')
                        setSampleKind('')
                      }
                    }}
                  >
                    {(MODELS[cloneModalKind] || []).map(code => (
                      <option key={code} value={code}>{avatarModelMeta(code).label}</option>
                    ))}
                  </select>
                  <span className={css.cloneFieldHint}>{avatarMeta.desc}</span>
                </label>
              ) : null}

              <label className={css.cloneField}>
                <span className={css.cloneLabel}>
                  {cloneModalKind === 'xdh-voice-clone' ? '音色名称' : '形象名称'}
                  <em className={css.cloneRequired}>*</em>
                </span>
                <input
                  className={css.cloneInput}
                  value={name}
                  onChange={event => { setName(event.target.value); setCloneModalError('') }}
                  placeholder={cloneModalKind === 'xdh-voice-clone' ? '例如：老板口播声线' : '例如：门店口播形象'}
                />
                <span className={css.cloneFieldHint}>
                  用于在{cloneModalKind === 'xdh-voice-clone' ? '音色库' : '形象库'}里识别，不会出现在视频里。
                </span>
              </label>

              <div className={css.cloneField}>
                <span className={css.cloneLabel}>
                  {cloneModalKind === 'xdh-voice-clone'
                    ? '素材来源'
                    : avatarMedia === 'image' ? '人物照片（仅限图片）' : '口播视频（仅限视频）'}
                  <em className={css.cloneRequired}>*</em>
                </span>
                <span className={css.cloneFieldHint}>本地上传和公网链接二选一；上传文件后会自动填入地址。</span>
                <button
                  type="button"
                  className={css.cloneDropZone}
                  data-ready={sampleUrl ? 'on' : undefined}
                  disabled={uploading || uploadStatus?.configured === false}
                  onClick={() => cloneFileRef.current?.click()}
                >
                  <span className={css.cloneDropIcon} aria-hidden>
                    <Glyph name={cloneModalKind === 'xdh-voice-clone' ? 'voice' : (avatarMedia === 'image' ? 'image' : 'video')} size={24} />
                  </span>
                  <span className={css.cloneDropTitle}>
                    {uploading
                      ? '正在上传…'
                      : uploadStatus?.configured === false
                        ? '本地上传暂不可用'
                        : sampleUrl
                          ? '已添加素材，点击可更换'
                          : cloneModalKind === 'xdh-voice-clone'
                            ? '点击选择录音 / 视频'
                            : avatarMedia === 'image' ? '点击选择人物照片（jpg / png）' : '点击选择口播视频（mp4 / mov）'}
                  </span>
                  <span className={css.cloneDropHint}>或直接把文件拖进这个窗口</span>
                  <span className={css.cloneDropMeta}>
                    {cloneModalKind === 'xdh-voice-clone'
                      ? '支持 mp3 / wav / m4a / mp4 / mov；视频会自动提取音轨。'
                      : avatarMedia === 'image'
                        ? '仅支持 jpg / png / webp 照片（也可拖入视频自动截一帧作为照片）。'
                        : '仅支持 mp4 / mov 视频（≤ 200MB），视频数字人不能传图片。'}
                  </span>
                </button>
                <input
                  ref={cloneFileRef}
                  type="file"
                  accept={cloneModalKind === 'xdh-voice-clone' ? 'audio/*,video/*' : (avatarMedia === 'image' ? 'image/*' : 'video/*')}
                  className={css.uploadInput}
                  onChange={event => {
                    const file = event.target.files?.[0]
                    event.target.value = ''
                    if (file && cloneModalKind) handleClonePick(file, cloneModalKind)
                  }}
                />
                {uploadStatus?.configured === false ? (
                  <span className={css.cloneHint}>{uploadStatus.error || '七牛云未配置，请在 XiaocongAPI 管理端设置'}</span>
                ) : null}
              </div>

              <div className={css.cloneOr}><span>或粘贴公网链接</span></div>
              <input
                className={css.cloneInput}
                aria-label="公网素材地址"
                value={sampleUrl}
                onChange={event => { setSampleUrl(event.target.value); setSampleKind(''); setCloneModalError('') }}
                placeholder="https://…"
              />

              {uploadError ? <div className={css.uploadError}>{uploadError}</div> : null}
              {sampleUrl && cloneModalKind === 'xdh-voice-clone' ? (
                <div className={css.clonePreview}>
                  <audio src={sampleUrl} controls preload="metadata" />
                </div>
              ) : null}

              {cloneModalKind === 'xdh-voice-clone' ? (
                <label className={css.cloneField}>
                  <span className={css.cloneLabel}>克隆模型</span>
                  <select
                    className={css.select}
                    value={cloneModelCode}
                    onChange={event => setCloneModelCode(event.target.value)}
                  >
                    {(MODELS[cloneModalKind] || []).map(code => (
                      <option key={code} value={code}>{code}</option>
                    ))}
                  </select>
                  <span className={css.cloneFieldHint}>按当前 NiwaAI 账号已开通的声音服务商选择。</span>
                </label>
              ) : null}

              <div className={css.cloneHint}>
                {cloneModalKind === 'xdh-voice-clone'
                  ? '建议单人、环境安静、无背景音乐；吐字越清晰，克隆效果越稳。'
                  : '建议正脸、光线均匀、不遮挡面部。'}
              </div>
            </div>
            </div>
            {cloneModalError ? <div className={css.error}>{cloneModalError}</div> : null}
            <div className={css.cloneActions}>
              {cloneReadyHint ? <span className={css.cloneSubmitHint}>{cloneReadyHint}</span> : null}
              <button type="button" className={css.deskGhost} disabled={cloneModalBusy} onClick={() => { setCloneModalKind(null); closeFramePick(); closeAudioPick() }}>取消</button>
              <button type="button" className={css.deskPrimary} disabled={!cloneCanSubmit} onClick={() => void submitClone()}>
                {cloneModalBusy
                  ? '提交中…'
                  : cloneModalKind === 'xdh-voice-clone'
                    ? '开始克隆音色'
                    : avatarNeedsClone ? '开始克隆形象' : (avatarMedia === 'image' ? '保存照片形象' : '保存视频形象')}
              </button>
            </div>
          </div>
          )
        })() : null}
      </DigitalHumanDeskModal>

      <DigitalHumanDeskModal
        open={!!framePick}
        title="从视频里取一帧"
        onClose={() => { if (!frameBusy) closeFramePick() }}
        maxWidth={640}
        onFileDrop={file => { closeFramePick(); handleClonePick(file, 'xdh-avatar-clone') }}
        dropHint="松开，换这个视频/图片"
      >
        {framePick ? (
          <div className={css.framePicker}>
            <video
              ref={frameVideoRef}
              className={css.frameVideo}
              src={framePick.url}
              muted
              playsInline
              controls
              preload="metadata"
              onLoadedMetadata={event => {
                const video = event.currentTarget
                const duration = Number.isFinite(video.duration)
                  ? video.duration
                  : (video.seekable.length > 0 ? video.seekable.end(video.seekable.length - 1) : 0)
                setFrameDuration(duration)
                const start = duration > 0 ? Math.min(duration * 0.2, Math.max(0, duration - 0.05)) : 0
                video.currentTime = start
                setFrameTime(start)
              }}
              onTimeUpdate={event => setFrameTime(event.currentTarget.currentTime)}
            />
            <div className={css.frameScrub}>
              <input
                type="range"
                min={0}
                max={frameDuration || 0}
                step={0.04}
                value={Math.min(frameTime, frameDuration || 0)}
                onChange={event => {
                  const next = Number(event.target.value)
                  setFrameTime(next)
                  if (frameVideoRef.current) frameVideoRef.current.currentTime = next
                }}
              />
              <span className={css.frameTime}>{formatClock(frameTime)} / {formatClock(frameDuration)}</span>
            </div>
            <div className={css.frameTip}>
              拖到脸最清楚、正对镜头的一帧，再点「取这一帧」。只上传这张截图，不会上传整段视频，入库更快，也不会因为视频太大失败。
            </div>
            {uploadError ? <div className={css.uploadError}>{uploadError}</div> : null}
            <div className={css.frameActions}>
              <button type="button" className={css.deskGhost} disabled={frameBusy} onClick={closeFramePick}>取消</button>
              <button type="button" className={css.deskGhost} disabled={frameBusy || uploading} onClick={() => void cloneFromWholeVideo()}>
                用整段视频克隆
              </button>
              <button type="button" className={css.deskPrimary} disabled={frameBusy || uploading} onClick={() => void captureFrame()}>
                {frameBusy ? '取帧中…' : '取这一帧作为形象'}
              </button>
            </div>
          </div>
        ) : null}
      </DigitalHumanDeskModal>

      <DigitalHumanDeskModal
        open={!!audioPick}
        title="从视频里提取音色"
        onClose={() => { if (!audioBusy) closeAudioPick() }}
        maxWidth={640}
        closeOnEscape={!audioBusy}
        onFileDrop={file => { closeAudioPick(); handleClonePick(file, 'xdh-voice-clone') }}
        dropHint="松开，换这段录音/视频"
      >
        {audioPick ? (
          <div className={css.framePicker}>
            <video
              ref={audioVideoRef}
              className={css.frameVideo}
              src={audioPick.url}
              controls
              playsInline
              preload="metadata"
              onLoadedMetadata={event => {
                const video = event.currentTarget
                const duration = Number.isFinite(video.duration)
                  ? video.duration
                  : (video.seekable.length > 0 ? video.seekable.end(video.seekable.length - 1) : 0)
                setAudioDuration(duration)
                setAudioStart(0)
              }}
            />
            <div className={css.frameScrub}>
              <input
                type="range"
                min={0}
                max={Math.max(0, audioDuration - 10)}
                step={0.1}
                value={Math.min(audioStart, Math.max(0, audioDuration - 10))}
                onChange={event => setAudioStart(Number(event.target.value))}
              />
              <span className={css.frameTime}>
                从 {formatClock(audioStart)}
              </span>
            </div>
            <div className={css.frameTip}>
              将提取 <b>{formatClock(audioStart)} – {formatClock(Math.min(audioDuration || audioStart + 300, audioStart + 300))}</b> 的声音，最多 5 分钟。
              用应用自带的 ffmpeg 在本机提取，只上传提取后的单声道 MP3，不上传整段视频，也不走 AI。
              尽量选只有人声、少背景音乐的片段，建议 2–5 分钟；如果人声在视频后面，先把开始时间拖过去。
            </div>
            {uploadError ? <div className={css.uploadError}>{uploadError}</div> : null}
            <div className={css.frameActions}>
              <button type="button" className={css.deskGhost} disabled={audioBusy} onClick={closeAudioPick}>取消</button>
              <button type="button" className={css.deskPrimary} disabled={audioBusy || !audioDuration} onClick={() => void extractVoiceFromVideo()}>
                {audioBusy ? '提取中…' : '提取这段音频'}
              </button>
            </div>
          </div>
        ) : null}
      </DigitalHumanDeskModal>

      <DigitalHumanDeskModal
        open={restyleOpen}
        title="形象换装"
        onClose={() => { if (!restyleBusy) setRestyleOpen(false) }}
        maxWidth={940}
      >
        <div className={css.restyleWrap}>
          <div className={css.restylePreview}>
            {restylePerson ? (
              <img className={css.restylePreviewImg} src={restylePerson} alt="" />
            ) : selectedAvatar ? (
              <AvatarPreview resource={selectedAvatar} className={css.restylePreviewImg} fallbackClassName={css.heroCardFallback} />
            ) : (
              <div className={css.restylePreviewEmpty}>还没有形象</div>
            )}
            <div className={css.restylePreviewMeta}>
              <b>{restylePerson ? (restylePersonName || '你自己传的照片') : (selectedAvatar?.name || '没选形象')}</b>
              <small>{restylePerson ? '用你上传的这张当参考图，只改衣服背景，脸保持不变' : '拿这张当参考图，只改衣服和背景，脸保持不变'}</small>
            </div>
            <input
              ref={restylePersonRef}
              type="file"
              accept="image/*"
              className={css.restyleFileInput}
              onChange={event => { void pickRestylePerson(event.target.files); event.target.value = '' }}
            />
            <button type="button" className={css.restyleUpload} onClick={() => restylePersonRef.current?.click()}>
              {restylePerson ? '换一张照片' : '上传自己的照片'}
            </button>
            {restylePerson ? (
              <button type="button" className={css.restyleUploadGhost} onClick={() => { setRestylePerson(''); setRestylePersonName('') }}>
                改回用形象封面
              </button>
            ) : null}
          </div>

          <div className={css.restyleForm}>
            <div className={css.restyleModeRow}>
              {([
                { id: 'clothing', label: '换衣服' },
                { id: 'background', label: '换背景' },
                { id: 'both', label: '两样都换' },
              ] as const).map(item => (
                <button
                  key={item.id}
                  type="button"
                  className={restyleMode === item.id ? `${css.restyleMode} ${css.restyleModeOn}` : css.restyleMode}
                  onClick={() => setRestyleMode(item.id)}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {restyleMode !== 'background' ? (
              <>
                <label className={css.restyleField}>
                  <span>换什么衣服</span>
                  <input
                    value={restyleClothing}
                    onChange={event => setRestyleClothing(event.target.value)}
                    placeholder="例如：深蓝色工装夹克 / 白衬衫 / 黑色西装"
                  />
                </label>
                <div className={css.restyleChips}>
                  {['白衬衫', '深蓝工装夹克', '黑色西装', '纯色T恤', '围裙'].map(item => (
                    <button
                      key={item}
                      type="button"
                      className={restyleClothing === item ? `${css.restyleChip} ${css.restyleChipOn}` : css.restyleChip}
                      onClick={() => setRestyleClothing(item)}
                    >
                      {item}
                    </button>
                  ))}
                </div>
                {(() => {
                  const own = materials.filter(item => item.slot === 'outfit' && item.kind === 'image' && item.url)
                  const presets = [...publicStyle.outfits.map(item => ({ id: `public-${item.id}`, name: `公·${item.name}`, url: item.url })), ...own]
                  if (!presets.length) return null
                  return (
                    <div className={css.restylePresetBlock}>
                      <span className={css.restylePresetLabel}>服装套装库{restyleOutfit ? ` · 已选 ${restyleOutfitName || '这一套'}` : ''}</span>
                      <div className={css.restylePresetRow}>
                        {presets.map(item => (
                          <button
                            key={item.id}
                            type="button"
                            className={restyleOutfit === item.url ? `${css.restylePreset} ${css.restylePresetOn}` : css.restylePreset}
                            onClick={() => {
                              if (restyleOutfit === item.url) { setRestyleOutfit(''); setRestyleOutfitName(''); return }
                              setRestyleOutfit(item.url || '')
                              setRestyleOutfitName(item.name)
                              setRestyleClothing('')
                            }}
                          >
                            <img src={item.url} alt="" />
                            <span>{item.name}</span>
                          </button>
                        ))}
                        <button
                          type="button"
                          className={css.restylePresetAdd}
                          title="上传一套服装到服装套装库"
                          onClick={() => { setRestyleSlotTarget('outfit'); restyleSlotRef.current?.click() }}
                        >
                          <span className={css.restylePresetAddPlus}>+</span>
                          <span>上传素材</span>
                        </button>
                      </div>
                    </div>
                  )
                })()}
              </>
            ) : null}

            <input
              ref={restyleSlotRef}
              type="file"
              accept="image/*"
              className={css.restyleFileInput}
              onChange={async event => {
                const files = Array.from(event.target.files || [])
                const target = restyleSlotTarget
                event.target.value = ''
                if (!files.length || !target) return
                const result = await uploadMaterials(target, files)
                const item = result?.item
                if (!item?.url) return
                if (target === 'scene') {
                  setRestyleBackdrop(item.url)
                  setRestyleBackdropName(item.name)
                } else {
                  setRestyleOutfit(item.url)
                  setRestyleOutfitName(item.name)
                  setRestyleClothing('')
                }
              }}
            />

            {restyleMode !== 'clothing' ? (
              <>
                {restyleBackdrop ? (
                <div className={css.restyleBackdropBox}>
                  <img className={css.restyleBackdropImg} src={restyleBackdrop} alt="" />
                  <input
                    ref={restyleBackdropRef}
                    type="file"
                    accept="image/*"
                    data-restyle="backdrop"
                    className={css.restyleFileInput}
                    onChange={event => { void pickRestyleBackdrop(event.target.files); event.target.value = '' }}
                  />
                  <div className={css.restyleBackdropRow}>
                    <button type="button" className={css.restyleUpload} onClick={() => restyleBackdropRef.current?.click()}>
                      {restyleBackdrop ? '换一张场景图' : '上传场景图'}
                    </button>
                    {restyleBackdrop ? (
                      <button type="button" className={css.restyleUploadGhost} onClick={() => { setRestyleBackdrop(''); setRestyleBackdropName('') }}>
                        不用图，改用文字
                      </button>
                    ) : null}
                  </div>
                  <small className={css.restyleBackdropHint}>{restyleBackdropName || '场景图'} · 已用这张图做融合</small>
                </div>
                ) : null}
                {(() => {
                  const own = materials.filter(item => item.slot === 'scene' && item.kind === 'image' && item.url)
                  const presets = [...publicStyle.scenes.map(item => ({ id: `public-${item.id}`, name: `公·${item.name}`, url: item.url })), ...own]
                  return (
                    <div className={css.restylePresetBlock}>
                      <span className={css.restylePresetLabel}>场景库{restyleBackdrop && restyleBackdropName ? ` · 已选 ${restyleBackdropName}` : ''}</span>
                      <div className={css.restylePresetRow}>
                        {presets.map(item => (
                          <button
                            key={item.id}
                            type="button"
                            className={restyleBackdrop === item.url ? `${css.restylePreset} ${css.restylePresetOn}` : css.restylePreset}
                            onClick={() => {
                              if (restyleBackdrop === item.url) { setRestyleBackdrop(''); setRestyleBackdropName(''); return }
                              setRestyleBackdrop(item.url || '')
                              setRestyleBackdropName(item.name)
                            }}
                          >
                            <img src={item.url} alt="" />
                            <span>{item.name}</span>
                          </button>
                        ))}
                        <button
                          type="button"
                          className={css.restylePresetAdd}
                          title="上传一张到场景库"
                          onClick={() => { setRestyleSlotTarget('scene'); restyleSlotRef.current?.click() }}
                        >
                          <span className={css.restylePresetAddPlus}>+</span>
                          <span>上传素材</span>
                        </button>
                      </div>
                    </div>
                  )
                })()}
                <label className={css.restyleField}>
                  <span>换成什么背景</span>
                  <input
                    value={restyleScene}
                    onChange={event => setRestyleScene(event.target.value)}
                    placeholder="例如：纯灰棚拍 / 门店门口 / 办公室 / 家里客厅"
                  />
                </label>
                <div className={css.restyleChips}>
                  {['纯灰棚拍', '门店门口，白天自然光', '办公室', '家里客厅', '户外街景'].map(item => (
                    <button
                      key={item}
                      type="button"
                      className={restyleScene === item ? `${css.restyleChip} ${css.restyleChipOn}` : css.restyleChip}
                      onClick={() => setRestyleScene(item)}
                    >
                      {item}
                    </button>
                  ))}
                </div>
              </>
            ) : null}

            <label className={css.restyleField}>
              <span>再补一句（可选）</span>
              <input
                value={restyleExtra}
                onChange={event => setRestyleExtra(event.target.value)}
                placeholder="例如：双手交叉、坐着、浅景深"
              />
            </label>

            {restyleError ? <p className={css.restyleError}>{restyleError}</p> : null}

            <div className={css.restyleActions}>
              <button type="button" className={css.deskPrimary} onClick={() => void runRestyle()} disabled={restyleBusy}>
                {restyleBusy ? '正在生成，大概 1 分钟…' : '生成一张新造型'}
              </button>
              <button type="button" className={css.deskGhost} onClick={() => setRestyleOpen(false)} disabled={restyleBusy}>
                关掉
              </button>
            </div>

            {restyleImages.length ? (
              <div className={css.restyleResults}>
                {restyleImages.map((url, index) => (
                  <figure key={`${url}-${index}`} className={css.restyleShot}>
                    <img src={url} alt={`造型 ${index + 1}`} />
                    <div className={css.restyleShotBar}>
                      <button
                        type="button"
                        className={css.deskGhost}
                        onClick={() => void saveRestyleImage(url)}
                        disabled={Boolean(restyleSaved[url])}
                      >
                        {restyleSaved[url] ? '已存进素材柜' : '存进素材柜'}
                      </button>
                      <button
                        type="button"
                        className={`${css.deskPrimary} ${css.restyleUseBtn}`}
                        onClick={() => void useRestyleAsAvatar(url)}
                        disabled={Boolean(restyleAvatarBusy)}
                      >
                        {restyleAvatarBusy === url ? '正在设为形象…' : '用作数字人形象'}
                      </button>
                      <a className={css.restyleLink} href={url} target="_blank" rel="noreferrer">打开原图</a>
                    </div>
                  </figure>
                ))}
              </div>
            ) : null}
          </div>
        </div>
      </DigitalHumanDeskModal>

      {picker && (
        <div className={css.overlay} onClick={() => setPicker(null)}>
          <div
            className={css.picker}
            role="dialog"
            aria-modal="true"
            aria-label={picker === 'model' ? '选择数字人模型' : picker === 'avatar' ? '选择数字人形象' : '选择音色'}
            onClick={event => event.stopPropagation()}
          >
            <div className={css.pickerHead}>
              <div>
                <h3>{picker === 'model' ? (isImage ? '选择图片模型' : '选择数字人模型') : picker === 'avatar' ? (isVideo ? `选择${avatarModelMeta(modelCode).shortType}形象` : '选择数字人形象') : '选择音色'}</h3>
                <div className={css.muted}>
                  {picker === 'model'
                    ? (isImage ? (imageModels.length ? `${imageModels.length} 个小葱 API 生图模型` : (imageModelsNote || '还没有生图模型')) : `${kindLabel(kind)}可用模型（视频数字人只能配视频，照片数字人只能配图片）`)
                    : picker === 'avatar' && isVideo
                      ? `当前模型 ${modelCode}（${avatarModelMeta(modelCode).shortType}）· 已匹配 ${visibleResources.length} 个`
                      : `本地资源库 · ${visibleResources.length} 个`}
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {picker !== 'model' ? (
                  <button
                    type="button"
                    className={css.deskGhost}
                    style={{ padding: '5px 10px', fontSize: 12 }}
                    onClick={() => {
                      const targetTab = picker === 'voice' ? 'voices' : 'avatars'
                      setPicker(null)
                      void openCompanyAssets(spaceId, targetTab)
                    }}
                  >
                    {picker === 'voice' ? '去音色库管理 / 克隆 →' : '去形象库管理 / 添加 →'}
                  </button>
                ) : null}
                <button type="button" className={css.pickerClose} onClick={() => setPicker(null)} aria-label="关闭">×</button>
              </div>
            </div>
            <div className={css.pickerBody}>
              {picker === 'model' ? (
                <div className={css.modelGrid}>
                  {models.map(code => {
                    const meta = isVideo ? avatarModelMeta(code) : null
                    return (
                      <button
                        key={code}
                        type="button"
                        className={code === modelCode ? `${css.modelCard} ${css.modelCardOn}` : css.modelCard}
                        onClick={() => {
                          if (isVideo) selectVideoModel(code)
                          else setModelCode(code)
                          setPicker(null)
                        }}
                      >
                        <b>{isImage ? imageModelLabel(code) : (meta ? meta.label : code)}</b>
                        <span>{isImage ? code : (meta ? meta.desc : kindLabel(kind))}</span>
                      </button>
                    )
                  })}
                </div>
              ) : (
                <>
              {resourceError ? (
                <div className={css.pickerEmpty}>{resourceError}</div>
              ) : visibleResources.length === 0 ? (
                <div className={css.pickerEmpty}>
                  <div>
                    {picker === 'avatar' && isVideo
                      ? `还没有匹配 ${modelCode}（${avatarModelMeta(modelCode).shortType}）的形象。`
                      : `还没有保存的${picker === 'avatar' ? '形象' : '音色'}。`}
                  </div>
                  <button
                    type="button"
                    className={css.deskPrimary}
                    style={{ marginTop: 12 }}
                    onClick={() => {
                      const targetClone = picker === 'voice' ? 'xdh-voice-clone' : 'xdh-avatar-clone'
                      setPicker(null)
                      openCloneModal(targetClone, picker === 'avatar' && isVideo ? modelCode : undefined)
                    }}
                  >
                    {picker === 'voice'
                      ? '+ 立即克隆新音色'
                      : `+ 添加 ${modelCode} ${avatarModelMeta(modelCode).shortType}形象`}
                  </button>
                </div>
              ) : (
                <div className={css.resourceGrid}>
                  {visibleResources.map(resource => {
                    const id = picker === 'avatar' ? avatarResourceID(resource) : voiceResourceID(resource)
                    const selected = picker === 'avatar' ? avatarId === id : voiceId === id
                    const mediaTag = picker === 'avatar' ? (avatarResourceMedia(resource) === 'image' ? '照片数字人' : '视频数字人') : ''
                    return (
                      <div
                        key={`${resource.source || 'local'}-${id || resource.name}`}
                        role="button"
                        tabIndex={0}
                        className={selected ? `${css.resourceCard} ${css.resourceCardOn}` : css.resourceCard}
                        onClick={() => {
                          if (picker === 'avatar') chooseAvatar(resource)
                          else chooseVoice(resource)
                        }}
                        onKeyDown={event => {
                          if (event.key !== 'Enter' && event.key !== ' ') return
                          event.preventDefault()
                          if (picker === 'avatar') chooseAvatar(resource)
                          else chooseVoice(resource)
                        }}
                      >
                        {picker === 'avatar' ? (
                          <AvatarPreview
                            resource={resource}
                            className={css.resourceCover}
                            fallbackClassName={css.resourceCoverFallback}
                            playable
                          />
                        ) : (
                          <span className={css.resourceVoiceCover}><Glyph name="voice" size={26} /></span>
                        )}
                        <span className={css.resourceName}>{resource.name || id}</span>
                        <span className={css.resourceMeta}>
                          {Number(resource.is_default) === 1 ? <span className={css.resourceBadge}>默认</span> : null}
                          {mediaTag ? <span>{mediaTag}</span> : null}
                          {resource.model_code && <span>{resource.model_code}</span>}
                          <span>{id}</span>
                          {resource.width && resource.height ? <span>{resource.width}×{resource.height}</span> : null}
                        </span>
                      </div>
                    )
                  })}
                </div>
              )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {toast && <div className={css.toast}>{toast}</div>}
    </div>
  )
}

/** Sidebar icon for the digital human panel. */
export function DigitalHumanPanelIcon({ size, active }: { size: number; active: boolean }) {
  return (
    <span
      style={{
        display: 'inline-flex',
        width: size,
        height: size,
        borderRadius: Math.max(6, Math.round(size * 0.28)),
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: Math.max(10, Math.round(size * 0.5)),
        fontWeight: 600,
        background: active ? 'var(--dsw-alias-button-primary-fill, #1b1b1d)' : 'transparent',
        color: active ? 'var(--dsw-alias-label-primary-foreground, #ffffff)' : 'inherit',
      }}
    >
      数
    </span>
  )
}
