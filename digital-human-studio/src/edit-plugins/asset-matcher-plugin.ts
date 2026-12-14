import { existsSync } from 'node:fs'
import { listPublicAssetsByCategory, resolvePublicAssetFile } from '../public-assets.js'
import { listStudioMaterials, materialAbsolutePath } from '../studio-materials.js'
import type { EditAssetRef, ScopedAssetPool } from './storyboard-ir.js'

/**
 * 插件 3：素材库语义资产池插件
 * - 汇集公共素材库（贴纸 / 动态空镜 broll / 音效 sfx）
 * - 严格按当前公司 spaceId 读取公司素材库（绝不跨空间兜底抓默认空间主播照）
 * - 自动过滤掉 role === 'talking' 或无标签/无摘要的临时人像截图，确保产品卡只放真实产品/门店素材
 */
export function collectScopedAssetPool(spaceId: string): ScopedAssetPool {
  const sid = String(spaceId || '').trim()

  const collectPublic = (cat: 'stickers' | 'broll' | 'sfx', kind: EditAssetRef['kind']): EditAssetRef[] => {
    try {
      return listPublicAssetsByCategory(cat)
        .map((item): EditAssetRef | null => {
          const p = resolvePublicAssetFile(cat, item.id)
          if (!p || !existsSync(p)) return null
          return {
            id: item.id,
            name: item.name,
            path: p,
            kind,
            tags: Array.isArray(item.tags) ? item.tags : [],
            custom: item.source === 'custom',
          }
        })
        .filter((x): x is EditAssetRef => x !== null)
    } catch {
      return []
    }
  }

  const companyImages: EditAssetRef[] = []
  const companyLogos: EditAssetRef[] = []

  // 严格只读当前公司空间（不回退到 default 空间，避免误把其他空间的主播照当产品图）
  if (sid) {
    try {
      for (const m of listStudioMaterials(sid)) {
        if (m.kind !== 'image') continue
        const p = materialAbsolutePath(sid, m)
        if (!p || !existsSync(p)) continue
        const slot = String(m.slot || '').toLowerCase()
        const role = String(m.role || '').toLowerCase()
        if (role === 'talking') continue

        const summary = String(m.summary || '').trim()
        const tags: string[] = Array.isArray((m as any).tags)
          ? (m as any).tags
          : (Array.isArray((m as any).keywords) ? (m as any).keywords : [])

        const isLogo = slot === 'logo' || role === 'logo'
        if (isLogo) {
          companyLogos.push({
            id: m.id,
            name: m.name,
            path: p,
            kind: 'company_logo',
            slot,
            role,
            summary,
            tags,
          })
          continue
        }

        // 过滤掉未分析且文件名像微信随手发的人像竖图（宽<高且无摘要/标签），避免重复放主播照片
        const looksUnlabeledWechatPortrait =
          /^微信图片_/.test(String(m.name || ''))
          && !summary
          && tags.length === 0
          && Number(m.height || 0) > Number(m.width || 0)
        if (looksUnlabeledWechatPortrait) continue

        companyImages.push({
          id: m.id,
          name: m.name,
          path: p,
          kind: 'company_image',
          slot,
          role,
          summary,
          tags,
        })
      }
    } catch {
      // ignore disk errors
    }
  }

  return {
    spaceId: sid,
    stickers: collectPublic('stickers', 'sticker'),
    broll: collectPublic('broll', 'broll'),
    sfx: collectPublic('sfx', 'sfx'),
    company_images: companyImages,
    company_logos: companyLogos,
  }
}
