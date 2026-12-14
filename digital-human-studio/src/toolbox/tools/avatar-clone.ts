import { extractTaskField } from '../../quick-build-engine.js'
import { ToolExecutionError } from '../registry.js'
import type { ToolDefinition } from '../types.js'

export type AvatarCloneKind = 'avatar' | 'voice'

export interface AvatarCloneInput {
  kind: AvatarCloneKind
  name: string
  sampleUrl: string
  modelCode: string
  coverUrl?: string
  sex?: number
  language?: string
  instruction?: string
}

export interface AvatarCloneOutput {
  kind: AvatarCloneKind
  taskId: string
  name: string
  modelCode: string
  status: 'submitted'
}

export const avatarCloneTool: ToolDefinition<AvatarCloneInput, AvatarCloneOutput> = {
  toolId: 'avatar.clone',
  name: '数字人形象与声音复刻提交',
  category: 'avatar',
  version: '1.0.0',
  description:
    '合并数字人形象克隆（xdh-avatar-clone）与声音克隆（xdh-voice-clone）为单一原子入口，校验样本链接与参数后提交至 XiaocongAPI 网关并返回 taskId。',
  requires: ['gateway'],
  optionalRequires: [],
  timeoutMs: 60_000,
  maxRetries: 1,
  retryDelayMs: 1200,
  fallbackStrategy: '提交阶段网络抖动自动重试；网关未配置或样本链接格式不合法 1ms Fail-Fast。',
  inputSchema: {
    kind: {
      type: 'string',
      required: true,
      description: '克隆类型：avatar（形象克隆）| voice（声音克隆）',
    },
    name: {
      type: 'string',
      required: true,
      description: '复刻后的形象或音色名称',
    },
    sampleUrl: {
      type: 'string',
      required: true,
      description: '公网可访问的样本视频或音频 URL',
    },
    modelCode: {
      type: 'string',
      description: '上游模型档位：形象默认 VPro，声音默认 SPro',
    },
    coverUrl: {
      type: 'string',
      description: '可选（kind=avatar）：封面图 URL',
    },
    sex: {
      type: 'number',
      description: '可选（kind=avatar）：0=女 / 1=男',
    },
    language: {
      type: 'string',
      description: '可选（kind=voice）：语言代码，默认 zh',
      default: 'zh',
    },
    instruction: {
      type: 'string',
      description: '可选（kind=voice）：声音风格说明',
    },
  },

  validate(raw: unknown) {
    const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
    const kind = String(obj.kind || '').trim() as AvatarCloneKind
    if (kind !== 'avatar' && kind !== 'voice') {
      return {
        ok: false,
        message: `克隆类型 kind 必须为 avatar 或 voice，当前为：${kind || '(空)'}`,
      }
    }
    const name = String(obj.name || '').trim()
    if (!name) {
      return { ok: false, message: '请提供克隆名称（name）' }
    }
    const sampleUrl = String(obj.sampleUrl || obj.sample_url || '').trim()
    if (!/^https?:\/\//i.test(sampleUrl)) {
      return {
        ok: false,
        message: 'sampleUrl 必须是公网可访问的 http(s):// 媒体链接',
        suggestion: '请先将本地样本上传获取公网 URL 后再传入。',
      }
    }
    const defaultModel = kind === 'avatar' ? 'VPro' : 'SPro'
    return {
      ok: true,
      value: {
        kind,
        name,
        sampleUrl,
        modelCode: String(obj.modelCode || obj.model_code || defaultModel).trim() || defaultModel,
        coverUrl: obj.coverUrl || obj.cover_url ? String(obj.coverUrl || obj.cover_url).trim() : undefined,
        sex: obj.sex !== undefined ? Number(obj.sex) : undefined,
        language: obj.language ? String(obj.language).trim() : 'zh',
        instruction: obj.instruction ? String(obj.instruction).trim() : undefined,
      },
    }
  },

  async execute(input, ctx) {
    const req = ctx.runtime.digitalHumanRequest
    if (!req) {
      throw new ToolExecutionError('GATEWAY_UNAVAILABLE', '云端网关客户端未初始化', {
        suggestion: '请在设置中配置 XiaocongAPI 网关与令牌。',
      })
    }

    const model = input.kind === 'avatar' ? 'xdh-avatar-clone' : 'xdh-voice-clone'
    const body: Record<string, unknown> = {
      model,
      name: input.name,
      sample_url: input.sampleUrl,
      model_code: input.modelCode,
      ...(input.kind === 'avatar'
        ? {
            ...(input.coverUrl ? { cover_url: input.coverUrl } : {}),
            ...(input.sex !== undefined ? { sex: input.sex } : {}),
          }
        : {
            language: input.language || 'zh',
            ...(input.instruction ? { instruction: input.instruction } : {}),
          }),
    }

    const created = await req('POST', '/v1/tasks/xiaocong-digital-human', body, 30_000)
    const taskId = extractTaskField(created, ['task_id', 'taskId', 'id'])
    if (!taskId) {
      throw new ToolExecutionError(
        'CLONE_SUBMIT_FAILED',
        String(created?.error || created?.message || '克隆任务提交失败'),
        { retryable: false },
      )
    }

    return {
      data: {
        kind: input.kind,
        taskId,
        name: input.name,
        modelCode: input.modelCode,
        status: 'submitted',
      },
    }
  },
}
