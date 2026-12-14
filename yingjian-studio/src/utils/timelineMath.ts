import { AspectRatio, ClipEffects, ClipTransform, TimelineClip, TrackType } from '../types/editor';

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function roundTime(seconds: number): number {
  return Math.round(seconds * 1000) / 1000;
}

export function formatTimecode(seconds: number, fps: number = 30): string {
  const safe = Math.max(0, seconds);
  const totalFrames = Math.round(safe * fps);
  const frames = totalFrames % fps;
  const totalSeconds = Math.floor(totalFrames / fps);
  const secs = totalSeconds % 60;
  const mins = Math.floor(totalSeconds / 60) % 60;
  const hrs = Math.floor(totalSeconds / 3600);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(hrs)}:${pad(mins)}:${pad(secs)}:${pad(frames)}`;
}

export function formatDurationShort(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function getCanvasDimensions(
  aspectRatio: AspectRatio,
  resolution: '720p' | '1080p' | '4K',
  isProxy: boolean
): { width: number; height: number } {
  const baseShort = resolution === '4K' ? 2160 : resolution === '1080p' ? 1080 : 720;
  const scale = isProxy ? 0.5 : 1;
  const shortSide = Math.round(baseShort * scale);

  switch (aspectRatio) {
    case '9:16':
      return { width: shortSide, height: Math.round((shortSide * 16) / 9) };
    case '1:1':
      return { width: shortSide, height: shortSide };
    case '4:3':
      return { width: Math.round((shortSide * 4) / 3), height: shortSide };
    case '16:9':
    default:
      return { width: Math.round((shortSide * 16) / 9), height: shortSide };
  }
}

export function computeProjectDuration(clips: TimelineClip[]): number {
  if (clips.length === 0) return 0;
  return roundTime(
    clips.reduce((max, c) => Math.max(max, c.startTime + c.duration), 0)
  );
}

export function defaultTransform(): ClipTransform {
  return {
    x: 0,
    y: 0,
    scale: 100,
    rotation: 0,
    opacity: 100,
    crop: { top: 0, right: 0, bottom: 0, left: 0 },
  };
}

export function defaultEffects(): ClipEffects {
  return {
    lutPreset: 'none',
    lutIntensity: 80,
    chromaKey: { enabled: false, color: '#00b140', similarity: 35 },
    faceAvoid: { enabled: false, region: { x: 52, y: 34, w: 26, h: 34 } },
  };
}

export function isTrackCompatible(clipKind: TimelineClip['kind'], trackType: TrackType): boolean {
  if (clipKind === 'video' || clipKind === 'image') return trackType === 'video';
  if (clipKind === 'fancyText') return trackType === 'fancyText';
  if (clipKind === 'subtitle') return trackType === 'subtitle';
  if (clipKind === 'voiceover') return trackType === 'voiceover';
  if (clipKind === 'bgm') return trackType === 'bgm';
  if (clipKind === 'sfx') return trackType === 'sfx';
  return false;
}

export interface SnapResult {
  snappedTime: number;
  snapLineTime: number | null;
}

export function computeSnapTime(
  candidateTime: number,
  clips: TimelineClip[],
  excludeClipIds: string[],
  playheadTime: number,
  thresholdSeconds: number,
  snapEnabled: boolean
): SnapResult {
  const clamped = Math.max(0, roundTime(candidateTime));
  if (!snapEnabled) {
    return { snappedTime: clamped, snapLineTime: null };
  }

  const targets: number[] = [0, playheadTime];
  for (const clip of clips) {
    if (excludeClipIds.includes(clip.id)) continue;
    targets.push(clip.startTime);
    targets.push(roundTime(clip.startTime + clip.duration));
  }

  let bestTarget: number | null = null;
  let bestDist = thresholdSeconds;

  for (const target of targets) {
    const dist = Math.abs(clamped - target);
    if (dist <= bestDist) {
      bestDist = dist;
      bestTarget = target;
    }
  }

  if (bestTarget !== null) {
    return { snappedTime: roundTime(bestTarget), snapLineTime: roundTime(bestTarget) };
  }
  return { snappedTime: clamped, snapLineTime: null };
}

export function splitClipAtTime(
  clips: TimelineClip[],
  clipId: string,
  splitTime: number,
  idGenerator: () => string
): TimelineClip[] {
  const idx = clips.findIndex((c) => c.id === clipId);
  if (idx === -1) return clips;

  const target = clips[idx];
  const minPart = 0.2;
  if (splitTime <= target.startTime + minPart || splitTime >= target.startTime + target.duration - minPart) {
    return clips;
  }

  const leftDuration = roundTime(splitTime - target.startTime);
  const rightDuration = roundTime(target.duration - leftDuration);
  const sourceDelta = roundTime(leftDuration * target.speed);
  const splitSourceTime = roundTime(target.sourceIn + sourceDelta);

  const leftClip: TimelineClip = {
    ...target,
    duration: leftDuration,
    sourceOut: splitSourceTime,
    transitionOut: undefined,
  };

  const rightClip: TimelineClip = {
    ...target,
    id: idGenerator(),
    name: `${target.name} (2)`,
    startTime: roundTime(splitTime),
    duration: rightDuration,
    sourceIn: splitSourceTime,
    fadeIn: 0,
  };

  const next = [...clips];
  next.splice(idx, 1, leftClip, rightClip);
  return next;
}

export function trimClipEdge(
  clip: TimelineClip,
  edge: 'left' | 'right',
  deltaSeconds: number,
  minDuration: number = 0.3
): TimelineClip {
  if (edge === 'left') {
    const maxStart = clip.startTime + clip.duration - minDuration;
    const minStartAllowedBySource =
      clip.kind === 'video' || clip.kind === 'voiceover' || clip.kind === 'bgm' || clip.kind === 'sfx'
        ? Math.max(0, clip.startTime - clip.sourceIn / clip.speed)
        : 0;

    const newStart = clamp(roundTime(clip.startTime + deltaSeconds), minStartAllowedBySource, maxStart);
    const actualDelta = roundTime(newStart - clip.startTime);
    const newDuration = roundTime(clip.duration - actualDelta);
    const newSourceIn = roundTime(Math.max(0, clip.sourceIn + actualDelta * clip.speed));
    return {
      ...clip,
      startTime: newStart,
      duration: newDuration,
      sourceIn: newSourceIn,
    };
  }

  const maxDurationBySource =
    clip.kind === 'video' || clip.kind === 'voiceover'
      ? Math.max(minDuration, (clip.maxSourceDuration - clip.sourceIn) / clip.speed)
      : 300;
  const newDuration = clamp(roundTime(clip.duration + deltaSeconds), minDuration, maxDurationBySource);
  const newSourceOut = roundTime(clip.sourceIn + newDuration * clip.speed);
  return {
    ...clip,
    duration: newDuration,
    sourceOut: newSourceOut,
  };
}

export function duplicateClip(clip: TimelineClip, newId: string): TimelineClip {
  return {
    ...clip,
    id: newId,
    name: `${clip.name} 副本`,
    startTime: roundTime(clip.startTime + clip.duration + 0.1),
  };
}

export function checkFaceAvoidCollision(
  overlay: Pick<TimelineClip, 'posX' | 'posY' | 'scale' | 'kind'>,
  faceRegion: { x: number; y: number; w: number; h: number }
): boolean {
  const ox = overlay.posX ?? 50;
  const oy = overlay.posY ?? (overlay.kind === 'subtitle' ? 85 : 50);
  const scaleFactor = (overlay.scale ?? 100) / 100;
  const ow = (overlay.kind === 'subtitle' ? 46 : 28) * scaleFactor;
  const oh = (overlay.kind === 'subtitle' ? 10 : 12) * scaleFactor;

  const overlapX = Math.abs(ox - faceRegion.x) < (ow + faceRegion.w) / 2;
  const overlapY = Math.abs(oy - faceRegion.y) < (oh + faceRegion.h) / 2;
  return overlapX && overlapY;
}

export function generateDeterministicPeaks(seed: number, count: number = 48): number[] {
  const peaks: number[] = [];
  let s = seed || 1337;
  for (let i = 0; i < count; i++) {
    s = (s * 16807) % 2147483647;
    const base = ((s - 1) % 1000) / 1000;
    const envelope = Math.sin((i / count) * Math.PI) * 0.35 + 0.65;
    peaks.push(Math.round(clamp(base * envelope * 0.85 + 0.12, 0.08, 1) * 100) / 100);
  }
  return peaks;
}

export interface HistoryState<T> {
  past: T[];
  present: T;
  future: T[];
}

export function createHistoryState<T>(initial: T): HistoryState<T> {
  return { past: [], present: initial, future: [] };
}

export function pushHistory<T>(history: HistoryState<T>, nextPresent: T, maxSteps: number = 50): HistoryState<T> {
  const past = [...history.past, history.present];
  if (past.length > maxSteps) {
    past.shift();
  }
  return {
    past,
    present: nextPresent,
    future: [],
  };
}

export function undoHistory<T>(history: HistoryState<T>): HistoryState<T> {
  if (history.past.length === 0) return history;
  const previous = history.past[history.past.length - 1];
  const newPast = history.past.slice(0, -1);
  return {
    past: newPast,
    present: previous,
    future: [history.present, ...history.future],
  };
}

export function redoHistory<T>(history: HistoryState<T>): HistoryState<T> {
  if (history.future.length === 0) return history;
  const next = history.future[0];
  const newFuture = history.future.slice(1);
  return {
    past: [...history.past, history.present],
    present: next,
    future: newFuture,
  };
}
