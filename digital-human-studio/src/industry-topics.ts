// industry-topics.ts —— 公司级选题库：把「拆出来的选题方向」落盘，页面和 AI 工具共用一份。
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { isSpaceId, spaceAssetRoot } from './spaces.js'

export type IndustryTopicDirection = {
  id: string
  title: string
  angle?: string
  query: string
  keywords?: string[]
  platforms?: Array<'dy' | 'xhs'>
}

export type IndustryTopicsSnapshot = {
  version: 1
  spaceId: string
  source: 'ai' | 'fallback' | 'chat'
  model?: string
  updatedAt: number
  directions: IndustryTopicDirection[]
}

export function industryTopicsPath(spaceId: string): string {
  if (!isSpaceId(spaceId)) throw new Error('非法空间')
  return join(spaceAssetRoot(spaceId), 'industry-topics.json')
}

function normalizeDirection(raw: any, index: number): IndustryTopicDirection | null {
  const title = String(raw?.title || '').trim()
  if (!title) return null
  const platforms = Array.isArray(raw?.platforms)
    ? raw.platforms.filter((item: unknown): item is 'dy' | 'xhs' => item === 'dy' || item === 'xhs')
    : []
  const keywords = Array.isArray(raw?.keywords)
    ? raw.keywords.map((item: unknown) => String(item || '').trim()).filter(Boolean).slice(0, 6)
    : []
  return {
    id: String(raw?.id || `topic-${index + 1}`),
    title: title.slice(0, 40),
    angle: String(raw?.angle || '').trim().slice(0, 200) || undefined,
    query: String(raw?.query || '').trim().slice(0, 80),
    keywords: keywords.length ? keywords : undefined,
    platforms: platforms.length ? platforms : undefined,
  }
}

/** 只认结构化字段，脏数据直接丢，避免页面上出现半截选题。 */
export function normalizeIndustryTopics(spaceId: string, plan: any): IndustryTopicsSnapshot | null {
  const list = Array.isArray(plan?.directions) ? plan.directions : []
  const directions = list
    .map((item: any, index: number) => normalizeDirection(item, index))
    .filter((item: IndustryTopicDirection | null): item is IndustryTopicDirection => !!item)
    .slice(0, 6)
  if (!directions.length) return null
  const source = plan?.source === 'fallback' ? 'fallback' : plan?.source === 'chat' ? 'chat' : 'ai'
  const model = String(plan?.model || '').trim()
  return {
    version: 1,
    spaceId,
    source,
    model: model || undefined,
    updatedAt: Number(plan?.updatedAt) || Date.now(),
    directions,
  }
}

export function loadIndustryTopics(spaceId: string): IndustryTopicsSnapshot | null {
  const path = industryTopicsPath(spaceId)
  if (!existsSync(path)) return null
  try {
    return normalizeIndustryTopics(spaceId, JSON.parse(readFileSync(path, 'utf8')))
  } catch {
    return null
  }
}

export function saveIndustryTopics(spaceId: string, plan: any): IndustryTopicsSnapshot | null {
  const snapshot = normalizeIndustryTopics(spaceId, plan)
  if (!snapshot) return null
  const path = industryTopicsPath(spaceId)
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, JSON.stringify(snapshot, null, 2), 'utf8')
  return snapshot
}
