import { loadHotResearchTasks, getHotResearchTask } from '../../douyin-hot.js'
import { checkDouyinIndexAuth, loadDouyinIndex } from '../../douyin-index.js'
import { ToolExecutionError } from '../registry.js'
import type { ToolDefinition } from '../types.js'

export type ResearchHotAction = 'list_tasks' | 'get_task' | 'douyin_index_status' | 'douyin_index_cache'

export interface ResearchHotInput {
  action: ResearchHotAction
  spaceId: string
  taskId?: string
}

export interface ResearchHotOutput {
  action: ResearchHotAction
  spaceId: string
  data: unknown
}

export const researchHotTool: ToolDefinition<ResearchHotInput, ResearchHotOutput> = {
  toolId: 'research.hot',
  name: '抖音热点调研与指数查询（读库/鉴权）',
  category: 'publish',
  version: '1.0.0',
  description:
    '统一查询当前公司空间的抖音热点中心历史调研任务（list_tasks / get_task）、抖音指数本地缓存快照（douyin_index_cache）以及创作者中心登录态健康度（douyin_index_status）。',
  requires: [],
  optionalRequires: ['crawler'],
  timeoutMs: 30_000,
  maxRetries: 0,
  fallbackStrategy: '纯本地缓存与鉴权状态读取，零网络阻塞，瞬时返回结果。',
  inputSchema: {
    action: {
      type: 'string',
      required: true,
      description: '执行动作：list_tasks | get_task | douyin_index_status | douyin_index_cache',
    },
    spaceId: {
      type: 'string',
      description: '公司空间 ID，默认 default',
      default: 'default',
    },
    taskId: {
      type: 'string',
      description: 'action=get_task 时必填：调研任务 ID',
    },
  },

  validate(raw: unknown) {
    const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
    const action = String(obj.action || 'list_tasks').trim() as ResearchHotAction
    if (!['list_tasks', 'get_task', 'douyin_index_status', 'douyin_index_cache'].includes(action)) {
      return {
        ok: false,
        message: `不支持的 action：${action}`,
        suggestion: 'action 必须为 list_tasks、get_task、douyin_index_status 或 douyin_index_cache。',
      }
    }
    const spaceId = String(obj.spaceId || obj.space_id || 'default').trim() || 'default'
    if (action === 'get_task') {
      const taskId = String(obj.taskId || obj.task_id || '').trim()
      if (!taskId) return { ok: false, message: 'action=get_task 时必须提供 taskId' }
      return { ok: true, value: { action, spaceId, taskId } }
    }
    return { ok: true, value: { action, spaceId } }
  },

  async execute(input) {
    if (input.action === 'list_tasks') {
      const tasks = loadHotResearchTasks(input.spaceId)
      return {
        data: {
          action: 'list_tasks',
          spaceId: input.spaceId,
          data: {
            count: tasks.length,
            tasks: tasks.map((t) => ({
              id: t.id,
              status: t.status,
              keywords: t.keywords,
              createdAt: t.createdAt,
            })),
          },
        },
      }
    }

    if (input.action === 'get_task') {
      const task = getHotResearchTask(input.spaceId, input.taskId!)
      if (!task) {
        throw new ToolExecutionError('HOT_TASK_NOT_FOUND', `找不到热点调研任务：${input.taskId}`, {
          suggestion: '请先调用 list_tasks 获取有效任务 ID。',
        })
      }
      return {
        data: {
          action: 'get_task',
          spaceId: input.spaceId,
          data: task,
        },
      }
    }

    if (input.action === 'douyin_index_status') {
      const auth = checkDouyinIndexAuth()
      return {
        data: {
          action: 'douyin_index_status',
          spaceId: input.spaceId,
          data: auth,
        },
      }
    }

    // douyin_index_cache
    const snap = loadDouyinIndex(input.spaceId)
    return {
      data: {
        action: 'douyin_index_cache',
        spaceId: input.spaceId,
        data: snap,
      },
    }
  },
}
