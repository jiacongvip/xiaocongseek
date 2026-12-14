import React, { useMemo, useRef, useState } from 'react';
import {
  MousePointer2,
  Scissors,
  Copy,
  Trash2,
  Magnet,
  ZoomIn,
  ZoomOut,
  Eye,
  EyeOff,
  Lock,
  Unlock,
  Volume2,
  VolumeX,
  Maximize,
  Sparkles,
} from 'lucide-react';
import {
  EditorTool,
  MediaAsset,
  ProjectData,
  TimelineClip,
  Track,
} from '../types/editor';
import {
  clamp,
  computeSnapTime,
  formatDurationShort,
  isTrackCompatible,
  roundTime,
  trimClipEdge,
} from '../utils/timelineMath';

interface TimelinePanelProps {
  project: ProjectData;
  currentTime: number;
  totalDuration: number;
  activeTool: EditorTool;
  activeTrackId: string;
  selectedClipIds: string[];
  snapEnabled: boolean;
  pixelsPerSecond: number;
  onChangeTool: (tool: EditorTool) => void;
  onSelectTrack: (trackId: string) => void;
  onToggleTrackFlag: (trackId: string, flag: 'visible' | 'locked' | 'muted') => void;
  onSelectClips: (clipIds: string[]) => void;
  onSeek: (time: number) => void;
  onToggleSnap: () => void;
  onChangeZoom: (pps: number) => void;
  onSplitAtPlayhead: () => void;
  onSplitClipAtTime: (clipId: string, time: number) => void;
  onDuplicateSelected: () => void;
  onDeleteSelected: () => void;
  onCommitClips: (nextClips: TimelineClip[]) => void;
  onLiveUpdateClips: (nextClips: TimelineClip[]) => void;
  onDropAssetAtTime: (assetId: string, time: number, trackId?: string) => void;
}

const TRACK_HEADER_WIDTH = 184;

export const TimelinePanel: React.FC<TimelinePanelProps> = ({
  project,
  currentTime,
  totalDuration,
  activeTool,
  activeTrackId,
  selectedClipIds,
  snapEnabled,
  pixelsPerSecond,
  onChangeTool,
  onSelectTrack,
  onToggleTrackFlag,
  onSelectClips,
  onSeek,
  onToggleSnap,
  onChangeZoom,
  onSplitAtPlayhead,
  onSplitClipAtTime,
  onDuplicateSelected,
  onDeleteSelected,
  onCommitClips,
  onLiveUpdateClips,
  onDropAssetAtTime,
}) => {
  const scrollAreaRef = useRef<HTMLDivElement>(null);
  const [snapLineTime, setSnapLineTime] = useState<number | null>(null);
  const [marqueeBox, setMarqueeBox] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const [dragInfo, setDragInfo] = useState<string | null>(null);

  const timelineSpanSeconds = Math.max(30, Math.ceil(totalDuration + 12));
  const timelineWidthPx = Math.round(timelineSpanSeconds * pixelsPerSecond);

  const assetMap = useMemo(() => {
    const map = new Map<string, MediaAsset>();
    project.mediaAssets.forEach((a) => map.set(a.id, a));
    return map;
  }, [project.mediaAssets]);

  const activeTrack = project.tracks.find((t) => t.id === activeTrackId);
  const primarySelectedClip = project.clips.find((c) => c.id === selectedClipIds[0]);

  const rulerTicks = useMemo(() => {
    const step = pixelsPerSecond >= 90 ? 1 : pixelsPerSecond >= 45 ? 2 : 5;
    const ticks: number[] = [];
    for (let t = 0; t <= timelineSpanSeconds; t += step) {
      ticks.push(t);
    }
    return ticks;
  }, [pixelsPerSecond, timelineSpanSeconds]);

  const getTimeFromClientX = (clientX: number): number => {
    const el = scrollAreaRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const x = clientX - rect.left + el.scrollLeft;
    return Math.max(0, roundTime(x / pixelsPerSecond));
  };

  const handleRulerPointerDown = (e: React.PointerEvent) => {
    e.preventDefault();
    const updateScrub = (clientX: number) => {
      onSeek(getTimeFromClientX(clientX));
    };
    updateScrub(e.clientX);
    const onMove = (ev: PointerEvent) => updateScrub(ev.clientX);
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleClipPointerDown = (e: React.PointerEvent, clip: TimelineClip, track: Track) => {
    e.stopPropagation();
    onSelectTrack(track.id);

    if (activeTool === 'blade') {
      if (track.locked) return;
      const clickedTime = getTimeFromClientX(e.clientX);
      onSplitClipAtTime(clip.id, clickedTime);
      return;
    }

    if (e.shiftKey) {
      const exists = selectedClipIds.includes(clip.id);
      onSelectClips(
        exists ? selectedClipIds.filter((id) => id !== clip.id) : [...selectedClipIds, clip.id]
      );
      return;
    }

    if (!selectedClipIds.includes(clip.id)) {
      onSelectClips([clip.id]);
    }

    if (track.locked) return;

    const startX = e.clientX;
    const origStart = clip.startTime;
    const snapshotClips = project.clips;
    let latestClips = snapshotClips;
    let moved = false;

    const onMove = (ev: PointerEvent) => {
      const dxPx = ev.clientX - startX;
      if (Math.abs(dxPx) > 2) moved = true;
      const deltaSec = dxPx / pixelsPerSecond;
      const candidate = Math.max(0, origStart + deltaSec);
      const thresholdSec = 10 / pixelsPerSecond;

      const { snappedTime, snapLineTime: sLine } = computeSnapTime(
        candidate,
        snapshotClips,
        [clip.id],
        currentTime,
        thresholdSec,
        snapEnabled
      );

      setSnapLineTime(sLine);
      setDragInfo(`${snappedTime.toFixed(2)}s`);
      latestClips = snapshotClips.map((c) =>
        c.id === clip.id ? { ...c, startTime: snappedTime } : c
      );
      onLiveUpdateClips(latestClips);
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      setSnapLineTime(null);
      setDragInfo(null);
      if (moved) {
        onCommitClips(latestClips);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleTrimPointerDown = (
    e: React.PointerEvent,
    clip: TimelineClip,
    edge: 'left' | 'right',
    track: Track
  ) => {
    e.stopPropagation();
    e.preventDefault();
    if (track.locked) return;
    onSelectClips([clip.id]);

    const startX = e.clientX;
    const snapshotClips = project.clips;
    let latestClips = snapshotClips;

    const onMove = (ev: PointerEvent) => {
      const deltaSec = (ev.clientX - startX) / pixelsPerSecond;
      const trimmed = trimClipEdge(clip, edge, deltaSec);
      setDragInfo(`${trimmed.duration.toFixed(2)}s`);
      latestClips = snapshotClips.map((c) => (c.id === clip.id ? trimmed : c));
      onLiveUpdateClips(latestClips);
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      setDragInfo(null);
      onCommitClips(latestClips);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Marquee Box Selection on empty timeline canvas
  const handleCanvasPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const el = scrollAreaRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const startX = e.clientX - rect.left + el.scrollLeft;
    const startY = e.clientY - rect.top + el.scrollTop;

    let didDrag = false;
    setMarqueeBox({ x1: startX, y1: startY, x2: startX, y2: startY });

    const onMove = (ev: PointerEvent) => {
      const curX = ev.clientX - rect.left + el.scrollLeft;
      const curY = ev.clientY - rect.top + el.scrollTop;
      if (Math.abs(curX - startX) > 6 || Math.abs(curY - startY) > 6) {
        didDrag = true;
      }
      setMarqueeBox({ x1: startX, y1: startY, x2: curX, y2: curY });
    };

    const onUp = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      const endX = ev.clientX - rect.left + el.scrollLeft;
      const endY = ev.clientY - rect.top + el.scrollTop;
      setMarqueeBox(null);

      if (!didDrag) {
        onSelectClips([]);
        return;
      }

      const minX = Math.min(startX, endX);
      const maxX = Math.max(startX, endX);
      const minY = Math.min(startY, endY);
      const maxY = Math.max(startY, endY);

      const tStart = minX / pixelsPerSecond;
      const tEnd = maxX / pixelsPerSecond;

      let yCursor = 28; // ruler height
      const hitIds: string[] = [];
      for (const track of project.tracks) {
        const yTop = yCursor;
        const yBottom = yCursor + track.height;
        yCursor = yBottom;
        const yOverlap = maxY >= yTop && minY <= yBottom;
        if (!yOverlap) continue;
        for (const c of project.clips) {
          if (c.trackId !== track.id) continue;
          const xOverlap = c.startTime + c.duration >= tStart && c.startTime <= tEnd;
          if (xOverlap) hitIds.push(c.id);
        }
      }
      onSelectClips(hitIds);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const getClipColors = (kind: TimelineClip['kind']) => {
    switch (kind) {
      case 'video':
      case 'image':
        return 'bg-[#1D2B36] border-[#2E4D63]';
      case 'fancyText':
        return 'bg-[#2C2038] border-[#6B3FA0]';
      case 'subtitle':
        return 'bg-[#2B2418] border-[#8A611C]';
      case 'voiceover':
        return 'bg-[#163029] border-[#1F6E58]';
      case 'bgm':
        return 'bg-[#172838] border-[#255C8A]';
      case 'sfx':
        return 'bg-[#33202A] border-[#823359]';
    }
  };

  return (
    <section
      aria-label="多轨时间线"
      className="h-[332px] shrink-0 bg-[#14161A] border-t border-[#272B33] flex flex-col select-none"
    >
      {/* Timeline Action Toolbar */}
      <div className="h-9 shrink-0 px-3 bg-[#17191E] border-b border-[#242830] flex items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-1.5">
          {/* Tool Mode Switch */}
          <div className="flex items-center bg-[#111317] rounded p-0.5 border border-[#262A34]">
            <button
              type="button"
              onClick={() => onChangeTool('select')}
              title="选择工具 (V)"
              aria-label="选择工具"
              className={`px-2 py-1 rounded text-[11px] flex items-center gap-1 transition-colors ${
                activeTool === 'select' ? 'bg-[#00C4CC] text-[#090A0C] font-semibold' : 'text-[#9CA3AF] hover:text-white'
              }`}
            >
              <MousePointer2 className="w-3.5 h-3.5" />
              <span>选择</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeTool('blade')}
              title="分割工具 (C) · 点击片段切分"
              aria-label="分割工具"
              className={`px-2 py-1 rounded text-[11px] flex items-center gap-1 transition-colors ${
                activeTool === 'blade' ? 'bg-[#00C4CC] text-[#090A0C] font-semibold' : 'text-[#9CA3AF] hover:text-white'
              }`}
            >
              <Scissors className="w-3.5 h-3.5" />
              <span>剃刀</span>
            </button>
          </div>

          <div className="h-4 w-px bg-[#2A2E37] mx-1" />

          <button
            type="button"
            onClick={onSplitAtPlayhead}
            title="在播放头位置分割选中片段 (⌘B)"
            className="px-2 py-1 rounded hover:bg-[#23262F] text-[#D1D5DB] flex items-center gap-1 text-[11px] whitespace-nowrap"
          >
            <Scissors className="w-3.5 h-3.5" />
            <span>分割</span>
          </button>

          <button
            type="button"
            onClick={onDuplicateSelected}
            disabled={selectedClipIds.length === 0}
            title="复制选中片段"
            className="px-2 py-1 rounded hover:bg-[#23262F] disabled:opacity-35 text-[#D1D5DB] flex items-center gap-1 text-[11px] whitespace-nowrap"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>复制</span>
          </button>

          <button
            type="button"
            onClick={onDeleteSelected}
            disabled={selectedClipIds.length === 0}
            title="删除选中片段 (Delete / Backspace)"
            className="px-2 py-1 rounded hover:bg-[#3A2024] disabled:opacity-35 text-[#FCA5A5] flex items-center gap-1 text-[11px] whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>删除</span>
          </button>
        </div>

        {/* Center Status Indicator: Active Tool / Track / Selected Clip */}
        <div
          data-testid="timeline-status"
          className="hidden lg:flex items-center gap-2 text-[11px] text-[#9CA3AF] truncate"
        >
          <span>当前轨道: <strong className="text-[#E5E7EB] font-medium">{activeTrack?.name ?? '主视频轨'}</strong></span>
          <span aria-hidden="true">·</span>
          <span>
            选中:{' '}
            <strong className="text-[#00C4CC] font-medium">
              {selectedClipIds.length > 1
                ? `${selectedClipIds.length} 个片段`
                : primarySelectedClip
                  ? primarySelectedClip.name
                  : '无（工程属性）'}
            </strong>
          </span>
          {dragInfo && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular text-[#FCD34D]">{dragInfo}</span>
            </>
          )}
        </div>

        {/* Right Controls: Snap + Timeline Zoom */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleSnap}
            aria-pressed={snapEnabled}
            title="磁吸对齐开关"
            className={`px-2 py-1 rounded text-[11px] flex items-center gap-1 border transition-colors ${
              snapEnabled
                ? 'bg-[#1D2832] border-[#00C4CC]/50 text-[#00C4CC]'
                : 'bg-[#1E2128] border-[#2A2E38] text-[#8B92A0]'
            }`}
          >
            <Magnet className="w-3.5 h-3.5" />
            <span>吸附</span>
          </button>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onChangeZoom(clamp(pixelsPerSecond - 12, 20, 160))}
              aria-label="缩小时间线"
              className="p-1 rounded hover:bg-[#23262F] text-[#9CA3AF] hover:text-white"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <input
              type="range"
              aria-label="时间线缩放"
              min={20}
              max={160}
              value={pixelsPerSecond}
              onChange={(e) => onChangeZoom(Number(e.target.value))}
              className="studio-slider w-20"
            />
            <button
              type="button"
              onClick={() => onChangeZoom(clamp(pixelsPerSecond + 12, 20, 160))}
              aria-label="放大时间线"
              className="p-1 rounded hover:bg-[#23262F] text-[#9CA3AF] hover:text-white"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                const fit = clamp(Math.floor(860 / Math.max(8, totalDuration)), 24, 100);
                onChangeZoom(fit);
              }}
              title="缩放适应全片时长"
              aria-label="适应全片"
              className="p-1 rounded hover:bg-[#23262F] text-[#9CA3AF] hover:text-white"
            >
              <Maximize className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Tracks + Scrollable Canvas */}
      <div className="flex-1 flex min-h-0 overflow-y-auto overflow-x-hidden">
        {/* Left Track Headers Column */}
        <div
          style={{ width: `${TRACK_HEADER_WIDTH}px` }}
          className="shrink-0 bg-[#15171C] border-r border-[#272B33] flex flex-col"
        >
          <div className="h-7 shrink-0 border-b border-[#242830] px-3 flex items-center text-[10px] text-[#6B7280] font-mono-tabular">
            轨道控制 ({project.tracks.length})
          </div>
          {project.tracks.map((track) => {
            const isActive = track.id === activeTrackId;
            return (
              <div
                key={track.id}
                onClick={() => onSelectTrack(track.id)}
                style={{ height: `${track.height}px` }}
                className={`shrink-0 px-2.5 border-b border-[#22252D] flex items-center justify-between gap-1 cursor-pointer transition-colors ${
                  isActive ? 'bg-[#1E232B]' : 'hover:bg-[#191C22]'
                }`}
              >
                <span className={`text-[11px] truncate ${isActive ? 'text-[#00C4CC] font-semibold' : 'text-[#D1D5DB]'}`}>
                  {track.name}
                </span>
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleTrackFlag(track.id, 'visible');
                    }}
                    aria-label={`${track.visible ? '隐藏' : '显示'} ${track.name}`}
                    title={track.visible ? '隐藏轨道' : '显示轨道'}
                    className={`p-1 rounded hover:bg-[#2A2F3A] ${
                      track.visible ? 'text-[#9CA3AF]' : 'text-[#EF4444]'
                    }`}
                  >
                    {track.visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleTrackFlag(track.id, 'locked');
                    }}
                    aria-label={`${track.locked ? '解锁' : '锁定'} ${track.name}`}
                    title={track.locked ? '解锁轨道' : '锁定轨道'}
                    className={`p-1 rounded hover:bg-[#2A2F3A] ${
                      track.locked ? 'text-[#F59E0B]' : 'text-[#9CA3AF]'
                    }`}
                  >
                    {track.locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleTrackFlag(track.id, 'muted');
                    }}
                    aria-label={`${track.muted ? '取消静音' : '静音'} ${track.name}`}
                    title={track.muted ? '取消静音' : '静音轨道'}
                    className={`p-1 rounded hover:bg-[#2A2F3A] ${
                      track.muted ? 'text-[#EF4444]' : 'text-[#9CA3AF]'
                    }`}
                  >
                    {track.muted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Right Scrollable Multi-Track Timeline Canvas */}
        <div
          ref={scrollAreaRef}
          onPointerDown={handleCanvasPointerDown}
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes('application/x-yingjian-asset')) {
              e.preventDefault();
            }
          }}
          onDrop={(e) => {
            const assetId = e.dataTransfer.getData('application/x-yingjian-asset');
            if (!assetId) return;
            e.preventDefault();
            const dropTime = getTimeFromClientX(e.clientX);
            onDropAssetAtTime(assetId, dropTime);
          }}
          className={`flex-1 overflow-x-auto overflow-y-hidden relative bg-[#101216] ${
            activeTool === 'blade' ? 'cursor-crosshair' : 'cursor-default'
          }`}
        >
          <div style={{ width: `${timelineWidthPx}px` }} className="relative min-h-full">
            {/* Time Ruler */}
            <div
              onPointerDown={(e) => {
                e.stopPropagation();
                handleRulerPointerDown(e);
              }}
              className="h-7 bg-[#15171C] border-b border-[#272B33] relative cursor-ew-resize"
            >
              {/* In/Out Range Indicator Bar */}
              {project.outPoint > project.inPoint && (
                <div
                  style={{
                    left: `${project.inPoint * pixelsPerSecond}px`,
                    width: `${(project.outPoint - project.inPoint) * pixelsPerSecond}px`,
                  }}
                  className="absolute bottom-0 h-1 bg-[#00C4CC]/70 pointer-events-none"
                />
              )}

              {rulerTicks.map((t) => (
                <div
                  key={t}
                  style={{ left: `${t * pixelsPerSecond}px` }}
                  className="absolute top-0 bottom-0 border-l border-[#2C313B] pl-1 flex items-center pointer-events-none"
                >
                  <span className="text-[10px] font-mono-tabular text-[#8B92A0]">
                    {formatDurationShort(t)}
                  </span>
                </div>
              ))}
            </div>

            {/* Track Lanes */}
            {project.tracks.map((track) => {
              const laneClips = project.clips
                .filter((c) => c.trackId === track.id)
                .sort((a, b) => a.startTime - b.startTime);

              return (
                <div
                  key={track.id}
                  onDragOver={(e) => {
                    if (e.dataTransfer.types.includes('application/x-yingjian-asset')) {
                      e.preventDefault();
                    }
                  }}
                  onDrop={(e) => {
                    const assetId = e.dataTransfer.getData('application/x-yingjian-asset');
                    if (!assetId) return;
                    e.preventDefault();
                    e.stopPropagation();
                    const dropTime = getTimeFromClientX(e.clientX);
                    const asset = assetMap.get(assetId);
                    const compatTrack =
                      asset && isTrackCompatible(asset.type === 'audio' ? 'voiceover' : asset.type, track.type)
                        ? track.id
                        : undefined;
                    onDropAssetAtTime(assetId, dropTime, compatTrack);
                  }}
                  style={{ height: `${track.height}px` }}
                  className={`relative border-b border-[#1E2128] transition-colors ${
                    track.locked ? 'bg-[#141418]/80' : track.id === activeTrackId ? 'bg-[#14171D]' : ''
                  } ${!track.visible ? 'opacity-40' : ''}`}
                >
                  {laneClips.map((clip) => {
                    const leftPx = clip.startTime * pixelsPerSecond;
                    const widthPx = Math.max(18, clip.duration * pixelsPerSecond);
                    const isSelected = selectedClipIds.includes(clip.id);
                    const asset = clip.assetId ? assetMap.get(clip.assetId) : undefined;
                    const peaks = clip.waveformPeaks ?? asset?.waveformPeaks;
                    const thumbCount = Math.max(1, Math.min(10, Math.floor(widthPx / 52)));

                    return (
                      <div
                        key={clip.id}
                        data-testid={`timeline-clip-${clip.id}`}
                        onPointerDown={(e) => handleClipPointerDown(e, clip, track)}
                        style={{ left: `${leftPx}px`, width: `${widthPx}px`, top: '4px', bottom: '4px' }}
                        className={`absolute rounded overflow-hidden border group ${getClipColors(clip.kind)} ${
                          isSelected ? 'ring-2 ring-[#00C4CC] border-[#00C4CC] z-10' : 'hover:border-[#6B7280]'
                        }`}
                      >
                        {/* Filmstrip Thumbnails for Video/Image */}
                        {(clip.kind === 'video' || clip.kind === 'image') && asset && !asset.missing && (
                          <div className="absolute inset-0 flex opacity-45 pointer-events-none">
                            {Array.from({ length: thumbCount }).map((_, idx) => (
                              <img
                                key={idx}
                                src={asset.thumbnailUrl}
                                alt=""
                                referrerPolicy="no-referrer"
                                className="h-full flex-1 object-cover border-r border-black/20"
                              />
                            ))}
                          </div>
                        )}

                        {/* Waveform Bars for Audio / Voiceover / BGM / SFX */}
                        {peaks && (
                          <div
                            className={`absolute inset-x-1 bottom-0.5 flex items-end gap-[2px] pointer-events-none ${
                              clip.kind === 'video' ? 'h-4 opacity-80' : 'top-4 opacity-65'
                            }`}
                          >
                            {peaks.slice(0, Math.max(8, Math.floor(widthPx / 5))).map((p, idx) => (
                              <span
                                key={idx}
                                style={{ height: `${Math.round(p * 100)}%` }}
                                className="flex-1 bg-[#7DD3FC] rounded-t-[1px] min-w-[2px]"
                              />
                            ))}
                          </div>
                        )}

                        {/* Clip Label */}
                        <div className="relative z-10 px-2 py-0.5 flex items-center justify-between gap-1 text-[10px] text-white font-medium pointer-events-none">
                          <span className="truncate drop-shadow">
                            {clip.text || clip.name}
                          </span>
                          {clip.speed !== 1 && (
                            <span className="font-mono-tabular text-[#00C4CC] shrink-0">
                              {clip.speed}x
                            </span>
                          )}
                        </div>

                        {/* Missing Asset Indicator on Clip */}
                        {asset?.missing && (
                          <div className="absolute inset-0 bg-[#7F1D1D]/70 flex items-center justify-center text-[10px] text-[#FCA5A5] font-semibold">
                            素材丢失
                          </div>
                        )}

                        {/* Transition Badge */}
                        {clip.transitionOut && clip.transitionOut.type !== 'none' && (
                          <div
                            title={`转场: ${clip.transitionOut.type}`}
                            className="absolute right-1 bottom-1 w-4 h-4 rounded bg-[#00C4CC] text-[#090A0C] flex items-center justify-center shadow pointer-events-none"
                          >
                            <Sparkles className="w-2.5 h-2.5" />
                          </div>
                        )}

                        {/* Left / Right Trim Handles */}
                        {!track.locked && activeTool === 'select' && (
                          <>
                            <div
                              onPointerDown={(e) => handleTrimPointerDown(e, clip, 'left', track)}
                              title="拖动裁切入点"
                              className="absolute left-0 top-0 bottom-0 w-2 cursor-ew-resize hover:bg-[#00C4CC]/80 z-20"
                            />
                            <div
                              onPointerDown={(e) => handleTrimPointerDown(e, clip, 'right', track)}
                              title="拖动裁切出点"
                              className="absolute right-0 top-0 bottom-0 w-2 cursor-ew-resize hover:bg-[#00C4CC]/80 z-20"
                            />
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })}

            {/* Snap Alignment Guide Line */}
            {snapLineTime !== null && (
              <div
                style={{ left: `${snapLineTime * pixelsPerSecond}px` }}
                className="absolute top-0 bottom-0 w-px bg-[#F59E0B] z-30 pointer-events-none"
              />
            )}

            {/* Playhead Needle */}
            <div
              style={{ left: `${currentTime * pixelsPerSecond}px` }}
              className="absolute top-0 bottom-0 w-[2px] bg-[#00C4CC] z-30 pointer-events-none"
            >
              <div className="w-3 h-3 -ml-[5px] bg-[#00C4CC] rounded-b-sm shadow" />
            </div>

            {/* Marquee Selection Box */}
            {marqueeBox && (
              <div
                style={{
                  left: `${Math.min(marqueeBox.x1, marqueeBox.x2)}px`,
                  top: `${Math.min(marqueeBox.y1, marqueeBox.y2)}px`,
                  width: `${Math.abs(marqueeBox.x2 - marqueeBox.x1)}px`,
                  height: `${Math.abs(marqueeBox.y2 - marqueeBox.y1)}px`,
                }}
                className="absolute border border-[#00C4CC] bg-[#00C4CC]/15 z-40 pointer-events-none"
              />
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
