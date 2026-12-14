"""xcy_motion_plugin.py —— 通用动效与转场原语插件（Motion / VFX Primitives）

职责：
  - 为所有剪辑模板提供统一的缓动曲线、镜头推拉、卡片入场动效、数字滚动计数、镜头切换闪白/淡入转场；
  - 新模板只需调用标准原语，不再各自重复手写像素插值与动效数学公式。
"""

from __future__ import annotations

import math
import re

from PIL import Image


# ─────────────────────────── 缓动曲线 ───────────────────────────

def ease_out_cubic(p: float) -> float:
    t = max(0.0, min(1.0, float(p)))
    return 1.0 - (1.0 - t) ** 3


def ease_out_back(p: float, overshoot: float = 1.45) -> float:
    t = max(0.0, min(1.0, float(p)))
    c3 = overshoot + 1.0
    return 1.0 + c3 * ((t - 1.0) ** 3) + overshoot * ((t - 1.0) ** 2)


def ease_in_out_quad(p: float) -> float:
    t = max(0.0, min(1.0, float(p)))
    return 2.0 * t * t if t < 0.5 else 1.0 - ((-2.0 * t + 2.0) ** 2) / 2.0


def bob_offset(progress: float, amp: float = 7.0, cycles: float = 1.0) -> int:
    return int(round(math.sin(float(progress) * math.pi * 2.0 * cycles) * amp))


# ─────────────────────────── 镜头推拉（支持以人脸为中心锚点） ───────────────────────────

def animated_zoom_crop(
    src_img: Image.Image,
    zoom: float,
    anchor_x: int | None = None,
    anchor_y: int | None = None,
) -> Image.Image:
    """以人脸/主体锚点为中心做平滑 Ken Burns 推拉，避免推近时把人头推出画面。"""
    w, h = src_img.size
    z = max(1.0, float(zoom))
    if z <= 1.001:
        return src_img.copy()
    zw, zh = int(round(w * z)), int(round(h * z))
    zoomed = src_img.resize((zw, zh), Image.BILINEAR)
    ax = (w / 2.0) if anchor_x is None else max(w * 0.2, min(w * 0.8, float(anchor_x)))
    ay = (h / 2.0) if anchor_y is None else max(h * 0.15, min(h * 0.75, float(anchor_y)))
    left = int(round(ax * z - ax))
    top = int(round(ay * z - ay))
    left = max(0, min(zw - w, left))
    top = max(0, min(zh - h, top))
    return zoomed.crop((left, top, left + w, top + h))


# ─────────────────────────── 卡片入场与微弹动效 ───────────────────────────

def paste_animated_card(
    canvas: Image.Image,
    card_rgba: Image.Image,
    target_x: int,
    target_y: int,
    progress: float,
    mode: str = 'slide_up',
    intro_ratio: float = 0.28,
) -> None:
    """将任意 RGBA 卡片以统一动效贴入画布（slide_up / slide_right / pop）。"""
    p = min(1.0, max(0.0, float(progress) / max(0.05, intro_ratio)))
    if mode == 'pop':
        sc = max(0.72, min(1.06, 0.72 + 0.28 * ease_out_back(p, overshoot=1.1)))
        nw = max(8, int(round(card_rgba.width * sc)))
        nh = max(8, int(round(card_rgba.height * sc)))
        img = card_rgba.resize((nw, nh), Image.BILINEAR) if abs(sc - 1.0) > 0.01 else card_rgba
        px = int(target_x + (card_rgba.width - nw) // 2)
        py = int(target_y + (card_rgba.height - nh) // 2)
        canvas.paste(img, (px, py), img)
    elif mode == 'slide_right':
        dx = int(round((1.0 - ease_out_cubic(p)) * 120))
        canvas.paste(card_rgba, (target_x + dx, target_y), card_rgba)
    else:
        dy = int(round((1.0 - ease_out_cubic(p)) * 70))
        canvas.paste(card_rgba, (target_x, target_y + dy), card_rgba)


# ─────────────────────────── 数据大字滚动计数 ───────────────────────────

def format_counting_metric(metric_word: str, progress: float, roll_ratio: float = 0.30) -> str:
    """对含阿拉伯数字的指标词（如 18块 / 80% / 3.5倍）做平滑滚动增长，中文数字则原样展示。"""
    text = str(metric_word or '').strip()
    if not text or progress >= roll_ratio:
        return text
    m = re.search(r'(\d+(?:\.\d+)?)', text)
    if not m:
        return text
    raw_num = m.group(1)
    try:
        target_val = float(raw_num)
    except ValueError:
        return text
    if target_val <= 1:
        return text
    eased = ease_out_cubic(progress / max(0.05, roll_ratio))
    cur = target_val * (0.2 + 0.8 * eased)
    if '.' in raw_num:
        decimals = len(raw_num.split('.')[1])
        formatted = f'{cur:.{decimals}f}'
    else:
        formatted = str(max(1, int(round(cur))))
    return text[:m.start(1)] + formatted + text[m.end(1):]


# ─────────────────────────── 镜头切换轻闪白转场 ───────────────────────────

def apply_cut_flash(canvas: Image.Image, shot_progress: float, flash_ratio: float = 0.06, strength: float = 0.22) -> None:
    """在镜头刚切入的极短瞬间叠加轻微暖白闪光，提升节奏衔接感（不刺眼）。"""
    if shot_progress >= flash_ratio or shot_progress < 0:
        return
    alpha = int(round(255 * strength * (1.0 - shot_progress / max(0.01, flash_ratio))))
    if alpha <= 4:
        return
    overlay = Image.new('RGBA', canvas.size, (255, 250, 240, alpha))
    canvas.paste(overlay, (0, 0), overlay)
