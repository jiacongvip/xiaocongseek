import { basename } from 'node:path'
import { probeMediaInfo } from '../../quick-build-engine.js'
import { ToolExecutionError } from '../registry.js'
import type { ToolDefinition } from '../types.js'
import { validateReadableFile } from '../utils.js'

export interface VideoProbeInput {
  filePath: string
  fileSizeBytes: number
}

export interface VideoProbeOutput {
  filePath: string
  fileName: string
  fileSizeBytes: number
  durationSec: number
  width: number
  height: number
  fps: number
  hasAudio: boolean
  orientation: 'portrait' | 'landscape' | 'square'
  aspectRatioLabel: string
}

export const videoProbeTool: ToolDefinition<VideoProbeInput, VideoProbeOutput> = {
  toolId: 'video.probe',
  name: '音视频基础规格精准探测',
  category: 'video',
  version: '1.0.0',
  description:
    '使用本机 FFprobe 快速探测视频或音频的时长、分辨率、帧率、音轨与画幅方向，供剪辑、拆解与质检前置判断使用。',
  requires: ['ffprobe'],
  optionalRequires: [],
  timeoutMs: 20_000,
  maxRetries: 1,
  retryDelayMs: 400,
  fallbackStrategy: '无法解析媒体流时返回明确错误码与格式排查建议，不返回虚假规格。',
  inputSchema: {
    filePath: {
      type: 'string',
      required: true,
      description: '本地音视频文件绝对路径（兼容别名 path，支持 ~ 开头）',
    },
  },

  validate(raw: unknown) {
    const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
    const checked = validateReadableFile(obj.filePath || obj.path, '音视频文件')
    if (!checked.ok) return checked
    return {
      ok: true,
      value: {
        filePath: checked.path,
        fileSizeBytes: checked.sizeBytes,
      },
    }
  },

  async execute(input) {
    const info = await probeMediaInfo(input.filePath)
    if (info.durationSec <= 0 && info.width <= 0 && !info.hasAudio) {
      throw new ToolExecutionError(
        'UNREADABLE_MEDIA',
        `无法从文件中识别有效音视频流：${basename(input.filePath)}`,
        {
          retryable: false,
          suggestion: '请确认文件未损坏，或使用标准 MP4 / MOV / MP3 / WAV 格式。',
        },
      )
    }

    const orientation: VideoProbeOutput['orientation'] =
      info.width > info.height ? 'landscape' : info.width < info.height ? 'portrait' : 'square'
    const aspectRatioLabel =
      info.width <= 0 || info.height <= 0
        ? '纯音频'
        : orientation === 'portrait'
          ? '9:16 竖屏'
          : orientation === 'landscape'
            ? '16:9 横屏'
            : '1:1 方屏'

    return {
      data: {
        filePath: input.filePath,
        fileName: basename(input.filePath),
        fileSizeBytes: input.fileSizeBytes,
        durationSec: Math.round(info.durationSec * 100) / 100,
        width: info.width,
        height: info.height,
        fps: Math.round(info.fps * 100) / 100,
        hasAudio: info.hasAudio,
        orientation,
        aspectRatioLabel,
      },
      artifacts: [
        {
          kind: info.width > 0 ? 'video' : 'audio',
          path: input.filePath,
          label: basename(input.filePath),
          skipVerify: true,
        },
      ],
    }
  },
}
