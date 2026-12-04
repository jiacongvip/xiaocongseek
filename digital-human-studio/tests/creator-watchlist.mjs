import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const pluginRoot = fileURLToPath(new URL('..', import.meta.url))
const isolatedHome = mkdtempSync(join(tmpdir(), 'xdh-watchlist-'))
process.env.HOME = isolatedHome
process.env.USERPROFILE = isolatedHome

const adapter = await import(pathToFileURL(join(pluginRoot, 'dist/mediacrawler-adapter.js')).href)
const watchlist = await import(pathToFileURL(join(pluginRoot, 'dist/creator-watchlist.js')).href)

{
  assert.throws(() => adapter.normalizeCreatorProfileUrl('file:///etc/passwd'), /http/i)
  assert.throws(() => adapter.normalizeCreatorProfileUrl('https://example.com/user/1'), /抖音|小红书/i)
  assert.equal(
    adapter.normalizeCreatorProfileUrl('https://www.douyin.com/user/MS4wLjABAAAAexample'),
    'https://www.douyin.com/user/MS4wLjABAAAAexample',
  )
}

{
  const plan = adapter.buildMcSearchCliPlan({
    root: join(pluginRoot, 'vendor/media-crawler'),
    python: join(pluginRoot, 'vendor/venv/bin/python'),
    platform: 'dy',
    keywords: '自*',
    creatorUrl: 'https://www.douyin.com/user/MS4wLjABAAAAexample',
    saveDataPath: join(isolatedHome, 'mediacrawler-jobs', 'test', 'out'),
    cookieFile: '/tmp/dy-cookie.json',
  })
  assert.equal(plan.mode, 'creator')
  assert.ok(plan.argv.includes('--type'))
  assert.equal(plan.argv[plan.argv.indexOf('--type') + 1], 'creator')
  assert.ok(plan.argv.includes('--creator_id'))
  adapter.assertSafeCliPlan(plan, join(pluginRoot, 'vendor/media-crawler'))
}

{
  const added = watchlist.addWatchedCreator('default', {
    name: '自*',
    platform: 'dy',
    sampleTitle: '一条样本',
    sampleUrl: 'https://www.douyin.com/video/1',
  })
  const result = await watchlist.syncWatchedCreator({
    spaceId: 'default',
    creatorId: added.creator.id,
    pluginConfig: {
      mediaCrawlerRoot: join(pluginRoot, 'vendor/media-crawler'),
      mediaCrawlerPython: join(pluginRoot, 'vendor/venv/bin/python'),
      mediaCrawlerEnabled: true,
      mediaCrawlerTimeoutMs: 1000,
    },
  })
  assert.equal(result.success, false)
  assert.equal(result.code, 'creator_profile_required')
  assert.match(String(result.error), /打码|主页链接/)
}

rmSync(isolatedHome, { recursive: true, force: true })
console.log('creator-watchlist tests passed')
