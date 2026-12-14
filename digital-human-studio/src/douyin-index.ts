import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { IS_WIN } from './platform.js'
import { isSpaceId, spaceAssetRoot, type ClientBrief } from './spaces.js'
import { resolveIndustryHotboardQuery } from './industry-hotboard.js'

const PLUGIN_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const RUNNER_SCRIPT = join(PLUGIN_ROOT, 'tools', 'douyin_index_runner.py')

export type DouyinIndexTrendPoint = {
  date: string
  value: number
}

export type DouyinIndexRelatedKeyword = {
  word: string
  score?: string | number
  trend?: string
}

export type DouyinIndexHotVideo = {
  rank: number
  title: string
  author?: string
  url?: string
  awemeId?: string
  likedCount?: string
  commentCount?: string
  playCount?: string
  score?: string | number
}

export type DouyinIndexSnapshot = {
  version: 1
  spaceId: string
  keyword: string
  sourceUrl: string
  collectedAt: number
  summary: {
    compositeIndex?: string | number
    searchIndex?: string | number
    contentIndex?: string | number
    weekTrend?: string
    monthTrend?: string
  }
  trendPoints: DouyinIndexTrendPoint[]
  relatedKeywords: DouyinIndexRelatedKeyword[]
  hotVideos: DouyinIndexHotVideo[]
  snippets: string[]
  capturedApis?: string[]
}

export function standaloneDouyinIndexStatePath(): string {
  return join(homedir(), '.dsh', 'digital-human-studio', 'douyin-index-state.json')
}

export function resolveDouyinIndexPython(): string {
  const candidates = IS_WIN
    ? [
        join(homedir(), '.dsh', 'publish-studio', 'runtime', 'venv', 'Scripts', 'python.exe'),
        join(PLUGIN_ROOT, 'vendor', 'media-crawler', '.venv', 'Scripts', 'python.exe'),
        join(PLUGIN_ROOT, 'vendor', 'venv', 'Scripts', 'python.exe'),
      ]
    : [
        join(homedir(), '.dsh', 'publish-studio', 'runtime', 'venv', 'bin', 'python'),
        join(PLUGIN_ROOT, 'vendor', 'media-crawler', '.venv', 'bin', 'python'),
        join(PLUGIN_ROOT, 'vendor', 'venv', 'bin', 'python'),
      ]
  return candidates.find((p) => existsSync(p)) || ''
}

export function checkDouyinIndexAuth(): { ready: boolean; statePath: string; pythonReady: boolean; label: string } {
  const py = resolveDouyinIndexPython()
  const statePath = standaloneDouyinIndexStatePath()
  let ready = false
  if (existsSync(statePath)) {
    try {
      const st = statSync(statePath)
      ready = st.isFile() && st.size > 32
    } catch {
      ready = false
    }
  }
  return {
    ready,
    statePath,
    pythonReady: Boolean(py),
    label: ready ? '抖音创作者独立登录（已就绪）' : '抖音创作者独立登录（尚未扫码）',
  }
}

export function douyinIndexCachePath(spaceId: string): string {
  if (!isSpaceId(spaceId)) throw new Error('非法空间')
  return join(spaceAssetRoot(spaceId), 'douyin-index.json')
}

export function loadDouyinIndex(spaceId: string): DouyinIndexSnapshot | null {
  try {
    const file = douyinIndexCachePath(spaceId)
    if (!existsSync(file)) return null
    const raw = JSON.parse(readFileSync(file, 'utf8'))
    if (!raw || raw.version !== 1) return null
    return raw as DouyinIndexSnapshot
  } catch {
    return null
  }
}

export function saveDouyinIndex(spaceId: string, snapshot: DouyinIndexSnapshot): void {
  const file = douyinIndexCachePath(spaceId)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, JSON.stringify(snapshot, null, 2), 'utf8')
}

export async function runDouyinIndex(input: {
  spaceId: string
  spaceName?: string
  brief?: Partial<ClientBrief> | null
  keyword?: string
  storageFile?: string
  headless?: boolean
  qrOutFile?: string
}): Promise<{
  success: boolean
  code?: string
  error?: string
  snapshot?: DouyinIndexSnapshot | null
  keyword: string
}> {
  const spaceId = String(input.spaceId || '').trim()
  if (!isSpaceId(spaceId)) throw new Error('非法空间')

  const preview = resolveIndustryHotboardQuery({
    spaceName: input.spaceName,
    brief: input.brief,
    override: input.keyword,
  })
  // 抖音指数一次查一个主关键词最准确；多词输入只取第一个，避免接口把整串当关键词。
  const requested = String(input.keyword || '').split(/[\s,，、]+/).map((item) => item.trim()).filter(Boolean)[0] || ''
  const keyword = requested || preview.parts[0] || preview.query || '装修'

  const python = resolveDouyinIndexPython()
  if (!python) {
    return {
      success: false,
      code: 'no_python',
      keyword,
      snapshot: loadDouyinIndex(spaceId),
      error: '未找到内置 Playwright Python 运行时，请先在「平台账号」完成发布环境初始化。',
    }
  }
  if (!existsSync(RUNNER_SCRIPT)) {
    return {
      success: false,
      code: 'missing_runner',
      keyword,
      snapshot: loadDouyinIndex(spaceId),
      error: '缺少 douyin_index_runner.py 脚本。',
    }
  }

  const standaloneState = standaloneDouyinIndexStatePath()
  const storageFile = String(input.storageFile || '').trim() || (existsSync(standaloneState) ? standaloneState : '')
  const qrOutFile = String(input.qrOutFile || '').trim()
  const headed = input.headless === false && !qrOutFile

  const cliArgs = [
    RUNNER_SCRIPT,
    '--keyword',
    keyword,
    '--timeout-sec',
    '45',
    '--login-wait-sec',
    '300',
  ]
  if (storageFile) cliArgs.push('--storage-file', storageFile)
  if (!input.storageFile) cliArgs.push('--save-state', standaloneState)
  if (qrOutFile) cliArgs.push('--qr-out-file', qrOutFile)
  if (headed) cliArgs.push('--headed')

  const env: NodeJS.ProcessEnv = { ...process.env }
  delete env.NODE_OPTIONS
  delete env.NODE_EXTRA_CA_CERTS
  const bp = join(homedir(), '.dsh', 'publish-studio', 'runtime', 'ms-playwright')
  if (!env.PLAYWRIGHT_BROWSERS_PATH && existsSync(bp)) {
    env.PLAYWRIGHT_BROWSERS_PATH = bp
  }

  const timeoutMs = (headed || qrOutFile) ? 360_000 : 90_000
  const output = await new Promise<{ stdout: string; stderr: string; exitCode: number }>((resolve) => {
    const child = spawn(python, cliArgs, { env, stdio: ['ignore', 'pipe', 'pipe'] })
    let stdout = ''
    let stderr = ''
    const timer = setTimeout(() => {
      try { child.kill('SIGTERM') } catch { /* ignore */ }
    }, timeoutMs)
    child.stdout.on('data', (c) => { stdout += c.toString() })
    child.stderr.on('data', (c) => { stderr += c.toString() })
    child.on('error', (err) => {
      clearTimeout(timer)
      resolve({ stdout, stderr: err.message, exitCode: 1 })
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      resolve({ stdout, stderr, exitCode: code ?? 1 })
    })
  })

  const lines = output.stdout.trim().split('\n').filter(Boolean)
  let parsed: any = null
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    try {
      parsed = JSON.parse(lines[i])
      break
    } catch { /* try previous line */ }
  }

  if (!parsed || parsed.success !== true) {
    return {
      success: false,
      code: String(parsed?.code || 'fetch_failed'),
      keyword,
      snapshot: loadDouyinIndex(spaceId),
      error: String(parsed?.error || output.stderr.trim().slice(-300) || '获取抖音指数失败'),
    }
  }

  const snapshot: DouyinIndexSnapshot = {
    version: 1,
    spaceId,
    keyword: String(parsed.keyword || keyword),
    sourceUrl: String(parsed.sourceUrl || ''),
    collectedAt: Number(parsed.collectedAt) || Date.now(),
    summary: parsed.summary && typeof parsed.summary === 'object' ? parsed.summary : {},
    trendPoints: Array.isArray(parsed.trendPoints) ? parsed.trendPoints : [],
    relatedKeywords: Array.isArray(parsed.relatedKeywords) ? parsed.relatedKeywords : [],
    hotVideos: Array.isArray(parsed.hotVideos) ? parsed.hotVideos : [],
    snippets: Array.isArray(parsed.snippets) ? parsed.snippets : [],
    capturedApis: Array.isArray(parsed.capturedApis) ? parsed.capturedApis : [],
  }
  saveDouyinIndex(spaceId, snapshot)
  return { success: true, keyword: snapshot.keyword, snapshot }
}

function queryParamsOf(reqUrl: unknown): URLSearchParams {
  const raw = String(reqUrl || '')
  const idx = raw.indexOf('?')
  return new URLSearchParams(idx >= 0 ? raw.slice(idx + 1) : '')
}

export function registerDouyinIndexRoutes(deps: {
  register: (path: string, handler: (req: any, res: any) => void | Promise<void>) => (() => void) | undefined
  sendJson: (res: any, status: number, body: unknown) => void
  readJson: (req: any) => Promise<any>
  sameOrigin: (req: any) => boolean
  isSpaceId: (id: string) => boolean
  getActiveSpaceId: () => string
  findSpace: (id: string) => { id: string; name: string; brief?: Partial<ClientBrief> } | undefined
  resolvePublishDouyinStorage: (accountRef: string) => string | undefined
}) {
  const { register, sendJson, readJson, sameOrigin, isSpaceId, getActiveSpaceId, findSpace, resolvePublishDouyinStorage } = deps
  return [
    register('/digital-human-studio/douyin-index', async (req, res) => {
      const method = String(req.method || 'GET').toUpperCase()
      const q = queryParamsOf(req.url)
      const qSpace = String(q.get('space') || '').trim()
      const spaceId = isSpaceId(qSpace) ? qSpace : getActiveSpaceId()

      if (method === 'GET') {
        const sp = findSpace(spaceId)
        const preview = resolveIndustryHotboardQuery({ spaceName: sp?.name, brief: sp?.brief })
        sendJson(res, 200, {
          success: true,
          spaceId,
          preview,
          snapshot: loadDouyinIndex(spaceId),
          auth: checkDouyinIndexAuth(),
        })
        return
      }

      if (method !== 'POST') {
        sendJson(res, 405, { success: false, error: 'method not allowed' })
        return
      }
      if (!sameOrigin(req)) {
        sendJson(res, 403, { success: false, error: 'origin not allowed' })
        return
      }

      try {
        const body: any = await readJson(req)
        const rawSpace = String(body?.space || '').trim()
        const target = isSpaceId(rawSpace) ? rawSpace : spaceId
        const sp = findSpace(target)
        const accountRef = String(body?.accountRef || '').trim()
        let storageFile: string | undefined
        if (accountRef && accountRef !== 'standalone') {
          storageFile = resolvePublishDouyinStorage(accountRef)
        }
        const result = await runDouyinIndex({
          spaceId: target,
          spaceName: sp?.name,
          brief: sp?.brief,
          keyword: String(body?.keyword || body?.keywords || '').trim(),
          storageFile,
          headless: body?.headless === false ? false : true,
        })
        sendJson(res, result.success ? 200 : 400, {
          ...result,
          auth: checkDouyinIndexAuth(),
        })
      } catch (err: any) {
        sendJson(res, 400, { success: false, error: err?.message || '抖音指数查询失败' })
      }
    }),
  ]
}
