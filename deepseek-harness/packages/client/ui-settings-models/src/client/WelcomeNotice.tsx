/** Startup runtime environment check prompt (replaces the old preview notice). */

import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { InjectFace, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type { WelcomeNoticeState, WelcomeNoticeStore } from './welcome-store.ts'
import type { en } from './locales.ts'
import { OnboardingModal } from './OnboardingModal.tsx'
import css from './WelcomeNotice.module.css'

/** Registration-side dependencies of {@link WelcomeNotice}. */
export interface WelcomeNoticeInjected {
  hooks: {
    /** Durable acknowledgement state. */
    welcome: SnapshotStore<WelcomeNoticeState>
  }
  /** Welcome acknowledgement controller. */
  controller: WelcomeNoticeStore
  /** Onboarding copy. */
  t: (key: keyof typeof en) => string
}

/** Coordinator owner props plus this step's injected face. */
export type WelcomeNoticeProps =
  PropsRuntime<'settings.onboarding'> & InjectFace<WelcomeNoticeInjected>

interface SetupStatusItem {
  key: string
  label: string
  ok: boolean
  blocking?: boolean
  detail?: string
  sizeHint?: string
  action?: string
}

function jumpToStudioSetup(): void {
  try {
    sessionStorage.setItem('xcOpenSetupTab', '1')
    sessionStorage.removeItem('xcSetupJumped')
  } catch { /* ignore */ }
  window.dispatchEvent(new CustomEvent('xiaocong:open-setup'))
  const direct = document.querySelector<HTMLElement>('[data-panel-id="digital-human-studio"]')
  if (direct) {
    direct.click()
    return
  }
  const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>('aside button, nav button, button'))
  const target = buttons.find((btn) => {
    const label = (btn.textContent || '').trim()
    return label === '剪辑台' || label === 'Clip Desk'
  })
  if (target) target.click()
}

/**
 * On startup, check whether required or installable runtime environments are missing.
 * If everything is ready (or the studio plugin is unavailable), advance immediately with no modal.
 */
export function WelcomeNotice(props: WelcomeNoticeProps): ReactNode {
  const { complete } = props
  const finished = useRef(false)
  const [missingItems, setMissingItems] = useState<SetupStatusItem[]>([])
  const [visible, setVisible] = useState(false)

  const finish = useCallback((): void => {
    if (finished.current) return
    finished.current = true
    setVisible(false)
    complete()
  }, [complete])

  useEffect(() => {
    let cancelled = false
    const ac = new AbortController()
    const timer = window.setTimeout(() => ac.abort(), 4000)

    fetch('/digital-human-studio/setup/status', {
      credentials: 'same-origin',
      signal: ac.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { success?: boolean; items?: SetupStatusItem[] } | null) => {
        if (cancelled) return
        const items = Array.isArray(data?.items) ? data.items : []
        const missing = items.filter((item) => item && !item.ok && (item.blocking || item.action))
        if (!data?.success || missing.length === 0) {
          finish()
          return
        }
        setMissingItems(missing)
        setVisible(true)
      })
      .catch(() => {
        if (!cancelled) finish()
      })
      .finally(() => {
        window.clearTimeout(timer)
      })

    return () => {
      cancelled = true
      window.clearTimeout(timer)
      ac.abort()
    }
  }, [finish])

  if (!visible || missingItems.length === 0) return null

  const blockingCount = missingItems.filter((item) => item.blocking).length

  return (
    <OnboardingModal title="检测到运行环境未就绪" focusTitle>
      <div className={css.copy}>
        <p>
          {blockingCount > 0
            ? `当前有 ${missingItems.length} 项运行环境尚未安装（含 ${blockingCount} 项核心必须项），建议先前往安装环境，避免剪辑、导出或采集功能受影响。`
            : `当前有 ${missingItems.length} 项扩展运行环境尚未安装，前往安装后即可完整使用采集、转写字幕或自动发布功能。`}
        </p>
        <div style={{ display: 'grid', gap: 8, marginTop: 10, maxHeight: 240, overflowY: 'auto' }}>
          {missingItems.map((item) => (
            <div
              key={item.key}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                padding: '9px 12px',
                borderRadius: 10,
                border: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.22))',
                background: 'var(--dsw-alias-bg-module-platform, rgba(128,128,128,0.08))',
              }}
            >
              <div style={{ minWidth: 0, display: 'grid', gap: 2 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <strong style={{ fontSize: 13 }}>{item.label}</strong>
                  <span
                    style={{
                      fontSize: 11,
                      padding: '0 6px',
                      borderRadius: 999,
                      border: `1px solid ${item.blocking ? '#f85149' : '#d29922'}`,
                      color: item.blocking ? '#f85149' : '#d29922',
                    }}
                  >
                    {item.blocking ? '必须' : '可选'}
                  </span>
                  {item.sizeHint ? (
                    <span style={{ fontSize: 11, opacity: 0.7 }}>{item.sizeHint}</span>
                  ) : null}
                </div>
                {item.detail ? (
                  <div style={{ fontSize: 12, opacity: 0.78 }}>{item.detail}</div>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className={css.actions} style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
        <Button onClick={finish}>
          稍后再说
        </Button>
        <Button
          variant="primary"
          className={css.primary}
          onClick={() => {
            finish()
            window.setTimeout(jumpToStudioSetup, 40)
          }}
        >
          前往安装环境
        </Button>
      </div>
    </OnboardingModal>
  )
}
