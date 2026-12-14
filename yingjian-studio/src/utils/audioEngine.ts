import { BgmPreset, SfxPreset, TimelineClip, Track } from '../types/editor';
import { generateDeterministicPeaks } from './timelineMath';

export const BGM_PRESETS: BgmPreset[] = [
  {
    id: 'bgm-lofi-city',
    name: '城市漫步 Lo-Fi Beat',
    mood: '松弛 · 都市 Vlog',
    bpm: 88,
    duration: 24,
    baseFreq: 220,
    scaleNotes: [220, 261.63, 293.66, 329.63, 392.0],
    waveformPeaks: generateDeterministicPeaks(101, 64),
  },
  {
    id: 'bgm-morning-acoustic',
    name: '晨光木吉他 Acoustic',
    mood: '温暖 · 生活记录',
    bpm: 96,
    duration: 24,
    baseFreq: 261.63,
    scaleNotes: [261.63, 293.66, 329.63, 392.0, 440.0],
    waveformPeaks: generateDeterministicPeaks(202, 64),
  },
  {
    id: 'bgm-cinema-pad',
    name: '深邃电影感 Pad',
    mood: '史诗 · 航拍叙事',
    bpm: 72,
    duration: 28,
    baseFreq: 146.83,
    scaleNotes: [146.83, 174.61, 220.0, 261.63, 293.66],
    waveformPeaks: generateDeterministicPeaks(303, 64),
  },
  {
    id: 'bgm-tech-pulse',
    name: '极简科技脉冲 Pulse',
    mood: '利落 · 产品开箱',
    bpm: 118,
    duration: 20,
    baseFreq: 196.0,
    scaleNotes: [196.0, 233.08, 293.66, 349.23, 392.0],
    waveformPeaks: generateDeterministicPeaks(404, 64),
  },
];

export const SFX_PRESETS: SfxPreset[] = [
  {
    id: 'sfx-swoosh',
    name: '转场呼啸 Swoosh',
    category: '转场',
    duration: 0.7,
    freqStart: 180,
    freqEnd: 920,
    kind: 'swoosh',
    waveformPeaks: generateDeterministicPeaks(501, 24),
  },
  {
    id: 'sfx-ding',
    name: '重点提示 Ding',
    category: '提示',
    duration: 0.8,
    freqStart: 880,
    freqEnd: 1320,
    kind: 'ding',
    waveformPeaks: generateDeterministicPeaks(502, 24),
  },
  {
    id: 'sfx-shutter',
    name: '相机快门 Shutter',
    category: '拟音',
    duration: 0.35,
    freqStart: 1400,
    freqEnd: 320,
    kind: 'shutter',
    waveformPeaks: generateDeterministicPeaks(503, 24),
  },
  {
    id: 'sfx-pop',
    name: '花字弹出 Pop',
    category: '提示',
    duration: 0.3,
    freqStart: 320,
    freqEnd: 680,
    kind: 'pop',
    waveformPeaks: generateDeterministicPeaks(504, 24),
  },
  {
    id: 'sfx-boom',
    name: '电影重低音 Boom',
    category: '氛围',
    duration: 1.4,
    freqStart: 110,
    freqEnd: 42,
    kind: 'boom',
    waveformPeaks: generateDeterministicPeaks(505, 24),
  },
  {
    id: 'sfx-click',
    name: '清脆按键 Click',
    category: '拟音',
    duration: 0.2,
    freqStart: 1200,
    freqEnd: 600,
    kind: 'click',
    waveformPeaks: generateDeterministicPeaks(506, 24),
  },
];

let sharedCtx: AudioContext | null = null;
let auditionTimer: number | null = null;
let activeNodes: AudioNode[] = [];

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedCtx) {
    sharedCtx = new Ctx();
  }
  if (sharedCtx.state === 'suspended') {
    sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
}

export function stopAudition(): void {
  if (auditionTimer !== null) {
    window.clearInterval(auditionTimer);
    auditionTimer = null;
  }
  for (const node of activeNodes) {
    try {
      node.disconnect();
    } catch {
      // ignore disconnect errors
    }
  }
  activeNodes = [];
}

export function playSfxSound(sfx: SfxPreset, volumeScale: number = 0.5): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  const gain = ctx.createGain();
  gain.connect(ctx.destination);
  const peak = Math.max(0.01, Math.min(1, volumeScale));

  if (sfx.kind === 'swoosh' || sfx.kind === 'shutter') {
    const bufferSize = Math.floor(ctx.sampleRate * sfx.duration);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.sin((i / bufferSize) * Math.PI);
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(sfx.freqStart, now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(60, sfx.freqEnd), now + sfx.duration);
    filter.Q.value = sfx.kind === 'shutter' ? 4 : 1.5;

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(peak * 0.45, now + sfx.duration * 0.25);
    gain.gain.exponentialRampToValueAtTime(0.001, now + sfx.duration);

    noise.connect(filter);
    filter.connect(gain);
    noise.start(now);
    noise.stop(now + sfx.duration);
    return;
  }

  const osc = ctx.createOscillator();
  osc.type = sfx.kind === 'boom' ? 'sine' : sfx.kind === 'ding' ? 'triangle' : 'sine';
  osc.frequency.setValueAtTime(sfx.freqStart, now);
  osc.frequency.exponentialRampToValueAtTime(Math.max(30, sfx.freqEnd), now + sfx.duration);

  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(peak * 0.4, now + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.001, now + sfx.duration);

  osc.connect(gain);
  osc.start(now);
  osc.stop(now + sfx.duration);
}

export function playBgmAudition(bgm: BgmPreset, onEnded?: () => void): void {
  stopAudition();
  const ctx = getAudioContext();
  if (!ctx) return;

  let step = 0;
  const stepMs = Math.round((60 / bgm.bpm) * 500);
  const triggerNote = () => {
    const now = ctx.currentTime;
    const note = bgm.scaleNotes[step % bgm.scaleNotes.length];
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(note, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + stepMs / 1000);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + stepMs / 1000);
    activeNodes.push(gain);
    step++;
    if (step > 16) {
      stopAudition();
      onEnded?.();
    }
  };

  triggerNote();
  auditionTimer = window.setInterval(triggerNote, stepMs);
}

export async function decodeAudioPeaksFromFile(file: File, barCount: number = 56): Promise<{ duration: number; peaks: number[] }> {
  const ctx = getAudioContext();
  if (!ctx) {
    return { duration: 5, peaks: generateDeterministicPeaks(file.name.length * 97, barCount) };
  }
  try {
    const arrayBuffer = await file.arrayBuffer();
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
    const channelData = audioBuffer.getChannelData(0);
    const step = Math.max(1, Math.floor(channelData.length / barCount));
    const peaks: number[] = [];
    for (let i = 0; i < barCount; i++) {
      let maxVal = 0;
      const start = i * step;
      const end = Math.min(channelData.length, start + step);
      for (let j = start; j < end; j++) {
        const abs = Math.abs(channelData[j]);
        if (abs > maxVal) maxVal = abs;
      }
      peaks.push(Math.max(0.08, Math.round(maxVal * 100) / 100));
    }
    return { duration: Math.max(0.5, Math.round(audioBuffer.duration * 100) / 100), peaks };
  } catch {
    return { duration: 6, peaks: generateDeterministicPeaks(file.size || 777, barCount) };
  }
}

export function computeClipAudioGain(
  clip: TimelineClip,
  track: Track | undefined,
  timelineTime: number
): number {
  if (clip.muted || track?.muted) return 0;
  const elapsed = timelineTime - clip.startTime;
  const remaining = clip.startTime + clip.duration - timelineTime;
  if (elapsed < 0 || remaining < 0) return 0;

  let env = 1;
  if (clip.fadeIn > 0 && elapsed < clip.fadeIn) {
    env = Math.min(env, elapsed / clip.fadeIn);
  }
  if (clip.fadeOut > 0 && remaining < clip.fadeOut) {
    env = Math.min(env, remaining / clip.fadeOut);
  }
  return Math.max(0, (clip.volume / 100) * env);
}

export function pickAutoBgmPreset(clips: TimelineClip[]): BgmPreset {
  const totalDur = clips.reduce((max, c) => Math.max(max, c.startTime + c.duration), 0);
  if (totalDur > 16) return BGM_PRESETS[2];
  if (clips.some((c) => c.effects?.lutPreset === 'tealOrange')) return BGM_PRESETS[0];
  return BGM_PRESETS[1];
}
