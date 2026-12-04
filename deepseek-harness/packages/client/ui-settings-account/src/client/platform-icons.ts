/**
 * 平台图标：来源为各平台官方 App 图标 / 官方品牌素材，已统一裁成圆角方形。
 * 新增平台时在 assets/platforms/ 放一张同名 png，并在这里挂上 key（同 PLATFORM_LABEL）。
 */
import baijiahao from './assets/platforms/baijiahao.png'
import bilibili from './assets/platforms/bilibili.png'
import csdn from './assets/platforms/csdn.png'
import douban from './assets/platforms/douban.png'
import douyin from './assets/platforms/douyin.png'
import facebook from './assets/platforms/facebook.png'
import instagram from './assets/platforms/instagram.png'
import jianshu from './assets/platforms/jianshu.png'
import kuaishou from './assets/platforms/kuaishou.png'
import omqq from './assets/platforms/omqq.png'
import sohu from './assets/platforms/sohu.png'
import tencent from './assets/platforms/tencent.png'
import tieba from './assets/platforms/tieba.png'
import tiktok from './assets/platforms/tiktok.png'
import toutiaoMp from './assets/platforms/toutiao_mp.png'
import wangyiMp from './assets/platforms/wangyi_mp.png'
import wechatOfficial from './assets/platforms/wechat_official.png'
import weibo from './assets/platforms/weibo.png'
import x from './assets/platforms/x.png'
import xiaohongshu from './assets/platforms/xiaohongshu.png'
import zhihu from './assets/platforms/zhihu.png'

export const PLATFORM_ICON: Record<string, string> = {
  xiaohongshu,
  tencent,
  douyin,
  kuaishou,
  bilibili,
  baijiahao,
  sohu,
  toutiao_mp: toutiaoMp,
  wechat_official: wechatOfficial,
  csdn,
  jianshu,
  zhihu,
  x,
  weibo,
  douban,
  tieba,
  omqq,
  wangyi_mp: wangyiMp,
  tiktok,
  instagram,
  facebook,
}

/** 没有图标素材的平台返回空串，调用方退回首字方块。 */
export function platformIcon(key: string): string {
  return PLATFORM_ICON[key] || ''
}
