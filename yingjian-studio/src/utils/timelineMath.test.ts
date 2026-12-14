import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatTimecode,
  computeSnapTime,
  splitClipAtTime,
  trimClipEdge,
  checkFaceAvoidCollision,
  createHistoryState,
  pushHistory,
  undoHistory,
  redoHistory,
} from './timelineMath';
import { splitSubtitleSentence, mergeWithNextSubtitle } from './subtitleTools';
import { TimelineClip } from '../types/editor';

function makeVideoClip(overrides: Partial<TimelineClip> = {}): TimelineClip {
  return {
    id: 'clip-1',
    trackId: 'track-video',
    kind: 'video',
    name: 'Test Clip',
    startTime: 2,
    duration: 6,
    sourceIn: 0,
    sourceOut: 6,
    maxSourceDuration: 12,
    speed: 1,
    volume: 100,
    muted: false,
    fadeIn: 0,
    fadeOut: 0,
    ...overrides,
  };
}

test('formatTimecode formats seconds at 30fps accurately', () => {
  assert.equal(formatTimecode(0, 30), '00:00:00:00');
  assert.equal(formatTimecode(1.5, 30), '00:00:01:15');
  assert.equal(formatTimecode(65, 30), '00:01:05:00');
});

test('computeSnapTime snaps to nearby clip edge and playhead', () => {
  const clips = [makeVideoClip({ id: 'c1', startTime: 0, duration: 4 })];
  const snapped = computeSnapTime(4.12, clips, ['c2'], 10, 0.25, true);
  assert.equal(snapped.snappedTime, 4);
  assert.equal(snapped.snapLineTime, 4);

  const unsnapped = computeSnapTime(4.12, clips, ['c2'], 10, 0.25, false);
  assert.equal(unsnapped.snappedTime, 4.12);
  assert.equal(unsnapped.snapLineTime, null);
});

test('splitClipAtTime splits clip into two contiguous clips preserving sourceIn/sourceOut', () => {
  let seq = 0;
  const clip = makeVideoClip({ startTime: 2, duration: 6, sourceIn: 1, sourceOut: 7 });
  const result = splitClipAtTime([clip], 'clip-1', 5, () => `clip-new-${++seq}`);
  assert.equal(result.length, 2);
  assert.equal(result[0].startTime, 2);
  assert.equal(result[0].duration, 3);
  assert.equal(result[0].sourceIn, 1);
  assert.equal(result[0].sourceOut, 4);
  assert.equal(result[1].startTime, 5);
  assert.equal(result[1].duration, 3);
  assert.equal(result[1].sourceIn, 4);
  assert.equal(result[1].sourceOut, 7);
});

test('trimClipEdge trims left and right edges within source bounds', () => {
  const clip = makeVideoClip({ startTime: 2, duration: 6, sourceIn: 1, sourceOut: 7, maxSourceDuration: 10 });
  const leftTrimmed = trimClipEdge(clip, 'left', 1.5);
  assert.equal(leftTrimmed.startTime, 3.5);
  assert.equal(leftTrimmed.duration, 4.5);
  assert.equal(leftTrimmed.sourceIn, 2.5);

  const rightTrimmed = trimClipEdge(clip, 'right', 10);
  assert.equal(rightTrimmed.duration, 9); // clamped by maxSourceDuration (10 - 1 = 9)
});

test('checkFaceAvoidCollision detects subtitle overlapping face box', () => {
  const faceRegion = { x: 50, y: 40, w: 24, h: 30 };
  assert.equal(checkFaceAvoidCollision({ kind: 'subtitle', posX: 50, posY: 42, scale: 100 }, faceRegion), true);
  assert.equal(checkFaceAvoidCollision({ kind: 'subtitle', posX: 50, posY: 88, scale: 100 }, faceRegion), false);
});

test('subtitle split and merge preserve text and timeline span', () => {
  let seq = 1;
  const sub = makeVideoClip({
    id: 'sub-1',
    trackId: 'track-sub',
    kind: 'subtitle',
    startTime: 0,
    duration: 4,
    text: '你好世界，欢迎来到映剪工作台',
  });
  const split = splitSubtitleSentence([sub], 'sub-1', () => `sub-${++seq}`);
  assert.equal(split.length, 2);
  assert.equal(split[0].text, '你好世界，');
  assert.equal(split[1].text, '欢迎来到映剪工作台');
  assert.equal(split[0].duration + split[1].duration, 4);

  const merged = mergeWithNextSubtitle(split, 'sub-1');
  assert.equal(merged.length, 1);
  assert.equal(merged[0].duration, 4);
  assert.match(merged[0].text ?? '', /你好世界/);
});

test('undoHistory and redoHistory navigate state stack cleanly', () => {
  let h = createHistoryState<number[]>([1]);
  h = pushHistory(h, [1, 2]);
  h = pushHistory(h, [1, 2, 3]);
  assert.deepEqual(h.present, [1, 2, 3]);

  h = undoHistory(h);
  assert.deepEqual(h.present, [1, 2]);
  h = undoHistory(h);
  assert.deepEqual(h.present, [1]);
  h = redoHistory(h);
  assert.deepEqual(h.present, [1, 2]);
});
