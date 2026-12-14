import { existsSync } from 'node:fs'
import { runCommentWordcloud } from '../../comment-wordcloud.js'
import {
  cancelMcTask,
  defaultProductionRunner,
  getMcTask,
  listMcTasks,
  liveMcRunner,
  mediacrawlerCapabilityReport,
  normalizeBrowserMode,
  normalizeCdpPort,
  normalizeSearchPlatform,
  runPlatformKeywordSearch,
  runPlatformMediaDownload,
  type MediaCrawlerRuntimeConfig,
} from '../../mediacrawler-adapter.js'
import { diagnoseMcEnv } from '../../mediacrawler-provision.js'
import { ToolExecutionError } from '../registry.js'
import type { ToolArtifact, ToolDefinition } from '../types.js'

export type ResearchCrawlAction =
  | 'capability'
  | 'check_platform'
  | 'download'
  | 'download_status'
  | 'cancel'
  | 'search'
  | 'wordcloud'

export interface ResearchCrawlInput {
  action: ResearchCrawlAction
  spaceId?: string
  platform?: string
  source?: string
  slot?: string
  taskId?: string
  limit?: number
  keywords?: string
  maxNotes?: number
  browserMode?: string
  cdpPort?: number
  text?: string
  filename?: string
  fixtureLabeled?: boolean
  sourceLabel?: string
}

export interface ResearchCrawlOutput {
  action: ResearchCrawlAction
  ready: boolean
  hint?: string
  supportedPlatforms: string[]
  platform?: string
  details?: unknown
  raw?: unknown
}

const SUPPORTED_PLATFORMS = ['xhs', 'dy', 'ks', 'bili', 'wb']
const VALID_ACTIONS: ResearchCrawlAction[] = [
  'capability',
  'check_platform',
  'download',
  'download_status',
  'cancel',
  'search',
  'wordcloud',
]

export const researchCrawlTool: ToolDefinition<ResearchCrawlInput, ResearchCrawlOutput> = {
  toolId: 'research.crawl',
  name: '多平台采集、链接下载与评论词云引擎',
  category: 'publish',
  version: '1.1.0',
  description:
    '统一封装 MediaCrawler 采集能力诊断、平台准入校验、平台视频/图文链接下载入素材库、关键词搜索与评论词云生成（支持小红书/抖音/快手/B站/微博）。',
  requires: [],
  optionalRequires: ['crawler'],
  timeoutMs: 300_000,
  maxRetries: 0,
  fallbackStrategy: '采集运行时未安装时返回明确环境诊断与「环境巡检」安装引导；词云与状态查询支持离线执行。',
  inputSchema: {
    action: {
      type: 'string',
      required: true,
      description:
        '执行动作：capability | check_platform | download（平台链接下载）| download_status（查任务）| cancel（取消任务）| search（关键词搜索）| wordcloud（评论词云）',
    },
    spaceId: { type: 'string', description: '可选：目标公司空间 ID（默认当前激活空间）' },
    platform: { type: 'string', description: '平台代号：dy | xhs | ks | bili | wb' },
    source: { type: 'string', description: 'action=download 时必填：平台作品链接 URL' },
    slot: { type: 'string', description: 'action=download 时素材槽位：product | store | logo（默认 product）' },
    taskId: { type: 'string', description: 'action=download_status / cancel 时传入任务 ID' },
    limit: { type: 'number', description: 'action=download_status 列表条数上限（默认 20）' },
    keywords: { type: 'string', description: 'action=search 时必填：搜索关键词' },
    maxNotes: { type: 'number', description: 'action=search 返回条数上限 1-10（默认 10）' },
    browserMode: { type: 'string', description: '浏览器模式：standard | cdp_existing | cdp_launch' },
    cdpPort: { type: 'number', description: 'Chrome CDP 调试端口（默认 9222）' },
    text: { type: 'string', description: 'action=wordcloud 时传入评论文本（UTF-8 txt/json/jsonl）' },
    filename: { type: 'string', description: 'action=wordcloud 可选文件名提示（.txt/.json/.jsonl）' },
    fixtureLabeled: { type: 'boolean', description: 'action=wordcloud 可选：标记为测试示例' },
    sourceLabel: { type: 'string', description: 'action=wordcloud 可选：导入来源标签' },
  },

  validate(raw: unknown) {
    const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
    const action = String(obj.action || 'capability').trim() as ResearchCrawlAction
    if (!VALID_ACTIONS.includes(action)) {
      return {
        ok: false,
        message: `不支持的 action：${action}`,
        suggestion: `action 必须为 ${VALID_ACTIONS.join(' / ')} 之一。`,
      }
    }
    const source = obj.source ? String(obj.source).trim() : undefined
    const keywords = obj.keywords ? String(obj.keywords).trim() : undefined
    const taskId = obj.taskId || obj.id ? String(obj.taskId || obj.id).trim() : undefined

    if (action === 'download' && !source) {
      return { ok: false, message: 'action=download 必须传入平台链接 source' }
    }
    if (action === 'search' && !keywords) {
      return { ok: false, message: 'action=search 必须传入搜索关键词 keywords' }
    }
    if (action === 'cancel' && !taskId) {
      return { ok: false, message: 'action=cancel 必须传入任务 taskId' }
    }

    return {
      ok: true,
      value: {
        action,
        spaceId: obj.spaceId ? String(obj.spaceId).trim() : undefined,
        platform: obj.platform ? String(obj.platform).trim() : undefined,
        source,
        slot: obj.slot ? String(obj.slot).trim() : 'product',
        taskId,
        limit: obj.limit != null ? Number(obj.limit) : undefined,
        keywords,
        maxNotes: obj.maxNotes != null ? Number(obj.maxNotes) : undefined,
        browserMode: obj.browserMode ? String(obj.browserMode).trim() : undefined,
        cdpPort: obj.cdpPort != null ? Number(obj.cdpPort) : undefined,
        text: typeof obj.text === 'string' ? obj.text : undefined,
        filename: typeof obj.filename === 'string' ? obj.filename : undefined,
        fixtureLabeled: Boolean(obj.fixtureLabeled),
        sourceLabel: typeof obj.sourceLabel === 'string' ? obj.sourceLabel : undefined,
      },
    }
  },

  async execute(input, ctx) {
    const mc = diagnoseMcEnv()
    const spaceId = input.spaceId || ctx.runtime.getActiveSpaceId?.() || 'default'
    const pluginConfig = (ctx.runtime.getMediaCrawlerConfig?.() || {}) as MediaCrawlerRuntimeConfig

    if (input.action === 'capability') {
      const cap = mediacrawlerCapabilityReport(pluginConfig)
      return {
        data: {
          action: 'capability',
          ready: mc.ready,
          hint: mc.ready ? '采集运行时与 Chromium 已就绪' : mc.hint,
          supportedPlatforms: SUPPORTED_PLATFORMS,
          details: mc,
          raw: {
            success: true,
            ...cap,
            productionRunnerIsLive: defaultProductionRunner() === liveMcRunner,
          },
        },
      }
    }

    if (input.action === 'check_platform') {
      if (!input.platform) {
        throw new ToolExecutionError('INVALID_INPUT', 'check_platform 必须传入 platform 参数')
      }
      const norm = normalizeSearchPlatform(input.platform)
      return {
        data: {
          action: 'check_platform',
          ready: mc.ready,
          hint: mc.ready ? '采集环境已就绪，可安全发起采集任务' : mc.hint,
          supportedPlatforms: SUPPORTED_PLATFORMS,
          platform: norm,
          details: mc,
        },
      }
    }

    if (input.action === 'download_status') {
      const cap = mediacrawlerCapabilityReport(pluginConfig)
      if (input.taskId) {
        const task = getMcTask(spaceId, input.taskId)
        if (!task) {
          throw new ToolExecutionError('TASK_NOT_FOUND', `采集下载任务不存在：${input.taskId}`)
        }
        return {
          data: {
            action: 'download_status',
            ready: mc.ready,
            supportedPlatforms: SUPPORTED_PLATFORMS,
            raw: { success: true, task, capability: cap },
          },
        }
      }
      const limit = Number.isFinite(input.limit) ? Math.max(1, Number(input.limit)) : 20
      const tasks = listMcTasks(spaceId, limit)
      return {
        data: {
          action: 'download_status',
          ready: mc.ready,
          supportedPlatforms: SUPPORTED_PLATFORMS,
          raw: { success: true, tasks, capability: cap },
        },
      }
    }

    if (input.action === 'cancel') {
      const cancelled = cancelMcTask(spaceId, input.taskId!)
      return {
        data: {
          action: 'cancel',
          ready: mc.ready,
          supportedPlatforms: SUPPORTED_PLATFORMS,
          raw: cancelled,
        },
      }
    }

    if (input.action === 'download') {
      const res = await runPlatformMediaDownload({
        spaceId,
        slot: input.slot || 'product',
        source: input.source!,
        pluginConfig,
      })
      return {
        data: {
          action: 'download',
          ready: mc.ready,
          supportedPlatforms: SUPPORTED_PLATFORMS,
          raw: res,
        },
      }
    }

    if (input.action === 'search') {
      const platform = normalizeSearchPlatform(input.platform)
      const cookieFile = await ctx.runtime.getPublishCookieForSearch?.(spaceId, platform)
      const res = await runPlatformKeywordSearch({
        spaceId,
        platform,
        keywords: input.keywords!,
        maxNotes: Math.min(10, Math.max(1, Number(input.maxNotes || 10) || 10)),
        browserMode: normalizeBrowserMode(input.browserMode ?? pluginConfig.mediaCrawlerBrowserMode),
        cdpPort: normalizeCdpPort(input.cdpPort ?? pluginConfig.mediaCrawlerCdpPort, 9222),
        cookieFile,
        pluginConfig,
      })
      return {
        data: {
          action: 'search',
          ready: mc.ready,
          supportedPlatforms: SUPPORTED_PLATFORMS,
          platform,
          raw: res,
        },
      }
    }

    // action === 'wordcloud'
    const res = await runCommentWordcloud({
      spaceId,
      text: input.text || '',
      filename: input.filename || '',
      fixtureLabeled: Boolean(input.fixtureLabeled),
      sourceLabel: (input.sourceLabel || input.filename || '').slice(0, 120),
      mediaCrawlerRoot: pluginConfig.mediaCrawlerRoot,
      mediaCrawlerPython: pluginConfig.mediaCrawlerPython,
    })
    const artifacts: ToolArtifact[] = []
    const pngPath = typeof (res as any)?.task?.wordcloudPngPath === 'string'
      ? String((res as any).task.wordcloudPngPath)
      : ''
    if (pngPath && existsSync(pngPath)) {
      artifacts.push({ kind: 'image', path: pngPath, label: '评论词云图' })
    }
    return {
      data: {
        action: 'wordcloud',
        ready: mc.ready,
        supportedPlatforms: SUPPORTED_PLATFORMS,
        raw: res,
      },
      artifacts: artifacts.length ? artifacts : undefined,
    }
  },
}
