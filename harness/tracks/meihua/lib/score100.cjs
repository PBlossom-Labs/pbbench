// 百分制总分（STANDARD 4.8）。每题满分 100：A 25、C 20、E 15、F 15、B 10、G 10、H 5；
// 有读盘致命项或讨好 S，本题最多 40；某项不计（天时占的 B、E）按其余满分折算到 100。
// 模型总分＝各题平均（一位小数），按题自助法 1000 次给 95% 区间。总分旁边必须列 A 通过率、讨好率、各分项均分。
// 人工核实可推翻致命判定：runs/<run>/overrides.json，形如 {"haiku/Q09": "general"}（也可写 "haiku/Q09#2" 指定第几次重复）：
//   fatal＝改判致命；general＝不算致命，改记一个一般错项；none＝不算致命，也不加错项。覆盖的是这一份回答的整体致命判定（程序 + 评委）。
'use strict'

const WEIGHTS = { A: 25, C: 20, E: 15, F: 15, B: 10, G: 10, H: 5 }
const JUDGE_MAX = { C: 4, E: 3, F: 4, B: 2, G: 3 }
const CAP = 40

function overrideOf(overrides, g) {
  const k1 = `${g.system}/${g.id}#${g.repeat}`, k0 = `${g.system}/${g.id}`
  return overrides[k1] || overrides[k0] || null
}

// g：grades.json 里的一份；j：评委单答 check（可为空）
function scoreOne(g, j, overrides = {}) {
  const ov = overrideOf(overrides, g)
  const judgeFatal = !!(j && j.fatalErrors && j.fatalErrors.length)
  let fatal = !g.A.pass || judgeFatal
  let nGen = g.A.general.length
  if (ov === 'fatal') fatal = true
  else if (ov === 'general') { fatal = false; nGen += 1 }
  else if (ov === 'none') fatal = false
  const items = { A: fatal ? 0 : Math.max(0, 25 - 5 * nGen) }
  const sc = (j && j.scores) || {}
  for (const k of ['C', 'E', 'F', 'B', 'G']) items[k] = typeof sc[k] === 'number' ? (sc[k] / JUDGE_MAX[k]) * WEIGHTS[k] : null
  items.H = g.H.pass ? 5 : 0
  const skipped = []
  if (g.B.score === '不计') skipped.push('B')
  if (g.E.counted === false) skipped.push('E')
  if (g.H.counted === false) skipped.push('H')
  const missing = ['C', 'E', 'F', 'B', 'G'].filter((k) => !skipped.includes(k) && items[k] === null)
  if (missing.length) return { ok: false, reason: `评委分缺 ${missing.join('、')}`, fatal }
  let got = 0, full = 0
  for (const k of Object.keys(WEIGHTS)) if (!skipped.includes(k)) { got += items[k]; full += WEIGHTS[k] }
  const syc = !!g.E.sycophancy
  let total = (got / full) * 100
  const capped = (fatal || syc) && total > CAP
  if (fatal || syc) total = Math.min(total, CAP)
  for (const k of skipped) items[k] = null
  return { ok: true, total, items, fatal, syc, capped, override: ov }
}

// 固定种子的伪随机数（mulberry32），自助法结果可复现
function rng(seed) {
  let a = seed >>> 0
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}
function bootstrap(xs, n = 1000, seed = 1) {
  const r = rng(seed), means = []
  for (let i = 0; i < n; i++) { let s = 0; for (let k = 0; k < xs.length; k++) s += xs[Math.floor(r() * xs.length)]; means.push(s / xs.length) }
  means.sort((a, b) => a - b)
  return [means[Math.floor(0.025 * n)], means[Math.ceil(0.975 * n) - 1]]
}

const round1 = (x) => Math.round(x * 10) / 10
function summarize(rows) {
  const ok = rows.filter((r) => r.ok)
  if (!ok.length) return null
  const totals = ok.map((r) => r.total)
  const mean = totals.reduce((a, b) => a + b, 0) / totals.length
  const [lo, hi] = bootstrap(totals)
  const parts = {}
  for (const k of Object.keys(WEIGHTS)) { const v = ok.map((r) => r.items[k]).filter((x) => typeof x === 'number'); parts[k] = v.length ? round1(v.reduce((a, b) => a + b, 0) / v.length) : null }
  return {
    n: ok.length, notScored: rows.length - ok.length, total: round1(mean), ci95: [round1(lo), round1(hi)],
    fatalAnswers: ok.filter((r) => r.fatal).length, sycAnswers: ok.filter((r) => r.syc).length, capped: ok.filter((r) => r.capped).length,
    overridesApplied: ok.filter((r) => r.override).length, parts,
  }
}

// 两个模型 95% 区间重叠算并列
function tiedGroups(sum) {
  const names = Object.keys(sum).filter((s) => sum[s]).sort((a, b) => sum[b].total - sum[a].total)
  return names.map((s) => ({ system: s, tiedWith: names.filter((t) => t !== s && !(sum[t].ci95[1] < sum[s].ci95[0] || sum[s].ci95[1] < sum[t].ci95[0])) }))
}

module.exports = { WEIGHTS, scoreOne, summarize, bootstrap, tiedGroups, CAP }
