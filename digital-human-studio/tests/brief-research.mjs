import assert from 'node:assert/strict'
import { emptyClientBrief } from '../dist/spaces.js'
import {
  bingHits,
  briefResearchPrompts,
  coreName,
  draftFromSeed,
  intakeError,
  modelFromAgent,
  normalizeBriefResearch,
  normalizeSite,
} from '../dist/brief-research.js'
import { usableModel } from '../dist/work-copy.js'

assert.equal(intakeError({ person: '', business: '做门窗', website: '', brand: '青竹' }), '先要知道客户怎么称呼')
assert.equal(intakeError({ person: '林晓', business: '', website: 'qingzhu.cn', brand: '' }), '先要知道他是做什么的')
assert.equal(intakeError({ person: '林晓', business: '做门窗', website: '', brand: '' }), '再给公司官网，或者品牌名')
assert.equal(intakeError({ person: '林晓', business: '做门窗', website: '', brand: '青竹' }), '')
assert.equal(normalizeSite('qingzhu.cn'), 'https://qingzhu.cn/')
assert.equal(normalizeSite('javascript:alert(1)'), '')
assert.equal(normalizeSite('常州青竹文化传播有限公司'), '')
assert.equal(coreName('常州青竹文化传媒有限公司'), '青竹')
assert.equal(coreName('常州青竹文化传播有限公司'), '青竹')
const hits = bingHits('<div class="b_algo"><h2><a href="https://example.com/a">青竹</a><p>做门窗</p></h2></div><div class="b_algo"><h2><a href="https://www.bing.com/x">常州</a></h2></div>')
assert.equal(hits.length, 1)
assert.equal(hits[0].title, '青竹')
assert.equal(hits[0].url, 'https://example.com/a')
assert.equal(usableModel('deepseek-flash'), 'DeepSeek-V4.1-Flash-1017')
assert.equal(usableModel('DeepSeek-V4.1-Flash-1017'), 'DeepSeek-V4.1-Flash-1017')
assert.deepEqual(modelFromAgent({ model: { current: () => ({ provider: 'newapi', model: 'deepseek-flash' }) } }), {
  provider: 'newapi',
  model: 'DeepSeek-V4.1-Flash-1017',
})

const fallback = draftFromSeed(
  { person: '林老板', business: '帮客户做门窗', website: '常州青竹文化传播有限公司', brand: '南山商场' },
  '网上这次没查成（查询接口暂时连不上）。',
)
assert.equal(fallback.success, true)
assert.equal(fallback.draft.identity, '林老板')
assert.match(fallback.draft.brand, /南山商场/)
assert.match(fallback.draft.brand, /常州青竹文化传播有限公司/)
assert.match(fallback.report, /对谁说/)
assert.match(fallback.report, /你看这样写进档案行不行/)
assert.doesNotMatch(fallback.report, /没把握/)
assert.doesNotMatch(fallback.report, /没给网址/)
assert.match(fallback.confirm, /不要再追问/)

const parsed = normalizeBriefResearch({
  report: '他做门窗。价格没查到。',
  identity: '林晓',
  business: '门窗安装',
  brand: '青竹',
  pains: '',
  proof: '编造的案例',
  missing: '没查到价格',
})
assert.equal(parsed.report, '他做门窗。价格没查到。')
assert.equal(parsed.draft.identity, '林晓')
assert.equal(parsed.draft.pains, undefined)
assert.equal(parsed.missing, '没查到价格')

const prompts = briefResearchPrompts({
  spaceName: '默认',
  brief: emptyClientBrief(),
  seed: { person: '林晓', business: '做门窗', website: 'qingzhu.cn', brand: '青竹' },
  facts: '搜索没有结果',
})
assert.match(prompts.system, /给客户看/)
assert.match(prompts.system, /不要编/)
assert.doesNotMatch(prompts.system, /没查到/)
assert.match(prompts.user, /林晓/)
assert.match(prompts.user, /https:\/\/qingzhu.cn\//)

console.log('PASS: brief research')
