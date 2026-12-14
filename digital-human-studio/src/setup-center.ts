/**
 * 一键检测中心：把「这东西能不能跑」拆成一张可读的表。
 *
 * 客户拿到桌面端后，先来这里看一眼：绿的可以不管，红的点一下装。
 * 所有检测都只读，不做任何写盘；安装必须由前端显式点「安装」触发。
 *
 * 设计取舍：
 * - 不跑 bash 体检脚本（doctor-product.sh 是给我们自己排障用的），
 *   这里在进程内直接查，避免依赖 shell / PATH / 终端环境。
 * - 每一项都带 sizeHint，让用户知道点下去要下多少（体积是这位用户最在意的）。
 * - optional=true 的项缺失不影响剪片，只影响对应功能；engine/crawler 这种缺了就直接不能用的标 false。
 */
import { execFileSync, spawn } from 'node:child_process'
import {
  findBundledPython,
  findMediaTool,
  findUsableSystemPython,
  resolveEngineVenvDir,
  resolveEngineVenvPython,
} from './platform.js'
import { accessSync, appendFileSync, constants as fsConstants, existsSync, readFileSync, readdirSync, statSync, statfsSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { diagnoseEngine } from './engine-provision.js'
import { diagnoseMcEnv } from './mediacrawler-provision.js'
import { publishStudioRuntime } from './publish-studio-bridge.js'

const PLUGIN_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const VENDOR = join(PLUGIN_ROOT, 'vendor')
const RUNTIME = join(VENDOR, 'runtime')
const XIAOCONGCUT = join(VENDOR, 'xiaocongcut')
const CRAWL = join(VENDOR, 'media-crawler')
const CACHE = join(homedir(), '.xiaocongcut', 'cache')

export type SetupKey =
  | 'runtime'
  | 'engine'
  | 'crawler'
  | 'ffmpeg'
  | 'fonts'
  | 'asr'
  | 'publish'
  | 'publish_accounts'
  | 'code_anim'
  | 'gateway'
  | 'node'
  | 'data'

export type SetupItem = {
  key: SetupKey
  label: string
  /** 这一项是否就绪 */
  ok: boolean
  /** 缺了它，整个产品还能不能用别的东西 */
  blocking: boolean
  detail: string
  sizeHint?: string
  /** 能自动装就给按钮名；不能自动装就给指引 */
  action?: string
  hint?: string
  /** 所属插件/业务域 */
  plugin?: string
  /** 缺失时会受影响的具体工具或功能 */
  affectsTools?: string[]
  /** 是否存在自动兜底/降级机制 */
  fallbackNote?: string
  /** 数据盘剩余空间（GB，仅 data 项提供） */
  freeDiskGb?: number
}

export type GatewayCheckInput = {
  baseUrl?: string
  hasToken?: boolean
  detail?: string
}

const binaryExecCache = new Map<string, { ok: boolean; version: string; error?: string }>()

function dirSize(path: string): number {
  let total = 0
  const stack = [path]
  while (stack.length) {
    const cur = stack.pop() as string
    let st
    try {
      st = statSync(cur)
    } catch {
      continue
    }
    if (st.isDirectory()) {
      try {
        for (const name of readdirSync(cur)) stack.push(join(cur, name))
      } catch { /* ignore */ }
    } else {
      total += st.size
    }
  }
  return total
}

function hasModelBin(dir: string): boolean {
  if (!existsSync(dir)) return false
  const stack = [dir]
  while (stack.length) {
    const cur = stack.pop() as string
    let entries: string[] = []
    try {
      entries = readdirSync(cur)
    } catch {
      continue
    }
    for (const name of entries) {
      if (name === 'model.bin') return true
      const full = join(cur, name)
      try {
        if (statSync(full).isDirectory()) stack.push(full)
      } catch { /* ignore */ }
    }
  }
  return false
}

function pyImportOk(python: string, mods: string): boolean {
  if (!existsSync(python)) return false
  try {
    execFileSync(python, ['-c', `import ${mods}`], { timeout: 20000, stdio: 'ignore' })
    return true
  } catch {
    return false
  }
}

/** Bundled standalone Python for this OS (plugin vendor/runtime or desktop host bundled runtime). */
function checkRuntime(): SetupItem {
  const bundledPy = findBundledPython(PLUGIN_ROOT)
  const inPlugin = !!bundledPy && bundledPy.startsWith(RUNTIME) && existsSync(bundledPy)
  const inHost = !!bundledPy && !inPlugin && existsSync(bundledPy)
  const sysPy = (!bundledPy && process.platform === 'win32') ? findUsableSystemPython() : ''
  const sysOk = !!sysPy && pyImportOk(sysPy, 'venv')
  const ok = inPlugin || inHost || sysOk
  const folder = inPlugin ? bundledPy.slice(RUNTIME.length).split(/[\\/]/).filter(Boolean)[0] : ''
  return {
    key: 'runtime',
    label: '自带 Python',
    ok,
    blocking: true,
    detail: inPlugin
      ? `已带 ${folder}`
      : inHost
        ? '已就绪（复用桌面端内置 Python）'
        : sysOk
          ? `已就绪（系统 Python：${sysPy}）`
          : '插件里缺 standalone Python，安装包不完整',
    hint: ok ? undefined : (process.platform === 'win32'
      ? '请安装 Python 3.11+（勾选 Add to PATH）或使用 build-win.ps1 重新打包'
      : '重新安装完整包（vendor/runtime 必须随包分发，不能现装）'),
  }
}

function checkEngine(engineRoot = XIAOCONGCUT): SetupItem {
  const root = engineRoot || XIAOCONGCUT
  const d = diagnoseEngine(root)
  const py = resolveEngineVenvPython(root)
  const venvDir = resolveEngineVenvDir(root)
  const ok = existsSync(join(root, 'capcut_server.py')) && existsSync(py) && pyImportOk(py, 'flask')
  return {
    key: 'engine',
    label: '渲染引擎',
    ok,
    blocking: true,
    detail: ok
      ? `已就绪（${d.steps.filter((s) => s.ok).length}/${d.steps.length} 项检查通过）`
      : '渲染环境没装好，剪片/导出都不能用',
    sizeHint: '约 200MB',
    action: ok ? undefined : 'engine',
    hint: ok ? undefined : `点「安装」会建 ${venvDir} 并装 flask / faster-whisper`,
  }
}

function checkCrawler(): SetupItem {
  const mc = diagnoseMcEnv()
  return {
    key: 'crawler',
    label: '采集环境',
    ok: mc.ready,
    blocking: false,
    detail: mc.ready ? '已就绪（依赖 + Chromium 浏览器）' : '采集页用不了（热榜、扫码登录、下素材）',
    sizeHint: '约 600MB',
    action: mc.ready ? undefined : 'crawler',
    hint: mc.ready ? undefined : mc.hint,
  }
}

function verifyBinaryExecutable(binPath: string): { ok: boolean; version: string; error?: string } {
  const cached = binaryExecCache.get(binPath)
  if (cached) return cached
  try {
    const out = execFileSync(binPath, ['-version'], { encoding: 'utf8', timeout: 3000, stdio: ['ignore', 'pipe', 'pipe'] })
    const firstLine = String(out || '').split('\n')[0]?.trim() || ''
    const m = /version\s+([^\s]+)/i.exec(firstLine)
    const res = { ok: true, version: m ? m[1] : 'ok' }
    binaryExecCache.set(binPath, res)
    return res
  } catch (e: any) {
    const msg = String(e?.message || e || '执行失败').slice(0, 80)
    const res = { ok: false, version: '', error: msg }
    binaryExecCache.set(binPath, res)
    return res
  }
}

function checkFfmpeg(): SetupItem {
  const bin = join(RUNTIME, 'bin')
  const ffmpegPath = findMediaTool(PLUGIN_ROOT, 'ffmpeg')
  const ffprobePath = findMediaTool(PLUGIN_ROOT, 'ffprobe')
  const filesExist = !!ffmpegPath && !!ffprobePath
  const ffExec = ffmpegPath ? verifyBinaryExecutable(ffmpegPath) : { ok: false, version: '', error: '未找到 ffmpeg' }
  const fpExec = ffprobePath ? verifyBinaryExecutable(ffprobePath) : { ok: false, version: '', error: '未找到 ffprobe' }
  const ok = filesExist && ffExec.ok && fpExec.ok
  const inBundle = ok && ffmpegPath.startsWith(bin) && ffprobePath.startsWith(bin)
  let detail = '缺 ffmpeg/ffprobe，导不出片'
  let hint: string | undefined
  if (ok) {
    const verTag = ffExec.version && ffExec.version !== 'ok' ? ` · v${ffExec.version}` : ''
    detail = inBundle
      ? `已随包并验证可执行（vendor/runtime/bin${verTag}）`
      : `已验证可执行（${ffmpegPath}${verTag}）`
  } else if (filesExist) {
    detail = `文件存在但无法运行（${!ffExec.ok ? `ffmpeg: ${ffExec.error}` : `ffprobe: ${fpExec.error}`}）`
    hint = process.platform === 'darwin'
      ? '可能被 macOS 安全隔离，请重新解压完整包或在终端解除隔离属性'
      : '二进制文件损坏或权限不足，请重新安装 FFmpeg'
  } else {
    hint = process.platform === 'win32'
      ? '在 Windows 终端执行 winget install Gyan.FFmpeg 或重新用 build-win.ps1 打包即可随包内置'
      : '安装包不完整，需要重新解压完整包'
  }
  return {
    key: 'ffmpeg',
    label: 'ffmpeg / ffprobe',
    ok,
    blocking: true,
    detail,
    sizeHint: '约 95MB',
    hint,
    plugin: '剪辑台 / 原子工具层',
    affectsTools: ['video.probe', 'video.analyze', 'video.extract_frame', 'audio.mix', '成片导出'],
  }
}

function checkFonts(): SetupItem {
  const dirs = [
    join(XIAOCONGCUT, 'fonts'),
    join(PLUGIN_ROOT, 'assets', 'fonts'),
    join(homedir(), '.xiaocongcut', 'fonts'),
  ]
  const seen = new Set<string>()
  let bytes = 0
  for (const dir of dirs) {
    try {
      const names = readdirSync(dir).filter((f) => /\.(otf|ttf|ttc)$/i.test(f))
      for (const f of names) {
        if (seen.has(f)) continue
        seen.add(f)
        try { bytes += statSync(join(dir, f)).size } catch { /* ignore */ }
      }
    } catch { /* ignore */ }
  }
  const n = seen.size
  // 清单里的总数（随包核心字体 + 可点选下载的扩展字体）
  let total = 0
  try {
    const m = JSON.parse(readFileSync(join(XIAOCONGCUT, 'fonts-manifest.json'), 'utf8'))
    total = Array.isArray(m) ? m.length : (Array.isArray(m && m.fonts) ? m.fonts.length : 0)
  } catch { /* ignore */ }
  const mb = bytes ? Math.max(1, Math.round(bytes / 1048576)) : 0
  return {
    key: 'fonts',
    label: '字体库',
    ok: n > 0,
    blocking: false,
    detail: n
      ? `${n} 个字体文件${total ? ` / 共 ${total} 款可装` : ''}`
      : '字体目录为空，模板出字会错',
    sizeHint: mb ? `约 ${mb}MB${total && n < total ? '（其余按需下载）' : ''}` : '约 150MB（其余按需下载）',
    hint: n ? undefined : '安装包里缺 vendor/xiaocongcut/fonts',
  }
}

function checkAsr(engineRoot = XIAOCONGCUT): SetupItem {
  const dir = join(CACHE, 'asr-models')
  const py = resolveEngineVenvPython(engineRoot || XIAOCONGCUT)
  const depOk = existsSync(py) && pyImportOk(py, 'faster_whisper')
  const modelOk = hasModelBin(dir)
  const ok = depOk && modelOk
  const detail = ok
    ? '已就绪（faster-whisper 依赖与本地模型均已到位）'
    : modelOk && !depOk
      ? '模型已在本地，但引擎虚拟环境缺少 faster-whisper 依赖'
      : depOk && !modelOk
        ? 'faster-whisper 依赖已装，本地语音模型尚未下载'
        : '缺少 faster-whisper 依赖与本地语音模型（影响口播转写与扒同款拆解）'
  const hint = ok
    ? undefined
    : modelOk && !depOk
      ? '点「安装」自动补装 faster-whisper 依赖（模型已缓存，无需重新下载）'
      : '提前在这里下好，语音转字幕与扒同款拆解就不用等'
  return {
    key: 'asr',
    label: '语音转字幕模型',
    ok,
    blocking: false,
    detail,
    sizeHint: modelOk && !depOk ? '约 80MB（仅补依赖）' : '约 480MB（按需）',
    action: ok ? undefined : 'asr',
    hint,
  }
}

function publishRuntimeStatusFile(): string {
  const override = (process.env.PUBLISH_STUDIO_RUNTIME_ROOT || '').trim()
  return join(override || join(homedir(), '.dsh', 'publish-studio', 'runtime'), 'status.json')
}

/**
 * Node 运行时：面板本身就是 node 起的，所以「能打开这页」≈ node 已够用。
 * 这里仍然列出来，是因为客户换机会先问「我到底缺什么」——把启动前提说清楚，
 * 并标出它是随包自带、还是一键装的、还是系统里本来就有的。
 */
function checkNode(): SetupItem {
  const execPath = String(process.execPath || '')
  const ver = String(process.version || '')
  const major = Number((ver.match(/\d+/) || [0])[0]) || 0
  const origin = execPath.includes(join('vendor', 'runtime', 'node'))
    ? '随包自带'
    : execPath.includes(join('.dsh', 'runtime', 'node'))
      ? '一键安装（~/.dsh/runtime）'
      : '系统 / 用户已装'
  const ok = major >= 22
  return {
    key: 'node',
    label: 'Node 运行时',
    ok,
    blocking: true,
    detail: ok ? `${ver} · ${origin}` : `${ver} 版本偏低（要 22+）· ${origin}`,
    sizeHint: '约 50MB 下载',
    action: ok ? undefined : 'node',
    hint: ok ? undefined : 'node 是面板自己的启动前提；点「安装」会下 v22 到 ~/.dsh/runtime/node',
  }
}

function checkPublish(): SetupItem {
  // 注意：publishStudioRuntime() 返回的是「授权 / 宿主连接」状态，不是「运行时是否装好」。
  // 装没装只认 runtime/status.json（由 ensure_runtime.py 写入）。
  const file = publishRuntimeStatusFile()
  let installed = false
  let reason = ''
  if (!existsSync(file)) {
    reason = '隔离运行时未安装（Playwright + Chromium 未下载）'
  } else {
    try {
      const raw: any = JSON.parse(readFileSync(file, 'utf8'))
      installed = !!raw.ready && raw.browsersReady !== false && raw.probeOk !== false
      if (!installed) {
        const miss = Array.isArray(raw.missing) ? raw.missing.map(String).join(' / ') : ''
        reason = miss ? `运行时缺组件：${miss}` : String(raw.message || '运行时未就绪')
      }
    } catch {
      reason = '运行时状态文件损坏，建议重装'
    }
  }
  let bridged = false
  try { bridged = (publishStudioRuntime() as any)?.mode === 'independent-publish-studio' } catch {}
  const detail = installed
    ? (bridged ? 'Playwright + Chromium 已就绪' : '运行时已装好；发布插件还没连到宿主（启用 publish-studio 后重启）')
    : reason
  return {
    key: 'publish',
    label: '发布运行时',
    ok: installed,
    blocking: false,
    detail,
    sizeHint: '约 613MB',
    action: installed ? undefined : 'publish',
    hint: installed
      ? (bridged ? undefined : '装是装好了，但插件没加载：检查 publish-studio 是否已 link 到 web profile')
      : '点「安装」会建隔离 venv 并下载 Chromium（扫码发抖音要用）',
  }
}

function checkCodeAnim(): SetupItem {
  const pubReady = checkPublish().ok
  const mcReady = diagnoseMcEnv().ready
  const ok = pubReady || mcReady
  const source = pubReady
    ? '复用发布运行时 Chromium'
    : mcReady
      ? '复用采集运行时 Chromium'
      : ''
  return {
    key: 'code_anim',
    label: '代码动画渲染器',
    ok,
    blocking: false,
    detail: ok ? `已就绪（${source}）` : '缺少无头浏览器，342 套代码动效 / 动态分镜无法渲染录帧',
    sizeHint: '约 300MB（复用发布/采集环境免重复下载）',
    action: ok ? undefined : 'publish',
    hint: ok ? undefined : '点「安装发布运行时」或「安装采集环境」即可自动获得 Chromium 渲染内核',
    plugin: '工作台（代码动画 / 动态分镜）',
    affectsTools: ['dh_render(code_anim)', '快速构建·动态分镜路线'],
    fallbackNote: '缺失时快速构建可改选口播/混剪路线，但代码动效不可用',
  }
}

function checkGateway(gateway?: GatewayCheckInput): SetupItem {
  const baseUrl = String(gateway?.baseUrl || '').trim()
  const hasToken = gateway?.hasToken
  const configured = Boolean(baseUrl) && (hasToken === undefined ? true : Boolean(hasToken))
  let detail = ''
  if (!gateway) {
    detail = '未传入网关配置（将在调用云端工具时实时校验）'
  } else if (configured) {
    detail = gateway.detail || `已配置（${baseUrl}${hasToken ? ' · 令牌已就绪' : ''}）`
  } else if (!baseUrl) {
    detail = '尚未配置 XiaocongAPI 网关地址，数字人/配音/AI封面不可用'
  } else {
    detail = `已填网关（${baseUrl}）但尚未登录或未配置令牌`
  }
  const ok = gateway ? configured : true
  return {
    key: 'gateway',
    label: '云端 AI 网关与令牌',
    ok,
    blocking: false,
    detail,
    hint: ok ? undefined : '请打开「设置 → 账号与网关」登录小葱账号或填入有效的 XiaocongAPI 令牌',
    plugin: '工作台 / 原子工具层（云端能力）',
    affectsTools: ['audio.tts', 'image.cover', '数字人口播', 'AI 导演写脚本'],
    fallbackNote: 'image.cover 在网关不可用时会自动降级为本地视频截帧；本地剪辑与 video.analyze 不受影响',
  }
}

function checkData(): SetupItem {
  const dir = join(homedir(), '.dsh')
  const exists = existsSync(dir)
  const probeTarget = exists ? dir : homedir()
  let writable = false
  try {
    accessSync(probeTarget, fsConstants.W_OK)
    writable = true
  } catch { /* ignore */ }

  let freeDiskGb: number | undefined
  try {
    const fsInfo = statfsSync(probeTarget)
    const freeBytes = Number(fsInfo.bavail) * Number(fsInfo.bsize)
    if (Number.isFinite(freeBytes) && freeBytes >= 0) {
      freeDiskGb = Math.round((freeBytes / (1024 ** 3)) * 10) / 10
    }
  } catch { /* ignore */ }

  const lowDisk = freeDiskGb !== undefined && freeDiskGb < 2.0
  const ok = writable && !lowDisk
  const diskLabel = freeDiskGb !== undefined ? ` · 剩余 ${freeDiskGb} GB` : ''
  let detail = exists ? `${dir}${diskLabel}` : `首次保存自动创建（${dir}${diskLabel}）`
  let hint: string | undefined
  if (!writable) {
    detail = `目录无写入权限：${probeTarget}`
    hint = '请检查当前系统用户对 ~/.dsh 目录的读写权限，否则无法保存工程与导出视频'
  } else if (lowDisk) {
    detail = `磁盘剩余空间仅 ${freeDiskGb} GB（商用导出建议 ≥ 2 GB）`
    hint = '请先清理磁盘或缓存（~/.xiaocongcut/cache），避免导出 0 字节坏片'
  }
  return {
    key: 'data',
    label: '数据目录与磁盘空间',
    ok,
    blocking: !writable || lowDisk,
    detail,
    hint,
    freeDiskGb,
    plugin: '全局（工作台 / 剪辑台 / 发布插件）',
    affectsTools: ['工程存档', '成片导出', '工具层日志', '全部写入类工具'],
  }
}

const ITEM_METADATA: Partial<Record<SetupKey, { plugin: string; affectsTools: string[]; fallbackNote?: string }>> = {
  node: {
    plugin: '全局运行时',
    affectsTools: ['插件宿主', '工作台后端', '剪辑台后端'],
  },
  runtime: {
    plugin: '剪辑台 / 采集 / 发布',
    affectsTools: ['渲染引擎', 'video.transcribe', '热榜采集', '多平台发布'],
  },
  engine: {
    plugin: '剪辑台 / 原子工具层',
    affectsTools: ['video.transcribe', '剪映草稿', '配方出片', '花字渲染'],
    fallbackNote: '离线时 video.analyze 仍可完成画面/节奏/配色拆解（仅口播转写降级）',
  },
  fonts: {
    plugin: '剪辑台 / 代码动画',
    affectsTools: ['花字字幕', '动态分镜排版'],
    fallbackNote: '缺失时自动回退系统默认字体',
  },
  crawler: {
    plugin: '工作台（热点与素材采集）',
    affectsTools: ['抖音热点中心', '关键词采集', '评论词云', '链接下素材'],
  },
  asr: {
    plugin: '剪辑台 / 原子工具层',
    affectsTools: ['video.transcribe', 'video.analyze(口播层)', '自动加字幕'],
    fallbackNote: '缺失时 video.analyze 自动降级保留画面、切镜节奏与主色板拆解',
  },
  publish: {
    plugin: '发布插件（publish-studio）',
    affectsTools: ['抖音/小红书/视频号扫码授权', '一键自动发布', '评论巡检'],
  },
}

function enrichItem(item: SetupItem): SetupItem {
  const meta = ITEM_METADATA[item.key]
  if (!meta) return item
  return {
    ...item,
    plugin: item.plugin || meta.plugin,
    affectsTools: item.affectsTools || meta.affectsTools,
    fallbackNote: item.fallbackNote || meta.fallbackNote,
  }
}

function checkPublishAccounts(): SetupItem {
  const publishSpacesRoot = join(homedir(), '.dsh', 'publish-studio', 'spaces')
  const platformNames: Record<string, string> = {
    douyin: '抖音',
    xiaohongshu: '小红书',
    tencent: '视频号',
    kuaishou: '快手',
    bilibili: 'B站',
    weibo: '微博',
    wechat_official: '公众号',
  }

  let totalEnabled = 0
  let validCount = 0
  const expiredLabels: string[] = []
  const validPlatforms = new Set<string>()
  const pendingLabels: string[] = []
  const nowSec = Math.floor(Date.now() / 1000)

  if (existsSync(publishSpacesRoot)) {
    let spaceDirs: string[] = []
    try {
      spaceDirs = readdirSync(publishSpacesRoot)
    } catch { /* ignore */ }
    for (const sp of spaceDirs) {
      const accFile = join(publishSpacesRoot, sp, 'accounts.json')
      if (!existsSync(accFile)) continue
      try {
        const raw = JSON.parse(readFileSync(accFile, 'utf8')) as {
          bindings?: Array<{
            id?: string
            platform?: string
            label?: string
            nickname?: string
            enabled?: boolean
            status?: string
            hasCredentialFile?: boolean
          }>
          secrets?: Record<string, string>
        }
        const bindings = Array.isArray(raw.bindings) ? raw.bindings : []
        const secrets = raw.secrets && typeof raw.secrets === 'object' ? raw.secrets : {}
        const accountFilesDir = join(publishSpacesRoot, sp, 'account-files')
        for (const b of bindings) {
          if (!b || b.enabled === false) continue
          totalEnabled += 1
          const plat = String(b.platform || 'unknown')
          const platZh = platformNames[plat] || plat
          const tag = `${platZh}${b.nickname || b.label ? `(${b.nickname || b.label})` : ''}`
          const status = String(b.status || 'unconfigured')
          const secretName = b.id ? secrets[b.id] : ''
          const credPath = secretName && !secretName.includes('/') && !secretName.includes('..')
            ? join(accountFilesDir, secretName)
            : ''
          const credExists = Boolean(credPath && existsSync(credPath))

          if (status === 'expired' || status === 'invalid' || status === 'failed') {
            expiredLabels.push(tag)
            continue
          }
          if (status === 'authorized' || status === 'ready') {
            if (!b.hasCredentialFile || !credExists) {
              expiredLabels.push(`${tag}[凭据缺失]`)
              continue
            }
            let allCookiesExpired = false
            try {
              const st = statSync(credPath)
              if (st.size < 16) {
                allCookiesExpired = true
              } else {
                const state = JSON.parse(readFileSync(credPath, 'utf8')) as { cookies?: Array<{ expires?: number }> }
                if (Array.isArray(state.cookies) && state.cookies.length > 0) {
                  const timed = state.cookies.filter((c) => typeof c?.expires === 'number' && c.expires > 0)
                  if (timed.length > 0 && timed.every((c) => (c.expires as number) < nowSec)) {
                    allCookiesExpired = true
                  }
                }
              }
            } catch {
              allCookiesExpired = true
            }
            if (allCookiesExpired) {
              expiredLabels.push(`${tag}[Cookie过期]`)
            } else {
              validCount += 1
              validPlatforms.add(platZh)
            }
            continue
          }
          pendingLabels.push(tag)
        }
      } catch { /* ignore corrupt space file */ }
    }
  }

  if (totalEnabled === 0) {
    return {
      key: 'publish_accounts',
      label: '发布平台账号登录态',
      ok: true,
      blocking: false,
      detail: '暂未绑定发布平台账号（需要自动发布时再前往发布中心扫码绑定）',
      plugin: '发布插件（publish-studio）',
      affectsTools: ['一键自动发布', '定时排期发布', 'research.crawl(关键词搜索)'],
      fallbackNote: '未绑定账号不影响本地剪片与导出',
    }
  }

  const ok = expiredLabels.length === 0
  const platSummary = Array.from(validPlatforms).join(' / ')
  const detail = ok
    ? `已就绪（${validCount}/${totalEnabled} 个平台账号登录态有效${platSummary ? `：${platSummary}` : ''}${pendingLabels.length ? `；${pendingLabels.length} 个待扫码` : ''}）`
    : `${expiredLabels.length}/${totalEnabled} 个平台账号登录态已过期或凭据缺失：${expiredLabels.slice(0, 4).join('、')}`

  return {
    key: 'publish_accounts',
    label: '发布平台账号登录态',
    ok,
    blocking: false,
    detail,
    hint: ok ? undefined : '请打开工作台「发布中心 → 平台账号」重新扫码授权，避免定时发布或关键词采集失败',
    plugin: '发布插件（publish-studio）',
    affectsTools: ['一键自动发布', '定时排期发布', '评论巡检', 'research.crawl(关键词搜索)'],
    fallbackNote: '账号过期时仍可本地出片和手动导出，仅自动发布需重扫授权',
  }
}

export function setupStatus(opts?: { engineRoot?: string; gateway?: GatewayCheckInput }): {
  items: SetupItem[]
  okCount: number
  total: number
  ready: boolean
  missing: SetupKey[]
  blockingMissing: SetupKey[]
} {
  const engineRoot = opts?.engineRoot || XIAOCONGCUT
  const items = [
    checkNode(),
    checkRuntime(),
    checkEngine(engineRoot),
    checkFfmpeg(),
    checkFonts(),
    checkCrawler(),
    checkAsr(engineRoot),
    checkPublish(),
    checkPublishAccounts(),
    checkCodeAnim(),
    checkGateway(opts?.gateway),
    checkData(),
  ].map(enrichItem)
  const missing = items.filter((i) => !i.ok).map((i) => i.key)
  const blockingMissing = items.filter((i) => !i.ok && i.blocking).map((i) => i.key)
  return {
    items,
    okCount: items.filter((i) => i.ok).length,
    total: items.length,
    ready: blockingMissing.length === 0,
    missing,
    blockingMissing,
  }
}

/** 商用在线探活：复用宿主已注入的探测回调，真实检测本地剪辑引擎与云端网关连通性 */
export async function probeLiveEnvironment(opts?: {
  probeEngine?: () => Promise<{ ok: boolean; status?: number; detail?: string }>
  probeGateway?: () => Promise<{ ok: boolean; status?: number; detail?: string }>
}): Promise<{
  engineAlive: { ok: boolean; status?: number; detail: string; ms: number }
  gatewayReachable: { ok: boolean; status?: number; detail: string; ms: number }
}> {
  const tEngine = Date.now()
  let engineAlive: { ok: boolean; status?: number; detail: string; ms: number }
  if (!opts?.probeEngine) {
    engineAlive = { ok: false, detail: '未注入本地引擎探活回调', ms: 0 }
  } else {
    try {
      const r = await opts.probeEngine()
      engineAlive = {
        ok: r.ok,
        status: r.status,
        detail: r.detail || (r.ok ? '本地引擎在线' : '本地引擎未启动（首次调用自动拉起）'),
        ms: Date.now() - tEngine,
      }
    } catch (e: any) {
      engineAlive = {
        ok: false,
        detail: String(e?.message || '本地引擎未响应').slice(0, 80),
        ms: Date.now() - tEngine,
      }
    }
  }

  const tGw = Date.now()
  let gatewayReachable: { ok: boolean; status?: number; detail: string; ms: number }
  if (!opts?.probeGateway) {
    gatewayReachable = { ok: false, detail: '未注入云端网关探活回调', ms: 0 }
  } else {
    try {
      const r = await opts.probeGateway()
      gatewayReachable = {
        ok: r.ok,
        status: r.status,
        detail: r.detail || (r.ok ? '云端网关连通正常' : '云端网关不可达或令牌无效'),
        ms: Date.now() - tGw,
      }
    } catch (e: any) {
      gatewayReachable = {
        ok: false,
        detail: String(e?.message || '云端网关连接失败').slice(0, 80),
        ms: Date.now() - tGw,
      }
    }
  }

  return { engineAlive, gatewayReachable }
}

/** 安装产物占用（让「准备」页能显示总占用） */
export function setupFootprint(opts?: { engineRoot?: string }): { xiaocongcut: number; crawler: number; runtime: number; fonts: number } {
  const engineRoot = opts?.engineRoot || XIAOCONGCUT
  const safe = (p: string) => {
    try { return dirSize(p) } catch { return 0 }
  }
  return {
    xiaocongcut: safe(resolveEngineVenvDir(engineRoot)),
    crawler: safe(join(VENDOR, 'venv')),
    runtime: safe(RUNTIME),
    fonts: safe(join(XIAOCONGCUT, 'fonts')),
  }
}


// ─────────────────────────────────────────────────────────────
// 统一安装进度追踪（供前端 /digital-human-studio/setup/progress 实时轮询）
// ─────────────────────────────────────────────────────────────
export type SetupInstallProgress = {
  key: SetupKey
  running: boolean
  /** 0–100；未知时为 null（前端显示不定态脉冲条） */
  percent: number | null
  kind: 'download' | 'install' | 'verify' | 'done' | 'error'
  stage: string
  detail: string
  startedAt: number
  updatedAt: number
}

const setupProgressMap = new Map<SetupKey, SetupInstallProgress>()

export function updateSetupProgress(
  key: SetupKey,
  patch: Partial<Omit<SetupInstallProgress, 'key' | 'startedAt' | 'updatedAt'>> & { reset?: boolean },
): SetupInstallProgress {
  const now = Date.now()
  const prev = patch.reset ? undefined : setupProgressMap.get(key)
  const next: SetupInstallProgress = {
    key,
    running: patch.running ?? prev?.running ?? true,
    percent: patch.percent !== undefined ? patch.percent : (prev?.percent ?? null),
    kind: patch.kind ?? prev?.kind ?? 'install',
    stage: patch.stage ?? prev?.stage ?? '正在准备安装…',
    detail: patch.detail ?? prev?.detail ?? '',
    startedAt: prev?.startedAt || now,
    updatedAt: now,
  }
  setupProgressMap.set(key, next)
  return next
}

export function getSetupProgressMap(): Record<string, SetupInstallProgress> {
  const out: Record<string, SetupInstallProgress> = {}
  const now = Date.now()
  for (const [key, item] of setupProgressMap.entries()) {
    // 保留已完成/失败状态 30 秒，方便前端读到最终 100% 反馈
    if (!item.running && now - item.updatedAt > 30_000) continue
    out[key] = item
  }
  return out
}

/** 从子进程单行输出里提取下载/安装百分比与人类可读阶段描述。 */
export function parseInstallOutputLine(
  key: SetupKey,
  rawLine: string,
  prev?: SetupInstallProgress,
): Partial<SetupInstallProgress> | null {
  const line = String(rawLine || '').replace(/\x1b\[[0-9;]*[a-zA-Z]/g, '').trim()
  if (!line) return null

  const pctMatch = line.match(/(\d{1,3}(?:\.\d+)?)\s*%/)
  const rawPct = pctMatch ? Math.max(0, Math.min(100, Math.round(Number(pctMatch[1])))) : null

  // 发布运行时（ensure_runtime.py 带 [publish-studio-runtime][stage] 前缀）
  if (key === 'publish') {
    const tag = line.match(/\[publish-studio-runtime\]\[([^\]]+)\]\s*(.*)$/)
    const stageTag = tag?.[1] || ''
    const body = (tag?.[2] || line).trim()
    if (stageTag === 'venv') {
      return { kind: 'install', stage: '正在创建隔离 Python 环境…', detail: body.slice(0, 120), percent: Math.max(prev?.percent ?? 0, 8) }
    }
    if (stageTag === 'pip') {
      const isDl = /downloading|collecting/i.test(body)
      const isInst = /installing collected|successfully installed/i.test(body)
      const pct = isInst ? 32 : isDl ? Math.min(28, Math.max(prev?.percent ?? 14, 18)) : Math.max(prev?.percent ?? 12, 14)
      return {
        kind: isDl ? 'download' : 'install',
        stage: isDl ? '正在下载 Playwright 依赖…' : '正在安装 Playwright 依赖…',
        detail: body.slice(0, 120),
        percent: pct,
      }
    }
    if (stageTag === 'chromium') {
      // Chromium 下载约占整体 35% ~ 92%
      const mapped = rawPct !== null ? Math.min(92, 35 + Math.round(rawPct * 0.57)) : Math.max(prev?.percent ?? 35, 36)
      return {
        kind: 'download',
        stage: rawPct !== null ? `正在下载 Chromium 浏览器（${rawPct}%）` : '正在下载 Chromium 浏览器…',
        detail: body.slice(0, 120),
        percent: mapped,
      }
    }
    if (stageTag === 'probe') {
      return { kind: 'verify', stage: '正在校验浏览器运行环境…', detail: '启动无头浏览器探针检查', percent: 95 }
    }
    if (stageTag === 'done' || stageTag === 'skip') {
      return { kind: 'done', stage: '安装完成', detail: body.slice(0, 120), percent: 100 }
    }
    if (rawPct !== null) {
      const mapped = Math.min(92, 35 + Math.round(rawPct * 0.57))
      return { kind: 'download', stage: `正在下载组件（${rawPct}%）`, detail: body.slice(0, 120), percent: mapped }
    }
    return null
  }

  // 语音转字幕模型（pip faster-whisper + hf_hub/tqdm 模型下载）
  if (key === 'asr') {
    if (/faster-whisper|zhconv|collecting|installing collected/i.test(line)) {
      const isInst = /installing collected/i.test(line)
      return {
        kind: isInst ? 'install' : 'download',
        stage: isInst ? '正在安装转写依赖…' : '正在准备转写依赖…',
        detail: line.slice(0, 120),
        percent: isInst ? 22 : Math.max(prev?.percent ?? 8, 12),
      }
    }
    if (rawPct !== null) {
      const mapped = Math.min(98, 25 + Math.round(rawPct * 0.73))
      return { kind: 'download', stage: `正在下载语音模型（${rawPct}%）`, detail: line.slice(0, 120), percent: mapped }
    }
    if (/ASR_MODEL_READY/.test(line)) {
      return { kind: 'done', stage: '模型下载完成', detail: '语音转字幕模型已就绪', percent: 100 }
    }
    return null
  }

  // 通用解析（渲染引擎 / 采集环境 / Node 运行时）
  if (/downloading/i.test(line)) {
    return {
      kind: 'download',
      stage: rawPct !== null ? `正在下载（${rawPct}%）` : '正在下载依赖包…',
      detail: line.slice(0, 120),
      percent: rawPct !== null ? Math.min(92, rawPct) : Math.min(75, Math.max(prev?.percent ?? 15, (prev?.percent ?? 15) + 3)),
    }
  }
  if (/collecting/i.test(line)) {
    return {
      kind: 'download',
      stage: '正在解析并下载依赖…',
      detail: line.slice(0, 120),
      percent: Math.min(60, Math.max(prev?.percent ?? 12, (prev?.percent ?? 12) + 2)),
    }
  }
  if (/installing collected|building wheel|unpacking|extracting/i.test(line)) {
    return {
      kind: 'install',
      stage: '正在解压与安装组件…',
      detail: line.slice(0, 120),
      percent: Math.min(90, Math.max(prev?.percent ?? 65, 75)),
    }
  }
  if (/successfully installed/i.test(line)) {
    return { kind: 'verify', stage: '依赖安装完成，正在校验…', detail: line.slice(0, 120), percent: 94 }
  }
  if (rawPct !== null) {
    return { kind: 'download', stage: `正在下载（${rawPct}%）`, detail: line.slice(0, 120), percent: Math.min(96, rawPct) }
  }
  return null
}

// ─────────────────────────────────────────────────────────────
// 发布运行时：按需安装（613MB 的 Chromium 不进安装包）
// ─────────────────────────────────────────────────────────────
export type PublishRuntimeInfo = {
  ready: boolean
  phase: string
  message: string
  missing: string[]
  updatedAt?: number
}

/** 只读 status.json（ensure_runtime.py 写的），不看授权状态。 */
export function readPublishRuntimeStatus(): PublishRuntimeInfo {
  const file = publishRuntimeStatusFile()
  if (!existsSync(file)) {
    return { ready: false, phase: 'missing', message: '发布运行时未安装（Playwright / Chromium 还没下）', missing: ['runtime'] }
  }
  try {
    const raw: any = JSON.parse(readFileSync(file, 'utf8'))
    return {
      ready: !!raw.ready && raw.browsersReady !== false && raw.probeOk !== false,
      phase: String(raw.phase || ''),
      message: String(raw.message || ''),
      missing: Array.isArray(raw.missing) ? raw.missing.map(String) : [],
      updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : undefined,
    }
  } catch {
    return { ready: false, phase: 'corrupt', message: '运行时状态文件损坏，建议重装', missing: ['status'] }
  }
}

type PublishJob = { running: boolean; startedAt: number; ok?: boolean; text?: string }
let publishJob: PublishJob = { running: false, startedAt: 0 }

export function publishInstallState(): PublishJob {
  return publishJob
}

function publishEnsureScript(): string {
  const fromEnv = (process.env.XIAOCONG_PUBLISH_STUDIO_ROOT || '').trim()
  const candidates = [
    fromEnv ? join(fromEnv, 'publishing', 'ensure_runtime.py') : '',
    resolve(PLUGIN_ROOT, '..', 'publish-studio', 'publishing', 'ensure_runtime.py'),
  ].filter(Boolean)
  return candidates.find(path => existsSync(path)) || candidates[0] || ''
}

/** Prefer the bundled standalone CPython (plugin vendor or host Electron runtime), then a usable system Python. */
function runtimePython(): string {
  const bundled = findBundledPython(PLUGIN_ROOT)
  if (bundled) return bundled
  const sys = findUsableSystemPython()
  if (sys) return sys
  return process.platform === 'win32' ? 'python' : 'python3'
}

async function runPublishEnsure(): Promise<{ ok: boolean; text: string }> {
  const script = publishEnsureScript()
  if (!script || !existsSync(script)) return { ok: false, text: '安装包不完整：缺 publish-studio/publishing/ensure_runtime.py' }
  const runner = runtimePython()
  const env: NodeJS.ProcessEnv = { ...process.env, PYTHONUNBUFFERED: '1' }
  if (!env.PUBLISH_STUDIO_BOOTSTRAP_PYTHON && existsSync(runner)) {
    env.PUBLISH_STUDIO_BOOTSTRAP_PYTHON = runner
  }
  updateSetupProgress('publish', {
    reset: true,
    running: true,
    percent: 4,
    kind: 'install',
    stage: '正在启动隔离环境安装…',
    detail: '准备 Python 虚拟环境与 Playwright Chromium',
  })
  return await new Promise((done) => {
    const child = spawn(runner, [script], { cwd: dirname(script), env, windowsHide: true })
    let buf = ''
    let lineBuf = ''
    const feed = (chunk: Buffer) => {
      const s = chunk.toString()
      buf += s
      if (buf.length > 40000) buf = buf.slice(-40000)
      lineBuf += s
      const parts = lineBuf.split(/[\r\n]+/)
      lineBuf = parts.pop() || ''
      for (const line of parts) {
        const parsed = parseInstallOutputLine('publish', line, setupProgressMap.get('publish'))
        if (parsed) updateSetupProgress('publish', parsed)
      }
    }
    child.stdout?.on('data', feed)
    child.stderr?.on('data', feed)
    child.on('error', (e: any) => {
      const msg = String(e?.message || e)
      updateSetupProgress('publish', { running: false, kind: 'error', stage: '安装启动失败', detail: msg })
      done({ ok: false, text: msg })
    })
    child.on('close', (code) => {
      const ok = code === 0
      updateSetupProgress('publish', {
        running: false,
        percent: ok ? 100 : (setupProgressMap.get('publish')?.percent ?? null),
        kind: ok ? 'done' : 'error',
        stage: ok ? '发布运行时已就绪' : '安装未完成',
        detail: ok ? 'Playwright 与 Chromium 已安装并通过校验' : buf.split(/[\r\n]+/).filter(Boolean).slice(-2).join(' | ').slice(0, 140),
      })
      done({ ok, text: buf.slice(-4000) })
    })
  })
}

/** 幂等：已就绪直接返回；正在装返回 running；否则后台起一个。 */
export function startPublishInstall(): { ready: boolean; started: boolean; running: boolean } {
  if (readPublishRuntimeStatus().ready) return { ready: true, started: false, running: false }
  if (publishJob.running) return { ready: false, started: false, running: true }
  publishJob = { running: true, startedAt: Date.now() }
  void runPublishEnsure()
    .then((r) => { publishJob = { running: false, startedAt: 0, ok: r.ok, text: r.text } })
    .catch((e: any) => { publishJob = { running: false, startedAt: 0, ok: false, text: String(e?.message || e) } })
  return { ready: false, started: true, running: true }
}

/** 前端点「安装」时阻塞等结果（最多 maxMs）。 */
export async function waitPublishInstall(maxMs = 20 * 60 * 1000): Promise<void> {
  const t0 = Date.now()
  while (publishJob.running && Date.now() - t0 < maxMs) {
    await new Promise((r) => setTimeout(r, 2000))
  }
}

// ─────────────────────────────────────────────────────────────
// 语音转字幕模型（faster-whisper）：不依赖 capcut_server.py 已启动，
// 缺 faster-whisper 自动 pip 补装，再用 hf-mirror / 官方源下载模型。
// ─────────────────────────────────────────────────────────────
const ASR_PYPI_MIRROR = 'https://pypi.tuna.tsinghua.edu.cn/simple'
const PROXY_KEYS = ['HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'http_proxy', 'https_proxy', 'all_proxy']

function spawnStep(
  cmd: string,
  args: string[],
  opts: { cwd?: string; timeoutMs: number; logFile?: string; stripProxy?: boolean; extraEnv?: Record<string, string>; onLine?: (line: string) => void },
): Promise<{ ok: boolean; output: string }> {
  return new Promise((done) => {
    const env: NodeJS.ProcessEnv = { ...process.env, PYTHONUNBUFFERED: '1', ...(opts.extraEnv || {}) }
    if (opts.stripProxy) {
      for (const k of PROXY_KEYS) delete env[k]
    }
    let child
    try {
      child = spawn(cmd, args, { cwd: opts.cwd, env, windowsHide: true })
    } catch (e: any) {
      done({ ok: false, output: String(e?.message || e) })
      return
    }
    let buf = ''
    let lineBuf = ''
    let settled = false
    const finish = (ok: boolean, extra = '') => {
      if (settled) return
      settled = true
      const text = [buf, extra].filter(Boolean).join('\n').trim()
      done({ ok, output: text.slice(-4000) })
    }
    const cap = (c: Buffer) => {
      const s = c.toString()
      buf += s
      if (buf.length > 40000) buf = buf.slice(-40000)
      if (opts.logFile) {
        try { appendFileSync(opts.logFile, s) } catch { /* ignore */ }
      }
      if (opts.onLine) {
        lineBuf += s
        const parts = lineBuf.split(/[\r\n]+/)
        lineBuf = parts.pop() || ''
        for (const line of parts) opts.onLine(line)
      }
    }
    child.stdout?.on('data', cap)
    child.stderr?.on('data', cap)
    const timer = setTimeout(() => {
      try { child.kill('SIGKILL') } catch { /* ignore */ }
      finish(false, `超时（${Math.round(opts.timeoutMs / 1000)}s）`)
    }, opts.timeoutMs)
    child.on('error', (e: any) => { clearTimeout(timer); finish(false, String(e?.message || e)) })
    child.on('close', (code) => { clearTimeout(timer); finish(code === 0, code === 0 ? '' : `退出码 ${code}`) })
  })
}

export async function installAsrModel(
  engineRoot = XIAOCONGCUT,
  model = 'small',
  logFile?: string,
): Promise<{ success: boolean; detail: string }> {
  const root = engineRoot || XIAOCONGCUT
  const py = resolveEngineVenvPython(root)
  if (!existsSync(py)) {
    return { success: false, detail: '渲染引擎还没装好，请先安装「渲染引擎」' }
  }
  updateSetupProgress('asr', {
    reset: true,
    running: true,
    percent: 5,
    kind: 'install',
    stage: '正在检查语音转字幕依赖…',
    detail: `准备下载 ${model} 模型（约 480MB）`,
  })
  const onLine = (line: string) => {
    const parsed = parseInstallOutputLine('asr', line, setupProgressMap.get('asr'))
    if (parsed) updateSetupProgress('asr', parsed)
  }
  if (!pyImportOk(py, 'faster_whisper')) {
    updateSetupProgress('asr', { percent: 10, kind: 'download', stage: '正在安装 faster-whisper 依赖…' })
    const base = ['-m', 'pip', 'install', 'faster-whisper', 'zhconv']
    const hasProxy = PROXY_KEYS.some((k) => !!process.env[k])
    let r = await spawnStep(py, [...base, '-i', ASR_PYPI_MIRROR], { cwd: root, timeoutMs: 600_000, logFile, onLine })
    if (!r.ok && hasProxy) {
      r = await spawnStep(py, [...base, '-i', ASR_PYPI_MIRROR], { cwd: root, timeoutMs: 600_000, logFile, stripProxy: true, onLine })
    }
    if (!r.ok) {
      r = await spawnStep(py, base, { cwd: root, timeoutMs: 600_000, logFile, onLine })
    }
    if (!r.ok) {
      const tail = r.output.split('\n').filter(Boolean).slice(-6).join(' | ')
      updateSetupProgress('asr', { running: false, kind: 'error', stage: '依赖安装失败', detail: tail.slice(0, 140) })
      return { success: false, detail: `安装 faster-whisper 失败：${tail || '检查网络后重试'}` }
    }
  }
  updateSetupProgress('asr', { percent: 25, kind: 'download', stage: '正在下载语音转字幕模型…', detail: `模型 ${model}` })
  const code = [
    'import sys',
    `sys.path.insert(0, ${JSON.stringify(root)})`,
    'import xcy_subtitle',
    `xcy_subtitle.ensure_model(${JSON.stringify(model)})`,
    'print("ASR_MODEL_READY")',
  ].join('; ')
  const dl = await spawnStep(py, ['-c', code], {
    cwd: root,
    timeoutMs: 15 * 60 * 1000,
    logFile,
    extraEnv: { HF_HUB_DISABLE_SYMLINKS_WARNING: '1' },
    onLine,
  })
  if (!dl.ok || !hasModelBin(join(CACHE, 'asr-models'))) {
    const tail = dl.output.split('\n').filter(Boolean).slice(-6).join(' | ')
    updateSetupProgress('asr', { running: false, kind: 'error', stage: '模型下载失败', detail: tail.slice(0, 140) })
    return { success: false, detail: `模型下载失败：${tail || '请检查网络或代理设置后重试'}` }
  }
  updateSetupProgress('asr', { running: false, percent: 100, kind: 'done', stage: '模型已下载就绪', detail: `语音转字幕模型（${model}）已就绪` })
  return { success: true, detail: `语音转字幕模型（${model}）已下载就绪` }
}

export type EnvComponentGuide = {
  key: SetupKey
  label: string
  ok: boolean
  blocking: boolean
  sizeHint?: string
  currentStatus: string
  hint?: string
  targetPaths: string[]
  verifyCommand: string
  autoInstall: {
    supported: boolean
    httpApi?: { method: 'POST'; path: string; body: Record<string, unknown> }
    mcpTool?: string
    inAppTool?: string
    note?: string
  }
  manualInstallCommands: string[]
  troubleshooting: string[]
}

export type EnvInstallGuideResult = {
  generatedAt: string
  machine: {
    platform: NodeJS.Platform
    arch: string
    isWindows: boolean
    isMac: boolean
    nodeVersion: string
    nodeExecPath: string
    homeDir: string
    pluginRoot: string
    vendorDir: string
    runtimeDir: string
    engineRoot: string
    engineVenvDir: string
    engineVenvPython: string
    crawlerCodeDir: string
    crawlerVenvDir: string
    crawlerVenvPython: string
    ffmpegTargetDir: string
    ffmpegFound: string | null
    ffprobeFound: string | null
    bundledPython: string | null
    systemPython: string | null
    asrModelCacheDir: string
    publishRuntimeDir: string
    dataDir: string
    fontsDirs: string[]
  }
  endpoints: {
    baseUrl: string
    mcpUrl: string
    installGuideHttp: string
    setupStatusHttp: string
    setupInstallHttp: string
    mcpTools: string[]
    inAppTools: string[]
  }
  summary: {
    ready: boolean
    okCount: number
    total: number
    blockingMissing: SetupKey[]
    optionalMissing: SetupKey[]
    footprint: ReturnType<typeof setupFootprint>
  }
  components: EnvComponentGuide[]
  inAppPrompt: string
  externalPrompt: string
  aiPrompt: string
}

/**
 * 生成本机运行环境安装/排障说明书（结构化 JSON + 直接可用的 AI 提示词）。
 * 供软件内 AI 对话、外部 MCP（豆包 / WorkBuddy / Claude Code / Cursor）和前端一键复制共用。
 */
export function buildEnvInstallGuide(opts?: {
  engineRoot?: string
  baseUrl?: string
  mcpUrl?: string
}): EnvInstallGuideResult {
  const isWin = process.platform === 'win32'
  const isMac = process.platform === 'darwin'
  const home = homedir()
  const root = opts?.engineRoot || XIAOCONGCUT
  const st = setupStatus({ engineRoot: root })
  const footprint = setupFootprint({ engineRoot: root })

  const engineVenvDir = resolveEngineVenvDir(root)
  const engineVenvPython = resolveEngineVenvPython(root)
  const crawlerVenvDir = join(VENDOR, 'venv')
  const crawlerVenvPython = isWin
    ? join(crawlerVenvDir, 'Scripts', 'python.exe')
    : join(crawlerVenvDir, 'bin', 'python')
  const ffmpegTargetDir = join(RUNTIME, 'bin')
  const ffmpegFound = findMediaTool(PLUGIN_ROOT, 'ffmpeg') || null
  const ffprobeFound = findMediaTool(PLUGIN_ROOT, 'ffprobe') || null
  const bundledPython = findBundledPython(PLUGIN_ROOT) || null
  const systemPython = findUsableSystemPython() || null
  const asrModelCacheDir = join(CACHE, 'asr-models')
  const publishRuntimeDir = process.env.PUBLISH_STUDIO_RUNTIME_ROOT || join(home, '.dsh', 'publish-studio', 'runtime')
  const publishEnsureScript = [
    join(PLUGIN_ROOT, 'publish-studio', 'publishing', 'ensure_runtime.py'),
    join(PLUGIN_ROOT, '..', 'publish-studio', 'publishing', 'ensure_runtime.py'),
  ].find((p) => existsSync(p)) || join(PLUGIN_ROOT, 'publish-studio', 'publishing', 'ensure_runtime.py')
  const dataDir = join(home, '.dsh')
  const fontsDirs = [
    join(root, 'fonts'),
    join(PLUGIN_ROOT, 'assets', 'fonts'),
    join(home, '.xiaocongcut', 'fonts'),
  ]
  const nodeTargetDir = join(home, '.dsh', 'runtime', 'node')
  const nodeInstallScript = [
    resolve(PLUGIN_ROOT, 'scripts', 'install-node.sh'),
    resolve(PLUGIN_ROOT, '..', 'scripts', 'install-node.sh'),
  ].find((p) => existsSync(p)) || join(PLUGIN_ROOT, 'scripts', 'install-node.sh')

  const mcpPort = (process.env.XIAOCONG_MCP_PORT || '18846').trim() || '18846'
  const mcpUrl = (opts?.mcpUrl || '').trim() || `http://127.0.0.1:${mcpPort}/api/v1/mcp`
  const baseUrl = (opts?.baseUrl || '').trim().replace(/\/+$/, '')
  const pyBase = bundledPython || systemPython || (isWin ? 'python' : 'python3')
  const q = (p: string) => JSON.stringify(p)

  const byKey = new Map<SetupKey, SetupItem>(st.items.map((it) => [it.key, it]))
  const itemOf = (k: SetupKey): SetupItem => byKey.get(k) || {
    key: k, label: k, ok: false, blocking: false, detail: '未知状态',
  }

  const components: EnvComponentGuide[] = [
    {
      key: 'node',
      label: itemOf('node').label,
      ok: itemOf('node').ok,
      blocking: itemOf('node').blocking,
      sizeHint: itemOf('node').sizeHint,
      currentStatus: itemOf('node').detail,
      hint: itemOf('node').hint,
      targetPaths: [nodeTargetDir, join(RUNTIME, 'node')],
      verifyCommand: isWin
        ? `"${join(nodeTargetDir, 'node.exe')}" -v || node -v`
        : `"${join(nodeTargetDir, 'bin', 'node')}" -v || node -v`,
      autoInstall: {
        supported: true,
        httpApi: { method: 'POST', path: '/digital-human-studio/setup/install', body: { key: 'node' } },
        mcpTool: 'xiaocong_setup_install',
        inAppTool: 'dh_setup_install',
      },
      manualInstallCommands: isWin
        ? [
            'winget install OpenJS.NodeJS.LTS',
            `# 或手动下载 Node 22+ win-x64.zip 解压到 ${nodeTargetDir}（确保存在 node.exe）`,
          ]
        : [
            `bash ${q(nodeInstallScript)}`,
            isMac ? 'brew install node@22' : '# 或从 https://npmmirror.com/mirrors/node/ 下载 Node 22+ 解压到 ~/.dsh/runtime/node',
          ],
      troubleshooting: [
        '要求 Node.js >= 22.0.0；安装到 ~/.dsh/runtime/node 后需完全退出并重启 Xiaocongseek 生效。',
        '若官网 nodejs.org 下载慢或超时，改用国内镜像 https://npmmirror.com/mirrors/node/。',
      ],
    },
    {
      key: 'runtime',
      label: itemOf('runtime').label,
      ok: itemOf('runtime').ok,
      blocking: itemOf('runtime').blocking,
      sizeHint: itemOf('runtime').sizeHint,
      currentStatus: itemOf('runtime').detail,
      hint: itemOf('runtime').hint,
      targetPaths: [RUNTIME, ...(bundledPython ? [bundledPython] : []), ...(systemPython ? [systemPython] : [])],
      verifyCommand: `${q(pyBase)} --version && ${q(pyBase)} -m venv --help`,
      autoInstall: {
        supported: false,
        note: 'Python 解释器由安装包内置或通过系统包管理器安装（需要 Python 3.11+ 且含 venv 模块）。',
      },
      manualInstallCommands: isWin
        ? ['winget install Python.Python.3.12']
        : isMac
          ? ['brew install python@3.12']
          : ['sudo apt-get update && sudo apt-get install -y python3.12 python3.12-venv'],
      troubleshooting: [
        '优先使用软件内置的 cpython（vendor/runtime/cpython-*）；若缺失或架构不匹配（如 Intel Mac 误装 arm64 包），请安装与本机架构一致的 Python 3.11/3.12。',
        'Windows 安装 Python 时务必勾选 "Add python.exe to PATH"。',
      ],
    },
    {
      key: 'engine',
      label: itemOf('engine').label,
      ok: itemOf('engine').ok,
      blocking: itemOf('engine').blocking,
      sizeHint: itemOf('engine').sizeHint,
      currentStatus: itemOf('engine').detail,
      hint: itemOf('engine').hint,
      targetPaths: [root, engineVenvDir, engineVenvPython, join(root, 'requirements.txt')],
      verifyCommand: `${q(engineVenvPython)} -c "import flask, imageio, psutil, requests; print('ENGINE_OK')"`,
      autoInstall: {
        supported: true,
        httpApi: { method: 'POST', path: '/digital-human-studio/setup/install', body: { key: 'engine' } },
        mcpTool: 'xiaocong_setup_install',
        inAppTool: 'dh_setup_install',
      },
      manualInstallCommands: [
        `${q(pyBase)} -m venv ${q(engineVenvDir)}`,
        `${q(engineVenvPython)} -m pip install --upgrade pip -i https://pypi.tuna.tsinghua.edu.cn/simple`,
        `${q(engineVenvPython)} -m pip install -r ${q(join(root, 'requirements.txt'))} -i https://pypi.tuna.tsinghua.edu.cn/simple`,
      ],
      troubleshooting: [
        '若 pip 报 ProxyError / SSLError / ConnectionError，请临时清空 HTTP_PROXY/HTTPS_PROXY/ALL_PROXY 后重试，或换阿里源 https://mirrors.aliyun.com/pypi/simple/。',
        '若虚拟环境已损坏（如拷贝自其他路径或权限错误），先删除 engineVenvDir 再重新 python -m venv 创建。',
        '若某些包缺少当前平台 wheel，确认 Python 版本为 3.11 或 3.12（避免 3.13/3.14 导致老包需本地编译）。',
      ],
    },
    {
      key: 'ffmpeg',
      label: itemOf('ffmpeg').label,
      ok: itemOf('ffmpeg').ok,
      blocking: itemOf('ffmpeg').blocking,
      sizeHint: itemOf('ffmpeg').sizeHint,
      currentStatus: itemOf('ffmpeg').detail,
      hint: itemOf('ffmpeg').hint,
      targetPaths: [
        ffmpegTargetDir,
        ...(ffmpegFound ? [ffmpegFound] : []),
        ...(ffprobeFound ? [ffprobeFound] : []),
      ],
      verifyCommand: 'ffmpeg -version && ffprobe -version',
      autoInstall: {
        supported: false,
        note: 'ffmpeg/ffprobe 通常随包附带在 vendor/runtime/bin，如缺失或架构不兼容可通过系统包管理器安装或放入该目录。',
      },
      manualInstallCommands: isWin
        ? [
            'winget install Gyan.FFmpeg',
            `# 或将 ffmpeg.exe / ffprobe.exe 放入 ${ffmpegTargetDir}`,
          ]
        : isMac
          ? [
              'brew install ffmpeg',
              `# 或将对应架构的 ffmpeg / ffprobe 可执行文件放入 ${ffmpegTargetDir} 并执行 chmod +x`,
            ]
          : ['sudo apt-get update && sudo apt-get install -y ffmpeg'],
      troubleshooting: [
        'macOS 报 Bad CPU type 或 Killed: 9 通常是 arm64/x86_64 架构不匹配或隔离属性（quarantine）导致，执行 xattr -dr com.apple.quarantine 后重试，或直接 brew install ffmpeg。',
        '必须同时具备 ffmpeg 和 ffprobe 两个可执行文件。',
      ],
    },
    {
      key: 'fonts',
      label: itemOf('fonts').label,
      ok: itemOf('fonts').ok,
      blocking: itemOf('fonts').blocking,
      sizeHint: itemOf('fonts').sizeHint,
      currentStatus: itemOf('fonts').detail,
      hint: itemOf('fonts').hint,
      targetPaths: fontsDirs,
      verifyCommand: isWin
        ? `dir ${q(fontsDirs[0])}`
        : `ls -la ${q(fontsDirs[0])} ${q(fontsDirs[2])}`,
      autoInstall: {
        supported: true,
        httpApi: { method: 'POST', path: '/digital-human-studio/fonts/install', body: { file: '<font_filename_from_fonts_api>' } },
        mcpTool: 'xiaocong_fonts_install',
        note: '基础中文字体已随包内置；如需扩展花字字体，可先查 GET /digital-human-studio/fonts 再按文件名下载，或直接把 .ttf/.otf 放进 ~/.xiaocongcut/fonts。',
      },
      manualInstallCommands: [
        `# 将 .ttf / .otf 字体文件放入 ${fontsDirs[2]} 即可被剪辑引擎自动识别`,
      ],
      troubleshooting: [
        '若在线下载扩展字体失败，可直接把客户本地或网盘下载的 .ttf/.otf 字体复制到 ~/.xiaocongcut/fonts 目录。',
      ],
    },
    {
      key: 'crawler',
      label: itemOf('crawler').label,
      ok: itemOf('crawler').ok,
      blocking: itemOf('crawler').blocking,
      sizeHint: itemOf('crawler').sizeHint,
      currentStatus: itemOf('crawler').detail,
      hint: itemOf('crawler').hint,
      targetPaths: [CRAWL, crawlerVenvDir, crawlerVenvPython, join(CRAWL, 'requirements.txt')],
      verifyCommand: `${q(crawlerVenvPython)} -c "import httpx, playwright, pydantic, sqlalchemy, parsel, tenacity, typer; print('CRAWLER_OK')"`,
      autoInstall: {
        supported: true,
        httpApi: { method: 'POST', path: '/digital-human-studio/setup/install', body: { key: 'crawler' } },
        mcpTool: 'xiaocong_setup_install',
        inAppTool: 'dh_setup_install',
      },
      manualInstallCommands: [
        `${q(pyBase)} -m venv ${q(crawlerVenvDir)}`,
        `${q(crawlerVenvPython)} -m pip install -r ${q(join(CRAWL, 'requirements.txt'))} -i https://pypi.tuna.tsinghua.edu.cn/simple`,
        isWin
          ? `set PLAYWRIGHT_DOWNLOAD_HOST=https://npmmirror.com/mirrors/playwright && ${q(crawlerVenvPython)} -m playwright install chromium`
          : `PLAYWRIGHT_DOWNLOAD_HOST=https://npmmirror.com/mirrors/playwright ${q(crawlerVenvPython)} -m playwright install chromium`,
      ],
      troubleshooting: [
        '安装 Playwright Chromium 需要至少 1.5GB 可用磁盘空间。',
        '若 Chromium 下载慢或断开，设置环境变量 PLAYWRIGHT_DOWNLOAD_HOST=https://npmmirror.com/mirrors/playwright 后重跑 playwright install chromium。',
        '若已有本地 Chrome/Edge 但无法下载 Chromium，可排查网络代理并清理 ~/.cache/ms-playwright（或 %LOCALAPPDATA%\\ms-playwright）后重试。',
      ],
    },
    {
      key: 'asr',
      label: itemOf('asr').label,
      ok: itemOf('asr').ok,
      blocking: itemOf('asr').blocking,
      sizeHint: itemOf('asr').sizeHint,
      currentStatus: itemOf('asr').detail,
      hint: itemOf('asr').hint,
      targetPaths: [engineVenvPython, asrModelCacheDir],
      verifyCommand: `${q(engineVenvPython)} -c "import faster_whisper, zhconv; print('ASR_DEPS_OK')"`,
      autoInstall: {
        supported: true,
        httpApi: { method: 'POST', path: '/digital-human-studio/setup/install', body: { key: 'asr' } },
        mcpTool: 'xiaocong_setup_install',
        inAppTool: 'dh_setup_install',
      },
      manualInstallCommands: [
        `${q(engineVenvPython)} -m pip install faster-whisper zhconv -i https://pypi.tuna.tsinghua.edu.cn/simple`,
        isWin
          ? `set HF_ENDPOINT=https://hf-mirror.com && ${q(engineVenvPython)} -c "import sys; sys.path.insert(0, ${q(root)}); import xcy_subtitle; xcy_subtitle.ensure_model('small')"`
          : `HF_ENDPOINT=https://hf-mirror.com ${q(engineVenvPython)} -c "import sys; sys.path.insert(0, ${q(root)}); import xcy_subtitle; xcy_subtitle.ensure_model('small')"`,
      ],
      troubleshooting: [
        '必须先装好「渲染引擎（engine）」才能安装语音转字幕依赖。',
        '模型下载默认需访问 HuggingFace，国内网络请务必设置 HF_ENDPOINT=https://hf-mirror.com，并在代理异常时清空 HTTP_PROXY/HTTPS_PROXY。',
        '模型最终落在 ~/.xiaocongcut/cache/asr-models（目录下出现 model.bin 即视为就绪）。',
      ],
    },
    {
      key: 'publish',
      label: itemOf('publish').label,
      ok: itemOf('publish').ok,
      blocking: itemOf('publish').blocking,
      sizeHint: itemOf('publish').sizeHint,
      currentStatus: itemOf('publish').detail,
      hint: itemOf('publish').hint,
      targetPaths: [publishRuntimeDir, join(publishRuntimeDir, 'status.json'), publishEnsureScript],
      verifyCommand: isWin
        ? `type ${q(join(publishRuntimeDir, 'status.json'))}`
        : `cat ${q(join(publishRuntimeDir, 'status.json'))}`,
      autoInstall: {
        supported: true,
        httpApi: { method: 'POST', path: '/digital-human-studio/setup/install', body: { key: 'publish' } },
        mcpTool: 'xiaocong_setup_install',
        inAppTool: 'dh_setup_install',
      },
      manualInstallCommands: [
        isWin
          ? `set PLAYWRIGHT_DOWNLOAD_HOST=https://npmmirror.com/mirrors/playwright && ${q(pyBase)} ${q(publishEnsureScript)} --ensure`
          : `PLAYWRIGHT_DOWNLOAD_HOST=https://npmmirror.com/mirrors/playwright ${q(pyBase)} ${q(publishEnsureScript)} --ensure`,
      ],
      troubleshooting: [
        '发布环境独立安装于 ~/.dsh/publish-studio/runtime（含隔离 venv 与 Chromium，约 613MB），写有 status.json 且 ready=true 即就绪。',
        '若下载 Chromium 超时，配置 PLAYWRIGHT_DOWNLOAD_HOST=https://npmmirror.com/mirrors/playwright 后重跑 ensure_runtime.py。',
      ],
    },
    {
      key: 'data',
      label: itemOf('data').label,
      ok: itemOf('data').ok,
      blocking: itemOf('data').blocking,
      sizeHint: itemOf('data').sizeHint,
      currentStatus: itemOf('data').detail,
      hint: itemOf('data').hint,
      targetPaths: [dataDir],
      verifyCommand: isWin ? `dir ${q(dataDir)}` : `ls -la ${q(dataDir)}`,
      autoInstall: {
        supported: false,
        note: '用户数据目录 ~/.dsh 在首次保存配置/工程时自动创建，无需手动安装。',
      },
      manualInstallCommands: [isWin ? `mkdir ${q(dataDir)}` : `mkdir -p ${q(dataDir)}`],
      troubleshooting: [
        '若报权限不足（EACCES / EPERM），检查当前系统用户对 ~/.dsh 目录的读写权限。',
      ],
    },
  ]

  const blockingMissing = st.blockingMissing
  const optionalMissing = st.items.filter((i) => !i.ok && !i.blocking).map((i) => i.key)
  const missingItems = components.filter((c) => !c.ok)
  const statusLines = components.map((c) => {
    const tag = c.ok ? '✅ 已就绪' : (c.blocking ? '❌ 必须项未就绪' : '⚠️ 可选项未就绪')
    return `- [${c.key}] ${c.label}：${tag}（${c.currentStatus}）→ 目标路径：${c.targetPaths[0] || ''}`
  }).join('\n')

  const missingFocus = missingItems.length > 0
    ? `当前未就绪项（${missingItems.length} 项）：${missingItems.map((c) => `${c.label}(${c.key})`).join('、')}。请优先把必须项装好，再按需补齐可选项。`
    : '当前 9 项检测全部显示已就绪；如果我后面遇到具体功能报错或某项损坏，请你先复检并帮我针对性修复/重装。'

  const baseInfoBlock = [
    `- 系统与架构：${process.platform} / ${process.arch}`,
    `- 当前 Node：${process.version}（${process.execPath}）`,
    `- 插件目录：${PLUGIN_ROOT}`,
    `- 剪辑引擎代码目录：${root}`,
    `- 渲染引擎虚拟环境：${engineVenvDir}`,
    `- 采集虚拟环境：${crawlerVenvDir}`,
    `- ASR 模型缓存目录：${asrModelCacheDir}`,
    `- 发布隔离运行时：${publishRuntimeDir}`,
    `- 用户数据目录：${dataDir}`,
  ].join('\n')

  const inAppPrompt = [
    '请帮我检测并安装/修复 Xiaocongseek（小葱）的本机运行环境。',
    '',
    '### 当前机器概况',
    baseInfoBlock,
    '',
    `### 当前检测结果（已就绪 ${st.okCount}/${st.total}）`,
    statusLines,
    '',
    `### 需要你做的事`,
    `1. ${missingFocus}`,
    '2. 先调用 `dh_env_install_guide` 获取每个组件的精确安装路径、校验命令和国内镜像回退命令。',
    '3. 对未就绪且支持自动安装的项，优先调用 `dh_setup_install`（传 key：engine / crawler / asr / publish / node）执行内置安装。',
    '4. 如果内置安装因为系统不兼容、代理/网络异常、Python 版本或权限问题失败，请直接用本机终端命令按安装指南里的目标路径和国内镜像（清华 PyPI `https://pypi.tuna.tsinghua.edu.cn/simple`、HF 镜像 `HF_ENDPOINT=https://hf-mirror.com`、Playwright 镜像 `PLAYWRIGHT_DOWNLOAD_HOST=https://npmmirror.com/mirrors/playwright`）帮我手动排障并装到对应目录。',
    '5. 装完后调用 `dh_setup_status` 复检，确认全部目标项变为「已就绪」并告诉我结果。',
  ].join('\n')

  const externalPrompt = [
    '请帮我安装或修复本机 Xiaocongseek（小葱）的运行环境（适用于豆包 MCP / WorkBuddy / Claude Code / Cursor 等外部 AI）。',
    '',
    '### 1. 本机接口与 MCP 接入信息',
    `- MCP 服务地址（Streamable HTTP）：\`${mcpUrl}\``,
    '- 推荐 MCP 工具：`xiaocong_env_install_guide`（获取完整安装路径、命令与排障方案）、`xiaocong_setup_status`（实时检测 9 项状态）、`xiaocong_setup_install`（触发内置安装，payload 传 `{"key":"engine|crawler|asr|publish|node"}`）',
    ...(baseUrl ? [
      `- 本机 HTTP 接口（未接 MCP 时可直接 curl）：`,
      `  - 获取完整安装指南：\`GET ${baseUrl}/digital-human-studio/setup/install-guide\``,
      `  - 查看实时检测状态：\`GET ${baseUrl}/digital-human-studio/setup/status\``,
      `  - 触发单项自动安装：\`POST ${baseUrl}/digital-human-studio/setup/install\`，Body: \`{"key":"engine"}\``,
    ] : []),
    '',
    '### 2. 本机环境与精确目录',
    baseInfoBlock,
    '',
    `### 3. 当前检测快照（已就绪 ${st.okCount}/${st.total}）`,
    statusLines,
    '',
    '### 4. 执行步骤要求',
    `1. ${missingFocus}`,
    '2. 请先通过 MCP 工具 `xiaocong_env_install_guide`（或读取上面的 HTTP 接口）拉取本机每个组件的详细安装目录、校验命令与手动回退命令。',
    '3. 优先尝试 `xiaocong_setup_install` 自动安装；若遇到客户电脑环境不兼容、下载失败、SSL/代理异常、架构不匹配或权限问题，请结合本机终端直接把缺失组件手动安装到上面指定的精确路径中（国内网络优先使用清华 PyPI `https://pypi.tuna.tsinghua.edu.cn/simple`、`HF_ENDPOINT=https://hf-mirror.com`、`PLAYWRIGHT_DOWNLOAD_HOST=https://npmmirror.com/mirrors/playwright`，代理异常时临时清空 HTTP_PROXY/HTTPS_PROXY）。',
    '4. 完成后调用 `xiaocong_setup_status`（或 `GET /digital-human-studio/setup/status`）确认对应项已变为已就绪，并汇报修复细节。',
  ].join('\n')

  return {
    generatedAt: new Date().toISOString(),
    machine: {
      platform: process.platform,
      arch: process.arch,
      isWindows: isWin,
      isMac,
      nodeVersion: process.version,
      nodeExecPath: process.execPath,
      homeDir: home,
      pluginRoot: PLUGIN_ROOT,
      vendorDir: VENDOR,
      runtimeDir: RUNTIME,
      engineRoot: root,
      engineVenvDir,
      engineVenvPython,
      crawlerCodeDir: CRAWL,
      crawlerVenvDir,
      crawlerVenvPython,
      ffmpegTargetDir,
      ffmpegFound,
      ffprobeFound,
      bundledPython,
      systemPython,
      asrModelCacheDir,
      publishRuntimeDir,
      dataDir,
      fontsDirs,
    },
    endpoints: {
      baseUrl,
      mcpUrl,
      installGuideHttp: `${baseUrl}/digital-human-studio/setup/install-guide`,
      setupStatusHttp: `${baseUrl}/digital-human-studio/setup/status`,
      setupInstallHttp: `${baseUrl}/digital-human-studio/setup/install`,
      mcpTools: ['xiaocong_env_install_guide', 'xiaocong_setup_status', 'xiaocong_setup_install'],
      inAppTools: ['dh_env_install_guide', 'dh_setup_status', 'dh_setup_install'],
    },
    summary: {
      ready: st.ready,
      okCount: st.okCount,
      total: st.total,
      blockingMissing,
      optionalMissing,
      footprint,
    },
    components,
    inAppPrompt,
    externalPrompt,
    aiPrompt: externalPrompt,
  }
}
