import { execFile, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { searchPublic } from './brief-research.js'
import { isPathInside } from './platform.js'
import { listCodeAnimStyles, renderCodeAnimHtml } from './code-anim.js'
import { resolveDouyinHotStorageFile } from './douyin-hot.js'
import { loadDouyinIndex, resolveDouyinIndexPython } from './douyin-index.js'
import {
  ALL_SEARCH_PLUGIN_IDS,
  authorizeSearchPlugin,
  cancelSearchPluginQrSession,
  executeSearchPlugin,
  getAllSearchPluginStatuses,
  getSearchPluginQrSession,
  startSearchPluginQrSession,
  type SearchPluginId,
  type UnifiedPluginSearchTrace,
} from './search-plugins.js'
import { isSupportedAudioExt, mixcutMusicShelf } from './mixcut-music.js'
import { downloadNarrationAudio, probeAudioDuration } from './mixcut-tts.js'
import {
  listBgmOptions,
  listVoiceOptions,
  mixVoiceAndBgm,
  muxVideoAndAudio,
  prepareBgmOnlyAudio,
  resolveBgmFileById,
  synthesizeFallbackAmbientBgm,
  type QuickBuildAudioMode,
} from './quick-build-audio.js'
import { AUDIO_MODE_LABELS, runAiDirector, type DirectorPlan } from './quick-build-director.js'
import { listStudioMaterials, materialAbsolutePath } from './studio-materials.js'
import { invokeTool, type VideoAnalyzeOutput } from './toolbox/index.js'
import {
  analyzeTranscriptSpeechRate,
  buildDigitalHumanTaskPayloads,
  enrichReferenceAnalysis,
  extractTaskField,
  generateDynamicAnimHtml,
  probeMediaInfo,
  proofreadPostEditTranscript,
  resolveFfmpegBin,
  spliceHybridVideo,
  type ReferenceVideoAnalysis,
} from './quick-build-engine.js'
import { listPublicAssetsByCategory, resolvePublicAssetFile } from './public-assets.js'
import {
  buildFallbackEditableSnapshot,
  collectScopedAssetPool,
  detectMediaMime,
  ensureCompanyAssetsTagged,
  finalizePendingPostEditSnapshot,
  getEditTemplateManifest,
  hydrateStoryboardOnlineMedia,
  isAllowedEditMediaPath,
  listEditableLayouts,
  loadPostEditProjectSnapshot,
  mediaUrlForLocalPath,
  planStoryboardWithAiDirector,
  recordEditTemplateUse,
  registerEditTemplateRoutes,
  resolveEditTemplateOrDefault,
  runAsrSubtitlePlugin,
  sanitizeEditedStoryboard,
  savePendingPostEditSnapshot,
  saveUploadedEditAsset,
} from './edit-plugins/index.js'
import { getTemplate, listTemplates, saveWorkflowTemplate, type WorkflowTemplate } from './template-center.js'
import {
  QUICK_BUILD_TEMPLATES,
  getTemplateSpec,
  renderTemplateHtml,
  renderTemplatePreviewHtml,
  type QuickBuildTemplateId,
} from './quick-build-templates.js'
import {
  callModel,
  defaultModelInfo,
  extractJson,
  listAvailableChatModels,
  readQuickBuildModelRouting,
  readStockMediaKeys,
  readXiaocongApiConfig,
  saveQuickBuildSettings,
} from './work-copy.js'
import {
  getRemoteAiNodeModels,
  getRemoteStockMediaKeys,
  readCachedRemoteStudioConfig,
  resolveRemoteConfigUrl,
  saveRemoteConfigUrl,
  syncRemoteStudioConfig,
} from './remote-config.js'

const execFileAsync = promisify(execFile)
const PLUGIN_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const VIDEO_RESOLVER_SCRIPT = join(PLUGIN_ROOT, 'tools', 'douyin_video_resolver.py')

function extractDouyinAwemeId(awemeId: string, shareUrl: string): string {
  const digits = String(awemeId || '').replace(/\D+/g, '')
  if (digits.length >= 15) return digits
  const u = String(shareUrl || '').trim()
  if (!u) return ''
  const pats = [
    /\/video\/(\d{15,22})/,
    /\/note\/(\d{15,22})/,
    /modal_id=(\d{15,22})/,
    /aweme_id=(\d{15,22})/,
    /item_id=(\d{15,22})/,
  ]
  for (const p of pats) {
    const m = u.match(p)
    if (m?.[1]) return m[1]
  }
  return ''
}

async function resolveAndDownloadDouyinVideo(input: {
  awemeId: string
  shareUrl: string
  outFile: string
}): Promise<{ ok: boolean; method?: string; playUrl?: string; sizeBytes?: number; error?: string }> {
  if (!existsSync(VIDEO_RESOLVER_SCRIPT)) {
    return { ok: false, error: '未找到本地视频流解析脚本（douyin_video_resolver.py）' }
  }
  const pythonBin = resolveDouyinIndexPython() || 'python3'
  const storageFile = resolveDouyinHotStorageFile()
  const args = [
    VIDEO_RESOLVER_SCRIPT,
    '--out-file', input.outFile,
    '--timeout-sec', '40',
  ]
  if (input.awemeId) args.push('--aweme-id', input.awemeId)
  if (input.shareUrl) args.push('--share-url', input.shareUrl)
  if (storageFile && existsSync(storageFile)) args.push('--storage-file', storageFile)

  const env: NodeJS.ProcessEnv = { ...process.env, PYTHONIOENCODING: 'utf-8' }
  delete env.NODE_OPTIONS
  delete env.NODE_EXTRA_CA_CERTS
  const defaultBp = join(homedir(), '.dsh', 'publish-studio', 'runtime', 'ms-playwright')
  if (!env.PLAYWRIGHT_BROWSERS_PATH && existsSync(defaultBp)) {
    env.PLAYWRIGHT_BROWSERS_PATH = defaultBp
  }

  return await new Promise(resolvePromise => {
    let stdout = ''
    let stderr = ''
    let settled = false
    const child = spawn(pythonBin, args, { env, stdio: ['ignore', 'pipe', 'pipe'] })
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      try { child.kill('SIGKILL') } catch { /* ignore */ }
      resolvePromise({ ok: false, error: '解析抖音原视频流超时（超过 65 秒）' })
    }, 65_000)
    child.stdout.on('data', chunk => { stdout += chunk.toString('utf8') })
    child.stderr.on('data', chunk => { stderr += chunk.toString('utf8') })
    child.on('error', err => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolvePromise({ ok: false, error: `启动视频解析进程失败：${err.message}` })
    })
    child.on('close', () => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      const lines = stdout.trim().split(/\r?\n/).filter(Boolean)
      const lastLine = lines[lines.length - 1] || ''
      try {
        const parsed = JSON.parse(lastLine)
        if (parsed?.success && existsSync(input.outFile) && statSync(input.outFile).size >= 4096) {
          resolvePromise({
            ok: true,
            method: String(parsed.method || ''),
            playUrl: String(parsed.playUrl || ''),
            sizeBytes: Number(parsed.sizeBytes || statSync(input.outFile).size),
          })
          return
        }
        resolvePromise({
          ok: false,
          error: String(parsed?.error || stderr.trim().slice(-200) || '未能从原视频页提取到可下载视频流'),
        })
      } catch {
        resolvePromise({
          ok: false,
          error: String(stderr.trim().slice(-200) || stdout.trim().slice(-200) || '视频流解析返回异常'),
        })
      }
    })
  })
}

export type QuickBuildRoute = 'animation' | 'digital_human' | 'hybrid' | 'post_edit'
export type QuickBuildTrack = 'auto' | 'clone' | 'viral_template' | 'animation' | 'digital_human'
export type QuickBuildVisualStyle = 'news_typewriter' | 'step_checklist' | 'card_flow'
export type QuickBuildStepKey = 'assets' | 'topic' | 'route' | 'script' | 'render' | 'review'
export type QuickBuildStepStatus = 'pending' | 'running' | 'awaiting_review' | 'done' | 'failed'

export interface QuickBuildProductionPlan {
  track: QuickBuildTrack
  referenceVideoPath?: string
  referenceVideoName?: string
  referenceUrl?: string
  cloneSaveTemplate?: boolean
  cloneCopyMode?: 'migrate_business' | 'rewrite_original'
  customTemplateId?: string
  customTemplateName?: string
  forceTemplateId?: QuickBuildTemplateId
  codeAnimStyleId?: string
  codeAnimStyleName?: string
  dynamicStoryboard?: boolean
  presetId?: string
  fontId?: string
  bgmId?: string
  audioMode?: QuickBuildAudioMode
}

export interface QuickBuildScriptSegment {
  part: string
  visual: string
  text: string
  words: number
  estSec: number
}

export interface QuickBuildPlatformCopy {
  title: string
  body: string
  tags: string[]
}

export interface QuickBuildVersion {
  version: string
  label: string
  route: QuickBuildRoute
  routeLabel: string
  filePath: string
  durationSec: number
  sizeBytes: number
  createdAt: number
  note?: string
}

export interface QuickBuildRevisionPlan {
  fromStep: number
  feedback: string
  issues: string[]
  actions: string[]
  target: 2 | 3 | 4 | 5
  targetName: string
  forceRoute?: QuickBuildRoute
  forceVisualStyle?: QuickBuildVisualStyle
  forceTemplateId?: QuickBuildTemplateId
  forceAudioMode?: QuickBuildAudioMode
}

export interface QuickBuildStepState {
  index: number
  key: QuickBuildStepKey
  title: string
  subtitle: string
  status: QuickBuildStepStatus
  detail?: string
  error?: string
  updatedAt?: number
}

export interface QuickBuildCompanySummary {
  id: string
  name: string
  hasDigitalHuman: boolean
  hasVoice: boolean
  avatarCount: number
  voiceCount: number
  avatarName?: string
  avatarId?: string
  avatarModelCode?: string
  voiceName?: string
  voiceId?: string
  voicePassportId?: string
  briefFilled: boolean
  summary: string
}

export interface QuickBuildChatLogItem {
  at: number
  stage: string
  detail?: string
  status?: 'running' | 'done' | 'failed' | 'info'
}

export interface QuickBuildChatArtifact {
  id: string
  kind: 'avatar' | 'voice' | 'visual' | 'broll' | 'subtitle' | 'video' | 'other'
  label: string
  path?: string
  url?: string
  note?: string
  at: number
}

export interface QuickBuildChatTaskState {
  format: 'dh_anim' | 'pure_anim' | 'dh_only' | 'auto_mix' | 'post_edit'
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
  artifacts?: QuickBuildChatArtifact[]
  postEditConfig?: Record<string, unknown>
  outputVideoPath?: string
  outputWorkId?: string
}

export interface QuickBuildRun {
  id: string
  spaceId: string
  companyName: string
  topicInput: string
  reviewMode: boolean
  runMode?: 'template' | 'chat'
  wizardStep?: number
  chatTask?: QuickBuildChatTaskState
  productionPlan?: QuickBuildProductionPlan
  referenceAnalysis?: ReferenceVideoAnalysis
  loadedTemplateName?: string
  savedTemplateId?: string
  status: 'running' | 'awaiting_review' | 'failed' | 'completed' | 'cancelled'
  currentStep: number
  createdAt: number
  updatedAt: number
  cancelled?: boolean
  companySnapshot: QuickBuildCompanySummary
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
      seedKeywords?: string[]
      searchKeywords: string[]
      viralVideos: Array<{ title: string; platform: string; metric?: string; url?: string }>
      webHits: Array<{ title: string; snippet?: string; url?: string }>
      sourcesUsed: string[]
    }
  }
  preconfirmedTopic?: boolean
  skipStep4Review?: boolean
  directorPlan?: DirectorPlan
  routeResult?: {
    route: QuickBuildRoute
    routeLabel: string
    visualStyle: QuickBuildVisualStyle
    visualStyleLabel: string
    templateId?: QuickBuildTemplateId
    templateName: string
    styleId: string
    reason: string
    spec: string
    outputSpec: string
    forced?: boolean
  }
  scriptResult?: {
    segments: QuickBuildScriptSegment[]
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
  pendingCloudVideoTask?: {
    taskId: string
    avatarId?: string
    audioUrl?: string
    submittedAt: number
  }
  postEdit?: {
    templateId: string
    templateLabel: string
    taskId?: string
    status: 'idle' | 'planning' | 'rendering' | 'done' | 'failed'
    progress?: number
    stageText?: string
    topTitle?: string
    bottomTitle?: string
    subtitleItems?: Array<{ text: string; start?: number; end?: number; keyword?: string; layered?: boolean }>
    bgmEnabled?: boolean
    removeSilence?: boolean
    exportJianyingDraft?: boolean
    outputVideoPath?: string
    outputVersion?: string
    jianyingDraftPath?: string
    projectPath?: string
    error?: string
    updatedAt?: number
    pluginSummary?: {
      activePlugins: string[]
      directorMode?: 'llm' | 'fallback' | string
      asrFromCache?: boolean
      silenceSavedSec?: number
      faceZoneDetected?: boolean
      audioMode?: string
      onlineMediaCount?: number
      onlineMediaProviders?: string[]
      qcStatus?: 'pass' | 'warn' | 'fail' | string
      qcSummary?: string
    }
  }
  copyResult?: {
    douyin: QuickBuildPlatformCopy
    xiaohongshu: QuickBuildPlatformCopy
    shipinhao: QuickBuildPlatformCopy
  }
  customCopy?: {
    title: string
    body: string
    mode?: string
    styleLabel?: string
  }
  preSynthesizedVoiceover?: {
    path: string
    audioUrl?: string
    localUrl?: string
    durationSec?: number
    voiceId?: string
    voiceName?: string
    speed?: number
    emotionLabel?: string
    emotionInstruction?: string
  }
  versions: QuickBuildVersion[]
  activeVersion?: string
  revisionCount: number
  lastRevision?: QuickBuildRevisionPlan
  importedWorkId?: string
  importedLocalPath?: string
  steps: QuickBuildStepState[]
}

const ROUTE_LABELS: Record<QuickBuildRoute, string> = {
  animation: '纯代码动画',
  digital_human: '纯数字人口播',
  hybrid: '数字人 + 动画混剪',
  post_edit: '剪辑模板成片',
}

const VISUAL_STYLE_LABELS: Record<QuickBuildVisualStyle, string> = {
  news_typewriter: '单屏新闻播报 · 逐字呈现',
  step_checklist: '单屏步骤清单 · 逐条展开',
  card_flow: '分段大字金句切屏',
}

const STEP_META: Array<{ index: number; key: QuickBuildStepKey; title: string; subtitle: string }> = [
  { index: 1, key: 'assets', title: '1. 读取公司档案与可用资产', subtitle: '检查公司简介、数字人形象、克隆音色与近期热点' },
  { index: 2, key: 'topic', title: '2. 融合主题与热点选题', subtitle: '结合公司定位与当前热点提炼高完播切入点' },
  { index: 3, key: 'route', title: '3. AI 导演选母版与配音配乐', subtitle: '从真实母版库、音色库与曲库中择优匹配，支持一键微调' },
  { index: 4, key: 'script', title: '4. 按所选母版生成脚本文案', subtitle: '输出分段口播、画面提示与预计时长，支持直接编辑' },
  { index: 5, key: 'render', title: '5. 按所选母版渲染与合成视频', subtitle: '生成 1080×1920 安全区竖屏画面并合成真实配音/BGM' },
  { index: 6, key: 'review', title: '6. 成片预览与入库审核', subtitle: '预览成片与三平台发布文案，审核通过后正式入库' },
]

let globalChatTaskReporter: ((input: Record<string, unknown>) => { ok: boolean; run?: QuickBuildRun; error?: string }) | null = null
let globalChatTaskContextReader: (() => QuickBuildRun | null) | null = null
let globalChatTaskLookupById: ((runId: string) => QuickBuildRun | null) | null = null

export function reportQuickBuildChatTaskProgress(input: Record<string, unknown>): { ok: boolean; run?: QuickBuildRun; error?: string } {
  if (!globalChatTaskReporter) {
    return { ok: false, error: '快速构建任务服务尚未初始化' }
  }
  return globalChatTaskReporter(input)
}

export function getQuickBuildChatTaskDetail(runId?: string): {
  ok: boolean
  task?: {
    runId: string
    spaceId: string
    companyName: string
    status: QuickBuildRun['status']
    topicInput: string
    updatedAt: number
    chatTask?: QuickBuildChatTaskState
    versions: QuickBuildRun['versions']
  }
  error?: string
} {
  const id = String(runId || '').trim()
  const run = id
    ? (globalChatTaskLookupById ? globalChatTaskLookupById(id) : null)
    : (globalChatTaskContextReader ? globalChatTaskContextReader() : null)
  if (!run) {
    return { ok: false, error: id ? `找不到任务 ${id}` : '当前没有进行中的创作任务' }
  }
  return {
    ok: true,
    task: {
      runId: run.id,
      spaceId: run.spaceId,
      companyName: run.companyName,
      status: run.status,
      topicInput: run.topicInput,
      updatedAt: run.updatedAt,
      chatTask: run.chatTask,
      versions: run.versions,
    },
  }
}

export function getActiveChatTaskSystemContext(): string {
  const lines: string[] = [
    '你已接入本机 Xiaocongseek（小葱）全流程视频创作与发布 MCP 服务（服务名：xiaocongseek，地址：http://127.0.0.1:18846/api/v1/mcp）。接到视频创作任务后，优先调用 xiaocong_task_guide 获取当前选定形态对应的精简工具清单与资产上下文，无需遍历全部工具。',
    '【小葱视频制作后台规范（仅内部执行，不要向用户复述工具名、接口路径或内部 ID）】',
    '1. 动画画面一律不加字幕：动画本身就是为展示文字与观点而生的，无论是纯动画讲解还是「数字人口播 + 动画」混剪中的动画片段，均严禁在动画画面上叠加任何外挂字幕。',
    '2. 口播字幕必须复用内置模板：凡给数字人口播片段加字幕，一律调用 dh_toolbox(action="invoke", toolId="render.subtitle", input={ action: "apply", videoPath, style: "trendy_gold", excludeRanges })（可先 action="list_styles" 查看 trendy_gold / trendy_red / trendy_bilingual_red / trendy_cyan / douyin_bottom / bar_bottom / keyword / karaoke 等现成模板，自动 ASR 词级对齐、智能断句并使用包内商业字体）。数字人+动画混剪必须通过 excludeRanges 跳过全部动画时间段，或先只给数字人段加字幕再与无字幕动画拼接。严禁手写 .ass 文件，严禁扫描系统 /Library/Fonts。',
    '3. 对话回复面向业务用户：不要向用户展示或复述内部 runId、spaceId、avatarId、voiceId、HTTP 接口路径或工具调用代码，直接用自然语言汇报创作方案与进度即可。',
  ]
  const active = globalChatTaskContextReader ? globalChatTaskContextReader() : null
  if (active) {
    const ct = active.chatTask
    lines.push(
      '【当前关联的后台创作任务上下文（自动注入）】',
      `- 任务 ID（runId）：${active.id}`,
      `- 公司空间（spaceId）：${active.spaceId}（${active.companyName || '默认'}）`,
      ...(ct?.format ? [`- 指定视频形态：${ct.format}（${ct.formatLabel || ct.format}）`] : []),
      ...(ct?.avatarId ? [`- 指定数字人资产：${ct.avatarName || ''}（avatarId: ${ct.avatarId}${ct.modelTier ? `, 模型档位: ${ct.modelTier}` : ''}）`] : []),
      ...(ct?.voiceId ? [`- 指定配音资产：${ct.voiceName || ''}（voiceId: ${ct.voiceId}${ct.voiceEngine ? `, 引擎: ${ct.voiceEngine}` : ''}${ct.voiceSpeed ? `, 语速: ${ct.voiceSpeed}x` : ''}）`] : []),
      `- 读取任务完整明细：用户的全部选配参数、完整需求说明（promptSent）、校对后的逐字稿、金句/删减标记及辅助素材路径均已写入该任务，请先调用 dh_toolbox(action="get_task", input={ runId: "${active.id}" }) 读取后再制定方案或执行。`,
      `- 进度与素材回写规则：每完成一个阶段或产出任意中间/最终素材（数字人素材 avatar / 配音音频 voice / 画面与动画卡 visual / 空镜与实拍 broll / 字幕 subtitle / 最终成片 video），静默调用 dh_toolbox(action="report_task", input={ runId: "${active.id}", stage, detail, progress, status: "running|awaiting_review|completed|failed", artifacts: [{ kind, label, path, note }], outputVideoPath }) 同步到任务看板，让用户在任务页直接预览所有素材。`,
    )
  }
  return lines.join('\n')
}

function createInitialSteps(): QuickBuildStepState[] {
  return STEP_META.map(m => ({ ...m, status: 'pending' }))
}

function templateToVisualStyle(templateId: QuickBuildTemplateId): QuickBuildVisualStyle {
  if (templateId === 'T1') return 'news_typewriter'
  if (templateId === 'T2') return 'step_checklist'
  return 'card_flow'
}

function syncRouteFromDirector(run: QuickBuildRun, plan: DirectorPlan, forced = false) {
  const vStyle = templateToVisualStyle(plan.templateId)
  run.directorPlan = plan
  run.routeResult = {
    route: plan.route,
    routeLabel: plan.routeLabel,
    visualStyle: vStyle,
    visualStyleLabel: VISUAL_STYLE_LABELS[vStyle],
    templateId: plan.templateId,
    templateName: plan.templateName,
    styleId: plan.templateId,
    reason: plan.reason,
    spec: plan.spec,
    outputSpec: plan.outputSpec,
    forced,
  }
}

function countChineseWords(text: string): number {
  const clean = String(text || '').replace(/\s+/g, '')
  return clean.length
}

function computeScriptMetrics(rawSegments: Array<{ part: string; visual: string; text: string }>): {
  segments: QuickBuildScriptSegment[]
  totalWords: number
  totalEstSec: number
  pacingWarning?: string
} {
  const segments = rawSegments.map(seg => {
    const text = String(seg.text || '').trim()
    const words = countChineseWords(text)
    const estSec = Math.max(3, Math.round(words / 4.2))
    return {
      part: String(seg.part || '').trim() || '分段',
      visual: String(seg.visual || '').trim() || '动态图文字幕',
      text,
      words,
      estSec,
    }
  })
  const totalWords = segments.reduce((sum, s) => sum + s.words, 0)
  const totalEstSec = segments.reduce((sum, s) => sum + s.estSec, 0)
  let pacingWarning: string | undefined
  const longSeg = segments.find(s => s.estSec > 18)
  if (totalEstSec > 55) {
    pacingWarning = `全片预计 ${totalEstSec} 秒，偏长可能拉低完播率，建议精简到 35–50 秒以内。`
  } else if (longSeg) {
    pacingWarning = `「${longSeg.part}」预计 ${longSeg.estSec} 秒，单段偏长，建议删减几句保持前 3 秒与中段节奏。`
  }
  return { segments, totalWords, totalEstSec, pacingWarning }
}

function readSpaceLibrary(assetRoot: string): {
  avatars: Array<{ id: string; name: string; modelCode?: string; isDefault?: boolean; raw: any }>
  voices: Array<{ id: string; passportId?: string; name: string; isDefault?: boolean; raw: any }>
} {
  const libPath = join(assetRoot, 'library.json')
  if (!existsSync(libPath)) return { avatars: [], voices: [] }
  try {
    const raw = JSON.parse(readFileSync(libPath, 'utf8'))
    const avatars: Array<{ id: string; name: string; modelCode?: string; isDefault?: boolean; raw: any }> = []
    const voices: Array<{ id: string; passportId?: string; name: string; isDefault?: boolean; raw: any }> = []
    const pushAvatar = (item: any) => {
      const id = String(item?.remoteId || item?.avatarId || item?.id || '').trim()
      if (!id) return
      const name = String(item?.name || item?.title || id || '未命名').trim()
      const modelCode = String(item?.modelCode || item?.model_code || '').trim() || undefined
      avatars.push({ id, name, modelCode, isDefault: Boolean(item?.isDefault), raw: item })
    }
    const pushVoice = (item: any) => {
      const id = String(item?.remoteId || item?.voiceId || item?.id || '').trim()
      if (!id) return
      const name = String(item?.name || item?.title || id || '未命名').trim()
      const passportId = String(item?.passportId || item?.passport_id || '').trim() || undefined
      voices.push({ id, passportId, name, isDefault: Boolean(item?.isDefault), raw: item })
    }
    if (Array.isArray(raw?.avatars)) {
      for (const item of raw.avatars) pushAvatar(item)
    }
    if (Array.isArray(raw?.voices)) {
      for (const item of raw.voices) pushVoice(item)
    }
    const legacyItems: any[] = Array.isArray(raw?.items)
      ? raw.items
      : Array.isArray(raw)
        ? raw
        : []
    for (const item of legacyItems) {
      const kind = String(item?.kind || item?.type || '').toLowerCase()
      if (kind.includes('avatar') || kind.includes('digital')) pushAvatar(item)
      else if (kind.includes('voice') || kind.includes('audio')) pushVoice(item)
    }
    const sortDefaultFirst = (a: { isDefault?: boolean }, b: { isDefault?: boolean }) => (b.isDefault ? 1 : 0) - (a.isDefault ? 1 : 0)
    avatars.sort(sortDefaultFirst)
    voices.sort(sortDefaultFirst)
    return { avatars, voices }
  } catch {
    return { avatars: [], voices: [] }
  }
}

function persistAvatarPublicCoverUrl(assetRoot: string, avatarId: string, publicUrl: string): boolean {
  if (!avatarId || !/^https?:\/\//i.test(publicUrl)) return false
  const libPath = join(assetRoot, 'library.json')
  if (!existsSync(libPath)) return false
  try {
    const data = JSON.parse(readFileSync(libPath, 'utf8'))
    let changed = false
    const patchItem = (item: any) => {
      const id = String(item?.remoteId || item?.avatarId || item?.id || '').trim()
      if (id !== avatarId) return
      if (item.coverUrl !== publicUrl) {
        item.coverUrl = publicUrl
        changed = true
      }
      const curSample = String(item?.sampleUrl || '').trim()
      const isImageSample = /\.(png|jpe?g|webp)$/i.test(String(item?.localSample || curSample))
      if (isImageSample && (!/^https?:\/\//i.test(curSample) || /^https?:\/\/(127\.0\.0\.1|localhost)/i.test(curSample))) {
        item.sampleUrl = publicUrl
        changed = true
      }
    }
    if (Array.isArray(data?.avatars)) data.avatars.forEach(patchItem)
    if (Array.isArray(data?.items)) data.items.forEach(patchItem)
    if (changed) {
      writeFileSync(libPath, `${JSON.stringify(data, null, 2)}
`, 'utf8')
    }
    return changed
  } catch {
    return false
  }
}

function persistAvatarPublicVideoUrl(assetRoot: string, avatarId: string, publicUrl: string): boolean {
  if (!avatarId || !/^https?:\/\//i.test(publicUrl)) return false
  const libPath = join(assetRoot, 'library.json')
  if (!existsSync(libPath)) return false
  try {
    const data = JSON.parse(readFileSync(libPath, 'utf8'))
    let changed = false
    const patchItem = (item: any) => {
      const id = String(item?.remoteId || item?.avatarId || item?.id || '').trim()
      if (id !== avatarId) return
      if (item.videoUrl !== publicUrl) {
        item.videoUrl = publicUrl
        changed = true
      }
      if (item.sampleUrl !== publicUrl) {
        item.sampleUrl = publicUrl
        changed = true
      }
    }
    if (Array.isArray(data?.avatars)) data.avatars.forEach(patchItem)
    if (Array.isArray(data?.items)) data.items.forEach(patchItem)
    if (changed) {
      writeFileSync(libPath, `${JSON.stringify(data, null, 2)}
`, 'utf8')
    }
    return changed
  } catch {
    return false
  }
}

async function mixBgmIntoVideo(videoPath: string, bgmPath: string, bgmVolume: number, outPath: string): Promise<boolean> {
  if (!existsSync(videoPath) || !bgmPath || !existsSync(bgmPath)) return false
  const vol = Math.max(0.05, Math.min(0.35, bgmVolume || 0.16))
  try {
    await execFileAsync(resolveFfmpegBin(), [
      '-y',
      '-i', videoPath,
      '-stream_loop', '-1',
      '-i', bgmPath,
      '-filter_complex', `[1:a]volume=${vol.toFixed(2)},afade=t=in:st=0:d=0.5[bgm];[0:a][bgm]amix=inputs=2:duration=first:dropout_transition=1.5[aout]`,
      '-map', '0:v:0',
      '-map', '[aout]',
      '-c:v', 'copy',
      '-c:a', 'aac',
      '-b:a', '128k',
      '-shortest',
      outPath,
    ], { timeout: 120_000 })
    return existsSync(outPath) && statSync(outPath).size > 1000
  } catch {
    return false
  }
}

export function registerQuickBuildRoutes(deps: {
  ctx: any
  register: (path: string, handler: (req: any, res: any) => Promise<void> | void) => (() => void) | undefined
  sendJson: (res: any, status: number, payload: any) => void
  readJson: (req: any) => Promise<any>
  sameOrigin: (req: any) => boolean
  isSpaceId: (id: string) => boolean
  getActiveSpaceId: () => string
  listSpaces: () => Array<{ id: string; name: string; brief?: any }>
  findSpace: (id: string) => { id: string; name: string; brief?: any } | undefined
  spaceAssetRoot: (spaceId: string) => string
  digitalHumanRequest: (method: 'GET' | 'POST', path: string, body?: any, timeoutMs?: number) => Promise<any>
  loadHotResearchTasks: (spaceId: string) => any[]
  loadIndustryHotboard: (spaceId: string, platform?: 'xhs' | 'dy') => any
  importExport: (spaceId: string, fileName: string, bytes: Buffer) => any
  patchStudioHistory: (spaceId: string, id: string, patch: any) => any
  briefHasContent: (brief: any) => boolean
  formatBriefForPrompt: (name: string, id: string, brief: any) => string
  recentKnowledgeText: (spaceId: string) => string
  uploadPublicAudio?: (abs: string) => Promise<string>
  uploadPublicImage?: (abs: string) => Promise<string>
  uploadPublicVideo?: (abs: string) => Promise<string>
  vcFetch?: (path: string, body?: any, method?: string, baseUrl?: string) => Promise<{ ok: boolean; status?: number; data?: any; error?: string }>
  getDraftFolder?: () => string
  listImageModels?: () => Promise<{ models: string[]; note?: string }>
  fuseAvatarPortrait?: (input: { spaceId?: string; avatarImgUrl: string; bgPrompt?: string; bgImageUrl?: string; outfitPrompt?: string; outfitImageUrl?: string; selfBase?: string }) => Promise<string>
  upscaleAvatarPortrait?: (input: { spaceId?: string; avatarImgUrl: string; selfBase?: string }) => Promise<string>
}): Array<(() => void) | undefined> {
  const {
    ctx,
    register,
    sendJson,
    readJson,
    sameOrigin,
    isSpaceId,
    getActiveSpaceId,
    listSpaces,
    findSpace,
    spaceAssetRoot,
    digitalHumanRequest,
    loadHotResearchTasks,
    loadIndustryHotboard,
    importExport,
    patchStudioHistory,
    briefHasContent,
    formatBriefForPrompt,
    recentKnowledgeText,
  } = deps

  const runCache = new Map<string, QuickBuildRun>()
  const activePipelineRuns = new Set<string>()
  const refAnalysisCache = new Map<string, ReferenceVideoAnalysis>()
  const refAnalysisProgress = new Map<string, { percent: number; stage: string; detail?: string; done: boolean; error?: string; updatedAt: number }>()
  const setRefProgress = (jobId: string, patch: { percent?: number; stage?: string; detail?: string; done?: boolean; error?: string }) => {
    if (!jobId) return
    const now = Date.now()
    const prev = refAnalysisProgress.get(jobId)
    refAnalysisProgress.set(jobId, {
      percent: patch.percent ?? prev?.percent ?? 0,
      stage: patch.stage ?? prev?.stage ?? '',
      detail: patch.detail ?? prev?.detail,
      done: patch.done ?? prev?.done ?? false,
      error: patch.error ?? prev?.error,
      updatedAt: now,
    })
    for (const [k, v] of refAnalysisProgress.entries()) {
      if (now - v.updatedAt > 5 * 60 * 1000) refAnalysisProgress.delete(k)
    }
  }
  type TopicProgressLog = { text: string; status: 'running' | 'done' | 'warn' | 'error'; at: number }
  const topicResearchProgress = new Map<string, {
    percent: number
    stage: string
    detail?: string
    logs: TopicProgressLog[]
    done: boolean
    error?: string
    updatedAt: number
  }>()
  const setTopicProgress = (
    jobId: string,
    patch: {
      percent?: number
      stage?: string
      detail?: string
      log?: { text: string; status: 'running' | 'done' | 'warn' | 'error' }
      done?: boolean
      error?: string
    },
  ) => {
    if (!jobId) return
    const now = Date.now()
    const prev = topicResearchProgress.get(jobId)
    const logs = prev ? [...prev.logs] : []
    if (patch.log?.text) {
      if (patch.log.status === 'running') {
        for (const item of logs) {
          if (item.status === 'running') item.status = 'done'
        }
      }
      logs.push({ text: patch.log.text, status: patch.log.status, at: now })
    }
    if (patch.done) {
      for (const item of logs) {
        if (item.status === 'running') item.status = patch.error ? 'error' : 'done'
      }
    }
    topicResearchProgress.set(jobId, {
      percent: patch.percent ?? prev?.percent ?? 0,
      stage: patch.stage ?? prev?.stage ?? '',
      detail: patch.detail ?? prev?.detail,
      logs: logs.slice(-16),
      done: patch.done ?? prev?.done ?? false,
      error: patch.error ?? prev?.error,
      updatedAt: now,
    })
    for (const [k, v] of topicResearchProgress.entries()) {
      if (now - v.updatedAt > 5 * 60 * 1000) topicResearchProgress.delete(k)
    }
  }
  const transcriptProgress = new Map<string, {
    percent: number
    stage: string
    detail?: string
    videoUrl?: string
    done?: boolean
    error?: string
    updatedAt: number
  }>()
  function setTranscriptProgress(
    jobId: string | undefined,
    patch: { percent?: number; stage?: string; detail?: string; videoUrl?: string; done?: boolean; error?: string },
  ) {
    if (!jobId) return
    const now = Date.now()
    const prev = transcriptProgress.get(jobId)
    transcriptProgress.set(jobId, {
      percent: patch.percent ?? prev?.percent ?? 0,
      stage: patch.stage ?? prev?.stage ?? '',
      detail: patch.detail ?? prev?.detail,
      videoUrl: patch.videoUrl ?? prev?.videoUrl,
      done: patch.done ?? prev?.done ?? false,
      error: patch.error ?? prev?.error,
      updatedAt: now,
    })
    for (const [k, v] of transcriptProgress.entries()) {
      if (now - v.updatedAt > 5 * 60 * 1000) transcriptProgress.delete(k)
    }
  }
  const indexPath = join(homedir(), '.dsh', 'quick-build-index.json')

  function readIndex(): Record<string, string> {
    if (!existsSync(indexPath)) return {}
    try {
      const parsed = JSON.parse(readFileSync(indexPath, 'utf8'))
      return parsed && typeof parsed === 'object' ? parsed : {}
    } catch {
      return {}
    }
  }

  function writeIndex(map: Record<string, string>) {
    try {
      mkdirSync(join(homedir(), '.dsh'), { recursive: true })
      writeFileSync(indexPath, JSON.stringify(map, null, 2), 'utf8')
    } catch { /* ignore */ }
  }

  function runsFilePath(spaceId: string): string {
    const dir = join(spaceAssetRoot(spaceId), 'quick-build')
    mkdirSync(dir, { recursive: true })
    return join(dir, 'runs.json')
  }

  function videosDir(spaceId: string): string {
    const dir = join(spaceAssetRoot(spaceId), 'quick-build', 'videos')
    mkdirSync(dir, { recursive: true })
    return dir
  }

  function loadSpaceRuns(spaceId: string): QuickBuildRun[] {
    const file = runsFilePath(spaceId)
    if (!existsSync(file)) return []
    try {
      const parsed = JSON.parse(readFileSync(file, 'utf8'))
      return Array.isArray(parsed) ? parsed : []
    } catch {
      return []
    }
  }

  function saveRun(run: QuickBuildRun): void {
    run.updatedAt = Date.now()
    runCache.set(run.id, run)
    const list = loadSpaceRuns(run.spaceId).filter(r => r.id !== run.id)
    list.unshift(run)
    const trimmed = list.slice(0, 20)
    try {
      writeFileSync(runsFilePath(run.spaceId), JSON.stringify(trimmed, null, 2), 'utf8')
    } catch { /* ignore */ }
    const idx = readIndex()
    idx[run.id] = run.spaceId
    writeIndex(idx)
  }

  function getRunById(runId: string): QuickBuildRun | null {
    const cached = runCache.get(runId)
    if (cached) return cached
    const idx = readIndex()
    const spaceId = idx[runId]
    if (spaceId) {
      const found = loadSpaceRuns(spaceId).find(r => r.id === runId)
      if (found) {
        runCache.set(runId, found)
        return found
      }
    }
    for (const sp of listSpaces()) {
      const found = loadSpaceRuns(sp.id).find(r => r.id === runId)
      if (found) {
        runCache.set(runId, found)
        return found
      }
    }
    return null
  }

  function summarizeCompany(space: { id: string; name: string; brief?: any }): QuickBuildCompanySummary {
    const root = spaceAssetRoot(space.id)
    const lib = readSpaceLibrary(root)
    const brief = space.brief || {}
    const filled = briefHasContent(brief)
    const summaryParts = [brief.positioning, brief.products, brief.audience]
      .map(v => String(v || '').trim())
      .filter(Boolean)
    return {
      id: space.id,
      name: space.name,
      hasDigitalHuman: lib.avatars.length > 0,
      hasVoice: lib.voices.length > 0,
      avatarCount: lib.avatars.length,
      voiceCount: lib.voices.length,
      avatarName: lib.avatars[0]?.name,
      avatarId: lib.avatars[0]?.id,
      avatarModelCode: lib.avatars[0]?.modelCode,
      voiceName: lib.voices[0]?.name,
      voiceId: lib.voices[0]?.id,
      voicePassportId: lib.voices[0]?.passportId,
      briefFilled: filled,
      summary: summaryParts.join(' · ').slice(0, 120) || '暂未填写公司简介，将按默认行业口径创作',
    }
  }

  function collectHotTopics(spaceId: string): string[] {
    const topics: string[] = []
    try {
      const tasks = loadHotResearchTasks(spaceId) || []
      for (const task of tasks.slice(0, 3)) {
        const recs = task?.answer?.recommendedTopics || []
        for (const r of recs.slice(0, 3)) {
          if (r?.title) topics.push(String(r.title).trim())
        }
        const words = task?.data?.contentWords || []
        for (const w of words.slice(0, 3)) {
          if (w?.word) topics.push(String(w.word).trim())
        }
      }
    } catch { /* ignore */ }
    try {
      const dyBoard = loadIndustryHotboard(spaceId, 'dy')
      const dirs = dyBoard?.topicPlan?.directions || []
      for (const d of dirs.slice(0, 3)) {
        if (d?.title) topics.push(String(d.title).trim())
      }
    } catch { /* ignore */ }
    return Array.from(new Set(topics.filter(Boolean))).slice(0, 6)
  }

  function setStep(run: QuickBuildRun, stepIndex: number, patch: Partial<QuickBuildStepState>) {
    const step = run.steps.find(s => s.index === stepIndex)
    if (step) {
      Object.assign(step, patch, { updatedAt: Date.now() })
    }
    run.currentStep = stepIndex
    saveRun(run)
  }

  async function executeStep1(run: QuickBuildRun) {
    setStep(run, 1, { status: 'running', error: undefined, detail: '正在读取公司档案、数字人形象、音色与近期热点…' })
    const space = findSpace(run.spaceId) || { id: run.spaceId, name: run.companyName }
    run.companySnapshot = summarizeCompany(space)
    run.hotTopicsUsed = collectHotTopics(run.spaceId)

    const extraNotes: string[] = []
    const pp = run.productionPlan

    // Real reference video analysis for 'clone' track (reuse upload-time enriched cache when available)
    if (pp?.track === 'clone') {
      if (pp.referenceVideoPath && existsSync(pp.referenceVideoPath)) {
        const cached = refAnalysisCache.get(pp.referenceVideoPath)
        if (cached) {
          run.referenceAnalysis = cached
          extraNotes.push(cached.summary)
        } else {
          const env = await invokeTool<Record<string, unknown>, VideoAnalyzeOutput>(
            'video.analyze',
            { filePath: pp.referenceVideoPath, fileName: pp.referenceVideoName, includeTranscript: true },
            { source: 'quick-build' },
          )
          if (env.ok && env.data) {
            const enriched = await enrichReferenceAnalysis(ctx, env.data)
            refAnalysisCache.set(pp.referenceVideoPath, enriched)
            run.referenceAnalysis = enriched
            extraNotes.push(enriched.summary)
          } else {
            extraNotes.push(`参考视频解析失败（${String(env.error?.message || '格式异常').slice(0, 40)}），将按标准快节奏复刻`)
          }
        }
      } else if (pp.referenceUrl) {
        extraNotes.push(`已记录参考链接（外部平台直链无法直接抓帧，建议上传本地 MP4 以精确拆解切镜与配色）`)
      }
    }

    // Real saved template loading for 'viral_template' track
    if (pp?.track === 'viral_template' && pp.customTemplateId) {
      const tpl = getTemplate(pp.customTemplateId, { recordUse: true })
      if (tpl) {
        run.loadedTemplateName = tpl.name
        extraNotes.push(
          `已加载模板「${tpl.name}」${tpl.codeAnim?.styleId ? `（绑定动效 ${tpl.codeAnim.styleId}）` : ''}${tpl.steps.length ? `· ${tpl.steps.length} 个步骤` : ''}`,
        )
      } else {
        extraNotes.push(`未找到模板 ID「${pp.customTemplateId}」，将由 AI 导演自动匹配母版`)
      }
    }

    const assetDesc = run.companySnapshot.hasDigitalHuman
      ? `已配数字人「${run.companySnapshot.avatarName}」${run.companySnapshot.hasVoice ? `与音色「${run.companySnapshot.voiceName}」` : ''}，5 套母版全可选`
      : '无数字人形象，自动从纯代码动画母版（T1–T3）中择优'
    setStep(run, 1, {
      status: 'done',
      detail: [
        `${run.companySnapshot.name} · ${assetDesc}`,
        run.hotTopicsUsed.length ? `读取 ${run.hotTopicsUsed.length} 条近期热点` : '',
        ...extraNotes,
      ].filter(Boolean).join(' · '),
    })
  }

  function extractTopicSeedKeywords(space: any, userTopic: string): string[] {
    const seeds: string[] = []
    const cleanTopic = String(userTopic || '').replace(/[\r\n]+/g, ' ').trim()
    if (cleanTopic) {
      seeds.push(cleanTopic.slice(0, 24))
      const tokens = cleanTopic
        .split(/[\s,，、。！？!?/|；;：:（）()【】\[\]]+/)
        .map(s => s.trim())
        .filter(s => s.length >= 2)
      for (const tk of tokens) seeds.push(tk.slice(0, 16))
      if (tokens.length >= 2) {
        seeds.push((tokens[0] + tokens[1]).slice(0, 18))
      }
    }
    const brief = space?.brief || {}
    const companyFields = [brief.business, brief.products, brief.industry, brief.positioning]
      .map(v => String(v || '').replace(/[\r\n]+/g, ' ').trim())
      .filter(Boolean)
    if (!cleanTopic) {
      for (const cf of companyFields) {
        const parts = cf.split(/[，,、。；;\s/|]+/).map(s => s.trim()).filter(s => s.length >= 2 && s.length <= 16)
        for (const p of parts.slice(0, 2)) seeds.push(p)
      }
      if (space?.name && space.name !== '默认') seeds.push(String(space.name).trim().slice(0, 16))
    } else if (companyFields[0]) {
      const firstBiz = companyFields[0].split(/[，,、。；;\s/|]+/).map(s => s.trim()).find(s => s.length >= 2 && s.length <= 12)
      if (firstBiz) seeds.push(firstBiz)
    }
    return Array.from(new Set(seeds.map(s => s.trim()).filter(s => s.length >= 2))).slice(0, 6)
  }

  function extractHotPhrasesFromHits(hits: Array<{ title?: string; snippet?: string }>, seed: string, topicTokens: string[]): string[] {
    const noiseRe = /(阅兵|环球网|新京报|荔枝网|热播视频|完整视频|视频频道|影视|电视剧|电影|首页|官网|百度百科|搜狐|网易|腾讯网|新浪)/
    const coreTokens = topicTokens.filter(t => t.length >= 2 && !['视频', '抖音', '小红书', '热门', '热点', '选题', '怎么', '如何'].includes(t))
    const matchesCore = (s: string) => {
      if (!coreTokens.length) return true
      const low = s.toLowerCase()
      return coreTokens.some(tk => low.includes(tk))
    }
    const phrases: string[] = []
    for (const h of hits) {
      const raw = `${h.title || ''} ${h.snippet || ''}`
      const hashMatches = raw.match(/#([\u4e00-\u9fa5A-Za-z0-9]{2,14})/g) || []
      for (const hm of hashMatches) {
        const clean = hm.replace(/^#/, '').trim()
        if (clean && !noiseRe.test(clean) && matchesCore(clean)) phrases.push(clean)
      }
      const titleParts = String(h.title || '')
        .replace(/[【】\[\]（）()《》「」"'“”]/g, ' ')
        .split(/[|丨—\-_,，。！？!?：:;；\s]+/)
        .map(s => s.trim())
        .filter(s => s.length >= 4 && s.length <= 14 && !noiseRe.test(s) && matchesCore(s))
      for (const tp of titleParts.slice(0, 2)) phrases.push(tp)
    }
    if (seed.trim().length >= 2) phrases.unshift(seed.trim())
    return Array.from(new Set(phrases)).slice(0, 10)
  }

  type PlatformSearchTrace = UnifiedPluginSearchTrace

  function dedupeKeywords(list: string[], limit = 8): string[] {
    const out: string[] = []
    const seen = new Set<string>()
    for (const raw of list) {
      const kw = String(raw || '').replace(/^#+/, '').replace(/\s+/g, ' ').trim()
      if (kw.length < 2 || kw.length > 16) continue
      const norm = kw.replace(/\s+/g, '').toLowerCase()
      if (!norm || seen.has(norm)) continue
      seen.add(norm)
      out.push(kw)
      if (out.length >= limit) break
    }
    return out
  }

  async function deriveSearchKeywordsWithAi(
    space: any,
    userTopic: string,
    onProgress?: (p: { percent?: number; stage?: string; detail?: string; log?: { text: string; status: 'running' | 'done' | 'warn' | 'error' } }) => void,
  ): Promise<{
    keywords: string[]
    source: 'ai' | 'fallback'
    model?: string
    provider?: string
    error?: string
  }> {
    const fallback = dedupeKeywords(extractTopicSeedKeywords(space, userTopic), 6)
    const modelInfo = defaultModelInfo(ctx)
    if (!modelInfo) {
      onProgress?.({
        percent: 82,
        stage: '未检测到可用 AI 模型，已降级为本地拆词',
        detail: '请检查系统默认模型或 ~/.dsh/digital-human-studio.json 配置',
        log: { text: '未检测到可用 AI 模型配置，降级使用本地拆词', status: 'warn' },
      })
      return {
        keywords: fallback,
        source: 'fallback',
        error: '未检测到可用 AI 模型配置（请检查系统模型或 ~/.dsh/digital-human-studio.json 中的小葱 API 配置）',
      }
    }
    const cleanTopic = String(userTopic || '').replace(/[\r\n]+/g, ' ').trim()
    const brief = space?.brief || {}
    const biz = [brief.business, brief.products, brief.industry].filter(Boolean).join('；').slice(0, 160)
    onProgress?.({
      percent: 42,
      stage: `正在请求 AI 模型（${modelInfo.model}）生成搜索关键词…`,
      detail: `围绕「${cleanTopic || space?.name || '公司业务'}」衍生 4~6 个精准短关键词（若遇通道异常将自动切换备选模型）`,
      log: { text: `正在调用 AI 模型（${modelInfo.model}）生成搜索关键词…`, status: 'running' },
    })
    try {
      const res = await callModel(ctx, {
        system: 'You are a short-form video content marketing assistant. Generate 4 to 6 concise Simplified Chinese search keywords (2 to 10 Chinese characters each, no # symbol, no duplicates, first item is the most accurate core phrase) based on the user topic and business profile. Return strictly valid JSON only: {"keywords":["core phrase","phrase 2","phrase 3","phrase 4"]}',
        user: `Primary topic: ${cleanTopic || '(not provided, derive from business profile)'}\nBusiness profile: ${biz || space?.name || 'Commercial services'}`,
        maxTokens: 260,
        taskKey: 'topic',
      })
      const parsed = extractJson(res.text) as any
      const kws = dedupeKeywords(Array.isArray(parsed?.keywords) ? parsed.keywords : [], 6)
      if (kws.length) {
        onProgress?.({
          percent: 88,
          stage: `AI 已生成 ${kws.length} 个去重关键词`,
          detail: `模型：${res.model || modelInfo.model}`,
          log: { text: `AI（${res.model || modelInfo.model}）成功返回 ${kws.length} 个关键词：${kws.join('、')}`, status: 'done' },
        })
        return {
          keywords: kws,
          source: 'ai',
          model: res.model || modelInfo.model,
          provider: res.provider || modelInfo.provider,
        }
      }
      onProgress?.({
        percent: 86,
        stage: 'AI 未返回有效关键词，降级为本地拆词',
        detail: '已保留基础关键词供继续使用',
        log: { text: 'AI 返回结果未解析出有效关键词，已降级为本地拆词', status: 'warn' },
      })
      return {
        keywords: fallback,
        source: 'fallback',
        model: res.model || modelInfo.model,
        provider: res.provider || modelInfo.provider,
        error: 'AI 返回结果中未解析出有效关键词，已降级为本地拆词',
      }
    } catch (err: any) {
      const msg = String(err?.message || err || '未知错误')
      onProgress?.({
        percent: 86,
        stage: 'AI 接口调用失败，已降级为本地拆词',
        detail: msg.slice(0, 120),
        log: { text: `AI 调用失败，已降级为本地拆词（${msg.slice(0, 60)}）`, status: 'error' },
      })
      return {
        keywords: fallback,
        source: 'fallback',
        model: modelInfo.model,
        provider: modelInfo.provider,
        error: `AI 接口调用失败：${msg}`,
      }
    }
  }

  function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
    return new Promise<T>((resolvePromise, rejectPromise) => {
      const timer = setTimeout(() => rejectPromise(new Error(`${label}超时`)), ms)
      promise.then(
        val => { clearTimeout(timer); resolvePromise(val) },
        err => { clearTimeout(timer); rejectPromise(err) },
      )
    })
  }

  async function collectRealTopicResearch(
    space: any,
    userTopic: string,
    preferredKeywords: string[] = [],
    options: {
      skipLiveCrawl?: boolean
      forceRefresh?: boolean
      timeRange?: '1h' | '1d' | '3d' | '7d'
      onProgress?: (p: { percent?: number; stage?: string; detail?: string; log?: { text: string; status: 'running' | 'done' | 'warn' | 'error' } }) => void
    } = {},
  ): Promise<{
    seedKeywords: string[]
    searchKeywords: string[]
    viralVideos: Array<{
      title: string
      platform: string
      metric?: string
      url?: string
      awemeId?: string
      author?: string
      diggCount?: number
      heat?: number
      publishDate?: string
      playUrl?: string
      boardLabels?: string[]
      playCount?: string
      fansCount?: string
      viralRatio?: string
      finishRate?: string
      followGain?: string
      matchedKeyword?: string
      matchedKeywords?: string[]
    }>
    hotBoards?: Partial<Record<'total' | 'low_fan' | 'high_finish' | 'high_follow' | 'high_like', any[]>>
    timeRange?: '1h' | '1d' | '3d' | '7d'
    webHits: Array<{ title: string; snippet?: string; url?: string }>
    sourcesUsed: string[]
    platformTrace: PlatformSearchTrace[]
  }> {
    const spaceId = String(space?.id || 'default')
    const cleanTopic = String(userTopic || '').replace(/[\r\n]+/g, ' ').trim()
    const cleanPreferred = preferredKeywords.map(k => String(k || '').trim()).filter(k => k.length >= 2)
    const seedKeywords = cleanPreferred.length > 0
      ? dedupeKeywords(cleanPreferred, 6)
      : (options.skipLiveCrawl
          ? dedupeKeywords(extractTopicSeedKeywords(space, cleanTopic), 6)
          : (await deriveSearchKeywordsWithAi(space, cleanTopic)).keywords)
    const topicTokens = cleanTopic
      ? Array.from(new Set(
          cleanTopic
            .toLowerCase()
            .split(/[\s,，、。！？!?/|；;：:（）()【】\[\]]+/)
            .map(s => s.trim())
            .filter(s => s.length >= 2),
        ))
      : []

    const isRelevantToUserTopic = (text: string): boolean => {
      if (!topicTokens.length) return true
      const low = text.toLowerCase()
      return topicTokens.some(tk => low.includes(tk))
    }

    const searchKeywords: string[] = []
    const viralVideos: Array<{
      title: string
      platform: string
      metric?: string
      url?: string
      awemeId?: string
      author?: string
      diggCount?: number
      heat?: number
      publishDate?: string
      playUrl?: string
      boardLabels?: string[]
      playCount?: string
      fansCount?: string
      viralRatio?: string
      finishRate?: string
      followGain?: string
      matchedKeyword?: string
      matchedKeywords?: string[]
    }> = []
    const webHits: Array<{ title: string; snippet?: string; url?: string }> = []
    const sourcesUsed: string[] = []
    const platformTrace: PlatformSearchTrace[] = []

    for (const pk of cleanPreferred) {
      searchKeywords.push(pk)
    }

    const effectiveSeeds = cleanPreferred.length > 0 ? cleanPreferred : seedKeywords
    const primarySeed = effectiveSeeds[0] || cleanTopic || ''
    const activeSeeds = Array.from(new Set(effectiveSeeds.map(s => s.trim()).filter(Boolean))).slice(0, 6)
    const seedsDisplay = activeSeeds.join('、') || primarySeed
    const hotboardQuery = effectiveSeeds.slice(0, 2).join(' ') || primarySeed

    const formatDiggMetric = (n: number): string => {
      if (!Number.isFinite(n) || n <= 0) return ''
      if (n >= 10000) return `${(n / 10000).toFixed(2).replace(/\.?0+$/, '')}w赞`
      return `${Math.round(n)}赞`
    }

    // 0. 优先走抖音热点宝（视频总榜 / 低粉爆款 / 高完播率 / 高涨粉率 / 高点赞率 5 榜混合，免费直采）
    const activeTimeRange = options.timeRange || '7d'
    const timeRangeLabelMap: Record<'1h' | '1d' | '3d' | '7d', string> = {
      '1h': '近1小时',
      '1d': '近1天',
      '3d': '近3天',
      '7d': '近7天',
    }
    let hotBoards: Partial<Record<'total' | 'low_fan' | 'high_finish' | 'high_follow' | 'high_like', any[]>> | undefined
    let primaryHotSucceeded = false
    if (!options.skipLiveCrawl && primarySeed) {
      options.onProgress?.({
        percent: 20,
        stage: activeSeeds.length > 1
          ? `正在按 ${activeSeeds.length} 个关键词检索抖音热点宝（5 榜混合）…`
          : '正在检索抖音热点宝（5 榜混合：视频总榜 / 低粉爆款 / 高完播 / 高涨粉 / 高点赞）…',
        detail: `搜索词：「${seedsDisplay}」· ${timeRangeLabelMap[activeTimeRange]}多榜分类检索`,
        log: { text: `正在检索抖音热点宝 5 榜数据（${activeSeeds.length > 1 ? `共 ${activeSeeds.length} 个词：` : '关键词：'}「${seedsDisplay}」· ${timeRangeLabelMap[activeTimeRange]}）…`, status: 'running' },
      })
      const dyHotRes = await executeSearchPlugin({
        pluginId: 'dy_hot',
        spaceId,
        spaceName: space?.name,
        brief: space?.brief,
        query: primarySeed,
        queries: activeSeeds.length ? activeSeeds : [primarySeed],
        timeRange: activeTimeRange,
        forceRefresh: options.forceRefresh,
      })
      for (const kw of dyHotRes.keywords) searchKeywords.push(kw)
      for (const v of dyHotRes.viralVideos) viralVideos.push(v)
      if (dyHotRes.hotBoards) hotBoards = dyHotRes.hotBoards
      if (dyHotRes.sourceTag) sourcesUsed.push(dyHotRes.sourceTag)
      platformTrace.push(dyHotRes.trace)
      if (dyHotRes.viralVideos.length > 0) {
        primaryHotSucceeded = true
        const fromCache = Boolean(dyHotRes.trace?.note?.includes('命中 2 小时缓存'))
        options.onProgress?.({
          percent: 90,
          stage: fromCache ? '命中 2 小时关键词缓存，已秒开加载' : '抖音热点宝 5 榜分类检索完成',
          detail: `命中 ${dyHotRes.viralVideos.length} 条多榜视频（${timeRangeLabelMap[activeTimeRange]}）${dyHotRes.keywords.length ? ` · ${dyHotRes.keywords.length} 个关联词` : ''}`,
          log: { text: `抖音热点宝（${timeRangeLabelMap[activeTimeRange]}）：命中 ${dyHotRes.viralVideos.length} 条热门视频${fromCache ? '（2 小时缓存秒开）' : ''}`, status: 'done' },
        })
      } else {
        options.onProgress?.({
          percent: 45,
          stage: '抖音热点宝未命中，正在自动切换小葱云端爆款接口兜底…',
          detail: dyHotRes.trace.note || '未获取到热点视频，启用云端 API 兜底',
          log: { text: `抖音热点宝未命中（${dyHotRes.trace.note || '登录态未就绪或无结果'}），自动启用小葱云端 API 兜底…`, status: 'warn' },
        })
      }
    }

    // 0.5 兜底：仅当抖音热点宝未授权/过期/风控/无数据时，自动回退小葱云端爆款接口
    let cloudSucceeded = false
    if (!options.skipLiveCrawl && primarySeed && !primaryHotSucceeded) {
      const xApi = readXiaocongApiConfig()
      if (xApi?.baseUrl && xApi?.token) {
        const apiRoot = xApi.baseUrl.replace(/\/+$/, '').replace(/\/v1$/i, '')
        const queryList = (activeSeeds.length ? activeSeeds : [primarySeed]).slice(0, 4)
        options.onProgress?.({
          percent: 52,
          stage: '正在通过小葱云端爆款接口（兜底）检索抖音高赞视频…',
          detail: `搜索词：「${queryList.join('、')}」· 自动按点赞排序并计算热度`,
          log: { text: `正在调用小葱云端热搜接口（兜底）搜索「${queryList.join('、')}」…`, status: 'running' },
        })
        try {
          const headers: Record<string, string> = {
            Authorization: `Bearer ${xApi.token}`,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          }
          const settled = await Promise.allSettled(
            queryList.map(async kw => {
              const ctrl = new AbortController()
              const timer = setTimeout(() => ctrl.abort(), 22_000)
              try {
                const r = await fetch(`${apiRoot}/v1/xiaocong/hotspot/douyin/video-search`, {
                  method: 'POST',
                  headers,
                  body: JSON.stringify({ keyword: kw, sort_type: '1', publish_time: '180', days: 30, limit: 10 }),
                  signal: ctrl.signal,
                })
                if (!r.ok) return null
                const data = await r.json() as any
                return { kw, data }
              } finally {
                clearTimeout(timer)
              }
            }),
          )
          const rawItems: any[] = []
          const guideWords: string[] = []
          let anyCached = false
          for (const s of settled) {
            if (s.status !== 'fulfilled' || !s.value?.data?.success) continue
            const { kw, data } = s.value
            if (data.cached) anyCached = true
            if (Array.isArray(data.items)) {
              for (const it of data.items) {
                rawItems.push({ ...it, _matchedKeywords: [kw] })
              }
            }
            if (Array.isArray(data.guide_search_words)) {
              for (const gw of data.guide_search_words) {
                const w = String(gw || '').trim()
                if (w.length >= 2) guideWords.push(w)
              }
            }
          }
          const seenAweme = new Map<string, any>()
          const deduped: any[] = []
          for (const it of rawItems) {
            const key = String(it?.aweme_id || it?.title || '').trim()
            if (!key || !it?.title) continue
            const prev = seenAweme.get(key)
            if (prev) {
              prev._matchedKeywords = Array.from(new Set([...(prev._matchedKeywords || []), ...(it._matchedKeywords || [])]))
              continue
            }
            seenAweme.set(key, it)
            deduped.push(it)
          }
          deduped.sort((a, b) => Number(b?.digg_count || 0) - Number(a?.digg_count || 0))
          const topItems = deduped.slice(0, 20)
          if (topItems.length > 0) {
            const maxDigg = Math.max(1, ...topItems.map(it => Number(it?.digg_count || 0)))
            for (const it of topItems) {
              const digg = Number(it?.digg_count || 0)
              const heat = Math.max(1, Math.min(100, Math.round((digg / maxDigg) * 100)))
              const mkws = Array.isArray(it._matchedKeywords) ? it._matchedKeywords.filter(Boolean) : []
              viralVideos.push({
                platform: '抖音',
                title: String(it.title).trim(),
                metric: formatDiggMetric(digg),
                url: typeof it.share_url === 'string' && it.share_url.trim() ? it.share_url.trim() : undefined,
                awemeId: typeof it.aweme_id === 'string' ? it.aweme_id : undefined,
                author: typeof it.author === 'string' ? it.author : undefined,
                diggCount: digg,
                heat,
                publishDate: typeof it.publish_date === 'string' ? it.publish_date : undefined,
                playUrl: typeof it.play_url === 'string' ? it.play_url : undefined,
                matchedKeyword: mkws[0],
                matchedKeywords: mkws.length ? mkws : undefined,
              })
            }
            const uniqueGuide = Array.from(new Set(guideWords)).slice(0, 8)
            for (const gw of uniqueGuide) searchKeywords.push(gw)
            sourcesUsed.push('小葱云端爆款榜（兜底）')
            platformTrace.push({
              pluginId: 'dy_hot',
              platform: '小葱云端爆款榜（兜底）',
              query: queryList.join(' / '),
              status: 'ok',
              keywordCount: uniqueGuide.length,
              videoCount: topItems.length,
              note: anyCached ? '热点宝未命中，云端缓存兜底返回' : '热点宝未命中，云端实时兜底返回',
            })
            options.onProgress?.({
              percent: 90,
              stage: '小葱云端爆款榜（兜底）检索完成',
              detail: `命中 ${topItems.length} 条高赞视频${uniqueGuide.length ? ` · ${uniqueGuide.length} 个关联词` : ''}${anyCached ? '（云端缓存秒出）' : ''}`,
              log: { text: `小葱云端爆款榜（兜底）：命中 ${topItems.length} 条高赞视频${anyCached ? '（缓存命中）' : ''}`, status: 'done' },
            })
            cloudSucceeded = true
          } else {
            platformTrace.push({
              pluginId: 'dy_hot',
              platform: '小葱云端爆款榜（兜底）',
              query: queryList.join(' / '),
              status: 'empty',
              keywordCount: 0,
              videoCount: 0,
              note: '云端兜底暂未命中，继续尝试其余本地采集插件',
            })
          }
        } catch (err: any) {
          platformTrace.push({
            pluginId: 'dy_hot',
            platform: '小葱云端爆款榜（兜底）',
            query: primarySeed,
            status: 'error',
            keywordCount: 0,
            videoCount: 0,
            note: `云端兜底接口暂不可用（${String(err?.message || '超时').slice(0, 40)}），继续尝试其余本地插件`,
          })
        }
      }
    }

    // 1. Unified live plugin calls in parallel (仅在热点宝与云端兜底均未命中时运行其余本地采集插件)
    if (!options.skipLiveCrawl && primarySeed && !primaryHotSucceeded && !cloudSucceeded) {
      const remainingPlugins = ALL_SEARCH_PLUGIN_IDS.filter(id => id !== 'dy_hot')
      const totalTasks = remainingPlugins.length + 1
      let finishedTasks = 0
      options.onProgress?.({
        percent: 58,
        stage: `正在并发检索其余平台实时热点（0/${totalTasks}）…`,
        detail: `搜索词：「${primarySeed}」· 已授权平台将自动实时抓取，未授权平台自动跳过`,
        log: { text: `开始并发搜索「${primarySeed}」（共 ${totalTasks} 个数据源）`, status: 'running' },
      })

      const reportTaskDone = (label: string, status: 'done' | 'warn' | 'error', msg: string) => {
        finishedTasks += 1
        const pct = Math.min(88, 58 + Math.round((finishedTasks / totalTasks) * 30))
        options.onProgress?.({
          percent: pct,
          stage: `正在并发检索其余平台实时热点（${finishedTasks}/${totalTasks}）…`,
          detail: `${label}：${msg}`,
          log: { text: `${label}：${msg}`, status },
        })
      }

      const tasks: Promise<void>[] = []

      for (const pluginId of remainingPlugins) {
        const query = pluginId === 'dy_index' ? primarySeed : hotboardQuery
        tasks.push((async () => {
          const res = await executeSearchPlugin({
            pluginId,
            spaceId,
            spaceName: space?.name,
            brief: space?.brief,
            query,
          })
          for (const kw of res.keywords) searchKeywords.push(kw)
          for (const v of res.viralVideos) viralVideos.push(v)
          if (res.sourceTag) sourcesUsed.push(res.sourceTag)
          platformTrace.push(res.trace)
          if (res.trace.status === 'ok') {
            reportTaskDone(res.trace.platform, 'done', `命中 ${res.trace.keywordCount} 个热词 / ${res.trace.videoCount} 条热门内容`)
          } else if (res.trace.status === 'missing_cookie' || res.trace.status === 'cookie_expired' || res.trace.status === 'captcha_required') {
            reportTaskDone(res.trace.platform, 'warn', `已跳过（${res.trace.note || '未授权或登录态失效'}）`)
          } else if (res.trace.status === 'empty') {
            reportTaskDone(res.trace.platform, 'warn', res.trace.note || '暂未命中高相关条目')
          } else {
            reportTaskDone(res.trace.platform, 'error', res.trace.note || '请求异常')
          }
        })())
      }

      // 全网实时搜索兜底补充
      tasks.push((async () => {
        const queries = [
          `${primarySeed} 抖音 爆款 短视频 热点`,
          `${primarySeed} 短视频 热门 选题 痛点`,
        ]
        const settled = await Promise.allSettled(queries.map(q => searchPublic(q)))
        let webCount = 0
        const noiseWebRe = /(阅兵|环球网|新京报|荔枝网|热播视频|视频频道_)/
        for (const s of settled) {
          if (s.status !== 'fulfilled') continue
          for (const hit of s.value.slice(0, 4)) {
            if (!hit.title) continue
            if (noiseWebRe.test(hit.title)) continue
            if (topicTokens.length && !isRelevantToUserTopic(`${hit.title} ${hit.snippet || ''}`)) continue
            webHits.push({ title: hit.title.slice(0, 64), snippet: hit.snippet?.slice(0, 120), url: hit.url })
            webCount += 1
          }
        }
        let kwCount = 0
        if (webCount > 0) {
          const extracted = extractHotPhrasesFromHits(webHits, cleanTopic || primarySeed, topicTokens)
          for (const kw of extracted) { searchKeywords.push(kw); kwCount += 1 }
          sourcesUsed.push('全网实时热搜')
        }
        platformTrace.push({
          pluginId: 'web',
          platform: '全网实时热搜',
          query: primarySeed,
          status: webCount > 0 ? 'ok' : 'empty',
          keywordCount: kwCount,
          videoCount: webCount,
          note: webCount > 0 ? undefined : '全网搜索未命中高相关条目',
        })
        reportTaskDone(
          '全网实时热搜',
          webCount > 0 ? 'done' : 'warn',
          webCount > 0 ? `命中 ${kwCount} 个热词 / ${webCount} 条热议结果` : '未命中高相关条目',
        )
      })())

      await Promise.allSettled(tasks)
      options.onProgress?.({
        percent: 92,
        stage: '正在汇总并去重各平台热点结果…',
        detail: `已收集 ${viralVideos.length} 条热门内容与 ${searchKeywords.length} 条候选热词`,
        log: { text: '正在汇总去重各平台热词与爆款参考…', status: 'running' },
      })
    }

    // 2. Also read relevant local cached hot research / Douyin index / industry hotboard
    try {
      const tasks = loadHotResearchTasks(spaceId) || []
      let hitAny = false
      for (const task of tasks.slice(0, 3)) {
        for (const w of (task?.data?.contentWords || []).slice(0, 5)) {
          const kw = String(w?.word || '').trim()
          if (kw && isRelevantToUserTopic(kw)) { searchKeywords.push(kw); hitAny = true }
        }
        for (const t of (task?.data?.tags || []).slice(0, 4)) {
          const tg = String(t?.name || t?.tag || '').trim()
          if (tg && isRelevantToUserTopic(tg)) { searchKeywords.push(tg); hitAny = true }
        }
        const rawVids = [
          ...(Array.isArray(task?.data?.lowFanVideos) ? task.data.lowFanVideos : []),
          ...(Array.isArray(task?.data?.highFinishVideos) ? task.data.highFinishVideos : []),
          ...(Array.isArray(task?.data?.videos) ? task.data.videos : []),
        ]
        for (const v of rawVids.slice(0, 6)) {
          const title = String(v?.title || v?.desc || '').trim()
          if (!title || !isRelevantToUserTopic(title)) continue
          const likes = Number(v?.likeCount || v?.diggCount || 0)
          const plays = Number(v?.playCount || 0)
          const metric = plays > 0 ? `播放 ${plays >= 10000 ? `${(plays / 10000).toFixed(1)}w` : plays}` : (likes > 0 ? `赞 ${likes >= 10000 ? `${(likes / 10000).toFixed(1)}w` : likes}` : undefined)
          viralVideos.push({ title: title.slice(0, 60), platform: '抖音热点', metric, url: typeof v?.url === 'string' ? v.url : undefined })
          hitAny = true
        }
      }
      if (hitAny) sourcesUsed.push('抖音热点调研')
    } catch { /* ignore */ }

    if (options.skipLiveCrawl) {
      try {
        const idxSnap = loadDouyinIndex(spaceId)
        if (idxSnap) {
          for (const rk of (idxSnap.relatedKeywords || []).slice(0, 8)) {
            const kw = String(rk?.word || '').trim()
            if (kw && isRelevantToUserTopic(kw)) searchKeywords.push(kw)
          }
          for (const hv of (idxSnap.hotVideos || []).slice(0, 5)) {
            const title = String(hv?.title || '').trim()
            if (!title || !isRelevantToUserTopic(title)) continue
            const likes = Number(hv?.likedCount || 0)
            viralVideos.push({
              title: title.slice(0, 60),
              platform: '抖音指数',
              metric: likes > 0 ? `赞 ${likes >= 10000 ? `${(likes / 10000).toFixed(1)}w` : likes}` : undefined,
              url: typeof hv?.url === 'string' ? hv.url : undefined,
            })
          }
        }
      } catch { /* ignore */ }
      for (const plat of ['dy', 'xhs'] as const) {
        try {
          const board = loadIndustryHotboard(spaceId, plat)
          if (!board) continue
          const platLabel = plat === 'dy' ? '抖音行业榜' : '小红书行业榜'
          for (const h of (board.hits || []).slice(0, 5)) {
            const title = String(h?.title || '').trim()
            if (!title || !isRelevantToUserTopic(title)) continue
            const likes = Number(h?.likedCount || h?.likes || 0)
            viralVideos.push({
              title: title.slice(0, 60),
              platform: platLabel,
              metric: likes > 0 ? `赞 ${likes >= 10000 ? `${(likes / 10000).toFixed(1)}w` : likes}` : undefined,
              url: typeof h?.url === 'string' ? h.url : undefined,
            })
          }
        } catch { /* ignore */ }
      }
    }

    if (searchKeywords.length < 4) {
      for (const sk of seedKeywords) searchKeywords.push(sk)
      if (primarySeed) {
        searchKeywords.push(`${primarySeed}避坑`, `${primarySeed}实操`, `${primarySeed}最新玩法`)
      }
    }

    const uniqKeywords = Array.from(new Set(searchKeywords.map(s => s.trim()).filter(s => s.length >= 2))).slice(0, 14)
    const seenVid = new Map<string, (typeof viralVideos)[number]>()
    const uniqVideos: typeof viralVideos = []
    for (const v of viralVideos) {
      const key = v.title.slice(0, 24)
      const prev = seenVid.get(key)
      if (prev) {
        const mergedKws = Array.from(new Set([...(prev.matchedKeywords || []), ...(v.matchedKeywords || [])]))
        if (mergedKws.length) {
          prev.matchedKeywords = mergedKws
          prev.matchedKeyword = prev.matchedKeyword || mergedKws[0]
        }
        continue
      }
      seenVid.set(key, v)
      uniqVideos.push(v)
      if (uniqVideos.length >= 30) break
    }
    const seenWeb = new Set<string>()
    const uniqWeb = webHits.filter(w => {
      const key = w.title.slice(0, 24)
      if (seenWeb.has(key)) return false
      seenWeb.add(key)
      return true
    }).slice(0, 5)

    return {
      seedKeywords,
      searchKeywords: uniqKeywords,
      viralVideos: uniqVideos,
      hotBoards,
      timeRange: activeTimeRange,
      webHits: uniqWeb,
      sourcesUsed: Array.from(new Set(sourcesUsed)),
      platformTrace,
    }
  }

  async function executeStep2(run: QuickBuildRun) {
    setStep(run, 2, { status: 'running', error: undefined, detail: '正在结合公司档案与实时热搜生成候选选题…' })
    const space = findSpace(run.spaceId)
    const hasBrief = Boolean(space && briefHasContent(space.brief))
    const briefText = hasBrief && space ? formatBriefForPrompt(space.name, space.id, space.brief) : run.companyName
    const knowledge = recentKnowledgeText(run.spaceId).slice(0, 600)
    const userTopic = run.topicInput.trim()
    const ref = run.productionPlan?.track === 'clone' ? run.referenceAnalysis : undefined
    const isRewriteOriginal = Boolean(ref && run.productionPlan?.cloneCopyMode === 'rewrite_original')
    const refTranscriptText = String(ref?.transcript?.text || '').trim()
    const refSd = ref?.scriptDeconstruction
    const refSdOk = Boolean(refSd && refSd.status === 'ok')
    const cleanRefStem = ref ? ref.fileName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() : ''
    const refFirstLine = refTranscriptText
      ? (refTranscriptText.split(/[。！？!?\n]/).map(s => s.trim()).find(s => s.length >= 4) || refTranscriptText).slice(0, 36)
      : ''
    const revNote = run.lastRevision && run.lastRevision.target <= 2
      ? `\n用户打回意见：${run.lastRevision.feedback}\n修改动作：${run.lastRevision.actions.join('；')}`
      : ''

    const research = isRewriteOriginal
      ? { searchKeywords: [], viralVideos: [], webHits: [], sourcesUsed: [] }
      : await collectRealTopicResearch(space, userTopic)
    if (research.searchKeywords.length) {
      run.hotTopicsUsed = Array.from(new Set([...research.searchKeywords, ...run.hotTopicsUsed])).slice(0, 8)
    }

    type RawCandidate = {
      id: string
      title: string
      angle: string
      hotSource: string
      hook: string
      keyPoints: string[]
      searchKeyword?: string
      viralRef?: string
      recommended?: boolean
    }

    let parsedCandidates: RawCandidate[] = []
    if (defaultModelInfo(ctx)) {
      try {
        const refContextLines: string[] = []
        if (ref) {
          refContextLines.push(`对标爆款视频：${ref.fileName}（时长 ${ref.durationSec} 秒 · ${ref.pacingLabel}${ref.transcript?.speechRateLabel ? ` · 语速 ${ref.transcript.speechRateLabel}` : ''}）`)
          if (refSdOk && refSd) {
            refContextLines.push(`原片钩子类型：${refSd.hookType}`)
            if (refSd.hook3s) refContextLines.push(`原片前3秒开场：「${refSd.hook3s}」`)
            if (refSd.coreAngle) refContextLines.push(`原片切入角度：${refSd.coreAngle}`)
            if (refSd.structureFormula.length) refContextLines.push(`原片话术骨架：${refSd.structureFormula.join(' → ')}`)
            if (refSd.toneStyle) refContextLines.push(`原片语气风格：${refSd.toneStyle}`)
            if (refSd.ctaStyle) refContextLines.push(`原片收口方式：${refSd.ctaStyle}`)
          }
          if (refTranscriptText) {
            refContextLines.push(`原片完整口播逐字稿：\n${refTranscriptText.slice(0, 1800)}`)
          }
        }

        const researchBlockParts: string[] = []
        if (research.searchKeywords.length) {
          researchBlockParts.push(`真实搜索热词：${research.searchKeywords.join('、')}`)
        }
        if (research.viralVideos.length) {
          researchBlockParts.push(`真实热门视频/爆款笔记参考：\n${research.viralVideos.map((v, i) => `${i + 1}. [${v.platform}${v.metric ? `·${v.metric}` : ''}] ${v.title}`).join('\n')}`)
        }
        if (research.webHits.length) {
          researchBlockParts.push(`全网实时搜索结果：\n${research.webHits.map((w, i) => `${i + 1}. ${w.title}${w.snippet ? ` — ${w.snippet}` : ''}`).join('\n')}`)
        }
        const researchBlock = researchBlockParts.length
          ? `\n【真实检索到的热点、搜索词与爆款参考】\n${researchBlockParts.join('\n')}`
          : ''

        const res = isRewriteOriginal && ref
          ? await callModel(ctx, {
              system: '你是爆款短视频「原稿改写」选题策划。本次是【原稿改写（保留原话题）】模式：严禁套用任何公司档案、行业广告或外部热点，严禁更换原片主题！\n请严格围绕对标原片逐字稿，生成 3 个不同表达风格的改写方案供客户挑选（第 1 个为 AI 首推）：\n- 方案1：高保真去重润色版（最贴近原片节奏与结构，换词换句高原创度）\n- 方案2：强反差犀利钩子版（强化前 3 秒抓停刷力度，观点更直接）\n- 方案3：快节奏干货提炼版（信息密度更高，适合短平快完播）\n只输出合法 JSON，不要 markdown 代码块。格式：{"candidates":[{"title":"新标题(22字内)","angle":"改写方向说明(40字内)","hotSource":"对标原稿改写方向","hook":"前3秒开场钩子(36字内)","keyPoints":["要点1","要点2","要点3"],"recommended":true}]}',
              user: `${refContextLines.join('\n')}\n\n用户补充改写要求：${userTopic || '（无：严格保留原片话题与核心观点，给出 3 个不同力度的去重改写方案）'}${revNote}`,
              maxTokens: 1200,
              taskKey: 'topic',
            })
          : await callModel(ctx, {
              system: `你是资深短视频选题总监。请严格结合【公司档案】与【真实检索到的热点、搜索词与爆款参考】${ref ? '，并套用【对标爆款视频】的钩子手法与话术骨架' : ''}，给出 3 个差异化的高完播候选选题供客户挑选（第 1 个为 AI 综合推荐，标记 recommended: true）。\n要求：\n1. 每个候选选题必须明确对应检索到的真实热词、热门视频或行业痛点（填入 searchKeyword / viralRef / hotSource），严禁空洞泛泛而谈；\n2. 3 个候选的切入角度要拉开差异（例如：痛点避坑/反常识揭秘/政策或趋势红利/真实案例拆解）；\n3. 每个候选都要给出可直接开拍的 title(22字内)、angle(44字内)、hook(前3秒开场钩子,36字内)、keyPoints(3条)。\n只输出合法 JSON，不要 markdown 代码块或多余解释。格式：{"candidates":[{"title":"候选标题","angle":"核心切入角度","hotSource":"结合的真实热点/爆款/搜索词来源","searchKeyword":"对应高热搜索词(可选)","viralRef":"参考的热门视频或爆款方向(可选)","hook":"前3秒开场钩子","keyPoints":["要点1","要点2","要点3"],"recommended":true}]}`,
              user: `${refContextLines.length ? `${refContextLines.join('\n')}\n\n` : ''}公司档案：\n${briefText}\n${knowledge ? `近期业务资料：${knowledge}\n` : ''}${researchBlock}\n用户输入主题：${userTopic || '（留空：请结合公司档案与上方真实检索到的热词、热门视频，选出 3 个最值得拍的爆款选题让客户选）'}${revNote}`,
              maxTokens: 1400,
              taskKey: 'topic',
            })
        const parsed = extractJson(res.text)
        const rawList = Array.isArray(parsed?.candidates)
          ? parsed.candidates
          : (parsed?.title ? [parsed] : [])
        parsedCandidates = rawList
          .filter((c: any) => c && typeof c === 'object' && String(c.title || '').trim())
          .slice(0, 4)
          .map((c: any, idx: number) => ({
            id: `cand-${idx + 1}`,
            title: String(c.title || '').trim().slice(0, 36),
            angle: String(c.angle || '').trim().slice(0, 90),
            hotSource: String(c.hotSource || '').trim().slice(0, 100),
            hook: String(c.hook || '').trim().slice(0, 80),
            keyPoints: Array.isArray(c.keyPoints) && c.keyPoints.length
              ? c.keyPoints.map((x: any) => String(x).trim()).filter(Boolean).slice(0, 4)
              : ['开场直击痛点', '中段用事实或案例展开', '结尾明确行动引导'],
            searchKeyword: c.searchKeyword ? String(c.searchKeyword).trim().slice(0, 28) : undefined,
            viralRef: c.viralRef ? String(c.viralRef).trim().slice(0, 56) : undefined,
            recommended: idx === 0 || Boolean(c.recommended),
          }))
      } catch { /* fallback below */ }
    }

    if (parsedCandidates.length === 0) {
      if (isRewriteOriginal && ref) {
        const baseTitle = (refSdOk && refSd?.coreAngle) ? refSd.coreAngle.slice(0, 20) : (cleanRefStem || refFirstLine.slice(0, 18) || '对标原稿同款改写')
        const baseHook = (refSdOk && refSd?.hook3s) ? refSd.hook3s : (refFirstLine || `先说核心结论：关于「${baseTitle}」，这 3 点最关键。`)
        parsedCandidates = [
          {
            id: 'cand-1',
            title: `${baseTitle}（去重润色版）`,
            angle: `保留原片核心主题与叙事节奏，逐段换词换句做高原创度口语改写`,
            hotSource: `对标爆款「${ref.fileName}」原稿改写（保留原话题）`,
            hook: baseHook,
            keyPoints: (refSdOk && refSd?.structureFormula?.length) ? refSd.structureFormula.slice(0, 4) : ['开场抛出核心信息', '中段拆解关键细节', '结尾总结行动提示'],
            recommended: true,
          },
          {
            id: 'cand-2',
            title: `${baseTitle}：别等吃亏才看懂`,
            angle: `保留原片核心信息，强化前 3 秒反差感与犀利观点表达`,
            hotSource: `对标爆款「${ref.fileName}」强钩子改写版`,
            hook: `很多人还在按老办法做「${baseTitle.slice(0, 12)}」，其实规则早就变了。`,
            keyPoints: ['反常识开场抓停刷', '对比新旧变化给实据', '一句话收口留记忆点'],
          },
          {
            id: 'cand-3',
            title: `30 秒讲透：${baseTitle.slice(0, 14)}`,
            angle: `保留原片干货要点，压缩铺垫提速节奏，适合高完播快剪`,
            hotSource: `对标爆款「${ref.fileName}」快节奏干货版`,
            hook: `不绕弯子，30 秒把「${baseTitle.slice(0, 12)}」最关键的 3 件事说清。`,
            keyPoints: ['开门见山给结论', '分点提炼实操要点', '结尾提示收藏对照'],
          },
        ]
      } else {
        const kw1 = research.searchKeywords[0] || userTopic || run.hotTopicsUsed[0] || run.companyName
        const kw2 = research.searchKeywords[1] || research.webHits[0]?.title?.slice(0, 16) || `${kw1}避坑`
        const vid1 = research.viralVideos[0]
        const web1 = research.webHits[0]
        const baseTitle1 = userTopic || (vid1 ? `${kw1}：${vid1.title.slice(0, 16)}` : `${kw1}最容易踩的 3 个坑`)
        parsedCandidates = [
          {
            id: 'cand-1',
            title: baseTitle1.slice(0, 24),
            angle: `结合真实热词「${kw1}」与公司核心优势，直击目标客户最关心的问题`,
            hotSource: vid1 ? `参考${vid1.platform}热门视频「${vid1.title.slice(0, 24)}」` : (web1 ? `参考全网热议「${web1.title.slice(0, 24)}」` : `结合热词「${kw1}」与公司档案`),
            searchKeyword: kw1.slice(0, 20),
            viralRef: vid1?.title?.slice(0, 40),
            hook: `关于「${kw1.slice(0, 12)}」，90% 的人第一步就做错了。`,
            keyPoints: ['直击痛点建立反差', '用具体场景展示方案优势', '结尾明确行动引导'],
            recommended: true,
          },
          {
            id: 'cand-2',
            title: `${kw2.slice(0, 18)}：实测真话`,
            angle: `从用户真实踩坑与对比视角切入，用数据和结果建立信任`,
            hotSource: web1 ? `结合全网搜索热议「${web1.title.slice(0, 24)}」` : `结合行业搜索词「${kw2}」`,
            searchKeyword: kw2.slice(0, 20),
            hook: `花钱之前先看懂这 3 件事，能帮你少走一半弯路。`,
            keyPoints: ['拆解常见误区', '给出可直接照做的判断标准', '结尾引导评论/私信领清单'],
          },
          {
            id: 'cand-3',
            title: `为什么内行都在盯「${kw1.slice(0, 12)}」？`,
            angle: `从行业新变化与红利窗口切入，抢占当下搜索流量`,
            hotSource: research.sourcesUsed.length ? `综合${research.sourcesUsed.join(' / ')}检索结果` : '公司档案核心卖点',
            searchKeyword: kw1.slice(0, 20),
            hook: `最近发现一个明显变化：懂行的人都在悄悄布局这件事。`,
            keyPoints: ['点出当下新趋势变化', '结合自身业务讲落地方法', '结尾互动提问拉评论'],
          },
        ]
      }
    }

    if (!parsedCandidates.some(c => c.recommended) && parsedCandidates[0]) {
      parsedCandidates[0].recommended = true
    }
    const primary = parsedCandidates.find(c => c.recommended) || parsedCandidates[0]

    run.topicResult = {
      title: primary.title,
      angle: primary.angle,
      hotSource: primary.hotSource,
      hook: primary.hook,
      keyPoints: primary.keyPoints,
      selectedCandidateId: primary.id,
      candidates: parsedCandidates,
      researchEvidence: (research.searchKeywords.length || research.viralVideos.length || research.webHits.length)
        ? research
        : undefined,
    }
    saveRun(run)
  }

  async function executeStep3(run: QuickBuildRun) {
    setStep(run, 3, { status: 'running', error: undefined, detail: '正在由 AI 导演匹配最合适的视频母版、配音音色与背景音乐…' })
    const lib = readSpaceLibrary(spaceAssetRoot(run.spaceId))
    const voices = listVoiceOptions(lib.voices)
    const bgms = listBgmOptions()
    const pp = run.productionPlan
    const loadedTemplate: WorkflowTemplate | null = pp?.customTemplateId ? getTemplate(pp.customTemplateId) : null

    // Carry template's bound codeAnim styleId into productionPlan so Step 5 executes it
    if (loadedTemplate?.codeAnim?.styleId && pp && !pp.codeAnimStyleId) {
      pp.codeAnimStyleId = loadedTemplate.codeAnim.styleId
    }

    // Map legacy forceRoute / forceVisualStyle or Step 3 preselected track to templateId
    let forceTemplateId: QuickBuildTemplateId | undefined = run.lastRevision?.forceTemplateId
    if (!forceTemplateId) {
      if (run.lastRevision?.forceVisualStyle === 'news_typewriter') forceTemplateId = 'T1'
      else if (run.lastRevision?.forceVisualStyle === 'step_checklist') forceTemplateId = 'T2'
      else if (run.lastRevision?.forceVisualStyle === 'card_flow') forceTemplateId = 'T3'
      else if (run.lastRevision?.forceRoute === 'digital_human' && run.companySnapshot.hasDigitalHuman) forceTemplateId = 'T4'
      else if (run.lastRevision?.forceRoute === 'hybrid' && run.companySnapshot.hasDigitalHuman) forceTemplateId = 'T5'
      else if (run.lastRevision?.forceRoute === 'animation') forceTemplateId = 'T1'
      else if (pp?.forceTemplateId) {
        const validForDh = run.companySnapshot.hasDigitalHuman || ['T1', 'T2', 'T3'].includes(pp.forceTemplateId)
        if (validForDh) forceTemplateId = pp.forceTemplateId
      } else if (pp?.track === 'digital_human' && run.companySnapshot.hasDigitalHuman) {
        forceTemplateId = 'T4'
      } else if (pp?.track === 'clone' && run.referenceAnalysis) {
        if (run.referenceAnalysis.pacingStyle === 'fast_cut') forceTemplateId = 'T3'
        else if (run.referenceAnalysis.pacingStyle === 'medium_rhythm') forceTemplateId = 'T2'
      }
    }

    const forceAudioMode = run.lastRevision?.forceAudioMode || pp?.audioMode
    const trackHintParts: string[] = []
    if (pp?.track === 'clone') {
      if (run.referenceAnalysis) {
        trackHintParts.push(run.referenceAnalysis.summary)
      } else {
        trackHintParts.push(`用户选择「扒同款复刻」${pp.referenceVideoName ? `（参考视频：${pp.referenceVideoName}）` : ''}${pp.referenceUrl ? `（参考链接：${pp.referenceUrl}）` : ''}`)
      }
    } else if (pp?.track === 'viral_template') {
      if (loadedTemplate) {
        trackHintParts.push(`复用已保存模板「${loadedTemplate.name}」${loadedTemplate.description ? `（${loadedTemplate.description.slice(0, 60)}）` : ''}`)
      } else if (pp.customTemplateName) {
        trackHintParts.push(`用户预选了自定义模板「${pp.customTemplateName}」`)
      }
    } else if (pp?.track === 'animation') {
      if (pp.dynamicStoryboard) trackHintParts.push('用户选择「动态分镜组合」（AI 按分段生成多场景动效）')
      if (pp.codeAnimStyleId) trackHintParts.push(`用户指定代码动效风格 ${pp.codeAnimStyleId}${pp.codeAnimStyleName ? `（${pp.codeAnimStyleName}）` : ''}`)
    }
    const combinedFeedback = [run.lastRevision?.feedback, ...trackHintParts].filter(Boolean).join('；')

    const fastVoiceStudio = Boolean((run.preSynthesizedVoiceover || run.customCopy?.body?.trim()) && !run.lastRevision?.feedback)
    const plan: DirectorPlan = fastVoiceStudio
      ? (() => {
          const hasDh = run.companySnapshot.hasDigitalHuman || lib.avatars.length > 0
          const tplId: QuickBuildTemplateId = forceTemplateId || (hasDh ? 'T4' : 'T1')
          const tpl = getTemplateSpec(tplId)
          const audioMode: QuickBuildAudioMode = forceAudioMode
            || (tpl.route !== 'animation' ? 'voice_with_bgm' : 'voice_with_bgm')
          const pickedVoice = voices.find(v => v.voiceId === run.preSynthesizedVoiceover?.voiceId || v.id === run.preSynthesizedVoiceover?.voiceId)
            || voices[0]
          const pickedBgm = bgms[0]
          const defaultAv = lib.avatars.find(a => a.id === run.companySnapshot.avatarId) || lib.avatars[0]
          return {
            templateId: tpl.id,
            templateName: tpl.name,
            route: tpl.route,
            routeLabel: ROUTE_LABELS[tpl.route],
            reason: hasDh ? '已带上第 5 步配音，默认推荐数字人口播模板，可在页面直接切换形象与模板。' : '已带上第 5 步配音，可在页面直接切换动效模板与包装。',
            avatarId: tpl.route === 'animation' ? '' : (defaultAv?.id || run.companySnapshot.avatarId || ''),
            avatarName: tpl.route === 'animation' ? '' : (defaultAv?.name || run.companySnapshot.avatarName || ''),
            avatarModelCode: tpl.route === 'animation' ? '' : (defaultAv?.modelCode || run.companySnapshot.avatarModelCode || ''),
            palette: {
              theme: tpl.defaultTheme,
              accent: tpl.defaultAccent,
            },
            audio: {
              mode: audioMode,
              voiceOptionId: pickedVoice?.id || '',
              voiceId: run.preSynthesizedVoiceover?.voiceId || pickedVoice?.voiceId || '',
              voiceName: run.preSynthesizedVoiceover?.voiceName || pickedVoice?.name || '已合成配音',
              voiceInstruction: pickedVoice?.instruction || '自然口播语气，清晰流畅。',
              bgmId: audioMode === 'voice_only' ? '' : (pickedBgm?.id || ''),
              bgmName: audioMode === 'voice_only' ? '无背景音乐' : (pickedBgm?.name || ''),
              bgmPath: audioMode === 'voice_only' ? '' : (pickedBgm?.path || ''),
              bgmVolume: audioMode === 'bgm_only' ? 0.55 : 0.16,
            },
            pacing: 'medium',
            outputSpec: tpl.outputSpec,
            spec: `${tpl.id} · ${AUDIO_MODE_LABELS[audioMode]}`,
          }
        })()
      : await runAiDirector(ctx, {
          companyName: run.companyName,
          hasDigitalHuman: run.companySnapshot.hasDigitalHuman,
          avatarName: run.companySnapshot.avatarName,
          preferredVoiceId: run.companySnapshot.voicePassportId || run.companySnapshot.voiceId,
          topicInput: run.topicInput,
          topicTitle: run.topicResult?.title || run.topicInput || run.companyName,
          topicAngle: run.topicResult?.angle || '',
          voices,
          bgms,
          revisionFeedback: combinedFeedback || undefined,
          forceTemplateId,
          forceAudioMode,
        })

    // Apply user's Step 3 preselected visual preset / font / BGM cleanly
    if (pp?.presetId) {
      const pickedPreset = listPublicAssetsByCategory('presets').find(p => p.id === pp.presetId)
      if (pickedPreset?.preset) {
        plan.palette.accent = pickedPreset.preset.accent || plan.palette.accent
        plan.publicAssets = {
          ...(plan.publicAssets || {}),
          presetId: pickedPreset.id,
          presetName: pickedPreset.name,
          customPalette: {
            bg: pickedPreset.preset.bg,
            surface: pickedPreset.preset.surface,
            text: pickedPreset.preset.text,
            accent: pickedPreset.preset.accent,
          },
        }
      }
    } else if (run.referenceAnalysis) {
      // Apply real extracted color palette from the reference video when no manual preset overrides it
      const ref = run.referenceAnalysis
      plan.palette.theme = ref.isDark ? 'dark_news' : 'clean_light'
      plan.palette.accent = ref.accentHex
      plan.publicAssets = {
        ...(plan.publicAssets || {}),
        presetName: `对标视频提取色卡（${ref.isDark ? '深色' : '浅色'}）`,
        customPalette: {
          bg: ref.bgHex,
          surface: ref.surfaceHex,
          text: ref.textHex,
          accent: ref.accentHex,
        },
      }
    }

    if (pp?.fontId) {
      const pickedFont = listPublicAssetsByCategory('fonts').find(f => f.id === pp.fontId)
      if (pickedFont) {
        plan.publicAssets = {
          ...(plan.publicAssets || {}),
          fontId: pickedFont.id,
          fontName: pickedFont.name,
        }
      }
    }
    if (pp?.bgmId && plan.audio.mode !== 'voice_only') {
      const pickedBgm = bgms.find(b => b.id === pp.bgmId)
      if (pickedBgm) {
        plan.audio.bgmId = pickedBgm.id
        plan.audio.bgmName = pickedBgm.name
        plan.audio.bgmPath = pickedBgm.path
      }
    }
    if (run.preSynthesizedVoiceover) {
      const vo = run.preSynthesizedVoiceover
      if (plan.audio.mode === 'bgm_only') plan.audio.mode = 'voice_with_bgm'
      if (vo.voiceId) plan.audio.voiceId = vo.voiceId
      if (vo.voiceName) plan.audio.voiceName = vo.voiceName
      if (vo.emotionInstruction) plan.audio.voiceInstruction = vo.emotionInstruction
    }
    if (trackHintParts.length && !plan.reason.includes(trackHintParts[0].slice(0, 8))) {
      plan.reason = `${trackHintParts.join('；')}。${plan.reason}`
    }

    syncRouteFromDirector(run, plan, Boolean(forceTemplateId))
    saveRun(run)
  }

  async function executeStep4(run: QuickBuildRun) {
    setStep(run, 4, { status: 'running', error: undefined, detail: '正在调用 AI 编剧按所选母版生成分段脚本文案与三平台发布文案…' })
    if (run.customCopy?.body && (!run.lastRevision || run.lastRevision.target > 4)) {
      const cTitle = run.customCopy.title || run.topicResult?.title || run.topicInput || '口播文案'
      const rawText = run.customCopy.body.replace(/\r\n/g, '\n').trim()
      const sentences = rawText
        .split(/(?<=[。！？!?\n])/)
        .map(s => s.trim())
        .filter(Boolean)
      const targetChunks = Math.max(3, Math.min(6, Math.ceil(rawText.length / 110)))
      const perChunk = Math.max(1, Math.ceil(sentences.length / targetChunks))
      const partLabels = ['开场钩子', '核心痛点', '关键拆解', '深层对比', '实操建议', '结尾收口']
      const customSegments: Array<{ part: string; visual: string; text: string }> = []
      for (let i = 0; i < sentences.length; i += perChunk) {
        const chunkText = sentences.slice(i, i + perChunk).join('')
        if (!chunkText) continue
        const idx = customSegments.length
        customSegments.push({
          part: partLabels[idx] || `第 ${idx + 1} 段`,
          visual: idx === 0 ? '强节奏开场，突出核心标题花字与主体画面' : '配合口播重点弹出关键词花字与细节演示',
          text: chunkText,
        })
      }
      if (!customSegments.length) {
        customSegments.push({ part: '完整口播', visual: '口播主画面配重点字幕', text: rawText })
      }
      run.scriptResult = computeScriptMetrics(customSegments)
      const tagBase = run.companyName && run.companyName !== '默认' ? run.companyName : '行业干货'
      run.copyResult = {
        douyin: { title: cTitle, body: rawText, tags: [tagBase, '短视频干货', '实操分享'] },
        xiaohongshu: { title: cTitle, body: rawText, tags: [tagBase, '避坑指南', '干货整理'] },
        shipinhao: { title: cTitle, body: rawText, tags: [tagBase, '实用指南', '行业观察'] },
      }
      return
    }
    const space = findSpace(run.spaceId)
    const briefText = space && briefHasContent(space.brief)
      ? formatBriefForPrompt(space.name, space.id, space.brief)
      : '（无特定公司档案，请完全聚焦用户主题本身，不要硬套公司名或广告词）'
    const topic = run.topicResult
    const plan = run.directorPlan
    const pp = run.productionPlan
    const loadedTemplate: WorkflowTemplate | null = pp?.customTemplateId ? getTemplate(pp.customTemplateId) : null
    const tplId: QuickBuildTemplateId = plan?.templateId || 'T1'
    const revNote = run.lastRevision && run.lastRevision.target <= 4
      ? `\n用户打回意见：${run.lastRevision.feedback}\n修改要求：${run.lastRevision.actions.join('；')}\n【重要纪律】如果用户意见里提到“别压住/别贴底/画面怎么排/字体大小/字幕位置/换音乐”等视觉或音频指令，只能反映在 visual 画面提示里，绝对严禁把这类排版或音频指令写进 text 口播/展示正文里！`
      : ''

    const extraDirectiveParts: string[] = []
    const ref = run.referenceAnalysis
    const isRewriteOriginal = Boolean(ref && pp?.cloneCopyMode === 'rewrite_original')
    const refTranscriptText = String(ref?.transcript?.text || '').trim()
    const refTimedTranscript = Array.isArray(ref?.transcript?.segments) && ref.transcript.segments.length
      ? ref.transcript.segments
          .slice(0, 28)
          .map(s => `[${Math.round(Number(s.start || 0))}s-${Math.round(Number(s.end || 0))}s] ${String(s.text || '').trim()}`)
          .filter(Boolean)
          .join('\n')
          .slice(0, 2400)
      : refTranscriptText.slice(0, 2400)
    let targetMinChars = 120
    let targetMaxChars = 220
    let targetDurationHint = '约 30~50 秒'
    if (ref) {
      const refChars = ref.transcript?.charCount || refTranscriptText.length
      if (refChars >= 40) {
        targetMinChars = Math.max(60, Math.round(refChars * 0.8))
        targetMaxChars = Math.min(420, Math.max(targetMinChars + 40, Math.round(refChars * 1.25)))
        targetDurationHint = `对标原片约 ${ref.durationSec} 秒`
      }
      const cloneLines: string[] = isRewriteOriginal
        ? [
            `【原稿去重改写指令（最高优先级，严禁更换原话题或套用公司业务）】`,
            `- 本次任务是「原稿改写（保留原话题）」：你必须严格保留下方【对标原片口播逐字稿】的原始话题、核心观点与信息逻辑，逐段换词换句式做高质量口语化去重改写！`,
            `- 改写纪律：\n  1) 严禁植入公司档案、产品广告或换成别的行业话题；\n  2) 保留原片第 1 段的抓停刷手法与节奏，用全新自然口语重新表达（避免连续照抄原句，保证高原创度）；\n  3) 中段每一段的论点顺序、转折逻辑与信息密度与原片一一对应；\n  4) 结尾收口保持原片力度；若用户填写了「补充改写要求」，仅按该要求微调语气或侧重点。`,
            `- 目标节奏：${ref.pacingLabel}（原片时长 ${ref.durationSec} 秒，切镜 ${ref.cutCount} 次${ref.transcript?.speechRateLabel ? `，语速 ${ref.transcript.speechRateLabel}` : ''}）。`,
          ]
        : [
            `【扒同款逐段对位仿写指令（最高优先级，高于任何通用母版话术模板）】`,
            `- 本次任务是「爆款同款复刻」：你必须把下方【对标原片口播逐字稿】当作直接仿写母本，逐段对位改写成新文案！严禁无视原片文案另写一套常规营销稿！`,
            `- 改写要求：\n  1) 第 1 段开场必须直接仿写原片前 3 秒的句式结构、提问/反差/指令手法与停顿节奏，换成用户的新主题/公司业务（保留同等抓停刷力度，不照抄原片专有名词）；\n  2) 中段每一段的推进顺序、转折词、口语短句密度、举例/对比方式，必须与原片逐字稿的结构一一对应改写；\n  3) 结尾收口与互动引导保持和原片一致的收束方式；\n  4) 如果用户没有指定新主题且无明确公司业务，则基于原片逐字稿做去重润色与微调，保留原片表达逻辑。`,
            `- 目标节奏：${ref.pacingLabel}（原片时长 ${ref.durationSec} 秒，切镜 ${ref.cutCount} 次${ref.transcript?.speechRateLabel ? `，语速 ${ref.transcript.speechRateLabel}` : ''}）。${
              ref.pacingStyle === 'fast_cut'
                ? '请拆成 4~6 段短平快口播，强钩子高频切镜！'
                : ref.pacingStyle === 'medium_rhythm'
                  ? '请拆成 4~5 段节奏明快的分段，逻辑清晰！'
                  : '请拆成 3~5 段稳健口播，保持原片信息密度与节奏感！'
            }`,
          ]
      const sd = ref.scriptDeconstruction
      if (sd && sd.status === 'ok') {
        cloneLines.push(`- 复刻前 3 秒钩子手法：${sd.hookType}（原片开场：「${sd.hook3s}」）`)
        if (sd.structureFormula.length) cloneLines.push(`- 复刻话术结构骨架：${sd.structureFormula.join(' → ')}`)
        if (sd.coreAngle) cloneLines.push(`- 原片切入角度：${sd.coreAngle}`)
        if (sd.toneStyle) cloneLines.push(`- 口播语气风格：${sd.toneStyle}`)
        if (sd.ctaStyle) cloneLines.push(`- 结尾收口/互动方式：${sd.ctaStyle}`)
        if (sd.copywritingRules.length) cloneLines.push(`- 必须遵守的同款写作规则：${sd.copywritingRules.join('；')}`)
      }
      if (ref.visualAnalysis?.layoutType) {
        cloneLines.push(`- 原片画面参考：${ref.visualAnalysis.layoutType} / ${ref.visualAnalysis.subtitleStyle || '清晰字幕'}`)
      }
      extraDirectiveParts.push(cloneLines.join('\n'))
    }
    if (loadedTemplate) {
      const tplLines = [
        `【复用模板约束：${loadedTemplate.name}】`,
        loadedTemplate.description ? `模板说明：${loadedTemplate.description}` : '',
        loadedTemplate.steps.length ? `模板步骤：${loadedTemplate.steps.map(s => `${s.order}.${s.title}(${s.detail})`).join(' → ')}` : '',
        loadedTemplate.lessons.length ? `历史避坑/经验：${loadedTemplate.lessons.slice(-3).map(l => l.note).join('；')}` : '',
      ].filter(Boolean)
      extraDirectiveParts.push(tplLines.join('\n'))
    }
    if (pp?.dynamicStoryboard) {
      extraDirectiveParts.push('【动态分镜组合要求】每段 visual 必须写明具体的分镜组件类型（例如：大字钩子开场 / 数据对比条 / 步骤进度卡 / 重点金句定格），让下一阶段动效引擎能按段自动变化画面！')
    }

    const styleGuides: Record<QuickBuildTemplateId, string> = {
      T1: '当前母版为【T1 新闻大事件 · 单屏逐字播报】！严禁使用“痛点拆解/核心方案/行动引导”等营销套话！请根据真实事件或动态拆成 3~5 段（如「大事件快讯」「关键变化」「影响/怎么做」「注意事项」），每段精炼有干货，适合单屏逐字打出。',
      T2: '当前母版为【T2 实操步骤 / 避坑清单】！严禁使用通用营销模板！请直接按「一句话总览 → 第一步 → 第二步 → 第三步（3~5步）→ 避坑提醒」输出具体可照做的实操步骤。',
      T3: '当前母版为【T3 强观点 · 大字金句】！适合高对比杂志大字切屏，请拆成 4~5 句短平快金句（每段 15~32 字），开头一句反常识抓停刷，中段直给核心逻辑，结尾一句记忆点收尾。',
      T4: '当前母版为【T4 数字人口播 + 清晰字幕】！请写成自然第一人称口语聊天感，像老板面对面跟客户说话，3~5 段衔接自然、不要书面腔。',
      T5: '当前母版为【T5 数字人 + 动效混剪】！开头第 1 段由数字人出镜抛钩子，中段 2~3 段切出全屏动效卡片拆解步骤/要点（数字人声音连续口播），最后 1 段切回数字人收口引导。',
    }

    const systemDirectiveBlock = ref
      ? `${extraDirectiveParts.join('\n')}\n【画面呈现母版（仅决定视觉排版风格，严禁覆盖上方对标爆款的口播话术结构与句式）】\n${styleGuides[tplId]}`
      : `${styleGuides[tplId]}\n${extraDirectiveParts.join('\n')}`

    const refTranscriptUserBlock = ref && refTimedTranscript
      ? `\n\n【对标爆款原片完整口播逐字稿（必须逐段对位${isRewriteOriginal ? '去重改写，严禁更换原话题' : '仿写其结构、句式与节奏'}）】\n${refTimedTranscript}`
      : ''

    const userBriefLine = isRewriteOriginal
      ? '（原稿改写模式：严禁植入公司信息、产品广告或更换原话题）'
      : briefText

    let parsed: any = null
    let lastErr = ''
    if (defaultModelInfo(ctx)) {
      for (let attempt = 0; attempt < 2 && !parsed; attempt += 1) {
        try {
          const res = await callModel(ctx, {
            system: `你是资深中文短视频内容策划与编剧。你必须严格输出合法 JSON（不要 markdown 代码块，不要任何多余解释）。\n${systemDirectiveBlock}\nJSON 格式：{"segments":[{"part":"按主题自由命名的分段标题","visual":"该段画面呈现方式","text":"精炼具体的正文/口播词，口语化、有实质信息量"}],"copy":{"douyin":{"title":"抖音标题","body":"抖音正文","tags":["标签1","标签2"]},"xiaohongshu":{"title":"小红书标题","body":"小红书正文","tags":["标签1","标签2"]},"shipinhao":{"title":"视频号标题","body":"视频号正文","tags":["标签1","标签2"]}}}`,
            user: `${isRewriteOriginal ? '用户补充改写要求' : '用户原始输入主题'}：${run.topicInput || '（无）'}\n整理后选题：${topic?.title || run.topicInput}\n切入角度：${topic?.angle || ''}\n前3秒开场：${topic?.hook || ''}\n所选母版：${plan?.templateName || run.routeResult?.templateName || tplId}\n音频模式：${plan ? AUDIO_MODE_LABELS[plan.audio.mode] : '配音+轻音乐'}\n参考公司背景：${userBriefLine}${refTranscriptUserBlock}\n要求：segments 数量 3~6 段，总字数控制在 ${targetMinChars}~${targetMaxChars} 字（${targetDurationHint}），${isRewriteOriginal ? '严格保留原片话题并高质量去重改写' : '必须紧扣用户主题给出真实具体内容'}，绝不能写空洞套话。${revNote}`,
            maxTokens: 3500,
            taskKey: 'copy',
          })
          const candidate = extractJson(res.text)
          if (Array.isArray(candidate?.segments) && candidate.segments.length >= 2) {
            parsed = candidate
          } else {
            lastErr = '模型返回脚本格式不完整'
          }
        } catch (err: any) {
          lastErr = err instanceof Error ? err.message : String(err || '模型调用失败')
        }
      }
      if (!parsed) {
        setStep(run, 4, { status: 'failed', error: `AI 生成脚本失败：${lastErr || '返回格式异常'}，请点击「重试当前步骤」再试一次。` })
        run.status = 'failed'
        saveRun(run)
        return
      }
    }

    const title = topic?.title || run.topicInput || `${run.companyName}动态播报`
    const rawSegments = Array.isArray(parsed?.segments) && parsed.segments.length >= 2
      ? parsed.segments
      : [
          {
            part: '快讯导语',
            visual: '单屏常驻大标题，导语逐字出现',
            text: topic?.hook || `最新动态：关于「${title}」，今天用一张画面把关键步骤讲清楚。`,
          },
          {
            part: '第一步：核对基础条件',
            visual: '第 1 条逐字打出并高亮',
            text: `先确认主体资质与账号状态满足平台要求，准备好基础资料避免审核打回。`,
          },
          {
            part: '第二步：进入后台提交开通',
            visual: '第 2 条紧接下方逐字打出',
            text: `在官方后台找到对应入口，按页面提示依次填写类目、门店或服务信息并提交审核。`,
          },
          {
            part: '第三步：上线配置与实测',
            visual: '第 3 条逐字打出并保留全屏清单',
            text: `审核通过后配置好首个展示内容或商品链接，先自测核销与跳转流程再正式发布。`,
          },
        ]

    run.scriptResult = computeScriptMetrics(rawSegments)

    const tagBase = run.companyName && run.companyName !== '默认' ? run.companyName : '最新动态'
    const fallbackCopy = {
      douyin: {
        title: `${title}，一次讲清关键步骤`,
        body: `把「${title}」的核心动态和实操步骤整理成一屏清单，建议先收藏对照操作。`,
        tags: [tagBase, '实操攻略', '最新动态'],
      },
      xiaohongshu: {
        title: `${title}｜超全步骤清单直接照做`,
        body: `刚整理的「${title}」完整步骤，从第一步到第三步全在一张画面里，新手也能快速上手。`,
        tags: [tagBase, '保姆级教程', '干货整理'],
      },
      shipinhao: {
        title: `${title}：最新动态与开通步骤汇总`,
        body: `整理了「${title}」的重点流程与注意事项，清晰直白，欢迎转发给需要的朋友一起看。`,
        tags: [tagBase, '平台动态', '实用指南'],
      },
    }

    const rawCopy = parsed?.copy || {}
    run.copyResult = {
      douyin: {
        title: String(rawCopy?.douyin?.title || fallbackCopy.douyin.title),
        body: String(rawCopy?.douyin?.body || fallbackCopy.douyin.body),
        tags: Array.isArray(rawCopy?.douyin?.tags) ? rawCopy.douyin.tags.map(String).slice(0, 6) : fallbackCopy.douyin.tags,
      },
      xiaohongshu: {
        title: String(rawCopy?.xiaohongshu?.title || fallbackCopy.xiaohongshu.title),
        body: String(rawCopy?.xiaohongshu?.body || fallbackCopy.xiaohongshu.body),
        tags: Array.isArray(rawCopy?.xiaohongshu?.tags) ? rawCopy.xiaohongshu.tags.map(String).slice(0, 6) : fallbackCopy.xiaohongshu.tags,
      },
      shipinhao: {
        title: String(rawCopy?.shipinhao?.title || fallbackCopy.shipinhao.title),
        body: String(rawCopy?.shipinhao?.body || fallbackCopy.shipinhao.body),
        tags: Array.isArray(rawCopy?.shipinhao?.tags) ? rawCopy.shipinhao.tags.map(String).slice(0, 6) : fallbackCopy.shipinhao.tags,
      },
    }
    saveRun(run)
  }

  async function executeStep5(run: QuickBuildRun) {
    setStep(run, 5, { status: 'running', error: undefined })
    const plan = run.directorPlan
    const pp = run.productionPlan
    const route: QuickBuildRoute = plan?.route || run.routeResult?.route || 'animation'
    const templateId: QuickBuildTemplateId = plan?.templateId || run.routeResult?.templateId || 'T1'
    const segments = run.scriptResult?.segments || []
    const fullText = segments.map(s => s.text).join('。')
    const outDir = videosDir(run.spaceId)
    const nextVerNum = run.versions.length + 1
    const verTag = `v${nextVerNum}`
    const finalVideoPath = join(outDir, `${run.id}-${verTag}.mp4`)

    const lib = readSpaceLibrary(spaceAssetRoot(run.spaceId))
    const allVoices = listVoiceOptions(lib.voices)
    const selectedVoiceOpt = allVoices.find(
      v => v.id === plan?.audio.voiceOptionId || (plan?.audio.voiceId && v.voiceId === plan.audio.voiceId),
    ) || allVoices[0]
    const isClonedVoice = selectedVoiceOpt?.source === 'cloned'
    const matchedLibVoice = isClonedVoice
      ? lib.voices.find(v => v.passportId === selectedVoiceOpt?.voiceId || v.id === selectedVoiceOpt?.voiceId)
      : undefined

    const audioMode: QuickBuildAudioMode = plan?.audio.mode || (templateId === 'T1' ? 'bgm_only' : 'voice_with_bgm')
    const voiceId = plan?.audio.voiceId || selectedVoiceOpt?.voiceId || run.companySnapshot.voiceId || ''
    const voicePassportId = matchedLibVoice?.passportId || (isClonedVoice ? run.companySnapshot.voicePassportId : undefined)
    const voiceName = plan?.audio.voiceName || selectedVoiceOpt?.name || run.companySnapshot.voiceName || '默认音色'
    const voiceInstruction = plan?.audio.voiceInstruction || selectedVoiceOpt?.instruction || '自然口播语气，清晰流畅，节奏明快。'
    const bgmList = listBgmOptions()
    const resolvedBgm = (plan?.audio.bgmPath && existsSync(plan.audio.bgmPath))
      ? { path: plan.audio.bgmPath, name: plan.audio.bgmName || '本地曲库' }
      : (bgmList[0] ? { path: bgmList[0].path, name: bgmList[0].name } : { path: '', name: '' })
    const bgmVolume = plan?.audio.bgmVolume ?? (audioMode === 'bgm_only' ? 0.55 : 0.16)

    const loadedTemplate: WorkflowTemplate | null = pp?.customTemplateId ? getTemplate(pp.customTemplateId) : null

    run.renderResult = { subStep: '准备母版与音频素材…', progress: 12 }
    saveRun(run)

    if (run.cancelled) return

    let voicePath = ''
    let finalAudioPath = ''
    let audioDuration = 0
    let audioNote = ''
    let renderEngineLabel = ''

    // Step 5A: Synthesize TTS narration ONLY for pure animation route (reuse Step 5 pre-synthesized voiceover when available)
    const canReusePreVoice = Boolean(
      run.preSynthesizedVoiceover?.path
      && existsSync(run.preSynthesizedVoiceover.path)
      && (!run.lastRevision || run.lastRevision.target > 4),
    )
    if (route === 'animation' && audioMode !== 'bgm_only') {
      if (canReusePreVoice && run.preSynthesizedVoiceover) {
        voicePath = run.preSynthesizedVoiceover.path
        audioDuration = run.preSynthesizedVoiceover.durationSec || probeAudioDuration(voicePath) || 0
        run.renderResult = { subStep: `复用已合成配音（${run.preSynthesizedVoiceover.voiceName || voiceName}）…`, progress: 26 }
        saveRun(run)
      } else {
        try {
          run.renderResult = { subStep: `合成口播配音（${voiceName}）…`, progress: 24 }
          saveRun(run)
          const ttsVoiceId = (isClonedVoice ? (voicePassportId || voiceId) : voiceId) || undefined
          const ttsPayload = await digitalHumanRequest('POST', '/v1/xiaocong/digital-human/tts', {
            text: fullText.slice(0, 900),
            ...(ttsVoiceId ? { voice_id: ttsVoiceId } : {}),
            instruction: voiceInstruction,
            model_type: isClonedVoice ? 2 : 1,
            language: 'zh',
          }, 90_000)
          const audioUrl = extractTaskField(ttsPayload, ['audio_url', 'url', 'result_url'])
          if (/^https?:\/\//i.test(audioUrl)) {
            const dl = await downloadNarrationAudio(audioUrl, outDir)
            if (dl?.path && existsSync(dl.path)) {
              voicePath = dl.path
              audioDuration = dl.duration || probeAudioDuration(voicePath) || 0
            }
          }
        } catch (e: any) {
          audioNote = `配音服务暂不可用（${String(e?.message || '未配置').slice(0, 48)}）`
        }
      }
    }

    if (run.cancelled) return

    // Step 5B: Digital Human (T4) & True Hybrid Compositor (T5) — Verified 2-stage XiaocongAPI protocol
    if (route === 'digital_human' || route === 'hybrid') {
      const preferredAvatarId = String(run.directorPlan?.avatarId || run.companySnapshot.avatarId || '').trim()
      const matchedAvatar = preferredAvatarId ? lib.avatars.find(a => a.id === preferredAvatarId) : undefined
      const avatarId = matchedAvatar?.id || preferredAvatarId || lib.avatars[0]?.id || ''
      const avatarModelCode = matchedAvatar?.modelCode || run.directorPlan?.avatarModelCode || run.companySnapshot.avatarModelCode || lib.avatars[0]?.modelCode
      if (!avatarId) {
        run.renderResult = { subStep: '未找到可用数字人形象', progress: 0, fallbackAvailable: true }
        setStep(run, 5, {
          status: 'failed',
          error: '当前公司未找到可用数字人形象 ID，可前往 IP 资产配置或一键改用纯代码动画渲染。',
        })
        run.status = 'failed'
        saveRun(run)
        return
      }
      try {
        const isMaxAvatar = String(avatarModelCode || '').toUpperCase().includes('MAX')
        const isPublicRemoteUrl = (u: string) => /^https?:\/\//i.test(u) && !/^https?:\/\/(127\.0\.0\.1|localhost)/i.test(u)
        const isImageUrl = (u: string) => /\.(png|jpe?g|webp|gif|bmp)(\?|$)/i.test(u)

        // Resolve public img_url for XPro photo digital human avatars
        let avatarImgUrl = ''
        let avatarVideoUrl = ''

        if (isMaxAvatar) {
          const rawVideoUrl = String(matchedAvatar?.raw?.videoUrl || matchedAvatar?.raw?.sampleUrl || '').trim()
          if (isPublicRemoteUrl(rawVideoUrl) && !isImageUrl(rawVideoUrl)) {
            avatarVideoUrl = rawVideoUrl
          } else if (deps.uploadPublicVideo && matchedAvatar?.raw?.localSample) {
            const root = spaceAssetRoot(run.spaceId)
            const localSampleRel = String(matchedAvatar.raw.localSample).trim()
            const candidates = [join(root, localSampleRel), join(root, 'avatars', localSampleRel)]
            const sampleAbs = candidates.find(p => existsSync(p))
            if (sampleAbs) {
              run.renderResult = { subStep: '上传 Max 数字人底片视频到七牛云…', progress: 18 }
              saveRun(run)
              avatarVideoUrl = await deps.uploadPublicVideo(sampleAbs)
              if (isPublicRemoteUrl(avatarVideoUrl)) {
                persistAvatarPublicVideoUrl(root, avatarId, avatarVideoUrl)
              }
            }
          }
        } else {
          const rawCoverUrl = String(matchedAvatar?.raw?.coverUrl || '').trim()
          if (isPublicRemoteUrl(rawCoverUrl)) {
            avatarImgUrl = rawCoverUrl
          } else if (deps.uploadPublicImage && matchedAvatar?.raw?.localCover) {
            const root = spaceAssetRoot(run.spaceId)
            const localCoverRel = String(matchedAvatar.raw.localCover).trim()
            const candidates = [join(root, localCoverRel), join(root, 'avatars', localCoverRel)]
            const coverAbs = candidates.find(p => existsSync(p))
            if (coverAbs) {
              run.renderResult = { subStep: '上传数字人形象照片到七牛云…', progress: 18 }
              saveRun(run)
              avatarImgUrl = await deps.uploadPublicImage(coverAbs)
              if (isPublicRemoteUrl(avatarImgUrl)) {
                persistAvatarPublicCoverUrl(root, avatarId, avatarImgUrl)
              }
            }
          }

          // Optional XPro background / outfit fusion before driving avatar video
          const preFused = String(run.directorPlan?.fusedAvatarUrl || '').trim()
          if (isPublicRemoteUrl(preFused)) {
            avatarImgUrl = preFused
          } else if (avatarImgUrl && deps.fuseAvatarPortrait && (run.directorPlan?.bgPrompt || run.directorPlan?.bgImageUrl || run.directorPlan?.outfitPrompt || run.directorPlan?.outfitImageUrl)) {
            const fusionDesc = [run.directorPlan.bgStyleLabel ? `背景「${run.directorPlan.bgStyleLabel}」` : '', run.directorPlan.outfitStyleLabel ? `服装「${run.directorPlan.outfitStyleLabel}」` : ''].filter(Boolean).join(' + ')
            run.renderResult = { subStep: `正在融合${fusionDesc || '新背景/服装'}…`, progress: 20 }
            saveRun(run)
            try {
              const fused = await deps.fuseAvatarPortrait({
                spaceId: run.spaceId,
                avatarImgUrl,
                bgPrompt: run.directorPlan.bgPrompt,
                bgImageUrl: run.directorPlan.bgImageUrl,
                outfitPrompt: run.directorPlan.outfitPrompt,
                outfitImageUrl: run.directorPlan.outfitImageUrl,
              })
              if (isPublicRemoteUrl(fused)) {
                avatarImgUrl = fused
              }
            } catch (fuseErr: any) {
              audioNote = `${audioNote ? `${audioNote} · ` : ''}换景/换装融合跳过（${String(fuseErr?.message || '').slice(0, 32)}），已用原图生成`
            }
          }
        }

        const payloadPlan = buildDigitalHumanTaskPayloads({
          avatarId,
          avatarModelCode,
          avatarImgUrl,
          avatarVideoUrl,
          maxAvatarModel: run.directorPlan?.maxAvatarModel,
          xproModel: run.directorPlan?.xproModel,
          voiceId,
          voicePassportId,
          voiceIsCloned: isClonedVoice,
          voiceInstruction,
          text: fullText,
        })

        // Fast-path: check if an existing cloud digital human video task can be resumed BEFORE running Stage 1 audio upload/TTS
        let videoTaskId = ''
        let videoUrl = ''
        let lastPollStatus = ''
        let lastFailReason = ''
        let pollStartedAt = Date.now()

        const prevStep5Err = String(run.steps.find(s => s.index === 5)?.error || '')
        const legacyTaskMatch = prevStep5Err.match(/任务ID[：:]\s*(task_[A-Za-z0-9_-]+)/)
        const savedPending = run.pendingCloudVideoTask
        const canReuseSaved = Boolean(
          savedPending?.taskId
          && (!savedPending.avatarId || savedPending.avatarId === avatarId)
          && (Date.now() - (savedPending.submittedAt || 0) < 12 * 3600_000)
        )
        const resumableTaskId = canReuseSaved
          ? savedPending!.taskId
          : (legacyTaskMatch?.[1] && (Date.now() - (run.updatedAt || 0) < 12 * 3600_000) ? legacyTaskMatch[1] : '')

        if (resumableTaskId) {
          const prevProgress = Math.max(50, Math.min(82, Number(run.renderResult?.progress || 50)))
          run.renderResult = { subStep: `正在续查已有云端任务（${resumableTaskId}），避免重复扣费…`, progress: prevProgress }
          saveRun(run)
          try {
            const probe = await digitalHumanRequest('GET', `/v1/tasks/${encodeURIComponent(resumableTaskId)}`, undefined, 30_000)
            const probeSt = String(probe?.data?.status || probe?.status || '').toUpperCase()
            const probeUrl = extractTaskField(probe, ['video_url', 'video_oss_url', 'videoUrl', 'result_url', 'output_url', 'url'])
            if (probeUrl && /^https?:\/\//i.test(probeUrl)) {
              videoTaskId = resumableTaskId
              videoUrl = probeUrl
              lastPollStatus = probeSt || 'SUCCESS'
            } else if (probeSt && !['FAILURE', 'FAILED', 'ERROR', 'CANCELED', 'CANCELLED'].includes(probeSt)) {
              videoTaskId = resumableTaskId
              lastPollStatus = probeSt
              pollStartedAt = savedPending?.submittedAt || Date.now()
            } else {
              run.pendingCloudVideoTask = undefined
              saveRun(run)
            }
          } catch {
            // Failed to probe old task; fall back to submitting a fresh task
            run.pendingCloudVideoTask = undefined
            saveRun(run)
          }
        }

        // Stage 1: Only upload/synthesize audio if we do not already have a live resumable cloud video task
        let remoteAudioUrl = String(savedPending?.audioUrl || '').trim()
        if (!videoUrl && !videoTaskId) {
          remoteAudioUrl = ''
          if (canReusePreVoice && run.preSynthesizedVoiceover) {
            const prePath = String(run.preSynthesizedVoiceover.path || '').trim()
            const preUrl = String(run.preSynthesizedVoiceover.audioUrl || '').trim()
            const speedDiff = Math.abs((run.preSynthesizedVoiceover.speed || 1) - 1)
            const isMergedOrSped = /(_merged|_spd\d+)\.[a-z0-9]+$/i.test(prePath) || speedDiff > 0.01
            if (preUrl && /^https?:\/\//i.test(preUrl) && !isMergedOrSped) {
              remoteAudioUrl = preUrl
              run.renderResult = { subStep: `复用已合成配音（${run.preSynthesizedVoiceover.voiceName || voiceName}）…`, progress: 26 }
              saveRun(run)
            } else if (deps.uploadPublicAudio && prePath && existsSync(prePath)) {
              try {
                run.renderResult = { subStep: `第 1 阶段：上传完整配音到七牛云（${run.preSynthesizedVoiceover.voiceName || voiceName}）…`, progress: 24 }
                saveRun(run)
                const uploaded = await deps.uploadPublicAudio(prePath)
                if (/^https?:\/\//i.test(uploaded)) {
                  remoteAudioUrl = uploaded
                }
              } catch {
                // Fall back to xdh-audio synthesis if upload fails
              }
            }
          }
          let audioTaskId = ''
          let audioTask: any = null
          if (!remoteAudioUrl) {
            run.renderResult = { subStep: `第 1 阶段：云端合成数字人口播音频（${voiceName}）…`, progress: 22 }
            saveRun(run)
            audioTask = await digitalHumanRequest('POST', '/v1/tasks/xiaocong-digital-human', payloadPlan.audioBody, 60_000)
            audioTaskId = extractTaskField(audioTask, ['task_id', 'id'])
            remoteAudioUrl = extractTaskField(audioTask, ['audio_url', 'url', 'result_url'])
          }

          if (!remoteAudioUrl && audioTaskId) {
            for (let attempt = 0; attempt < 36; attempt += 1) {
              if (run.cancelled) return
              await new Promise(r => setTimeout(r, 3000))
              const poll = await digitalHumanRequest('GET', `/v1/tasks/${encodeURIComponent(audioTaskId)}`, undefined, 30_000)
              const st = String(poll?.data?.status || poll?.status || '').toUpperCase()
              run.renderResult = {
                subStep: `第 1 阶段：合成口播音频中（${st || 'PROCESSING'}）…`,
                progress: Math.min(44, 24 + Math.floor(attempt * 0.6)),
              }
              saveRun(run)
              if (st === 'SUCCESS' || st === 'SUCCEEDED' || st === 'COMPLETED' || st === 'DONE') {
                remoteAudioUrl = extractTaskField(poll, ['audio_url', 'url', 'result_url', 'output_url'])
                break
              }
              if (st === 'FAILED' || st === 'ERROR' || st === 'CANCELED' || st === 'CANCELLED') {
                throw new Error(String(poll?.data?.fail_reason || poll?.data?.error || poll?.error || poll?.message || '云端口播音频合成失败'))
              }
            }
          }
          if (!/^https?:\/\//i.test(remoteAudioUrl)) {
            throw new Error(audioTask?.message || '云端口播音频合成未返回有效 audio_url')
          }
        }

        if (run.cancelled) return

        // Stage 2: Drive digital human video via xdh-avatar-video
        const activeModelTag = String(
          String(payloadPlan.modelCode || '').toUpperCase().includes('MAX')
            ? (run.directorPlan?.maxAvatarModel || payloadPlan.modelCode)
            : String(payloadPlan.modelCode || '').toUpperCase().includes('XPRO')
              ? (run.directorPlan?.xproModel || payloadPlan.modelCode)
              : payloadPlan.modelCode,
        ).trim()
        if (!videoUrl && !videoTaskId) {
          run.renderResult = { subStep: `第 2 阶段：驱动数字人形象「${run.companySnapshot.avatarName || avatarId}」（${activeModelTag}）…`, progress: 48 }
          saveRun(run)
          const videoTask = await digitalHumanRequest('POST', '/v1/tasks/xiaocong-digital-human', payloadPlan.buildVideoBody(remoteAudioUrl), 60_000)
          videoTaskId = extractTaskField(videoTask, ['task_id', 'id'])
          videoUrl = extractTaskField(videoTask, ['video_url', 'video_oss_url', 'videoUrl', 'result_url', 'output_url'])
          lastPollStatus = String(videoTask?.data?.status || videoTask?.status || '').toUpperCase()
          lastFailReason = String(videoTask?.data?.fail_reason || videoTask?.fail_reason || videoTask?.error || videoTask?.message || '').trim()
          pollStartedAt = Date.now()
          if (videoTaskId) {
            run.pendingCloudVideoTask = { taskId: videoTaskId, avatarId, audioUrl: remoteAudioUrl, submittedAt: pollStartedAt }
            saveRun(run)
          }
        }

        if (!videoUrl && videoTaskId) {
          const upperTag = activeModelTag.toUpperCase()
          const maxAttempts = upperTag.includes('XPRO4')
            ? 900 // 4K 模式：最长等待 60 分钟（900 × 4s）
            : (upperTag.includes('XPRO3') || upperTag.includes('MAX3') || upperTag.includes('MAX2'))
              ? 675 // 2K / 高清模式：最长等待 45 分钟（675 × 4s）
              : 375 // 标准模式：最长等待 25 分钟（375 × 4s）
          let consecutivePollErrors = 0
          for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
            if (run.cancelled) return
            await new Promise(r => setTimeout(r, 4000))
            let poll: any
            try {
              poll = await digitalHumanRequest('GET', `/v1/tasks/${encodeURIComponent(videoTaskId)}`, undefined, 30_000)
              consecutivePollErrors = 0
            } catch (pollErr: any) {
              consecutivePollErrors += 1
              if (consecutivePollErrors >= 5) {
                throw pollErr
              }
              continue
            }
            const st = String(poll?.data?.status || poll?.status || '').toUpperCase()
            lastPollStatus = st || lastPollStatus
            const candidateUrl = extractTaskField(poll, ['video_url', 'video_oss_url', 'videoUrl', 'result_url', 'output_url', 'url'])
            const elapsedSec = Math.max(1, Math.round((Date.now() - pollStartedAt) / 1000))
            const elapsedText = elapsedSec >= 60 ? `${Math.floor(elapsedSec / 60)}分${elapsedSec % 60}秒` : `${elapsedSec}秒`
            const timeRatio = Math.min(1, elapsedSec / (maxAttempts * 4))
            const computedProgress = Math.min(82, 50 + Math.floor(Math.max(attempt / maxAttempts, timeRatio) * 32))
            run.renderResult = {
              subStep: `第 2 阶段：数字人云端渲染中（${activeModelTag ? `${activeModelTag} · ` : ''}${st || 'PROCESSING'} · 已耗时 ${elapsedText}）…`,
              progress: Math.max(computedProgress, Math.min(82, Number(run.renderResult?.progress || 50))),
            }
            saveRun(run)
            if (candidateUrl && /^https?:\/\//i.test(candidateUrl)) {
              videoUrl = candidateUrl
              break
            }
            if (st === 'SUCCESS' || st === 'SUCCEEDED' || st === 'SUCCEED' || st === 'COMPLETED' || st === 'DONE') {
              videoUrl = candidateUrl
              break
            }
            if (st === 'FAILURE' || st === 'FAILED' || st === 'ERROR' || st === 'CANCELED' || st === 'CANCELLED') {
              run.pendingCloudVideoTask = undefined
              saveRun(run)
              const reason = String(poll?.data?.fail_reason || poll?.fail_reason || poll?.data?.error || poll?.error || poll?.data?.message || poll?.message || '数字人云端渲染失败').trim()
              throw new Error(reason || '数字人云端渲染失败')
            }
          }
        }
        if (!/^https?:\/\//i.test(videoUrl)) {
          throw new Error(lastFailReason || `数字人渲染超时或未返回有效成片链接（最后状态：${lastPollStatus || '未知'}，任务ID：${videoTaskId || '无'}）`)
        }

        if (run.cancelled) return

        run.renderResult = { subStep: '正在下载数字人成片…', progress: 84 }
        saveRun(run)
        const resp = await fetch(videoUrl)
        if (!resp.ok) throw new Error(`下载数字人成片失败（HTTP ${resp.status}）`)
        const buf = Buffer.from(await resp.arrayBuffer())
        const rawDhPath = join(outDir, `${run.id}-${verTag}-dh-raw.mp4`)
        writeFileSync(rawDhPath, buf)
        run.pendingCloudVideoTask = undefined
        saveRun(run)
        const dhProbe = await probeMediaInfo(rawDhPath)
        audioDuration = dhProbe.durationSec || run.scriptResult?.totalEstSec || 18

        // True T5 Hybrid Composition: Digital Human intro -> Full-screen Motion Cards -> Digital Human outro (continuous voice)
        if (route === 'hybrid' && audioDuration >= 6) {
          const totalWords = Math.max(1, segments.reduce((s, seg) => s + Math.max(1, seg.words), 0))
          const midSegments = segments.length >= 3 ? segments.slice(1, segments.length - 1) : segments
          let overlayStart = Math.max(1.8, Math.round((audioDuration * 0.24) * 10) / 10)
          let overlayEnd = Math.min(audioDuration - 1.8, Math.round((audioDuration * 0.76) * 10) / 10)
          if (segments.length >= 3) {
            const firstRatio = Math.max(0.14, Math.min(0.35, segments[0].words / totalWords))
            const lastRatio = Math.max(0.14, Math.min(0.35, segments[segments.length - 1].words / totalWords))
            overlayStart = Math.max(1.5, Math.round((audioDuration * firstRatio) * 10) / 10)
            overlayEnd = Math.min(audioDuration - 1.5, Math.round((audioDuration * (1 - lastRatio)) * 10) / 10)
          }
          const midDuration = Math.max(3, Math.round((overlayEnd - overlayStart) * 10) / 10)

          run.renderResult = { subStep: `正在渲染中段动效插卡（${midDuration}秒）并执行混剪合成…`, progress: 88 }
          saveRun(run)

          const fontFilePath = plan?.publicAssets?.fontId
            ? resolvePublicAssetFile('fonts', plan.publicAssets.fontId)
            : undefined
          const midCardHtml = renderTemplateHtml({
            templateId: 'T2',
            theme: plan?.palette.theme || 'dark_news',
            accent: plan?.palette.accent || '#3b82f6',
            companyName: run.companyName,
            title: run.topicResult?.title || run.topicInput || run.companyName,
            segments: midSegments,
            totalDurationSec: midDuration,
            customPalette: plan?.publicAssets?.customPalette,
            fontFilePath,
          })
          const midCardPath = join(outDir, `${run.id}-${verTag}-midcard.mp4`)
          const midRendered = await renderCodeAnimHtml({
            html: midCardHtml,
            outputPath: midCardPath,
            width: 1080,
            height: 1920,
            fps: 24,
            duration: midDuration,
            workDir: outDir,
          })

          if (midRendered.success && midRendered.output && existsSync(midRendered.output)) {
            const hybridRes = await spliceHybridVideo({
              dhVideoPath: rawDhPath,
              overlays: [{ path: midRendered.output, startSec: overlayStart, endSec: overlayEnd }],
              outPath: finalVideoPath,
              bgmPath: audioMode === 'voice_with_bgm' ? resolvedBgm.path : undefined,
              bgmVolume,
            })
            if (hybridRes.ok) {
              audioDuration = hybridRes.durationSec || audioDuration
              renderEngineLabel = 'T5 数字人+动效真混剪'
              audioNote = audioMode === 'voice_with_bgm' && resolvedBgm.path
                ? `${voiceName} + BGM「${resolvedBgm.name}」 · 中段动效切入(${overlayStart}s–${overlayEnd}s)`
                : `${voiceName}（纯人声） · 中段动效切入(${overlayStart}s–${overlayEnd}s)`
            } else {
              // Fallback to clean DH video if hybrid FFmpeg overlay fails
              const mixedOk = audioMode === 'voice_with_bgm' && resolvedBgm.path
                ? await mixBgmIntoVideo(rawDhPath, resolvedBgm.path, bgmVolume, finalVideoPath)
                : false
              if (!mixedOk) writeFileSync(finalVideoPath, buf)
              audioNote = `${voiceName}（混剪叠加跳过：${String(hybridRes.error || '').slice(0, 32)}，已保留数字人成片）`
            }
          } else {
            const mixedOk = audioMode === 'voice_with_bgm' && resolvedBgm.path
              ? await mixBgmIntoVideo(rawDhPath, resolvedBgm.path, bgmVolume, finalVideoPath)
              : false
            if (!mixedOk) writeFileSync(finalVideoPath, buf)
            audioNote = `${voiceName}（中段动效卡渲染跳过，已保留数字人成片）`
          }
        } else {
          // Pure Digital Human (T4)
          renderEngineLabel = `T4 数字人口播(${activeModelTag})`
          if (audioMode === 'voice_with_bgm' && resolvedBgm.path) {
            run.renderResult = { subStep: `正在混入背景音乐「${resolvedBgm.name}」…`, progress: 91 }
            saveRun(run)
            const mixedOk = await mixBgmIntoVideo(rawDhPath, resolvedBgm.path, bgmVolume, finalVideoPath)
            if (mixedOk) {
              audioNote = `${voiceName} + 轻柔 BGM「${resolvedBgm.name}」`
            } else {
              writeFileSync(finalVideoPath, buf)
              audioNote = `${voiceName}（数字人原声）`
            }
          } else {
            writeFileSync(finalVideoPath, buf)
            audioNote = `${voiceName}（纯人声口播）`
          }
        }
      } catch (err: any) {
        const msg = err instanceof Error ? err.message : String(err || '数字人渲染失败')
        run.renderResult = { subStep: '数字人渲染失败', progress: 0, fallbackAvailable: true }
        setStep(run, 5, {
          status: 'failed',
          error: `${msg}（可点击「重试」或一键改用「纯代码动画」降级渲染）`,
        })
        run.status = 'failed'
        saveRun(run)
        return
      }
    } else {
      // Step 5C: Animation branch — Real Dynamic HTML (341 Code Anim / Dynamic Storyboard / Saved Template / Clone Recipe) + T1/T2/T3
      try {
        const estSec = Math.max(8, Math.min(50, Math.round(audioDuration || run.scriptResult?.totalEstSec || 18)))

        if (audioMode === 'bgm_only') {
          const bgmOut = join(outDir, `${run.id}-${verTag}-bgm.m4a`)
          if (resolvedBgm.path && await prepareBgmOnlyAudio(resolvedBgm.path, estSec, bgmVolume, bgmOut)) {
            finalAudioPath = bgmOut
            audioNote = `纯背景音乐「${resolvedBgm.name}」`
          } else if (await synthesizeFallbackAmbientBgm(estSec, bgmOut)) {
            finalAudioPath = bgmOut
            audioNote = '本地曲库不可用，已用兜底轻音乐'
          }
        } else if (voicePath && existsSync(voicePath)) {
          if (audioMode === 'voice_with_bgm' && resolvedBgm.path) {
            run.renderResult = { subStep: `混音：${voiceName} + BGM「${resolvedBgm.name}」…`, progress: 38 }
            saveRun(run)
            const mixedOut = join(outDir, `${run.id}-${verTag}-mix.m4a`)
            if (await mixVoiceAndBgm(voicePath, resolvedBgm.path, bgmVolume, mixedOut)) {
              finalAudioPath = mixedOut
              audioNote = `${voiceName} + BGM「${resolvedBgm.name}」`
            } else {
              finalAudioPath = voicePath
              audioNote = `${voiceName}（纯人声）`
            }
          } else {
            finalAudioPath = voicePath
            audioNote = `${voiceName}（纯人声）`
          }
        } else {
          // TTS failed on animation route -> graceful real BGM fallback
          const bgmOut = join(outDir, `${run.id}-${verTag}-bgm.m4a`)
          if (resolvedBgm.path && await prepareBgmOnlyAudio(resolvedBgm.path, estSec, 0.52, bgmOut)) {
            finalAudioPath = bgmOut
            audioNote = `${audioNote ? `${audioNote}，` : ''}已自动切换为真实 BGM「${resolvedBgm.name}」`
          } else if (await synthesizeFallbackAmbientBgm(estSec, bgmOut)) {
            finalAudioPath = bgmOut
            audioNote = `${audioNote ? `${audioNote}，` : ''}已使用兜底轻音乐`
          }
        }

        const tpl = getTemplateSpec(templateId)
        let html = ''
        const dynamicMode: 'code_anim_style' | 'dynamic_storyboard' | 'viral_template' | 'clone_recipe' | null =
          pp?.codeAnimStyleId
            ? 'code_anim_style'
            : pp?.dynamicStoryboard
              ? 'dynamic_storyboard'
              : (pp?.track === 'viral_template' && loadedTemplate)
                ? 'viral_template'
                : (pp?.track === 'clone' && run.referenceAnalysis)
                  ? 'clone_recipe'
                  : null

        if (dynamicMode) {
          run.renderResult = {
            subStep: dynamicMode === 'code_anim_style'
              ? `按代码动效风格 ${pp?.codeAnimStyleId} 编写定制动效画面…`
              : dynamicMode === 'dynamic_storyboard'
                ? 'AI 正在生成多场景动态分镜代码…'
                : dynamicMode === 'viral_template'
                  ? `按模板「${loadedTemplate?.name}」生成动效画面…`
                  : '按对标视频节奏与配色生成复刻动效画面…',
            progress: 48,
          }
          saveRun(run)

          const dynRes = await generateDynamicAnimHtml(ctx, {
            mode: dynamicMode,
            title: run.topicResult?.title || run.topicInput || run.companyName,
            companyName: run.companyName,
            segments,
            durationSec: estSec,
            codeAnimStyleId: pp?.codeAnimStyleId,
            template: loadedTemplate,
            referenceAnalysis: run.referenceAnalysis,
            customPalette: plan?.publicAssets?.customPalette,
          })
          if (dynRes.ok && dynRes.html) {
            html = dynRes.html
            renderEngineLabel = dynRes.modeLabel
          } else {
            audioNote = `${audioNote ? `${audioNote} · ` : ''}动态动效生成降级为标准母版 ${tpl.id}（${String(dynRes.error || '').slice(0, 32)}）`
          }
        }

        if (!html) {
          const fontFilePath = plan?.publicAssets?.fontId
            ? resolvePublicAssetFile('fonts', plan.publicAssets.fontId)
            : undefined
          html = renderTemplateHtml({
            templateId: (templateId === 'T1' || templateId === 'T2' || templateId === 'T3') ? templateId : 'T1',
            theme: plan?.palette.theme || tpl.defaultTheme,
            accent: plan?.palette.accent || tpl.defaultAccent,
            companyName: run.companyName,
            title: run.topicResult?.title || run.topicInput || run.companyName,
            segments,
            totalDurationSec: estSec,
            customPalette: plan?.publicAssets?.customPalette,
            fontFilePath,
          })
          renderEngineLabel = tpl.name
        }

        run.renderResult = { subStep: `正在逐帧渲染「${renderEngineLabel}」（约 ${estSec} 秒）…`, progress: 62 }
        saveRun(run)

        const rawVideoPath = finalAudioPath ? join(outDir, `${run.id}-${verTag}-raw.mp4`) : finalVideoPath
        const rendered = await renderCodeAnimHtml({
          html,
          outputPath: rawVideoPath,
          width: 1080,
          height: 1920,
          fps: 24,
          duration: estSec,
          workDir: outDir,
        })
        if (!rendered.success || !rendered.output || !existsSync(rendered.output)) {
          throw new Error(rendered.error || '动效渲染未生成视频文件')
        }
        if (finalAudioPath && existsSync(finalAudioPath)) {
          run.renderResult = { subStep: '正在合并音视频轨…', progress: 88 }
          saveRun(run)
          const ok = await muxVideoAndAudio(rendered.output, finalAudioPath, finalVideoPath)
          if (!ok) {
            writeFileSync(finalVideoPath, readFileSync(rendered.output))
            audioNote = '音轨合并未成功，已保留无声高清画面'
          }
        } else if (rendered.output !== finalVideoPath) {
          writeFileSync(finalVideoPath, readFileSync(rendered.output))
        }
      } catch (err: any) {
        const msg = err instanceof Error ? err.message : String(err || '代码动画渲染失败')
        run.renderResult = { subStep: '渲染失败', progress: 0, fallbackAvailable: false }
        setStep(run, 5, { status: 'failed', error: msg })
        run.status = 'failed'
        saveRun(run)
        return
      }
    }

    if (run.cancelled) return

    // Step 5D: Optional Public Asset outro (image or video) seamlessly appended using bundled FFmpeg
    if (plan?.publicAssets?.outroId && existsSync(finalVideoPath)) {
      const outroFile = resolvePublicAssetFile('intro_outro', plan.publicAssets.outroId)
      if (outroFile && existsSync(outroFile)) {
        try {
          const ffmpegBin = resolveFfmpegBin()
          run.renderResult = { subStep: `正在拼接片尾「${plan.publicAssets.outroName || '片尾'}」…`, progress: 94 }
          saveRun(run)
          const outroExt = extname(outroFile).toLowerCase()
          const isOutroImage = ['.png', '.jpg', '.jpeg', '.webp'].includes(outroExt)
          const normMain = join(outDir, `${run.id}-${verTag}-main-norm.mp4`)
          const normOutro = join(outDir, `${run.id}-${verTag}-outro-norm.mp4`)
          const concatList = join(outDir, `${run.id}-${verTag}-concat.txt`)
          const mergedPath = join(outDir, `${run.id}-${verTag}-merged.mp4`)

          await execFileAsync(ffmpegBin, [
            '-y', '-i', finalVideoPath,
            '-vf', 'scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2,fps=24,format=yuv420p',
            '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22',
            '-c:a', 'aac', '-ar', '44100', '-ac', '2', '-b:a', '128k',
            normMain,
          ], { timeout: 120_000 })

          if (isOutroImage) {
            await execFileAsync(ffmpegBin, [
              '-y', '-loop', '1', '-t', '2.5', '-i', outroFile,
              '-f', 'lavfi', '-t', '2.5', '-i', 'anullsrc=r=44100:cl=stereo',
              '-vf', 'scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2,fps=24,format=yuv420p',
              '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22',
              '-c:a', 'aac', '-ar', '44100', '-ac', '2', '-b:a', '128k', '-shortest',
              normOutro,
            ], { timeout: 60_000 })
          } else {
            await execFileAsync(ffmpegBin, [
              '-y', '-i', outroFile,
              '-f', 'lavfi', '-t', '0.1', '-i', 'anullsrc=r=44100:cl=stereo',
              '-vf', 'scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2,fps=24,format=yuv420p',
              '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22',
              '-c:a', 'aac', '-ar', '44100', '-ac', '2', '-b:a', '128k',
              normOutro,
            ], { timeout: 120_000 })
          }

          writeFileSync(concatList, `file '${normMain.replace(/'/g, "'\\''")}'\nfile '${normOutro.replace(/'/g, "'\\''")}'\n`, 'utf8')
          await execFileAsync(ffmpegBin, [
            '-y', '-f', 'concat', '-safe', '0', '-i', concatList,
            '-c', 'copy', mergedPath,
          ], { timeout: 60_000 })
          if (existsSync(mergedPath) && statSync(mergedPath).size > 0) {
            writeFileSync(finalVideoPath, readFileSync(mergedPath))
            audioNote = `${audioNote ? `${audioNote} · ` : ''}已拼接片尾「${plan.publicAssets.outroName || '片尾'}」`
          }
        } catch {
          audioNote = `${audioNote ? `${audioNote} · ` : ''}片尾拼接跳过（已保留主片）`
        }
      }
    }

    // Step 5E: Persist reusable cloned template into Template Center when requested
    if (pp?.track === 'clone' && pp.cloneSaveTemplate && !run.savedTemplateId) {
      try {
        const refName = run.referenceAnalysis?.fileName || pp.referenceVideoName || run.topicResult?.title || '同款模板'
        const tplName = `同款配方 · ${refName.replace(/\.[^.]+$/, '').slice(0, 24)}`
        const saved = saveWorkflowTemplate({
          name: tplName,
          description: run.referenceAnalysis?.summary || `从快速构建「扒同款复刻」沉淀的风格配方（母版 ${templateId}）`,
          category: route === 'digital_human' ? 'digital-human' : 'code-anim',
          scope: 'space',
          spaceId: run.spaceId,
          status: 'active',
          tags: ['扒同款', run.referenceAnalysis?.pacingStyle || '复刻', templateId],
          triggers: [tplName, run.topicResult?.title?.slice(0, 12) || '同款复刻'],
          steps: segments.map((s, idx) => ({
            order: idx + 1,
            title: s.part,
            detail: `${s.visual}（约 ${s.estSec} 秒）`,
          })),
          codeAnim: {
            styleId: pp.codeAnimStyleId || undefined,
            orientation: 'vertical',
            duration: Math.round(audioDuration || run.scriptResult?.totalEstSec || 18),
            note: run.referenceAnalysis?.summary || undefined,
          },
          createdBy: 'ai',
          from: 'quick-build-clone',
        })
        run.savedTemplateId = saved.id
        audioNote = `${audioNote ? `${audioNote} · ` : ''}已沉淀为模板「${saved.name}」`
      } catch { /* non-fatal */ }
    }

    const finalProbe = await probeMediaInfo(finalVideoPath)
    const sizeBytes = existsSync(finalVideoPath) ? statSync(finalVideoPath).size : 0
    const durationSec = Math.max(1, Math.round(finalProbe.durationSec || audioDuration || run.scriptResult?.totalEstSec || 18))
    const ver: QuickBuildVersion = {
      version: verTag,
      label: nextVerNum === 1 ? 'v1 初版成片' : `v${nextVerNum} 修改版`,
      route,
      routeLabel: ROUTE_LABELS[route],
      filePath: finalVideoPath,
      durationSec,
      sizeBytes,
      createdAt: Date.now(),
      note: run.lastRevision?.feedback ? `修改自：${run.lastRevision.feedback.slice(0, 36)}` : undefined,
    }
    run.versions.push(ver)
    run.activeVersion = verTag
    run.renderResult = { subStep: '渲染完成', progress: 100, audioNote: audioNote || undefined }
    setStep(run, 5, {
      status: 'done',
      detail: `${ver.label} · ${renderEngineLabel || plan?.templateId || templateId} · ${durationSec}秒${audioNote ? ` · ${audioNote}` : ''}`,
    })
  }

  async function advancePipeline(run: QuickBuildRun, fromStep: number) {
    if (activePipelineRuns.has(run.id)) return
    activePipelineRuns.add(run.id)
    runCache.set(run.id, run)
    try {
      for (let step = fromStep; step <= 6; step += 1) {
        if (run.cancelled) {
          run.status = 'cancelled'
          saveRun(run)
          return
        }
        if (step === 1) {
          await executeStep1(run)
        } else if (step === 2) {
          if (run.preconfirmedTopic && run.topicResult?.title) {
            setStep(run, 2, { status: 'done', detail: run.topicResult.title })
          } else {
            await executeStep2(run)
            if (run.reviewMode) {
              setStep(run, 2, { status: 'awaiting_review', detail: run.topicResult?.title })
              run.status = 'awaiting_review'
              saveRun(run)
              return
            }
            setStep(run, 2, { status: 'done', detail: run.topicResult?.title })
          }
        } else if (step === 3) {
          await executeStep3(run)
          if (run.reviewMode) {
            setStep(run, 3, { status: 'awaiting_review', detail: run.directorPlan?.templateName || run.routeResult?.routeLabel })
            run.status = 'awaiting_review'
            saveRun(run)
            return
          }
          setStep(run, 3, { status: 'done', detail: run.directorPlan?.templateName || run.routeResult?.routeLabel })
        } else if (step === 4) {
          await executeStep4(run)
          if (run.status === 'failed' || run.cancelled) return
          const shouldSkipStep4 = Boolean(run.skipStep4Review)
          if (run.reviewMode && !shouldSkipStep4) {
            setStep(run, 4, { status: 'awaiting_review', detail: `${run.scriptResult?.totalWords || 0} 字 · 约 ${run.scriptResult?.totalEstSec || 0} 秒` })
            run.status = 'awaiting_review'
            saveRun(run)
            return
          }
          setStep(run, 4, { status: 'done', detail: `${run.scriptResult?.totalWords || 0} 字 · 约 ${run.scriptResult?.totalEstSec || 0} 秒` })
        } else if (step === 5) {
          await executeStep5(run)
          if (run.status === 'failed' || run.cancelled) return
        } else if (step === 6) {
          setStep(run, 6, {
            status: 'awaiting_review',
            detail: `待审核入库（当前 ${run.activeVersion || 'v1'}）`,
          })
          run.status = 'awaiting_review'
          saveRun(run)
          return
        }
      }
    } catch (err: any) {
      const msg = err instanceof Error ? err.message : String(err || '流水线执行失败')
      setStep(run, run.currentStep || fromStep, { status: 'failed', error: msg })
      run.status = 'failed'
      saveRun(run)
    } finally {
      activePipelineRuns.delete(run.id)
    }
  }

  /**
   * Recover a persisted `running` task whose in-memory pipeline loop was killed when the app exited.
   * - If Step 5 already has a valid `pendingCloudVideoTask.taskId`, automatically resumes polling without double-charging.
   * - If interrupted recently (< 2 hours), automatically resumes from `currentStep`.
   * - If stale (>= 2 hours) with no valid cloud task, marks failed so the user can retry instead of hanging forever.
   */
  function recoverOrphanedRun(run: QuickBuildRun): QuickBuildRun {
    if (!run || run.status !== 'running' || run.cancelled) return run
    if (run.runMode === 'chat') return run
    if (activePipelineRuns.has(run.id)) return run
    runCache.set(run.id, run)
    const resumeStep = Math.max(1, Math.min(6, Number(run.currentStep || 1)))
    const pending = run.pendingCloudVideoTask
    const hasValidCloudTask = Boolean(
      resumeStep === 5
      && pending?.taskId
      && (Date.now() - (pending.submittedAt || 0) < 12 * 3600_000),
    )
    const ageMs = Date.now() - (run.updatedAt || run.createdAt || 0)
    if (hasValidCloudTask) {
      const prevProgress = Math.max(50, Math.min(82, Number(run.renderResult?.progress || 50)))
      run.renderResult = {
        ...(run.renderResult || {}),
        progress: prevProgress,
        subStep: `应用重启后自动续查云端任务（${pending!.taskId}），不会重复扣费…`,
      }
      saveRun(run)
      void advancePipeline(run, 5)
      return run
    }
    if (ageMs < 2 * 3600_000) {
      if (resumeStep === 5) {
        run.renderResult = {
          ...(run.renderResult || { progress: 15 }),
          subStep: '应用重启后自动恢复生成进度…',
        }
      } else {
        setStep(run, resumeStep, { status: 'running', detail: '应用重启后自动恢复执行…' })
      }
      saveRun(run)
      void advancePipeline(run, resumeStep)
      return run
    }
    setStep(run, resumeStep, { status: 'failed', error: '应用重启导致任务中断，请点击「重试当前步骤」继续' })
    run.status = 'failed'
    saveRun(run)
    return run
  }

  // Auto-recover any orphaned running tasks and sync remote studio config shortly after app startup
  setTimeout(() => {
    void syncRemoteStudioConfig().catch(() => {})
    try {
      for (const sp of listSpaces()) {
        for (const diskRun of loadSpaceRuns(sp.id)) {
          if (diskRun.status === 'running' && !diskRun.cancelled) {
            const live = runCache.get(diskRun.id) || diskRun
            runCache.set(live.id, live)
            recoverOrphanedRun(live)
          }
        }
      }
    } catch { /* ignore startup recovery errors */ }
  }, 1500)

  async function buildRevisionPlan(run: QuickBuildRun, fromStep: number, feedback: string): Promise<QuickBuildRevisionPlan> {
    const clean = feedback.trim()
    let forceRoute: QuickBuildRoute | undefined
    if (/纯动画|纯代码|不要数字人|换成动画/.test(clean)) forceRoute = 'animation'
    else if (/纯数字人|全数字人|不要动画/.test(clean)) forceRoute = 'digital_human'
    else if (/混剪|数字人.*动画|动画.*数字人/.test(clean)) forceRoute = 'hybrid'

    let forceTemplateId: QuickBuildTemplateId | undefined
    const tplMatch = clean.match(/\b(T[1-5])\b/i)
    if (tplMatch) forceTemplateId = tplMatch[1].toUpperCase() as QuickBuildTemplateId
    else if (/单屏|逐字|新闻|播报|快讯/.test(clean)) forceTemplateId = 'T1'
    else if (/步骤|清单|第一步|避坑/.test(clean)) forceTemplateId = 'T2'
    else if (/金句|大字|强观点|切屏/.test(clean)) forceTemplateId = 'T3'

    let forceAudioMode: QuickBuildAudioMode | undefined
    if (/纯音乐|不要配音|不用配音|只要音乐|去掉人声/.test(clean)) forceAudioMode = 'bgm_only'
    else if (/纯人声|不要音乐|不要BGM|去掉音乐/.test(clean)) forceAudioMode = 'voice_only'
    else if (/加配音|配音.*音乐|人声.*音乐/.test(clean)) forceAudioMode = 'voice_with_bgm'

    const isLayoutOrRenderOnly = fromStep >= 5
      && !forceRoute
      && !forceTemplateId
      && !forceAudioMode
      && /压住|遮挡|遮住|挡住|裁切|裁掉|没显示|显示不全|看不到|露出来|展示出来|贴底|底部|安全区|排版|字太|字体|行距|滚动|重渲/.test(clean)
      && !/文案|脚本|改字|重写|内容不对|换个选题|加一段|删一段/.test(clean)

    let defaultTarget: 2 | 3 | 4 | 5 = fromStep <= 2 ? 2 : fromStep === 3 ? 3 : isLayoutOrRenderOnly ? 5 : 4
    if (/选题|热点|主题|方向|角度/.test(clean)) defaultTarget = 2
    else if (forceRoute || forceTemplateId || forceAudioMode || /形态|模板|母版|风格|数字人|版式|换音乐|换BGM|换声音|换音色/.test(clean)) defaultTarget = 3

    const targetNames: Record<2 | 3 | 4 | 5, string> = {
      2: '第 2 步（重新融合主题与热点选题）',
      3: '第 3 步（AI 导演重新选择母版与配音配乐）',
      4: '第 4 步（按新要求重写脚本文案并重新渲染）',
      5: '第 5 步（保留文案不变，只调整画面安全区排版并重新渲染）',
    }

    if (isLayoutOrRenderOnly) {
      return {
        fromStep,
        feedback: clean,
        issues: [`画面排版问题：${clean}（无需修改脚本文案）`],
        actions: [
          '保持现有脚本文案一字不改，不把排版要求写进正文',
          '保持底部安全区与自动滚动排版，确保最后一段文字完整展示不被压住',
          '保留旧版成片（v1），重新渲染新版供对比预览',
        ],
        target: 5,
        targetName: targetNames[5],
      }
    }

    if (defaultModelInfo(ctx)) {
      try {
        const res = await callModel(ctx, {
          system: '你是短视频制作总监。用户打回了当前步骤并提出意见，请收集问题并给出具体可执行的修改方案。只输出合法 JSON，不要 markdown。格式：{"issues":["收集到的问题1","问题2"],"actions":["具体修改动作1","具体修改动作2"],"target":5}。注意：如果用户只是反馈画面被压住、遮挡、显示不全、字体太大或排版问题，且没有要求改文案内容，target 必须填 5（只重渲画面不改文案）；如果用户要换母版/换音色/换BGM，target 填 3。',
          user: `当前打回步骤：第 ${fromStep} 步\n当前选题：${run.topicResult?.title || ''}\n当前母版：${run.directorPlan?.templateName || run.routeResult?.templateName || ''}\n当前音频：${run.directorPlan ? `${AUDIO_MODE_LABELS[run.directorPlan.audio.mode]} / ${run.directorPlan.audio.voiceName} / ${run.directorPlan.audio.bgmName}` : ''}\n用户意见：${clean}\n请判断最合理的回退步骤 target（2=重做选题，3=重选母版或配音配乐，4=改脚本并重渲染，5=文案不变仅重渲），并输出问题列表与修改方案。`,
          maxTokens: 700,
          taskKey: 'planDirector',
        })
        const parsed = extractJson(res.text)
        const t = Number(parsed?.target)
        const target: 2 | 3 | 4 | 5 = (t === 2 || t === 3 || t === 4 || t === 5) ? t : defaultTarget
        const issues = Array.isArray(parsed?.issues) && parsed.issues.length
          ? parsed.issues.map((x: any) => String(x).trim()).filter(Boolean)
          : [`用户指出：${clean}`]
        const actions = Array.isArray(parsed?.actions) && parsed.actions.length
          ? parsed.actions.map((x: any) => String(x).trim()).filter(Boolean)
          : [`按意见调整并从${targetNames[target]}重新生成`]
        return {
          fromStep,
          feedback: clean,
          issues,
          actions,
          target,
          targetName: targetNames[target],
          forceRoute,
          forceTemplateId,
          forceAudioMode,
        }
      } catch { /* fallback below */ }
    }

    return {
      fromStep,
      feedback: clean,
      issues: [`第 ${fromStep} 步未达到预期：${clean}`],
      actions: [
        forceTemplateId ? `母版切换为「${getTemplateSpec(forceTemplateId).name}」` : (forceAudioMode ? `音频模式切换为「${AUDIO_MODE_LABELS[forceAudioMode]}」` : `针对意见调整对应配置并保留其余已确认上下文`),
        fromStep === 6 ? '保留当前成片为历史版本（v1），重新渲染新版本供对比' : `从${targetNames[defaultTarget]}重新生成`,
      ],
      target: defaultTarget,
      targetName: targetNames[defaultTarget],
      forceRoute,
      forceTemplateId,
      forceAudioMode,
    }
  }

  return [
    register('/digital-human-studio/quick-build/model-routing', async (req, res) => {
      res.setHeader?.('cache-control', 'no-store')
      const method = String(req.method || 'GET').toUpperCase()
      try {
        const fetchImageModelsSafe = async () => {
          try {
            if (deps.listImageModels) return await deps.listImageModels()
          } catch { /* ignore */ }
          return { models: [] as string[], note: '' }
        }
        if (method === 'GET') {
          const url = new URL(String(req.url || '/'), `http://${req.headers.host || '127.0.0.1'}`)
          const forceRefresh = url.searchParams.get('refresh') === '1'
          const [{ models, defaultModel, source }, imgListed] = await Promise.all([
            listAvailableChatModels(ctx, forceRefresh),
            fetchImageModelsSafe(),
            forceRefresh ? syncRemoteStudioConfig({ force: true }).catch(() => null) : Promise.resolve(null),
          ])
          const remoteSnap = readCachedRemoteStudioConfig()
          const remoteAi = getRemoteAiNodeModels()
          const remoteStock = getRemoteStockMediaKeys()
          sendJson(res, 200, {
            success: true,
            routing: readQuickBuildModelRouting(),
            stockKeys: readStockMediaKeys(),
            availableModels: models,
            availableImageModels: imgListed.models,
            imageModelsNote: imgListed.note || '',
            defaultModel,
            source,
            remoteManaged: {
              url: resolveRemoteConfigUrl().url,
              version: remoteSnap?.payload?.version ?? null,
              lastSyncedAt: remoteSnap?.fetchedAt || 0,
              aiNodeLock: remoteAi.lockUserOverride,
              aiNodeCount: Object.keys(remoteAi.routing).length,
              stockKeysLock: remoteStock.lockUserOverride,
              hasRemoteStockKeys: Boolean(remoteStock.pexelsApiKey || remoteStock.pixabayApiKey),
            },
          })
          return
        }
        if (method !== 'POST') {
          sendJson(res, 405, { success: false, error: 'method not allowed' })
          return
        }
        if (!sameOrigin(req)) {
          sendJson(res, 403, { success: false, error: 'origin not allowed' })
          return
        }
        const body = await readJson(req)
        const saved = saveQuickBuildSettings({
          quickBuildModels: body?.routing && typeof body.routing === 'object' ? body.routing : undefined,
          pexelsApiKey: typeof body?.pexelsApiKey === 'string' ? body.pexelsApiKey : undefined,
          pixabayApiKey: typeof body?.pixabayApiKey === 'string' ? body.pixabayApiKey : undefined,
        })
        const [{ models, defaultModel }, imgListed] = await Promise.all([
          listAvailableChatModels(ctx),
          fetchImageModelsSafe(),
        ])
        sendJson(res, 200, {
          success: true,
          routing: saved.routing,
          stockKeys: saved.stockKeys,
          availableModels: models,
          availableImageModels: imgListed.models,
          imageModelsNote: imgListed.note || '',
          defaultModel,
        })
      } catch (e: any) {
        sendJson(res, 500, { success: false, error: e?.message || '读写模型路由配置失败' })
      }
    }),

    register('/digital-human-studio/quick-build/companies', async (_req, res) => {
      res.setHeader?.('cache-control', 'no-store')
      try {
        const companies = listSpaces().map(sp => summarizeCompany(sp))
        sendJson(res, 200, { success: true, activeSpaceId: getActiveSpaceId(), companies })
      } catch (e: any) {
        sendJson(res, 500, { success: false, error: e?.message || '读取公司列表失败' })
      }
    }),

    register('/digital-human-studio/quick-build/catalog', async (req, res) => {
      res.setHeader?.('cache-control', 'no-store')
      try {
        const url = new URL(String(req.url || '/'), `http://${req.headers.host || '127.0.0.1'}`)
        const spaceParam = String(url.searchParams.get('space') || '').trim()
        const spaceId = isSpaceId(spaceParam) ? spaceParam : getActiveSpaceId()
        const root = spaceAssetRoot(spaceId)
        const lib = readSpaceLibrary(root)
        if (deps.uploadPublicImage && lib.avatars.length > 0) {
          const uploadImg = deps.uploadPublicImage
          void (async () => {
            for (const av of lib.avatars) {
              const curCover = String(av.raw?.coverUrl || '').trim()
              if (/^https?:\/\//i.test(curCover) && !/^https?:\/\/(127\.0\.0\.1|localhost)/i.test(curCover)) continue
              const localCoverRel = String(av.raw?.localCover || '').trim()
              if (!localCoverRel) continue
              const coverAbs = [join(root, localCoverRel), join(root, 'avatars', localCoverRel)].find(p => existsSync(p))
              if (!coverAbs) continue
              try {
                const uploaded = await uploadImg(coverAbs)
                if (/^https?:\/\//i.test(uploaded)) {
                  persistAvatarPublicCoverUrl(root, av.id, uploaded)
                }
              } catch {
                // ignore background sync error
              }
            }
          })()
        }
        const codeAnimRes = listCodeAnimStyles({ featuredOnly: true, limit: 36 })
        const customTemplates = listTemplates({ spaceId, includeGlobal: true, includeDisabled: false }).slice(0, 40)
        sendJson(res, 200, {
          success: true,
          spaceId,
          bgmShelfDir: mixcutMusicShelf(),
          templates: QUICK_BUILD_TEMPLATES,
          customTemplates: customTemplates.map(t => ({
            id: t.id,
            name: t.name,
            description: t.description,
            category: t.category,
            scope: t.scope,
            version: t.version,
            useCount: t.useCount,
            codeAnimStyleId: t.codeAnimStyleId,
            coverUrl: t.coverUrl,
            tags: t.tags,
          })),
          codeAnimTotal: codeAnimRes.total,
          codeAnimSeries: codeAnimRes.series,
          codeAnimFeatured: codeAnimRes.items,
          avatars: lib.avatars.map(a => {
            const localCover = String(a.raw?.localCover || '').trim()
            const coverUrl = localCover
              ? `/digital-human-studio/digital-human/asset?type=avatar&space=${encodeURIComponent(spaceId)}&file=${encodeURIComponent(localCover)}`
              : String(a.raw?.coverUrl || '').trim()
            const upperCode = String(a.modelCode || '').toUpperCase()
            const rawVideo = String(a.raw?.videoUrl || a.raw?.sampleUrl || '').trim()
            const localSample = String(a.raw?.localSample || '').trim()
            const isVideo = upperCode.includes('MAX') || upperCode === 'VPRO' || upperCode === 'PRO' || /\.(mp4|mov|m4v|webm)(\?|$)/i.test(localSample || rawVideo)
            return {
              id: a.id,
              name: a.name,
              modelCode: a.modelCode || '',
              mediaType: isVideo ? 'video' : 'image',
              isDefault: Boolean(a.isDefault),
              coverUrl,
              width: Number(a.raw?.width || 0) || undefined,
              height: Number(a.raw?.height || 0) || undefined,
              durationSec: Number(a.raw?.durationSec || 0) || undefined,
              hasPublicVideo: /^https?:\/\//i.test(rawVideo) && !/^https?:\/\/(127\.0\.0\.1|localhost)/i.test(rawVideo) && !/\.(png|jpe?g|webp|gif)(\?|$)/i.test(rawVideo),
            }
          }),
          voices: listVoiceOptions(lib.voices),
          bgms: listBgmOptions(),
          presets: listPublicAssetsByCategory('presets').map(p => ({
            id: p.id,
            name: p.name,
            source: p.source,
            note: p.note,
            preset: p.preset,
          })),
          fonts: listPublicAssetsByCategory('fonts').map(f => ({
            id: f.id,
            name: f.name,
            source: f.source,
            note: f.note,
          })),
          introOutros: listPublicAssetsByCategory('intro_outro').map(o => ({
            id: o.id,
            name: o.name,
            mediaType: o.mediaType,
            note: o.note,
          })),
          audioModes: (Object.keys(AUDIO_MODE_LABELS) as QuickBuildAudioMode[]).map(id => ({
            id,
            label: AUDIO_MODE_LABELS[id],
          })),
        })
      } catch (e: any) {
        sendJson(res, 500, { success: false, error: e?.message || '读取母版与音频目录失败' })
      }
    }),

    register('/digital-human-studio/quick-build/avatar/upload-photo', async (req, res) => {
      res.setHeader?.('cache-control', 'no-store')
      if (String(req.method || 'GET').toUpperCase() !== 'POST') {
        sendJson(res, 405, { success: false, error: 'method not allowed' })
        return
      }
      if (!sameOrigin(req)) {
        sendJson(res, 403, { success: false, error: 'origin not allowed' })
        return
      }
      try {
        const body = await readJson(req)
        const spaceParam = String(body?.spaceId || '').trim()
        const spaceId = isSpaceId(spaceParam) ? spaceParam : getActiveSpaceId()
        const rawName = String(body?.name || '').trim().replace(/\.[^.]+$/, '')
        const dataUrl = String(body?.dataUrl || '').trim()
        const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(dataUrl)
        if (!match) throw new Error('请上传有效的 JPG / PNG / WebP 人像照片')
        const mime = match[1].toLowerCase()
        const ext = mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : 'jpg'
        const bytes = Buffer.from(match[2], 'base64')
        if (bytes.length < 1024) throw new Error('图片文件过小或已损坏')
        if (bytes.length > 20 * 1024 * 1024) throw new Error('照片大小请控制在 20MB 以内')
        const root = spaceAssetRoot(spaceId)
        const avatarId = `xpro-${Date.now()}`
        const relDir = `avatars/${avatarId}`
        const absDir = join(root, relDir)
        mkdirSync(absDir, { recursive: true })
        const coverRel = `${relDir}/cover.${ext}`
        const coverAbs = join(root, coverRel)
        writeFileSync(coverAbs, bytes)
        let publicUrl = `/digital-human-studio/digital-human/asset?type=avatar&space=${encodeURIComponent(spaceId)}&file=${encodeURIComponent(coverRel)}`
        if (deps.uploadPublicImage) {
          try {
            const uploaded = await deps.uploadPublicImage(coverAbs)
            if (/^https?:\/\//i.test(uploaded)) publicUrl = uploaded
          } catch {
            // keep local url if upload temporarily unavailable
          }
        }
        const libPath = join(root, 'library.json')
        let libData: any = { avatars: [], voices: [] }
        if (existsSync(libPath)) {
          try { libData = JSON.parse(readFileSync(libPath, 'utf8')) } catch { /* ignore */ }
        }
        if (!Array.isArray(libData.avatars)) libData.avatars = []
        const nowIso = new Date().toISOString()
        const displayName = (rawName || `照片形象 ${String(Date.now()).slice(-4)}`).slice(0, 32)
        const newEntry = {
          id: avatarId,
          type: 'avatar',
          name: displayName,
          modelCode: 'XPro',
          coverUrl: publicUrl,
          sampleUrl: publicUrl,
          localCover: coverRel,
          localSample: coverRel,
          isDefault: libData.avatars.length === 0,
          createdAt: nowIso,
          updatedAt: nowIso,
        }
        libData.avatars.unshift(newEntry)
        writeFileSync(libPath, `${JSON.stringify(libData, null, 2)}\n`, 'utf8')
        sendJson(res, 200, {
          success: true,
          avatar: {
            id: avatarId,
            name: displayName,
            modelCode: 'XPro',
            mediaType: 'image',
            isDefault: newEntry.isDefault,
            coverUrl: `/digital-human-studio/digital-human/asset?type=avatar&space=${encodeURIComponent(spaceId)}&file=${encodeURIComponent(coverRel)}`,
          },
        })
      } catch (e: any) {
        sendJson(res, 400, { success: false, error: e?.message || '上传人像照片失败' })
      }
    }),

    register('/digital-human-studio/quick-build/avatar/upload-video', async (req, res) => {
      res.setHeader?.('cache-control', 'no-store')
      if (String(req.method || 'GET').toUpperCase() !== 'POST') {
        sendJson(res, 405, { success: false, error: 'method not allowed' })
        return
      }
      if (!sameOrigin(req)) {
        sendJson(res, 403, { success: false, error: 'origin not allowed' })
        return
      }
      try {
        const url = new URL(String(req.url || '/'), `http://${req.headers.host || '127.0.0.1'}`)
        const spaceParam = String(url.searchParams.get('space') || req.headers['x-space-id'] || '').trim()
        const spaceId = isSpaceId(spaceParam) ? spaceParam : getActiveSpaceId()
        const rawHeaderName = String(req.headers['x-file-name'] || '').trim()
        let decodedName = ''
        try { decodedName = decodeURIComponent(rawHeaderName) } catch { decodedName = rawHeaderName }
        const baseName = basename(decodedName || 'avatar.mp4').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').trim()
        const extMatch = /\.(mp4|mov|m4v|webm)$/i.exec(baseName)
        if (!extMatch) {
          sendJson(res, 400, { success: false, error: '请上传 MP4 / MOV / M4V / WebM 格式的底片视频' })
          return
        }
        const ext = extMatch[1].toLowerCase()
        const maxBytes = 150 * 1024 * 1024
        const buf: Buffer = await new Promise((resolveBuf, rejectBuf) => {
          const chunks: Buffer[] = []
          let total = 0
          req.on('data', (chunk: Buffer) => {
            total += chunk.length
            if (total > maxBytes) {
              rejectBuf(new Error('底片视频不能超过 150MB'))
              req.destroy()
              return
            }
            chunks.push(chunk)
          })
          req.on('end', () => resolveBuf(Buffer.concat(chunks)))
          req.on('error', rejectBuf)
        })
        if (buf.length < 4096) throw new Error('视频文件过小或已损坏')

        const root = spaceAssetRoot(spaceId)
        const avatarId = `max-${Date.now()}`
        const relDir = `avatars/${avatarId}`
        const absDir = join(root, relDir)
        mkdirSync(absDir, { recursive: true })
        const sampleRel = `${relDir}/sample.${ext}`
        const sampleAbs = join(root, sampleRel)
        writeFileSync(sampleAbs, buf)

        // Extract cover thumbnail via FFmpeg
        const coverRel = `${relDir}/cover.jpg`
        const coverAbs = join(root, coverRel)
        let hasCover = false
        try {
          const ffmpeg = resolveFfmpegBin()
          try {
            await execFileAsync(ffmpeg, ['-y', '-ss', '0.3', '-i', sampleAbs, '-frames:v', '1', '-q:v', '2', coverAbs], { timeout: 20_000 })
          } catch {
            await execFileAsync(ffmpeg, ['-y', '-i', sampleAbs, '-frames:v', '1', '-q:v', '2', coverAbs], { timeout: 20_000 })
          }
          hasCover = existsSync(coverAbs) && statSync(coverAbs).size > 200
        } catch {
          hasCover = false
        }

        // Probe media info (width, height, duration)
        let width = 0
        let height = 0
        let durationSec = 0
        try {
          const info = await probeMediaInfo(sampleAbs)
          width = Number(info?.width || 0) || 0
          height = Number(info?.height || 0) || 0
          durationSec = Number(info?.durationSec || 0) || 0
        } catch { /* ignore probe failure */ }

        // Upload video to public Qiniu URL for Max submitVideo
        let publicVideoUrl = ''
        let uploadWarning = ''
        if (deps.uploadPublicVideo) {
          try {
            const uploaded = await deps.uploadPublicVideo(sampleAbs)
            if (/^https?:\/\//i.test(uploaded)) publicVideoUrl = uploaded
          } catch (upErr: any) {
            uploadWarning = String(upErr?.message || '七牛云上传暂不可用，生成时会自动重试')
          }
        }
        let publicCoverUrl = hasCover
          ? `/digital-human-studio/digital-human/asset?type=avatar&space=${encodeURIComponent(spaceId)}&file=${encodeURIComponent(coverRel)}`
          : ''
        if (hasCover && deps.uploadPublicImage) {
          try {
            const uploadedCover = await deps.uploadPublicImage(coverAbs)
            if (/^https?:\/\//i.test(uploadedCover)) publicCoverUrl = uploadedCover
          } catch { /* keep local cover */ }
        }

        const libPath = join(root, 'library.json')
        let libData: any = { version: 1, avatars: [], voices: [] }
        if (existsSync(libPath)) {
          try { libData = JSON.parse(readFileSync(libPath, 'utf8')) } catch { /* ignore */ }
        }
        if (!Array.isArray(libData.avatars)) libData.avatars = []
        const nowIso = new Date().toISOString()
        const rawName = baseName.replace(/\.[^.]+$/, '').trim()
        const displayName = (rawName || `Max底片 ${String(Date.now()).slice(-4)}`).slice(0, 32)
        const newEntry = {
          id: avatarId,
          type: 'avatar',
          name: displayName,
          modelCode: 'Max',
          coverUrl: publicCoverUrl,
          sampleUrl: publicVideoUrl || `/digital-human-studio/digital-human/asset?type=avatar&space=${encodeURIComponent(spaceId)}&file=${encodeURIComponent(sampleRel)}`,
          videoUrl: publicVideoUrl,
          localCover: hasCover ? coverRel : '',
          localSample: sampleRel,
          width: width || undefined,
          height: height || undefined,
          durationSec: durationSec ? Math.round(durationSec * 10) / 10 : undefined,
          isDefault: libData.avatars.length === 0,
          createdAt: nowIso,
          updatedAt: nowIso,
        }
        libData.avatars.unshift(newEntry)
        writeFileSync(libPath, `${JSON.stringify(libData, null, 2)}
`, 'utf8')
        sendJson(res, 200, {
          success: true,
          warning: uploadWarning || undefined,
          avatar: {
            id: avatarId,
            name: displayName,
            modelCode: 'Max',
            mediaType: 'video',
            isDefault: newEntry.isDefault,
            coverUrl: hasCover
              ? `/digital-human-studio/digital-human/asset?type=avatar&space=${encodeURIComponent(spaceId)}&file=${encodeURIComponent(coverRel)}`
              : '',
            width: newEntry.width,
            height: newEntry.height,
            durationSec: newEntry.durationSec,
            hasPublicVideo: Boolean(publicVideoUrl),
          },
        })
      } catch (e: any) {
        sendJson(res, 400, { success: false, error: e?.message || '上传底片视频失败' })
      }
    }),

    register('/digital-human-studio/quick-build/avatar/fuse', async (req, res) => {
      res.setHeader?.('cache-control', 'no-store')
      if (String(req.method || 'GET').toUpperCase() !== 'POST') {
        sendJson(res, 405, { success: false, error: 'method not allowed' })
        return
      }
      if (!sameOrigin(req)) {
        sendJson(res, 403, { success: false, error: 'origin not allowed' })
        return
      }
      try {
        if (!deps.fuseAvatarPortrait) throw new Error('当前环境暂不支持在线换背景/换服装融合')
        const body = await readJson(req)
        const spaceParam = String(body?.spaceId || '').trim()
        const spaceId = isSpaceId(spaceParam) ? spaceParam : getActiveSpaceId()
        const avatarId = String(body?.avatarId || '').trim()
        const root = spaceAssetRoot(spaceId)
        let avatarImgUrl = String(body?.avatarImgUrl || '').trim()
        const isPublicHttp = (u: string) => /^https?:\/\//i.test(u) && !/^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/i.test(u)
        if (!isPublicHttp(avatarImgUrl) && avatarId) {
          const lib = readSpaceLibrary(root)
          const matched = lib.avatars.find(a => a.id === avatarId)
          const existingPublic = String(matched?.raw?.coverUrl || matched?.raw?.sampleUrl || '').trim()
          if (isPublicHttp(existingPublic)) {
            avatarImgUrl = existingPublic
          } else if (matched?.raw?.localCover && deps.uploadPublicImage) {
            const localRel = String(matched.raw.localCover).trim()
            const abs = [join(root, localRel), join(root, 'avatars', localRel)].find(p => existsSync(p))
            if (abs) {
              avatarImgUrl = await deps.uploadPublicImage(abs)
              if (isPublicHttp(avatarImgUrl)) persistAvatarPublicCoverUrl(root, avatarId, avatarImgUrl)
            }
          }
        }
        if (!isPublicHttp(avatarImgUrl)) {
          throw new Error('未找到有效的数字人形象公网图片，请先上传或重新选择形象')
        }

        const uploadDataUrl = async (dataUrl: string, prefix: string): Promise<string> => {
          const m = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(String(dataUrl || '').trim())
          if (!m) return ''
          if (!deps.uploadPublicImage) throw new Error('未配置七牛云图床上传服务')
          const ext = m[1].toLowerCase().includes('png') ? 'png' : m[1].toLowerCase().includes('webp') ? 'webp' : 'jpg'
          const bytes = Buffer.from(m[2], 'base64')
          const tmpDir = join(root, 'quick-build', 'fuse-refs')
          mkdirSync(tmpDir, { recursive: true })
          const tmpFile = join(tmpDir, `${prefix}-${Date.now()}.${ext}`)
          writeFileSync(tmpFile, bytes)
          return await deps.uploadPublicImage(tmpFile)
        }

        const bgPrompt = String(body?.bgPrompt || '').trim()
        const outfitPrompt = String(body?.outfitPrompt || '').trim()
        let bgImageUrl = String(body?.bgImageUrl || '').trim()
        let outfitImageUrl = String(body?.outfitImageUrl || '').trim()
        const isUsableRef = (u: string) => isPublicHttp(u) || u.startsWith('/')
        if (!isUsableRef(bgImageUrl) && body?.bgImageDataUrl) {
          bgImageUrl = await uploadDataUrl(String(body.bgImageDataUrl), 'bg')
        }
        if (!isUsableRef(outfitImageUrl) && body?.outfitImageDataUrl) {
          outfitImageUrl = await uploadDataUrl(String(body.outfitImageDataUrl), 'outfit')
        }
        if (!bgPrompt && !isUsableRef(bgImageUrl) && !outfitPrompt && !isUsableRef(outfitImageUrl)) {
          sendJson(res, 200, { success: true, fusedUrl: avatarImgUrl })
          return
        }
        const localPort = (req.socket && (req.socket as any).localPort) || 3080
        const selfBase = `http://127.0.0.1:${localPort}`
        const fusedUrl = await deps.fuseAvatarPortrait({
          spaceId,
          avatarImgUrl,
          bgPrompt: bgPrompt || undefined,
          bgImageUrl: isUsableRef(bgImageUrl) ? bgImageUrl : undefined,
          outfitPrompt: outfitPrompt || undefined,
          outfitImageUrl: isUsableRef(outfitImageUrl) ? outfitImageUrl : undefined,
          selfBase,
        })
        sendJson(res, 200, {
          success: true,
          fusedUrl,
          bgImageUrl: isUsableRef(bgImageUrl) ? bgImageUrl : undefined,
          outfitImageUrl: isUsableRef(outfitImageUrl) ? outfitImageUrl : undefined,
        })
      } catch (e: any) {
        sendJson(res, 400, { success: false, error: e?.message || '换背景/换服装融合失败' })
      }
    }),

    register('/digital-human-studio/quick-build/avatar/upscale', async (req, res) => {
      res.setHeader?.('cache-control', 'no-store')
      if (String(req.method || 'GET').toUpperCase() !== 'POST') {
        sendJson(res, 405, { success: false, error: 'method not allowed' })
        return
      }
      if (!sameOrigin(req)) {
        sendJson(res, 403, { success: false, error: 'origin not allowed' })
        return
      }
      try {
        if (!deps.upscaleAvatarPortrait) throw new Error('当前环境暂不支持在线 4K 图片高清化')
        const body = await readJson(req)
        const spaceParam = String(body?.spaceId || '').trim()
        const spaceId = isSpaceId(spaceParam) ? spaceParam : getActiveSpaceId()
        const avatarId = String(body?.avatarId || '').trim()
        const root = spaceAssetRoot(spaceId)
        let avatarImgUrl = String(body?.avatarImgUrl || '').trim()
        const isPublicHttp = (u: string) => /^https?:\/\//i.test(u) && !/^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/i.test(u)
        if (!isPublicHttp(avatarImgUrl) && avatarId) {
          const lib = readSpaceLibrary(root)
          const matched = lib.avatars.find(a => a.id === avatarId)
          const existingPublic = String(matched?.raw?.coverUrl || matched?.raw?.sampleUrl || '').trim()
          if (isPublicHttp(existingPublic)) {
            avatarImgUrl = existingPublic
          } else if (matched?.raw?.localCover && deps.uploadPublicImage) {
            const localRel = String(matched.raw.localCover).trim()
            const abs = [join(root, localRel), join(root, 'avatars', localRel)].find(p => existsSync(p))
            if (abs) {
              avatarImgUrl = await deps.uploadPublicImage(abs)
              if (isPublicHttp(avatarImgUrl)) persistAvatarPublicCoverUrl(root, avatarId, avatarImgUrl)
            }
          }
        }
        if (!isPublicHttp(avatarImgUrl)) {
          throw new Error('未找到有效的数字人形象公网图片，请先上传或重新选择形象')
        }
        const localPort = (req.socket && (req.socket as any).localPort) || 3080
        const selfBase = `http://127.0.0.1:${localPort}`
        const hdUrl = await deps.upscaleAvatarPortrait({ spaceId, avatarImgUrl, selfBase })
        sendJson(res, 200, { success: true, hdUrl })
      } catch (e: any) {
        sendJson(res, 400, { success: false, error: e?.message || '4K 图片高清化失败' })
      }
    }),

    register('/digital-human-studio/quick-build/avatar/save-fused', async (req, res) => {
      res.setHeader?.('cache-control', 'no-store')
      if (String(req.method || 'GET').toUpperCase() !== 'POST') {
        sendJson(res, 405, { success: false, error: 'method not allowed' })
        return
      }
      if (!sameOrigin(req)) {
        sendJson(res, 403, { success: false, error: 'origin not allowed' })
        return
      }
      try {
        const body = await readJson(req)
        const spaceParam = String(body?.spaceId || '').trim()
        const spaceId = isSpaceId(spaceParam) ? spaceParam : getActiveSpaceId()
        const rawName = String(body?.name || '').trim().replace(/\.[^.]+$/, '')
        const imageUrl = String(body?.imageUrl || '').trim()
        if (!imageUrl) throw new Error('缺少要保存的图片地址')
        let bytes: Buffer
        let ext = 'jpg'
        const dataMatch = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(imageUrl)
        if (dataMatch) {
          const mime = dataMatch[1].toLowerCase()
          ext = mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : 'jpg'
          bytes = Buffer.from(dataMatch[2], 'base64')
        } else {
          const localPort = (req.socket && (req.socket as any).localPort) || 3080
          const fetchUrl = imageUrl.startsWith('/') ? `http://127.0.0.1:${localPort}${imageUrl}` : imageUrl
          const resp = await fetch(fetchUrl, { signal: AbortSignal.timeout(45000) })
          if (!resp.ok) throw new Error(`下载效果图失败（HTTP ${resp.status}）`)
          const ct = String(resp.headers.get('content-type') || '').toLowerCase()
          ext = ct.includes('png') ? 'png' : ct.includes('webp') ? 'webp' : 'jpg'
          bytes = Buffer.from(await resp.arrayBuffer())
        }
        if (bytes.length < 1024) throw new Error('效果图文件过小或已损坏')
        const root = spaceAssetRoot(spaceId)
        const avatarId = `xpro-${Date.now()}`
        const relDir = `avatars/${avatarId}`
        const absDir = join(root, relDir)
        mkdirSync(absDir, { recursive: true })
        const coverRel = `${relDir}/cover.${ext}`
        const coverAbs = join(root, coverRel)
        writeFileSync(coverAbs, bytes)
        const isPublicHttp = (u: string) => /^https?:\/\//i.test(u) && !/^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/i.test(u)
        let publicUrl = isPublicHttp(imageUrl)
          ? imageUrl
          : `/digital-human-studio/digital-human/asset?type=avatar&space=${encodeURIComponent(spaceId)}&file=${encodeURIComponent(coverRel)}`
        if (!isPublicHttp(publicUrl) && deps.uploadPublicImage) {
          try {
            const uploaded = await deps.uploadPublicImage(coverAbs)
            if (isPublicHttp(uploaded)) publicUrl = uploaded
          } catch { /* keep local url */ }
        }
        const libPath = join(root, 'library.json')
        let libData: any = { avatars: [], voices: [] }
        if (existsSync(libPath)) {
          try { libData = JSON.parse(readFileSync(libPath, 'utf8')) } catch { /* ignore */ }
        }
        if (!Array.isArray(libData.avatars)) libData.avatars = []
        const nowIso = new Date().toISOString()
        const displayName = (rawName || `新形象 ${String(Date.now()).slice(-4)}`).slice(0, 32)
        const newEntry = {
          id: avatarId,
          type: 'avatar',
          name: displayName,
          modelCode: 'XPro',
          coverUrl: publicUrl,
          sampleUrl: publicUrl,
          localCover: coverRel,
          localSample: coverRel,
          isDefault: libData.avatars.length === 0,
          createdAt: nowIso,
          updatedAt: nowIso,
        }
        libData.avatars.unshift(newEntry)
        writeFileSync(libPath, `${JSON.stringify(libData, null, 2)}\n`, 'utf8')
        sendJson(res, 200, {
          success: true,
          avatar: {
            id: avatarId,
            name: displayName,
            modelCode: 'XPro',
            mediaType: 'image',
            isDefault: newEntry.isDefault,
            coverUrl: `/digital-human-studio/digital-human/asset?type=avatar&space=${encodeURIComponent(spaceId)}&file=${encodeURIComponent(coverRel)}`,
          },
        })
      } catch (e: any) {
        sendJson(res, 400, { success: false, error: e?.message || '保存为新形象失败' })
      }
    }),

    register('/digital-human-studio/quick-build/avatar/rename', async (req, res) => {
      res.setHeader?.('cache-control', 'no-store')
      if (String(req.method || 'GET').toUpperCase() !== 'POST') {
        sendJson(res, 405, { success: false, error: 'method not allowed' })
        return
      }
      if (!sameOrigin(req)) {
        sendJson(res, 403, { success: false, error: 'origin not allowed' })
        return
      }
      try {
        const body = await readJson(req)
        const spaceParam = String(body?.spaceId || '').trim()
        const spaceId = isSpaceId(spaceParam) ? spaceParam : getActiveSpaceId()
        const avatarId = String(body?.avatarId || '').trim()
        const nextName = String(body?.name || '').trim().slice(0, 32)
        if (!avatarId) throw new Error('缺少形象 ID')
        if (!nextName) throw new Error('形象名称不能为空')
        const root = spaceAssetRoot(spaceId)
        const libPath = join(root, 'library.json')
        if (!existsSync(libPath)) throw new Error('形象库不存在')
        const libData: any = JSON.parse(readFileSync(libPath, 'utf8'))
        const list = Array.isArray(libData?.avatars) ? libData.avatars : []
        const target = list.find((item: any) => item && String(item.id) === avatarId)
        if (!target) throw new Error('未找到对应的形象')
        target.name = nextName
        target.updatedAt = new Date().toISOString()
        writeFileSync(libPath, `${JSON.stringify(libData, null, 2)}\n`, 'utf8')
        sendJson(res, 200, { success: true, avatar: { id: avatarId, name: nextName } })
      } catch (e: any) {
        sendJson(res, 400, { success: false, error: e?.message || '重命名形象失败' })
      }
    }),

    register('/digital-human-studio/quick-build/reference/progress', async (req, res) => {
      res.setHeader?.('cache-control', 'no-store')
      try {
        const url = new URL(String(req.url || '/'), `http://${req.headers.host || '127.0.0.1'}`)
        const jobId = String(url.searchParams.get('jobId') || '').trim()
        sendJson(res, 200, { success: true, progress: jobId ? (refAnalysisProgress.get(jobId) || null) : null })
      } catch {
        sendJson(res, 200, { success: true, progress: null })
      }
    }),

    register('/digital-human-studio/quick-build/reference/upload', async (req, res) => {
      res.setHeader?.('cache-control', 'no-store')
      if (String(req.method || 'GET').toUpperCase() !== 'POST') {
        sendJson(res, 405, { success: false, error: 'method not allowed' })
        return
      }
      if (!sameOrigin(req)) {
        sendJson(res, 403, { success: false, error: 'origin not allowed' })
        return
      }
      const jobId = String(req.headers['x-job-id'] || '').trim()
      const purpose = String(req.headers['x-purpose'] || '').trim().toLowerCase()
      const isPostEdit = purpose === 'post_edit'
      try {
        const rawHeaderName = String(req.headers['x-file-name'] || '').trim()
        let decodedName = ''
        try { decodedName = decodeURIComponent(rawHeaderName) } catch { decodedName = rawHeaderName }
        const baseName = basename(decodedName || 'reference.mp4').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').trim()
        const ext = extname(baseName).toLowerCase()
        if (!['.mp4', '.mov', '.webm', '.mkv', '.m4v'].includes(ext)) {
          sendJson(res, 400, { success: false, error: '仅支持 .mp4 / .mov / .webm / .mkv / .m4v 视频格式' })
          return
        }
        setRefProgress(jobId, { percent: 8, stage: isPostEdit ? '正在接收并保存口播原片…' : '正在接收并保存参考视频…' })
        const maxBytes = 150 * 1024 * 1024
        const buf: Buffer = await new Promise((resolveBuf, rejectBuf) => {
          const chunks: Buffer[] = []
          let total = 0
          req.on('data', (chunk: Buffer) => {
            total += chunk.length
            if (total > maxBytes) {
              rejectBuf(new Error('参考视频不能超过 150MB'))
              req.destroy()
              return
            }
            chunks.push(chunk)
          })
          req.on('end', () => resolveBuf(Buffer.concat(chunks)))
          req.on('error', rejectBuf)
        })
        if (!buf.length) {
          setRefProgress(jobId, { percent: 100, stage: '上传失败', done: true, error: '上传的视频文件为空' })
          sendJson(res, 400, { success: false, error: '上传的视频文件为空' })
          return
        }
        const refDir = join(homedir(), '.dsh', 'quick-build-refs')
        mkdirSync(refDir, { recursive: true })
        const stem = baseName.slice(0, baseName.length - ext.length).slice(0, 48) || 'ref'
        const finalName = `${stem}-${Date.now().toString(36)}${ext}`
        const targetPath = join(refDir, finalName)
        writeFileSync(targetPath, buf)
        setRefProgress(jobId, {
          percent: 20,
          stage: isPostEdit
            ? '已保存原片，正在探测画幅音轨并离线转写口播逐字稿…'
            : '已保存视频，正在探测画幅、扫描切镜节奏、提取色卡并离线转写口播…',
        })
        let analysis: ReferenceVideoAnalysis | null = null
        let analysisError = ''
        const analyzeEnv = await invokeTool<Record<string, unknown>, VideoAnalyzeOutput>(
          'video.analyze',
          {
            filePath: targetPath,
            fileName: baseName,
            includeTranscript: true,
            ...(isPostEdit ? { maxChars: 36 } : {}),
          },
          { source: 'quick-build' },
        )
        if (analyzeEnv.ok && analyzeEnv.data) {
          if (isPostEdit) {
            setRefProgress(jobId, { percent: 68, stage: '离线语音转写完成，正在用 AI 纠错错别字、合并完整句子并标出金句与口误…' })
            const rawSegs = Array.isArray(analyzeEnv.data.transcript?.segments)
              ? analyzeEnv.data.transcript!.segments!
              : []
            const proof = await proofreadPostEditTranscript(ctx, rawSegs, analyzeEnv.data.durationSec)
            let transcript = analyzeEnv.data.transcript
            if (transcript?.text) {
              const rate = analyzeTranscriptSpeechRate(transcript.text, analyzeEnv.data.durationSec)
              transcript = { ...transcript, ...rate }
            }
            analysis = {
              ...analyzeEnv.data,
              transcript,
              postEditSentences: proof.sentences,
              proofreadByAi: proof.proofreadByAi,
            }
            refAnalysisCache.set(targetPath, analysis)
            setRefProgress(jobId, { percent: 100, stage: proof.proofreadByAi ? 'AI 纠错与断句完成' : '离线转写与断句完成', done: true })
          } else {
            setRefProgress(jobId, { percent: 50, stage: '基础规格与语音分析完成，进入深度拆解…' })
            analysis = await enrichReferenceAnalysis(ctx, analyzeEnv.data, p => setRefProgress(jobId, p))
            refAnalysisCache.set(targetPath, analysis)
            setRefProgress(jobId, { percent: 100, stage: '拆解完成', done: true })
          }
        } else {
          analysisError = String(analyzeEnv.error?.message || '拆解失败').slice(0, 80)
          setRefProgress(jobId, { percent: 100, stage: '拆解失败', done: true, error: analysisError })
        }
        sendJson(res, 200, {
          success: true,
          fileName: baseName,
          savedName: finalName,
          filePath: targetPath,
          sizeBytes: buf.length,
          analysis,
          ...(analysisError ? { analysisError } : {}),
        })
      } catch (e: any) {
        setRefProgress(jobId, { percent: 100, stage: '上传或拆解失败', done: true, error: e?.message || '上传参考视频失败' })
        sendJson(res, 400, { success: false, error: e?.message || '上传参考视频失败' })
      }
    }),

    register('/digital-human-studio/quick-build/post-edit/upload-broll', async (req, res) => {
      res.setHeader?.('cache-control', 'no-store')
      if (String(req.method || 'GET').toUpperCase() !== 'POST') {
        sendJson(res, 405, { success: false, error: 'method not allowed' })
        return
      }
      if (!sameOrigin(req)) {
        sendJson(res, 403, { success: false, error: 'origin not allowed' })
        return
      }
      try {
        const rawHeaderName = String(req.headers['x-file-name'] || '').trim()
        let decodedName = ''
        try { decodedName = decodeURIComponent(rawHeaderName) } catch { decodedName = rawHeaderName }
        const baseName = basename(decodedName || 'broll.jpg').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').trim()
        const ext = extname(baseName).toLowerCase()
        const imageExts = ['.jpg', '.jpeg', '.png', '.webp']
        const videoExts = ['.mp4', '.mov', '.webm', '.m4v']
        if (!imageExts.includes(ext) && !videoExts.includes(ext)) {
          sendJson(res, 400, { success: false, error: '仅支持 jpg/png/webp 图片或 mp4/mov/webm/m4v 视频' })
          return
        }
        const maxBytes = 80 * 1024 * 1024
        const buf: Buffer = await new Promise((resolveBuf, rejectBuf) => {
          const chunks: Buffer[] = []
          let total = 0
          req.on('data', (chunk: Buffer) => {
            total += chunk.length
            if (total > maxBytes) {
              rejectBuf(new Error('单个辅助素材不能超过 80MB'))
              req.destroy()
              return
            }
            chunks.push(chunk)
          })
          req.on('end', () => resolveBuf(Buffer.concat(chunks)))
          req.on('error', rejectBuf)
        })
        if (!buf.length) {
          sendJson(res, 400, { success: false, error: '上传文件为空' })
          return
        }
        const brollDir = join(homedir(), '.dsh', 'quick-build-refs', 'broll')
        mkdirSync(brollDir, { recursive: true })
        const stem = baseName.slice(0, baseName.length - ext.length).slice(0, 40) || 'broll'
        const finalName = `${stem}-${Date.now().toString(36)}${ext}`
        const targetPath = join(brollDir, finalName)
        writeFileSync(targetPath, buf)
        const mediaType = imageExts.includes(ext) ? 'image' : 'video'
        sendJson(res, 200, {
          success: true,
          fileName: baseName,
          savedName: finalName,
          filePath: targetPath,
          mediaType,
          sizeBytes: buf.length,
          previewUrl: `/digital-human-studio/quick-build/post-edit/broll-file?name=${encodeURIComponent(finalName)}`,
        })
      } catch (e: any) {
        sendJson(res, 400, { success: false, error: e?.message || '上传辅助素材失败' })
      }
    }),

    register('/digital-human-studio/quick-build/post-edit/broll-file', async (req, res) => {
      try {
        const url = new URL(String(req.url || '/'), `http://${req.headers.host || '127.0.0.1'}`)
        const rawName = String(url.searchParams.get('name') || '').trim()
        const safeName = basename(rawName)
        if (!safeName || safeName !== rawName) {
          sendJson(res, 400, { success: false, error: 'invalid file name' })
          return
        }
        const targetPath = join(homedir(), '.dsh', 'quick-build-refs', 'broll', safeName)
        if (!existsSync(targetPath)) {
          sendJson(res, 404, { success: false, error: 'not found' })
          return
        }
        const ext = extname(safeName).toLowerCase()
        const mimeMap: Record<string, string> = {
          '.jpg': 'image/jpeg',
          '.jpeg': 'image/jpeg',
          '.png': 'image/png',
          '.webp': 'image/webp',
          '.mp4': 'video/mp4',
          '.mov': 'video/quicktime',
          '.m4v': 'video/x-m4v',
          '.webm': 'video/webm',
        }
        res.setHeader?.('content-type', mimeMap[ext] || 'application/octet-stream')
        res.setHeader?.('cache-control', 'public, max-age=3600')
        res.statusCode = 200
        res.end(readFileSync(targetPath))
      } catch {
        sendJson(res, 500, { success: false, error: 'failed to read file' })
      }
    }),

    register('/digital-human-studio/quick-build/reference/analyze', async (req, res) => {
      res.setHeader?.('cache-control', 'no-store')
      if (String(req.method || 'GET').toUpperCase() !== 'POST') {
        sendJson(res, 405, { success: false, error: 'method not allowed' })
        return
      }
      if (!sameOrigin(req)) {
        sendJson(res, 403, { success: false, error: 'origin not allowed' })
        return
      }
      let jobId = ''
      try {
        const body = await readJson(req)
        jobId = String(body?.jobId || '').trim()
        const filePath = String(body?.filePath || '').trim()
        const fileName = String(body?.fileName || '').trim()
        const includeTranscript = body?.includeTranscript !== false
        if (!filePath || !existsSync(filePath)) {
          setRefProgress(jobId, { percent: 100, stage: '拆解失败', done: true, error: '找不到要分析的视频文件，请重新上传' })
          sendJson(res, 404, { success: false, error: '找不到要分析的视频文件，请重新上传' })
          return
        }
        setRefProgress(jobId, { percent: 15, stage: '正在探测画幅、扫描切镜节奏、提取色卡并离线转写口播…' })
        const env = await invokeTool<Record<string, unknown>, VideoAnalyzeOutput>(
          'video.analyze',
          { filePath, fileName: fileName || undefined, includeTranscript },
          { source: 'quick-build' },
        )
        if (!env.ok || !env.data) {
          setRefProgress(jobId, { percent: 100, stage: '拆解失败', done: true, error: env.error?.message || '视频拆解分析失败' })
          sendJson(res, 400, { success: false, error: env.error?.message || '视频拆解分析失败', suggestion: env.error?.suggestion })
          return
        }
        setRefProgress(jobId, { percent: 50, stage: '基础规格与语音分析完成，进入深度拆解…' })
        const enriched = await enrichReferenceAnalysis(ctx, env.data, p => setRefProgress(jobId, p))
        refAnalysisCache.set(filePath, enriched)
        setRefProgress(jobId, { percent: 100, stage: '拆解完成', done: true })
        sendJson(res, 200, {
          success: true,
          analysis: enriched,
          fallbackUsed: env.fallbackUsed,
          fallbackReason: env.fallbackReason,
          durationMs: env.durationMs,
        })
      } catch (e: any) {
        setRefProgress(jobId, { percent: 100, stage: '拆解失败', done: true, error: e?.message || '视频拆解分析失败' })
        sendJson(res, 400, { success: false, error: e?.message || '视频拆解分析失败' })
      }
    }),

    register('/digital-human-studio/quick-build/template-preview', async (req, res) => {
      try {
        const url = new URL(String(req.url || '/'), `http://${req.headers.host || '127.0.0.1'}`)
        const rawTpl = String(url.searchParams.get('templateId') || 'T1').trim().toUpperCase()
        const templateId: QuickBuildTemplateId = (['T1', 'T2', 'T3', 'T4', 'T5'].includes(rawTpl) ? rawTpl : 'T1') as QuickBuildTemplateId
        const presetId = String(url.searchParams.get('presetId') || '').trim()
        const fontId = String(url.searchParams.get('fontId') || '').trim()
        const title = String(url.searchParams.get('title') || '').trim().slice(0, 60)
        const companyName = String(url.searchParams.get('companyName') || '').trim().slice(0, 32)

        const pickedPreset = presetId ? listPublicAssetsByCategory('presets').find((p) => p.id === presetId) : undefined
        const pickedFont = fontId ? listPublicAssetsByCategory('fonts').find((f) => f.id === fontId) : undefined
        const html = renderTemplatePreviewHtml({
          templateId,
          companyName,
          title,
          customPalette: pickedPreset?.preset
            ? {
                bg: pickedPreset.preset.bg,
                surface: pickedPreset.preset.surface,
                text: pickedPreset.preset.text,
                accent: pickedPreset.preset.accent,
              }
            : undefined,
          fontUrl: pickedFont?.url || undefined,
          fontFamily: pickedFont?.fontFamily || undefined,
        })
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
        })
        res.end(html)
      } catch (e: any) {
        sendJson(res, 500, { success: false, error: e?.message || '生成母版预览失败' })
      }
    }),

    register('/digital-human-studio/quick-build/bgm/preview', async (req, res) => {
      try {
        const url = new URL(String(req.url || '/'), `http://${req.headers.host || '127.0.0.1'}`)
        const id = String(url.searchParams.get('id') || '').trim()
        const item = resolveBgmFileById(id)
        if (!item || !item.path || !existsSync(item.path)) {
          sendJson(res, 404, { success: false, error: '找不到该背景音乐文件' })
          return
        }
        const ext = extname(item.path).toLowerCase()
        const mime = ext === '.wav' ? 'audio/wav'
          : ext === '.m4a' || ext === '.aac' ? 'audio/mp4'
          : ext === '.ogg' ? 'audio/ogg'
          : ext === '.flac' ? 'audio/flac'
          : 'audio/mpeg'
        const stat = statSync(item.path)
        const total = stat.size
        const range = String(req.headers.range || '')
        res.setHeader?.('cache-control', 'no-store')
        res.setHeader?.('accept-ranges', 'bytes')
        if (range && range.startsWith('bytes=')) {
          const [startStr, endStr] = range.replace('bytes=', '').split('-')
          const start = Math.max(0, parseInt(startStr, 10) || 0)
          const end = endStr ? Math.min(total - 1, parseInt(endStr, 10)) : total - 1
          res.statusCode = 206
          res.setHeader?.('content-range', `bytes ${start}-${end}/${total}`)
          res.setHeader?.('content-length', String(end - start + 1))
          res.setHeader?.('content-type', mime)
          createReadStream(item.path, { start, end }).pipe(res)
          return
        }
        res.statusCode = 200
        res.setHeader?.('content-length', String(total))
        res.setHeader?.('content-type', mime)
        createReadStream(item.path).pipe(res)
      } catch (e: any) {
        sendJson(res, 500, { success: false, error: e?.message || '试听音频失败' })
      }
    }),

    register('/digital-human-studio/quick-build/bgm/upload', async (req, res) => {
      res.setHeader?.('cache-control', 'no-store')
      if (String(req.method || 'GET').toUpperCase() !== 'POST') {
        sendJson(res, 405, { success: false, error: 'method not allowed' })
        return
      }
      if (!sameOrigin(req)) {
        sendJson(res, 403, { success: false, error: 'origin not allowed' })
        return
      }
      try {
        const rawHeaderName = String(req.headers['x-file-name'] || '').trim()
        let decodedName = ''
        try { decodedName = decodeURIComponent(rawHeaderName) } catch { decodedName = rawHeaderName }
        const baseName = basename(decodedName || 'bgm.mp3').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').trim()
        if (!isSupportedAudioExt(baseName)) {
          sendJson(res, 400, { success: false, error: '仅支持 .mp3 / .wav / .m4a / .aac / .ogg / .flac 音频格式' })
          return
        }
        const maxBytes = 50 * 1024 * 1024
        const buf: Buffer = await new Promise((resolveBuf, rejectBuf) => {
          const chunks: Buffer[] = []
          let total = 0
          req.on('data', (chunk: Buffer) => {
            total += chunk.length
            if (total > maxBytes) {
              rejectBuf(new Error('单个音频文件不能超过 50MB'))
              req.destroy()
              return
            }
            chunks.push(chunk)
          })
          req.on('end', () => resolveBuf(Buffer.concat(chunks)))
          req.on('error', rejectBuf)
        })
        if (!buf.length) {
          sendJson(res, 400, { success: false, error: '上传的音频文件为空' })
          return
        }
        const shelfDir = mixcutMusicShelf()
        mkdirSync(shelfDir, { recursive: true })
        const ext = extname(baseName).toLowerCase()
        const stem = baseName.slice(0, baseName.length - ext.length).slice(0, 64) || 'bgm'
        let finalName = `${stem}${ext}`
        let targetPath = join(shelfDir, finalName)
        for (let idx = 2; existsSync(targetPath) && idx < 100; idx += 1) {
          finalName = `${stem}-${idx}${ext}`
          targetPath = join(shelfDir, finalName)
        }
        writeFileSync(targetPath, buf)
        const bgms = listBgmOptions()
        const added = bgms.find(b => b.path === targetPath) || bgms.find(b => b.id === `shelf:${finalName}`) || null
        sendJson(res, 200, { success: true, added, bgms, bgmShelfDir: shelfDir })
      } catch (e: any) {
        sendJson(res, 400, { success: false, error: e?.message || '上传背景音乐失败' })
      }
    }),

    register('/digital-human-studio/quick-build/bgm/delete', async (req, res) => {
      res.setHeader?.('cache-control', 'no-store')
      if (String(req.method || 'GET').toUpperCase() !== 'POST') {
        sendJson(res, 405, { success: false, error: 'method not allowed' })
        return
      }
      if (!sameOrigin(req)) {
        sendJson(res, 403, { success: false, error: 'origin not allowed' })
        return
      }
      try {
        const body = await readJson(req)
        const id = String(body?.id || '').trim()
        const item = resolveBgmFileById(id)
        if (!item) {
          sendJson(res, 404, { success: false, error: '找不到该背景音乐' })
          return
        }
        if (item.source !== 'shelf') {
          sendJson(res, 400, { success: false, error: '内置默认垫乐不可删除，仅支持删除本机曲库中的自定义音频' })
          return
        }
        const shelfRoot = resolve(mixcutMusicShelf())
        const targetAbs = resolve(item.path)
        if (!isPathInside(shelfRoot, targetAbs)) {
          sendJson(res, 403, { success: false, error: '不允许删除曲库目录以外的文件' })
          return
        }
        if (existsSync(targetAbs)) unlinkSync(targetAbs)
        sendJson(res, 200, { success: true, bgms: listBgmOptions() })
      } catch (e: any) {
        sendJson(res, 400, { success: false, error: e?.message || '删除背景音乐失败' })
      }
    }),

    register('/digital-human-studio/quick-build/bgm/open-folder', async (req, res) => {
      res.setHeader?.('cache-control', 'no-store')
      if (String(req.method || 'GET').toUpperCase() !== 'POST') {
        sendJson(res, 405, { success: false, error: 'method not allowed' })
        return
      }
      if (!sameOrigin(req)) {
        sendJson(res, 403, { success: false, error: 'origin not allowed' })
        return
      }
      try {
        const shelfDir = mixcutMusicShelf()
        mkdirSync(shelfDir, { recursive: true })
        await execFileAsync('open', [shelfDir], { timeout: 10_000 })
        sendJson(res, 200, { success: true, bgmShelfDir: shelfDir })
      } catch (e: any) {
        sendJson(res, 400, { success: false, error: e?.message || '打开曲库文件夹失败' })
      }
    }),

    register('/digital-human-studio/remote-config/status', async (_req, res) => {
      res.setHeader?.('cache-control', 'no-store')
      const snap = readCachedRemoteStudioConfig()
      const resolved = resolveRemoteConfigUrl()
      sendJson(res, 200, {
        success: true,
        sourceUrl: resolved.url,
        version: snap?.payload?.version ?? null,
        fetchedAt: snap?.fetchedAt || 0,
        counts: {
          editTemplates: Array.isArray(snap?.payload?.editTemplates) ? snap!.payload.editTemplates!.length : 0,
          disabledTemplateIds: Array.isArray(snap?.payload?.disabledTemplateIds) ? snap!.payload.disabledTemplateIds!.length : 0,
          coverStyles: Array.isArray(snap?.payload?.coverStyles) ? snap!.payload.coverStyles!.length : 0,
          publicAssets: Array.isArray(snap?.payload?.publicAssets?.items) ? snap!.payload.publicAssets!.items!.length : 0,
          disabledPublicAssetIds: Array.isArray(snap?.payload?.publicAssets?.disabledIds) ? snap!.payload.publicAssets!.disabledIds!.length : 0,
          aiNodeModels: snap?.payload?.aiNodeModels?.routing ? Object.keys(snap.payload.aiNodeModels.routing).length : 0,
          hasStockKeys: Boolean(snap?.payload?.stockMediaKeys?.pexelsApiKey || snap?.payload?.stockMediaKeys?.pixabayApiKey),
        },
      })
    }),

    register('/digital-human-studio/remote-config/sync', async (req, res) => {
      res.setHeader?.('cache-control', 'no-store')
      if (String(req.method || 'GET').toUpperCase() !== 'POST') {
        sendJson(res, 405, { success: false, error: 'method not allowed' })
        return
      }
      if (!sameOrigin(req)) {
        sendJson(res, 403, { success: false, error: 'origin not allowed' })
        return
      }
      try {
        const body = await readJson(req)
        const customUrl = typeof body?.url === 'string' ? body.url.trim() : ''
        if (body?.saveUrl && typeof body?.url === 'string') {
          saveRemoteConfigUrl(customUrl)
        }
        const result = await syncRemoteStudioConfig({ force: true, customUrl: customUrl || undefined })
        sendJson(res, 200, { success: result.ok, ...result })
      } catch (e: any) {
        sendJson(res, 500, { success: false, error: e?.message || '远端配置同步失败' })
      }
    }),

    register('/digital-human-studio/quick-build/runs', async (req, res) => {
      res.setHeader?.('cache-control', 'no-store')
      try {
        const url = new URL(String(req.url || '/'), `http://${req.headers.host || '127.0.0.1'}`)
        const spaceParam = String(url.searchParams.get('space') || '').trim()
        const spaceId = isSpaceId(spaceParam) ? spaceParam : getActiveSpaceId()
        const runs = loadSpaceRuns(spaceId).map(diskRun => {
          const live = runCache.get(diskRun.id) || diskRun
          if (!runCache.has(live.id)) runCache.set(live.id, live)
          return recoverOrphanedRun(live)
        })
        sendJson(res, 200, { success: true, spaceId, runs })
      } catch (e: any) {
        sendJson(res, 500, { success: false, error: e?.message || '读取历史任务失败' })
      }
    }),

    register('/digital-human-studio/quick-build/run', async (req, res) => {
      res.setHeader?.('cache-control', 'no-store')
      try {
        const url = new URL(String(req.url || '/'), `http://${req.headers.host || '127.0.0.1'}`)
        const runId = String(url.searchParams.get('id') || '').trim()
        if (!runId) {
          sendJson(res, 400, { success: false, error: '缺少任务 id' })
          return
        }
        const run = getRunById(runId)
        if (!run) {
          sendJson(res, 404, { success: false, error: '找不到该快速构建任务' })
          return
        }
        recoverOrphanedRun(run)
        sendJson(res, 200, { success: true, run })
      } catch (e: any) {
        sendJson(res, 500, { success: false, error: e?.message || '读取任务失败' })
      }
    }),

    (() => {
      const applyChatTaskUpdate = (input: Record<string, unknown>): { ok: boolean; run?: QuickBuildRun; error?: string } => {
        const runId = String(input?.runId || '').trim()
        if (!runId) return { ok: false, error: '缺少 runId' }
        const run = getRunById(runId)
        if (!run) return { ok: false, error: `找不到任务 ${runId}` }
        run.runMode = 'chat'
        const prevTask: QuickBuildChatTaskState = run.chatTask || {
          format: 'dh_anim',
          formatLabel: '数字人 + 动画风格讲解',
          idea: run.topicInput || '',
          duration: '60s',
          confirmFirst: true,
          logs: [],
        }
        const stage = String(input?.stage || '').trim()
        const detail = String(input?.detail || '').trim()
        const rawStatus = String(input?.status || '').trim()
        const nextStatus: QuickBuildRun['status'] =
          rawStatus === 'completed' || rawStatus === 'done' ? 'completed'
            : rawStatus === 'failed' || rawStatus === 'error' ? 'failed'
              : rawStatus === 'awaiting_review' ? 'awaiting_review'
                : rawStatus === 'cancelled' ? 'cancelled'
                  : 'running'
        const rawPct = input?.progress !== undefined && input?.progress !== null ? Number(input.progress) : NaN
        const nextPct = Number.isFinite(rawPct)
          ? Math.max(0, Math.min(100, Math.round(rawPct)))
          : nextStatus === 'completed'
            ? 100
            : Math.min(95, Math.max(Number(prevTask.progress || 15), 20))
        const nextLogs = Array.isArray(prevTask.logs) ? [...prevTask.logs] : []
        if (stage || detail) {
          nextLogs.push({
            at: Date.now(),
            stage: stage || (nextStatus === 'completed' ? '任务已完成' : 'AI 执行进度更新'),
            ...(detail ? { detail } : {}),
            status: nextStatus === 'completed' ? 'done' : nextStatus === 'failed' ? 'failed' : nextStatus === 'awaiting_review' ? 'info' : 'running',
          })
        }
        const nextArtifacts: QuickBuildChatArtifact[] = Array.isArray(prevTask.artifacts) ? [...prevTask.artifacts] : []
        const rawArtifacts = Array.isArray(input?.artifacts) ? (input.artifacts as Array<Record<string, unknown>>) : []
        const allowedKinds = new Set(['avatar', 'voice', 'visual', 'broll', 'subtitle', 'video', 'other'])
        const upsertArtifact = (item: { kind?: string; label?: string; path?: string; url?: string; note?: string }) => {
          const p = String(item.path || '').trim()
          const u = String(item.url || '').trim()
          const lbl = String(item.label || '').trim()
          if (!lbl && !p && !u) return
          const kind = (allowedKinds.has(String(item.kind || '')) ? String(item.kind) : 'other') as QuickBuildChatArtifact['kind']
          const key = p || u || `${kind}:${lbl}`
          const existingIdx = nextArtifacts.findIndex(a => (a.path || a.url || `${a.kind}:${a.label}`) === key)
          const entry: QuickBuildChatArtifact = {
            id: existingIdx >= 0 ? nextArtifacts[existingIdx].id : `art-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
            kind,
            label: lbl || (p ? basename(p) : '任务素材'),
            ...(p ? { path: p } : {}),
            ...(u ? { url: u } : {}),
            ...(item.note ? { note: String(item.note).trim() } : {}),
            at: Date.now(),
          }
          if (existingIdx >= 0) nextArtifacts[existingIdx] = entry
          else nextArtifacts.push(entry)
        }
        for (const ra of rawArtifacts) {
          if (ra && typeof ra === 'object') {
            upsertArtifact({
              kind: String(ra.kind || ''),
              label: String(ra.label || ra.name || ''),
              path: String(ra.path || ra.filePath || ''),
              url: String(ra.url || ''),
              note: String(ra.note || ra.detail || ''),
            })
          }
        }
        const outputVideoPath = String(input?.outputVideoPath || '').trim()
        const outputWorkId = String(input?.outputWorkId || '').trim()
        if (outputVideoPath && existsSync(outputVideoPath)) {
          upsertArtifact({
            kind: 'video',
            label: stage || '最终成片',
            path: outputVideoPath,
            note: detail || undefined,
          })
          const existsVer = run.versions.find(v => v.filePath === outputVideoPath)
          if (!existsVer) {
            const verTag = `v${run.versions.length + 1}`
            let sizeBytes = 0
            try { sizeBytes = statSync(outputVideoPath).size } catch { /* ignore */ }
            run.versions.push({
              version: verTag,
              label: stage || `AI 对话成片 ${verTag}`,
              route: prevTask.format === 'pure_anim' ? 'animation' : prevTask.format === 'dh_only' ? 'digital_human' : 'hybrid',
              routeLabel: prevTask.formatLabel || 'AI 对话成片',
              filePath: outputVideoPath,
              durationSec: 0,
              sizeBytes,
              createdAt: Date.now(),
              note: detail || undefined,
            })
            run.activeVersion = verTag
          }
        }
        if (outputWorkId) run.importedWorkId = outputWorkId
        run.status = nextStatus
        run.wizardStep = 7
        run.currentStep = nextStatus === 'completed' ? 6 : 5
        run.renderResult = {
          ...(run.renderResult || {}),
          progress: nextPct,
          subStep: stage || detail || prevTask.stageText || '主 AI 正在创作中…',
        }
        run.chatTask = {
          ...prevTask,
          stageText: stage || prevTask.stageText || '主 AI 正在创作中…',
          progress: nextPct,
          logs: nextLogs.slice(-40),
          artifacts: nextArtifacts.slice(-40),
          ...(outputVideoPath ? { outputVideoPath } : {}),
          ...(outputWorkId ? { outputWorkId } : {}),
        }
        saveRun(run)
        return { ok: true, run }
      }
      globalChatTaskReporter = applyChatTaskUpdate
      globalChatTaskLookupById = (id: string) => getRunById(id)
      globalChatTaskContextReader = () => {
        const cutoff = Date.now() - 3 * 60 * 60 * 1000
        const seen = new Map<string, QuickBuildRun>()
        for (const r of runCache.values()) seen.set(r.id, r)
        for (const sp of listSpaces()) {
          for (const r of loadSpaceRuns(sp.id)) {
            if (!seen.has(r.id)) seen.set(r.id, r)
          }
        }
        const candidates = [...seen.values()]
          .filter((r: QuickBuildRun) => r.runMode === 'chat' && (r.status === 'running' || r.status === 'awaiting_review') && Number(r.updatedAt || 0) >= cutoff)
          .sort((a: QuickBuildRun, b: QuickBuildRun) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0))
        return candidates[0] || null
      }

      register('/digital-human-studio/quick-build/chat-task/detail', async (req, res) => {
        res.setHeader?.('cache-control', 'no-store')
        try {
          const url = new URL(String(req.url || '/'), `http://${req.headers.host || '127.0.0.1'}`)
          const runId = String(url.searchParams.get('runId') || '').trim()
          const detailRes = getQuickBuildChatTaskDetail(runId || undefined)
          if (!detailRes.ok) {
            sendJson(res, 404, { success: false, error: detailRes.error || '未找到任务' })
            return
          }
          sendJson(res, 200, { success: true, task: detailRes.task })
        } catch (e: any) {
          sendJson(res, 500, { success: false, error: e?.message || '读取任务明细失败' })
        }
      })

      register('/digital-human-studio/quick-build/chat-task/artifact-file', async (req, res) => {
        try {
          const url = new URL(String(req.url || '/'), `http://${req.headers.host || '127.0.0.1'}`)
          const runId = String(url.searchParams.get('runId') || '').trim()
          const artifactId = String(url.searchParams.get('artifactId') || '').trim()
          const run = runId ? getRunById(runId) : null
          const art = run?.chatTask?.artifacts?.find(a => a.id === artifactId)
          if (!art?.path || !existsSync(art.path)) {
            sendJson(res, 404, { success: false, error: '素材文件不存在' })
            return
          }
          const ext = extname(art.path).toLowerCase()
          const mimeMap: Record<string, string> = {
            '.mp4': 'video/mp4',
            '.mov': 'video/quicktime',
            '.m4v': 'video/x-m4v',
            '.webm': 'video/webm',
            '.mp3': 'audio/mpeg',
            '.wav': 'audio/wav',
            '.m4a': 'audio/mp4',
            '.aac': 'audio/aac',
            '.ogg': 'audio/ogg',
            '.jpg': 'image/jpeg',
            '.jpeg': 'image/jpeg',
            '.png': 'image/png',
            '.webp': 'image/webp',
            '.gif': 'image/gif',
            '.srt': 'text/plain; charset=utf-8',
            '.ass': 'text/plain; charset=utf-8',
          }
          res.setHeader?.('content-type', mimeMap[ext] || 'application/octet-stream')
          res.setHeader?.('cache-control', 'private, max-age=300')
          res.statusCode = 200
          res.end(readFileSync(art.path))
        } catch {
          sendJson(res, 500, { success: false, error: '读取素材文件失败' })
        }
      })

      return register('/digital-human-studio/quick-build/chat-task/update', async (req, res) => {
        res.setHeader?.('cache-control', 'no-store')
        if (String(req.method || 'GET').toUpperCase() !== 'POST') {
          sendJson(res, 405, { success: false, error: 'method not allowed' })
          return
        }
        try {
          const body = await readJson(req)
          const result = applyChatTaskUpdate(body || {})
          if (!result.ok) {
            sendJson(res, 400, { success: false, error: result.error || '更新任务进度失败' })
            return
          }
          sendJson(res, 200, { success: true, run: result.run })
        } catch (e: any) {
          sendJson(res, 500, { success: false, error: e?.message || '更新任务进度失败' })
        }
      })
    })(),

    register('/digital-human-studio/quick-build/draft/upsert', async (req, res) => {
      res.setHeader?.('cache-control', 'no-store')
      if (String(req.method || 'GET').toUpperCase() !== 'POST') {
        sendJson(res, 405, { success: false, error: 'method not allowed' })
        return
      }
      if (!sameOrigin(req)) {
        sendJson(res, 403, { success: false, error: 'origin not allowed' })
        return
      }
      try {
        const body = await readJson(req)
        const rawSpace = String(body?.spaceId || '').trim()
        const spaceId = isSpaceId(rawSpace) ? rawSpace : getActiveSpaceId()
        const space = findSpace(spaceId)
        if (!space) {
          sendJson(res, 404, { success: false, error: '所选公司不存在' })
          return
        }
        const existingId = String(body?.runId || '').trim()
        const existing = existingId ? getRunById(existingId) : null
        const mode: 'template' | 'chat' = body?.mode === 'chat' ? 'chat' : 'template'
        const stepNum = Math.max(1, Math.min(8, Number(body?.wizardStep || existing?.wizardStep || 1)))
        const action = String(body?.action || 'save').trim()
        const now = Date.now()
        const rawChat = body?.chatTask && typeof body.chatTask === 'object' ? body.chatTask : null

        const formatLabels: Record<string, string> = {
          dh_anim: '数字人 + 动画风格讲解',
          pure_anim: '纯动画风格讲解',
          dh_only: '纯数字人口播',
          auto_mix: '自由混剪 / AI 自动决定',
          post_edit: '口播原片 AI 精修',
        }
        const fmtKey = (
          rawChat?.format === 'pure_anim' ||
          rawChat?.format === 'dh_only' ||
          rawChat?.format === 'auto_mix' ||
          rawChat?.format === 'dh_anim' ||
          rawChat?.format === 'post_edit'
        )
          ? rawChat.format
          : (existing?.chatTask?.format || 'dh_anim')
        const ideaStr = typeof rawChat?.idea === 'string' ? rawChat.idea.trim() : (existing?.chatTask?.idea || '')
        const topicStr = String(body?.topic || ideaStr || existing?.topicInput || '').trim()

        const run: QuickBuildRun = existing || {
          id: existingId || `qb-${now}-${randomUUID().slice(0, 6)}`,
          spaceId: space.id,
          companyName: space.name,
          topicInput: topicStr,
          reviewMode: true,
          runMode: mode,
          wizardStep: stepNum,
          status: 'awaiting_review',
          currentStep: 1,
          createdAt: now,
          updatedAt: now,
          companySnapshot: summarizeCompany(space),
          hotTopicsUsed: [],
          versions: [],
          revisionCount: 0,
          steps: createInitialSteps(),
        }

        run.spaceId = space.id
        run.companyName = space.name
        run.runMode = mode
        run.wizardStep = stepNum
        if (topicStr) run.topicInput = topicStr
        if (mode === 'chat') {
          const prevLogs = Array.isArray(run.chatTask?.logs) ? [...run.chatTask!.logs!] : []
          if (!existing) {
            prevLogs.push({ at: now, stage: '已创建任务', detail: `选定公司「${space.name}」`, status: 'done' })
          }
          const nextTask: QuickBuildChatTaskState = {
            ...(run.chatTask || {
              format: fmtKey,
              formatLabel: formatLabels[fmtKey] || '数字人 + 动画风格讲解',
              idea: ideaStr,
              duration: '60s',
              confirmFirst: true,
            }),
            ...(rawChat || {}),
            format: fmtKey,
            formatLabel: formatLabels[fmtKey] || '数字人 + 动画风格讲解',
            idea: ideaStr,
            logs: prevLogs,
          }
          if (action === 'launch_chat') {
            nextTask.launchedAt = now
            nextTask.progress = Math.max(15, Number(nextTask.progress || 15))
            nextTask.stageText = '已发送给主 AI 对话，正在策划与创作中…'
            nextTask.logs = [
              ...prevLogs,
              {
                at: now,
                stage: '已启动主 AI 对话',
                detail: `形态：${nextTask.formatLabel}${nextTask.avatarName && fmtKey !== 'pure_anim' ? ` · 形象：${nextTask.avatarName}${nextTask.modelTier ? `(${nextTask.modelTier})` : ''}` : ''}${nextTask.voiceName ? ` · 音色：${nextTask.voiceName}` : ''}`,
                status: 'done' as const,
              },
            ].slice(-40)
            run.status = 'running'
            run.wizardStep = 7
            run.currentStep = 5
            run.renderResult = {
              progress: nextTask.progress,
              subStep: nextTask.stageText,
            }
          } else if (run.status !== 'running' && run.status !== 'completed') {
            run.status = 'awaiting_review'
            nextTask.stageText = stepNum <= 2 ? '已选公司，等待选择创作方式' : stepNum === 3 ? '正在选择视频形态' : stepNum === 4 ? '正在填写创作想法' : stepNum === 5 ? '正在选择数字人形象与模型' : '正在确认配音与启动参数'
            run.renderResult = {
              progress: Math.min(12, stepNum * 2),
              subStep: nextTask.stageText,
            }
          }
          run.chatTask = nextTask
        } else if (!existing) {
          run.status = 'awaiting_review'
          run.renderResult = {
            progress: Math.min(10, stepNum * 2),
            subStep: `草稿 · 第 ${stepNum} 步`,
          }
        }

        saveRun(run)
        sendJson(res, 200, { success: true, run })
      } catch (e: any) {
        sendJson(res, 500, { success: false, error: e?.message || '保存任务草稿失败' })
      }
    }),

    register('/digital-human-studio/quick-build/topic-research/progress', async (req, res) => {
      res.setHeader?.('cache-control', 'no-store')
      try {
        const url = new URL(String(req.url || '/'), `http://${req.headers.host || '127.0.0.1'}`)
        const jobId = String(url.searchParams.get('jobId') || '').trim()
        sendJson(res, 200, { success: true, progress: jobId ? (topicResearchProgress.get(jobId) || null) : null })
      } catch {
        sendJson(res, 200, { success: true, progress: null })
      }
    }),

    register('/digital-human-studio/quick-build/topic-research', async (req, res) => {
      res.setHeader?.('cache-control', 'no-store')
      if (String(req.method || 'GET').toUpperCase() !== 'POST') {
        sendJson(res, 405, { success: false, error: 'method not allowed' })
        return
      }
      if (!sameOrigin(req)) {
        sendJson(res, 403, { success: false, error: 'origin not allowed' })
        return
      }
      let jobId = ''
      try {
        const body = await readJson(req)
        jobId = String(body?.jobId || '').trim()
        const rawSpace = String(body?.spaceId || '').trim()
        const spaceId = isSpaceId(rawSpace) ? rawSpace : getActiveSpaceId()
        const space = findSpace(spaceId)
        if (!space) {
          setTopicProgress(jobId, { percent: 100, stage: '执行失败', done: true, error: '所选公司不存在' })
          sendJson(res, 404, { success: false, error: '所选公司不存在' })
          return
        }
        const userTopic = String(body?.topic || '').trim()
        const selectedKeywords = Array.isArray(body?.selectedKeywords)
          ? body.selectedKeywords.map((k: any) => String(k || '').trim()).filter((k: string) => k.length >= 2).slice(0, 8)
          : []
        const rawPp = body?.productionPlan && typeof body.productionPlan === 'object' ? body.productionPlan : undefined
        const validTracks: QuickBuildTrack[] = ['auto', 'clone', 'viral_template', 'animation', 'digital_human']
        const productionPlan: QuickBuildProductionPlan | undefined = rawPp
          ? {
              track: validTracks.includes(rawPp.track) ? rawPp.track : 'auto',
              referenceVideoPath: typeof rawPp.referenceVideoPath === 'string' ? rawPp.referenceVideoPath.trim() : undefined,
              referenceVideoName: typeof rawPp.referenceVideoName === 'string' ? rawPp.referenceVideoName.trim() : undefined,
              referenceUrl: typeof rawPp.referenceUrl === 'string' ? rawPp.referenceUrl.trim() : undefined,
              cloneCopyMode: rawPp.cloneCopyMode === 'rewrite_original' ? 'rewrite_original' : (rawPp.cloneCopyMode === 'migrate_business' ? 'migrate_business' : undefined),
            }
          : undefined

        const companySummary = summarizeCompany(space)
        const brief = space?.brief || {}
        const hasBrief = Boolean(briefHasContent(brief))
        const briefText = hasBrief ? formatBriefForPrompt(space.name, space.id, brief) : space.name
        const knowledge = recentKnowledgeText(spaceId).slice(0, 600)
        const ref = productionPlan?.track === 'clone' && body?.referenceAnalysis && typeof body.referenceAnalysis === 'object'
          ? body.referenceAnalysis
          : undefined
        const isRewriteOriginal = Boolean(ref && productionPlan?.cloneCopyMode === 'rewrite_original')

        const stage = String(body?.stage || '').trim() as '' | 'keywords' | 'search' | 'topics'
        const companySummaryPayload = {
          companyName: space.name,
          business: String(brief.business || brief.products || brief.positioning || '').trim(),
          industry: String(brief.industry || '').trim(),
          hasBrief,
          avatarCount: companySummary.avatarCount,
          voiceCount: companySummary.voiceCount,
          avatarNames: companySummary.avatarName ? [companySummary.avatarName] : [],
        }

        // Stage 1/2: 快速导入公司资料并出关键词（不调用爬虫，不弹浏览器）
        if (stage === 'keywords') {
          setTopicProgress(jobId, {
            percent: 18,
            stage: '已导入公司资料，准备生成关键词…',
            detail: `公司：「${space.name}」· 主题：「${userTopic || '按公司业务自动延伸'}」`,
            log: { text: `已导入公司资料「${space.name}」（${companySummary.avatarCount} 个形象 / ${companySummary.voiceCount} 个音色）`, status: 'done' },
          })
          const derivedRes = isRewriteOriginal
            ? { keywords: [] as string[], source: 'fallback' as const }
            : await deriveSearchKeywordsWithAi(space, userTopic, p => setTopicProgress(jobId, p))
          const fallbackSeeds = isRewriteOriginal ? [] : dedupeKeywords(extractTopicSeedKeywords(space, userTopic), 6)
          const hotKws = derivedRes.source === 'ai'
            ? dedupeKeywords(derivedRes.keywords, 8)
            : dedupeKeywords([...derivedRes.keywords, ...fallbackSeeds], 8)
          setTopicProgress(jobId, {
            percent: 100,
            stage: '关键词生成完成',
            detail: `共生成 ${hotKws.length} 个去重搜索词`,
            done: true,
          })
          sendJson(res, 200, {
            success: true,
            stage: 'keywords',
            companySummary: companySummaryPayload,
            seedKeywords: derivedRes.keywords,
            hotKeywords: hotKws,
            keywordSource: derivedRes.source,
            keywordModel: derivedRes.model,
            keywordProvider: derivedRes.provider,
            keywordError: derivedRes.error,
            viralVideos: [],
            webHits: [],
            sourcesUsed: [],
            platformTrace: [],
            pluginStatuses: getAllSearchPluginStatuses(),
            candidates: [],
          })
          return
        }

        const rawTr = String(body?.timeRange || '').trim()
        const timeRange = (['1h', '1d', '3d', '7d'].includes(rawTr) ? rawTr : '7d') as '1h' | '1d' | '3d' | '7d'
        const rawSearchCtx = body?.searchContext && typeof body.searchContext === 'object' ? body.searchContext : null
        const ctxViralVideos = Array.isArray(rawSearchCtx?.viralVideos)
          ? rawSearchCtx.viralVideos
              .filter((v: any) => v && typeof v.title === 'string' && v.title.trim())
              .slice(0, 30)
              .map((v: any) => ({
                platform: String(v.platform || '抖音').trim(),
                title: String(v.title).trim(),
                metric: typeof v.metric === 'string' ? v.metric.trim() : undefined,
                url: typeof v.url === 'string' ? v.url.trim() : undefined,
                awemeId: typeof v.awemeId === 'string' ? v.awemeId : undefined,
                author: typeof v.author === 'string' ? v.author : undefined,
                diggCount: typeof v.diggCount === 'number' ? v.diggCount : undefined,
                heat: typeof v.heat === 'number' ? v.heat : undefined,
                publishDate: typeof v.publishDate === 'string' ? v.publishDate : undefined,
                playUrl: typeof v.playUrl === 'string' ? v.playUrl : undefined,
                boardLabels: Array.isArray(v.boardLabels) ? v.boardLabels : undefined,
                playCount: typeof v.playCount === 'string' ? v.playCount : undefined,
                fansCount: typeof v.fansCount === 'string' ? v.fansCount : undefined,
                viralRatio: typeof v.viralRatio === 'string' ? v.viralRatio : undefined,
                finishRate: typeof v.finishRate === 'string' ? v.finishRate : undefined,
                followGain: typeof v.followGain === 'string' ? v.followGain : undefined,
                matchedKeyword: typeof v.matchedKeyword === 'string' ? v.matchedKeyword : undefined,
                matchedKeywords: Array.isArray(v.matchedKeywords) ? v.matchedKeywords : undefined,
              }))
          : []
        const ctxWebHits = Array.isArray(rawSearchCtx?.webHits)
          ? rawSearchCtx.webHits
              .filter((w: any) => w && typeof w.title === 'string' && w.title.trim())
              .slice(0, 12)
              .map((w: any) => ({
                title: String(w.title).trim(),
                snippet: typeof w.snippet === 'string' ? w.snippet.trim() : undefined,
                url: typeof w.url === 'string' ? w.url.trim() : undefined,
              }))
          : []
        const ctxHotKeywords = Array.isArray(rawSearchCtx?.hotKeywords)
          ? rawSearchCtx.hotKeywords.map((k: any) => String(k || '').trim()).filter(Boolean).slice(0, 12)
          : []
        const ctxSourcesUsed = Array.isArray(rawSearchCtx?.sourcesUsed)
          ? rawSearchCtx.sourcesUsed.map((s: any) => String(s || '').trim()).filter(Boolean).slice(0, 8)
          : []
        const refineHint = String(body?.refineHint || '').trim().slice(0, 200)
        const excludeTitles = Array.isArray(body?.excludeTitles)
          ? body.excludeTitles.map((t: any) => String(t || '').trim()).filter(Boolean).slice(0, 30)
          : []

        if (stage === 'search') {
          setTopicProgress(jobId, {
            percent: 12,
            stage: '正在检查平台授权并准备检索参数…',
            detail: `本次搜索词：${(selectedKeywords.length ? selectedKeywords : [userTopic || space.name]).join('、')}`,
            log: { text: `已锁定搜索词：${(selectedKeywords.length ? selectedKeywords : [userTopic || space.name]).join('、')}`, status: 'done' },
          })
        } else if (stage === 'topics') {
          const ctxCount = ctxViralVideos.length + ctxWebHits.length
          setTopicProgress(jobId, {
            percent: 18,
            stage: '正在融合第 3 步热点数据与公司档案…',
            detail: ctxCount > 0
              ? `已导入第 3 步 ${ctxViralVideos.length} 条热门视频 / ${ctxWebHits.length} 条热搜 + 公司档案「${space.name}」`
              : `已选关键词：${(selectedKeywords.length ? selectedKeywords : [userTopic || space.name]).join('、')}`,
            log: {
              text: ctxCount > 0
                ? `已载入第 3 步 ${ctxCount} 条真实热点数据与公司档案「${space.name}」`
                : `正在汇总公司档案「${space.name}」与已选热词…`,
              status: 'done',
            },
          })
        }

        const skipLiveCrawl = stage === 'topics' ? true : Boolean(body?.skipLiveCrawl)
        const forceRefresh = Boolean(body?.forceRefresh)
        const research = isRewriteOriginal
          ? { seedKeywords: [], searchKeywords: [], viralVideos: [], hotBoards: undefined, timeRange, webHits: [], sourcesUsed: [], platformTrace: [] }
          : await collectRealTopicResearch(space, userTopic, selectedKeywords, {
              skipLiveCrawl,
              forceRefresh,
              timeRange,
              onProgress: stage === 'search' ? (p => setTopicProgress(jobId, p)) : undefined,
            })

        // Stage 3: 仅搜索热点数据并返回各平台结果与授权/错误状态（不生成主题）
        if (stage === 'search') {
          setTopicProgress(jobId, {
            percent: 100,
            stage: '实时热点检索完成',
            detail: `共获取 ${research.searchKeywords.length} 个热词、${research.viralVideos.length} 条热门视频与 ${research.webHits.length} 条全网热搜`,
            done: true,
          })
          sendJson(res, 200, {
            success: true,
            stage: 'search',
            timeRange: research.timeRange || timeRange,
            companySummary: companySummaryPayload,
            seedKeywords: research.seedKeywords,
            hotKeywords: research.searchKeywords,
            viralVideos: research.viralVideos,
            hotBoards: research.hotBoards || {},
            webHits: research.webHits,
            sourcesUsed: research.sourcesUsed,
            platformTrace: research.platformTrace,
            pluginStatuses: getAllSearchPluginStatuses(),
            candidates: [],
          })
          return
        }

        // 将第 3 步实时搜索到的热点视频/热搜/热词优先合并到第 4 步选题依据中
        const seenViral = new Set<string>()
        const mergedViralVideos = [...ctxViralVideos, ...research.viralVideos].filter(v => {
          const key = v.title.trim()
          if (!key || seenViral.has(key)) return false
          seenViral.add(key)
          return true
        }).slice(0, 30)
        const seenWeb = new Set<string>()
        const mergedWebHits = [...ctxWebHits, ...research.webHits].filter(w => {
          const key = w.title.trim()
          if (!key || seenWeb.has(key)) return false
          seenWeb.add(key)
          return true
        }).slice(0, 12)
        const mergedHotKeywords = Array.from(new Set([...ctxHotKeywords, ...research.searchKeywords])).slice(0, 12)
        const mergedSourcesUsed = Array.from(new Set([...ctxSourcesUsed, ...research.sourcesUsed]))
        const activeKeywords = selectedKeywords.length ? selectedKeywords : mergedHotKeywords.slice(0, 6)

        type Cand = {
          id: string
          title: string
          angle: string
          hotSource: string
          hook: string
          keyPoints: string[]
          searchKeyword?: string
          viralRef?: string
          recommended?: boolean
        }
        let candidates: Cand[] = []

        const topicModelInfo = defaultModelInfo(ctx)
        if (topicModelInfo) {
          setTopicProgress(jobId, {
            percent: 48,
            stage: `正在调用 AI 模型（${topicModelInfo.model}）结合第 3 步热点生成 10 个选题…`,
            detail: mergedViralVideos.length || mergedWebHits.length
              ? `基于 ${mergedViralVideos.length} 条热门视频、${mergedWebHits.length} 条热搜与公司档案交叉提炼 10 个方向`
              : `结合关键词「${activeKeywords.slice(0, 4).join('、')}」与公司档案提炼 10 个高完播选题`,
            log: {
              text: mergedViralVideos.length || mergedWebHits.length
                ? `正在融合 ${mergedViralVideos.length} 条热门视频 + ${mergedWebHits.length} 条热搜与公司卖点生成 10 个选题…`
                : `正在调用 AI 模型（${topicModelInfo.model}）生成 10 个差异化候选选题…`,
              status: 'running',
            },
          })
          try {
            const refLines: string[] = []
            if (ref) {
              refLines.push(`对标爆款视频：${ref.fileName || '参考视频'}`)
              if (ref.scriptDeconstruction?.hook3s) refLines.push(`原片前3秒开场：「${ref.scriptDeconstruction.hook3s}」`)
              if (ref.transcript?.text) refLines.push(`原片口播逐字稿：\n${String(ref.transcript.text).slice(0, 1400)}`)
            }
            const researchLines: string[] = []
            if (activeKeywords.length) researchLines.push(`已选核心搜索词：${activeKeywords.join('、')}`)
            if (mergedHotKeywords.length) researchLines.push(`相关热搜衍生词：${mergedHotKeywords.slice(0, 10).join('、')}`)
            if (mergedViralVideos.length) {
              researchLines.push(`【第 3 步搜到的真实热门视频（按平台与互动量）】\n${mergedViralVideos.slice(0, 12).map((v, i) => `${i + 1}. [${v.platform}${v.metric ? ` · ${v.metric}` : ''}] ${v.title}`).join('\n')}`)
            }
            if (mergedWebHits.length) {
              researchLines.push(`【第 3 步搜到的全网实时热搜】\n${mergedWebHits.slice(0, 8).map((w, i) => `${i + 1}. ${w.title}${w.snippet ? ` — ${w.snippet.slice(0, 90)}` : ''}`).join('\n')}`)
            }

            const extraConstraints: string[] = []
            if (refineHint) extraConstraints.push(`【客户更换意见（最高优先级满足）】\n${refineHint}`)
            if (excludeTitles.length) extraConstraints.push(`【以下已出过的标题严禁重复或换词复述，必须换全新角度】\n${excludeTitles.map((t: string, i: number) => `${i + 1}. ${t}`).join('\n')}`)

            const llmRes = isRewriteOriginal && ref
              ? await callModel(ctx, {
                  system: '你是爆款短视频「原稿改写」选题策划。严格围绕对标原片逐字稿，生成 10 个不同表达风格的改写选题供客户挑选（第 1 个标记 recommended: true）。只输出合法 JSON，不要 markdown 代码块。格式：{"candidates":[{"title":"新标题(22字内)","angle":"改写方向(44字内)","hotSource":"对标原稿改写","hook":"前3秒开场钩子(36字内)","keyPoints":["要点1","要点2","要点3"],"recommended":true}]}',
                  user: `${refLines.join('\n')}\n\n用户补充改写要求：${refineHint || userTopic || '（无：严格保留原片话题去重润色）'}${excludeTitles.length ? `\n\n请避开以下已出标题：${excludeTitles.join('；')}` : ''}`,
                  maxTokens: 3200,
                  taskKey: 'topic',
                })
              : await callModel(ctx, {
                  system: `你是实战派抖音商业短视频选题总监。你的核心任务是把【第 3 步实时搜到的热门视频/热搜】与【本公司真实业务/产品卖点/目标客群】做交叉融合，一次性生成 10 个拿来就能拍、有转化力的高完播候选选题（第 1 个标记 recommended: true）。

硬性要求：
1. 【强绑定第 3 步热点数据】如果输入中包含「第 3 步搜到的真实热门视频」或「全网实时热搜」，每条选题都必须借势其中至少 1 条真实热门内容（拆解它为什么火：价格反差/真实避坑/同行内幕/具体场景痛点/新变化），把借势的原热门标题及互动亮点简要填入 viralRef，并在 hotSource 说明「为什么要这样写 / 如何把这条热点嫁接到本公司业务」。绝不允许无视第 3 步数据凭空造题！
2. 【强绑定本公司业务】必须结合公司档案里的具体服务、交付优势、真实客户场景或差异化卖点来落地，让目标客户看完想咨询这家公司，而不是放之四海而皆准的泛行业口水话。
3. 【说人话、有具体锚点】标题（22字内）与前 3 秒钩子（38字内）必须用抖音真实口播大白话，带有具体人群/场景/数字/成本/对比（例如具体花多少钱、什么店/行业、具体踩了什么坑、前后对比）。
4. 【严禁 AI 模板套话】禁止出现「别再把客人留在别人平台」「上线没人看/没人打开怎么办」「90%的人第一步就做错了」「内行都在盯的红利」「最容易踩的3个坑」「一文看懂」「干货分享」等空洞套话标题或开场。
5. 【10 个选题角度全面拉开，不得撞车】分别覆盖不同抓手：算账与成本反差、同行隐性套路避坑、真实客户落地案例、具体门店/行业场景、低预算起步方案、合同交付与数据归属、老客复购留存实操、上线陪跑/运营差异、反常识纠偏、老板高频灵魂提问。
6. 如果给了【客户更换意见】，必须重点按该意见生成；如果给了【已出过的标题】，必须彻底换新角度，不能换汤不换药。

只输出合法 JSON，不要 markdown 代码块，必须输出满 10 条 candidates。格式：
{"candidates":[{"title":"候选标题(22字内)","viralRef":"借势的第3步热门视频或热搜原题(48字内，无实时视频时可省略)","hotSource":"为什么这样写：热点与本公司业务的结合点(60字内)","searchKeyword":"对应热词","angle":"核心切入角度与适合客群(52字内)","hook":"前3秒抖音口播开场钩子(38字内)","keyPoints":["要点1","要点2","要点3"],"recommended":true}]}`,
                  user: `${refLines.length ? `${refLines.join('\n')}\n\n` : ''}客户指定主题：${userTopic || '（未单独指定：请结合公司核心业务与第 3 步热点数据推荐）'}\n\n【公司档案与真实卖点】\n${briefText}\n${knowledge ? `补充资料：${knowledge}\n` : ''}\n【第 3 步热点检索结果】\n${researchLines.join('\n') || '（暂无实时热门条目，请紧贴公司档案与已选搜索词给出具体场景选题）'}${extraConstraints.length ? `\n\n${extraConstraints.join('\n\n')}` : ''}`,
                  maxTokens: 3800,
                  taskKey: 'topic',
                })

            const parsed = extractJson(llmRes.text)
            if (Array.isArray(parsed?.candidates)) {
              candidates = parsed.candidates
                .filter((c: any) => c && typeof c.title === 'string' && c.title.trim())
                .slice(0, 10)
                .map((c: any, idx: number) => ({
                  id: `cand-${idx + 1}`,
                  title: String(c.title).trim().slice(0, 30),
                  angle: String(c.angle || '').trim().slice(0, 90) || '结合第 3 步热点与公司核心业务切入',
                  hotSource: String(c.hotSource || '').trim().slice(0, 80) || (activeKeywords[0] ? `热点词「${activeKeywords[0]}」× ${space.name}` : '公司业务定位'),
                  hook: String(c.hook || '').trim().slice(0, 68) || `做「${String(c.title).trim().slice(0, 14)}」前，先算清楚这笔账。`,
                  keyPoints: Array.isArray(c.keyPoints) && c.keyPoints.length ? c.keyPoints.map(String).slice(0, 4) : ['直击具体场景痛点', '对比真实方案与成本', '结合公司案例收口'],
                  searchKeyword: typeof c.searchKeyword === 'string' && c.searchKeyword.trim() ? c.searchKeyword.trim().slice(0, 24) : activeKeywords[idx % Math.max(1, activeKeywords.length)],
                  viralRef: typeof c.viralRef === 'string' && c.viralRef.trim() ? c.viralRef.trim().slice(0, 80) : undefined,
                  recommended: Boolean(c.recommended),
                }))
            }
          } catch { /* fallback below */ }
        }

        if (!candidates.length) {
          const focus = userTopic || activeKeywords[0] || space.name
          const fShort = focus.slice(0, 10)
          const fallbackSpecs = [
            { title: `${fShort}花多少钱才不亏？`, angle: `算账切入，拆解「${fShort}」真实成本与报价构成`, hook: `同样做${fShort}，有人花几千、有人花几万，差价到底差在哪？` },
            { title: `同行不说的${fShort}隐性收费`, angle: `避坑切入，揭露低价报价背后的续费与加价套路`, hook: `签${fShort}合同前，如果对方答不上这两句，先别急着打款。` },
            { title: `真实案例：${fShort}怎么跑通复购`, angle: `案例切入，拿真实客户落地过程讲清怎么拿到结果`, hook: `别听概念，我拿上周刚帮客户落地的${fShort}直接拆给你看。` },
            { title: `小门店做${fShort}先别乱加功能`, angle: `减法切入，告诉预算有限的老板哪些功能纯属浪费钱`, hook: `预算不到一万做${fShort}，这 3 个花哨功能千万别买单。` },
            { title: `第二年不续费，数据还能带走吗`, angle: `归属权切入，讲清源码、会员和订单归属的关键差异`, hook: `第一年便宜，第二年不续费，客人和订单你一个都带不走。` },
            { title: `自己搭和找外包做${fShort}差在哪`, angle: `对比切入，客观拆解模板、定制和自建的适用边界`, hook: `到底该买现成模板还是找人定制${fShort}？看你门店阶段。` },
            { title: `做完${fShort}，第一批客户怎么拉`, angle: `陪跑实操切入，讲清交付后的冷启动动作`, hook: `${fShort}不是交完方案就完事，第一批老客我陪老板一个个拉。` },
            { title: `为什么别人做${fShort}能回本`, angle: `复盘切入，拆解能赚回成本的客户都做对了哪 2 步`, hook: `同样花钱做${fShort}，为什么隔壁店三个月回本，你却闲置？` },
            { title: `签${fShort}合同前必看的 3 条验收标准`, angle: `干货清单切入，给老板直接能照着核对的验收底线`, hook: `找人做${fShort}怕扯皮？合同里把这 3 条写死，谁也坑不了你。` },
            { title: `老板问得最多：现在做${fShort}还晚吗`, angle: `高频问答切入，用真实行业数据回应老板的观望犹豫`, hook: `天天有人问现在做${fShort}是不是晚了，先看一组真实账目。` },
          ]
          candidates = fallbackSpecs.map((spec, idx) => {
            const kw = activeKeywords[idx % Math.max(1, activeKeywords.length)] || focus
            const v = mergedViralVideos.length ? mergedViralVideos[idx % mergedViralVideos.length] : undefined
            return {
              id: `cand-${idx + 1}`,
              title: spec.title.slice(0, 24),
              viralRef: v ? `[${v.platform}${v.metric ? `·${v.metric}` : ''}] ${v.title}`.slice(0, 72) : undefined,
              angle: `${spec.angle}（结合 ${space.name} 业务）`,
              hotSource: v ? `借势热门话题切入 ${space.name} 核心交付卖点` : `结合热词「${kw}」× ${space.name} 业务`,
              searchKeyword: kw.slice(0, 20),
              hook: spec.hook,
              keyPoints: ['直击老板最关心的核心问题', '对比真实方案与成本', '结合本公司落地案例收口'],
              recommended: idx === 0,
            }
          })
        }

        if (!candidates.some(c => c.recommended) && candidates[0]) {
          candidates[0].recommended = true
        }

        setTopicProgress(jobId, {
          percent: 100,
          stage: '候选主题生成完成',
          detail: `已结合第 3 步热点数据生成 ${candidates.length} 个候选选题供挑选`,
          log: { text: `已生成 ${candidates.length} 个结合热点与公司卖点的候选选题`, status: 'done' },
          done: true,
        })
        sendJson(res, 200, {
          success: true,
          companySummary: {
            companyName: space.name,
            business: String(brief.business || brief.products || brief.positioning || '').trim(),
            industry: String(brief.industry || '').trim(),
            hasBrief,
            avatarCount: companySummary.avatarCount,
            voiceCount: companySummary.voiceCount,
            avatarNames: companySummary.avatarName ? [companySummary.avatarName] : [],
          },
          seedKeywords: research.seedKeywords,
          hotKeywords: mergedHotKeywords,
          viralVideos: mergedViralVideos,
          webHits: mergedWebHits,
          sourcesUsed: mergedSourcesUsed,
          platformTrace: research.platformTrace,
          pluginStatuses: getAllSearchPluginStatuses(),
          candidates,
        })
      } catch (e: any) {
        setTopicProgress(jobId, { percent: 100, stage: '执行失败', done: true, error: e?.message || '热点选题检索失败' })
        sendJson(res, 400, { success: false, error: e?.message || '热点选题检索失败' })
      }
    }),

    register('/digital-human-studio/quick-build/video-transcript/progress', async (req, res) => {
      res.setHeader?.('cache-control', 'no-store')
      try {
        const url = new URL(String(req.url || '/'), `http://${req.headers.host || '127.0.0.1'}`)
        const jobId = String(url.searchParams.get('jobId') || '').trim()
        sendJson(res, 200, { success: true, progress: jobId ? (transcriptProgress.get(jobId) || null) : null })
      } catch {
        sendJson(res, 200, { success: true, progress: null })
      }
    }),

    register('/digital-human-studio/quick-build/video-transcript/media', async (req, res) => {
      try {
        const url = new URL(String(req.url || '/'), `http://${req.headers.host || '127.0.0.1'}`)
        const rawFile = String(url.searchParams.get('file') || '').trim()
        if (!/^[a-zA-Z0-9._-]{1,120}\.(mp4|mov|webm|mkv|m4v)$/i.test(rawFile) || rawFile.includes('..')) {
          sendJson(res, 400, { success: false, error: '非法视频文件名' })
          return
        }
        const cacheDir = join(homedir(), '.dsh', 'quick-build-refs', 'transcript-cache')
        const filePath = join(cacheDir, rawFile)
        if (!existsSync(filePath)) {
          sendJson(res, 404, { success: false, error: '缓存视频不存在' })
          return
        }
        const stat = statSync(filePath)
        const total = stat.size
        const ext = extname(rawFile).toLowerCase()
        const mime = ext === '.mov' ? 'video/quicktime' : ext === '.webm' ? 'video/webm' : ext === '.mkv' ? 'video/x-matroska' : 'video/mp4'
        const range = String(req.headers.range || '')
        res.setHeader?.('accept-ranges', 'bytes')
        res.setHeader?.('cache-control', 'private, max-age=3600')
        if (range && range.startsWith('bytes=')) {
          const [startStr, endStr] = range.replace('bytes=', '').split('-')
          const start = Math.max(0, parseInt(startStr, 10) || 0)
          const end = endStr ? Math.min(total - 1, parseInt(endStr, 10)) : total - 1
          res.statusCode = 206
          res.setHeader?.('content-range', `bytes ${start}-${end}/${total}`)
          res.setHeader?.('content-length', String(end - start + 1))
          res.setHeader?.('content-type', mime)
          createReadStream(filePath, { start, end }).pipe(res)
          return
        }
        res.statusCode = 200
        res.setHeader?.('content-length', String(total))
        res.setHeader?.('content-type', mime)
        createReadStream(filePath).pipe(res)
      } catch (e: any) {
        sendJson(res, 500, { success: false, error: e?.message || '读取缓存视频失败' })
      }
    }),

    register('/digital-human-studio/quick-build/video-transcript/upload', async (req, res) => {
      res.setHeader?.('cache-control', 'no-store')
      if ((req.method || 'GET').toUpperCase() !== 'POST') {
        sendJson(res, 405, { success: false, error: 'Method Not Allowed' })
        return
      }
      if (!sameOrigin(req)) {
        sendJson(res, 403, { success: false, error: 'origin not allowed' })
        return
      }
      const jobId = String(req.headers['x-job-id'] || '').trim()
      const rawAwemeId = String(req.headers['x-aweme-id'] || '').trim()
      let shareUrl = ''
      let title = ''
      let decodedName = ''
      try { shareUrl = decodeURIComponent(String(req.headers['x-share-url'] || '')) } catch { shareUrl = String(req.headers['x-share-url'] || '') }
      try { title = decodeURIComponent(String(req.headers['x-title'] || '')) } catch { title = String(req.headers['x-title'] || '') }
      try { decodedName = decodeURIComponent(String(req.headers['x-file-name'] || '')) } catch { decodedName = String(req.headers['x-file-name'] || '') }
      const baseName = basename(decodedName || 'video.mp4').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').trim()
      const ext = extname(baseName).toLowerCase() || '.mp4'
      if (!['.mp4', '.mov', '.webm', '.mkv', '.m4v', '.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac'].includes(ext)) {
        sendJson(res, 400, { success: false, error: '仅支持常见视频或音频格式（mp4 / mov / mp3 / m4a / wav）' })
        return
      }
      const effectiveAwemeId = extractDouyinAwemeId(rawAwemeId, shareUrl)
      const cacheDir = join(homedir(), '.dsh', 'quick-build-refs', 'transcript-cache')
      mkdirSync(cacheDir, { recursive: true })
      const safeKey = (effectiveAwemeId || shareUrl.slice(-28) || title.slice(0, 20) || baseName).replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 64) || randomUUID().slice(0, 12)
      const cacheFile = join(cacheDir, `${safeKey}.json`)
      const isVideoUpload = ['.mp4', '.mov', '.webm', '.mkv', '.m4v'].includes(ext)
      const savedMediaName = isVideoUpload ? `${safeKey}${ext}` : `${safeKey}_upload_${Date.now().toString(36)}${ext}`
      const tmpMedia = join(cacheDir, savedMediaName)
      let keepVideoFile = false
      try {
        setTranscriptProgress(jobId, { percent: 15, stage: '正在接收本地视频/音频文件…', detail: baseName })
        const maxBytes = 150 * 1024 * 1024
        const buf: Buffer = await new Promise((resolveBuf, rejectBuf) => {
          const chunks: Buffer[] = []
          let total = 0
          req.on('data', (chunk: Buffer) => {
            total += chunk.length
            if (total > maxBytes) {
              rejectBuf(new Error('文件不能超过 150MB'))
              req.destroy()
              return
            }
            chunks.push(chunk)
          })
          req.on('end', () => resolveBuf(Buffer.concat(chunks)))
          req.on('error', rejectBuf)
        })
        if (buf.length < 1024) {
          throw new Error('上传的音视频文件内容为空')
        }
        writeFileSync(tmpMedia, buf)
        keepVideoFile = isVideoUpload
        const uploadedVideoUrl = isVideoUpload
          ? `/digital-human-studio/quick-build/video-transcript/media?file=${encodeURIComponent(savedMediaName)}&v=${Date.now()}`
          : undefined
        setTranscriptProgress(jobId, {
          percent: 48,
          stage: '文件已保存，正在本地离线语音转写口播文案…',
          detail: '本地 Whisper 识别中，请稍候',
          ...(uploadedVideoUrl ? { videoUrl: uploadedVideoUrl } : {}),
        })
        const tr = await invokeTool<any, { text?: string; durationSec?: number }>('video.transcribe', {
          path: tmpMedia,
          language: 'zh',
          model: 'base',
          words: false,
          maxChars: 24,
          force: true,
        })
        if (!tr?.ok) {
          throw new Error(tr?.error?.message || '本地语音转写失败，请检查「环境巡检」中的语音转字幕组件')
        }
        const trData = tr.data || {}
        const text = String(trData.text || '').trim()
        if (!text) {
          throw new Error('未识别到有效口播人声（该文件可能为纯音乐或无语音）')
        }
        const durationSec = Number(trData.durationSec || 0)
        setTranscriptProgress(jobId, { percent: 95, stage: '识别完成，正在写入本地缓存…' })
        writeFileSync(cacheFile, JSON.stringify({
          awemeId: effectiveAwemeId,
          shareUrl,
          title,
          text,
          charCount: text.length,
          durationSec,
          ...(isVideoUpload ? { videoFile: savedMediaName } : {}),
          source: 'local_upload',
          updatedAt: new Date().toISOString(),
        }, null, 2))
        setTranscriptProgress(jobId, { percent: 100, stage: '提取完成', done: true, ...(uploadedVideoUrl ? { videoUrl: uploadedVideoUrl } : {}) })
        sendJson(res, 200, {
          success: true,
          cached: false,
          source: 'local_upload',
          text,
          charCount: text.length,
          durationSec,
          ...(uploadedVideoUrl ? { videoUrl: uploadedVideoUrl } : {}),
        })
      } catch (e: any) {
        setTranscriptProgress(jobId, { percent: 100, stage: '提取失败', done: true, error: e?.message || '转写失败' })
        sendJson(res, 400, { success: false, error: e?.message || '上传并转写本地视频失败' })
      } finally {
        if (!keepVideoFile) {
          try { if (existsSync(tmpMedia)) unlinkSync(tmpMedia) } catch { /* ignore */ }
        }
      }
    }),

    register('/digital-human-studio/quick-build/video-transcript', async (req, res) => {
      if ((req.method || 'GET').toUpperCase() !== 'POST') {
        sendJson(res, 405, { success: false, error: 'Method Not Allowed' })
        return
      }
      let jobId = ''
      try {
        const body = await readJson(req)
        jobId = String(body?.jobId || '').trim()
        const rawAwemeId = String(body?.awemeId || '').trim()
        const playUrl = String(body?.playUrl || '').trim()
        const shareUrl = String(body?.shareUrl || body?.url || '').trim()
        const title = String(body?.title || '').trim()
        const force = Boolean(body?.force)
        const manualText = typeof body?.manualText === 'string' ? body.manualText.trim() : ''
        const effectiveAwemeId = extractDouyinAwemeId(rawAwemeId, shareUrl)

        const cacheDir = join(homedir(), '.dsh', 'quick-build-refs', 'transcript-cache')
        mkdirSync(cacheDir, { recursive: true })
        const safeKey = (effectiveAwemeId || playUrl.slice(-28) || shareUrl.slice(-28) || title.slice(0, 20)).replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 64) || randomUUID().slice(0, 12)
        const cacheFile = join(cacheDir, `${safeKey}.json`)
        const cachedVideoName = `${safeKey}.mp4`
        const resolveExistingVideoFile = (preferred?: string): string => {
          if (preferred && /^[a-zA-Z0-9._-]{1,120}\.(mp4|mov|webm|mkv|m4v)$/i.test(preferred) && existsSync(join(cacheDir, preferred))) {
            return preferred
          }
          return existsSync(join(cacheDir, cachedVideoName)) ? cachedVideoName : ''
        }
        const buildVideoMediaUrl = (fileName: string) =>
          `/digital-human-studio/quick-build/video-transcript/media?file=${encodeURIComponent(fileName)}&v=${Date.now()}`

        // 兜底：用户手动粘贴原文案时直接保存进本地缓存，后续仿写自动沿用
        if (manualText) {
          let existingVideoFile = resolveExistingVideoFile()
          if (!existingVideoFile && existsSync(cacheFile)) {
            try {
              const prevCached = JSON.parse(readFileSync(cacheFile, 'utf-8'))
              existingVideoFile = resolveExistingVideoFile(prevCached?.videoFile)
            } catch { /* ignore */ }
          }
          writeFileSync(cacheFile, JSON.stringify({
            awemeId: effectiveAwemeId,
            shareUrl,
            title,
            text: manualText,
            charCount: manualText.length,
            durationSec: 0,
            ...(existingVideoFile ? { videoFile: existingVideoFile } : {}),
            source: 'manual',
            updatedAt: new Date().toISOString(),
          }, null, 2))
          sendJson(res, 200, {
            success: true,
            cached: false,
            source: 'manual',
            text: manualText,
            charCount: manualText.length,
            durationSec: 0,
            ...(existingVideoFile ? { videoUrl: buildVideoMediaUrl(existingVideoFile) } : {}),
          })
          return
        }

        if (!playUrl && !effectiveAwemeId && !shareUrl) {
          sendJson(res, 400, { success: false, error: '缺少视频链接或视频 ID，无法提取原文案' })
          return
        }

        setTranscriptProgress(jobId, { percent: 8, stage: '正在检查本地缓存…' })
        if (!force && existsSync(cacheFile)) {
          try {
            const cached = JSON.parse(readFileSync(cacheFile, 'utf-8'))
            if (typeof cached?.text === 'string' && cached.text.trim()) {
              const existingVideoFile = resolveExistingVideoFile(cached?.videoFile)
              const cachedVideoUrl = existingVideoFile ? buildVideoMediaUrl(existingVideoFile) : undefined
              setTranscriptProgress(jobId, { percent: 100, stage: '已命中本地缓存', done: true, ...(cachedVideoUrl ? { videoUrl: cachedVideoUrl } : {}) })
              sendJson(res, 200, {
                success: true,
                cached: true,
                text: cached.text,
                charCount: cached.text.length,
                durationSec: Number(cached.durationSec || 0),
                ...(cachedVideoUrl ? { videoUrl: cachedVideoUrl } : {}),
              })
              return
            }
          } catch { /* ignore broken cache */ }
        }

        const tmpVideo = join(cacheDir, cachedVideoName)
        let keepDownloadedVideo = false
        try {
          let downloaded = false
          let directError = ''

          // 1. 优先尝试已有的播放直链（云端接口返回时可直接下载）
          if (playUrl) {
            setTranscriptProgress(jobId, {
              percent: 18,
              stage: '通道 1/2：正在通过播放直链下载视频音频…',
              detail: '优先走高速直链通道',
            })
            try {
              const ctrl = new AbortController()
              const timer = setTimeout(() => ctrl.abort(), 35_000)
              let dlRes: Response
              try {
                dlRes = await fetch(playUrl, {
                  headers: {
                    'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
                    Referer: 'https://www.douyin.com/',
                  },
                  redirect: 'follow',
                  signal: ctrl.signal,
                })
              } finally {
                clearTimeout(timer)
              }
              if (dlRes.ok) {
                const buf = Buffer.from(await dlRes.arrayBuffer())
                if (buf.length >= 4096) {
                  writeFileSync(tmpVideo, buf)
                  downloaded = true
                } else {
                  directError = '直链返回视频内容为空'
                }
              } else {
                directError = `直链下载失败（HTTP ${dlRes.status}）`
              }
            } catch (err: any) {
              directError = String(err?.message || '直链下载异常')
            }
          }

          // 2. 无直链或直链失效时，免费从原视频链接/awemeId 本地解析并下载视频流
          if (!downloaded) {
            if (!effectiveAwemeId && !shareUrl) {
              throw new Error(directError || '该条视频未返回播放直链，且缺少原视频链接')
            }
            setTranscriptProgress(jobId, {
              percent: 34,
              stage: '通道 2/2：正在解析抖音原视频流并下载音频…',
              detail: '依次尝试移动端分享页解析与已授权浏览器抓流',
            })
            const resolved = await resolveAndDownloadDouyinVideo({
              awemeId: effectiveAwemeId,
              shareUrl,
              outFile: tmpVideo,
            })
            if (!resolved.ok) {
              throw new Error(
                `${resolved.error || '未能解析原视频播放流'}${directError ? `（${directError}）` : ''}`,
              )
            }
            downloaded = true
          }

          keepDownloadedVideo = true
          const readyVideoUrl = buildVideoMediaUrl(cachedVideoName)
          setTranscriptProgress(jobId, {
            percent: 66,
            stage: '音视频下载完成，正在本地离线语音转写口播文案…',
            detail: '左侧原视频已可点击播放；本地 Whisper 识别中，完成后自动缓存秒开',
            videoUrl: readyVideoUrl,
          })
          const tr = await invokeTool<any, { text?: string; durationSec?: number }>('video.transcribe', {
            path: tmpVideo,
            language: 'zh',
            model: 'base',
            words: false,
            maxChars: 24,
            force: false,
          })
          if (!tr?.ok) {
            throw new Error(tr?.error?.message || '本地语音转写失败，请检查「环境巡检」中的语音转字幕组件')
          }
          const trData = tr.data || {}
          const text = String(trData.text || '').trim()
          if (!text) {
            throw new Error('未识别到有效口播人声（该视频可能为纯音乐或纯图文展示）')
          }
          const durationSec = Number(trData.durationSec || 0)
          setTranscriptProgress(jobId, { percent: 94, stage: '识别完成，正在写入本地缓存…', videoUrl: readyVideoUrl })
          writeFileSync(cacheFile, JSON.stringify({
            awemeId: effectiveAwemeId,
            shareUrl,
            title,
            text,
            charCount: text.length,
            durationSec,
            videoFile: cachedVideoName,
            updatedAt: new Date().toISOString(),
          }, null, 2))
          setTranscriptProgress(jobId, { percent: 100, stage: '提取完成', done: true, videoUrl: readyVideoUrl })
          sendJson(res, 200, {
            success: true,
            cached: false,
            text,
            charCount: text.length,
            durationSec,
            videoUrl: readyVideoUrl,
          })
        } finally {
          if (!keepDownloadedVideo) {
            try { if (existsSync(tmpVideo)) unlinkSync(tmpVideo) } catch { /* ignore */ }
          }
        }
      } catch (e: any) {
        setTranscriptProgress(jobId, { percent: 100, stage: '提取失败', done: true, error: e?.message || '提取失败' })
        sendJson(res, 400, { success: false, error: e?.message || '提取视频原文案失败' })
      }
    }),

    register('/digital-human-studio/quick-build/copy-generate', async (req, res) => {
      res.setHeader?.('cache-control', 'no-store')
      if ((req.method || 'GET').toUpperCase() !== 'POST') {
        sendJson(res, 405, { success: false, error: 'Method Not Allowed' })
        return
      }
      if (!sameOrigin(req)) {
        sendJson(res, 403, { success: false, error: 'origin not allowed' })
        return
      }
      try {
        const body = await readJson(req)
        const rawSpace = String(body?.spaceId || '').trim()
        const spaceId = isSpaceId(rawSpace) ? rawSpace : getActiveSpaceId()
        const space = findSpace(spaceId)
        const mode = String(body?.mode || 'imitate').trim() === 'original' ? 'original' : 'imitate'
        const styleKey = String(body?.styleKey || 'question').trim() as 'solve' | 'recommend' | 'reveal' | 'case' | 'question'
        const persona = String(body?.persona || '').trim()
        const previousTitle = String(body?.previousTitle || '').trim()
        const src = body?.sourceVideo && typeof body.sourceVideo === 'object' ? body.sourceVideo : {}
        const srcTitle = String(src.title || body?.topic || '').trim()
        let srcTranscript = String(src.transcript || '').trim()
        const srcAuthor = String(src.author || '').trim()
        if (!srcTitle) {
          sendJson(res, 400, { success: false, error: '缺少参考选题标题' })
          return
        }
        // 若前端未带原文案，自动兜底读取本地 transcript-cache，避免原创/仿写丢掉已识别的参考视频原文
        if (!srcTranscript) {
          try {
            const rawAwemeId = String(src.awemeId || '').trim()
            const shareUrl = String(src.url || src.shareUrl || '').trim()
            const playUrl = String(src.playUrl || '').trim()
            const effectiveAwemeId = extractDouyinAwemeId(rawAwemeId, shareUrl)
            const cacheDir = join(homedir(), '.dsh', 'quick-build-refs', 'transcript-cache')
            const safeKey = (effectiveAwemeId || playUrl.slice(-28) || shareUrl.slice(-28) || srcTitle.slice(0, 20)).replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 64)
            if (safeKey) {
              const cacheFile = join(cacheDir, `${safeKey}.json`)
              if (existsSync(cacheFile)) {
                const cached = JSON.parse(readFileSync(cacheFile, 'utf-8'))
                if (typeof cached?.text === 'string' && cached.text.trim()) {
                  srcTranscript = cached.text.trim()
                }
              }
            }
          } catch { /* ignore cache lookup errors */ }
        }

        const STYLE_PROMPTS: Record<string, {
          label: string
          stages: [string, string, string, string]
          rule: string
          mustHave: string
        }> = {
          solve: {
            label: '解题型',
            stages: ['扎心现象开场', '一针见血找病根', '2~3步可落地实操', '避坑细节与自查收口'],
            rule: '紧扣参考爆款里的核心事件与痛点：前3秒直击具体场景下的扎心问题；第2段一句话点破底层卡点；第3段把参考案例/逻辑拆成2~3个拿来就能照做的具体动作（写清具体怎么做+带来什么结果）；最后补1个最容易忽略的落地细节和低门槛自查动作。',
            mustHave: '必须围绕参考爆款的核心主题展开，包含至少2个可执行具象动作和1个避坑检查点。',
          },
          recommend: {
            label: '推荐型',
            stages: ['反差结论开场', '核心打法/方案自然串联', '拉开差距的关键细节', '收藏照做或领清单收口'],
            rule: '紧扣参考爆款的核心主题：开场直接甩出省钱、省时或业绩翻倍的反差结论；中段用口语自然串联参考内容里最值钱的3个动作或选型标准（不生硬报序号），每条讲清「在什么场景用 + 带来的实在结果」；穿插1个外行看不出来、最拉开差距的细节；结尾引导收藏照做或评论区互动。',
            mustHave: '每条拆解必须紧扣参考内容里的具体场景与对比结果，严禁脱离参考主题去硬推无关产品。',
          },
          reveal: {
            label: '揭秘型',
            stages: ['反常识结果/现象开场', '表面以为vs台面下真实算账', '逐层拆解核心玩法与底层逻辑', '普通人可拿走的判断底线/收口'],
            rule: '紧扣参考爆款里的核心事件与商业/行业真相：前3秒直接抛出参考内容里最具冲击力的反常识结果或悬念；第2段对比「外行表面看到的（以为亏本/以为靠某项赚钱）」和「台面下真正怎么算账、利润藏在哪」；第3段把参考内容里的关键动作、数据链条与节奏逐层剥开讲透；结尾给出一句普通人拿去就能抄作业或验真假的判断底线。',
            mustHave: '必须完整承接参考爆款的核心案例/事件，写出至少2处「表面以为 vs 背后真相」的硬核反差，让观众听完有“原来账是这么算的”的爽感。',
          },
          case: {
            label: '案例型',
            stages: ['具体案例与反差切入', '拆解关键破局动作', '复盘裂变/放大与算账逻辑', '同类老板对照自查收口'],
            rule: '直接以参考爆款里的核心案例为蓝本重新口播演绎：开场用接地气的口语引出这个具体案例和惊人反差；中段按时间/节奏还原最关键的2~3步破局动作（保留参考内容里的真实数字和动作链条，严禁凭空篡改或换题）；后段讲清这套打法真正赚钱的底层算账逻辑；结尾引导同类人群对照自查。',
            mustHave: '必须忠实保留参考案例的核心故事线、关键数字与可复用动作，不要写成流水账或强行替换成别的产品广告。',
          },
          question: {
            label: '疑问型',
            stages: ['连环设问直戳好奇', '点破常见误判', '逐问拆解参考内容底层逻辑', '3条可照抄的落地清单'],
            rule: '围绕参考爆款的核心事件发问：开头直接用2~3句具体连环设问把观众勾进来（必须紧扣参考爆款里的反差现象与关键数字，严禁泛泛问“你是不是也有困惑”）；第2段点出大多数人第一眼会看走眼的误区；第3段逐个问题正面拆解参考内容背后的底层逻辑和关键动作；结尾给出一套「3条可直接照着查/照着抄的行动清单」。',
            mustHave: '开头必须至少有2个紧扣参考主题的具体问句；中段必须正面拆透参考案例的底层逻辑；结尾必须有3条具象可核对的清单。',
          },
        }
        const activeStyle = STYLE_PROMPTS[styleKey] || STYLE_PROMPTS.question
        const briefText = space && briefHasContent(space.brief)
          ? formatBriefForPrompt(space.name, space.id, space.brief)
          : (space?.name && space.name !== '默认' ? `公司/品牌：${space.name}` : '')
        const personaLine = persona ? `指定口吻/人设（必须贯穿全文语气、称呼与表达习惯）：${persona}` : '口吻/人设：懂行的实战老朋友，接地气、讲真话、不端着、敢说大白话'
        const extraPrompt = String(src.extraPrompt || body?.extraPrompt || '').trim()

        const commonMasterRules = [
          '【短视频口播大师铁律】',
          '1. 严守参考主题主线（最核心铁律）：全文 75%~90% 必须紧扣【参考爆款选题】和【参考爆款原文案】里的核心事件、商业逻辑、关键动作与真实数字来写！若原文案由语音识别生成、存在同音错别字（如“免费州→免费粥”“仙嫂马→先扫码”“科丹价→客单价”“纯粒→纯利”“算赵→算账”），请先自动按语义修正还原后再重写。严禁把参考爆款扔掉、强行改写成纯公司产品介绍或无关行业硬广！',
          '2. 公司档案的正确用法：下方【账号/公司背景】仅用于决定说话人的行业视角、避开禁忌词，以及在内容自然契合处（尤其是结尾1~2句）顺带点出相关工具/服务思路；绝不能喧宾夺主替代参考爆款的主体内容。',
          '3. 干货密度优先：整条视频打透参考案例里的核心门道，给出让观众觉得“学到了/原来账是这么算的/能直接拿去用”的拆解，严禁车轱辘话和正确废话。',
          '4. 前3秒强钩子：第一句直接切入参考案例里最有反差的结果、价格/利润冲突或连环设问，严禁「大家好今天我来分享」「很多人都在问」等废话开头。',
          '5. 严格去 AI 味：严禁「不是X，而是Y」「与其说X，不如说Y」「不再是X，而是Y」「不用A不用B更不用C」等机械排比；严禁营销空词（赋能、闭环、生态、全方位、一站式、颠覆、极致、降本增效、无缝衔接）；严禁「结果呢？」「最厉害的是：」等书面抖机灵。',
          '6. 纯口播成稿：短句为主（每句尽量不超过22字），念出来顺口不喘气；body 中不要出现【镜头】【画面】【阶段名】【旁白】等任何标记，直接输出可一键配音的连贯口播正文，总字数控制在 320~560 字（约 70~125 秒）。',
          '7. 规避广告法高危极限词（如「全网第一」「绝对」「100%」「稳赚」「零风险」）。',
        ].join('\n')

        const modeInstruction = mode === 'imitate'
          ? (srcTranscript
              ? `【仿写任务（主内容必须来自参考爆款原文案）】\n你必须严格基于下方【参考爆款原文案】的核心案例、关键数据、动作链条、开场钩子与叙事节奏进行口播重写：先自动修正其中的语音识别同音错字，再用全新的大白话和更顺口的节奏重新演绎，确保原创不撞词，严禁丢掉参考案例跑题去写公司产品介绍。\n\n【参考爆款原文案】\n${srcTranscript.slice(0, 2600)}`
              : `【仿写任务（紧扣参考爆款选题）】\n严格围绕上方【参考爆款选题】的核心事件与切入角度，沿用高完播口播骨架（强反差开场 → 拆解底层逻辑 → 给出可落地动作 → 低门槛收尾）写成一篇可直接口播的高质量新稿，严禁脱离参考选题写成纯公司广告。`)
          : (srcTranscript
              ? `【原创重构任务 · 用「${activeStyle.label}」结构重写下方参考爆款】\n核心要求：你必须以【参考爆款原文案】里的真实事件、核心动作、数字与商业逻辑作为绝对主线（占全文 75%~90%，先自动修正语音识别错别字），用「${activeStyle.label}」的全新叙事结构和指定人设口吻彻底重构表达（不照抄原句顺序，但绝不能把参考案例扔掉去硬写公司业务！）。【账号/公司背景】仅作视角参考与结尾自然衔接（最多 1~2 句，不契合就不用硬塞）。\n\n【参考爆款原文案】\n${srcTranscript.slice(0, 2600)}`
              : `【原创重构任务 · 用「${activeStyle.label}」结构紧扣参考爆款选题】\n核心要求：全文必须紧扣上方【参考爆款选题】的核心事件与看点（占全文 75%~90%），用「${activeStyle.label}」的结构和指定人设口吻写出一篇有干货、能直接拍的原创口播稿。【账号/公司背景】仅作视角参考与结尾自然衔接，严禁抛弃参考选题去写纯公司产品介绍。`)

        const styleSystemBlock = mode === 'original'
          ? [
              `\n【本次必须严格遵守的写法：${activeStyle.label}】`,
              `- 结构要求：${activeStyle.rule}`,
              `- 硬性验收标准：${activeStyle.mustHave}`,
              `- 四段强制推进顺序：1.${activeStyle.stages[0]} → 2.${activeStyle.stages[1]} → 3.${activeStyle.stages[2]} → 4.${activeStyle.stages[3]}`,
              '\n【写作执行步骤（先从参考内容里提炼干货，再按4段填槽，最后合成纯口播正文）】',
              '你必须在 JSON 中先输出 `valuePoints`（从参考爆款中提炼的3条核心门道/算账逻辑/实操要点，拒绝空话），再按上方 4 个阶段逐段写出 `beats`，最后把 `beats` 顺滑润色合并为无任何标签的纯口播 `body`。',
            ].join('\n')
          : ''

        const jsonSchemaHint = mode === 'original'
          ? `{"title":"12~26字爆款标题（紧扣参考选题，有情绪/反差，不带书名号）","hook":"前3秒核心钩子句","angle":"一句话切入角度","valuePoints":["参考内容提炼的核心门道1","参考内容提炼的核心门道2","参考内容提炼的核心门道3"],"beats":[{"stage":"${activeStyle.stages[0]}","text":"第1段口播"},{"stage":"${activeStyle.stages[1]}","text":"第2段口播"},{"stage":"${activeStyle.stages[2]}","text":"第3段口播"},{"stage":"${activeStyle.stages[3]}","text":"第4段口播"}],"body":"320~560字纯口播正文（由beats自然衔接而成，无任何阶段名/括号/镜头标注，直接可读）"}`
          : `{"title":"12~26字爆款标题（紧扣参考选题，有情绪/反差，不带书名号）","body":"320~560字纯口播正文（无镜头标注，自然分段或连贯段落，直接可读）","hook":"前3秒核心钩子句","angle":"一句话切入角度"}`

        const systemPrompt = `你是顶级中文短视频口播编剧与行业实战操盘手。你必须严格输出合法 JSON，不要输出任何 markdown 代码块或额外解释。\nJSON 格式：${jsonSchemaHint}\n\n${commonMasterRules}${styleSystemBlock}`

        const userPrompt = [
          `【核心主线 · 参考爆款选题】：${srcTitle}`,
          srcAuthor ? `参考原作者：@${srcAuthor}` : '',
          extraPrompt ? `用户补充要求（最高优先级，必须落实）：${extraPrompt}` : '',
          modeInstruction,
          personaLine,
          briefText
            ? `【辅助参考 · 当前账号/公司背景（仅用于定口吻、避禁忌词，及结尾最多1~2句自然承接；严禁覆盖或替换上方参考爆款的主体内容）】：\n${briefText}`
            : '',
          previousTitle ? `【换一版要求】上一版标题是「${previousTitle}」，本次必须换一个全新的切入角度和开头句（但仍须紧扣参考爆款核心案例），严禁雷同。` : '',
        ].filter(Boolean).join('\n\n')

        const parseCopyResponse = (rawText: string) => {
          const cleanedRaw = String(rawText || '')
            .replace(/<think>[\s\S]*?<\/think>/gi, '')
            .trim()
          const parsed = cleanedRaw ? extractJson(cleanedRaw) : null
          const beatsJoined = Array.isArray(parsed?.beats)
            ? parsed.beats
                .map((b: any) => String(b?.text || b?.content || '').trim())
                .filter(Boolean)
                .join('\n\n')
            : ''
          let title = String(parsed?.title || '').trim()
          let hook = String(parsed?.hook || '').trim()
          let angle = String(parsed?.angle || '').trim()
          let body = String(parsed?.body || parsed?.content || parsed?.script || parsed?.copy || parsed?.text || '').trim() || beatsJoined

          // Fallback 1: JSON 字符串内引号未转义或尾部被截断时，直接按字段边界提取
          if (!body && cleanedRaw) {
            const unesc = (s: string) => s.replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\t/g, ' ').trim()
            if (!title) {
              const tm = cleanedRaw.match(/"title"\s*:\s*"([^"\n]{2,60})"/)
              if (tm?.[1]) title = unesc(tm[1])
            }
            if (!hook) {
              const hm = cleanedRaw.match(/"hook"\s*:\s*"([^"\n]{2,120})"/)
              if (hm?.[1]) hook = unesc(hm[1])
            }
            if (!angle) {
              const am = cleanedRaw.match(/"angle"\s*:\s*"([^"\n]{2,120})"/)
              if (am?.[1]) angle = unesc(am[1])
            }
            const bm = cleanedRaw.match(/"body"\s*:\s*"([\s\S]+?)(?:"\s*,\s*"(?:hook|angle|title|beats|valuePoints)"|"\s*\}|$)/)
            if (bm?.[1]) {
              body = unesc(bm[1])
            }
          }

          // Fallback 2: 模型直接输出纯口播正文（未包 JSON）时，清洗后直接采用
          if (!body && cleanedRaw) {
            const plain = cleanedRaw
              .replace(/```[\s\S]*?```/g, m => m.replace(/```(?:json|text|markdown)?/gi, '').replace(/```/g, ''))
              .trim()
            if (plain.length >= 40 && !plain.startsWith('{')) {
              body = plain
            }
          }

          return {
            title: title || srcTitle.replace(/#[^\s#]+/g, '').trim().slice(0, 26),
            body,
            hook,
            angle,
          }
        }

        let modelRes = await callModel(ctx, {
          system: systemPrompt,
          user: userPrompt,
          maxTokens: 4500,
          taskKey: 'copy',
        })
        let result = parseCopyResponse(modelRes?.text || '')

        // 若首次输出格式异常仍未提取到正文，自动用简洁模式静默重试一次
        if (!result.body) {
          modelRes = await callModel(ctx, {
            system: '你是中文短视频口播编剧。请严格输出合法 JSON：{"title":"标题","hook":"前3秒钩子","angle":"切入角度","body":"350~500字纯口播正文（段间用\\n\\n，正文内部不要出现英文双引号）"}，不要输出任何额外解释。',
            user: userPrompt,
            maxTokens: 4500,
            taskKey: 'copy',
          })
          result = parseCopyResponse(modelRes?.text || '')
        }

        if (!result.body) {
          const usedModel = modelRes?.model || defaultModelInfo(ctx)?.model || '未知模型'
          const preview = String(modelRes?.text || '').replace(/\s+/g, ' ').slice(0, 80)
          sendJson(res, 502, {
            success: false,
            error: `AI（${usedModel}）返回内容无法解析出文案正文，请重试或切换写作模型${preview ? `（片段：${preview}）` : ''}`,
          })
          return
        }
        const genTitle = result.title
        const genBody = result.body
        const charCount = genBody.replace(/\s+/g, '').length
        const estSec = Math.max(15, Math.round(charCount / 4.5))
        sendJson(res, 200, {
          success: true,
          title: genTitle,
          body: genBody,
          hook: result.hook,
          angle: result.angle,
          charCount,
          estSec,
          mode,
          styleKey: mode === 'original' ? styleKey : undefined,
          styleLabel: mode === 'original' ? activeStyle.label : '沿用原文结构',
          persona: persona || '默认口吻',
          model: modelRes?.model || defaultModelInfo(ctx)?.model || '',
        })
      } catch (e: any) {
        sendJson(res, 500, { success: false, error: e?.message || 'AI 文案生成失败' })
      }
    }),

    register('/digital-human-studio/quick-build/director-chat', async (req, res) => {
      res.setHeader?.('cache-control', 'no-store')
      if ((req.method || 'GET').toUpperCase() !== 'POST') {
        sendJson(res, 405, { success: false, error: 'Method Not Allowed' })
        return
      }
      if (!sameOrigin(req)) {
        sendJson(res, 403, { success: false, error: 'origin not allowed' })
        return
      }
      try {
        const body = await readJson(req)
        const rawSpace = String(body?.spaceId || '').trim()
        const spaceId = isSpaceId(rawSpace) ? rawSpace : getActiveSpaceId()
        const space = findSpace(spaceId)
        const avatarName = String(body?.avatarName || '').trim()
        const voiceName = String(body?.voiceName || '').trim()
        const referenceText = String(body?.referenceText || '').trim().slice(0, 3000)
        const currentStoryboard = body?.currentStoryboard && typeof body.currentStoryboard === 'object' ? body.currentStoryboard : null
        const rawMessages = Array.isArray(body?.messages) ? body.messages : []
        const messages = rawMessages
          .filter((m: any) => m && (m.role === 'user' || m.role === 'assistant') && String(m.content || '').trim())
          .slice(-12)
          .map((m: any) => ({ role: String(m.role), content: String(m.content).trim().slice(0, 1500) }))
        if (!messages.length) {
          sendJson(res, 400, { success: false, error: '请输入你想聊的视频想法或修改要求' })
          return
        }

        const briefText = space && briefHasContent(space.brief)
          ? formatBriefForPrompt(space.name, space.id, space.brief)
          : (space?.name && space.name !== '默认' ? `公司/品牌：${space.name}` : '')

        const systemPrompt = [
          '你是小葱短视频 AI 导演工作室的首席导演与编剧，擅长用口语化、实战派的对话帮老板和创作者一边聊一边打磨出可直接拍/可直接配音生成的短视频分镜与口播方案。',
          '你必须严格输出合法 JSON（不要输出 markdown 代码块，不要输出额外解释），格式如下：',
          '{"reply":"2~4句导演实战回复，直接说清你这轮调整了什么、为什么这样改、下一步建议","storyboard":{"title":"12~26字爆款标题","hook":"前3秒强反差钩子句","routeSuggestion":"推荐制作路线（如：数字人+B-roll混剪 / 真人口播 / 产品演示动画）","targetDurationSec":45,"scenes":[{"title":"01 开场钩子","durationSec":8,"visual":"画面构图、景别与视觉重点","narration":"该镜头完整口播台词（短句口语化，无舞台指示）","assetHint":"素材建议（如：数字人近景 / 产品实拍 / 数据对比图）"}],"fullScript":"把所有镜头的 narration 顺滑串联后的完整纯口播正文（无任何镜头标注、无括号提示，可直接拿去合成配音）"},"suggestedActions":["快捷追问1（10~18字）","快捷追问2（10~18字）","快捷追问3（10~18字）"]}',
          '创作铁律：',
          '1. 严禁 AI 味空话（禁用「赋能、闭环、生态、全方位、一站式、不是X而是Y、与其说X不如说Y」），用大白话、真实算账或具象场景说话。',
          '2. 如果用户提出了具体局部修改（比如「改第2镜」「压缩到30秒」「换个更扎心的开头」），必须在保留其它已满意镜头的基础上精准更新 `storyboard` 和 `fullScript`。',
          '3. 如果用户还在初期发散提问、暂未定选题，也可以直接给出 1 套最稳的落地分镜草案放在 `storyboard` 里，并在 `reply` 里说明还可以怎么调整。',
          '4. `scenes` 控制在 4~7 镜，每镜 `durationSec` 合理相加约等于 `targetDurationSec`；`fullScript` 必须可直接用于语音合成。',
        ].join('\n')

        const contextBlocks = [
          briefText ? `【当前公司档案】\n${briefText}` : '',
          (avatarName || voiceName) ? `【当前选定资产】形象：${avatarName || '未指定'}；音色：${voiceName || '未指定'}` : '',
          referenceText ? `【用户贴入的参考文案 / 链接信息】\n${referenceText}` : '',
          currentStoryboard ? `【当前已有分镜方案（请在此基础上按用户最新要求迭代）】\n${JSON.stringify(currentStoryboard).slice(0, 3200)}` : '',
          '【对话记录】',
          ...messages.map((m: { role: string; content: string }) => `${m.role === 'user' ? '用户' : 'AI 导演'}：${m.content}`),
        ].filter(Boolean).join('\n\n')

        const modelRes = await callModel(ctx, {
          system: systemPrompt,
          user: contextBlocks,
          maxTokens: 4500,
          taskKey: 'copy',
        })
        const cleanedRaw = String(modelRes?.text || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim()
        const parsed = cleanedRaw ? extractJson(cleanedRaw) : null
        const reply = String(parsed?.reply || cleanedRaw || '我已经根据你的想法整理好了方案，请看右侧分镜。').trim()
        let storyboard: any = currentStoryboard || null
        if (parsed?.storyboard && typeof parsed.storyboard === 'object') {
          const sb = parsed.storyboard
          const scenes = Array.isArray(sb.scenes)
            ? sb.scenes
                .filter((s: any) => s && (s.narration || s.visual || s.title))
                .map((s: any, idx: number) => ({
                  title: String(s.title || `镜头 ${String(idx + 1).padStart(2, '0')}`).trim(),
                  durationSec: Math.max(3, Math.min(60, Number(s.durationSec) || 8)),
                  visual: String(s.visual || '').trim(),
                  narration: String(s.narration || '').trim(),
                  assetHint: String(s.assetHint || '数字人 / 实拍素材').trim(),
                }))
            : []
          const fullScript = String(sb.fullScript || '').trim() || scenes.map((s: any) => s.narration).filter(Boolean).join('\n\n')
          if (scenes.length > 0 || fullScript) {
            const totalDur = scenes.reduce((acc: number, s: any) => acc + (Number(s.durationSec) || 0), 0)
            storyboard = {
              title: String(sb.title || '未命名短视频方案').trim(),
              hook: String(sb.hook || scenes[0]?.narration || '').trim(),
              routeSuggestion: String(sb.routeSuggestion || '数字人 + B-roll 混剪').trim(),
              targetDurationSec: Number(sb.targetDurationSec) || totalDur || 45,
              scenes,
              fullScript,
            }
          }
        }
        const suggestedActions = Array.isArray(parsed?.suggestedActions)
          ? parsed.suggestedActions.map((x: any) => String(x || '').trim()).filter(Boolean).slice(0, 4)
          : ['把开场前3秒改得更有反差', '整体节奏压缩到 35 秒以内', '加一个真实算账对比案例']

        sendJson(res, 200, {
          success: true,
          reply,
          storyboard,
          suggestedActions,
          modelUsed: modelRes?.model || defaultModelInfo(ctx)?.model || '',
        })
      } catch (e: any) {
        sendJson(res, 500, { success: false, error: e?.message || 'AI 导演对话失败，请稍后重试' })
      }
    }),

    register('/digital-human-studio/quick-build/copy-legal-review', async (req, res) => {
      res.setHeader?.('cache-control', 'no-store')
      if ((req.method || 'GET').toUpperCase() !== 'POST') {
        sendJson(res, 405, { success: false, error: 'Method Not Allowed' })
        return
      }
      if (!sameOrigin(req)) {
        sendJson(res, 403, { success: false, error: 'origin not allowed' })
        return
      }
      try {
        const body = await readJson(req)
        const title = String(body?.title || '').trim()
        const text = String(body?.body || '').trim()
        if (!title && !text) {
          sendJson(res, 400, { success: false, error: '缺少待审查文案内容' })
          return
        }
        const fullText = `${title}\n${text}`

        // 第一层：广告法与抖音短视频高频违禁/风险词库快速扫描
        const LEXICON: Array<{ word: string; replacement: string; reason: string; category: string; severity: 'high' | 'medium' }> = [
          { word: '全网第一', replacement: '业内口碑不错', reason: '绝对化排名用语，违反《广告法》第九条', category: '极限绝对词', severity: 'high' },
          { word: '行业第一', replacement: '行业头部梯队', reason: '绝对化排名用语，缺乏权威证明易限流', category: '极限绝对词', severity: 'high' },
          { word: '第一名', replacement: '排在前列', reason: '绝对化排名表述，易触发广告法审核', category: '极限绝对词', severity: 'high' },
          { word: '第一', replacement: '头一', reason: '「第一」在抖音审核中常被误判为极限词，建议改为温和口语', category: '极限绝对词', severity: 'medium' },
          { word: '全网最低', replacement: '性价比很突出', reason: '绝对化价格承诺，易被判虚假宣传', category: '极限绝对词', severity: 'high' },
          { word: '全网首发', replacement: '近期新推', reason: '绝对化首发宣称，无权威背书易违规', category: '极限绝对词', severity: 'high' },
          { word: '最好', replacement: '很顺手', reason: '「最」字类极限词，违反广告法绝对化用语规定', category: '极限绝对词', severity: 'high' },
          { word: '最低', replacement: '相对偏低', reason: '「最」字类极限词，建议弱化为相对表述', category: '极限绝对词', severity: 'high' },
          { word: '最便宜', replacement: '门槛相对低', reason: '绝对化价格表述，易触发限流', category: '极限绝对词', severity: 'high' },
          { word: '最强', replacement: '表现很突出', reason: '「最」字类极限词，易触发审核', category: '极限绝对词', severity: 'high' },
          { word: '最大', replacement: '相当大', reason: '「最」字类极限词，建议改为相对程度词', category: '极限绝对词', severity: 'medium' },
          { word: '最值', replacement: '更划算', reason: '「最」字类极限词，建议改为比较级', category: '极限绝对词', severity: 'medium' },
          { word: '最靠谱', replacement: '更稳妥', reason: '「最」字类极限词，建议改为比较级', category: '极限绝对词', severity: 'medium' },
          { word: '最', replacement: '尤为', reason: '「最」属于广告法高敏感极限词，建议替换为「比较/尤为/更」', category: '极限绝对词', severity: 'medium' },
          { word: '绝对', replacement: '通常', reason: '绝对化承诺用语，建议改为客观表述', category: '极限绝对词', severity: 'high' },
          { word: '唯一', replacement: '少见', reason: '排他性绝对词，缺乏证明易违规', category: '极限绝对词', severity: 'high' },
          { word: '100%', replacement: '大概率', reason: '百分百绝对化承诺，易触发虚假宣传审核', category: '夸大承诺', severity: 'high' },
          { word: '百分百', replacement: '大概率', reason: '绝对化承诺表述，建议改为客观概率', category: '夸大承诺', severity: 'high' },
          { word: '顶级', replacement: '高标准', reason: '极限等级词，易触发广告法审核', category: '极限绝对词', severity: 'high' },
          { word: '国家级', replacement: '高规格', reason: '涉及国家机关/国家级背书词，高危违规', category: '权威背书', severity: 'high' },
          { word: '独家', replacement: '特色', reason: '排他性绝对化宣传，建议弱化', category: '极限绝对词', severity: 'medium' },
          { word: '永久', replacement: '长期', reason: '绝对化期限承诺，建议改为「长期」', category: '夸大承诺', severity: 'medium' },
          { word: '稳赚', replacement: '更有机会提升收益', reason: '收益保证类违禁词，高危限流', category: '收益承诺', severity: 'high' },
          { word: '躺赚', replacement: '更省心经营', reason: '夸大收益表述，高危违规', category: '收益承诺', severity: 'high' },
          { word: '零风险', replacement: '把风险压低', reason: '绝对化无风险承诺，违反广告法', category: '夸大承诺', severity: 'high' },
          { word: '包过', replacement: '提升通过率', reason: '结果保证类违禁词，易被判定违规', category: '夸大承诺', severity: 'high' },
          { word: '必爆', replacement: '更容易起量', reason: '绝对化流量承诺，建议改为客观表述', category: '夸大承诺', severity: 'medium' },
          { word: '秒杀全网', replacement: '很有竞争力', reason: '夸大对比与贬低同行风险', category: '不正当对比', severity: 'high' },
          { word: '天花板', replacement: '标杆水准', reason: '网络极限词，广告/商业口播中易被限流', category: '极限绝对词', severity: 'medium' },
          { word: '无敌', replacement: '很能打', reason: '绝对化夸大词', category: '极限绝对词', severity: 'medium' },
          { word: '加微信', replacement: '看主页了解', reason: '站外导流词，抖音极易触发限流或下架', category: '站外引流', severity: 'high' },
          { word: '加我V', replacement: '看主页了解', reason: '变体导流词，易触发平台风控', category: '站外引流', severity: 'high' },
          { word: '微信', replacement: '站内私信', reason: '跨平台导流敏感词，建议避开', category: '站外引流', severity: 'medium' },
        ]

        const foundIssues: Array<{ id: string; original: string; replacement: string; reason: string; category: string; severity: 'high' | 'medium' }> = []
        const coveredSpans: string[] = []
        for (const item of LEXICON) {
          if (!fullText.includes(item.word)) continue
          // 避免短词（如「最」）重复命中已被长词（如「最好」）覆盖的词
          if (item.word.length === 1 && coveredSpans.some(longer => longer.includes(item.word))) {
            // 检查是否存在独立于已覆盖长词之外的出现
            let stripped = fullText
            for (const longer of coveredSpans) {
              if (longer.includes(item.word)) stripped = stripped.split(longer).join('')
            }
            if (!stripped.includes(item.word)) continue
          }
          coveredSpans.push(item.word)
          foundIssues.push({
            id: `lex-${foundIssues.length + 1}`,
            original: item.word,
            replacement: item.replacement,
            reason: item.reason,
            category: item.category,
            severity: item.severity,
          })
        }

        // 第二层：AI 语义法务审查（补充语境夸大承诺、贬低同行、隐性引流等）
        try {
          const aiRes = await callModel(ctx, {
            system: '你是资深中文短视频法务合规与抖音平台审核专家。请审查下方口播标题与正文是否存在《广告法》极限词、夸大/保证收益承诺、贬低同行、站外引流、医疗/金融违规表述。仅输出合法 JSON：{"issues":[{"original":"原文中精确出现的风险词或短语（2~12字）","replacement":"合规且顺口的口语替换词","reason":"简短合规原因（20字内）","category":"极限绝对词|夸大承诺|站外引流|敏感表述","severity":"high|medium"}]}。若无新增风险则输出 {"issues":[]}。不要编造原文不存在的词。',
            user: `标题：${title}\n正文：${text}\n\n已由词库初筛命中的词：${foundIssues.map(i => i.original).join('、') || '无'}。请补充遗漏的风险词或语境敏感表述（最多补充 5 处）。`,
            maxTokens: 1200,
            taskKey: 'legal',
          })
          const parsed = aiRes?.text ? extractJson(aiRes.text) : null
          if (Array.isArray(parsed?.issues)) {
            for (const it of parsed.issues.slice(0, 6)) {
              const orig = String(it?.original || '').trim()
              const repl = String(it?.replacement || '').trim()
              if (!orig || !repl || orig === repl || orig.length > 18) continue
              if (!fullText.includes(orig)) continue
              if (foundIssues.some(x => x.original === orig || x.original.includes(orig) || orig.includes(x.original))) continue
              foundIssues.push({
                id: `ai-${foundIssues.length + 1}`,
                original: orig,
                replacement: repl,
                reason: String(it?.reason || '存在平台审核或广告法风险，建议改为温和表述').trim(),
                category: String(it?.category || '敏感表述').trim(),
                severity: it?.severity === 'high' ? 'high' : 'medium',
              })
            }
          }
        } catch {
          /* 词库审查已兜底，AI 超时不阻塞 */
        }

        sendJson(res, 200, {
          success: true,
          issues: foundIssues,
          issueCount: foundIssues.length,
          summary: foundIssues.length > 0
            ? `发现 ${foundIssues.length} 处风险表述，仅供参考，点标记可单独替换`
            : '未发现明显违禁词或高危风险表述，可安心配音成片',
        })
      } catch (e: any) {
        sendJson(res, 500, { success: false, error: e?.message || 'AI 法务审查失败' })
      }
    }),

    register('/digital-human-studio/quick-build/search-plugins/status', async (_req, res) => {
      res.setHeader?.('cache-control', 'no-store')
      try {
        const plugins = getAllSearchPluginStatuses()
        sendJson(res, 200, {
          success: true,
          plugins,
          readyCount: plugins.filter(p => p.ready).length,
          totalCount: plugins.length,
        })
      } catch (e: any) {
        sendJson(res, 500, { success: false, error: e?.message || '检测插件授权状态失败' })
      }
    }),

    register('/digital-human-studio/quick-build/search-plugins/authorize', async (req, res) => {
      res.setHeader?.('cache-control', 'no-store')
      if (String(req.method || 'GET').toUpperCase() !== 'POST') {
        sendJson(res, 405, { success: false, error: 'method not allowed' })
        return
      }
      if (!sameOrigin(req)) {
        sendJson(res, 403, { success: false, error: 'origin not allowed' })
        return
      }
      try {
        const body = await readJson(req)
        const rawPlugin = String(body?.pluginId || '').trim() as SearchPluginId
        if (!ALL_SEARCH_PLUGIN_IDS.includes(rawPlugin)) {
          sendJson(res, 400, { success: false, error: '不支持的搜索插件类型' })
          return
        }
        const rawSpace = String(body?.spaceId || '').trim()
        const spaceId = isSpaceId(rawSpace) ? rawSpace : getActiveSpaceId()
        const space = findSpace(spaceId)
        const mode = body?.mode === 'cookie' ? 'cookie' : 'browser'
        const result = await authorizeSearchPlugin({
          pluginId: rawPlugin,
          spaceId,
          spaceName: space?.name,
          brief: space?.brief,
          keyword: String(body?.keyword || '').trim(),
          mode,
          cookieText: String(body?.cookieText || ''),
        })
        sendJson(res, result.success ? 200 : 400, result)
      } catch (e: any) {
        sendJson(res, 400, { success: false, error: e?.message || '插件授权失败' })
      }
    }),

    register('/digital-human-studio/quick-build/search-plugins/qr-start', async (req, res) => {
      res.setHeader?.('cache-control', 'no-store')
      if (String(req.method || 'GET').toUpperCase() !== 'POST') {
        sendJson(res, 405, { success: false, error: 'method not allowed' })
        return
      }
      if (!sameOrigin(req)) {
        sendJson(res, 403, { success: false, error: 'origin not allowed' })
        return
      }
      try {
        const body = await readJson(req)
        const rawPlugin = String(body?.pluginId || '').trim() as SearchPluginId
        if (!ALL_SEARCH_PLUGIN_IDS.includes(rawPlugin)) {
          sendJson(res, 400, { success: false, error: '不支持的搜索插件类型' })
          return
        }
        const rawSpace = String(body?.spaceId || '').trim()
        const spaceId = isSpaceId(rawSpace) ? rawSpace : getActiveSpaceId()
        const space = findSpace(spaceId)
        const started = startSearchPluginQrSession({
          pluginId: rawPlugin,
          spaceId,
          spaceName: space?.name,
          brief: space?.brief,
          keyword: String(body?.keyword || '').trim(),
        })
        sendJson(res, 200, { success: true, session: started })
      } catch (e: any) {
        sendJson(res, 400, { success: false, error: e?.message || '启动应用内扫码失败' })
      }
    }),

    register('/digital-human-studio/quick-build/search-plugins/qr-status', async (req, res) => {
      res.setHeader?.('cache-control', 'no-store')
      try {
        const url = new URL(String(req.url || '/'), `http://${req.headers.host || '127.0.0.1'}`)
        const sessionId = String(url.searchParams.get('sessionId') || '').trim()
        if (!sessionId) {
          sendJson(res, 400, { success: false, error: '缺少 sessionId' })
          return
        }
        const session = getSearchPluginQrSession(sessionId)
        if (!session) {
          sendJson(res, 404, { success: false, error: '扫码会话已失效，请重新获取二维码' })
          return
        }
        sendJson(res, 200, { success: true, session })
      } catch (e: any) {
        sendJson(res, 500, { success: false, error: e?.message || '查询扫码状态失败' })
      }
    }),

    register('/digital-human-studio/quick-build/search-plugins/qr-cancel', async (req, res) => {
      res.setHeader?.('cache-control', 'no-store')
      if (String(req.method || 'GET').toUpperCase() !== 'POST') {
        sendJson(res, 405, { success: false, error: 'method not allowed' })
        return
      }
      if (!sameOrigin(req)) {
        sendJson(res, 403, { success: false, error: 'origin not allowed' })
        return
      }
      try {
        const body = await readJson(req)
        const sessionId = String(body?.sessionId || '').trim()
        sendJson(res, 200, cancelSearchPluginQrSession(sessionId))
      } catch (e: any) {
        sendJson(res, 400, { success: false, error: e?.message || '取消扫码失败' })
      }
    }),

    register('/digital-human-studio/quick-build/start', async (req, res) => {
      res.setHeader?.('cache-control', 'no-store')
      if (String(req.method || 'GET').toUpperCase() !== 'POST') {
        sendJson(res, 405, { success: false, error: 'method not allowed' })
        return
      }
      if (!sameOrigin(req)) {
        sendJson(res, 403, { success: false, error: 'origin not allowed' })
        return
      }
      try {
        const body = await readJson(req)
        const rawSpace = String(body?.spaceId || '').trim()
        const spaceId = isSpaceId(rawSpace) ? rawSpace : getActiveSpaceId()
        const space = findSpace(spaceId)
        if (!space) {
          sendJson(res, 404, { success: false, error: '所选公司不存在' })
          return
        }
        const rawPp = body?.productionPlan && typeof body.productionPlan === 'object' ? body.productionPlan : undefined
        const validTracks: QuickBuildTrack[] = ['auto', 'clone', 'viral_template', 'animation', 'digital_human']
        const productionPlan: QuickBuildProductionPlan | undefined = rawPp
          ? {
              track: validTracks.includes(rawPp.track) ? rawPp.track : 'auto',
              referenceVideoPath: typeof rawPp.referenceVideoPath === 'string' ? rawPp.referenceVideoPath.trim() : undefined,
              referenceVideoName: typeof rawPp.referenceVideoName === 'string' ? rawPp.referenceVideoName.trim() : undefined,
              referenceUrl: typeof rawPp.referenceUrl === 'string' ? rawPp.referenceUrl.trim() : undefined,
              cloneSaveTemplate: Boolean(rawPp.cloneSaveTemplate),
              cloneCopyMode: rawPp.cloneCopyMode === 'rewrite_original' ? 'rewrite_original' : (rawPp.cloneCopyMode === 'migrate_business' ? 'migrate_business' : undefined),
              customTemplateId: typeof rawPp.customTemplateId === 'string' ? rawPp.customTemplateId.trim() : undefined,
              customTemplateName: typeof rawPp.customTemplateName === 'string' ? rawPp.customTemplateName.trim() : undefined,
              forceTemplateId: ['T1', 'T2', 'T3', 'T4', 'T5'].includes(String(rawPp.forceTemplateId)) ? rawPp.forceTemplateId : undefined,
              codeAnimStyleId: typeof rawPp.codeAnimStyleId === 'string' ? rawPp.codeAnimStyleId.trim() : undefined,
              codeAnimStyleName: typeof rawPp.codeAnimStyleName === 'string' ? rawPp.codeAnimStyleName.trim() : undefined,
              dynamicStoryboard: Boolean(rawPp.dynamicStoryboard),
              presetId: typeof rawPp.presetId === 'string' ? rawPp.presetId.trim() : undefined,
              fontId: typeof rawPp.fontId === 'string' ? rawPp.fontId.trim() : undefined,
              bgmId: typeof rawPp.bgmId === 'string' ? rawPp.bgmId.trim() : undefined,
              audioMode: ['bgm_only', 'voice_with_bgm', 'voice_only'].includes(String(rawPp.audioMode)) ? rawPp.audioMode : undefined,
            }
          : undefined
        const rawSelectedTopic = body?.selectedTopic && typeof body.selectedTopic === 'object' ? body.selectedTopic : undefined
        const preTopicResult = rawSelectedTopic && typeof rawSelectedTopic.title === 'string' && rawSelectedTopic.title.trim()
          ? {
              title: String(rawSelectedTopic.title).trim(),
              angle: String(rawSelectedTopic.angle || '').trim() || '结合客户主题与热点词切入',
              hotSource: String(rawSelectedTopic.hotSource || '').trim() || '客户确认选题',
              hook: String(rawSelectedTopic.hook || '').trim() || `关于「${String(rawSelectedTopic.title).trim().slice(0, 14)}」，先看关键要点。`,
              keyPoints: Array.isArray(rawSelectedTopic.keyPoints) && rawSelectedTopic.keyPoints.length
                ? rawSelectedTopic.keyPoints.map(String).slice(0, 5)
                : ['核心痛点切入', '方法步骤拆解', '结尾行动引导'],
              selectedCandidateId: typeof rawSelectedTopic.selectedCandidateId === 'string' ? rawSelectedTopic.selectedCandidateId : undefined,
              candidates: Array.isArray(rawSelectedTopic.candidates) ? rawSelectedTopic.candidates : undefined,
              researchEvidence: rawSelectedTopic.researchEvidence && typeof rawSelectedTopic.researchEvidence === 'object'
                ? rawSelectedTopic.researchEvidence
                : undefined,
            }
          : undefined
        const preHotTopics = Array.isArray(body?.selectedKeywords)
          ? body.selectedKeywords.map((k: any) => String(k || '').trim()).filter(Boolean).slice(0, 8)
          : []
        const rawCustomCopy = body?.customCopy && typeof body.customCopy === 'object' ? body.customCopy : undefined
        const customCopy = rawCustomCopy && typeof rawCustomCopy.body === 'string' && rawCustomCopy.body.trim()
          ? {
              title: String(rawCustomCopy.title || '').trim(),
              body: String(rawCustomCopy.body).trim(),
              mode: typeof rawCustomCopy.mode === 'string' ? rawCustomCopy.mode : undefined,
              styleLabel: typeof rawCustomCopy.styleLabel === 'string' ? rawCustomCopy.styleLabel : undefined,
            }
          : undefined
        const rawVoiceover = body?.voiceover && typeof body.voiceover === 'object' ? body.voiceover : undefined
        const preSynthesizedVoiceover = rawVoiceover && typeof rawVoiceover.path === 'string' && rawVoiceover.path.trim()
          ? {
              path: String(rawVoiceover.path).trim(),
              audioUrl: typeof rawVoiceover.audioUrl === 'string' ? rawVoiceover.audioUrl.trim() : undefined,
              localUrl: typeof rawVoiceover.localUrl === 'string' ? rawVoiceover.localUrl.trim() : undefined,
              durationSec: Number.isFinite(Number(rawVoiceover.durationSec)) ? Number(rawVoiceover.durationSec) : undefined,
              voiceId: typeof rawVoiceover.voiceId === 'string' ? rawVoiceover.voiceId.trim() : undefined,
              voiceName: typeof rawVoiceover.voiceName === 'string' ? rawVoiceover.voiceName.trim() : undefined,
              speed: Number.isFinite(Number(rawVoiceover.speed)) ? Number(rawVoiceover.speed) : undefined,
              emotionLabel: typeof rawVoiceover.emotionLabel === 'string' ? rawVoiceover.emotionLabel.trim() : undefined,
              emotionInstruction: typeof rawVoiceover.emotionInstruction === 'string' ? rawVoiceover.emotionInstruction.trim() : undefined,
            }
          : undefined

        const existingDraftId = typeof body?.draftRunId === 'string' ? body.draftRunId.trim() : ''
        const run: QuickBuildRun = {
          id: existingDraftId || `qb-${Date.now()}-${randomUUID().slice(0, 6)}`,
          runMode: 'template',
          wizardStep: 6,
          spaceId: space.id,
          companyName: space.name,
          topicInput: String(body?.topic || '').trim(),
          reviewMode: body?.reviewMode !== false,
          ...(productionPlan ? { productionPlan } : {}),
          ...(customCopy ? { customCopy } : {}),
          ...(preSynthesizedVoiceover ? { preSynthesizedVoiceover } : {}),
          ...(preTopicResult ? { topicResult: preTopicResult, preconfirmedTopic: true } : {}),
          status: 'running',
          currentStep: 1,
          createdAt: Date.now(),
          updatedAt: Date.now(),
          companySnapshot: summarizeCompany(space),
          hotTopicsUsed: preHotTopics,
          versions: [],
          revisionCount: 0,
          steps: createInitialSteps(),
        }
        saveRun(run)
        void advancePipeline(run, 1)
        sendJson(res, 200, { success: true, run })
      } catch (e: any) {
        sendJson(res, 400, { success: false, error: e?.message || '启动任务失败' })
      }
    }),

    register('/digital-human-studio/quick-build/confirm', async (req, res) => {
      res.setHeader?.('cache-control', 'no-store')
      if (String(req.method || 'GET').toUpperCase() !== 'POST') {
        sendJson(res, 405, { success: false, error: 'method not allowed' })
        return
      }
      if (!sameOrigin(req)) {
        sendJson(res, 403, { success: false, error: 'origin not allowed' })
        return
      }
      try {
        const body = await readJson(req)
        const run = getRunById(String(body?.runId || '').trim())
        if (!run) {
          sendJson(res, 404, { success: false, error: '任务不存在' })
          return
        }
        const stepIndex = Number(body?.stepIndex || run.currentStep)

        // Apply Step 2 candidate topic selection before advancing to Step 3
        if (stepIndex === 2 && body?.selectedCandidateId && run.topicResult?.candidates?.length) {
          const wantedId = String(body.selectedCandidateId).trim()
          const picked = run.topicResult.candidates.find(c => c.id === wantedId)
          if (picked) {
            run.topicResult = {
              ...run.topicResult,
              selectedCandidateId: picked.id,
              title: picked.title,
              angle: picked.angle,
              hotSource: picked.hotSource,
              hook: picked.hook,
              keyPoints: picked.keyPoints,
            }
            saveRun(run)
          }
        }

        if (stepIndex === 3 && body?.skipStep4Review !== undefined) {
          run.skipStep4Review = Boolean(body.skipStep4Review)
        }

        // Apply Step 3 (avatar, template & packaging) or Step 4 (audio & visual packaging) Director overrides before advancing
        if ((stepIndex === 3 || stepIndex === 4) && body?.directorOverride && run.directorPlan) {
          const ov = body.directorOverride
          const lib = readSpaceLibrary(spaceAssetRoot(run.spaceId))
          const voices = listVoiceOptions(lib.voices)
          const bgms = listBgmOptions()

          const hasAvatarInLib = lib.avatars.length > 0
          let nextTpl = getTemplateSpec(String(ov.templateId || run.directorPlan.templateId))
          if (!run.companySnapshot.hasDigitalHuman && !hasAvatarInLib && nextTpl.route !== 'animation') {
            nextTpl = getTemplateSpec('T1')
          }

          const requestedAvatarId = typeof ov.avatarId === 'string' ? ov.avatarId.trim() : ''
          const pickedAvatar = requestedAvatarId
            ? lib.avatars.find(a => a.id === requestedAvatarId)
            : (nextTpl.route !== 'animation'
                ? (lib.avatars.find(a => a.id === (run.directorPlan!.avatarId || run.companySnapshot.avatarId)) || lib.avatars[0])
                : undefined)
          if (pickedAvatar) {
            run.companySnapshot.hasDigitalHuman = true
            run.companySnapshot.avatarId = pickedAvatar.id
            run.companySnapshot.avatarName = pickedAvatar.name
            run.companySnapshot.avatarModelCode = pickedAvatar.modelCode
          }

          let nextAudioMode: QuickBuildAudioMode = ['bgm_only', 'voice_with_bgm', 'voice_only'].includes(String(ov.audioMode))
            ? ov.audioMode
            : run.directorPlan.audio.mode
          if (nextTpl.route !== 'animation' && nextAudioMode === 'bgm_only') {
            nextAudioMode = 'voice_with_bgm'
          }

          const pickedVoice = voices.find(v => v.id === ov.voiceOptionId || v.voiceId === ov.voiceOptionId)
            || voices.find(v => v.id === run.directorPlan!.audio.voiceOptionId)
            || voices[0]
          const pickedBgm = bgms.find(b => b.id === ov.bgmId)
            || bgms.find(b => b.id === run.directorPlan!.audio.bgmId)
            || bgms[0]

          const presetId = typeof ov.presetId === 'string' ? ov.presetId.trim() : (run.directorPlan.publicAssets?.presetId || '')
          const pickedPreset = presetId ? listPublicAssetsByCategory('presets').find(p => p.id === presetId) : undefined
          const fontId = typeof ov.fontId === 'string' ? ov.fontId.trim() : (run.directorPlan.publicAssets?.fontId || '')
          const pickedFont = fontId ? listPublicAssetsByCategory('fonts').find(f => f.id === fontId) : undefined
          const outroId = typeof ov.outroId === 'string' ? ov.outroId.trim() : (run.directorPlan.publicAssets?.outroId || '')
          const pickedOutro = outroId ? listPublicAssetsByCategory('intro_outro').find(o => o.id === outroId) : undefined

          const updatedPlan: DirectorPlan = {
            ...run.directorPlan,
            templateId: nextTpl.id,
            templateName: nextTpl.name,
            route: nextTpl.route,
            routeLabel: ROUTE_LABELS[nextTpl.route],
            avatarId: nextTpl.route === 'animation' ? '' : (pickedAvatar?.id || run.companySnapshot.avatarId || ''),
            avatarName: nextTpl.route === 'animation' ? '' : (pickedAvatar?.name || run.companySnapshot.avatarName || ''),
            avatarModelCode: nextTpl.route === 'animation' ? '' : (pickedAvatar?.modelCode || run.companySnapshot.avatarModelCode || ''),
            maxAvatarModel: typeof ov.maxAvatarModel === 'string' ? ov.maxAvatarModel.trim() : (run.directorPlan.maxAvatarModel || ''),
            xproModel: typeof ov.xproModel === 'string' ? ov.xproModel.trim() : (run.directorPlan.xproModel || ''),
            bgStyleLabel: typeof ov.bgStyleLabel === 'string' ? ov.bgStyleLabel.trim() : '',
            bgPrompt: typeof ov.bgPrompt === 'string' ? ov.bgPrompt.trim() : '',
            bgImageUrl: typeof ov.bgImageUrl === 'string' ? ov.bgImageUrl.trim() : '',
            outfitStyleLabel: typeof ov.outfitStyleLabel === 'string' ? ov.outfitStyleLabel.trim() : '',
            outfitPrompt: typeof ov.outfitPrompt === 'string' ? ov.outfitPrompt.trim() : '',
            outfitImageUrl: typeof ov.outfitImageUrl === 'string' ? ov.outfitImageUrl.trim() : '',
            fusedAvatarUrl: typeof ov.fusedAvatarUrl === 'string' ? ov.fusedAvatarUrl.trim() : '',
            palette: {
              theme: nextTpl.defaultTheme,
              accent: pickedPreset?.preset?.accent || nextTpl.defaultAccent,
            },
            audio: {
              mode: nextAudioMode,
              voiceOptionId: nextAudioMode === 'bgm_only' ? '' : (pickedVoice?.id || ''),
              voiceId: nextAudioMode === 'bgm_only' ? '' : (pickedVoice?.voiceId || ''),
              voiceName: nextAudioMode === 'bgm_only' ? '纯音乐（无人声配音）' : (pickedVoice?.name || '默认音色'),
              voiceInstruction: pickedVoice?.instruction || '自然口播语气，清晰流畅。',
              bgmId: nextAudioMode === 'voice_only' ? '' : (pickedBgm?.id || ''),
              bgmName: nextAudioMode === 'voice_only' ? '无背景音乐' : (pickedBgm?.name || ''),
              bgmPath: nextAudioMode === 'voice_only' ? '' : (pickedBgm?.path || ''),
              bgmVolume: nextAudioMode === 'bgm_only' ? 0.55 : 0.16,
            },
            publicAssets: {
              presetId: pickedPreset?.id || '',
              presetName: pickedPreset?.name || '',
              customPalette: pickedPreset?.preset
                ? {
                    bg: pickedPreset.preset.bg,
                    surface: pickedPreset.preset.surface,
                    text: pickedPreset.preset.text,
                    accent: pickedPreset.preset.accent,
                  }
                : undefined,
              fontId: pickedFont?.id || '',
              fontName: pickedFont?.name || '',
              outroId: pickedOutro?.id || '',
              outroName: pickedOutro?.name || '',
            },
            outputSpec: nextTpl.outputSpec,
            spec: `${nextTpl.id}${pickedAvatar && nextTpl.route !== 'animation' ? ` · 数字人「${pickedAvatar.name}」` : ''} · ${AUDIO_MODE_LABELS[nextAudioMode]}${nextAudioMode !== 'voice_only' && pickedBgm?.name ? ` · BGM「${pickedBgm.name}」` : ''}${pickedPreset ? ` · 色卡「${pickedPreset.name}」` : ''}${pickedOutro ? ` · 片尾「${pickedOutro.name}」` : ''}`,
          }
          syncRouteFromDirector(run, updatedPlan, true)
        }

        if (stepIndex === 4 && Array.isArray(body?.segments)) {
          run.scriptResult = computeScriptMetrics(body.segments)
        }
        setStep(run, stepIndex, { status: 'done' })
        run.status = 'running'
        saveRun(run)
        void advancePipeline(run, stepIndex + 1)
        sendJson(res, 200, { success: true, run })
      } catch (e: any) {
        sendJson(res, 400, { success: false, error: e?.message || '确认步骤失败' })
      }
    }),

    register('/digital-human-studio/quick-build/mode', async (req, res) => {
      res.setHeader?.('cache-control', 'no-store')
      if (String(req.method || 'GET').toUpperCase() !== 'POST') {
        sendJson(res, 405, { success: false, error: 'method not allowed' })
        return
      }
      if (!sameOrigin(req)) {
        sendJson(res, 403, { success: false, error: 'origin not allowed' })
        return
      }
      try {
        const body = await readJson(req)
        const run = getRunById(String(body?.runId || '').trim())
        if (!run) {
          sendJson(res, 404, { success: false, error: '任务不存在' })
          return
        }
        run.reviewMode = Boolean(body?.reviewMode)
        saveRun(run)
        if (!run.reviewMode && run.status === 'awaiting_review' && run.currentStep >= 2 && run.currentStep <= 4) {
          setStep(run, run.currentStep, { status: 'done' })
          run.status = 'running'
          saveRun(run)
          void advancePipeline(run, run.currentStep + 1)
        }
        sendJson(res, 200, { success: true, run })
      } catch (e: any) {
        sendJson(res, 400, { success: false, error: e?.message || '切换模式失败' })
      }
    }),

    register('/digital-human-studio/quick-build/revise-plan', async (req, res) => {
      res.setHeader?.('cache-control', 'no-store')
      if (String(req.method || 'GET').toUpperCase() !== 'POST') {
        sendJson(res, 405, { success: false, error: 'method not allowed' })
        return
      }
      if (!sameOrigin(req)) {
        sendJson(res, 403, { success: false, error: 'origin not allowed' })
        return
      }
      try {
        const body = await readJson(req)
        const run = getRunById(String(body?.runId || '').trim())
        if (!run) {
          sendJson(res, 404, { success: false, error: '任务不存在' })
          return
        }
        const fromStep = Number(body?.fromStep || run.currentStep || 6)
        const feedback = String(body?.feedback || '').trim()
        if (!feedback) {
          sendJson(res, 400, { success: false, error: '请先输入哪里不满意或需要修改的内容' })
          return
        }
        const plan = await buildRevisionPlan(run, fromStep, feedback)
        sendJson(res, 200, { success: true, plan })
      } catch (e: any) {
        sendJson(res, 400, { success: false, error: e?.message || '生成修改方案失败' })
      }
    }),

    register('/digital-human-studio/quick-build/confirm-revision', async (req, res) => {
      res.setHeader?.('cache-control', 'no-store')
      if (String(req.method || 'GET').toUpperCase() !== 'POST') {
        sendJson(res, 405, { success: false, error: 'method not allowed' })
        return
      }
      if (!sameOrigin(req)) {
        sendJson(res, 403, { success: false, error: 'origin not allowed' })
        return
      }
      try {
        const body = await readJson(req)
        const run = getRunById(String(body?.runId || '').trim())
        if (!run) {
          sendJson(res, 404, { success: false, error: '任务不存在' })
          return
        }
        const plan = body?.plan as QuickBuildRevisionPlan
        const target = (plan?.target === 2 || plan?.target === 3 || plan?.target === 4 || plan?.target === 5) ? plan.target : 4
        run.revisionCount += 1
        run.lastRevision = plan
        run.cancelled = false
        for (const s of run.steps) {
          if (s.index >= target) {
            s.status = 'pending'
            s.error = undefined
            s.detail = undefined
          }
        }
        run.status = 'running'
        run.currentStep = target
        saveRun(run)
        void advancePipeline(run, target)
        sendJson(res, 200, { success: true, run })
      } catch (e: any) {
        sendJson(res, 400, { success: false, error: e?.message || '执行修改方案失败' })
      }
    }),

    register('/digital-human-studio/quick-build/retry', async (req, res) => {
      res.setHeader?.('cache-control', 'no-store')
      if (String(req.method || 'GET').toUpperCase() !== 'POST') {
        sendJson(res, 405, { success: false, error: 'method not allowed' })
        return
      }
      if (!sameOrigin(req)) {
        sendJson(res, 403, { success: false, error: 'origin not allowed' })
        return
      }
      try {
        const body = await readJson(req)
        const run = getRunById(String(body?.runId || '').trim())
        if (!run) {
          sendJson(res, 404, { success: false, error: '任务不存在' })
          return
        }
        const stepIndex = Number(body?.stepIndex || run.currentStep || 5)
        if (body?.fallbackRoute === 'animation') {
          const fallbackTpl = getTemplateSpec('T2')
          if (run.directorPlan) {
            syncRouteFromDirector(run, {
              ...run.directorPlan,
              templateId: fallbackTpl.id,
              templateName: fallbackTpl.name,
              route: 'animation',
              routeLabel: ROUTE_LABELS.animation,
              reason: '数字人渲染失败后，已按你的选择一键降级为纯代码动画母版（T2）。',
              outputSpec: fallbackTpl.outputSpec,
            }, true)
          } else if (run.routeResult) {
            run.routeResult = {
              ...run.routeResult,
              route: 'animation',
              routeLabel: ROUTE_LABELS.animation,
              reason: '数字人渲染失败后，已按你的选择一键降级为纯代码动画路线。',
              outputSpec: fallbackTpl.outputSpec,
            }
          }
        }
        run.cancelled = false
        run.status = 'running'
        setStep(run, stepIndex, { status: 'pending', error: undefined })
        saveRun(run)
        void advancePipeline(run, stepIndex)
        sendJson(res, 200, { success: true, run })
      } catch (e: any) {
        sendJson(res, 400, { success: false, error: e?.message || '重试失败' })
      }
    }),

    register('/digital-human-studio/quick-build/cancel', async (req, res) => {
      res.setHeader?.('cache-control', 'no-store')
      if (String(req.method || 'GET').toUpperCase() !== 'POST') {
        sendJson(res, 405, { success: false, error: 'method not allowed' })
        return
      }
      if (!sameOrigin(req)) {
        sendJson(res, 403, { success: false, error: 'origin not allowed' })
        return
      }
      try {
        const body = await readJson(req)
        const run = getRunById(String(body?.runId || '').trim())
        if (!run) {
          sendJson(res, 404, { success: false, error: '任务不存在' })
          return
        }
        run.cancelled = true
        run.status = 'cancelled'
        saveRun(run)
        sendJson(res, 200, { success: true, run })
      } catch (e: any) {
        sendJson(res, 400, { success: false, error: e?.message || '取消任务失败' })
      }
    }),

    register('/digital-human-studio/quick-build/video', async (req, res) => {
      try {
        const url = new URL(String(req.url || '/'), `http://${req.headers.host || '127.0.0.1'}`)
        const runId = String(url.searchParams.get('runId') || url.searchParams.get('id') || '').trim()
        const verParam = String(url.searchParams.get('version') || '').trim()
        const run = getRunById(runId)
        if (!run) {
          sendJson(res, 404, { success: false, error: '任务不存在' })
          return
        }
        const ver = run.versions.find(v => v.version === verParam) || run.versions[run.versions.length - 1]
        if (!ver || !ver.filePath || !existsSync(ver.filePath)) {
          sendJson(res, 404, { success: false, error: '视频文件不存在' })
          return
        }
        const stat = statSync(ver.filePath)
        const total = stat.size
        const range = String(req.headers.range || '')
        const isHead = String(req.method || 'GET').toUpperCase() === 'HEAD'
        const baseHeaders: Record<string, string> = {
          'cache-control': 'private, max-age=3600',
          'accept-ranges': 'bytes',
          'content-type': 'video/mp4',
        }
        if (range && range.startsWith('bytes=')) {
          const match = /bytes=(\d*)-(\d*)/.exec(range)
          const start = match && match[1] ? parseInt(match[1], 10) : 0
          const end = match && match[2] ? Math.min(total - 1, parseInt(match[2], 10)) : total - 1
          if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= total || start > end) {
            res.writeHead?.(416, { 'content-range': `bytes */${total}` })
            res.end?.()
            return
          }
          res.writeHead?.(206, {
            ...baseHeaders,
            'content-range': `bytes ${start}-${end}/${total}`,
            'content-length': String(end - start + 1),
          })
          if (isHead) {
            res.end?.()
            return
          }
          const stream = createReadStream(ver.filePath, { start, end })
          stream.on('error', () => res.destroy?.())
          res.on?.('close', () => {
            if (!stream.destroyed) stream.destroy()
          })
          stream.pipe(res)
          return
        }
        res.writeHead?.(200, {
          ...baseHeaders,
          'content-length': String(total),
        })
        if (isHead) {
          res.end?.()
          return
        }
        const stream = createReadStream(ver.filePath)
        stream.on('error', () => res.destroy?.())
        res.on?.('close', () => {
          if (!stream.destroyed) stream.destroy()
        })
        stream.pipe(res)
      } catch (e: any) {
        sendJson(res, 500, { success: false, error: e?.message || '读取视频失败' })
      }
    }),

    register('/digital-human-studio/quick-build/import', async (req, res) => {
      res.setHeader?.('cache-control', 'no-store')
      if (String(req.method || 'GET').toUpperCase() !== 'POST') {
        sendJson(res, 405, { success: false, error: 'method not allowed' })
        return
      }
      if (!sameOrigin(req)) {
        sendJson(res, 403, { success: false, error: 'origin not allowed' })
        return
      }
      try {
        const body = await readJson(req)
        const run = getRunById(String(body?.runId || '').trim())
        if (!run) {
          sendJson(res, 404, { success: false, error: '任务不存在' })
          return
        }
        const verParam = String(body?.version || run.activeVersion || '').trim()
        const ver = run.versions.find(v => v.version === verParam) || run.versions[run.versions.length - 1]
        if (!ver || !ver.filePath || !existsSync(ver.filePath)) {
          sendJson(res, 404, { success: false, error: '找不到要入库的成片文件' })
          return
        }
        const safeTitle = (run.topicResult?.title || run.topicInput || run.companyName)
          .replace(/[\\/:*?"<>|]/g, '')
          .slice(0, 36) || '快速构建成片'
        const fileName = `${safeTitle}-${ver.version}.mp4`
        const bytes = readFileSync(ver.filePath)
        const item = importExport(run.spaceId, fileName, bytes)
        if (item?.id && run.copyResult) {
          try {
            patchStudioHistory(run.spaceId, item.id, {
              title: run.topicResult?.title || safeTitle,
              copy: {
                title: run.copyResult.douyin.title,
                platforms: run.copyResult,
                at: Date.now(),
              },
            })
          } catch { /* non-fatal */ }
        }
        run.activeVersion = ver.version
        run.importedWorkId = String(item?.id || '')
        run.importedLocalPath = ver.filePath
        run.status = 'completed'
        setStep(run, 6, { status: 'done', detail: `已入库（${ver.label}）` })
        saveRun(run)
        sendJson(res, 200, {
          success: true,
          run,
          workId: run.importedWorkId,
          localPath: ver.filePath,
          fileName: basename(ver.filePath),
        })
      } catch (e: any) {
        sendJson(res, 400, { success: false, error: e?.message || '成片入库失败' })
      }
    }),

    register('/digital-human-studio/quick-build/open-file', async (req, res) => {
      res.setHeader?.('cache-control', 'no-store')
      if (String(req.method || 'GET').toUpperCase() !== 'POST') {
        sendJson(res, 405, { success: false, error: 'method not allowed' })
        return
      }
      if (!sameOrigin(req)) {
        sendJson(res, 403, { success: false, error: 'origin not allowed' })
        return
      }
      try {
        const body = await readJson(req)
        const filePath = String(body?.path || '').trim()
        if (!filePath || !existsSync(filePath)) {
          sendJson(res, 404, { success: false, error: '本地文件不存在' })
          return
        }
        await execFileAsync('open', ['-R', filePath], { timeout: 10_000 })
        sendJson(res, 200, { success: true })
      } catch (e: any) {
        sendJson(res, 400, { success: false, error: e?.message || '打开本地文件失败' })
      }
    }),

    // ---------- 第 7 步：数字人后置剪辑模板（文案读取 → 时间轴对齐 → Xiaocongcut 渲染 + 剪映草稿） ----------
    ...(() => {
    const stripCjkPunct = (s: string): string =>
      String(s || '').replace(/[，。！？、,.!?；;：:“”""''（）()《》【】\[\]\s]/g, '').toLowerCase()

    const computeTextOverlapRatio = (candidate: string, reference: string): number => {
      const a = stripCjkPunct(candidate)
      const b = stripCjkPunct(reference)
      if (!a || !b) return 0
      const refSet = new Set(b.split(''))
      let hits = 0
      for (const ch of a) {
        if (refSet.has(ch)) hits += 1
      }
      return hits / Math.max(1, a.length)
    }

    const hasTitleOverlap = (candidate: string, rawTitle: string): boolean => {
      const a = stripCjkPunct(candidate)
      const b = stripCjkPunct(rawTitle)
      if (!a || !b) return false
      if (b.length <= 2) return a.includes(b)
      const refSet = new Set(b.split(''))
      let hits = 0
      for (const ch of new Set(a.split(''))) {
        if (refSet.has(ch)) hits += 1
      }
      return hits >= 2
    }

    const distillShortHeadlineFallback = (rawTitle: string, maxChars: number): string => {
      const limit = Math.max(2, Math.min(8, maxChars || 4))
      const segments = String(rawTitle || '')
        .replace(/[“”""''（）()《》【】\[\]]/g, '')
        .split(/[，。！？、,.!?；;：:\s]+/)
        .map(s => s.trim())
        .filter(Boolean)
      const trimParticles = (s: string) => s
        .replace(/^(?:关于|为什么|如何|怎么|怎样|其实|真的|大家|千万|一定|所有)/, '')
        .replace(/[的了呢吗啊吧着过就也都还]+$/, '')
        .trim()
      for (const seg of segments) {
        const cleaned = trimParticles(seg)
        if (cleaned.length >= 2 && cleaned.length <= limit) return cleaned
      }
      const first = trimParticles(segments[0] || String(rawTitle || '').trim())
      if (first.length <= limit && first.length >= 2) return first
      const sliced = first.slice(0, limit).replace(/[的了呢吗啊吧着过]+$/, '')
      return sliced.length >= 2 ? sliced : (first.slice(0, limit) || String(rawTitle || '').slice(0, limit))
    }

    const extractSemanticKeywordFallback = (txt: string): string => {
      const s = String(txt || '').trim()
      if (!s) return ''
      const numMatch = s.match(/[0-9]+(?:\.[0-9]+)?[块元万千百折倍%天月年次家个]|[二十三四五六七八九百千万][一二三四五六七八九十百千万]*[块元折倍成%]|满[一二三四五六七八九十0-9]+减[一二三四五六七八九十0-9]+/)
      if (numMatch && numMatch[0].length >= 2 && numMatch[0].length <= 6) return numMatch[0]
      const clean = s.replace(/[，。！？、,.!?；;：:“”""''（）()《》【】\[\]\s]+/g, '')
      if (clean.length < 5) return ''
      // 避开句首虚词/衔接词，取核心语义短语（2~4字）
      const stripped = clean.replace(/^(?:其实|但是|所以|因为|如果|只要|但是呢|而且|并且|然后|就是|就是说|大家|我们|你们|他们|很多|不少|一定|千万|不要|别再|真的|做生意的|说白了|要知道)/, '')
      const target = stripped.length >= 4 ? stripped : clean
      const start = target.length >= 8 ? Math.floor(target.length * 0.25) : 0
      const cand = target.slice(start, start + 4).replace(/^[的了呢吗啊吧着过在是和与跟把被让]+|[的了呢吗啊吧着过在是和与跟把被让]+$/g, '')
      if (cand.length >= 2 && s.includes(cand)) return cand
      const fallback2 = target.slice(0, 3).replace(/[的了呢吗啊吧着过]+$/, '')
      return fallback2.length >= 2 && s.includes(fallback2) ? fallback2 : ''
    }

    const enrichSingleShotTitleAndKeywords = async (opts: {
      templateSpec: ReturnType<typeof resolveEditTemplateOrDefault>
      rawTitle: string
      subtitles: any[]
      needHeadline: boolean
      needKeywords: boolean
    }): Promise<{ shortTitle?: string; subtitles: any[] }> => {
      const { templateSpec, rawTitle, subtitles, needHeadline, needKeywords } = opts
      const maxTop = Math.max(2, Math.min(8, Number(templateSpec.typography.titleStyle.topMaxChars || 4)))
      let shortTitle = needHeadline ? distillShortHeadlineFallback(rawTitle, maxTop) : undefined
      let nextSubs = subtitles

      const applyFallbackKeywords = (items: any[]) => items.map((it: any) => {
        const existing = String(it?.keyword || '').trim()
        const txt = String(it?.text || '')
        if (existing && existing.length >= 2 && txt.includes(existing)) return it
        const kw = extractSemanticKeywordFallback(txt)
        return kw ? { ...it, keyword: kw } : it
      })

      if (!defaultModelInfo(deps.ctx)) {
        return {
          shortTitle,
          subtitles: needKeywords ? applyFallbackKeywords(nextSubs) : nextSubs,
        }
      }

      try {
        const compactLines = subtitles.map((it: any, idx: number) => `${idx}: ${String(it?.text || '').trim()}`).join('\n')
        const llmRes = await callModel(deps.ctx, {
          system: [
            '你是顶级中文短视频口播字幕与标题包装导演（适配「字在人后」大字背景与烫金重点字幕）。',
            '请只输出严格 JSON（不要 markdown 代码块或任何解释）：',
            '{',
            `  "short_title": "提炼后的${Math.min(3, maxTop)}~${maxTop}字完整短标题（严禁截断成半句或带“的/了”结尾）",`,
            '  "keywords": [{ "i": 0, "keyword": "原文中连续出现的2-4字核心词或空串" }]',
            '}',
            '硬性规则：',
            `1. short_title 必须严格控制在 2~${maxTop} 个汉字以内，是语义完整的强冲击短词/动宾短语（如“做生意”“别乱买”“先算账”“避大坑”），绝不能生硬截断原句留下半截词。`,
            '2. keywords 覆盖全部序号 i=0..N-1；每个 keyword 必须是该句原文中**原样连续出现**的 2~4 字核心词（优先品牌/人群/行业词、痛点词、核心动词、数字金额或结论词），普通纯过渡短句（<=4字）留空 ""，目标让 70%~85% 的有效口播句都有精准烫金重点词。',
          ].join('\n'),
          user: `原视频标题：${rawTitle}\n字幕列表：\n${compactLines}`,
          maxTokens: 2000,
          taskKey: 'copy',
        })
        const parsed = llmRes?.text ? (extractJson(llmRes.text) as any) : null
        if (needHeadline && typeof parsed?.short_title === 'string') {
          const cand = parsed.short_title.replace(/[，。！？、,.!?；;：:“”""''（）()《》【】\s]+/g, '').trim()
          if (cand.length >= 2 && cand.length <= maxTop && !/[的了呢吗啊吧着过]$/.test(cand)) {
            shortTitle = cand
          }
        }
        if (needKeywords && Array.isArray(parsed?.keywords) && parsed.keywords.length > 0) {
          const byIdx = new Map<number, string>()
          for (const row of parsed.keywords) {
            const idx = Number(row?.i)
            const kw = String(row?.keyword || '').trim()
            if (Number.isInteger(idx) && idx >= 0 && idx < subtitles.length && kw.length >= 2 && kw.length <= 6) {
              byIdx.set(idx, kw)
            }
          }
          nextSubs = subtitles.map((it: any, idx: number) => {
            const txt = String(it?.text || '')
            const existing = String(it?.keyword || '').trim()
            const aiKw = byIdx.get(idx) || ''
            const chosen = (aiKw && txt.includes(aiKw))
              ? aiKw
              : ((existing && existing.length >= 2 && txt.includes(existing)) ? existing : extractSemanticKeywordFallback(txt))
            return chosen ? { ...it, keyword: chosen } : it
          })
        } else if (needKeywords) {
          nextSubs = applyFallbackKeywords(subtitles)
        }
      } catch {
        if (needKeywords) nextSubs = applyFallbackKeywords(subtitles)
      }
      return { shortTitle, subtitles: nextSubs }
    }

    const buildPostEditPlan = async (run: QuickBuildRun, templateId: string, body?: any) => {
      const sourceVer = run.versions.find(v => v.route !== 'post_edit') || run.versions[0]
      if (!sourceVer || !sourceVer.filePath || !existsSync(sourceVer.filePath)) {
        throw new Error('未找到数字人底片，请先完成第 6 步生成')
      }
      const probed = await probeMediaInfo(sourceVer.filePath).catch(() => ({ durationSec: sourceVer.durationSec || 30, sizeBytes: sourceVer.sizeBytes || 0 }))
      const totalDur = Math.max(2, Number(probed.durationSec || sourceVer.durationSec || 30))

      const rawTitle = String(run.customCopy?.title || run.topicResult?.title || run.topicInput || '口播成片').trim()
      const rawScript = String(
        run.customCopy?.body?.trim()
        || (run.scriptResult?.segments?.length ? run.scriptResult.segments.map(s => s.text).join('\n') : '')
        || run.copyResult?.douyin?.body?.trim()
        || rawTitle,
      ).trim()

      const templateSpec = resolveEditTemplateOrDefault(templateId)
      const titleStyle = templateSpec.typography.titleStyle
      const cleanTitle = rawTitle.replace(/[，。！？、,.!?；;：:“”""''（）()《》]/g, ' ').replace(/\s+/g, ' ').trim()
      const parts = cleanTitle.split(' ').filter(Boolean)
      let defaultTop = ''
      let defaultBottom = ''
      if (titleStyle.mode === 'single_top' || templateSpec.render.engineTheme === 'collage_vlog') {
        const maxTop = Math.max(2, titleStyle.topMaxChars || 18)
        defaultTop = maxTop <= 6
          ? distillShortHeadlineFallback(rawTitle, maxTop)
          : rawTitle.slice(0, maxTop)
        defaultBottom = ''
      } else if (parts.length >= 2) {
        defaultTop = parts[0].slice(0, Math.max(2, titleStyle.topMaxChars || 8))
        defaultBottom = parts.slice(1).join('').slice(0, Math.max(4, titleStyle.bottomMaxChars || 9))
      } else {
        const compact = cleanTitle.replace(/\s+/g, '')
        const mid = Math.max(4, Math.min(7, Math.ceil(compact.length / 2)))
        defaultTop = compact.slice(0, mid)
        defaultBottom = compact.slice(mid, mid + Math.max(4, titleStyle.bottomMaxChars || 8))
      }
      const maxTopLimit = Math.max(2, titleStyle.topMaxChars || 18)
      const savedTopValid = Boolean(
        run.postEdit?.topTitle
        && hasTitleOverlap(run.postEdit.topTitle, rawTitle)
        && (titleStyle.mode !== 'single_top' || maxTopLimit > 6 || run.postEdit.topTitle.trim().length <= maxTopLimit),
      )
      let topTitle = String(body?.topTitle ?? (savedTopValid ? run.postEdit?.topTitle : undefined) ?? defaultTop).trim()
      const bottomTitle = String(body?.bottomTitle ?? (savedTopValid ? run.postEdit?.bottomTitle : undefined) ?? defaultBottom).trim()

      // 插件 1：Whisper ASR 字幕与口型对齐插件（磁盘指纹缓存，换模板 0 耗时复用）
      const asrRes = await runAsrSubtitlePlugin({
        videoPath: sourceVer.filePath,
        totalDur,
        rawScript,
        fallbackTitle: rawTitle,
        vcFetch: deps.vcFetch,
      })

      let subtitleItems = asrRes.subtitles
      const needsSemanticEnrich = (
        templateSpec.render.engineTheme === 'serif_behind'
        || titleStyle.layer === 'behind_person'
        || Boolean(templateSpec.typography.subtitleStyle.highlightGradient)
        || (titleStyle.mode === 'single_top' && maxTopLimit <= 6)
      )
      if (needsSemanticEnrich && subtitleItems.length > 0) {
        const enriched = await enrichSingleShotTitleAndKeywords({
          templateSpec,
          rawTitle,
          subtitles: subtitleItems,
          needHeadline: !body?.topTitle && !savedTopValid && titleStyle.mode === 'single_top' && maxTopLimit <= 6,
          needKeywords: true,
        })
        if (enriched.shortTitle) topTitle = enriched.shortTitle
        subtitleItems = enriched.subtitles
      }

      return {
        runId: run.id,
        templateId,
        topTitle,
        bottomTitle,
        durationSec: Number(totalDur.toFixed(2)),
        asrMatched: asrRes.asrMatched,
        asrFromCache: asrRes.fromCache,
        sourceVersion: sourceVer.version,
        sourceVideoPath: sourceVer.filePath,
        subtitleItems,
      }
    }

    return [
    register('/digital-human-studio/quick-build/edit/plan', async (req, res) => {
      res.setHeader?.('cache-control', 'no-store')
      if (String(req.method || 'GET').toUpperCase() !== 'POST') {
        sendJson(res, 405, { success: false, error: 'method not allowed' })
        return
      }
      if (!sameOrigin(req)) {
        sendJson(res, 403, { success: false, error: 'origin not allowed' })
        return
      }
      try {
        const body = await readJson(req)
        const runId = String(body?.runId || '').trim()
        const templateId = String(body?.templateId || 'trendy_red').trim() || 'trendy_red'
        const run = getRunById(runId)
        if (!run) {
          sendJson(res, 404, { success: false, error: '任务不存在' })
          return
        }
        const plan = await buildPostEditPlan(run, templateId, body)
        sendJson(res, 200, { success: true, plan })
      } catch (e: any) {
        sendJson(res, 400, { success: false, error: e?.message || '生成剪辑时间线失败' })
      }
    }),

    register('/digital-human-studio/quick-build/edit/render', async (req, res) => {
      res.setHeader?.('cache-control', 'no-store')
      if (String(req.method || 'GET').toUpperCase() !== 'POST') {
        sendJson(res, 405, { success: false, error: 'method not allowed' })
        return
      }
      if (!sameOrigin(req)) {
        sendJson(res, 403, { success: false, error: 'origin not allowed' })
        return
      }
      try {
        if (!deps.vcFetch) {
          sendJson(res, 500, { success: false, error: '本机剪辑引擎通道未初始化' })
          return
        }
        const body = await readJson(req)
        const runId = String(body?.runId || '').trim()
        const templateId = String(body?.templateId || 'trendy_red').trim() || 'trendy_red'
        const run = getRunById(runId)
        if (!run) {
          sendJson(res, 404, { success: false, error: '任务不存在' })
          return
        }
        const sourceVer = run.versions.find(v => v.route !== 'post_edit') || run.versions[0]
        if (!sourceVer || !sourceVer.filePath || !existsSync(sourceVer.filePath)) {
          sendJson(res, 400, { success: false, error: '未找到数字人底片，请先完成第 6 步生成' })
          return
        }

        const templateSpec = resolveEditTemplateOrDefault(templateId)
        const resolvedTemplateId = templateSpec.id
        const engineTheme = templateSpec.render.engineTheme
        const templateLabel = templateSpec.name
        recordEditTemplateUse(resolvedTemplateId)
        const outDir = join(homedir(), '.dsh', 'digital-human-assets', 'quick-build', 'videos')
        mkdirSync(outDir, { recursive: true })
        const outPath = join(outDir, `${run.id}-edit-${resolvedTemplateId}-${Date.now()}.mp4`)

        const rawTitle = String(run.customCopy?.title || run.topicResult?.title || run.topicInput || '口播成片').trim()
        const rawScript = String(
          run.customCopy?.body?.trim()
          || (run.scriptResult?.segments?.length ? run.scriptResult.segments.map(s => s.text).join('\n') : '')
          || run.copyResult?.douyin?.body?.trim()
          || rawTitle,
        ).trim()

        const planRunId = String(body?.planRunId || '').trim()
        let topTitle = String(body?.topTitle || '').trim()
        let bottomTitle = String(body?.bottomTitle || '').trim()
        let subtitleItems = Array.isArray(body?.subtitleItems) ? body.subtitleItems : []

        const runMismatch = Boolean(planRunId && planRunId !== run.id)
        const subsConcat = subtitleItems.map((s: any) => String(s?.text || '')).join('')
        const subsMismatch = subtitleItems.length === 0 || (rawScript.length >= 10 && computeTextOverlapRatio(subsConcat, rawScript) < 0.2)
        const titleMismatch = Boolean(topTitle && rawTitle.length >= 4 && !hasTitleOverlap(topTitle, rawTitle) && (runMismatch || subsMismatch))

        if (runMismatch || subsMismatch) {
          const freshPlan = await buildPostEditPlan(run, templateId, {})
          subtitleItems = freshPlan.subtitleItems
          if (runMismatch || titleMismatch || !topTitle) {
            topTitle = freshPlan.topTitle
            bottomTitle = freshPlan.bottomTitle
          }
        } else if (!topTitle) {
          topTitle = engineTheme === 'collage_vlog' ? rawTitle.slice(0, 18) : rawTitle.slice(0, 8)
        }

        const bgmEnabled = body?.bgmEnabled !== undefined ? Boolean(body.bgmEnabled) : (body?.bgm !== undefined ? body.bgm !== false : templateSpec.audio.bgmDefault)
        const removeSilence = body?.removeSilence !== undefined ? body.removeSilence === true : templateSpec.audio.removeSilenceDefault
        const exportJianyingDraft = body?.exportJianyingDraft !== undefined ? body.exportJianyingDraft !== false : templateSpec.render.exportJianyingDraftDefault
        const draftFolder = deps.getDraftFolder?.() || ''

        // 插件 5 + 插件 3：先对当前公司空间 pending 图片做视觉自动打标，再严格按 spaceId 收集语义素材池
        const manifest = getEditTemplateManifest(resolvedTemplateId)
        if (manifest.supportedLayouts.length > 1 && run.spaceId) {
          await ensureCompanyAssetsTagged(String(run.spaceId).trim(), { maxPerRun: 4 })
        }
        const assetPool = manifest.supportedLayouts.length > 1
          ? collectScopedAssetPool(String(run.spaceId || "").trim())
          : undefined

        // 插件 4：大模型 AI 剪辑导演插件（生成标准化 StoryboardIR，无大模型配置时自动降级规则兜底）
        const probedDur = await probeMediaInfo(sourceVer.filePath)
          .then(m => Number(m.durationSec || 0))
          .catch(() => 0)
        const maxSubEnd = subtitleItems.reduce((mx: number, it: any) => Math.max(mx, Number(it?.end || 0)), 0)
        const totalDurForDirector = Math.max(2, probedDur || Number(sourceVer.durationSec || 0) || maxSubEnd || 30)
        const rawStoryboard = (assetPool && manifest.supportedLayouts.length > 1)
          ? await planStoryboardWithAiDirector(deps.ctx, {
              runId: run.id,
              templateId,
              videoPath: sourceVer.filePath,
              durationSec: totalDurForDirector,
              topTitle,
              bottomTitle,
              rawScript,
              subtitles: subtitleItems,
              assetPool,
            })
          : undefined

        // 插件 11：在线素材检索与实景补位（Pexels → Pixabay → Openverse，按查询词本地缓存）
        const onlineMaxDownloads = Math.min(8, Math.max(4, Math.round(totalDurForDirector / 20)))
        const hydratedOnline = rawStoryboard
          ? await hydrateStoryboardOnlineMedia(rawStoryboard, { maxDownloads: onlineMaxDownloads })
          : undefined
        const storyboard = hydratedOnline?.storyboard || rawStoryboard

        // 若是「网感口播 · 高级红双语」或「高级感花字 · 节奏口播」模板，做轻量大模型语义规划：重点词高亮、错落分层、金句 1.2x 缩放与音效点位
        let trendyZoom: { trigger_sub_index: number; scale: number } | undefined
        let trendyTonePresets: Array<{ tone_type: 'emphasis' | 'result'; trigger_sub_index: number }> = subtitleItems.length > 0
          ? [{ tone_type: 'emphasis', trigger_sub_index: 0 }]
          : []
        const isBilingualRedTpl = engineTheme === 'trendy_bilingual_red'
        const isKineticProTpl = resolvedTemplateId === 'kinetic_subtitle_pro'
          || (templateSpec.tags || []).some(t => t.includes('高级花字') || t.includes('重点放大'))
        if ((isBilingualRedTpl || isKineticProTpl) && subtitleItems.length > 0) {
          const extractFallbackKeyword = (txt: string): string => {
            const numMatch = txt.match(/[0-9]+(?:\.[0-9]+)?[%万千百块元倍折次天月年]?/)
            if (numMatch && numMatch[0].length >= 2 && numMatch[0].length <= 5) return numMatch[0]
            const clean = txt.replace(/[\s，。！？、,.!?；;：:“”""''（）()《》\-—…·]+/g, '')
            if (clean.length >= 6) return clean.slice(Math.max(0, Math.floor(clean.length / 2) - 1), Math.floor(clean.length / 2) + 2)
            return ''
          }
          const fallbackLayered = (items: any[]) => {
            const total = items.length
            const ratio = isKineticProTpl ? 0.42 : 0.3
            const targetLayered = Math.max(1, Math.round(total * ratio))
            let layeredCount = 0
            const out = items.map((it: any, idx: number) => {
              const txt = String(it?.text || '').trim()
              const cleanLen = txt.replace(/[\s，。！？、,.!?；;：:“”""''（）()《》\-—…·]+/g, '').length
              const stepMod = isKineticProTpl ? 2 : 3
              const shouldLayer = Boolean(it?.layered) || (cleanLen >= 7 && layeredCount < targetLayered && idx % stepMod === 1)
              if (shouldLayer) layeredCount++
              const kw = String(it?.keyword || '').trim() || (isKineticProTpl ? extractFallbackKeyword(txt) : '')
              return { ...it, keyword: kw, layered: shouldLayer }
            })
            const zoomIdx = total >= 5 ? Math.floor(total / 2) : -1
            if (isKineticProTpl && total >= 4) {
              trendyTonePresets = [
                { tone_type: 'emphasis', trigger_sub_index: 0 },
                { tone_type: 'emphasis', trigger_sub_index: Math.floor(total / 3) },
                { tone_type: 'result', trigger_sub_index: Math.min(total - 1, Math.floor((total * 2) / 3)) },
              ]
            }
            return { items: out, zoomIdx }
          }
          try {
            const compactLines = subtitleItems.map((it: any, idx: number) => `${idx}: ${String(it?.text || '').trim()}`).join('\n')
            const sysPrompt = isBilingualRedTpl
              ? [
                  '你是短视频「网感口播 · 高级红双语」剪辑策划师。',
                  '请根据给定的带序号中文字幕，只输出严格 JSON（不要任何解释或 markdown 包裹）：',
                  '{',
                  '  "items": [{ "i": 0, "en": "concise natural English (4-10 words)", "keyword": "原文中2-4字核心词或空串", "layered": false }],',
                  '  "zoom_index": -1,',
                  '  "tone_presets": [{ "tone_type": "emphasis", "trigger_sub_index": 0 }]',
                  '}',
                  '规则：',
                  '1. items 覆盖全部序号 i=0..N-1；en 必须是地道简短的口语英文翻译（4~10词）。',
                  '2. keyword 必须是该句 text 中原样连续出现的 2~4 字核心词（数字/痛点/反转/结论），普通衔接句留空 ""。',
                  '3. layered（上下错落分层）只给 25%~35% 的重点长句（去标点>=8字）标 true，其余标 false，制造节奏对比。',
                  '4. zoom_index 全片最多选 1 句最强金句做 1.2x 镜头推进（尽量避开第 0 句和最后 1 句），不合适则填 -1。',
                  '5. tone_presets 最多 2 条，tone_type 只能是 "emphasis" 或 "result"。',
                ].join('\n')
              : [
                  '你是短视频「高级感花字 · 节奏口播」剪辑策划师。',
                  '请根据给定的带序号中文字幕，只输出严格 JSON（不要任何解释或 markdown 包裹）：',
                  '{',
                  '  "items": [{ "i": 0, "keyword": "原文中2-4字核心词", "layered": true }],',
                  '  "zoom_index": -1,',
                  '  "tone_presets": [{ "tone_type": "emphasis", "trigger_sub_index": 0 }]',
                  '}',
                  '规则：',
                  '1. items 覆盖全部序号 i=0..N-1（不要翻译英文，不需要 en 字段）。',
                  '2. keyword 尽量为 70% 以上的句子挑出原文中连续出现的 2~4 字情绪词/数字词/反转词，用来做红白高对比放大叠压。',
                  '3. layered（上下错落大字强调）给 35%~45% 的金句/长句（去标点>=7字）标 true，制造鲜明的节奏反差。',
                  '4. zoom_index 选 1 句最强反转/高潮句做 1.2x 镜头推进（避开第 0 句和最后 1 句）。',
                  '5. tone_presets 选 2~4 条关键转折/结论句配音效，tone_type 只能是 "emphasis" 或 "result"。',
                ].join('\n')
            const llmRes = await callModel(deps.ctx, {
              system: sysPrompt,
              user: `视频标题：${rawTitle}\n字幕列表：\n${compactLines}`,
              maxTokens: 3200,
            })
            const parsed = llmRes?.text ? (extractJson(llmRes.text) as any) : null
            const plannedArr = Array.isArray(parsed?.items) ? parsed.items : []
            if (plannedArr.length > 0) {
              const byIdx = new Map<number, any>()
              for (const row of plannedArr) {
                const idx = Number(row?.i)
                if (Number.isInteger(idx) && idx >= 0 && idx < subtitleItems.length) {
                  byIdx.set(idx, row)
                }
              }
              subtitleItems = subtitleItems.map((it: any, idx: number) => {
                const p = byIdx.get(idx)
                if (!p) return it
                const txt = String(it?.text || '')
                const kw = String(p.keyword || '').trim()
                const validKw = kw && txt.includes(kw) ? kw : (isKineticProTpl ? extractFallbackKeyword(txt) : '')
                const en = isBilingualRedTpl ? String(p.en || '').trim() : ''
                return {
                  ...it,
                  ...(en ? { en } : {}),
                  keyword: validKw,
                  layered: Boolean(p.layered),
                }
              })
              const zi = Number(parsed?.zoom_index)
              if (Number.isInteger(zi) && zi >= 0 && zi < subtitleItems.length) {
                trendyZoom = { trigger_sub_index: zi, scale: 1.2 }
              }
              if (Array.isArray(parsed?.tone_presets) && parsed.tone_presets.length > 0) {
                const maxTones = isKineticProTpl ? 4 : 2
                const validTones = parsed.tone_presets
                  .filter((tp: any) => (tp?.tone_type === 'emphasis' || tp?.tone_type === 'result') && Number.isInteger(Number(tp?.trigger_sub_index)))
                  .slice(0, maxTones)
                  .map((tp: any) => ({
                    tone_type: tp.tone_type as 'emphasis' | 'result',
                    trigger_sub_index: Math.max(0, Math.min(subtitleItems.length - 1, Number(tp.trigger_sub_index))),
                  }))
                if (validTones.length > 0) trendyTonePresets = validTones
              }
            } else {
              const fb = fallbackLayered(subtitleItems)
              subtitleItems = fb.items
              if (fb.zoomIdx >= 0) trendyZoom = { trigger_sub_index: fb.zoomIdx, scale: 1.2 }
            }
          } catch {
            const fb = fallbackLayered(subtitleItems)
            subtitleItems = fb.items
            if (fb.zoomIdx >= 0) trendyZoom = { trigger_sub_index: fb.zoomIdx, scale: 1.2 }
          }
        }

        // 人后大字 / 烫金渐变等单镜模板兜底：若字幕关键词覆盖率不足 30%（例如旧缓存或直调渲染），补一次语义关键词与短标题提炼
        const isSemanticHighlightTpl = !isBilingualRedTpl && !isKineticProTpl && (
          engineTheme === 'serif_behind'
          || templateSpec.typography.titleStyle.layer === 'behind_person'
          || Boolean(templateSpec.typography.subtitleStyle.highlightGradient)
        )
        if (isSemanticHighlightTpl && subtitleItems.length > 0) {
          const populatedCount = subtitleItems.filter((it: any) => String(it?.keyword || '').trim().length >= 2).length
          const kwRatio = populatedCount / subtitleItems.length
          const maxTop = Math.max(2, templateSpec.typography.titleStyle.topMaxChars || 4)
          const needHeadlineFix = !body?.topTitle && templateSpec.typography.titleStyle.mode === 'single_top' && maxTop <= 6 && (topTitle.length > maxTop || /[的了呢吗啊吧着过]$/.test(topTitle))
          if (kwRatio < 0.3 || needHeadlineFix) {
            const enriched = await enrichSingleShotTitleAndKeywords({
              templateSpec,
              rawTitle,
              subtitles: subtitleItems,
              needHeadline: needHeadlineFix,
              needKeywords: kwRatio < 0.3,
            })
            if (needHeadlineFix && enriched.shortTitle) topTitle = enriched.shortTitle
            if (kwRatio < 0.3) subtitleItems = enriched.subtitles
          }
        }

        const payload: Record<string, any> = {
          video_path: sourceVer.filePath,
          theme: engineTheme,
          template_id: resolvedTemplateId,
          template_spec: templateSpec,
          orientation: "auto",
          name: `${run.topicResult?.title || run.topicInput || "数字人成片"}-${templateLabel}`.slice(0, 36),
          top_title: topTitle,
          bottom_title: bottomTitle,
          title: {
            top_title: topTitle,
            bottom_title: bottomTitle,
            duration: Number(templateSpec.typography.titleStyle.durationSec || 5.0),
          },
          ...(subtitleItems.length > 0 ? { subtitle_items: subtitleItems } : {}),
          ...(trendyZoom ? { zoom: trendyZoom } : {}),
          ...(assetPool ? { asset_pool: assetPool } : {}),
          ...(storyboard ? { storyboard } : {}),
          tone_presets: trendyTonePresets,
          bgm: bgmEnabled ? 'auto' : 'off',
          bgm_volume: Number(templateSpec.audio.bgmVolume ?? 0.12),
          voice_fx: templateSpec.audio.voiceFx || 'clean',
          remove_silence: removeSilence,
          export_jianying_draft: exportJianyingDraft,
          ...(draftFolder ? { draft_folder: draftFolder } : {}),
          out: outPath,
          preset: templateSpec.render.preset || 'final',
        }

        const r = await deps.vcFetch('/xcy/trendy_koubo', payload, 'POST')
        if (!r.ok || !r.data?.task_id) {
          const errMsg = String(r.data?.error || r.error || '提交剪辑渲染失败（请确认本机 9001 剪辑引擎已启动）')
          run.postEdit = {
            ...(run.postEdit || { templateId, templateLabel, status: 'failed' }),
            templateId,
            templateLabel,
            status: 'failed',
            error: errMsg,
            updatedAt: Date.now(),
          }
          saveRun(run)
          sendJson(res, 502, { success: false, error: errMsg, run })
          return
        }

        const taskId = String(r.data.task_id)
        const jianyingDraftPath = String(
          r.data?.jianying_draft?.draft_dir
          || r.data?.jianying_draft?.path
          || r.data?.jianying_draft?.draft_path
          || '',
        ).trim()
        const projectPath = String(r.data?.project_path || '').trim()

        const pendingSnapshot = (storyboard && Array.isArray(storyboard.shots) && storyboard.shots.length > 0)
          ? {
              version: 'pending',
              runId: run.id,
              spaceId: run.spaceId,
              templateId,
              templateLabel,
              sourceVideoPath: sourceVer.filePath,
              outputVideoPath: outPath,
              durationSec: totalDurForDirector,
              topTitle,
              bottomTitle,
              bgmEnabled,
              bgmMode: (bgmEnabled ? 'auto' : 'off') as 'auto' | 'custom' | 'off',
              bgmVolume: 0.14,
              removeSilence,
              exportJianyingDraft,
              storyboard,
              updatedAt: Date.now(),
            }
          : buildFallbackEditableSnapshot({
              runId: run.id,
              spaceId: run.spaceId,
              version: 'pending',
              templateId,
              templateLabel,
              sourceVideoPath: sourceVer.filePath,
              outputVideoPath: outPath,
              durationSec: totalDurForDirector,
              topTitle,
              bottomTitle,
              subtitles: subtitleItems,
              bgmEnabled,
              removeSilence,
              exportJianyingDraft,
              assetPool,
            })
        savePendingPostEditSnapshot(run.id, taskId, pendingSnapshot)

        const activePlugins = engineTheme === 'collage_vlog'
          ? ['Whisper字幕对齐', '视觉抠像', 'AI剪辑导演', '素材池隔离', '素材视觉打标', '在线素材检索', '气口精剪', '人脸安全区', '动效原语', '音频闪避混音', '自动质检']
          : (engineTheme === 'trendy_bilingual_red'
              ? ['Whisper字幕对齐', '双行高级红标题', 'AI中英双语字幕', '错落分层排版', '关键词弹动高亮', '金句1.2x缩放', '音频混音', '自动质检']
              : ['Whisper字幕对齐', '基础花字模板', '音频混音', '自动质检'])

        run.postEdit = {
          templateId,
          templateLabel,
          taskId,
          status: 'rendering',
          progress: 6,
          stageText: `已提交「${templateLabel}」剪辑渲染…`,
          topTitle,
          bottomTitle,
          subtitleItems,
          bgmEnabled,
          removeSilence,
          exportJianyingDraft,
          outputVideoPath: outPath,
          jianyingDraftPath: jianyingDraftPath || undefined,
          projectPath: projectPath || undefined,
          pluginSummary: {
            activePlugins,
            directorMode: storyboard?.directorMode || 'fallback',
            onlineMediaCount: hydratedOnline?.hydratedCount || 0,
            onlineMediaProviders: hydratedOnline?.providers || [],
          },
          error: undefined,
          updatedAt: Date.now(),
        }
        saveRun(run)

        sendJson(res, 200, {
          success: true,
          taskId,
          jianyingDraftPath,
          projectPath,
          run,
        })
      } catch (e: any) {
        sendJson(res, 400, { success: false, error: e?.message || '提交剪辑渲染失败' })
      }
    }),
    ]
    })(),

    register('/digital-human-studio/quick-build/edit/status', async (req, res) => {
      res.setHeader?.('cache-control', 'no-store')
      try {
        if (!deps.vcFetch) {
          sendJson(res, 500, { success: false, error: '本机剪辑引擎通道未初始化' })
          return
        }
        const url = new URL(String(req.url || '/'), `http://${req.headers.host || '127.0.0.1'}`)
        const runId = String(url.searchParams.get('runId') || '').trim()
        const taskId = String(url.searchParams.get('taskId') || '').trim()
        const run = getRunById(runId)
        if (!run) {
          sendJson(res, 404, { success: false, error: '任务不存在' })
          return
        }
        const activeTaskId = taskId || run.postEdit?.taskId || ''
        if (!activeTaskId) {
          sendJson(res, 200, { success: true, status: run.postEdit?.status || 'idle', progress: run.postEdit?.progress || 0, run })
          return
        }

        const r = await deps.vcFetch(`/xcy/render/${encodeURIComponent(activeTaskId)}`, undefined, 'GET')
        if (!r.ok || !r.data) {
          const errStr = String(r.error || '')
          const isMissingTask = Number((r as any).status) === 404 || /not\s*found|不存在|找不到/i.test(errStr)
          if (isMissingTask && run.postEdit && (run.postEdit.status === 'rendering' || run.postEdit.status === 'planning')) {
            const msg = '应用重启导致本地剪辑渲染中断，请重新点击生成'
            run.postEdit = {
              ...run.postEdit,
              status: 'failed',
              progress: 0,
              stageText: msg,
              error: msg,
              updatedAt: Date.now(),
            }
            saveRun(run)
            sendJson(res, 200, {
              success: true,
              status: 'failed',
              progress: 0,
              stageText: msg,
              error: msg,
              run,
            })
            return
          }
          sendJson(res, 502, { success: false, error: r.error || '查询剪辑进度失败' })
          return
        }
        const st = String(r.data.status || '').toLowerCase()
        const progress = Math.max(0, Math.min(100, Math.round(Number(r.data.progress ?? run.postEdit?.progress ?? 10))))
        const stageText = String(r.data.stage || r.data.message || '正在渲染字幕、花字与音效…').trim()
        const outPath = String(r.data.out || run.postEdit?.outputVideoPath || '').trim()
        const draftPath = String(
          r.data?.jianying_draft?.draft_dir
          || r.data?.jianying_draft?.path
          || r.data?.jianying_draft?.draft_path
          || run.postEdit?.jianyingDraftPath
          || '',
        ).trim()

        if (st === 'done' && outPath && existsSync(outPath)) {
          let ver = run.versions.find(v => v.filePath === outPath)
          if (!ver) {
            const probed = await probeMediaInfo(outPath).catch(() => ({ durationSec: 0 }))
            const fileSize = statSync(outPath).size
            const nextVerNum = run.versions.length + 1
            const verKey = `v${nextVerNum}`
            const tplLabel = run.postEdit?.templateLabel || '剪辑包装'
            const createdVer: QuickBuildVersion = {
              version: verKey,
              label: `${verKey} · ${tplLabel}`,
              route: 'post_edit',
              routeLabel: tplLabel,
              filePath: outPath,
              durationSec: Math.round(probed.durationSec || run.versions[0]?.durationSec || 0),
              sizeBytes: fileSize,
              createdAt: Date.now(),
              note: draftPath ? `含剪映草稿：${basename(draftPath)}` : tplLabel,
            }
            run.versions.push(createdVer)
            ver = createdVer
          }
          const finalVer = ver
          const prevSummary = run.postEdit?.pluginSummary
          const pluginSummary = {
            activePlugins: prevSummary?.activePlugins || (
              run.postEdit?.templateId === 'collage_vlog'
                ? ['Whisper字幕对齐', '视觉抠像', 'AI剪辑导演', '素材池隔离', '素材视觉打标', '在线素材检索', '气口精剪', '人脸安全区', '动效原语', '音频闪避混音', '自动质检']
                : ['Whisper字幕对齐', '基础花字模板', '音频混音', '自动质检']
            ),
            directorMode: String(r.data?.director_mode || prevSummary?.directorMode || 'fallback'),
            silenceSavedSec: Number(r.data?.silence_trim?.saved_sec || 0),
            faceZoneDetected: Boolean(r.data?.face_zone?.detected),
            audioMode: String(r.data?.audio_mix?.audio_mode || ''),
            onlineMediaCount: Number(prevSummary?.onlineMediaCount || 0),
            onlineMediaProviders: Array.isArray(prevSummary?.onlineMediaProviders) ? prevSummary.onlineMediaProviders : [],
            qcStatus: String(r.data?.qc?.status || ''),
            qcSummary: String(r.data?.qc?.summary || ''),
          }
          run.activeVersion = finalVer.version
          run.postEdit = {
            ...(run.postEdit || { templateId: 'trendy_red', templateLabel: '剪辑包装', status: 'done' }),
            status: 'done',
            progress: 100,
            stageText: '剪辑成片已完成',
            outputVideoPath: outPath,
            outputVersion: finalVer.version,
            jianyingDraftPath: draftPath || run.postEdit?.jianyingDraftPath,
            pluginSummary,
            error: undefined,
            updatedAt: Date.now(),
          }
          finalizePendingPostEditSnapshot(run.id, activeTaskId, finalVer.version, outPath)
          saveRun(run)
          sendJson(res, 200, {
            success: true,
            status: 'done',
            progress: 100,
            stageText: '剪辑成片已完成',
            outputVideoPath: outPath,
            outputVersion: finalVer.version,
            jianyingDraftPath: run.postEdit.jianyingDraftPath || '',
            run,
          })
          return
        }

        if (st === 'error' || st === 'failed' || st === 'cancelled' || st === 'canceled') {
          const errMsg = String(r.data.error || r.data.message || '剪辑渲染失败')
          run.postEdit = {
            ...(run.postEdit || { templateId: 'trendy_red', templateLabel: '剪辑包装', status: 'failed' }),
            status: st.startsWith('cancel') ? 'idle' : 'failed',
            progress: 0,
            stageText: errMsg,
            error: st.startsWith('cancel') ? undefined : errMsg,
            updatedAt: Date.now(),
          }
          saveRun(run)
          sendJson(res, 200, {
            success: true,
            status: run.postEdit.status,
            progress: 0,
            stageText: errMsg,
            error: run.postEdit.error,
            run,
          })
          return
        }

        if (run.postEdit) {
          run.postEdit.status = 'rendering'
          run.postEdit.progress = progress
          run.postEdit.stageText = stageText
          if (draftPath) run.postEdit.jianyingDraftPath = draftPath
          run.postEdit.updatedAt = Date.now()
          saveRun(run)
        }
        sendJson(res, 200, {
          success: true,
          status: 'rendering',
          progress,
          stageText,
          jianyingDraftPath: draftPath,
          run,
        })
      } catch (e: any) {
        sendJson(res, 400, { success: false, error: e?.message || '查询剪辑状态失败' })
      }
    }),

    register('/digital-human-studio/quick-build/edit/project', async (req, res) => {
      res.setHeader?.('cache-control', 'no-store')
      try {
        const url = new URL(String(req.url || '/'), `http://${req.headers.host || '127.0.0.1'}`)
        const runId = String(url.searchParams.get('runId') || '').trim()
        const version = String(url.searchParams.get('version') || '').trim()
        const run = getRunById(runId)
        if (!run) {
          sendJson(res, 404, { success: false, error: '任务不存在' })
          return
        }
        const sourceVer = run.versions.find(v => v.route !== 'post_edit') || run.versions[0]
        const editedVer = version
          ? run.versions.find(v => v.version === version)
          : [...run.versions].reverse().find(v => v.route === 'post_edit')
        const assetPool = collectScopedAssetPool(String(run.spaceId || '').trim())
        const templateId = run.postEdit?.templateId || 'collage_vlog'
        const templateLabel = run.postEdit?.templateLabel || '裂纸拼贴 · 大V混剪'
        let project = loadPostEditProjectSnapshot(run.id, editedVer?.version || version || undefined)
        if (!project) {
          const probed = sourceVer?.filePath && existsSync(sourceVer.filePath)
            ? await probeMediaInfo(sourceVer.filePath).catch(() => ({ durationSec: 0 }))
            : { durationSec: 0 }
          const dur = Math.max(4, Number(editedVer?.durationSec || probed.durationSec || sourceVer?.durationSec || 30))
          const subs = (Array.isArray(run.postEdit?.subtitleItems) ? run.postEdit!.subtitleItems! : []).map(s => ({
            text: String(s.text || ''),
            start: Number(s.start ?? 0),
            end: Number(s.end ?? 0),
            ...(s.keyword ? { keyword: s.keyword } : {}),
            ...(typeof s.layered === 'boolean' ? { layered: s.layered } : {}),
          }))
          project = buildFallbackEditableSnapshot({
            runId: run.id,
            spaceId: run.spaceId,
            version: editedVer?.version || 'v2',
            templateId,
            templateLabel,
            sourceVideoPath: sourceVer?.filePath || '',
            outputVideoPath: editedVer?.filePath || run.postEdit?.outputVideoPath,
            durationSec: dur,
            topTitle: run.postEdit?.topTitle || run.customCopy?.title || run.topicResult?.title || '',
            bottomTitle: run.postEdit?.bottomTitle || '',
            subtitles: subs,
            bgmEnabled: run.postEdit?.bgmEnabled !== false,
            removeSilence: run.postEdit?.removeSilence === true,
            exportJianyingDraft: run.postEdit?.exportJianyingDraft !== false,
            assetPool,
          })
        }
        if (project && (!Array.isArray(project.storyboard?.shots) || project.storyboard.shots.length === 0)) {
          const repaired = buildFallbackEditableSnapshot({
            runId: project.runId || run.id,
            spaceId: project.spaceId || run.spaceId,
            version: project.version || editedVer?.version || 'v2',
            templateId: project.templateId || templateId,
            templateLabel: project.templateLabel || templateLabel,
            sourceVideoPath: project.sourceVideoPath || sourceVer?.filePath || '',
            outputVideoPath: project.outputVideoPath || editedVer?.filePath || run.postEdit?.outputVideoPath,
            durationSec: Math.max(4, Number(project.durationSec || editedVer?.durationSec || sourceVer?.durationSec || 30)),
            topTitle: project.topTitle || run.postEdit?.topTitle || run.customCopy?.title || run.topicResult?.title || '',
            bottomTitle: project.bottomTitle || run.postEdit?.bottomTitle || '',
            subtitles: Array.isArray(project.storyboard?.subtitles) ? project.storyboard.subtitles : [],
            bgmEnabled: project.bgmEnabled !== false,
            removeSilence: project.removeSilence === true,
            exportJianyingDraft: project.exportJianyingDraft !== false,
            assetPool,
          })
          project = {
            ...project,
            storyboard: {
              ...project.storyboard,
              shots: repaired.storyboard.shots,
            },
          }
        }
        const decorateAsset = (a: any) => ({ ...a, previewUrl: mediaUrlForLocalPath(a.path) })
        const bgms = listBgmOptions().map((b: any) => ({
          id: b.id,
          name: b.name,
          source: b.source,
          note: b.note || '',
          filePath: b.path || b.filePath || '',
        }))
        sendJson(res, 200, {
          success: true,
          project,
          layouts: listEditableLayouts(project.templateId || templateId),
          assetPool: {
            spaceId: assetPool.spaceId,
            company_images: assetPool.company_images.map(decorateAsset),
            company_logos: assetPool.company_logos.map(decorateAsset),
            stickers: assetPool.stickers.map(decorateAsset),
            broll: assetPool.broll.map(decorateAsset),
          },
          bgms,
        })
      } catch (e: any) {
        sendJson(res, 400, { success: false, error: e?.message || '读取成片编辑工程失败' })
      }
    }),

    register('/digital-human-studio/quick-build/edit/media', async (req, res) => {
      try {
        const url = new URL(String(req.url || '/'), `http://${req.headers.host || '127.0.0.1'}`)
        const rawPath = String(url.searchParams.get('path') || '').trim()
        if (!rawPath || !isAllowedEditMediaPath(rawPath)) {
          res.statusCode = 404
          res.end('not found')
          return
        }
        const mime = detectMediaMime(rawPath)
        const data = readFileSync(rawPath)
        res.setHeader?.('content-type', mime)
        res.setHeader?.('cache-control', 'public, max-age=3600')
        res.statusCode = 200
        res.end(data)
      } catch {
        res.statusCode = 404
        res.end('not found')
      }
    }),

    register('/digital-human-studio/quick-build/edit/upload-asset', async (req, res) => {
      res.setHeader?.('cache-control', 'no-store')
      if (String(req.method || 'GET').toUpperCase() !== 'POST') {
        sendJson(res, 405, { success: false, error: 'method not allowed' })
        return
      }
      if (!sameOrigin(req)) {
        sendJson(res, 403, { success: false, error: 'origin not allowed' })
        return
      }
      try {
        const runId = String(req.headers['x-run-id'] || 'edit').trim()
        const kind = String(req.headers['x-kind'] || 'image').trim() === 'video' ? 'video' : 'image'
        const rawHeaderName = String(req.headers['x-file-name'] || '').trim()
        let decodedName = ''
        try { decodedName = decodeURIComponent(rawHeaderName) } catch { decodedName = rawHeaderName }
        const maxBytes = kind === 'video' ? 120 * 1024 * 1024 : 20 * 1024 * 1024
        const buf: Buffer = await new Promise((resolveBuf, rejectBuf) => {
          const chunks: Buffer[] = []
          let total = 0
          req.on('data', (chunk: Buffer) => {
            total += chunk.length
            if (total > maxBytes) {
              rejectBuf(new Error(kind === 'video' ? '视频素材不能超过 120MB' : '图片素材不能超过 20MB'))
              req.destroy()
              return
            }
            chunks.push(chunk)
          })
          req.on('end', () => resolveBuf(Buffer.concat(chunks)))
          req.on('error', rejectBuf)
        })
        if (!buf.length) throw new Error('未读取到上传文件内容')
        const saved = saveUploadedEditAsset({ runId, fileName: decodedName || (kind === 'video' ? 'clip.mp4' : 'asset.png'), kind, data: buf })
        sendJson(res, 200, { success: true, asset: saved })
      } catch (e: any) {
        sendJson(res, 400, { success: false, error: e?.message || '上传素材失败' })
      }
    }),

    register('/digital-human-studio/quick-build/edit/re-render', async (req, res) => {
      res.setHeader?.('cache-control', 'no-store')
      if (String(req.method || 'GET').toUpperCase() !== 'POST') {
        sendJson(res, 405, { success: false, error: 'method not allowed' })
        return
      }
      if (!sameOrigin(req)) {
        sendJson(res, 403, { success: false, error: 'origin not allowed' })
        return
      }
      try {
        if (!deps.vcFetch) {
          sendJson(res, 500, { success: false, error: '本机剪辑引擎通道未初始化' })
          return
        }
        const body = await readJson(req)
        const runId = String(body?.runId || '').trim()
        const run = getRunById(runId)
        if (!run) {
          sendJson(res, 404, { success: false, error: '任务不存在' })
          return
        }
        const sourceVer = run.versions.find(v => v.route !== 'post_edit') || run.versions[0]
        if (!sourceVer || !sourceVer.filePath || !existsSync(sourceVer.filePath)) {
          sendJson(res, 400, { success: false, error: '未找到数字人底片，无法重渲' })
          return
        }
        const incoming = body?.project || {}
        const templateId = String(incoming.templateId || run.postEdit?.templateId || 'collage_vlog').trim()
        const templateLabel = String(incoming.templateLabel || run.postEdit?.templateLabel || '裂纸拼贴 · 大V混剪').trim()
        const existingSnap = loadPostEditProjectSnapshot(run.id, String(body?.baseVersion || '').trim() || undefined)
        const fallbackSb = existingSnap?.storyboard || {
          version: '1.0' as const,
          runId: run.id,
          templateId,
          videoPath: sourceVer.filePath,
          durationSec: Number(incoming.durationSec || sourceVer.durationSec || 30),
          topTitle: String(incoming.topTitle || ''),
          bottomTitle: String(incoming.bottomTitle || ''),
          directorMode: 'fallback' as const,
          subtitles: (Array.isArray(run.postEdit?.subtitleItems) ? run.postEdit!.subtitleItems! : []).map(s => ({
            text: String(s.text || ''),
            start: Number(s.start ?? 0),
            end: Number(s.end ?? 0),
            ...(s.keyword ? { keyword: s.keyword } : {}),
            ...(typeof s.layered === 'boolean' ? { layered: s.layered } : {}),
          })),
          shots: [],
        }
        const editedStoryboard = sanitizeEditedStoryboard(incoming.storyboard, fallbackSb)
        const topTitle = String(incoming.topTitle ?? editedStoryboard.topTitle ?? '').trim()
        const bottomTitle = String(incoming.bottomTitle ?? editedStoryboard.bottomTitle ?? '').trim()
        editedStoryboard.topTitle = topTitle
        editedStoryboard.bottomTitle = bottomTitle

        const resolvedBgmOpt = incoming.bgmId ? resolveBgmFileById(String(incoming.bgmId)) : undefined
        const resolvedBgmPath = String(incoming.bgmPath || resolvedBgmOpt?.path || '').trim()
        const bgmMode: 'auto' | 'custom' | 'off' = incoming.bgmMode === 'off' || incoming.bgmEnabled === false
          ? 'off'
          : resolvedBgmPath && existsSync(resolvedBgmPath)
            ? 'custom'
            : 'auto'
        const bgmEnabled = bgmMode !== 'off'
        const bgmVolume = Math.max(0.02, Math.min(0.6, Number(incoming.bgmVolume ?? 0.14)))
        const bgmArg = bgmMode === 'off' ? 'off' : bgmMode === 'custom' ? resolvedBgmPath : 'auto'
        const removeSilence = incoming.removeSilence === true
        const exportJianyingDraft = incoming.exportJianyingDraft !== false
        const draftFolder = deps.getDraftFolder?.() || ''
        const reRenderSpec = resolveEditTemplateOrDefault(templateId)
        const outDir = join(homedir(), '.dsh', 'digital-human-assets', 'quick-build', 'videos')
        mkdirSync(outDir, { recursive: true })
        const outPath = join(outDir, `${run.id}-edit-${reRenderSpec.id}-${Date.now()}.mp4`)

        // Fast Audio-Only Remux Path: if ONLY BGM changed (video/subtitles/shots/titles/silence unchanged),
        // copy the existing rendered video stream losslessly (-c:v copy) and re-mix audio in ~1-2s.
        const prevOutPath = String(existingSnap?.outputVideoPath || '').trim()
        const visualUnchanged = Boolean(
          existingSnap
          && prevOutPath
          && existsSync(prevOutPath)
          && !removeSilence
          && Boolean(existingSnap.removeSilence) === removeSilence
          && String(existingSnap.templateId || '') === templateId
          && String(existingSnap.topTitle || '').trim() === topTitle
          && String(existingSnap.bottomTitle || '').trim() === bottomTitle
          && JSON.stringify(existingSnap.storyboard?.subtitles || []) === JSON.stringify(editedStoryboard.subtitles || [])
          && JSON.stringify(existingSnap.storyboard?.shots || []) === JSON.stringify(editedStoryboard.shots || []),
        )
        if (visualUnchanged) {
          const [prevInfo, srcInfo] = await Promise.all([
            probeMediaInfo(prevOutPath).catch(() => ({ durationSec: 0 })),
            probeMediaInfo(sourceVer.filePath).catch(() => ({ durationSec: 0 })),
          ])
          const durMatch = prevInfo.durationSec > 0 && srcInfo.durationSec > 0
            && Math.abs(prevInfo.durationSec - srcInfo.durationSec) < 0.8
          const targetBgmFile = bgmMode === 'off'
            ? ''
            : (bgmMode === 'custom' ? resolvedBgmPath : (listBgmOptions()[0]?.path || ''))
          if (durMatch && (bgmMode === 'off' || (targetBgmFile && existsSync(targetBgmFile)))) {
            try {
              const ffmpeg = resolveFfmpegBin()
              if (bgmMode === 'off') {
                await execFileAsync(ffmpeg, [
                  '-y', '-i', prevOutPath, '-i', sourceVer.filePath,
                  '-map', '0:v:0', '-map', '1:a:0',
                  '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k',
                  '-movflags', '+faststart', '-shortest', outPath,
                ], { timeout: 60_000 })
              } else {
                const vol = Math.max(0.02, Math.min(0.6, bgmVolume)).toFixed(3)
                await execFileAsync(ffmpeg, [
                  '-y', '-i', prevOutPath, '-i', sourceVer.filePath, '-stream_loop', '-1', '-i', targetBgmFile,
                  '-filter_complex',
                  `[1:a]aresample=44100[v];[2:a]aresample=44100,volume=${vol}[b];[v][b]amix=inputs=2:duration=first:dropout_transition=2,dynaudnorm=f=150:g=15[a]`,
                  '-map', '0:v:0', '-map', '[a]',
                  '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k',
                  '-movflags', '+faststart', '-shortest', outPath,
                ], { timeout: 60_000 })
              }
              if (existsSync(outPath) && statSync(outPath).size > 10_000) {
                const probed = await probeMediaInfo(outPath).catch(() => ({ durationSec: prevInfo.durationSec }))
                const fileSize = statSync(outPath).size
                const nextVerNum = run.versions.length + 1
                const verKey = `v${nextVerNum}`
                const fastTaskId = `fast-bgm-${Date.now()}`
                const bgmNote = bgmMode === 'off'
                  ? '关闭背景音乐'
                  : `换音乐：${String(incoming.bgmName || resolvedBgmOpt?.name || '自动匹配')}`
                const createdVer: QuickBuildVersion = {
                  version: verKey,
                  label: `${verKey} · ${templateLabel}`,
                  route: 'post_edit',
                  routeLabel: templateLabel,
                  filePath: outPath,
                  durationSec: Math.round(probed.durationSec || prevInfo.durationSec || 0),
                  sizeBytes: fileSize,
                  createdAt: Date.now(),
                  note: bgmNote,
                }
                run.versions.push(createdVer)
                run.activeVersion = verKey
                savePendingPostEditSnapshot(run.id, fastTaskId, {
                  version: 'pending',
                  runId: run.id,
                  spaceId: run.spaceId,
                  templateId,
                  templateLabel,
                  sourceVideoPath: sourceVer.filePath,
                  outputVideoPath: outPath,
                  durationSec: editedStoryboard.durationSec,
                  topTitle,
                  bottomTitle,
                  bgmEnabled,
                  bgmMode,
                  bgmId: incoming.bgmId ? String(incoming.bgmId) : undefined,
                  bgmPath: targetBgmFile || undefined,
                  bgmName: incoming.bgmName ? String(incoming.bgmName) : resolvedBgmOpt?.name,
                  bgmVolume,
                  removeSilence,
                  exportJianyingDraft,
                  storyboard: editedStoryboard,
                  updatedAt: Date.now(),
                })
                finalizePendingPostEditSnapshot(run.id, fastTaskId, verKey, outPath)
                run.postEdit = {
                  ...(run.postEdit || { templateId, templateLabel, status: 'done' }),
                  templateId,
                  templateLabel,
                  taskId: fastTaskId,
                  status: 'done',
                  progress: 100,
                  stageText: '背景音乐已快速替换完成（未重渲画面）',
                  topTitle,
                  bottomTitle,
                  subtitleItems: editedStoryboard.subtitles,
                  bgmEnabled,
                  removeSilence,
                  exportJianyingDraft,
                  outputVideoPath: outPath,
                  outputVersion: verKey,
                  error: undefined,
                  updatedAt: Date.now(),
                }
                saveRun(run)
                sendJson(res, 200, {
                  success: true,
                  fastRemux: true,
                  status: 'done',
                  taskId: fastTaskId,
                  outputVersion: verKey,
                  run,
                })
                return
              }
            } catch {
              // Fall back to full re-render if fast remux fails
            }
          }
        }

        const assetPool = collectScopedAssetPool(String(run.spaceId || '').trim())

        const payload: Record<string, any> = {
          video_path: sourceVer.filePath,
          theme: reRenderSpec.render.engineTheme,
          template_id: reRenderSpec.id,
          template_spec: reRenderSpec,
          orientation: 'auto',
          name: `${run.topicResult?.title || run.topicInput || '数字人成片'}-${templateLabel}-精修`.slice(0, 36),
          top_title: topTitle,
          bottom_title: bottomTitle,
          title: { top_title: topTitle, bottom_title: bottomTitle, duration: Number(reRenderSpec.typography.titleStyle.durationSec || 5.0) },
          ...(editedStoryboard.subtitles.length > 0 ? { subtitle_items: editedStoryboard.subtitles } : {}),
          asset_pool: assetPool,
          storyboard: editedStoryboard,
          tone_presets: editedStoryboard.subtitles.length > 0 ? [{ tone_type: 'emphasis', trigger_sub_index: 0 }] : [],
          bgm: bgmArg,
          bgm_volume: bgmVolume,
          voice_fx: reRenderSpec.audio.voiceFx || 'clean',
          remove_silence: removeSilence,
          export_jianying_draft: exportJianyingDraft,
          ...(draftFolder ? { draft_folder: draftFolder } : {}),
          out: outPath,
          preset: 'final',
        }

        const r = await deps.vcFetch('/xcy/trendy_koubo', payload, 'POST')
        if (!r.ok || !r.data?.task_id) {
          const errMsg = String(r.data?.error || r.error || '提交成片修改重渲失败（请确认本机 9001 剪辑引擎已启动）')
          sendJson(res, 502, { success: false, error: errMsg })
          return
        }

        const taskId = String(r.data.task_id)
        const jianyingDraftPath = String(
          r.data?.jianying_draft?.draft_dir
          || r.data?.jianying_draft?.path
          || r.data?.jianying_draft?.draft_path
          || '',
        ).trim()
        const projectPath = String(r.data?.project_path || '').trim()

        savePendingPostEditSnapshot(run.id, taskId, {
          version: 'pending',
          runId: run.id,
          spaceId: run.spaceId,
          templateId,
          templateLabel,
          sourceVideoPath: sourceVer.filePath,
          outputVideoPath: outPath,
          durationSec: editedStoryboard.durationSec,
          topTitle,
          bottomTitle,
          bgmEnabled,
          bgmMode,
          bgmId: incoming.bgmId ? String(incoming.bgmId) : undefined,
          bgmPath: incoming.bgmPath ? String(incoming.bgmPath) : undefined,
          bgmName: incoming.bgmName ? String(incoming.bgmName) : undefined,
          bgmVolume,
          removeSilence,
          exportJianyingDraft,
          storyboard: editedStoryboard,
          updatedAt: Date.now(),
        })

        run.postEdit = {
          ...(run.postEdit || { templateId, templateLabel, status: 'rendering' }),
          templateId,
          templateLabel,
          taskId,
          status: 'rendering',
          progress: 8,
          stageText: '正在按你的修改重新渲染成片…',
          topTitle,
          bottomTitle,
          subtitleItems: editedStoryboard.subtitles,
          bgmEnabled,
          removeSilence,
          exportJianyingDraft,
          outputVideoPath: outPath,
          jianyingDraftPath: jianyingDraftPath || undefined,
          projectPath: projectPath || undefined,
          error: undefined,
          updatedAt: Date.now(),
        }
        saveRun(run)
        sendJson(res, 200, { success: true, taskId, jianyingDraftPath, projectPath, run })
      } catch (e: any) {
        sendJson(res, 400, { success: false, error: e?.message || '提交修改重渲失败' })
      }
    }),

    register('/digital-human-studio/quick-build/edit/cancel', async (req, res) => {
      res.setHeader?.('cache-control', 'no-store')
      if (String(req.method || 'GET').toUpperCase() !== 'POST') {
        sendJson(res, 405, { success: false, error: 'method not allowed' })
        return
      }
      if (!sameOrigin(req)) {
        sendJson(res, 403, { success: false, error: 'origin not allowed' })
        return
      }
      try {
        const body = await readJson(req)
        const runId = String(body?.runId || '').trim()
        const taskId = String(body?.taskId || '').trim()
        const run = getRunById(runId)
        const activeTaskId = taskId || run?.postEdit?.taskId || ''
        if (deps.vcFetch && activeTaskId) {
          await deps.vcFetch(`/xcy/render/${encodeURIComponent(activeTaskId)}/cancel`, {}, 'POST').catch(() => {})
        }
        if (run?.postEdit) {
          run.postEdit.status = 'idle'
          run.postEdit.progress = 0
          run.postEdit.stageText = '已取消渲染'
          run.postEdit.updatedAt = Date.now()
          saveRun(run)
        }
        sendJson(res, 200, { success: true, run })
      } catch (e: any) {
        sendJson(res, 400, { success: false, error: e?.message || '取消剪辑任务失败' })
      }
    }),

    ...registerEditTemplateRoutes({
      register,
      sendJson,
      readJson,
      sameOrigin,
      getActiveSpaceId,
    }),
  ]
}
