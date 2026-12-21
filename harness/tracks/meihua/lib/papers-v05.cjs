'use strict'

const fs = require('node:fs')
const path = require('node:path')
const { sha256: hash, bjNow } = require('./v05.cjs')
const { callWithBudget } = require('../../../core/provider.cjs')
const { recoverShort } = require('./paste.cjs')

const systemPrompt = '你是一名答卷人。用户消息是一份完整的考卷，照卷面要求作答。\n'

// API 和手动出卷共用同一份正文，卷名只出现在文件名里。
function papers(qs, render) {
  const byId = new Map(qs.map(q => [q.id, q]))
  if (qs.length !== 60 || byId.size !== 60) throw Error('v0.5 正式卷需要 60 个不同的题号')
  return ['B', 'C', 'A'].map(letter => {
    const questions = Array.from({ length: 20 }, (_, i) => {
      const id = '5' + letter + String(i + 1).padStart(2, '0')
      const q = byId.get(id)
      if (!q || q.turn2) throw Error('v0.5 试题缺失或轮数不符：' + id)
      return q
    })
    const text = render(questions, null, { format: 'web-short', perReply: 20, version: 'v0.5' })
    return { letter, questions, text }
  })
}

function split(text, questions) {
  const chunks = text.trim().split(/【(5[ABC]\d\d)】/)
  if (chunks.length !== 41 || text.split('【全部答完】').length !== 2 || !text.trimEnd().endsWith('【全部答完】')) {
    throw Error('整卷缺少题号、题号重复或没有交卷标记')
  }
  return questions.map(({ id }, i) => {
    if (chunks[2 * i + 1] !== id) throw Error('题号或顺序不符：' + id)
    const answer = recoverShort(chunks[2 * i + 2].replace('【全部答完】', ''), { bodyWithoutLabel: true })
    if (!answer.ok) throw Error(id + '：' + answer.problems.join('、'))
    return { id, text: answer.text, fixes: answer.fixes }
  })
}

function save(file, value) {
  const tmp = file + '.' + process.pid + '.tmp'
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n')
  fs.renameSync(tmp, file)
}

async function ask({ dir, system, provider, budget, sets, condition, options }) {
  const store = path.join(dir, 'papers', system)
  const out = path.join(dir, 'answers', system)
  for (const d of [store, out]) fs.mkdirSync(d, { recursive: true })
  // 先检查所有已落盘的卷。参数、题面或原始回复不一致时不再扣费。
  const plans = sets.map(({ letter, questions, text }) => {
    const file = path.join(store, letter + '.json')
    const messages = [{ role: 'system', content: systemPrompt }, { role: 'user', content: text }]
    const signature = hash(JSON.stringify([provider.name, provider.model, messages, options, condition]))
    const cached = fs.existsSync(file) && JSON.parse(fs.readFileSync(file, 'utf8'))
    if (cached && (cached.signature !== signature || hash(cached.text) !== cached.sha256)) throw Error(letter + ' 卷记录不一致，请检查原始结果或换 run')
    const target = id => path.join(out, id + '__r1.json')
    for (const q of questions) {
      if (fs.existsSync(target(q.id)) && (!cached || JSON.parse(fs.readFileSync(target(q.id))).paperHash !== cached.sha256)) {
        throw Error(q.id + ' 已有其他作答，请换 run')
      }
    }
    return { file, letter, questions, messages, signature, cached, target }
  })
  for (const { cached } of plans) if (cached) budget.add(cached.tokensIn, cached.tokensOut)
  for (const { file, letter, questions, messages, signature, cached, target } of plans) {
    let record = cached
    if (!cached) {
      const start = new Date().toISOString()
      const reply = await callWithBudget(provider, budget, messages, { ...options, meta: { kind: 'answer', id: letter } })
      record = { ...reply, signature, options, model: provider.model, start, end: new Date().toISOString(), sha256: hash(reply.text) }
      save(file, record)
    }
    if (record.raw?.finish_reason && record.raw.finish_reason !== 'stop') throw Error(letter + ' 卷未正常结束，请检查 ' + file)
    const answers = split(record.text, questions)
    for (const [i, answer] of answers.entries()) {
      const q = questions[i]
      const result = {
        ...answer, set: 'exam', repeat: 1, system, condition, level: q.level, format: 'web-short', rounds: 1,
        provider: provider.name, model: provider.model, time: record.start, answerCondition: 'API 合卷',
        boardSource: 'PB boardText（带应期单位）', boardHasUnit: true,
        paper: letter, paperHash: record.sha256, answerRecord: {
          model_id: record.raw?.model || provider.model, answer_started_at: bjNow(new Date(record.start)),
          answer_finished_at: bjNow(new Date(record.end)), thinking_level: options.reasoningEffort || 'default'
        }
      }
      const output = target(q.id)
      if (!fs.existsSync(output)) save(output, result)
      else if (JSON.stringify(JSON.parse(fs.readFileSync(output))) !== JSON.stringify(result)) throw Error('分题记录不一致：' + q.id)
    }
  }
}

module.exports = { ask, papers, split }
