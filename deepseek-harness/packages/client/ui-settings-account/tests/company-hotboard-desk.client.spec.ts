import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { shouldShowRecordRail } from '../src/client/DigitalHumanRecordRail.tsx'
import { HOTBOARD_DISCLAIMER, HOTBOARD_TITLE } from '../src/client/industry-hotboard-state.ts'

const root = dirname(fileURLToPath(import.meta.url))
const panel = readFileSync(join(root, '../src/client/DigitalHumanPanel.tsx'), 'utf8')
const board = readFileSync(join(root, '../src/client/DigitalHumanIndustryHotboard.tsx'), 'utf8')
const branch = panel.slice(
  panel.indexOf(") : appPage === 'industry-hotboard' ? ("),
  panel.indexOf(") : appPage === 'publish-packs' ? ("),
)

describe('industry hotboard desk', () => {
  it('adds one 选题 left-nav entry covering hotboard and watchlist', () => {
    expect(panel).toContain("isSideNavOn(appPage, 'topics')")
    expect(panel).toContain('热榜')
    expect(branch).toContain('DigitalHumanIndustryHotboard')
    expect(branch).toContain("subtitle: '先选公司，AI 拆今天能拍的选题，再用行业样本做热度。'")
    expect(HOTBOARD_TITLE).toBe('行业选题榜')
    expect(HOTBOARD_DISCLAIMER).not.toContain('爬虫')
    expect(HOTBOARD_DISCLAIMER).toContain('抖音/小红书行业样本')
    expect(shouldShowRecordRail('industry-hotboard', false, true)).toBe(false)
  })

  it('uses business copy and supports one-click script writing and library ingestion', () => {
    expect(board).toContain('/digital-human-studio/industry-hotboard')
    expect(board).toContain('platform')
    expect(board).toContain("'xhs'")
    expect(board).toContain('HOTBOARD_TITLE')
    expect(board).toContain('HOTBOARD_DISCLAIMER')
    expect(board).toContain('HOTBOARD_REFRESH')
    expect(board).toContain('按档案写口播')
    expect(board).toContain('入素材库')
    expect(board).toContain("browserMode: 'standard'")
    expect(board).toContain('collectSubmitErrorFromResult')
    expect(board).not.toContain("browserMode: 'cdp_existing'")
    expect(board).not.toContain('官方热搜榜')
    expect(board).not.toContain('--type hot')
  })

  it('hands one prompt to the chat agent and reads the saved topic library back', () => {
    expect(board).toContain('buildTopicAgentPrompt')
    expect(board).toContain('让 AI 找热点出选题')
    expect(board).toContain('xiaocong_topics_save')
    expect(board).toContain('/digital-human-studio/industry-topics')
    expect(board).toContain('fetchSavedTopics')
  })
})
