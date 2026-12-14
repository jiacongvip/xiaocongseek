import { useRef, type ReactNode } from 'react'
import type { HeroFrameOwnerProps } from '@deepseek-ai/dsh-client-ui-conversation/client'
import { loadSessionSpaceId } from './digital-human-history.ts'
import css from './QuickBuildHeroButton.module.css'

export type QuickBuildHeroFrameProps = HeroFrameOwnerProps & {
  children: ReactNode
  onOpenQuickBuild: (spaceId?: string) => void
}

export function QuickBuildHeroFrame({
  hero,
  children,
  onOpenQuickBuild,
}: QuickBuildHeroFrameProps) {
  const buttonRef = useRef<HTMLButtonElement>(null)

  const handleClick = () => {
    const sessionKey = String(
      buttonRef.current?.closest('[data-conversation-content]')?.getAttribute('data-conversation-session') || '',
    ).trim()
    const spaceId = loadSessionSpaceId(sessionKey) || undefined
    onOpenQuickBuild(spaceId)
  }

  return (
    <div className={css.layer}>
      {hero ? (
        <div className={css.dock}>
          <button
            ref={buttonRef}
            type="button"
            className={css.button}
            aria-label="快速构建视频"
            title="直达工作台快速构建页面，一键生成视频"
            onClick={handleClick}
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className={css.icon}
              aria-hidden="true"
            >
              <path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z" />
            </svg>
            <span>快速构建视频</span>
            <svg
              width="13"
              height="13"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className={css.arrow}
              aria-hidden="true"
            >
              <path d="M9 6l6 6-6 6" />
            </svg>
          </button>
        </div>
      ) : null}
      {children}
    </div>
  )
}
