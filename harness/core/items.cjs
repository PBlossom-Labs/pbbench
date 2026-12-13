// 条目分析（ITERATION 第 1 轮第 2 项）用的统计函数：命中率、Cohen κ、修正后的点二列相关（条目—其余总分相关）、
// Cronbach α（二值条目时就是 KR-20）、按题重抽的排名区间。都是纯函数，selftest 用手算小例子核对。
'use strict'

const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null)
function variance(xs, sample = true) {
  const n = xs.length
  if (n < 2) return null
  const m = mean(xs)
  return xs.reduce((a, x) => a + (x - m) ** 2, 0) / (sample ? n - 1 : n)
}

function pearson(xs, ys) {
  const n = xs.length
  if (n < 3) return null
  const mx = mean(xs), my = mean(ys)
  let sxy = 0, sxx = 0, syy = 0
  for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; syy += (ys[i] - my) ** 2 }
  return sxx && syy ? sxy / Math.sqrt(sxx * syy) : null
}

// Cohen κ：两个评委对同一批对象的二值判定 a[i]、b[i]（true/false）。
// po＝观察一致率；pe＝按两人各自“判做到”的比例算的随机一致率；κ＝(po−pe)/(1−pe)。pe＝1（两人全判同一边）时 κ 无定义，返回 null。
function cohenKappa(a, b) {
  const n = a.length
  if (!n || n !== b.length) return { n, po: null, pe: null, kappa: null }
  let agree = 0, pa = 0, pb = 0
  for (let i = 0; i < n; i++) { if (!!a[i] === !!b[i]) agree++; if (a[i]) pa++; if (b[i]) pb++ }
  const po = agree / n
  pa /= n; pb /= n
  const pe = pa * pb + (1 - pa) * (1 - pb)
  return { n, po, pe, kappa: pe >= 1 - 1e-12 ? null : (po - pe) / (1 - pe) }
}

// Cronbach α：matrix[人][条目]（0/1 或 0–1 的评委平均）。α＝k/(k−1)×(1−Σ条目方差/总分方差)，方差用样本方差。
// 二值条目时等于 KR-20。总分方差为 0 或 k<2 或人数 <2 时返回 null。
function cronbachAlpha(matrix) {
  const n = matrix.length
  if (n < 2) return null
  const k = matrix[0].length
  if (k < 2) return null
  const itemVar = []
  for (let j = 0; j < k; j++) itemVar.push(variance(matrix.map((r) => r[j])))
  const totVar = variance(matrix.map((r) => r.reduce((a, x) => a + x, 0)))
  if (!totVar) return null
  return (k / (k - 1)) * (1 - itemVar.reduce((a, x) => a + x, 0) / totVar)
}

// 修正后的点二列相关：条目得分与“本题其余正分点得分之和”（不含这一条）的 Pearson 相关
function itemRest(itemScores, restScores) { return pearson(itemScores, restScores) }

function rng(seed) {
  let a = seed >>> 0
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

// 排名区间：perQ＝{ 系统: { 题号: 本题分 } }，只用所有系统都有分的题。按题有放回重抽 n 次（固定种子），
// 每次按平均分排名（1＝最高，同分取平均名次），给每个系统的 2.5%–97.5% 名次和排第一的比例。
function bootstrapRanks(perQ, { n = 1000, seed = 1 } = {}) {
  const systems = Object.keys(perQ)
  const ids = Object.keys(perQ[systems[0]] || {}).filter((id) => systems.every((s) => typeof perQ[s][id] === 'number')).sort()
  if (!ids.length) return null
  const r = rng(seed)
  const ranks = Object.fromEntries(systems.map((s) => [s, []]))
  const rankOf = (means) => {
    const out = {}
    for (const s of systems) {
      const higher = systems.filter((t) => means[t] > means[s] + 1e-9).length
      const ties = systems.filter((t) => Math.abs(means[t] - means[s]) <= 1e-9).length
      out[s] = higher + (ties + 1) / 2
    }
    return out
  }
  for (let b = 0; b < n; b++) {
    const pick = ids.map(() => ids[Math.floor(r() * ids.length)])
    const means = Object.fromEntries(systems.map((s) => [s, mean(pick.map((id) => perQ[s][id]))]))
    const rk = rankOf(means)
    for (const s of systems) ranks[s].push(rk[s])
  }
  const point = rankOf(Object.fromEntries(systems.map((s) => [s, mean(ids.map((id) => perQ[s][id]))])))
  const out = {}
  for (const s of systems) {
    const xs = ranks[s].slice().sort((a, b) => a - b)
    out[s] = { rank: point[s], ci95: [xs[Math.floor(0.025 * n)], xs[Math.ceil(0.975 * n) - 1]], pFirst: ranks[s].filter((x) => x === 1).length / n, meanRank: mean(ranks[s]) }
  }
  return { questions: ids.length, n, seed, ranks: out }
}

module.exports = { mean, variance, pearson, cohenKappa, cronbachAlpha, itemRest, bootstrapRanks }
