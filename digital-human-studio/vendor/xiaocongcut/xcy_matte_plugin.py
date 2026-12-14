"""xcy_matte_plugin.py —— 通用视觉抠像插件（人像 Alpha 通道生成与跨模板缓存）

职责：
  - 为任意声明 `needsMatte: true` 的剪辑模板提供独立、可复用的整段人像灰度 Alpha 通道视频；
  - 按「源视频路径 + mtime + 文件大小 + 模型名」生成指纹并持久化到磁盘缓存；
  - 自动兼容历史 `collage-alpha/` 缓存目录，确保已抠过像的数字人视频 0 耗时秒复用；
  - 隔帧 U2Net 推理 + FFmpeg 管道零散帧落盘，兼顾速度与边缘平滑度。
"""

from __future__ import annotations

import hashlib
import os
import subprocess
import threading
from pathlib import Path
from typing import Callable

from PIL import Image

import xcy_matte as MATTE


def _cache_root() -> Path:
    return Path(os.environ.get('XCY_CACHE', str(Path.home() / '.xiaocongcut' / 'cache')))


def _matte_plugin_dir() -> Path:
    d = _cache_root() / 'matte-plugin'
    d.mkdir(parents=True, exist_ok=True)
    return d


def _legacy_collage_alpha_dir() -> Path:
    return _cache_root() / 'collage-alpha'


def get_matte_cache_key(src: str, model: str = 'u2net') -> str:
    st = os.stat(src)
    return hashlib.sha1(f'{src}|{st.st_mtime_ns}|{st.st_size}|{model}|matte_plugin_v1'.encode()).hexdigest()[:16]


def _get_legacy_collage_key(src: str) -> str:
    st = os.stat(src)
    return hashlib.sha1(f'{src}|{st.st_mtime_ns}|{st.st_size}|collage_mask_v1'.encode()).hexdigest()[:16]


def _merge_ranges(
    ranges: list[tuple[float, float]] | None,
    pad: float = 0.25,
) -> list[tuple[float, float]]:
    if not ranges:
        return []
    cleaned = sorted(
        (max(0.0, float(s) - pad), max(0.0, float(e) + pad))
        for s, e in ranges
        if float(e) > float(s)
    )
    if not cleaned:
        return []
    merged: list[tuple[float, float]] = [cleaned[0]]
    for s, e in cleaned[1:]:
        ps, pe = merged[-1]
        if s <= pe + 0.05:
            merged[-1] = (ps, max(pe, e))
        else:
            merged.append((s, e))
    return merged


def _in_ranges(t: float, ranges: list[tuple[float, float]]) -> bool:
    for s, e in ranges:
        if s <= t <= e:
            return True
    return False


def ensure_alpha_mask_video(
    src: str,
    fps: float,
    model: str = 'u2net',
    on_progress: Callable[[float], None] | None = None,
    cancel_flag: threading.Event | None = None,
    active_ranges: list[tuple[float, float]] | None = None,
    frame_step: int = 3,
) -> str:
    """计算并缓存人像灰度 Alpha 掩码视频（支持按需分段抠像 + 跨模板复用 0 耗时）。"""
    full_key = get_matte_cache_key(src, model=model)
    full_mask_path = _matte_plugin_dir() / f'{full_key}.mp4'
    if full_mask_path.exists() and full_mask_path.stat().st_size > 1024:
        if on_progress:
            on_progress(0.45)
        return str(full_mask_path)

    # 兼容旧版 collage-alpha 缓存，避免对同一条视频重复抠像
    if model == 'u2net':
        legacy_path = _legacy_collage_alpha_dir() / f'{_get_legacy_collage_key(src)}.mp4'
        if legacy_path.exists() and legacy_path.stat().st_size > 1024:
            if on_progress:
                on_progress(0.45)
            return str(legacy_path)

    step = max(1, int(frame_step or 2))
    merged_ranges = _merge_ranges(active_ranges, pad=0.25) if active_ranges is not None else None
    if merged_ranges is not None:
        range_sig = ';'.join(f'{s:.1f}-{e:.1f}' for s, e in merged_ranges)
        st = os.stat(src)
        seg_key = hashlib.sha1(
            f'{src}|{st.st_mtime_ns}|{st.st_size}|{model}|step={step}|{range_sig}|matte_seg_v2'.encode()
        ).hexdigest()[:16]
        mask_path = _matte_plugin_dir() / f'{seg_key}.mp4'
        if mask_path.exists() and mask_path.stat().st_size > 1024:
            if on_progress:
                on_progress(0.45)
            return str(mask_path)
    else:
        mask_path = full_mask_path

    sess, inp_name = MATTE._load_model(model)
    mw, mh = 320, 568
    dec = subprocess.Popen(
        [
            'ffmpeg', '-v', 'error', '-i', src,
            '-vf', f'scale={mw}:{mh}:force_original_aspect_ratio=increase,crop={mw}:{mh}',
            '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1',
        ],
        stdout=subprocess.PIPE,
    )
    tmp_out = str(mask_path) + '.tmp.mp4'
    enc = subprocess.Popen(
        [
            'ffmpeg', '-y', '-v', 'error',
            '-f', 'rawvideo', '-pix_fmt', 'gray', '-s', f'{mw}x{mh}', '-r', f'{fps:.6f}', '-i', 'pipe:0',
            '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '18', '-pix_fmt', 'yuv420p', tmp_out,
        ],
        stdin=subprocess.PIPE,
    )
    frame_bytes = mw * mh * 3
    dur = MATTE.probe(src)[3] or 15.0
    est_frames = max(1, int(round(dur * fps)))
    idx = 0
    active_idx = 0
    in_active = False
    zero_alpha = b'\x00' * (mw * mh)
    last_alpha = zero_alpha
    try:
        assert dec.stdout is not None and enc.stdin is not None
        while True:
            if cancel_flag and cancel_flag.is_set():
                raise RuntimeError('已取消剪辑')
            raw = dec.stdout.read(frame_bytes)
            if len(raw) < frame_bytes:
                break
            t = idx / fps
            need_matte = True if merged_ranges is None else _in_ranges(t, merged_ranges)
            if need_matte:
                if (not in_active) or (active_idx % step == 0):
                    img = Image.frombytes('RGB', (mw, mh), raw)
                    last_alpha = MATTE._cut_person_mask(img, sess, inp_name).tobytes()
                enc.stdin.write(last_alpha)
                active_idx += 1
                in_active = True
            else:
                enc.stdin.write(zero_alpha)
                in_active = False
            idx += 1
            if on_progress and idx % 10 == 0:
                on_progress(min(0.45, (idx / est_frames) * 0.45))
        enc.stdin.close()
        enc.wait(timeout=30)
        dec.wait(timeout=10)
        os.replace(tmp_out, mask_path)
    finally:
        for p in (dec, enc):
            if p.poll() is None:
                p.kill()
        if os.path.exists(tmp_out):
            try:
                os.remove(tmp_out)
            except OSError:
                pass
    return str(mask_path)
