import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import css from './DigitalHumanPanel.module.css'

export function DigitalHumanDeskModal({
  open,
  title,
  onClose,
  children,
  maxWidth,
  onFileDrop,
  dropHint,
  closeOnEscape = true,
}: {
  open: boolean
  title: string
  onClose: () => void
  children?: ReactNode
  /** 窄表单用，默认沿用 880 的宽弹窗。 */
  maxWidth?: number
  /** 传了就把整个弹窗变成原生文件拖拽区，交给调用方入库。 */
  onFileDrop?: (file: File) => void
  dropHint?: string
  /** 叠了取帧弹窗时，底层弹窗先别响应 Esc，避免一次关两层。 */
  closeOnEscape?: boolean
}) {
  const titleId = useId()
  const dialogRef = useRef<HTMLDivElement>(null)
  const restoreRef = useRef<HTMLElement | null>(null)
  const dragDepth = useRef(0)
  const [dragActive, setDragActive] = useState(false)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    if (!open) return
    restoreRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const closeButton = dialogRef.current?.querySelector('[data-desk-modal-close]') as HTMLElement | null
    closeButton?.focus()
    return () => {
      const restore = restoreRef.current
      if (restore && document.contains(restore) && typeof restore.focus === 'function') restore.focus()
    }
  }, [open])

  useEffect(() => {
    if (!open || !closeOnEscape) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      onCloseRef.current()
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [open, closeOnEscape])

  useEffect(() => {
    if (!open) {
      dragDepth.current = 0
      setDragActive(false)
    }
  }, [open])

  if (!open) return null

  const acceptDrop = Boolean(onFileDrop)

  return (
    <div
      className={css.overlay}
      data-desk-modal-overlay=""
      onClick={(event) => {
        if (event.target === event.currentTarget) onCloseRef.current()
      }}
    >
      <div
        ref={dialogRef}
        className={`${css.picker} ${css.deskModal}`}
        style={maxWidth ? { maxWidth: `${maxWidth}px`, width: `min(${maxWidth}px, 100%)` } : undefined}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-native-file-drop={acceptDrop ? 'desk-modal' : undefined}
        data-drag={dragActive ? 'on' : undefined}
        onDragEnter={acceptDrop ? (event) => {
          event.preventDefault()
          event.stopPropagation()
          dragDepth.current += 1
          setDragActive(true)
        } : undefined}
        onDragOver={acceptDrop ? (event) => {
          event.preventDefault()
          event.stopPropagation()
          event.dataTransfer.dropEffect = 'copy'
        } : undefined}
        onDragLeave={acceptDrop ? (event) => {
          event.preventDefault()
          dragDepth.current = Math.max(0, dragDepth.current - 1)
          if (dragDepth.current === 0) setDragActive(false)
        } : undefined}
        onDrop={acceptDrop ? (event) => {
          event.preventDefault()
          event.stopPropagation()
          dragDepth.current = 0
          setDragActive(false)
          const files = Array.from(event.dataTransfer.files || []).filter(file => file && file.size > 0)
          if (files[0]) onFileDrop?.(files[0])
        } : undefined}
        onClick={(event) => event.stopPropagation()}
      >
        <div className={css.pickerHead}>
          <h3 id={titleId}>{title}</h3>
          <button
            type="button"
            className={css.pickerClose}
            data-desk-modal-close=""
            aria-label="关闭"
            onClick={() => onCloseRef.current()}
          >
            ×
          </button>
        </div>
        <div className={css.pickerBody}>{children}</div>
        {dragActive ? (
          <div className={css.deskModalDrop}>
            <span>{dropHint || '松开，直接使用这个文件'}</span>
          </div>
        ) : null}
      </div>
    </div>
  )
}
