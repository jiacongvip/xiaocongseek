import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { extname, join } from 'node:path'
import {
  indexPendingMaterials,
  listStudioMaterials,
  materialAbsolutePath,
  materialMime,
  updateStudioMaterialMeta,
  type StudioMaterial,
} from '../studio-materials.js'
import { extractJson, readQuickBuildModelRouting, readXiaocongApiConfig } from '../work-copy.js'

export interface VisionTagResult {
  role: string
  summary: string
  useFor: string
  environment?: string
  lighting?: string
  quality?: string
  hasPortrait?: boolean
  fromCache?: boolean
}

const VISION_CACHE_DIR = join(homedir(), '.dsh', 'edit-plugin-cache', 'vision')
const VISION_MODEL_RE = /(gpt-4o|gpt-4\.1|gemini|claude-3|claude-sonnet|claude-opus|qwen.*vl|doubao.*vision|glm-4v|internvl|minicpm-v)/i

function visionCachePath(filePath: string): string {
  const st = statSync(filePath)
  const key = createHash('sha1')
    .update(`${filePath}|${st.mtimeMs}|${st.size}|vision_tag_v1`)
    .digest('hex')
    .slice(0, 20)
  return join(VISION_CACHE_DIR, `${key}.json`)
}

function readCachedTag(filePath: string): VisionTagResult | null {
  try {
    const p = visionCachePath(filePath)
    if (!existsSync(p)) return null
    const parsed = JSON.parse(readFileSync(p, 'utf8'))
    if (parsed && typeof parsed.summary === 'string' && parsed.summary.trim()) {
      return { ...parsed, fromCache: true }
    }
  } catch {
    // ignore corrupted cache
  }
  return null
}

function writeCachedTag(filePath: string, result: VisionTagResult): void {
  try {
    mkdirSync(VISION_CACHE_DIR, { recursive: true })
    writeFileSync(visionCachePath(filePath), JSON.stringify({ ...result, cachedAt: Date.now() }, null, 2), 'utf8')
  } catch {
    // ignore disk error
  }
}

async function analyzeImageWithVisionModel(filePath: string, item: StudioMaterial): Promise<VisionTagResult | null> {
  const cached = readCachedTag(filePath)
  if (cached) return cached

  const xApi = readXiaocongApiConfig()
  if (!xApi) return null

  const st = statSync(filePath)
  // 跳过超大图片（> 8MB）避免 base64 撑爆请求体
  if (st.size > 8 * 1024 * 1024) return null

  const ext = extname(filePath).toLowerCase()
  if (!['.png', '.jpg', '.jpeg', '.webp'].includes(ext)) return null

  const configuredVision = String(readQuickBuildModelRouting().visionTagger || '').trim()
  const candidates = Array.from(new Set([
    ...(configuredVision ? [configuredVision] : []),
    ...xApi.models.filter(m => VISION_MODEL_RE.test(m)),
    ...xApi.models.filter(m => !VISION_MODEL_RE.test(m)).slice(0, 1),
  ]))
  if (candidates.length === 0) return null

  const b64 = readFileSync(filePath).toString('base64')
  const mime = materialMime(filePath)
  const dataUrl = `data:${mime};base64,${b64}`
  const endpoint = `${xApi.baseUrl.replace(/\/+$/, '').replace(/\/v1$/i, '')}/v1/chat/completions`

  for (const model of candidates.slice(0, 2)) {
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${xApi.token}`,
        },
        body: JSON.stringify({
          model,
          max_tokens: 450,
          temperature: 0.2,
          messages: [
            {
              role: 'user',
              content: [
                {
                  type: 'text',
                  text: `你是短视频素材库视觉标注员。请观察这张图片（文件名：${item.name}，当前槽位：${item.slot}），只输出一个合法 JSON 对象，不要 markdown 代码块：
{"role":"product_detail|store_front|store_in|process|talking|logo|other 之一（如果画面主体是单人正面/半身口播形象照或自拍，必须标 talking）","summary":"用20~40字简体中文具体描述画面拍了什么产品/场景/细节","useFor":"适合在什么口播内容时插画展示，15字内","environment":"室内/门店/白底/实景等","lighting":"光线质感，10字内","quality":"清晰度评价，10字内","hasPortrait":true或false}`,
                },
                {
                  type: 'image_url',
                  image_url: { url: dataUrl },
                },
              ],
            },
          ],
        }),
        signal: AbortSignal.timeout(18_000),
      })
      if (!res.ok) continue
      const data: any = await res.json()
      const rawContent = data?.choices?.[0]?.message?.content
      const text = Array.isArray(rawContent)
        ? rawContent.map((p: any) => (typeof p === 'string' ? p : String(p?.text || ''))).join('')
        : String(rawContent || '')
      const parsed = extractJson(text)
      if (!parsed || typeof parsed.summary !== 'string' || !parsed.summary.trim()) continue
      const result: VisionTagResult = {
        role: String(parsed.role || 'other').trim(),
        summary: String(parsed.summary).trim().slice(0, 120),
        useFor: String(parsed.useFor || '').trim().slice(0, 60),
        environment: String(parsed.environment || '').trim().slice(0, 40),
        lighting: String(parsed.lighting || '').trim().slice(0, 30),
        quality: String(parsed.quality || '').trim().slice(0, 30),
        hasPortrait: Boolean(parsed.hasPortrait),
      }
      writeCachedTag(filePath, result)
      return result
    } catch {
      continue
    }
  }
  return null
}

/**
 * 插件 5：素材视觉自动打标插件
 * 在进入 AI 导演选材前，自动扫描当前公司空间中 pending 的图片素材并补齐 role / summary / useFor，
 * 自动识别主播人像照（标为 talking）以防误插进产品卡片，结果按文件指纹缓存并回写 catalog.json。
 */
export async function ensureCompanyAssetsTagged(
  spaceId: string,
  opts?: { maxPerRun?: number },
): Promise<{ tagged: number; cached: number; skipped: number }> {
  const sid = String(spaceId || '').trim()
  if (!sid) return { tagged: 0, cached: 0, skipped: 0 }

  let tagged = 0
  let cached = 0
  let skipped = 0

  try {
    indexPendingMaterials(sid, 12)
    const items = listStudioMaterials(sid)
    const pendingImages = items
      .filter(m => m.kind === 'image' && (m.analysisStatus !== 'ready' || !m.summary))
      .slice(0, Math.max(1, Math.min(8, Number(opts?.maxPerRun || 4))))

    for (const item of pendingImages) {
      const abs = materialAbsolutePath(sid, item)
      if (!existsSync(abs)) {
        skipped += 1
        continue
      }
      const res = await analyzeImageWithVisionModel(abs, item)
      if (!res) {
        skipped += 1
        continue
      }
      if (res.fromCache) cached += 1
      else tagged += 1
      try {
        updateStudioMaterialMeta(sid, item.id, {
          role: res.role,
          summary: res.summary,
          useFor: res.useFor,
          environment: res.environment,
          lighting: res.lighting,
          quality: res.quality,
        })
      } catch {
        // ignore write conflict
      }
    }
  } catch {
    // non-fatal
  }

  return { tagged, cached, skipped }
}
