import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TopBar } from './components/TopBar';
import { AssetSidebar } from './components/AssetSidebar';
import { PreviewCanvas } from './components/PreviewCanvas';
import { InspectorPanel } from './components/InspectorPanel';
import { TimelinePanel } from './components/TimelinePanel';
import { ExportModal, ProjectModal, RealRenderModal, ShortcutModal } from './components/Modals';
import {
  AspectRatio,
  BgmPreset,
  EditorTool,
  ExportJob,
  ExportSettings,
  FancyVariant,
  LeftTab,
  LutPreset,
  MediaAsset,
  PreviewRangeMode,
  PreviewZoomMode,
  ProjectData,
  RecentProjectMeta,
  SfxPreset,
  SubtitleStylePreset,
  TimelineClip,
  TransitionType,
} from './types/editor';
import {
  computeProjectDuration,
  createHistoryState,
  defaultEffects,
  defaultTransform,
  duplicateClip,
  generateDeterministicPeaks,
  HistoryState,
  isTrackCompatible,
  pushHistory,
  redoHistory,
  roundTime,
  splitClipAtTime,
  undoHistory,
} from './utils/timelineMath';
import {
  generateAutoTranscription,
  mergeWithNextSubtitle,
  splitSubtitleSentence,
} from './utils/subtitleTools';
import {
  BGM_PRESETS,
  decodeAudioPeaksFromFile,
  pickAutoBgmPreset,
  playSfxSound,
  SFX_PRESETS,
} from './utils/audioEngine';
import { createBlankProject, createSeedDemoProject, makeId } from './utils/seedData';
import {
  deleteProjectFromStorage,
  getLastActiveProjectId,
  listRecentProjects,
  loadExportHistory,
  loadProjectFromStorage,
  saveBlobToDb,
  saveExportHistory,
  saveProjectToStorage,
} from './utils/storage';
import { exportTimelineToVideo } from './utils/renderer';

function formatClock(ts: number): string {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
}

export default function App() {
  const [project, setProject] = useState<ProjectData>(() => createSeedDemoProject());
  const [clipHistory, setClipHistory] = useState<HistoryState<TimelineClip[]>>(() =>
    createHistoryState(createSeedDemoProject().clips)
  );
  const [recentProjects, setRecentProjects] = useState<RecentProjectMeta[]>([]);
  const [isDirty, setIsDirty] = useState(false);
  const [saveStatusText, setSaveStatusText] = useState('已加载工程');
  const [isBooting, setIsBooting] = useState(true);

  // Studio UI states
  const [leftTab, setLeftTab] = useState<LeftTab>('media');
  const [activeTool, setActiveTool] = useState<EditorTool>('select');
  const [activeTrackId, setActiveTrackId] = useState<string>('track-video');
  const [selectedClipIds, setSelectedClipIds] = useState<string[]>(['clip-v1']);
  const [currentTime, setCurrentTime] = useState<number>(0.6);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isProxyMode, setIsProxyMode] = useState(false);
  const [zoomMode, setZoomMode] = useState<PreviewZoomMode>('fit');
  const [rangeMode, setRangeMode] = useState<PreviewRangeMode>('full');
  const [showSafeZones, setShowSafeZones] = useState(true);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [pixelsPerSecond, setPixelsPerSecond] = useState(56);
  const [isLoadingMedia, setIsLoadingMedia] = useState(false);

  // Modals
  const [projectModalOpen, setProjectModalOpen] = useState(false);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [realRenderOpen, setRealRenderOpen] = useState(false);
  const [shortcutOpen, setShortcutOpen] = useState(false);

  // Export Queue
  const [exportJobs, setExportJobs] = useState<ExportJob[]>(() => loadExportHistory());
  const abortControllersRef = useRef<Map<string, AbortController>>(new Map());

  // Toast feedback
  const [toast, setToast] = useState<{ message: string; kind: 'info' | 'error' } | null>(null);
  const showToast = useCallback((message: string, kind: 'info' | 'error' = 'info') => {
    setToast({ message, kind });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Initial load from storage
  useEffect(() => {
    let mounted = true;
    (async () => {
      const lastId = getLastActiveProjectId();
      let initial: ProjectData | null = null;
      if (lastId) {
        initial = await loadProjectFromStorage(lastId);
      }
      if (!initial) {
        initial = createSeedDemoProject();
        saveProjectToStorage(initial);
      }
      if (!mounted) return;
      setProject(initial);
      setClipHistory(createHistoryState(initial.clips));
      setRecentProjects(listRecentProjects());
      setSelectedClipIds(initial.clips[0] ? [initial.clips[0].id] : []);
      setSaveStatusText(`已保存 · ${formatClock(initial.updatedAt)}`);
      setIsDirty(false);
      setIsBooting(false);
    })();
    return () => {
      mounted = false;
    };
  }, []);

  // Keep project.clips synced with clipHistory.present
  const currentProjectWithClips = useMemo(
    () => ({ ...project, clips: clipHistory.present }),
    [project, clipHistory.present]
  );

  const totalDuration = useMemo(
    () => computeProjectDuration(clipHistory.present),
    [clipHistory.present]
  );

  const selectedClip = useMemo(() => {
    if (selectedClipIds.length !== 1) return null;
    return clipHistory.present.find((c) => c.id === selectedClipIds[0]) ?? null;
  }, [clipHistory.present, selectedClipIds]);

  // Commit / Live clip helpers
  const commitClips = useCallback((nextClips: TimelineClip[]) => {
    setClipHistory((h) => pushHistory(h, nextClips));
    setIsDirty(true);
  }, []);

  const liveUpdateClips = useCallback((nextClips: TimelineClip[]) => {
    setClipHistory((h) => ({ ...h, present: nextClips }));
    setIsDirty(true);
  }, []);

  const handleUndo = useCallback(() => {
    setClipHistory((h) => undoHistory(h));
    setIsDirty(true);
  }, []);

  const handleRedo = useCallback(() => {
    setClipHistory((h) => redoHistory(h));
    setIsDirty(true);
  }, []);

  // Save & Auto-save
  const handleSaveProject = useCallback(
    (isAuto = false) => {
      const toSave: ProjectData = {
        ...project,
        clips: clipHistory.present,
        updatedAt: Date.now(),
      };
      saveProjectToStorage(toSave);
      setProject(toSave);
      setRecentProjects(listRecentProjects());
      setIsDirty(false);
      setSaveStatusText(isAuto ? `已自动保存 ${formatClock(toSave.updatedAt)}` : `已保存 ${formatClock(toSave.updatedAt)}`);
      if (!isAuto) showToast('工程已保存');
    },
    [project, clipHistory.present, showToast]
  );

  useEffect(() => {
    if (!isDirty) return;
    const timer = window.setInterval(() => {
      handleSaveProject(true);
    }, 15000);
    return () => window.clearInterval(timer);
  }, [isDirty, handleSaveProject]);

  // Playback loop + SFX trigger
  const lastFrameTimeRef = useRef<number | null>(null);
  const prevPlayheadRef = useRef<number>(currentTime);

  useEffect(() => {
    if (!isPlaying) {
      lastFrameTimeRef.current = null;
      return;
    }

    let rafId = 0;
    const minT = rangeMode === 'range' ? project.inPoint : 0;
    const maxT = rangeMode === 'range' ? Math.max(project.inPoint + 0.5, project.outPoint) : Math.max(1, totalDuration);

    const step = (now: number) => {
      if (lastFrameTimeRef.current === null) {
        lastFrameTimeRef.current = now;
      }
      const dt = (now - lastFrameTimeRef.current) / 1000;
      lastFrameTimeRef.current = now;

      setCurrentTime((prev) => {
        const next = prev + dt;
        // Trigger SFX if playhead crosses sfx clip start
        const sfxTrack = project.tracks.find((t) => t.type === 'sfx');
        if (!sfxTrack?.muted) {
          for (const c of clipHistory.present) {
            if (c.kind === 'sfx' && !c.muted && c.startTime >= prev && c.startTime < next) {
              const sfx = SFX_PRESETS.find((s) => s.id === c.sfxId);
              if (sfx) playSfxSound(sfx, (c.volume / 100) * 0.5);
            }
          }
        }
        prevPlayheadRef.current = next;
        if (next >= maxT) {
          setIsPlaying(false);
          return minT;
        }
        return roundTime(next);
      });

      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [isPlaying, rangeMode, project.inPoint, project.outPoint, totalDuration, clipHistory.present, project.tracks]);

  const handleTogglePlay = useCallback(() => {
    setIsPlaying((playing) => {
      if (!playing) {
        const minT = rangeMode === 'range' ? project.inPoint : 0;
        const maxT = rangeMode === 'range' ? project.outPoint : totalDuration;
        if (currentTime >= maxT - 0.05 || currentTime < minT) {
          setCurrentTime(minT);
        }
      }
      return !playing;
    });
  }, [rangeMode, project.inPoint, project.outPoint, totalDuration, currentTime]);

  const handleStepFrame = useCallback(
    (deltaFrames: number) => {
      setIsPlaying(false);
      setCurrentTime((t) => roundTime(Math.max(0, Math.min(Math.max(1, totalDuration), t + deltaFrames / project.fps))));
    },
    [project.fps, totalDuration]
  );

  // Clip editing actions
  const handleSplitAtPlayhead = useCallback(() => {
    let targetId = selectedClipIds[0];
    if (!targetId) {
      const underPlayhead = clipHistory.present.find(
        (c) => c.trackId === activeTrackId && currentTime > c.startTime + 0.2 && currentTime < c.startTime + c.duration - 0.2
      );
      targetId = underPlayhead?.id ?? '';
    }
    if (!targetId) {
      showToast('请先选中要分割的片段，或将播放头移至片段中间', 'error');
      return;
    }
    const next = splitClipAtTime(clipHistory.present, targetId, currentTime, () => makeId('clip'));
    if (next === clipHistory.present) {
      showToast('播放头位置太靠近片段边缘，无法分割', 'error');
      return;
    }
    commitClips(next);
    showToast('已在播放头位置分割片段');
  }, [selectedClipIds, clipHistory.present, activeTrackId, currentTime, commitClips, showToast]);

  const handleSplitClipAtTime = useCallback(
    (clipId: string, time: number) => {
      const next = splitClipAtTime(clipHistory.present, clipId, time, () => makeId('clip'));
      if (next !== clipHistory.present) {
        commitClips(next);
        showToast('已切分片段');
      }
    },
    [clipHistory.present, commitClips, showToast]
  );

  const handleDuplicateSelected = useCallback(() => {
    if (selectedClipIds.length === 0) return;
    const copies = clipHistory.present
      .filter((c) => selectedClipIds.includes(c.id))
      .map((c) => duplicateClip(c, makeId('clip')));
    commitClips([...clipHistory.present, ...copies]);
    setSelectedClipIds(copies.map((c) => c.id));
  }, [selectedClipIds, clipHistory.present, commitClips]);

  const handleDeleteSelected = useCallback(() => {
    if (selectedClipIds.length === 0) return;
    const lockedTrackIds = new Set(project.tracks.filter((t) => t.locked).map((t) => t.id));
    const next = clipHistory.present.filter(
      (c) => !(selectedClipIds.includes(c.id) && !lockedTrackIds.has(c.trackId))
    );
    commitClips(next);
    setSelectedClipIds([]);
  }, [selectedClipIds, project.tracks, clipHistory.present, commitClips]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditingInput =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);
      if (isEditingInput) return;

      const mod = e.metaKey || e.ctrlKey;
      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleStepFrame(-1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleStepFrame(1);
      } else if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if (mod && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        handleSplitAtPlayhead();
      } else if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSaveProject(false);
      } else if (e.key.toLowerCase() === 'v' && !mod) {
        setActiveTool('select');
      } else if (e.key.toLowerCase() === 'c' && !mod) {
        setActiveTool('blade');
      } else if (e.key.toLowerCase() === 'i' && !mod) {
        setProject((p) => ({ ...p, inPoint: roundTime(currentTime) }));
        setIsDirty(true);
      } else if (e.key.toLowerCase() === 'o' && !mod) {
        setProject((p) => ({ ...p, outPoint: Math.max(roundTime(p.inPoint + 0.5), roundTime(currentTime)) }));
        setIsDirty(true);
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        handleDeleteSelected();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleTogglePlay,
    handleStepFrame,
    handleUndo,
    handleRedo,
    handleSplitAtPlayhead,
    handleSaveProject,
    handleDeleteSelected,
    currentTime,
  ]);

  // Project Management handlers
  const handleCreateNewProject = (name: string, ratio: AspectRatio, fps: 24 | 30 | 60) => {
    const fresh = createBlankProject(name, ratio, fps);
    saveProjectToStorage(fresh);
    setProject(fresh);
    setClipHistory(createHistoryState(fresh.clips));
    setRecentProjects(listRecentProjects());
    setSelectedClipIds([]);
    setCurrentTime(0);
    setIsPlaying(false);
    setIsDirty(false);
    setSaveStatusText(`已新建 · ${formatClock(Date.now())}`);
    showToast(`已创建新工程「${fresh.name}」`);
  };

  const handleOpenRecentProject = async (projectId: string) => {
    const loaded = await loadProjectFromStorage(projectId);
    if (!loaded) {
      showToast('无法加载该工程文件', 'error');
      return;
    }
    setProject(loaded);
    setClipHistory(createHistoryState(loaded.clips));
    setRecentProjects(listRecentProjects());
    setSelectedClipIds(loaded.clips[0] ? [loaded.clips[0].id] : []);
    setCurrentTime(0);
    setIsPlaying(false);
    setIsDirty(false);
    setSaveStatusText(`已打开 · ${formatClock(loaded.updatedAt)}`);
  };

  const handleSaveAsProject = (newName: string) => {
    const cloned: ProjectData = {
      ...project,
      id: makeId('proj'),
      name: newName,
      clips: clipHistory.present,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    saveProjectToStorage(cloned);
    setProject(cloned);
    setRecentProjects(listRecentProjects());
    setIsDirty(false);
    setSaveStatusText(`已另存 · ${formatClock(cloned.updatedAt)}`);
    showToast(`已另存为「${newName}」`);
  };

  const handleExportJsonFile = () => {
    const data: ProjectData = { ...project, clips: clipHistory.present };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.name.replace(/\s+/g, '_')}.yingjian.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('已下载工程 JSON 文件');
  };

  const handleImportProjectFile = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as ProjectData;
      if (!parsed || !Array.isArray(parsed.tracks) || !Array.isArray(parsed.clips)) {
        throw new Error('无效的工程文件格式');
      }
      const imported: ProjectData = { ...parsed, id: parsed.id || makeId('proj'), updatedAt: Date.now() };
      saveProjectToStorage(imported);
      setProject(imported);
      setClipHistory(createHistoryState(imported.clips));
      setRecentProjects(listRecentProjects());
      setProjectModalOpen(false);
      setIsDirty(false);
      showToast(`已打开工程「${imported.name}」`);
    } catch {
      showToast('打开失败：请确保导入有效的 .json 工程文件', 'error');
    }
  };

  // Media Import & Relinking
  const extractFileToAsset = async (file: File): Promise<MediaAsset> => {
    const blobKey = makeId('blob');
    await saveBlobToDb(blobKey, file);
    const objUrl = URL.createObjectURL(file);
    const mime = file.type;

    if (mime.startsWith('image/')) {
      const dims = await new Promise<{ w: number; h: number }>((resolve) => {
        const img = new Image();
        img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
        img.onerror = () => resolve({ w: 1920, h: 1080 });
        img.src = objUrl;
      });
      return {
        id: makeId('asset'),
        name: file.name,
        type: 'image',
        duration: 5,
        width: dims.w,
        height: dims.h,
        fps: project.fps,
        src: objUrl,
        proxySrc: objUrl,
        thumbnailUrl: objUrl,
        originalPath: `/LocalImports/${file.name}`,
        indexedDbKey: blobKey,
        createdAt: Date.now(),
      };
    }

    if (mime.startsWith('audio/')) {
      const { duration, peaks } = await decodeAudioPeaksFromFile(file);
      return {
        id: makeId('asset'),
        name: file.name,
        type: 'audio',
        duration,
        width: 0,
        height: 0,
        fps: project.fps,
        src: objUrl,
        proxySrc: objUrl,
        thumbnailUrl: '',
        originalPath: `/LocalImports/${file.name}`,
        hasSpeech: true,
        waveformPeaks: peaks,
        indexedDbKey: blobKey,
        createdAt: Date.now(),
      };
    }

    // Video
    const meta = await new Promise<{ duration: number; w: number; h: number; thumb: string }>((resolve) => {
      const vid = document.createElement('video');
      vid.preload = 'metadata';
      vid.muted = true;
      vid.src = objUrl;
      const fallback = () => resolve({ duration: 6, w: 1920, h: 1080, thumb: '' });
      vid.onloadeddata = () => {
        vid.currentTime = Math.min(0.5, vid.duration / 2 || 0);
      };
      vid.onseeked = () => {
        try {
          const c = document.createElement('canvas');
          c.width = 320;
          c.height = 180;
          const ctx = c.getContext('2d');
          ctx?.drawImage(vid, 0, 0, c.width, c.height);
          resolve({
            duration: Math.max(1, Math.round(vid.duration * 100) / 100),
            w: vid.videoWidth || 1920,
            h: vid.videoHeight || 1080,
            thumb: c.toDataURL('image/jpeg', 0.7),
          });
        } catch {
          fallback();
        }
      };
      vid.onerror = fallback;
      window.setTimeout(fallback, 2500);
    });

    return {
      id: makeId('asset'),
      name: file.name,
      type: 'video',
      duration: meta.duration,
      width: meta.w,
      height: meta.h,
      fps: project.fps,
      src: objUrl,
      proxySrc: objUrl,
      thumbnailUrl: meta.thumb || '/src/assets/images/clip_city_night_1794907050675.jpg',
      originalPath: `/LocalImports/${file.name}`,
      hasSpeech: true,
      waveformPeaks: generateDeterministicPeaks(file.size || 456, 48),
      indexedDbKey: blobKey,
      createdAt: Date.now(),
    };
  };

  const handleImportFiles = async (files: FileList) => {
    setIsLoadingMedia(true);
    try {
      const added: MediaAsset[] = [];
      for (const file of Array.from(files)) {
        const asset = await extractFileToAsset(file);
        added.push(asset);
      }
      setProject((p) => ({ ...p, mediaAssets: [...added, ...p.mediaAssets] }));
      setIsDirty(true);
      showToast(`已导入 ${added.length} 个本地素材`);
    } catch {
      showToast('素材导入失败，请检查文件格式', 'error');
    } finally {
      setIsLoadingMedia(false);
    }
  };

  const handleRelinkAsset = async (assetId: string, files: FileList) => {
    const file = files[0];
    if (!file) return;
    const extracted = await extractFileToAsset(file);
    setProject((p) => ({
      ...p,
      mediaAssets: p.mediaAssets.map((a) =>
        a.id === assetId
          ? {
              ...extracted,
              id: assetId,
              name: file.name,
              missing: false,
            }
          : a
      ),
    }));
    setIsDirty(true);
    showToast(`已完成素材重连：${file.name}`);
  };

  const handleRelinkWithExisting = (missingAssetId: string, replacementAssetId: string) => {
    const rep = project.mediaAssets.find((a) => a.id === replacementAssetId);
    if (!rep) return;
    setProject((p) => ({
      ...p,
      mediaAssets: p.mediaAssets.map((a) =>
        a.id === missingAssetId
          ? {
              ...a,
              src: rep.src,
              proxySrc: rep.proxySrc,
              thumbnailUrl: rep.thumbnailUrl,
              duration: rep.duration,
              missing: false,
              originalPath: rep.originalPath,
            }
          : a
      ),
    }));
    setIsDirty(true);
    showToast(`已替换修复缺失素材为「${rep.name}」`);
  };

  // Adding Assets / BGM / SFX / FancyText / Subtitles to Timeline
  const addAssetAtTime = useCallback(
    (asset: MediaAsset, startTime: number, explicitTrackId?: string) => {
      const clipKind = asset.type === 'audio' ? 'voiceover' : asset.type;
      const targetTrack =
        project.tracks.find((t) => t.id === explicitTrackId && isTrackCompatible(clipKind, t.type)) ??
        project.tracks.find((t) => isTrackCompatible(clipKind, t.type));
      if (!targetTrack) return;

      const newClip: TimelineClip = {
        id: makeId('clip'),
        trackId: targetTrack.id,
        kind: clipKind,
        name: asset.name,
        startTime: roundTime(Math.max(0, startTime)),
        duration: asset.duration,
        sourceIn: 0,
        sourceOut: asset.duration,
        maxSourceDuration: Math.max(asset.duration, 60),
        speed: 1,
        volume: 100,
        muted: false,
        fadeIn: 0,
        fadeOut: 0,
        assetId: asset.id,
        transform: clipKind !== 'voiceover' ? defaultTransform() : undefined,
        effects: clipKind !== 'voiceover' ? defaultEffects() : undefined,
        waveformPeaks: asset.waveformPeaks,
      };
      commitClips([...clipHistory.present, newClip]);
      setSelectedClipIds([newClip.id]);
      setActiveTrackId(targetTrack.id);
      showToast(`已添加「${asset.name}」到${targetTrack.name}`);
    },
    [project.tracks, clipHistory.present, commitClips, showToast]
  );

  const handleAddAssetToTimeline = (asset: MediaAsset, atPlayhead = false) => {
    if (atPlayhead) {
      addAssetAtTime(asset, currentTime);
    } else {
      const clipKind = asset.type === 'audio' ? 'voiceover' : asset.type;
      const targetTrack = project.tracks.find((t) => isTrackCompatible(clipKind, t.type));
      const trackClips = clipHistory.present.filter((c) => c.trackId === targetTrack?.id);
      const endOfTrack = trackClips.reduce((m, c) => Math.max(m, c.startTime + c.duration), 0);
      addAssetAtTime(asset, endOfTrack);
    }
  };

  const handleInsertBgm = (preset: BgmPreset, mode: 'auto' | 'manual') => {
    const chosen = mode === 'auto' ? pickAutoBgmPreset(clipHistory.present) : preset;
    const bgmTrack = project.tracks.find((t) => t.type === 'bgm');
    if (!bgmTrack) return;
    const dur = Math.max(8, totalDuration || chosen.duration);
    const newClip: TimelineClip = {
      id: makeId('clip'),
      trackId: bgmTrack.id,
      kind: 'bgm',
      name: chosen.name,
      startTime: 0,
      duration: roundTime(dur),
      sourceIn: 0,
      sourceOut: roundTime(dur),
      maxSourceDuration: chosen.duration,
      speed: 1,
      volume: 42,
      muted: false,
      fadeIn: 1.0,
      fadeOut: 1.5,
      bgmMode: mode,
      bgmTrackId: chosen.id,
      waveformPeaks: chosen.waveformPeaks,
    };
    const withoutOldAuto = clipHistory.present.filter((c) => c.trackId !== bgmTrack.id);
    commitClips([...withoutOldAuto, newClip]);
    setSelectedClipIds([newClip.id]);
    showToast(mode === 'auto' ? `已自动匹配 BGM：${chosen.name}` : `已应用 BGM：${chosen.name}`);
  };

  const handleInsertSfx = (sfx: SfxPreset) => {
    const sfxTrack = project.tracks.find((t) => t.type === 'sfx');
    if (!sfxTrack) return;
    const newClip: TimelineClip = {
      id: makeId('clip'),
      trackId: sfxTrack.id,
      kind: 'sfx',
      name: sfx.name,
      startTime: roundTime(currentTime),
      duration: sfx.duration,
      sourceIn: 0,
      sourceOut: sfx.duration,
      maxSourceDuration: sfx.duration,
      speed: 1,
      volume: 90,
      muted: false,
      fadeIn: 0,
      fadeOut: 0.15,
      sfxId: sfx.id,
      waveformPeaks: sfx.waveformPeaks,
    };
    commitClips([...clipHistory.present, newClip]);
    setSelectedClipIds([newClip.id]);
    showToast(`已插入音效「${sfx.name}」到 ${currentTime.toFixed(1)}s`);
  };

  const handleInsertFancyText = (variant: FancyVariant, label: string) => {
    const fancyTrack = project.tracks.find((t) => t.type === 'fancyText');
    if (!fancyTrack) return;
    const newClip: TimelineClip = {
      id: makeId('clip'),
      trackId: fancyTrack.id,
      kind: 'fancyText',
      name: label,
      startTime: roundTime(currentTime),
      duration: 3.0,
      sourceIn: 0,
      sourceOut: 3.0,
      maxSourceDuration: 60,
      speed: 1,
      volume: 0,
      muted: false,
      fadeIn: 0.25,
      fadeOut: 0.25,
      text: label,
      fancyVariant: variant,
      animation: 'fadeUp',
      fontSize: variant === 'introCard' || variant === 'outroCard' ? 34 : 26,
      color: variant === 'popBadge' ? '#090A0C' : '#FFFFFF',
      accentColor: variant === 'popBadge' || variant === 'arrow' ? '#F59E0B' : '#00C4CC',
      posX: 50,
      posY: variant === 'introCard' ? 24 : 50,
      scale: 100,
      rotation: 0,
    };
    commitClips([...clipHistory.present, newClip]);
    setSelectedClipIds([newClip.id]);
    showToast(`已添加「${label}」`);
  };

  const handleAutoTranscribe = () => {
    const subTrack = project.tracks.find((t) => t.type === 'subtitle');
    if (!subTrack) return;
    const generated = generateAutoTranscription(
      clipHistory.present,
      project.mediaAssets,
      subTrack.id,
      () => makeId('sub')
    );
    if (generated.length === 0) {
      showToast('时间线上没有可转写的口播或视频素材', 'error');
      return;
    }
    const nonSubs = clipHistory.present.filter((c) => c.kind !== 'subtitle');
    commitClips([...nonSubs, ...generated]);
    setSelectedClipIds([generated[0].id]);
    showToast(`自动转写完成，共生成 ${generated.length} 条字幕`);
  };

  const handleAddSubtitleAtPlayhead = () => {
    const subTrack = project.tracks.find((t) => t.type === 'subtitle');
    if (!subTrack) return;
    const newSub: TimelineClip = {
      id: makeId('sub'),
      trackId: subTrack.id,
      kind: 'subtitle',
      name: '点击编辑字幕内容',
      startTime: roundTime(currentTime),
      duration: 2.5,
      sourceIn: 0,
      sourceOut: 2.5,
      maxSourceDuration: 60,
      speed: 1,
      volume: 0,
      muted: false,
      fadeIn: 0,
      fadeOut: 0,
      text: '点击编辑字幕内容',
      stylePreset: 'cleanWhite',
      fontSize: 26,
      color: '#FFFFFF',
      bgColor: 'rgba(15,16,19,0.72)',
      posX: 50,
      posY: 86,
      scale: 100,
    };
    commitClips([...clipHistory.present, newSub]);
    setSelectedClipIds([newSub.id]);
  };

  const handleUpdateClip = (clipId: string, patch: Partial<TimelineClip>, recordHistory = false) => {
    const next = clipHistory.present.map((c) => (c.id === clipId ? { ...c, ...patch } : c));
    if (recordHistory) commitClips(next);
    else liveUpdateClips(next);
  };

  const handleDetachAudioFromVideo = (clipId: string) => {
    const videoClip = clipHistory.present.find((c) => c.id === clipId && c.kind === 'video');
    const voiceTrack = project.tracks.find((t) => t.type === 'voiceover');
    if (!videoClip || !voiceTrack) return;
    const audioClip: TimelineClip = {
      id: makeId('vo'),
      trackId: voiceTrack.id,
      kind: 'voiceover',
      name: `${videoClip.name} (分离原声)`,
      startTime: videoClip.startTime,
      duration: videoClip.duration,
      sourceIn: videoClip.sourceIn,
      sourceOut: videoClip.sourceOut,
      maxSourceDuration: videoClip.maxSourceDuration,
      speed: videoClip.speed,
      volume: videoClip.volume,
      muted: false,
      fadeIn: 0.1,
      fadeOut: 0.1,
      assetId: videoClip.assetId,
      waveformPeaks: generateDeterministicPeaks(videoClip.name.length * 131, 48),
      detachedFromClipId: videoClip.id,
    };
    const mutedVideo = clipHistory.present.map((c) =>
      c.id === videoClip.id ? { ...c, muted: true } : c
    );
    commitClips([...mutedVideo, audioClip]);
    setSelectedClipIds([audioClip.id]);
    showToast('已将视频原声分离至口播/原声轨');
  };

  // Export Queue orchestration
  const runExportJob = useCallback(
    async (job: ExportJob) => {
      const controller = new AbortController();
      abortControllersRef.current.set(job.id, controller);

      setExportJobs((prev) =>
        prev.map((j) => (j.id === job.id ? { ...j, status: 'rendering', progress: 2, error: undefined } : j))
      );

      try {
        const snapshot: ProjectData = { ...project, clips: clipHistory.present };
        const { blob } = await exportTimelineToVideo(
          snapshot,
          job.settings,
          (progress) => {
            setExportJobs((prev) =>
              prev.map((j) => (j.id === job.id ? { ...j, progress } : j))
            );
          },
          controller.signal
        );
        const url = URL.createObjectURL(blob);
        setExportJobs((prev) => {
          const next = prev.map((j) =>
            j.id === job.id
              ? {
                  ...j,
                  status: 'completed' as const,
                  progress: 100,
                  outputUrl: url,
                  fileSizeBytes: blob.size,
                  completedAt: Date.now(),
                }
              : j
          );
          saveExportHistory(next);
          return next;
        });
        showToast(`导出完成：${job.outputPath}`);
      } catch (err) {
        const aborted = err instanceof DOMException && err.name === 'AbortError';
        setExportJobs((prev) => {
          const next = prev.map((j) =>
            j.id === job.id
              ? {
                  ...j,
                  status: aborted ? ('cancelled' as const) : ('failed' as const),
                  error: aborted ? '用户取消' : '渲染失败',
                }
              : j
          );
          saveExportHistory(next);
          return next;
        });
      } finally {
        abortControllersRef.current.delete(job.id);
      }
    },
    [project, clipHistory.present, showToast]
  );

  const handleStartExport = (settings: ExportSettings) => {
    const ext = settings.format === 'mp4' ? 'mp4' : 'webm';
    const safeName = project.name.replace(/[^\w\u4e00-\u9fa5-]+/g, '_');
    const timestamp = new Date().toISOString().slice(11, 19).replace(/:/g, '');
    const job: ExportJob = {
      id: makeId('exp'),
      projectId: project.id,
      projectName: project.name,
      settings,
      status: 'queued',
      progress: 0,
      outputPath: `/Exports/${safeName}_${settings.resolution}_${timestamp}.${ext}`,
      createdAt: Date.now(),
    };
    setExportJobs((prev) => {
      const next = [job, ...prev];
      saveExportHistory(next);
      return next;
    });
    runExportJob(job);
  };

  const handleCancelExport = (jobId: string) => {
    abortControllersRef.current.get(jobId)?.abort();
  };

  const handleRetryExport = (jobId: string) => {
    const existing = exportJobs.find((j) => j.id === jobId);
    if (existing) runExportJob(existing);
  };

  if (isBooting) {
    return (
      <div className="h-screen w-screen bg-[#0F1013] flex items-center justify-center text-xs text-[#9CA3AF]">
        正在加载剪辑工作台...
      </div>
    );
  }

  return (
    <div className="h-screen w-screen flex flex-col bg-[#0F1013] text-[#F1F3F5] overflow-hidden">
      <TopBar
        projectName={project.name}
        aspectRatio={project.aspectRatio}
        fps={project.fps}
        isDirty={isDirty}
        saveStatusText={saveStatusText}
        canUndo={clipHistory.past.length > 0}
        canRedo={clipHistory.future.length > 0}
        exportJobs={exportJobs}
        onNewProject={() => setProjectModalOpen(true)}
        onOpenProjectModal={() => setProjectModalOpen(true)}
        onSaveProject={() => handleSaveProject(false)}
        onSaveAsProject={() => setProjectModalOpen(true)}
        onExportJsonFile={handleExportJsonFile}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onOpenExportModal={() => setExportModalOpen(true)}
        onOpenShortcuts={() => setShortcutOpen(true)}
      />

      {/* Main 3-Pane Studio Workspace */}
      <main className="flex-1 flex min-h-0 overflow-hidden">
        <AssetSidebar
          activeTab={leftTab}
          onTabChange={setLeftTab}
          mediaAssets={project.mediaAssets}
          clips={clipHistory.present}
          selectedClip={selectedClip}
          currentTime={currentTime}
          isLoadingMedia={isLoadingMedia}
          onImportFiles={handleImportFiles}
          onRelinkAsset={handleRelinkAsset}
          onRelinkWithExisting={handleRelinkWithExisting}
          onAddAssetToTimeline={handleAddAssetToTimeline}
          onInsertBgm={handleInsertBgm}
          onInsertSfx={handleInsertSfx}
          onInsertFancyText={handleInsertFancyText}
          onAutoTranscribe={handleAutoTranscribe}
          onAddSubtitleAtPlayhead={handleAddSubtitleAtPlayhead}
          onUpdateClip={handleUpdateClip}
          onSplitSubtitle={(id) =>
            commitClips(splitSubtitleSentence(clipHistory.present, id, () => makeId('sub')))
          }
          onMergeSubtitle={(id) => commitClips(mergeWithNextSubtitle(clipHistory.present, id))}
          onDeleteClip={(id) => commitClips(clipHistory.present.filter((c) => c.id !== id))}
          onApplySubtitleTemplateToAll={(preset: SubtitleStylePreset) => {
            commitClips(
              clipHistory.present.map((c) => (c.kind === 'subtitle' ? { ...c, stylePreset: preset } : c))
            );
            showToast('已一键套用字幕样式到全部字幕');
          }}
          onSelectClip={(id) => setSelectedClipIds([id])}
          onApplyTransitionToSelected={(type: TransitionType) => {
            const target = selectedClip && (selectedClip.kind === 'video' || selectedClip.kind === 'image')
              ? selectedClip
              : clipHistory.present.find((c) => c.kind === 'video');
            if (!target) {
              showToast('请先选中一个视频或图片片段', 'error');
              return;
            }
            handleUpdateClip(target.id, { transitionOut: { type, duration: 0.6 } }, true);
            showToast('已应用转场效果');
          }}
          onApplyLutToSelected={(lut: LutPreset) => {
            const target = selectedClip && (selectedClip.kind === 'video' || selectedClip.kind === 'image')
              ? selectedClip
              : clipHistory.present.find((c) => c.kind === 'video');
            if (!target) {
              showToast('请先选中一个视频或图片片段', 'error');
              return;
            }
            const prevFx = target.effects ?? defaultEffects();
            handleUpdateClip(target.id, { effects: { ...prevFx, lutPreset: lut } }, true);
            showToast('已应用 LUT 调色（实时为近似效果）');
          }}
        />

        <PreviewCanvas
          project={currentProjectWithClips}
          currentTime={currentTime}
          totalDuration={totalDuration}
          isPlaying={isPlaying}
          isProxyMode={isProxyMode}
          zoomMode={zoomMode}
          rangeMode={rangeMode}
          showSafeZones={showSafeZones}
          selectedClipId={selectedClip?.id ?? null}
          onTogglePlay={handleTogglePlay}
          onSeek={(t) => {
            setIsPlaying(false);
            setCurrentTime(roundTime(t));
          }}
          onStepFrame={handleStepFrame}
          onToggleProxy={() => setIsProxyMode((v) => !v)}
          onChangeZoomMode={setZoomMode}
          onChangeRangeMode={setRangeMode}
          onToggleSafeZones={() => setShowSafeZones((v) => !v)}
          onSetInPoint={() => {
            setProject((p) => ({ ...p, inPoint: roundTime(currentTime) }));
            setIsDirty(true);
          }}
          onSetOutPoint={() => {
            setProject((p) => ({ ...p, outPoint: Math.max(roundTime(p.inPoint + 0.5), roundTime(currentTime)) }));
            setIsDirty(true);
          }}
          onSelectClip={(id) => setSelectedClipIds([id])}
          onUpdateClipOverlay={handleUpdateClip}
          onOpenRealRenderCheck={() => setRealRenderOpen(true)}
        />

        <InspectorPanel
          project={currentProjectWithClips}
          selectedClip={selectedClip}
          onUpdateClip={handleUpdateClip}
          onUpdateProjectMeta={(patch) => {
            setProject((p) => ({ ...p, ...patch }));
            setIsDirty(true);
          }}
          onSplitSubtitle={(id) =>
            commitClips(splitSubtitleSentence(clipHistory.present, id, () => makeId('sub')))
          }
          onMergeSubtitle={(id) => commitClips(mergeWithNextSubtitle(clipHistory.present, id))}
          onDetachAudioFromVideo={handleDetachAudioFromVideo}
          onSaveProject={() => handleSaveProject(false)}
          onOpenExportModal={() => setExportModalOpen(true)}
        />
      </main>

      {/* Bottom Multi-Track Timeline */}
      <TimelinePanel
        project={currentProjectWithClips}
        currentTime={currentTime}
        totalDuration={totalDuration}
        activeTool={activeTool}
        activeTrackId={activeTrackId}
        selectedClipIds={selectedClipIds}
        snapEnabled={snapEnabled}
        pixelsPerSecond={pixelsPerSecond}
        onChangeTool={setActiveTool}
        onSelectTrack={setActiveTrackId}
        onToggleTrackFlag={(trackId, flag) => {
          setProject((p) => ({
            ...p,
            tracks: p.tracks.map((t) => (t.id === trackId ? { ...t, [flag]: !t[flag] } : t)),
          }));
          setIsDirty(true);
        }}
        onSelectClips={setSelectedClipIds}
        onSeek={(t) => {
          setIsPlaying(false);
          setCurrentTime(roundTime(t));
        }}
        onToggleSnap={() => setSnapEnabled((s) => !s)}
        onChangeZoom={setPixelsPerSecond}
        onSplitAtPlayhead={handleSplitAtPlayhead}
        onSplitClipAtTime={handleSplitClipAtTime}
        onDuplicateSelected={handleDuplicateSelected}
        onDeleteSelected={handleDeleteSelected}
        onCommitClips={commitClips}
        onLiveUpdateClips={liveUpdateClips}
        onDropAssetAtTime={(assetId, dropTime, explicitTrackId) => {
          const asset = project.mediaAssets.find((a) => a.id === assetId);
          if (asset && !asset.missing) {
            addAssetAtTime(asset, dropTime, explicitTrackId);
          }
        }}
      />

      {/* Modals */}
      <ProjectModal
        isOpen={projectModalOpen}
        currentProject={currentProjectWithClips}
        recentProjects={recentProjects}
        onClose={() => setProjectModalOpen(false)}
        onCreateNew={handleCreateNewProject}
        onOpenRecent={handleOpenRecentProject}
        onDeleteRecent={(id) => {
          deleteProjectFromStorage(id);
          setRecentProjects(listRecentProjects());
        }}
        onImportProjectFile={handleImportProjectFile}
        onSaveAs={handleSaveAsProject}
      />

      <ExportModal
        isOpen={exportModalOpen}
        project={currentProjectWithClips}
        totalDuration={totalDuration}
        exportJobs={exportJobs}
        onClose={() => setExportModalOpen(false)}
        onStartExport={handleStartExport}
        onCancelJob={handleCancelExport}
        onRetryJob={handleRetryExport}
      />

      <RealRenderModal
        isOpen={realRenderOpen}
        project={currentProjectWithClips}
        currentTime={currentTime}
        onClose={() => setRealRenderOpen(false)}
      />

      <ShortcutModal isOpen={shortcutOpen} onClose={() => setShortcutOpen(false)} />

      {/* Non-blocking Toast */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-6 right-6 z-50 px-3.5 py-2 rounded-lg border shadow-xl text-xs font-medium transition-opacity ${
            toast.kind === 'error'
              ? 'bg-[#2D1B1E] border-[#7F1D1D] text-[#FCA5A5]'
              : 'bg-[#1D222B] border-[#00C4CC]/50 text-white'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}
