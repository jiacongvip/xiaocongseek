import { writeFileSync } from 'node:fs'
import { ToolExecutionError } from '../registry.js'
import type { ToolDefinition } from '../types.js'
import {
  ensureParentDir,
  expandUserPath,
  makeToolboxOutputPath,
  validateReadableFile,
} from '../utils.js'
import type { VideoExtractFrameOutput } from './video-extract-frame.js'

export interface ImageCoverInput {
  prompt: string
  videoPath?: string
  timeSec: number
  size: string
  model?: string
  outPath: string
}

export interface ImageCoverOutput {
  imagePath: string
  source: 'ai_image' | 'video_frame_fallback'
  model?: string
  prompt: string
  remoteUrl?: string
}

export const imageCoverTool: ToolDefinition<ImageCoverInput, ImageCoverOutput> = {
  toolId: 'image.cover',
  name: '爆款首图/封面生成（带视频真实帧兜底）',
  category: 'image',
  version: '1.0.0',
  description:
    '根据画面提示词调用云端生图模型生成高清短视频封面图并保存到本地；若云端生图失败且传入了 videoPath，自动降级调用 video.extract_frame 截取视频高清真实帧兜底，确保永远有可用封面。',
  requires: [],
  optionalRequires: ['gateway', 'ffmpeg'],
  timeoutMs: 120_000,
  maxRetries: 1,
  retryDelayMs: 1200,
  fallbackStrategy: '云端生图不可用或失败时，若提供了 videoPath 则自动调用 video.extract_frame 截取视频高清帧作为兜底封面。',
  inputSchema: {
    prompt: {
      type: 'string',
      required: true,
      description: '封面画面描述提示词（构图、主体、光线、留白位置）',
    },
    videoPath: {
      type: 'string',
      description: '可选：对应本地视频路径（云端生图失败时自动从此视频截帧兜底）',
    },
    timeSec: {
      type: 'number',
      description: '兜底截帧时间点（秒），默认 1.5',
      default: 1.5,
    },
    size: {
      type: 'string',
      description: '生成图片尺寸，默认 1024x1536（竖版封面），可选 1536x1024 / 1024x1024',
      default: '1024x1536',
    },
    model: {
      type: 'string',
      description: '可选：指定生图模型名，默认 gpt-image-1',
    },
    outPath: {
      type: 'string',
      description: '可选：输出图片绝对路径；留空自动生成到 ~/.dsh/toolbox-out/',
    },
  },

  validate(raw: unknown) {
    const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
    const prompt = String(obj.prompt || '').trim()
    if (prompt.length < 2) {
      return {
        ok: false,
        message: '请提供封面画面提示词（prompt）',
        suggestion: '例如：「现代办公室桌面特写，暖色侧光，上方留白放标题大字，高清电影质感」。',
      }
    }

    let videoPath: string | undefined
    if (obj.videoPath || obj.video_path) {
      const checked = validateReadableFile(obj.videoPath || obj.video_path, '参考视频')
      if (!checked.ok) return checked
      videoPath = checked.path
    }

    const timeRaw = Number(obj.timeSec ?? obj.time_sec ?? 1.5)
    const timeSec = Number.isFinite(timeRaw) && timeRaw >= 0 ? timeRaw : 1.5
    const size = String(obj.size || '1024x1536').trim() || '1024x1536'
    const model = obj.model ? String(obj.model).trim() : undefined
    const outPath = obj.outPath || obj.out_path
      ? expandUserPath(obj.outPath || obj.out_path)
      : makeToolboxOutputPath('cover', 'png')

    return {
      ok: true,
      value: {
        prompt,
        videoPath,
        timeSec,
        size,
        model,
        outPath,
      },
    }
  },

  async execute(input, ctx) {
    const req = ctx.runtime.digitalHumanRequest
    if (!req) {
      throw new ToolExecutionError('GATEWAY_UNAVAILABLE', '未配置小葱云端生图网关', {
        retryable: false,
        suggestion: '请在设置中配置 XiaocongAPI 令牌，或传入 videoPath 使用本地视频截帧。',
      })
    }

    const model = input.model || 'gpt-image-1'
    const resp = await req(
      'POST',
      '/v1/images/generations',
      {
        model,
        prompt: input.prompt,
        size: input.size,
        n: 1,
      },
      90_000,
    )

    const first = Array.isArray(resp?.data) ? resp.data[0] : resp
    const b64 = String(first?.b64_json || '').trim()
    const remoteUrl = String(first?.url || '').trim()

    ensureParentDir(input.outPath)
    if (b64) {
      const buf = Buffer.from(b64, 'base64')
      writeFileSync(input.outPath, buf)
    } else if (remoteUrl) {
      const imgRes = await fetch(remoteUrl, { signal: AbortSignal.timeout(45_000) })
      if (!imgRes.ok) {
        throw new ToolExecutionError('IMAGE_DOWNLOAD_FAILED', `封面图下载失败（HTTP ${imgRes.status}）`, {
          retryable: true,
        })
      }
      const arr = await imgRes.arrayBuffer()
      writeFileSync(input.outPath, Buffer.from(arr))
    } else {
      throw new ToolExecutionError('IMAGE_EMPTY_RESPONSE', '云端生图接口未返回有效图片数据', {
        retryable: true,
      })
    }

    return {
      data: {
        imagePath: input.outPath,
        source: 'ai_image',
        model,
        prompt: input.prompt,
        ...(remoteUrl ? { remoteUrl } : {}),
      },
      artifacts: [
        {
          kind: 'image',
          path: input.outPath,
          ...(remoteUrl ? { url: remoteUrl } : {}),
          label: 'AI 生成封面图',
        },
      ],
    }
  },

  async fallback(input, primaryError, ctx) {
    if (!input.videoPath) return null
    const frameEnv = await ctx.invoke<Record<string, unknown>, VideoExtractFrameOutput>(
      'video.extract_frame',
      {
        filePath: input.videoPath,
        timeSec: input.timeSec,
        outPath: input.outPath.replace(/\.png$/i, '.jpg'),
        format: 'jpg',
      },
    )
    if (!frameEnv.ok || !frameEnv.data) return null
    return {
      data: {
        imagePath: frameEnv.data.imagePath,
        source: 'video_frame_fallback',
        prompt: input.prompt,
      },
      artifacts: [
        {
          kind: 'image',
          path: frameEnv.data.imagePath,
          label: '视频高清截帧（封面兜底）',
        },
      ],
      fallbackUsed: true,
      fallbackReason: `云端生图不可用（${primaryError.message}），已自动截取视频第 ${frameEnv.data.timeSec.toFixed(1)}s 高清帧作为封面`,
    }
  },
}
