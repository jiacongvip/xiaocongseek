"""xcy_collage.py —— 大V混剪 / 裂纸拼贴志（Mixed-Media Collage）渲染引擎

对标热门大V口播混剪风格：
  1. hook_sticker   — 虚化背景 + 粗米白描边贴纸人像 + 发光灯泡/手绘感叹号贴纸
  2. hollow_behind  — 暗调背景 + 人物背后超大镂空描边字（人像自然遮挡文字）
  3. paper_vertical — 揉皱纸张底纹 + 左侧竖排浅灰大字 + 黄底荧光条/黑底胶囊 + 卡片 + 右上角圆形人像画中画
  4. halftone_torn  — 半调网点撕纸底板 + 左侧人物黑白重影 + 右侧彩色描边贴纸人像 + 红叉贴纸
  5. beige_cards    — 暖米白底 + 右下角描边贴纸人像 + 左侧信息卡片堆叠滑入 + 高亮标签
  6. studio_clean   — 原景清晰人像 + 轻微推拉 + 重点金句爆发 + 干净底部字幕

所有帧与原视频严格 1:1 同帧率输出，音画与字幕 100% 精准同步；
人像抠像结果按文件指纹自动缓存，二次换模板或微调字幕无需重复抠像。
"""

from __future__ import annotations

import hashlib
import math
import os
import re
import subprocess
import sys
import tempfile
import threading
import time
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Any, Callable

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFilter, ImageFont

import xcy_matte as MATTE
import xcy_matte_plugin as MATTE_PLUGIN
import xcy_silence_plugin as SILENCE_PLUGIN
import xcy_face_zone_plugin as FACE_ZONE_PLUGIN
import xcy_motion_plugin as MOTION_PLUGIN
import xcy_audio_mix_plugin as AUDIO_MIX_PLUGIN
import xcy_qc_plugin as QC_PLUGIN

HERE = Path(__file__).resolve().parent
FONTS_DIR = HERE / 'fonts'

W, H = 1080, 1920

_MATTE_LAYOUTS = frozenset({
    'hook_sticker', 'chapter_card', 'data_metric', 'material_showcase',
    'broll_ambient', 'hollow_behind', 'warning_split', 'halftone_torn', 'beige_cards',
})
_BLUR_BG_LAYOUTS = frozenset({
    'hook_sticker', 'data_metric', 'broll_ambient', 'hollow_behind',
    'pip_circle_top', 'pip_dual_circle', 'pip_square_bottom',
    'pip_split_top_person', 'pip_frosted_corner', 'pip_split_top_content',
})

_SELECTED_VIDEO_ENCODER: tuple[str, list[str]] | None = None


def _pick_video_encoder() -> tuple[str, list[str]]:
    """跨平台自动探测硬件 H.264 编码器（macOS VideoToolbox / Windows NVENC·QSV·AMF），实测通过才启用，否则安全回退 libx264。"""
    global _SELECTED_VIDEO_ENCODER
    if _SELECTED_VIDEO_ENCODER is not None:
        return _SELECTED_VIDEO_ENCODER

    sw_fallback = ('libx264', ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p'])
    if str(os.environ.get('XCY_VIDEO_SW_ONLY', '')).strip().lower() in ('1', 'true', 'yes'):
        _SELECTED_VIDEO_ENCODER = sw_fallback
        return sw_fallback

    if sys.platform == 'darwin':
        candidates = [
            ('h264_videotoolbox', ['-c:v', 'h264_videotoolbox', '-b:v', '6000k', '-maxrate', '9000k', '-bufsize', '12000k', '-pix_fmt', 'yuv420p']),
        ]
    elif sys.platform.startswith('win'):
        candidates = [
            ('h264_nvenc', ['-c:v', 'h264_nvenc', '-preset', 'p4', '-cq', '22', '-b:v', '0', '-pix_fmt', 'yuv420p']),
            ('h264_qsv', ['-c:v', 'h264_qsv', '-global_quality', '22', '-pix_fmt', 'yuv420p']),
            ('h264_amf', ['-c:v', 'h264_amf', '-quality', 'speed', '-rc', 'cqp', '-qp_i', '22', '-qp_p', '22', '-pix_fmt', 'yuv420p']),
        ]
    else:
        candidates = [
            ('h264_nvenc', ['-c:v', 'h264_nvenc', '-preset', 'p4', '-cq', '22', '-b:v', '0', '-pix_fmt', 'yuv420p']),
        ]

    for name, args in candidates:
        try:
            probe = subprocess.run(
                ['ffmpeg', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=128x128:d=0.1', '-frames:v', '1', *args, '-f', 'null', '-'],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                timeout=5,
            )
            if probe.returncode == 0:
                _SELECTED_VIDEO_ENCODER = (name, args)
                return _SELECTED_VIDEO_ENCODER
        except Exception:
            continue

    _SELECTED_VIDEO_ENCODER = sw_fallback
    return sw_fallback

# ─────────────────────────── 字体工具 ───────────────────────────

_FONT_CACHE: dict[tuple[str, int], ImageFont.FreeTypeFont] = {}


def _font(kind: str, size: int) -> ImageFont.FreeTypeFont:
    key = (kind, int(size))
    if key in _FONT_CACHE:
        return _FONT_CACHE[key]
    candidates = {
        'heavy': [
            FONTS_DIR / 'NotoSansSC-Black.otf',
            FONTS_DIR / 'Full-LantingheiSC-Heavy.otf',
            FONTS_DIR / 'Full-LantingheiSC-Demibold.otf',
            FONTS_DIR / 'Full-SourceHanSerifSC-Bold.otf',
            Path('/System/Library/Fonts/STHeiti Medium.ttc'),
        ],
        'serif': [
            FONTS_DIR / 'Full-SourceHanSerifSC-Bold.otf',
            FONTS_DIR / 'Full-SourceHanSerifSC-Heavy.otf',
            FONTS_DIR / 'Full-SongtiSC-Bold.ttf',
        ],
        'round': [
            FONTS_DIR / 'Full-YuantiSC-Bold.otf',
            FONTS_DIR / 'NotoSansSC-Black.otf',
            FONTS_DIR / 'Full-LantingheiSC-Demibold.otf',
        ],
        'sub': [
            FONTS_DIR / 'NotoSansSC-Black.otf',
            FONTS_DIR / 'Full-LantingheiSC-Demibold.otf',
            FONTS_DIR / 'Full-YuantiSC-Bold.otf',
            FONTS_DIR / 'Full-SourceHanSerifSC-Bold.otf',
        ],
    }.get(kind, [FONTS_DIR / 'NotoSansSC-Black.otf', FONTS_DIR / 'Full-LantingheiSC-Demibold.otf'])
    for p in candidates:
        if p.exists():
            try:
                f = ImageFont.truetype(str(p), int(size))
                _FONT_CACHE[key] = f
                return f
            except Exception:
                continue
    f = ImageFont.load_default()
    _FONT_CACHE[key] = f
    return f


def _text_size(draw: ImageDraw.ImageDraw, text: str, font: ImageFont.FreeTypeFont, stroke_width: int = 0) -> tuple[int, int]:
    bbox = draw.textbbox((0, 0), text, font=font, stroke_width=stroke_width)
    return max(1, bbox[2] - bbox[0]), max(1, bbox[3] - bbox[1])


# ─────────────────────────── 纹理生成器（启动一次缓存） ───────────────────────────

_TEXTURE_CACHE: dict[str, Image.Image] = {}


def _make_crumpled_paper(w: int = W, h: int = H) -> Image.Image:
    key = f'paper_{w}x{h}'
    if key in _TEXTURE_CACHE:
        return _TEXTURE_CACHE[key]
    rng = np.random.default_rng(42)
    # 多尺度平滑折痕噪声，模拟真实揉皱宣纸/手账纸底纹
    small = rng.uniform(0.0, 1.0, (14, 8)).astype(np.float32)
    med = rng.uniform(0.0, 1.0, (32, 18)).astype(np.float32)
    s_img = Image.fromarray((small * 255).astype(np.uint8)).resize((w, h), Image.BICUBIC)
    m_img = Image.fromarray((med * 255).astype(np.uint8)).resize((w, h), Image.BICUBIC)
    s_arr = np.asarray(s_img, dtype=np.float32) / 255.0
    m_arr = np.asarray(m_img, dtype=np.float32) / 255.0
    # 制造锐利折痕脊线（abs(noise - 0.5)）
    ridge1 = 1.0 - np.abs(s_arr - 0.5) * 2.0
    ridge2 = 1.0 - np.abs(m_arr - 0.5) * 2.0
    shade = 0.65 * ridge1 + 0.35 * ridge2
    base_r = np.clip(230 + (shade - 0.5) * 34, 200, 248)
    base_g = np.clip(228 + (shade - 0.5) * 34, 198, 246)
    base_b = np.clip(223 + (shade - 0.5) * 32, 192, 242)
    # 细微纸张颗粒
    grain = rng.normal(0, 2.2, (h, w)).astype(np.float32)
    rgb = np.stack([
        np.clip(base_r + grain, 0, 255),
        np.clip(base_g + grain, 0, 255),
        np.clip(base_b + grain, 0, 255),
    ], axis=-1).astype(np.uint8)
    img = Image.fromarray(rgb, mode='RGB')
    _TEXTURE_CACHE[key] = img
    return img


def _make_halftone_panel(w: int = W, h: int = H) -> Image.Image:
    key = f'halftone_{w}x{h}'
    if key in _TEXTURE_CACHE:
        return _TEXTURE_CACHE[key]
    bg = Image.new('RGB', (w, h), (236, 234, 229))
    draw = ImageDraw.Draw(bg)
    # 中间大块撕纸边缘矩形 + 波点网纹
    margin_x = 76
    margin_top = 180
    margin_bot = 170
    rng = np.random.default_rng(7)
    pts: list[tuple[int, int]] = []
    # 顶边锯齿
    for x in range(margin_x, w - margin_x, 18):
        pts.append((x, margin_top + int(rng.integers(-10, 11))))
    # 右边锯齿
    for y in range(margin_top, h - margin_bot, 22):
        pts.append((w - margin_x + int(rng.integers(-9, 10)), y))
    # 底边锯齿
    for x in range(w - margin_x, margin_x, -18):
        pts.append((x, h - margin_bot + int(rng.integers(-10, 11))))
    # 左边锯齿
    for y in range(h - margin_bot, margin_top, -22):
        pts.append((margin_x + int(rng.integers(-9, 10)), y))

    # 阴影
    shadow = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow)
    sd.polygon([(x + 8, y + 12) for x, y in pts], fill=(20, 20, 22, 60))
    shadow = shadow.filter(ImageFilter.GaussianBlur(14))
    bg = Image.alpha_composite(bg.convert('RGBA'), shadow).convert('RGB')

    # 网点填充
    panel = Image.new('RGB', (w, h), (218, 217, 214))
    pdraw = ImageDraw.Draw(panel)
    step = 14
    for yy in range(margin_top - 14, h - margin_bot + 14, step):
        for xx in range(margin_x - 14, w - margin_x + 14, step):
            # 越靠近边缘网点越深，形成复古印刷半调感
            dx = abs(xx - w / 2) / (w * 0.45)
            dy = abs(yy - h / 2) / (h * 0.42)
            rad = 2.6 + min(2.4, (dx * dx + dy * dy) * 2.6)
            pdraw.ellipse((xx - rad, yy - rad, xx + rad, yy + rad), fill=(36, 38, 42))

    mask = Image.new('L', (w, h), 0)
    ImageDraw.Draw(mask).polygon(pts, fill=255)
    bg.paste(panel, (0, 0), mask)
    _TEXTURE_CACHE[key] = bg
    return bg


def _make_beige_bg(w: int = W, h: int = H) -> Image.Image:
    key = f'beige_{w}x{h}'
    if key in _TEXTURE_CACHE:
        return _TEXTURE_CACHE[key]
    yy = np.linspace(0, 1, h, dtype=np.float32)[:, None]
    r = np.clip(236 - yy * 8, 0, 255)
    g = np.clip(231 - yy * 9, 0, 255)
    b = np.clip(223 - yy * 10, 0, 255)
    rgb = np.stack([
        np.broadcast_to(r, (h, w)),
        np.broadcast_to(g, (h, w)),
        np.broadcast_to(b, (h, w)),
    ], axis=-1).astype(np.uint8)
    img = Image.fromarray(rgb, mode='RGB')
    _TEXTURE_CACHE[key] = img
    return img


def _make_cinematic_vignette(w: int = W, h: int = H) -> Image.Image:
    """预渲染电影感顶部+底部柔暗角渐变（一次缓存 0 逐帧开销，提升景深与字幕/标题对比度）。"""
    key = f'vignette_{w}x{h}'
    if key in _TEXTURE_CACHE:
        return _TEXTURE_CACHE[key]
    yy = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None]
    top_a = np.clip((0.20 - yy) / 0.20, 0.0, 1.0) ** 1.6 * 105.0
    bot_a = np.clip((yy - 0.62) / 0.38, 0.0, 1.0) ** 1.5 * 145.0
    alpha = np.clip(top_a + bot_a, 0, 255).astype(np.uint8)
    alpha_2d = np.broadcast_to(alpha, (h, w))
    rgba = np.zeros((h, w, 4), dtype=np.uint8)
    rgba[..., 0] = 10
    rgba[..., 1] = 12
    rgba[..., 2] = 16
    rgba[..., 3] = alpha_2d
    img = Image.fromarray(rgba, mode='RGBA')
    _TEXTURE_CACHE[key] = img
    return img


# ─────────────────────────── 贴纸描边与图形绘制 ───────────────────────────

def _sticker_person(
    frame_rgb: Image.Image,
    alpha_l: Image.Image,
    outline_px: int = 16,
    outline_color: tuple[int, int, int] = (248, 243, 234),
    scale: float = 1.0,
    drop_shadow: bool = True,
) -> Image.Image:
    """生成杂志级平滑圆角白边 + 柔和立体阴影的贴纸人像 RGBA（1/4 分辨率圆形高斯扩张，圆润无方块锯齿）。"""
    if abs(scale - 1.0) > 0.01:
        nw = max(16, int(round(frame_rgb.width * scale)))
        nh = max(16, int(round(frame_rgb.height * scale)))
        frame_rgb = frame_rgb.resize((nw, nh), Image.BILINEAR)
        alpha_l = alpha_l.resize((nw, nh), Image.BILINEAR)

    sw, sh = max(32, frame_rgb.width // 4), max(32, frame_rgb.height // 4)
    small_a = alpha_l.resize((sw, sh), Image.BILINEAR)
    a_np = np.asarray(small_a, dtype=np.uint8)
    hard = Image.fromarray(np.where(a_np > 115, 255, 0).astype(np.uint8), mode='L')
    # 用圆形高斯模糊 + 平滑斜坡阈值替代方形 MaxFilter，贴纸白边极其圆润顺滑
    blur_r = max(1.8, float(outline_px) / 3.4)
    spread = np.asarray(hard.filter(ImageFilter.GaussianBlur(blur_r)), dtype=np.float32)
    smooth_border = np.clip((spread - 34.0) * 6.0, 0.0, 255.0).astype(np.uint8)
    dilated_small = Image.fromarray(smooth_border, mode='L').filter(ImageFilter.GaussianBlur(0.55))
    dilated = dilated_small.resize(frame_rgb.size, Image.BILINEAR)

    out = Image.new('RGBA', frame_rgb.size, (0, 0, 0, 0))
    if drop_shadow:
        sh_small = dilated_small.filter(ImageFilter.GaussianBlur(3.2))
        sh_np = (np.asarray(sh_small, dtype=np.float32) * 0.34).astype(np.uint8)
        sh_mask = Image.fromarray(sh_np, mode='L').resize(frame_rgb.size, Image.BILINEAR)
        shadow_layer = Image.new('RGBA', frame_rgb.size, (12, 12, 18, 255))
        shadow_layer.putalpha(sh_mask)
        out.paste(shadow_layer, (0, 14), shadow_layer)

    border_layer = Image.new('RGBA', frame_rgb.size, (*outline_color, 255))
    border_layer.putalpha(dilated)
    out = Image.alpha_composite(out, border_layer)

    fg = frame_rgb.convert('RGBA')
    fg.putalpha(alpha_l)
    out = Image.alpha_composite(out, fg)
    return out


_LIGHTBULB_CACHE: dict[int, Image.Image] = {}


def _draw_lightbulb_sticker(canvas: Image.Image, cx: int, cy: int, scale: float = 1.0) -> None:
    """绘制右上角精致暖金发光灯泡贴纸（带暖光晕、玻璃高光与灯丝细节，按尺寸缓存）。"""
    size = max(80, int(round(260 * scale)))
    layer = _LIGHTBULB_CACHE.get(size)
    if layer is None:
        s = size / 260.0
        layer = Image.new('RGBA', (size, size), (0, 0, 0, 0))
        d = ImageDraw.Draw(layer)
        c = size // 2
        # 外层暖琥珀柔光晕
        d.ellipse((c - int(112 * s), c - int(112 * s), c + int(112 * s), c + int(112 * s)),
                  fill=(255, 206, 84, 95))
        d.ellipse((c - int(76 * s), c - int(84 * s), c + int(76 * s), c + int(68 * s)),
                  fill=(255, 232, 130, 140))
        layer = layer.filter(ImageFilter.GaussianBlur(max(4, int(22 * s))))
        d = ImageDraw.Draw(layer)
        # 灯泡玻璃主体
        r = int(56 * s)
        by = c - int(16 * s)
        d.ellipse((c - r, by - r, c + r, by + r),
                  fill=(255, 212, 62, 255), outline=(255, 248, 220, 255), width=max(2, int(4 * s)))
        # 内部温暖高光球面
        ir = int(42 * s)
        d.ellipse((c - ir, by - ir, c + ir, by + ir), fill=(255, 228, 110, 190))
        # 精致灯丝曲线
        d.line([(c - int(14 * s), by + int(28 * s)), (c - int(10 * s), by - int(2 * s)),
                (c, by + int(8 * s)), (c + int(10 * s), by - int(2 * s)),
                (c + int(14 * s), by + int(28 * s))],
               fill=(214, 134, 18, 230), width=max(2, int(3.5 * s)), joint='curve')
        # 金属螺纹灯座
        bw = int(28 * s)
        d.rounded_rectangle((c - bw, c + int(32 * s), c + bw, c + int(64 * s)),
                            radius=max(4, int(8 * s)), fill=(92, 96, 108, 255), outline=(232, 234, 240, 210), width=max(1, int(2 * s)))
        d.line((c - bw + int(6 * s), c + int(44 * s), c + bw - int(6 * s), c + int(44 * s)),
               fill=(200, 204, 214, 200), width=max(1, int(2 * s)))
        d.line((c - bw + int(8 * s), c + int(54 * s), c + bw - int(8 * s), c + int(54 * s)),
               fill=(200, 204, 214, 200), width=max(1, int(2 * s)))
        # 玻璃月牙高光
        d.arc((c - int(38 * s), by - int(38 * s), c + int(16 * s), by + int(16 * s)),
              start=200, end=275, fill=(255, 255, 255, 235), width=max(2, int(5 * s)))
        # 精致放射光芒短线
        for ang in (-145, -112, -68, -35, 10, 170):
            rad = math.radians(ang)
            x1 = c + int(math.cos(rad) * 74 * s)
            y1 = by + int(math.sin(rad) * 74 * s)
            x2 = c + int(math.cos(rad) * 94 * s)
            y2 = by + int(math.sin(rad) * 94 * s)
            d.line((x1, y1, x2, y2), fill=(255, 238, 162, 230), width=max(2, int(4.5 * s)))
        if len(_LIGHTBULB_CACHE) >= 24:
            _LIGHTBULB_CACHE.clear()
        _LIGHTBULB_CACHE[size] = layer
    c = size // 2
    canvas.paste(layer, (cx - c, cy - c), layer)


def _draw_handdrawn_exclamations(canvas: Image.Image, progress: float) -> None:
    """绘制两侧手绘白色描边感叹号贴纸。"""
    bob = int(math.sin(progress * math.pi * 2) * 10)
    # 左侧倾斜感叹号
    for (bx, by, angle, sc) in [(135, 360 + bob, -14, 1.0), (945, 520 - bob, 12, 0.9)]:
        sz = int(260 * sc)
        im = Image.new('RGBA', (sz, sz), (0, 0, 0, 0))
        d = ImageDraw.Draw(im)
        cx = sz // 2
        d.polygon([
            (cx - 26, 26), (cx + 26, 26),
            (cx + 16, 155), (cx - 16, 155),
        ], outline=(245, 240, 230, 240), width=5)
        d.ellipse((cx - 22, 178, cx + 22, 222), outline=(245, 240, 230, 240), width=5)
        im = im.rotate(angle, resample=Image.BICUBIC, expand=True)
        canvas.paste(im, (bx - im.width // 2, by - im.height // 2), im)


def _draw_red_cross(canvas: Image.Image, cx: int, cy: int, size: int = 92) -> None:
    d = ImageDraw.Draw(canvas)
    half = size // 2
    d.line((cx - half, cy - half, cx + half, cy + half), fill=(224, 38, 38), width=16)
    d.line((cx + half, cy - half, cx - half, cy + half), fill=(224, 38, 38), width=16)


def _draw_hollow_behind_text(canvas: Image.Image, words: list[str]) -> None:
    """在暗调背景上画左右对称分布的超大镂空描边汉字（人物头肩两侧清晰露出）。"""
    f = _font('heavy', 230)
    text = ''.join(w for w in words if w)
    chars = list(text[:4])
    if not chars:
        return
    layer = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    ld = ImageDraw.Draw(layer)
    slots = [(48, 220), (792, 220), (48, 920), (792, 920)]
    for ch, (x, y) in zip(chars, slots):
        ld.text((x, y), ch, font=f, fill=(255, 255, 255, 20), stroke_width=4, stroke_fill=(245, 245, 248, 225))
    canvas.paste(layer, (0, 0), layer)


def _draw_paper_vertical_scene(
    canvas: Image.Image,
    big_vertical: str,
    yellow_pill: str,
    dark_pill: str,
    card_title: str,
    card_lines: list[str],
    slide_p: float,
) -> None:
    """揉皱纸张 + 左侧超大竖排浅灰字 + 荧光黄高亮条 + 黑底胶囊 + 右下白色圆角信息卡。"""
    d = ImageDraw.Draw(canvas)
    # 1. 左侧超大竖排浅灰描边字
    vfont = _font('heavy', 182)
    chars = list(big_vertical[:4])
    vy = 310
    for ch in chars:
        d.text((120, vy), ch, font=vfont, fill=(214, 210, 204), stroke_width=3, stroke_fill=(178, 174, 168))
        vy += 215

    # 2. 顶部黄底荧光条
    if yellow_pill:
        pf = _font('heavy', 48)
        tw, th = _text_size(d, yellow_pill, pf)
        px = 110
        py = 240
        d.rounded_rectangle((px - 22, py - 14, px + tw + 22, py + th + 18), radius=12, fill=(247, 224, 110))
        d.text((px, py), yellow_pill, font=pf, fill=(26, 26, 28))

    # 3. 中上黑底胶囊标签
    if dark_pill:
        df = _font('heavy', 46)
        tw, th = _text_size(d, dark_pill, df)
        px = (W - tw) // 2
        py = 460
        d.rounded_rectangle((px - 28, py - 14, px + tw + 28, py + th + 18), radius=999, fill=(32, 32, 36))
        d.text((px, py), dark_pill, font=df, fill=(252, 252, 252))

    # 4. 右侧/中下圆角白卡片（带滑入缓动）
    ease = 1.0 - (1.0 - min(1.0, slide_p * 2.8)) ** 3
    offset_x = int((1.0 - ease) * 140)
    cx0, cy0, cx1, cy1 = 360 + offset_x, 660, 995 + offset_x, 1290
    # 卡片投影
    sh = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(sh).rounded_rectangle((cx0 + 10, cy0 + 16, cx1 + 10, cy1 + 16), radius=34, fill=(0, 0, 0, 48))
    sh = sh.filter(ImageFilter.GaussianBlur(18))
    canvas.paste(sh, (0, 0), sh)

    d.rounded_rectangle((cx0, cy0, cx1, cy1), radius=34, fill=(255, 255, 255), outline=(228, 224, 218), width=3)
    # 顶部装饰栏（模拟手账/文档卡片）
    d.rounded_rectangle((cx0 + 24, cy0 + 24, cx1 - 24, cy0 + 104), radius=18, fill=(246, 241, 232))
    cf_title = _font('heavy', 42)
    d.text((cx0 + 48, cy0 + 42), card_title[:10], font=cf_title, fill=(34, 34, 38))

    cf_row = _font('round', 38)
    ry = cy0 + 152
    for idx, line in enumerate(card_lines[:3]):
        mx, my = cx0 + 62, ry + 20
        if idx == 0:
            d.line((mx - 12, my - 12, mx + 12, my + 12), fill=(224, 62, 54), width=5)
            d.line((mx + 12, my - 12, mx - 12, my + 12), fill=(224, 62, 54), width=5)
        else:
            d.line((mx - 14, my + 1, mx - 4, my + 11), fill=(24, 154, 96), width=5)
            d.line((mx - 4, my + 11, mx + 14, my - 11), fill=(24, 154, 96), width=5)
        d.text((cx0 + 102, ry), line[:12], font=cf_row, fill=(44, 44, 48))
        ry += 116
        if idx < len(card_lines[:3]) - 1:
            d.line((cx0 + 44, ry - 30, cx1 - 44, ry - 30), fill=(238, 235, 230), width=2)


def _draw_beige_cards_scene(
    canvas: Image.Image,
    cards: list[tuple[str, str]],
    tag_text: str,
    progress: float,
) -> None:
    """米白底左侧卡片堆叠滑入（对标 0:36–0:43 模块拆解画面）。"""
    d = ImageDraw.Draw(canvas)
    ease = 1.0 - (1.0 - min(1.0, progress * 3.0)) ** 3
    slide_y = int((1.0 - ease) * 70)

    # 上方主白卡（带顶部色块图标区 + 底部大字）
    x0, y0, x1, y1 = 82, 255 + slide_y, 648, 935 + slide_y
    sh = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(sh).rounded_rectangle((x0 + 8, y0 + 14, x1 + 8, y1 + 14), radius=34, fill=(0, 0, 0, 42))
    sh = sh.filter(ImageFilter.GaussianBlur(18))
    canvas.paste(sh, (0, 0), sh)

    d.rounded_rectangle((x0, y0, x1, y1), radius=34, fill=(255, 255, 255))
    # 卡片内彩色模块示意图（模拟按钮/积木/功能块）
    d.rounded_rectangle((x0 + 26, y0 + 26, x1 - 26, y0 + 468), radius=24, fill=(242, 245, 250))
    palette = [(59, 130, 246), (245, 158, 11), (16, 185, 129), (239, 68, 68), (139, 92, 246), (14, 165, 233)]
    for gi in range(6):
        gx = x0 + 62 + (gi % 3) * 158
        gy = y0 + 74 + (gi // 3) * 170
        d.rounded_rectangle((gx, gy, gx + 128, gy + 128), radius=24, fill=palette[gi])
        d.rounded_rectangle((gx + 34, gy + 44, gx + 94, gy + 84), radius=10, fill=(255, 255, 255))

    title = cards[0][0] if cards else '核心步骤'
    sub = cards[0][1] if cards else '按需组合模块'
    tf = _font('heavy', 54)
    tw, _ = _text_size(d, title[:8], tf)
    d.text((x0 + (x1 - x0 - tw) // 2, y0 + 510), title[:8], font=tf, fill=(26, 26, 30))
    sf = _font('round', 34)
    sw, _ = _text_size(d, sub[:14], sf)
    d.text((x0 + (x1 - x0 - sw) // 2, y0 + 590), sub[:14], font=sf, fill=(118, 118, 126))

    # 卡片下方黄底高亮标签
    if tag_text:
        tagf = _font('heavy', 48)
        tw, th = _text_size(d, tag_text[:6], tagf)
        tx, ty = 92, 1020
        d.rounded_rectangle((tx - 18, ty - 12, tx + tw + 22, ty + th + 16), radius=12, fill=(247, 224, 110))
        d.text((tx, ty), tag_text[:6], font=tagf, fill=(24, 24, 26))


def _draw_pip_circle_person(
    canvas: Image.Image,
    frame_rgb: Image.Image,
    cx: int = 815,
    cy: int = 335,
    radius: int = 165,
    crop_box: list[int] | None = None,
) -> None:
    """右上角圆形人像画中画，优先按人脸安全区插件给出的 crop_box 居中裁切人脸。"""
    fw, fh = frame_rgb.size
    if crop_box and len(crop_box) == 4:
        x0, y0, x1, y1 = [int(v) for v in crop_box]
        x0 = max(0, min(fw - 32, x0))
        y0 = max(0, min(fh - 32, y0))
        x1 = max(x0 + 32, min(fw, x1))
        y1 = max(y0 + 32, min(fh, y1))
        crop = frame_rgb.crop((x0, y0, x1, y1)).resize((radius * 2, radius * 2), Image.BILINEAR)
    else:
        side = min(fw, int(fh * 0.56))
        left = (fw - side) // 2
        top = int(fh * 0.04)
        crop = frame_rgb.crop((left, top, left + side, min(fh, top + side))).resize((radius * 2, radius * 2), Image.BILINEAR)

    mask = Image.new('L', (radius * 2, radius * 2), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, radius * 2 - 1, radius * 2 - 1), fill=255)

    # 柔和阴影 + 白色圆环边框
    ring = Image.new('RGBA', (radius * 2 + 24, radius * 2 + 24), (0, 0, 0, 0))
    rd = ImageDraw.Draw(ring)
    rd.ellipse((4, 8, radius * 2 + 20, radius * 2 + 24), fill=(0, 0, 0, 55))
    ring = ring.filter(ImageFilter.GaussianBlur(8))
    ImageDraw.Draw(ring).ellipse((6, 6, radius * 2 + 18, radius * 2 + 18), fill=(255, 255, 255, 245))
    canvas.paste(ring, (cx - radius - 12, cy - radius - 12), ring)
    canvas.paste(crop, (cx - radius, cy - radius), mask)


def _draw_rounded_image_card(
    canvas: Image.Image,
    img: Image.Image,
    box: tuple[int, int, int, int],
    radius: int = 36,
    border_color: tuple[int, int, int, int] = (255, 255, 255, 235),
    border_width: int = 6,
    crop_box: list[int] | None = None,
) -> None:
    """绘制圆角矩形画中画卡片（带柔和阴影与描边）。"""
    x0, y0, x1, y1 = box
    tw, th = max(32, x1 - x0), max(32, y1 - y0)
    fw, fh = img.size
    if crop_box and len(crop_box) == 4:
        cx0, cy0, cx1, cy1 = [int(v) for v in crop_box]
        cx0 = max(0, min(fw - 32, cx0))
        cy0 = max(0, min(fh - 32, cy0))
        cx1 = max(cx0 + 32, min(fw, cx1))
        cy1 = max(cy0 + 32, min(fh, cy1))
        src = img.crop((cx0, cy0, cx1, cy1))
    else:
        src = img
    # 居中 cover 裁切适配目标宽高比
    sw, sh = src.size
    tgt_ratio = tw / float(th)
    src_ratio = sw / float(max(1, sh))
    if src_ratio > tgt_ratio:
        nw = int(round(sh * tgt_ratio))
        ox = max(0, (sw - nw) // 2)
        src = src.crop((ox, 0, ox + nw, sh))
    else:
        nh = int(round(sw / tgt_ratio))
        oy = max(0, (sh - nh) // 4)
        src = src.crop((0, oy, sw, min(sh, oy + nh)))
    resized = src.resize((tw, th), Image.BILINEAR)
    mask = Image.new('L', (tw, th), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, tw - 1, th - 1), radius=radius, fill=255)

    pad = 24
    frame = Image.new('RGBA', (tw + pad * 2, th + pad * 2), (0, 0, 0, 0))
    fd = ImageDraw.Draw(frame)
    fd.rounded_rectangle((pad, pad + 8, pad + tw, pad + th + 8), radius=radius, fill=(0, 0, 0, 95))
    frame = frame.filter(ImageFilter.GaussianBlur(10))
    canvas.paste(frame, (x0 - pad, y0 - pad), frame)
    canvas.paste(resized, (x0, y0), mask)
    if border_width > 0:
        bd = Image.new('RGBA', (tw + 16, th + 16), (0, 0, 0, 0))
        ImageDraw.Draw(bd).rounded_rectangle((8, 8, tw + 7, th + 7), radius=radius, outline=border_color, width=border_width)
        canvas.paste(bd, (x0 - 8, y0 - 8), bd)


def _draw_pip_label_pill(canvas: Image.Image, text: str, cx: int, cy: int) -> None:
    """绘制简洁圆角深色标签胶囊（人物名牌 / 段落关键词）。"""
    clean = str(text or '').strip()[:12]
    if not clean:
        return
    f = _font('heavy', 34)
    tmp = ImageDraw.Draw(Image.new('RGBA', (16, 16), (0, 0, 0, 0)))
    tw, th = _text_size(tmp, clean, f)
    bw, bh = tw + 56, th + 24
    pill = Image.new('RGBA', (bw + 16, bh + 16), (0, 0, 0, 0))
    pd = ImageDraw.Draw(pill)
    pd.rounded_rectangle((8, 8, 8 + bw, 8 + bh), radius=999, fill=(18, 22, 30, 225), outline=(255, 255, 255, 175), width=2)
    pd.text((8 + 28, 8 + 10), clean, font=f, fill=(255, 255, 255, 255))
    canvas.paste(pill, (cx - pill.width // 2, cy - pill.height // 2), pill)


_SUBTITLE_CACHE: dict[tuple[str, str, tuple[int, int, int], bool], Image.Image] = {}


def _render_subtitle_rgba(
    clean: str,
    highlight_word: str,
    accent_color: tuple[int, int, int],
    burst: bool,
) -> Image.Image:
    """2x 超采样渲染剪映/大V级字幕（思源黑体 Black + 舒展字距 + 细腻黑描边 + 高斯柔投影 + 逐字独立高亮，彻底杜绝重影）。"""
    cache_key = (clean, highlight_word, accent_color, burst)
    cached = _SUBTITLE_CACHE.get(cache_key)
    if cached is not None:
        return cached

    scale = 2
    n_chars = len(clean)
    if burst:
        base_size = 72 if n_chars <= 8 else (64 if n_chars <= 11 else 56)
    else:
        base_size = 62 if n_chars <= 9 else (56 if n_chars <= 12 else 50)

    max_w_1x = W - 120  # 两侧保留 >= 60px 安全边距

    def _layout_chars(sz_1x: int):
        f_norm = _font('sub', sz_1x * scale)
        f_hi = _font('sub', int(round(sz_1x * 1.08)) * scale)
        letter_gap = int(round(max(2.5, sz_1x * 0.055) * scale))
        stroke_2x = max(6, int(round((4.0 if burst else 3.5) * scale)))
        hi_start = clean.find(highlight_word) if (highlight_word and highlight_word in clean) else -1
        hi_end = hi_start + len(highlight_word) if hi_start >= 0 else -1

        tmp_draw = ImageDraw.Draw(Image.new('RGBA', (16, 16), (0, 0, 0, 0)))
        glyphs = []
        cursor_x = 0.0
        max_top = 0
        max_bottom = 0
        for i, ch in enumerate(clean):
            is_hi = hi_start <= i < hi_end
            fnt = f_hi if is_hi else f_norm
            adv = float(fnt.getlength(ch))
            bb = tmp_draw.textbbox((0, 0), ch, font=fnt, stroke_width=stroke_2x)
            gw = max(adv, float(bb[2] - bb[0]))
            # 关键词放大时按视觉中心垂直对齐
            y_off = -int(round((sz_1x * 0.05) * scale)) if is_hi else 0
            glyphs.append((ch, is_hi, fnt, cursor_x, y_off, bb))
            max_top = min(max_top, bb[1] + y_off)
            max_bottom = max(max_bottom, bb[3] + y_off)
            cursor_x += adv + (letter_gap if i < n_chars - 1 else 0)
            # 避免宽字形与下一个字紧贴
            if gw > adv + stroke_2x:
                cursor_x += (gw - adv - stroke_2x) * 0.35
        total_w = int(math.ceil(cursor_x))
        total_h = int(math.ceil(max_bottom - max_top))
        return glyphs, total_w, total_h, -max_top, stroke_2x

    glyphs, total_w, total_h, baseline_y, stroke_2x = _layout_chars(base_size)
    while total_w > max_w_1x * scale and base_size > 38:
        base_size -= 3
        glyphs, total_w, total_h, baseline_y, stroke_2x = _layout_chars(base_size)

    pad_x = 32 * scale
    pad_y = 26 * scale
    img_w = total_w + pad_x * 2
    img_h = total_h + pad_y * 2

    # 1) 独立柔和投影层（高斯模糊，无硬边锯齿）
    shadow_layer = Image.new('RGBA', (img_w, img_h), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow_layer)
    shadow_dy = int(round(4.5 * scale))
    for ch, is_hi, fnt, cx, y_off, _ in glyphs:
        sd.text(
            (pad_x + cx, pad_y + baseline_y + y_off + shadow_dy),
            ch,
            font=fnt,
            fill=(0, 0, 0, 155),
            stroke_width=stroke_2x + 2,
            stroke_fill=(0, 0, 0, 155),
        )
    shadow_layer = shadow_layer.filter(ImageFilter.GaussianBlur(radius=4.2 * scale))

    # 2) 主文字层（每个字只绘制一次，绝不叠绘重影）
    text_layer = Image.new('RGBA', (img_w, img_h), (0, 0, 0, 0))
    td = ImageDraw.Draw(text_layer)
    hi_rgb = (255, 214, 58) if accent_color == (245, 184, 65) else accent_color
    stroke_rgba = (18, 18, 22, 255)
    for ch, is_hi, fnt, cx, y_off, _ in glyphs:
        fill_rgba = (*hi_rgb, 255) if is_hi else (255, 255, 255, 255)
        td.text(
            (pad_x + cx, pad_y + baseline_y + y_off),
            ch,
            font=fnt,
            fill=fill_rgba,
            stroke_width=stroke_2x,
            stroke_fill=stroke_rgba,
        )

    combined = Image.alpha_composite(shadow_layer, text_layer)
    out = combined.resize((max(1, img_w // scale), max(1, img_h // scale)), Image.LANCZOS)
    if len(_SUBTITLE_CACHE) >= 128:
        _SUBTITLE_CACHE.clear()
    _SUBTITLE_CACHE[cache_key] = out
    return out


def _draw_subtitle(
    canvas: Image.Image,
    text: str,
    y_center: int = 1365,
    highlight_word: str = '',
    accent_color: tuple[int, int, int] = (245, 184, 65),
    burst: bool = False,
    sub_elapsed: float = 1.0,
) -> None:
    """绘制清晰耐看的竖屏大V字幕（2x 超采样思源黑体 Black + 舒展字距 + 细腻描边 + 柔投影 + 轻微微弹入场）。"""
    clean = str(text or '').strip()
    if not clean:
        return
    sub_img = _render_subtitle_rgba(clean, highlight_word, accent_color, burst)
    if 0.0 <= sub_elapsed < 0.12:
        p = sub_elapsed / 0.12
        sc = 0.92 + 0.08 * MOTION_PLUGIN.ease_out_back(p, overshoot=1.05)
        nw = max(16, int(round(sub_img.width * sc)))
        nh = max(12, int(round(sub_img.height * sc)))
        sub_img = sub_img.resize((nw, nh), Image.BILINEAR)
    x = (W - sub_img.width) // 2
    y = y_center - sub_img.height // 2
    canvas.paste(sub_img, (x, y), sub_img)


_TOP_PILL_CACHE: dict[str, Image.Image] = {}


def _draw_top_title_pill(canvas: Image.Image, top_title: str, t_sec: float = 1.0, max_sec: float = 3.8) -> None:
    """开场 3.8 秒顶部杂志感磨砂玻璃标题贴片（暖金竖条 + 柔投影 + 淡入微上浮/淡出，不生硬截断）。"""
    t = str(top_title or '').strip()[:15]
    if not t or t_sec > max_sec:
        return
    pill = _TOP_PILL_CACHE.get(t)
    if pill is None:
        fsz = 52 if len(t) <= 9 else (46 if len(t) <= 12 else 40)
        f = _font('heavy', fsz)
        tmp_d = ImageDraw.Draw(Image.new('RGBA', (16, 16), (0, 0, 0, 0)))
        tw, th = _text_size(tmp_d, t, f)
        while tw > W - 190 and fsz > 32:
            fsz -= 2
            f = _font('heavy', fsz)
            tw, th = _text_size(tmp_d, t, f)
        pad_l, pad_r, pad_y = 48, 36, 22
        box_w = tw + pad_l + pad_r
        box_h = th + pad_y * 2
        margin = 24
        pill = Image.new('RGBA', (box_w + margin * 2, box_h + margin * 2), (0, 0, 0, 0))
        pd = ImageDraw.Draw(pill)
        # 柔和投影
        pd.rounded_rectangle((margin, margin + 8, margin + box_w, margin + box_h + 8), radius=24, fill=(0, 0, 0, 115))
        pill = pill.filter(ImageFilter.GaussianBlur(10))
        pd = ImageDraw.Draw(pill)
        # 半透明深炭磨砂玻璃底 + 精致暖金细边
        pd.rounded_rectangle((margin, margin, margin + box_w, margin + box_h), radius=22, fill=(18, 20, 26, 218), outline=(245, 198, 86, 215), width=2)
        # 左侧暖金强调竖条
        pd.rounded_rectangle((margin + 18, margin + 18, margin + 27, margin + box_h - 18), radius=4, fill=(255, 212, 72, 255))
        pd.text((margin + pad_l, margin + pad_y - 2), t, font=f, fill=(255, 250, 238, 255))
        if len(_TOP_PILL_CACHE) >= 16:
            _TOP_PILL_CACHE.clear()
        _TOP_PILL_CACHE[t] = pill

    alpha = 1.0
    dy = 0
    if t_sec < 0.35:
        e = MOTION_PLUGIN.ease_out_cubic(t_sec / 0.35)
        alpha = e
        dy = int(round((1.0 - e) * -22))
    elif t_sec > max_sec - 0.35:
        alpha = max(0.0, (max_sec - t_sec) / 0.35)
    if alpha <= 0.02:
        return
    layer = pill
    if alpha < 0.99:
        layer = pill.copy()
        a_ch = layer.getchannel('A').point(lambda v: int(v * alpha))
        layer.putalpha(a_ch)
    px = (W - layer.width) // 2
    py = 118 + dy
    canvas.paste(layer, (px, py), layer)


# ─────────────────────────── 素材库贴纸 / 空镜 / 公司实拍加载器 ───────────────────────────

_ASSET_RGBA_CACHE: dict[tuple[str, int], Image.Image] = {}


def _parse_svg_color(val: str | None) -> tuple[int, int, int, int] | None:
    if not val:
        return None
    s = val.strip().lower()
    if s in ('none', 'transparent', '') or s.startswith('url('):
        return None
    if s.startswith('#'):
        h = s[1:]
        if len(h) == 3:
            h = ''.join(c * 2 for c in h)
        if len(h) == 6:
            return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), 255)
        if len(h) == 8:
            return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), int(h[6:8], 16))
    m = re.match(r'rgba?\(([^)]+)\)', s)
    if m:
        parts = [p.strip() for p in m.group(1).split(',')]
        if len(parts) >= 3:
            r, g, b = int(float(parts[0])), int(float(parts[1])), int(float(parts[2]))
            a = int(round(float(parts[3]) * 255)) if len(parts) >= 4 else 255
            return (r, g, b, max(0, min(255, a)))
    named = {
        'white': (255, 255, 255, 255), 'black': (20, 20, 24, 255),
        'red': (239, 68, 68, 255), 'yellow': (250, 204, 21, 255),
        'blue': (59, 130, 246, 255), 'green': (34, 197, 94, 255),
    }
    return named.get(s)


def _sample_svg_path(d_str: str, sx: float, sy: float) -> list[list[tuple[float, float]]]:
    """轻量解析常见 SVG 路径指令（M/L/H/V/Q/C/Z）为多段折线。"""
    tokens = re.findall(r'[MmLlHhVvQqCcZz]|[-+]?(?:\d*\.\d+|\d+)(?:[eE][-+]?\d+)?', d_str or '')
    subpaths: list[list[tuple[float, float]]] = []
    cur: list[tuple[float, float]] = []
    cx, cy = 0.0, 0.0
    sx0, sy0 = 0.0, 0.0
    cmd = ''
    i = 0
    while i < len(tokens):
        tok = tokens[i]
        if tok.isalpha():
            cmd = tok
            i += 1
            if cmd in ('Z', 'z'):
                if cur:
                    cur.append((sx0 * sx, sy0 * sy))
                    subpaths.append(cur)
                    cur = []
                cx, cy = sx0, sy0
            continue
        if not cmd:
            i += 1
            continue
        try:
            if cmd in ('M', 'm', 'L', 'l'):
                x, y = float(tokens[i]), float(tokens[i + 1])
                i += 2
                if cmd in ('m', 'l'):
                    x += cx
                    y += cy
                if cmd in ('M', 'm'):
                    if cur:
                        subpaths.append(cur)
                    cur = [(x * sx, y * sy)]
                    sx0, sy0 = x, y
                    cmd = 'L' if cmd == 'M' else 'l'
                else:
                    cur.append((x * sx, y * sy))
                cx, cy = x, y
            elif cmd in ('H', 'h'):
                x = float(tokens[i]) + (cx if cmd == 'h' else 0.0)
                i += 1
                cur.append((x * sx, cy * sy))
                cx = x
            elif cmd in ('V', 'v'):
                y = float(tokens[i]) + (cy if cmd == 'v' else 0.0)
                i += 1
                cur.append((cx * sx, y * sy))
                cy = y
            elif cmd in ('Q', 'q'):
                x1, y1, x2, y2 = float(tokens[i]), float(tokens[i + 1]), float(tokens[i + 2]), float(tokens[i + 3])
                i += 4
                if cmd == 'q':
                    x1 += cx
                    y1 += cy
                    x2 += cx
                    y2 += cy
                for step in range(1, 13):
                    t = step / 12.0
                    mt = 1.0 - t
                    px = mt * mt * cx + 2 * mt * t * x1 + t * t * x2
                    py = mt * mt * cy + 2 * mt * t * y1 + t * t * y2
                    cur.append((px * sx, py * sy))
                cx, cy = x2, y2
            elif cmd in ('C', 'c'):
                x1, y1, x2, y2, x3, y3 = [float(tokens[i + k]) for k in range(6)]
                i += 6
                if cmd == 'c':
                    x1 += cx
                    y1 += cy
                    x2 += cx
                    y2 += cy
                    x3 += cx
                    y3 += cy
                for step in range(1, 15):
                    t = step / 14.0
                    mt = 1.0 - t
                    px = (mt ** 3) * cx + 3 * (mt ** 2) * t * x1 + 3 * mt * (t ** 2) * x2 + (t ** 3) * x3
                    py = (mt ** 3) * cy + 3 * (mt ** 2) * t * y1 + 3 * mt * (t ** 2) * y2 + (t ** 3) * y3
                    cur.append((px * sx, py * sy))
                cx, cy = x3, y3
            else:
                i += 1
        except (IndexError, ValueError):
            break
    if cur:
        subpaths.append(cur)
    return subpaths


def _rasterize_svg_rgba(svg_path: str, target_w: int = 260) -> Image.Image | None:
    """纯 Python 2x 超采样栅格化公共素材库内置 SVG 贴纸，零外部依赖且边缘清晰。"""
    try:
        root = ET.parse(svg_path).getroot()
        vb = str(root.attrib.get('viewBox') or '0 0 200 120').replace(',', ' ').split()
        vx, vy, vw, vh = [float(x) for x in vb[:4]] if len(vb) >= 4 else (0.0, 0.0, 200.0, 120.0)
        vw = max(10.0, vw)
        vh = max(10.0, vh)
        scale = 2.0
        out_w = max(48, int(round(target_w * scale)))
        out_h = max(48, int(round(out_w * (vh / vw))))
        sx = out_w / vw
        sy = out_h / vh
        img = Image.new('RGBA', (out_w, out_h), (0, 0, 0, 0))
        draw = ImageDraw.Draw(img)
        rot_deg = 0.0

        def _draw_node(node: ET.Element, inherited_fill=None, inherited_stroke=None):
            nonlocal rot_deg
            tag = node.tag.split('}')[-1]
            tf = node.attrib.get('transform', '')
            if 'rotate(' in tf:
                rm = re.search(r'rotate\(([-+]?[\d.]+)', tf)
                if rm:
                    rot_deg = float(rm.group(1))
            fill = _parse_svg_color(node.attrib.get('fill')) if 'fill' in node.attrib else inherited_fill
            stroke = _parse_svg_color(node.attrib.get('stroke')) if 'stroke' in node.attrib else inherited_stroke
            sw = max(1, int(round(float(node.attrib.get('stroke-width', '2') or '2') * sx)))
            if tag == 'rect':
                x = (float(node.attrib.get('x', '0')) - vx) * sx
                y = (float(node.attrib.get('y', '0')) - vy) * sy
                rw = float(node.attrib.get('width', '0')) * sx
                rh = float(node.attrib.get('height', '0')) * sy
                rx = float(node.attrib.get('rx', '0')) * sx
                if rw > 1 and rh > 1:
                    draw.rounded_rectangle((x, y, x + rw, y + rh), radius=rx, fill=fill, outline=stroke, width=sw if stroke else 0)
            elif tag == 'circle':
                cx = (float(node.attrib.get('cx', '0')) - vx) * sx
                cy = (float(node.attrib.get('cy', '0')) - vy) * sy
                r = float(node.attrib.get('r', '0')) * sx
                if r > 1:
                    draw.ellipse((cx - r, cy - r, cx + r, cy + r), fill=fill, outline=stroke, width=sw if stroke else 0)
            elif tag == 'path':
                d_str = node.attrib.get('d', '')
                closed = ('Z' in d_str or 'z' in d_str)
                for pts in _sample_svg_path(d_str, sx, sy):
                    if len(pts) >= 3 and fill and closed:
                        draw.polygon(pts, fill=fill)
                    if len(pts) >= 2 and stroke:
                        draw.line(pts, fill=stroke, width=sw, joint='curve')
                    elif len(pts) >= 2 and fill and not closed:
                        draw.line(pts, fill=fill, width=max(3, sw), joint='curve')
            elif tag == 'text':
                txt = ''.join(node.itertext()).strip()
                if txt:
                    fsz = max(14, int(round(float(node.attrib.get('font-size', '28') or '28') * sx)))
                    fnt = _font('heavy', fsz)
                    tx = (float(node.attrib.get('x', str(vw / 2))) - vx) * sx
                    ty = (float(node.attrib.get('y', str(vh / 2))) - vy) * sy
                    svg_anchor = node.attrib.get('text-anchor', 'start')
                    pil_anchor = 'ms' if svg_anchor == 'middle' else ('rs' if svg_anchor == 'end' else 'ls')
                    try:
                        draw.text((tx, ty), txt, font=fnt, fill=fill or (255, 255, 255, 255), anchor=pil_anchor)
                    except Exception:
                        tw, th = _text_size(draw, txt, fnt)
                        if svg_anchor == 'middle':
                            tx -= tw / 2
                        elif svg_anchor == 'end':
                            tx -= tw
                        draw.text((tx, ty - th * 0.92), txt, font=fnt, fill=fill or (255, 255, 255, 255))
            for child in node:
                _draw_node(child, fill, stroke)

        _draw_node(root)
        if abs(rot_deg) > 0.2:
            img = img.rotate(-rot_deg, resample=Image.BICUBIC, expand=True)
        bbox = img.getbbox()
        if bbox:
            img = img.crop(bbox)
        final_w = max(40, int(round(img.width / scale)))
        final_h = max(40, int(round(img.height / scale)))
        return img.resize((final_w, final_h), Image.LANCZOS)
    except Exception:
        return None


def _load_asset_rgba(path: str, target_w: int = 260) -> Image.Image | None:
    if not path or not os.path.exists(path):
        return None
    key = (path, int(target_w))
    if key in _ASSET_RGBA_CACHE:
        return _ASSET_RGBA_CACHE[key]
    ext = Path(path).suffix.lower()
    img: Image.Image | None = None
    if ext == '.svg':
        img = _rasterize_svg_rgba(path, target_w=target_w)
    else:
        try:
            raw = Image.open(path).convert('RGBA')
            scale = target_w / max(1, raw.width)
            nh = max(24, int(round(raw.height * scale)))
            img = raw.resize((target_w, nh), Image.LANCZOS)
        except Exception:
            img = None
    if img is not None:
        if len(_ASSET_RGBA_CACHE) >= 96:
            _ASSET_RGBA_CACHE.clear()
        _ASSET_RGBA_CACHE[key] = img
    return img


def _load_broll_frames(broll_path: str, max_frames: int = 18) -> list[Image.Image]:
    """快速抽取公共素材库空镜视频的循环帧序列（低开销，流畅动态氛围底）。"""
    if not broll_path or not os.path.exists(broll_path):
        return []
    bw, bh = 360, 640
    try:
        proc = subprocess.Popen(
            ['ffmpeg', '-v', 'error', '-i', broll_path,
             '-vf', f'fps=6,scale={bw}:{bh}:force_original_aspect_ratio=increase,crop={bw}:{bh}',
             '-frames:v', str(max_frames),
             '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'],
            stdout=subprocess.PIPE,
        )
        assert proc.stdout is not None
        frame_bytes = bw * bh * 3
        frames: list[Image.Image] = []
        while len(frames) < max_frames:
            raw = proc.stdout.read(frame_bytes)
            if len(raw) < frame_bytes:
                break
            im = Image.frombytes('RGB', (bw, bh), raw).resize((W, H), Image.BILINEAR)
            im = ImageEnhance.Brightness(im).enhance(0.76)
            frames.append(im)
        proc.wait(timeout=15)
        return frames
    except Exception:
        return []


# ─────────────────────────── 智能语义素材匹配器 ───────────────────────────

def _match_sticker(
    stickers: list[dict[str, Any]],
    text: str,
    layout: str,
    used_ids: set[str],
    step_num: int = 0,
) -> dict[str, Any] | None:
    if not stickers:
        return None
    t = str(text or '')
    if step_num > 0:
        tag_num = f'{step_num:02d}'
        for item in stickers:
            name = str(item.get('name') or '')
            if '步骤圆标' in name and tag_num in name:
                used_ids.add(str(item.get('id') or name))
                return item

    cue_rules: list[tuple[list[str], list[str]]] = [
        (['坑', '骗', '亏', '别买', '不要', '续费', '断粮', '踩雷', '失败', '差'], ['避坑', '红叉', '警示', '感叹号', '痛点', '注意']),
        (['第一', '第二', '第三', '底层', '逻辑', '原理', '拆解', '核心', '重点', '秘密'], ['底层逻辑', '核心', '重点', '步骤', '放大镜', '干货']),
        (['块', '元', '钱', '账', '赚', '翻倍', '流量', '客', '拉新', '转化', '变现', '爆'], ['爆款', '上升', '火焰', '闪电', '推荐', '王冠', '金星']),
        (['吗', '什么', '怎么', '为什么', '靠谱'], ['问号', '灯泡', '灵感', '思考', '放大镜']),
        (['关注', '点赞', '评论', '找我', '私信', '说说', '联系', '生意'], ['点赞', '红心', '收藏', '关注', '引导', '箭头']),
    ]
    wanted_tokens: list[str] = []
    for triggers, targets in cue_rules:
        if any(w in t for w in triggers):
            wanted_tokens.extend(targets)
    if layout == 'warning_split':
        wanted_tokens = ['避坑', '红叉', '警示', '感叹号'] + wanted_tokens
    elif layout == 'outro_brand':
        wanted_tokens = ['点赞', '红心', '收藏', '引导', '箭头'] + wanted_tokens
    elif layout == 'hook_sticker':
        wanted_tokens = ['灵感', '灯泡', '问号', '爆款', '底层逻辑'] + wanted_tokens
    elif not wanted_tokens:
        wanted_tokens = ['星芒', '闪光', '圆圈', '角标', '推荐', '闪电']

    best = None
    best_score = -999.0
    for item in stickers:
        iid = str(item.get('id') or item.get('name') or '')
        hay = f"{item.get('name', '')} {' '.join(item.get('tags') or [])}"
        score = 2.5 if item.get('custom') else 0.0
        for idx_tok, tok in enumerate(wanted_tokens):
            if tok in hay:
                score += max(1.5, 5.0 - idx_tok * 0.25)
        if iid in used_ids:
            score -= 6.0
        if any(k in hay for k in ('角标', '图标', '步骤', '电商')):
            score += 0.6
        if score > best_score:
            best_score = score
            best = item
    if best:
        used_ids.add(str(best.get('id') or best.get('name') or ''))
    return best


def _match_broll(brolls: list[dict[str, Any]], text: str, used_ids: set[str]) -> dict[str, Any] | None:
    if not brolls:
        return None
    t = str(text or '')
    if any(w in t for w in ('小程序', '软件', '系统', '后台', '代码', '数据', 'AI', '算法', '科技')):
        wanted = ['数据矩阵', '科技网格', '赛博', '极光']
    elif any(w in t for w in ('块', '元', '钱', '会员', '老板', '算账', '赚', '商', '金')):
        wanted = ['赤金', '黑金', '暖光', '落日']
    elif any(w in t for w in ('店', '烘焙', '面包', '餐饮', '客户', '朋友', '故事')):
        wanted = ['暖光', '落日', '胶片', '翡翠']
    else:
        wanted = ['暖光', '赤金', '极光', '胶片', '天空蓝']

    best = None
    best_score = -999.0
    for item in brolls:
        iid = str(item.get('id') or item.get('name') or '')
        hay = f"{item.get('name', '')} {' '.join(item.get('tags') or [])}"
        if any(skip in hay for skip in ('快闪黑场', '闪白转场', '百叶窗')):
            continue
        score = 2.5 if item.get('custom') else 0.0
        for idx_tok, tok in enumerate(wanted):
            if tok in hay:
                score += max(1.5, 4.5 - idx_tok * 0.4)
        if iid in used_ids:
            score -= 6.0
        if score > best_score:
            best_score = score
            best = item
    if best:
        used_ids.add(str(best.get('id') or best.get('name') or ''))
    return best


def _match_company_image(
    company_images: list[dict[str, Any]],
    text: str,
    used_ids: set[str],
    prefer_logo: bool = False,
) -> dict[str, Any] | None:
    if not company_images:
        return None
    t = str(text or '')
    best = None
    best_score = -999.0
    for item in company_images:
        iid = str(item.get('id') or item.get('path') or '')
        slot = str(item.get('slot') or '').lower()
        role = str(item.get('role') or '').lower()
        is_logo = (slot == 'logo' or role == 'logo')
        if prefer_logo and not is_logo:
            continue
        if not prefer_logo and is_logo:
            continue
        hay = f"{item.get('name', '')} {item.get('summary', '')} {' '.join(item.get('tags') or [])}"
        score = 1.0
        clean_t = re.sub(r'[\s，。！？、,.!?]', '', t)
        for ch in set(clean_t):
            if ch in hay:
                score += 0.4
        if slot == 'product':
            score += 0.8
        if iid in used_ids:
            score -= 5.0
        if score > best_score:
            best_score = score
            best = item
    if best:
        used_ids.add(str(best.get('id') or best.get('path') or ''))
    return best


def _match_sfx(sfx_list: list[dict[str, Any]], layout: str) -> str:
    if not sfx_list:
        return ''
    prefs = {
        'chapter_card': ['sparkle', 'pop', 'ding', 'chime'],
        'data_metric': ['riser', 'sparkle', 'swoosh'],
        'warning_split': ['impact', 'thud', 'alert', 'whoosh', 'swoosh'],
        'material_showcase': ['swoosh', 'whoosh', 'pop'],
        'broll_ambient': ['swoosh', 'whoosh'],
        'outro_brand': ['outro', 'sparkle', 'chime'],
    }.get(layout, ['swoosh', 'whoosh', 'pop'])
    for pref in prefs:
        for item in sfx_list:
            name = str(item.get('name') or '').lower()
            p = str(item.get('path') or '')
            if pref in name and p.lower().endswith(('.wav', '.mp3', '.m4a')):
                return p
    for item in sfx_list:
        p = str(item.get('path') or '')
        if p.lower().endswith(('.wav', '.mp3', '.m4a')):
            return p
    return ''


# ─────────────────────────── 新增高级版式渲染器 ───────────────────────────

def _paste_sticker_badge(
    canvas: Image.Image,
    sticker_img: Image.Image | None,
    cx: int,
    cy: int,
    bob_px: int = 0,
) -> None:
    if sticker_img is None:
        return
    px = int(cx - sticker_img.width // 2)
    py = int(cy - sticker_img.height // 2 + bob_px)
    px = max(18, min(W - sticker_img.width - 18, px))
    py = max(40, min(H - sticker_img.height - 40, py))
    canvas.paste(sticker_img, (px, py), sticker_img)


def _draw_chapter_card_scene(
    canvas: Image.Image,
    chapter_label: str,
    headline: str,
    bullet_lines: list[str],
    progress: float,
    step_num: int = 1,
) -> None:
    """杂志风章节分点卡：暖白纸底 + 超大浅灰序号水印 + 精致白卡（搭配右下角贴纸人像，画面饱满无大片留白）。"""
    d = ImageDraw.Draw(canvas)
    ease = 1.0 - (1.0 - min(1.0, progress * 2.4)) ** 3
    slide_y = int((1.0 - ease) * 65)

    num_str = f'{max(1, step_num):02d}'
    big_f = _font('heavy', 320)
    d.text((54, 150 + slide_y), num_str, font=big_f, fill=(224, 220, 210))

    clean_hl = re.sub(r'^' + re.escape(chapter_label) + r'[，,：:\s]*', '', str(headline or '').strip()).strip()
    if not clean_hl and bullet_lines:
        clean_hl = str(bullet_lines[0]).strip()
        bullet_lines = bullet_lines[1:]
    clean_hl = (clean_hl or chapter_label)[:12]

    card_w, card_h = 880, 448
    card_img = Image.new('RGBA', (card_w + 40, card_h + 40), (0, 0, 0, 0))
    cd = ImageDraw.Draw(card_img)
    cd.rounded_rectangle((22, 28, card_w + 22, card_h + 28), radius=32, fill=(18, 18, 24, 56))
    card_img = card_img.filter(ImageFilter.GaussianBlur(12))
    cd = ImageDraw.Draw(card_img)
    cd.rounded_rectangle((14, 14, card_w + 14, card_h + 14), radius=30, fill=(255, 255, 255, 250), outline=(226, 220, 208, 255), width=2)
    # 顶部暖金细装饰条与双色角标点
    cd.rounded_rectangle((46, 36, 98, 43), radius=4, fill=(245, 192, 62, 255))
    cd.ellipse((card_w - 64, 34, card_w - 48, 50), fill=(245, 192, 62, 255))
    cd.ellipse((card_w - 38, 34, card_w - 22, 50), fill=(228, 224, 214, 255))

    cf = _font('heavy', 32)
    cw, ch = _text_size(cd, chapter_label, cf)
    cd.rounded_rectangle((46, 56, 46 + cw + 34, 56 + ch + 16), radius=12, fill=(252, 226, 114, 255))
    cd.text((63, 62), chapter_label, font=cf, fill=(24, 24, 28, 255))

    hf = _font('heavy', 54 if len(clean_hl) <= 10 else 46)
    cd.text((46, 132), clean_hl, font=hf, fill=(20, 22, 28, 255))
    cd.line((46, 212, card_w - 34, 212), fill=(236, 232, 224, 255), width=2)

    bf = _font('sub', 36)
    ly = 232
    shown = 0
    for ln in bullet_lines:
        s = str(ln or '').strip()
        if not s or s == clean_hl:
            continue
        cd.rounded_rectangle((46, ly + 10, 56, ly + 36), radius=4, fill=(240, 176, 46, 255))
        cd.text((74, ly), s[:18], font=bf, fill=(68, 72, 82, 255))
        ly += 82
        shown += 1
        if shown >= 2:
            break

    canvas.paste(card_img, ((W - (card_w + 36)) // 2, 250 + slide_y), card_img)


def _draw_data_metric_scene(
    canvas: Image.Image,
    metric_word: str,
    caption: str,
    progress: float,
) -> None:
    """杂志感大字数据冲击（无廉价黑框，无乱叠图标，通透悬浮在人像上方）。"""
    ease = 1.0 - (1.0 - min(1.0, progress * 2.5)) ** 3
    dy = int((1.0 - ease) * 55)

    overlay = Image.new('RGBA', (W, 560), (0, 0, 0, 0))
    od = ImageDraw.Draw(overlay)
    for y in range(440):
        alpha = int(125 * (1.0 - y / 440.0) ** 1.4)
        od.line((0, y, W, y), fill=(12, 14, 18, alpha))

    mf = _font('heavy', 148 if len(metric_word) <= 4 else (116 if len(metric_word) <= 6 else 92))
    mw, mh = _text_size(od, metric_word, mf)
    mx = (W - mw) // 2
    my = 148 + dy
    shadow = Image.new('RGBA', (W, 560), (0, 0, 0, 0))
    ImageDraw.Draw(shadow).text((mx, my + 8), metric_word, font=mf, fill=(0, 0, 0, 150))
    shadow = shadow.filter(ImageFilter.GaussianBlur(10))
    overlay = Image.alpha_composite(overlay, shadow)
    od = ImageDraw.Draw(overlay)
    od.text((mx, my), metric_word, font=mf, fill=(255, 216, 68, 255), stroke_width=4, stroke_fill=(24, 20, 12, 220))

    line_y = my + mh + 48
    od.line((W // 2 - 90, line_y, W // 2 + 90, line_y), fill=(255, 216, 68, 190), width=4)
    cap = str(caption or '').strip()[:15]
    if cap:
        cf = _font('sub', 38)
        cw, _ = _text_size(od, cap, cf)
        od.text(((W - cw) // 2, line_y + 22), cap, font=cf, fill=(248, 248, 252, 240), stroke_width=2, stroke_fill=(16, 16, 20, 180))

    canvas.paste(overlay, (0, 0), overlay)


def _draw_material_showcase_scene(
    canvas: Image.Image,
    material_img: Image.Image,
    label_text: str,
    progress: float,
    sticker_img: Image.Image | None = None,
) -> None:
    """公司空间素材库产品/门店卡片展示（宽幅居中精致拍立得，自动截断不溢出）。"""
    ease = 1.0 - (1.0 - min(1.0, progress * 2.3)) ** 3
    slide_y = int((1.0 - ease) * 80)

    tw, th = 760, 475
    src_ratio = material_img.width / max(1, material_img.height)
    tgt_ratio = tw / th
    if src_ratio > tgt_ratio:
        nh = material_img.height
        nw = int(nh * tgt_ratio)
        x0 = (material_img.width - nw) // 2
        cropped = material_img.crop((x0, 0, x0 + nw, nh))
    else:
        nw = material_img.width
        nh = int(nw / tgt_ratio)
        y0 = max(0, (material_img.height - nh) // 3)
        cropped = material_img.crop((0, y0, nw, min(material_img.height, y0 + nh)))
    photo = cropped.resize((tw, th), Image.LANCZOS)

    frame_w, frame_h = tw + 36, th + 96
    card = Image.new('RGBA', (frame_w + 32, frame_h + 32), (0, 0, 0, 0))
    cd = ImageDraw.Draw(card)
    cd.rounded_rectangle((20, 24, frame_w + 20, frame_h + 24), radius=26, fill=(0, 0, 0, 75))
    card = card.filter(ImageFilter.GaussianBlur(9))
    cd = ImageDraw.Draw(card)
    cd.rounded_rectangle((10, 10, frame_w + 10, frame_h + 10), radius=24, fill=(255, 255, 255, 252), outline=(228, 224, 214, 255), width=2)
    card.paste(photo, (28, 28), photo)

    lf = _font('heavy', 36)
    cap = str(label_text or '实景案例').strip()[:14]
    lw, _ = _text_size(cd, cap, lf)
    while lw > tw - 24 and len(cap) > 4:
        cap = cap[:-1]
        lw, _ = _text_size(cd, cap, lf)
    cd.text((10 + (frame_w - lw) // 2, th + 42), cap, font=lf, fill=(28, 28, 34, 255))

    px = (W - (frame_w + 32)) // 2
    py = 200 + slide_y
    canvas.paste(card, (px, py), card)
    if sticker_img is not None:
        _paste_sticker_badge(canvas, sticker_img, cx=px + frame_w - 30, cy=py + 36, bob_px=int(math.sin(progress * math.pi * 2) * 5))


def _draw_outro_brand_scene(
    canvas: Image.Image,
    cta_text: str,
    progress: float,
    logo_img: Image.Image | None = None,
    sticker_img: Image.Image | None = None,
) -> None:
    """结尾行动引导收口 + 公司 Logo / 点赞关注贴纸。"""
    d = ImageDraw.Draw(canvas)
    ease = 1.0 - (1.0 - min(1.0, progress * 2.5)) ** 3
    dy = int((1.0 - ease) * 60)

    if logo_img is not None:
        _paste_sticker_badge(canvas, logo_img, cx=W // 2, cy=240 + dy)
    if sticker_img is not None:
        _paste_sticker_badge(canvas, sticker_img, cx=860, cy=360 + dy, bob_px=int(math.sin(progress * math.pi * 2) * 8))

    cta = str(cta_text or '评论区说说你的生意')[:16]
    cf = _font('heavy', 44)
    cw, ch = _text_size(d, cta, cf)
    box_w, box_h = cw + 96, ch + 40
    margin = 20
    pill = Image.new('RGBA', (box_w + margin * 2, box_h + margin * 2), (0, 0, 0, 0))
    pd = ImageDraw.Draw(pill)
    pd.rounded_rectangle((margin, margin + 8, margin + box_w, margin + box_h + 8), radius=999, fill=(0, 0, 0, 120))
    pill = pill.filter(ImageFilter.GaussianBlur(10))
    pd = ImageDraw.Draw(pill)
    pd.rounded_rectangle((margin, margin, margin + box_w, margin + box_h), radius=999, fill=(22, 24, 30, 235), outline=(248, 204, 88, 235), width=3)
    pd.ellipse((margin + 28, margin + box_h // 2 - 9, margin + 46, margin + box_h // 2 + 9), fill=(255, 212, 68, 255))
    pd.text((margin + 62, margin + 18), cta, font=cf, fill=(255, 248, 230, 255))
    canvas.paste(pill, ((W - pill.width) // 2, 1544 + dy), pill)


# ─────────────────────────── 智能语义分镜编排（长节奏 + 素材库绑定 + 零循环） ───────────────────────────

def _extract_punch_words(text: str) -> str:
    clean = re.sub(r'[，。！？、,.!?；;：:“”""\'\'（）()《》\s]', '', str(text or ''))
    if len(clean) <= 4:
        return clean
    return clean[-4:]


def _detect_chapter_cue(text: str) -> tuple[str, int]:
    t = str(text or '')
    patterns = [
        (r'第一[层步点条招个种]', '第一层', 1),
        (r'第二[层步点条招个种]', '第二层', 2),
        (r'第三[层步点条招个种]', '第三层', 3),
        (r'第四[层步点条招个种]', '第四层', 4),
        (r'首先', '核心 01', 1),
        (r'其次', '核心 02', 2),
        (r'最后', '关键 03', 3),
    ]
    for pat, label, num in patterns:
        m = re.search(pat, t)
        if m:
            return m.group(0), num
    return '', 0


def _detect_metric_word(text: str) -> str:
    clean = re.sub(r'[，。！？、,.!?；;：:“”""\'\'（）()《》\s]', '', str(text or ''))
    # 仅匹配真正有冲击力的金额/折扣/比例/多倍数字，排除「一个」「一次」「第一层」等无意义量词
    m = re.search(r'[0-9]+(?:\.[0-9]+)?[块元万千百折倍%]|[二十三四五六七八九百千万][一二三四五六七八九十百千万]*[块元折倍成%]|满[一二三四五六七八九十0-9]+减[一二三四五六七八九十0-9]+', clean)
    if m and 2 <= len(m.group(0)) <= 6:
        return m.group(0)
    return ''


def build_collage_storyboard(
    subtitle_items: list[dict[str, Any]],
    total_dur: float,
    top_title: str = '',
    asset_pool: dict[str, Any] | None = None,
    template_id: str = '',
    template_spec: dict[str, Any] | None = None,
) -> list[dict[str, Any]]:
    """按语义与长节奏（5~8.5秒/段）智能编排 10 种差异化镜头，绑定公共素材库与公司素材库，打破机械循环。"""
    pool = asset_pool or {}
    stickers = list(pool.get('stickers') or [])
    brolls = list(pool.get('broll') or [])
    sfx_list = list(pool.get('sfx') or [])
    company_images = list(pool.get('company_images') or [])

    items = [s for s in subtitle_items if str(s.get('text') or '').strip()]
    if not items:
        items = [{'start': 0.0, 'end': total_dur, 'text': top_title or '口播干货分享', 'keyword': ''}]

    cue_break_re = re.compile(r'^(第一|第二|第三|第四|首先|其次|最后|坑也在这|但是|其实|重点|关键|记住|总结|想做|如果你)')
    groups: list[list[dict[str, Any]]] = []
    cur: list[dict[str, Any]] = []
    for seg in items:
        txt = str(seg.get('text') or '').strip()
        if not cur:
            cur.append(seg)
            continue
        span = float(seg['end']) - float(cur[0]['start'])
        is_first = len(groups) == 0
        target_dur = 4.2 if is_first else 6.4
        has_cue = bool(cue_break_re.search(txt)) and span >= 2.6
        if has_cue or span >= target_dur or len(cur) >= (3 if is_first else 4):
            groups.append(cur)
            cur = [seg]
        else:
            cur.append(seg)
    if cur:
        if len(groups) >= 2 and (float(cur[-1]['end']) - float(cur[0]['start'])) < 2.2:
            groups[-1].extend(cur)
        else:
            groups.append(cur)

    used_stickers: set[str] = set()
    used_brolls: set[str] = set()
    used_company: set[str] = set()
    layout_counts: dict[str, int] = {}
    prev_layout = ''

    director_spec = (template_spec or {}).get('director') if isinstance(template_spec, dict) else {}
    spec_layouts = [str(x).strip() for x in (director_spec.get('supportedLayouts') or []) if str(x).strip()] if isinstance(director_spec, dict) else []
    pip_order = [
        'pip_circle_top', 'pip_split_top_person', 'pip_square_bottom',
        'pip_frosted_corner', 'pip_split_top_content', 'pip_dual_circle',
    ]
    is_pip_template = (
        str(template_id or '').strip() == 'pip_six_layouts'
        or (len(spec_layouts) > 0 and any(l.startswith('pip_') for l in spec_layouts) and 'hook_sticker' not in spec_layouts)
    )
    pip_candidates = [l for l in pip_order if (not spec_layouts or l in spec_layouts)] or pip_order
    pip_layout_set = set(pip_order)

    rich_fallbacks = ['broll_ambient', 'hollow_behind', 'paper_vertical', 'beige_cards', 'material_showcase']
    has_non_logo_company = any(
        str(m.get('slot') or '').lower() != 'logo' and str(m.get('role') or '').lower() != 'logo'
        for m in company_images
    )

    shots: list[dict[str, Any]] = []
    n_groups = len(groups)
    for idx, grp in enumerate(groups):
        s_start = 0.0 if idx == 0 else float(grp[0]['start'])
        s_end = total_dur if idx == n_groups - 1 else float(groups[idx + 1][0]['start'])
        joined = ' '.join(str(x.get('text') or '') for x in grp)
        lines = [str(x.get('text') or '').strip() for x in grp if str(x.get('text') or '').strip()]
        punch = _extract_punch_words(lines[0] if lines else top_title)
        chapter_lbl, step_num = _detect_chapter_cue(joined)
        metric_word = _detect_metric_word(joined)
        is_warning = any(w in joined for w in ('坑', '骗', '亏', '别买', '不要', '续费', '断粮', '踩雷', '没了'))
        is_product_talk = any(w in joined for w in ('小程序', '系统', '后台', '产品', '门店', '店里', '工具', '案例', '模板'))

        if is_pip_template:
            if idx == 0:
                layout = pip_candidates[0]
            elif prev_layout != 'studio_clean' and idx % 3 == 2:
                layout = 'studio_clean'
            else:
                cands = [c for c in pip_candidates if c != prev_layout]
                cands.sort(key=lambda c: layout_counts.get(c, 0))
                layout = cands[0] if cands else 'studio_clean'
        elif idx == 0:
            layout = 'hook_sticker'
        elif idx == n_groups - 1 and total_dur >= 12.0:
            layout = 'outro_brand'
        elif chapter_lbl and prev_layout != 'chapter_card':
            layout = 'chapter_card'
        elif is_warning and prev_layout != 'warning_split' and layout_counts.get('warning_split', 0) < 2:
            layout = 'warning_split'
        elif is_product_talk and has_non_logo_company and prev_layout != 'material_showcase' and layout_counts.get('material_showcase', 0) < 2:
            layout = 'material_showcase'
        elif metric_word and prev_layout != 'data_metric' and layout_counts.get('data_metric', 0) < 2:
            layout = 'data_metric'
        elif prev_layout != 'studio_clean' and idx % 2 == 1:
            layout = 'studio_clean'
        else:
            candidates = [
                c for c in rich_fallbacks
                if c != prev_layout
                and (c != 'material_showcase' or has_non_logo_company)
                and (c != 'broll_ambient' or len(brolls) > 0)
            ]
            candidates.sort(key=lambda c: layout_counts.get(c, 0))
            layout = candidates[0] if candidates else 'studio_clean'

        layout_counts[layout] = layout_counts.get(layout, 0) + 1
        prev_layout = layout

        picked_sticker = _match_sticker(stickers, joined, layout, used_stickers, step_num=step_num) if layout not in pip_layout_set else None
        picked_broll = _match_broll(brolls, joined, used_brolls) if (layout in ('broll_ambient', 'data_metric') or layout in pip_layout_set) else None
        picked_company = (
            _match_company_image(company_images, joined, used_company, prefer_logo=(layout == 'outro_brand'))
            if (layout in ('material_showcase', 'outro_brand') or layout in pip_layout_set)
            else None
        )
        picked_sfx = _match_sfx(sfx_list, layout) if (idx > 0 and layout != 'studio_clean') else ''

        shot: dict[str, Any] = {
            'index': idx,
            'layout': layout,
            'start': round(s_start, 3),
            'end': round(max(s_start + 0.5, s_end), 3),
            'headline': punch,
            'chapter_label': chapter_lbl or f'要点 0{min(9, idx + 1)}',
            'step_num': step_num or (idx + 1),
            'metric_word': metric_word,
            'lines': lines,
            'summary': joined,
            'sticker_path': str(picked_sticker.get('path') or '') if picked_sticker else '',
            'sticker_name': str(picked_sticker.get('name') or '') if picked_sticker else '',
            'broll_path': str(picked_broll.get('path') or '') if picked_broll else '',
            'broll_name': str(picked_broll.get('name') or '') if picked_broll else '',
            'company_img_path': str(picked_company.get('path') or '') if picked_company else '',
            'company_img_name': str(picked_company.get('name') or '') if picked_company else '',
            'sfx_path': picked_sfx,
        }
        shots.append(shot)
    return shots


# ─────────────────────────── 高速人像 Alpha 缓存（委托独立视觉抠像插件） ───────────────────────────

def _ensure_alpha_mask_video(
    src: str,
    fps: float,
    on_progress: Callable[[float], None] | None = None,
    cancel_flag: threading.Event | None = None,
    active_ranges: list[tuple[float, float]] | None = None,
    frame_step: int = 3,
) -> str:
    """委托独立视觉抠像插件 xcy_matte_plugin 计算/复用人像灰度 Alpha 掩码视频（支持按需分段抠像）。"""
    return MATTE_PLUGIN.ensure_alpha_mask_video(
        src,
        fps,
        model='u2net',
        on_progress=on_progress,
        cancel_flag=cancel_flag,
        active_ranges=active_ranges,
        frame_step=frame_step,
    )


def _normalize_external_storyboard_shots(
    raw_shots: list[dict[str, Any]],
    total_dur: float,
    top_title: str = '',
) -> list[dict[str, Any]]:
    """规整来自 Node AI 剪辑导演插件的 StoryboardIR.shots，保证渲染层字段完整无缝衔接。"""
    shots: list[dict[str, Any]] = []
    for idx, item in enumerate(raw_shots):
        if not isinstance(item, dict):
            continue
        s_start = 0.0 if idx == 0 else max(0.0, float(item.get('start', 0.0) or 0.0))
        s_end = total_dur if idx == len(raw_shots) - 1 else max(s_start + 0.5, float(item.get('end', s_start + 5.0) or (s_start + 5.0)))
        lines = [str(x).strip() for x in (item.get('lines') or []) if str(x).strip()]
        headline = str(item.get('headline') or (lines[0] if lines else top_title) or '核心要点').strip()
        shots.append({
            'index': idx,
            'layout': str(item.get('layout') or 'studio_clean').strip() or 'studio_clean',
            'start': round(s_start, 3),
            'end': round(min(total_dur, s_end) if idx < len(raw_shots) - 1 else total_dur, 3),
            'headline': headline,
            'chapter_label': str(item.get('chapter_label') or item.get('chapterLabel') or f'要点 0{min(9, idx + 1)}'),
            'step_num': int(item.get('step_num') or item.get('stepNum') or (idx + 1)),
            'metric_word': str(item.get('metric_word') or item.get('metricWord') or ''),
            'lines': lines if lines else [headline],
            'summary': str(item.get('summary') or ' '.join(lines)),
            'sticker_path': str(item.get('sticker_path') or ''),
            'sticker_name': str(item.get('sticker_name') or ''),
            'broll_path': str(item.get('broll_path') or ''),
            'broll_name': str(item.get('broll_name') or ''),
            'company_img_path': str(item.get('company_img_path') or ''),
            'company_img_name': str(item.get('company_img_name') or ''),
            'sfx_path': str(item.get('sfx_path') or ''),
            'director_reason': str(item.get('director_reason') or ''),
        })
    return shots


# ─────────────────────────── 主渲染入口 ───────────────────────────

def render_collage_video(
    video_path: str,
    out_path: str,
    subtitle_items: list[dict[str, Any]],
    top_title: str = '',
    bgm_enabled: bool = True,
    remove_silence: bool = False,
    asset_pool: dict[str, Any] | None = None,
    storyboard: dict[str, Any] | None = None,
    template_id: str = '',
    template_spec: dict[str, Any] | None = None,
    on_progress: Callable[[float], None] | None = None,
    on_stage: Callable[[str], None] | None = None,
    cancel_flag: threading.Event | None = None,
) -> dict[str, Any]:
    """将数字人口播渲染为「多镜拼贴 / 六镜画中画」1080x1920 高清成片（全插件管线：气口精剪 + 按需抠像 + 人脸安全区 + AI 导演 + 动效 + 混音闪避 + 自动质检）。"""
    t0 = time.time()

    # 插件 6：气口精剪与时间映射（可选）
    active_video = video_path
    active_subs = list(subtitle_items or [])
    active_storyboard = storyboard
    silence_info: dict[str, Any] = {'trimmed': False, 'saved_sec': 0.0}
    if remove_silence:
        if on_stage:
            on_stage('正在运行气口精剪插件（压缩空白停顿并重映射时间轴）...')
        silence_info = SILENCE_PLUGIN.trim_silences(video_path)
        if silence_info.get('trimmed') and silence_info.get('path') and os.path.exists(silence_info['path']):
            active_video = str(silence_info['path'])
            tmap = silence_info.get('time_map') or []
            active_subs = SILENCE_PLUGIN.remap_subtitles(active_subs, tmap)
            active_storyboard = SILENCE_PLUGIN.remap_storyboard(
                active_storyboard, tmap, float(silence_info.get('new_duration') or 0)
            )

    fps, _, _, total_dur = MATTE.probe(active_video)
    if fps <= 1 or fps > 120:
        fps = 25.0
    if total_dur <= 0:
        total_dur = 15.0

    ext_shots = active_storyboard.get('shots') if isinstance(active_storyboard, dict) and isinstance(active_storyboard.get('shots'), list) else []
    if ext_shots:
        director_mode = str(active_storyboard.get('directorMode') or 'llm')
        if on_stage:
            on_stage('正在加载 AI 导演分镜与素材库资源...')
        shots = _normalize_external_storyboard_shots(ext_shots, total_dur, top_title=top_title)
    else:
        director_mode = 'fallback'
        if on_stage:
            on_stage('正在从公共素材库与公司素材库智能匹配分镜元素...')
        shots = build_collage_storyboard(
            active_subs,
            total_dur,
            top_title=top_title,
            asset_pool=asset_pool,
            template_id=template_id,
            template_spec=template_spec,
        )

    matte_ranges = [
        (float(sh['start']), float(sh['end']))
        for sh in shots
        if str(sh.get('layout') or '') in _MATTE_LAYOUTS
    ]
    if not matte_ranges:
        matte_ranges = [(0.0, min(0.5, total_dur))]

    if on_stage:
        on_stage('正在运行视觉抠像插件（按需分段加速生成/复用人像 Alpha 通道）...')
    if on_progress:
        on_progress(0.05)

    mask_video = _ensure_alpha_mask_video(
        active_video,
        fps,
        on_progress=on_progress,
        cancel_flag=cancel_flag,
        active_ranges=matte_ranges,
        frame_step=3,
    )

    # 插件 7：人脸与安全区构图分析（缓存复用）
    face_zone = FACE_ZONE_PLUGIN.analyze_face_safe_zone(active_video, mask_video, W, H)

    # 预加载各分镜选中的真实素材（SVG/PNG 贴纸、公司实拍/产品图、动态空镜 B-roll 帧）
    shot_stickers: dict[int, Image.Image | None] = {}
    shot_company_imgs: dict[int, Image.Image | None] = {}
    shot_brolls: dict[int, list[Image.Image]] = {}
    broll_cache: dict[str, list[Image.Image]] = {}
    for sh in shots:
        sidx = int(sh['index'])
        sp = str(sh.get('sticker_path') or '')
        if sp:
            target_w = 150 if sh['layout'] in ('studio_clean', 'broll_ambient', 'hook_sticker') else 160
            shot_stickers[sidx] = _load_asset_rgba(sp, target_w=target_w)
        cp = str(sh.get('company_img_path') or '')
        if cp:
            cw = 220 if sh['layout'] == 'outro_brand' else 680
            shot_company_imgs[sidx] = _load_asset_rgba(cp, target_w=cw)
        bp = str(sh.get('broll_path') or '')
        if bp:
            if bp not in broll_cache:
                broll_cache[bp] = _load_broll_frames(bp, max_frames=18)
            shot_brolls[sidx] = broll_cache[bp]

    paper_bg = _make_crumpled_paper(W, H)
    halftone_bg = _make_halftone_panel(W, H)
    beige_bg = _make_beige_bg(W, H)
    vignette = _make_cinematic_vignette(W, H)

    # 插件 9：情绪配乐选取
    bgm_file = AUDIO_MIX_PLUGIN.resolve_mood_bgm(active_video, total_dur, bgm_enabled=bgm_enabled)

    Path(out_path).parent.mkdir(parents=True, exist_ok=True)
    tmp_video = str(Path(tempfile.mkdtemp(prefix='xcy-col-')) / 'video_only.mp4')

    dec_src = subprocess.Popen(
        ['ffmpeg', '-v', 'error', '-i', active_video,
         '-vf', f'scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H}',
         '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'],
        stdout=subprocess.PIPE,
    )
    dec_mask = subprocess.Popen(
        ['ffmpeg', '-v', 'error', '-i', mask_video,
         '-vf', f'scale={W}:{H}',
         '-f', 'rawvideo', '-pix_fmt', 'gray', 'pipe:1'],
        stdout=subprocess.PIPE,
    )

    enc_name, enc_args = _pick_video_encoder()
    enc_cmd = [
        'ffmpeg', '-y', '-v', 'error',
        '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', f'{fps:.6f}', '-i', 'pipe:0',
        *enc_args,
        tmp_video,
    ]
    enc = subprocess.Popen(enc_cmd, stdin=subprocess.PIPE)

    rgb_bytes = W * H * 3
    gray_bytes = W * H
    est_frames = max(1, int(round(total_dur * fps)))
    frame_idx = 0
    cached_blurred_bg: Image.Image | None = None
    cached_dark_blurred_bg: Image.Image | None = None
    cached_blurred_idx = -999

    if on_stage:
        on_stage('正在逐帧合成素材库贴纸、空镜底纹、人像与字幕...')

    try:
        assert dec_src.stdout is not None and dec_mask.stdout is not None and enc.stdin is not None
        while True:
            if cancel_flag and cancel_flag.is_set():
                raise RuntimeError('已取消剪辑')
            raw_rgb = dec_src.stdout.read(rgb_bytes)
            if len(raw_rgb) < rgb_bytes:
                break
            raw_mask = dec_mask.stdout.read(gray_bytes)
            if len(raw_mask) < gray_bytes:
                raw_mask = b'\xff' * gray_bytes

            t = frame_idx / fps
            shot = shots[-1]
            for sh in shots:
                if sh['start'] <= t < sh['end']:
                    shot = sh
                    break
            sidx = int(shot['index'])
            shot_dur = max(0.2, shot['end'] - shot['start'])
            shot_p = max(0.0, min(1.0, (t - shot['start']) / shot_dur))
            sh_sticker = shot_stickers.get(sidx)
            sh_company = shot_company_imgs.get(sidx)
            sh_broll = shot_brolls.get(sidx) or []

            active_sub = None
            for sub in active_subs:
                if float(sub.get('start', 0)) <= t <= float(sub.get('end', 0)):
                    active_sub = sub
                    break

            layout = shot['layout']
            src_img = Image.frombytes('RGB', (W, H), raw_rgb)
            alpha_img = Image.frombytes('L', (W, H), raw_mask) if layout in _MATTE_LAYOUTS else None

            if layout in _BLUR_BG_LAYOUTS and (cached_blurred_bg is None or frame_idx - cached_blurred_idx >= 25):
                blur_tmp = src_img.resize((W // 4, H // 4), Image.BILINEAR).filter(
                    ImageFilter.GaussianBlur(14)
                ).resize((W, H), Image.BILINEAR)
                cached_blurred_bg = ImageEnhance.Brightness(blur_tmp).enhance(0.62)
                cached_dark_blurred_bg = None
                cached_blurred_idx = frame_idx

            if layout == 'hook_sticker':
                assert cached_blurred_bg is not None and alpha_img is not None
                canvas = cached_blurred_bg.copy()
                hook_scale = 0.94 + 0.045 * MOTION_PLUGIN.ease_out_cubic(shot_p)
                sticker = _sticker_person(src_img, alpha_img, outline_px=15, outline_color=(248, 243, 234), scale=hook_scale)
                px = (W - sticker.width) // 2
                py = H - sticker.height + 24
                canvas.paste(sticker, (px, py), sticker)
                canvas.paste(vignette, (0, 0), vignette)
                if sh_sticker is not None:
                    _paste_sticker_badge(canvas, sh_sticker, cx=860, cy=420, bob_px=MOTION_PLUGIN.bob_offset(shot_p, amp=9.0))
                else:
                    bulb_sc = 1.02 * (0.72 + 0.28 * MOTION_PLUGIN.ease_out_back(min(1.0, shot_p / 0.16), overshoot=1.2))
                    _draw_lightbulb_sticker(canvas, 845, 420 + MOTION_PLUGIN.bob_offset(shot_p, amp=8.0), scale=bulb_sc)
                if t <= 3.8 and top_title:
                    _draw_top_title_pill(canvas, top_title, t_sec=t, max_sec=3.8)

            elif layout == 'chapter_card':
                assert alpha_img is not None
                canvas = beige_bg.copy()
                lines = shot['lines']
                hl = lines[0] if lines else shot['headline']
                _draw_chapter_card_scene(
                    canvas,
                    chapter_label=str(shot.get('chapter_label') or '核心要点'),
                    headline=hl,
                    bullet_lines=lines[1:] if len(lines) > 1 else [top_title[:14] or '核心拆解'],
                    progress=shot_p,
                    step_num=int(shot.get('step_num') or 1),
                )
                sticker = _sticker_person(src_img, alpha_img, outline_px=14, outline_color=(255, 255, 255), scale=0.72)
                canvas.paste(sticker, (W - sticker.width + 60, H - sticker.height + 40), sticker)

            elif layout == 'data_metric':
                assert alpha_img is not None
                if sh_broll:
                    canvas = sh_broll[int(t * 6) % len(sh_broll)].copy()
                else:
                    assert cached_blurred_bg is not None
                    if cached_dark_blurred_bg is None:
                        cached_dark_blurred_bg = ImageEnhance.Brightness(cached_blurred_bg).enhance(0.72)
                    canvas = cached_dark_blurred_bg.copy()
                sticker = _sticker_person(src_img, alpha_img, outline_px=14, outline_color=(248, 242, 230), scale=0.86)
                canvas.paste(sticker, ((W - sticker.width) // 2, H - sticker.height + 70), sticker)
                lines = shot['lines']
                raw_metric = str(shot.get('metric_word') or shot['headline'] or '核心数据')
                _draw_data_metric_scene(
                    canvas,
                    metric_word=MOTION_PLUGIN.format_counting_metric(raw_metric, shot_p),
                    caption=(lines[0] if lines else top_title)[:15],
                    progress=shot_p,
                )

            elif layout == 'material_showcase':
                assert alpha_img is not None
                canvas = beige_bg.copy()
                if sh_company is not None:
                    lines = shot['lines']
                    _draw_material_showcase_scene(
                        canvas,
                        material_img=sh_company,
                        label_text=(lines[0] if lines else shot.get('company_img_name') or '实景演示')[:14],
                        progress=shot_p,
                        sticker_img=None,
                    )
                else:
                    lines = shot['lines']
                    _draw_beige_cards_scene(
                        canvas,
                        cards=[((lines[0] if lines else shot['headline'])[:8], (lines[1] if len(lines) > 1 else '抓住关键动作')[:14])],
                        tag_text=shot['headline'][:5],
                        progress=shot_p,
                    )
                sticker = _sticker_person(src_img, alpha_img, outline_px=14, outline_color=(255, 255, 255), scale=0.68)
                canvas.paste(sticker, (W - sticker.width + 80, H - sticker.height + 40), sticker)

            elif layout == 'broll_ambient':
                assert alpha_img is not None
                if sh_broll:
                    canvas = sh_broll[int(t * 6) % len(sh_broll)].copy()
                else:
                    assert cached_blurred_bg is not None
                    canvas = cached_blurred_bg.copy()
                sticker = _sticker_person(src_img, alpha_img, outline_px=15, outline_color=(250, 246, 238), scale=0.94)
                canvas.paste(sticker, ((W - sticker.width) // 2, H - sticker.height + 28), sticker)
                if sh_sticker is not None:
                    _paste_sticker_badge(canvas, sh_sticker, cx=885, cy=320, bob_px=int(math.sin(shot_p * math.pi * 2) * 6))

            elif layout == 'hollow_behind':
                assert cached_blurred_bg is not None and alpha_img is not None
                if cached_dark_blurred_bg is None:
                    cached_dark_blurred_bg = ImageEnhance.Brightness(cached_blurred_bg).enhance(0.72)
                canvas = cached_dark_blurred_bg.copy()
                _draw_hollow_behind_text(canvas, [shot['headline']])
                fg = src_img.convert('RGBA')
                fg.putalpha(alpha_img)
                canvas.paste(fg, (0, 0), fg)

            elif layout == 'paper_vertical':
                canvas = paper_bg.copy()
                lines = shot['lines']
                y_pill = lines[0][:10] if lines else top_title[:10]
                d_pill = lines[-1][:9] if len(lines) > 1 else shot['headline']
                _draw_paper_vertical_scene(
                    canvas,
                    big_vertical=shot['headline'] or '核心点',
                    yellow_pill=y_pill,
                    dark_pill=d_pill,
                    card_title=top_title[:10] or '关键拆解',
                    card_lines=lines if len(lines) >= 2 else [y_pill, '抓住核心逻辑'],
                    slide_p=shot_p,
                )
                _draw_pip_circle_person(
                    canvas,
                    src_img,
                    cx=845,
                    cy=310,
                    radius=148,
                    crop_box=face_zone.get('pip_crop'),
                )

            elif layout in ('warning_split', 'halftone_torn'):
                canvas = halftone_bg.copy()
                gray_p = src_img.convert('L').convert('RGB')
                ghost = gray_p.convert('RGBA')
                g_alpha = alpha_img.point(lambda v: int(v * 0.72))
                ghost.putalpha(g_alpha)
                ghost = ghost.resize((int(W * 0.86), int(H * 0.86)), Image.BILINEAR)
                canvas.paste(ghost, (-95, H - ghost.height + 60), ghost)
                sticker = _sticker_person(src_img, alpha_img, outline_px=16, outline_color=(255, 255, 255), scale=0.94)
                canvas.paste(sticker, (120, H - sticker.height + 28), sticker)
                if sh_sticker is not None:
                    _paste_sticker_badge(canvas, sh_sticker, cx=885, cy=420, bob_px=MOTION_PLUGIN.bob_offset(shot_p, amp=6.0))
                else:
                    _draw_red_cross(canvas, 905, 470, size=84)

            elif layout == 'beige_cards':
                canvas = beige_bg.copy()
                lines = shot['lines']
                c_title = (lines[0] if lines else shot['headline'])[:8]
                c_sub = (lines[1] if len(lines) > 1 else '抓住关键动作')[:14]
                _draw_beige_cards_scene(
                    canvas,
                    cards=[(c_title, c_sub)],
                    tag_text=shot['headline'][:5],
                    progress=shot_p,
                )
                sticker = _sticker_person(src_img, alpha_img, outline_px=14, outline_color=(255, 255, 255), scale=0.66)
                canvas.paste(sticker, (W - sticker.width + 85, H - sticker.height + 40), sticker)

            elif layout == 'pip_circle_top':
                # 六镜画中画①：全屏空镜/氛围底 + 顶部居中圆形人物画中画 + 人物标签胶囊 + 底部深色字幕条
                bg_frame = sh_broll[int(t * 6) % len(sh_broll)].copy() if sh_broll else (cached_blurred_bg.copy() if cached_blurred_bg else src_img.copy())
                canvas = bg_frame
                _draw_pip_circle_person(canvas, src_img, cx=W // 2, cy=410, radius=195, crop_box=face_zone.get('pip_crop'))
                _draw_pip_label_pill(canvas, shot.get('headline') or top_title[:10] or '核心观点', cx=W // 2, cy=655)
                bar = Image.new('RGBA', (W, 380), (10, 12, 16, 175))
                canvas.paste(bar, (0, H - 380), bar)

            elif layout == 'pip_dual_circle':
                # 六镜画中画②：深色质感底 + 顶部圆形人物 + 中部字幕 + 底部圆形重点画面（无配图时用质感暗调空镜，绝不重复叠两张人脸）
                canvas = Image.new('RGB', (W, H), (16, 18, 24))
                if cached_blurred_bg is not None:
                    canvas = ImageEnhance.Brightness(cached_blurred_bg).enhance(0.42)
                _draw_pip_circle_person(canvas, src_img, cx=W // 2, cy=410, radius=210, crop_box=face_zone.get('pip_crop'))
                fallback_ambient = ImageEnhance.Brightness(cached_blurred_bg).enhance(0.65) if cached_blurred_bg is not None else Image.new('RGB', (W, H), (28, 36, 52))
                bot_img = sh_broll[int(t * 6) % len(sh_broll)] if sh_broll else (sh_company.convert('RGB') if sh_company is not None else fallback_ambient)
                _draw_pip_circle_person(canvas, bot_img, cx=W // 2, cy=1420, radius=235, crop_box=None)

            elif layout == 'pip_square_bottom':
                # 六镜画中画③：上方 2/3 画面展示区 + 下方居中圆角方形人物画中画
                fallback_ambient = ImageEnhance.Brightness(cached_blurred_bg).enhance(0.55) if cached_blurred_bg is not None else Image.new('RGB', (W, H), (24, 30, 44))
                bg_frame = sh_broll[int(t * 6) % len(sh_broll)].copy() if sh_broll else fallback_ambient.copy()
                canvas = bg_frame
                content_img = sh_company.convert('RGB') if sh_company is not None else (sh_broll[int(t * 6) % len(sh_broll)] if sh_broll else fallback_ambient)
                _draw_rounded_image_card(canvas, content_img, (72, 190, W - 72, 990), radius=34, border_width=4)
                _draw_rounded_image_card(canvas, src_img, (320, 1050, 760, 1490), radius=46, border_width=7, crop_box=face_zone.get('pip_crop'))

            elif layout == 'pip_split_top_person':
                # 六镜画中画④：上下分屏（上半屏人物口播 + 中部字幕 + 下半屏圆角内容卡片）
                canvas = Image.new('RGB', (W, H), (14, 16, 22))
                _draw_rounded_image_card(canvas, src_img, (56, 150, W - 56, 870), radius=34, border_width=5, crop_box=face_zone.get('pip_crop'))
                fallback_ambient = ImageEnhance.Brightness(cached_blurred_bg).enhance(0.58) if cached_blurred_bg is not None else Image.new('RGB', (W, H), (26, 34, 48))
                bot_img = sh_company.convert('RGB') if sh_company is not None else (sh_broll[int(t * 6) % len(sh_broll)] if sh_broll else fallback_ambient)
                _draw_rounded_image_card(canvas, bot_img, (56, 1060, W - 56, 1740), radius=34, border_width=4)

            elif layout == 'pip_frosted_corner':
                # 六镜画中画⑤：全屏画面底 + 左下磨砂玻璃标签胶囊 + 右下白边圆形人物画中画
                fallback_ambient = ImageEnhance.Brightness(cached_blurred_bg).enhance(0.55) if cached_blurred_bg is not None else Image.new('RGB', (W, H), (22, 28, 40))
                bg_frame = sh_broll[int(t * 6) % len(sh_broll)].copy() if sh_broll else fallback_ambient.copy()
                canvas = bg_frame
                glass = Image.new('RGBA', (590, 230), (0, 0, 0, 0))
                gd = ImageDraw.Draw(glass)
                gd.rounded_rectangle((0, 0, 589, 229), radius=30, fill=(20, 24, 34, 195), outline=(255, 255, 255, 130), width=2)
                hl_txt = (shot.get('headline') or top_title[:10] or '核心要点')[:11]
                gd.text((34, 34), hl_txt, font=_font('heavy', 42), fill=(255, 214, 68, 255))
                sub_hint = (shot['lines'][0] if shot.get('lines') else '')[:14]
                if sub_hint:
                    gd.text((34, 112), sub_hint, font=_font('sub', 32), fill=(242, 244, 248, 240))
                canvas.paste(glass, (58, 1360), glass)
                _draw_pip_circle_person(canvas, src_img, cx=845, cy=1475, radius=165, crop_box=face_zone.get('pip_crop'))

            elif layout == 'pip_split_top_content':
                # 六镜画中画⑥：上下平衡分屏（上方圆角内容卡 + 中部字幕 + 下方圆形人物画中画）
                canvas = Image.new('RGB', (W, H), (15, 18, 24))
                if cached_blurred_bg is not None:
                    canvas = ImageEnhance.Brightness(cached_blurred_bg).enhance(0.45)
                fallback_ambient = ImageEnhance.Brightness(cached_blurred_bg).enhance(0.6) if cached_blurred_bg is not None else Image.new('RGB', (W, H), (28, 36, 52))
                top_img = sh_company.convert('RGB') if sh_company is not None else (sh_broll[int(t * 6) % len(sh_broll)] if sh_broll else fallback_ambient)
                _draw_rounded_image_card(canvas, top_img, (72, 190, W - 72, 850), radius=36, border_width=5)
                _draw_pip_circle_person(canvas, src_img, cx=W // 2, cy=1405, radius=215, crop_box=face_zone.get('pip_crop'))

            elif layout == 'outro_brand':
                zoom = 1.0 + 0.03 * shot_p
                canvas = MOTION_PLUGIN.animated_zoom_crop(
                    src_img,
                    zoom=zoom,
                    anchor_x=face_zone.get('face_center_x'),
                    anchor_y=face_zone.get('face_center_y'),
                )
                lines = shot['lines']
                cta = lines[-1] if lines else '评论区说说你的生意'
                _draw_outro_brand_scene(canvas, cta_text=cta, progress=shot_p, logo_img=sh_company, sticker_img=sh_sticker)

            else:  # studio_clean（纯粹干净的口播缓慢推拉呼吸镜头，围绕人脸中心推拉不裁头）
                zoom = 1.0 + 0.045 * shot_p
                canvas = MOTION_PLUGIN.animated_zoom_crop(
                    src_img,
                    zoom=zoom,
                    anchor_x=face_zone.get('face_center_x'),
                    anchor_y=face_zone.get('face_center_y'),
                )

            # 电影感顶部/底部暗角渐变（让实景/空镜/数据镜头更有景深，字幕更清晰）
            if layout in ('broll_ambient', 'data_metric', 'studio_clean', 'outro_brand', 'pip_circle_top', 'pip_frosted_corner'):
                canvas.paste(vignette, (0, 0), vignette)

            # 镜头切换瞬间叠加轻柔闪白转场（仅花字/拼贴镜切入时触发，不刺眼）
            if sidx > 0 and layout != 'studio_clean':
                MOTION_PLUGIN.apply_cut_flash(canvas, shot_p, flash_ratio=0.05, strength=0.18)

            # 绘制精准同步的竖屏字幕（自动遵循人脸安全区高度 + 轻微弹性入场）
            if active_sub:
                card_sub_y = int(face_zone.get('card_subtitle_y') or 1480)
                base_sub_y = int(face_zone.get('subtitle_y') or 1380)
                if layout in ('pip_dual_circle', 'pip_split_top_person', 'pip_split_top_content'):
                    sub_y = 965
                elif layout == 'pip_square_bottom':
                    sub_y = 1615
                elif layout == 'pip_circle_top':
                    sub_y = 1665
                elif layout == 'pip_frosted_corner':
                    sub_y = 1235
                elif layout in ('paper_vertical', 'beige_cards', 'chapter_card', 'material_showcase'):
                    sub_y = card_sub_y
                else:
                    sub_y = base_sub_y
                _draw_subtitle(
                    canvas,
                    str(active_sub.get('text') or ''),
                    y_center=sub_y,
                    highlight_word=str(active_sub.get('keyword') or ''),
                    burst=(layout in ('studio_clean', 'data_metric') and len(str(active_sub.get('text') or '')) <= 7),
                    sub_elapsed=max(0.0, t - float(active_sub.get('start', 0))),
                )

            enc.stdin.write(canvas.tobytes())
            frame_idx += 1
            if on_progress and frame_idx % 8 == 0:
                on_progress(min(0.88, 0.45 + (frame_idx / est_frames) * 0.43))

        enc.stdin.close()
        enc.wait(timeout=60)
        dec_src.wait(timeout=15)
        dec_mask.wait(timeout=15)
    finally:
        for p in (dec_src, dec_mask, enc):
            if p.poll() is None:
                p.kill()

    if on_stage:
        on_stage('正在运行音频混音插件（人声降噪 + BGM 闪避 + -14 LUFS 响度归一）...')
    if on_progress:
        on_progress(0.91)

    # 收集最多 6 个转场音效点（来自公共素材库 sfx）
    sfx_events: list[tuple[float, str]] = []
    for sh in shots:
        sp = str(sh.get('sfx_path') or '')
        if sp and os.path.exists(sp) and float(sh.get('start', 0)) >= 0.4:
            sfx_events.append((float(sh['start']), sp))
            if len(sfx_events) >= 6:
                break

    # 插件 9：音频母带混音与封装
    audio_info = AUDIO_MIX_PLUGIN.mix_master_audio_and_mux(
        video_only_path=tmp_video,
        voice_source_path=active_video,
        out_path=out_path,
        bgm_path=bgm_file,
        sfx_events=sfx_events,
        voice_clean=True,
        ducking=True,
        loudnorm=True,
    )
    try:
        os.remove(tmp_video)
        os.rmdir(os.path.dirname(tmp_video))
    except OSError:
        pass

    # 插件 10：成片自动质检
    if on_stage:
        on_stage('正在运行成片自动质检插件（黑帧 / 静音 / 响度 / 时长）...')
    if on_progress:
        on_progress(0.96)
    qc_result = QC_PLUGIN.run_post_render_qc(
        out_path,
        expected_duration=total_dur,
        expected_size=(W, H),
    )

    elapsed = round(time.time() - t0, 1)
    size_mb = round(os.path.getsize(out_path) / (1024 * 1024), 2) if os.path.exists(out_path) else 0.0
    if on_progress:
        on_progress(1.0)
    return {
        'out': out_path,
        'duration': round(total_dur, 2),
        'width': W,
        'height': H,
        'elapsed': elapsed,
        'size_mb': size_mb,
        'video_encoder': enc_name,
        'director_mode': director_mode,
        'shots': shots,
        'bgm': audio_info.get('bgm', ''),
        'audio_mix': audio_info,
        'face_zone': face_zone,
        'silence_trim': silence_info,
        'qc': qc_result,
    }
