import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import {
  ALL_COLLAGE_LAYOUTS,
  EDIT_TEMPLATE_CATEGORY_LABELS,
  EDIT_TEMPLATE_ENGINE_THEMES,
  EDIT_TEMPLATE_KIND_LABELS,
  EDIT_TEMPLATE_SCHEMA_VERSION,
  sanitizeTemplateId,
  toEditTemplateSummary,
  validateAndNormalizeEditTemplateSpec,
  type EditTemplateFacetBucket,
  type EditTemplatePageResult,
  type EditTemplateProvider,
  type EditTemplateQuery,
  type EditTemplateSpec,
  type EditTemplateSummary,
} from './edit-template-protocol.js'
import { BUILTIN_EDIT_TEMPLATE_SEEDS } from './edit-template-seeds.js'
import { registerRemoteTemplatesSyncHook } from '../remote-config.js'

interface IndexFilePayload {
  schemaVersion: string
  updatedAt: number
  count: number
  items: EditTemplateSummary[]
}

const DEFAULT_ROOT_DIR = join(homedir(), '.dsh', 'digital-human-assets', 'edit-templates')
const LRU_SPEC_CACHE_LIMIT = 500

/**
 * 本地文件 + 内存索引 + LRU 按需加载 Provider
 *
 * 目录布局：
 *   ~/.dsh/digital-human-assets/edit-templates/
 *     ├── index.json           # 轻量摘要索引（启动仅读此文件，不加载全量协议）
 *     └── specs/
 *         ├── collage_vlog.json
 *         ├── chijin_red.json
 *         └── <custom_id>.json # 完整 EditTemplateSpec（按需读取并进入 LRU 缓存）
 */
export class LocalFileEditTemplateProvider implements EditTemplateProvider {
  public readonly providerName = 'local_fs_indexed'
  public readonly rootDir: string
  private readonly specsDir: string
  private readonly indexPath: string

  private initialized = false
  private summaryIndex = new Map<string, EditTemplateSummary>()
  private specCache = new Map<string, EditTemplateSpec>()
  private remoteDisabledIds = new Set<string>()

  constructor(rootDir = DEFAULT_ROOT_DIR) {
    this.rootDir = rootDir
    this.specsDir = join(rootDir, 'specs')
    this.indexPath = join(rootDir, 'index.json')
  }

  private ensureInitialized(): void {
    if (this.initialized) return
    mkdirSync(this.specsDir, { recursive: true })
    this.initialized = true

    // 1. 优先从 index.json 快速恢复轻量索引
    let loadedFromIndex = false
    if (existsSync(this.indexPath)) {
      try {
        const raw = JSON.parse(readFileSync(this.indexPath, 'utf8')) as IndexFilePayload
        if (Array.isArray(raw?.items) && raw.items.length > 0) {
          for (const item of raw.items) {
            if (item?.id) this.summaryIndex.set(item.id, item)
          }
          loadedFromIndex = true
        }
      } catch {
        // 索引损坏时走下方 specs/ 全量重建
      }
    }

    // 2. 若无索引则从 specs/*.json 重建
    if (!loadedFromIndex) {
      this.rebuildIndexFromDisk()
    }

    // 3. 首次启动非破坏性补齐 12 套内置种子模板（不覆盖用户已改过的版本）
    let seeded = false
    for (const seed of BUILTIN_EDIT_TEMPLATE_SEEDS) {
      const file = this.specFilePath(seed.id)
      if (!existsSync(file)) {
        this.writeSpecFile(seed)
        this.summaryIndex.set(seed.id, toEditTemplateSummary(seed))
        seeded = true
      } else if (!this.summaryIndex.has(seed.id)) {
        const diskSpec = this.readSpecFromDisk(seed.id)
        if (diskSpec) {
          this.summaryIndex.set(diskSpec.id, toEditTemplateSummary(diskSpec))
          seeded = true
        }
      }
    }

    if (seeded || !loadedFromIndex) {
      this.flushIndex()
    }
  }

  private specFilePath(id: string): string {
    return join(this.specsDir, `${sanitizeTemplateId(id)}.json`)
  }

  private putCache(spec: EditTemplateSpec): void {
    if (this.specCache.has(spec.id)) {
      this.specCache.delete(spec.id)
    } else if (this.specCache.size >= LRU_SPEC_CACHE_LIMIT) {
      const oldestKey = this.specCache.keys().next().value
      if (oldestKey) this.specCache.delete(oldestKey)
    }
    this.specCache.set(spec.id, spec)
  }

  private atomicWriteJson(targetPath: string, payload: unknown): void {
    const tmpPath = `${targetPath}.tmp.${process.pid}.${Date.now()}`
    writeFileSync(tmpPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')
    renameSync(tmpPath, targetPath)
  }

  private writeSpecFile(spec: EditTemplateSpec): void {
    mkdirSync(this.specsDir, { recursive: true })
    this.atomicWriteJson(this.specFilePath(spec.id), spec)
    this.putCache(spec)
  }

  private readSpecFromDisk(id: string): EditTemplateSpec | null {
    const file = this.specFilePath(id)
    if (!existsSync(file)) return null
    try {
      const parsed = JSON.parse(readFileSync(file, 'utf8'))
      const normalized = validateAndNormalizeEditTemplateSpec(parsed, parsed)
      this.putCache(normalized)
      return normalized
    } catch {
      return null
    }
  }

  private rebuildIndexFromDisk(): void {
    this.summaryIndex.clear()
    if (!existsSync(this.specsDir)) return
    const files = readdirSync(this.specsDir).filter(f => f.endsWith('.json'))
    for (const f of files) {
      try {
        const parsed = JSON.parse(readFileSync(join(this.specsDir, f), 'utf8'))
        if (parsed?.id) {
          const normalized = validateAndNormalizeEditTemplateSpec(parsed, parsed)
          this.summaryIndex.set(normalized.id, toEditTemplateSummary(normalized))
        }
      } catch {
        // 忽略损坏单文件
      }
    }
  }

  private flushIndex(): void {
    const items = Array.from(this.summaryIndex.values())
    const payload: IndexFilePayload = {
      schemaVersion: EDIT_TEMPLATE_SCHEMA_VERSION,
      updatedAt: Date.now(),
      count: items.length,
      items,
    }
    try {
      mkdirSync(this.rootDir, { recursive: true })
      this.atomicWriteJson(this.indexPath, payload)
    } catch {
      // ignore
    }
  }

  public applyRemoteTemplates(templates: any[], disabledIds: string[] = []): void {
    this.ensureInitialized()
    this.remoteDisabledIds = new Set(disabledIds.map(x => String(x || '').trim()).filter(Boolean))
    let changed = false
    for (const raw of templates) {
      if (!raw || typeof raw !== 'object') continue
      const rawId = sanitizeTemplateId(String(raw.id || raw.slug || ''))
      if (!rawId) continue
      const existing = this.getSpec(rawId) || undefined
      const normalized = validateAndNormalizeEditTemplateSpec(
        { ...raw, id: rawId, slug: rawId, source: raw.source || existing?.source || 'builtin' },
        existing,
      )
      const nextVer = Number(normalized.version || 1)
      const prevVer = Number(existing?.version || 0)
      if (!existing || nextVer >= prevVer) {
        this.writeSpecFile(normalized)
        this.summaryIndex.set(normalized.id, toEditTemplateSummary(normalized))
        this.specCache.set(normalized.id, normalized)
        changed = true
      }
    }
    if (changed) {
      this.flushIndex()
    }
  }

  public listSummaries(query: EditTemplateQuery = {}): EditTemplatePageResult {
    this.ensureInitialized()
    const all = Array.from(this.summaryIndex.values())

    // 过滤被远端后台下架的模板，并按 spaceId 过滤可见性
    const spaceScoped = all.filter(item => {
      if (this.remoteDisabledIds.has(item.id)) return false
      if (query.visibility && query.visibility !== 'all' && item.visibility !== query.visibility) return false
      if (item.visibility === 'space' && query.spaceId && item.spaceId && item.spaceId !== query.spaceId) {
        return false
      }
      return true
    })

    // 计算全局分面（方便前端筛选器展示准确数字）
    const kindCounts = new Map<string, number>()
    const tierCounts = new Map<string, number>()
    const catCounts = new Map<string, number>()
    const themeCounts = new Map<string, number>()
    const sourceCounts = new Map<string, number>()
    const tagCounts = new Map<string, number>()

    for (const it of spaceScoped) {
      const itemKind = it.kind || 'koubo'
      kindCounts.set(itemKind, (kindCounts.get(itemKind) || 0) + 1)
      tierCounts.set(it.tier, (tierCounts.get(it.tier) || 0) + 1)
      catCounts.set(it.category, (catCounts.get(it.category) || 0) + 1)
      themeCounts.set(it.engineTheme, (themeCounts.get(it.engineTheme) || 0) + 1)
      sourceCounts.set(it.source, (sourceCounts.get(it.source) || 0) + 1)
      for (const tg of it.tags) {
        tagCounts.set(tg, (tagCounts.get(tg) || 0) + 1)
      }
    }

    const q = String(query.q || '').trim().toLowerCase()
    const tagFilter = String(query.tag || '').trim().toLowerCase()
    const industryFilter = String(query.industry || '').trim().toLowerCase()

    const filtered = spaceScoped.filter(it => {
      const itemKind = it.kind || 'koubo'
      if (query.kind && query.kind !== 'all' && itemKind !== query.kind) return false
      if (query.tier && query.tier !== 'all' && it.tier !== query.tier) return false
      if (query.category && query.category !== 'all' && it.category !== query.category) return false
      if (query.engineTheme && query.engineTheme !== 'all' && it.engineTheme !== query.engineTheme) return false
      if (query.source && query.source !== 'all' && it.source !== query.source) return false
      if (tagFilter && !it.tags.some(t => t.toLowerCase() === tagFilter)) return false
      if (industryFilter && !it.industries.some(ind => ind.toLowerCase().includes(industryFilter))) return false
      if (q) {
        const hay = [
          it.id,
          it.name,
          it.subtitle,
          it.description,
          it.posterBig,
          it.posterSub,
          it.categoryLabel,
          ...it.tags,
          ...it.industries,
        ]
          .join(' ')
          .toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })

    const sort = query.sort || 'featured'
    filtered.sort((a, b) => {
      if (sort === 'newest') return b.updatedAt - a.updatedAt
      if (sort === 'popular') return (b.useCount - a.useCount) || (b.sortWeight - a.sortWeight)
      if (sort === 'name') return a.name.localeCompare(b.name, 'zh-CN')
      // default: featured
      return (b.sortWeight - a.sortWeight) || (b.useCount - a.useCount) || (b.updatedAt - a.updatedAt)
    })

    const pageSize = Math.max(1, Math.min(100, Number(query.pageSize || 24)))
    const page = Math.max(1, Number(query.page || 1))
    const offset = (page - 1) * pageSize
    const items = filtered.slice(offset, offset + pageSize)

    const toBuckets = (map: Map<string, number>, labeler?: (k: string) => string): EditTemplateFacetBucket[] =>
      Array.from(map.entries())
        .map(([value, count]) => ({ value, label: labeler ? labeler(value) : value, count }))
        .sort((a, b) => b.count - a.count)

    const sourceLabels: Record<string, string> = {
      builtin: '官方内置',
      custom: '自定义',
      ai_cloned: 'AI 拆解',
      cloud: '云端市场',
      imported: 'JSON 导入',
    }

    return {
      items,
      total: filtered.length,
      page,
      pageSize,
      hasMore: offset + items.length < filtered.length,
      provider: this.providerName,
      schemaVersion: EDIT_TEMPLATE_SCHEMA_VERSION,
      facets: {
        kinds: toBuckets(kindCounts, k => (EDIT_TEMPLATE_KIND_LABELS as Record<string, string>)[k] || k),
        tiers: toBuckets(tierCounts),
        categories: toBuckets(catCounts, k => (EDIT_TEMPLATE_CATEGORY_LABELS as Record<string, string>)[k] || k),
        themes: toBuckets(themeCounts, k => EDIT_TEMPLATE_ENGINE_THEMES.find(t => t.id === k)?.label || k),
        sources: toBuckets(sourceCounts, k => sourceLabels[k] || k),
        topTags: toBuckets(tagCounts).slice(0, 20),
      },
    }
  }

  public getSpec(id: string): EditTemplateSpec | null {
    this.ensureInitialized()
    const key = sanitizeTemplateId(id)
    const cached = this.specCache.get(key)
    if (cached) {
      // refresh LRU order
      this.specCache.delete(key)
      this.specCache.set(key, cached)
      return cached
    }
    return this.readSpecFromDisk(key)
  }

  public saveSpec(
    input: Partial<EditTemplateSpec>,
    opts?: { allowOverwriteBuiltin?: boolean },
  ): EditTemplateSpec {
    this.ensureInitialized()
    let targetInput: Partial<EditTemplateSpec> = input
    let existing = input.id ? this.getSpec(input.id) : null
    if (existing?.source === 'builtin' && opts?.allowOverwriteBuiltin === false) {
      const forkedId = sanitizeTemplateId(`${existing.id}_imported_${Date.now().toString(36).slice(-4)}`)
      targetInput = {
        ...input,
        id: forkedId,
        slug: forkedId,
        parentId: input.parentId || existing.id,
        source: input.source === 'builtin' ? 'imported' : (input.source || 'imported'),
        version: 1,
      }
      existing = null
    }
    const normalized = validateAndNormalizeEditTemplateSpec(targetInput, existing)
    this.writeSpecFile(normalized)
    this.summaryIndex.set(normalized.id, toEditTemplateSummary(normalized))
    this.flushIndex()
    return normalized
  }

  public deleteSpec(
    id: string,
    opts?: { allowDeleteBuiltin?: boolean },
  ): { deleted: boolean; reason?: string } {
    this.ensureInitialized()
    const key = sanitizeTemplateId(id)
    const existing = this.getSpec(key)
    if (!existing) return { deleted: false, reason: '模板不存在' }
    if (existing.source === 'builtin' && !opts?.allowDeleteBuiltin) {
      return { deleted: false, reason: '官方内置种子模板不可直接删除，可复制派生后自定义' }
    }
    const file = this.specFilePath(key)
    try {
      if (existsSync(file)) unlinkSync(file)
    } catch {
      return { deleted: false, reason: '删除模板文件失败' }
    }
    this.specCache.delete(key)
    this.summaryIndex.delete(key)
    this.flushIndex()
    return { deleted: true }
  }

  public duplicateSpec(
    sourceId: string,
    overrides?: { name?: string; spaceId?: string; id?: string },
  ): EditTemplateSpec | null {
    this.ensureInitialized()
    const src = this.getSpec(sourceId)
    if (!src) return null
    const newId = sanitizeTemplateId(overrides?.id || `${src.id}_copy_${Date.now().toString(36).slice(-4)}`)
    const nextName = (overrides?.name || `${src.name} · 副本`).trim().slice(0, 48)
    const duplicated = validateAndNormalizeEditTemplateSpec({
      ...src,
      id: newId,
      slug: newId,
      displayNo: 'NEW',
      name: nextName,
      source: 'custom',
      visibility: overrides?.spaceId ? 'space' : 'public',
      spaceId: overrides?.spaceId || src.spaceId,
      parentId: src.id,
      version: 1,
      author: '我的团队',
      createdAt: Date.now(),
      stats: {
        useCount: 0,
        likeCount: 0,
        featured: false,
        sortWeight: 55,
      },
    })
    this.writeSpecFile(duplicated)
    this.summaryIndex.set(duplicated.id, toEditTemplateSummary(duplicated))
    this.flushIndex()
    return duplicated
  }

  public recordUse(id: string): void {
    this.ensureInitialized()
    const spec = this.getSpec(id)
    if (!spec) return
    spec.stats.useCount = (spec.stats.useCount || 0) + 1
    this.writeSpecFile(spec)
    this.summaryIndex.set(spec.id, toEditTemplateSummary(spec))
    this.flushIndex()
  }

  public resetBuiltinSeeds(): { restored: number; total: number } {
    this.ensureInitialized()
    let restored = 0
    for (const seed of BUILTIN_EDIT_TEMPLATE_SEEDS) {
      this.writeSpecFile(seed)
      this.summaryIndex.set(seed.id, toEditTemplateSummary(seed))
      restored += 1
    }
    this.flushIndex()
    return { restored, total: this.summaryIndex.size }
  }
}

let activeProvider: EditTemplateProvider = new LocalFileEditTemplateProvider()

export function getEditTemplateProvider(): EditTemplateProvider {
  return activeProvider
}

/**
 * 预留扩展点：后期接入云端模板中心（CloudEditTemplateProvider）时直接替换即可，业务路由与前端零改动
 */
export function setEditTemplateProvider(provider: EditTemplateProvider): void {
  activeProvider = provider
}

export function listEditTemplates(query?: EditTemplateQuery): EditTemplatePageResult {
  return activeProvider.listSummaries(query)
}

export function getEditTemplateSpec(id: string): EditTemplateSpec | null {
  return activeProvider.getSpec(id)
}

export function resolveEditTemplateOrDefault(id?: string): EditTemplateSpec {
  const key = String(id || '').trim()
  if (key) {
    const direct = activeProvider.getSpec(key)
    if (direct) return direct
    // 兼容旧版直接传引擎主题名（trendy_red / trendy_gold / trendy_cyan / serif_behind / trendy_bilingual_red）的调用
    const legacyMap: Record<string, string> = {
      trendy_bilingual_red: 'trendy_bilingual_red',
      trendykoubo: 'trendy_bilingual_red',
      trendy_red: 'chijin_red',
      trendy_gold: 'mojin_gold',
      trendy_cyan: 'jiaopian_cyan',
      serif_behind: 'koubo_serif_behind',
    }
    if (legacyMap[key]) {
      const mapped = activeProvider.getSpec(legacyMap[key])
      if (mapped) return mapped
    }
  }
  return activeProvider.getSpec('collage_vlog') || BUILTIN_EDIT_TEMPLATE_SEEDS[0]
}

export function saveEditTemplateSpec(
  input: Partial<EditTemplateSpec>,
  opts?: { allowOverwriteBuiltin?: boolean },
): EditTemplateSpec {
  return activeProvider.saveSpec(input, opts)
}

export function deleteEditTemplateSpec(
  id: string,
  opts?: { allowDeleteBuiltin?: boolean },
): { deleted: boolean; reason?: string } {
  return activeProvider.deleteSpec(id, opts)
}

export function duplicateEditTemplateSpec(
  sourceId: string,
  overrides?: { name?: string; spaceId?: string; id?: string },
): EditTemplateSpec | null {
  return activeProvider.duplicateSpec(sourceId, overrides)
}

export function recordEditTemplateUse(id: string): void {
  activeProvider.recordUse(id)
}

export function getEditTemplateProtocolSchema() {
  const provider = activeProvider
  return {
    schemaVersion: EDIT_TEMPLATE_SCHEMA_VERSION,
    provider: provider.providerName,
    storageDir: provider instanceof LocalFileEditTemplateProvider ? provider.rootDir : 'remote',
    kinds: Object.entries(EDIT_TEMPLATE_KIND_LABELS).map(([id, label]) => ({ id, label })),
    engineThemes: EDIT_TEMPLATE_ENGINE_THEMES,
    categories: Object.entries(EDIT_TEMPLATE_CATEGORY_LABELS).map(([id, label]) => ({ id, label })),
    tiers: ['精致', '简易'] as const,
    supportedLayouts: Object.entries(ALL_COLLAGE_LAYOUTS).map(([id, description]) => ({ id, description })),
  }
}

registerRemoteTemplatesSyncHook((templates, disabledIds) => {
  if (activeProvider instanceof LocalFileEditTemplateProvider) {
    activeProvider.applyRemoteTemplates(templates, disabledIds)
  }
})
