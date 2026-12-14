// @ts-nocheck — 口播原片 AI 精修 4 步工作流（客户视角 + 数字人模板刻度进度条）
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import css from './TalkingHeadPostEdit.module.css'

export interface TalkingHeadPostEditProps {
  companyId: string
  companyName: string
  step: 1 | 2 | 3 | 4
  onStepChange: (step: 1 | 2 | 3 | 4) => void
  onBackToMode: () => void
  onAskAi?: (prompt: string, spaceId: string) => void
  onTaskUpdated?: () => void
  onTaskLaunched?: (run: any) => void
  onOpenPublicAssets?: () => void
}

interface TranscriptSentence {
  id: number
  startSec: number
  endSec: number
  startLabel: string
  endLabel: string
  sec: number
  text: string
  originalText: string
  edited?: boolean
  state: 'normal' | 'gold' | 'cut'
  aiState: 'normal' | 'gold' | 'cut'
  note: string
}

interface UploadedVideoInfo {
  fileName: string
  filePath: string
  sizeBytes: number
  localObjectUrl: string
  durationSec: number
  width: number
  height: number
  fps: number
  hasAudio: boolean
  speechRateLabel: string
}

interface UploadedBrollItem {
  id: string
  fileName: string
  filePath: string
  mediaType: 'image' | 'video'
  previewUrl: string
}

interface BrandColorOption {
  id: string
  name: string
  hex: string | null
}

type SubStyleId = 'mojin_gold' | 'clean_minimal' | 'red_bilingual' | 'serif_behind'

const SUB_STYLES: Record<SubStyleId, {
  name: string
  tag?: string
  defaultAccent: string
  defaultSfx: boolean
  defaultZoom: boolean
  defaultTightCut: boolean
  desc: string
  defaultsLabel: [string, string]
}> = {
  mojin_gold: {
    name: '黑金重点高亮',
    tag: '老板口播常用',
    defaultAccent: '#facc15',
    defaultSfx: true,
    defaultZoom: true,
    defaultTightCut: true,
    desc: '白字配烫金重点词放大，稳重又抓眼，适合算账、干货分享。',
    defaultsLabel: ['默认：轻节奏推拉', '轻提示音'],
  },
  clean_minimal: {
    name: '干净极简白字',
    defaultAccent: '#ffffff',
    defaultSfx: false,
    defaultZoom: false,
    defaultTightCut: true,
    desc: '不花哨、不乱晃，贴近真实聊天分享，专业人士最不容易反感。',
    defaultsLabel: ['默认：稳重无推拉', '无花哨音效'],
  },
  red_bilingual: {
    name: '高燃双语冲击',
    defaultAccent: '#ef4444',
    defaultSfx: true,
    defaultZoom: true,
    defaultTightCut: true,
    desc: '红白撞色 + 英文小标，前 3 秒视觉冲击强，适合观点与引流。',
    defaultsLabel: ['默认：紧凑快节奏', '强节奏音效'],
  },
  serif_behind: {
    name: '人像杂志大字',
    defaultAccent: '#fde68a',
    defaultSfx: true,
    defaultZoom: true,
    defaultTightCut: false,
    desc: '粗宋体大字压在人物肩后，自带高级感，适合个人 IP 观点号。',
    defaultsLabel: ['默认：质感缓推', '电影感轻音效'],
  },
}

const FALLBACK_BRAND_COLORS: BrandColorOption[] = [
  { id: 'default', name: '跟随字幕默认色', hex: null },
  { id: 'brand_blue', name: '极简亮蓝', hex: '#38bdf8' },
  { id: 'brand_gold', name: '暗夜琥珀金', hex: '#f59e0b' },
  { id: 'brand_red', name: '爆款正红', hex: '#ef4444' },
  { id: 'brand_mint', name: '科技翡翠绿', hex: '#10b981' },
]

function formatSec(sec: number): string {
  const s = Math.max(0, Math.round(sec))
  const m = Math.floor(s / 60)
  const r = s % 60
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`
}

function buildSentencesFromAnalysis(analysis: any, durationSec: number): TranscriptSentence[] {
  // 优先使用后端 AI 语义合并断句 + 错别字纠偏后的结果
  const proofreadList = Array.isArray(analysis?.postEditSentences) ? analysis.postEditSentences : []
  if (proofreadList.length > 0) {
    return proofreadList
      .map((item: any, idx: number) => {
        const start = Math.max(0, Number(item.start ?? 0))
        const end = Math.max(start + 0.5, Number(item.end ?? start + 2))
        const sec = Math.max(1, Math.round(end - start))
        const text = String(item.text || '').trim()
        const tag: 'normal' | 'gold' | 'cut' =
          item.tag === 'gold' || item.tag === 'cut' ? item.tag : 'normal'
        const reason = String(item.reason || '').trim()
        return {
          id: idx + 1,
          startSec: start,
          endSec: end,
          startLabel: formatSec(start),
          endLabel: formatSec(end),
          sec,
          text,
          originalText: text,
          edited: false,
          state: tag,
          aiState: tag,
          note: reason ? `AI 识别：${reason}` : '',
        }
      })
      .filter((x: TranscriptSentence) => x.text.length > 0)
  }

  const rawSegments = Array.isArray(analysis?.transcript?.segments) ? analysis.transcript.segments : []
  let items: Array<{ start: number; end: number; text: string }> = []

  if (rawSegments.length > 0) {
    items = rawSegments
      .map((seg: any) => ({
        start: Number(seg.start ?? seg.startSec ?? 0),
        end: Number(seg.end ?? seg.endSec ?? 0),
        text: String(seg.text || '').trim(),
      }))
      .filter((x: any) => x.text.length > 0)
  } else {
    const fullText = String(analysis?.transcript?.text || '').trim()
    if (fullText) {
      const chunks = fullText
        .split(/(?<=[。！？!?；;\n])/)
        .map(s => s.trim())
        .filter(Boolean)
      const totalChars = chunks.reduce((a, b) => a + b.length, 0) || 1
      let cursor = 0
      items = chunks.map(ch => {
        const dur = Math.max(2, Math.round((ch.length / totalChars) * Math.max(10, durationSec)))
        const start = cursor
        cursor = Math.min(durationSec, cursor + dur)
        return { start, end: cursor, text: ch }
      })
    }
  }

  const cutRegex = /(重来|不对|说错了|停一下|卡壳|嗯…|呃…|^嗯[，,。\s]*$|^呃[，,。\s]*$|^那个[，,。\s]*$)/
  const goldRegex = /(\d+%|\d+块|\d+万|\d+倍|复购|成本|回本|核心|关键|真相|千万别|避坑|秘诀|记住|其实)/
  let goldCount = 0

  return items.map((item, idx) => {
    const sec = Math.max(1, Math.round((item.end > item.start ? item.end - item.start : 3)))
    let aiState: 'normal' | 'gold' | 'cut' = 'normal'
    let note = ''

    if (cutRegex.test(item.text) || (item.text.length <= 3 && /^(嗯|呃|啊|哦|额|那个)/.test(item.text))) {
      aiState = 'cut'
      note = 'AI 识别：疑似口误或卡顿，建议删掉'
    } else if ((idx === 0 || goldRegex.test(item.text)) && goldCount < 4) {
      aiState = 'gold'
      goldCount++
      note = idx === 0 ? 'AI 识别：开头钩子句' : 'AI 识别：核心数据/观点金句（适合切入画面提神）'
    }

    return {
      id: idx + 1,
      startSec: item.start,
      endSec: item.end > item.start ? item.end : item.start + sec,
      startLabel: formatSec(item.start),
      endLabel: formatSec(item.end > item.start ? item.end : item.start + sec),
      sec,
      text: item.text,
      originalText: item.text,
      edited: false,
      state: aiState,
      aiState,
      note,
    }
  })
}

export function TalkingHeadPostEdit({
  companyId,
  companyName,
  step,
  onStepChange,
  onBackToMode,
  onAskAi,
  onTaskUpdated,
  onTaskLaunched,
  onOpenPublicAssets,
}: TalkingHeadPostEditProps) {
  const videoInputRef = useRef<HTMLInputElement | null>(null)
  const brollInputRef = useRef<HTMLInputElement | null>(null)
  const pollTimerRef = useRef<number | null>(null)

  const [dragOver, setDragOver] = useState(false)
  const [analyzing, setAnalyzing] = useState(false)
  const [analyzePct, setAnalyzePct] = useState(0)
  const [analyzeStage, setAnalyzeStage] = useState('准备上传口播原片…')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const [videoInfo, setVideoInfo] = useState<UploadedVideoInfo | null>(null)
  const [sentences, setSentences] = useState<TranscriptSentence[]>([])
  const [proofreadByAi, setProofreadByAi] = useState(false)
  const [editingSentId, setEditingSentId] = useState<number | null>(null)
  const [editingSentDraft, setEditingSentDraft] = useState('')

  // Step 3 state
  const [subStyle, setSubStyle] = useState<SubStyleId>('mojin_gold')
  const [brandColors, setBrandColors] = useState<BrandColorOption[]>(FALLBACK_BRAND_COLORS)
  const [brandColorId, setBrandColorId] = useState('default')
  const [visualSpices, setVisualSpices] = useState({
    ai_anim: true,
    online_broll: false,
    user_broll: false,
  })
  const [brollItems, setBrollItems] = useState<UploadedBrollItem[]>([])
  const [uploadingBroll, setUploadingBroll] = useState(false)

  const [extras, setExtras] = useState({
    tightCut: true,
    sfx: true,
    zoom: true,
    bgm: true,
    denoise: true,
    topTitle: true,
    platformCopy: true,
  })
  const [tuneOpen, setTuneOpen] = useState(false)
  const [extraNote, setExtraNote] = useState('')

  // Step 4 state
  const [promptTab, setPromptTab] = useState<'internal' | 'external'>('internal')
  const [launching, setLaunching] = useState(false)
  const [launched, setLaunched] = useState(false)

  // Cleanup object URL and polling on unmount
  useEffect(() => {
    return () => {
      if (pollTimerRef.current) window.clearInterval(pollTimerRef.current)
      if (videoInfo?.localObjectUrl) URL.revokeObjectURL(videoInfo.localObjectUrl)
    }
  }, [videoInfo?.localObjectUrl])

  // Load real Public Assets「花字与色卡」presets on mount
  useEffect(() => {
    let active = true
    fetch('/digital-human-studio/public-assets/list?category=presets', { cache: 'no-store' })
      .then(r => r.json())
      .then(data => {
        if (!active) return
        const list = Array.isArray(data?.items) ? data.items : []
        if (list.length > 0) {
          const mapped: BrandColorOption[] = [
            { id: 'default', name: '跟随字幕默认色', hex: null },
            ...list.slice(0, 6).map((item: any) => ({
              id: String(item.id),
              name: String(item.name || '公共色卡'),
              hex: String(item?.preset?.accent || item?.accent || '#f59e0b'),
            })),
          ]
          setBrandColors(mapped)
        }
      })
      .catch(() => { /* keep fallback presets */ })
    return () => { active = false }
  }, [])

  const selectedBrandColor = useMemo(
    () => brandColors.find(c => c.id === brandColorId) || brandColors[0],
    [brandColors, brandColorId],
  )

  const stats = useMemo(() => {
    const gold = sentences.filter(s => s.state === 'gold').length
    const cut = sentences.filter(s => s.state === 'cut').length
    const totalDur = Math.max(1, Math.round(videoInfo?.durationSec || sentences.reduce((a, b) => a + b.sec, 0) || 60))
    const cutSec = sentences.filter(s => s.state === 'cut').reduce((a, b) => a + b.sec, 0)
    const estSec = Math.max(8, totalDur - cutSec - (extras.tightCut ? Math.min(6, Math.round(totalDur * 0.08)) : 0))
    return { gold, cut, totalDur, estSec }
  }, [sentences, videoInfo?.durationSec, extras.tightCut])

  const handleUploadVideo = useCallback(async (file?: File | null) => {
    if (!file) return
    setError('')
    setNotice('')
    setAnalyzing(true)
    setAnalyzePct(6)
    setAnalyzeStage(`正在上传「${file.name}」并探测画幅与音轨…`)

    const jobId = `pe-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
    if (pollTimerRef.current) window.clearInterval(pollTimerRef.current)
    pollTimerRef.current = window.setInterval(async () => {
      try {
        const res = await fetch(`/digital-human-studio/quick-build/reference/progress?jobId=${encodeURIComponent(jobId)}`, { cache: 'no-store' })
        const data = await res.json()
        const prog = data?.progress
        if (prog) {
          if (typeof prog.percent === 'number') setAnalyzePct(prev => Math.max(prev, Math.min(99, Math.round(prog.percent))))
          if (prog.stage) setAnalyzeStage(String(prog.stage))
        }
      } catch {
        // ignore transient poll errors
      }
    }, 550)

    try {
      const resp = await fetch('/digital-human-studio/quick-build/reference/upload', {
        method: 'POST',
        headers: {
          'x-file-name': encodeURIComponent(file.name),
          'x-job-id': jobId,
          'x-purpose': 'post_edit',
          'content-type': 'application/octet-stream',
        },
        body: file,
      })
      const data = await resp.json()
      if (!resp.ok || !data?.success) {
        throw new Error(data?.error || '上传或分析失败，请确认视频格式为 MP4/MOV')
      }

      if (videoInfo?.localObjectUrl) URL.revokeObjectURL(videoInfo.localObjectUrl)
      const objUrl = URL.createObjectURL(file)
      const analysis = data.analysis || {}
      const dur = Number(analysis.durationSec || 60)

      setVideoInfo({
        fileName: data.fileName || file.name,
        filePath: data.filePath || '',
        sizeBytes: Number(data.sizeBytes || file.size || 0),
        localObjectUrl: objUrl,
        durationSec: dur,
        width: Number(analysis.width || 1080),
        height: Number(analysis.height || 1920),
        fps: Number(analysis.fps || 30),
        hasAudio: analysis.hasAudio !== false,
        speechRateLabel: String(analysis?.transcript?.speechRateLabel || '语速适中'),
      })

      setProofreadByAi(Boolean(analysis?.proofreadByAi))
      const parsed = buildSentencesFromAnalysis(analysis, dur)
      setSentences(parsed)
      setAnalyzePct(100)
      setAnalyzeStage('体检完成，正在进入逐字稿核对…')
      window.setTimeout(() => {
        setAnalyzing(false)
        onStepChange(2)
      }, 360)
    } catch (e: any) {
      setAnalyzing(false)
      setError(e?.message || '上传分析失败')
    } finally {
      if (pollTimerRef.current) {
        window.clearInterval(pollTimerRef.current)
        pollTimerRef.current = null
      }
    }
  }, [onStepChange, videoInfo?.localObjectUrl])

  const handleUploadBrollFiles = useCallback(async (files?: FileList | null) => {
    if (!files || files.length === 0) return
    setError('')
    setUploadingBroll(true)
    try {
      const remaining = Math.max(0, 3 - brollItems.length)
      const list = Array.from(files).slice(0, remaining)
      const added: UploadedBrollItem[] = []
      for (const f of list) {
        const resp = await fetch('/digital-human-studio/quick-build/post-edit/upload-broll', {
          method: 'POST',
          headers: {
            'x-file-name': encodeURIComponent(f.name),
            'content-type': 'application/octet-stream',
          },
          body: f,
        })
        const data = await resp.json()
        if (!resp.ok || !data?.success) {
          throw new Error(data?.error || `上传「${f.name}」失败`)
        }
        added.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          fileName: data.fileName,
          filePath: data.filePath,
          mediaType: data.mediaType === 'video' ? 'video' : 'image',
          previewUrl: data.previewUrl,
        })
      }
      if (added.length > 0) {
        setBrollItems(prev => [...prev, ...added].slice(0, 3))
      }
    } catch (e: any) {
      setError(e?.message || '上传辅助素材失败')
    } finally {
      setUploadingBroll(false)
      if (brollInputRef.current) brollInputRef.current.value = ''
    }
  }, [brollItems.length])

  const handlePickSubStyle = (id: SubStyleId) => {
    setSubStyle(id)
    const cfg = SUB_STYLES[id]
    setExtras(prev => ({
      ...prev,
      sfx: cfg.defaultSfx,
      zoom: cfg.defaultZoom,
      tightCut: cfg.defaultTightCut,
    }))
  }

  const toggleVisualSpice = (key: 'ai_anim' | 'online_broll' | 'user_broll') => {
    setVisualSpices(prev => ({ ...prev, [key]: !prev[key] }))
  }

  const clearVisualSpices = () => {
    setVisualSpices({ ai_anim: false, online_broll: false, user_broll: false })
  }

  const describeVisualSpices = useCallback(() => {
    const parts: string[] = []
    if (visualSpices.ai_anim) parts.push('在标星金句处穿插图表/要点动画卡（动画段自动跳过外挂字幕）')
    if (visualSpices.online_broll) parts.push('按台词语义自动混入高清线上空镜素材')
    if (visualSpices.user_broll) {
      const filesDesc = brollItems.length > 0
        ? `（已附本地素材：${brollItems.map(b => `${b.fileName} [${b.filePath}]`).join('；')}）`
        : '（未附额外素材，按需提示补充）'
      parts.push(`在对应台词处切入我自己的门店/产品实拍素材${filesDesc}`)
    }
    return parts.length > 0
      ? parts.join(' + ')
      : '全程真人出镜（不插额外画面，靠字幕与自然节奏讲完）'
  }, [visualSpices, brollItems])

  const buildPrompt = useCallback((isExternal: boolean) => {
    const cfg = SUB_STYLES[subStyle]
    const golds = sentences.filter(s => s.state === 'gold').map(s => `  - [${s.startLabel}–${s.endLabel}] ${s.text}`)
    const cuts = sentences.filter(s => s.state === 'cut').map(s => `  - [${s.startLabel}–${s.endLabel}] ${s.text}`)
    const paceBits = [
      extras.tightCut ? '顺手剪掉长停顿和嗯啊气口' : '保留原本说话呼吸感，只删标记口误',
      extras.sfx ? '重点词配轻提示音效' : '不加花哨音效',
      extras.zoom ? '适当加轻微景别推拉' : '画面保持稳重不推拉',
    ].join('、')
    const extraBits = [
      extras.bgm ? '配公共曲库轻柔背景音乐' : '不配背景音乐',
      extras.denoise ? '开启人声轻度降噪' : '',
      extras.topTitle ? '加顶部常驻吸睛标题' : '',
      extras.platformCopy ? '同步出抖音/小红书/视频号三平台发布文案' : '',
    ].filter(Boolean).join('、')

    const colorNote = selectedBrandColor?.hex
      ? `（重点高亮色套用公共素材「${selectedBrandColor.name}」${selectedBrandColor.hex}）`
      : ''

    const orient = videoInfo && videoInfo.width > videoInfo.height ? '横屏' : '竖屏'
    const fileDesc = videoInfo
      ? `${videoInfo.filePath}（${Math.round(videoInfo.durationSec)}秒，${videoInfo.width}×${videoInfo.height} ${orient}）`
      : '（请先导入本地口播原片）'

    const keptSentences = sentences.filter(s => s.state !== 'cut')
    const hasEdited = keptSentences.some(s => s.edited)
    const cleanScriptBlock = (proofreadByAi || hasEdited) && keptSentences.length > 0
      ? `- 已校对口播文案（烧录字幕时请严格以以下校对字词为准，避免同音错别字）：\n${keptSentences.map(s => `  - [${s.startLabel}–${s.endLabel}] ${s.text}`).join('\n')}`
      : ''

    const lines = [
      `帮我为「${companyName}」精修这条已拍好的口播原片：`,
      `- 原片文件：${fileDesc}`,
      `- 字幕样子：${cfg.name}${colorNote}`,
      `- 剪辑与节奏：${paceBits}`,
      `- 画面增强：${describeVisualSpices()}`,
      `- 声音与配套：${extraBits}`,
      golds.length > 0 ? `- 重点金句：\n${golds.join('\n')}` : '',
      cuts.length > 0 ? `- 需删除的口误片段：\n${cuts.join('\n')}` : '',
      cleanScriptBlock,
      extraNote.trim() ? `- 补充要求：${extraNote.trim()}` : '',
      '- 协作方式：先给我看简明精修方案（删哪几处、哪几秒插画面），我确认后再渲染并入库。',
    ].filter(Boolean)

    if (isExternal) {
      lines.push('')
      lines.push('你已接入本机 Xiaocongseek（小葱）全流程视频创作与发布 MCP 服务（服务名：xiaocongseek，地址：http://127.0.0.1:18846/api/v1/mcp）。请先调用 xiaocong_task_guide(format="post_edit") 获取本次任务所需工具清单、资产上下文与制作规范，再按清单直接完成精修。')
    }

    return lines.join('\n')
  }, [subStyle, sentences, extras, selectedBrandColor, videoInfo, companyName, describeVisualSpices, extraNote, proofreadByAi])

  // 发给内置 AI 的极简指令：完整配置与校对逐字稿已写入任务，AI 直接读取任务明细并回写素材进度
  const buildShortDispatchPrompt = useCallback(() => {
    const title = videoInfo?.fileName ? videoInfo.fileName.replace(/\.[^.]+$/, '') : '实拍口播原片'
    return `请执行我刚为「${companyName}」创建的口播原片 AI 精修任务「${title}」（预计精修后约 ${stats.estSec} 秒）。我选好的字幕样式、品牌色、画面增强组合、已校对逐字稿、金句/删减标记及本地素材路径都已完整保存到当前任务中，请先读取任务明细，给我看简明精修方案确认后再渲染入库；每产出精剪、配音/降噪、动画卡/空镜画面、字幕或最终成片素材，请同步汇报到任务进度中。`
  }, [companyName, videoInfo?.fileName, stats.estSec])

  const handleCopyPrompt = async () => {
    const text = buildPrompt(promptTab === 'external')
    try {
      await navigator.clipboard.writeText(text)
      setNotice(promptTab === 'external' ? '已复制外部 AI 精修需求单（含 MCP 引导）' : '已复制任务完整明细')
      window.setTimeout(() => setNotice(''), 2400)
    } catch {
      setError('复制失败，请手动选中文本框内容复制')
    }
  }

  const handleLaunchAi = async () => {
    if (!videoInfo?.filePath) {
      setError('请先在第 1 步导入口播原片')
      return
    }
    setLaunching(true)
    setError('')
    const fullTaskSpec = buildPrompt(false)
    const shortDispatch = buildShortDispatchPrompt()
    const postEditConfig = {
      sourceVideo: {
        fileName: videoInfo.fileName,
        filePath: videoInfo.filePath,
        durationSec: videoInfo.durationSec,
        width: videoInfo.width,
        height: videoInfo.height,
        fps: videoInfo.fps,
        hasAudio: videoInfo.hasAudio,
      },
      estSec: stats.estSec,
      subtitleStyle: {
        id: subStyle,
        name: SUB_STYLES[subStyle].name,
      },
      brandColor: selectedBrandColor ? { id: selectedBrandColor.id, name: selectedBrandColor.name, hex: selectedBrandColor.hex } : null,
      visualSpices,
      brollFiles: brollItems.map(b => ({ fileName: b.fileName, filePath: b.filePath, mediaType: b.mediaType })),
      extras,
      extraNote: extraNote.trim(),
      proofreadByAi,
      goldSentences: sentences.filter(s => s.state === 'gold').map(s => ({ start: s.startSec, end: s.endSec, text: s.text })),
      cutSentences: sentences.filter(s => s.state === 'cut').map(s => ({ start: s.startSec, end: s.endSec, text: s.text })),
      cleanTranscript: sentences.filter(s => s.state !== 'cut').map(s => ({ start: s.startSec, end: s.endSec, text: s.text, gold: s.state === 'gold' })),
    }
    try {
      const resp = await fetch('/digital-human-studio/quick-build/draft/upsert', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          spaceId: companyId,
          mode: 'chat',
          wizardStep: 7,
          action: 'launch_chat',
          topic: `口播精修：${videoInfo.fileName.replace(/\.[^.]+$/, '')}`,
          chatTask: {
            format: 'post_edit',
            idea: `${SUB_STYLES[subStyle].name} · ${videoInfo.fileName}`,
            duration: stats.estSec <= 40 ? '30s' : stats.estSec <= 75 ? '60s' : '90s',
            confirmFirst: true,
            promptSent: fullTaskSpec,
            postEditConfig,
          },
        }),
      }).catch(() => null)
      const data = resp ? await resp.json().catch(() => null) : null
      const createdRunId = String(data?.run?.id || '').trim()
      onTaskUpdated?.()
      if (data?.run) {
        onTaskLaunched?.(data.run)
      }
      if (onAskAi) {
        const dispatchWithId = createdRunId
          ? `${shortDispatch}\n\n（关联任务 ID：${createdRunId}。请先调用 dh_toolbox(action="get_task", input={ runId: "${createdRunId}" }) 读取任务明细；每产出素材或成片时调用 dh_toolbox(action="report_task", input={ runId: "${createdRunId}", stage, detail, progress, status, artifacts, outputVideoPath }) 实时回写进度、素材和最终成片。）`
          : shortDispatch
        onAskAi(dispatchWithId, companyId)
        setLaunched(true)
        setNotice('已把完整配置写入任务并通知小葱 AI，可在「任务与素材」看板实时查看进度和素材')
      } else {
        await navigator.clipboard.writeText(fullTaskSpec).catch(() => {})
        setNotice('已保存任务并复制完整明细，请直接粘贴到 AI 对话框中执行')
      }
    } finally {
      setLaunching(false)
    }
  }

  // Tick-bar calculation (44 bars, matching digital human template)
  const totalTicks = 44
  const activeTickIdx = Math.min(totalTicks - 1, Math.floor((analyzePct / 100) * totalTicks))

  const curSubCfg = SUB_STYLES[subStyle]
  const liveAccent = selectedBrandColor?.hex || curSubCfg.defaultAccent
  const previewTitleText = useMemo(() => {
    const firstGold = sentences.find(s => s.state === 'gold')?.text
    if (firstGold) return firstGold.length > 20 ? `${firstGold.slice(0, 19)}…` : firstGold
    return videoInfo?.fileName ? videoInfo.fileName.replace(/\.[^.]+$/, '').slice(0, 20) : '实拍口播精修预览'
  }, [sentences, videoInfo?.fileName])

  const anySpiceOn = visualSpices.ai_anim || visualSpices.online_broll || visualSpices.user_broll
  const spiceBadgeList = [
    visualSpices.ai_anim ? '图表动画卡' : '',
    visualSpices.online_broll ? '线上空镜' : '',
    visualSpices.user_broll ? (brollItems.length ? `${brollItems.length}个自拍素材` : '自拍产品图') : '',
  ].filter(Boolean)

  return (
    <div className={css.shell}>
      <input
        ref={videoInputRef}
        type="file"
        accept=".mp4,.mov,.webm,.mkv,.m4v,video/*"
        style={{ display: 'none' }}
        onChange={e => {
          void handleUploadVideo(e.target.files?.[0])
          e.currentTarget.value = ''
        }}
      />
      <input
        ref={brollInputRef}
        type="file"
        accept=".jpg,.jpeg,.png,.webp,.mp4,.mov,.webm,.m4v,image/*,video/*"
        multiple
        style={{ display: 'none' }}
        onChange={e => { void handleUploadBrollFiles(e.target.files) }}
      />

      {/* STEP 1: 导入原片 */}
      {step === 1 && (
        <div className={css.card}>
          <div className={css.secHead}>
            <div>
              <h2 className={css.secTitle}>1. 把拍好的口播原片丢进来</h2>
              <p className={css.secSub}>
                不用先想怎么剪、也不用写提示词——系统会先离线识别画幅、逐字稿、口误停顿与高转化金句，再让你看图选效果。
              </p>
            </div>
            <span className={`${css.chip} ${css.chipBlue}`}>实拍口播精修 · {companyName}</span>
          </div>

          {analyzing ? (
            <div className={css.tickStage}>
              <div className={css.tickHeader}>
                <span className={css.tickHeaderLine} />
                <span>正在体检与离线转写口播原片</span>
                <span className={css.tickHeaderLine} />
              </div>

              <div className={css.tickPercentWrap}>
                <span className={css.tickPercentNum}>{analyzePct}</span>
                <span className={css.tickPercentUnit}>%</span>
              </div>

              <div
                className={css.tickTrack}
                role="progressbar"
                aria-valuenow={analyzePct}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                {Array.from({ length: totalTicks }).map((_, idx) => (
                  <span
                    key={`pe-tk-${idx}`}
                    className={[
                      css.tickBar,
                      idx < activeTickIdx ? css.tickBarFilled : '',
                      idx === activeTickIdx ? css.tickBarCursor : '',
                    ].filter(Boolean).join(' ')}
                  />
                ))}
              </div>

              <div className={css.tickStatus}>{analyzeStage}</div>
            </div>
          ) : (
            <>
              <div
                className={dragOver ? `${css.dropzone} ${css.dropzoneActive}` : css.dropzone}
                onClick={() => videoInputRef.current?.click()}
                onDragOver={e => { e.preventDefault(); setDragOver(true) }}
                onDragLeave={() => setDragOver(false)}
                onDrop={e => {
                  e.preventDefault()
                  setDragOver(false)
                  const f = e.dataTransfer?.files?.[0]
                  if (f) void handleUploadVideo(f)
                }}
              >
                <div className={css.dropIcon}>🎬</div>
                <div className={css.dropTitle}>拖入一条拍好的口播视频（MP4 / MOV，150MB 以内）</div>
                <div className={css.dropDesc}>本地离线识别画幅、语音逐字稿与节奏停顿，不消耗云端额度</div>
                <div className={css.dropActions}>
                  <button
                    type="button"
                    className={`${css.btn} ${css.btnPrimary}`}
                    onClick={e => { e.stopPropagation(); videoInputRef.current?.click() }}
                  >
                    选择本地口播视频…
                  </button>
                </div>
              </div>

              {videoInfo && (
                <div className={css.loadedFileBanner} style={{ marginTop: 14 }}>
                  <div className={css.loadedFileMeta}>
                    <span className={css.loadedFileName}>已载入：{videoInfo.fileName}</span>
                    <span className={css.loadedFileSpecs}>
                      {videoInfo.width}×{videoInfo.height} · {Math.round(videoInfo.durationSec)} 秒 · {Math.round(videoInfo.fps)}fps · 识别到 {sentences.length} 句口播
                    </span>
                  </div>
                  <button
                    type="button"
                    className={`${css.btn} ${css.btnPrimary}`}
                    onClick={() => onStepChange(2)}
                  >
                    继续第 2 步：删废话与标重点 →
                  </button>
                </div>
              )}
            </>
          )}

          {error && <div className={css.errorBox}>{error}</div>}

          <div className={css.footNav}>
            <button type="button" className={css.btn} onClick={onBackToMode} disabled={analyzing}>
              ← 返回重选方式
            </button>
            {videoInfo && !analyzing && (
              <button type="button" className={`${css.btn} ${css.btnPrimary}`} onClick={() => onStepChange(2)}>
                下一步，删废话与标重点 →
              </button>
            )}
          </div>
        </div>
      )}

      {/* STEP 2: 删废话与标重点 */}
      {step === 2 && (
        <div className={css.card}>
          <div className={css.secHead}>
            <div>
              <h2 className={css.secTitle}>2. 先删废话和卡壳，再确认重点句</h2>
              <p className={css.secSub}>
                系统已按完整语义合并断句、纠偏同音字并标出金句与口误；点击任意句子可直接改字，右侧按钮切换标记。
              </p>
            </div>
            <span className={`${css.chip} ${css.chipGreen}`}>
              {proofreadByAi ? 'AI 已纠错断句' : '原片体检已完成'}
            </span>
          </div>

          <div className={css.grid2}>
            {/* Left: Video frame + Timeline + Diagnosis */}
            <div>
              <div className={css.phoneFrame}>
                <div className={css.phoneScreen} style={{ aspectRatio: '9 / 12.6' }}>
                  {videoInfo?.localObjectUrl && (
                    <video
                      className={css.phoneVideoBg}
                      src={videoInfo.localObjectUrl}
                      muted
                      playsInline
                      preload="metadata"
                    />
                  )}
                  <div className={css.phoneScrim} />
                  <div className={css.safeTop}>
                    <span>{videoInfo ? `${videoInfo.width}×${videoInfo.height}` : '1080×1920'}</span>
                    <span>原片 {formatSec(stats.totalDur)}</span>
                  </div>
                  {!videoInfo?.localObjectUrl && (
                    <div className={css.avatarFallback} style={{ margin: 'auto 0' }}>
                      <div className={css.avatarCircle}>🧑‍💼</div>
                      <div style={{ fontSize: 12.5, fontWeight: 600 }}>{videoInfo?.fileName || '口播原片'}</div>
                    </div>
                  )}
                  <div
                    style={{
                      position: 'relative',
                      zIndex: 3,
                      border: '1px dashed rgba(250,204,21,0.55)',
                      borderRadius: 9,
                      padding: '6px 9px',
                      textAlign: 'center',
                      fontSize: 11,
                      color: '#fde68a',
                      background: 'rgba(15,23,42,0.58)',
                    }}
                  >
                    字幕安全区已自动避开人脸
                  </div>
                </div>

                {sentences.length > 0 && (
                  <div className={css.timelineStrip}>
                    <div className={css.timelineBars}>
                      {sentences.map(s => (
                        <div
                          key={s.id}
                          style={{ flex: s.sec }}
                          className={s.state === 'gold' ? css.tbGold : s.state === 'cut' ? css.tbCut : css.tbTalk}
                        />
                      ))}
                    </div>
                    <div className={css.timelineLegend}>
                      <span>🟢 正常口播</span>
                      <span>🟡 重点金句</span>
                      <span>🔴 口误/删掉</span>
                    </div>
                  </div>
                )}
              </div>

              <div className={css.diagList}>
                <div className={css.diagItem}>
                  <strong>⏱ 节奏诊断</strong>
                  原片 {stats.totalDur} 秒，已标出 {stats.cut} 处口误/卡顿，精剪后预计{' '}
                  <span style={{ color: 'var(--qb-success, #059669)', fontWeight: 700 }}>{stats.estSec} 秒</span>。
                </div>
                <div className={css.diagItem}>
                  <strong>🎙 收音与规格</strong>
                  {videoInfo?.hasAudio ? '已检测到清晰人声轨道' : '未检测到音频轨道'} · {videoInfo?.speechRateLabel || '语速适中'} · {Math.round(videoInfo?.fps || 30)}fps
                </div>
              </div>
            </div>

            {/* Right: Interactive Transcript */}
            <div>
              <div className={css.transcriptBar}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <strong>逐字稿核对</strong>
                  <button
                    type="button"
                    className={`${css.btn} ${css.btnSm}`}
                    onClick={() => setSentences(prev => prev.map(s => ({ ...s, state: s.aiState })))}
                  >
                    恢复 AI 建议
                  </button>
                  <button
                    type="button"
                    className={`${css.btn} ${css.btnSm}`}
                    onClick={() => setSentences(prev => prev.map(s => (s.state === 'cut' ? { ...s, state: 'normal' } : s)))}
                  >
                    全部保留不删
                  </button>
                </div>
                <div className={css.tagLegend}>
                  <span className={`${css.chip} ${css.chipGold}`}>⭐ 金句 {stats.gold}</span>
                  <span className={`${css.chip} ${css.chipRed}`}>✂️ 删掉 {stats.cut}</span>
                  <span className={`${css.chip} ${css.chipGreen}`}>预计成片 {stats.estSec}s</span>
                </div>
              </div>

              {sentences.length === 0 ? (
                <div className={css.diagItem}>
                  <strong>未识别到逐字稿分段</strong>
                  可直接进入第 3 步选字幕样式，AI 执行精修时会重新进行词级语音识别与对齐。
                </div>
              ) : (
                <div className={css.sentList}>
                  {sentences.map(s => {
                    const isEditing = editingSentId === s.id
                    const commitEdit = () => {
                      const next = editingSentDraft.trim()
                      if (next) {
                        setSentences(prev => prev.map(x => (
                          x.id === s.id
                            ? { ...x, text: next, edited: next !== x.originalText }
                            : x
                        )))
                      }
                      setEditingSentId(null)
                    }
                    return (
                    <div
                      key={s.id}
                      className={[
                        css.sentRow,
                        s.state === 'gold' ? css.sentRowGold : '',
                        s.state === 'cut' ? css.sentRowCut : '',
                      ].filter(Boolean).join(' ')}
                    >
                      <span className={css.sentTime}>{s.startLabel}–{s.endLabel}</span>
                      <div className={css.sentBody}>
                        {isEditing ? (
                          <input
                            type="text"
                            autoFocus
                            className={css.sentEditInput}
                            value={editingSentDraft}
                            onChange={e => setEditingSentDraft(e.target.value)}
                            onBlur={commitEdit}
                            onKeyDown={e => {
                              if (e.key === 'Enter') commitEdit()
                              if (e.key === 'Escape') setEditingSentId(null)
                            }}
                          />
                        ) : (
                          <div
                            className={css.sentText}
                            title="点击可直接修改错别字"
                            onClick={() => {
                              setEditingSentId(s.id)
                              setEditingSentDraft(s.text)
                            }}
                          >
                            {s.text}
                            {s.edited && <span className={css.editedBadge}>已校对</span>}
                          </div>
                        )}
                        {s.note && <div className={css.sentNote}>{s.note}</div>}
                      </div>
                      <div className={css.sentActions}>
                        <button
                          type="button"
                          className={s.state === 'gold' ? `${css.miniBtn} ${css.miniBtnGold}` : css.miniBtn}
                          onClick={() => setSentences(prev => prev.map(x => (x.id === s.id ? { ...x, state: x.state === 'gold' ? 'normal' : 'gold' } : x)))}
                        >
                          ⭐ 金句
                        </button>
                        <button
                          type="button"
                          className={s.state === 'cut' ? `${css.miniBtn} ${css.miniBtnCut}` : css.miniBtn}
                          onClick={() => setSentences(prev => prev.map(x => (x.id === s.id ? { ...x, state: x.state === 'cut' ? 'normal' : 'cut' } : x)))}
                        >
                          ✂️ 删掉
                        </button>
                      </div>
                    </div>
                    )
                  })}
                </div>
              )}
            </div>
          </div>

          <div className={css.footNav}>
            <button type="button" className={css.btn} onClick={() => onStepChange(1)}>
              ← 重新选视频
            </button>
            <button type="button" className={`${css.btn} ${css.btnPrimary}`} onClick={() => onStepChange(3)}>
              确认删减，下一步选字幕样式 →
            </button>
          </div>
        </div>
      )}

      {/* STEP 3: 看图选字幕与画面 */}
      {step === 3 && (
        <div className={css.card}>
          <div className={css.secHead}>
            <div>
              <h2 className={css.secTitle}>3. 看图选字幕样式 &amp; 画面增强</h2>
              <p className={css.secSub}>
                左边实时预览成片效果。选好字幕样式后，节奏与音效会自动匹配最顺手的默认值，不满意随时在底部微调。
              </p>
            </div>
          </div>

          <div className={`${css.grid2} ${css.grid2Sticky}`}>
            {/* Left: Sticky 9:16 Live Preview */}
            <div>
              <div className={css.phoneFrame}>
                <div className={css.phoneScreen}>
                  {videoInfo?.localObjectUrl && (
                    <video
                      className={css.phoneVideoBg}
                      src={videoInfo.localObjectUrl}
                      muted
                      playsInline
                      preload="metadata"
                    />
                  )}
                  <div className={css.phoneScrim} />

                  <div className={css.safeTop}>
                    <span>成片效果预览</span>
                    <span>约 {stats.estSec} 秒</span>
                  </div>

                  {extras.topTitle && (
                    <div className={css.pvTopTitle} style={{ borderColor: `${liveAccent}88` }}>
                      {previewTitleText}
                    </div>
                  )}

                  <div className={css.pvStage}>
                    {subStyle === 'serif_behind' && (
                      <div className={css.pvBehindText} style={{ color: liveAccent }}>
                        重点金句放大
                      </div>
                    )}
                    {!videoInfo?.localObjectUrl && (
                      <div className={css.avatarFallback}>
                        <div className={css.avatarCircle}>🧑‍💼</div>
                      </div>
                    )}
                    {spiceBadgeList.length > 0 && (
                      <div className={css.pvAnimBadge}>✨ 混入：{spiceBadgeList.join(' + ')}</div>
                    )}
                  </div>

                  <div className={css.pvSubArea}>
                    {subStyle === 'mojin_gold' && (
                      <div
                        className={css.pvSubMain}
                        style={{ fontSize: 16.5, color: '#ffffff', textShadow: '0 2px 10px rgba(0,0,0,0.9)' }}
                      >
                        老客复购拉高 <span style={{ color: liveAccent, fontSize: 21 }}>28%</span>
                      </div>
                    )}
                    {subStyle === 'clean_minimal' && (
                      <div
                        className={css.pvSubMain}
                        style={{ fontSize: 14.5, color: '#f8fafc', textShadow: '0 2px 6px rgba(0,0,0,0.95)' }}
                      >
                        {selectedBrandColor?.hex ? (
                          <>老客复购拉高 <span style={{ color: liveAccent }}>28%</span></>
                        ) : (
                          '老客复购拉高 28%'
                        )}
                      </div>
                    )}
                    {subStyle === 'red_bilingual' && (
                      <>
                        <div
                          className={css.pvSubMain}
                          style={{ fontSize: 16, color: '#ffffff', textShadow: '0 2px 8px rgba(0,0,0,0.85)' }}
                        >
                          老客复购{' '}
                          <span style={{ background: liveAccent, color: '#fff', padding: '1px 7px', borderRadius: 6 }}>
                            拉高 28%
                          </span>
                        </div>
                        <div className={css.pvSubEn}>REPEAT PURCHASE UP 28%</div>
                      </>
                    )}
                    {subStyle === 'serif_behind' && (
                      <div
                        className={css.pvSubMain}
                        style={{
                          fontFamily: '"Songti SC", Georgia, serif',
                          fontSize: 15.5,
                          color: '#fefce8',
                          textShadow: '0 2px 10px rgba(0,0,0,0.95)',
                        }}
                      >
                        不到两个月就<span style={{ color: liveAccent }}>回本了</span>
                      </div>
                    )}
                  </div>
                </div>

                <div className={css.pvMetaBar}>
                  <span className={css.pvTag}>{extras.tightCut ? '✂️ 紧凑去气口' : '✂️ 保留自然气口'}</span>
                  <span className={css.pvTag}>{extras.sfx ? '🔔 重点轻音效' : '🔇 无花哨音效'}</span>
                  <span className={css.pvTag}>{extras.zoom ? '🎥 轻微推拉' : '🎥 稳重不晃'}</span>
                  <span className={css.pvTag}>{extras.bgm ? '🎵 轻柔 BGM' : '🎵 纯人声'}</span>
                </div>
              </div>
            </div>

            {/* Right: Controls */}
            <div>
              {/* 3.1 Subtitle Visual Cards */}
              <div className={css.optSection}>
                <div className={css.optLabel}>
                  <span>① 字幕想要什么样子？（点卡片左侧实时预览）</span>
                  <span className={`${css.chip} ${css.chipGray}`}>自动匹配配套节奏与音效</span>
                </div>
                <div className={css.optHint}>直接挑顺眼的字幕长相，不需要区分底层引擎或剪辑模板。</div>

                <div className={css.subGrid}>
                  {(Object.keys(SUB_STYLES) as SubStyleId[]).map(id => {
                    const item = SUB_STYLES[id]
                    const isSel = subStyle === id
                    return (
                      <button
                        key={id}
                        type="button"
                        className={isSel ? `${css.optCard} ${css.optCardSelected}` : css.optCard}
                        onClick={() => handlePickSubStyle(id)}
                      >
                        {id === 'mojin_gold' && (
                          <div className={css.styleSwatch} style={{ background: 'linear-gradient(135deg,#18181b,#3f3f46)', color: '#fff' }}>
                            <span>老客复购拉高 <span style={{ color: '#facc15', fontSize: 16 }}>28%</span></span>
                          </div>
                        )}
                        {id === 'clean_minimal' && (
                          <div className={css.styleSwatch} style={{ background: 'linear-gradient(135deg,#0f172a,#334155)', color: '#f8fafc' }}>
                            <span style={{ fontWeight: 600 }}>老客复购拉高 28%</span>
                          </div>
                        )}
                        {id === 'red_bilingual' && (
                          <div className={css.styleSwatch} style={{ background: 'linear-gradient(135deg,#450a0a,#991b1b)', color: '#fff' }}>
                            <span>老客复购 <span style={{ background: '#ef4444', padding: '1px 5px', borderRadius: 4 }}>拉高28%</span></span>
                            <span style={{ fontSize: 8.5, opacity: 0.78, marginTop: 2 }}>REPEAT PURCHASE UP 28%</span>
                          </div>
                        )}
                        {id === 'serif_behind' && (
                          <div className={css.styleSwatch} style={{ background: 'linear-gradient(135deg,#1e1b18,#5c3f18)', color: '#fde68a', fontFamily: '"Songti SC", Georgia, serif' }}>
                            <span style={{ fontSize: 16, letterSpacing: '0.06em' }}>字在人后 · 杂志粗宋</span>
                          </div>
                        )}

                        <div className={css.optCardTitle}>
                          <span>{item.name}</span>
                          {item.tag && <span className={`${css.chip} ${css.chipGreen}`}>{item.tag}</span>}
                        </div>
                        <div className={css.optCardDesc}>{item.desc}</div>
                        <div className={css.styleDefaults}>
                          <span>{item.defaultsLabel[0]}</span>
                          <span>{item.defaultsLabel[1]}</span>
                        </div>
                      </button>
                    )
                  })}
                </div>

                {/* Public Assets Brand Color Bar */}
                <div className={css.brandColorBar}>
                  <div className={css.brandColorHead}>
                    <span>🎨 叠加「公共素材 · 花字与色卡」品牌强调色</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span style={{ color: 'var(--qb-ink2)', fontWeight: 500 }}>
                        当前：{selectedBrandColor?.name}
                      </span>
                      {onOpenPublicAssets && (
                        <button type="button" className={css.linkBtn} onClick={onOpenPublicAssets}>
                          管理公共色卡
                        </button>
                      )}
                    </div>
                  </div>
                  <div className={css.swatchRow}>
                    {brandColors.map(c => (
                      <button
                        key={c.id}
                        type="button"
                        className={brandColorId === c.id ? `${css.colorPill} ${css.colorPillSelected}` : css.colorPill}
                        onClick={() => setBrandColorId(c.id)}
                      >
                        <span
                          className={css.colorDot}
                          style={{ background: c.hex || 'linear-gradient(135deg,#facc15,#ef4444)' }}
                        />
                        {c.name}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* 3.2 Multi-Select Visual Enhancements */}
              <div className={css.optSection}>
                <div className={css.optLabel}>
                  <span>
                    ② 干讲口播的地方，要混入哪些画面提神？
                    <span className={`${css.chip} ${css.chipBlue}`} style={{ marginLeft: 6 }}>可多选组合</span>
                  </span>
                  <button
                    type="button"
                    className={!anySpiceOn ? `${css.btn} ${css.btnPrimary} ${css.btnSm}` : `${css.btn} ${css.btnSm}`}
                    onClick={clearVisualSpices}
                  >
                    {anySpiceOn ? '都不插 · 全程真人出镜' : '✓ 当前：全程真人出镜'}
                  </button>
                </div>
                <div className={css.optHint}>
                  第 2 步已标出 {stats.gold} 句金句，图表动画、线上空镜和自己的实拍图可以一起混用，互不冲突。
                </div>

                <div className={css.optGrid}>
                  <button
                    type="button"
                    className={visualSpices.ai_anim ? `${css.optCard} ${css.optCardSelected}` : css.optCard}
                    onClick={() => toggleVisualSpice('ai_anim')}
                  >
                    <div className={css.optCardTitle}>
                      <span>金句处插图表动画卡</span>
                      <span className={css.optCheck}>✓</span>
                    </div>
                    <div className={css.optCardDesc}>
                      讲到算账/数据时切入动画要点卡（动画段自动跳过外挂字幕，画面不打架）。
                    </div>
                  </button>

                  <button
                    type="button"
                    className={visualSpices.online_broll ? `${css.optCard} ${css.optCardSelected}` : css.optCard}
                    onClick={() => toggleVisualSpice('online_broll')}
                  >
                    <div className={css.optCardTitle}>
                      <span>自动混入线上空镜素材</span>
                      <span className={css.optCheck}>✓</span>
                    </div>
                    <div className={css.optCardDesc}>
                      AI 按台词语义匹配高清行业/场景空镜，自然穿插缓解口播单调感。
                    </div>
                  </button>

                  <button
                    type="button"
                    className={visualSpices.user_broll ? `${css.optCard} ${css.optCardSelected}` : css.optCard}
                    onClick={() => toggleVisualSpice('user_broll')}
                  >
                    <div className={css.optCardTitle}>
                      <span>插我自己的门店/产品图</span>
                      <span className={css.optCheck}>✓</span>
                    </div>
                    <div className={css.optCardDesc}>
                      附 1～3 张实拍图或视频，说到对应台词时自动弹出画中画或全屏切入。
                    </div>
                  </button>
                </div>

                {visualSpices.user_broll && (
                  <div className={css.brollBox}>
                    <div className={css.brollHead}>
                      <span style={{ fontSize: 12.5, fontWeight: 600 }}>
                        补充我的门店 / 产品素材（{brollItems.length} / 3）
                      </span>
                      <button
                        type="button"
                        className={`${css.btn} ${css.btnSm}`}
                        disabled={uploadingBroll || brollItems.length >= 3}
                        onClick={() => brollInputRef.current?.click()}
                      >
                        {uploadingBroll ? '上传中…' : '+ 添加本地图片 / 视频'}
                      </button>
                    </div>
                    {brollItems.length === 0 ? (
                      <div style={{ fontSize: 12, color: 'var(--qb-ink3)', marginTop: 8 }}>
                        暂未添加，支持 JPG / PNG / WebP 或 MP4 / MOV（最多 3 个）
                      </div>
                    ) : (
                      <div className={css.brollList}>
                        {brollItems.map(item => (
                          <div key={item.id} className={css.brollItem}>
                            {item.mediaType === 'image' ? (
                              <img className={css.brollThumbImg} src={item.previewUrl} alt={item.fileName} />
                            ) : (
                              <span>🎞</span>
                            )}
                            <span>{item.fileName}</span>
                            <button
                              type="button"
                              className={css.brollRemove}
                              title="移除"
                              onClick={() => setBrollItems(prev => prev.filter(x => x.id !== item.id))}
                            >
                              ×
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* 3.3 Collapsible Fine-Tuning */}
              <div className={css.optSection}>
                <div className={css.tuneBox}>
                  <button
                    type="button"
                    className={css.tuneHead}
                    onClick={() => setTuneOpen(prev => !prev)}
                  >
                    <span>⚙️ 声音、气口与配套微调（已按所选样式配好默认值，点此可单独改）</span>
                    <span style={{ color: 'var(--qb-ink2)', fontSize: 12 }}>
                      {tuneOpen ? '收起 ▴' : '展开 ▾'}
                    </span>
                  </button>
                  {tuneOpen && (
                    <div className={css.tuneBody}>
                      <div style={{ fontSize: 12, color: 'var(--qb-ink2)' }}>
                        想关掉音效、换 BGM 或只删标记句不去气口？直接点下面的开关覆盖默认值：
                      </div>
                      <div className={css.toggleRow}>
                        {([
                          ['tightCut', '✂️ 顺手剪掉长停顿气口'],
                          ['sfx', '🔔 重点词加轻提示音效'],
                          ['zoom', '🎥 轻微景别推拉'],
                          ['bgm', '🎵 配轻柔背景音乐（公共曲库）'],
                          ['denoise', '🎙 人声轻度降噪'],
                          ['topTitle', '🏷 顶部常驻标题'],
                          ['platformCopy', '📝 顺便出三平台文案'],
                        ] as const).map(([key, label]) => (
                          <button
                            key={key}
                            type="button"
                            className={extras[key] ? `${css.togglePill} ${css.togglePillOn}` : css.togglePill}
                            onClick={() => setExtras(prev => ({ ...prev, [key]: !prev[key] }))}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <input
                  type="text"
                  className={css.extraInput}
                  value={extraNote}
                  onChange={e => setExtraNote(e.target.value)}
                  placeholder="可选：还有一句话补充？例如「结尾加一句评论区扣清单，语速不要太赶」"
                />
              </div>

              {error && <div className={css.errorBox}>{error}</div>}

              <div className={css.footNav}>
                <button type="button" className={css.btn} onClick={() => onStepChange(2)}>
                  ← 返回改逐字稿
                </button>
                <button type="button" className={`${css.btn} ${css.btnPrimary}`} onClick={() => onStepChange(4)}>
                  确认效果，发给 AI 精修 →
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* STEP 4: 派单给 AI 执行 */}
      {step === 4 && (
        <div className={css.card}>
          <div className={css.secHead}>
            <div>
              <h2 className={css.secTitle}>4. 一键派单给 AI 执行</h2>
              <p className={css.secSub}>
                发给小葱内置 AI 的需求单全程干净直白；如需交给外部 AI（豆包 / WorkBuddy 等），切换右侧标签可一键复制含本机 MCP 引导的完整指令。
              </p>
            </div>
            <span className={`${css.chip} ${css.chipGreen}`}>预计精修后 {stats.estSec} 秒</span>
          </div>

          <div className={css.split2}>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <div className={css.tabBar}>
                  <button
                    type="button"
                    className={promptTab === 'internal' ? `${css.tabBtn} ${css.tabBtnActive}` : css.tabBtn}
                    onClick={() => setPromptTab('internal')}
                  >
                    发给小葱内置 AI
                  </button>
                  <button
                    type="button"
                    className={promptTab === 'external' ? `${css.tabBtn} ${css.tabBtnActive}` : css.tabBtn}
                    onClick={() => setPromptTab('external')}
                  >
                    复制给外部 AI（带 MCP）
                  </button>
                </div>
                <button type="button" className={`${css.btn} ${css.btnSm}`} onClick={() => { void handleCopyPrompt() }}>
                  复制需求单
                </button>
              </div>

              <div className={css.promptBox}>{buildPrompt(promptTab === 'external')}</div>
            </div>

            <div className={css.summaryPanel}>
              <div style={{ fontSize: 14, fontWeight: 700 }}>本次精修配置总览</div>

              <div className={css.summaryRow}>
                <div className={css.summaryLabel}>原片与删减</div>
                <div className={css.summaryVal}>
                  {videoInfo?.fileName || '未选择'}（{stats.totalDur}s → 预计 {stats.estSec}s · 标星 {stats.gold} 句 · 删 {stats.cut} 处）
                </div>
              </div>

              <div className={css.summaryRow}>
                <div className={css.summaryLabel}>字幕与品牌色</div>
                <div className={css.summaryVal}>
                  {curSubCfg.name}
                  {selectedBrandColor?.hex ? ` · 叠加「${selectedBrandColor.name}」` : ''}
                </div>
              </div>

              <div className={css.summaryRow}>
                <div className={css.summaryLabel}>画面增强组合</div>
                <div className={css.summaryVal}>
                  {spiceBadgeList.length > 0 ? spiceBadgeList.join(' + ') : '全程真人出镜（不插额外画面）'}
                </div>
              </div>

              <div className={css.summaryRow}>
                <div className={css.summaryLabel}>声音与配套</div>
                <div className={css.summaryVal}>
                  {[
                    extras.tightCut ? '去气口' : '留气口',
                    extras.sfx ? '轻音效' : '无音效',
                    extras.zoom ? '轻微推拉' : '无推拉',
                    extras.bgm ? '轻柔 BGM' : '纯人声',
                    extras.denoise ? '人声降噪' : '',
                    extras.platformCopy ? '三平台文案' : '',
                  ].filter(Boolean).join(' · ')}
                </div>
              </div>

              <button
                type="button"
                className={css.launchBtn}
                disabled={launching || !videoInfo?.filePath}
                onClick={() => { void handleLaunchAi() }}
              >
                {launching
                  ? '正在派单给小葱 AI…'
                  : launched
                    ? '✓ 已发送给小葱 AI（点击可再次发送）'
                    : '✦ 发送给小葱 AI 开始精修 →'}
              </button>
            </div>
          </div>

          {notice && <div className={css.noticeBox}>{notice}</div>}
          {error && <div className={css.errorBox}>{error}</div>}

          <div className={css.footNav}>
            <button type="button" className={css.btn} onClick={() => onStepChange(3)}>
              ← 返回调字幕与画面
            </button>
            <button type="button" className={css.btn} onClick={onBackToMode}>
              返回选择其他制作方式
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
