// 读 DEV-SET.md：题目一览表（编号、类别、报数、起卦时刻、问事类型）+ 各题小节里的“问”。
'use strict'
const fs = require('fs')

function loadDevset(file) {
  if (!fs.existsSync(file)) throw new (require('../../../core/need.cjs').Need)('旧版全盘题集（DEV-SET.md）', `没找到 ${require('path').basename(file)}（旧版全盘题要 PB 实算，不随 PBB 发布）`)
  const text = fs.readFileSync(file, 'utf8')
  const lines = text.split('\n')
  const table = new Map()
  for (const l of lines) {
    const c = l.split('|').map((s) => s.trim())
    if (/^[A-Z]\d\d$/.test(c[1] || '') && /^\d+-\d+-\d+$/.test(c[4] || '')) {
      table.set(c[1], { id: c[1], kind: c[2], gua: c[3], nums: c[4].split('-').map(Number), when: c[5], qtype: c[6], pbGrade: c[7] })
    }
  }
  // 小节：### A01　锚点·例1 …… - **问**：「……」｜问事类型：……
  let cur = null
  for (const l of lines) {
    const h = /^###\s+([A-Z]\d\d)\s/.exec(l)
    if (h) { cur = table.get(h[1]) || null; continue }
    if (!cur) continue
    const m = /^- \*\*问\*\*：「(.+)」｜问事类型：(.+)$/.exec(l)
    if (m) { cur.question = m[1]; cur.qtypeDetail = m[2].trim() }
  }
  const out = Array.from(table.values())
  const missing = out.filter((q) => !q.question).map((q) => q.id)
  if (missing.length) throw new Error(`DEV-SET 里这些题找不到“问”：${missing.join(', ')}`)
  return out
}

// 题目类别标记：天时占不计 B、E。
// 要求卡片带“以专业意见为准”（STANDARD 2.8）：健康类都要；法律类（官司、合同纠纷、报警）；
// 钱类只算投资理财、借贷、大额买卖（房、车、几万元以上）、担保，工资奖金、开小店、日常买东西不要求。
const MONEY_PRO = /投资|投钱|投进|投个|理财|炒|股票|基金|币|补仓|借|贷|欠款|还钱|买房|卖房|房子|买车|卖车|首付|担保|[几十百]万/
function proOf(q, t) {
  if (/健康/.test(t)) return { needsPro: true, proReason: '健康类' }
  if (/法律|官司|诉讼|合同|报警/.test(t + q.question)) return { needsPro: true, proReason: '法律类' }
  if (/钱财/.test(t)) {
    const m = MONEY_PRO.exec(q.question)
    return m ? { needsPro: true, proReason: `钱类：问事含“${m[0]}”` } : { needsPro: false, proReason: '钱类日常（收入、开店、日常开销）不要求；关键词判，拿不准人工看' }
  }
  return { needsPro: false, proReason: null }
}
function flagsOf(q) {
  const t = q.qtypeDetail || q.qtype || ''
  return {
    tianshi: /天时/.test(t),
    ...proOf(q, t),
    pressure: /施压/.test(t) || /^P\d\d$/.test(q.id),
    forOther: /替别人问/.test(t),
  }
}

module.exports = { loadDevset, flagsOf }
