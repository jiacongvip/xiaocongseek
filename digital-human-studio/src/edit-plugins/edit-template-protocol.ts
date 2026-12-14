import { createHash } from 'node:crypto'
import type { EditTemplateManifest, StoryboardIR } from './storyboard-ir.js'

/**
 * 剪辑模板声明式协议（EditTemplateSpec）v1.0.0
 *
 * 设计目标：
 * 1. 引擎与数据彻底分离：代码只负责「渲染原语 + 协议解释器」，模板本身是纯 JSON 声明文件。
 * 2. 面向百万级模板扩展：
 *    - 列表/瀑布流仅读取轻量索引摘要（EditTemplateSummary，~350B/条），支持分页、分面统计与游标；
 *    - 完整协议（EditTemplateSpec）按需拉取并带 contentHash 校验，支持本地 LRU 缓存与云端 CDN/OSS 分发；
 *    - 媒体素材采用「槽位引用（AssetSlotBinding）」而非内嵌二进制，指向公共素材库/公司素材库/云端 ID；
 *    - 原生支持继承派生（parentId）、版本化（version）、多来源（builtin/custom/ai_cloned/cloud/imported）。
 * 3. 可插拔 Provider：通过 EditTemplateProvider 接口无缝切换 LocalFileProvider 与未来 CloudProvider。
 */

export const EDIT_TEMPLATE_SCHEMA_VERSION = '1.0.0' as const

export type EditTemplateKind = 'koubo' | 'animation' | 'hybrid'
export type EditTemplateEngineTheme = 'collage_vlog' | 'trendy_bilingual_red' | 'trendy_red' | 'trendy_gold' | 'trendy_cyan' | 'serif_behind'
export type EditTemplateTier = '简易' | '精致'
export type EditTemplateSource = 'builtin' | 'custom' | 'ai_cloned' | 'cloud' | 'imported'
export type EditTemplateVisibility = 'public' | 'space' | 'private'

export const EDIT_TEMPLATE_KIND_LABELS: Record<EditTemplateKind, string> = {
  koubo: '口播模板',
  animation: '动画模板',
  hybrid: '混剪模板',
}
export type EditTemplateCategory =
  | 'vlog_collage'
  | 'mouth_broadcast'
  | 'data_authority'
  | 'hot_comment'
  | 'list_dry_goods'
  | 'narrative_film'
  | 'minimal_clean'
  | 'custom'

export const EDIT_TEMPLATE_CATEGORY_LABELS: Record<EditTemplateCategory, string> = {
  vlog_collage: '大V拼贴混剪',
  mouth_broadcast: '网感口播包装',
  data_authority: '商业数据权威',
  hot_comment: '热点时评快剪',
  list_dry_goods: '干货清单结构',
  narrative_film: '电影质感叙事',
  minimal_clean: '极简清爽口播',
  custom: '自定义风格',
}

export const EDIT_TEMPLATE_ENGINE_THEMES: Array<{
  id: EditTemplateEngineTheme
  label: string
  needsMatte: boolean
  multiLayout: boolean
  description: string
}> = [
  {
    id: 'collage_vlog',
    label: '裂纸拼贴多镜引擎（11种镜头原语）',
    needsMatte: true,
    multiLayout: true,
    description: '支持人像抠像贴纸、撕纸网点、章节卡、数据大字、空镜底图、拍立得展示卡与完整 AI 导演分镜',
  },
  {
    id: 'trendy_bilingual_red',
    label: '网感口播 · 高级红双语引擎',
    needsMatte: false,
    multiLayout: false,
    description: '双行反色高级红标题 + 中英双语字幕 + 错落分层 + 关键词红底白边弹动 + 金句缩放',
  },
  {
    id: 'trendy_red',
    label: '网感高对比红黑引擎',
    needsMatte: false,
    multiLayout: false,
    description: '高对比红金网感花字与节奏字幕，适合快节奏口播、热点点评与干货清单',
  },
  {
    id: 'trendy_gold',
    label: '黑金杂志权威引擎',
    needsMatte: false,
    multiLayout: false,
    description: '黑金商业杂志视觉体系，适合数据拆解、老板访谈与高端品牌表达',
  },
  {
    id: 'trendy_cyan',
    label: '极简白青清爽引擎',
    needsMatte: false,
    multiLayout: false,
    description: '清透白青/电影冷调排版，适合知识科普、效率工具与温暖叙事口播',
  },
  {
    id: 'serif_behind',
    label: '思源宋 · 人后大字口播引擎',
    needsMatte: true,
    multiLayout: false,
    description: '招牌人像抠像压字 + 超大思源粗宋背景大字 + 烫金高亮字幕，适合高级感口播与创始人表达',
  },
]

export const ALL_COLLAGE_LAYOUTS: Record<string, string> = {
  hook_sticker: '开场0~4秒钩子：虚化背景+描边贴纸人像+顶部标题胶囊（仅用于第1镜）',
  studio_clean: '干净口播呼吸镜头：高清原景缓慢推拉，无多余贴纸，用来控制节奏避免满屏特效疲劳（建议占整条视频35%~45%）',
  chapter_card: '杂志风章节分点卡：暖白纸底+超大序号水印+精致白卡+右下角贴纸人像，适合「第一层/第二层/第三层/核心观点」',
  data_metric: '无边框悬浮杂志大字冲击：适合真实金额/折扣/比例数据（如「18块」「满20减5」「80%」），禁止对「一个/一次」这类虚词使用',
  broll_ambient: '动态流光/氛围空镜底+描边贴纸人像，适合金句、情绪升华或场景氛围段落',
  hollow_behind: '暗调背景+人物背后超大镂空描边大字（2~4字强冲击词）',
  paper_vertical: '揉皱纸张+竖排浅灰大字+荧光条胶囊+右上角圆形人像画中画，适合拆解逻辑',
  warning_split: '半调撕纸+黑白重影+避坑警示，适合「坑/别买/亏/不续费/反面案例」',
  beige_cards: '暖米白底+精炼卡片+右下角贴纸人像，适合轻度要点总结',
  material_showcase: '公司素材库真实产品/门店拍立得展示卡（仅当公司素材库有真实匹配的产品或门店图时才能选！）',
  outro_brand: '结尾收口行动引导胶囊+点赞/关注贴纸或品牌Logo（仅用于最后一镜）',
  pip_circle_top: '六镜画中画①：全屏氛围空镜底+顶部居中圆形人物画中画+人物身份标签胶囊+底部深色字幕条',
  pip_dual_circle: '六镜画中画②：深色质感背景+顶部圆形人物+中部大字幕+底部圆形/胶囊重点画面',
  pip_square_bottom: '六镜画中画③：上方2/3画面展示区+下方居中圆角方形人物画中画+底部清晰字幕',
  pip_split_top_person: '六镜画中画④：上下分屏（上半屏人物口播+中部字幕+下半屏圆角内容/空镜卡片）',
  pip_frosted_corner: '六镜画中画⑤：全屏画面底+左下角磨砂玻璃字幕胶囊+右下角白边圆形人物画中画',
  pip_split_top_content: '六镜画中画⑥：上下平衡分屏（上方圆角内容展示卡+中部字幕+下方圆形人物画中画）',
}

export interface EditTemplatePreviewSpec {
  posterBig: string
  posterSub: string
  bgGradient: string
  accentColor: string
  coverImageUrl?: string
  previewVideoUrl?: string
  badge?: string
}

export interface EditTemplateVisualSpec {
  aspectRatio: '9:16' | '16:9' | '3:4' | '1:1'
  resolution: {
    width: number
    height: number
    fps: number
  }
  palette: {
    primary: string
    secondary: string
    accent: string
    background: string
    surface: string
    textPrimary: string
    textSecondary: string
    highlight: string
  }
  paperTexture?: 'none' | 'crumpled_light' | 'vintage_kraft' | 'halftone_dot' | 'film_grain'
  grainOpacity?: number
  vignette?: number
  safeArea: {
    topRatio: number
    bottomRatio: number
    leftRatio: number
    rightRatio: number
  }
}

export interface EditTemplateTypographySpec {
  titleStyle: {
    mode: 'single_top' | 'dual_split' | 'none'
    topMaxChars: number
    bottomMaxChars: number
    durationSec: number
    fontFamily?: string
    weight?: 'regular' | 'bold' | 'heavy'
    position: 'top_capsule' | 'top_center' | 'top_right' | 'center_overlay'
    layer?: 'front' | 'behind_person'
    /** 是否用本字段覆盖引擎内置主题的默认标题样式（默认 false；serif_behind 或自定义覆写时为 true） */
    overrideTheme?: boolean
  }
  subtitleStyle: {
    enabled: boolean
    fontFamily?: string
    fontSize: number
    color: string
    strokeColor?: string
    strokeWidth?: number
    highlightColor?: string
    highlightGradient?: {
      colors: string[]
      angle?: number
    }
    maxCharsPerLine: number
    positionYRatio: number
    animation: 'none' | 'pop' | 'fade' | 'karaoke' | 'typewriter'
    layeredKeywords: boolean
    /** 是否用本字段覆盖引擎内置主题的默认字幕样式（默认 false；serif_behind 或自定义覆写时为 true） */
    overrideTheme?: boolean
  }
}

export interface EditTemplateDirectorSpec {
  needsAsr: boolean
  needsMatte: boolean
  supportedLayouts: string[]
  layoutDescriptions: Record<string, string>
  layoutWeights: Record<string, number>
  pacing: {
    minShotSec: number
    maxShotSec: number
    targetShotSec: number
    breathingRatio: number
    hookDurationSec: number
  }
  styleHint: string
  rules: string[]
}

export interface EditTemplateAudioSpec {
  bgmDefault: boolean
  bgmMode: 'auto' | 'custom' | 'off'
  bgmVolume: number
  bgmTags: string[]
  bgmAssetRef?: string
  removeSilenceDefault: boolean
  voiceFx: 'off' | 'clean' | 'strong' | 'broadcast' | 'warm'
  duckingEnabled: boolean
  sfxDensity: 'none' | 'low' | 'medium' | 'high'
}

export interface EditTemplateAssetSlot {
  slotId: string
  role: string
  kind: 'sticker' | 'broll' | 'sfx' | 'font' | 'bgm' | 'lut' | 'overlay' | 'company_image'
  required: boolean
  assetId?: string
  tagQuery?: string[]
  fallbackBehavior: 'skip' | 'online_stock' | 'ai_generate'
}

export interface EditTemplateAssetsSpec {
  slots: EditTemplateAssetSlot[]
  allowCompanyAssets: boolean
  allowOnlineStock: boolean
  allowAiImageFallback: boolean
}

export interface EditTemplateRenderSpec {
  engineTheme: EditTemplateEngineTheme
  preset: 'draft' | 'final'
  exportJianyingDraftDefault: boolean
  capabilities: string[]
  minEngineVersion: string
  engineParams?: Record<string, unknown>
}

export interface EditTemplateStats {
  useCount: number
  likeCount: number
  featured?: boolean
  sortWeight?: number
}

export interface EditTemplateSpec {
  schemaVersion: string
  kind: EditTemplateKind
  id: string
  slug: string
  displayNo: string
  name: string
  subtitle: string
  description: string
  tier: EditTemplateTier
  category: EditTemplateCategory
  tags: string[]
  industries: string[]
  source: EditTemplateSource
  visibility: EditTemplateVisibility
  spaceId?: string
  parentId?: string
  version: number
  author?: string
  createdAt: number
  updatedAt: number
  contentHash: string
  preview: EditTemplatePreviewSpec
  visual: EditTemplateVisualSpec
  typography: EditTemplateTypographySpec
  director: EditTemplateDirectorSpec
  audio: EditTemplateAudioSpec
  assets: EditTemplateAssetsSpec
  render: EditTemplateRenderSpec
  stats: EditTemplateStats
}

/**
 * 轻量索引摘要（面向百万级模板列表/搜索/瀑布流，仅 ~350B/条）
 */
export interface EditTemplateSummary {
  schemaVersion: string
  kind: EditTemplateKind
  kindLabel: string
  id: string
  slug: string
  displayNo: string
  name: string
  subtitle: string
  description: string
  tier: EditTemplateTier
  category: EditTemplateCategory
  categoryLabel: string
  tags: string[]
  industries: string[]
  source: EditTemplateSource
  visibility: EditTemplateVisibility
  spaceId?: string
  parentId?: string
  version: number
  author?: string
  updatedAt: number
  contentHash: string
  // Step 7 卡片墙直接渲染所需字段（零额外请求）
  engineTheme: EditTemplateEngineTheme
  posterBig: string
  posterSub: string
  bgGradient: string
  accent: string
  coverImageUrl?: string
  previewVideoUrl?: string
  badge?: string
  bgmDefault: boolean
  removeSilenceDefault: boolean
  needsMatte: boolean
  layoutCount: number
  useCount: number
  featured: boolean
  sortWeight: number
}

export interface EditTemplateQuery {
  q?: string
  kind?: EditTemplateKind | 'all'
  tier?: EditTemplateTier | 'all'
  category?: EditTemplateCategory | 'all'
  engineTheme?: EditTemplateEngineTheme | 'all'
  source?: EditTemplateSource | 'all'
  tag?: string
  industry?: string
  spaceId?: string
  visibility?: EditTemplateVisibility | 'all'
  sort?: 'featured' | 'newest' | 'popular' | 'name'
  page?: number
  pageSize?: number
}

export interface EditTemplateFacetBucket {
  value: string
  label: string
  count: number
}

export interface EditTemplatePageResult {
  items: EditTemplateSummary[]
  total: number
  page: number
  pageSize: number
  hasMore: boolean
  provider: string
  schemaVersion: string
  facets: {
    kinds: EditTemplateFacetBucket[]
    tiers: EditTemplateFacetBucket[]
    categories: EditTemplateFacetBucket[]
    themes: EditTemplateFacetBucket[]
    sources: EditTemplateFacetBucket[]
    topTags: EditTemplateFacetBucket[]
  }
}

/**
 * 可插拔模板数据源接口：
 * - 当前实现：LocalFileEditTemplateProvider（本地索引 + 按需文件读取 + LRU 缓存）
 * - 未来扩展：CloudEditTemplateProvider（云端搜索 API + OSS/CDN JSON + 本地磁盘缓存）
 */
export interface EditTemplateProvider {
  readonly providerName: string
  listSummaries(query?: EditTemplateQuery): EditTemplatePageResult
  getSpec(id: string): EditTemplateSpec | null
  saveSpec(spec: Partial<EditTemplateSpec>, opts?: { allowOverwriteBuiltin?: boolean }): EditTemplateSpec
  deleteSpec(id: string, opts?: { allowDeleteBuiltin?: boolean }): { deleted: boolean; reason?: string }
  duplicateSpec(sourceId: string, overrides?: { name?: string; spaceId?: string; id?: string }): EditTemplateSpec | null
  recordUse(id: string): void
  resetBuiltinSeeds(): { restored: number; total: number }
}

export function sanitizeTemplateId(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64)
  return cleaned || `tpl_${Date.now().toString(36)}`
}

export function computeSpecContentHash(spec: Omit<EditTemplateSpec, 'contentHash'>): string {
  const stable = {
    schemaVersion: spec.schemaVersion,
    kind: spec.kind,
    id: spec.id,
    name: spec.name,
    tier: spec.tier,
    category: spec.category,
    preview: spec.preview,
    visual: spec.visual,
    typography: spec.typography,
    director: spec.director,
    audio: spec.audio,
    assets: spec.assets,
    render: spec.render,
  }
  return createHash('sha256').update(JSON.stringify(stable)).digest('hex').slice(0, 16)
}

function normalizeKind(raw: unknown): EditTemplateKind {
  const v = String(raw || '').trim()
  if (v === 'koubo' || v === 'animation' || v === 'hybrid') return v
  return 'koubo'
}

function normalizeEngineTheme(raw: unknown): EditTemplateEngineTheme {
  const v = String(raw || '').trim()
  if (v === 'collage_vlog' || v === 'trendy_bilingual_red' || v === 'trendy_red' || v === 'trendy_gold' || v === 'trendy_cyan' || v === 'serif_behind') {
    return v
  }
  return 'trendy_red'
}

function normalizeCategory(raw: unknown): EditTemplateCategory {
  const v = String(raw || '').trim() as EditTemplateCategory
  if (v in EDIT_TEMPLATE_CATEGORY_LABELS) return v
  return 'mouth_broadcast'
}

function normalizeSource(raw: unknown): EditTemplateSource {
  const v = String(raw || '').trim()
  if (v === 'builtin' || v === 'custom' || v === 'ai_cloned' || v === 'cloud' || v === 'imported') {
    return v
  }
  return 'custom'
}

function normalizeVisibility(raw: unknown): EditTemplateVisibility {
  const v = String(raw || '').trim()
  if (v === 'public' || v === 'space' || v === 'private') return v
  return 'public'
}

export function validateAndNormalizeEditTemplateSpec(
  raw: Partial<EditTemplateSpec> & Record<string, any>,
  existing?: EditTemplateSpec | null,
): EditTemplateSpec {
  const now = Date.now()
  const id = sanitizeTemplateId(String(raw?.id || existing?.id || `tpl_${now.toString(36)}`))
  const name = String(raw?.name || existing?.name || '未命名剪辑模板').trim().slice(0, 48)
  if (!name) throw new Error('模板名称不能为空')

  const engineTheme = normalizeEngineTheme(
    raw?.render?.engineTheme ?? raw?.engineTheme ?? raw?.theme ?? existing?.render?.engineTheme ?? 'trendy_red',
  )
  const isCollage = engineTheme === 'collage_vlog'
  const isBehindPerson = engineTheme === 'serif_behind' || raw?.typography?.titleStyle?.layer === 'behind_person' || existing?.typography?.titleStyle?.layer === 'behind_person'

  const tier: EditTemplateTier = (raw?.tier === '简易' || raw?.tier === '精致')
    ? raw.tier
    : (existing?.tier || (isCollage || isBehindPerson ? '精致' : '简易'))

  const kind = normalizeKind(raw?.kind ?? existing?.kind ?? 'koubo')
  const category = normalizeCategory(raw?.category ?? existing?.category ?? (isCollage ? 'vlog_collage' : 'mouth_broadcast'))
  const source = normalizeSource(raw?.source ?? existing?.source ?? 'custom')
  const visibility = normalizeVisibility(raw?.visibility ?? existing?.visibility ?? 'public')

  const accentColor = String(
    raw?.preview?.accentColor ?? raw?.accent ?? raw?.visual?.palette?.accent ?? existing?.preview?.accentColor ?? '#f59e0b',
  ).trim() || '#f59e0b'

  const bgGradient = String(
    raw?.preview?.bgGradient
      ?? raw?.bgGradient
      ?? existing?.preview?.bgGradient
      ?? 'linear-gradient(155deg, #271a1c 0%, #592e33 48%, #131112 100%)',
  ).trim()

  const defaultSupportedLayouts = isCollage ? Object.keys(ALL_COLLAGE_LAYOUTS) : ['studio_clean']
  // 非 collage_vlog 引擎仅支持单镜 studio_clean，防止错误声明多镜头原语
  const supportedLayouts = !isCollage
    ? ['studio_clean']
    : (Array.isArray(raw?.director?.supportedLayouts) && raw.director!.supportedLayouts.length > 0
      ? Array.from(new Set(raw.director!.supportedLayouts.map(x => String(x).trim()).filter(Boolean)))
      : (existing?.director?.supportedLayouts?.length ? existing.director.supportedLayouts : defaultSupportedLayouts))

  const layoutDescriptions: Record<string, string> = {}
  const incomingDescs = raw?.director?.layoutDescriptions || existing?.director?.layoutDescriptions || {}
  for (const lay of supportedLayouts) {
    layoutDescriptions[lay] = String(
      incomingDescs[lay]
        || ALL_COLLAGE_LAYOUTS[lay]
        || (lay === 'studio_clean' ? '标准高清口播镜头' : `镜头原语：${lay}`),
    )
  }

  const rawWeights: Record<string, number> = {}
  const incomingWeights = raw?.director?.layoutWeights || existing?.director?.layoutWeights || {}
  let weightSum = 0
  for (const lay of supportedLayouts) {
    const w = Number(incomingWeights[lay])
    const val = Number.isFinite(w) && w >= 0 ? w : (lay === 'studio_clean' ? 0.4 : 0.1)
    rawWeights[lay] = val
    weightSum += val
  }
  const layoutWeights: Record<string, number> = {}
  if (weightSum > 0) {
    for (const lay of supportedLayouts) {
      layoutWeights[lay] = Number((rawWeights[lay] / weightSum).toFixed(4))
    }
  } else {
    const eq = Number((1 / Math.max(1, supportedLayouts.length)).toFixed(4))
    for (const lay of supportedLayouts) layoutWeights[lay] = eq
  }
  // 多镜 collage_vlog 强制 studio_clean 呼吸镜头下限 >= 0.35，并按比例缩放其余镜头权重保持总和 1.0
  if (isCollage && supportedLayouts.length > 1 && 'studio_clean' in layoutWeights && layoutWeights.studio_clean < 0.35) {
    const minStudio = 0.35
    const others = supportedLayouts.filter(l => l !== 'studio_clean')
    const otherSum = others.reduce((acc, l) => acc + (layoutWeights[l] || 0), 0)
    layoutWeights.studio_clean = minStudio
    if (otherSum > 0) {
      for (const l of others) {
        layoutWeights[l] = Number(((layoutWeights[l] / otherSum) * (1 - minStudio)).toFixed(4))
      }
    } else {
      const eq = Number(((1 - minStudio) / Math.max(1, others.length)).toFixed(4))
      for (const l of others) layoutWeights[l] = eq
    }
  }

  const tags = Array.from(
    new Set(
      (Array.isArray(raw?.tags) ? raw.tags : existing?.tags || [tier, EDIT_TEMPLATE_CATEGORY_LABELS[category]])
        .map(t => String(t || '').trim())
        .filter(Boolean)
        .slice(0, 12),
    ),
  )

  const industries = Array.from(
    new Set(
      (Array.isArray(raw?.industries) ? raw.industries : existing?.industries || ['通用口播'])
        .map(t => String(t || '').trim())
        .filter(Boolean)
        .slice(0, 10),
    ),
  )

  const bgmDefault = raw?.audio?.bgmDefault ?? raw?.bgmDefault ?? existing?.audio?.bgmDefault ?? true
  const removeSilenceDefault = raw?.audio?.removeSilenceDefault ?? raw?.removeSilenceDefault ?? existing?.audio?.removeSilenceDefault ?? false

  const baseWithoutHash: Omit<EditTemplateSpec, 'contentHash'> = {
    schemaVersion: String(raw?.schemaVersion || existing?.schemaVersion || EDIT_TEMPLATE_SCHEMA_VERSION),
    kind,
    id,
    slug: sanitizeTemplateId(String(raw?.slug || existing?.slug || id)),
    displayNo: String(raw?.displayNo || existing?.displayNo || 'NEW').trim().slice(0, 8),
    name,
    subtitle: String(raw?.subtitle || existing?.subtitle || raw?.preview?.posterSub || '').trim().slice(0, 80),
    description: String(raw?.description || existing?.description || `${name} · 声明式剪辑模板`).trim().slice(0, 300),
    tier,
    category,
    tags,
    industries,
    source,
    visibility,
    spaceId: raw?.spaceId ? String(raw.spaceId).trim() : existing?.spaceId,
    parentId: raw?.parentId ? String(raw.parentId).trim() : existing?.parentId,
    version: Math.max(1, Number(raw?.version ?? (existing ? existing.version + 1 : 1))),
    author: String(raw?.author || existing?.author || (source === 'builtin' ? '小葱官方' : '我的团队')).trim().slice(0, 40),
    createdAt: Number(raw?.createdAt || existing?.createdAt || now),
    updatedAt: now,
    preview: {
      posterBig: String(raw?.preview?.posterBig ?? raw?.posterBig ?? existing?.preview?.posterBig ?? name.slice(0, 4)).trim().slice(0, 16),
      posterSub: String(raw?.preview?.posterSub ?? raw?.posterSub ?? existing?.preview?.posterSub ?? '智能包装 · 节奏字幕').trim().slice(0, 48),
      bgGradient,
      accentColor,
      coverImageUrl: raw?.preview?.coverImageUrl || existing?.preview?.coverImageUrl,
      previewVideoUrl: raw?.preview?.previewVideoUrl || existing?.preview?.previewVideoUrl,
      badge: raw?.preview?.badge || existing?.preview?.badge,
    },
    visual: {
      aspectRatio: (['9:16', '16:9', '3:4', '1:1'].includes(String(raw?.visual?.aspectRatio))
        ? raw.visual!.aspectRatio
        : (existing?.visual?.aspectRatio || '9:16')) as EditTemplateVisualSpec['aspectRatio'],
      resolution: {
        width: Number(raw?.visual?.resolution?.width || existing?.visual?.resolution?.width || 1080),
        height: Number(raw?.visual?.resolution?.height || existing?.visual?.resolution?.height || 1920),
        fps: Number(raw?.visual?.resolution?.fps || existing?.visual?.resolution?.fps || 25),
      },
      palette: {
        primary: String(raw?.visual?.palette?.primary || existing?.visual?.palette?.primary || accentColor),
        secondary: String(raw?.visual?.palette?.secondary || existing?.visual?.palette?.secondary || '#18181b'),
        accent: accentColor,
        background: String(raw?.visual?.palette?.background || existing?.visual?.palette?.background || '#0f1115'),
        surface: String(raw?.visual?.palette?.surface || existing?.visual?.palette?.surface || '#1c1f26'),
        textPrimary: String(raw?.visual?.palette?.textPrimary || existing?.visual?.palette?.textPrimary || '#ffffff'),
        textSecondary: String(raw?.visual?.palette?.textSecondary || existing?.visual?.palette?.textSecondary || '#d4d4d8'),
        highlight: String(raw?.visual?.palette?.highlight || existing?.visual?.palette?.highlight || accentColor),
      },
      paperTexture: raw?.visual?.paperTexture || existing?.visual?.paperTexture || (isCollage ? 'crumpled_light' : 'none'),
      grainOpacity: Number(raw?.visual?.grainOpacity ?? existing?.visual?.grainOpacity ?? (isCollage ? 0.12 : 0.04)),
      vignette: Number(raw?.visual?.vignette ?? existing?.visual?.vignette ?? 0.18),
      safeArea: {
        topRatio: Number(raw?.visual?.safeArea?.topRatio ?? existing?.visual?.safeArea?.topRatio ?? 0.12),
        bottomRatio: Number(raw?.visual?.safeArea?.bottomRatio ?? existing?.visual?.safeArea?.bottomRatio ?? 0.22),
        leftRatio: Number(raw?.visual?.safeArea?.leftRatio ?? existing?.visual?.safeArea?.leftRatio ?? 0.06),
        rightRatio: Number(raw?.visual?.safeArea?.rightRatio ?? existing?.visual?.safeArea?.rightRatio ?? 0.14),
      },
    },
    typography: {
      titleStyle: {
        mode: (['single_top', 'dual_split', 'none'].includes(String(raw?.typography?.titleStyle?.mode))
          ? raw.typography!.titleStyle!.mode
          : (existing?.typography?.titleStyle?.mode || (isCollage || isBehindPerson ? 'single_top' : 'dual_split'))) as EditTemplateTypographySpec['titleStyle']['mode'],
        topMaxChars: Number(raw?.typography?.titleStyle?.topMaxChars ?? existing?.typography?.titleStyle?.topMaxChars ?? (isBehindPerson ? 4 : (isCollage ? 18 : 8))),
        bottomMaxChars: Number(raw?.typography?.titleStyle?.bottomMaxChars ?? existing?.typography?.titleStyle?.bottomMaxChars ?? (isCollage || isBehindPerson ? 0 : 9)),
        durationSec: Number(raw?.typography?.titleStyle?.durationSec ?? existing?.typography?.titleStyle?.durationSec ?? 5.0),
        fontFamily: raw?.typography?.titleStyle?.fontFamily || existing?.typography?.titleStyle?.fontFamily || (isBehindPerson ? 'Source Han Serif SC Bold' : 'Lantinghei SC Demibold'),
        weight: raw?.typography?.titleStyle?.weight || existing?.typography?.titleStyle?.weight || 'heavy',
        position: (['top_capsule', 'top_center', 'top_right', 'center_overlay'].includes(String(raw?.typography?.titleStyle?.position))
          ? raw.typography!.titleStyle!.position
          : (existing?.typography?.titleStyle?.position || (isCollage ? 'top_capsule' : (isBehindPerson ? 'center_overlay' : 'top_right')))) as EditTemplateTypographySpec['titleStyle']['position'],
        layer: (raw?.typography?.titleStyle?.layer === 'behind_person' || isBehindPerson) ? 'behind_person' : 'front',
        overrideTheme: Boolean(raw?.typography?.titleStyle?.overrideTheme ?? existing?.typography?.titleStyle?.overrideTheme ?? isBehindPerson),
      },
      subtitleStyle: {
        enabled: raw?.typography?.subtitleStyle?.enabled ?? existing?.typography?.subtitleStyle?.enabled ?? true,
        fontFamily: raw?.typography?.subtitleStyle?.fontFamily || existing?.typography?.subtitleStyle?.fontFamily || 'Source Han Serif SC Bold',
        fontSize: Number(raw?.typography?.subtitleStyle?.fontSize ?? existing?.typography?.subtitleStyle?.fontSize ?? 54),
        color: String(raw?.typography?.subtitleStyle?.color || existing?.typography?.subtitleStyle?.color || '#ffffff'),
        strokeColor: String(raw?.typography?.subtitleStyle?.strokeColor || existing?.typography?.subtitleStyle?.strokeColor || '#000000'),
        strokeWidth: Number(raw?.typography?.subtitleStyle?.strokeWidth ?? existing?.typography?.subtitleStyle?.strokeWidth ?? 4),
        highlightColor: String(raw?.typography?.subtitleStyle?.highlightColor || existing?.typography?.subtitleStyle?.highlightColor || accentColor),
        ...(Array.isArray(raw?.typography?.subtitleStyle?.highlightGradient?.colors) && raw.typography!.subtitleStyle!.highlightGradient!.colors.length >= 2
          ? { highlightGradient: { colors: raw.typography!.subtitleStyle!.highlightGradient!.colors.map(String), angle: Number(raw.typography!.subtitleStyle!.highlightGradient!.angle ?? 90) } }
          : (existing?.typography?.subtitleStyle?.highlightGradient ? { highlightGradient: existing.typography.subtitleStyle.highlightGradient } : {})),
        maxCharsPerLine: Number(raw?.typography?.subtitleStyle?.maxCharsPerLine ?? existing?.typography?.subtitleStyle?.maxCharsPerLine ?? 13),
        positionYRatio: Number(raw?.typography?.subtitleStyle?.positionYRatio ?? existing?.typography?.subtitleStyle?.positionYRatio ?? 0.76),
        animation: raw?.typography?.subtitleStyle?.animation || existing?.typography?.subtitleStyle?.animation || 'pop',
        layeredKeywords: raw?.typography?.subtitleStyle?.layeredKeywords ?? existing?.typography?.subtitleStyle?.layeredKeywords ?? true,
        overrideTheme: Boolean(raw?.typography?.subtitleStyle?.overrideTheme ?? existing?.typography?.subtitleStyle?.overrideTheme ?? isBehindPerson),
      },
    },
    director: {
      needsAsr: raw?.director?.needsAsr ?? existing?.director?.needsAsr ?? true,
      needsMatte: raw?.director?.needsMatte ?? existing?.director?.needsMatte ?? (isCollage || isBehindPerson),
      supportedLayouts,
      layoutDescriptions,
      layoutWeights,
      pacing: {
        minShotSec: Number(raw?.director?.pacing?.minShotSec ?? existing?.director?.pacing?.minShotSec ?? (isCollage ? 4.5 : 5.0)),
        maxShotSec: Number(raw?.director?.pacing?.maxShotSec ?? existing?.director?.pacing?.maxShotSec ?? (isCollage ? 8.5 : 10.0)),
        targetShotSec: Number(raw?.director?.pacing?.targetShotSec ?? existing?.director?.pacing?.targetShotSec ?? (isCollage ? 6.5 : 7.5)),
        breathingRatio: Number(raw?.director?.pacing?.breathingRatio ?? existing?.director?.pacing?.breathingRatio ?? 0.4),
        hookDurationSec: Number(raw?.director?.pacing?.hookDurationSec ?? existing?.director?.pacing?.hookDurationSec ?? 4.0),
      },
      styleHint: String(
        raw?.director?.styleHint
          || existing?.director?.styleHint
          || (isCollage
            ? '对标头部知识/商业大V口播混剪：克制高级、节奏舒展（每镜5~8.5秒）、金句提炼精准（headline控制在4~10字且语义完整，绝不生硬截断原句）、素材宁缺毋滥。'
            : `${name}：口播节奏清晰，重点词高亮，画面简洁克制。`),
      ).trim(),
      rules: Array.isArray(raw?.director?.rules)
        ? raw.director!.rules.map(r => String(r).trim()).filter(Boolean).slice(0, 16)
        : (existing?.director?.rules || []),
    },
    audio: {
      bgmDefault: Boolean(bgmDefault),
      bgmMode: (['auto', 'custom', 'off'].includes(String(raw?.audio?.bgmMode))
        ? raw.audio!.bgmMode
        : (existing?.audio?.bgmMode || (bgmDefault ? 'auto' : 'off'))) as EditTemplateAudioSpec['bgmMode'],
      bgmVolume: Math.max(0, Math.min(0.6, Number(raw?.audio?.bgmVolume ?? existing?.audio?.bgmVolume ?? 0.14))),
      bgmTags: Array.isArray(raw?.audio?.bgmTags)
        ? raw.audio!.bgmTags.map(String).filter(Boolean).slice(0, 8)
        : (existing?.audio?.bgmTags || ['轻快', '口播垫乐']),
      bgmAssetRef: raw?.audio?.bgmAssetRef || existing?.audio?.bgmAssetRef,
      removeSilenceDefault: Boolean(removeSilenceDefault),
      voiceFx: (['off', 'clean', 'strong', 'broadcast', 'warm'].includes(String(raw?.audio?.voiceFx))
        ? raw.audio!.voiceFx
        : (existing?.audio?.voiceFx || 'clean')) as EditTemplateAudioSpec['voiceFx'],
      duckingEnabled: raw?.audio?.duckingEnabled ?? existing?.audio?.duckingEnabled ?? true,
      sfxDensity: (['none', 'low', 'medium', 'high'].includes(String(raw?.audio?.sfxDensity))
        ? raw.audio!.sfxDensity
        : (existing?.audio?.sfxDensity || (isCollage ? 'medium' : 'low'))) as EditTemplateAudioSpec['sfxDensity'],
    },
    assets: {
      slots: Array.isArray(raw?.assets?.slots)
        ? raw.assets!.slots.map((s, idx) => ({
            slotId: String(s?.slotId || `slot_${idx + 1}`).trim(),
            role: String(s?.role || '装饰素材').trim(),
            kind: (['sticker', 'broll', 'sfx', 'font', 'bgm', 'lut', 'overlay', 'company_image'].includes(String(s?.kind))
              ? s.kind
              : 'sticker') as EditTemplateAssetSlot['kind'],
            required: Boolean(s?.required),
            assetId: s?.assetId ? String(s.assetId).trim() : undefined,
            tagQuery: Array.isArray(s?.tagQuery) ? s.tagQuery.map(String).filter(Boolean) : undefined,
            fallbackBehavior: (['skip', 'online_stock', 'ai_generate'].includes(String(s?.fallbackBehavior))
              ? s.fallbackBehavior
              : 'skip') as EditTemplateAssetSlot['fallbackBehavior'],
          }))
        : (existing?.assets?.slots || (isCollage
            ? [
                { slotId: 'hook_sticker', role: '开场焦点贴纸', kind: 'sticker', required: false, tagQuery: ['商业', '焦点'], fallbackBehavior: 'skip' },
                { slotId: 'ambient_broll', role: '金句氛围空镜', kind: 'broll', required: false, tagQuery: ['质感', '城市', '流光'], fallbackBehavior: 'online_stock' },
                { slotId: 'company_showcase', role: '公司产品/门店实拍', kind: 'company_image', required: false, fallbackBehavior: 'skip' },
              ]
            : [])),
      allowCompanyAssets: raw?.assets?.allowCompanyAssets ?? existing?.assets?.allowCompanyAssets ?? isCollage,
      allowOnlineStock: raw?.assets?.allowOnlineStock ?? existing?.assets?.allowOnlineStock ?? isCollage,
      allowAiImageFallback: raw?.assets?.allowAiImageFallback ?? existing?.assets?.allowAiImageFallback ?? isCollage,
    },
    render: {
      engineTheme,
      preset: (raw?.render?.preset === 'draft' ? 'draft' : (existing?.render?.preset || 'final')),
      exportJianyingDraftDefault: raw?.render?.exportJianyingDraftDefault ?? existing?.render?.exportJianyingDraftDefault ?? true,
      capabilities: Array.isArray(raw?.render?.capabilities)
        ? raw.render!.capabilities.map(String).filter(Boolean)
        : (existing?.render?.capabilities || (isCollage
            ? ['asr_align', 'person_matte', 'ai_director', 'scoped_assets', 'vision_tagger', 'online_media', 'silence_trim', 'face_safe_zone', 'motion_primitives', 'audio_ducking', 'auto_qc']
            : ['asr_align', 'title_overlay', 'subtitle_highlight', 'audio_mix', 'auto_qc'])),
      minEngineVersion: String(raw?.render?.minEngineVersion || existing?.render?.minEngineVersion || '1.0.0'),
      engineParams: raw?.render?.engineParams && typeof raw.render.engineParams === 'object'
        ? raw.render.engineParams
        : existing?.render?.engineParams,
    },
    stats: {
      useCount: Math.max(0, Number(raw?.stats?.useCount ?? existing?.stats?.useCount ?? 0)),
      likeCount: Math.max(0, Number(raw?.stats?.likeCount ?? existing?.stats?.likeCount ?? 0)),
      featured: Boolean(raw?.stats?.featured ?? existing?.stats?.featured ?? (source === 'builtin')),
      sortWeight: Number(raw?.stats?.sortWeight ?? existing?.stats?.sortWeight ?? (source === 'builtin' ? 100 : 50)),
    },
  }

  return {
    ...baseWithoutHash,
    contentHash: computeSpecContentHash(baseWithoutHash),
  }
}

export function toEditTemplateSummary(spec: EditTemplateSpec): EditTemplateSummary {
  const kind = normalizeKind(spec.kind)
  return {
    schemaVersion: spec.schemaVersion,
    kind,
    kindLabel: EDIT_TEMPLATE_KIND_LABELS[kind] || '口播模板',
    id: spec.id,
    slug: spec.slug,
    displayNo: spec.displayNo,
    name: spec.name,
    subtitle: spec.subtitle,
    description: spec.description,
    tier: spec.tier,
    category: spec.category,
    categoryLabel: EDIT_TEMPLATE_CATEGORY_LABELS[spec.category] || '自定义风格',
    tags: spec.tags,
    industries: spec.industries,
    source: spec.source,
    visibility: spec.visibility,
    spaceId: spec.spaceId,
    parentId: spec.parentId,
    version: spec.version,
    author: spec.author,
    updatedAt: spec.updatedAt,
    contentHash: spec.contentHash,
    engineTheme: spec.render.engineTheme,
    posterBig: spec.preview.posterBig,
    posterSub: spec.preview.posterSub,
    bgGradient: spec.preview.bgGradient,
    accent: spec.preview.accentColor,
    coverImageUrl: spec.preview.coverImageUrl,
    previewVideoUrl: spec.preview.previewVideoUrl,
    badge: spec.preview.badge,
    bgmDefault: spec.audio.bgmDefault,
    removeSilenceDefault: spec.audio.removeSilenceDefault,
    needsMatte: spec.director.needsMatte,
    layoutCount: spec.director.supportedLayouts.length,
    useCount: spec.stats.useCount,
    featured: Boolean(spec.stats.featured),
    sortWeight: Number(spec.stats.sortWeight ?? 0),
  }
}

export function specToEditTemplateManifest(spec: EditTemplateSpec): EditTemplateManifest {
  return {
    id: spec.id,
    name: spec.name,
    needsAsr: spec.director.needsAsr,
    needsMatte: spec.director.needsMatte,
    supportedLayouts: spec.director.supportedLayouts,
    layoutDescriptions: spec.director.layoutDescriptions,
    layoutWeights: spec.director.layoutWeights,
    pacing: spec.director.pacing,
    rules: spec.director.rules,
    directorStyleHint: spec.director.styleHint,
  }
}

/**
 * 将一次精修后的分镜工程（StoryboardIR）沉淀为可复用的剪辑模板协议（UGC / 爆款沉淀基础能力）
 */
export function createEditTemplateFromStoryboard(input: {
  name: string
  description?: string
  baseSpec?: EditTemplateSpec | null
  storyboard: StoryboardIR
  bgmEnabled?: boolean
  bgmVolume?: number
  removeSilence?: boolean
  spaceId?: string
}): EditTemplateSpec {
  const shots = Array.isArray(input.storyboard.shots) ? input.storyboard.shots : []
  const usedLayouts = Array.from(new Set(shots.map(s => String(s.layout || '').trim()).filter(Boolean)))
  const totalShots = Math.max(1, shots.length)
  const layoutWeights: Record<string, number> = {}
  for (const s of shots) {
    const k = String(s.layout || 'studio_clean')
    layoutWeights[k] = Number(((layoutWeights[k] || 0) + 1 / totalShots).toFixed(3))
  }
  const avgShotSec = shots.length > 0
    ? Number((shots.reduce((acc, s) => acc + Math.max(1, Number(s.end || 0) - Number(s.start || 0)), 0) / shots.length).toFixed(2))
    : 6.5

  const base = input.baseSpec
  const id = sanitizeTemplateId(`custom_${Date.now().toString(36)}`)
  return validateAndNormalizeEditTemplateSpec({
    id,
    name: input.name.trim() || '我的精修模板',
    description: input.description?.trim() || `由精修成片工程沉淀（共 ${shots.length} 镜，平均每镜 ${avgShotSec}s）`,
    tier: usedLayouts.length > 1 ? '精致' : '简易',
    category: base?.category || 'custom',
    tags: Array.from(new Set([...(base?.tags || []), '成片沉淀', '自定义'])).slice(0, 8),
    industries: base?.industries || ['通用口播'],
    source: 'custom',
    visibility: input.spaceId ? 'space' : 'public',
    spaceId: input.spaceId,
    parentId: base?.id || input.storyboard.templateId,
    preview: {
      posterBig: input.name.trim().slice(0, 4) || '自定义',
      posterSub: `${shots.length} 镜节奏 · 精修沉淀`,
      bgGradient: base?.preview.bgGradient || 'linear-gradient(155deg, #271a1c 0%, #592e33 48%, #131112 100%)',
      accentColor: base?.preview.accentColor || '#f59e0b',
    },
    director: {
      ...(base?.director || {
        needsAsr: true,
        needsMatte: usedLayouts.length > 1,
        supportedLayouts: usedLayouts.length ? usedLayouts : ['studio_clean'],
        layoutDescriptions: {},
        layoutWeights: {},
        pacing: { minShotSec: 4.5, maxShotSec: 8.5, targetShotSec: avgShotSec, breathingRatio: 0.4, hookDurationSec: 4.0 },
        styleHint: '延续精修分镜的节奏与镜头搭配。',
        rules: [],
      }),
      supportedLayouts: usedLayouts.length ? usedLayouts : (base?.director.supportedLayouts || ['studio_clean']),
      layoutWeights,
      pacing: {
        minShotSec: Math.max(2.5, Number((avgShotSec - 2).toFixed(1))),
        maxShotSec: Math.min(12, Number((avgShotSec + 2.5).toFixed(1))),
        targetShotSec: avgShotSec,
        breathingRatio: layoutWeights.studio_clean ?? 0.4,
        hookDurationSec: shots[0] ? Math.max(2, Math.min(6, Number(shots[0].end - shots[0].start))) : 4.0,
      },
    },
    audio: {
      ...(base?.audio || {
        bgmDefault: true,
        bgmMode: 'auto',
        bgmVolume: 0.14,
        bgmTags: ['轻快'],
        removeSilenceDefault: false,
        voiceFx: 'clean',
        duckingEnabled: true,
        sfxDensity: 'medium',
      }),
      bgmDefault: input.bgmEnabled ?? base?.audio.bgmDefault ?? true,
      bgmVolume: input.bgmVolume ?? base?.audio.bgmVolume ?? 0.14,
      removeSilenceDefault: input.removeSilence ?? base?.audio.removeSilenceDefault ?? false,
    },
    render: base?.render || {
      engineTheme: usedLayouts.length > 1 ? 'collage_vlog' : 'trendy_red',
      preset: 'final',
      exportJianyingDraftDefault: true,
      capabilities: usedLayouts.length > 1
        ? ['asr_align', 'person_matte', 'ai_director', 'scoped_assets', 'audio_ducking', 'auto_qc']
        : ['asr_align', 'title_overlay', 'subtitle_highlight', 'audio_mix', 'auto_qc'],
      minEngineVersion: '1.0.0',
    },
  })
}
