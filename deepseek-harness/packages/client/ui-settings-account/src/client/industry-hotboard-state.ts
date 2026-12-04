/** Pure copy/helpers for the industry hotboard desk. */

export const HOTBOARD_TITLE = '行业选题榜'
export const HOTBOARD_SUBTITLE = '先选公司，AI 拆出今天能拍的选题，再用抖音/小红书行业高互动样本做热度佐证。'
export const HOTBOARD_DISCLAIMER = '选题由公司档案拆解，榜单按选题聚合抖音/小红书行业样本；热度是样本互动量总和，不是官方热榜。'
export const HOTBOARD_DY_DISCLAIMER = '抖音行业样本按赞评藏转综合互动计热度；选题榜按选题聚合，不是单条视频排名。'
export const HOTBOARD_EMPTY = '还没有行业样本。回到第二步勾选选题方向，再点「生成行业选题榜」。'
export const HOTBOARD_EMPTY_INDEX = '还没有热点话题。回到第二步勾选选题方向，再点「查热点话题」获取抖音指数关联热词和热门视频。'
export const HOTBOARD_FALLBACK_HINT = '公司档案信息不足，先用本地选题模板。回档案补充主营业务和目标人群，AI 方向会更准。'
export const HOTBOARD_REFRESH = '刷新选题榜'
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
  return '还没有行业选题榜。'
}
