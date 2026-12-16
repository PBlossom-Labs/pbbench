// v0.5 正式评分的双评委合并（report --dual 主+第二、v05 dual-pack）。不给 --dual 就和以前完全一样。
// 两种口径（--dual-scope）：
//   all（默认，A 方案，Xik 12-16 定）：两位评委判全部评分点（读盘、处境、负分行），另加两项不在逐条 items 里的判定——
//     读错盘（评委 fatal_errors 核对后还算读错盘的，有没有）、方向偏离的理由成不成立（direction_deviation.listed_reason_ok，
//     只在至少一位判了“偏离”时比）。判得不一样的一律交第三方盲裁（看不到是谁判的），按裁定计；一致的按一致结果计。
//     没裁的：逐条评分点、方向理由暂按主评委；读错盘暂按“任一位判了就算”（和两评委平均时的封顶规则一样）。
//     一般错项（降级的 fatal）、违背原书（against_source）、E 分不是是非判定，仍只取主评委。
//   situation（D 方案，留作回退）：只有处境条（正分、类别“处境”）双评加盲裁，其余只用主评委。
'use strict'
const fs = require('fs')
const path = require('path')

const SCOPES = ['all', 'situation']
const isSituation = (it) => !!it && it.points > 0 && it.type === '处境'
const inScope = (it, scope) => (scope === 'situation' ? isSituation(it) : !!it && it.points !== 0)
const dualName = (d) => `${d.main}+${d.second}`
const dualDir = (runDir, d) => path.join(runDir, 'dual', dualName(d) + (d.scope === 'situation' ? '-situation' : ''))
const rkey = (system, id, repeat, n) => `${system}/${id}#${repeat}|${n}`
const EXTRA = { fatal: '读错盘', direction: '方向偏离的理由' }
const label = (n) => (EXTRA[n] ? EXTRA[n] : `第 ${n} 条`)

const fatalQuotes = (c) => (c.fatalAll || []).filter((x) => x.fatal).map((x) => x.quote || x.text).filter(Boolean)
const ddOk = (c) => c && c.directionDeviation && typeof c.directionDeviation.listed_reason_ok === 'boolean'

// 两位评委在一份答卷上要比的判定（用纠正后的 hit：引文核对、quotes 核对之后的）
function situationSides(q, chkMain, chkSecond, scope = 'situation') {
  const out = []
  for (const qi of q.items.filter((it) => inScope(it, scope))) {
    const a = chkMain && chkMain.items.find((x) => x.n === qi.n)
    const b = chkSecond && chkSecond.items.find((x) => x.n === qi.n)
    out.push({ n: qi.n, item: qi, a, b, both: !!(a && b && !a.notJudged && !b.notJudged) })
  }
  if (scope === 'all' && chkMain) {
    const side = (c) => ({ hit: c.fatal.length > 0, quotes: fatalQuotes(c) })
    out.push({ n: 'fatal', item: { points: null, text: '答卷有没有读错盘（体用认反、生克说反、无中生有、月令五态说错这类，见评分规则）。有写 true，没有写 false。' }, a: side(chkMain), b: chkSecond ? side(chkSecond) : null, both: !!chkSecond })
    const dm = chkMain.directionDeviation, ds = chkSecond && chkSecond.directionDeviation
    if (ddOk(chkMain) && ddOk(chkSecond) && (dm.deviates === true || ds.deviates === true)) {
      const side2 = (d) => ({ hit: d.listed_reason_ok, quotes: d.quote ? [d.quote] : [] })
      out.push({ n: 'direction', item: { points: null, text: '答卷的方向和盘的方向不一致时，答卷有没有写出站得住的理由。理由成立写 true，不成立写 false。' }, a: side2(dm), b: side2(ds), both: true })
    }
  }
  return out
}

// 合并：主评委的判定为底，口径内的判定换成“两位一致的结果”或“盲裁裁定”。ruling(n) 返回 true/false，或 undefined（还没裁）
function mergeDual(q, chkMain, chkSecond, ruling = () => undefined, scope = 'situation') {
  const info = { scope, situation: 0, agreed: 0, disputed: 0, ruled: 0, pending: 0, secondMissing: 0, changed: 0, pendingItems: [], extraDisputed: { fatal: 0, direction: 0 } }
  const byN = new Map()
  const extra = {}
  for (const s of situationSides(q, chkMain, chkSecond, scope)) {
    const isExtra = !!EXTRA[s.n]
    if (!isExtra && (!s.a || s.a.notJudged)) continue
    info.situation++
    const main = !!s.a.hit
    let hit = main, status
    if (!s.both) { status = '第二评委缺判'; info.secondMissing++ }
    else if (main === !!s.b.hit) { status = '两位一致'; info.agreed++ }
    else {
      info.disputed++
      if (isExtra) info.extraDisputed[s.n]++
      const r = ruling(s.n)
      if (typeof r === 'boolean') { hit = r; status = '盲裁'; info.ruled++ } else {
        // 读错盘没裁：任一位判了就算（封顶从严）；其余暂按主评委
        if (s.n === 'fatal') hit = true
        status = s.n === 'fatal' ? '待裁（暂按任一评委判了就算）' : '待裁（暂按主评委）'; info.pending++; info.pendingItems.push(label(s.n))
      }
    }
    if (hit !== main) info.changed++
    const dual = { status, main, second: s.both ? !!s.b.hit : null }
    if (isExtra) extra[s.n] = { hit, dual }
    else byN.set(s.n, { hit, dual })
  }
  const items = chkMain.items.map((it) => (byN.has(it.n) ? Object.assign({}, it, byN.get(it.n)) : it))
  const chk = Object.assign({}, chkMain, { items })
  if (extra.fatal) {
    const f = extra.fatal
    if (!f.hit) Object.assign(chk, { fatal: [], fatalAll: (chkMain.fatalAll || []).filter((x) => !x.fatal) })
    else if (!chkMain.fatal.length) Object.assign(chk, { fatal: chkSecond.fatal.slice(), fatalAll: (chkMain.fatalAll || []).concat((chkSecond.fatalAll || []).filter((x) => x.fatal)) })
    chk.fatalDual = f.dual
  }
  if (extra.direction) chk.directionDeviation = Object.assign({}, chkMain.directionDeviation, { listed_reason_ok: extra.direction.hit, dual: extra.direction.dual })
  return { chk, info }
}

// 读裁定：各批目录 b01、b02……（老的不分批的包在本目录）各有 key.private.json（编号 → 答卷、各条 X/Y 对应哪位评委）
// ＋ rulings.json（{"0001": {"3": true, "fatal": false}}，照试评 r1–r3 的格式）。各批读齐合在一起
function batchDirs(dir) {
  const subs = fs.existsSync(dir) ? fs.readdirSync(dir).filter((x) => /^b\d+$/.test(x)).sort().map((x) => path.join(dir, x)) : []
  return (fs.existsSync(path.join(dir, 'key.private.json')) ? [dir] : []).concat(subs)
}
function loadRulings(dir) {
  const map = new Map(), bad = [], batches = []
  for (const bd of batchDirs(dir)) {
    const key = readJson(path.join(bd, 'key.private.json'))
    if (!key) continue
    const tag = bd === dir ? '' : `${path.basename(bd)} `
    const rul = readJson(path.join(bd, 'rulings.json')) || {}
    let total = 0, done = 0
    for (const [no, k] of Object.entries(key.answers || {})) for (const n of Object.keys(k.items)) {
      total++
      const v = rul[no] && rul[no][n]
      if (v === undefined) continue
      if (typeof v !== 'boolean') { bad.push(`${tag}${no} ${label(n)}：裁定要是 true 或 false`); continue }
      done++
      map.set(rkey(k.system, k.id, k.repeat, n), v)
    }
    for (const [no, items] of Object.entries(rul)) for (const n of Object.keys(items || {})) if (!(key.answers[no] && key.answers[no].items[n])) bad.push(`${tag}${no} ${label(n)}：盲裁包里没有这条`)
    batches.push({ name: path.basename(bd), total, done })
  }
  return { map, key: batches.length ? true : null, batches, bad }
}
function readJson(f) { return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null }

// 盲裁包：answers＝[{system, id, repeat, q, text, chkMain, chkSecond}]；rnd 为固定种子的随机数。
// 分批：每批分歧不超过 batchMax 条（一份答卷的分歧不拆开；单份就超过的自成一批），编号全局连续。
// 返回 { batches: [{ md, key, disputes, items }], disputes, items }：md 不带代号、评委名，X/Y 每条随机；key 存对应关系（.private.）
function buildPacket(answers, d, rnd, title, { batchMax = 60 } = {}) {
  const scope = d.scope || 'situation'
  const disputes = []
  for (const x of answers) {
    const items = situationSides(x.q, x.chkMain, x.chkSecond, scope).filter((s) => s.both && !!s.a.hit !== !!s.b.hit)
    if (items.length) disputes.push(Object.assign({}, x, { items }))
  }
  for (let i = disputes.length - 1; i > 0; i--) { const k = Math.floor(rnd() * (i + 1)); [disputes[i], disputes[k]] = [disputes[k], disputes[i]] }
  const groups = []
  for (const x of disputes) {
    const g = groups[groups.length - 1]
    if (g && g.n + x.items.length <= batchMax) { g.list.push(x); g.n += x.items.length } else groups.push({ list: [x], n: x.items.length })
  }
  const quoteLines = (c) => {
    const qs = Array.isArray(c.quotes) ? c.quotes.filter((s) => typeof s === 'string' && s.trim()) : []
    const L = qs.length ? qs.map((s, i) => `①②③④⑤⑥⑦⑧⑨⑩`[i] + `「${s}」`) : c.quote ? [`「${c.quote}」`] : []
    return L.length ? L.join(' ') : '（没引）'
  }
  const head = scope === 'situation'
    ? '每条是两位评委判得不一样的处境评分点。X、Y 是两位评委，每条随机对应，看不出是谁。只看答卷原文和评分点自己判：做到了写 true，没做到写 false。'
    : '每条是两位评委判得不一样的地方：评分点（读盘、处境）、负分行、读错盘、方向偏离的理由。X、Y 是两位评委，每条随机对应，看不出是谁。只看答卷原文和每条下面的说明自己判：正分评分点做到了写 true、没做到写 false；负分行（分值是负数）答卷犯了写 true、没犯写 false；读错盘、方向理由照各自的说明写。'
  let no0 = 0
  const batches = groups.map((g, bi) => {
    const L = [`# ${title}${groups.length > 1 ? `（第 ${bi + 1} 批，共 ${groups.length} 批）` : ''}`, '', head,
      '裁定写进同目录的 `rulings.json`：`{"0001": {"3": true, "fatal": false}, ...}`（键是下面的编号和条号；读错盘的键是 fatal，方向理由的键是 direction）。每条可加一句理由到 `notes.md`。', '']
    const key = { dual: dualName(d), scope, main: d.main, second: d.second, batch: bi + 1, of: groups.length, createdAt: new Date().toISOString(), answers: {} }
    for (const x of g.list) {
      const no = String(++no0).padStart(4, '0')
      key.answers[no] = { system: x.system, id: x.id, repeat: x.repeat, items: {} }
      L.push(`## ${no}`, '', `**问**：${x.q.question}${x.q.turn2 ? `\n\n**第二轮（固定）**：${x.q.turn2}` : ''}`, '', '**答卷原文**（评委看到的那份）：', '', '```text', x.text, '```', '')
      for (const s of x.items) {
        const swap = rnd() < 0.5
        const [X, Y] = swap ? [d.second, d.main] : [d.main, d.second]
        const side = (j) => (j === d.main ? s.a : s.b)
        key.answers[no].items[s.n] = { X, Y, [d.main]: !!s.a.hit, [d.second]: !!s.b.hit }
        const h = EXTRA[s.n] ? `### ${EXTRA[s.n]}（键 ${s.n}）` : `### 第 ${s.n} 条（${s.item.points > 0 ? '+' : ''}${s.item.points}${s.item.points < 0 ? '，负分行：犯了写 true' : ''}）`
        L.push(h, '', `${EXTRA[s.n] ? '说明' : '评分点'}：${s.item.text}`, '', `- X 的引文：${quoteLines(side(X))}`, `- Y 的引文：${quoteLines(side(Y))}`, '')
      }
    }
    return { md: L.join('\n'), key, disputes: g.list.length, items: g.n }
  })
  return { batches, disputes: disputes.length, items: disputes.reduce((a, x) => a + x.items.length, 0) }
}

module.exports = { SCOPES, isSituation, inScope, dualName, dualDir, rkey, situationSides, mergeDual, loadRulings, batchDirs, buildPacket }
