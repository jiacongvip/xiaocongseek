import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { resolveFfmpegBin } from '../../quick-build-engine.js'
import { ToolExecutionError } from '../registry.js'
import type { ToolDefinition } from '../types.js'
import {
  ensureParentDir,
  expandUserPath,
  makeToolboxOutputPath,
  validateReadableFile,
} from '../utils.js'

const execFileAsync = promisify(execFile)

export interface VideoExtractFrameInput {
  filePath: string
  timeSec: number
  outPath: string
  format: 'jpg' | 'png'
  quality: number
}

export interface VideoExtractFrameOutput {
  videoPath: string
  imagePath: string
  timeSec: number
  format: 'jpg' | 'png'
}

async function grabFrame(
  ffmpegBin: string,
  videoPath: string,
  timeSec: number,
  outPath: string,
  format: 'jpg' | 'png',
  quality: number,
): Promise<void> {
  ensureParentDir(outPath)
  const args = [
    '-y',
    ...(timeSec > 0 ? ['-ss', timeSec.toFixed(2)] : []),
    '-i',
    videoPath,
    '-frames:v',
    '1',
    ...(format === 'jpg' ? ['-q:v', String(quality)] : []),
    outPath,
  ]
  await execFileAsync(ffmpegBin, args, { timeout: 30_000 })
}

export const videoExtractFrameTool: ToolDefinition<
  VideoExtractFrameInput,
  VideoExtractFrameOutput
> = {
  toolId: 'video.extract_frame',
  name: '视频关键帧/封面帧高清截取',
  category: 'video',
  version: '1.0.0',
  description:
    '按指定时间点从本地视频截取一帧高清 JPG/PNG 图片（用于封面参考帧、缩略图或直接兜底封面）；若指定时间越界自动回退到首帧。',
  requires: ['ffmpeg'],
  optionalRequires: ['ffprobe'],
  timeoutMs: 30_000,
  maxRetries: 1,
  retryDelayMs: 400,
  fallbackStrategy: '若指定时间点超出视频总时长或无关键帧，自动回退截取 0 秒首帧，保证必出有效图片。',
  inputSchema: {
    filePath: {
      type: 'string',
      required: true,
      description: '本地视频文件绝对路径（兼容别名 path）',
    },
    timeSec: {
      type: 'number',
      description: '截取时间点（秒），默认 1.0',
      default: 1.0,
    },
    outPath: {
      type: 'string',
      description: '可选：输出图片绝对路径；留空自动生成到 ~/.dsh/toolbox-out/',
    },
    format: {
      type: 'string',
      description: '输出图片格式：jpg（默认）或 png',
      default: 'jpg',
    },
    quality: {
      type: 'number',
      description: 'JPG 压缩质量（1-31，越小越清晰），默认 2',
      default: 2,
    },
  },

  validate(raw: unknown) {
    const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
    const checked = validateReadableFile(obj.filePath || obj.path, '视频文件')
    if (!checked.ok) return checked

    const rawFormat = String(obj.format || 'jpg').toLowerCase().trim()
    const format: 'jpg' | 'png' = rawFormat === 'png' ? 'png' : 'jpg'
    const timeSecRaw = Number(obj.timeSec ?? obj.time_sec ?? 1.0)
    const timeSec = Number.isFinite(timeSecRaw) && timeSecRaw >= 0 ? timeSecRaw : 1.0
    const qualityRaw = Number(obj.quality ?? 2)
    const quality = Number.isFinite(qualityRaw)
      ? Math.max(1, Math.min(31, Math.round(qualityRaw)))
      : 2
    const outPath = obj.outPath || obj.out_path
      ? expandUserPath(obj.outPath || obj.out_path)
      : makeToolboxOutputPath('frame', format)

    return {
      ok: true,
      value: {
        filePath: checked.path,
        timeSec,
        outPath,
        format,
        quality,
      },
    }
  },

  async execute(input, ctx) {
    const ffmpegBin = ctx.runtime.findMediaTool?.('ffmpeg') || resolveFfmpegBin()
    if (!ffmpegBin) {
      throw new ToolExecutionError('FFMPEG_MISSING', '未找到可用的 FFmpeg 可执行文件', {
        suggestion: '请打开「剪辑台 → 环境巡检」修复 FFmpeg 组件。',
      })
    }

    await grabFrame(
      ffmpegBin,
      input.filePath,
      input.timeSec,
      input.outPath,
      input.format,
      input.quality,
    )

    return {
      data: {
        videoPath: input.filePath,
        imagePath: input.outPath,
        timeSec: input.timeSec,
        format: input.format,
      },
      artifacts: [
        {
          kind: 'image',
          path: input.outPath,
          label: `视频截帧（${input.timeSec.toFixed(1)}s）`,
        },
      ],
    }
  },

  async fallback(input, _primaryError, ctx) {
    // 兜底：若目标时间点超过视频时长或编码定位失败，回退截取第 0 秒首帧
    const ffmpegBin = ctx.runtime.findMediaTool?.('ffmpeg') || resolveFfmpegBin()
    if (!ffmpegBin || input.timeSec <= 0) return null

    await grabFrame(ffmpegBin, input.filePath, 0, input.outPath, input.format, input.quality)
    return {
      data: {
        videoPath: input.filePath,
        imagePath: input.outPath,
        timeSec: 0,
        format: input.format,
      },
      artifacts: [
        {
          kind: 'image',
          path: input.outPath,
          label: '视频首帧（兜底截取）',
        },
      ],
      fallbackUsed: true,
      fallbackReason: `指定时间点 ${input.timeSec.toFixed(1)}s 无法截帧，已自动回退截取第 0 秒首帧`,
    }
  },
}
