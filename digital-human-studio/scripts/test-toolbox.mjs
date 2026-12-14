/**
 * 商用原子工具层（Toolbox）自动化回归测试套件。
 * 运行方式：
 *   node scripts/test-toolbox.mjs
 *
 * 覆盖范围：
 * 1. 目录与健康度检查（全部 7 个工具）
 * 2. video.probe 真实视频探测 + 异常路径校验
 * 3. video.extract_frame 正常截帧 + 越界时间自动回退首帧 + 产物 sizeBytes 校验
 * 4. video.analyze 快速拆解 + 引擎离线时联动口播转写自动降级
 * 5. video.transcribe 参数校验 + 依赖/错误码检查
 * 6. audio.mix（bgm_only 缺曲自动合成环境音兜底、voice_with_bgm 真实混音、mux 音画合流后验证 hasAudio=true）
 * 7. image.cover 云端生图失败自动降级为 video.extract_frame 生成真实 JPG 封面
 * 8. audio.tts 网关未配置 Fail-Fast 拦截
 * 9. 产物完整性守卫（拦截 0 字节假成功文件）
 * 10. traceId / parentTraceId 链路追踪 + JSONL 5MB 自动轮转机制
 */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  checkToolboxHealth,
  initToolbox,
  invokeTool,
  listToolCatalog,
  readToolboxLogs,
  registerTool,
  summarizeToolboxLogs,
} from '../dist/toolbox/index.js'
import { findMediaTool } from '../dist/platform.js'
import { setupStatus } from '../dist/setup-center.js'

const pluginRoot = process.cwd()
const workDir = join(tmpdir(), `xiaocong-toolbox-suite-${Date.now()}`)
mkdirSync(workDir, { recursive: true })

const testLog = join(workDir, 'toolbox-logs.jsonl')
process.env.XIAOCONG_TOOLBOX_LOG = testLog

const ffmpeg = findMediaTool(pluginRoot, 'ffmpeg')
const ffprobe = findMediaTool(pluginRoot, 'ffprobe')
assert.ok(ffmpeg && existsSync(ffmpeg), `缺少 ffmpeg: ${ffmpeg}`)
assert.ok(ffprobe && existsSync(ffprobe), `缺少 ffprobe: ${ffprobe}`)

const testMp4 = join(workDir, 'sample.mp4')
const testVoice = join(workDir, 'voice.m4a')
const testBgm = join(workDir, 'bgm.m4a')

// 生成真实测试素材：3 秒 720x1280 无声视频 + 2 秒人声模拟音轨 + 3 秒 BGM 模拟音轨
execFileSync(
  ffmpeg,
  [
    '-y',
    '-f', 'lavfi', '-i', 'color=c=0x1e3a8a:s=720x1280:d=1.5:r=30',
    '-f', 'lavfi', '-i', 'color=c=0xf59e0b:s=720x1280:d=1.5:r=30',
    '-filter_complex', '[0:v][1:v]concat=n=2:v=1:a=0[v]',
    '-map', '[v]',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p',
    testMp4,
  ],
  { stdio: 'ignore' },
)
execFileSync(
  ffmpeg,
  ['-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2', '-c:a', 'aac', '-b:a', '128k', testVoice],
  { stdio: 'ignore' },
)
execFileSync(
  ffmpeg,
  ['-y', '-f', 'lavfi', '-i', 'sine=frequency=220:duration=3', '-c:a', 'aac', '-b:a', '128k', testBgm],
  { stdio: 'ignore' },
)

initToolbox({
  pluginRootDir: pluginRoot,
  findMediaTool: (name) => findMediaTool(pluginRoot, name),
  checkSetup: () => setupStatus(),
  vcFetch: async () => ({ ok: false, status: 0, error: 'mock engine offline' }),
})

const results = []
async function runCase(name, fn) {
  const t0 = Date.now()
  await fn()
  results.push({ name, ms: Date.now() - t0 })
  console.log(`  [PASS] ${name} (${Date.now() - t0}ms)`)
}

try {
  console.log('=== Xiaocong Toolbox 商用回归测试开始 ===')

  await runCase('1. 目录注册完整性（全量 18 把商用原子工具）', async () => {
    const catalog = listToolCatalog()
    const ids = new Set(catalog.map((t) => t.toolId))
    for (const expected of [
      'video.probe',
      'video.extract_frame',
      'video.analyze',
      'video.transcribe',
      'video.qc',
      'audio.mix',
      'audio.tts',
      'audio.sfx',
      'image.cover',
      'image.generate',
      'avatar.speak',
      'avatar.clone',
      'render.quick_edit',
      'render.code_anim',
      'render.styled_text',
      'research.hot',
      'research.crawl',
      'asset.manage',
    ]) {
      assert.ok(ids.has(expected), `缺少工具 ${expected}`)
    }
    const health = checkToolboxHealth()
    assert.equal(health.dependencies.ffmpeg.ok, true)
    assert.equal(health.dependencies.ffprobe.ok, true)
    assert.equal(health.tools.find((t) => t.toolId === 'video.probe')?.ready, true)
    assert.equal(health.tools.find((t) => t.toolId === 'audio.mix')?.ready, true)
  })

  await runCase('2. video.probe 真实视频探测与异常路径拦截', async () => {
    const ok = await invokeTool('video.probe', { filePath: testMp4 }, { source: 'test' })
    assert.equal(ok.ok, true)
    assert.ok(ok.traceId.startsWith('tb_'))
    assert.equal(ok.data.width, 720)
    assert.equal(ok.data.height, 1280)
    assert.equal(ok.data.orientation, 'portrait')
    assert.equal(ok.data.hasAudio, false)

    const bad = await invokeTool('video.probe', { filePath: join(workDir, 'missing.mp4') }, { source: 'test' })
    assert.equal(bad.ok, false)
    assert.equal(bad.error?.code, 'INVALID_INPUT')
  })

  await runCase('3. video.extract_frame 正常截帧 + 越界时间自动回退首帧', async () => {
    const out1 = join(workDir, 'frame1.jpg')
    const r1 = await invokeTool('video.extract_frame', { filePath: testMp4, timeSec: 1.0, outPath: out1 }, { source: 'test' })
    assert.equal(r1.ok, true)
    assert.equal(r1.fallbackUsed, false)
    assert.ok((r1.artifacts?.[0]?.sizeBytes || 0) > 1000)

    const out2 = join(workDir, 'frame-fallback.jpg')
    const r2 = await invokeTool('video.extract_frame', { filePath: testMp4, timeSec: 999, outPath: out2 }, { source: 'test' })
    assert.equal(r2.ok, true)
    assert.equal(r2.fallbackUsed, true)
    assert.equal(r2.data.timeSec, 0)
    assert.ok((r2.artifacts?.[0]?.sizeBytes || 0) > 1000)
  })

  await runCase('4. video.analyze 快速拆解 + 口播引擎离线自动降级', async () => {
    const r1 = await invokeTool('video.analyze', { filePath: testMp4, includeTranscript: false }, { source: 'test' })
    assert.equal(r1.ok, true)
    assert.equal(r1.fallbackUsed, false)
    assert.equal(r1.data.analysisSteps.length, 4)

    const r2 = await invokeTool('video.analyze', { filePath: testMp4, includeTranscript: true }, { source: 'test' })
    assert.equal(r2.ok, true)
    assert.equal(r2.fallbackUsed, true)
    assert.equal(r2.data.transcriptStatus, 'degraded')

    // 校验 parentTraceId 链路日志
    const chain = readToolboxLogs({ traceId: r2.traceId, limit: 10 })
    assert.ok(chain.some((e) => e.toolId === 'video.analyze' && e.traceId === r2.traceId))
    assert.ok(chain.some((e) => e.toolId === 'video.transcribe' && e.parentTraceId === r2.traceId))
  })

  await runCase('5. audio.mix（缺曲环境音兜底 + 人声混音 + 音画合流验证）', async () => {
    // 5a. 缺失 BGM -> 自动合成兜底环境音
    const ambientOut = join(workDir, 'ambient.m4a')
    const rAmbient = await invokeTool(
      'audio.mix',
      { mode: 'bgm_only', bgmPath: join(workDir, 'no-such-bgm.mp3'), durationSec: 5, outPath: ambientOut },
      { source: 'test' },
    )
    assert.equal(rAmbient.ok, true)
    assert.equal(rAmbient.fallbackUsed, true)
    assert.ok((rAmbient.artifacts?.[0]?.sizeBytes || 0) > 1000)

    // 5b. 真实人声 + BGM 混音
    const mixedOut = join(workDir, 'mixed.m4a')
    const rMix = await invokeTool(
      'audio.mix',
      { mode: 'voice_with_bgm', voicePath: testVoice, bgmPath: testBgm, bgmVolume: 0.16, outPath: mixedOut },
      { source: 'test' },
    )
    assert.equal(rMix.ok, true)
    assert.equal(rMix.fallbackUsed, false)
    assert.ok((rMix.artifacts?.[0]?.sizeBytes || 0) > 1000)

    // 5c. 音画合流并用 video.probe 反向验证新视频已包含音轨
    const muxOut = join(workDir, 'muxed.mp4')
    const rMux = await invokeTool(
      'audio.mix',
      { mode: 'mux', videoPath: testMp4, audioPath: mixedOut, outPath: muxOut },
      { source: 'test' },
    )
    assert.equal(rMux.ok, true)
    const probed = await invokeTool('video.probe', { filePath: muxOut }, { source: 'test' })
    assert.equal(probed.ok, true)
    assert.equal(probed.data.hasAudio, true)
  })

  await runCase('6. image.cover 云端生图不可用自动降级视频截帧封面', async () => {
    const coverOut = join(workDir, 'cover.png')
    const rCover = await invokeTool(
      'image.cover',
      { prompt: '极简科技感封面，上方留白', videoPath: testMp4, timeSec: 1.0, outPath: coverOut },
      { source: 'test' },
    )
    assert.equal(rCover.ok, true)
    assert.equal(rCover.fallbackUsed, true)
    assert.equal(rCover.data.source, 'video_frame_fallback')
    assert.ok((rCover.artifacts?.[0]?.sizeBytes || 0) > 1000)
  })

  await runCase('7. audio.tts 网关未配置 Fail-Fast 拦截', async () => {
    const r = await invokeTool(
      'audio.tts',
      { text: '这是一段测试口播文案', voiceId: 'preset_zh_female' },
      { source: 'test' },
    )
    assert.equal(r.ok, false)
    assert.equal(r.error?.code, 'DEPENDENCY_MISSING')
  })

  await runCase('8. 商用产物完整性守卫（拦截 0 字节坏文件）', async () => {
    const emptyFile = join(workDir, 'empty.dat')
    writeFileSync(emptyFile, '')
    registerTool({
      toolId: 'test.broken_artifact',
      name: '测试坏产物工具',
      category: 'video',
      version: '0.0.1',
      description: '故意产出 0 字节文件以验证守卫',
      requires: [],
      inputSchema: {},
      validate: () => ({ ok: true, value: {} }),
      execute: async () => ({
        data: { claimed: true },
        artifacts: [{ kind: 'file', path: emptyFile, label: '空文件' }],
      }),
    })
    const r = await invokeTool('test.broken_artifact', {}, { source: 'test' })
    assert.equal(r.ok, false)
    assert.equal(r.error?.code, 'ARTIFACT_INVALID')
  })

  await runCase('9. 日志统计与自动轮转验证', async () => {
    const stats = summarizeToolboxLogs()
    assert.ok(stats['video.probe'].calls >= 3)
    assert.ok(stats['audio.mix'].calls >= 3)

    // 触发低阈值轮转测试
    process.env.XIAOCONG_TOOLBOX_LOG_MAX_BYTES = '1024'
    await invokeTool('video.probe', { filePath: testMp4 }, { source: 'test' })
    const rotated = testLog.replace(/\.jsonl$/, '.1.jsonl')
    assert.ok(existsSync(rotated), '日志超过阈值后应自动轮转生成 .1.jsonl')
  })

  await runCase('10. 12 项商用环境巡检（真机试跑、磁盘空间、网关、代码动画、发布账号、影响映射）', async () => {
    const st = setupStatus({ gateway: { baseUrl: 'https://api.example.com', hasToken: false } })
    assert.equal(st.total, 12)
    const keys = new Set(st.items.map((i) => i.key))
    for (const k of ['ffmpeg', 'engine', 'code_anim', 'gateway', 'data', 'publish_accounts']) {
      assert.ok(keys.has(k), `缺少巡检项 ${k}`)
    }
    const pubAcc = st.items.find((i) => i.key === 'publish_accounts')
    assert.ok(pubAcc && typeof pubAcc.ok === 'boolean' && pubAcc.plugin?.includes('publish-studio'))
    const ff = st.items.find((i) => i.key === 'ffmpeg')
    assert.equal(ff?.ok, true)
    assert.ok(ff?.detail.includes('验证可执行'))
    const dataItem = st.items.find((i) => i.key === 'data')
    assert.ok(typeof dataItem?.freeDiskGb === 'number' && dataItem.freeDiskGb > 0)
    const gw = st.items.find((i) => i.key === 'gateway')
    assert.equal(gw?.ok, false)
    assert.ok(Array.isArray(gw?.affectsTools) && gw.affectsTools.includes('audio.tts'))
    for (const item of st.items) {
      assert.ok(item.plugin, `${item.key} 缺少 plugin 归属标注`)
      assert.ok(Array.isArray(item.affectsTools) && item.affectsTools.length > 0, `${item.key} 缺少 affectsTools 影响映射`)
    }
  })

  await runCase('11. video.qc 引擎离线自动降级 FFprobe 基础质检', async () => {
    const r = await invokeTool(
      'video.qc',
      { filePath: testMp4, expectedDurationSec: 3, requireAudio: true },
      { source: 'test' },
    )
    assert.equal(r.ok, true)
    assert.equal(r.fallbackUsed, true)
    assert.equal(r.data.mode, 'ffprobe_fallback_qc')
    assert.equal(r.data.verdict, 'warn')
    assert.ok(r.data.checks.length >= 3)
  })

  await runCase('12. avatar.speak 网关未配置拦截 + 模拟提交返回 taskId', async () => {
    const fail = await invokeTool('avatar.speak', { text: '你好，我是数字人测试口播' }, { source: 'test' })
    assert.equal(fail.ok, false)
    assert.equal(fail.error?.code, 'DEPENDENCY_MISSING')

    const ok = await invokeTool(
      'avatar.speak',
      { text: '你好，我是数字人测试口播', wait: false },
      {
        source: 'test',
        runtimeOverride: {
          digitalHumanRequest: async () => ({ task_id: 'dh_mock_task_001' }),
        },
      },
    )
    assert.equal(ok.ok, true)
    assert.equal(ok.data.taskId, 'dh_mock_task_001')
    assert.equal(ok.data.status, 'submitted')
  })

  await runCase('13. render.quick_edit 缺失素材前置拦截 + 正常提交校验', async () => {
    const bad = await invokeTool(
      'render.quick_edit',
      { action: 'render', payload: { paths: [join(workDir, 'not-exists.mp4')] } },
      { source: 'test' },
    )
    assert.equal(bad.ok, false)
    assert.equal(bad.error?.code, 'INVALID_INPUT')

    const ok = await invokeTool(
      'render.quick_edit',
      { action: 'render', payload: { paths: [testMp4], title: 'smoke' } },
      {
        source: 'test',
        runtimeOverride: {
          vcFetch: async () => ({ ok: true, status: 200, data: { success: true, task_id: 'ren_mock_01', status: 'queued' } }),
        },
      },
    )
    assert.equal(ok.ok, true)
    assert.equal(ok.data.taskId, 'ren_mock_01')
  })

  await runCase('14. render.code_anim 真实检索 342 套风格库并读取 K39 规范', async () => {
    const listed = await invokeTool('render.code_anim', { action: 'list', limit: 10 }, { source: 'test' })
    assert.equal(listed.ok, true)
    assert.ok(listed.data.total >= 300, `期望 >=300 套风格，实得 ${listed.data.total}`)

    const style = await invokeTool('render.code_anim', { action: 'get', styleId: 'K39' }, { source: 'test' })
    assert.equal(style.ok, true)
    assert.ok(style.data.style)
  })

  await runCase('15. audio.sfx 音效表查询与氛围找曲兜底', async () => {
    const sfx = await invokeTool('audio.sfx', { action: 'list_sfx' }, { source: 'test' })
    assert.equal(sfx.ok, true)
    assert.ok(sfx.data.count >= 1)

    const bgm = await invokeTool('audio.sfx', { action: 'find_music', query: '一个不存在的风格词xyz' }, { source: 'test' })
    assert.equal(bgm.ok, true)
    assert.equal(bgm.fallbackUsed, true)
  })

  await runCase('16. image.generate & avatar.clone 网关拦截与校验', async () => {
    const imgFail = await invokeTool('image.generate', { prompt: '现代简约桌面' }, { source: 'test' })
    assert.equal(imgFail.ok, false)
    assert.equal(imgFail.error?.code, 'DEPENDENCY_MISSING')

    const cloneBad = await invokeTool('avatar.clone', { kind: 'voice', name: '测试音色', sampleUrl: 'not-a-url' }, { source: 'test' })
    assert.equal(cloneBad.ok, false)
    assert.equal(cloneBad.error?.code, 'INVALID_INPUT')
  })

  await runCase('17. render.styled_text 花字预设查询', async () => {
    const r = await invokeTool('render.styled_text', { action: 'list_styles' }, { source: 'test' })
    assert.equal(r.ok, true)
    assert.ok(r.data.styles)
  })

  await runCase('18. research.hot / research.crawl / asset.manage 联测', async () => {
    const hot = await invokeTool('research.hot', { action: 'douyin_index_status' }, { source: 'test' })
    assert.equal(hot.ok, true)

    const crawl = await invokeTool('research.crawl', { action: 'check_platform', platform: '抖音' }, { source: 'test' })
    assert.equal(crawl.ok, true)
    assert.equal(crawl.data.platform, 'dy')

    const assets = await invokeTool('asset.manage', { action: 'list', category: 'music' }, { source: 'test' })
    assert.equal(assets.ok, true)
    assert.equal(assets.data.category, 'music')
  })

  await runCase('19. research.crawl 平台下载/搜索/状态/取消原子动作校验', async () => {
    const cap = await invokeTool('research.crawl', { action: 'capability' }, { source: 'test' })
    assert.equal(cap.ok, true)
    assert.ok(cap.data.raw)

    const status = await invokeTool('research.crawl', { action: 'download_status', spaceId: 'default' }, { source: 'test' })
    assert.equal(status.ok, true)
    assert.ok(Array.isArray(status.data.raw?.tasks))

    const badDl = await invokeTool('research.crawl', { action: 'download' }, { source: 'test' })
    assert.equal(badDl.ok, false)
    assert.equal(badDl.error?.code, 'INVALID_INPUT')

    const badSearch = await invokeTool('research.crawl', { action: 'search' }, { source: 'test' })
    assert.equal(badSearch.ok, false)
    assert.equal(badSearch.error?.code, 'INVALID_INPUT')
  })

  console.log(`\n=== ALL ${results.length} COMMERCIAL TOOLBOX TESTS PASSED ===`)
} finally {
  rmSync(workDir, { recursive: true, force: true })
}
