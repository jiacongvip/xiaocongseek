import { listBgmOptions } from '../../quick-build-audio.js'
import { listPublicAssetsByCategory, extractAudioFromVideoToPublicAssets, resolvePublicAssetFile } from '../../public-assets.js'
import { sfxCatalogForAgent } from '../../sfx.js'
import { ToolExecutionError } from '../registry.js'
import type { ToolDefinition } from '../types.js'
import { validateReadableFile } from '../utils.js'

export type AudioSfxAction = 'list_sfx' | 'find_music' | 'extract_from_video'

export interface AudioSfxInput {
  action: AudioSfxAction
  query?: string
  sourcePath?: string
  category?: 'music' | 'sfx' | 'voices' | 'emotions'
  outputName?: string
  startSec?: number
  durationSec?: number
  mode?: 'full' | 'instrumental'
}

export interface AudioSfxOutput {
  action: AudioSfxAction
  count?: number
  items?: unknown[]
  recommended?: unknown
  extracted?: unknown
}

export const audioSfxTool: ToolDefinition<AudioSfxInput, AudioSfxOutput> = {
  toolId: 'audio.sfx',
  name: '音效库 / 氛围找曲 / 视频抽音',
  category: 'audio',
  version: '1.0.0',
  description:
    '合并音效目录查询（list_sfx）、按气氛关键词匹配内置与公共曲库 BGM（find_music），以及从本地视频直接抽取背景音乐或音效入公共库（extract_from_video）。',
  requires: [],
  optionalRequires: ['ffmpeg'],
  timeoutMs: 60_000,
  maxRetries: 0,
  fallbackStrategy: 'list_sfx 与 find_music 离线瞬时返回；find_music 无精确命中时自动返回内置通用曲目兜底。',
  inputSchema: {
    action: {
      type: 'string',
      required: true,
      description: '执行动作：list_sfx（音效表）| find_music（按气氛找曲）| extract_from_video（从视频提取音频入库）',
    },
    query: {
      type: 'string',
      description: 'action=find_music 时的气氛/关键词（如 热闹、稳重、轻快）',
    },
    sourcePath: {
      type: 'string',
      description: 'action=extract_from_video 时的本地视频路径',
    },
    category: {
      type: 'string',
      description: 'action=extract_from_video 时的目标库：music（默认）、sfx、voices 或 emotions',
      default: 'music',
    },
    outputName: {
      type: 'string',
      description: '可选：入库文件名',
    },
    startSec: {
      type: 'number',
      description: '可选：截取起始秒数',
    },
    durationSec: {
      type: 'number',
      description: '可选：截取时长（秒）',
    },
    mode: {
      type: 'string',
      description: '可选：full（完整）或 instrumental（去人声伴奏）',
      default: 'full',
    },
  },

  validate(raw: unknown) {
    const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
    const action = String(obj.action || 'list_sfx').trim() as AudioSfxAction
    if (!['list_sfx', 'find_music', 'extract_from_video'].includes(action)) {
      return {
        ok: false,
        message: `不支持的 action：${action}`,
        suggestion: 'action 必须为 list_sfx、find_music 或 extract_from_video。',
      }
    }

    if (action === 'extract_from_video') {
      const checked = validateReadableFile(obj.sourcePath || obj.path, '源视频')
      if (!checked.ok) return checked
      const rawCat = String(obj.category || 'music').trim()
      const cat: 'music' | 'sfx' | 'voices' | 'emotions' =
        rawCat === 'sfx' || rawCat === 'voices' || rawCat === 'emotions' ? rawCat : 'music'
      return {
        ok: true,
        value: {
          action,
          sourcePath: checked.path,
          category: cat,
          outputName: obj.outputName ? String(obj.outputName).trim() : undefined,
          startSec: obj.startSec !== undefined ? Number(obj.startSec) : undefined,
          durationSec: obj.durationSec !== undefined ? Number(obj.durationSec) : undefined,
          mode: obj.mode === 'instrumental' ? 'instrumental' : 'full',
        },
      }
    }

    return {
      ok: true,
      value: {
        action,
        query: obj.query ? String(obj.query).trim() : undefined,
      },
    }
  },

  async execute(input, ctx) {
    if (input.action === 'list_sfx') {
      const builtin = sfxCatalogForAgent()
      const pubSfx = listPublicAssetsByCategory('sfx')
      const items = [
        ...builtin.map((x) => ({ ...x, source: 'builtin' })),
        ...pubSfx.map((x) => ({
          id: x.id,
          name: x.name,
          path: resolvePublicAssetFile('sfx', x.id),
          tags: x.tags,
          source: 'public_assets',
        })),
      ]
      return {
        data: {
          action: 'list_sfx',
          count: items.length,
          items,
        },
      }
    }

    if (input.action === 'find_music') {
      const all = listBgmOptions()
      const q = String(input.query || '').toLowerCase()
      const matched = q
        ? all.filter((b) => `${b.name} ${b.note} ${b.id}`.toLowerCase().includes(q))
        : all
      const items = matched.length > 0 ? matched : all
      return {
        data: {
          action: 'find_music',
          count: items.length,
          recommended: items[0] || null,
          items,
        },
        ...(matched.length === 0 && q
          ? {
              fallbackUsed: true,
              fallbackReason: `未精确匹配「${input.query}」，已自动推荐内置通用曲库`,
            }
          : {}),
      }
    }

    // extract_from_video
    const ffmpegBin = ctx.runtime.findMediaTool?.('ffmpeg')
    if (!ffmpegBin) {
      throw new ToolExecutionError('FFMPEG_MISSING', '缺少 FFmpeg，无法从视频抽取音轨', {
        suggestion: '请打开「剪辑台 → 环境巡检」修复 FFmpeg 组件。',
      })
    }
    const res = await extractAudioFromVideoToPublicAssets({
      sourcePath: input.sourcePath!,
      category: input.category || 'music',
      outputName: input.outputName,
      startSec: input.startSec,
      durationSec: input.durationSec,
      mode: input.mode,
      ffmpegPath: ffmpegBin,
    })
    const addedId = res?.added?.id
    const addedPath = addedId ? resolvePublicAssetFile(input.category || 'music', addedId) : undefined
    return {
      data: {
        action: 'extract_from_video',
        extracted: res.added || res,
      },
      artifacts: addedPath
        ? [{ kind: 'audio', path: addedPath, label: '抽取入库音频' }]
        : undefined,
    }
  },
}
