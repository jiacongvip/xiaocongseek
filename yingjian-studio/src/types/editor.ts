export type MediaType = 'video' | 'image' | 'audio';

export type TrackType = 'video' | 'fancyText' | 'subtitle' | 'voiceover' | 'bgm' | 'sfx';

export type AspectRatio = '16:9' | '9:16' | '1:1' | '4:3';

export type LutPreset = 'none' | 'cinematic' | 'tealOrange' | 'warmFilm' | 'mono';

export type TransitionType = 'none' | 'crossDissolve' | 'dipToBlack' | 'slideLeft';

export type FancyVariant = 'headline' | 'popBadge' | 'sticker' | 'arrow' | 'introCard' | 'outroCard';

export type FancyAnimation = 'none' | 'fadeUp' | 'popIn' | 'slideIn';

export type SubtitleStylePreset = 'cleanWhite' | 'cinemaYellow' | 'darkBox' | 'cyanOutline';

export type EditorTool = 'select' | 'blade';

export type LeftTab = 'media' | 'audio' | 'text' | 'subtitle' | 'effects';

export type PreviewZoomMode = 'fit' | 'original';

export type PreviewRangeMode = 'full' | 'range';

export interface MediaAsset {
  id: string;
  name: string;
  type: MediaType;
  duration: number;
  width: number;
  height: number;
  fps: number;
  src: string;
  proxySrc: string;
  thumbnailUrl: string;
  originalPath: string;
  missing?: boolean;
  hasSpeech?: boolean;
  waveformPeaks?: number[];
  indexedDbKey?: string;
  createdAt: number;
}

export interface Track {
  id: string;
  type: TrackType;
  name: string;
  visible: boolean;
  locked: boolean;
  muted: boolean;
  height: number;
}

export interface ClipCrop {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface ClipTransform {
  x: number; // % offset from center (-50..50)
  y: number; // % offset from center (-50..50)
  scale: number; // % (10..300)
  rotation: number; // deg (-180..180)
  opacity: number; // 0..100
  crop: ClipCrop;
}

export interface ClipEffects {
  lutPreset: LutPreset;
  lutIntensity: number; // 0..100
  chromaKey: {
    enabled: boolean;
    color: string;
    similarity: number; // 0..100
  };
  faceAvoid: {
    enabled: boolean;
    region: {
      x: number; // center % 0..100
      y: number; // center % 0..100
      w: number; // width %
      h: number; // height %
    };
  };
}

export interface TransitionSpec {
  type: TransitionType;
  duration: number; // seconds
}

export type ClipKind = 'video' | 'image' | 'fancyText' | 'subtitle' | 'voiceover' | 'bgm' | 'sfx';

export interface TimelineClip {
  id: string;
  trackId: string;
  kind: ClipKind;
  name: string;
  startTime: number;
  duration: number;
  sourceIn: number;
  sourceOut: number;
  maxSourceDuration: number;
  speed: number;
  volume: number; // 0..200
  muted: boolean;
  fadeIn: number;
  fadeOut: number;
  assetId?: string;
  transform?: ClipTransform;
  effects?: ClipEffects;
  transitionOut?: TransitionSpec;
  // Subtitle / FancyText properties
  text?: string;
  stylePreset?: SubtitleStylePreset;
  fancyVariant?: FancyVariant;
  animation?: FancyAnimation;
  fontSize?: number;
  color?: string;
  bgColor?: string;
  accentColor?: string;
  posX?: number; // % 0..100
  posY?: number; // % 0..100
  scale?: number; // % 50..250
  rotation?: number; // deg
  // Audio / BGM / SFX
  bgmMode?: 'auto' | 'manual';
  bgmTrackId?: string;
  sfxId?: string;
  waveformPeaks?: number[];
  detachedFromClipId?: string;
}

export interface ProjectData {
  id: string;
  name: string;
  aspectRatio: AspectRatio;
  fps: 24 | 30 | 60;
  resolution: '720p' | '1080p' | '4K';
  createdAt: number;
  updatedAt: number;
  inPoint: number;
  outPoint: number;
  tracks: Track[];
  clips: TimelineClip[];
  mediaAssets: MediaAsset[];
}

export interface RecentProjectMeta {
  id: string;
  name: string;
  aspectRatio: AspectRatio;
  fps: 24 | 30 | 60;
  duration: number;
  updatedAt: number;
  thumbnailUrl?: string;
}

export interface BgmPreset {
  id: string;
  name: string;
  mood: string;
  bpm: number;
  duration: number;
  baseFreq: number;
  scaleNotes: number[];
  waveformPeaks: number[];
}

export interface SfxPreset {
  id: string;
  name: string;
  category: '转场' | '提示' | '拟音' | '氛围';
  duration: number;
  freqStart: number;
  freqEnd: number;
  kind: 'swoosh' | 'ding' | 'shutter' | 'pop' | 'boom' | 'click';
  waveformPeaks: number[];
}

export interface ExportSettings {
  rangeMode: PreviewRangeMode;
  inTime: number;
  outTime: number;
  resolution: '720p' | '1080p' | '4K';
  bitrate: '6Mbps' | '15Mbps' | '35Mbps';
  format: 'webm' | 'mp4';
}

export interface ExportJob {
  id: string;
  projectId: string;
  projectName: string;
  settings: ExportSettings;
  status: 'queued' | 'rendering' | 'completed' | 'cancelled' | 'failed';
  progress: number;
  outputUrl?: string;
  outputPath: string;
  fileSizeBytes?: number;
  createdAt: number;
  completedAt?: number;
  error?: string;
}
