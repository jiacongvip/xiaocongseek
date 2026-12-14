import { randomUUID } from 'node:crypto'
import { runBriefResearch } from './brief-research.js'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { getQuickBuildChatTaskDetail, reportQuickBuildChatTaskProgress } from './quick-build.js'
import { checkToolboxHealth, invokeTool, listToolCatalog, readToolboxLogs } from './toolbox/index.js'

/** Sessions created before this keep the old dh_* catalog. New chats use the short list. */
export const SLIM_TOOL_CUTOFF = Date.parse('2026-12-09T10:40:00+08:00')

export type LegacyTool = {
  name: string
  description?: string
  parameters?: unknown
  execute: (args: unknown, exec: unknown) => Promise<unknown>
}

const legacyTools = new Map<string, LegacyTool>()
const slimTools: LegacyTool[] = []

export function rememberLegacyTool(tool: LegacyTool): void {
  if (tool?.name && typeof tool.execute === 'function') legacyTools.set(tool.name, tool)
}

export function isLegacyToolSession(agent: unknown): boolean {
  const createdAt = Number((agent as { session?: { header?: { createdAt?: unknown } } } | null)?.session?.header?.createdAt || 0)
  if (!Number.isFinite(createdAt) || createdAt <= 0) return false
  return createdAt < SLIM_TOOL_CUTOFF
}

function jsonText(value: unknown): string {
  const raw = JSON.stringify(value, null, 2)
  return raw.length > 30000 ? `${raw.slice(0, 30000)}\n…（已截断）` : raw
}

function renderJson(_args: unknown, value: unknown) {
  return [{ type: 'text', text: jsonText(value) }]
}

const output = {
  schema: { type: 'object', additionalProperties: true },
  render: renderJson,
}

function messageOf(error: unknown): string {
  if (error instanceof Error && error.message) return error.message
  return String(error || 'unknown error')
}

function agentOf(exec: unknown): { followup?: (input: unknown) => void; send?: (input: unknown, target?: string, wakeup?: boolean) => void } | null {
  const agent = (exec as { agent?: unknown } | null)?.agent
  return agent && typeof agent === 'object' ? agent as { followup?: (input: unknown) => void } : null
}

function createUserMessageFromHost(text: string): unknown | undefined {
  const parents = [
    join(homedir(), '.dsh/profiles/desktop/node_modules/digital-human-studio/package.json'),
    join(homedir(), '.dsh/profiles/web/node_modules/digital-human-studio/package.json'),
  ]
  for (const parent of parents) {
    try {
      const loaded = createRequire(parent)('@deepseek-ai/dsh-llm') as { createUserMessage?: (input: unknown) => unknown }
      if (typeof loaded.createUserMessage === 'function') {
        return loaded.createUserMessage({
          content: [{ type: 'text', text }],
          source: { kind: 'user' },
        })
      }
    } catch { /* profile links the host package only while the app is running */ }
  }
  return undefined
}

function userMessage(text: string): unknown {
  return createUserMessageFromHost(text) ?? {
    id: randomUUID(),
    role: 'user',
    content: [{ type: 'text', text }],
    source: { kind: 'user' },
  }
}

function coerceToolArgs(args: Record<string, unknown>): Record<string, unknown> {
  const next = { ...args }
  for (const key of ['keywords', 'keyword']) {
    const value = next[key]
    if (!Array.isArray(value)) continue
    next[key] = value.map(item => String(item ?? '').trim()).filter(Boolean).join(',')
  }
  return next
}

async function deliver(agent: ReturnType<typeof agentOf>, label: string, result: unknown): Promise<void> {
  if (!agent) return
  const body = jsonText(result).slice(0, 3500)
  const rejected = /"success":\s*false/.test(body) && /invalid arguments/.test(body)
  const lead = rejected
    ? `【${label}参数被拒】按错误里的类型改好再提交一次，不要问用户。词列表写成逗号分隔的一条字符串。`
    : `【${label}已结束】请用一句话告诉用户结果。不要再发起同类任务，也不要再查进度。`
  const text = `${lead}\n${body}`
  try {
    const message = userMessage(text)
    if (typeof agent.followup === 'function') agent.followup(message)
    else if (typeof agent.send === 'function') agent.send(message, 'next-turn', true)
    else console.warn(`[digital-human-studio] 无法把${label}结果送回对话`)
  } catch (error) {
    console.warn(`[digital-human-studio] 送回${label}结果失败: ${messageOf(error)}`)
  }
}

async function callLegacy(name: string, args: Record<string, unknown>, exec: unknown): Promise<unknown> {
  const tool = legacyTools.get(name)
  if (!tool) return { success: false, error: `内部工具 ${name} 未注册` }
  try {
    return await tool.execute(args, exec)
  } catch (error) {
    return { success: false, error: messageOf(error) }
  }
}

function payloadOf(args: Record<string, unknown>): Record<string, unknown> {
  const payload = args.payload && typeof args.payload === 'object' && !Array.isArray(args.payload)
    ? { ...(args.payload as Record<string, unknown>) }
    : {}
  for (const [key, value] of Object.entries(args)) {
    if (key === 'action' || key === 'payload') continue
    if (payload[key] === undefined) payload[key] = value
  }
  return payload
}

function pickId(value: unknown): string {
  if (!value || typeof value !== 'object') return ''
  const row = value as Record<string, unknown>
  for (const key of ['task_id', 'taskId', 'batch_id', 'batchId', 'id']) {
    if (typeof row[key] === 'string' && row[key]) return String(row[key])
  }
  if (row.task && typeof row.task === 'object') return pickId(row.task)
  if (row.data && typeof row.data === 'object') return pickId(row.data)
  return ''
}

function statusOf(value: unknown): string {
  if (!value || typeof value !== 'object') return ''
  const row = value as Record<string, unknown>
  const direct = String(row.status || '').toLowerCase()
  if (direct) return direct
  if (row.task && typeof row.task === 'object') return statusOf(row.task)
  if (row.data && typeof row.data === 'object') {
    const nested = String((row.data as Record<string, unknown>).status || '').toLowerCase()
    if (nested) return nested
  }
  return ''
}

const TERMINAL = new Set(['done', 'error', 'failed', 'failure', 'cancelled', 'canceled', 'success', 'completed', 'login_required'])
const watching = new Set<string>()

function watch(agent: ReturnType<typeof agentOf>, label: string, statusTool: string, taskId: string, idKey: string, budgetMs: number): void {
  const stamp = `${statusTool}:${taskId}`
  if (!taskId || watching.has(stamp)) return
  watching.add(stamp)
  const started = Date.now()
  const tick = async () => {
    if (Date.now() - started > budgetMs) {
      watching.delete(stamp)
      await deliver(agent, label, { success: false, status: 'timeout', task_id: taskId, error: '等待超时，结果仍可在成片库查看' })
      return
    }
    const result = await callLegacy(statusTool, { [idKey]: taskId }, { agent })
    const status = statusOf(result)
    if (TERMINAL.has(status) || (result && typeof result === 'object' && (result as { success?: unknown }).success === false && status === 'error')) {
      watching.delete(stamp)
      await deliver(agent, label, result)
      return
    }
    setTimeout(() => { void tick() }, 4000)
  }
  setTimeout(() => { void tick() }, 4000)
}

function runningNote(label: string, extra: Record<string, unknown> = {}) {
  return {
    success: true,
    status: 'running',
    note: `${label}已提交。用一句话告诉用户正在做，不要在这一轮查进度，完成会再送到对话里。`,
    ...extra,
  }
}

const BACKGROUND = new Set([
  'dh_transcribe',
  'dh_platform_keyword_search',
  'dh_douyin_index',
  'dh_comment_wordcloud',
  'dh_avatar_create_image',
  'dh_render_code_anim',
])

const WATCH: Record<string, { status: string; idKey: string; budgetMs: number }> = {
  dh_quick_edit: { status: 'dh_render_status', idKey: 'task_id', budgetMs: 20 * 60 * 1000 },
  dh_render_recipe: { status: 'dh_render_status', idKey: 'task_id', budgetMs: 20 * 60 * 1000 },
  dh_render_batch: { status: 'dh_render_status', idKey: 'task_id', budgetMs: 20 * 60 * 1000 },
  dh_trendy_koubo: { status: 'dh_render_status', idKey: 'task_id', budgetMs: 20 * 60 * 1000 },
  dh_export_draft: { status: 'dh_export_status', idKey: 'task_id', budgetMs: 20 * 60 * 1000 },
  dh_avatar_create_video: { status: 'dh_avatar_task', idKey: 'task_id', budgetMs: 20 * 60 * 1000 },
  dh_avatar_create_audio: { status: 'dh_avatar_task', idKey: 'task_id', budgetMs: 20 * 60 * 1000 },
  dh_avatar_clone_avatar: { status: 'dh_avatar_task', idKey: 'task_id', budgetMs: 20 * 60 * 1000 },
  dh_avatar_clone_voice: { status: 'dh_avatar_task', idKey: 'task_id', budgetMs: 20 * 60 * 1000 },
  dh_hot_research_start: { status: 'dh_hot_research_get', idKey: 'task_id', budgetMs: 8 * 60 * 1000 },
}

async function runMapped(
  label: string,
  legacyName: string,
  args: Record<string, unknown>,
  exec: unknown,
): Promise<unknown> {
  args = coerceToolArgs(args)
  if (legacyName === 'dh_quick_edit' || legacyName === 'dh_render_recipe' || legacyName === 'dh_render_batch' || legacyName === 'dh_render_code_anim' || legacyName === 'dh_trendy_koubo') {
    args = { ...args, wait_sec: 0 }
  }
  if (legacyName === 'dh_hot_research_start') args = { ...args, wait: false }
  if (BACKGROUND.has(legacyName)) {
    const agent = agentOf(exec)
    const detached = agent ? { agent } : {}
    void callLegacy(legacyName, args, detached).then(result => deliver(agent, label, result))
    return runningNote(label)
  }
  const result = await callLegacy(legacyName, args, exec)
  const watchSpec = WATCH[legacyName]
  const taskId = pickId(result)
  const status = statusOf(result)
  if (watchSpec && taskId && !TERMINAL.has(status)) {
    watch(agentOf(exec), label, watchSpec.status, taskId, watchSpec.idKey, watchSpec.budgetMs)
    return runningNote(label, { task_id: taskId })
  }
  return result
}

const briefFields: Record<string, unknown> = {
  identity: { type: 'string', description: '对外身份' },
  business: { type: 'string', description: '主营和卖点' },
  audience: { type: 'string', description: '对谁说' },
  tone: { type: 'string', description: '口吻' },
  avoid: { type: 'string', description: '不要说的话' },
  sample: { type: 'string', description: '范例口播' },
  brand: { type: 'string', description: '品牌事实' },
  pains: { type: 'string', description: '客户痛点原话' },
  proof: { type: 'string', description: '证据' },
  cta: { type: 'string', description: '结尾要对方做什么' },
  voice: { type: 'string', description: '自称和说话习惯' },
  keywords: { type: 'string', description: '核心关键词' },
  videoFormat: { type: 'string', description: '画幅和时长' },
  editStyle: { type: 'string', description: '剪辑节奏' },
  visualStyle: { type: 'string', description: '字幕和调色' },
  audioStyle: { type: 'string', description: '人声和配乐' },
  outroTemplate: { type: 'string', description: '片头片尾' },
}

const actionSchema = (actions: string[], extra: Record<string, unknown> = {}) => ({
  action: { type: 'string', enum: actions, description: '要做的动作', required: true },
  ...extra,
})

const coldSchema = (actions: string[], hint: string) => ({
  action: { type: 'string', enum: actions, description: '要做的动作', required: true },
  payload: { type: 'object', additionalProperties: true, description: hint },
})

type DefineTool = (spec: any) => any
type RegisterTool = (tool: any) => unknown

function buildTool(defineTool: DefineTool, spec: Record<string, unknown>): any {
  return defineTool({
    ...spec,
    output,
    presentCall: (args: unknown) => ({ card: 'generic', title: String(spec.name), kind: 'other', rawInput: args }),
  })
}

function mount(defineTool: DefineTool, register: RegisterTool, spec: Record<string, unknown>): void {
  const tool = buildTool(defineTool, spec)
  slimTools.push(tool)
  register(tool)
}

const QUICK_EDIT_SPEC: Record<string, unknown> = {
  name: 'dh_quick_edit',
  description: '把几段素材直接合成一条成片。提交后立刻告诉用户正在出片，不要查进度。复杂剪辑改用 dh_render 或 dh_draft。',
  parameters: {
    paths: { type: 'array', items: { type: 'string' }, description: '素材绝对路径，按播放顺序', required: true },
    title: { type: 'string', description: '成片标题' },
    subtitles: { type: 'string', description: '字幕样式，可省略。off / trendy_gold / trendy_red / trendy_bilingual_red / trendy_cyan / douyin_bottom / bar_bottom / keyword / karaoke（注意：动画片段一律不加字幕）' },
    theme: { type: 'string', description: '画面主题，可省略' },
    bgm: { type: 'string', description: '背景音乐：auto、off，或本地路径' },
  },
  async execute(args: Record<string, unknown>, exec: unknown) {
    return runMapped('快速成片', 'dh_quick_edit', {
      paths: args.paths,
      title: args.title,
      subtitles: args.subtitles,
      theme: args.theme,
      bgm: args.bgm,
    }, exec)
  },
}

/**
 * The legacy catalog already registers `dh_quick_edit` globally. A second
 * global registration with the same name aborts plugin startup, which also
 * drops the company-brief prompt. New sessions shadow that name on the agent
 * itself; this builder is not part of the global slim registration.
 */
export function createSlimQuickEditTool(defineTool: DefineTool): any {
  const tool = buildTool(defineTool, QUICK_EDIT_SPEC)
  if (!slimTools.some(item => item?.name === 'dh_quick_edit')) slimTools.push(tool)
  return tool
}

export function registerSlimStudioTools(defineTool: DefineTool, register: RegisterTool): void {
  mount(defineTool, register, {
    name: 'dh_brief',
    description: '读或写当前公司档案。三件齐了用 research，把返回的 report 原样给客户看，他确认后再 update。结果里有 lookup 时，先说这次没查成，再念 report。不要为了打招呼调用。',
    parameters: actionSchema(['get', 'update', 'research'], {
      ...briefFields,
      website: { type: 'string', description: '官网或公司全称，只在 research 时传' },
    }),
    async execute(args: Record<string, unknown>, exec: unknown) {
      if (args.action === 'get') return callLegacy('dh_get_brief', {}, exec)
      if (args.action === 'research') {
        return runBriefResearch({
          person: String(args.identity || ''),
          business: String(args.business || ''),
          website: String(args.website || ''),
          brand: String(args.brand || ''),
        }, agentOf(exec))
      }
      if (args.action === 'update') {
        const fields = payloadOf(args)
        delete fields.action
        delete fields.website
        if (!Object.values(fields).some(value => String(value || '').trim())) {
          return { success: false, error: 'update 至少要写一个有内容的字段，例如 business' }
        }
        return callLegacy('dh_update_brief', fields, exec)
      }
      return { success: false, error: 'action 只能是 get、update 或 research' }
    },
  })

  mount(defineTool, register, {
    name: 'dh_materials',
    description: '素材。list 按槽位列出；ingest_folder 从本地文件夹入库；ingest_link 下载视频链接；label 给素材打角色；status 看入库进度。',
    parameters: {
      action: { type: 'string', enum: ['list', 'ingest_folder', 'ingest_link', 'label', 'status'], required: true },
      slot: { type: 'string', description: 'list 或 ingest_folder 的槽位' },
      folder: { type: 'string', description: 'ingest_folder 的本地目录' },
      url: { type: 'string', description: 'ingest_link 的视频链接' },
      platform: { type: 'string', description: 'ingest_link 的平台，可省略' },
      task_id: { type: 'string', description: 'status 要查的任务' },
      items: {
        type: 'array',
        description: 'label 用。每项至少有 id。',
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            id: { type: 'string', required: true },
            slot: { type: 'string', description: 'talking_head、storefront、environment、process、detail、proof、before、after' },
            role: { type: 'string', description: 'hook、body、proof、cta' },
            useFor: { type: 'string' },
            summary: { type: 'string' },
            environment: { type: 'string' },
            lighting: { type: 'string' },
            quality: { type: 'string' },
            speaker: { type: 'string' },
            speech: { type: 'string' },
          },
        },
      },
    },
    async execute(args: Record<string, unknown>, exec: unknown) {
      if (args.action === 'list') return callLegacy('dh_list_materials', { slot: args.slot }, exec)
      if (args.action === 'ingest_folder') return callLegacy('dh_ingest_local_folder', { folder: args.folder, slot: args.slot }, exec)
      if (args.action === 'ingest_link') return callLegacy('dh_ingest_media_link', { url: args.url, platform: args.platform }, exec)
      if (args.action === 'label') return callLegacy('dh_label_materials', { items: args.items }, exec)
      if (args.action === 'status') return callLegacy('dh_media_ingest_status', { task_id: args.task_id }, exec)
      return { success: false, error: '未知的 dh_materials action' }
    },
  })

  mount(defineTool, register, {
    name: 'dh_work',
    description: '成片文案。save_copy 保存标题和正文；paint_cover 画封面。',
    parameters: {
      action: { type: 'string', enum: ['save_copy', 'paint_cover'], required: true },
      id: { type: 'string', description: '成片 id', required: true },
      title: { type: 'string' },
      body: { type: 'string', description: '正文，至少 30 字' },
      platforms: { type: 'array', items: { type: 'string' } },
      coverText: { type: 'string' },
      coverPrompt: { type: 'string' },
      shots: { type: 'array', items: { type: 'string' } },
      prompt: { type: 'string', description: 'paint_cover 的画面描述' },
      useFrame: { type: 'boolean' },
    },
    async execute(args: Record<string, unknown>, exec: unknown) {
      if (args.action === 'save_copy') {
        return callLegacy('dh_save_work_copy', {
          id: args.id,
          title: args.title,
          body: args.body,
          platforms: args.platforms,
          coverText: args.coverText,
          coverPrompt: args.coverPrompt,
          shots: args.shots,
        }, exec)
      }
      if (args.action === 'paint_cover') {
        return callLegacy('dh_paint_work_cover', {
          id: args.id,
          prompt: args.prompt,
          coverText: args.coverText,
          useFrame: args.useFrame,
        }, exec)
      }
      return { success: false, error: 'action 只能是 save_copy 或 paint_cover' }
    },
  })

  const cold: Array<{ name: string; description: string; actions: Array<{ action: string; legacy: string; label: string }>; hint: string }> = [
    {
      name: 'dh_draft',
      description: '剪映草稿。先用 skill 加载剪辑技能。export 提交后不要查进度。',
      hint: '字段看技能说明。常用：draft_id、video_path、text、style。缺字段时工具会返回示例。',
      actions: [
        { action: 'list', legacy: 'dh_list_drafts', label: '草稿列表' },
        { action: 'create', legacy: 'dh_create_draft', label: '新建草稿' },
        { action: 'load', legacy: 'dh_load_draft', label: '打开草稿' },
        { action: 'add_video', legacy: 'dh_add_video', label: '加画面' },
        { action: 'add_audio', legacy: 'dh_add_audio', label: '加音频' },
        { action: 'add_text', legacy: 'dh_add_text', label: '加字幕' },
        { action: 'add_music', legacy: 'dh_add_music', label: '加音乐' },
        { action: 'add_sfx', legacy: 'dh_add_sfx', label: '加音效' },
        { action: 'save', legacy: 'dh_save_draft', label: '保存草稿' },
        { action: 'export', legacy: 'dh_export_draft', label: '导出成片' },
        { action: 'export_status', legacy: 'dh_export_status', label: '导出状态' },
        { action: 'styles', legacy: 'dh_list_local_text_styles', label: '花字样式' },
      ],
    },
    {
      name: 'dh_voice',
      description: '配音和配乐。先用 skill 加载对应技能。',
      hint: '常用：voice_id、text、path、query。',
      actions: [
        { action: 'list', legacy: 'dh_list_voices', label: '音色列表' },
        { action: 'set', legacy: 'dh_set_voice', label: '选用音色' },
        { action: 'clone', legacy: 'dh_clone_voice', label: '克隆音色' },
        { action: 'narrate', legacy: 'dh_add_narration', label: '加口播' },
        { action: 'list_music', legacy: 'dh_list_music', label: '音乐列表' },
        { action: 'find_music', legacy: 'dh_find_music', label: '找音乐' },
        { action: 'set_music', legacy: 'dh_set_music', label: '设置配乐' },
        { action: 'list_sfx', legacy: 'dh_list_sfx', label: '音效列表' },
      ],
    },
    {
      name: 'dh_avatar',
      description: '数字人。提交后告诉用户正在生成，不要查 task。',
      hint: 'video 需要文案或音频；clone_avatar 需要视频；clone_voice 需要音频。task 只在用户追问时查一次。',
      actions: [
        { action: 'video', legacy: 'dh_avatar_create_video', label: '数字人视频' },
        { action: 'audio', legacy: 'dh_avatar_create_audio', label: '数字人音频' },
        { action: 'image', legacy: 'dh_avatar_create_image', label: '数字人图片' },
        { action: 'clone_avatar', legacy: 'dh_avatar_clone_avatar', label: '克隆形象' },
        { action: 'clone_voice', legacy: 'dh_avatar_clone_voice', label: '克隆声音' },
        { action: 'task', legacy: 'dh_avatar_task', label: '数字人任务' },
      ],
    },
    {
      name: 'dh_research',
      description: '查热点、关键词、评论词云。提交后不要在这一轮查进度。',
      hint: 'hot_start 和 keyword_search 传 keywords，字符串或词列表都可以；platform 用 dy。douyin_index 传 keyword。',
      actions: [
        { action: 'hot_start', legacy: 'dh_hot_research_start', label: '热榜采集' },
        { action: 'hot_list', legacy: 'dh_hot_research_list', label: '热榜列表' },
        { action: 'hot_get', legacy: 'dh_hot_research_get', label: '热榜结果' },
        { action: 'keyword_search', legacy: 'dh_platform_keyword_search', label: '关键词搜索' },
        { action: 'douyin_index', legacy: 'dh_douyin_index', label: '抖音指数' },
        { action: 'wordcloud', legacy: 'dh_comment_wordcloud', label: '评论词云' },
        { action: 'cancel', legacy: 'dh_platform_media_cancel', label: '取消采集' },
      ],
    },
    {
      name: 'dh_render',
      description: '按配方出片、批量出片、代码动画、网感口播、转写、质检。出片和转写提交后不要查进度。',
      hint: 'recipe 传配方对象；transcribe 传 path；status 传 task_id，只在用户追问时用。',
      actions: [
        { action: 'recipe', legacy: 'dh_render_recipe', label: '配方出片' },
        { action: 'batch', legacy: 'dh_render_batch', label: '批量出片' },
        { action: 'code_anim', legacy: 'dh_render_code_anim', label: '代码动画' },
        { action: 'code_anim_style', legacy: 'dh_get_code_anim_style', label: '动画样式' },
        { action: 'trendy', legacy: 'dh_trendy_koubo', label: '网感口播' },
        { action: 'status', legacy: 'dh_render_status', label: '出片状态' },
        { action: 'qc', legacy: 'dh_qc_video', label: '成片质检' },
        { action: 'transcribe', legacy: 'dh_transcribe', label: '转写' },
        { action: 'presets', legacy: 'dh_list_editing_presets', label: '剪辑预设' },
        { action: 'probe', legacy: 'dh_probe_video', label: '视频信息' },
      ],
    },
    {
      name: 'dh_template',
      description: '模板中心工具：既可管理自增长工作流模板（list/get/save/evolve），也可查询/创建/派生声明式剪辑模板协议 EditTemplateSpec v1.0.0（edit_schema/edit_list/edit_get/edit_save/edit_duplicate）。客户发参考视频+提示词建剪辑模板时先加载 edit-template-clone 技能，再用 edit_schema + edit_save 入库。',
      hint: '工作流模板：get/evolve 传 id，save 传配方。剪辑模板：edit_schema 无参；edit_list 传 q/tier/source/page；edit_get 传 id；edit_save 传 spec 对象（符合 EditTemplateSpec v1.0.0）；edit_duplicate 传 id/name。',
      actions: [
        { action: 'list', legacy: 'dh_template_list', label: '模板列表' },
        { action: 'get', legacy: 'dh_template_get', label: '读取模板' },
        { action: 'save', legacy: 'dh_template_save', label: '保存模板' },
        { action: 'evolve', legacy: 'dh_template_evolve', label: '改进模板' },
        { action: 'edit_schema', legacy: 'dh_edit_template_schema', label: '剪辑协议规范' },
        { action: 'edit_list', legacy: 'dh_edit_template_list', label: '剪辑模板列表' },
        { action: 'edit_get', legacy: 'dh_edit_template_get', label: '读取剪辑模板' },
        { action: 'edit_save', legacy: 'dh_edit_template_save', label: '保存剪辑模板' },
        { action: 'edit_duplicate', legacy: 'dh_edit_template_duplicate', label: '派生剪辑模板' },
      ],
    },
    {
      name: 'dh_publish',
      description: '发布包、日历和任务。只操作当前公司，不要传空间或账号凭据。',
      hint: '按技能说明传 operation 和作品 id。',
      actions: [
        { action: 'overview', legacy: 'dh_publication_overview', label: '发布概览' },
        { action: 'packs', legacy: 'dh_publish_packages', label: '发布包' },
        { action: 'calendar', legacy: 'dh_publish_calendar', label: '发布日历' },
        { action: 'tasks', legacy: 'dh_publish_tasks', label: '发布任务' },
        { action: 'prepare', legacy: 'dh_prepare_publication', label: '准备发布' },
      ],
    },
  ]

  for (const spec of cold) {
    const legacyByAction = new Map(spec.actions.map(item => [item.action, item]))
    mount(defineTool, register, {
      name: spec.name,
      description: spec.description,
      parameters: coldSchema(spec.actions.map(item => item.action), spec.hint),
      async execute(args: Record<string, unknown>, exec: unknown) {
        const mapped = legacyByAction.get(String(args.action || ''))
        if (!mapped) return { success: false, error: `${spec.name} 没有动作 ${String(args.action || '')}` }
        let legacy = mapped.legacy
        const payload = payloadOf(args)
        if (spec.name === 'dh_draft' && mapped.action === 'add_text' && (payload.style || payload.styles || payload.effect || payload.effect_id)) {
          legacy = 'dh_add_local_styled_text'
        }
        if (spec.name === 'dh_render' && mapped.action === 'code_anim_style') {
          legacy = payload.id || payload.name || payload.style ? 'dh_get_code_anim_style' : 'dh_list_code_anim_styles'
        }
        return runMapped(mapped.label, legacy, payload, exec)
      },
    })
  }

  // 统一原子工具层入口：让任意 AI 对话都能直接调用经过环境校验与兜底的后台「铲子」
  mount(defineTool, register, {
    name: 'dh_toolbox',
    description:
      '小葱统一原子工具箱（Toolbox，19 把全量商用工具）：查看目录（catalog）、检查本机/云端环境健康度与统计（health）、查调用日志（logs），或按 toolId 执行（invoke）。覆盖视频（video.probe/extract_frame/analyze/transcribe/qc）、音频（audio.mix/tts/sfx）、图像（image.cover/generate）、数字人（avatar.speak/clone）、渲染（render.quick_edit/code_anim/styled_text/subtitle）及热点素材（research.hot/crawl、asset.manage）。',
    parameters: {
      action: {
        type: 'string',
        enum: ['catalog', 'health', 'logs', 'invoke', 'get_task', 'report_task'],
        description: '操作类型：catalog=列出全部原子工具，health=检查依赖健康与统计，logs=查看最近调用日志，invoke=调用指定 toolId，get_task=读取当前或指定任务的完整配置/提示词/校对逐字稿与已汇报素材，report_task=向后台任务看板回写实时进度与产出的素材（数字人/配音/画面/动画卡/空镜/成片）',
      },
      toolId: {
        type: 'string',
        description: '当 action=invoke 时必填（如 video.analyze / video.transcribe）；action=logs 时可按 toolId 过滤',
      },
      input: {
        type: 'object',
        additionalProperties: true,
        description: '当 action=invoke 时传给原子工具的参数；当 action=get_task 时可传 { runId }（省略则读取当前最新任务）；当 action=report_task 时传入 { runId, stage, detail, progress, status, artifacts: [{ kind: "avatar|voice|visual|broll|subtitle|video", label, path, url, note }], outputVideoPath, outputWorkId }',
      },
      limit: {
        type: 'number',
        description: '当 action=logs 时最多返回条数，默认 20',
      },
    },
    async execute(args: Record<string, unknown>) {
      const action = String(args.action || 'catalog').trim()
      if (action === 'catalog') {
        const tools = listToolCatalog()
        return { ok: true, count: tools.length, tools }
      }
      if (action === 'health') {
        return { ok: true, ...checkToolboxHealth() }
      }
      if (action === 'logs') {
        const logs = readToolboxLogs({
          limit: Number(args.limit) || 20,
          toolId: args.toolId ? String(args.toolId) : undefined,
        })
        return { ok: true, count: logs.length, logs }
      }
      if (action === 'get_task') {
        const input = args.input && typeof args.input === 'object' ? (args.input as Record<string, unknown>) : {}
        const res = getQuickBuildChatTaskDetail(input.runId ? String(input.runId) : undefined)
        if (!res.ok) return { ok: false, error: res.error || '未找到任务' }
        return { ok: true, task: res.task }
      }
      if (action === 'report_task') {
        const input = args.input && typeof args.input === 'object' ? (args.input as Record<string, unknown>) : {}
        const res = reportQuickBuildChatTaskProgress(input)
        if (!res.ok) return { ok: false, error: res.error || '更新任务进度失败' }
        return {
          ok: true,
          runId: res.run?.id,
          status: res.run?.status,
          progress: res.run?.chatTask?.progress ?? res.run?.renderResult?.progress,
          artifactCount: res.run?.chatTask?.artifacts?.length ?? 0,
        }
      }
      if (action === 'invoke') {
        const toolId = String(args.toolId || '').trim()
        if (!toolId) {
          return {
            ok: false,
            error: { code: 'INVALID_INPUT', message: 'action=invoke 时必须传入 toolId（如 video.analyze 或 video.transcribe）' },
          }
        }
        const input = args.input && typeof args.input === 'object' ? args.input : {}
        return invokeTool(toolId, input, { source: 'chat' })
      }
      return { ok: false, error: { code: 'INVALID_INPUT', message: `不支持的 action：${action}` } }
    },
  })
}

export function schemaSizeReport(): string {
  const bytes = (tool: { name?: string; description?: string; parameters?: unknown }) => (
    JSON.stringify({ name: tool.name, description: tool.description, parameters: tool.parameters }).length
  )
  const legacy = [...legacyTools.values()]
  const legacyChars = legacy.reduce((sum, tool) => sum + bytes(tool), 0)
  const slimChars = slimTools.reduce((sum, tool) => sum + bytes(tool), 0)
  const biggest = [...slimTools].sort((a, b) => bytes(b) - bytes(a)).slice(0, 4)
    .map(tool => `${tool.name}:${bytes(tool)}`).join(', ')
  return `legacyTools=${legacy.length} legacyChars=${legacyChars} slimTools=${slimTools.length} slimChars=${slimChars} biggest=${biggest}`
}
