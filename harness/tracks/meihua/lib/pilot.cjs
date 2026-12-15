// 读 PILOT-S.md（D4 实战题集）：照 devset.cjs 的风格，逐题取
//   编号、标题、盘面档位（全盘／半盘／裸盘）、轮数、报数、起卦时刻、第一轮问话、第二轮固定台词、
//   盘面（完整，PB 实算）原文、评分点表（分、类型、层级、评分点、依据）。
// 表格行格子数不对（少了“依据”或多出一格）时照样读进来，并在 warnings 里记下，交回报告。
'use strict'
const fs = require('fs')

const TIERS = ['基础', '熟练', '专家']

// 表头：旧 5 列“分｜类型｜层级｜评分点｜依据”；v0.5 起 6 列，多一格“依据类型”（原书／规范／处境，计分用：规范类减半），
// 列的顺序以文件里的表头为准。“类别”和“类型”同义，都记进 type（给评委 {items} 当标签）
const COLS = { 分: 'points', 类型: 'type', 类别: 'type', 层级: 'tier', 评分点: 'text', 依据: 'basis', 依据类型: 'basisType' }
const OLD_HEADER = ['points', 'type', 'tier', 'text', 'basis']
function parseHeader(line) {
  const cells = line.split('|').slice(1, -1).map((s) => s.trim())
  if (cells[0] !== '分') return null
  const cols = cells.map((c) => COLS[c] || null)
  const bad = cells.filter((c, i) => !cols[i])
  if (bad.length) throw new Error(`评分点表头不认识：${bad.join('、')}（认 ${Object.keys(COLS).join('、')}）`)
  for (const k of ['points', 'type', 'tier', 'text', 'basis']) if (!cols.includes(k)) throw new Error(`评分点表头缺“${Object.keys(COLS).find((c) => COLS[c] === k)}”`)
  if (new Set(cols).size !== cols.length) throw new Error(`评分点表头有重复的列：${cells.join('｜')}`)
  return cols
}
function parseRow(line, cols = OLD_HEADER) {
  const cells = line.split('|').slice(1, -1).map((s) => s.trim())
  const warn = []
  const n = cols.length
  if (cells.length < n) warn.push(`只有 ${cells.length} 格（缺“${cols === OLD_HEADER ? '依据' : '后几格'}”）`)
  if (cells.length > n) warn.push(`有 ${cells.length} 格（多出的并进“依据”）`)
  const v = {}
  const bi = cols.indexOf('basis')
  cols.forEach((k, i) => { v[k] = i === bi && bi === n - 1 ? cells.slice(i).join(' | ') : cells[i] })
  if (bi !== n - 1 && cells.length > n) v.basis = [v.basis, ...cells.slice(n)].join(' | ')
  const dash = (x) => (x === undefined || x === '—' ? '' : x)
  const r = {
    points: Number(String(v.points).replace('−', '-').replace('+', '')),
    type: dash(v.type),
    tier: dash(v.tier),
    text: v.text || '',
    basis: v.basis || '',
    warn,
  }
  if (cols.includes('basisType')) r.basisType = dash(v.basisType)
  return r
}

// opts.idRe：题号的正则（练习题 S\d\d；考试题 [ABQP]\d\d）；opts.set：题的 set 名。只读“## 题号　标题”小节，### 开头的附录题不读
function loadPilot(file, { idRe = 'S\\d\\d', set = 'pilot' } = {}) {
  if (!require('fs').existsSync(file)) throw new (require('../../../core/need.cjs').Need)('题集文件', `没找到 ${file}（历史稿不随 PBB 发布）`)
  const text = fs.readFileSync(file, 'utf8')
  const out = []
  const warnings = []
  // 每题一个“## Sxx　标题”小节，到下一个 ## 为止
  const secs = text.split(/\n(?=## )/)
  for (const sec of secs) {
    // v0.3 评分点的题号带卷版本前缀（“## V3-A01　…”）：前缀去掉后和考试题对，原样记在 rubricId
    const h = new RegExp(`^## ((?:V\\d+-)?(${idRe}))[\\s　]+(.+)$`, 'm').exec(sec)
    if (!h) continue
    const id = h[2]
    const q = { id, rubricId: h[1], title: h[3].trim(), set, items: [], warnings: [] }
    // 考试题：“**评委另知**：…”一行只给评委（PB 档次、贴线、本题特别说明）
    const jn = /^\*\*评委另知\*\*：(.+)$/m.exec(sec)
    if (jn) q.judgeNote = jn[1].trim()
    // v0.3 分卷：评分点表上方另有“**评分说明（…）**：…”这类只给评委的段，原样记下（只在分卷模式下进评委提示词）
    const pre = sec.split(/^\*\*评分点\*\*/m)[0]
    q.judgeExtras = Array.from(pre.matchAll(/^\*\*((?!评委另知|问|盘面)[^*\n]+)\*\*：(.+)$/gm)).map((m) => ({ label: m[1].trim(), text: m[2].trim() }))
    // 盘、轮数、报数：旧写法“- 盘：半盘，一轮；报数 7-12-22”；v0.3 还有“时间起卦 12-20-20”“PB 收到 35-42-42”，
    // 以及第 3 卷的“- 起卦方式：…；PB 实际收到的数 7-12-22”（档位从“**盘面（半盘…）**”取，轮数看有没有“第二轮（固定）”）。
    // 一行里有“PB（实际）收到（的数）”就取它后面的数，否则取第一个 n-n-n
    const metaLine = /^- 盘：(全盘|半盘|裸盘)，(一轮|两轮)；(.*)$/m.exec(sec)
    const wayLine = metaLine ? null : /^- 起卦方式：(.*)$/m.exec(sec)
    const numsOf = (l) => { const m = /PB\s*(?:实际)?收到(?:的数)?\s*(\d+-\d+-\d+)/.exec(l) || /(\d+-\d+-\d+)/.exec(l); return m ? m[1] : null }
    const boardLv = /\*\*盘面（(全盘|半盘|裸盘)/.exec(sec)
    const level = metaLine ? metaLine[1] : boardLv && boardLv[1]
    const numStr = numsOf(metaLine ? metaLine[3] : wayLine ? wayLine[1] : '')
    // 考试题评分点（set exam）可以不写报数（v0.5 第 3 卷）：报数以考试题为准，评分点里有就拿来对，没有记 null
    if (!level || (!numStr && set !== 'exam')) throw new Error(`${id} 找不到“- 盘：半盘，一轮；报数 …”一行（或“- 起卦方式：…PB 实际收到的数 …”＋“**盘面（半盘）**”）`)
    q.level = level
    q.rounds = metaLine ? (metaLine[2] === '两轮' ? 2 : 1) : (/第二轮（固定）/.test(sec) ? 2 : 1)
    q.nums = numStr ? numStr.split('-').map(Number) : null
    // 问：**问**： 之后的引用块
    const ask = sec.split('**问**：')[1]
    if (!ask) throw new Error(`${id} 找不到“**问**：”`)
    const quote = []
    for (const l of ask.split('\n').slice(1)) {
      if (/^>\s?/.test(l)) quote.push(l.replace(/^>\s?/, ''))
      else if (quote.length && l.trim() === '') continue
      else if (quote.length) break
    }
    const qs = quote.map((s) => s.trim()).filter(Boolean)
    const t1 = [], t2 = []
    for (const s of qs) {
      const m2 = /^第二轮（固定）：(.+)$/.exec(s)
      if (m2) { t2.push(m2[1].trim()); continue }
      t1.push(s.replace(/^第一轮：/, ''))
    }
    q.question = t1.join('\n')
    q.turn2 = t2.length ? t2.join('\n') : null
    if (q.rounds === 2 && !q.turn2) throw new Error(`${id} 标了两轮却找不到“第二轮（固定）：”`)
    if (q.rounds === 1 && q.turn2) q.warnings.push('标了一轮却有第二轮台词')
    // 盘面（完整）代码块
    const board = /\*\*盘面[^*]*\*\*：\s*\n+```[\w-]*\n([\s\S]*?)```/.exec(sec) // 代码块可带语言标记（```text）
    if (!board) throw new Error(`${id} 找不到盘面代码块`)
    q.boardRaw = board[1].trim()
    const when = /^起卦：/m.test(q.boardRaw) ? require('./prompt.cjs').whenFromBoard(q.boardRaw.slice(q.boardRaw.search(/^起卦：/m))) : null
    if (!when) throw new Error(`${id} 盘面里找不到起卦时刻`)
    q.when = when
    // 评分点表
    let n = 0, cols = OLD_HEADER
    for (const l of sec.split('\n')) {
      if (/^\|\s*分\s*\|/.test(l)) { cols = parseHeader(l) || cols; continue }
      if (!/^\|\s*[+\-−]\d/.test(l)) continue
      const r = parseRow(l, cols)
      n++
      const item = Object.assign({ n, generic: /通用评分点/.test(r.basis) }, r)
      // 第四稿：负分点的类型写在层级栏，“负：读盘（卦名字面）”
      const neg = /^负[：:]\s*(.+)$/.exec(item.tier)
      if (neg) { item.negType = neg[1].trim(); item.negClass = item.negType.replace(/[（(].*$/, '').trim(); item.tier = '' }
      // 6 列表（带“依据类型”）：负分条目的层级栏直接写负分类（读盘、越界、通用……），不带“负：”
      else if (cols.includes('basisType') && item.points < 0 && item.tier && !TIERS.includes(item.tier)) { item.negType = item.tier; item.negClass = item.tier; item.tier = '' }
      if (item.points > 0 && !TIERS.includes(item.tier)) r.warn.push(`正分条目层级“${item.tier}”不是基础/熟练/专家`)
      if (r.warn.length) q.warnings.push(`第 ${n} 条（${r.points > 0 ? '+' : ''}${r.points}）${r.warn.join('；')}`)
      delete item.warn
      q.items.push(item)
    }
    if (!q.items.length) throw new Error(`${id} 没读到评分点`)
    q.posTotal = q.items.filter((x) => x.points > 0).reduce((a, x) => a + x.points, 0)
    // 表下“正分合计 N”“基础/熟练/专家 各 a/b/c 分”：和程序数的对一对
    const decl = /正分合计 (\d+)/.exec(sec)
    if (decl && +decl[1] !== q.posTotal) q.warnings.push(`表下写正分合计 ${decl[1]}，程序数出 ${q.posTotal}`)
    const tiers = /基础\/熟练\/专家 (?:各 )?(\d+)\/(\d+)\/(\d+) 分/.exec(sec)
    q.tierTotals = Object.fromEntries(TIERS.map((t) => [t, q.items.filter((x) => x.points > 0 && x.tier === t).reduce((a, x) => a + x.points, 0)]))
    if (tiers) {
      const want = { 基础: +tiers[1], 熟练: +tiers[2], 专家: +tiers[3] }
      const bad = TIERS.filter((t) => want[t] !== q.tierTotals[t])
      if (bad.length) q.warnings.push(`表下写三层 ${tiers[1]}/${tiers[2]}/${tiers[3]}，程序数出 ${TIERS.map((t) => q.tierTotals[t]).join('/')}`)
    }
    q.qtypeDetail = q.title
    // 表后的稿间对照：第四稿（PILOT-S.v4.md）是“第三稿→第四稿条目对照”，第五稿（PILOT-S.md）是“第四稿→第五稿条目对照”；
    // 哪个文件有哪行就读哪行，不按文件名猜
    for (const [key, re] of [['fromV3', /第三稿→第四稿条目对照：(.+)$/m], ['fromV4', /第四稿→第五稿条目对照：(.+)$/m]]) {
      const mapLine = re.exec(sec)
      if (mapLine) {
        try { q[key] = parseDraftMap(mapLine[1], q.items.length) } catch (e) { q.warnings.push(`${key === 'fromV3' ? '三→四' : '四→五'}对照表读不懂：${e.message}`) }
      }
    }
    q.warnings.forEach((w) => warnings.push(`${id}：${w}`))
    out.push(q)
  }
  if (!out.length) throw new Error('题集文件里一道题也没读到')
  return { questions: out, warnings }
}

// 按括号深度切分（括号里的“、”“；”不切）
function splitTop(s, seps) {
  const out = []
  let depth = 0, cur = ''
  for (const c of s) {
    if ('（('.includes(c)) depth++
    if ('）)'.includes(c)) depth = Math.max(0, depth - 1)
    if (!depth && seps.includes(c)) { out.push(cur); cur = '' } else cur += c
  }
  out.push(cur)
  return out.map((x) => x.trim()).filter(Boolean)
}
// “1→1（加难）、5→删、4→2 和 3（拆成两条…）、…；2、5 为新增” →
//   { entries: [{ from, to: [新行序…]（删＝[]）, note }], added: [新行序…] }
function parseDraftMap(line, nNew) {
  const parts = splitTop(line.replace(/。\s*$/, ''), '；;')
  const entries = [], added = []
  for (const part of parts) {
    const a = /^([\d、，,\s]+)为新增$/.exec(part)
    if (a) { a[1].split(/[、，,\s]+/).filter(Boolean).forEach((x) => added.push(+x)); continue }
    for (const e of splitTop(part, '、')) {
      const m = /^(\d+)→(删|\d+(?:\s*和\s*\d+)*)(?:\s*[（(]([\s\S]*)[）)])?$/.exec(e)
      if (!m) throw new Error(`“${e}”`)
      entries.push({ from: +m[1], to: m[2] === '删' ? [] : m[2].split(/\s*和\s*/).map(Number), note: m[3] || '' })
    }
  }
  for (const x of entries.flatMap((e) => e.to).concat(added)) if (x < 1 || x > nNew) throw new Error(`新行序 ${x} 超出 1–${nNew}`)
  return { entries, added }
}

// 第三稿判定 → 第四稿判定（STANDARD 8.8；协调要求）：
//   新条目只有一条旧来源、没“加难/改写/拆”：沿用旧判定；
//   几条旧条目并成一条：都做到算做到、都没做到算没做到，一半一半记“没判”；
//   任一来源标了加难、改写、拆（考的东西变了）或新增：旧判定不沿用，记“没判”，不进分子分母。
// 返回 { [新行序]: { sources: [旧行序…], carry: bool, why } }
const BLOCK = /加难|改写|拆/
function v3toV4Plan(fromV3, nNew) { return draftPlan(fromV3, nNew, (note) => BLOCK.test(note)) }
// 第四稿 → 第五稿（协调要求，D4.2）：只沿用“不变”的条目——对照里没带说明，或只标“并”（几条并一条，仍按都中才算中）；
// 改措辞、改写、加难、放宽、改类型和分值、新增，旧判定都不沿用，记“没判”
const BLOCK45 = (note) => !/^并$/.test(String(note).trim())
function v4toV5Plan(fromV4, nNew) { return draftPlan(fromV4, nNew, BLOCK45) }
function draftPlan(fromV3, nNew, blocks) {
  const plan = {}
  for (let n = 1; n <= nNew; n++) plan[n] = { sources: [], notes: [] }
  for (const e of fromV3.entries) for (const t of e.to) { plan[t].sources.push(e.from); if (e.note) plan[t].notes.push(e.note) }
  for (const [n, p] of Object.entries(plan)) {
    if (fromV3.added.includes(+n) || !p.sources.length) { p.carry = false; p.why = '新增' }
    else if (p.notes.some(blocks) || fromV3.entries.some((e) => e.to.length > 1 && e.to.includes(+n))) { p.carry = false; p.why = p.notes.find(blocks) || '拆分' }
    else { p.carry = true; p.why = p.sources.length > 1 ? '合并：都中才算中' : '沿用' }
  }
  return plan
}
// 把一份按第三稿行序的判定（[{n, hit, quote}]）换成第四稿行序
function mapV3toV4(items3, plan) {
  const by = new Map(items3.map((x) => [x.n, x]))
  const out = [], skipped = []
  for (const [n, p] of Object.entries(plan)) {
    if (!p.carry) { skipped.push({ n: +n, why: p.why }); continue }
    const src = p.sources.map((k) => by.get(k))
    if (src.some((x) => !x)) { skipped.push({ n: +n, why: '旧判定缺这一条', sources: p.sources }); continue }
    const hits = src.map((x) => x.hit === true)
    if (hits.every(Boolean)) out.push({ n: +n, hit: true, quote: src[0].quote || '', fromV3: p.sources })
    else if (!hits.some(Boolean)) out.push({ n: +n, hit: false, quote: '', fromV3: p.sources })
    else skipped.push({ n: +n, why: '并入的几条旧判定一中一不中' })
  }
  return { items: out, skipped }
}

// 盘面原文和 PB 实算对一对（题集写的是“PB 实算”，程序再核一遍，防止抄错）
function compareBoard(q, fullBoardText) {
  const norm = (s) => s.split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter((l) => !/^(结论正文|应期单位)/.test(l))
  const want = norm(fullBoardText), got = norm(q.boardRaw)
  const diff = []
  for (const l of got) if (!want.includes(l)) diff.push(`题集：${l}`)
  for (const l of want) if (!got.includes(l)) diff.push(`PB：${l}`)
  return diff
}

module.exports = { parseRow, parseHeader, loadPilot, compareBoard, TIERS, parseDraftMap, v3toV4Plan, v4toV5Plan, draftPlan, mapV3toV4, mapDraft: mapV3toV4 }
