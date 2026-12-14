#!/usr/bin/env python3
"""生成 7 首人设故事高频情绪背景音乐（纯乐器无版权，无缝循环，直接输出 192k 立体声 MP3）。

对应 7 大老板 IP / 人物故事常用情绪场景：
1. story_startup.mp3    创业史 · 温暖叙事（温暖吉他/钢琴分解和弦）
2. story_betrayal.mp3   背叛转折 · 伤感弦乐（小调钢琴 + 低沉弦乐铺底）
3. story_monologue.mp3  内心独白 · 沉静钢琴（空灵慢板钢琴独奏）
4. story_memory.mp3     故事回忆 · 湖畔钢琴（抒情温暖钢琴旋律）
5. story_hardship.mp3   苦难经历 · 深情提琴（深沉大提琴 + 慢板钢琴）
6. story_mentor.mp3     贵人相助 · 史诗压迫（低音战鼓 + 史诗弦乐压迫感）
7. story_ambition.mp3   励志激情 · 凌云燃曲（激昂上升弦乐 + 清脆节拍）
"""
from __future__ import annotations

import os
import shutil
import subprocess
import sys
import tempfile
import wave

import numpy as np

SR = 44100


def midi_to_hz(m: float) -> float:
    return 440.0 * (2.0 ** ((m - 69.0) / 12.0))


def piano_note(midi: float, dur: float, vel: float = 0.7) -> np.ndarray:
    n = int(dur * SR)
    t = np.arange(n) / SR
    f = midi_to_hz(midi)
    # 温暖电钢/立式钢琴谐波包络
    sig = (
        1.00 * np.sin(2 * np.pi * f * t) * np.exp(-t * 1.9)
        + 0.42 * np.sin(2 * np.pi * f * 2 * t) * np.exp(-t * 3.2)
        + 0.16 * np.sin(2 * np.pi * f * 3 * t) * np.exp(-t * 5.0)
        + 0.06 * np.sin(2 * np.pi * f * 4 * t) * np.exp(-t * 7.5)
    )
    attack = min(n, int(0.012 * SR))
    sig[:attack] *= np.linspace(0, 1, attack)
    release = min(n, int(0.08 * SR))
    sig[-release:] *= np.linspace(1, 0, release)
    return sig * vel


def string_pad(midis: list[float], dur: float, vel: float = 0.35, warm: bool = True) -> np.ndarray:
    n = int(dur * SR)
    t = np.arange(n) / SR
    out = np.zeros(n)
    for m in midis:
        f = midi_to_hz(m)
        vib = 1.0 + 0.0025 * np.sin(2 * np.pi * 4.5 * t)
        ph = 2 * np.pi * np.cumsum(f * vib) / SR
        tone = np.sin(ph) + (0.35 if warm else 0.55) * np.sin(2 * ph) + (0.12 if warm else 0.28) * np.sin(3 * ph)
        out += tone
    out /= max(1, len(midis))
    atk = min(n // 3, int(0.45 * SR))
    rel = min(n // 3, int(0.55 * SR))
    env = np.ones(n)
    env[:atk] = np.linspace(0, 1, atk) ** 1.4
    env[-rel:] = np.linspace(1, 0, rel) ** 1.4
    return out * env * vel


def cello_note(midi: float, dur: float, vel: float = 0.55) -> np.ndarray:
    n = int(dur * SR)
    t = np.arange(n) / SR
    f = midi_to_hz(midi)
    vib = 1.0 + 0.004 * np.sin(2 * np.pi * 5.2 * t) * np.clip(t / 0.3, 0, 1)
    ph = 2 * np.pi * np.cumsum(f * vib) / SR
    sig = 0.9 * np.sin(ph) + 0.5 * np.sin(2 * ph) + 0.25 * np.sin(3 * ph) + 0.1 * np.sin(4 * ph)
    atk = min(n // 3, int(0.22 * SR))
    rel = min(n // 3, int(0.25 * SR))
    env = np.ones(n)
    env[:atk] = np.linspace(0, 1, atk)
    env[-rel:] = np.linspace(1, 0, rel)
    return sig * env * vel


def epic_drum(dur: float = 0.45, vel: float = 0.85) -> np.ndarray:
    n = int(dur * SR)
    t = np.arange(n) / SR
    f = 115.0 * np.exp(-t * 14.0) + 38.0
    ph = 2 * np.pi * np.cumsum(f) / SR
    boom = np.sin(ph) * np.exp(-t * 5.2)
    rng = np.random.default_rng(7)
    slap = rng.standard_normal(n) * np.exp(-t * 55.0) * 0.25
    return np.tanh((boom + slap) * 1.5) * vel


def add_stereo_reverb(mono: np.ndarray, wet: float = 0.28) -> np.ndarray:
    n = len(mono)
    left = mono.copy()
    right = mono.copy()
    taps_l = [(0.037, 0.34), (0.079, 0.24), (0.143, 0.16), (0.221, 0.10)]
    taps_r = [(0.043, 0.34), (0.089, 0.24), (0.157, 0.16), (0.239, 0.10)]
    for d, g in taps_l:
        s = int(d * SR)
        if s < n:
            left[s:] += mono[:-s] * g * wet
    for d, g in taps_r:
        s = int(d * SR)
        if s < n:
            right[s:] += mono[:-s] * g * wet
    stereo = np.stack([left, right], axis=-1)
    peak = float(np.abs(stereo).max()) + 1e-9
    stereo = stereo / peak * 0.82
    fade = int(0.6 * SR)
    stereo[:fade] *= np.linspace(0, 1, fade)[:, None]
    stereo[-fade:] *= np.linspace(1, 0, fade)[:, None]
    return stereo


def mix_at(buf: np.ndarray, sig: np.ndarray, sec: float) -> None:
    o = int(sec * SR)
    if o >= len(buf):
        return
    end = min(len(buf), o + len(sig))
    buf[o:end] += sig[:end - o]


def render_progression(
    chords: list[list[float]],
    melody: list[tuple[float, float, float]],
    bar_sec: float,
    loops: int = 2,
    pad_vel: float = 0.30,
    arp_vel: float = 0.42,
    warm_pad: bool = True,
    cello_bass: bool = False,
    epic_pulse: bool = False,
    upbeat_pulse: bool = False,
) -> np.ndarray:
    total_bars = len(chords) * loops
    total_sec = total_bars * bar_sec
    buf = np.zeros(int(total_sec * SR))
    for lp in range(loops):
        base_bar = lp * len(chords)
        for bi, ch in enumerate(chords):
            t0 = (base_bar + bi) * bar_sec
            mix_at(buf, string_pad(ch, bar_sec * 1.08, vel=pad_vel, warm=warm_pad), t0)
            if cello_bass:
                mix_at(buf, cello_note(ch[0] - 12, bar_sec * 1.05, vel=0.52), t0)
            # 分解和弦织体
            steps = 8 if upbeat_pulse else 4
            step_d = bar_sec / steps
            for s in range(steps):
                note = ch[s % len(ch)] + (12 if s >= len(ch) else 0)
                mix_at(buf, piano_note(note, step_d * 1.6, vel=arp_vel * (0.95 if s % 2 == 0 else 0.72)), t0 + s * step_d)
            if epic_pulse:
                mix_at(buf, epic_drum(0.55, vel=0.72), t0)
                mix_at(buf, epic_drum(0.40, vel=0.45), t0 + bar_sec * 0.5)
                mix_at(buf, epic_drum(0.35, vel=0.55), t0 + bar_sec * 0.75)
            if upbeat_pulse:
                mix_at(buf, epic_drum(0.28, vel=0.46), t0)
                mix_at(buf, epic_drum(0.24, vel=0.38), t0 + bar_sec * 0.5)
        for beat_t, m, d in melody:
            mix_at(buf, piano_note(m, d, vel=0.58), lp * len(chords) * bar_sec + beat_t)
    return add_stereo_reverb(buf, wet=0.32)


def build_tracks() -> dict[str, np.ndarray]:
    tracks: dict[str, np.ndarray] = {}

    # 1. 创业史 · 温暖叙事（C大调温暖进行 C - G - Am - F）
    tracks['story_startup'] = render_progression(
        chords=[[48, 55, 60, 64], [43, 50, 55, 59], [45, 52, 57, 60], [41, 48, 53, 57]],
        melody=[(0.0, 72, 1.2), (1.2, 74, 0.9), (2.2, 76, 1.5), (4.0, 74, 1.1), (5.2, 71, 1.4), (7.0, 72, 1.8), (9.0, 69, 1.5), (10.5, 72, 1.4)],
        bar_sec=3.0, loops=2, pad_vel=0.26, arp_vel=0.44,
    )

    # 2. 背叛转折 · 伤感弦乐（Am小调伤感 Am - F - Dm - E）
    tracks['story_betrayal'] = render_progression(
        chords=[[45, 52, 57, 60], [41, 48, 53, 57], [38, 45, 50, 53], [40, 47, 52, 56]],
        melody=[(0.3, 69, 1.6), (2.0, 72, 1.2), (3.4, 71, 1.5), (5.8, 69, 1.4), (7.5, 65, 1.8), (9.6, 64, 2.0)],
        bar_sec=3.0, loops=2, pad_vel=0.34, arp_vel=0.36, cello_bass=True,
    )

    # 3. 内心独白 · 沉静钢琴（F大调空灵慢板 F - C - Dm - Bb）
    tracks['story_monologue'] = render_progression(
        chords=[[41, 48, 53, 57], [48, 55, 60, 64], [38, 45, 50, 53], [46, 53, 58, 62]],
        melody=[(0.0, 77, 1.8), (2.0, 76, 1.4), (3.6, 72, 2.0), (6.2, 74, 1.6), (8.2, 69, 2.2), (10.8, 70, 2.0)],
        bar_sec=3.2, loops=2, pad_vel=0.18, arp_vel=0.46,
    )

    # 4. 故事回忆 · 湖畔钢琴（G大调抒情叙事 G - Em - C - D）
    tracks['story_memory'] = render_progression(
        chords=[[43, 50, 55, 59], [40, 47, 52, 55], [48, 55, 60, 64], [50, 57, 62, 66]],
        melody=[(0.0, 71, 1.3), (1.4, 74, 1.2), (2.8, 76, 1.6), (4.8, 74, 1.2), (6.2, 71, 1.5), (8.2, 72, 1.5), (10.0, 69, 1.8)],
        bar_sec=3.0, loops=2, pad_vel=0.22, arp_vel=0.45,
    )

    # 5. 苦难经历 · 深情提琴（Dm深沉慢板 Dm - Bb - Gm - A）
    tracks['story_hardship'] = render_progression(
        chords=[[38, 45, 50, 53], [46, 53, 58, 62], [43, 50, 55, 58], [45, 52, 57, 61]],
        melody=[(0.4, 65, 1.9), (2.5, 69, 1.6), (4.6, 67, 1.8), (6.8, 65, 1.6), (8.8, 62, 2.2), (11.2, 64, 1.8)],
        bar_sec=3.2, loops=2, pad_vel=0.38, arp_vel=0.30, cello_bass=True,
    )

    # 6. 贵人相助 · 史诗压迫（Cm史诗低音战鼓 Cm - Ab - Fm - G）
    tracks['story_mentor'] = render_progression(
        chords=[[36, 43, 48, 51], [44, 51, 56, 60], [41, 48, 53, 56], [43, 50, 55, 59]],
        melody=[(0.0, 60, 1.4), (1.5, 63, 1.2), (2.8, 67, 1.6), (5.0, 68, 1.4), (6.6, 67, 1.6), (8.6, 65, 1.4), (10.2, 67, 1.8)],
        bar_sec=2.8, loops=2, pad_vel=0.40, arp_vel=0.28, warm_pad=False, cello_bass=True, epic_pulse=True,
    )

    # 7. 励志激情 · 凌云燃曲（D大调激昂逆袭 D - A - Bm - G）
    tracks['story_ambition'] = render_progression(
        chords=[[50, 57, 62, 66], [45, 52, 57, 61], [47, 54, 59, 62], [43, 50, 55, 59]],
        melody=[(0.0, 74, 0.9), (1.0, 76, 0.9), (2.0, 78, 1.2), (3.4, 81, 1.4), (5.0, 78, 1.0), (6.2, 76, 1.1), (7.6, 74, 1.4), (9.2, 78, 1.6)],
        bar_sec=2.6, loops=2, pad_vel=0.36, arp_vel=0.42, warm_pad=False, upbeat_pulse=True,
    )

    return tracks


def save_mp3(stereo: np.ndarray, out_mp3: str) -> None:
    ffmpeg = shutil.which('ffmpeg') or 'ffmpeg'
    with tempfile.NamedTemporaryFile(suffix='.wav', delete=False) as tmp:
        wav_path = tmp.name
    try:
        pcm = (np.clip(stereo, -1.0, 1.0) * 32767).astype('<i2')
        with wave.open(wav_path, 'wb') as w:
            w.setnchannels(2)
            w.setsampwidth(2)
            w.setframerate(SR)
            w.writeframes(pcm.tobytes())
        subprocess.run(
            [ffmpeg, '-y', '-v', 'error', '-i', wav_path, '-c:a', 'libmp3lame', '-b:a', '192k', out_mp3],
            check=True,
        )
    finally:
        if os.path.exists(wav_path):
            os.remove(wav_path)


def main() -> None:
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    out_dir = sys.argv[1] if len(sys.argv) > 1 else os.path.join(root, 'assets', 'music')
    os.makedirs(out_dir, exist_ok=True)
    tracks = build_tracks()
    for name, stereo in tracks.items():
        mp3 = os.path.join(out_dir, f'{name}.mp3')
        save_mp3(stereo, mp3)
        dur = len(stereo) / SR
        print(f'  {name}.mp3  {dur:.1f}s  {os.path.getsize(mp3)//1024}KB')


if __name__ == '__main__':
    main()
