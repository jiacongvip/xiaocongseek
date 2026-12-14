// @ts-nocheck
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import css from './PostEditTimelineEditor.module.css'

export interface EditableSubtitleItem {
  text: string
  start: number
  end: number
  keyword?: string
  layered?: boolean
}

export interface EditableShotItem {
  index: number
  layout: string
  start: number
  end: number
  headline: string
  chapter_label?: string
  step_num?: number
  metric_word?: string
  lines: string[]
  summary?: string
  sticker_path?: string
  sticker_name?: string
  broll_path?: string
  broll_name?: string
  company_img_path?: string
  company_img_name?: string
  sfx_path?: string
}

export interface EditableProject {
  version: string
  runId: string
  spaceId: string
  templateId: string
  templateLabel: string
  sourceVideoPath: string
  outputVideoPath?: string
  durationSec: number
  topTitle: string
  bottomTitle: string
  bgmEnabled: boolean
  bgmMode: 'auto' | 'custom' | 'off'
  bgmId?: string
  bgmPath?: string
  bgmName?: string
  bgmVolume: number
  removeSilence: boolean
  exportJianyingDraft: boolean
  storyboard: {
    version: '1.0'
    runId: string
    templateId: string
    videoPath: string
    durationSec: number
    topTitle: string
    bottomTitle: string
    directorMode: 'llm' | 'fallback'
    subtitles: EditableSubtitleItem[]
    shots: EditableShotItem[]
  }
}

interface LayoutOption {
  id: string
  label: string
  shortLabel: string
  description: string
}

interface AssetItem {
  id: string
  name: string
  path: string
  kind: string
  previewUrl?: string
}

interface BgmItem {
  id: string
  name: string
  source: string
  note?: string
  filePath?: string
}

export interface PostEditTimelineEditorProps {
  runId: string
  baseVersion: string
  videoUrl: string
  onBack: () => void
  onSubmittedReRender: (taskId: string, updatedRun?: any) => void
}

type InspectorTab = 'scene' | 'text' | 'image' | 'video' | 'bgm'

function formatTimecode(sec: number): string {
  const s = Math.max(0, Number.isFinite(sec) ? sec : 0)
  const mins = Math.floor(s / 60)
  const rem = s % 60
  return `${String(mins).padStart(2, '0')}:${rem.toFixed(1).padStart(4, '0')}`
}

function mediaPreviewUrl(localPath?: string): string {
  if (!localPath) return ''
  return `/digital-human-studio/quick-build/edit/media?path=${encodeURIComponent(localPath)}`
}

function findNearestIndex(items: Array<{ start: number; end: number }>, sec: number): number {
  if (!items.length) return -1
  const exact = items.findIndex(it => sec >= it.start && sec <= it.end)
  if (exact >= 0) return exact
  let bestIdx = 0
  let bestDist = Infinity
  for (let i = 0; i < items.length; i++) {
    const it = items[i]
    const dist = sec < it.start ? it.start - sec : sec - it.end
    if (dist < bestDist) {
      bestDist = dist
      bestIdx = i
    }
  }
  return bestIdx
}

const WAVE_HEIGHTS = [4, 9, 6, 12, 5, 10, 7, 13, 6, 8, 11, 5, 9, 12, 6, 7, 10, 4, 11, 8, 13, 5, 9, 6, 12, 8, 5, 10, 7, 11, 6, 9, 12, 5, 8, 10, 6, 11, 7, 9]

export function PostEditTimelineEditor({
  runId,
  baseVersion,
  videoUrl,
  onBack,
  onSubmittedReRender,
}: PostEditTimelineEditorProps) {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [uploading, setUploading] = useState(false)

  const [project, setProject] = useState<EditableProject | null>(null)
  const [initialJson, setInitialJson] = useState('')
  const [undoStack, setUndoStack] = useState<EditableProject[]>([])
  const [redoStack, setRedoStack] = useState<EditableProject[]>([])

  const [layouts, setLayouts] = useState<LayoutOption[]>([])
  const [assetPool, setAssetPool] = useState<{
    company_images: AssetItem[]
    company_logos: AssetItem[]
    stickers: AssetItem[]
    broll: AssetItem[]
  }>({ company_images: [], company_logos: [], stickers: [], broll: [] })
  const [bgms, setBgms] = useState<BgmItem[]>([])

  const [activeTab, setActiveTab] = useState<InspectorTab>('scene')
  const [selectedShotIdx, setSelectedShotIdx] = useState(0)
  const [selectedSubIdx, setSelectedSubIdx] = useState(0)
  const [selectedImageIdx, setSelectedImageIdx] = useState(0)
  const [selectedVideoIdx, setSelectedVideoIdx] = useState(0)
  const [replaceModalKind, setReplaceModalKind] = useState<null | 'image' | 'video'>(null)
  const [modalSearch, setModalSearch] = useState('')
  const [showLayoutPicker, setShowLayoutPicker] = useState(false)

  const [draftText, setDraftText] = useState('')

  const videoRef = useRef<HTMLVideoElement | null>(null)
  const timelineCardRef = useRef<HTMLDivElement | null>(null)
  const firstTrackLaneRef = useRef<HTMLDivElement | null>(null)
  const manualSeekUntilRef = useRef<number>(0)
  const pendingSeekTargetRef = useRef<number | null>(null)
  const seekSeqRef = useRef<number>(0)
  const lastScrubVideoSeekAtRef = useRef<number>(0)
  const isScrubbingRef = useRef(false)
  const suppressNextClickRef = useRef(false)
  const suppressClickTimerRef = useRef<number | null>(null)
  const imgInputRef = useRef<HTMLInputElement | null>(null)
  const vidInputRef = useRef<HTMLInputElement | null>(null)
  const bgmInputRef = useRef<HTMLInputElement | null>(null)
  const bgmAudioRef = useRef<HTMLAudioElement | null>(null)

  const [playing, setPlaying] = useState(false)
  const [isScrubbing, setIsScrubbing] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [videoDuration, setVideoDuration] = useState(0)
  const [playingBgmId, setPlayingBgmId] = useState('')

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError('')
    void (async () => {
      try {
        const res = await fetch(
          `/digital-human-studio/quick-build/edit/project?runId=${encodeURIComponent(runId)}&version=${encodeURIComponent(baseVersion)}`,
          { cache: 'no-store' },
        )
        const data = await res.json()
        if (cancelled) return
        if (!res.ok || !data?.success || !data?.project) {
          throw new Error(data?.error || '加载成片编辑工程失败')
        }
        setProject(data.project)
        setInitialJson(JSON.stringify(data.project))
        setLayouts(Array.isArray(data.layouts) ? data.layouts : [])
        setAssetPool(data.assetPool || { company_images: [], company_logos: [], stickers: [], broll: [] })
        setBgms(Array.isArray(data.bgms) ? data.bgms : [])
        setUndoStack([])
        setRedoStack([])
        setSelectedShotIdx(0)
        setSelectedSubIdx(0)
        setSelectedImageIdx(0)
        setSelectedVideoIdx(0)
      } catch (e: any) {
        if (!cancelled) setError(e?.message || '加载成片编辑工程失败')
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
      if (bgmAudioRef.current) {
        bgmAudioRef.current.pause()
        bgmAudioRef.current = null
      }
    }
  }, [runId, baseVersion])

  useEffect(() => {
    if (!replaceModalKind) return
    setModalSearch('')
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setReplaceModalKind(null)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [replaceModalKind])

  const totalDuration = useMemo(() => {
    const sbDur = Number(project?.storyboard?.durationSec || project?.durationSec || 0)
    return Math.max(1, videoDuration || sbDur || 30)
  }, [videoDuration, project])

  const shots = project?.storyboard?.shots || []
  const subtitles = project?.storyboard?.subtitles || []

  // Flattened list of ALL image items actually present in THIS video
  const videoImages = useMemo(() => {
    const list: Array<{
      id: string
      shotIdx: number
      slot: 'company_img' | 'sticker'
      path: string
      name: string
      start: number
      orderInShot: number
    }> = []
    shots.forEach((shot, sIdx) => {
      let count = 0
      if (shot.company_img_path) {
        count += 1
        list.push({
          id: `s${sIdx}-comp`,
          shotIdx: sIdx,
          slot: 'company_img',
          path: shot.company_img_path,
          name: shot.company_img_name || '配图',
          start: shot.start,
          orderInShot: count,
        })
      }
      if (shot.sticker_path) {
        count += 1
        list.push({
          id: `s${sIdx}-stk`,
          shotIdx: sIdx,
          slot: 'sticker',
          path: shot.sticker_path,
          name: shot.sticker_name || '贴纸',
          start: shot.start,
          orderInShot: count,
        })
      }
    })
    return list
  }, [shots])

  // Flattened list of ALL B-roll videos actually present in THIS video
  const videoClips = useMemo(() => {
    const list: Array<{
      id: string
      shotIdx: number
      path: string
      name: string
      start: number
      end: number
    }> = []
    shots.forEach((shot, sIdx) => {
      if (shot.broll_path) {
        list.push({
          id: `s${sIdx}-broll`,
          shotIdx: sIdx,
          path: shot.broll_path,
          name: shot.broll_name || '空镜视频',
          start: shot.start,
          end: shot.end,
        })
      }
    })
    return list
  }, [shots])

  const activeShot = shots[selectedShotIdx] || shots[0] || null
  const activeSub = subtitles[selectedSubIdx] || subtitles[0] || null
  const activeImageItem = videoImages[selectedImageIdx] || videoImages[0] || null
  const activeVideoItem = videoClips[selectedVideoIdx] || videoClips[0] || null

  useEffect(() => {
    setDraftText(activeSub?.text || activeShot?.headline || '')
  }, [selectedSubIdx, activeSub?.text, activeShot?.headline])

  const isDirty = useMemo(() => {
    if (!project || !initialJson) return false
    return JSON.stringify(project) !== initialJson
  }, [project, initialJson])

  const commitChange = useCallback((updater: (prev: EditableProject) => EditableProject) => {
    setProject(prev => {
      if (!prev) return prev
      const clonedPrev: EditableProject = JSON.parse(JSON.stringify(prev))
      const next = updater(JSON.parse(JSON.stringify(prev)))
      setUndoStack(st => [...st.slice(-24), clonedPrev])
      setRedoStack([])
      return next
    })
  }, [])

  const handleUndo = () => {
    if (!undoStack.length || !project) return
    const prev = undoStack[undoStack.length - 1]
    setRedoStack(r => [...r, JSON.parse(JSON.stringify(project))])
    setUndoStack(u => u.slice(0, -1))
    setProject(prev)
  }

  const handleRedo = () => {
    if (!redoStack.length || !project) return
    const next = redoStack[redoStack.length - 1]
    setUndoStack(u => [...u, JSON.parse(JSON.stringify(project))])
    setRedoStack(r => r.slice(0, -1))
    setProject(next)
  }

  const applyVideoSeek = useCallback((sec: number, autoPlay: boolean) => {
    const v = videoRef.current
    const clamped = Math.max(0, Math.min(totalDuration, sec))
    const mySeq = ++seekSeqRef.current
    pendingSeekTargetRef.current = clamped
    manualSeekUntilRef.current = Date.now() + 1200
    if (!v) return

    const startPlaybackIfNeeded = () => {
      if (seekSeqRef.current !== mySeq) return
      if (!autoPlay || clamped >= totalDuration - 0.05) return
      // If Chromium unexpectedly snapped currentTime back near 0, restore target before playing
      if (clamped > 0.6 && Math.abs(v.currentTime - clamped) > 0.6) {
        try {
          v.currentTime = clamped
        } catch {}
      }
      void v.play().catch(() => {})
    }

    const performSeek = () => {
      if (seekSeqRef.current !== mySeq) return
      const alreadyThere = !v.seeking && Math.abs(v.currentTime - clamped) < 0.04
      if (alreadyThere) {
        startPlaybackIfNeeded()
        return
      }
      let settled = false
      let fallbackTimer: number | null = null
      const finish = () => {
        if (settled) return
        settled = true
        v.removeEventListener('seeked', onSeeked)
        if (fallbackTimer !== null) window.clearTimeout(fallbackTimer)
        startPlaybackIfNeeded()
      }
      const onSeeked = () => finish()
      v.addEventListener('seeked', onSeeked, { once: true })
      fallbackTimer = window.setTimeout(finish, 380)
      try {
        v.currentTime = clamped
      } catch {
        finish()
      }
    }

    if (v.readyState >= 1) {
      performSeek()
    } else {
      v.addEventListener('loadedmetadata', performSeek, { once: true })
      try { v.load() } catch {}
    }
  }, [totalDuration])

  const seekTo = useCallback((
    sec: number,
    opts?: { skipShotSync?: boolean; skipSubSync?: boolean; uiOnly?: boolean; autoPlay?: boolean },
  ) => {
    const clamped = Math.max(0, Math.min(totalDuration, sec))
    setCurrentTime(clamped)
    if (!opts?.uiOnly) {
      applyVideoSeek(clamped, Boolean(opts?.autoPlay))
    } else {
      pendingSeekTargetRef.current = clamped
      manualSeekUntilRef.current = Date.now() + 1200
      const v = videoRef.current
      const now = Date.now()
      if (v && v.readyState >= 1 && !v.seeking && now - lastScrubVideoSeekAtRef.current >= 90) {
        lastScrubVideoSeekAtRef.current = now
        try {
          v.currentTime = clamped
        } catch {}
      }
    }
    if (!opts?.skipShotSync) {
      const sIdx = findNearestIndex(shots, clamped)
      if (sIdx >= 0) setSelectedShotIdx(sIdx)
    }
    if (!opts?.skipSubSync) {
      const subIdx = findNearestIndex(subtitles, clamped)
      if (subIdx >= 0) setSelectedSubIdx(subIdx)
    }
  }, [totalDuration, shots, subtitles, applyVideoSeek])

  const togglePlay = () => {
    const v = videoRef.current
    if (!v) return
    if (v.paused) {
      if (currentTime > 0.3 && Math.abs(v.currentTime - currentTime) > 0.5) {
        applyVideoSeek(currentTime, true)
      } else {
        void v.play().catch(() => {})
      }
    } else {
      v.pause()
    }
  }

  const handleLaneClick = (e: React.MouseEvent<HTMLDivElement>, focusTab?: InspectorTab) => {
    if (suppressNextClickRef.current) return
    const rect = e.currentTarget.getBoundingClientRect()
    if (!rect.width) return
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
    const targetSec = ratio * totalDuration
    if (focusTab) setActiveTab(focusTab)
    seekTo(targetSec)
  }

  const clientXToTime = useCallback((clientX: number): number => {
    const laneEl = firstTrackLaneRef.current
    if (laneEl) {
      const rect = laneEl.getBoundingClientRect()
      if (rect.width > 0) {
        const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width))
        return ratio * totalDuration
      }
    }
    const cardEl = timelineCardRef.current
    if (cardEl) {
      const rect = cardEl.getBoundingClientRect()
      const laneLeft = rect.left + 108
      const laneWidth = Math.max(1, rect.width - 126)
      const ratio = Math.max(0, Math.min(1, (clientX - laneLeft) / laneWidth))
      return ratio * totalDuration
    }
    return currentTime
  }, [totalDuration, currentTime])

  const startScrubSession = useCallback((
    startClientX: number,
    immediate: boolean,
  ) => {
    let active = immediate
    let lastSec = clientXToTime(startClientX)

    const enterScrubMode = (sec: number) => {
      isScrubbingRef.current = true
      setIsScrubbing(true)
      seekSeqRef.current += 1
      if (bgmAudioRef.current) {
        bgmAudioRef.current.pause()
        bgmAudioRef.current.src = ''
        bgmAudioRef.current = null
        setPlayingBgmId('')
      }
      const v = videoRef.current
      if (v && !v.paused) {
        v.pause()
      }
      seekTo(sec, { uiOnly: true })
    }

    if (immediate) {
      enterScrubMode(lastSec)
    }

    const onPointerMove = (ev: PointerEvent) => {
      if (!active) {
        if (Math.abs(ev.clientX - startClientX) < 4) return
        active = true
        lastSec = clientXToTime(ev.clientX)
        enterScrubMode(lastSec)
        return
      }
      ev.preventDefault()
      lastSec = clientXToTime(ev.clientX)
      seekTo(lastSec, { uiOnly: true })
    }

    const finishScrub = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', finishScrub)
      window.removeEventListener('pointercancel', finishScrub)
      if (!active) return

      lastSec = clientXToTime(ev.clientX)
      isScrubbingRef.current = false
      setIsScrubbing(false)
      suppressNextClickRef.current = true
      if (suppressClickTimerRef.current !== null) window.clearTimeout(suppressClickTimerRef.current)
      suppressClickTimerRef.current = window.setTimeout(() => {
        suppressNextClickRef.current = false
        suppressClickTimerRef.current = null
      }, 350)

      seekTo(lastSec, { autoPlay: lastSec < totalDuration - 0.05 })
    }

    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', finishScrub)
    window.addEventListener('pointercancel', finishScrub)
  }, [clientXToTime, seekTo, totalDuration])

  const handlePlayheadPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    e.preventDefault()
    e.stopPropagation()
    startScrubSession(e.clientX, true)
  }

  const handleTrackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    startScrubSession(e.clientX, false)
  }

  const stepActiveItem = (delta: -1 | 1) => {
    if (activeTab === 'text' && subtitles.length > 0) {
      const next = Math.max(0, Math.min(subtitles.length - 1, selectedSubIdx + delta))
      setSelectedSubIdx(next)
      const sub = subtitles[next]
      if (sub) seekTo(sub.start + Math.min(0.05, Math.max(0, (sub.end - sub.start) / 2)), { skipSubSync: true })
      return
    }
    if (activeTab === 'image' && videoImages.length > 0) {
      const next = Math.max(0, Math.min(videoImages.length - 1, selectedImageIdx + delta))
      const img = videoImages[next]
      setSelectedImageIdx(next)
      if (img) {
        setSelectedShotIdx(img.shotIdx)
        seekTo(img.start + 0.05, { skipShotSync: true })
      }
      return
    }
    if (activeTab === 'video' && videoClips.length > 0) {
      const next = Math.max(0, Math.min(videoClips.length - 1, selectedVideoIdx + delta))
      const clip = videoClips[next]
      setSelectedVideoIdx(next)
      if (clip) {
        setSelectedShotIdx(clip.shotIdx)
        seekTo(clip.start + 0.05, { skipShotSync: true })
      }
      return
    }
    if (shots.length > 0) {
      const next = Math.max(0, Math.min(shots.length - 1, selectedShotIdx + delta))
      setSelectedShotIdx(next)
      const shot = shots[next]
      if (shot) seekTo(shot.start + Math.min(0.05, Math.max(0, (shot.end - shot.start) / 2)), { skipShotSync: true })
    }
  }

  const stepperState = useMemo(() => {
    if (activeTab === 'text') {
      return {
        canPrev: selectedSubIdx > 0,
        canNext: selectedSubIdx < subtitles.length - 1,
        prevTitle: '上一句文字',
        nextTitle: '下一句文字',
      }
    }
    if (activeTab === 'image') {
      return {
        canPrev: selectedImageIdx > 0,
        canNext: selectedImageIdx < videoImages.length - 1,
        prevTitle: '上一张图片',
        nextTitle: '下一张图片',
      }
    }
    if (activeTab === 'video') {
      return {
        canPrev: selectedVideoIdx > 0,
        canNext: selectedVideoIdx < videoClips.length - 1,
        prevTitle: '上一条视频',
        nextTitle: '下一条视频',
      }
    }
    return {
      canPrev: selectedShotIdx > 0,
      canNext: selectedShotIdx < shots.length - 1,
      prevTitle: '上一片段',
      nextTitle: '下一片段',
    }
  }, [activeTab, selectedSubIdx, subtitles.length, selectedImageIdx, videoImages.length, selectedVideoIdx, videoClips.length, selectedShotIdx, shots.length])

  const applyImageReplacement = (newPath: string, newName: string) => {
    const target = activeImageItem
    const targetShotIdx = target ? target.shotIdx : selectedShotIdx
    const targetSlot = target ? target.slot : 'company_img'
    commitChange(prev => {
      const s = prev.storyboard.shots[targetShotIdx]
      if (!s) return prev
      if (targetSlot === 'sticker') {
        s.sticker_path = newPath
        s.sticker_name = newName
      } else {
        s.company_img_path = newPath
        s.company_img_name = newName
      }
      return prev
    })
    setReplaceModalKind(null)
  }

  const applyVideoReplacement = (newPath: string, newName: string) => {
    const target = activeVideoItem
    const targetShotIdx = target ? target.shotIdx : selectedShotIdx
    commitChange(prev => {
      const s = prev.storyboard.shots[targetShotIdx]
      if (!s) return prev
      s.broll_path = newPath
      s.broll_name = newName
      if (s.layout === 'studio_clean') s.layout = 'broll_ambient'
      return prev
    })
    setReplaceModalKind(null)
  }

  const handleUploadAsset = async (file: File | undefined, kind: 'image' | 'video') => {
    if (!file) return
    setUploading(true)
    setError('')
    try {
      const res = await fetch('/digital-human-studio/quick-build/edit/upload-asset', {
        method: 'POST',
        headers: {
          'content-type': file.type || 'application/octet-stream',
          'x-file-name': encodeURIComponent(file.name),
          'x-kind': kind,
          'x-run-id': runId,
        },
        body: file,
      })
      const data = await res.json()
      if (!res.ok || !data?.success || !data?.asset) {
        throw new Error(data?.error || '上传素材失败')
      }
      if (kind === 'image') applyImageReplacement(data.asset.path, data.asset.name)
      else applyVideoReplacement(data.asset.path, data.asset.name)
    } catch (e: any) {
      setError(e?.message || '上传素材失败')
    } finally {
      setUploading(false)
    }
  }

  const handleUploadBgm = async (file: File | undefined) => {
    if (!file) return
    setUploading(true)
    setError('')
    try {
      const res = await fetch('/digital-human-studio/quick-build/bgm/upload', {
        method: 'POST',
        headers: {
          'content-type': file.type || 'application/octet-stream',
          'x-file-name': encodeURIComponent(file.name),
        },
        body: file,
      })
      const data = await res.json()
      if (!res.ok || !data?.success) throw new Error(data?.error || '上传音乐失败')
      if (Array.isArray(data.bgms)) {
        setBgms(data.bgms.map((b: any) => ({
          id: b.id,
          name: b.name,
          source: b.source,
          note: b.note || '',
          filePath: b.path || b.filePath || '',
        })))
      }
      const added = data.added
      if (added) {
        const addedPath = added.path || added.filePath || ''
        commitChange(prev => ({
          ...prev,
          bgmEnabled: true,
          bgmMode: addedPath ? 'custom' : 'auto',
          bgmId: added.id,
          bgmPath: addedPath || undefined,
          bgmName: added.name,
        }))
      }
    } catch (e: any) {
      setError(e?.message || '上传音乐失败')
    } finally {
      setUploading(false)
    }
  }

  const stopBgmPreview = () => {
    if (bgmAudioRef.current) {
      bgmAudioRef.current.pause()
      bgmAudioRef.current.src = ''
      bgmAudioRef.current = null
    }
    setPlayingBgmId('')
  }

  const playBgmPreview = (bgmId: string) => {
    if (!bgmId) return
    if (videoRef.current && !videoRef.current.paused) {
      videoRef.current.pause()
    }
    if (bgmAudioRef.current) {
      bgmAudioRef.current.pause()
      bgmAudioRef.current.src = ''
      bgmAudioRef.current = null
    }
    setError('')
    const audio = new Audio(`/digital-human-studio/quick-build/bgm/preview?id=${encodeURIComponent(bgmId)}&t=${Date.now()}`)
    bgmAudioRef.current = audio
    setPlayingBgmId(bgmId)
    audio.onended = () => setPlayingBgmId(cur => (cur === bgmId ? '' : cur))
    audio.onerror = () => {
      setPlayingBgmId(cur => (cur === bgmId ? '' : cur))
      setError('该背景音乐无法试听，请检查音频文件是否存在')
    }
    void audio.play().catch(() => {
      setPlayingBgmId(cur => (cur === bgmId ? '' : cur))
      setError('浏览器阻止了音频播放，请再点一次试听')
    })
  }

  const toggleBgmPreview = (bgmId: string, e?: React.MouseEvent) => {
    e?.stopPropagation()
    if (playingBgmId === bgmId) {
      stopBgmPreview()
      return
    }
    playBgmPreview(bgmId)
  }

  const handleConfirmReRender = async () => {
    if (!project || submitting) return
    setSubmitting(true)
    setError('')
    try {
      const res = await fetch('/digital-human-studio/quick-build/edit/re-render', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ runId, baseVersion, project }),
      })
      const data = await res.json()
      if (!res.ok || !data?.success || !data?.taskId) {
        throw new Error(data?.error || '提交修改重渲失败')
      }
      if (bgmAudioRef.current) {
        bgmAudioRef.current.pause()
        bgmAudioRef.current = null
      }
      onSubmittedReRender(String(data.taskId), data.run)
    } catch (e: any) {
      setError(e?.message || '提交修改重渲失败')
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) {
    return (
      <div className={css.editorShell}>
        <div className={css.topBar}>
          <button type="button" className={css.backBtn} onClick={onBack}>‹ 返回成片</button>
        </div>
        <div className={css.loadingBox}>正在加载成片内容…</div>
      </div>
    )
  }

  if (!project) {
    return (
      <div className={css.editorShell}>
        <div className={css.topBar}>
          <button type="button" className={css.backBtn} onClick={onBack}>‹ 返回成片</button>
        </div>
        <div className={css.errBanner}>{error || '未能加载成片工程'}</div>
      </div>
    )
  }

  const playheadPct = Math.max(0, Math.min(100, (currentTime / totalDuration) * 100))
  const layoutNameOf = (id?: string) => layouts.find(l => l.id === id)?.label || id || '标准镜头'
  const volPct = Math.round((project.bgmVolume || 0.14) * 100)
  const bgmOn = project.bgmEnabled && project.bgmMode !== 'off'
  const bgmLabelText = bgmOn
    ? `${project.bgmName || '自动匹配音乐'} · ${volPct}%`
    : '背景音乐已关闭'
  const combinedLibraryImages = [...assetPool.company_images, ...assetPool.company_logos, ...assetPool.stickers]
  const textChanged = Boolean(draftText.trim() && draftText.trim() !== (activeSub?.text || activeShot?.headline || ''))

  const searchKw = modalSearch.trim().toLowerCase()
  const filteredImages = searchKw
    ? combinedLibraryImages.filter(a => (a.name || '').toLowerCase().includes(searchKw))
    : combinedLibraryImages
  const filteredBroll = searchKw
    ? assetPool.broll.filter(c => (c.name || '').toLowerCase().includes(searchKw))
    : assetPool.broll
  const modalTotalCount = replaceModalKind === 'image' ? combinedLibraryImages.length : assetPool.broll.length

  return (
    <div className={css.editorShell}>
      <input
        ref={imgInputRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={e => {
          void handleUploadAsset(e.target.files?.[0], 'image')
          e.target.value = ''
        }}
      />
      <input
        ref={vidInputRef}
        type="file"
        accept="video/*"
        style={{ display: 'none' }}
        onChange={e => {
          void handleUploadAsset(e.target.files?.[0], 'video')
          e.target.value = ''
        }}
      />
      <input
        ref={bgmInputRef}
        type="file"
        accept=".mp3,.wav,.m4a,.aac,audio/*"
        style={{ display: 'none' }}
        onChange={e => {
          void handleUploadBgm(e.target.files?.[0])
          e.target.value = ''
        }}
      />

      {/* Top Bar */}
      <div className={css.topBar}>
        <div className={css.topLeft}>
          <button type="button" className={css.backBtn} onClick={onBack}>
            ‹ 返回成片
          </button>
          <h2 className={css.title}>编辑成片</h2>
          <span className={[css.statusPill, isDirty ? css.statusPillDirty : ''].filter(Boolean).join(' ')}>
            <span className={css.statusDot} />
            {isDirty ? `已修改 ${undoStack.length} 处` : '尚未修改'}
          </span>
        </div>

        <div className={css.topRight}>
          <button type="button" className={css.iconBtn} title="撤销" disabled={!undoStack.length} onClick={handleUndo}>
            ↩
          </button>
          <button type="button" className={css.iconBtn} title="重做" disabled={!redoStack.length} onClick={handleRedo}>
            ↪
          </button>
          <button
            type="button"
            className={css.confirmBtn}
            disabled={!isDirty || submitting}
            onClick={() => { void handleConfirmReRender() }}
          >
            {submitting ? '重渲中…' : '✓ 确认修改'}
          </button>
        </div>
      </div>

      {error && <div className={css.errBanner}>{error}</div>}

      {/* Main 2-Column Workspace */}
      <div className={css.mainGrid}>
        {/* Left: Clean Unobstructed 9:16 Video Preview */}
        <div className={css.phoneStage}>
          <video
            ref={videoRef}
            key={videoUrl}
            src={videoUrl}
            className={css.previewVideo}
            playsInline
            preload="auto"
            onClick={togglePlay}
            onLoadedMetadata={e => {
              const dur = e.currentTarget.duration
              if (Number.isFinite(dur) && dur > 0) setVideoDuration(dur)
            }}
            onTimeUpdate={e => {
              if (isScrubbingRef.current) return
              const v = e.currentTarget
              const t = v.currentTime
              const now = Date.now()
              const pendingTarget = pendingSeekTargetRef.current
              if (v.seeking) return
              if (pendingTarget !== null && now < manualSeekUntilRef.current) {
                if (Math.abs(t - pendingTarget) > 0.6) {
                  // If playback unexpectedly snapped back near 0 right after a manual seek, force-recover once
                  if (!v.paused && pendingTarget > 0.8 && t < 0.35) {
                    try {
                      v.currentTime = pendingTarget
                    } catch {}
                  }
                  return
                }
                pendingSeekTargetRef.current = null
              } else if (pendingTarget !== null && now >= manualSeekUntilRef.current) {
                pendingSeekTargetRef.current = null
              }
              setCurrentTime(t)
              if (!v.paused && now > manualSeekUntilRef.current) {
                const sIdx = findNearestIndex(shots, t)
                if (sIdx >= 0 && sIdx !== selectedShotIdx) setSelectedShotIdx(sIdx)
                const subIdx = findNearestIndex(subtitles, t)
                if (subIdx >= 0 && subIdx !== selectedSubIdx) setSelectedSubIdx(subIdx)
              }
            }}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onEnded={() => setPlaying(false)}
          />
          {activeShot && (
            <div className={css.previewHudTop}>
              <span className={css.previewHudLabel}>
                片段 {String(selectedShotIdx + 1).padStart(2, '0')} · {layoutNameOf(activeShot.layout)}
              </span>
              <span className={css.previewHudTime}>{formatTimecode(currentTime)}</span>
            </div>
          )}
          {activeTab === 'scene' && activeShot && (
            <div className={css.previewSceneFrame}>
              <span className={css.previewSceneBadge}>
                片段 {String(selectedShotIdx + 1).padStart(2, '0')} 整体
              </span>
            </div>
          )}
        </div>

        {/* Right: Playback + 5-Track Timeline + 5-Tab Bar + Clean Single-Focus Bottom Strip */}
        <div className={css.rightCol}>
          <div className={css.transportBar}>
            <div className={css.transportLeft}>
              <button type="button" className={css.playCircleBtn} onClick={togglePlay} title={playing ? '暂停' : '播放'}>
                {playing ? '❚❚' : '▶'}
              </button>
              <div className={css.timecode}>
                <span className={css.timeCurrent}>{formatTimecode(currentTime)}</span>
                <span className={css.timeTotal}>/ {formatTimecode(totalDuration)}</span>
              </div>
            </div>

            <div className={css.stepperGroup}>
              <button
                type="button"
                className={css.iconBtn}
                title={stepperState.prevTitle}
                disabled={!stepperState.canPrev}
                onClick={() => stepActiveItem(-1)}
              >
                ‹
              </button>
              <button
                type="button"
                className={css.iconBtn}
                title={stepperState.nextTitle}
                disabled={!stepperState.canNext}
                onClick={() => stepActiveItem(1)}
              >
                ›
              </button>
            </div>
          </div>

          {/* 5-Track Timeline */}
          <div
            ref={timelineCardRef}
            className={[css.timelineCard, isScrubbing ? css.timelineCardScrubbing : ''].filter(Boolean).join(' ')}
            onClickCapture={e => {
              if (suppressNextClickRef.current) {
                suppressNextClickRef.current = false
                if (suppressClickTimerRef.current !== null) {
                  window.clearTimeout(suppressClickTimerRef.current)
                  suppressClickTimerRef.current = null
                }
                e.preventDefault()
                e.stopPropagation()
              }
            }}
          >
            <div
              className={[css.playheadLine, isScrubbing ? css.playheadLineScrubbing : ''].filter(Boolean).join(' ')}
              style={{ left: `calc(108px + (100% - 126px) * ${playheadPct / 100})` }}
              title="左右拖动播放指针，松手立即从此处播放"
              onPointerDown={handlePlayheadPointerDown}
            >
              <span className={css.playheadDot} />
              {isScrubbing && <span className={css.playheadTooltip}>{formatTimecode(currentTime)}</span>}
            </div>

            {/* Track 1: 画面 */}
            <div className={css.trackRow}>
              <button
                type="button"
                className={[css.trackLabel, activeTab === 'scene' ? css.trackLabelActive : ''].filter(Boolean).join(' ')}
                onClick={() => setActiveTab('scene')}
              >
                画面
              </button>
              <div
                ref={firstTrackLaneRef}
                className={css.trackLane}
                onPointerDown={handleTrackPointerDown}
                onClick={e => handleLaneClick(e, 'scene')}
              >
                {shots.map((shot, idx) => {
                  const leftPct = (shot.start / totalDuration) * 100
                  const widthPct = Math.max(3.5, ((shot.end - shot.start) / totalDuration) * 100)
                  const isSel = idx === selectedShotIdx
                  return (
                    <button
                      key={`shot-${idx}`}
                      type="button"
                      title={`片段 ${String(idx + 1).padStart(2, '0')} · ${layoutNameOf(shot.layout)}`}
                      className={[css.shotPill, isSel ? css.shotPillActive : ''].filter(Boolean).join(' ')}
                      style={{ left: `${leftPct}%`, width: `calc(${widthPct}% - 3px)` }}
                      onClick={e => {
                        e.stopPropagation()
                        setSelectedShotIdx(idx)
                        setActiveTab('scene')
                        seekTo(shot.start + Math.min(0.05, Math.max(0, (shot.end - shot.start) / 2)), { skipShotSync: true })
                      }}
                    >
                      {String(idx + 1).padStart(2, '0')}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Track 2: 文字 */}
            <div className={css.trackRow}>
              <button
                type="button"
                className={[css.trackLabel, activeTab === 'text' ? css.trackLabelActive : ''].filter(Boolean).join(' ')}
                onClick={() => setActiveTab('text')}
              >
                文字
              </button>
              <div className={css.trackLane} onPointerDown={handleTrackPointerDown} onClick={e => handleLaneClick(e, 'text')}>
                {subtitles.map((sub, idx) => {
                  const leftPct = (sub.start / totalDuration) * 100
                  const widthPct = Math.max(1.4, ((sub.end - sub.start) / totalDuration) * 100)
                  const isSel = idx === selectedSubIdx && activeTab === 'text'
                  return (
                    <button
                      key={`sub-${idx}`}
                      type="button"
                      title={sub.text}
                      className={[css.subPill, isSel ? css.subPillActive : ''].filter(Boolean).join(' ')}
                      style={{ left: `${leftPct}%`, width: `calc(${widthPct}% - 1px)` }}
                      onClick={e => {
                        e.stopPropagation()
                        setSelectedSubIdx(idx)
                        setActiveTab('text')
                        seekTo(sub.start + Math.min(0.05, Math.max(0, (sub.end - sub.start) / 2)), { skipSubSync: true })
                      }}
                    />
                  )
                })}
              </div>
            </div>

            {/* Track 3: 图片 */}
            <div className={css.trackRow}>
              <button
                type="button"
                className={[css.trackLabel, activeTab === 'image' ? css.trackLabelActive : ''].filter(Boolean).join(' ')}
                onClick={() => setActiveTab('image')}
              >
                图片
              </button>
              <div className={css.trackLane} onPointerDown={handleTrackPointerDown} onClick={e => handleLaneClick(e)}>
                {videoImages.map((img, idx) => {
                  const leftPct = (img.start / totalDuration) * 100
                  const isSel = idx === selectedImageIdx && activeTab === 'image'
                  return (
                    <button
                      key={img.id}
                      type="button"
                      title={`片段 ${String(img.shotIdx + 1).padStart(2, '0')} · ${img.name}`}
                      className={[css.assetMarker, isSel ? css.assetMarkerActive : ''].filter(Boolean).join(' ')}
                      style={{ left: `${Math.min(94, leftPct)}%` }}
                      onClick={e => {
                        e.stopPropagation()
                        setSelectedImageIdx(idx)
                        setSelectedShotIdx(img.shotIdx)
                        setActiveTab('image')
                        seekTo(img.start + 0.05, { skipShotSync: true })
                      }}
                    >
                      <img src={mediaPreviewUrl(img.path)} alt={img.name} className={css.assetMarkerImg} />
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Track 4: 视频 */}
            <div className={css.trackRow}>
              <button
                type="button"
                className={[css.trackLabel, activeTab === 'video' ? css.trackLabelActive : ''].filter(Boolean).join(' ')}
                onClick={() => setActiveTab('video')}
              >
                视频
              </button>
              <div className={css.trackLane} onPointerDown={handleTrackPointerDown} onClick={e => handleLaneClick(e)}>
                {videoClips.map((clip, idx) => {
                  const leftPct = (clip.start / totalDuration) * 100
                  const widthPct = Math.max(4, ((clip.end - clip.start) / totalDuration) * 100)
                  const isSel = idx === selectedVideoIdx && activeTab === 'video'
                  return (
                    <button
                      key={clip.id}
                      type="button"
                      title={clip.name}
                      className={[css.videoClipBar, isSel ? css.videoClipBarActive : ''].filter(Boolean).join(' ')}
                      style={{ left: `${leftPct}%`, width: `calc(${widthPct}% - 3px)` }}
                      onClick={e => {
                        e.stopPropagation()
                        setSelectedVideoIdx(idx)
                        setSelectedShotIdx(clip.shotIdx)
                        setActiveTab('video')
                        seekTo(clip.start + 0.05, { skipShotSync: true })
                      }}
                    >
                      {clip.name}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Track 5: 背景音乐 */}
            <div className={css.trackRow}>
              <button
                type="button"
                className={[css.trackLabel, activeTab === 'bgm' ? css.trackLabelActive : ''].filter(Boolean).join(' ')}
                onClick={() => setActiveTab('bgm')}
              >
                背景音乐
              </button>
              <div
                className={[css.bgmLaneBar, !bgmOn ? css.bgmLaneBarOff : ''].filter(Boolean).join(' ')}
                onPointerDown={handleTrackPointerDown}
                onClick={e => handleLaneClick(e, 'bgm')}
              >
                <span className={css.bgmLaneLabel}>♪ {bgmLabelText}</span>
                <div className={css.bgmWaveTicks} aria-hidden="true">
                  {WAVE_HEIGHTS.map((h, i) => (
                    <span key={i} className={css.bgmWaveTick} style={{ height: `${h}px` }} />
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* 5-Tab Bar */}
          <div className={css.tabBar}>
            {([
              ['scene', '画面'],
              ['text', '文字'],
              ['image', '图片素材'],
              ['video', '视频素材'],
              ['bgm', '背景音乐'],
            ] as Array<[InspectorTab, string]>).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={[css.tabBtn, activeTab === key ? css.tabBtnActive : ''].filter(Boolean).join(' ')}
                onClick={() => setActiveTab(key)}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Bottom Focused Strip — 1:1 with user's screenshots */}
          <div className={css.bottomZone}>
            {/* TAB 1: 画面 — Horizontal list of segments in THIS video */}
            {activeTab === 'scene' && (
              <>
                <div className={css.sceneStrip}>
                  {shots.map((shot, idx) => {
                    const isSel = idx === selectedShotIdx
                    return (
                      <button
                        key={`sc-${idx}`}
                        type="button"
                        className={[css.scenePill, isSel ? css.scenePillActive : ''].filter(Boolean).join(' ')}
                        onClick={() => {
                          setSelectedShotIdx(idx)
                          seekTo(shot.start + Math.min(0.05, Math.max(0, (shot.end - shot.start) / 2)), { skipShotSync: true })
                        }}
                      >
                        <span className={css.scenePillNum}>{String(idx + 1).padStart(2, '0')}</span>
                        <span>{layoutNameOf(shot.layout)}</span>
                      </button>
                    )
                  })}
                </div>
                {activeShot && layouts.length > 1 && (
                  <div className={css.sceneSwapRow}>
                    <button
                      type="button"
                      className={css.ghostMiniBtn}
                      onClick={() => setShowLayoutPicker(v => !v)}
                    >
                      {showLayoutPicker ? '收起画面风格 ▴' : `更换片段 ${String(selectedShotIdx + 1).padStart(2, '0')} 画面风格 ▾`}
                    </button>
                    {showLayoutPicker && layouts.map(lo => (
                      <button
                        key={lo.id}
                        type="button"
                        className={[css.layoutMiniChip, activeShot.layout === lo.id ? css.layoutMiniChipActive : ''].filter(Boolean).join(' ')}
                        onClick={() => {
                          commitChange(prev => {
                            const s = prev.storyboard.shots[selectedShotIdx]
                            if (s) s.layout = lo.id
                            return prev
                          })
                        }}
                      >
                        {lo.shortLabel}
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}

            {/* TAB 2: 文字 — Full-width auto-expanding text bar so long lines never clip */}
            {activeTab === 'text' && (
              <div className={css.textBarWrap}>
                <div className={css.textBarCard}>
                  <span className={css.textBarTag}>
                    片段 {String(selectedShotIdx + 1).padStart(2, '0')} · 文字 {String(selectedSubIdx + 1).padStart(2, '0')}
                  </span>
                  <textarea
                    rows={1}
                    className={css.textBarInput}
                    value={draftText}
                    placeholder="输入要替换的文字"
                    ref={el => {
                      if (!el) return
                      el.style.height = 'auto'
                      el.style.height = `${Math.min(120, Math.max(24, el.scrollHeight))}px`
                    }}
                    onChange={e => {
                      setDraftText(e.target.value)
                      e.currentTarget.style.height = 'auto'
                      e.currentTarget.style.height = `${Math.min(120, Math.max(24, e.currentTarget.scrollHeight))}px`
                    }}
                    onKeyDown={e => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault()
                        if (textChanged) {
                          commitChange(prev => {
                            if (prev.storyboard.subtitles[selectedSubIdx]) {
                              prev.storyboard.subtitles[selectedSubIdx].text = draftText.trim()
                            } else if (prev.storyboard.shots[selectedShotIdx]) {
                              prev.storyboard.shots[selectedShotIdx].headline = draftText.trim()
                            }
                            return prev
                          })
                        }
                      }
                    }}
                  />
                  <button
                    type="button"
                    className={[css.applyBtn, textChanged ? css.applyBtnReady : ''].filter(Boolean).join(' ')}
                    disabled={!textChanged}
                    onClick={() => {
                      commitChange(prev => {
                        if (prev.storyboard.subtitles[selectedSubIdx]) {
                          prev.storyboard.subtitles[selectedSubIdx].text = draftText.trim()
                        } else if (prev.storyboard.shots[selectedShotIdx]) {
                          prev.storyboard.shots[selectedShotIdx].headline = draftText.trim()
                        }
                        return prev
                      })
                    }}
                  >
                    应用
                  </button>
                </div>
                <div className={css.textBarHintRow}>
                  <span className={css.quietHint}>点击上方「文字」轨道圆点或右上角 ‹ › 切换任意一句，回车可快速应用</span>
                  <span className={css.quietHint}>{draftText.length} 字</span>
                </div>
              </div>
            )}

            {/* TAB 3: 图片素材 — Strip of images in THIS video + right Replace card */}
            {activeTab === 'image' && (
              videoImages.length > 0 && activeImageItem ? (
                <div className={css.mediaStripRow}>
                  <div className={css.mediaThumbsScroll}>
                    {videoImages.map((img, idx) => {
                      const isSel = idx === selectedImageIdx
                      return (
                        <button
                          key={img.id}
                          type="button"
                          title={`片段 ${String(img.shotIdx + 1).padStart(2, '0')} · ${img.name}`}
                          className={[css.mediaThumbBtn, isSel ? css.mediaThumbBtnActive : ''].filter(Boolean).join(' ')}
                          onClick={() => {
                            setSelectedImageIdx(idx)
                            setSelectedShotIdx(img.shotIdx)
                            seekTo(img.start + 0.05, { skipShotSync: true })
                          }}
                        >
                          <img src={mediaPreviewUrl(img.path)} alt={img.name} className={css.mediaThumbImg} />
                        </button>
                      )
                    })}
                  </div>
                  <div className={css.replaceCard}>
                    <div className={css.replaceCardMeta}>
                      <span className={css.replaceCardTitle}>
                        片段 {String(activeImageItem.shotIdx + 1).padStart(2, '0')} · 图片 {String(activeImageItem.orderInShot).padStart(2, '0')}
                      </span>
                      <span className={css.replaceCardSub}>从素材库选，或上传新素材</span>
                    </div>
                    <button
                      type="button"
                      className={css.replaceActionBtn}
                      onClick={() => setReplaceModalKind('image')}
                    >
                      ↑ 替换
                    </button>
                  </div>
                </div>
              ) : (
                <div className={css.emptyMediaRow}>
                  <span className={css.quietHint}>这个剪辑手法里没有可以换的图片</span>
                  <button type="button" className={css.ghostMiniBtn} onClick={() => setReplaceModalKind('image')}>
                    + 为当前片段添加图片
                  </button>
                </div>
              )
            )}

            {/* TAB 4: 视频素材 — Strip of video clips in THIS video + right Replace card */}
            {activeTab === 'video' && (
              videoClips.length > 0 && activeVideoItem ? (
                <div className={css.mediaStripRow}>
                  <div className={css.mediaThumbsScroll}>
                    {videoClips.map((clip, idx) => {
                      const isSel = idx === selectedVideoIdx
                      return (
                        <button
                          key={clip.id}
                          type="button"
                          title={`片段 ${String(clip.shotIdx + 1).padStart(2, '0')} · ${clip.name}`}
                          className={[css.mediaThumbBtn, css.mediaThumbVideoBtn, isSel ? css.mediaThumbBtnActive : ''].filter(Boolean).join(' ')}
                          onClick={() => {
                            setSelectedVideoIdx(idx)
                            setSelectedShotIdx(clip.shotIdx)
                            seekTo(clip.start + 0.05, { skipShotSync: true })
                          }}
                        >
                          <video
                            src={mediaPreviewUrl(clip.path)}
                            className={css.mediaThumbImg}
                            muted
                            playsInline
                            preload="metadata"
                          />
                          <span className={css.mediaThumbCaption}>{clip.name}</span>
                        </button>
                      )
                    })}
                  </div>
                  <div className={css.replaceCard}>
                    <div className={css.replaceCardMeta}>
                      <span className={css.replaceCardTitle}>
                        片段 {String(activeVideoItem.shotIdx + 1).padStart(2, '0')} · 视频 {String(selectedVideoIdx + 1).padStart(2, '0')}
                      </span>
                      <span className={css.replaceCardSub}>从素材库选，或上传新素材</span>
                    </div>
                    <button
                      type="button"
                      className={css.replaceActionBtn}
                      onClick={() => setReplaceModalKind('video')}
                    >
                      ↑ 替换
                    </button>
                  </div>
                </div>
              ) : (
                <div className={css.emptyMediaRow}>
                  <span className={css.quietHint}>这个剪辑手法里没有可以换的视频</span>
                  <button type="button" className={css.ghostMiniBtn} onClick={() => setReplaceModalKind('video')}>
                    + 为当前片段插入空镜
                  </button>
                </div>
              )
            )}

            {/* TAB 5: 背景音乐 — Single horizontal card strip (Volume + Upload + Tracks) */}
            {activeTab === 'bgm' && (
              <div className={css.bgmStrip}>
                {/* Card 1: Volume & Mute */}
                <div
                  className={css.bgmCard}
                  onClick={() => {
                    commitChange(prev => ({
                      ...prev,
                      bgmEnabled: !bgmOn,
                      bgmMode: bgmOn ? 'off' : (prev.bgmPath ? 'custom' : 'auto'),
                    }))
                  }}
                >
                  <span className={css.bgmCardIcon}>{bgmOn ? '🔊' : '🔇'}</span>
                  <div className={css.bgmCardMeta}>
                    <span className={css.bgmCardTitle}>{bgmOn ? `${volPct}%` : '已关闭'}</span>
                    <span className={css.bgmCardSub}>{bgmOn ? '点击关闭背景音乐' : '点击开启背景音乐'}</span>
                  </div>
                  {bgmOn && (
                    <div className={css.volStepBtns} onClick={e => e.stopPropagation()}>
                      <button
                        type="button"
                        className={css.volStepBtn}
                        onClick={() => {
                          const next = Math.max(5, volPct - 5)
                          commitChange(prev => ({ ...prev, bgmVolume: Number((next / 100).toFixed(2)) }))
                        }}
                      >
                        −
                      </button>
                      <button
                        type="button"
                        className={css.volStepBtn}
                        onClick={() => {
                          const next = Math.min(50, volPct + 5)
                          commitChange(prev => ({ ...prev, bgmVolume: Number((next / 100).toFixed(2)) }))
                        }}
                      >
                        +
                      </button>
                    </div>
                  )}
                </div>

                {/* Card 2: Upload My Music */}
                <button
                  type="button"
                  className={css.bgmCard}
                  disabled={uploading}
                  onClick={() => bgmInputRef.current?.click()}
                >
                  <span className={css.bgmCardIcon}>↑</span>
                  <div className={css.bgmCardMeta}>
                    <span className={css.bgmCardTitle}>{uploading ? '上传中…' : '我的音乐'}</span>
                    <span className={css.bgmCardSub}>mp3、wav、m4a、aac</span>
                  </div>
                </button>

                {/* Cards 3..N: Built-in & Local Music Library */}
                {bgms.map(b => {
                  const isSel = bgmOn && project.bgmId === b.id
                  const isPlaying = playingBgmId === b.id
                  return (
                    <div
                      key={b.id}
                      className={[css.bgmCard, isSel ? css.bgmCardActive : ''].filter(Boolean).join(' ')}
                      onClick={() => {
                        commitChange(prev => ({
                          ...prev,
                          bgmEnabled: true,
                          bgmMode: b.filePath ? 'custom' : 'auto',
                          bgmId: b.id,
                          bgmPath: b.filePath || undefined,
                          bgmName: b.name,
                        }))
                        if (isPlaying) {
                          stopBgmPreview()
                        } else {
                          playBgmPreview(b.id)
                        }
                      }}
                    >
                      <button
                        type="button"
                        className={[css.bgmCardIcon, isPlaying ? css.bgmCardIconPlaying : ''].filter(Boolean).join(' ')}
                        title={isPlaying ? '暂停试听' : '播放试听'}
                        onClick={e => toggleBgmPreview(b.id, e)}
                      >
                        {isPlaying ? '❚❚' : '▶'}
                      </button>
                      <div className={css.bgmCardMeta}>
                        <span className={css.bgmCardTitle}>{b.name}</span>
                        <span className={css.bgmCardSub}>
                          {isPlaying ? '正在试听 · 点击暂停' : isSel ? '已选中 · 点击试听' : '点击试听并选用'}
                        </span>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Product-Grade Replace Media Modal (for 图片素材 / 视频素材) */}
      {replaceModalKind && (
        <div className={css.modalBackdrop} onClick={() => setReplaceModalKind(null)}>
          <div className={css.modalCard} onClick={e => e.stopPropagation()}>
            <div className={css.modalHead}>
              <div className={css.modalTitleGroup}>
                <div className={css.modalTitleRow}>
                  <span className={css.modalTitle}>
                    {replaceModalKind === 'image' ? '替换图片素材' : '替换视频素材'}
                  </span>
                  <span className={css.modalCountBadge}>共 {modalTotalCount} 个</span>
                </div>
                <span className={css.modalSubTitle}>
                  {replaceModalKind === 'image'
                    ? '点击素材库图片立即替换，或从本地上传新图'
                    : '鼠标悬停可实时预览动态效果，点击立即替换'}
                </span>
              </div>

              <div className={css.modalHeadActions}>
                {modalTotalCount > 6 && (
                  <div className={css.modalSearchBox}>
                    <span className={css.modalSearchIcon}>⌕</span>
                    <input
                      type="text"
                      className={css.modalSearchInput}
                      value={modalSearch}
                      placeholder="搜索素材名称…"
                      onChange={e => setModalSearch(e.target.value)}
                    />
                    {modalSearch && (
                      <button
                        type="button"
                        className={css.modalSearchClear}
                        onClick={() => setModalSearch('')}
                      >
                        ×
                      </button>
                    )}
                  </div>
                )}
                <button type="button" className={css.modalCloseBtn} onClick={() => setReplaceModalKind(null)} title="关闭">
                  ×
                </button>
              </div>
            </div>

            <div className={css.modalBody}>
              {replaceModalKind === 'image' ? (
                filteredImages.length > 0 ? (
                  <div className={css.modalImageGrid}>
                    {filteredImages.map(asset => {
                      const isCurrent = Boolean(activeImageItem?.path && activeImageItem.path === asset.path)
                      return (
                        <button
                          key={asset.id}
                          type="button"
                          title={asset.name}
                          className={[css.modalMediaCard, css.modalImageCard, isCurrent ? css.modalMediaCardActive : ''].filter(Boolean).join(' ')}
                          onClick={() => applyImageReplacement(asset.path, asset.name)}
                        >
                          <img
                            src={asset.previewUrl || mediaPreviewUrl(asset.path)}
                            alt={asset.name}
                            className={css.modalMediaVisual}
                            loading="lazy"
                          />
                          {isCurrent && <span className={css.modalActiveBadge}>使用中</span>}
                          <div className={css.modalMediaCaption}>
                            <span className={css.modalMediaName}>{asset.name}</span>
                          </div>
                        </button>
                      )
                    })}
                  </div>
                ) : (
                  <div className={css.modalEmptyState}>
                    {searchKw ? `未找到包含「${modalSearch}」的图片素材` : '素材库里暂无图片，可以直接从本地上传一张新图。'}
                  </div>
                )
              ) : (
                filteredBroll.length > 0 ? (
                  <div className={css.modalVideoGrid}>
                    {filteredBroll.map(clip => {
                      const isCurrent = Boolean(activeVideoItem?.path && activeVideoItem.path === clip.path)
                      const previewSrc = clip.previewUrl || mediaPreviewUrl(clip.path)
                      return (
                        <button
                          key={clip.id}
                          type="button"
                          title={clip.name}
                          className={[css.modalMediaCard, css.modalVideoCard, isCurrent ? css.modalMediaCardActive : ''].filter(Boolean).join(' ')}
                          onClick={() => applyVideoReplacement(clip.path, clip.name)}
                          onMouseEnter={e => {
                            const v = e.currentTarget.querySelector('video')
                            if (v) void v.play().catch(() => {})
                          }}
                          onMouseLeave={e => {
                            const v = e.currentTarget.querySelector('video')
                            if (v) {
                              v.pause()
                              try { v.currentTime = 0 } catch {}
                            }
                          }}
                        >
                          <video
                            src={previewSrc}
                            className={css.modalMediaVisual}
                            muted
                            loop
                            playsInline
                            preload="metadata"
                          />
                          {isCurrent && <span className={css.modalActiveBadge}>使用中</span>}
                          <span className={css.modalPlayBadge} aria-hidden="true">▶</span>
                          <div className={css.modalMediaCaption}>
                            <span className={css.modalMediaName}>{clip.name}</span>
                          </div>
                        </button>
                      )
                    })}
                  </div>
                ) : (
                  <div className={css.modalEmptyState}>
                    {searchKw ? `未找到包含「${modalSearch}」的视频素材` : '素材库里暂无空镜视频，可以直接从本地上传视频。'}
                  </div>
                )
              )}
            </div>

            <div className={css.modalFoot}>
              <div className={css.modalFootLeft}>
                <button
                  type="button"
                  className={css.replaceActionBtn}
                  disabled={uploading}
                  onClick={() => (replaceModalKind === 'image' ? imgInputRef.current?.click() : vidInputRef.current?.click())}
                >
                  {uploading ? '上传中…' : (replaceModalKind === 'image' ? '↑ 上传本地图片' : '↑ 上传本地视频')}
                </button>
                <span className={css.modalFootHint}>
                  {replaceModalKind === 'image' ? '支持 PNG / JPG / WEBP' : '支持 MP4 / MOV'}
                </span>
              </div>
              <button type="button" className={css.modalCancelBtn} onClick={() => setReplaceModalKind(null)}>
                取消
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
