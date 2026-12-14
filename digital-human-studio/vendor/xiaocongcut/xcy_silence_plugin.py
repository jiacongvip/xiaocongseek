"""xcy_silence_plugin.py —— 气口精剪与时间映射插件（Silence Trim & Time-Map）

职责：
  - 基于 FFmpeg silencedetect 识别口播视频中过长的空白气口（默认 > 0.42s），保留自然呼吸缓冲（0.14s）；
  - 输出紧致版视频（按文件指纹与参数缓存到 ~/.xiaocongcut/cache/silence-plugin/）；
  - 输出精确的时间映射表 `time_map`，并提供 `remap_time` / `remap_subtitles` / `remap_storyboard`，
    保证下游抠像、字幕、AI 导演分镜与新视频 100% 口型同步不漂移。
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
import subprocess
from pathlib import Path
from typing import Any

FFMPEG = os.environ.get('XCY_FFMPEG') or shutil.which('ffmpeg') or 'ffmpeg'
FFPROBE = os.environ.get('XCY_FFPROBE') or shutil.which('ffprobe') or 'ffprobe'


def _cache_dir() -> Path:
    d = Path(os.environ.get('XCY_CACHE', str(Path.home() / '.xiaocongcut' / 'cache'))) / 'silence-plugin'
    d.mkdir(parents=True, exist_ok=True)
    return d


def _probe_duration(path: str) -> float:
    try:
        out = subprocess.run(
            [FFPROBE, '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path],
            capture_output=True, text=True, timeout=20,
        )
        return float((out.stdout or '0').strip() or 0)
    except Exception:
        return 0.0


def _detect_silences(src: str, noise_db: float = -34.0, min_silence: float = 0.42) -> list[tuple[float, float]]:
    cmd = [
        FFMPEG, '-hide_banner', '-nostats', '-i', src,
        '-af', f'silencedetect=n={noise_db}dB:d={min_silence}',
        '-f', 'null', '-',
    ]
    run = subprocess.run(cmd, capture_output=True, text=True, timeout=180)
    err = run.stderr or ''
    starts = [float(x) for x in re.findall(r'silence_start:\s*([\d.]+)', err)]
    ends = [float(x) for x in re.findall(r'silence_end:\s*([\d.]+)', err)]
    spans: list[tuple[float, float]] = []
    for i, st in enumerate(starts):
        ed = ends[i] if i < len(ends) else None
        if ed is not None and ed > st:
            spans.append((st, ed))
    return spans


def remap_time(t: float, time_map: list[dict[str, float]]) -> float:
    """将原视频时间点 t 精确映射到气口精剪后的新时间轴。"""
    if not time_map:
        return max(0.0, float(t))
    val = float(t)
    for seg in time_map:
        os_, oe = seg['orig_start'], seg['orig_end']
        ns, ne = seg['new_start'], seg['new_end']
        if val <= os_:
            return round(ns, 3)
        if os_ <= val <= oe:
            return round(ns + (val - os_), 3)
    return round(time_map[-1]['new_end'], 3)


def remap_subtitles(
    subtitle_items: list[dict[str, Any]],
    time_map: list[dict[str, float]],
) -> list[dict[str, Any]]:
    if not time_map or not subtitle_items:
        return subtitle_items
    out: list[dict[str, Any]] = []
    for item in subtitle_items:
        ns = remap_time(float(item.get('start', 0)), time_map)
        ne = remap_time(float(item.get('end', 0)), time_map)
        if ne <= ns + 0.12:
            ne = round(ns + 0.25, 3)
        out.append({**item, 'start': ns, 'end': ne})
    return out


def remap_storyboard(
    storyboard: dict[str, Any] | None,
    time_map: list[dict[str, float]],
    new_duration: float,
) -> dict[str, Any] | None:
    if not storyboard or not time_map:
        return storyboard
    raw_shots = storyboard.get('shots')
    if not isinstance(raw_shots, list) or not raw_shots:
        return storyboard
    remapped: list[dict[str, Any]] = []
    for i, sh in enumerate(raw_shots):
        ns = 0.0 if i == 0 else remap_time(float(sh.get('start', 0)), time_map)
        ne = new_duration if i == len(raw_shots) - 1 else remap_time(float(sh.get('end', 0)), time_map)
        if ne <= ns + 0.35:
            ne = round(min(new_duration, ns + 0.5), 3)
        remapped.append({**sh, 'start': round(ns, 3), 'end': round(ne, 3)})
    return {**storyboard, 'durationSec': round(new_duration, 3), 'shots': remapped}


def trim_silences(
    src: str,
    noise_db: float = -34.0,
    min_silence: float = 0.42,
    pad: float = 0.14,
) -> dict[str, Any]:
    """裁剪视频中的过长空白气口并返回新视频路径与时间映射表。"""
    dur = _probe_duration(src)
    if dur <= 2.0:
        return {'path': src, 'trimmed': False, 'orig_duration': dur, 'new_duration': dur, 'saved_sec': 0.0, 'time_map': []}

    st = os.stat(src)
    key = hashlib.sha1(f'{src}|{st.st_mtime_ns}|{st.st_size}|{noise_db}|{min_silence}|{pad}|sil_v1'.encode()).hexdigest()[:16]
    out_mp4 = _cache_dir() / f'{key}.mp4'
    out_meta = _cache_dir() / f'{key}.json'
    if out_mp4.exists() and out_mp4.stat().st_size > 1024 and out_meta.exists():
        try:
            meta = json.loads(out_meta.read_text(encoding='utf8'))
            meta['path'] = str(out_mp4)
            meta['from_cache'] = True
            return meta
        except Exception:
            pass

    silences = _detect_silences(src, noise_db=noise_db, min_silence=min_silence)
    if not silences:
        return {'path': src, 'trimmed': False, 'orig_duration': dur, 'new_duration': dur, 'saved_sec': 0.0, 'time_map': []}

    # 构建保留区间：每个静音段两端各保留 pad 秒，避免吞字
    keep: list[tuple[float, float]] = []
    cursor = 0.0
    for s_start, s_end in silences:
        cut_start = s_start + pad
        cut_end = s_end - pad
        if cut_end <= cut_start + 0.12:
            continue
        if cut_start > cursor + 0.05:
            keep.append((cursor, min(dur, cut_start)))
        cursor = max(cursor, min(dur, cut_end))
    if dur - cursor > 0.05:
        keep.append((cursor, dur))

    if len(keep) <= 1 and (keep and (keep[0][1] - keep[0][0]) >= dur - 0.25):
        return {'path': src, 'trimmed': False, 'orig_duration': dur, 'new_duration': dur, 'saved_sec': 0.0, 'time_map': []}

    # 限制最多 35 段，避免 filter_complex 过长
    if len(keep) > 35:
        return {'path': src, 'trimmed': False, 'orig_duration': dur, 'new_duration': dur, 'saved_sec': 0.0, 'time_map': []}

    time_map: list[dict[str, float]] = []
    new_cursor = 0.0
    fc_parts: list[str] = []
    concat_inputs: list[str] = []
    for idx, (ks, ke) in enumerate(keep):
        seg_dur = ke - ks
        time_map.append({
            'orig_start': round(ks, 3),
            'orig_end': round(ke, 3),
            'new_start': round(new_cursor, 3),
            'new_end': round(new_cursor + seg_dur, 3),
        })
        new_cursor += seg_dur
        fc_parts.append(f'[0:v]trim=start={ks:.3f}:end={ke:.3f},setpts=PTS-STARTPTS[v{idx}]')
        fc_parts.append(f'[0:a]atrim=start={ks:.3f}:end={ke:.3f},asetpts=PTS-STARTPTS[a{idx}]')
        concat_inputs.append(f'[v{idx}][a{idx}]')

    fc_parts.append(f"{''.join(concat_inputs)}concat=n={len(keep)}:v=1:a=1[vout][aout]")
    tmp_out = str(out_mp4) + '.tmp.mp4'
    cmd = [
        FFMPEG, '-y', '-v', 'error', '-i', src,
        '-filter_complex', ';'.join(fc_parts),
        '-map', '[vout]', '-map', '[aout]',
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p',
        '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart',
        tmp_out,
    ]
    try:
        subprocess.run(cmd, check=True, timeout=300)
        os.replace(tmp_out, out_mp4)
    except Exception:
        if os.path.exists(tmp_out):
            try:
                os.remove(tmp_out)
            except OSError:
                pass
        return {'path': src, 'trimmed': False, 'orig_duration': dur, 'new_duration': dur, 'saved_sec': 0.0, 'time_map': []}

    saved = round(max(0.0, dur - new_cursor), 2)
    meta = {
        'path': str(out_mp4),
        'trimmed': True,
        'orig_duration': round(dur, 3),
        'new_duration': round(new_cursor, 3),
        'saved_sec': saved,
        'segments_kept': len(keep),
        'time_map': time_map,
        'from_cache': False,
    }
    try:
        out_meta.write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding='utf8')
    except Exception:
        pass
    return meta
