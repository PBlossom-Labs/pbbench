// 裁决表与单条复核（STANDARD 7.1）。
//
// 裁决表（RULINGS.md）是私有文件，和考试题放在一起；这里只放读表、找受影响判定、出单条复核提示词、导回的通用程序，
// 不含任何考试题内容：哪类评分点受影响、什么算“可疑判定”，都写在裁决表每条的“复核规则”json 里。
//
// 裁决表格式（每条一节）：
//   版本：vN                     （表头；版本号＝条数，每加一条 +1）
//   ## R7 · 短名
//   - 日期：2026-12-14
//   - 原文：……（逐字）
//   - 提示词：F|G|H|I（评委提示词里的口径行标签）｜附在 R2 后｜已定裁决｜不进评委提示词（程序直改）
//   - 起因：……
//   - 管：……
//   - 状态：部分被 R11 取代……（可选）；- 现行原文：……（可选，被部分取代后仍有效的那部分，须逐字取自原文）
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
    const r = { id: h[1], no: +h[2], title: h[3].trim(), date: field('日期'), by: field('定者'), text: field('原文'), prompt: field('提示词'), cause: field('起因'), scope: field('管'), status: field('状态'), currentText: field('现行原文'), config: null }
    if (!r.text) throw new Error(`${r.id} 没有原文`)
    const sb = /被 (R\d+) 取代/.exec(r.status)
    if (sb) r.supersededBy = sb[1]
    // 现行原文必须逐字取自原文（去掉句末标点后是原文的一段），免得改写走样
    if (r.currentText && !r.text.includes(r.currentText.replace(/[。；，]$/, ''))) throw new Error(`${r.id} 的现行原文不是原文里的一段`)
    if (r.supersededBy && !r.currentText) throw new Error(`${r.id} 部分被取代，要写“现行原文”`)
    const cm = /复核规则：\s*```json\n([\s\S]*?)```/.exec(sec)
    if (cm) r.config = JSON.parse(cm[1])
    const lab = /^([A-Z])$/.exec(r.prompt.trim())
    if (lab) r.label = lab[1]
    const ap = /^附在 (R\d+) 后/.exec(r.prompt.trim())
    if (ap) r.appendTo = ap[1]
    rulings.push(r)
  }
  rulings.forEach((r, i) => { if (r.no !== i + 1) throw new Error(`裁决编号要从 R1 连续往下排，第 ${i + 1} 条是 ${r.id}`) })
  for (const r of rulings) if (r.supersededBy && !rulings.some((x) => x.id === r.supersededBy)) throw new Error(`${r.id} 说被 ${r.supersededBy} 取代，表里没有 ${r.supersededBy}`)
  if (rulings.length !== version) throw new Error(`裁决表版本 v${version} 和条数 ${rulings.length} 不符（版本号＝条数）`)
  return { version, rulings, byId: new Map(rulings.map((r) => [r.id, r])) }
}
function loadRulings(file = rulingsPath()) {
  if (!file || !fs.existsSync(file)) return null
  return Object.assign(parseRulings(fs.readFileSync(file, 'utf8')), { file })
}

// 某条裁决在版本 upTo 下生效的文字：取代它的裁决已在版本内，就用“现行原文”
const noOf = (id) => +String(id).replace(/^R/, '')
function textAt(r, upTo) { return r.supersededBy && noOf(r.supersededBy) <= upTo ? r.currentText : r.text }
// 评委提示词里的口径行（“F. ……”这类），只取版本 upTo 以内的条目；“附在 Rx 后”的接在那一行末尾
function promptLines(T, { upTo = T.version } = {}) {
  const inV = T.rulings.filter((r) => r.no <= upTo)
  return inV.filter((r) => r.label).map((r) => `${r.label}. ${textAt(r, upTo)}${inV.filter((x) => x.appendTo === r.id).map((x) => textAt(x, upTo)).join('')}`)
}
// 版本 upTo 以内、提示词写“已定裁决”的条目原文（顺序照表）
function settledTexts(T, { upTo = T.version } = {}) {
  return T.rulings.filter((r) => r.no <= upTo && /^已定裁决/.test(r.prompt.trim())).map((r) => textAt(r, upTo))
}
// 新评委提示词末尾的口径段（eval.cjs batchPrompt 给考试题自动加；带版本号）
function rulingsBlock(T, { upTo = T.version } = {}) {
  const st = T.rulings.filter((r) => r.no <= upTo && /^已定裁决/.test(r.prompt.trim()))
  return [``, ``, `【评分口径补充（裁决表 v${upTo}，逐字为准；和上面的规则一起用，输出格式不变）】`, ...promptLines(T, { upTo }), '评分点按字面要求，缺关键字样不算做到。',
    ...(st.length ? ['已定裁决：', ...st.map((r) => `- ${r.id}：${textAt(r, upTo)}`)] : []), ''].join('\n')
}

// ---------- 记录上的裁决版本 ----------
const FULL_HOW = new Set(['初评', '重判', '单条复核', '程序直改'])
// 这份记录实际按哪些裁决评过：初评版本以内的全部 ＋ 系统地补过的（重判、单条复核、程序直改）；“起因改判”只改了引出裁决的那一条，不算
function coveredSet(rec) {
  const ru = rec && rec.rulings
  if (!ru) return null
  const s = new Set()
  const base = +String(ru.base || 'v0').replace(/^v/, '')
  for (let i = 1; i <= base; i++) s.add(`R${i}`)
  for (const a of ru.applied || []) if (FULL_HOW.has(a.how)) s.add(a.id)
  return s
}
// 连续覆盖到的版本号：R1…Rk 都在 coveredSet 里的最大 k
function coveredUpTo(rec) {
  const s = coveredSet(rec)
  if (!s) return null
  let k = 0
  while (s.has(`R${k + 1}`)) k++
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
      if (!itemMatches(cfg, it)) continue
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
      if (cfg.rules) { units.push(Object.assign({ key: g.key, system: g.system, id: g.id, repeat: g.repeat, n: it.n, itemText: it.text, judges }, ruleDecide(cfg.rules, vals, split, g.answerText))); continue }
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
function ruleDecide(rules, vals, split, answerText) {
  const agg = !vals.length ? 'none' : split ? 'split' : vals[0].hit ? 'hit' : 'miss'
  for (const ru of rules) {
    if (ru.judged && ru.judged !== 'any' && ru.judged !== agg) continue
    if (ru.answerRe && !re(ru.answerRe).test(answerText)) continue
    if (ru.answerNotRe && re(ru.answerNotRe).test(answerText)) continue
    if (ru.then === 'recheck') return { status: 'recheck', reason: ru.reason || '按规则复核' }
    if (ru.then === 'keep') return { status: 'consistent', reason: ru.reason || '按规则不动' }
    if (ru.then === 'hit' || ru.then === 'miss') {
      const hit = ru.then === 'hit'
      // 程序定的结果和两位评委原判都一样，就算“已一致”
      if (vals.length && vals.every((v) => v.hit === hit)) return { status: 'consistent', reason: `${ru.reason || '程序定'}（原判已是${hit ? '做到' : '没做到'}）` }
      return { status: 'program', decision: { hit, quote: '' }, reason: ru.reason || '程序定' }
    }
    throw new Error(`复核规则的 then 只能是 recheck、keep、hit、miss，收到 ${ru.then}`)
  }
  return { status: 'recheck', reason: '没有规则对上，复核' }
}

// 单条复核提示词：只放这一条评分点原文、答卷交给评委的那段原文、新裁决原文（补句另附它所补的原条）
// texts：[{ id, text }]，合并几条裁决一起复核时用（不给就是 ruling 一条，补句附 base 原条）
// note：复核说明（复核规则里的 promptNote），放在裁决原文后面，标明不是裁决原文
function recheckPrompt({ itemText, answerText, ruling, base, texts, note }) {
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
  return { hit: j.hit, quote: j.hit ? String(j.quote || '') : '' }
}

// ---------- 导回 ----------
// 从 replyJsonBeforeRecheck 重新套这份记录的全部 rechecks 和程序直改标记；可重复跑
const clone = (x) => JSON.parse(JSON.stringify(x))
function reapply(rec) {
  if (!rec.replyJsonBeforeRecheck) rec.replyJsonBeforeRecheck = clone(rec.replyJson)
  const base = clone(rec.replyJsonBeforeRecheck)
  base.items = Array.isArray(base.items) ? base.items : []
  for (const x of rec.rechecks || []) {
    const it = base.items.find((i) => +i.n === +x.n)
    const nv = { n: +x.n, hit: x.after.hit, quote: x.after.hit ? x.after.quote : '', recheck: x.ruling }
    if (it) Object.assign(it, nv); else base.items.push(nv)
  }
  const fe = Array.isArray(base.fatal_errors) ? base.fatal_errors : []
  for (const m of rec.fatalMarks || []) if (fe[m.idx] && typeof fe[m.idx] === 'object') fe[m.idx].rulingExcluded = m.ruling
  rec.replyJson = base
  return rec
}
// 合并复核时用的几条裁决原文（promptRulings）；current＝用“现行原文”（被部分取代的条目）
function promptTexts(T, ruling) {
  const pr = ruling.config && ruling.config.promptRulings
  if (!pr) return null
  return pr.map((x) => { const r = T.byId.get(x.id); if (!r) throw new Error(`${ruling.id} 的 promptRulings 里有表里没有的 ${x.id}`); return { id: x.current && r.supersededBy ? `${r.id}（现行部分）` : r.id, text: x.current ? textAt(r, T.version) : r.text } })
}
// results：[{ n, hit, quote }]（这份记录在这条裁决下的复核结果）；先去掉同一裁决的旧结果再加
function applyRechecks(rec, ruling, results, { by, date, file } = {}) {
  if (!rec.replyJsonBeforeRecheck) rec.replyJsonBeforeRecheck = clone(rec.replyJson)
  rec.rechecks = (rec.rechecks || []).filter((x) => x.ruling !== ruling.id)
  for (const x of results) {
    const before = hitOf(rec.replyJsonBeforeRecheck, x.n) || { hit: false, quote: '', missing: true }
    rec.rechecks.push({ ruling: ruling.id, n: +x.n, before, after: { hit: !!x.hit, quote: x.hit ? String(x.quote || '') : '' }, by: x.by || by || '', date: date || '', file: x.file || file || '', ...(x.how ? { how: x.how } : {}) })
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

module.exports = { rulingsPath, parseRulings, loadRulings, textAt, promptLines, settledTexts, rulingsBlock, ruleDecide, promptTexts, coveredSet, coveredUpTo, formatVersion, setApplied, setBase, rangeText, itemMatches, findAffected, recheckPrompt, parseRecheckReply, reapply, applyRechecks, fatalVerdict, applyFatalExclude }
