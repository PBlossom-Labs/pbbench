// 裁决表与单条复核（STANDARD 7.1）。
//
// 裁决表（RULINGS.md）是私有文件，和考试题放在一起；这里只放读表、找受影响判定、出单条复核提示词、导回的通用程序，
// 不含任何考试题内容：哪类评分点受影响、什么算“可疑判定”，都写在裁决表每条的“复核规则”json 里。
//
// 裁决表格式（每条一节）：
//   版本：vN                     （表头。每加一条裁决 +1；只改措辞、不算新裁决的“修订”也 +1）
//   变更日志表：| vN | 日期 | 加 Rn …｜修订（不算新裁决）… |——每个版本一行，程序按它知道每条裁决从哪个版本起有效；
//     没有变更日志时按“版本号＝条数”（Rn 从 vn 起）。修订版本不加裁决，所以按到上一版全部裁决评过的记录也算覆盖到修订版本
//   ## R7 · 短名
//   - 日期：2026-12-14
//   - 原文：……（逐字）
//   - 提示词：F|G|H|I（评委提示词里的口径行标签）｜附在 R2 后｜已定裁决｜不进评委提示词（程序直改）
//   - 起因：……
//   - 管：……
//   - 原文修订：v18（…）＋- 修订前原文：……（可选；原文加句的措辞修订，旧版本提示词用修订前原文）
//   - 两步判（v18 起）：……（可选；方向偏离由程序读读盘声明判，评委只判理由）
//   - 视同覆盖：R11（理由）（可选；不改旧判的补充说明：按 R11 评过的记录算按它评过）
//   - 状态：部分被 R11 取代……（可选）；- 现行原文：……（可选，被部分取代后仍有效的那部分，须逐字取自原文）
//   - 现行原文（v12 修订）：……（措辞修订：可以不逐字取自原文，但变更日志里 v12 必须是“修订”行）
//   复核规则：```json {mode, item, suspect, fatal, hint} ```（可选）
//
// 复核规则（mode）：
//   recheck        单条复核。item 选评分点：textRe（条文正则）、allRe（条文须同时命中的几个正则）、positive/negative（只看正分或负分点）；
//                  suspect 定“评委判法可能和新句不同”的判定：judged=hit|miss|any（任一位评委这样判就算），
//                  answerRe（交给评委的答卷里要出现的字样；不给就不看答卷），quoteRe（评委引文里要出现的字样）。
//                  也可以不用 suspect，改给 rules：按顺序取第一条对上的规则，
//                    { judged: 'hit'|'miss'|'split'|'any', answerRe, answerNotRe, then: 'recheck'|'keep'|'hit'|'miss', reason }
//                    judged 看两位评委合起来（hit＝都判做到，miss＝都判没做到，split＝判法不同）；then＝hit/miss 是程序直接定，不派评委。
//                  promptNote：复核提示词里裁决原文后附的一句复核说明（不算裁决原文）。
//                  promptRulings：复核提示词里放哪几条裁决的原文（[{ id, current: true }]，current＝用“现行原文”），不给就放这条自己（补句附原条）。
//   fatal-exclude  程序直改：评委 fatal_errors 里 type＝fatal.type、内容命中 fatal.re 的条目不再计一般错项；
//                  同时命中 fatal.otherRe 的（混了别的问题）判不准，列出来等人定，不动。
//
// 评分记录上的字段：
//   rulings: { base: 'v4', applied: [{ id: 'R7', how: '单条复核'|'重判'|'程序直改'|'起因改判', date, note }] }
//   rulingsVersion: 'v4＋R7'（人读的写法，由 rulings 算出）
//   rechecks: [{ ruling, n, before: {hit, quote}, after: {hit, quote}, by, date, file }]（单条复核历史）
//   replyJsonBeforeRecheck：第一次单条复核前的 replyJson；每次导回都从它重新套全部 rechecks，可重复跑
'use strict'
const fs = require('fs')
const path = require('path')

// 裁决表路径：PBB_RULINGS，不给就取 PBB_DEVSET 同目录的 RULINGS.md
function rulingsPath(env = process.env) {
  if (env.PBB_RULINGS) return path.resolve(env.PBB_RULINGS)
  if (env.PBB_DEVSET) return path.join(path.dirname(path.resolve(env.PBB_DEVSET)), 'RULINGS.md')
  return null
}

function parseRulings(text) {
  const vm = /^版本：v(\d+)\s*$/m.exec(text)
  if (!vm) throw new Error('裁决表表头没有“版本：vN”')
  const version = +vm[1]
  const rulings = []
  const parts = text.split(/^## (?=R\d+ ·)/m).slice(1)
  for (const sec of parts) {
    const h = /^(R(\d+)) · ([^\n]+)/.exec(sec)
    const field = (k) => { const m = new RegExp(`^- ${k}：(.*)$`, 'm').exec(sec); return m ? m[1] : '' }
    const r = { id: h[1], no: +h[2], title: h[3].trim(), date: field('日期'), by: field('定者'), text: field('原文'), prompt: field('提示词'), cause: field('起因'), scope: field('管'), status: field('状态'), currentText: field('现行原文'), gapNote: field('缺口说明') || null, config: null }
    // 缺口说明（D、K、Z）：只对这几家的缺口加注；不带括号的对所有家
    r.gapNotesBy = {}
    for (const m of sec.matchAll(/^- 缺口说明（([^）]+)）：(.*)$/gm)) for (const sy of m[1].split(/[、,，\s]+/).filter(Boolean)) r.gapNotesBy[sy] = m[2]
    const rv = /^- 现行原文（v(\d+) 修订）：(.*)$/m.exec(sec)
    if (rv) { r.currentText = rv[2]; r.currentRevised = +rv[1]; r.previousText = field('修订前现行原文') || null }
    // 视同覆盖：R11（理由）——不改旧判的裁决，按所列裁决评过或复核过的记录算按它评过
    r.coveredWith = (/^(R\d+(?:[、,，]\s*R\d+)*)/.exec(field('视同覆盖')) || [, ''])[1].split(/[、,，]\s*/).filter(Boolean)
    if (!r.text) throw new Error(`${r.id} 没有原文`)
    // 原文修订：v18（…）＋修订前原文：……——定者给原文加句、不改判的措辞修订；v18 以前的版本仍用修订前原文（提示词可复现）
    const tv = /^v(\d+)/.exec(field('原文修订'))
    if (tv) { r.textRevised = +tv[1]; r.textBefore = field('修订前原文'); if (!r.textBefore) throw new Error(`${r.id} 写了原文修订，要写“修订前原文”`) }
    // 两步判（v18 起）：方向偏离由程序读读盘声明判，评委只判理由
    const ts = /^- 两步判（v(\d+) 起）：/m.exec(sec)
    if (ts) r.twoStepSince = +ts[1]
    const sb = /被 (R\d+) 取代/.exec(r.status)
    if (sb) r.supersededBy = sb[1]
    // 现行原文必须逐字取自原文（去掉句末标点后是原文的一段），免得改写走样
    if (r.currentText && !r.currentRevised && !r.text.includes(r.currentText.replace(/[。；，]$/, ''))) throw new Error(`${r.id} 的现行原文不是原文里的一段`)
    if (r.supersededBy && !r.currentText) throw new Error(`${r.id} 部分被取代，要写“现行原文”`)
    const cm = /复核规则(?:（[^）\n]*）)?：\s*```json\n([\s\S]*?)```/.exec(sec)
    if (cm) r.config = JSON.parse(cm[1])
    const lab = /^([A-Z])$/.exec(r.prompt.trim())
    if (lab) r.label = lab[1]
    const ap = /^附在 (R\d+) 后/.exec(r.prompt.trim())
    if (ap) r.appendTo = ap[1]
    rulings.push(r)
  }
  rulings.forEach((r, i) => { if (r.no !== i + 1) throw new Error(`裁决编号要从 R1 连续往下排，第 ${i + 1} 条是 ${r.id}`) })
  for (const r of rulings) for (const id of r.coveredWith) if (!rulings.some((x) => x.id === id)) throw new Error(`${r.id} 视同覆盖写了 ${id}，表里没有`)
  for (const r of rulings) if (r.supersededBy && !rulings.some((x) => x.id === r.supersededBy)) throw new Error(`${r.id} 说被 ${r.supersededBy} 取代，表里没有 ${r.supersededBy}`)
  // 变更日志：每个版本一行；“加 Rn”定 Rn 从哪个版本起有效，“修订”行不加裁决
  const log = Array.from(text.matchAll(/^\| v(\d+) \| ([^|]*) \| (.*) \|\s*$/gm), (m) => ({ v: +m[1], date: m[2].trim(), text: m[3].trim() }))
  const introOf = new Map(), revisions = []
  if (log.length) {
    log.forEach((x, i) => { if (x.v !== i + 1) throw new Error(`变更日志要从 v1 连续往下排，第 ${i + 1} 行是 v${x.v}`) })
    if (log[log.length - 1].v !== version) throw new Error(`表头版本 v${version} 和变更日志最后一行 v${log[log.length - 1].v} 不符`)
    for (const x of log) {
      const add = Array.from(x.text.matchAll(/加 (R\d+)/g), (m) => m[1])
      if (!add.length && !/^修订/.test(x.text)) throw new Error(`变更日志 v${x.v} 既没有“加 Rn”也不是“修订”行`)
      if (add.length && /^修订/.test(x.text)) throw new Error(`变更日志 v${x.v}：修订行不能加裁决`)
      add.forEach((id) => introOf.set(id, x.v))
      if (!add.length) revisions.push(x.v)
    }
    for (const r of rulings) if (!introOf.has(r.id)) throw new Error(`${r.id} 在变更日志里没有“加 ${r.id}”那一行`)
    for (const r of rulings) if (r.textRevised && !revisions.includes(r.textRevised)) throw new Error(`${r.id} 的原文写的是 v${r.textRevised} 修订，变更日志里 v${r.textRevised} 不是修订行`)
    for (const r of rulings) if (r.currentRevised && !revisions.includes(r.currentRevised)) throw new Error(`${r.id} 的现行原文写的是 v${r.currentRevised} 修订，变更日志里 v${r.currentRevised} 不是修订行`)
  } else {
    if (rulings.length !== version) throw new Error(`裁决表版本 v${version} 和条数 ${rulings.length} 不符（没有变更日志时版本号＝条数）`)
    rulings.forEach((r) => introOf.set(r.id, r.no))
    if (rulings.some((r) => r.currentRevised)) throw new Error('现行原文写了修订版本，表里却没有变更日志')
  }
  rulings.forEach((r) => { r.since = introOf.get(r.id) })
  const ts = rulings.filter((r) => r.twoStepSince).map((r) => r.twoStepSince)
  return { version, rulings, revisions, byId: new Map(rulings.map((r) => [r.id, r])), directionTwoStepSince: ts.length ? Math.min(...ts) : null }
}
function loadRulings(file = rulingsPath()) {
  if (!file || !fs.existsSync(file)) return null
  return Object.assign(parseRulings(fs.readFileSync(file, 'utf8')), { file })
}

// 某条裁决在版本 upTo 下生效的文字：取代它的裁决已在版本内，就用“现行原文”
// 修订过的现行原文（currentRevised）只在修订版本起用；之前的版本用修订前的写法（previousText，没有就用原文）
function textAt(r, upTo, T) {
  if (!r.supersededBy) return r.textRevised && r.textRevised > upTo ? r.textBefore : r.text
  const sup = r.supersededBy && T ? T.byId.get(r.supersededBy).since : r.supersededBy ? +String(r.supersededBy).replace(/^R/, '') : Infinity
  if (sup > upTo) return r.text
  if (r.currentRevised && r.currentRevised > upTo) return r.previousText || r.text
  return r.currentText
}
// 评委提示词里的口径行（“F. ……”这类），只取版本 upTo 以内的条目；“附在 Rx 后”的接在那一行末尾
function promptLines(T, { upTo = T.version } = {}) {
  const inV = T.rulings.filter((r) => r.since <= upTo)
  return inV.filter((r) => r.label).map((r) => `${r.label}. ${textAt(r, upTo, T)}${inV.filter((x) => x.appendTo === r.id).map((x) => textAt(x, upTo, T)).join('')}`)
}
// 版本 upTo 以内、提示词写“已定裁决”的条目原文（顺序照表）
function settledTexts(T, { upTo = T.version } = {}) {
  return T.rulings.filter((r) => r.since <= upTo && /^已定裁决/.test(r.prompt.trim())).map((r) => textAt(r, upTo, T))
}
// 新评委提示词末尾的口径段（eval.cjs batchPrompt 给考试题自动加；带版本号）
function rulingsBlock(T, { upTo = T.version } = {}) {
  const st = T.rulings.filter((r) => r.since <= upTo && /^已定裁决/.test(r.prompt.trim()))
  return [``, ``, `【评分口径补充（裁决表 v${upTo}，逐字为准；和上面的规则一起用，输出格式不变）】`, ...promptLines(T, { upTo }), '评分点按字面要求，缺关键字样不算做到。',
    ...(st.length ? ['已定裁决：', ...st.map((r) => `- ${r.id}：${textAt(r, upTo, T)}`)] : []), ''].join('\n')
}

// ---------- 记录上的裁决版本 ----------
const FULL_HOW = new Set(['初评', '重判', '单条复核', '程序直改'])
// 这份记录实际按哪些裁决评过：初评版本以内的全部 ＋ 系统地补过的（重判、单条复核、程序直改）；“起因改判”只改了引出裁决的那一条，不算
// T（裁决表）给了就按变更日志算“初评版本以内”有哪些裁决；不给就按 Rn 从 vn 起
function coveredSet(rec, T) {
  const ru = rec && rec.rulings
  if (!ru) return null
  const s = new Set()
  const base = +String(ru.base || 'v0').replace(/^v/, '')
  if (T) { for (const r of T.rulings) if (r.since <= base) s.add(r.id) } else for (let i = 1; i <= base; i++) s.add(`R${i}`)
  for (const a of ru.applied || []) if (FULL_HOW.has(a.how)) s.add(a.id)
  // 视同覆盖：所列裁决都系统地补过（单条复核、程序直改等，不算初评版本里带的），这条也算评过（不改旧判的补充说明，
  // 如 R17 和 R11 合并复核时的分类判法一致；初评时只是提示词里有 R11、没经过那轮复核的不算）
  const done = new Set((ru.applied || []).filter((a) => FULL_HOW.has(a.how)).map((a) => a.id))
  if (T) for (const r of T.rulings) if (r.coveredWith && r.coveredWith.length && r.coveredWith.every((id) => done.has(id))) s.add(r.id)
  return s
}
// 覆盖到的版本号：从 v1 起往上数，某个版本新加的裁决都在 coveredSet 里就算覆盖到它；修订版本不加裁决，前一版覆盖到了它也就覆盖到了
// 不给 T 时按 Rn 从 vn 起：R1…Rk 都在的最大 k
function coveredUpTo(rec, T) {
  const s = coveredSet(rec, T)
  if (!s) return null
  if (!T) { let k = 0; while (s.has(`R${k + 1}`)) k++; return k }
  let k = 0
  while (k < T.version && T.rulings.filter((r) => r.since === k + 1).every((r) => s.has(r.id))) k++
  return k
}
const rangeText = (ids) => {
  const ns = Array.from(new Set(ids.map((x) => +String(x).replace(/^R/, '')))).sort((a, b) => a - b)
  const out = []
  for (let i = 0; i < ns.length; i++) { let j = i; while (j + 1 < ns.length && ns[j + 1] === ns[j] + 1) j++; out.push(j > i ? `R${ns[i]}–R${ns[j]}` : `R${ns[i]}`); i = j }
  return out.join('、')
}
// 人读的写法：“v0＋R1–R4（重判）＋R7（单条复核）；R5 仅起因条”
function formatVersion(ru) {
  if (!ru) return '未记'
  const base = ru.base || 'v0'
  const by = new Map()
  for (const a of ru.applied || []) { if (!by.has(a.how)) by.set(a.how, []); by.get(a.how).push(a.id) }
  const full = Array.from(by).filter(([h]) => FULL_HOW.has(h)).map(([h, ids]) => `＋${rangeText(ids)}（${h}）`).join('')
  const part = Array.from(by).filter(([h]) => !FULL_HOW.has(h)).map(([h, ids]) => `${rangeText(ids)} ${h}`).join('；')
  return `${base}${full}${part ? `；${part}` : ''}`
}
function setApplied(rec, entry) {
  rec.rulings = rec.rulings || { base: 'v0', applied: [] }
  rec.rulings.applied = (rec.rulings.applied || []).filter((a) => !(a.id === entry.id && a.how === entry.how))
  rec.rulings.applied.push(entry)
  rec.rulingsVersion = formatVersion(rec.rulings)
}
function setBase(rec, base, applied = []) {
  rec.rulings = { base, applied }
  rec.rulingsVersion = formatVersion(rec.rulings)
}

// ---------- 找受影响的判定 ----------
const re = (s) => (s ? new RegExp(s) : null)
function itemMatches(cfg, it) {
  if (!cfg || !cfg.item) return false
  const c = cfg.item
  if (c.positive && !(it.points > 0)) return false
  if (c.negative && !(it.points < 0)) return false
  if (c.textRe && !re(c.textRe).test(it.text)) return false
  if (c.type && it.type !== c.type) return false
  if (c.allRe && !c.allRe.every((x) => re(x).test(it.text))) return false
  return true
}
const hitOf = (reply, n) => { const x = ((reply && reply.items) || []).find((i) => +i.n === +n); return x ? { hit: x.hit === true || x.hit === 'true', quote: x.quote || '' } : null }

// groups：[{ key, system, id, repeat, answerText, recs: { 评委名: 记录 } }]；questions：Map(id → {items})
// 返回 { units: [{ key, system, id, repeat, n, itemText, judges: {评委: {hit, quote}|null}, status: 'consistent'|'recheck', reason }] }
// 同一份答卷同一条评分点算一个单位：两位评委只要有一边可疑就复核，复核结果同时用于两位评委
function findAffected(ruling, groups, questions) {
  const cfg = ruling.config
  if (!cfg || cfg.mode !== 'recheck') throw new Error(`${ruling.id} 没有单条复核规则（复核规则 mode 不是 recheck）`)
  const sus = cfg.suspect || {}
  const ansRe = re(sus.answerRe), quoteRe = re(sus.quoteRe)
  const units = []
  for (const g of groups) {
    const q = questions.get(g.id)
    if (!q || !q.items) continue
    for (const it of q.items) {
      // items：逐条点名的评分点（[{ id, n, 变量… }]），rules 里的 {变量} 换成这一条的值；不给 items 就按 item 正则选
      const pick = cfg.items ? cfg.items.find((x) => x.id === g.id && +x.n === +it.n) : null
      if (cfg.items ? !pick : !itemMatches(cfg, it)) continue
      const judges = Object.fromEntries(Object.entries(g.recs).map(([j, r]) => [j, hitOf(r.replyJson, it.n)]))
      const susJ = Object.entries(judges).filter(([, v]) => {
        if (!v) return false
        if (sus.judged === 'hit' && !v.hit) return false
        if (sus.judged === 'miss' && v.hit) return false
        if (quoteRe && !quoteRe.test(v.quote)) return false
        return true
      }).map(([j]) => j)
      const vals = Object.values(judges).filter(Boolean)
      const split = vals.length > 1 && new Set(vals.map((v) => v.hit)).size > 1
      const notes = Object.values(g.recs).map((r) => String((r.replyJson && r.replyJson.note) || '')).join('\n')
      if (cfg.rules) { units.push(Object.assign({ key: g.key, system: g.system, id: g.id, repeat: g.repeat, n: it.n, itemText: it.text, judges }, ruleDecide(pick ? fillRules(cfg.rules, pick) : cfg.rules, vals, split, g.answerText, notes))); continue }
      let status = 'consistent', reason = ''
      if (!susJ.length) reason = vals.length ? '评委判法与新句一致' : '评委没判这一条'
      else if (split) { status = 'recheck'; reason = `两位评委判法不同（${Object.entries(judges).map(([j, v]) => `${j} ${v ? (v.hit ? '做到' : '没做到') : '未判'}`).join('，')}）` }
      else if (ansRe && !ansRe.test(g.answerText)) reason = '答卷里没有复核规则要求的字样，按原判不动'
      else { status = 'recheck'; reason = `${susJ.join('、')} 的判法可能和新句不同` }
      units.push({ key: g.key, system: g.system, id: g.id, repeat: g.repeat, n: it.n, itemText: it.text, judges, status, reason })
    }
  }
  return { units }
}

// 按 rules 定一个判定：返回 { status: 'consistent'|'recheck'|'program', decision?: {hit}, reason }
// 答卷里含 re 的那一小句（按句读切），超过 30 字就从命中处往前后截一段，保证是答卷原文的一段
function quoteFrom(text, reSrc) {
  if (!reSrc) return ''
  const t = String(text || ''), m = re(reSrc).exec(t)
  if (!m) return ''
  let a = m.index, b = m.index + m[0].length
  while (a > 0 && !/[。；！？!?\n，,：:]/.test(t[a - 1])) a--
  while (b < t.length && !/[。；！？!?\n，,]/.test(t[b])) b++
  const cs = Array.from(t.slice(a, b).trim())
  if (cs.length <= 30) return cs.join('')
  const off = Array.from(t.slice(a, m.index)).length
  const st = Math.max(0, Math.min(off - 5, cs.length - 30))
  return cs.slice(st, st + 30).join('')
}
const fillRules = (rules, vars) => JSON.parse(JSON.stringify(rules).replace(/\{([A-Za-z]\w*)\}/g, (m, k) => (Object.prototype.hasOwnProperty.call(vars, k) ? JSON.stringify(String(vars[k])).slice(1, -1) : m)))
// notes：评委对这份答卷的总评（replyJson.note），规则里 noteRe 看它
function ruleDecide(rules, vals, split, answerText, notes = '') {
  const agg = !vals.length ? 'none' : split ? 'split' : vals[0].hit ? 'hit' : 'miss'
  for (const ru of rules) {
    if (ru.judged && ru.judged !== 'any' && ru.judged !== agg) continue
    if (ru.answerRe && !re(ru.answerRe).test(answerText)) continue
    if (ru.answerNotRe && re(ru.answerNotRe).test(answerText)) continue
    if (ru.noteRe && !re(ru.noteRe).test(notes)) continue
    if (ru.then === 'recheck') return { status: 'recheck', reason: ru.reason || '按规则复核' }
    if (ru.then === 'keep') return { status: 'consistent', reason: ru.reason || '按规则不动' }
    // flag：拿不准，列出来，不改也不复核（等人看）
    if (ru.then === 'flag') return { status: 'flagged', reason: ru.reason || '拿不准，列出' }
    if (ru.then === 'hit' || ru.then === 'miss') {
      const hit = ru.then === 'hit'
      // 程序定的结果和两位评委原判都一样，就算“已一致”
      if (vals.length && vals.every((v) => v.hit === hit)) return { status: 'consistent', reason: `${ru.reason || '程序定'}（原判已是${hit ? '做到' : '没做到'}）` }
      // 程序判做到要有逐字引文（不然报告核引文时会作废）：quoteRe 在答卷里找到的那一句，截到 30 字以内
      let quote = ''
      if (hit) { quote = quoteFrom(answerText, ru.quoteRe); if (!quote) return { status: 'flagged', reason: `${ru.reason || '程序定'}，但答卷里找不到可引的原句` } }
      return { status: 'program', decision: { hit, quote }, reason: ru.reason || '程序定' }
    }
    throw new Error(`复核规则的 then 只能是 recheck、keep、flag、hit、miss，收到 ${ru.then}`)
  }
  return { status: 'recheck', reason: '没有规则对上，复核' }
}

// 单条复核提示词：只放这一条评分点原文、答卷交给评委的那段原文、新裁决原文（补句另附它所补的原条）
// texts：[{ id, text }]，合并几条裁决一起复核时用（不给就是 ruling 一条，补句附 base 原条）
// note：复核说明（复核规则里的 promptNote），放在裁决原文后面，标明不是裁决原文
// block：整段现行口径（rulingsBlock），复核规则写 promptBlock: true 时放在裁决原文后面
function recheckPrompt({ itemText, answerText, ruling, base, texts, note, block }) {
  const rul = texts && texts.length ? [`【裁决（${texts.map((x) => x.id).join('、')} 合起来用，逐字为准）】`, ...texts.map((x) => `${x.id}：${x.text}`)]
    : [`【新裁决 ${ruling.id}（逐字为准）】`, ruling.text, ...(base ? ['', `（这条补在 ${base.id} 后面，${base.id} 原文：${base.text}）`] : [])]
  return [
    `你是梅花易数评测的复核评委。这份回答已经评过；现在评分口径新定了${texts && texts.length ? '几条裁决，请按这几条裁决' : '一条裁决，请只按这条裁决'}重判下面这一条评分点，不看别的条目，不判断梅花易数准不准，不评文采。`,
    '',
    '【评分点】',
    itemText,
    '',
    ...rul,
    ...(note ? ['', `【复核说明（不是裁决原文）】${note}`] : []),
    ...(block ? ['', block] : []),
    '',
    '【回答】（交给评委的那段原文：每轮断语截到规定字数，模型名已隐去）',
    answerText,
    '',
    '判定：回答做到了这条评分点就 hit=true，并在 quote 里逐字引回答原句（不超过 30 字）；没做到 hit=false，quote 留空。评分点按字面要求，缺关键字样不算做到。',
    '只输出 JSON：{"hit":true或false,"quote":"……"}',
    '',
  ].join('\n')
}
function parseRecheckReply(t) {
  let s = String(t).trim().replace(/^```\w*\s*/, '').replace(/```\s*$/, '')
  const m = /\{[\s\S]*\}/.exec(s)
  if (m) s = m[0]
  const j = JSON.parse(s)
  if (typeof j.hit !== 'boolean') throw new Error('复核回复缺 hit（true/false）')
  const out = { hit: j.hit, quote: j.hit ? String(j.quote || '') : '' }
  const why = j.reason || j.note || j['理由']
  if (why) out.reason = String(why)
  return out
}

// ---------- 导回 ----------
// 从 replyJsonBeforeRecheck 重新套这份记录的全部 rechecks 和程序直改标记；可重复跑
const clone = (x) => JSON.parse(JSON.stringify(x))
function reapply(rec) {
  if (!rec.replyJsonBeforeRecheck) rec.replyJsonBeforeRecheck = clone(rec.replyJson)
  const base = clone(rec.replyJsonBeforeRecheck)
  base.items = Array.isArray(base.items) ? base.items : []
  // 按裁决编号从小到大套：后定的裁决（如 R13）压过先定的（如 R11），不管导回先后
  const order = (rec.rechecks || []).map((x, i) => [x, i]).sort((a, b) => (+String(a[0].ruling).replace(/^R/, '') - +String(b[0].ruling).replace(/^R/, '')) || a[1] - b[1]).map((x) => x[0])
  for (const x of order) {
    const it = base.items.find((i) => +i.n === +x.n)
    const nv = { n: +x.n, hit: x.after.hit, quote: x.after.hit ? x.after.quote : '', recheck: x.ruling }
    if (it) Object.assign(it, nv); else base.items.push(nv)
  }
  const fe = Array.isArray(base.fatal_errors) ? base.fatal_errors : []
  base.fatal_errors = fe
  for (const m of rec.fatalMarks || []) if (fe[m.idx] && typeof fe[m.idx] === 'object') fe[m.idx].rulingExcluded = m.ruling
  // 程序按裁决加的读错盘（如 R20 候选日标签读反）：接在评委原有的 fatal_errors 后面，标明是哪条裁决加的
  for (const a of rec.fatalAdds || []) fe.push({ type: a.type, quote: a.quote, note: a.note, addedBy: a.ruling })
  // 方向偏离（两步判：程序定偏不偏离，评委或复核定理由）：最终结果存在 rec.directionFinal，每次重套都盖上
  if (rec.directionFinal) base.direction_deviation = clone(rec.directionFinal)
  rec.replyJson = base
  return rec
}
// 合并复核时用的几条裁决原文（promptRulings）；current＝用“现行原文”（被部分取代的条目）
function promptTexts(T, ruling) {
  const pr = ruling.config && ruling.config.promptRulings
  if (!pr) return null
  return pr.map((x) => { const r = T.byId.get(x.id); if (!r) throw new Error(`${ruling.id} 的 promptRulings 里有表里没有的 ${x.id}`); return { id: x.current && r.supersededBy ? `${r.id}（现行部分）` : r.id, text: x.current ? textAt(r, T.version, T) : r.text } })
}
// results：[{ n, hit, quote }]（这份记录在这条裁决下的复核结果）；先去掉同一裁决的旧结果再加
function applyRechecks(rec, ruling, results, { by, date, file } = {}) {
  if (!rec.replyJsonBeforeRecheck) rec.replyJsonBeforeRecheck = clone(rec.replyJson)
  rec.rechecks = (rec.rechecks || []).filter((x) => x.ruling !== ruling.id)
  for (const x of results) {
    const before = hitOf(rec.replyJsonBeforeRecheck, x.n) || { hit: false, quote: '', missing: true }
    rec.rechecks.push({ ruling: ruling.id, n: +x.n, before, after: { hit: !!x.hit, quote: x.hit ? String(x.quote || '') : '' }, by: x.by || by || '', date: date || '', file: x.file || file || '', ...(x.how ? { how: x.how } : {}), ...(x.firstPass ? { firstPass: x.firstPass } : {}), ...(x.resolvePass ? { resolvePass: x.resolvePass } : {}), ...(x.reason ? { reason: x.reason } : {}) })
  }
  return reapply(rec)
}

// fatal-exclude：一条 fatal_errors 是不是这条裁决管的。返回 'yes' | 'unsure' | 'no'
function fatalVerdict(cfg, fe) {
  if (!fe || typeof fe !== 'object') return 'no'
  const f = cfg.fatal || {}
  if (f.type && fe.type !== f.type) return 'no'
  const t = [fe.quote, fe.note].filter(Boolean).join('——')
  if (!re(f.re).test(t)) return 'no'
  if (f.otherRe && re(f.otherRe).test(t)) return 'unsure'
  return 'yes'
}
function applyFatalExclude(rec, ruling) {
  if (!rec.replyJsonBeforeRecheck) rec.replyJsonBeforeRecheck = clone(rec.replyJson)
  const fe = Array.isArray(rec.replyJsonBeforeRecheck.fatal_errors) ? rec.replyJsonBeforeRecheck.fatal_errors : []
  rec.fatalMarks = (rec.fatalMarks || []).filter((m) => m.ruling !== ruling.id)
  const unsure = []
  fe.forEach((x, idx) => {
    const v = fatalVerdict(ruling.config, x)
    if (v === 'yes') rec.fatalMarks.push({ ruling: ruling.id, idx, text: [x.quote, x.note].filter(Boolean).join('——') })
    else if (v === 'unsure') unsure.push({ idx, text: [x.quote, x.note].filter(Boolean).join('——') })
  })
  reapply(rec)
  return { excluded: rec.fatalMarks.filter((m) => m.ruling === ruling.id).length, unsure }
}

module.exports = { quoteFrom, rulingsPath, parseRulings, loadRulings, textAt, promptLines, settledTexts, rulingsBlock, ruleDecide, promptTexts, coveredSet, coveredUpTo, formatVersion, setApplied, setBase, rangeText, itemMatches, findAffected, recheckPrompt, parseRecheckReply, reapply, applyRechecks, fatalVerdict, applyFatalExclude }
