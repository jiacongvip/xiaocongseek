/** Pure copy/helpers for the industry hotboard desk. */

export const HOTBOARD_TITLE = '热榜'
export const HOTBOARD_SUBTITLE = '按行业关键词汇总近期高互动热门内容，一键改写成你的口播脚本。'
export const HOTBOARD_DISCLAIMER = '按行业关键词实时检索高互动热门内容，小红书默认按热度排序。'
export const HOTBOARD_EMPTY = '还没有热门内容。选一个行业标签或输入关键词，点「刷新热榜」立即获取。'
export const HOTBOARD_FALLBACK_HINT = '档案尚未填写主营业务，可先点选下方常见行业标签或输入关键词搜索。'
export const HOTBOARD_REFRESH = '刷新热榜'
export const HOTBOARD_REFRESHING = '刷新中…'

export function formatHotboardTime(at?: number): string {
  const n = Number(at || 0)
  if (!n) return ''
  const date = new Date(n)
  if (Number.isNaN(date.getTime())) return ''
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getMonth() + 1}/${date.getDate()} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export function hotboardRailEmpty(): string {
  return '还没有行业热榜。'
}
