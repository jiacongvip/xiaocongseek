import {
  importLocalFileToPublicAssets,
  isValidCategory,
  listPublicAssetsByCategory,
  resolvePublicAssetFile,
  updatePublicAssetMeta,
  type PublicAssetCategory,
} from '../../public-assets.js'
import { ToolExecutionError } from '../registry.js'
import type { ToolDefinition } from '../types.js'
import { validateReadableFile } from '../utils.js'

export type AssetManageAction = 'list' | 'import_file' | 'update_meta'

export interface AssetManageInput {
  action: AssetManageAction
  category?: PublicAssetCategory
  sourcePath?: string
  outputName?: string
  assetId?: string
  tags?: string[]
  note?: string
}

export interface AssetManageOutput {
  action: AssetManageAction
  category?: string
  count?: number
  items?: unknown[]
  added?: unknown
  updated?: unknown
}

export const assetManageTool: ToolDefinition<AssetManageInput, AssetManageOutput> = {
  toolId: 'asset.manage',
  name: '全局公共素材库统一管理（音色/情感参考/曲库/音效/字体/空镜/贴纸）',
  category: 'video',
  version: '1.0.0',
  description:
    '统一管理全局「公共素材库」：按分类列出可用素材（list）、把本地音视频/图片/字体导入公共库并校验文件（import_file），或更新素材标签与备注（update_meta）。',
  requires: [],
  optionalRequires: [],
  timeoutMs: 30_000,
  maxRetries: 0,
  fallbackStrategy: '参数或分类非法时返回明确支持的分类列表与原因。',
  inputSchema: {
    action: {
      type: 'string',
      required: true,
      description: '执行动作：list | import_file | update_meta',
    },
    category: {
      type: 'string',
      description: '素材分类：voices | emotions | music | sfx | stickers | fonts | broll | intro_outro | presets',
      default: 'music',
    },
    sourcePath: {
      type: 'string',
      description: 'action=import_file 时必填：本地源文件绝对路径',
    },
    outputName: {
      type: 'string',
      description: 'action=import_file 时可选：入库文件名',
    },
    assetId: {
      type: 'string',
      description: 'action=update_meta 时必填：素材 ID',
    },
    tags: {
      type: 'array',
      description: '可选：标签数组',
    },
    note: {
      type: 'string',
      description: '可选：备注说明',
    },
  },

  validate(raw: unknown) {
    const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
    const action = String(obj.action || 'list').trim() as AssetManageAction
    if (!['list', 'import_file', 'update_meta'].includes(action)) {
      return {
        ok: false,
        message: `不支持的 action：${action}`,
        suggestion: 'action 必须为 list、import_file 或 update_meta。',
      }
    }

    const rawCat = String(obj.category || 'music').trim()
    if ((action === 'list' || action === 'import_file') && !isValidCategory(rawCat)) {
      return {
        ok: false,
        message: `无效的素材分类：${rawCat}`,
        suggestion: '支持分类：voices、emotions、music、sfx、stickers、fonts、broll、intro_outro、presets。',
      }
    }

    if (action === 'import_file') {
      const checked = validateReadableFile(obj.sourcePath || obj.path, '待入库素材')
      if (!checked.ok) return checked
      return {
        ok: true,
        value: {
          action,
          category: rawCat as PublicAssetCategory,
          sourcePath: checked.path,
          outputName: obj.outputName ? String(obj.outputName).trim() : undefined,
          tags: Array.isArray(obj.tags) ? obj.tags.map(String) : undefined,
          note: obj.note ? String(obj.note) : undefined,
        },
      }
    }

    if (action === 'update_meta') {
      const assetId = String(obj.assetId || obj.id || '').trim()
      if (!assetId) return { ok: false, message: 'action=update_meta 时必须传入 assetId' }
      return {
        ok: true,
        value: {
          action,
          assetId,
          tags: Array.isArray(obj.tags) ? obj.tags.map(String) : [],
          note: obj.note ? String(obj.note) : '',
        },
      }
    }

    return {
      ok: true,
      value: {
        action: 'list',
        category: rawCat as PublicAssetCategory,
      },
    }
  },

  async execute(input) {
    if (input.action === 'list') {
      const items = listPublicAssetsByCategory(input.category!)
      return {
        data: {
          action: 'list',
          category: input.category,
          count: items.length,
          items,
        },
      }
    }

    if (input.action === 'import_file') {
      try {
        const res = importLocalFileToPublicAssets({
          sourcePath: input.sourcePath!,
          category: input.category!,
          outputName: input.outputName,
          tags: input.tags,
          note: input.note,
        })
        const addedId = res?.added?.id
        const addedPath = addedId ? resolvePublicAssetFile(input.category!, addedId) : undefined
        return {
          data: {
            action: 'import_file',
            category: input.category,
            added: res.added,
            count: res.items?.length,
          },
          artifacts: addedPath
            ? [{ kind: 'file', path: addedPath, label: `入库素材（${input.category}）` }]
            : undefined,
        }
      } catch (e: any) {
        throw new ToolExecutionError('ASSET_IMPORT_FAILED', String(e?.message || '素材入库失败'), {
          retryable: false,
        })
      }
    }

    // update_meta
    const updated = updatePublicAssetMeta(input.assetId!, input.tags || [], input.note || '')
    return {
      data: {
        action: 'update_meta',
        updated,
      },
    }
  },
}
