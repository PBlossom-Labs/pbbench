'use strict'
const assert = require('node:assert/strict')
const { test } = require('node:test')
const path = require('node:path')
const fs = require('node:fs')
const os = require('node:os')
const { Budget, openaiProvider } = require('../../core/provider.cjs')
const { ask, papers, split } = require('./lib/papers-v05.cjs')
const { checkAnswerRecord } = require('./lib/v05.cjs')

const qs = [...'ABC'].flatMap(l => Array.from({ length: 20 }, (_, i) =>
  ({ id: '5' + l + String(i + 1).padStart(2, '0'), level: '半盘' })))
const sets = papers(qs, (items, part, options) => {
  assert.equal(part, null)
  assert.equal(options.perReply, 20)
  return items.map(q => q.id).join(',')
})
function reply(ids) {
  const decl = '体=上乾金｜用=下坤土｜本=生体｜体互=比和｜用互=比和｜变=体克｜四令=相囚休旺｜方向=顺｜走势=一路顺｜应期=一周'
  return ids.map(id => '【' + id + '】\n【断语】\n测试\n【读盘声明】\n' + decl).join('\n') + '\n【全部答完】'
}

test('B C A 合卷拒绝漏题、重复、错序、跨卷和截断', () => {
  assert.deepEqual(sets.map(s => s.letter), ['B', 'C', 'A'])
  assert.throws(() => papers(qs.slice(1)))
  const { text, questions } = sets[0]
  const ids = text.split(',')
  assert.equal(split(reply(ids), questions).length, 20)
  for (const bad of [ids.slice(1), ids.concat(ids[0]), ids.slice().reverse(), ids.map(id => id.replace('B', 'C'))]) {
    assert.throws(() => split(reply(bad), questions))
  }
  assert.throws(() => split(reply(ids).replace('【全部答完】', ''), questions))
})

test('离线模拟 API：独立上下文，断线续跑，校验原卷和分题结果', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pbb-paper-'))
  const original = global.fetch
  t.after(() => { global.fetch = original; fs.rmSync(dir, { recursive: true, force: true }) })
  const keyFile = path.join(dir, 'test.key')
  fs.writeFileSync(keyFile, 'dummy')
  const provider = openaiProvider({ baseUrl: 'https://example.invalid', model: 'deepseek-v4-pro', keyFile, allowPaid: true })
  const calls = []
  global.fetch = async (_, { body }) => {
    const req = JSON.parse(body)
    assert.equal(req.max_tokens, 131072)
    assert.equal(req.reasoning_effort, 'high')
    assert.equal(req.thinking.type, 'enabled')
    assert.deepEqual(req.messages.map(x => x.role), ['system', 'user'])
    const ids = req.messages[1].content.split(',')
    calls.push(ids[0])
    if (calls.length === 2) throw Error('断线')
    return { ok: true, text: async () => JSON.stringify({ choices: [{ message: { content: reply(ids) }, finish_reason: 'stop' }] }) }
  }
  const options = { maxTokens: 131072, reasoningEffort: 'high' }
  const run = () => ask({ dir, system: 'T', provider, budget: new Budget(), sets, options })
  await assert.rejects(run, /断线/)
  const file = path.join(dir, 'answers/T/5B01__r1.json')
  fs.unlinkSync(file)
  await run()
  await run()
  assert.deepEqual(calls, ['5B01', '5C01', '5C01', '5A01'])
  assert.equal(fs.readdirSync(path.dirname(file)).length, 60)
  assert.deepEqual(checkAnswerRecord(JSON.parse(fs.readFileSync(file)).answerRecord), [])
  options.maxTokens++
  await assert.rejects(run, /记录不一致/)
  assert.equal(calls.length, 4)
})
