import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import {
  HOTBOARD_DISCLAIMER,
  HOTBOARD_DY_DISCLAIMER,
  HOTBOARD_EMPTY_INDEX,
} from '../src/client/industry-hotboard-state.ts'

const root = dirname(fileURLToPath(import.meta.url))
const board = readFileSync(join(root, '../src/client/DigitalHumanIndustryHotboard.tsx'), 'utf8')

describe('industry hotboard platform logic', () => {
  it('starts from the guided company step and never renders another platform board', () => {
    expect(HOTBOARD_DISCLAIMER).toContain('小红书')
    expect(board).toContain("useState<'xhs' | 'dy' | 'dy_index'>('dy')")
    expect(board).toContain("useState<GuideStep>(1)")
    expect(board).toContain("label: '短视频爆款'")
    expect(board).toContain("label: '小红书图文'")
    expect(board).toContain("label: '热点话题'")
    expect(board).toContain('AI 行业选题榜')
    expect(board).toContain('industry-hotboard/topics')
    expect(board).toContain('platform=${encodeURIComponent(targetPlatform)}')
    expect(board).toContain('board.platform !== platform')
    expect(board).toContain('board?.platform === platform')
  })

  it('uses platform-specific sort copy and keeps play count separate from likes', () => {
    expect(HOTBOARD_DY_DISCLAIMER).toContain('抖音')
    expect(HOTBOARD_DY_DISCLAIMER).not.toContain('小红书')
    expect(HOTBOARD_EMPTY_INDEX).toContain('抖音指数')
    expect(board).toContain("playCount: v.playCount || ''")
    expect(board).toContain('播放 ${hit.playCount}')
    expect(board).not.toContain('likedCount: v.likedCount || v.playCount')
  })

  it('tells the user when Douyin Index only queries the first keyword', () => {
    expect(board).toContain('抖音指数一次只查一个主关键词')
    expect(board).toContain('kwTokens[0] || kw')
    expect(board).toContain("platform === 'dy_index' ? '查询热点中…'")
  })
})
