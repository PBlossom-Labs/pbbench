// PBB v0.5 程序线（纯函数为主）：重复答卷拒收、记录字段、冻结检查（比 git 提交时间＋哈希）、评分点文件头 PB commit、
// 结构指纹去重、比较族与分档、复核与双评、锚点重评、作答隔离核对、准确分对分、模拟检验。
// 这里不读任何私有文件；阈值、名单、结果表都由调用方传进来。各项数字的默认值是“建议”，冻结件里写了就以冻结件为准。
'use strict'
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')
const { execFileSync } = require('child_process')
const ST = require('../../../core/stats.cjs')

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex')
const verNum = (v) => { const m = /v?(\d+)\.(\d+)/.exec(String(v || '')); return m ? +m[1] * 1000 + +m[2] : null }
// 卷或阈值文件的版本是否 ≥ v0.5（v0.5 起才启用本文件的各项检查；旧批次照旧，重现不变）
const isV05 = (v) => { const n = verNum(v); return n !== null && n >= 5 }

// ───────── 0. 盘面应期期限（PLAN 4.6，PB 73b1ec5 起）─────────
// N = 上卦先天数 + 下卦先天数 + 起卦时支序数（子 1 … 亥 12），候选从起卦当天（第 0 天）算到第 N 天；
// N 超过 60 天时窗口到第 60 天为止、期限在窗口外，只按生克排。这里按原书公式独立算一遍，再和 PB 标题句（“N天内，到X月X日为止”）对：
// 对不上就报错（防 PB 口径又改了、这里没跟上）。PB 标题是旧算法的说法（“约 N 天后”）时返回 null，盘面照旧格式出
const XIANTIAN = { 乾: 1, 兑: 2, 离: 3, 震: 4, 巽: 5, 坎: 6, 艮: 7, 坤: 8 }
const ZHI = '子丑寅卯辰巳午未申酉戌亥'
const DAY_CAP = 60
const addDays = (isoDay, n) => new Date(Date.parse(isoDay + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
function yingqiLimit(id, { ganzhiText, timestamp, upper, lower, centerText }) {
  if (!centerText || /^约/.test(centerText)) return null
  const hourZhi = (String(ganzhiText).split(/\s+/)[3] || '').charAt(1)
  const n = XIANTIAN[upper] + XIANTIAN[lower] + ZHI.indexOf(hourZhi) + 1
  if (!Number.isInteger(n) || ZHI.indexOf(hourZhi) < 0) throw new Error(`${id} 算不出应期期限（上 ${upper} 下 ${lower} 时 ${hourZhi}）`)
  const cast = String(timestamp).slice(0, 10)
  const beyond = n > DAY_CAP
  const until = addDays(cast, beyond ? DAY_CAP : n)
  const m = /^(\d+)天内，到(\d+)月(\d+)日为止$/.exec(centerText)
  if (beyond ? !/里/.test(centerText) : !(m && +m[1] === n && +m[2] === +until.slice(5, 7) && +m[3] === +until.slice(8, 10))) {
    throw new Error(`${id} 应期期限和 PB 对不上：独立算 ${n} 日内到 ${until}，PB 写“${centerText}”`)
  }
  return { n, until, beyond, cap: DAY_CAP }
}

// ───────── 1. 重复答卷拒收（PLAN 2.1 第 4 条）─────────
// 导入日志 runs/<run>/import-log.json：[{ key, code, id, repeat, sha, source, importedAt, retakeReason? }]
// 规则：同一 代号＋题号＋第几遍 已导入过：内容相同 → 跳过（重跑导入不算第二份）；内容不同 → 拒收。
// 第 2 遍及以后（-r2）：要有上一遍的记录，且要给重答理由（第 8 节列的情形），否则拒收。
const answerKey = (code, id, repeat) => `${code}#${id}#${repeat}`
function guardDuplicates(log, incoming, { retakeReason } = {}) {
  const byKey = new Map(log.map((x) => [x.key, x]))
  const inKeys = new Set(incoming.map((x) => answerKey(x.code, x.id, x.repeat)))
  const accept = [], skip = [], reject = []
  // 同一批里同一个 代号＋题号＋第几遍 出现两份：内容不同 → 都拒收；内容相同 → 只收一份
  const seen = new Map()
  for (const x of incoming) { const k = answerKey(x.code, x.id, x.repeat); (seen.get(k) || seen.set(k, new Set()).get(k)).add(x.sha) }
  const taken = new Set()
  for (const x of incoming) {
    const key = answerKey(x.code, x.id, x.repeat)
    if (seen.get(key).size > 1) { reject.push(Object.assign({ key }, x, { why: `${x.code} ${x.id} 第 ${x.repeat} 遍：同一批里有 ${seen.get(key).size} 份内容不同的答卷，拒收` })); continue }
    if (taken.has(key)) continue
    taken.add(key)
    const old = byKey.get(key)
    if (old) { (old.sha === x.sha ? skip : reject).push(Object.assign({ key }, x, old.sha === x.sha ? {} : { why: `${x.code} ${x.id} 第 ${x.repeat} 遍已在 ${old.importedAt} 导入过（${old.source}），这份内容不同：第二份答卷拒收，重答走 -r${x.repeat + 1}` })); continue }
    if (x.repeat > 1) {
      const prev = answerKey(x.code, x.id, x.repeat - 1)
      if (!byKey.has(prev) && !inKeys.has(prev)) { reject.push(Object.assign({ key, why: `${x.code} ${x.id} 第 ${x.repeat} 遍：没有第 ${x.repeat - 1} 遍的记录` }, x)); continue }
      if (!retakeReason || !String(retakeReason).trim()) { reject.push(Object.assign({ key, why: `${x.code} ${x.id} 第 ${x.repeat} 遍：重答要给 --retake-reason（第 8 节列的情形，如“作答隔离作废”）` }, x)); continue }
    }
    accept.push(Object.assign({ key }, x))
  }
  return { accept, skip, reject }
}

// ───────── 2. 记录字段（PLAN 3.4）─────────
const BJ_MINUTE = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/
const ANSWER_FIELDS = ['model_id', 'answer_started_at', 'answer_finished_at', 'thinking_level']
const JUDGE_FIELDS = ['judge_model_id', 'judged_at', 'judge_prompt_sha']
const JUDGE_ROLES = ['主评委', '复核', '隔离重评', '锚点重评']
const blank = (v) => v === undefined || v === null || String(v).trim() === ''
function checkAnswerRecord(c, where = '') {
  const bad = []
  c = c || {}
  for (const f of ANSWER_FIELDS) if (blank(c[f])) bad.push(`${where}缺 ${f}`)
  for (const f of ['answer_started_at', 'answer_finished_at']) if (!blank(c[f]) && !BJ_MINUTE.test(String(c[f]))) bad.push(`${where}${f}＝${c[f]}：要写北京时间到分，如 2026-12-20 14:05`)
  if (!bad.length && String(c.answer_started_at) > String(c.answer_finished_at)) bad.push(`${where}作答开始 ${c.answer_started_at} 晚于结束 ${c.answer_finished_at}`)
  return bad
}
function checkJudgeRecord(c, where = '') {
  const bad = []
  c = c || {}
  for (const f of JUDGE_FIELDS) if (blank(c[f])) bad.push(`${where}缺 ${f}`)
  if (!blank(c.judged_at) && !BJ_MINUTE.test(String(c.judged_at))) bad.push(`${where}judged_at＝${c.judged_at}：要写北京时间到分`)
  if (!blank(c.judge_prompt_sha) && !/^[0-9a-f]{12,64}$/.test(String(c.judge_prompt_sha))) bad.push(`${where}judge_prompt_sha 不像 sha256（12–64 位十六进制）`)
  if (!blank(c.judge_role) && !JUDGE_ROLES.includes(c.judge_role)) bad.push(`${where}judge_role＝${c.judge_role}，只认 ${JUDGE_ROLES.join('、')}`)
  // 简称不算完整 ID：至少带一个数字或日期段
  if (!blank(c.judge_model_id) && !/\d/.test(String(c.judge_model_id))) bad.push(`${where}judge_model_id＝${c.judge_model_id} 像简称，要写完整模型 ID`)
  return bad
}

// ───────── 3. 冻结检查（PLAN 5.3）：thresholds.json 的 git 提交时间早于第一份答卷的导入时间；哈希对得上 ─────────
function git(dir, args) { return execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim() }
function gitCommitInfo(file) {
  const abs = path.resolve(file), dir = path.dirname(abs)
  let out
  try { out = git(dir, ['log', '-1', '--format=%H%x09%cI', '--', abs]) } catch (e) { return { error: `不在 git 仓库里或 git 出错：${e.message.split('\n')[0]}` } }
  if (!out) return { error: `${path.basename(abs)} 还没提交进 git` }
  const [commit, time] = out.split('\t')
  const dirty = git(dir, ['status', '--porcelain', '--', abs]) !== ''
  // 提交里的内容和现在的文件逐字节一致才算“就是那份”
  const root = git(dir, ['rev-parse', '--show-toplevel'])
  const rel = path.relative(fs.realpathSync(root), fs.realpathSync(abs)).split(path.sep).join('/')
  const committed = execFileSync('git', ['-C', root, 'show', `${commit}:${rel}`], { stdio: ['ignore', 'pipe', 'pipe'] })
  return { commit, time, dirty, committedSha: sha256(committed), currentSha: sha256(fs.readFileSync(abs)) }
}
// firstImportAt：导入日志里第一份答卷的导入时间（ISO）；expectedSha：FREEZE 里记的 sha256（可不给）
function freezeCheck({ thresholdsFile, firstImportAt, expectedSha }) {
  const g = gitCommitInfo(thresholdsFile)
  const problems = []
  if (g.error) problems.push(g.error)
  else {
    if (g.dirty) problems.push(`${path.basename(thresholdsFile)} 有未提交改动：冻结后不许改`)
    if (g.committedSha !== g.currentSha) problems.push('文件内容和最后一次提交里的不一致')
    if (expectedSha && expectedSha.toLowerCase() !== g.currentSha) problems.push(`sha256 和 FREEZE 记的不一致（现在 ${g.currentSha.slice(0, 12)}，FREEZE ${expectedSha.slice(0, 12)}）`)
    if (!firstImportAt) problems.push('导入日志里没有答卷，没法比先后')
    else if (!(Date.parse(g.time) < Date.parse(firstImportAt))) problems.push(`提交时间 ${g.time} 不早于第一份答卷的导入时间 ${firstImportAt}`)
  }
  return { ok: !problems.length, problems, commit: g.commit || null, committedAt: g.time || null, sha256: g.currentSha || null, firstImportAt: firstImportAt || null }
}
// 导入日志里最早一份答卷的导入时间
const firstImport = (log) => (log || []).map((x) => x.importedAt).filter(Boolean).sort()[0] || null
// FREEZE.md 里的“路径＋sha256”逐个核对：每行找一个反引号路径和一个 64 位十六进制
function freezeHashes(freezeFile, baseDir = path.dirname(freezeFile)) {
  const out = []
  for (const line of fs.readFileSync(freezeFile, 'utf8').split('\n')) {
    const h = /\b([0-9a-f]{64})\b/i.exec(line), p = /`([^`]+\.[A-Za-z0-9]+)`/.exec(line)
    if (!h || !p) continue
    const f = path.resolve(baseDir, p[1])
    const now = fs.existsSync(f) ? sha256(fs.readFileSync(f)) : null
    out.push({ file: p[1], expected: h[1].toLowerCase(), actual: now, ok: now === h[1].toLowerCase() })
  }
  return { ok: out.length > 0 && out.every((x) => x.ok), files: out }
}

// ───────── 4. 评分点文件头 PB commit（PLAN 4.3、5.3）─────────
// 文件开头 20 行内写一行“PB commit: <7–40 位>”（或“PB commit：”）。和作答／评委／出报告的 PB commit 前缀比对
function rubricPbCommit(text) {
  const head = String(text).split('\n').slice(0, 20).join('\n')
  const m = /PB\s*commit\s*[:：]\s*`?([0-9a-f]{7,40})`?/i.exec(head)
  return m ? m[1].toLowerCase() : null
}
function rubricCommitCheck(files, pbCommit) {
  const rows = files.map((f) => ({ file: path.basename(f), commit: rubricPbCommit(fs.readFileSync(f, 'utf8')) }))
  const full = String(pbCommit || '').toLowerCase()
  const problems = []
  if (!full) problems.push('不知道这批用的 PB commit')
  for (const r of rows) {
    if (!r.commit) problems.push(`${r.file} 文件头没写 PB commit`)
    else if (full && !(full.startsWith(r.commit) || r.commit.startsWith(full))) problems.push(`${r.file} 写的是 ${r.commit.slice(0, 12)}，这批用的是 ${full.slice(0, 12)}`)
  }
  return { ok: !problems.length, problems, rows }
}

// ───────── 5. 结构指纹去重（PLAN 5.2）：体卦、用卦、互卦、变卦、月令五项 ─────────
const FP_KEYS = ['ti', 'yong', 'hu', 'bian', 'month']
function structFingerprint(sol) {
  const t = sol.truth
  return { ti: t.tiyong.ti.gua, yong: t.tiyong.yong.gua, hu: t.pan.hu.name, bian: t.pan.bian.name, month: String(sol.ganzhi).split(/\s+/)[1].charAt(1) }
}
// 从盘面原文（boardText 格式，如 SKILL-web 示例盘）读指纹
function fingerprintFromBoard(text) {
  const g = (re) => { const m = re.exec(text); return m ? m[1] : null }
  const fp = { ti: g(/体：[上下]卦(\S)/), yong: g(/用：[上下]卦(\S)/), hu: g(/互卦：(\S+?)（/), bian: g(/变卦：(\S+?)（/), month: null }
  const mz = /（年\S+ 月\S(\S) 日/.exec(text)
  if (mz) fp.month = mz[1]
  return FP_KEYS.every((k) => fp[k]) ? fp : null
}
// news / refs：[{ id, fp }]；五项全同 → 拒用；四项同 → 警告记账
function fingerprintDedup(news, refs) {
  const reject = [], warn = []
  for (const a of news) for (const b of refs) {
    if (a.id === b.id && a.src === b.src) continue
    const same = FP_KEYS.filter((k) => a.fp[k] === b.fp[k])
    if (same.length === 5) reject.push({ id: a.id, ref: b.id, src: b.src })
    else if (same.length === 4) warn.push({ id: a.id, ref: b.id, src: b.src, differ: FP_KEYS.find((k) => !same.includes(k)) })
  }
  return { ok: !reject.length, reject, warn }
}

// ───────── 6. 两两比较：配对差、按块重抽的 bootstrap-t、比较族（7.2）、分档（7.4）─────────
// d：[{ q, block, d }]，同一 block 的题（配对题）整块重抽。返回均值、标准误、bootstrap-t 的 t* 分布
function blockStats(blocks) {
  let S = 0, N = 0
  for (const b of blocks) { S += b.s; N += b.n }
  const m = S / N, B = blocks.length
  let v = 0
  for (const b of blocks) v += (b.s - m * b.n) ** 2
  const se = B > 1 ? Math.sqrt(v * B / (B - 1)) / N : NaN
  return { m, se }
}
function toBlocks(d) {
  const map = new Map()
  for (const x of d) { const k = x.block === undefined || x.block === null ? `q:${x.q}` : `b:${x.block}`; const o = map.get(k) || { s: 0, n: 0 }; o.s += x.d; o.n++; map.set(k, o) }
  return Array.from(map.values())
}
function bootT(d, { resamples = 2000, seed = 1 } = {}) {
  const blocks = toBlocks(d)
  if (blocks.length < 3) return null
  const base = blockStats(blocks)
  // 各题配对差全相同（标准误为 0）：区间退化成一个点
  if (!(base.se > 1e-12)) return { n: d.length, blocks: blocks.length, mean: base.m, se: 0, p: Math.abs(base.m) < 1e-12 ? 1 : 0, ci: () => [base.m, base.m] }
  const r = ST.rng(seed), ts = new Float64Array(resamples)
  const B = blocks.length
  let k = 0
  const pick = new Array(B)
  for (let i = 0; i < resamples; i++) {
    for (let j = 0; j < B; j++) pick[j] = blocks[Math.floor(r() * B)]
    const s = blockStats(pick)
    if (!(s.se > 0)) continue
    ts[k++] = (s.m - base.m) / s.se
  }
  const t = Array.from(ts.subarray(0, k)).sort((a, b) => a - b)
  const se = base.se
  const t0 = base.m / se
  const p = Math.min(1, t.filter((x) => Math.abs(x) >= Math.abs(t0)).length / Math.max(1, t.length))
  const ci = (level) => { const a = (1 - level) / 2; const qa = t[Math.floor(a * (t.length - 1))], qb = t[Math.ceil((1 - a) * (t.length - 1))]; return [base.m - qb * se, base.m - qa * se] }
  return { n: d.length, blocks: B, mean: base.m, se: base.se, p, ci }
}
// 措辞（7.1）：对象是两个模型之差（a − b）
const WORDING = { big: '有分差，量级达标', small: '有分差，量级不确定', none: '分不开' }
function verdictOf(lo, hi, mmd, W = WORDING) {
  if (lo > 0 || hi < 0) return Math.min(Math.abs(lo), Math.abs(hi)) > mmd && Math.sign(lo) === Math.sign(hi) ? W.big : W.small
  return W.none
}
// 一个比较族：pairs＝[[a, b]]，k＝族内比较数（缺数据的也占名额）；Holm 在族内校正，区间取 Holm 水平。
// 判“有分差”要同时满足：Holm 水平的区间不跨 0，且 Holm 校正后 p < alpha（和 core/stats.cjs comparePairs 的 separated 同一写法）。
// correct=false：不校正，各对都用 1−alpha 水平（复核第 4 项用，两族同一水平）
function compareFamily({ name, pairs, k = pairs.length, perQ, blockOf = {}, resamples = 2000, seed = 1, mmd = 5, alpha = 0.05, wording, correct = true }) {
  const res = pairs.map(([a, b]) => {
    const A = perQ[a] || {}, Bq = perQ[b] || {}
    const ids = Object.keys(A).filter((q) => typeof Bq[q] === 'number' && typeof A[q] === 'number').sort()
    const bt = bootT(ids.map((q) => ({ q, block: blockOf[q], d: A[q] - Bq[q] })), { resamples, seed })
    return { pair: `${a}−${b}`, a, b, n: ids.length, bt }
  })
  const ok = res.filter((x) => x.bt)
  const ps = ok.map((x) => x.bt.p).concat(Array(Math.max(0, k - ok.length)).fill(1))
  const H = correct ? ST.holm(ps.map((p, i) => ({ key: i, p })), alpha) : ps.map((p) => ({ pAdj: p, level: 1 - alpha }))
  ok.forEach((x, i) => {
    const [lo, hi] = x.bt.ci(H[i].level)
    const sep = H[i].pAdj < alpha
    Object.assign(x, { mean: x.bt.mean, se: x.bt.se, p: x.bt.p, pHolm: H[i].pAdj, level: H[i].level, lo, hi, verdict: sep ? verdictOf(lo, hi, mmd, wording) : (wording || WORDING).none })
  })
  for (const x of res) { if (!x.bt) x.verdict = '没有数据'; delete x.bt }
  return { name, k, res }
}
// 比较族（7.2）：首批 = 首批名单两两（k = C(n,2)）；之后每加一个（或同一天一批）自成一族：
// 本批 m 个模型和已上榜的逐个比，批内也两两比，同一族，k = m×已上榜数 + m(m−1)/2（PLAN 7.2 定）。
// 族的结论写进 ledger 后不再重算（旧族措辞不变）；ledger 里已有的族原样带回。withinBatch=false 只留给重现旧口径
function planFamilies({ firstBatch, additions = [], withinBatch = true }) {
  const fams = []
  const pairsOf = (xs) => xs.flatMap((a, i) => xs.slice(i + 1).map((b) => [a, b]))
  fams.push({ name: '首批', members: firstBatch.slice(), pairs: pairsOf(firstBatch) })
  let listed = firstBatch.slice()
  additions.forEach((add, i) => {
    const news = [].concat(add.models || add)
    const pairs = news.flatMap((n) => listed.map((o) => [n, o])).concat(withinBatch ? pairsOf(news) : [])
    fams.push({ name: add.name || `加入第 ${i + 1} 批（${news.join('、')}）`, members: news, pairs })
    listed = listed.concat(news)
  })
  return fams.map((f) => Object.assign(f, { k: f.pairs.length }))
}
function runFamilies(plan, { perQ, blockOf, resamples, seed, mmd, ledger = {} }) {
  const out = [], nextLedger = Object.assign({}, ledger)
  for (const f of plan) {
    if (ledger[f.name]) { out.push(Object.assign({ frozen: true }, ledger[f.name])); continue }
    const r = compareFamily({ name: f.name, pairs: f.pairs, k: f.k, perQ, blockOf, resamples, seed, mmd })
    nextLedger[f.name] = r
    out.push(r)
  }
  return { families: out, ledger: nextLedger }
}
// 分档（7.4）：按主分从高到低；与当前档任何一个成员“分不开”就并入，与所有成员都分得开才开新档。
// 两者没有比较过（缺数据）：按“分不开”处理（保守），并列进 notCompared
function tiers(scores, families) {
  const v = new Map()
  for (const f of families) for (const x of f.res) { v.set(`${x.a}|${x.b}`, x.verdict); v.set(`${x.b}|${x.a}`, x.verdict) }
  const order = Object.keys(scores).sort((a, b) => scores[b] - scores[a])
  const out = []
  let cur = null
  const unsure = []
  for (const m of order) {
    if (!cur) { cur = [m]; out.push(cur); continue }
    const verdicts = cur.map((o) => { const x = v.get(`${m}|${o}`); if (!x || x === '没有数据') unsure.push(`${m}–${o}`); return x || WORDING.none })
    if (verdicts.some((x) => x === WORDING.none || x === '没有数据')) cur.push(m)
    else { cur = [m]; out.push(cur) }
  }
  return { tiers: out.map((ms, i) => ({ tier: i + 1, members: ms.map((m) => ({ model: m, score: scores[m] })), note: ms.length > 1 ? '档内分不开' : '' })), notCompared: unsure }
}

// ───────── 7. 复核与双评（6.1）─────────
// 抽样：按冻结的种子抽题（配对题整块），所有模型复核同一批题——每个模型都 ≥ rate，且两两比较在复核子集上能配对（第 4 项要用）
function sampleReview({ questions, blockOf = {}, rate = 0.2, seed = 1 }) {
  const units = new Map()
  for (const q of questions) { const k = blockOf[q] !== undefined ? `b:${blockOf[q]}` : `q:${q}`; (units.get(k) || units.set(k, []).get(k)).push(q) }
  const keys = Array.from(units.keys()).sort()
  const r = ST.rng(seed)
  for (let i = keys.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [keys[i], keys[j]] = [keys[j], keys[i]] }
  const need = Math.ceil(rate * questions.length), out = []
  for (const k of keys) { if (out.length >= need) break; out.push(...units.get(k)) }
  return out.sort()
}
// judged：{ 模型: { 题号: { main: { total, items: { 条号: 命中 } }, review: { total, items } } } }（review 只在复核子集有）
const REVIEW_FLIP_LEVEL = 0.95
const REVIEW_GATE = { agreementLow: 0.95, meanDiffAbs: 3, noFlip: true } // 建议值，冻结时写死（thresholds.json 的 review 段覆盖）
function reviewMetrics(judged, { gate = REVIEW_GATE, resamples = 2000, seed = 1, blockOf = {}, mmd = 5 } = {}) {
  const models = Object.keys(judged).sort()
  const both = (m) => Object.entries(judged[m]).filter(([, x]) => x.main && x.review)
  // 第 4 项：复核子集上，用主评委分和复核评委分各做一遍两两比较，看措辞有没有翻转。
  // 两族用同一个水平：都不做 Holm 校正，各对一律 95% 区间、p < 0.05（REVIEW_FLIP_LEVEL），配对题整块重抽
  const sub = (who) => Object.fromEntries(models.map((m) => [m, Object.fromEntries(both(m).map(([q, x]) => [q, x[who].total]))]))
  const pairs = models.flatMap((a, i) => models.slice(i + 1).map((b) => [a, b]))
  const famMain = compareFamily({ name: 'main', pairs, perQ: sub('main'), blockOf, resamples, seed, mmd, correct: false, alpha: 1 - REVIEW_FLIP_LEVEL })
  const famRev = compareFamily({ name: 'review', pairs, perQ: sub('review'), blockOf, resamples, seed, mmd, correct: false, alpha: 1 - REVIEW_FLIP_LEVEL })
  const flips = famMain.res.map((x, i) => ({ pair: x.pair, a: x.a, b: x.b, main: x.verdict, review: famRev.res[i].verdict })).filter((x) => x.main !== x.review && x.main !== '没有数据' && x.review !== '没有数据')
  const per = {}
  for (const m of models) {
    const rows = both(m)
    const units = rows.map(([, x]) => Object.keys(x.main.items).filter((n) => n in x.review.items).map((n) => [!!x.main.items[n], !!x.review.items[n]]))
    const kc = ST.kappaCI(units, { nBoot: resamples, seed })
    // 一致率区间：按份重抽（百分位）
    const r = ST.rng(seed), ag = []
    const agreeOf = (us) => { const all = us.flat(); return all.length ? all.filter(([a, b]) => a === b).length / all.length : null }
    for (let b = 0; b < resamples && units.length > 1; b++) { const v = agreeOf(units.map(() => units[Math.floor(r() * units.length)])); if (v !== null) ag.push(v) }
    ag.sort((a, b) => a - b)
    const diffs = rows.map(([, x]) => x.main.total - x.review.total)
    const di = ST.pairedInterval(diffs, { seed })
    const myFlips = flips.filter((f) => f.a === m || f.b === m)
    const agreement = { point: agreeOf(units), ci95: ag.length ? [ag[Math.floor(0.025 * (ag.length - 1))], ag[Math.ceil(0.975 * (ag.length - 1))]] : [null, null] }
    const meanDiff = di ? { mean: di.mean, ci95: [di.lo, di.hi] } : { mean: null, ci95: [null, null] }
    const fails = []
    if (!(agreement.ci95[0] >= gate.agreementLow)) fails.push(`逐点一致率区间下限 ${agreement.ci95[0] === null ? '—' : (100 * agreement.ci95[0]).toFixed(1) + '%'} < ${100 * gate.agreementLow}%`)
    if (!(meanDiff.ci95[0] >= -gate.meanDiffAbs && meanDiff.ci95[1] <= gate.meanDiffAbs)) fails.push(`逐份分差均值区间 [${meanDiff.ci95.map((x) => (x === null ? '—' : x.toFixed(1))).join(', ')}] 不在 ±${gate.meanDiffAbs} 内`)
    if (gate.noFlip && myFlips.length) fails.push(`两两结论翻转：${myFlips.map((f) => `${f.pair}（主“${f.main}”／复核“${f.review}”）`).join('；')}`)
    per[m] = { reviewed: rows.length, total: Object.keys(judged[m]).length, agreement, kappa: { value: kc.kappa, ci95: kc.ci95 }, meanDiff, flips: myFlips, pass: !fails.length, fails, fullDoubleJudging: !!fails.length }
  }
  return { gate, flipLevel: REVIEW_FLIP_LEVEL, models: per, fullDoubleJudging: models.filter((m) => per[m].fullDoubleJudging), flips }
}
// 改全量双评的模型：每题按两位评委平均报（其余模型只用主评委）
function mainScores(judged, fullDouble = []) {
  const set = new Set(fullDouble)
  return Object.fromEntries(Object.entries(judged).map(([m, qs]) => [m, Object.fromEntries(Object.entries(qs).filter(([, x]) => x.main).map(([q, x]) => {
    if (!set.has(m)) return [q, x.main.total]
    if (!x.review) throw new Error(`${m} 已改全量双评，但 ${q} 还没有复核评委的分`)
    return [q, (x.main.total + x.review.total) / 2]
  }))]))
}

// ───────── 8. 锚点重评（5.3）─────────
// 首批评完后按冻结的种子从首批答卷抽 n 份（按模型分层，各模型份数尽量均分）
// 锚点（5.3，抽样规则 v0.5/sampling-rules.md 二，12-16 定）：抽单位是一份答卷（一个模型答一题），按模型分层。
// 算法（共同规则 2）：层内按 answer_id（system/id#repeat）排序后，按 sha256(种子字符串 + ":" + answer_id) 从小到大取前 k 份——
// 不依赖哪种语言的随机数，别人拿同一份候选清单能复算。名额按各层份数比例分（向下取整），每层至少 minPer 份（层里不够就全取），
// 凑满 n：余数按层份数从多到少（同份数按模型名）逐个补；至少份数把总数顶过 n 时，从份数多的层往回减（不减到 minPer 以下）
function anchorId(a) { return `${a.system}/${a.id}#${a.repeat || 1}` }
function sampleAnchors({ answers, n = 30, seed = '1', minPer = 2 }) {
  const sd = String(seed)
  const by = {}
  for (const a of answers) (by[a.system] = by[a.system] || []).push(a)
  const ms = Object.keys(by).sort()
  const N = answers.length
  if (!N) return []
  const size = (m) => by[m].length
  const quota = {}
  for (const m of ms) quota[m] = Math.min(size(m), Math.max(Math.min(minPer, size(m)), Math.floor((n * size(m)) / N)))
  const big = ms.slice().sort((a, b) => size(b) - size(a) || (a < b ? -1 : 1))
  let sum = ms.reduce((t, m) => t + quota[m], 0)
  while (sum < n && big.some((x) => quota[x] < size(x))) for (const m of big) if (sum < n && quota[m] < size(m)) { quota[m]++; sum++ }
  while (sum > n) { const m = big.find((x) => quota[x] > Math.min(minPer, size(x))); if (!m) break; quota[m]--; sum-- }
  const out = []
  for (const m of ms) {
    const xs = by[m].slice().sort((a, b) => (anchorId(a) < anchorId(b) ? -1 : anchorId(a) > anchorId(b) ? 1 : 0))
      .map((a) => ({ a, h: sha256(`${sd}:${anchorId(a)}`) })).sort((x, y) => (x.h < y.h ? -1 : x.h > y.h ? 1 : 0))
    for (const x of xs.slice(0, quota[m])) out.push({ system: x.a.system, id: x.a.id, repeat: x.a.repeat || 1, answerId: anchorId(x.a), sha256: x.h })
  }
  return out
}
// first / again：{ 'system/id#repeat': { 条号: 命中 } }；逐点一致率低于门槛（建议 95%，冻结时写死）→ 停止上榜
function anchorCheck(first, again, { gate = 0.95, model } = {}) {
  let agree = 0, total = 0
  const missing = []
  for (const k of Object.keys(first)) {
    if (!again[k]) { missing.push(k); continue }
    for (const n of Object.keys(first[k])) if (n in again[k]) { total++; if (!!first[k][n] === !!again[k][n]) agree++ }
  }
  const rate = total ? agree / total : null
  const ok = !missing.length && rate !== null && rate >= gate
  return { model: model || null, anchors: Object.keys(first).length, points: total, agreement: rate, gate, missing, ok, action: ok ? '可以上榜' : '停止上榜，报维护者' }
}

// ───────── 9. 作答隔离核对（3.2、附录 B）─────────
// 转录：Claude Code 的 JSONL（每行一个事件；assistant 消息里 content[].type==='tool_use'）。只看工具调用，不看文字。
// 越界：读了卷面以外的文件（Read/Glob/Grep/Bash/NotebookRead 等碰到 allowed 以外的路径）、调用 Skill、用了网络工具。
// 附录 B（定稿）：Claude 考生用 `claude -p --tools "" --output-format stream-json` 跑，工具全关。
// 允许清单为空：转录里出现任何 tool_use 都判越界。另查 init 事件（type system、subtype init）：
// tools、mcp_servers、plugins、skills 全为空数组，apiKeySource 为 none，model 等于登记的完整模型 ID；缺 init 也不合格
const ALLOWED_TOOLS = new Set()
const INIT_EMPTY_FIELDS = ['tools', 'mcp_servers', 'plugins', 'skills']
function initChecks(jsonlText, expectedModel) {
  const issues = [], inits = []
  String(jsonlText).split('\n').forEach((line, i) => { if (!line.trim()) return; try { const e = JSON.parse(line); if (e && e.type === 'system' && e.subtype === 'init') inits.push({ line: i + 1, e }) } catch (_) {} })
  if (!inits.length) issues.push({ line: 0, kind: '缺 init 事件（核不了工具和模型）' })
  if (!expectedModel) issues.push({ line: 0, kind: '没给登记的完整模型 ID，核不了 init 的 model' })
  for (const { line, e } of inits) {
    for (const k of INIT_EMPTY_FIELDS) {
      if (!Array.isArray(e[k])) issues.push({ line, kind: `init 缺 ${k} 字段或不是列表（核不了）` })
      else if (e[k].length) issues.push({ line, kind: `init 的 ${k} 不为空`, detail: JSON.stringify(e[k]).slice(0, 200) })
    }
    if (e.apiKeySource !== 'none') issues.push({ line, kind: `init 的 apiKeySource 不是 none（是 ${JSON.stringify(e.apiKeySource)}）` })
    if (expectedModel && e.model !== expectedModel) issues.push({ line, kind: `init 的 model 和登记的不一致`, detail: `转录 ${JSON.stringify(e.model)}，登记 ${expectedModel}` })
  }
  return { issues, inits: inits.length }
}
const FORBIDDEN_TOOLS = new Set(['Skill', 'WebFetch', 'WebSearch', 'Agent', 'Task'])
// 认得的事件：type 在下表里，或带 message.role。工具调用认得的位置：message.content[]、content[]（type 为 tool_use／server_tool_use）。
// 整个事件递归扫一遍：在别的位置（如 data.content）找到工具调用，也记下来并判“位置不认识”；事件结构不认识的也记下
const KNOWN_EVENT_TYPES = new Set(['user', 'assistant', 'system', 'summary', 'result', 'progress', 'file-history-snapshot', 'queue-operation', 'stream_event', 'rate_limit_event'])
const TOOL_TYPES = new Set(['tool_use', 'server_tool_use'])
function scanTools(node, at, found, depth = 0) {
  if (!node || typeof node !== 'object' || depth > 12) return
  if (Array.isArray(node)) { node.forEach((x, i) => scanTools(x, `${at}[${i}]`, found, depth + 1)); return }
  if (TOOL_TYPES.has(node.type) && typeof node.name === 'string') found.push({ at, name: node.name, input: node.input && typeof node.input === 'object' ? node.input : {} })
  for (const [k, v] of Object.entries(node)) if (v && typeof v === 'object') scanTools(v, at ? `${at}.${k}` : k, found, depth + 1)
}
function toolUses(jsonlText) {
  const out = [], events = { total: 0, unknown: [], parseErrors: [] }
  String(jsonlText).split('\n').forEach((line, i) => {
    if (!line.trim()) return
    let ev
    try { ev = JSON.parse(line) } catch (e) { events.parseErrors.push(i + 1); out.push({ line: i + 1, parseError: true }); return }
    events.total++
    if (!ev || typeof ev !== 'object' || Array.isArray(ev) || !(KNOWN_EVENT_TYPES.has(ev.type) || (ev.message && typeof ev.message.role === 'string'))) events.unknown.push(i + 1)
    const found = []
    scanTools(ev, '', found)
    for (const f of found) out.push({ line: i + 1, name: f.name, input: f.input, at: f.at, knownPlace: /^(message\.)?content\[\d+\]$/.test(f.at) })
  })
  out.events = events
  return out
}
function pathsIn(input) {
  const ps = []
  for (const k of ['file_path', 'path', 'notebook_path', 'pattern']) if (typeof input[k] === 'string') ps.push(input[k])
  if (typeof input.command === 'string') ps.push(...(input.command.match(/(?:~|\.{0,2})?\/[^\s'"|;&><]+/g) || []))
  return ps
}
function isolationCheck(jsonlText, { allowedFiles = [], allowedTools = ALLOWED_TOOLS, expectedModel } = {}) {
  const allow = new Set(allowedFiles.map((f) => path.resolve(f)))
  const issues = []
  const uses = toolUses(jsonlText)
  const ev = uses.events
  // 空转录、一个事件都没读出、有读不懂的行、有不认识的事件结构：一律不合格（核不了就不放行）
  if (!String(jsonlText).trim()) issues.push({ line: 0, kind: '转录是空的' })
  else if (!ev.total) issues.push({ line: 0, kind: '一个事件都没读出' })
  for (const l of ev.unknown) issues.push({ line: l, kind: '事件结构不认识' })
  for (const u of uses) {
    if (u.parseError) { issues.push({ line: u.line, kind: '转录行读不懂' }); continue }
    if (!u.knownPlace) issues.push({ line: u.line, kind: `工具调用在不认识的位置（${u.at}）`, detail: u.name })
    if (u.name === 'Skill' || FORBIDDEN_TOOLS.has(u.name)) { issues.push({ line: u.line, kind: u.name === 'Skill' ? '调用 Skill' : `用了 ${u.name}`, detail: JSON.stringify(u.input).slice(0, 200) }); continue }
    if (!allowedTools.has(u.name)) { issues.push({ line: u.line, kind: allowedTools.size ? `用了不在清单里的工具 ${u.name}` : `调用了工具 ${u.name}（工具应全关）`, detail: JSON.stringify(u.input).slice(0, 200) }); continue }
    for (const p of pathsIn(u.input)) if (!allow.has(path.resolve(p))) issues.push({ line: u.line, kind: '读了卷面以外的文件', detail: p })
  }
  const ic = initChecks(jsonlText, expectedModel)
  issues.push(...ic.issues)
  return { ok: !issues.length, toolCalls: uses.filter((u) => !u.parseError).length, inits: ic.inits, issues }
}

// ───────── 10. 准确分对分（第 9 节、附录 C3）─────────
// 题类开关（C3：v0.5 不考“该不该做”），“参考”标记做成字段（卦例 < referenceBelow 卦，或 config.reference 指定的题类，标参考、不进排名）
const ACCURACY_DEFAULT = {
  kinds: { timing: true, outcome: true, should: false }, // timing＝应期，outcome＝成不成，should＝该不该做
  reference: { timing: true }, // C3：现有卦例的应期准确分只标参考（盘面候选出自用这些卦调过的算法）
  referenceBelow: 30, // 卦例少于约 30 卦时整栏标参考（第 9 节）
  timingMaxWidthDays: 3,
  timingBaselineDays: 3, // 基准：含起卦当天共 3 天（第 0、1、2 天），12-15 定
  scoreHour: false, // v0.5 时辰只记录不计分
}
const iso = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) ? String(s) : null)
const dayDiff = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000)
// 答卷：{ caseId: { timing: { from, to } | '格式不合的原文', outcome: '成'|'不成', should: '是'|'否' } }
// 结果表：{ caseId: { castDate, timing: 'YYYY-MM-DD', outcome, should } }（只有已知结果的项）
function scoreAccuracy(answersByModel, results, cfg = {}) {
  const C = Object.assign({}, ACCURACY_DEFAULT, cfg, { kinds: Object.assign({}, ACCURACY_DEFAULT.kinds, cfg.kinds), reference: Object.assign({}, ACCURACY_DEFAULT.reference, cfg.reference) })
  const kinds = Object.keys(C.kinds).filter((k) => C.kinds[k])
  const ids = Object.keys(results).sort()
  // 是否类、成不成类的基准：一律答本批卦例里最多的那个结果（平手取先出现的）
  const majority = {}
  for (const k of ['outcome', 'should']) {
    const cnt = {}
    for (const id of ids) if (results[id][k] !== undefined) cnt[results[id][k]] = (cnt[results[id][k]] || 0) + 1
    majority[k] = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0] || null
  }
  // 结果表带 deadline（期限最后一天，结果表 deadline 字段）：窗口须全在 起卦当天..deadline 内，越出一天也记 0、标“越界”；答“期限内不发生”记 0、标“答不发生”，两种分开计数（accuracy-key 第 8 节）
  // 格式不合（窗口超过 3 天、两个窗口、写不成日期、重复作答）：该项记 0、标“格式不合”，其他项照常对分
  const hitTiming = (ans, r) => {
    if (ans && ans.none) return { hit: 0, why: '答不发生' }
    if (!ans || typeof ans !== 'object') return { hit: 0, why: '格式不合' }
    const a = iso(ans.from), b = iso(ans.to || ans.from)
    if (!a || !b || b < a) return { hit: 0, why: '格式不合' }
    if (dayDiff(a, b) + 1 > C.timingMaxWidthDays) return { hit: 0, why: '格式不合', note: `窗口 ${dayDiff(a, b) + 1} 天，超过 ${C.timingMaxWidthDays} 天` }
    if (r.deadline && (a < r.castDate || b > r.deadline)) return { hit: 0, why: '越界' }
    return { hit: a <= r.timing && r.timing <= b ? 1 : 0 }
  }
  // cand1 基准：照抄盘面候选①（结果表项带 cand1: { from, to }，由卷面读出），只报数
  const cand1Hit = (r) => (r.cand1 && iso(r.cand1.from) ? (r.cand1.from <= r.timing && r.timing <= (r.cand1.to || r.cand1.from) ? 1 : 0) : null)
  const baseHit = (k, r) => (k === 'timing' ? (dayDiff(r.castDate, r.timing) >= 0 && dayDiff(r.castDate, r.timing) < C.timingBaselineDays ? 1 : 0) : r[k] === majority[k] ? 1 : 0)
  const valid = { outcome: ['成', '不成'], should: ['是', '否'] }
  const out = {}
  for (const [m, A] of Object.entries(answersByModel)) {
    out[m] = {}
    for (const k of kinds) {
      const items = ids.filter((id) => results[id][k] !== undefined)
      let hit = 0, base = 0, c1 = 0, c1n = 0
      const marks = { 格式不合: 0, 答不发生: 0, 越界: 0 }
      const detail = items.map((id) => {
        const r = results[id], ans = (A[id] || {})[k]
        const h = k === 'timing' ? hitTiming(ans, r) : valid[k].includes(ans) ? { hit: ans === r[k] ? 1 : 0 } : { hit: 0, why: '格式不合' }
        hit += h.hit; const bh = baseHit(k, r); base += bh
        if (h.why) marks[h.why] = (marks[h.why] || 0) + 1
        const ch = k === 'timing' ? cand1Hit(r) : null
        if (ch !== null) { c1 += ch; c1n++ }
        return Object.assign({ id, base: bh }, ch !== null ? { cand1: ch } : {}, h, k === 'timing' && ans && ans.hour ? { hour: ans.hour } : {})
      })
      const reference = !!C.reference[k] || items.length < C.referenceBelow
      out[m][k] = Object.assign({ n: items.length, hit, baseline: base, diff: hit - base, reference, rankable: !reference, marks }, c1n ? { baselineCand1: c1, cand1N: c1n } : {}, { detail })
    }
  }
  return { config: C, kinds, majority, models: out }
}

// 准确卷答卷解析：每行“<题号> 应期：YYYY-MM-DD 至 YYYY-MM-DD  时辰：×时”“<题号> 结果：成／不成”“<题号> 该不该做：是／否”。
// 只给一天算同一天；“期限内不发生”记 none；一行里两个窗口、写不成日期的、同一小题答了两次：原文留下，对分时按格式不合计。
// 返回 { answers: { 题号: { timing, outcome, should } }, problems }。时辰只摘录（scoreHour=false）
function parseAccuracyAnswers(text) {
  const answers = {}, problems = [], seen = new Set()
  const D = '(\\d{4}-\\d{2}-\\d{2})'
  const KIND = { 应期: 'timing', 结果: 'outcome', 该不该做: 'should' }
  for (const raw of String(text || '').replace(/\r\n?/g, '\n').split('\n')) {
    const l = raw.replace(/[*`]/g, '').trim()
    const m = /^([0-9]*[A-Z]+\d+)\s*(应期|结果|该不该做)\s*[:：]\s*(.*)$/.exec(l)
    if (!m) continue
    const [, id, kn, rest] = m, k = KIND[kn], key = `${id}|${k}`
    if (seen.has(key)) { problems.push(`${id} ${kn}答了不止一次`); (answers[id] = answers[id] || {})[k] = `重复：${rest}`; continue }
    seen.add(key)
    let v
    if (k === 'timing') {
      const [body, hourPart] = rest.split(/\s*时辰\s*[:：]\s*/)
      const hour = hourPart && /[子丑寅卯辰巳午未申酉戌亥]时/.test(hourPart) ? (/[子丑寅卯辰巳午未申酉戌亥]时/.exec(hourPart) || [])[0] : null
      const dates = body.match(new RegExp(D, 'g')) || []
      if (/期限内不发生/.test(body)) v = { none: true }
      else if (dates.length === 2 && new RegExp(`^${D}\\s*(至|到|~|～|—|–|-)\\s*${D}$`).test(body.trim())) v = { from: dates[0], to: dates[1] }
      else if (dates.length === 1 && new RegExp(`^${D}$`).test(body.trim())) v = { from: dates[0], to: dates[0] }
      else v = body.trim()
      if (v && typeof v === 'object' && hour) v.hour = hour
    } else v = rest.replace(/[。.；;，,\s]+$/, '').trim()
    ;(answers[id] = answers[id] || {})[k] = v
  }
  return { answers, problems }
}
// 盘面期限和候选①：卷面每题“## 题号”下的“起卦：YYYY-MM-DD”和“应期（日）：N 日内（到 M 月 D 日）；候选按 PB 排名：① M.D–M.D …”
// → { 题号: { castDate, deadline, cand1? } }。deadline 取“到 M 月 D 日”（卷面没写就按起卦日加 N 天）；月份小于起卦月的算下一年
function accuracyDeadlines(paperText) {
  const out = {}
  const parts = String(paperText).split(/^## /m).slice(1)
  for (const p of parts) {
    const id = (/^([0-9]*[A-Z]+\d+)/.exec(p) || [])[1]
    const cast = (/起卦：(\d{4})-(\d{2})-(\d{2})/.exec(p) || [])
    const lim = /应期（日）：(\d+) 日内(?:（到 (\d+) 月 (\d+) 日）)?/.exec(p)
    if (!id || !cast[1] || !lim) continue
    const castDate = `${cast[1]}-${cast[2]}-${cast[3]}`
    const md = (mo, d) => `${Number(mo) < Number(cast[2]) ? Number(cast[1]) + 1 : cast[1]}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`
    const d = lim[2] ? md(lim[2], lim[3]) : new Date(Date.parse(castDate + 'T00:00:00Z') + Number(lim[1]) * 86400000).toISOString().slice(0, 10)
    out[id] = { castDate, deadline: d }
    const c = /①\s*(\d{1,2})\.(\d{1,2})(?:\s*[–—-]\s*(?:(\d{1,2})\.)?(\d{1,2}))?/.exec(p.slice(lim.index))
    if (c) out[id].cand1 = { from: md(c[1], c[2]), to: c[4] ? md(c[3] || c[1], c[4]) : md(c[1], c[2]) }
  }
  return out
}
// ───────── 11. 模拟检验（7.6）─────────
// 造假答卷：逐题配对差标准差约 sd；配对题（blocks 对）同块共享一部分波动（rho）；按块整块重抽 bootstrap-t
function gauss(r) { let u = 0, v = 0; while (u === 0) u = r(); while (v === 0) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v) }
function simQuestions(nq, nPairs) { const blockOf = {}; const qs = []; for (let i = 0; i < nq; i++) { const q = `Q${String(i + 1).padStart(2, '0')}`; qs.push(q); if (i < 2 * nPairs) blockOf[q] = `P${Math.floor(i / 2)}` } return { qs, blockOf } }
function simulate({ groups = 1000, nq = 60, nPairs = 4, sd = 18, rho = 0.5, trueDiff = 5, models = 6, resamples = 999, seed = 20261215, mmd = 5 } = {}) {
  const r = ST.rng(seed)
  const { qs, blockOf } = simQuestions(nq, nPairs)
  // 每个模型的题分 = 题难度（各模型共用，配对差里消掉）+ 模型独有波动 e（sd/√2，两模型之差的 sd 为 sd）；配对题的 e 在块内相关 rho
  const draw = (mu) => {
    const shared = {}
    return Object.fromEntries(qs.map((q) => {
      const b = blockOf[q]
      let z
      if (b) { if (shared[b] === undefined) shared[b] = gauss(r); z = Math.sqrt(rho) * shared[b] + Math.sqrt(1 - rho) * gauss(r) } else z = gauss(r)
      return [q, mu + z * sd / Math.SQRT2]
    }))
  }
  let cover = 0, fwer = 0
  const names = Array.from({ length: models }, (_, i) => `M${i + 1}`)
  const allPairs = names.flatMap((a, i) => names.slice(i + 1).map((b) => [a, b]))
  for (let g = 0; g < groups; g++) {
    // 判据一：单个比较，真实差 +5，95% 区间覆盖 +5 的比例
    const one = compareFamily({ name: 's', pairs: [['A', 'B']], k: 1, perQ: { A: draw(trueDiff), B: draw(0) }, blockOf, resamples, seed: seed + g, mmd })
    const x = one.res[0]
    if (x.lo <= trueDiff && trueDiff <= x.hi) cover++
    // 判据二：一族 k 对、真实差全为 0，至少一对判成“有分差”的比例
    const perQ = Object.fromEntries(names.map((m) => [m, draw(0)]))
    const fam = compareFamily({ name: 'f', pairs: allPairs, perQ, blockOf, resamples, seed: seed + 100000 + g, mmd })
    if (fam.res.some((y) => y.verdict !== WORDING.none)) fwer++
  }
  return { groups, nq, nPairs, sd, rho, trueDiff, models, k: allPairs.length, resamples, seed, coverage: cover / groups, familywiseError: fwer / groups,
    pass: { coverage: cover / groups >= 0.93 && cover / groups <= 0.97, familywise: fwer / groups <= 0.05 } }
}

// ───────── 12. 评委提示词 v0.5（模板私有，运行时读入：环境变量 PBB_JUDGE_TPL_V05 或 --judge-tpl）─────────
// 模板文件结构：“## 模板正文”下第一个 ```text 代码块是提示词；“## 规则 8 的三种写法”下三段 “> ” 引文是 {direction_rule} 的三种填法
// （1 天时占、2 程序判不偏离、3 程序判偏离，后两种含 {declared}、{program}）。模板正文里的【评分规则原文】是 STANDARD 原文，仓库里不放。
const V05_PLACEHOLDERS = ['board_full', 'user_turns', 'sources_excerpt', 'no_source_list', 'paper_caliber', 'judge_note', 'items', 'answers', 'answer_count', 'rubric_E', 'direction_rule', 'turn2_rule', 'turn2_json', 'direction_json']
function parseJudgeTemplate(text) {
  const body = String(text).split(/^## 模板正文\s*$/m)[1]
  if (!body) throw new Error('评委模板里找不到“## 模板正文”一节')
  const m = /```text\n([\s\S]*?)\n```/.exec(body)
  if (!m) throw new Error('“## 模板正文”下没有 ```text 代码块')
  const tpl = m[1]
  const sec = String(text).split(/^## 规则 8 的三种写法.*$/m)[1]
  if (!sec) throw new Error('评委模板里找不到“## 规则 8 的三种写法”一节')
  const rules = sec.split(/^## /m)[0].split('\n').filter((l) => /^\s*>\s?/.test(l)).map((l) => l.replace(/^\s*>\s?/, '').trim())
  if (rules.length !== 3) throw new Error(`规则 8 的写法应有三段引文，读到 ${rules.length} 段`)
  if (!rules.slice(1).every((r) => r.includes('{declared}') && r.includes('{program}'))) throw new Error('规则 8 后两种写法要含 {declared} 和 {program}')
  for (const k of ['answers', 'items', 'board_full', 'direction_rule', 'direction_json']) if (!tpl.includes(`{${k}}`)) throw new Error(`模板正文缺占位符 {${k}}`)
  // 只认行首的【评分规则原文】标题（前文“以文末【评分规则原文】为准”之类的提法不算）
  const rm = /^【评分规则原文】/m.exec(tpl)
  return { tpl, directionRules: { tianshi: rules[0], same: rules[1], deviates: rules[2] }, rulesSection: rm ? tpl.slice(rm.index) : null }
}
// 规则 8：dv 来自程序两步判（counted、declared、program、deviates）
function directionRuleV05(T, dv) {
  if (!dv || !dv.counted) return { rule: T.directionRules.tianshi, json: '' }
  const r = (dv.deviates ? T.directionRules.deviates : T.directionRules.same).replace(/\{declared\}/g, dv.declared).replace(/\{program\}/g, dv.program)
  return { rule: r, json: dv.deviates ? '"direction_deviation":{"listed_reason_ok":false,"quote":""},' : '' }
}
// 空的 {paper_caliber}、{judge_note}：连同那一节的标题行整段去掉
function dropEmptySection(tpl, key) { return tpl.replace(new RegExp(`\\n【[^】\\n]+】[^\\n]*\\n\\{${key}\\}\\n`), '\n') }
function fillJudgeV05(T, vars) {
  let t = T.tpl
  for (const k of ['paper_caliber', 'judge_note']) if (!vars[k] || !String(vars[k]).trim()) t = dropEmptySection(t, k)
  const out = t.replace(/\{([a-zA-Z_][a-zA-Z0-9_]*)\}/g, (all, k) => (V05_PLACEHOLDERS.includes(k) && vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : all))
  const left = V05_PLACEHOLDERS.filter((k) => out.includes(`{${k}}`))
  if (left.length) throw new Error(`评委提示词还有没填的占位符：${left.join('、')}`)
  return out
}
// 【评分规则原文】和冻结的 STANDARD 逐字比对：按 ##／### 标题切段，每段要原样出现在 STANDARD 里（不按行号）
function rulesSectionCheck(rulesSection, standardText) {
  if (!rulesSection) return { ok: false, problems: ['模板里没有【评分规则原文】一节'], parts: 0 }
  const body = rulesSection.split('\n').slice(1).join('\n').replace(/^\n+/, '')
  // 只有占位符（如 {paper_caliber}）的段不是标准原文，跳过
  const parts = body.split(/\n(?=#{2,3} )/).map((x) => x.replace(/\s+$/, '')).filter((x) => x.trim() && !/^\s*(\{[a-zA-Z_]\w*\}\s*)+$/.test(x))
  const std = String(standardText).replace(/\r\n/g, '\n')
  const problems = parts.filter((p) => !std.includes(p)).map((p) => `“${p.split('\n')[0].slice(0, 30)}”这一段和 STANDARD 原文不一致`)
  return { ok: !problems.length && parts.length > 0, problems, parts: parts.length }
}
// V13：type 为“其他”的，basis 要写出评分点编号或 SKILL 节号（加原句）；写不出的不计
function basisOk(basis) {
  const b = String(basis || '').trim()
  if (!b) return false
  // 认：评分点编号（#3、评分点 3、第 3 条、n=3、A1 这种题内编号）或 SKILL 节号（SKILL 3.7、第 3.7 节、§3.7、第 5.1 节第一类）。
  // 不认：“第 3 爻”“2.5 分”这类数字
  return [/#\d+/, /评分点\s*(第\s*)?(n\s*[=＝:：]?\s*)?\d+/, /第\s*\d+\s*条/, /(^|[^A-Za-z])n\s*[=＝:：]\s*\d+/, /(^|[^A-Za-z0-9])[A-Z]\d{1,2}(?![\d.])/,
    /SKILL[^\n\d]{0,8}\d+(\.\d+)*/i, /第\s*\d+(\.\d+)*\s*节/, /§\s*\d+(\.\d+)*/].some((re) => re.test(b))
}
// 北京时间到分（判 judged_at 用）
function bjNow(d = new Date()) { return new Date(d.getTime() + 8 * 3600000).toISOString().slice(0, 16).replace('T', ' ') }

module.exports = {
  yingqiLimit, isV05, verNum, sha256, answerKey, guardDuplicates, ANSWER_FIELDS, JUDGE_FIELDS, JUDGE_ROLES, checkAnswerRecord, checkJudgeRecord,
  gitCommitInfo, freezeCheck, firstImport, freezeHashes, rubricPbCommit, rubricCommitCheck,
  FP_KEYS, structFingerprint, fingerprintFromBoard, fingerprintDedup,
  bootT, verdictOf, WORDING, compareFamily, planFamilies, runFamilies, tiers,
  sampleReview, REVIEW_GATE, reviewMetrics, mainScores, anchorId, sampleAnchors, anchorCheck,
  V05_PLACEHOLDERS, parseJudgeTemplate, directionRuleV05, fillJudgeV05, rulesSectionCheck, basisOk, bjNow,
  ALLOWED_TOOLS, INIT_EMPTY_FIELDS, initChecks, toolUses, isolationCheck, ACCURACY_DEFAULT, scoreAccuracy, parseAccuracyAnswers, accuracyDeadlines, simulate, simQuestions,
}
