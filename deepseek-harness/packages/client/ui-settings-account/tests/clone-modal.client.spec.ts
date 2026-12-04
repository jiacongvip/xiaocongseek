import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const srcPath = join(dirname(fileURLToPath(import.meta.url)), '../src/client/DigitalHumanPanel.tsx')
const src = readFileSync(srcPath, 'utf8')
const cssPath = join(dirname(fileURLToPath(import.meta.url)), '../src/client/DigitalHumanPanel.module.css')
const css = readFileSync(cssPath, 'utf8')

describe('clone modal guidance', () => {
  it('shows visible field labels and a required source choice', () => {
    expect(src).toContain('音色名称')
    expect(src).toContain('素材来源')
    expect(src).toContain('本地上传和公网链接二选一')
    expect(src).toContain('或粘贴公网链接')
    expect(src).toContain('点击选择录音 / 视频')
  })

  it('shows the avatar sample beside the form without cropping', () => {
    expect(src).toContain("data-split={cloneModalKind === 'xdh-avatar-clone' && sampleUrl ? 'true' : undefined}")
    expect(src).toContain('clonePreviewFrame')
    expect(src).toContain('完整显示，不裁脸')
    expect(css).toContain("grid-template-columns: minmax(220px, 260px) minmax(0, 1fr)")
    expect(css).toContain('object-fit: contain')
  })

  it('keeps the primary action disabled until name and sample are present', () => {
    expect(src).toContain('const cloneCanSubmit = Boolean(name.trim() && sampleUrl.trim())')
    expect(src).toContain('disabled={!cloneCanSubmit}')
    expect(src).toContain('先填写音色名称')
    expect(src).toContain('再上传一段素材，或粘贴公网链接')
  })
})
