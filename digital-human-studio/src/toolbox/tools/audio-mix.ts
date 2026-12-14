import { copyFileSync, existsSync } from 'node:fs'
import {
  mixVoiceAndBgm,
  muxVideoAndAudio,
  prepareBgmOnlyAudio,
  resolveBgmFileById,
  synthesizeFallbackAmbientBgm,
} from '../../quick-build-audio.js'
import { ToolExecutionError } from '../registry.js'
import type { ToolDefinition } from '../types.js'
import {
  ensureParentDir,
  expandUserPath,
  makeToolboxOutputPath,
  validateReadableFile,
} from '../utils.js'

export type AudioMixMode = 'bgm_only' | 'voice_with_bgm' | 'mux'

export interface AudioMixInput {
  mode: AudioMixMode
  voicePath?: string
  bgmPath?: string
  bgmId?: string
  videoPath?: string
  audioPath?: string
  durationSec: number
  bgmVolume: number
  outPath: string
}

export interface AudioMixOutput {
  mode: AudioMixMode
  outPath: string
  bgmSource?: string
  durationSec?: number
}

export const audioMixTool: ToolDefinition<AudioMixInput, AudioMixOutput> = {
  toolId: 'audio.mix',
  name: '商业级混音 / BGM 准备 / 音画合流',
  category: 'audio',
  version: '1.0.0',
  description:
    '支持三种音频处理模式：bgm_only（按时长循环并淡入淡出 BGM）、voice_with_bgm（人声主轨 + 自动压低 BGM 混音）、mux（视频轨与音轨无损合流）。内置环境音兜底与纯人声降级，绝不输出无声成片。',
  requires: ['ffmpeg'],
  optionalRequires: [],
  timeoutMs: 120_000,
  maxRetries: 1,
  retryDelayMs: 500,
  fallbackStrategy:
    '1) bgm_only 模式下若指定曲目缺失或损坏，自动合成柔和环境音轨兜底；2) voice_with_bgm 模式下若 BGM 混音失败，自动降级保留清晰纯人声轨。',
  inputSchema: {
    mode: {
      type: 'string',
      required: true,
      description: '处理模式：bgm_only | voice_with_bgm | mux',
    },
    voicePath: {
      type: 'string',
      description: '人声配音文件路径（voice_with_bgm 模式必填）',
    },
    bgmPath: {
      type: 'string',
      description: '背景音乐本地路径（bgm_only / voice_with_bgm 可选，与 bgmId 二选一）',
    },
    bgmId: {
      type: 'string',
      description: '本机曲库 BGM ID（如 lively / steady / shelf:xxx）',
    },
    videoPath: {
      type: 'string',
      description: '视频文件路径（mux 模式必填）',
    },
    audioPath: {
      type: 'string',
      description: '音频文件路径（mux 模式必填）',
    },
    durationSec: {
      type: 'number',
      description: 'bgm_only 模式目标时长（秒），默认 30',
      default: 30,
    },
    bgmVolume: {
      type: 'number',
      description: 'BGM 音量比例（voice_with_bgm 建议 0.12-0.25，bgm_only 建议 0.45-0.7）',
    },
    outPath: {
      type: 'string',
      description: '可选：输出文件路径；留空自动生成到 ~/.dsh/toolbox-out/',
    },
  },

  validate(raw: unknown) {
    const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
    const mode = String(obj.mode || '').trim() as AudioMixMode
    if (!['bgm_only', 'voice_with_bgm', 'mux'].includes(mode)) {
      return {
        ok: false,
        message: `不支持的混音模式：${mode || '(空)'}`,
        suggestion: 'mode 必须为 bgm_only、voice_with_bgm 或 mux。',
      }
    }

    let bgmPath = expandUserPath(obj.bgmPath || obj.bgm_path)
    const bgmId = String(obj.bgmId || obj.bgm_id || '').trim()
    if (!bgmPath && bgmId) {
      const resolved = resolveBgmFileById(bgmId)
      if (resolved?.path) bgmPath = resolved.path
    }

    let voicePath: string | undefined
    let videoPath: string | undefined
    let audioPath: string | undefined

    if (mode === 'voice_with_bgm') {
      const vc = validateReadableFile(obj.voicePath || obj.voice_path, '人声配音文件')
      if (!vc.ok) return vc
      voicePath = vc.path
    }

    if (mode === 'mux') {
      const vid = validateReadableFile(obj.videoPath || obj.video_path, '视频文件')
      if (!vid.ok) return vid
      const aud = validateReadableFile(obj.audioPath || obj.audio_path, '音频文件')
      if (!aud.ok) return aud
      videoPath = vid.path
      audioPath = aud.path
    }

    const durationRaw = Number(obj.durationSec ?? obj.duration_sec ?? 30)
    const durationSec = Number.isFinite(durationRaw) ? Math.max(4, Math.min(600, durationRaw)) : 30
    const volRaw = Number(obj.bgmVolume ?? obj.bgm_volume)
    const bgmVolume = Number.isFinite(volRaw)
      ? volRaw
      : mode === 'bgm_only'
        ? 0.55
        : 0.16

    const ext = mode === 'mux' ? 'mp4' : 'm4a'
    const outPath = obj.outPath || obj.out_path
      ? expandUserPath(obj.outPath || obj.out_path)
      : makeToolboxOutputPath(`audio-${mode}`, ext)

    return {
      ok: true,
      value: {
        mode,
        voicePath,
        bgmPath: bgmPath || undefined,
        bgmId: bgmId || undefined,
        videoPath,
        audioPath,
        durationSec,
        bgmVolume,
        outPath,
      },
    }
  },

  async execute(input) {
    ensureParentDir(input.outPath)

    if (input.mode === 'bgm_only') {
      if (!input.bgmPath || !existsSync(input.bgmPath)) {
        throw new ToolExecutionError(
          'BGM_NOT_FOUND',
          `找不到指定的背景音乐文件${input.bgmId ? `（${input.bgmId}）` : ''}`,
          { retryable: false },
        )
      }
      const ok = await prepareBgmOnlyAudio(
        input.bgmPath,
        input.durationSec,
        input.bgmVolume,
        input.outPath,
      )
      if (!ok) {
        throw new ToolExecutionError('BGM_PREPARE_FAILED', '背景音乐裁剪与淡入淡出处理失败', {
          retryable: true,
        })
      }
      return {
        data: {
          mode: 'bgm_only',
          outPath: input.outPath,
          bgmSource: input.bgmId || input.bgmPath,
          durationSec: input.durationSec,
        },
        artifacts: [{ kind: 'audio', path: input.outPath, label: '处理后 BGM 音轨' }],
      }
    }

    if (input.mode === 'voice_with_bgm') {
      if (!input.bgmPath || !existsSync(input.bgmPath)) {
        throw new ToolExecutionError(
          'BGM_NOT_FOUND',
          `找不到指定的背景音乐文件${input.bgmId ? `（${input.bgmId}）` : ''}`,
          { retryable: false },
        )
      }
      const ok = await mixVoiceAndBgm(
        input.voicePath!,
        input.bgmPath,
        input.bgmVolume,
        input.outPath,
      )
      if (!ok) {
        throw new ToolExecutionError('AUDIO_MIX_FAILED', '人声与 BGM 混音失败', {
          retryable: true,
        })
      }
      return {
        data: {
          mode: 'voice_with_bgm',
          outPath: input.outPath,
          bgmSource: input.bgmId || input.bgmPath,
        },
        artifacts: [{ kind: 'audio', path: input.outPath, label: '人声 + BGM 混音轨' }],
      }
    }

    // mux 模式
    const ok = await muxVideoAndAudio(input.videoPath!, input.audioPath!, input.outPath)
    if (!ok) {
      throw new ToolExecutionError('AUDIO_MUX_FAILED', '视频轨与音频轨合流失败', {
        retryable: true,
        suggestion: '请检查视频和音频编码是否兼容（推荐 H.264 + AAC/MP3）。',
      })
    }
    return {
      data: {
        mode: 'mux',
        outPath: input.outPath,
      },
      artifacts: [{ kind: 'video', path: input.outPath, label: '音画合流成片' }],
    }
  },

  async fallback(input, primaryError) {
    ensureParentDir(input.outPath)

    if (input.mode === 'bgm_only') {
      const ok = await synthesizeFallbackAmbientBgm(input.durationSec, input.outPath)
      if (!ok) return null
      return {
        data: {
          mode: 'bgm_only',
          outPath: input.outPath,
          bgmSource: 'ambient-fallback',
          durationSec: input.durationSec,
        },
        artifacts: [{ kind: 'audio', path: input.outPath, label: '兜底环境背景音轨' }],
        fallbackUsed: true,
        fallbackReason: `指定 BGM 不可用（${primaryError.message}），已自动合成柔和环境背景乐兜底`,
      }
    }

    if (input.mode === 'voice_with_bgm' && input.voicePath && existsSync(input.voicePath)) {
      copyFileSync(input.voicePath, input.outPath)
      return {
        data: {
          mode: 'voice_with_bgm',
          outPath: input.outPath,
          bgmSource: 'voice-only-fallback',
        },
        artifacts: [{ kind: 'audio', path: input.outPath, label: '纯人声轨（BGM 降级）' }],
        fallbackUsed: true,
        fallbackReason: `BGM 混音失败（${primaryError.message}），已自动降级保留清晰纯人声轨`,
      }
    }

    return null
  },
}
