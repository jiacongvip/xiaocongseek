/**
 * 统一原子工具层（Toolbox）协议定义。
 *
 * 设计原则：
 * 1. 本目录不反向依赖 quick-build.ts 或 index.ts 的具体业务逻辑，
 *    所有宿主能力（vcFetch、setupStatus、digitalHumanRequest、媒体工具路径）均通过 ToolboxRuntimeContext 注入。
 * 2. 未来将 toolbox 抽离为独立插件 xiaocong-plugins/xiaocong-toolbox/ 时，零业务代码改动即可迁移。
 */

export type ToolCategory =
  | 'video'
  | 'audio'
  | 'image'
  | 'avatar'
  | 'copy'
  | 'render'
  | 'publish'

export type ToolDependency = 'ffmpeg' | 'ffprobe' | 'engine' | 'asr' | 'node' | 'gateway' | 'runtime' | 'crawler'

export type ToolCallSource = 'quick-build' | 'chat' | 'http' | 'internal' | 'test'

export interface ToolError {
  code: string
  message: string
  suggestion?: string
  details?: unknown
}

export interface ToolArtifact {
  kind: 'video' | 'audio' | 'subtitle' | 'image' | 'json' | 'file'
  path?: string
  url?: string
  label?: string
  sizeBytes?: number
  /** 是否跳过本地文件完整性校验（仅对引用型输入素材设为 true，默认 false） */
  skipVerify?: boolean
}

export interface ToolEnvelope<T = unknown> {
  ok: boolean
  traceId: string
  parentTraceId?: string
  toolId: string
  version: string
  data?: T
  artifacts?: ToolArtifact[]
  fallbackUsed: boolean
  fallbackReason?: string
  durationMs: number
  attempts: number
  error?: ToolError
}

export interface ToolInputFieldSchema {
  type: 'string' | 'number' | 'boolean' | 'object' | 'array'
  required?: boolean
  description: string
  default?: unknown
}

export interface ToolCatalogEntry {
  toolId: string
  name: string
  category: ToolCategory
  version: string
  description: string
  requires: ToolDependency[]
  optionalRequires: ToolDependency[]
  timeoutMs: number
  maxRetries: number
  fallbackStrategy: string
  inputSchema: Record<string, ToolInputFieldSchema>
}

export interface DependencyCheckResult {
  key: ToolDependency
  ok: boolean
  detail: string
  suggestion?: string
}

export interface VcFetchResponse {
  ok: boolean
  status: number
  data?: any
  error?: string
}

export interface ToolboxSetupSummary {
  items: Array<{
    key: string
    label?: string
    ok: boolean
    detail?: string
    fixHint?: string
  }>
  ready: boolean
  missing: string[]
}

export interface ToolboxRuntimeContext {
  pluginRootDir: string
  engineRootDir?: string
  vcFetch?: (
    path: string,
    body?: unknown,
    method?: string,
    baseUrl?: string,
  ) => Promise<VcFetchResponse>
  digitalHumanRequest?: (
    method: 'GET' | 'POST',
    path: string,
    body?: unknown,
    timeoutMs?: number,
  ) => Promise<any>
  checkGateway?: () => { ok: boolean; detail: string; suggestion?: string }
  checkSetup?: () => ToolboxSetupSummary
  findMediaTool?: (name: 'ffmpeg' | 'ffprobe') => string
  getActiveSpaceId?: () => string
  getMediaCrawlerConfig?: () => Record<string, unknown>
  getPublishCookieForSearch?: (spaceId: string, platform: string) => Promise<string | undefined>
  defaultSource?: ToolCallSource
}

export interface ToolExecuteResult<T = unknown> {
  data: T
  artifacts?: ToolArtifact[]
  fallbackUsed?: boolean
  fallbackReason?: string
}

export interface ToolExecutionContext {
  traceId: string
  runtime: ToolboxRuntimeContext
  source: ToolCallSource
  invoke: <TIn = unknown, TOut = unknown>(
    toolId: string,
    input: TIn,
  ) => Promise<ToolEnvelope<TOut>>
}

export interface ToolDefinition<TInput = Record<string, unknown>, TOutput = unknown> {
  toolId: string
  name: string
  category: ToolCategory
  version: string
  description: string
  requires: ToolDependency[]
  optionalRequires?: ToolDependency[]
  timeoutMs?: number
  maxRetries?: number
  retryDelayMs?: number
  fallbackStrategy?: string
  inputSchema: Record<string, ToolInputFieldSchema>
  validate: (
    input: unknown,
  ) => { ok: true; value: TInput } | { ok: false; message: string; suggestion?: string }
  execute: (
    input: TInput,
    ctx: ToolExecutionContext,
  ) => Promise<ToolExecuteResult<TOutput>>
  fallback?: (
    input: TInput,
    primaryError: ToolError,
    ctx: ToolExecutionContext,
  ) => Promise<ToolExecuteResult<TOutput> | null>
}

export interface ToolLogEntry {
  ts: string
  traceId: string
  parentTraceId?: string
  source: ToolCallSource
  toolId: string
  version: string
  ok: boolean
  fallbackUsed: boolean
  fallbackReason?: string
  durationMs: number
  attempts: number
  errorCode?: string
  errorMessage?: string
}

export interface ToolInvokeOptions {
  source?: ToolCallSource
  parentTraceId?: string
  runtimeOverride?: Partial<ToolboxRuntimeContext>
}
