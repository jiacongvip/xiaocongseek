import { existsSync, statSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { appendToolboxLog, summarizeToolboxLogs, type ToolStatsSummary } from './logger.js'
import type {
  DependencyCheckResult,
  ToolArtifact,
  ToolCatalogEntry,
  ToolDefinition,
  ToolDependency,
  ToolEnvelope,
  ToolError,
  ToolExecutionContext,
  ToolInvokeOptions,
  ToolboxRuntimeContext,
} from './types.js'

const DEFAULT_TIMEOUT_MS = 120_000
const DEFAULT_RETRY_DELAY_MS = 800

const registry = new Map<string, ToolDefinition<any, any>>()

let globalRuntime: ToolboxRuntimeContext = {
  pluginRootDir: resolve(dirname(fileURLToPath(import.meta.url)), '..', '..'),
}

function createTraceId(): string {
  return `tb_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}

export function configureToolboxRuntime(partial: Partial<ToolboxRuntimeContext>): void {
  globalRuntime = { ...globalRuntime, ...partial }
}

export function getToolboxRuntime(): ToolboxRuntimeContext {
  return globalRuntime
}

export function registerTool<TInput, TOutput>(def: ToolDefinition<TInput, TOutput>): void {
  registry.set(def.toolId, def)
}

export function getTool(toolId: string): ToolDefinition<any, any> | undefined {
  return registry.get(toolId)
}

export function listToolCatalog(): ToolCatalogEntry[] {
  return [...registry.values()].map((tool) => ({
    toolId: tool.toolId,
    name: tool.name,
    category: tool.category,
    version: tool.version,
    description: tool.description,
    requires: [...tool.requires],
    optionalRequires: [...(tool.optionalRequires || [])],
    timeoutMs: tool.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    maxRetries: tool.maxRetries ?? 0,
    fallbackStrategy: tool.fallbackStrategy || '无自动降级，失败时返回明确错误码与修复建议',
    inputSchema: tool.inputSchema,
  }))
}

export class ToolExecutionError extends Error {
  readonly code: string
  readonly suggestion?: string
  readonly retryable: boolean
  readonly details?: unknown

  constructor(
    code: string,
    message: string,
    opts?: { suggestion?: string; retryable?: boolean; details?: unknown },
  ) {
    super(message)
    this.name = 'ToolExecutionError'
    this.code = code
    this.suggestion = opts?.suggestion
    this.retryable = Boolean(opts?.retryable)
    this.details = opts?.details
  }
}

function normalizeError(err: unknown): { error: ToolError; retryable: boolean } {
  if (err instanceof ToolExecutionError) {
    return {
      error: {
        code: err.code,
        message: err.message,
        suggestion: err.suggestion,
        details: err.details,
      },
      retryable: err.retryable,
    }
  }
  const msg = String((err as any)?.message || err || '未知执行错误')
  const isTimeout = /timeout|timed out|ETIMEDOUT/i.test(msg)
  const isTransient = isTimeout || /ECONNREFUSED|ECONNRESET|EAGAIN|502|503|504/i.test(msg)
  return {
    error: {
      code: isTimeout ? 'TOOL_TIMEOUT' : 'EXECUTION_FAILED',
      message: msg,
      suggestion: isTimeout
        ? '处理耗时超出上限，请稍后重试或检查视频文件是否过大。'
        : '请检查输入文件与本机环境巡检状态后重试。',
    },
    retryable: isTransient,
  }
}

/** 商用产物完整性校验：杜绝工具宣称成功却产出 0 字节或不存在的坏文件 */
function verifyArtifacts(
  artifacts?: ToolArtifact[],
): { ok: true; artifacts?: ToolArtifact[] } | { ok: false; message: string } {
  if (!artifacts || artifacts.length === 0) return { ok: true, artifacts }
  const verified: ToolArtifact[] = []
  for (const item of artifacts) {
    if (item.path && !item.skipVerify) {
      if (!existsSync(item.path)) {
        return { ok: false, message: `声明的输出产物不存在：${item.path}` }
      }
      try {
        const st = statSync(item.path)
        if (!st.isFile() || st.size <= 0) {
          return { ok: false, message: `声明的输出产物为空文件（0 字节）：${item.path}` }
        }
        verified.push({ ...item, sizeBytes: st.size })
      } catch {
        return { ok: false, message: `无法校验输出产物：${item.path}` }
      }
    } else {
      verified.push(item)
    }
  }
  return { ok: true, artifacts: verified }
}

export function checkDependency(
  dep: ToolDependency,
  runtime: ToolboxRuntimeContext = globalRuntime,
): DependencyCheckResult {
  if (dep === 'ffmpeg' || dep === 'ffprobe') {
    const resolved = runtime.findMediaTool?.(dep) || ''
    if (resolved && existsSync(resolved)) {
      return { key: dep, ok: true, detail: resolved }
    }
    const setup = runtime.checkSetup?.()
    const item = setup?.items?.find((i) => i.key === 'ffmpeg')
    if (item?.ok) {
      return { key: dep, ok: true, detail: item.detail || `${dep} 已就绪` }
    }
    return {
      key: dep,
      ok: false,
      detail: item?.detail || `未找到 ${dep} 可执行文件`,
      suggestion:
        item?.fixHint || '请打开「剪辑台 → 环境巡检」安装或修复 FFmpeg/FFprobe 组件。',
    }
  }

  if (dep === 'engine') {
    if (!runtime.vcFetch) {
      return {
        key: 'engine',
        ok: false,
        detail: '当前运行时未注入本地剪辑引擎客户端（vcFetch）',
        suggestion: '请在小葱桌面端主进程内调用，或先初始化剪辑台服务。',
      }
    }
    const setup = runtime.checkSetup?.()
    const item = setup?.items?.find((i) => i.key === 'engine')
    if (item && !item.ok) {
      return {
        key: 'engine',
        ok: false,
        detail: item.detail || '本地剪辑引擎未安装',
        suggestion:
          item.fixHint || '请打开「剪辑台 → 环境巡检」点击一键安装本地剪辑引擎。',
      }
    }
    return { key: 'engine', ok: true, detail: item?.detail || '本地剪辑引擎已就绪' }
  }

  if (dep === 'gateway') {
    if (!runtime.digitalHumanRequest) {
      return {
        key: 'gateway',
        ok: false,
        detail: '当前运行时未注入小葱云端网关客户端（digitalHumanRequest）',
        suggestion: '请在小葱桌面端内调用，并在设置中配置 XiaocongAPI 网关与令牌。',
      }
    }
    if (runtime.checkGateway) {
      const gw = runtime.checkGateway()
      return { key: 'gateway', ok: gw.ok, detail: gw.detail, suggestion: gw.suggestion }
    }
    return { key: 'gateway', ok: true, detail: '小葱云端网关客户端已就绪' }
  }

  if (dep === 'asr') {
    const setup = runtime.checkSetup?.()
    const item = setup?.items?.find((i) => i.key === 'asr')
    if (item) {
      return {
        key: 'asr',
        ok: item.ok,
        detail: item.detail || (item.ok ? '本地 ASR 模型已就绪' : '未安装本地 ASR 语音模型'),
        suggestion: item.ok
          ? undefined
          : item.fixHint || '请打开「剪辑台 → 环境巡检」一键下载语音转字幕模型。',
      }
    }
    return { key: 'asr', ok: true, detail: 'ASR 状态将在转写时由本地引擎校验' }
  }

  if (dep === 'node' || dep === 'runtime' || dep === 'crawler') {
    const setup = runtime.checkSetup?.()
    const item = setup?.items?.find((i) => i.key === dep)
    if (item) {
      return {
        key: dep,
        ok: item.ok,
        detail: item.detail || (item.ok ? `${dep} 已就绪` : `${dep} 未就绪`),
        suggestion: item.ok ? undefined : item.fixHint,
      }
    }
    return { key: dep, ok: true, detail: dep === 'node' ? process.version : '将在运行时校验' }
  }

  return { key: dep, ok: true, detail: 'ok' }
}

export function checkToolboxHealth(runtime: ToolboxRuntimeContext = globalRuntime): {
  ready: boolean
  dependencies: Record<ToolDependency, DependencyCheckResult>
  tools: Array<{
    toolId: string
    name: string
    category: string
    version: string
    ready: boolean
    missingRequires: DependencyCheckResult[]
    optionalWarnings: DependencyCheckResult[]
    stats?: ToolStatsSummary
  }>
} {
  const depKeys: ToolDependency[] = ['ffmpeg', 'ffprobe', 'engine', 'asr', 'node', 'gateway', 'runtime', 'crawler']
  const dependencies = {} as Record<ToolDependency, DependencyCheckResult>
  for (const key of depKeys) {
    dependencies[key] = checkDependency(key, runtime)
  }

  const statsMap = summarizeToolboxLogs()
  const tools = [...registry.values()].map((tool) => {
    const missingRequires = tool.requires
      .map((d) => dependencies[d])
      .filter((r) => !r.ok)
    const optionalWarnings = (tool.optionalRequires || [])
      .map((d) => dependencies[d])
      .filter((r) => !r.ok)
    return {
      toolId: tool.toolId,
      name: tool.name,
      category: tool.category,
      version: tool.version,
      ready: missingRequires.length === 0,
      missingRequires,
      optionalWarnings,
      stats: statsMap[tool.toolId],
    }
  })

  return {
    ready: tools.every((t) => t.ready),
    dependencies,
    tools,
  }
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, toolId: string): Promise<T> {
  if (!timeoutMs || timeoutMs <= 0) return promise
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(
            new ToolExecutionError(
              'TOOL_TIMEOUT',
              `工具 ${toolId} 执行超时（>${Math.round(timeoutMs / 1000)}s）`,
              {
                retryable: true,
                suggestion: '请稍后重试；若视频较长，可分段处理或关闭非必要项。',
              },
            ),
          )
        }, timeoutMs)
      }),
    ])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms))
}

export async function invokeTool<TInput = Record<string, unknown>, TOutput = unknown>(
  toolId: string,
  input: TInput,
  opts?: ToolInvokeOptions,
): Promise<ToolEnvelope<TOutput>> {
  const startedAt = Date.now()
  const traceId = createTraceId()
  const parentTraceId = opts?.parentTraceId
  const runtime: ToolboxRuntimeContext = opts?.runtimeOverride
    ? { ...globalRuntime, ...opts.runtimeOverride }
    : globalRuntime
  const source = opts?.source || runtime.defaultSource || 'internal'

  const finish = (env: ToolEnvelope<TOutput>): ToolEnvelope<TOutput> => {
    appendToolboxLog({
      ts: new Date().toISOString(),
      traceId: env.traceId,
      ...(env.parentTraceId ? { parentTraceId: env.parentTraceId } : {}),
      source,
      toolId: env.toolId,
      version: env.version,
      ok: env.ok,
      fallbackUsed: env.fallbackUsed,
      fallbackReason: env.fallbackReason,
      durationMs: env.durationMs,
      attempts: env.attempts,
      errorCode: env.error?.code,
      errorMessage: env.error?.message,
    })
    return env
  }

  const tool = registry.get(toolId)
  if (!tool) {
    return finish({
      ok: false,
      traceId,
      ...(parentTraceId ? { parentTraceId } : {}),
      toolId,
      version: '0.0.0',
      fallbackUsed: false,
      durationMs: Date.now() - startedAt,
      attempts: 0,
      error: {
        code: 'TOOL_NOT_FOUND',
        message: `未注册的原子工具：${toolId}`,
        suggestion: `当前可用工具：${[...registry.keys()].join(', ') || '(无)'}`,
      },
    })
  }

  // 1. 参数校验
  const validated = tool.validate(input)
  if (!validated.ok) {
    return finish({
      ok: false,
      traceId,
      ...(parentTraceId ? { parentTraceId } : {}),
      toolId: tool.toolId,
      version: tool.version,
      fallbackUsed: false,
      durationMs: Date.now() - startedAt,
      attempts: 0,
      error: {
        code: 'INVALID_INPUT',
        message: validated.message,
        suggestion: validated.suggestion,
      },
    })
  }

  // 2. 环境前置依赖检查（Fail-Fast）
  const missingDeps = tool.requires
    .map((dep) => checkDependency(dep, runtime))
    .filter((r) => !r.ok)
  if (missingDeps.length > 0) {
    const first = missingDeps[0]
    return finish({
      ok: false,
      traceId,
      ...(parentTraceId ? { parentTraceId } : {}),
      toolId: tool.toolId,
      version: tool.version,
      fallbackUsed: false,
      durationMs: Date.now() - startedAt,
      attempts: 0,
      error: {
        code: 'DEPENDENCY_MISSING',
        message: `缺少必需依赖 ${missingDeps.map((d) => d.key).join(', ')}：${first.detail}`,
        suggestion: first.suggestion || '请打开「剪辑台 → 环境巡检」修复缺失组件。',
        details: missingDeps,
      },
    })
  }

  const execCtx: ToolExecutionContext = {
    traceId,
    runtime,
    source,
    invoke: <TIn, TOut>(childToolId: string, childInput: TIn) =>
      invokeTool<TIn, TOut>(childToolId, childInput, {
        source: 'internal',
        parentTraceId: traceId,
        runtimeOverride: opts?.runtimeOverride,
      }),
  }

  const timeoutMs = tool.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const maxRetries = Math.max(0, tool.maxRetries ?? 0)
  const retryDelayMs = tool.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS

  let attempts = 0
  let lastError: ToolError | undefined

  // 3. 主链路执行 + 产物完整性校验 + 可重试错误自动重试
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    attempts = attempt + 1
    try {
      const result = await withTimeout(
        tool.execute(validated.value, execCtx),
        timeoutMs,
        tool.toolId,
      )
      const check = verifyArtifacts(result.artifacts)
      if (!check.ok) {
        throw new ToolExecutionError('ARTIFACT_INVALID', check.message, {
          retryable: true,
          suggestion: '输出文件校验未通过，系统已尝试重试或兜底。',
        })
      }
      return finish({
        ok: true,
        traceId,
        ...(parentTraceId ? { parentTraceId } : {}),
        toolId: tool.toolId,
        version: tool.version,
        data: result.data as TOutput,
        artifacts: check.artifacts,
        fallbackUsed: Boolean(result.fallbackUsed),
        fallbackReason: result.fallbackReason,
        durationMs: Date.now() - startedAt,
        attempts,
      })
    } catch (err) {
      const { error, retryable } = normalizeError(err)
      lastError = error
      if (attempt < maxRetries && retryable) {
        await sleep(retryDelayMs * (attempt + 1))
        continue
      }
      break
    }
  }

  // 4. 兜底降级链（同样执行产物完整性校验）
  if (tool.fallback && lastError) {
    try {
      const fb = await withTimeout(
        tool.fallback(validated.value, lastError, execCtx),
        Math.min(timeoutMs, 30_000),
        `${tool.toolId}:fallback`,
      )
      if (fb) {
        const fbCheck = verifyArtifacts(fb.artifacts)
        if (fbCheck.ok) {
          return finish({
            ok: true,
            traceId,
            ...(parentTraceId ? { parentTraceId } : {}),
            toolId: tool.toolId,
            version: tool.version,
            data: fb.data as TOutput,
            artifacts: fbCheck.artifacts,
            fallbackUsed: true,
            fallbackReason:
              fb.fallbackReason || `主链路异常（${lastError.message}），已自动启用兜底方案`,
            durationMs: Date.now() - startedAt,
            attempts,
          })
        }
      }
    } catch {
      // 兜底也失败时，返回原始主链路错误，避免掩盖根因
    }
  }

  return finish({
    ok: false,
    traceId,
    ...(parentTraceId ? { parentTraceId } : {}),
    toolId: tool.toolId,
    version: tool.version,
    fallbackUsed: false,
    durationMs: Date.now() - startedAt,
    attempts,
    error: lastError || {
      code: 'EXECUTION_FAILED',
      message: '工具执行失败',
    },
  })
}
