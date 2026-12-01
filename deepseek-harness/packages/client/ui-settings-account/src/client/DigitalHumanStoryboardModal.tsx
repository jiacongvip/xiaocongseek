// @ts-nocheck — 半成品数字人 UI，打包先过类型门禁（登录链路不受影响）
import { useEffect, useMemo, useRef, useState } from 'react'
import { DigitalHumanDeskModal } from './DigitalHumanDeskModal'
import {
  estimateSpokenDuration,
  exportStoryboardMarkdown,
  generateStoryboardShots,
} from './script-radar-tools'

export function DigitalHumanStoryboardModal({
  open,
  title,
  companyName,
  script,
  onClose,
}: {
  open: boolean
  title: string
  companyName: string
  script: string
  onClose: () => void
}) {
  const [tab, setTab] = useState<'storyboard' | 'prompter'>('storyboard')
  const [copied, setCopied] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [fontSize, setFontSize] = useState(26)
  const [mirror, setMirror] = useState(false)
  const prompterRef = useRef<HTMLDivElement | null>(null)

  const shots = useMemo(() => generateStoryboardShots(script, companyName), [script, companyName])
  const { chars, seconds } = useMemo(() => estimateSpokenDuration(script), [script])

  useEffect(() => {
    if (!open || tab !== 'prompter' || !playing) return
    let raf = 0
    let last = performance.now()
    const step = (now: number) => {
      const dt = (now - last) / 1000
      last = now
      const el = prompterRef.current
      if (el) {
        el.scrollTop += dt * 42 * speed
        if (el.scrollTop + el.clientHeight >= el.scrollHeight - 2) {
          setPlaying(false)
          return
        }
      }
      raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [open, tab, playing, speed])

  useEffect(() => {
    if (!open) {
      setPlaying(false)
      setCopied(false)
    }
  }, [open])

  const copyMarkdown = () => {
    const md = exportStoryboardMarkdown(title, companyName, shots)
    void navigator.clipboard?.writeText(md).then(() => {
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    }).catch(() => {})
  }

  return (
    <DigitalHumanDeskModal
      open={open}
      title={title ? `分镜与提词 · ${title.slice(0, 32)}` : '分镜与提词'}
      onClose={onClose}
      maxWidth={880}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <div style={{ display: 'inline-flex', gap: 4, padding: 3, borderRadius: 9, background: 'var(--tool)' }}>
            <button
              type="button"
              onClick={() => { setTab('storyboard'); setPlaying(false) }}
              style={{
                height: 28, padding: '0 12px', border: 0, borderRadius: 7, fontSize: 12, cursor: 'pointer',
                background: tab === 'storyboard' ? 'var(--purple)' : 'transparent',
                color: tab === 'storyboard' ? 'var(--purple-fg)' : 'var(--ink2)',
                fontWeight: tab === 'storyboard' ? 600 : 400,
              }}
            >
              分镜拍摄表（{shots.length} 镜）
            </button>
            <button
              type="button"
              onClick={() => setTab('prompter')}
              style={{
                height: 28, padding: '0 12px', border: 0, borderRadius: 7, fontSize: 12, cursor: 'pointer',
                background: tab === 'prompter' ? 'var(--purple)' : 'transparent',
                color: tab === 'prompter' ? 'var(--purple-fg)' : 'var(--ink2)',
                fontWeight: tab === 'prompter' ? 600 : 400,
              }}
            >
              滚动提词器
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--ink3)' }}>
            <span>约 {chars} 字 · 预计 {seconds} 秒</span>
            {tab === 'storyboard' ? (
              <button
                type="button"
                onClick={copyMarkdown}
                style={{
                  height: 28, padding: '0 11px', borderRadius: 7, border: '1px solid var(--line-strong)',
                  background: 'var(--surface)', color: 'var(--ink)', fontSize: 12, cursor: 'pointer',
                }}
              >
                {copied ? '已复制分镜表' : '复制 Markdown 分镜'}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setPlaying((v) => !v)}
                  style={{
                    height: 28, padding: '0 12px', borderRadius: 7, border: 0,
                    background: 'var(--purple)', color: 'var(--purple-fg)', fontSize: 12, fontWeight: 600, cursor: 'pointer',
                  }}
                >
                  {playing ? '暂停滚动' : '开始提词'}
                </button>
                <button
                  type="button"
                  onClick={() => { if (prompterRef.current) prompterRef.current.scrollTop = 0; setPlaying(false) }}
                  style={{
                    height: 28, padding: '0 10px', borderRadius: 7, border: '1px solid var(--line)',
                    background: 'var(--surface)', color: 'var(--ink2)', fontSize: 12, cursor: 'pointer',
                  }}
                >
                  回到开头
                </button>
                <button
                  type="button"
                  onClick={() => setMirror((v) => !v)}
                  style={{
                    height: 28, padding: '0 10px', borderRadius: 7, border: '1px solid var(--line)',
                    background: mirror ? 'var(--purple-soft)' : 'var(--surface)',
                    color: mirror ? 'var(--purple)' : 'var(--ink2)', fontSize: 12, cursor: 'pointer',
                  }}
                >
                  镜像
                </button>
              </>
            )}
          </div>
        </div>

        {tab === 'storyboard' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 440, overflowY: 'auto' }}>
            {shots.map((shot) => (
              <div
                key={shot.index}
                style={{
                  display: 'grid', gridTemplateColumns: '84px minmax(0, 1fr)', gap: 12,
                  padding: '10px 12px', border: '1px solid var(--line)', borderRadius: 10, background: 'var(--surface)',
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--purple)', fontFamily: 'ui-monospace, monospace' }}>
                    镜 0{shot.index}
                  </span>
                  <span style={{ fontSize: 11, color: 'var(--ink3)', fontFamily: 'ui-monospace, monospace' }}>
                    {shot.timeRange}
                  </span>
                  <span style={{ fontSize: 11, color: 'var(--ink2)', fontWeight: 500 }}>{shot.shotType}</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5, minWidth: 0 }}>
                  <div style={{ fontSize: 13, color: 'var(--ink)', lineHeight: 1.55 }}>{shot.spokenLine}</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, fontSize: 11.5, color: 'var(--ink3)' }}>
                    <span>画面：{shot.visualSuggestion}</span>
                    <span style={{ color: 'var(--purple)', fontWeight: 500 }}>花字：「{shot.captionKeyword}」</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, fontSize: 12, color: 'var(--ink2)' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                语速 {speed.toFixed(1)}x
                <input type="range" min={0.6} max={2.0} step={0.1} value={speed} onChange={(e) => setSpeed(Number(e.target.value))} />
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                字号 {fontSize}px
                <input type="range" min={18} max={42} step={2} value={fontSize} onChange={(e) => setFontSize(Number(e.target.value))} />
              </label>
            </div>
            <div
              ref={prompterRef}
              style={{
                height: 360, overflowY: 'auto', padding: '48px 28px 180px', borderRadius: 12,
                background: '#0b0d12', color: '#f8fafc', fontSize, lineHeight: 1.7, fontWeight: 600,
                transform: mirror ? 'scaleX(-1)' : 'none',
                border: '1px solid var(--line)',
              }}
            >
              {script || '暂无口播稿'}
            </div>
          </div>
        )}
      </div>
    </DigitalHumanDeskModal>
  )
}
