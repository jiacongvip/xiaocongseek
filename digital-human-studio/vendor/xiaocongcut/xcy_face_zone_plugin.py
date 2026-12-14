"""xcy_face_zone_plugin.py —— 人脸与安全区构图插件（Face & Safe-Zone）

职责：
  - 基于已生成的灰度人像 Alpha 通道（或首帧快速采样）计算主体构图几何信息：
    head_top_y（头顶位置）、face_center_x / face_center_y（人脸/视线中心）、
    shoulder_y（肩线位置）、top_card_max_y（上方卡片最大安全底边）、
    subtitle_safe_y（不挡下巴与胸口重点的字幕安全中心）、pip_crop_box（圆形画中画精准裁切框）；
  - 按源视频指纹持久化缓存到 ~/.xiaocongcut/cache/face-zone-plugin/，所有剪辑模板直接复用，
    换不同站位/不同景别的数字人或实拍素材时，卡片不压头、字幕不挡嘴、画中画居中对齐人脸。
"""

from __future__ import annotations

import hashlib
import json
import os
import subprocess
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image


def _cache_dir() -> Path:
    d = Path(os.environ.get('XCY_CACHE', str(Path.home() / '.xiaocongcut' / 'cache'))) / 'face-zone-plugin'
    d.mkdir(parents=True, exist_ok=True)
    return d


def _default_zone(w: int = 1080, h: int = 1920) -> dict[str, Any]:
    return {
        'width': w,
        'height': h,
        'head_top_y': int(h * 0.14),
        'face_center_x': int(w * 0.50),
        'face_center_y': int(h * 0.30),
        'chin_y': int(h * 0.44),
        'shoulder_y': int(h * 0.52),
        'top_card_y': 220,
        'subtitle_y': 1385,
        'card_subtitle_y': 1485,
        'pip_crop': [int(w * 0.14), int(h * 0.06), int(w * 0.86), int(h * 0.52)],
        'detected': False,
    }


def _sample_mask_frames(mask_video: str, count: int = 5) -> list[np.ndarray]:
    mw, mh = 180, 320
    try:
        proc = subprocess.Popen(
            [
                'ffmpeg', '-v', 'error', '-i', mask_video,
                '-vf', f'fps=0.5,scale={mw}:{mh}',
                '-frames:v', str(count),
                '-f', 'rawvideo', '-pix_fmt', 'gray', 'pipe:1',
            ],
            stdout=subprocess.PIPE,
        )
        assert proc.stdout is not None
        fb = mw * mh
        frames: list[np.ndarray] = []
        while len(frames) < count:
            raw = proc.stdout.read(fb)
            if len(raw) < fb:
                break
            frames.append(np.frombuffer(raw, dtype=np.uint8).reshape((mh, mw)))
        proc.wait(timeout=15)
        return frames
    except Exception:
        return []


def analyze_face_safe_zone(
    video_path: str,
    mask_video: str,
    w: int = 1080,
    h: int = 1920,
) -> dict[str, Any]:
    """分析视频人像构图与安全区，结果按文件指纹缓存。"""
    try:
        st = os.stat(video_path)
        key = hashlib.sha1(f'{video_path}|{st.st_mtime_ns}|{st.st_size}|{w}x{h}|fz_v1'.encode()).hexdigest()[:16]
        cache_file = _cache_dir() / f'{key}.json'
        if cache_file.exists():
            data = json.loads(cache_file.read_text(encoding='utf8'))
            if isinstance(data, dict) and 'face_center_x' in data:
                data['from_cache'] = True
                return data
    except Exception:
        cache_file = None

    frames = _sample_mask_frames(mask_video, count=8) if (mask_video and os.path.exists(mask_video)) else []
    valid_frames = [f for f in frames if float(np.mean(f)) > 3.0]
    if not valid_frames:
        return _default_zone(w, h)

    avg_mask = np.mean(np.stack(valid_frames, axis=0).astype(np.float32), axis=0)
    mh, mw = avg_mask.shape
    fg = avg_mask > 110
    ys, xs = np.where(fg)
    if len(ys) < 60:
        return _default_zone(w, h)

    head_top_norm = float(np.percentile(ys, 1.5)) / mh
    # 头部区域近似位于主体最上方 28% 的垂直带内
    head_band_bottom = min(1.0, head_top_norm + 0.28)
    head_rows = (ys / mh >= head_top_norm) & (ys / mh <= head_band_bottom)
    if np.any(head_rows):
        face_cx_norm = float(np.median(xs[head_rows])) / mw
        face_cy_norm = float(np.percentile(ys[head_rows], 52)) / mh
        head_xs = xs[head_rows]
        head_w_norm = max(0.18, float(np.percentile(head_xs, 95) - np.percentile(head_xs, 5)) / mw)
    else:
        face_cx_norm = float(np.median(xs)) / mw
        face_cy_norm = min(0.42, head_top_norm + 0.14)
        head_w_norm = 0.28

    chin_norm = min(0.62, head_top_norm + max(0.22, head_w_norm * 0.95))
    shoulder_norm = min(0.72, chin_norm + 0.08)

    head_top_y = int(round(head_top_norm * h))
    face_cx = int(round(max(0.25, min(0.75, face_cx_norm)) * w))
    face_cy = int(round(max(0.16, min(0.50, face_cy_norm)) * h))
    chin_y = int(round(chin_norm * h))
    shoulder_y = int(round(shoulder_norm * h))

    # 字幕安全区：确保远低于下巴（>= chin_y + 240），且不低于抖音底部操作区（<= 1520）
    subtitle_y = max(1320, min(1450, max(chin_y + 300, 1380)))
    card_subtitle_y = max(subtitle_y + 70, min(1520, 1485))
    # 顶部卡片起始 Y：根据头顶高低微调，既不顶到刘海屏也不压脸
    top_card_y = max(175, min(255, int(190 + max(0, head_top_y - 260) * 0.2)))

    # 圆形画中画裁切框：严格以检测到的 face_cx / face_cy 为中心
    side = int(round(max(w * 0.52, min(w * 0.84, head_w_norm * w * 2.15))))
    half = side // 2
    crop_x0 = max(0, min(w - side, face_cx - half))
    crop_y0 = max(0, min(h - side, face_cy - int(side * 0.44)))
    pip_crop = [crop_x0, crop_y0, crop_x0 + side, crop_y0 + side]

    zone = {
        'width': w,
        'height': h,
        'head_top_y': head_top_y,
        'face_center_x': face_cx,
        'face_center_y': face_cy,
        'chin_y': chin_y,
        'shoulder_y': shoulder_y,
        'top_card_y': top_card_y,
        'subtitle_y': subtitle_y,
        'card_subtitle_y': card_subtitle_y,
        'pip_crop': pip_crop,
        'detected': True,
        'from_cache': False,
    }
    if cache_file is not None:
        try:
            cache_file.write_text(json.dumps(zone, ensure_ascii=False, indent=2), encoding='utf8')
        except Exception:
            pass
    return zone
