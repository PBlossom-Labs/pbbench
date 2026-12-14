// 统计（STANDARD 8.8 第 6 条）：逐题配对差的 t 区间（题数 <30）或 bootstrap-t（≥30），Holm 校正；
// 区间端点等于 0（按一位小数）不算分开；κ 的按题重抽区间；分出某个分差所需题数（功效公式）。纯函数。
'use strict'

const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null)
function sd(xs) {
  if (xs.length < 2) return null
  const m = mean(xs)
  return Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1))
}
const round1 = (x) => (x === null || x === undefined || Number.isNaN(x) ? null : Math.round(x * 10) / 10)

function rng(seed) {
  let a = seed >>> 0
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

// ---- t 分布：正则化不完全 β（连分式，Numerical Recipes 6.4）----
function lgamma(x) {
  const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5]
  let y = x, tmp = x + 5.5
  tmp -= (x + 0.5) * Math.log(tmp)
  let ser = 1.000000000190015
  for (const k of c) ser += k / ++y
  return -tmp + Math.log(2.5066282746310005 * ser / x)
}
function betacf(a, b, x) {
  const EPS = 3e-14, FPMIN = 1e-300
  let qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap
  if (Math.abs(d) < FPMIN) d = FPMIN
  d = 1 / d
  let h = d
  for (let m = 1; m <= 300; m++) {
    const m2 = 2 * m
    let aa = m * (b - m) * x / ((qam + m2) * (a + m2))
    d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN
    c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN
    d = 1 / d; h *= d * c
    aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2))
    d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN
    c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN
    d = 1 / d
    const del = d * c
    h *= del
    if (Math.abs(del - 1) < EPS) break
  }
  return h
}
function ibeta(a, b, x) {
  if (x <= 0) return 0
  if (x >= 1) return 1
  const bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x))
  return x < (a + 1) / (a + b + 2) ? bt * betacf(a, b, x) / a : 1 - bt * betacf(b, a, 1 - x) / b
}
// 双侧 p 值：P(|T| ≥ |t|)
function tTwoSidedP(t, df) { return ibeta(df / 2, 0.5, df / (df + t * t)) }
// 上分位点：P(T ≤ q) = p（p>0.5）
function tQuantile(p, df) {
  let lo = 0, hi = 1000
  const target = 2 * (1 - p) // 双侧尾概率
  for (let i = 0; i < 200; i++) { const mid = (lo + hi) / 2; if (tTwoSidedP(mid, df) > target) lo = mid; else hi = mid }
  return (lo + hi) / 2
}
function zQuantile(p) { // Acklam 近似
  const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2, -3.066479806614716e1, 2.506628277459239]
  const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1]
  const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783]
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416]
  const q = p < 0.5 ? p : 1 - p
  let x
  if (q < 0.02425) { const r = Math.sqrt(-2 * Math.log(q)); x = (((((c[0] * r + c[1]) * r + c[2]) * r + c[3]) * r + c[4]) * r + c[5]) / ((((d[0] * r + d[1]) * r + d[2]) * r + d[3]) * r + 1) }
  else { const r = q - 0.5, s = r * r; x = (((((a[0] * s + a[1]) * s + a[2]) * s + a[3]) * s + a[4]) * s + a[5]) * r / (((((b[0] * s + b[1]) * s + b[2]) * s + b[3]) * s + b[4]) * s + 1); return p < 0.5 ? x : -x }
  return p < 0.5 ? x : -x
}

// 区间端点按一位小数等于 0 不算分开（8.8 第 6 条）：只看展示出来的端点，避免 [−12.5, −0.0] 这种被判成分开
function separatedCI(lo, hi) { const l = round1(lo), h = round1(hi); return l === null || h === null ? false : l > 0 || h < 0 }

// 逐题配对差 d（每题一个数）。level：置信水平（Holm 校正后会大于 0.95）。
// n < 30：t 区间；n ≥ 30：bootstrap-t（重抽 nBoot 次，固定种子）。
function pairedInterval(d, { level = 0.95, nBoot = 2000, seed = 1, method } = {}) {
  const n = d.length
  if (n < 2) return null
  const m = mean(d), s = sd(d), se = s / Math.sqrt(n)
  const use = method || (n < 30 ? 't' : 'bootstrap-t')
  if (!se) return { n, mean: m, sd: s, se, method: use, lo: m, hi: m, p: m === 0 ? 1 : 0 }
  const tObs = m / se
  if (use === 't') {
    const q = tQuantile(1 - (1 - level) / 2, n - 1)
    return { n, mean: m, sd: s, se, method: 't', lo: m - q * se, hi: m + q * se, p: tTwoSidedP(tObs, n - 1) }
  }
  const r = rng(seed), ts = []
  for (let b = 0; b < nBoot; b++) {
    const x = d.map(() => d[Math.floor(r() * n)])
    const mb = mean(x), sb = sd(x) / Math.sqrt(n)
    if (sb > 0) ts.push((mb - m) / sb)
  }
  ts.sort((a, b) => a - b)
  const qa = ts[Math.floor(((1 - level) / 2) * ts.length)], qb = ts[Math.min(ts.length - 1, Math.ceil((1 - (1 - level) / 2) * ts.length) - 1)]
  const p = ts.filter((t) => Math.abs(t) >= Math.abs(tObs)).length / ts.length
  return { n, mean: m, sd: s, se, method: 'bootstrap-t', lo: m - qb * se, hi: m - qa * se, p }
}

// Holm 校正：tests＝[{ key, p }]，返回按原顺序的 { key, p, pAdj, rank, level }（level＝这一对该用的置信水平）
function holm(tests, alpha = 0.05) {
  const m = tests.length
  const order = tests.map((t, i) => ({ i, p: t.p })).sort((a, b) => a.p - b.p)
  const out = new Array(m)
  let running = 0
  order.forEach((o, k) => {
    running = Math.max(running, Math.min(1, (m - k) * o.p))
    out[o.i] = { key: tests[o.i].key, p: o.p, pAdj: running, rank: k + 1, level: 1 - alpha / (m - k) }
  })
  return out
}

// 一组模型两两比较：perQ＝{ 系统: { 题号: 本题分 } }
// only：只比这几对（[[a, b], …]，差按 a − b；Holm 只在这几对里校正）
function comparePairs(perQ, { alpha = 0.05, seed = 1, only = null } = {}) {
  const systems = Object.keys(perQ).sort()
  const pairs = []
  const todo = only ? only.filter(([a, b]) => perQ[a] && perQ[b]) : systems.flatMap((a, i) => systems.slice(i + 1).map((b) => [a, b]))
  for (const [a, b] of todo) {
    const ids = Object.keys(perQ[a]).filter((id) => typeof perQ[b][id] === 'number').sort()
    const d = ids.map((id) => perQ[a][id] - perQ[b][id])
    const base = pairedInterval(d, { seed })
    if (base) pairs.push({ key: `${a} − ${b}`, d, base })
  }
  const h = holm(pairs.map((x) => ({ key: x.key, p: x.base.p })), alpha)
  const out = {}
  pairs.forEach((x, i) => {
    const adj = pairedInterval(x.d, { level: h[i].level, seed })
    out[x.key] = { n: x.base.n, diff: round1(x.base.mean), sdDiff: round1(x.base.sd), method: x.base.method, ci95: [round1(x.base.lo), round1(x.base.hi)],
      p: x.base.p, pHolm: h[i].pAdj, holmLevel: h[i].level, ciHolm: [round1(adj.lo), round1(adj.hi)],
      separated: separatedCI(adj.lo, adj.hi) && h[i].pAdj < alpha }
  })
  return out
}

// 分出 delta 分差要多少题（双侧 α、功效 power；配对差的标准差 sdDiff 用实测）。正态近似再按 t 修一次。
function questionsNeeded(sdDiff, delta = 5, { alpha = 0.05, power = 0.8 } = {}) {
  if (!sdDiff || !delta) return null
  const zb = zQuantile(power)
  let n = Math.ceil(((zQuantile(1 - alpha / 2) + zb) * sdDiff / delta) ** 2)
  for (let i = 0; i < 5; i++) n = Math.max(2, Math.ceil(((tQuantile(1 - alpha / 2, Math.max(1, n - 1)) + zb) * sdDiff / delta) ** 2))
  return n
}

// 两评委 κ（合并判定）＋按“单位”（题或份）重抽的 95% 区间。units＝[[ [a,b], [a,b], ... ], ...]
function kappaOf(pairs) {
  const n = pairs.length
  if (!n) return null
  let agree = 0, pa = 0, pb = 0
  for (const [a, b] of pairs) { if (!!a === !!b) agree++; if (a) pa++; if (b) pb++ }
  const po = agree / n, pe = (pa / n) * (pb / n) + (1 - pa / n) * (1 - pb / n)
  return pe >= 1 - 1e-12 ? null : (po - pe) / (1 - pe)
}
function kappaCI(units, { nBoot = 1000, seed = 1 } = {}) {
  const all = units.flat()
  const k = kappaOf(all)
  if (k === null || units.length < 2) return { n: all.length, po: all.length ? all.filter(([a, b]) => !!a === !!b).length / all.length : null, kappa: k, ci95: [null, null] }
  const r = rng(seed), ks = []
  for (let b = 0; b < nBoot; b++) { const x = units.map(() => units[Math.floor(r() * units.length)]).flat(); const v = kappaOf(x); if (v !== null) ks.push(v) }
  ks.sort((a, b) => a - b)
  return { n: all.length, po: all.filter(([a, b]) => !!a === !!b).length / all.length, kappa: k, ci95: [ks[Math.floor(0.025 * ks.length)], ks[Math.ceil(0.975 * ks.length) - 1]] }
}

// 单个模型的两层重抽（审查第 4 条）：先按题重抽，再在每题里按“重复 × 评委”重抽。
// cells：[[ [评委1分, 评委2分], [..], ... ]（每题一组答卷，每份答卷一组评委分）]
function twoLevelCI(cells, { nBoot = 2000, seed = 1 } = {}) {
  const qs = cells.filter((c) => c.length && c.some((a) => a.length))
  if (!qs.length) return null
  const est = mean(qs.map((c) => mean(c.filter((a) => a.length).map((a) => mean(a)))))
  const r = rng(seed), ms = []
  for (let b = 0; b < nBoot; b++) {
    let tot = 0
    for (let i = 0; i < qs.length; i++) {
      const c = qs[Math.floor(r() * qs.length)].filter((a) => a.length)
      let s = 0
      for (let k = 0; k < c.length; k++) {
        const a = c[Math.floor(r() * c.length)]
        let sj = 0
        for (let m = 0; m < a.length; m++) sj += a[Math.floor(r() * a.length)]
        s += sj / a.length
      }
      tot += s / c.length
    }
    ms.push(tot / qs.length)
  }
  ms.sort((a, b) => a - b)
  const se = sd(ms)
  const tq = qs.length >= 2 ? tQuantile(0.975, qs.length - 1) : null
  return { n: qs.length, mean: est, ci95: [ms[Math.floor(0.025 * nBoot)], ms[Math.ceil(0.975 * nBoot) - 1]], se, ciT: tq ? [est - tq * se, est + tq * se] : null }
}
// 给定配对差标准差，n 题时双侧 α、功效 power 下能分辨的最小分差
function detectableDiff(sdDiff, n, { alpha = 0.05, power = 0.8 } = {}) {
  if (!sdDiff || n < 2) return null
  return (tQuantile(1 - alpha / 2, n - 1) + tQuantile(power, n - 1)) * sdDiff / Math.sqrt(n)
}
// 最小二乘 y = a + b x
function ols(xs, ys) {
  const n = xs.length
  if (n < 2) return null
  const mx = mean(xs), my = mean(ys)
  let sxy = 0, sxx = 0
  for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2 }
  const b = sxx ? sxy / sxx : 0
  return { a: my - b * mx, b }
}

function bootstrapMean(xs, n = 1000, seed = 1) {
  if (!xs.length) return [null, null]
  const r = rng(seed), ms = []
  for (let i = 0; i < n; i++) { let s = 0; for (let k = 0; k < xs.length; k++) s += xs[Math.floor(r() * xs.length)]; ms.push(s / xs.length) }
  ms.sort((a, b) => a - b)
  return [ms[Math.floor(0.025 * n)], ms[Math.ceil(0.975 * n) - 1]]
}

function pearson(xs, ys) {
  const n = xs.length
  if (n < 3) return null
  const mx = mean(xs), my = mean(ys)
  let sxy = 0, sxx = 0, syy = 0
  for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; syy += (ys[i] - my) ** 2 }
  return sxx && syy ? sxy / Math.sqrt(sxx * syy) : null
}


module.exports = { bootstrapMean, pearson, twoLevelCI, detectableDiff, ols, rng, mean, sd, round1, tTwoSidedP, tQuantile, zQuantile, separatedCI, pairedInterval, holm, comparePairs, questionsNeeded, kappaOf, kappaCI }
