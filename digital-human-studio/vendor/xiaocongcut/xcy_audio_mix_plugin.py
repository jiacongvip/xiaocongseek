"""xcy_audio_mix_plugin.py —— 音频混音与情绪配乐插件（Audio Mix, Ducking & Loudnorm）

职责：
  - 统一所有剪辑模板的最终混音链路：
    1) 人声清晰化（80Hz 高通去低频嗡嗡 + 轻量降噪 afftdn）
    2) 情绪 BGM 自动匹配 + 真正人声侧链闪避（sidechaincompress：说话自动压低 BGM，停顿柔和回升）
    3) 分镜切点转场音效（SFX）精准延迟叠加
    4) 抖音 / 视频号通用响度归一化（-14 LUFS，True Peak -1.5dB）
"""

from __future__ import annotations

import os
import shutil
import subprocess
from pathlib import Path
from typing import Any

FFMPEG = os.environ.get('XCY_FFMPEG') or shutil.which('ffmpeg') or 'ffmpeg'


def resolve_mood_bgm(
    video_path: str,
    total_dur: float,
    bgm_enabled: bool = True,
    mood: str = 'auto',
) -> str:
    if not bgm_enabled:
        return ''
    try:
        import xcy_render
        spec = {'mode': mood or 'auto', 'volume': 0.12}
        bgm_info = xcy_render._resolve_bgm(spec, Path(video_path).parent, total_dur)
        if bgm_info and bgm_info.get('path') and os.path.exists(bgm_info['path']):
            return str(bgm_info['path'])
    except Exception:
        pass
    return ''


def mix_master_audio_and_mux(
    video_only_path: str,
    voice_source_path: str,
    out_path: str,
    bgm_path: str = '',
    sfx_events: list[tuple[float, str]] | None = None,
    voice_clean: bool = True,
    ducking: bool = True,
    loudnorm: bool = True,
    bgm_volume: float = 0.14,
) -> dict[str, Any]:
    """将无声渲染画面与原声、BGM（带侧链闪避）、转场 SFX 混音并封装成片。"""
    valid_sfx = [
        (float(st), str(p))
        for st, p in (sfx_events or [])
        if p and os.path.exists(str(p)) and float(st) >= 0.35
    ][:8]
    has_bgm = bool(bgm_path and os.path.exists(bgm_path))

    cmd = [FFMPEG, '-y', '-v', 'error', '-i', video_only_path, '-i', voice_source_path]
    fc_parts: list[str] = []

    # 1. 人声链路（高通 + 轻量降噪）
    vo_chain = 'aresample=48000,highpass=f=80,afftdn=nf=-24,volume=1.08' if voice_clean else 'aresample=48000,volume=1.05'

    next_in = 2
    mix_labels: list[str] = []

    if has_bgm and ducking:
        # 把人声拆成两路：一路进主混音，一路作侧链触发器压低 BGM
        fc_parts.append(f'[1:a]{vo_chain},asplit=2[vo][vo_sc]')
        mix_labels.append('[vo]')
        cmd.extend(['-stream_loop', '-1', '-i', bgm_path])
        fc_parts.append(f'[{next_in}:a]aresample=48000,volume={bgm_volume:.2f}[bg_raw]')
        fc_parts.append(
            '[bg_raw][vo_sc]sidechaincompress=threshold=0.03:ratio=5:attack=25:release=320:makeup=1[bg_ducked]'
        )
        mix_labels.append('[bg_ducked]')
        next_in += 1
    else:
        fc_parts.append(f'[1:a]{vo_chain}[vo]')
        mix_labels.append('[vo]')
        if has_bgm:
            cmd.extend(['-stream_loop', '-1', '-i', bgm_path])
            fc_parts.append(f'[{next_in}:a]aresample=48000,volume={bgm_volume:.2f}[bg]')
            mix_labels.append('[bg]')
            next_in += 1

    # 2. 转场 SFX 精准打点
    for idx, (st_sec, spath) in enumerate(valid_sfx):
        cmd.extend(['-i', spath])
        delay_ms = max(0, int(round(st_sec * 1000)))
        fc_parts.append(f'[{next_in}:a]aresample=48000,volume=0.22,adelay={delay_ms}|{delay_ms}[sf{idx}]')
        mix_labels.append(f'[sf{idx}]')
        next_in += 1

    # 3. 混音 + 抖音/视频号标准 -14 LUFS 响度归一化
    if len(mix_labels) > 1:
        fc_parts.append(
            f"{''.join(mix_labels)}amix=inputs={len(mix_labels)}:duration=first:dropout_transition=2:normalize=0[amixed]"
        )
        final_src = '[amixed]'
    else:
        final_src = mix_labels[0]

    if loudnorm:
        fc_parts.append(f'{final_src}loudnorm=I=-14:TP=-1.5:LRA=11[aout]')
    else:
        fc_parts.append(f'{final_src}acopy[aout]')

    full_cmd = cmd + [
        '-filter_complex', ';'.join(fc_parts),
        '-map', '0:v:0', '-map', '[aout]',
        '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart',
        out_path,
    ]
    try:
        subprocess.run(full_cmd, check=True, timeout=300)
        mode = 'master_duck_loudnorm' if (has_bgm and ducking and loudnorm) else 'master_mix'
    except Exception:
        # 兜底直拷原声，确保任何环境下不因滤镜版本差异阻塞出片
        fallback_cmd = [
            FFMPEG, '-y', '-v', 'error',
            '-i', video_only_path, '-i', voice_source_path,
            '-map', '0:v:0', '-map', '1:a:0?',
            '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart',
            out_path,
        ]
        subprocess.run(fallback_cmd, check=True, timeout=180)
        mode = 'fallback_copy'

    return {
        'audio_mode': mode,
        'bgm': os.path.basename(bgm_path) if has_bgm else '',
        'sfx_count': len(valid_sfx),
        'ducking': bool(has_bgm and ducking),
        'loudnorm': bool(loudnorm),
    }
