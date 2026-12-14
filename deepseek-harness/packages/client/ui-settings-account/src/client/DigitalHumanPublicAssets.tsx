import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react'
import css from './DigitalHumanPublicAssets.module.css'

export type PublicAssetCategory =
  | 'voices'
  | 'emotions'
  | 'music'
  | 'sfx'
  | 'restyle_bg'
  | 'restyle_outfit'
  | 'stickers'
  | 'fonts'
  | 'broll'
  | 'intro_outro'
  | 'presets'
  | 'covers'

interface VisualPresetConfig {
  bg: string
  surface: string
  text: string
  accent: string
  titleStyle: string
  sampleHeadline?: string
}

interface VoiceAssetConfig {
  voiceId: string
  sex?: '男' | '女' | '通用'
  instruction: string
  kind: 'preset' | 'sample'
}

interface EmotionWeights {
  calm: number
  happy: number
  sad: number
  angry: number
  afraid: number
  disgusted: number
  melancholic: number
  surprised: number
}

interface EmotionAssetConfig {
  instruction: string
  tone?: string
  emoWeights?: EmotionWeights
  kind: 'preset' | 'sample'
}

const EMPTY_EMO_WEIGHTS: EmotionWeights = {
  calm: 0.4,
  happy: 0.2,
  sad: 0,
  angry: 0,
  afraid: 0,
  disgusted: 0,
  melancholic: 0,
  surprised: 0.1,
}

const EMO_WEIGHT_LABELS: Array<{ key: keyof EmotionWeights; label: string }> = [
  { key: 'calm', label: '沉稳' },
  { key: 'happy', label: '开心' },
  { key: 'surprised', label: '惊喜' },
  { key: 'angry', label: '犀利' },
  { key: 'sad', label: '走心' },
  { key: 'melancholic', label: '低沉' },
  { key: 'afraid', label: '紧张' },
  { key: 'disgusted', label: '吐槽' },
]

interface PublicAssetItem {
  id: string
  category: PublicAssetCategory
  name: string
  fileName: string
  source: 'builtin' | 'custom'
  removable: boolean
  sizeBytes: number
  ext: string
  mediaType?: 'audio' | 'image' | 'video' | 'font' | 'preset' | 'voice' | 'emotion'
  durationSec?: number
  tags: string[]
  note: string
  url: string
  preset?: VisualPresetConfig
  voice?: VoiceAssetConfig
  emotion?: EmotionAssetConfig
  fontFamily?: string
  fontWeight?: number | string
  fontStyle?: string
  letterSpacing?: string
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
}

interface PublicAssetsCounts {
  voices: number
  emotions: number
  music: number
  sfx: number
  restyle_bg: number
  restyle_outfit: number
  stickers: number
  fonts: number
  broll: number
  intro_outro: number
  presets: number
  covers: number
  all: number
}

const CATEGORY_TABS: Array<{
  id: PublicAssetCategory
  label: string
  accept: string
  extHint: string
  emptyHint: string
}> = [
  {
    id: 'voices',
    label: '音色库',
    accept: '.mp3,.wav,.m4a,.aac,.flac,.ogg,.opus,audio/*',
    extHint: '可添加云端公共音色（voiceId），或拖入 5-30 秒干声音频作为参考样本（单文件最大 50MB）',
    emptyHint: '当前没有匹配的公共音色，点击「新增音色」录入云端音色，或上传干声参考样本。',
  },
  {
    id: 'emotions',
    label: '情感参考',
    accept: '.mp3,.wav,.m4a,.aac,.flac,.ogg,.opus,audio/*',
    extHint: '可新建配音情绪模板（语气指导词 + IndexTTS2 情感权重），或拖入参考音频片段（单文件最大 50MB）',
    emptyHint: '当前没有匹配的情感参考，点击「新建情感」创建语气模板，或上传一段带情绪的配音参考音频。',
  },
  {
    id: 'music',
    label: '曲库 (BGM)',
    accept: '.mp3,.wav,.m4a,.aac,.flac,.ogg,.opus,audio/*',
    extHint: '支持 mp3 / wav / m4a / aac / flac / ogg / opus（单文件最大 50MB）',
    emptyHint: '当前没有匹配的背景音乐，点击右上角「上传素材」或拖入音频文件即可添加。',
  },
  {
    id: 'sfx',
    label: '音效 (SFX)',
    accept: '.mp3,.wav,.m4a,.aac,.flac,.ogg,.opus,audio/*',
    extHint: '支持 wav / mp3 / m4a / aac / flac / ogg / opus（单文件最大 50MB）',
    emptyHint: '当前没有匹配的音效，点击「上传素材」或拖入音频文件即可添加。',
  },
  {
    id: 'restyle_bg',
    label: '换装背景',
    accept: '.png,.webp,.jpg,.jpeg,.gif,image/*',
    extHint: '展示云端公共背景库，也可拖入或上传自己的场景图（jpg / png / webp），上传后换背景弹窗立即可选',
    emptyHint: '当前没有匹配的换装背景，点击右上角「上传素材」或拖入场景图片即可添加。',
  },
  {
    id: 'restyle_outfit',
    label: '换装衣服',
    accept: '.png,.webp,.jpg,.jpeg,.gif,image/*',
    extHint: '展示云端公共服装库，也可拖入或上传平铺服装图（jpg / png / webp），上传后换服装弹窗立即可选',
    emptyHint: '当前没有匹配的换装衣服，点击右上角「上传素材」或拖入服装图片即可添加。',
  },
  {
    id: 'stickers',
    label: '贴纸与标注',
    accept: '.png,.webp,.gif,.svg,.jpg,.jpeg,image/*',
    extHint: '支持透明背景 png / webp / gif / svg / jpg（单文件最大 50MB）',
    emptyHint: '还没有贴纸与标注素材，可以把箭头、圆圈、价格标签、图标拖到这里统一存放。',
  },
  {
    id: 'fonts',
    label: '字体库',
    accept: '.ttf,.otf,.woff2,.woff',
    extHint: '支持 ttf / otf / woff2 / woff 字体文件（单文件最大 50MB）',
    emptyHint: '当前没有匹配的字体，点击「上传素材」添加常用标题或字幕字体。',
  },
  {
    id: 'broll',
    label: '空镜与转场',
    accept: '.mp4,.mov,.webm,.mkv,video/*',
    extHint: '支持 mp4 / mov / webm / mkv 视频片段（单文件最大 150MB）',
    emptyHint: '还没有通用空镜或转场视频，可以把办公、键盘、城市延时、闪白转场拖进来。',
  },
  {
    id: 'intro_outro',
    label: '片头片尾',
    accept: '.mp4,.mov,.webm,.mkv,.png,.webp,.jpg,.jpeg,video/*,image/*',
    extHint: '支持视频（mp4 / mov / webm）与结尾引导图（png / jpg / webp，单文件最大 150MB）',
    emptyHint: '还没有片头片尾模板，可以上传关注引导尾帧、片头短片或品牌落版图。',
  },
  {
    id: 'presets',
    label: '花字与色卡',
    accept: '',
    extHint: '管理跨视频复用的配色方案与标题花字预设',
    emptyHint: '当前没有匹配的视觉预设，点击右上角「新建预设」创建专属配色方案。',
  },
  {
    id: 'covers',
    label: '封面风格',
    accept: '.png,.webp,.jpg,.jpeg,image/*',
    extHint: '管理短视频标题封面风格模板，支持上传自定义封面底图/参考图（png / jpg / webp）',
    emptyHint: '当前没有匹配的封面风格，可上传自定义封面参考图。',
  },
]

const AI_IMPORT_PRESETS: Record<
  PublicAssetCategory,
  { defaultPrompt: string; chips: Array<[string, string]> }
> = {
  voices: {
    defaultPrompt:
      '请帮我整理公共音色素材：可以从本地视频截取 10-20 秒清晰人声干声并调用 dh_public_assets_import（action=extract_audio, category=voices, mode=full）入库到「音色库」，顺便打上性别、风格与适用题材标签：\n',
    chips: [
      [
        '视频提取干声样本',
        '请用 dh_public_assets_import（action=extract_audio, category=voices, mode=full）从这个视频里截取一段 15 秒左右的清晰人声作为公共音色参考样本：\n视频路径：\n起始秒：0，截取时长：15 秒',
      ],
      [
        '批量导入干声参考',
        '请把下面目录里的干声参考音频通过 dh_public_assets_import（action=import_file, category=voices）批量入库到公共音色库，并按音色特点打上标签：\n文件夹路径：~/Desktop/',
      ],
      [
        '盘点可用公共音色',
        '请先用 dh_public_assets_list（category=voices）查看当前所有公共音色，按口播风格（种草/避坑/专业讲解/情感故事）帮我做一份选用清单。',
      ],
    ],
  },
  emotions: {
    defaultPrompt:
      '请帮我从下面这个视频里截取一段情绪饱满的配音参考片段（3-10 秒），并调用 dh_public_assets_import（action=extract_audio, category=emotions, mode=full）入库到「情感参考」，同时写清楚语气特点与适用场景：\n',
    chips: [
      [
        '视频截取情绪片段',
        '请用 dh_public_assets_import（action=extract_audio, category=emotions, mode=full）从本地视频截取一段情绪参考音频入库：\n视频路径：\n起始秒：0，截取时长：6 秒',
      ],
      [
        '批量导入情感参考音频',
        '请把下面目录里的配音情绪参考音频通过 dh_public_assets_import（action=import_file, category=emotions）批量入库，并打上情绪基调标签：\n文件夹路径：~/Desktop/',
      ],
      [
        '定制行业情绪模板',
        '先用 dh_public_assets_list（category=emotions）查看已有情感参考，再结合我的账号风格设计 3 套配音语气指令与 IndexTTS2 情感权重建议：\n账号/行业：',
      ],
    ],
  },
  music: {
    defaultPrompt:
      '帮我把下面这个视频的背景音乐提取出来，并调用 dh_public_assets_import（action=extract_audio, category=music, mode=instrumental）入库到公共素材库（曲库分类），顺便打上情绪与适用场景标签：\n',
    chips: [
      [
        '视频链接提取 BGM',
        '请先下载这个视频链接，再用 dh_public_assets_import（action=extract_audio, category=music, mode=instrumental）把里面的背景音乐提取并入库到公共素材库，顺便补上情绪标签：\n（请在这里粘贴抖音/小红书/视频号链接）',
      ],
      [
        '本地文件夹批量入库',
        '请把下面这个文件夹里的音频全部通过 dh_public_assets_import（action=import_file, category=music）入库到公共曲库，并按文件名自动打上情绪和用途标签：\n文件夹路径：~/Desktop/',
      ],
      [
        '整理现有曲库标签',
        '请先用 dh_public_assets_list 查看当前公共素材库的曲库，再调用 dh_public_assets_import（action=update_meta）为还没有标签的素材补充中文情绪标签和适用场景备注。',
      ],
    ],
  },
  sfx: {
    defaultPrompt:
      '帮我从下面这个视频里截取音效，并调用 dh_public_assets_import（action=extract_audio, category=sfx, mode=full）入库到公共素材库（音效分类），自动起名并打上用途标签：\n',
    chips: [
      [
        '本地视频截取音效',
        '请用 dh_public_assets_import（action=extract_audio, category=sfx）帮我从本地视频截取一段音效入库：\n视频路径：\n起始秒：0，截取时长：2 秒',
      ],
      [
        '批量导入本地音效',
        '请把下面这个文件夹里的 wav/mp3 音效文件通过 dh_public_assets_import（action=import_file, category=sfx）批量入库，并自动打上转场/提示/弹窗等用途标签：\n文件夹路径：~/Desktop/',
      ],
    ],
  },
  restyle_bg: {
    defaultPrompt:
      '请帮我把下面这些高清竖屏场景图通过 dh_public_assets_import（action=import_file, category=restyle_bg）入库到公共素材库（换装背景），并按行业场景（如办公室、展厅、工厂、播客间、餐厅）打好中文标签：\n',
    chips: [
      {
        label: '批量导入本地场景图',
        prompt:
          '请把我电脑里指定目录的高清背景图通过 dh_public_assets_import（action=import_file, category=restyle_bg）批量入库到公共素材库（换装背景），并自动命名和打场景标签：\n目录路径：',
      },
      {
        label: '补齐背景场景标签',
        prompt:
          '请先用 dh_public_assets_list 查看公共素材库里的换装背景列表，再调用 dh_public_assets_import（action=update_meta）为缺少标签的背景补充适用行业与风格标签。',
      },
    ],
  },
  restyle_outfit: {
    defaultPrompt:
      '请帮我把下面这些服装平铺图通过 dh_public_assets_import（action=import_file, category=restyle_outfit）入库到公共素材库（换装衣服），并按风格（如商务西装、休闲针织、工装、礼服）打好中文标签：\n',
    chips: [
      {
        label: '批量导入本地服装图',
        prompt:
          '请把我电脑里指定目录的服装平铺图通过 dh_public_assets_import（action=import_file, category=restyle_outfit）批量入库到公共素材库（换装衣服），并自动命名和打穿搭风格标签：\n目录路径：',
      },
      {
        label: '补齐服装风格标签',
        prompt:
          '请先用 dh_public_assets_list 查看公共素材库里的换装衣服列表，再调用 dh_public_assets_import（action=update_meta）为缺少标签的服装补充穿搭风格与适用场景标签。',
      },
    ],
  },
  stickers: {
    defaultPrompt:
      '请帮我准备/生成透明背景的短视频标注贴纸（PNG 或 SVG 格式），并调用 dh_public_assets_import（action=import_file, category=stickers）入库到「贴纸与标注」，自动起中文名并打上用途标签：\n需求描述：',
    chips: [
      [
        '生成常用标注贴纸',
        '请帮我生成一组透明背景的 SVG 标注贴纸（如：新品首发角标、步骤数字 1/2/3、对比 VS 图标），并调用 dh_public_assets_import（action=import_file, category=stickers）入库到贴纸库。',
      ],
      [
        '批量导入本地贴纸',
        '请把下面目录里的 PNG/SVG 贴纸文件通过 dh_public_assets_import（action=import_file, category=stickers）批量入库并打上分类标签：\n文件夹路径：~/Desktop/',
      ],
    ],
  },
  fonts: {
    defaultPrompt:
      '请帮我添加免费可商用的中文字体到公共素材库（字体库）：\n1. 字体要求：优先选择免费可商用中文字体（.ttf / .otf / .woff2 格式），例如「得意黑 Smiley Sans」「站酷庆科黄油体」「思源宋体」「庞门正道标题体」等适合短视频大字标题与字幕的字体；\n2. 添加方式：下载或定位到本地字体文件后，调用 dh_public_assets_import（action=import_file, category=fonts, sourcePath=<本地文件路径>, outputName=<中文显示名>）入库到 ~/.dsh/public-assets/fonts/，并补充风格标签；\n3. 应用方式：入库后会自动出现在「公共素材库 → 字体库」预览，以及「快速构建 → 第 3 步 AI 导演审核 → 字幕字体」下拉框中，选中后渲染成片会自动生效。\n本次我想添加的字体风格/名称：',
    chips: [
      [
        '下载热门可商用标题体',
        '请帮我下载一款免费可商用的短视频爆款标题字体（如得意黑 Smiley Sans 或站酷高端黑，.ttf/.otf 格式），调用 dh_public_assets_import（action=import_file, category=fonts）入库到字体库，并告诉我如何在快速构建第 3 步中选用。',
      ],
      [
        '导入电脑本地字体',
        '请把我电脑里指定路径的字体文件（.ttf / .otf / .woff2）通过 dh_public_assets_import（action=import_file, category=fonts）入库到公共素材库，起好中文名称并打上适用风格标签：\n字体路径：',
      ],
      [
        '推荐并批量配齐字体',
        '先用 dh_public_assets_list（category=fonts）查看已有字体，再帮我补充 2 款风格互补的免费可商用中文字体（如一款手写体 + 一款醒目粗标题体）并调用 dh_public_assets_import 入库。',
      ],
    ],
  },
  broll: {
    defaultPrompt:
      '请帮我把下面这个本地视频整理成 9:16 竖屏空镜/转场片段（mp4），并调用 dh_public_assets_import（action=import_file, category=broll）入库到「空镜与转场」，打上画面内容标签：\n视频路径：',
    chips: [
      [
        '导入本地空镜视频',
        '请把下面目录里的竖屏空镜视频通过 dh_public_assets_import（action=import_file, category=broll）批量入库，并按画面主题打上标签：\n文件夹路径：~/Desktop/',
      ],
      [
        '用 FFmpeg 生成转场短片',
        '请用 FFmpeg 生成一段 1.5 秒 720x1280 的极简光效转场短片（mp4），并调用 dh_public_assets_import（action=import_file, category=broll）入库到空镜与转场。',
      ],
    ],
  },
  intro_outro: {
    defaultPrompt:
      '请帮我制作或导入 9:16 竖屏片头/片尾落版素材（mp4 或 png），并调用 dh_public_assets_import（action=import_file, category=intro_outro）入库；入库后可在「快速构建 → 第 3 步 → 片尾落版」中直接选用并在成片末尾自动拼接：\n需求/文件路径：',
    chips: [
      [
        '生成品牌关注尾帧图',
        '请帮我生成一张 720x1280 竖屏结尾引导图（PNG），写上我的品牌名和关注引导语，然后调用 dh_public_assets_import（action=import_file, category=intro_outro）入库，方便在快速构建第 3 步直接选用：\n品牌/账号名：',
      ],
      [
        '导入已有片头片尾',
        '请把下面这个片头/片尾文件通过 dh_public_assets_import（action=import_file, category=intro_outro）入库并打上标签：\n文件路径：',
      ],
    ],
  },
  presets: {
    defaultPrompt:
      '请根据我的行业和账号调性，设计 2 套短视频「花字与色卡」配色方案（包含背景色、辅底色、主字色、强调色与示例标题），并告诉我怎么在「新建预设」中录入，以及在「快速构建 → 第 3 步 → 视觉色卡」里直接应用：\n账号/行业描述：',
    chips: [
      [
        '定制行业专属色卡',
        '请为我的行业设计一套高转化短视频视觉色卡（背景、主字、强调色 hex 值与一句示例标题），我会直接新建到花字与色卡预设里供快速构建调用：\n行业/产品：',
      ],
      [
        '盘点现有视觉风格',
        '请先用 dh_public_assets_list（category=presets）查看当前所有花字与色卡预设，并给出不同视频题材（干货/种草/品牌）的搭配建议。',
      ],
    ],
  },
  covers: {
    defaultPrompt:
      '请帮我把下面这些短视频封面底图/风格参考图通过 dh_public_assets_import（action=import_file, category=covers）入库到公共素材库（封面风格），并按风格（如干货大字、避坑黄字、杂志高级感）打好标签：\n',
    chips: [
      [
        '批量导入封面底图',
        '请把我电脑里指定目录的封面底图/参考图通过 dh_public_assets_import（action=import_file, category=covers）批量入库到封面风格，并自动命名和打标签：\n目录路径：',
      ],
    ],
  },
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function fontFamilyId(itemId: string): string {
  return `dsh-pub-font-${itemId.replace(/[^a-zA-Z0-9_-]/g, '_')}`
}

const VIDEO_EXT_RE = /\.(mp4|mov|webm|mkv|m4v)$/i

function isVideoFile(file: File): boolean {
  return VIDEO_EXT_RE.test(file.name) || (file.type || '').startsWith('video/')
}

function getLocalFilePath(file: File): string {
  try {
    const w = window as any
    const viaWebUtils = w?.electron?.webUtils?.getPathForFile?.(file) || w?.webUtils?.getPathForFile?.(file)
    if (typeof viaWebUtils === 'string' && viaWebUtils.trim()) return viaWebUtils.trim()
  } catch {
    // ignore
  }
  const direct = (file as any)?.path
  return typeof direct === 'string' && direct.trim() ? direct.trim() : ''
}

export interface DigitalHumanPublicAssetsProps {
  onAskAi?: (prompt: string) => void
}

export function DigitalHumanPublicAssets({ onAskAi }: DigitalHumanPublicAssetsProps = {}) {
  const [category, setCategory] = useState<PublicAssetCategory>('voices')
  const [items, setItems] = useState<PublicAssetItem[]>([])
  const [counts, setCounts] = useState<PublicAssetsCounts>({
    voices: 0,
    emotions: 0,
    music: 0,
    sfx: 0,
    restyle_bg: 0,
    restyle_outfit: 0,
    stickers: 0,
    fonts: 0,
    broll: 0,
    intro_outro: 0,
    presets: 0,
    covers: 0,
    all: 0,
  })
  const [dirs, setDirs] = useState<Record<PublicAssetCategory, string>>({
    voices: '',
    emotions: '',
    music: '',
    sfx: '',
    restyle_bg: '',
    restyle_outfit: '',
    stickers: '',
    fonts: '',
    broll: '',
    intro_outro: '',
    presets: '',
    covers: '',
  })
  const [loading, setLoading] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [dragOver, setDragOver] = useState(false)
  const [search, setSearch] = useState('')
  const [sourceFilter, setSourceFilter] = useState<'all' | 'builtin' | 'custom'>('all')
  const [fontSample, setFontSample] = useState('爆款大字标题效果预览')
  const [notice, setNotice] = useState<{ type: 'info' | 'error'; text: string } | null>(null)
  const [playingId, setPlayingId] = useState<string | null>(null)
  const [previewingVoiceId, setPreviewingVoiceId] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editTags, setEditTags] = useState('')
  const [editNote, setEditNote] = useState('')
  const [savingMeta, setSavingMeta] = useState(false)
  const [presetFormOpen, setPresetFormOpen] = useState(false)
  const [presetName, setPresetName] = useState('')
  const [presetBg, setPresetBg] = useState('#ffffff')
  const [presetSurface, setPresetSurface] = useState('#f3f4f6')
  const [presetText, setPresetText] = useState('#111827')
  const [presetAccent, setPresetAccent] = useState('#2563eb')
  const [presetStyle, setPresetStyle] = useState('粗黑大字 + 主题色高亮')
  const [presetHeadline, setPresetHeadline] = useState('一条讲透核心卖点')
  const [presetTags, setPresetTags] = useState('')
  const [presetNote, setPresetNote] = useState('')
  const [savingPreset, setSavingPreset] = useState(false)
  const [voiceFormOpen, setVoiceFormOpen] = useState(false)
  const [voiceName, setVoiceName] = useState('')
  const [voiceIdInput, setVoiceIdInput] = useState('')
  const [voiceSex, setVoiceSex] = useState<'男' | '女' | '通用'>('女')
  const [voiceInstruction, setVoiceInstruction] = useState('自然口播语气，清晰流畅，带一点亲和力，不要播音腔。')
  const [voiceTags, setVoiceTags] = useState('')
  const [voiceNote, setVoiceNote] = useState('')
  const [savingVoice, setSavingVoice] = useState(false)
  const [emotionFormOpen, setEmotionFormOpen] = useState(false)
  const [emotionName, setEmotionName] = useState('')
  const [emotionTone, setEmotionTone] = useState('热情种草')
  const [emotionInstruction, setEmotionInstruction] = useState('')
  const [emotionWeights, setEmotionWeights] = useState<EmotionWeights>({ ...EMPTY_EMO_WEIGHTS })
  const [emotionTags, setEmotionTags] = useState('')
  const [emotionNote, setEmotionNote] = useState('')
  const [savingEmotion, setSavingEmotion] = useState(false)
  const [extractOpen, setExtractOpen] = useState(false)
  const [extractFile, setExtractFile] = useState<File | null>(null)
  const [extractTarget, setExtractTarget] = useState<'music' | 'sfx' | 'voices' | 'emotions'>('music')
  const [extractMode, setExtractMode] = useState<'full' | 'instrumental'>('full')
  const [extractName, setExtractName] = useState('')
  const [extractStart, setExtractStart] = useState('')
  const [extractDur, setExtractDur] = useState('')
  const [extractTags, setExtractTags] = useState('')
  const [extractNote, setExtractNote] = useState('')
  const [extracting, setExtracting] = useState(false)
  const [aiModalOpen, setAiModalOpen] = useState(false)
  const [aiPrompt, setAiPrompt] = useState('')
  const [pageDragOver, setPageDragOver] = useState(false)
  const [extractDragOver, setExtractDragOver] = useState(false)
  const [aiDragOver, setAiDragOver] = useState(false)

  const audioRef = useRef<HTMLAudioElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const extractVideoInputRef = useRef<HTMLInputElement | null>(null)
  const dragDepthRef = useRef(0)

  const currentTab = useMemo(
    () => CATEGORY_TABS.find((t) => t.id === category) || CATEGORY_TABS[0],
    [category],
  )

  const stopAudio = useCallback(() => {
    if (audioRef.current) {
      const cur = audioRef.current
      audioRef.current = null
      cur.onended = null
      cur.onerror = null
      cur.pause()
      cur.removeAttribute('src')
    }
    setPlayingId(null)
  }, [])

  useEffect(() => {
    return () => stopAudio()
  }, [stopAudio])

  useEffect(() => {
    const preventDefault = (e: globalThis.DragEvent) => {
      e.preventDefault()
    }
    window.addEventListener('dragover', preventDefault)
    window.addEventListener('drop', preventDefault)
    return () => {
      window.removeEventListener('dragover', preventDefault)
      window.removeEventListener('drop', preventDefault)
    }
  }, [])

  useEffect(() => {
    if (!editingId && !extractOpen && !aiModalOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setEditingId(null)
        setExtractOpen(false)
        setAiModalOpen(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [aiModalOpen, editingId, extractOpen])

  const loadAssets = useCallback(async (targetCat: PublicAssetCategory) => {
    setLoading(true)
    setItems([])
    try {
      const res = await fetch(`/digital-human-studio/public-assets/list?category=${encodeURIComponent(targetCat)}`)
      const data = await res.json()
      if (!data?.success) {
        setItems([])
        setNotice({ type: 'error', text: data?.error || '加载公共素材失败' })
        return
      }
      setItems(Array.isArray(data.items) ? data.items : [])
      if (data.counts) setCounts(data.counts)
      if (data.dirs) setDirs(data.dirs)
    } catch (err: any) {
      setItems([])
      setNotice({ type: 'error', text: String(err?.message || '网络异常，无法读取公共素材库') })
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    stopAudio()
    setEditingId(null)
    setNotice(null)
    void loadAssets(category)
  }, [category, loadAssets, stopAudio])

  const togglePlay = useCallback(
    (item: PublicAssetItem) => {
      if (playingId === item.id) {
        stopAudio()
        return
      }
      stopAudio()
      setNotice(null)
      const audio = new Audio(item.url)
      audioRef.current = audio
      setPlayingId(item.id)
      audio.onended = () => {
        if (audioRef.current === audio) {
          audioRef.current = null
          setPlayingId(null)
        }
      }
      audio.onerror = () => {
        if (audioRef.current !== audio) return
        audioRef.current = null
        setPlayingId(null)
        setNotice({ type: 'error', text: `无法试听「${item.name}」` })
      }
      void audio.play().catch(() => {
        if (audioRef.current !== audio) return
        audioRef.current = null
        setPlayingId(null)
        setNotice({ type: 'error', text: `无法试听「${item.name}」，请重试` })
      })
    },
    [playingId, stopAudio],
  )

  const uploadFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList || [])
      if (!files.length) return
      setUploading(true)
      setNotice(null)
      let okCount = 0
      const errors: string[] = []
      try {
        for (const file of files) {
          const buf = await file.arrayBuffer()
          const res = await fetch('/digital-human-studio/public-assets/upload', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/octet-stream',
              'x-category': category,
              'x-file-name': encodeURIComponent(file.name),
            },
            body: buf,
          })
          const data = await res.json().catch(() => ({}))
          if (res.ok && data?.success) {
            okCount += 1
            if (Array.isArray(data.items)) setItems(data.items)
            if (data.counts) setCounts(data.counts)
          } else {
            errors.push(`${file.name}：${data?.error || '上传失败'}`)
          }
        }
        if (errors.length && okCount === 0) {
          setNotice({ type: 'error', text: errors.join('；') })
        } else if (errors.length) {
          setNotice({ type: 'error', text: `已添加 ${okCount} 个，部分失败：${errors.join('；')}` })
        } else {
          setNotice({ type: 'info', text: `已成功添加 ${okCount} 个素材到「${currentTab.label}」` })
        }
      } catch (err: any) {
        setNotice({ type: 'error', text: String(err?.message || '上传素材失败') })
      } finally {
        setUploading(false)
        if (fileInputRef.current) fileInputRef.current.value = ''
      }
    },
    [category, currentTab.label],
  )

  const openExtractWithFile = useCallback(
    (file: File | null, targetOverride?: 'music' | 'sfx' | 'voices' | 'emotions') => {
      const target =
        targetOverride ||
        (category === 'sfx' || category === 'voices' || category === 'emotions' ? category : 'music')
      setExtractTarget(target)
      setExtractMode(target === 'music' ? 'instrumental' : 'full')
      setExtractFile(file)
      setExtractName(file ? file.name.replace(/\.[^.]+$/, '') : '')
      setExtractStart('')
      setExtractDur('')
      setExtractTags('')
      setExtractNote('')
      setExtractDragOver(false)
      setExtractOpen(true)
    },
    [category],
  )

  const handleIncomingFiles = useCallback(
    (fileList: FileList | File[]) => {
      const files = Array.from(fileList || [])
      if (!files.length) return
      if (category === 'presets') {
        setNotice({ type: 'info', text: '「花字与色卡」通过表单创建，请先切换到音频/图片/字体/视频分类再拖入文件。' })
        return
      }
      if (category === 'music' || category === 'sfx' || category === 'voices' || category === 'emotions') {
        const videoFiles = files.filter(isVideoFile)
        const otherFiles = files.filter((f) => !isVideoFile(f))
        if (otherFiles.length) {
          void uploadFiles(otherFiles)
        }
        if (videoFiles.length) {
          openExtractWithFile(videoFiles[0], category)
          if (videoFiles.length > 1) {
            setNotice({
              type: 'info',
              text: `检测到 ${videoFiles.length} 个视频，已载入第 1 个「${videoFiles[0].name}」准备提取音频。`,
            })
          }
        }
        return
      }
      void uploadFiles(files)
    },
    [category, openExtractWithFile, uploadFiles],
  )

  const handleDrop = useCallback(
    (e: DragEvent<HTMLDivElement>) => {
      e.preventDefault()
      e.stopPropagation()
      dragDepthRef.current = 0
      setDragOver(false)
      setPageDragOver(false)
      if (e.dataTransfer?.files?.length) {
        handleIncomingFiles(e.dataTransfer.files)
      }
    },
    [handleIncomingFiles],
  )

  const handlePageDragEnter = useCallback(
    (e: DragEvent<HTMLDivElement>) => {
      if (extractOpen || aiModalOpen || editingId || category === 'presets') return
      if (!Array.from(e.dataTransfer?.types || []).includes('Files')) return
      e.preventDefault()
      dragDepthRef.current += 1
      setPageDragOver(true)
    },
    [aiModalOpen, category, editingId, extractOpen],
  )

  const handlePageDragOver = useCallback(
    (e: DragEvent<HTMLDivElement>) => {
      if (extractOpen || aiModalOpen || editingId || category === 'presets') return
      if (!Array.from(e.dataTransfer?.types || []).includes('Files')) return
      e.preventDefault()
      e.dataTransfer.dropEffect = 'copy'
    },
    [aiModalOpen, category, editingId, extractOpen],
  )

  const handlePageDragLeave = useCallback(
    (e: DragEvent<HTMLDivElement>) => {
      if (extractOpen || aiModalOpen || editingId || category === 'presets') return
      e.preventDefault()
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1)
      if (dragDepthRef.current === 0) {
        setPageDragOver(false)
      }
    },
    [aiModalOpen, category, editingId, extractOpen],
  )

  const handleExtractFileDrop = useCallback(
    (e: DragEvent<HTMLDivElement>) => {
      e.preventDefault()
      e.stopPropagation()
      setExtractDragOver(false)
      if (extracting) return
      const dropped = Array.from(e.dataTransfer?.files || [])
      const video = dropped.find(isVideoFile) || dropped[0]
      if (!video) return
      if (!isVideoFile(video)) {
        setNotice({ type: 'error', text: `「${video.name}」不是支持的视频格式（mp4 / mov / webm / mkv）` })
        return
      }
      setExtractFile(video)
      setExtractName(video.name.replace(/\.[^.]+$/, ''))
    },
    [extracting],
  )

  const handleAiFileDrop = useCallback((e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.stopPropagation()
    setAiDragOver(false)
    const dropped = Array.from(e.dataTransfer?.files || [])
    if (!dropped.length) return
    const lines = dropped.map((f) => {
      const p = getLocalFilePath(f)
      return p || f.name
    })
    const hasRealPath = dropped.some((f) => Boolean(getLocalFilePath(f)))
    setAiPrompt((prev) => {
      const base = prev.trimEnd()
      const sep = base ? '\n' : ''
      return `${base}${sep}${lines.join('\n')}`
    })
    if (!hasRealPath) {
      setNotice({
        type: 'info',
        text: '已填入文件名；如 AI 需要本地绝对路径，也可直接把视频拖到页面上用「从视频提取」直接入库。',
      })
    }
  }, [])

  const handleDelete = useCallback(
    async (item: PublicAssetItem) => {
      if (!item.removable) return
      if (playingId === item.id) stopAudio()
      try {
        const res = await fetch('/digital-human-studio/public-assets/delete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ category: item.category, id: item.id }),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok || !data?.success) {
          setNotice({ type: 'error', text: data?.error || '删除失败' })
          return
        }
        if (Array.isArray(data.items)) setItems(data.items)
        if (data.counts) setCounts(data.counts)
        setNotice({ type: 'info', text: `已删除「${item.name}」` })
      } catch (err: any) {
        setNotice({ type: 'error', text: String(err?.message || '删除素材失败') })
      }
    },
    [playingId, stopAudio],
  )

  const startEdit = useCallback((item: PublicAssetItem) => {
    setEditingId(item.id)
    setEditTags(item.tags.join(', '))
    setEditNote(item.note || '')
  }, [])

  const saveEdit = useCallback(
    async (item: PublicAssetItem) => {
      setSavingMeta(true)
      try {
        const tags = editTags
          .split(/[,，、\s]+/)
          .map((t) => t.trim())
          .filter(Boolean)
        const res = await fetch('/digital-human-studio/public-assets/meta', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: item.id, tags, note: editNote.trim() }),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok || !data?.success) {
          setNotice({ type: 'error', text: data?.error || '保存标签失败' })
          return
        }
        setItems((prev) =>
          prev.map((row) =>
            row.id === item.id ? { ...row, tags: data.tags || tags, note: data.note ?? editNote.trim() } : row,
          ),
        )
        setEditingId(null)
      } catch (err: any) {
        setNotice({ type: 'error', text: String(err?.message || '保存失败') })
      } finally {
        setSavingMeta(false)
      }
    },
    [editNote, editTags],
  )

  const handleSavePreset = useCallback(async () => {
    if (!presetName.trim()) {
      setNotice({ type: 'error', text: '请先输入预设名称' })
      return
    }
    setSavingPreset(true)
    setNotice(null)
    try {
      const tags = presetTags
        .split(/[,，、\s]+/)
        .map((t) => t.trim())
        .filter(Boolean)
      const res = await fetch('/digital-human-studio/public-assets/preset/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: presetName.trim(),
          tags,
          note: presetNote.trim(),
          preset: {
            bg: presetBg,
            surface: presetSurface,
            text: presetText,
            accent: presetAccent,
            titleStyle: presetStyle.trim() || '粗黑大字 + 主题色高亮',
            sampleHeadline: presetHeadline.trim() || '短视频爆款标题效果预览',
          },
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data?.success) {
        setNotice({ type: 'error', text: data?.error || '保存预设失败' })
        return
      }
      if (Array.isArray(data.items)) setItems(data.items)
      if (data.counts) setCounts(data.counts)
      setPresetFormOpen(false)
      setPresetName('')
      setPresetTags('')
      setPresetNote('')
      setNotice({ type: 'info', text: '已保存自定义视觉预设' })
    } catch (err: any) {
      setNotice({ type: 'error', text: String(err?.message || '保存预设失败') })
    } finally {
      setSavingPreset(false)
    }
  }, [presetAccent, presetBg, presetHeadline, presetName, presetNote, presetStyle, presetSurface, presetTags, presetText])

  const handleCopyText = useCallback(async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setNotice({ type: 'info', text: `已复制${label}` })
    } catch {
      setNotice({ type: 'error', text: '复制失败，请手动复制' })
    }
  }, [])

  const handlePreviewVoice = useCallback(
    async (item: PublicAssetItem) => {
      if (playingId === item.id) {
        stopAudio()
        return
      }
      if (item.url) {
        togglePlay(item)
        return
      }
      if (previewingVoiceId) return
      stopAudio()
      setNotice(null)
      setPreviewingVoiceId(item.id)
      try {
        const res = await fetch('/digital-human-studio/public-assets/voice/preview', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: item.id }),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok || !data?.success || !data?.url) {
          setNotice({ type: 'error', text: data?.error || `无法生成「${item.name}」的试听音频` })
          return
        }
        const previewUrl = String(data.url)
        setItems((prev) => prev.map((row) => (row.id === item.id ? { ...row, url: previewUrl } : row)))
        togglePlay({ ...item, url: previewUrl })
      } catch (err: any) {
        setNotice({ type: 'error', text: String(err?.message || '试听音色失败') })
      } finally {
        setPreviewingVoiceId(null)
      }
    },
    [playingId, previewingVoiceId, stopAudio, togglePlay],
  )

  const handleSaveVoice = useCallback(async () => {
    if (!voiceName.trim()) {
      setNotice({ type: 'error', text: '请先输入音色名称' })
      return
    }
    if (!voiceIdInput.trim()) {
      setNotice({ type: 'error', text: '请填写云端音色 ID（voiceId）' })
      return
    }
    setSavingVoice(true)
    setNotice(null)
    try {
      const tags = voiceTags
        .split(/[,，、\s]+/)
        .map((t) => t.trim())
        .filter(Boolean)
      const res = await fetch('/digital-human-studio/public-assets/voice/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: voiceName.trim(),
          voiceId: voiceIdInput.trim(),
          sex: voiceSex,
          instruction: voiceInstruction.trim(),
          tags,
          note: voiceNote.trim(),
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data?.success) {
        setNotice({ type: 'error', text: data?.error || '保存音色失败' })
        return
      }
      if (Array.isArray(data.items)) setItems(data.items)
      if (data.counts) setCounts(data.counts)
      setVoiceFormOpen(false)
      setVoiceName('')
      setVoiceIdInput('')
      setVoiceTags('')
      setVoiceNote('')
      setNotice({ type: 'info', text: '已保存自定义公共音色，快速构建与 AI 导演将自动可见' })
    } catch (err: any) {
      setNotice({ type: 'error', text: String(err?.message || '保存音色失败') })
    } finally {
      setSavingVoice(false)
    }
  }, [voiceIdInput, voiceInstruction, voiceName, voiceNote, voiceSex, voiceTags])

  const handleSaveEmotion = useCallback(async () => {
    if (!emotionName.trim()) {
      setNotice({ type: 'error', text: '请先输入情感参考名称' })
      return
    }
    if (!emotionInstruction.trim()) {
      setNotice({ type: 'error', text: '请填写配音语气与情绪指导词' })
      return
    }
    setSavingEmotion(true)
    setNotice(null)
    try {
      const tags = emotionTags
        .split(/[,，、\s]+/)
        .map((t) => t.trim())
        .filter(Boolean)
      const res = await fetch('/digital-human-studio/public-assets/emotion/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: emotionName.trim(),
          tone: emotionTone.trim() || '自定义情绪',
          instruction: emotionInstruction.trim(),
          emoWeights: emotionWeights,
          tags,
          note: emotionNote.trim(),
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data?.success) {
        setNotice({ type: 'error', text: data?.error || '保存情感参考失败' })
        return
      }
      if (Array.isArray(data.items)) setItems(data.items)
      if (data.counts) setCounts(data.counts)
      setEmotionFormOpen(false)
      setEmotionName('')
      setEmotionInstruction('')
      setEmotionWeights({ ...EMPTY_EMO_WEIGHTS })
      setEmotionTags('')
      setEmotionNote('')
      setNotice({ type: 'info', text: '已保存自定义配音情感参考' })
    } catch (err: any) {
      setNotice({ type: 'error', text: String(err?.message || '保存情感参考失败') })
    } finally {
      setSavingEmotion(false)
    }
  }, [emotionInstruction, emotionName, emotionNote, emotionTags, emotionTone, emotionWeights])

  const handleOpenFolder = useCallback(async () => {
    try {
      const res = await fetch('/digital-human-studio/public-assets/open-folder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ category }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data?.success) {
        setNotice({ type: 'error', text: data?.error || '无法打开本地目录' })
      }
    } catch (err: any) {
      setNotice({ type: 'error', text: String(err?.message || '打开目录失败') })
    }
  }, [category])

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase()
    return items.filter((item) => {
      if (sourceFilter !== 'all' && item.source !== sourceFilter) return false
      if (!q) return true
      const extra = `${item.voice?.voiceId || ''} ${item.voice?.instruction || ''} ${item.emotion?.tone || ''} ${item.emotion?.instruction || ''}`
      const hay = `${item.name} ${item.fileName} ${item.note} ${item.tags.join(' ')} ${extra}`.toLowerCase()
      return hay.includes(q)
    })
  }, [items, search, sourceFilter])

  const fontFaceCss = useMemo(() => {
    if (category !== 'fonts') return ''
    return filteredItems
      .filter((item) => Boolean(item.url))
      .map(
        (item) =>
          `@font-face { font-family: "${fontFamilyId(item.id)}"; src: url("${item.url}"); font-display: swap; }`,
      )
      .join('\n')
  }, [category, filteredItems])

  return (
    <div
      className={css.root}
      onDragEnter={handlePageDragEnter}
      onDragOver={handlePageDragOver}
      onDragLeave={handlePageDragLeave}
      onDrop={handleDrop}
    >
      {pageDragOver && (
        <div className={css.pageDropOverlay}>
          <div className={css.pageDropTitle}>松开鼠标，立即添加到「{currentTab.label}」</div>
          <div className={css.pageDropSub}>
            {category === 'music' || category === 'sfx' || category === 'voices' || category === 'emotions'
              ? '拖入音频文件将直接入库；拖入视频文件将自动打开「从视频提取音频」'
              : currentTab.extHint}
          </div>
        </div>
      )}
      {fontFaceCss && <style>{fontFaceCss}</style>}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept={currentTab.accept}
        style={{ display: 'none' }}
        onChange={(e) => {
          if (e.target.files?.length) void uploadFiles(e.target.files)
        }}
      />

      <div className={css.header}>
        <div className={css.titleWrap}>
          <h1 className={css.title}>公共素材库</h1>
          <p className={css.subtitle}>
            跨公司复用的全局资产池：集中管理公共音色、配音情感参考、曲库、音效、贴纸、字体、空镜、片头片尾与花字色卡，快速构建与 AI 导演会自动读取。
          </p>
        </div>
      </div>

      <div className={css.tabs} role="tablist" aria-label="公共素材分类">
        {CATEGORY_TABS.map((tab) => {
          const active = tab.id === category
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={active ? `${css.tab} ${css.tabActive}` : css.tab}
              onClick={() => setCategory(tab.id)}
            >
              <span>{tab.label}</span>
              <span className={css.tabCount}>{counts[tab.id] ?? 0}</span>
            </button>
          )
        })}
      </div>

      <div className={css.toolbar}>
        <div className={css.toolbarLeft}>
          <input
            type="text"
            className={css.searchInput}
            placeholder="搜索名称、标签或用途说明..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <div className={css.filterGroup}>
            {(['all', 'builtin', 'custom'] as const).map((key) => (
              <button
                key={key}
                type="button"
                className={sourceFilter === key ? `${css.filterPill} ${css.filterPillOn}` : css.filterPill}
                onClick={() => setSourceFilter(key)}
              >
                {key === 'all' ? '全部' : key === 'builtin' ? '内置' : '自定义'}
              </button>
            ))}
          </div>
        </div>
        <div className={css.toolbarRight}>
          {dirs[category] && (
            <div className={css.pathHelpWrap}>
              <button
                type="button"
                className={css.pathHelpBtn}
                aria-label="查看并打开本地目录"
                onClick={() => void handleOpenFolder()}
              >
                ?
              </button>
              <div className={css.pathTooltip}>
                本地目录（点击打开 Finder）
                <span className={css.pathTooltipCode}>{dirs[category]}</span>
              </div>
            </div>
          )}
          {(category === 'music' || category === 'sfx' || category === 'voices' || category === 'emotions') && (
            <button
              type="button"
              className={css.btnGhost}
              onClick={() => openExtractWithFile(null)}
            >
              从视频提取
            </button>
          )}
          {onAskAi && (
            <button
              type="button"
              className={category === 'fonts' ? css.btnPrimary : css.btnGhost}
              onClick={() => {
                setAiPrompt(AI_IMPORT_PRESETS[category].defaultPrompt)
                setAiModalOpen(true)
              }}
            >
              AI 入库
            </button>
          )}
          {category === 'voices' && (
            <button
              type="button"
              className={css.btnGhost}
              onClick={() => setVoiceFormOpen((v) => !v)}
            >
              {voiceFormOpen ? '收起表单' : '新增音色'}
            </button>
          )}
          {category === 'emotions' && (
            <button
              type="button"
              className={css.btnGhost}
              onClick={() => setEmotionFormOpen((v) => !v)}
            >
              {emotionFormOpen ? '收起表单' : '新建情感'}
            </button>
          )}
          {category === 'presets' ? (
            <button
              type="button"
              className={css.btnPrimary}
              onClick={() => setPresetFormOpen((v) => !v)}
            >
              {presetFormOpen ? '收起表单' : '新建预设'}
            </button>
          ) : category !== 'fonts' ? (
            <button
              type="button"
              className={css.btnPrimary}
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
            >
              {uploading ? '上传中...' : category === 'voices' ? '上传干声' : category === 'emotions' ? '上传参考音' : '上传素材'}
            </button>
          ) : null}
        </div>
      </div>

      {category !== 'presets' && category !== 'fonts' && (
        <div
          className={dragOver ? `${css.dropzone} ${css.dropzoneOver}` : css.dropzone}
          onDragOver={(e) => {
            e.preventDefault()
            e.dataTransfer.dropEffect = 'copy'
            setDragOver(true)
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handleDrop}
        >
          <div>
            <div className={css.dropzoneText}>
              拖拽文件到页面任意位置，批量添加到「{currentTab.label}」
              {category === 'music' || category === 'sfx'
                ? '（拖入视频会自动提取音频）'
                : category === 'voices' || category === 'emotions'
                  ? '（拖入视频会自动提取人声参考）'
                  : ''}
            </div>
            <div className={css.dropzoneSub}>{currentTab.extHint}</div>
          </div>
          <button
            type="button"
            className={css.btnSmall}
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
          >
            选择文件
          </button>
        </div>
      )}

      {category === 'voices' && voiceFormOpen && (
        <div className={css.presetForm}>
          <div className={css.presetFormTitle}>新增云端公共音色（录入后快速构建与 AI 导演会自动读取）</div>
          <div className={css.editRow}>
            <input
              type="text"
              className={css.editInput}
              placeholder="音色名称（如：种草学姐 / 品牌男播）"
              value={voiceName}
              onChange={(e) => setVoiceName(e.target.value)}
            />
            <input
              type="text"
              className={css.editInput}
              placeholder="云端音色 ID（voiceId，如 44 / 60 或克隆音色 ID）"
              value={voiceIdInput}
              onChange={(e) => setVoiceIdInput(e.target.value)}
            />
            <div className={css.filterGroup}>
              {(['女', '男', '通用'] as const).map((sexOpt) => (
                <button
                  key={sexOpt}
                  type="button"
                  className={voiceSex === sexOpt ? `${css.filterPill} ${css.filterPillOn}` : css.filterPill}
                  onClick={() => setVoiceSex(sexOpt)}
                >
                  {sexOpt === '通用' ? '通用' : `${sexOpt}声`}
                </button>
              ))}
            </div>
          </div>
          <div className={css.editRow}>
            <input
              type="text"
              className={css.editInput}
              placeholder="默认语气指导词（如：自然亲切，语速适中，像朋友聊天）"
              value={voiceInstruction}
              onChange={(e) => setVoiceInstruction(e.target.value)}
            />
          </div>
          <div className={css.editRow}>
            <input
              type="text"
              className={css.editInput}
              placeholder="标签（逗号分隔，如：女声、种草、探店）"
              value={voiceTags}
              onChange={(e) => setVoiceTags(e.target.value)}
            />
            <input
              type="text"
              className={css.editInput}
              placeholder="适用场景备注（选填）"
              value={voiceNote}
              onChange={(e) => setVoiceNote(e.target.value)}
            />
            <button
              type="button"
              className={`${css.btnSmall} ${css.btnSmallActive}`}
              disabled={savingVoice}
              onClick={() => void handleSaveVoice()}
            >
              {savingVoice ? '保存中...' : '保存音色'}
            </button>
            <button type="button" className={css.btnSmall} onClick={() => setVoiceFormOpen(false)}>
              取消
            </button>
          </div>
        </div>
      )}

      {category === 'emotions' && emotionFormOpen && (
        <div className={css.presetForm}>
          <div className={css.presetFormTitle}>新建配音情感参考（支持自然语言语气指导 + IndexTTS2 情感权重）</div>
          <div className={css.editRow}>
            <input
              type="text"
              className={css.editInput}
              placeholder="情感名称（如：激动安利 / 深夜共情）"
              value={emotionName}
              onChange={(e) => setEmotionName(e.target.value)}
            />
            <input
              type="text"
              className={css.editInput}
              placeholder="情绪基调（如：热情安利 / 冷静拆解 / 惊喜反转）"
              value={emotionTone}
              onChange={(e) => setEmotionTone(e.target.value)}
            />
          </div>
          <div className={css.editRow}>
            <input
              type="text"
              className={css.editInput}
              placeholder="配音语气指导词（必填，如：语速略快、音调上扬，像挖到宝一样迫不及待分享，关键卖点加重）"
              value={emotionInstruction}
              onChange={(e) => setEmotionInstruction(e.target.value)}
            />
          </div>
          <div className={css.emoSliderGrid}>
            {EMO_WEIGHT_LABELS.map(({ key, label }) => (
              <label key={key} className={css.emoSliderItem}>
                <span className={css.emoSliderHead}>
                  <span>{label}</span>
                  <span>{emotionWeights[key].toFixed(2)}</span>
                </span>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  className={css.emoSlider}
                  value={emotionWeights[key]}
                  onChange={(e) =>
                    setEmotionWeights((prev) => ({ ...prev, [key]: Number(e.target.value) }))
                  }
                />
              </label>
            ))}
          </div>
          <div className={css.editRow}>
            <input
              type="text"
              className={css.editInput}
              placeholder="标签（逗号分隔，如：带货、种草、快节奏）"
              value={emotionTags}
              onChange={(e) => setEmotionTags(e.target.value)}
            />
            <input
              type="text"
              className={css.editInput}
              placeholder="适用场景备注（选填）"
              value={emotionNote}
              onChange={(e) => setEmotionNote(e.target.value)}
            />
            <button
              type="button"
              className={`${css.btnSmall} ${css.btnSmallActive}`}
              disabled={savingEmotion}
              onClick={() => void handleSaveEmotion()}
            >
              {savingEmotion ? '保存中...' : '保存情感'}
            </button>
            <button type="button" className={css.btnSmall} onClick={() => setEmotionFormOpen(false)}>
              取消
            </button>
          </div>
        </div>
      )}

      {category === 'presets' && presetFormOpen && (
        <div className={css.presetForm}>
          <div className={css.presetFormTitle}>新建花字与色卡预设</div>
          <div
            className={css.presetStage}
            style={{ background: presetBg, color: presetText, borderRadius: 8, border: '1px solid #e5e7eb' }}
          >
            <span className={css.presetBadge} style={{ background: presetAccent, color: '#ffffff' }}>
              {presetStyle || '标题样式'}
            </span>
            <div className={css.presetHeadline}>{presetHeadline || '短视频爆款标题效果预览'}</div>
          </div>
          <div className={css.editRow}>
            <input
              type="text"
              className={css.editInput}
              placeholder="预设名称（如：大象商城蓝白）"
              value={presetName}
              onChange={(e) => setPresetName(e.target.value)}
            />
            <input
              type="text"
              className={css.editInput}
              placeholder="花字风格描述（如：粗黑大字 + 蓝底高亮）"
              value={presetStyle}
              onChange={(e) => setPresetStyle(e.target.value)}
            />
            <input
              type="text"
              className={css.editInput}
              placeholder="预览示例标题"
              value={presetHeadline}
              onChange={(e) => setPresetHeadline(e.target.value)}
            />
          </div>
          <div className={css.colorRow}>
            <label className={css.colorField}>
              <input type="color" className={css.colorPicker} value={presetBg} onChange={(e) => setPresetBg(e.target.value)} />
              背景 {presetBg}
            </label>
            <label className={css.colorField}>
              <input type="color" className={css.colorPicker} value={presetSurface} onChange={(e) => setPresetSurface(e.target.value)} />
              辅底 {presetSurface}
            </label>
            <label className={css.colorField}>
              <input type="color" className={css.colorPicker} value={presetText} onChange={(e) => setPresetText(e.target.value)} />
              主字 {presetText}
            </label>
            <label className={css.colorField}>
              <input type="color" className={css.colorPicker} value={presetAccent} onChange={(e) => setPresetAccent(e.target.value)} />
              强调 {presetAccent}
            </label>
          </div>
          <div className={css.editRow}>
            <input
              type="text"
              className={css.editInput}
              placeholder="标签（逗号分隔，如：电商、干货）"
              value={presetTags}
              onChange={(e) => setPresetTags(e.target.value)}
            />
            <input
              type="text"
              className={css.editInput}
              placeholder="适用场景备注"
              value={presetNote}
              onChange={(e) => setPresetNote(e.target.value)}
            />
            <button
              type="button"
              className={`${css.btnSmall} ${css.btnSmallActive}`}
              disabled={savingPreset}
              onClick={() => void handleSavePreset()}
            >
              {savingPreset ? '保存中...' : '保存预设'}
            </button>
            <button type="button" className={css.btnSmall} onClick={() => setPresetFormOpen(false)}>
              取消
            </button>
          </div>
        </div>
      )}

      {category === 'fonts' && (
        <div className={css.fontPreviewBar}>
          <span className={css.fontPreviewLabel}>实时预览文案</span>
          <input
            type="text"
            className={css.fontPreviewInput}
            value={fontSample}
            onChange={(e) => setFontSample(e.target.value)}
            placeholder="输入任意中英文查看字体效果..."
          />
        </div>
      )}

      {notice && (
        <div className={notice.type === 'error' ? `${css.notice} ${css.noticeError}` : css.notice}>
          {notice.text}
        </div>
      )}

      {loading ? (
        <div className={css.empty}>正在加载素材列表...</div>
      ) : filteredItems.length === 0 ? (
        <div className={css.empty}>{currentTab.emptyHint}</div>
      ) : category === 'voices' ? (
        <div className={css.voiceGrid}>
          {filteredItems.map((item) => {
            const isPlaying = playingId === item.id
            const isPreviewing = previewingVoiceId === item.id
            const isSample = item.voice?.kind === 'sample'
            return (
              <div
                key={item.id}
                className={isPlaying ? `${css.audioCard} ${css.audioCardPlaying}` : css.audioCard}
              >
                <div className={css.audioCardHead}>
                  <div className={css.audioTitleWrap}>
                    <span className={css.audioName} title={item.name}>
                      {item.name}
                    </span>
                    <div className={css.audioMetaRow}>
                      <span className={item.source === 'builtin' ? css.badgeBuiltin : css.badgeCustom}>
                        {item.source === 'builtin' ? '内置' : '自定义'}
                      </span>
                      <span className={css.metaText}>
                        {isSample
                          ? `干声样本 · ${item.ext.replace('.', '').toUpperCase()} · ${formatBytes(item.sizeBytes)}`
                          : `${item.voice?.sex && item.voice.sex !== '通用' ? `${item.voice.sex}声 · ` : ''}ID ${item.voice?.voiceId || '-'}`}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className={isPlaying ? `${css.btnSmall} ${css.btnSmallActive}` : css.btnSmall}
                    disabled={isPreviewing}
                    onClick={() => void handlePreviewVoice(item)}
                  >
                    {isPreviewing ? '合成中...' : isPlaying ? '停止' : '试听'}
                  </button>
                </div>

                <div className={css.audioCardNote} title={item.voice?.instruction || item.note || ''}>
                  {item.voice?.instruction || item.note || '暂无语气说明'}
                </div>

                <div className={css.audioCardFoot}>
                  <div className={css.tagsWrap}>
                    {item.tags.slice(0, 3).map((tag) => (
                      <span key={tag} className={css.tag}>
                        {tag}
                      </span>
                    ))}
                  </div>
                  <div className={css.rowActions}>
                    {!isSample && item.voice?.voiceId && (
                      <button
                        type="button"
                        className={css.btnSmall}
                        onClick={() => void handleCopyText(item.voice!.voiceId, `音色 ID「${item.voice!.voiceId}」`)}
                      >
                        复制ID
                      </button>
                    )}
                    <button
                      type="button"
                      className={css.btnSmall}
                      onClick={() => (editingId === item.id ? setEditingId(null) : startEdit(item))}
                    >
                      标签
                    </button>
                    {item.removable && (
                      <button type="button" className={css.btnDanger} onClick={() => void handleDelete(item)}>
                        删除
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      ) : category === 'emotions' ? (
        <div className={css.voiceGrid}>
          {filteredItems.map((item) => {
            const isPlaying = playingId === item.id
            const isSample = item.emotion?.kind === 'sample'
            const weights = item.emotion?.emoWeights
            const activeWeights = weights
              ? EMO_WEIGHT_LABELS.filter(({ key }) => (weights[key] || 0) > 0)
                  .sort((a, b) => (weights[b.key] || 0) - (weights[a.key] || 0))
                  .slice(0, 4)
              : []
            const instructionText = item.emotion?.instruction || item.note || ''
            return (
              <div
                key={item.id}
                className={isPlaying ? `${css.audioCard} ${css.audioCardPlaying}` : css.audioCard}
              >
                <div className={css.audioCardHead}>
                  <div className={css.audioTitleWrap}>
                    <span className={css.audioName} title={item.name}>
                      {item.name}
                    </span>
                    <div className={css.audioMetaRow}>
                      <span className={item.source === 'builtin' ? css.badgeBuiltin : css.badgeCustom}>
                        {item.source === 'builtin' ? '内置' : '自定义'}
                      </span>
                      <span className={css.metaText}>
                        {isSample
                          ? `情感音频 · ${item.ext.replace('.', '').toUpperCase()} · ${formatBytes(item.sizeBytes)}`
                          : item.emotion?.tone || '配音情感模板'}
                      </span>
                    </div>
                  </div>
                  {isSample && item.url ? (
                    <button
                      type="button"
                      className={isPlaying ? `${css.btnSmall} ${css.btnSmallActive}` : css.btnSmall}
                      onClick={() => togglePlay(item)}
                    >
                      {isPlaying ? '停止' : '试听'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className={css.btnSmall}
                      onClick={() => void handleCopyText(instructionText, `「${item.name}」的语气指导词`)}
                    >
                      复制指令
                    </button>
                  )}
                </div>

                <div className={css.audioCardNote} title={instructionText}>
                  {instructionText || '暂无配音语气说明'}
                </div>

                {activeWeights.length > 0 && weights && (
                  <div className={css.emoWeightRow}>
                    {activeWeights.map(({ key, label }) => (
                      <span key={key} className={css.emoWeightChip}>
                        {label} {weights[key].toFixed(2)}
                      </span>
                    ))}
                  </div>
                )}

                <div className={css.audioCardFoot}>
                  <div className={css.tagsWrap}>
                    {item.tags.slice(0, 3).map((tag) => (
                      <span key={tag} className={css.tag}>
                        {tag}
                      </span>
                    ))}
                  </div>
                  <div className={css.rowActions}>
                    <button
                      type="button"
                      className={css.btnSmall}
                      onClick={() => (editingId === item.id ? setEditingId(null) : startEdit(item))}
                    >
                      标签
                    </button>
                    {item.removable && (
                      <button type="button" className={css.btnDanger} onClick={() => void handleDelete(item)}>
                        删除
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      ) : category === 'broll' || category === 'intro_outro' ? (
        <div className={css.videoGrid}>
          {filteredItems.map((item) => (
            <div key={item.id} className={css.videoCard}>
              <div className={css.videoStage}>
                {item.mediaType === 'image' ? (
                  <img src={item.url} alt={item.name} loading="lazy" />
                ) : (
                  <video src={item.url} controls preload="metadata" playsInline />
                )}
              </div>
              <div className={css.cardBody}>
                <div className={css.cardHeaderRow}>
                  <div className={css.cardHeadMeta}>
                    <div className={css.rowTitleLine}>
                      <span className={css.itemName}>{item.name}</span>
                      <span className={item.source === 'builtin' ? css.badgeBuiltin : css.badgeCustom}>
                        {item.source === 'builtin' ? '内置' : '自定义'}
                      </span>
                    </div>
                    <div className={css.metaText}>
                      {item.ext.replace('.', '').toUpperCase()} · {formatBytes(item.sizeBytes)}
                    </div>
                  </div>
                  <div className={css.cardTopActions}>
                    <button
                      type="button"
                      className={css.btnSmall}
                      onClick={() => (editingId === item.id ? setEditingId(null) : startEdit(item))}
                    >
                      标签
                    </button>
                    {item.removable && (
                      <button type="button" className={css.btnDanger} onClick={() => void handleDelete(item)}>
                        删除
                      </button>
                    )}
                  </div>
                </div>
                {item.note && <div className={css.metaText}>{item.note}</div>}
                {item.tags.length > 0 && (
                  <div className={css.tagsWrap}>
                    {item.tags.map((tag) => (
                      <span key={tag} className={css.tag}>
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : category === 'presets' ? (
        <div className={css.presetGrid}>
          {filteredItems.map((item) => {
            const p = item.preset || {
              bg: '#ffffff',
              surface: '#f3f4f6',
              text: '#111827',
              accent: '#2563eb',
              titleStyle: '默认样式',
            }
            const headline = (p.sampleHeadline || item.name).trim()
            const splitAt = Math.max(2, Math.floor(headline.length * 0.55))
            const headLead = headline.slice(0, splitAt)
            const headAccent = headline.slice(splitAt)
            return (
              <div key={item.id} className={css.presetCard} title={item.note || item.name}>
                <div className={css.presetStage} style={{ background: p.bg, color: p.text }}>
                  <div className={css.presetHeadline}>
                    <span>{headLead}</span>
                    <span style={{ color: p.accent }}>{headAccent}</span>
                  </div>
                </div>
                <div className={css.minimalFoot}>
                  <span className={css.minimalName} title={item.name}>
                    {item.name}
                  </span>
                  <div className={css.minimalRight}>
                    <span className={css.colorDots}>
                      <span className={css.colorDot} style={{ background: p.bg }} />
                      <span className={css.colorDot} style={{ background: p.text }} />
                      <span className={css.colorDot} style={{ background: p.accent }} />
                    </span>
                    {item.removable && (
                      <button type="button" className={css.btnDanger} onClick={() => void handleDelete(item)}>
                        删除
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      ) : category === 'restyle_bg' || category === 'restyle_outfit' ? (
        <div className={css.restyleGrid}>
          {filteredItems.map((item) => {
            const isOutfit = category === 'restyle_outfit'
            return (
              <div key={item.id} className={css.restyleCard}>
                <div className={isOutfit ? css.restyleThumbOutfit : css.restyleThumbBg}>
                  <img
                    src={item.url}
                    alt={item.name}
                    loading="lazy"
                    className={isOutfit ? css.restyleThumbImgContain : css.restyleThumbImg}
                  />
                  <span className={css.restyleThumbPill}>{item.name}</span>
                </div>
                <div className={css.cardBody}>
                  <div className={css.cardHeaderRow}>
                    <div className={css.cardHeadMeta}>
                      <div className={css.rowTitleLine}>
                        <span className={css.itemName}>{item.name}</span>
                        <span className={item.source === 'builtin' ? css.badgeBuiltin : css.badgeCustom}>
                          {item.source === 'builtin' ? '云端' : '自定义'}
                        </span>
                      </div>
                      <div className={css.metaText}>
                        {item.source === 'builtin'
                          ? '云端公共造型库'
                          : `${item.ext.replace('.', '').toUpperCase()} · ${formatBytes(item.sizeBytes)}`}
                      </div>
                    </div>
                    <div className={css.cardTopActions}>
                      <button
                        type="button"
                        className={css.btnSmall}
                        onClick={() => (editingId === item.id ? setEditingId(null) : startEdit(item))}
                      >
                        标签
                      </button>
                      {item.removable && (
                        <button type="button" className={css.btnDanger} onClick={() => void handleDelete(item)}>
                          删除
                        </button>
                      )}
                    </div>
                  </div>
                  {item.note && <div className={css.metaText}>{item.note}</div>}
                  {item.tags.length > 0 && (
                    <div className={css.tagsWrap}>
                      {item.tags.map((tag) => (
                        <span key={tag} className={css.tag}>
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      ) : category === 'covers' ? (
        <div className={css.stickerGrid}>
          {filteredItems.map((item) => {
            const cv = item.cover
            const bgGrad = cv?.bgGradient ? `linear-gradient(160deg, ${cv.bgGradient[0]}, ${cv.bgGradient[1]})` : 'linear-gradient(160deg, #334155, #0f172a)'
            return (
              <div key={item.id} className={css.stickerCard}>
                <div
                  className={css.stickerThumb}
                  style={{
                    aspectRatio: '3 / 4',
                    height: 'auto',
                    position: 'relative',
                    overflow: 'hidden',
                    background: bgGrad,
                    padding: 12,
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                  }}
                >
                  {item.url ? (
                    <img src={item.url} alt={item.name} loading="lazy" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
                  ) : null}
                  <span
                    style={{
                      position: 'relative',
                      zIndex: 1,
                      padding: '3px 8px',
                      borderRadius: 6,
                      fontSize: 11,
                      fontWeight: 700,
                      background: cv?.badgeBg || '#FACC15',
                      color: cv?.badgeColor || '#18181B',
                    }}
                  >
                    {cv?.badge || '封面风格'}
                  </span>
                  <div style={{ position: 'relative', zIndex: 1, width: '100%' }}>
                    <div
                      style={{
                        fontSize: 16,
                        fontWeight: 800,
                        lineHeight: 1.25,
                        color: cv?.titleColor || '#FFFFFF',
                        textShadow: `0 2px 8px ${cv?.strokeColor || '#000000'}`,
                      }}
                    >
                      爆款口播封面标题
                    </div>
                    <div
                      style={{
                        marginTop: 4,
                        fontSize: 11,
                        fontWeight: 600,
                        color: cv?.subtitleColor || '#FDE68A',
                      }}
                    >
                      {item.name}
                    </div>
                  </div>
                </div>
                <div className={css.cardBody}>
                  <div className={css.cardHeaderRow}>
                    <div className={css.cardHeadMeta}>
                      <div className={css.rowTitleLine}>
                        <span className={css.itemName}>{item.name}</span>
                        <span className={item.source === 'builtin' ? css.badgeBuiltin : css.badgeCustom}>
                          {item.source === 'builtin' ? '内置' : '自定义'}
                        </span>
                      </div>
                      {item.note && <div className={css.metaText}>{item.note}</div>}
                    </div>
                    <div className={css.cardTopActions}>
                      <button
                        type="button"
                        className={css.btnSmall}
                        onClick={() => (editingId === item.id ? setEditingId(null) : startEdit(item))}
                      >
                        标签
                      </button>
                      {item.removable && (
                        <button type="button" className={css.btnDanger} onClick={() => void handleDelete(item)}>
                          删除
                        </button>
                      )}
                    </div>
                  </div>
                  {item.tags.length > 0 && (
                    <div className={css.tagsWrap}>
                      {item.tags.map((tag) => (
                        <span key={tag} className={css.tag}>
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      ) : category === 'stickers' ? (
        <div className={css.stickerGrid}>
          {filteredItems.map((item) => (
            <div key={item.id} className={css.stickerCard}>
              <div className={css.stickerThumb}>
                <img src={item.url} alt={item.name} loading="lazy" />
              </div>
              <div className={css.cardBody}>
                <div className={css.cardHeaderRow}>
                  <div className={css.cardHeadMeta}>
                    <div className={css.rowTitleLine}>
                      <span className={css.itemName}>{item.name}</span>
                      <span className={item.source === 'builtin' ? css.badgeBuiltin : css.badgeCustom}>
                        {item.source === 'builtin' ? '内置' : '自定义'}
                      </span>
                    </div>
                    <div className={css.metaText}>
                      {item.ext.replace('.', '').toUpperCase()} · {formatBytes(item.sizeBytes)}
                    </div>
                  </div>
                  <div className={css.cardTopActions}>
                    <button
                      type="button"
                      className={css.btnSmall}
                      onClick={() => (editingId === item.id ? setEditingId(null) : startEdit(item))}
                    >
                      标签
                    </button>
                    {item.removable && (
                      <button type="button" className={css.btnDanger} onClick={() => void handleDelete(item)}>
                        删除
                      </button>
                    )}
                  </div>
                </div>
                {item.note && <div className={css.metaText}>{item.note}</div>}
                {item.tags.length > 0 && (
                  <div className={css.tagsWrap}>
                    {item.tags.map((tag) => (
                      <span key={tag} className={css.tag}>
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : category === 'fonts' ? (
        <div className={css.fontGrid}>
          {filteredItems.map((item) => (
            <div key={item.id} className={css.fontCard} title={item.note || item.fileName}>
              <div
                className={css.fontSpecimen}
                style={{
                  fontFamily: item.fontFamily || `"${fontFamilyId(item.id)}", sans-serif`,
                  fontWeight: item.fontWeight,
                  fontStyle: item.fontStyle,
                  letterSpacing: item.letterSpacing,
                }}
              >
                {fontSample || '爆款大字标题效果预览'}
              </div>
              <div className={css.minimalFoot}>
                <span className={css.minimalName} title={item.name}>
                  {item.name}
                </span>
                {item.removable && (
                  <button type="button" className={css.btnDanger} onClick={() => void handleDelete(item)}>
                    删除
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className={css.audioGrid}>
          {filteredItems.map((item) => {
            const isPlaying = playingId === item.id
            return (
              <div
                key={item.id}
                className={isPlaying ? `${css.audioCard} ${css.audioCardPlaying}` : css.audioCard}
              >
                <div className={css.audioCardHead}>
                  <div className={css.audioTitleWrap}>
                    <span className={css.audioName} title={item.name}>
                      {item.name}
                    </span>
                    <div className={css.audioMetaRow}>
                      <span className={item.source === 'builtin' ? css.badgeBuiltin : css.badgeCustom}>
                        {item.source === 'builtin' ? '内置' : '自定义'}
                      </span>
                      <span className={css.metaText}>
                        {item.ext.replace('.', '').toUpperCase()} · {formatBytes(item.sizeBytes)}
                        {typeof item.durationSec === 'number' && item.durationSec > 0
                          ? ` · ${item.durationSec.toFixed(1)}s`
                          : ''}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className={isPlaying ? `${css.btnSmall} ${css.btnSmallActive}` : css.btnSmall}
                    onClick={() => togglePlay(item)}
                  >
                    {isPlaying ? '停止' : '试听'}
                  </button>
                </div>

                <div className={css.audioCardNote} title={item.note || ''}>
                  {item.note || '暂无用途说明'}
                </div>

                <div className={css.audioCardFoot}>
                  <div className={css.tagsWrap}>
                    {item.tags.slice(0, 2).map((tag) => (
                      <span key={tag} className={css.tag}>
                        {tag}
                      </span>
                    ))}
                  </div>
                  <div className={css.rowActions}>
                    <button
                      type="button"
                      className={css.btnSmall}
                      onClick={() => (editingId === item.id ? setEditingId(null) : startEdit(item))}
                    >
                      标签
                    </button>
                    {item.removable && (
                      <button type="button" className={css.btnDanger} onClick={() => void handleDelete(item)}>
                        删除
                      </button>
                    )}
                  </div>
                </div>

              </div>
            )
          })}
        </div>
      )}

      {(() => {
        const editingItem = editingId ? items.find((i) => i.id === editingId) : null
        if (!editingItem) return null
        return (
          <div className={css.modalBackdrop} onClick={() => setEditingId(null)}>
            <div className={css.modalCard} onClick={(e) => e.stopPropagation()}>
              <div className={css.modalHead}>
                <span className={css.modalTitle}>编辑标签 · {editingItem.name}</span>
                <button type="button" className={css.btnSmall} onClick={() => setEditingId(null)}>
                  关闭
                </button>
              </div>
              <div className={css.modalField}>
                <label className={css.modalLabel}>标签（用逗号或空格分隔）</label>
                <input
                  type="text"
                  className={css.editInput}
                  placeholder="例如：轻快、干货、转场"
                  value={editTags}
                  onChange={(e) => setEditTags(e.target.value)}
                />
              </div>
              <div className={css.modalField}>
                <label className={css.modalLabel}>用途与情绪备注</label>
                <input
                  type="text"
                  className={css.editInput}
                  placeholder="例如：适合口播铺底或转场切屏"
                  value={editNote}
                  onChange={(e) => setEditNote(e.target.value)}
                />
              </div>
              <div className={css.modalFoot}>
                <button type="button" className={css.btnGhost} onClick={() => setEditingId(null)}>
                  取消
                </button>
                <button
                  type="button"
                  className={css.btnPrimary}
                  disabled={savingMeta}
                  onClick={() => void saveEdit(editingItem)}
                >
                  {savingMeta ? '保存中...' : '保存'}
                </button>
              </div>
            </div>
          </div>
        )
      })()}

      {extractOpen && (
        <div className={css.modalBackdrop} onClick={() => !extracting && setExtractOpen(false)}>
          <div
            className={css.modalCard}
            onClick={(e) => e.stopPropagation()}
            onDragOver={(e) => {
              e.preventDefault()
              e.dataTransfer.dropEffect = 'copy'
              setExtractDragOver(true)
            }}
            onDragLeave={(e) => {
              if (e.currentTarget === e.target) setExtractDragOver(false)
            }}
            onDrop={handleExtractFileDrop}
          >
            <input
              ref={extractVideoInputRef}
              type="file"
              accept=".mp4,.mov,.webm,.mkv,.m4v,video/*"
              style={{ display: 'none' }}
              onChange={(e) => {
                const f = e.target.files?.[0] || null
                setExtractFile(f)
                if (f && !extractName) {
                  setExtractName(f.name.replace(/\.[^.]+$/, ''))
                }
              }}
            />
            <div className={css.modalHead}>
              <span className={css.modalTitle}>从视频提取音频入库</span>
              <button type="button" className={css.btnSmall} disabled={extracting} onClick={() => setExtractOpen(false)}>
                关闭
              </button>
            </div>

            <div className={css.modalField}>
              <label className={css.modalLabel}>源视频（支持直接拖入 mp4 / mov / webm / mkv，最大 150MB）</label>
              <div
                className={extractDragOver ? `${css.modalDropzone} ${css.modalDropzoneOver}` : css.modalDropzone}
                onClick={() => !extracting && extractVideoInputRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault()
                  e.dataTransfer.dropEffect = 'copy'
                  setExtractDragOver(true)
                }}
                onDragLeave={() => setExtractDragOver(false)}
                onDrop={handleExtractFileDrop}
              >
                <div className={css.modalDropInfo}>
                  <span className={css.modalDropTitle}>
                    {extractFile ? extractFile.name : '拖拽视频文件到这里，或点击选择'}
                  </span>
                  <span className={css.modalDropSub}>
                    {extractFile ? `${formatBytes(extractFile.size)} · 可再次拖入替换` : '支持 mp4 / mov / webm / mkv'}
                  </span>
                </div>
                <button
                  type="button"
                  className={css.btnSmall}
                  disabled={extracting}
                  onClick={(e) => {
                    e.stopPropagation()
                    extractVideoInputRef.current?.click()
                  }}
                >
                  {extractFile ? '更换' : '选择文件'}
                </button>
              </div>
            </div>

            <div className={css.modalField}>
              <label className={css.modalLabel}>入库分类</label>
              <div className={css.filterGroup}>
                {([
                  ['music', '曲库 (BGM)'],
                  ['sfx', '音效 (SFX)'],
                  ['voices', '音色库'],
                  ['emotions', '情感参考'],
                ] as const).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className={extractTarget === key ? `${css.filterPill} ${css.filterPillOn}` : css.filterPill}
                    onClick={() => {
                      setExtractTarget(key)
                      if (key === 'voices' || key === 'emotions') setExtractMode('full')
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            {extractTarget === 'music' || extractTarget === 'sfx' ? (
              <>
                <div className={css.modalField}>
                  <label className={css.modalLabel}>提取模式</label>
                  <div className={css.filterGroup}>
                    <button
                      type="button"
                      className={extractMode === 'full' ? `${css.filterPill} ${css.filterPillOn}` : css.filterPill}
                      onClick={() => setExtractMode('full')}
                    >
                      完整原声
                    </button>
                    <button
                      type="button"
                      className={extractMode === 'instrumental' ? `${css.filterPill} ${css.filterPillOn}` : css.filterPill}
                      onClick={() => setExtractMode('instrumental')}
                    >
                      去人声伴奏
                    </button>
                  </div>
                </div>
                <div className={css.modalHint}>
                  「去人声伴奏」会自动抑制立体声居中人声，尽量保留背景音乐（若源视频为单声道则自动回退为完整原声）。
                </div>
              </>
            ) : (
              <div className={css.modalHint}>
                提取到「{extractTarget === 'voices' ? '音色库' : '情感参考'}」时会自动保留完整人声并导出为单声道 24kHz 清晰参考音频（建议配合起止时间截取 5–20 秒干净片段）。
              </div>
            )}

            <div className={css.modalField}>
              <label className={css.modalLabel}>素材名称</label>
              <input
                type="text"
                className={css.editInput}
                placeholder="例如：轻快科技感 BGM 或 弹窗叮咚"
                value={extractName}
                onChange={(e) => setExtractName(e.target.value)}
              />
            </div>

            <div className={css.modalGrid2}>
              <div className={css.modalField}>
                <label className={css.modalLabel}>起始秒（选填）</label>
                <input
                  type="number"
                  min="0"
                  step="0.1"
                  className={css.editInput}
                  placeholder="默认 0"
                  value={extractStart}
                  onChange={(e) => setExtractStart(e.target.value)}
                />
              </div>
              <div className={css.modalField}>
                <label className={css.modalLabel}>截取时长秒（选填）</label>
                <input
                  type="number"
                  min="0.1"
                  step="0.1"
                  className={css.editInput}
                  placeholder="留空取整段"
                  value={extractDur}
                  onChange={(e) => setExtractDur(e.target.value)}
                />
              </div>
            </div>

            <div className={css.modalGrid2}>
              <div className={css.modalField}>
                <label className={css.modalLabel}>标签（选填）</label>
                <input
                  type="text"
                  className={css.editInput}
                  placeholder="轻快, 干货"
                  value={extractTags}
                  onChange={(e) => setExtractTags(e.target.value)}
                />
              </div>
              <div className={css.modalField}>
                <label className={css.modalLabel}>备注（选填）</label>
                <input
                  type="text"
                  className={css.editInput}
                  placeholder="适合口播铺底"
                  value={extractNote}
                  onChange={(e) => setExtractNote(e.target.value)}
                />
              </div>
            </div>

            <div className={css.modalFoot}>
              <button type="button" className={css.btnGhost} disabled={extracting} onClick={() => setExtractOpen(false)}>
                取消
              </button>
              <button
                type="button"
                className={css.btnPrimary}
                disabled={extracting || !extractFile}
                onClick={async () => {
                  if (!extractFile) return
                  setExtracting(true)
                  setNotice(null)
                  try {
                    const buf = await extractFile.arrayBuffer()
                    const res = await fetch('/digital-human-studio/public-assets/extract-audio', {
                      method: 'POST',
                      headers: {
                        'Content-Type': 'application/octet-stream',
                        'x-category': extractTarget,
                        'x-file-name': encodeURIComponent(extractFile.name),
                        'x-output-name': encodeURIComponent(extractName.trim()),
                        'x-mode': extractMode,
                        'x-start-sec': extractStart.trim(),
                        'x-duration-sec': extractDur.trim(),
                        'x-tags': encodeURIComponent(extractTags.trim()),
                        'x-note': encodeURIComponent(extractNote.trim()),
                      },
                      body: buf,
                    })
                    const data = await res.json().catch(() => ({}))
                    if (!res.ok || !data?.success) {
                      setNotice({ type: 'error', text: data?.error || '提取音频失败' })
                      return
                    }
                    setExtractOpen(false)
                    if (extractTarget === category) {
                      if (Array.isArray(data.items)) setItems(data.items)
                      if (data.counts) setCounts(data.counts)
                    } else {
                      setCategory(extractTarget)
                    }
                    const modeTip = data.modeUsed === 'instrumental' ? '（去人声伴奏）' : '（完整原声）'
                    setNotice({ type: 'info', text: `已提取${modeTip}并入库：${data.added?.name || extractName}` })
                  } catch (err: any) {
                    setNotice({ type: 'error', text: String(err?.message || '提取音频失败') })
                  } finally {
                    setExtracting(false)
                  }
                }}
              >
                {extracting ? '正在提取...' : '开始提取并入库'}
              </button>
            </div>
          </div>
        </div>
      )}

      {aiModalOpen && onAskAi && (
        <div className={css.modalBackdrop} onClick={() => setAiModalOpen(false)}>
          <div
            className={css.modalCard}
            onClick={(e) => e.stopPropagation()}
            onDragOver={(e) => {
              e.preventDefault()
              e.dataTransfer.dropEffect = 'copy'
              setAiDragOver(true)
            }}
            onDragLeave={(e) => {
              if (e.currentTarget === e.target) setAiDragOver(false)
            }}
            onDrop={handleAiFileDrop}
          >
            <div className={css.modalHead}>
              <span className={css.modalTitle}>发送提示词让 AI 入库素材</span>
              <button type="button" className={css.btnSmall} onClick={() => setAiModalOpen(false)}>
                关闭
              </button>
            </div>
            {aiDragOver && (
              <div className={`${css.modalDropzone} ${css.modalDropzoneOver}`}>
                <div className={css.modalDropInfo}>
                  <span className={css.modalDropTitle}>松开鼠标，将文件路径填入下方指令</span>
                </div>
              </div>
            )}
            <div className={css.chipRow}>
              {AI_IMPORT_PRESETS[category].chips.map(([label, tpl]) => (
                <button key={label} type="button" className={css.chipBtn} onClick={() => setAiPrompt(tpl)}>
                  {label}
                </button>
              ))}
            </div>
            <div className={css.modalField}>
              <label className={css.modalLabel}>给 AI 的入库指令</label>
              <textarea
                className={css.modalTextarea}
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                placeholder="粘贴视频链接、本地路径，或直接描述想让 AI 帮你入库的音乐/音效..."
              />
            </div>
            <div className={css.modalHint}>
              发送后会自动打开软件内 AI 对话，AI 可直接调用公共素材库工具完成下载、音频提取、入库与打标签。
            </div>
            <div className={css.modalFoot}>
              <button type="button" className={css.btnGhost} onClick={() => setAiModalOpen(false)}>
                取消
              </button>
              <button
                type="button"
                className={css.btnPrimary}
                disabled={!aiPrompt.trim()}
                onClick={() => {
                  const text = aiPrompt.trim()
                  setAiModalOpen(false)
                  onAskAi(text)
                }}
              >
                发送给 AI 执行
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
