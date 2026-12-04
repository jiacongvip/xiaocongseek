import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const srcPath = join(dirname(fileURLToPath(import.meta.url)), '../src/client/DigitalHumanPanel.tsx')
const src = readFileSync(srcPath, 'utf8')

describe('digital human AI handoff', () => {
  it('offers prefill and copy without auto-sending', () => {
    expect(src).toContain('交给 AI 制作')
    expect(src).toContain('复制提示词')
    expect(src).toContain("await askAi(prompt, { spaceId })")
    expect(src).toContain('navigator.clipboard.writeText(buildAiHandoffPrompt())')
  })

  it('requires a polish confirmation before creating the video task', () => {
    expect(src).toContain('先润色再确认')
    expect(src).toContain('用润色版，还是保留原文')
    expect(src).toContain('在我明确回复之前，禁止调用 ${audio ?')
    expect(src).toContain('dh_avatar_create_video')
    expect(src).toContain('先创建任务视为错误')
    expect(src).toContain('先只做第一步')
  })

  it('also covers the voiceover page with the audio tool', () => {
    expect(src).toContain('isVideo || isAudio')
    expect(src).toContain('dh_avatar_create_audio')
    expect(src).toContain('一段数字人配音')
    expect(src).toContain('禁止调用 ${audio ? \'dh_avatar_create_audio\' : \'dh_avatar_create_video\'}')
  })
})
