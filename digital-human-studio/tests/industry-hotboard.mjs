import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const pluginRoot = fileURLToPath(new URL('..', import.meta.url))
const isolatedHome = mkdtempSync(join(tmpdir(), 'xdh-hotboard-'))
process.env.HOME = isolatedHome
process.env.USERPROFILE = isolatedHome

const m = await import(pathToFileURL(join(pluginRoot, 'dist/industry-hotboard.js')).href)

{
  const preview = m.resolveIndustryHotboardQuery({})
  assert.equal(preview.usedFallback, true)
  assert.equal(preview.source, 'fallback')
  assert.equal(preview.query, '装修 瓷砖')
}

{
  const preview = m.resolveIndustryHotboardQuery({
    spaceName: '杭州岩板店',
    brief: { identity: '城西瓷砖店', business: '岩板、卫生间翻新', audience: '装修业主' },
  })
  assert.equal(preview.usedFallback, false)
  assert.equal(preview.source, 'brief')
  assert.ok(preview.parts.includes('岩板') || preview.query.includes('岩板'))
  assert.ok(preview.parts.includes('卫生间翻新') || preview.query.includes('卫生间翻新') || preview.query.includes('瓷砖'))
}

{
  const preview = m.resolveIndustryHotboardQuery({
    brief: { keywords: '家政,保洁 #收纳' },
  })
  assert.equal(preview.usedFallback, false)
  assert.equal(preview.source, 'brief')
  assert.deepEqual(preview.parts, ['家政', '保洁', '收纳'])
}

{
  const plan = m.fallbackIndustryTopicPlan({
    identity: '做小程序开发的技术负责人',
    business: '帮个体商家搭自己的小程序',
    audience: '常州本地个体户',
    keywords: '小程序开发,常州,自己的小程序',
    pains: '模板小程序改字还要加钱 / 做出来没人用',
  }, '常州小程序')
  assert.equal(plan.source, 'fallback')
  assert.ok(plan.directions.length >= 4)
  assert.ok(plan.directions.some((item) => item.title.includes('模板')))
  assert.ok(plan.directions.every((item) => item.query && item.keywords.length))
}

{
  const plan = m.normalizeIndustryTopicPlan({
    directions: [
      { title: '模板小程序为什么第二年就废了', angle: '击中续费痛点', query: '小程序 模板 收费', keywords: ['小程序', '模板'], platforms: ['dy'] },
      { title: '小程序做完没人用', angle: '击中获客痛点', query: '小程序 没人用 引流', keywords: ['小程序', '引流'], platforms: ['xhs'] },
      { title: '自己的小程序和平台店铺区别', angle: '建立专业信任', query: '自己的小程序 平台 区别', keywords: ['小程序', '平台'], platforms: ['dy', 'xhs'] },
    ],
  }, {}, '常州小程序')
  assert.equal(plan.source, 'ai')
  assert.equal(plan.directions.length, 3)
  assert.deepEqual(plan.directions[0].platforms, ['dy'])
}

{
  const preview = m.resolveIndustryHotboardQuery({
    brief: { business: '全屋定制' },
    override: '门窗 铝门窗',
  })
  assert.equal(preview.source, 'override')
  assert.equal(preview.query, '门窗 铝门窗')
}

{
  const ranked = m.rankIndustrySampleHits([
    { title: '低赞', likedCount: '2', commentCount: '0', sourceKind: 'keyword_search' },
    { title: '高赞', likedCount: '88', commentCount: '12', sourceKind: 'keyword_search', url: 'https://www.xiaohongshu.com/explore/1' },
  ])
  assert.equal(ranked[0].title, '高赞')
  assert.equal(ranked[0].rank, 1)
  assert.equal(ranked[0].sourceKind, 'keyword_search')
}

{
  const ranked = m.rankIndustrySampleHits([
    { title: '中文计数', likedCount: '1.2万', commentCount: '300', sourceKind: 'keyword_search' },
    { title: '普通数字', likedCount: '9000', commentCount: '0', sourceKind: 'keyword_search' },
  ])
  assert.equal(ranked[0].title, '中文计数')
  assert.equal(ranked[0].engagementScore, 12300)
}

{
  const ranked = m.rankIndustrySampleHits([
    ...Array.from({ length: 11 }, (_, i) => ({
      title: `低互动 ${i}`,
      likedCount: '1',
      commentCount: '0',
      sourceKind: 'keyword_search',
    })),
    { title: '第 12 条爆款', likedCount: '9.9万', commentCount: '0', sourceKind: 'keyword_search' },
  ])
  assert.equal(ranked.length, 10)
  assert.equal(ranked[0].title, '第 12 条爆款')
}

{
  const spaceId = 'co-hotboard01'
  const board = {
    version: 1,
    spaceId,
    query: '瓷砖',
    parts: ['瓷砖'],
    usedFallback: false,
    source: 'brief',
    platform: 'xhs',
    collectedAt: Date.now(),
    officialHotSearch: false,
    sourceKind: 'keyword_search',
    sortNote: '小红书搜索默认按最热排（popularity_descending）',
    hits: [{ rank: 1, title: '岩板', engagementScore: 9, sourceKind: 'keyword_search' }],
  }
  m.saveIndustryHotboard(spaceId, board)
  const loaded = m.loadIndustryHotboard(spaceId)
  assert.equal(loaded?.query, '瓷砖')
  assert.equal(loaded?.officialHotSearch, false)
  assert.equal(loaded?.hits[0].title, '岩板')

  const dyBoard = {
    ...board,
    platform: 'dy',
    query: '抖音搜索词',
    sortNote: '抖音搜索按关键词匹配',
    collectedAt: Date.now() + 1,
  }
  m.saveIndustryHotboard(spaceId, dyBoard)
  assert.equal(m.loadIndustryHotboard(spaceId, 'xhs')?.query, '瓷砖')
  assert.equal(m.loadIndustryHotboard(spaceId, 'dy')?.query, '抖音搜索词')
  assert.equal(m.loadIndustryHotboard(spaceId, 'xhs')?.platform, 'xhs')
}

{
  const cap = m.industryHotboardCapability()
  assert.equal(cap.industryHotBoard.wiredInPlugin, true)
  assert.equal(cap.industryHotBoard.officialHotSearch, false)
  assert.equal(cap.industryHotBoard.defaultPlatform, 'xhs')
  assert.equal(cap.industryHotBoard.crawlerType, 'search')
}

const detectedRoot = join(process.env.HOME === isolatedHome ? '/Users/jiacong/Desktop/开发文件/MediaCrawler' : '', '')
const mcRoot = '/Users/jiacong/Desktop/开发文件/MediaCrawler'
const python = join(mcRoot, '.venv/bin/python')
const fakeRunner = async (plan) => {
  assert.equal(plan.mode, 'search')
  assert.equal(plan.argv[plan.argv.indexOf('--type') + 1], 'search')
  assert.equal(plan.argv[plan.argv.indexOf('--platform') + 1], 'xhs')
  mkdirSync(plan.saveDataPath, { recursive: true })
  writeFileSync(
    join(plan.saveDataPath, 'hits.jsonl'),
    JSON.stringify({
      aweme_id: 'note-1',
      title: '岩板卫生间',
      liked_count: '66',
      comment_count: '8',
      aweme_url: 'https://www.xiaohongshu.com/explore/note-1',
    }) + '\n',
  )
  return { exitCode: 0, stdout: 'ok', stderr: '', timedOut: false, mock: true }
}

const run = await m.runIndustryHotboard({
  spaceId: 'co-hotboard02',
  spaceName: '岩板店',
  brief: { business: '岩板瓷砖' },
  pluginConfig: {
    mediaCrawlerRoot: mcRoot,
    mediaCrawlerPython: python,
    mediaCrawlerEnabled: true,
    mediaCrawlerTimeoutMs: 60000,
  },
  runner: fakeRunner,
})
assert.equal(run.success, true, run.task?.error)
assert.equal(run.preview.source, 'brief')
assert.equal(run.board?.officialHotSearch, false)
assert.equal(run.board?.platform, 'xhs')
assert.equal(run.board?.hits[0].title, '岩板卫生间')
assert.equal(run.task.sourceKind, 'keyword_search')

void detectedRoot
console.log('PASS: industry-hotboard keywords/rank/snapshot/search')
rmSync(isolatedHome, { recursive: true, force: true })
