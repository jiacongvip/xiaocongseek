import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import type { ToolLogEntry } from './types.js'

const DEFAULT_MAX_LOG_BYTES = 5 * 1024 * 1024 // 5MB 自动轮转

export function getToolboxLogPath(): string {
  const envOverride = String(process.env.XIAOCONG_TOOLBOX_LOG || '').trim()
  if (envOverride) return envOverride
  return join(homedir(), '.dsh', 'toolbox-logs.jsonl')
}

function getMaxLogBytes(): number {
  const envBytes = Number(process.env.XIAOCONG_TOOLBOX_LOG_MAX_BYTES)
  if (Number.isFinite(envBytes) && envBytes >= 1024) return envBytes
  return DEFAULT_MAX_LOG_BYTES
}

/** 商用日志轮转：超过阈值自动滚动到 .1.jsonl，避免长期运行撑爆磁盘 */
function rotateLogIfNeeded(logPath: string): void {
  try {
    if (!existsSync(logPath)) return
    const st = statSync(logPath)
    if (st.size < getMaxLogBytes()) return
    const rotatedPath = logPath.endsWith('.jsonl')
      ? logPath.replace(/\.jsonl$/, '.1.jsonl')
      : `${logPath}.1`
    renameSync(logPath, rotatedPath)
  } catch {
    // 轮转失败不影响主链路
  }
}

export function appendToolboxLog(entry: ToolLogEntry): void {
  try {
    const logPath = getToolboxLogPath()
    mkdirSync(dirname(logPath), { recursive: true })
    rotateLogIfNeeded(logPath)
    appendFileSync(logPath, `${JSON.stringify(entry)}\n`, 'utf8')
  } catch {
    // 日志写入失败不应影响主工具执行
  }
}

export function readToolboxLogs(opts?: {
  limit?: number
  toolId?: string
  onlyErrors?: boolean
  traceId?: string
}): ToolLogEntry[] {
  const limit = Math.max(1, Math.min(500, Number(opts?.limit) || 50))
  const filterToolId = String(opts?.toolId || '').trim()
  const filterTraceId = String(opts?.traceId || '').trim()
  const onlyErrors = Boolean(opts?.onlyErrors)

  try {
    const logPath = getToolboxLogPath()
    if (!existsSync(logPath)) return []
    const raw = readFileSync(logPath, 'utf8')
    const lines = raw.split('\n').filter((line) => line.trim().length > 0)
    const parsed: ToolLogEntry[] = []
    for (let i = lines.length - 1; i >= 0 && parsed.length < limit; i--) {
      try {
        const item = JSON.parse(lines[i]) as ToolLogEntry
        if (filterToolId && item.toolId !== filterToolId) continue
        if (filterTraceId && item.traceId !== filterTraceId && item.parentTraceId !== filterTraceId) continue
        if (onlyErrors && item.ok) continue
        parsed.push(item)
      } catch {
        // 忽略损坏的日志行
      }
    }
    return parsed
  } catch {
    return []
  }
}

export interface ToolStatsSummary {
  calls: number
  okCount: number
  failCount: number
  fallbackCount: number
  successRate: number
  avgDurationMs: number
  lastCalledAt?: string
  lastErrorCode?: string
}

export function summarizeToolboxLogs(sampleLimit = 300): Record<string, ToolStatsSummary> {
  const entries = readToolboxLogs({ limit: sampleLimit })
  const buckets = new Map<
    string,
    {
      calls: number
      okCount: number
      failCount: number
      fallbackCount: number
      totalDurationMs: number
      lastCalledAt?: string
      lastErrorCode?: string
    }
  >()

  for (const e of entries) {
    const cur = buckets.get(e.toolId) || {
      calls: 0,
      okCount: 0,
      failCount: 0,
      fallbackCount: 0,
      totalDurationMs: 0,
    }
    cur.calls += 1
    if (e.ok) cur.okCount += 1
    else {
      cur.failCount += 1
      if (!cur.lastErrorCode && e.errorCode) cur.lastErrorCode = e.errorCode
    }
    if (e.fallbackUsed) cur.fallbackCount += 1
    cur.totalDurationMs += Number(e.durationMs) || 0
    if (!cur.lastCalledAt) cur.lastCalledAt = e.ts
    buckets.set(e.toolId, cur)
  }

  const out: Record<string, ToolStatsSummary> = {}
  for (const [toolId, b] of buckets.entries()) {
    out[toolId] = {
      calls: b.calls,
      okCount: b.okCount,
      failCount: b.failCount,
      fallbackCount: b.fallbackCount,
      successRate: b.calls > 0 ? Math.round((b.okCount / b.calls) * 1000) / 10 : 100,
      avgDurationMs: b.calls > 0 ? Math.round(b.totalDurationMs / b.calls) : 0,
      lastCalledAt: b.lastCalledAt,
      lastErrorCode: b.lastErrorCode,
    }
  }
  return out
}
