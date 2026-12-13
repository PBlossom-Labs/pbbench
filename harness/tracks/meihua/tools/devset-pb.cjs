#!/usr/bin/env node
// PBlossom Bench（PBB）梅花分项（需要 PB 源码）：用 PB 给开发集逐题排盘：读 DEV-SET.md 的“题目一览”表（编号、报数、起卦时刻），
// 输出每题的卦码与 PB 算出的读盘标准答案（体用、各层关系、四令五态、分数、档次、走势），
// 并列出与手算档次不同的题。用法：node harness/tracks/meihua/tools/devset-pb.cjs [DEV-SET.md] > PB-VALUES.md
'use strict'
const fs = require('fs')
const path = require('path')
global.wx = global.wx || { base64ToArrayBuffer: (b) => { const x = Buffer.from(b, 'base64'); return x.buffer.slice(x.byteOffset, x.byteOffset + x.length) } }
if (!process.env.PBB_PB_REPO) { console.error('需要 PBB_PB_REPO（PB 源码仓库根目录）'); process.exit(2) }
const U = path.join(path.resolve(process.env.PBB_PB_REPO), 'miniprogram', 'utils')
require(path.join(U, 'features.js')).SHOW_VERDICT = true
const castCode = require(path.join(U, 'cast-code.js'))
const div = require(path.join(U, 'divination.js'))
const { stateOf, relation, TRIGRAM_ELEMENT } = require(path.join(U, 'meihua-score.js'))
const cal = require(path.join(U, 'calendar.js'))

const src = process.argv[2] || path.join(require('../../../core/paths.cjs').trackDir('meihua'), 'DEV-SET.md')
const rows = fs.readFileSync(src, 'utf8').split('\n')
  .map((l) => l.split('|').map((s) => s.trim()))
  .filter((c) => /^[A-Z]\d\d$/.test(c[1] || '') && /^\d+-\d+-\d+$/.test(c[4] || ''))
  .map((c) => ({ id: c[1], kind: c[2], gua: c[3], nums: c[4].split('-').map(Number), when: c[5], hand: c[7] }))

function solve(q) {
  const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(q.when)
  const t = { y: +m[1], mo: +m[2], d: +m[3], h: +m[4], mi: +m[5], s: 0 }
  const cast = { method: 'meihua', time: t, numbers: q.nums }
  const code = castCode.encode(cast, { identity: true })
  const input = castCode.toInput(castCode.decode(code).cast)
  const r = div.decorateResult(Object.assign(div.performDivination(input.nums, input.wallMs), { viewedAt: input.wallMs }))
  const [ben, bian, hu] = r.cards
  const c = r.conclusion
  const tiUpper = ben.lines[1] && ben.lines[1].roleLabel === '体'
  const tiEl = ben.tiElement
  const ling = {}
  ;(ben.lingData || []).forEach((l) => { ling[l.label] = l.element })
  const seasons = ['年', '月', '日', '时'].map((k) => `${k}${stateOf(ling[k], tiEl)}`).join(' ')
  const rows2 = hu.huDetail.rows
  const bianYong = tiUpper ? bian.lowerName : bian.upperName
  return {
    id: q.id, code: castCode.format(code), ganzhi: r.ganzhiText,
    ben: ben.name, hu: `${hu.name}${c.fromBian ? '（取变卦）' : ''}`, bian: bian.name, yao: c.yao ? c.yao.name : '',
    yaoWords: c.yao ? c.yao.words : '',
    ti: `${tiUpper ? '上' : '下'}${ben.tiName}${tiEl}`, yong: `${tiUpper ? '下' : '上'}${ben.yongName}${ben.yongElement}`,
    rel: [relation(ben.yongElement, tiEl), relation(TRIGRAM_ELEMENT[rows2[0].name], tiEl), relation(TRIGRAM_ELEMENT[rows2[1].name], tiEl), relation(TRIGRAM_ELEMENT[bianYong], tiEl)],
    huTiYong: `体互${rows2[0].name} 用互${rows2[1].name}`, bianYong,
    seasons, score: c.score, grade: c.grade, trend: c.trend,
    stages: c.stages.map((s) => s.scoreText).join(' / '),
    hand: q.hand,
  }
}

const out = rows.map((q) => { try { return solve(q) } catch (e) { return { id: q.id, error: e.message, hand: q.hand } } })
const DIRS = { 大顺: '顺', 顺: '顺', 平: '平', 滞: '阻', 蹇: '阻' }
const lines = []
lines.push('# 开发集 · PB 实算值', '', `由 harness/tracks/meihua/tools/devset-pb.cjs 生成（${new Date().toISOString().slice(0, 10)}），读 DEV-SET.md 的题目一览。以本表为准替换 DEV-SET 的手算值。`, '')
lines.push('关系一栏依次为：本卦用对体 / 体互对体 / 用互对体 / 变卦用对体（生体 比和 体克 体泄 克体）。分段为现状 / 过程 / 结果。', '')
lines.push('| 编号 | 卦码（身份码） | 本卦 / 互卦 / 变卦 | 动爻 · 断辞 | 体 · 用 | 关系 | 互卦体用 | 四令 | 分段 | 总分 | 档次 | 走势 | 手算 | 变化 |')
lines.push('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|')
for (const o of out) {
  if (o.error) { lines.push(`| ${o.id} | 出错：${o.error} |||||||||||| ${o.hand} | |`); continue }
  const handGrade = (o.hand || '').split('/')[0].trim()
  const changed = handGrade && handGrade !== o.grade ? (DIRS[handGrade] !== DIRS[o.grade] ? '**方向变**' : '档次变') : ''
  lines.push(`| ${o.id} | \`${o.code}\` | ${o.ben} / ${o.hu} / ${o.bian} | ${o.yao} · ${o.yaoWords} | ${o.ti} · ${o.yong} | ${o.rel.join(' / ')} | ${o.huTiYong} | ${o.seasons} | ${o.stages} | ${o.score} | ${o.grade} | ${o.trend} | ${o.hand} | ${changed} |`)
}
const counts = {}
out.forEach((o) => { if (!o.error) counts[DIRS[o.grade]] = (counts[DIRS[o.grade]] || 0) + 1 })
lines.push('', `PB 方向分布：${Object.entries(counts).map(([k, v]) => `${k} ${v}`).join('，')}（共 ${out.length} 题）`)
process.stdout.write(lines.join('\n') + '\n')
