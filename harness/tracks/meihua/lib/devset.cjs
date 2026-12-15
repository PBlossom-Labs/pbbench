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

// 考试题＝DEV-SET 加替换题。替换题和泄漏自检的豁免写在 DEV-SET 同目录的 EXAM-replacements.md 里的 ```json 块
// （或环境变量 PBB_EXAM_REPLACE 指的文件）：{"replacements": [{replaces, id, kind, nums, when, qtype, question, …}], "leakAllow": [{id, kind, reason}]}
function replacementsFile(devsetFile) {
  if (process.env.PBB_EXAM_REPLACE) return require('path').resolve(process.env.PBB_EXAM_REPLACE)
  return require('path').join(require('path').dirname(devsetFile), 'EXAM-replacements.md')
}
function loadReplacements(devsetFile) {
  const f = replacementsFile(devsetFile)
  if (!fs.existsSync(f)) return { file: null, replacements: [], leakAllow: [] }
  const m = /```json\n([\s\S]*?)\n```/.exec(fs.readFileSync(f, 'utf8'))
  if (!m) throw new Error(`${f} 里没有 \`\`\`json 块`)
  const j = JSON.parse(m[1])
  return { file: f, replacements: j.replacements || [], leakAllow: j.leakAllow || [] }
}
function loadExam(devsetFile) {
  const base = loadDevset(devsetFile)
  const { replacements } = loadReplacements(devsetFile)
  const ids = new Set(base.map((q) => q.id))
  for (const r of replacements) {
    const i = base.findIndex((q) => q.id === r.replaces)
    if (i < 0) throw new Error(`替换题 ${r.id}：DEV-SET 里没有被替换的 ${r.replaces}`)
    if (ids.has(r.id)) throw new Error(`替换题编号 ${r.id} 和 DEV-SET 里的题重了`)
    for (const k of ['id', 'nums', 'when', 'qtype', 'question']) if (!r[k]) throw new Error(`替换题 ${r.id || '?'} 缺 ${k}`)
    base[i] = { id: r.id, kind: r.kind || base[i].kind, gua: r.gua || null, nums: r.nums, when: r.when, qtype: r.qtype, qtypeDetail: r.qtypeDetail || r.qtype, question: r.question, replaces: r.replaces }
  }
  return base
}

// 发布前泄漏自检：考试题的盘（本卦＋动爻）、报数、起卦时刻、问题原文，出现在任何文本里就算命中。
// q 要带 ben（本卦名）、mv（动爻名，如“六二”）；texts 是 [{where, text}]。返回 [{id, kind, where, sample}]
function leakNeedles(q) {
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const [u, l, m] = q.nums
  const out = [
    ['盘', new RegExp(`${esc(q.ben)}[^\\n]{0,40}${esc(q.mv)}|${esc(q.mv)}[^\\n]{0,40}${esc(q.ben)}`)],
    ['报数', new RegExp(`\\[\\s*${u}\\s*,\\s*${l}\\s*,\\s*${m}\\s*\\]|(?<![\\d-])${u}-${l}-${m}(?![\\d-])|上 ?${u}、下 ?${l}、动 ?${m}`)],
    ['时刻', new RegExp(esc(q.when).replace(' ', '(?:[ T]|（周[日一二三四五六]）)'))], // 盘面起卦行带星期：2031-03-04（周二）05:06
  ]
  const qt = String(q.question || '').replace(/[？?。！!，,\s]+$/, '')
  if (qt.length >= 6) out.push(['问', new RegExp(esc(qt))])
  return out
}
function leakScan(questions, texts) {
  const hits = []
  for (const q of questions) for (const [kind, re] of leakNeedles(q)) for (const t of texts) {
    const mm = re.exec(t.text)
    if (mm) hits.push({ id: q.id, kind, where: t.where, sample: mm[0].slice(0, 60) })
  }
  return hits
}

module.exports = { loadDevset, loadExam, loadReplacements, replacementsFile, flagsOf, leakNeedles, leakScan }
