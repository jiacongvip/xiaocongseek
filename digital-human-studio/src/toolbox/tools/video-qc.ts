import { basename } from 'node:path'
import { probeMediaInfo } from '../../quick-build-engine.js'
import { ToolExecutionError } from '../registry.js'
import type { ToolDefinition } from '../types.js'
import { validateReadableFile } from '../utils.js'

export interface VideoQcInput {
  filePath: string
  expectedDurationSec?: number
  minWidth: number
  requireAudio: boolean
}

export interface VideoQcCheckItem {
  name: string
  status: 'pass' | 'warn' | 'fail'
  detail: string
}

export interface VideoQcOutput {
  filePath: string
  fileName: string
  verdict: 'pass' | 'warn' | 'fail'
  mode: 'engine_full_qc' | 'ffprobe_fallback_qc'
  durationSec?: number
  width?: number
  height?: number
  fps?: number
  hasAudio?: boolean
  checks: VideoQcCheckItem[]
  summary: string
  raw?: unknown
}

export const videoQcTool: ToolDefinition<VideoQcInput, VideoQcOutput> = {
  toolId: 'video.qc',
  name: '成片商业质检闸门（黑帧/静音/响度/规格）',
  category: 'video',
  version: '1.0.0',
  description:
    '出片前对本地 MP4 成片执行全面质检（黑帧、静音、响度、分辨率、时长偏差），返回 pass / warn / fail 与逐项原因；若本地剪辑引擎离线，自动降级为 FFprobe 基础规格质检，确保质检闸门永不空跑。',
  requires: ['ffprobe'],
  optionalRequires: ['engine', 'ffmpeg'],
  timeoutMs: 90_000,
  maxRetries: 1,
  retryDelayMs: 600,
  fallbackStrategy: '本地剪辑引擎（9001）离线或 /xcy/qc 异常时，自动降级为 FFprobe 离线规格质检（分辨率、时长偏差、音轨与文件完整性）。',
  inputSchema: {
    filePath: {
      type: 'string',
      required: true,
      description: '要质检的本地视频绝对路径（兼容别名 path）',
    },
    expectedDurationSec: {
      type: 'number',
      description: '可选：期望时长（秒），用于检测实际成片是否明显偏短或偏长',
    },
    minWidth: {
      type: 'number',
      description: '最低短边像素要求，默认 720',
      default: 720,
    },
    requireAudio: {
      type: 'boolean',
      description: '是否要求必须包含音轨，默认 true',
      default: true,
    },
  },

  validate(raw: unknown) {
    const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
    const checked = validateReadableFile(obj.filePath || obj.path, '成片视频')
    if (!checked.ok) return checked

    const expRaw = obj.expectedDurationSec ?? obj.expected_duration
    const expectedDurationSec =
      expRaw !== undefined && Number.isFinite(Number(expRaw)) && Number(expRaw) > 0
        ? Number(expRaw)
        : undefined
    const minWidthRaw = Number(obj.minWidth ?? 720)
    const minWidth = Number.isFinite(minWidthRaw) ? Math.max(240, Math.min(2160, minWidthRaw)) : 720
    const requireAudio = obj.requireAudio === undefined ? true : Boolean(obj.requireAudio)

    return {
      ok: true,
      value: {
        filePath: checked.path,
        expectedDurationSec,
        minWidth,
        requireAudio,
      },
    }
  },

  async execute(input, ctx) {
    const vcFetch = ctx.runtime.vcFetch
    if (!vcFetch) {
      throw new ToolExecutionError('ENGINE_UNAVAILABLE', '本地剪辑引擎客户端未注入', {
        retryable: false,
      })
    }

    const r = await vcFetch('/xcy/qc', {
      path: input.filePath,
      ...(input.expectedDurationSec ? { expected_duration: input.expectedDurationSec } : {}),
    })
    if (!r.ok || r.data?.success === false) {
      throw new ToolExecutionError(
        'QC_ENGINE_FAILED',
        String(r.data?.error || r.error || `引擎质检接口返回 HTTP ${r.status}`),
        { retryable: r.status === 0 },
      )
    }

    const raw = r.data || {}
    const rawStatus = String(raw.status || raw.verdict || raw.result || 'pass').toLowerCase()
    const verdict: 'pass' | 'warn' | 'fail' =
      rawStatus === 'fail' || rawStatus === 'error'
        ? 'fail'
        : rawStatus === 'warn' || rawStatus === 'warning'
          ? 'warn'
          : 'pass'

    const checks: VideoQcCheckItem[] = Array.isArray(raw.checks)
      ? raw.checks.map((c: any) => ({
          name: String(c?.name || c?.key || '检查项'),
          status:
            c?.status === 'fail' || c?.ok === false
              ? 'fail'
              : c?.status === 'warn'
                ? 'warn'
                : 'pass',
          detail: String(c?.detail || c?.message || ''),
        }))
      : [
          {
            name: '引擎全量质检',
            status: verdict,
            detail: String(raw.summary || raw.message || `引擎返回 ${verdict}`),
          },
        ]

    return {
      data: {
        filePath: input.filePath,
        fileName: basename(input.filePath),
        verdict,
        mode: 'engine_full_qc',
        durationSec: typeof raw.duration === 'number' ? raw.duration : undefined,
        width: typeof raw.width === 'number' ? raw.width : undefined,
        height: typeof raw.height === 'number' ? raw.height : undefined,
        fps: typeof raw.fps === 'number' ? raw.fps : undefined,
        hasAudio: typeof raw.has_audio === 'boolean' ? raw.has_audio : undefined,
        checks,
        summary: String(raw.summary || `质检结论：${verdict.toUpperCase()}（${checks.length} 项检查）`),
        raw,
      },
      artifacts: [
        {
          kind: 'video',
          path: input.filePath,
          label: basename(input.filePath),
          skipVerify: true,
        },
      ],
    }
  },

  async fallback(input, primaryError) {
    const probe = await probeMediaInfo(input.filePath)
    const checks: VideoQcCheckItem[] = []

    // 1. 视频流与分辨率
    const shortEdge = Math.min(probe.width, probe.height)
    if (probe.width <= 0 || probe.height <= 0) {
      checks.push({ name: '视频画面流', status: 'fail', detail: '未检测到有效视频画面轨道' })
    } else if (shortEdge < input.minWidth) {
      checks.push({
        name: '分辨率清晰度',
        status: 'warn',
        detail: `${probe.width}×${probe.height}（短边低于 ${input.minWidth}px 商用建议值）`,
      })
    } else {
      checks.push({
        name: '分辨率清晰度',
        status: 'pass',
        detail: `${probe.width}×${probe.height} · ${Math.round(probe.fps)} fps`,
      })
    }

    // 2. 时长与偏差
    if (probe.durationSec <= 0.5) {
      checks.push({ name: '成片时长', status: 'fail', detail: `时长异常过短（${probe.durationSec.toFixed(1)}s）` })
    } else if (input.expectedDurationSec) {
      const diff = Math.abs(probe.durationSec - input.expectedDurationSec)
      const ratio = diff / input.expectedDurationSec
      checks.push({
        name: '时长偏差校验',
        status: ratio > 0.25 ? 'warn' : 'pass',
        detail: `实际 ${probe.durationSec.toFixed(1)}s vs 期望 ${input.expectedDurationSec.toFixed(1)}s（偏差 ${diff.toFixed(1)}s）`,
      })
    } else {
      checks.push({ name: '成片时长', status: 'pass', detail: `${probe.durationSec.toFixed(1)} 秒` })
    }

    // 3. 音轨完整性
    if (input.requireAudio && !probe.hasAudio) {
      checks.push({ name: '音轨检查', status: 'warn', detail: '未检测到音轨（成片无声，建议补配音或 BGM）' })
    } else {
      checks.push({ name: '音轨检查', status: 'pass', detail: probe.hasAudio ? '包含有效音轨' : '无音轨（未要求）' })
    }

    const hasFail = checks.some((c) => c.status === 'fail')
    const hasWarn = checks.some((c) => c.status === 'warn')
    const verdict: 'pass' | 'warn' | 'fail' = hasFail ? 'fail' : hasWarn ? 'warn' : 'pass'

    return {
      data: {
        filePath: input.filePath,
        fileName: basename(input.filePath),
        verdict,
        mode: 'ffprobe_fallback_qc',
        durationSec: Math.round(probe.durationSec * 100) / 100,
        width: probe.width,
        height: probe.height,
        fps: Math.round(probe.fps * 100) / 100,
        hasAudio: probe.hasAudio,
        checks,
        summary: `离线基础质检结论：${verdict.toUpperCase()}（${probe.width}×${probe.height} · ${probe.durationSec.toFixed(1)}s · ${probe.hasAudio ? '有声' : '无声'}）`,
      },
      artifacts: [
        {
          kind: 'video',
          path: input.filePath,
          label: basename(input.filePath),
          skipVerify: true,
        },
      ],
      fallbackUsed: true,
      fallbackReason: `本地引擎质检暂不可用（${primaryError.message}），已自动降级为 FFprobe 基础规格质检`,
    }
  },
}
