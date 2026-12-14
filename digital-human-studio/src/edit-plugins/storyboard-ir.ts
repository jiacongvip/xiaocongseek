export interface EditSubtitleItem {
  text: string
  start: number
  end: number
  keyword?: string
  layered?: boolean
}

export interface EditAssetRef {
  id: string
  name: string
  path: string
  kind: 'sticker' | 'broll' | 'sfx' | 'company_image' | 'company_logo'
  slot?: string
  role?: string
  summary?: string
  tags?: string[]
  custom?: boolean
}

export interface ScopedAssetPool {
  spaceId: string
  stickers: EditAssetRef[]
  broll: EditAssetRef[]
  sfx: EditAssetRef[]
  company_images: EditAssetRef[]
  company_logos: EditAssetRef[]
}

export interface StoryboardShotIR {
  index: number
  layout: string
  start: number
  end: number
  headline: string
  chapter_label?: string
  step_num?: number
  metric_word?: string
  lines: string[]
  summary?: string
  sticker_path?: string
  sticker_name?: string
  broll_path?: string
  broll_name?: string
  company_img_path?: string
  company_img_name?: string
  sfx_path?: string
  stock_query?: string
  stock_kind?: string
  director_reason?: string
}

export interface StoryboardIR {
  version: '1.0'
  runId: string
  templateId: string
  videoPath: string
  durationSec: number
  topTitle: string
  bottomTitle: string
  directorMode: 'llm' | 'fallback'
  subtitles: EditSubtitleItem[]
  shots: StoryboardShotIR[]
}

export interface EditTemplateManifest {
  id: string
  name: string
  needsAsr: boolean
  needsMatte: boolean
  supportedLayouts: string[]
  layoutDescriptions: Record<string, string>
  directorStyleHint: string
  layoutWeights?: Record<string, number>
  pacing?: {
    minShotSec: number
    maxShotSec: number
    targetShotSec: number
    breathingRatio: number
    hookDurationSec: number
  }
  rules?: string[]
}

export const EDIT_TEMPLATE_REGISTRY: Record<string, EditTemplateManifest> = {
  collage_vlog: {
    id: 'collage_vlog',
    name: '裂纸拼贴 · 大V混剪',
    needsAsr: true,
    needsMatte: true,
    supportedLayouts: [
      'hook_sticker',
      'studio_clean',
      'chapter_card',
      'data_metric',
      'broll_ambient',
      'hollow_behind',
      'paper_vertical',
      'warning_split',
      'beige_cards',
      'material_showcase',
      'outro_brand',
    ],
    layoutDescriptions: {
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
    },
    directorStyleHint: '对标头部知识/商业大V口播混剪：克制高级、节奏舒展（每镜5~8.5秒）、金句提炼精准（headline控制在4~10字且语义完整，绝不生硬截断原句）、素材宁缺毋滥。',
  },
  trendy_red: {
    id: 'trendy_red',
    name: '网感口播 · 高级红',
    needsAsr: true,
    needsMatte: false,
    supportedLayouts: ['studio_clean'],
    layoutDescriptions: { studio_clean: '标准高清口播+红黑网感花字' },
    directorStyleHint: '快节奏口播，重点词高亮。',
  },
  trendy_gold: {
    id: 'trendy_gold',
    name: '黑金杂志',
    needsAsr: true,
    needsMatte: false,
    supportedLayouts: ['studio_clean'],
    layoutDescriptions: { studio_clean: '高端黑金商业口播' },
    directorStyleHint: '沉稳商业访谈风。',
  },
  trendy_cyan: {
    id: 'trendy_cyan',
    name: '极简白青',
    needsAsr: true,
    needsMatte: false,
    supportedLayouts: ['studio_clean'],
    layoutDescriptions: { studio_clean: '清爽知识科普口播' },
    directorStyleHint: '清爽极简节奏。',
  },
}

import { specToEditTemplateManifest } from './edit-template-protocol.js'
import { resolveEditTemplateOrDefault } from './edit-template-store.js'

export function getEditTemplateManifest(templateId: string): EditTemplateManifest {
  try {
    const spec = resolveEditTemplateOrDefault(templateId)
    if (spec) return specToEditTemplateManifest(spec)
  } catch {
    // fallback to static registry if store fails
  }
  return EDIT_TEMPLATE_REGISTRY[templateId] || EDIT_TEMPLATE_REGISTRY.collage_vlog
}
