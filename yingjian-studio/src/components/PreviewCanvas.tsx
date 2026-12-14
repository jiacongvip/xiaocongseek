import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Minimize2,
  ShieldAlert,
  Eye,
  Scan,
  Sparkles,
  Flag,
} from 'lucide-react';
import {
  PreviewRangeMode,
  PreviewZoomMode,
  ProjectData,
  TimelineClip,
} from '../types/editor';
import {
  checkFaceAvoidCollision,
  clamp,
  formatTimecode,
  getCanvasDimensions,
} from '../utils/timelineMath';
import {
  loadProjectRenderAssets,
  RenderContextAssets,
  renderTimelineFrameToCanvas,
} from '../utils/renderer';

interface PreviewCanvasProps {
  project: ProjectData;
  currentTime: number;
  totalDuration: number;
  isPlaying: boolean;
  isProxyMode: boolean;
  zoomMode: PreviewZoomMode;
  rangeMode: PreviewRangeMode;
  showSafeZones: boolean;
  selectedClipId: string | null;
  onTogglePlay: () => void;
  onSeek: (time: number) => void;
  onStepFrame: (deltaFrames: number) => void;
  onToggleProxy: () => void;
  onChangeZoomMode: (mode: PreviewZoomMode) => void;
  onChangeRangeMode: (mode: PreviewRangeMode) => void;
  onToggleSafeZones: () => void;
  onSetInPoint: () => void;
  onSetOutPoint: () => void;
  onSelectClip: (clipId: string) => void;
  onUpdateClipOverlay: (clipId: string, patch: Partial<TimelineClip>, commit?: boolean) => void;
  onOpenRealRenderCheck: () => void;
}

export const PreviewCanvas: React.FC<PreviewCanvasProps> = ({
  project,
  currentTime,
  totalDuration,
  isPlaying,
  isProxyMode,
  zoomMode,
  rangeMode,
  showSafeZones,
  selectedClipId,
  onTogglePlay,
  onSeek,
  onStepFrame,
  onToggleProxy,
  onChangeZoomMode,
  onChangeRangeMode,
  onToggleSafeZones,
  onSetInPoint,
  onSetOutPoint,
  onSelectClip,
  onUpdateClipOverlay,
  onOpenRealRenderCheck,
}) => {
  const stageWrapperRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const loadedAssetsRef = useRef<RenderContextAssets>({ images: new Map(), videos: new Map() });
  const [assetsReadyVersion, setAssetsReadyVersion] = useState(0);
  const [hasHeavyEffects, setHasHeavyEffects] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [snapGuide, setSnapGuide] = useState<{ x: boolean; y: boolean }>({ x: false, y: false });
  const [stageBoxSize, setStageBoxSize] = useState<{ w: number; h: number }>({ w: 640, h: 360 });

  const renderDims = useMemo(
    () => getCanvasDimensions(project.aspectRatio, project.resolution, isProxyMode),
    [project.aspectRatio, project.resolution, isProxyMode]
  );

  // Measure available preview area to compute crisp fit aspect box
  useEffect(() => {
    const el = stageWrapperRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const padW = Math.max(240, rect.width - 32);
      const padH = Math.max(160, rect.height - 32);
      const targetRatio = renderDims.width / renderDims.height;

      if (zoomMode === 'original') {
        setStageBoxSize({
          w: Math.min(renderDims.width, Math.max(padW, renderDims.width * 0.6)),
          h: Math.min(renderDims.height, Math.max(padH, renderDims.height * 0.6)),
        });
        return;
      }

      if (padW / padH > targetRatio) {
        setStageBoxSize({ w: Math.round(padH * targetRatio), h: Math.round(padH) });
      } else {
        setStageBoxSize({ w: Math.round(padW), h: Math.round(padW / targetRatio) });
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [renderDims, zoomMode]);

  // Load media images/videos whenever mediaAssets change
  useEffect(() => {
    let cancelled = false;
    loadProjectRenderAssets(project).then((loaded) => {
      if (!cancelled) {
        loadedAssetsRef.current = loaded;
        setAssetsReadyVersion((v) => v + 1);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [project.mediaAssets]);

  // Sync HTML5 video elements when seeking/playing
  useEffect(() => {
    const activeVideoClip = project.clips.find(
      (c) => c.kind === 'video' && currentTime >= c.startTime && currentTime < c.startTime + c.duration
    );
    if (!activeVideoClip || !activeVideoClip.assetId) return;
    const vid = loadedAssetsRef.current.videos.get(activeVideoClip.assetId);
    if (!vid) return;
    const sourceTime = activeVideoClip.sourceIn + (currentTime - activeVideoClip.startTime) * activeVideoClip.speed;
    if (Math.abs(vid.currentTime - (sourceTime % Math.max(0.5, vid.duration || 10))) > 0.12) {
      try {
        vid.currentTime = sourceTime % Math.max(0.5, vid.duration || 10);
      } catch {
        // ignore seek before metadata
      }
    }
  }, [currentTime, project.clips]);

  // Render current frame to canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const result = renderTimelineFrameToCanvas(
      ctx,
      canvas.width,
      canvas.height,
      project,
      currentTime,
      loadedAssetsRef.current,
      {
        isProxy: isProxyMode,
        showSafeZones,
        selectedClipId,
      }
    );
    setHasHeavyEffects(result.activeHeavyEffects);
  }, [project, currentTime, isProxyMode, showSafeZones, selectedClipId, assetsReadyVersion, renderDims]);

  const activeOverlays = useMemo(() => {
    return project.clips.filter((c) => {
      if (c.kind !== 'subtitle' && c.kind !== 'fancyText') return false;
      const track = project.tracks.find((t) => t.id === c.trackId);
      if (track && !track.visible) return false;
      return currentTime >= c.startTime && currentTime < c.startTime + c.duration;
    });
  }, [project.clips, project.tracks, currentTime]);

  const activeVideoClip = useMemo(() => {
    return project.clips.find(
      (c) => (c.kind === 'video' || c.kind === 'image') && currentTime >= c.startTime && currentTime < c.startTime + c.duration
    );
  }, [project.clips, currentTime]);

  const faceCollisionDetected = useMemo(() => {
    if (!activeVideoClip?.effects?.faceAvoid.enabled) return false;
    const faceRegion = activeVideoClip.effects.faceAvoid.region;
    return activeOverlays.some((ov) => checkFaceAvoidCollision(ov, faceRegion));
  }, [activeVideoClip, activeOverlays]);

  // Interactive drag / scale on canvas overlay handles
  const startOverlayDrag = (
    e: React.PointerEvent,
    clip: TimelineClip,
    mode: 'move' | 'scale'
  ) => {
    e.stopPropagation();
    e.preventDefault();
    onSelectClip(clip.id);
    const startX = e.clientX;
    const startY = e.clientY;
    const origX = clip.posX ?? 50;
    const origY = clip.posY ?? (clip.kind === 'subtitle' ? 86 : 50);
    const origScale = clip.scale ?? 100;
    const boxW = Math.max(100, stageBoxSize.w);
    const boxH = Math.max(100, stageBoxSize.h);

    const onMove = (ev: PointerEvent) => {
      if (mode === 'move') {
        const dxPct = ((ev.clientX - startX) / boxW) * 100;
        const dyPct = ((ev.clientY - startY) / boxH) * 100;
        let nextX = clamp(Math.round((origX + dxPct) * 10) / 10, 8, 92);
        let nextY = clamp(Math.round((origY + dyPct) * 10) / 10, 8, 92);

        const snapX = Math.abs(nextX - 50) < 2.2;
        const snapY = Math.abs(nextY - 50) < 2.2;
        if (snapX) nextX = 50;
        if (snapY) nextY = 50;
        setSnapGuide({ x: snapX, y: snapY });
        onUpdateClipOverlay(clip.id, { posX: nextX, posY: nextY }, false);
      } else {
        const delta = ev.clientX - startX + (ev.clientY - startY);
        const nextScale = clamp(Math.round(origScale + delta * 0.6), 50, 220);
        onUpdateClipOverlay(clip.id, { scale: nextScale }, false);
      }
    };

    const onUp = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      setSnapGuide({ x: false, y: false });
      if (mode === 'move') {
        const dxPct = ((ev.clientX - startX) / boxW) * 100;
        const dyPct = ((ev.clientY - startY) / boxH) * 100;
        let nextX = clamp(Math.round((origX + dxPct) * 10) / 10, 8, 92);
        let nextY = clamp(Math.round((origY + dyPct) * 10) / 10, 8, 92);
        if (Math.abs(nextX - 50) < 2.2) nextX = 50;
        if (Math.abs(nextY - 50) < 2.2) nextY = 50;
        onUpdateClipOverlay(clip.id, { posX: nextX, posY: nextY }, true);
      } else {
        const delta = ev.clientX - startX + (ev.clientY - startY);
        const nextScale = clamp(Math.round(origScale + delta * 0.6), 50, 220);
        onUpdateClipOverlay(clip.id, { scale: nextScale }, true);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const toggleFullscreen = () => {
    const container = stageWrapperRef.current?.parentElement;
    if (!container) return;
    if (!document.fullscreenElement) {
      container.requestFullscreen?.().then(() => setIsFullscreen(true)).catch(() => setIsFullscreen((f) => !f));
    } else {
      document.exitFullscreen?.().then(() => setIsFullscreen(false)).catch(() => setIsFullscreen(false));
    }
  };

  return (
    <section
      aria-label="视频预览播放器"
      className={`flex-1 flex flex-col min-w-0 bg-[#0F1013] overflow-hidden select-none ${
        isFullscreen ? 'fixed inset-0 z-50' : ''
      }`}
    >
      {/* Preview Top Options Bar */}
      <div className="h-9 shrink-0 px-3 bg-[#14161A] border-b border-[#242830] flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-1.5">
          <div className="flex items-center bg-[#1C1F26] rounded p-0.5 border border-[#2A2E38]">
            <button
              type="button"
              onClick={() => onChangeRangeMode('full')}
              className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                rangeMode === 'full' ? 'bg-[#2D3340] text-white' : 'text-[#8B92A0] hover:text-white'
              }`}
            >
              整片预览
            </button>
            <button
              type="button"
              onClick={() => onChangeRangeMode('range')}
              className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                rangeMode === 'range' ? 'bg-[#2D3340] text-[#00C4CC]' : 'text-[#8B92A0] hover:text-white'
              }`}
            >
              区间预览
            </button>
          </div>

          <button
            type="button"
            onClick={onToggleProxy}
            title="切换代理片(流畅低分辨率)或原片(高清)"
            className={`px-2 py-1 rounded text-[11px] font-medium border transition-colors whitespace-nowrap ${
              isProxyMode
                ? 'bg-[#1D2832] border-[#00C4CC]/50 text-[#00C4CC]'
                : 'bg-[#1C1F26] border-[#2A2E38] text-[#D1D5DB] hover:text-white'
            }`}
          >
            {isProxyMode ? '代理片 (流畅)' : '原片画质'}
          </button>

          <button
            type="button"
            onClick={onOpenRealRenderCheck}
            className="px-2 py-1 rounded bg-[#1C1F26] hover:bg-[#262B35] border border-[#2A2E38] text-[11px] text-[#E5E7EB] flex items-center gap-1 whitespace-nowrap"
          >
            <Eye className="w-3 h-3 text-[#00C4CC]" />
            <span>真实渲染查看</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleSafeZones}
            aria-pressed={showSafeZones}
            className={`px-2 py-1 rounded text-[11px] border flex items-center gap-1 whitespace-nowrap transition-colors ${
              showSafeZones
                ? 'bg-[#1D2832] border-[#00C4CC]/60 text-[#00C4CC]'
                : 'bg-[#1C1F26] border-[#2A2E38] text-[#9CA3AF] hover:text-white'
            }`}
          >
            <Scan className="w-3 h-3" />
            <span>安全区</span>
          </button>

          <div className="flex items-center bg-[#1C1F26] rounded p-0.5 border border-[#2A2E38]">
            <button
              type="button"
              onClick={() => onChangeZoomMode('fit')}
              className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                zoomMode === 'fit' ? 'bg-[#2D3340] text-white' : 'text-[#8B92A0] hover:text-white'
              }`}
            >
              适应
            </button>
            <button
              type="button"
              onClick={() => onChangeZoomMode('original')}
              className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                zoomMode === 'original' ? 'bg-[#2D3340] text-white' : 'text-[#8B92A0] hover:text-white'
              }`}
            >
              1:1 原比例
            </button>
          </div>

          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label="全屏预览"
            title="全屏预览"
            className="p-1 rounded bg-[#1C1F26] hover:bg-[#262B35] border border-[#2A2E38] text-[#9CA3AF] hover:text-white"
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Notices Banner (Heavy Effects + Face Avoid Collision) */}
      {(hasHeavyEffects || faceCollisionDetected) && (
        <div className="px-3 py-1 bg-[#1D1912] border-b border-[#5C4318] flex items-center justify-between gap-3 text-[11px] shrink-0">
          {hasHeavyEffects && (
            <span className="flex items-center gap-1.5 text-[#FCD34D]">
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>已启用重效果（抠像 / 调色 / 避脸）：实时为近似，最终以渲染为准</span>
            </span>
          )}
          {faceCollisionDetected && (
            <span className="flex items-center gap-1.5 text-[#F87171] font-medium ml-auto">
              <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
              <span>字幕或花字与人脸避让区重叠，请在画布中拖动避开</span>
            </span>
          )}
        </div>
      )}

      {/* Stage Canvas Viewport */}
      <div
        ref={stageWrapperRef}
        className={`flex-1 flex items-center justify-center p-4 bg-[#0B0C0E] relative ${
          zoomMode === 'original' ? 'overflow-auto' : 'overflow-hidden'
        }`}
      >
        <div
          style={{ width: `${stageBoxSize.w}px`, height: `${stageBoxSize.h}px` }}
          className="relative bg-black shadow-2xl border border-[#252830] shrink-0 overflow-hidden"
        >
          <canvas
            ref={canvasRef}
            data-testid="preview-canvas"
            width={renderDims.width}
            height={renderDims.height}
            className="w-full h-full block"
          />

          {/* Center alignment snap guides while dragging */}
          {snapGuide.x && (
            <div className="absolute inset-y-0 left-1/2 w-px bg-[#00C4CC] pointer-events-none" />
          )}
          {snapGuide.y && (
            <div className="absolute inset-x-0 top-1/2 h-px bg-[#00C4CC] pointer-events-none" />
          )}

          {/* Interactive Overlay Handles for Subtitles & FancyText */}
          {activeOverlays.map((ov) => {
            const isSelected = ov.id === selectedClipId;
            const leftPct = ov.posX ?? 50;
            const topPct = ov.posY ?? (ov.kind === 'subtitle' ? 86 : 50);
            const estW = ov.kind === 'subtitle' ? '64%' : '36%';
            const estH = ov.kind === 'subtitle' ? '13%' : '14%';
            return (
              <div
                key={ov.id}
                onPointerDown={(e) => startOverlayDrag(e, ov, 'move')}
                title="拖动调整位置，拖拽右下角控制点缩放"
                style={{
                  left: `${leftPct}%`,
                  top: `${topPct}%`,
                  width: estW,
                  height: estH,
                  transform: `translate(-50%, -50%) scale(${(ov.scale ?? 100) / 100})`,
                }}
                className={`absolute cursor-move transition-colors ${
                  isSelected
                    ? 'border border-[#00C4CC] bg-[#00C4CC]/5'
                    : 'border border-transparent hover:border-white/40'
                }`}
              >
                {isSelected && (
                  <>
                    <span className="absolute -top-5 left-0 px-1.5 py-0.5 rounded bg-[#00C4CC] text-[#090A0C] text-[10px] font-semibold whitespace-nowrap">
                      {ov.kind === 'subtitle' ? '字幕' : '花字'} · 拖动定位
                    </span>
                    <button
                      type="button"
                      aria-label="缩放叠加层"
                      onPointerDown={(e) => startOverlayDrag(e, ov, 'scale')}
                      className="absolute -right-1.5 -bottom-1.5 w-3.5 h-3.5 rounded-sm bg-white border-2 border-[#00C4CC] cursor-nwse-resize"
                    />
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Transport & Scrub Bar */}
      <div className="shrink-0 bg-[#14161A] border-t border-[#242830] px-3 py-2 space-y-1.5">
        <div className="flex items-center gap-2">
          <input
            type="range"
            aria-label="预览进度条"
            min={0}
            max={Math.max(1, totalDuration)}
            step={1 / project.fps}
            value={Math.min(currentTime, Math.max(1, totalDuration))}
            onChange={(e) => onSeek(parseFloat(e.target.value))}
            className="studio-slider flex-1"
          />
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-mono-tabular">
            <span data-testid="current-timecode" className="text-[#00C4CC] font-semibold">
              {formatTimecode(currentTime, project.fps)}
            </span>
            <span className="text-[#4B5563]">/</span>
            <span className="text-[#9CA3AF]">{formatTimecode(totalDuration, project.fps)}</span>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onSeek(0)}
              aria-label="跳到开头"
              title="跳到开头"
              className="p-1.5 rounded text-[#9CA3AF] hover:text-white hover:bg-[#23262F]"
            >
              <SkipBack className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onStepFrame(-1)}
              aria-label="上一帧"
              title="上一帧 (←)"
              className="p-1.5 rounded text-[#9CA3AF] hover:text-white hover:bg-[#23262F]"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onTogglePlay}
              aria-label={isPlaying ? '暂停' : '播放'}
              title="播放 / 暂停 (Space)"
              className="w-8 h-8 rounded-full bg-[#00C4CC] hover:bg-[#00D6DF] text-[#090A0C] flex items-center justify-center transition-colors mx-1"
            >
              {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
            </button>
            <button
              type="button"
              onClick={() => onStepFrame(1)}
              aria-label="下一帧"
              title="下一帧 (→)"
              className="p-1.5 rounded text-[#9CA3AF] hover:text-white hover:bg-[#23262F]"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center gap-1.5 text-[11px]">
            <button
              type="button"
              onClick={onSetInPoint}
              title="设置区间入点 (I)"
              className="px-2 py-1 rounded bg-[#1E2128] hover:bg-[#292E38] border border-[#2C303A] text-[#D1D5DB] flex items-center gap-1"
            >
              <Flag className="w-3 h-3 text-[#00C4CC]" />
              <span>入点 {project.inPoint.toFixed(1)}s</span>
            </button>
            <button
              type="button"
              onClick={onSetOutPoint}
              title="设置区间出点 (O)"
              className="px-2 py-1 rounded bg-[#1E2128] hover:bg-[#292E38] border border-[#2C303A] text-[#D1D5DB] flex items-center gap-1"
            >
              <span>出点 {project.outPoint.toFixed(1)}s</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
