import { MediaAsset, TimelineClip } from '../types/editor';
import { roundTime } from './timelineMath';

export function splitSubtitleSentence(
  clips: TimelineClip[],
  clipId: string,
  newIdGenerator: () => string
): TimelineClip[] {
  const idx = clips.findIndex((c) => c.id === clipId && c.kind === 'subtitle');
  if (idx === -1) return clips;
  const target = clips[idx];
  if (target.duration < 0.6) return clips;

  const text = (target.text ?? '').trim();
  const midChar = Math.max(1, Math.floor(text.length / 2));
  // Prefer splitting at natural punctuation or space near center
  let splitCharIndex = midChar;
  const punctuations = ['，', '。', ',', '.', ' ', '、', '；', ';'];
  let bestDist = Infinity;
  for (let i = 1; i < text.length - 1; i++) {
    if (punctuations.includes(text[i])) {
      const dist = Math.abs(i - midChar);
      if (dist < bestDist) {
        bestDist = dist;
        splitCharIndex = i + 1;
      }
    }
  }

  const firstText = text.slice(0, splitCharIndex).trim() || text;
  const secondText = text.slice(splitCharIndex).trim() || text;
  const ratio = text.length > 0 ? Math.min(0.75, Math.max(0.25, firstText.length / text.length)) : 0.5;

  const firstDuration = roundTime(target.duration * ratio);
  const secondDuration = roundTime(target.duration - firstDuration);

  const firstClip: TimelineClip = {
    ...target,
    text: firstText,
    name: firstText.slice(0, 12),
    duration: firstDuration,
  };

  const secondClip: TimelineClip = {
    ...target,
    id: newIdGenerator(),
    text: secondText,
    name: secondText.slice(0, 12),
    startTime: roundTime(target.startTime + firstDuration),
    duration: secondDuration,
  };

  const next = [...clips];
  next.splice(idx, 1, firstClip, secondClip);
  return next;
}

export function mergeWithNextSubtitle(clips: TimelineClip[], clipId: string): TimelineClip[] {
  const subtitles = clips
    .filter((c) => c.kind === 'subtitle')
    .sort((a, b) => a.startTime - b.startTime);

  const subIdx = subtitles.findIndex((s) => s.id === clipId);
  if (subIdx === -1 || subIdx >= subtitles.length - 1) return clips;

  const current = subtitles[subIdx];
  const nextSub = subtitles[subIdx + 1];

  const mergedText = `${(current.text ?? '').trim()} ${(nextSub.text ?? '').trim()}`.trim();
  const mergedEnd = Math.max(current.startTime + current.duration, nextSub.startTime + nextSub.duration);
  const mergedClip: TimelineClip = {
    ...current,
    text: mergedText,
    name: mergedText.slice(0, 12),
    duration: roundTime(mergedEnd - current.startTime),
  };

  return clips
    .filter((c) => c.id !== nextSub.id)
    .map((c) => (c.id === current.id ? mergedClip : c));
}

const TRANSCRIPT_LINES = [
  '欢迎来到今天的工作流实战分享',
  '在光线柔和的清晨，我们先拍一组特写',
  '注意把主体放在三分线附近，预留字幕安全区',
  '切换到城市远景，让镜头节奏自然衔接',
  '最后加上柔和的环境音和收尾字幕卡',
];

export function generateAutoTranscription(
  clips: TimelineClip[],
  mediaAssets: MediaAsset[],
  subtitleTrackId: string,
  idGenerator: () => string
): TimelineClip[] {
  const speechSources = clips
    .filter((c) => {
      if (c.kind === 'voiceover') return true;
      if (c.kind === 'video') {
        const asset = mediaAssets.find((a) => a.id === c.assetId);
        return asset?.hasSpeech ?? true;
      }
      return false;
    })
    .sort((a, b) => a.startTime - b.startTime);

  if (speechSources.length === 0) return [];

  const generated: TimelineClip[] = [];
  let lineCursor = 0;

  for (const srcClip of speechSources) {
    const segmentDur = Math.max(1.8, Math.min(3.5, srcClip.duration / Math.max(1, Math.round(srcClip.duration / 2.6))));
    let cursor = srcClip.startTime;
    const end = srcClip.startTime + srcClip.duration;

    while (cursor + 0.8 < end) {
      const dur = roundTime(Math.min(segmentDur - 0.1, end - cursor));
      const text = TRANSCRIPT_LINES[lineCursor % TRANSCRIPT_LINES.length];
      lineCursor++;
      generated.push({
        id: idGenerator(),
        trackId: subtitleTrackId,
        kind: 'subtitle',
        name: text.slice(0, 12),
        startTime: roundTime(cursor),
        duration: dur,
        sourceIn: 0,
        sourceOut: dur,
        maxSourceDuration: 60,
        speed: 1,
        volume: 100,
        muted: false,
        fadeIn: 0,
        fadeOut: 0,
        text,
        stylePreset: 'cleanWhite',
        fontSize: 28,
        color: '#FFFFFF',
        bgColor: 'rgba(15,16,19,0.72)',
        posX: 50,
        posY: 85,
        scale: 100,
      });
      cursor = roundTime(cursor + dur + 0.1);
    }
  }

  return generated;
}
