import { readFileSync, writeFileSync } from 'node:fs'
import { extname } from 'node:path'
import { ToolExecutionError } from '../registry.js'
import type { ToolDefinition } from '../types.js'
import {
  ensureParentDir,
  expandUserPath,
  makeToolboxOutputPath,
  validateReadableFile,
} from '../utils.js'

export interface ImageGenerateInput {
  prompt: string
  model: string
  size: string
  referenceImages: string[]
  outPath: string
}

export interface ImageGenerateOutput {
  imagePath: string
  model: string
  prompt: string
  remoteUrl?: string
  usedReferenceCount: number
}

function toDataUrlIfLocal(ref: string): string {
  const s = ref.trim()
  if (/^https?:\/\//i.test(s) || /^data:image\//i.test(s)) return s
  const checked = validateReadableFile(s, '参考图')
  if (!checked.ok) {
    throw new ToolExecutionError('INVALID_REFERENCE_IMAGE', checked.message, {
      suggestion: checked.suggestion,
    })
  }
  const ext = extname(checked.path).toLowerCase().replace('.', '') || 'png'
  const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'webp' ? 'image/webp' : 'image/png'
  const b64 = readFileSync(checked.path).toString('base64')
  return `data:${mime};base64,${b64}`
}

export const imageGenerateTool: ToolDefinition<ImageGenerateInput, ImageGenerateOutput> = {
  toolId: 'image.generate',
  name: '商业文生图 / 图生图融合生成',
  category: 'image',
  version: '1.0.0',
  description:
    '调用 XiaocongAPI 生图网关（/v1/images/generations）执行文生图或带参考图的图生图/人物一致性生成，自动把本地参考图编码上传并保存成片到本地，校验文件完整性。',
  requires: ['gateway'],
  optionalRequires: [],
  timeoutMs: 120_000,
  maxRetries: 1,
  retryDelayMs: 1200,
  fallbackStrategy: '网络抖动自动重试一次；网关未配置或参考图不存在 1ms Fail-Fast 拦截。',
  inputSchema: {
    prompt: {
      type: 'string',
      required: true,
      description: '画面描述提示词',
    },
    model: {
      type: 'string',
      description: '生图模型名，默认 gpt-image-1',
      default: 'gpt-image-1',
    },
    size: {
      type: 'string',
      description: '图片尺寸，默认 1024x1024（可选 1024x1536 / 1536x1024）',
      default: '1024x1024',
    },
    referenceImages: {
      type: 'array',
      description: '可选：参考图列表（支持公网 URL、data URL 或本地图片路径）',
    },
    outPath: {
      type: 'string',
      description: '可选：输出图片绝对路径（留空自动生成）',
    },
  },

  validate(raw: unknown) {
    const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
    const prompt = String(obj.prompt || '').trim()
    if (prompt.length < 2) {
      return {
        ok: false,
        message: '请提供生图提示词（prompt）',
      }
    }
    const refs: string[] = []
    if (typeof obj.image === 'string' && obj.image.trim()) refs.push(obj.image.trim())
    if (Array.isArray(obj.referenceImages)) {
      for (const r of obj.referenceImages) {
        if (typeof r === 'string' && r.trim()) refs.push(r.trim())
      }
    }
    if (Array.isArray(obj.reference_images)) {
      for (const r of obj.reference_images) {
        if (typeof r === 'string' && r.trim()) refs.push(r.trim())
      }
    }
    const outPath = obj.outPath || obj.out_path
      ? expandUserPath(obj.outPath || obj.out_path)
      : makeToolboxOutputPath('img', 'png')

    return {
      ok: true,
      value: {
        prompt,
        model: String(obj.model || obj.model_code || 'gpt-image-1').trim() || 'gpt-image-1',
        size: String(obj.size || '1024x1024').trim() || '1024x1024',
        referenceImages: refs,
        outPath,
      },
    }
  },

  async execute(input, ctx) {
    const req = ctx.runtime.digitalHumanRequest
    if (!req) {
      throw new ToolExecutionError('GATEWAY_UNAVAILABLE', '云端生图网关未初始化', {
        suggestion: '请在设置中配置 XiaocongAPI 网关与令牌。',
      })
    }

    const encodedRefs = input.referenceImages.map(toDataUrlIfLocal)
    const body: Record<string, unknown> = {
      model: input.model,
      prompt: input.prompt,
      size: input.size,
      n: 1,
      ...(encodedRefs.length === 1 ? { image: encodedRefs[0] } : {}),
      ...(encodedRefs.length > 1 ? { reference_images: encodedRefs } : {}),
    }

    const resp = await req('POST', '/v1/images/generations', body, 90_000)
    const first = Array.isArray(resp?.data) ? resp.data[0] : resp
    const b64 = String(first?.b64_json || '').trim()
    const remoteUrl = String(first?.url || '').trim()

    ensureParentDir(input.outPath)
    if (b64) {
      writeFileSync(input.outPath, Buffer.from(b64, 'base64'))
    } else if (remoteUrl) {
      const imgRes = await fetch(remoteUrl, { signal: AbortSignal.timeout(45_000) })
      if (!imgRes.ok) {
        throw new ToolExecutionError('IMAGE_DOWNLOAD_FAILED', `图片下载失败（HTTP ${imgRes.status}）`, {
          retryable: true,
        })
      }
      writeFileSync(input.outPath, Buffer.from(await imgRes.arrayBuffer()))
    } else {
      throw new ToolExecutionError('IMAGE_EMPTY_RESPONSE', '云端生图接口未返回有效图片数据', {
        retryable: true,
      })
    }

    return {
      data: {
        imagePath: input.outPath,
        model: input.model,
        prompt: input.prompt,
        ...(remoteUrl ? { remoteUrl } : {}),
        usedReferenceCount: encodedRefs.length,
      },
      artifacts: [
        {
          kind: 'image',
          path: input.outPath,
          ...(remoteUrl ? { url: remoteUrl } : {}),
          label: 'AI 生成图片',
        },
      ],
    }
  },
}
