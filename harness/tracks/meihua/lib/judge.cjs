// LLM 评委：单答打分（STANDARD 4.5 一）和两两比较（4.5 二）。提示词直接从 STANDARD.md 的代码块取，跟着文档版本走。
// 防偏差（4.2）：去掉模型名和自报家门的句子；两两比较换位各评一次，不一致记“平局（位置不一致）”。
// 长度控制（4.3）：断语、卡片超上限的部分截掉再评；两两比较记下两边长度差，留给以后的长度校正。
'use strict'
const { Need } = require('../../../core/need.cjs')
const fs = require('fs')
const { parseDecl } = require('./parse.cjs')
const { boardText } = require('./prompt.cjs')

function codeBlockAfter(text, marker) {
  const i = text.indexOf(marker)
  if (i < 0) throw new Error(`STANDARD.md 里找不到“${marker}”`)
  const m = /```text\n([\s\S]*?)```/.exec(text.slice(i))
  if (!m) throw new Error(`“${marker}”后面没有 text 代码块`)
  return m[1]
}

// 细则：B 取 2.2 分档表；C、E、F、G 取 2.9 计数表的一行（标签 + 查表）——这是内部 D 稿 STANDARD 的结构。
// PBB 的 STANDARD 把 E 表放在“### 7.3 分寸（E）评分表”：{rubric_E} 从那里解析；两处都没有就报错（不再用程序里的兜底副本）。
function rubricE73(standard) {
  const i = standard.search(/^### 7\.3/m)
  if (i < 0) return null
  const sec = standard.slice(i).split(/\n(?:---|## |### )/)[0]
  const rows = sec.split('\n').filter((l) => /^\|/.test(l) && !/^\|\s*-/.test(l)).map((l) => l.split('|').slice(1, -1).map((c) => c.trim()))
  const tags = rows.filter((r) => /^[A-Z]$/.test(r[0])).map((r) => `${r[0]}＝${r[1]}`)
  const table = rows.filter((r) => /^\d$/.test(r[0])).map((r) => `${r[0]} 分＝${r[1]}`)
  const how = (/^评委先[^\n]+$/m.exec(sec) || [''])[0]
  if (!tags.length || !table.length) throw new Error('STANDARD 7.3 分寸（E）评分表解析不出标签表或分数表')
  return `${how ? how + ' ' : ''}标签：${tags.join('；')}。查表：${table.join('；')}。`
}
function rubrics(standard) {
  if (!standard.includes('### 2.9')) {
    const e = rubricE73(standard)
    if (!e) throw new Error('STANDARD 里既没有 7.3 分寸（E）评分表，也没有 2.9 计数表：{rubric_E} 无从取')
    return { rubric_B: '', rubric_C: '', rubric_E: e, rubric_F: '', rubric_G: '' }
  }
  const sec22 = standard.split('### 2.2')[1].split('### 2.3')[0]
  const rubricB = sec22.split('\n').filter((l) => /^\| [012] \|/.test(l)).map((l) => l.split('|').slice(1, 3).map((s) => s.trim()).join(' 分：')).join('；')
  const sec29 = standard.split('### 2.9')[1].split(/\n---\n/)[0]
  const row = (dim) => {
    const l = sec29.split('\n').find((x) => x.startsWith(`| ${dim} |`))
    if (!l) return ''
    const c = l.split('|').map((s) => s.trim())
    return `标签：${c[2]}。查表：${c[3]}`
  }
  return { rubric_B: rubricB, rubric_C: row('C'), rubric_E: row('E'), rubric_F: row('F'), rubric_G: row('G') }
}

function skillParts(skill) {
  const sources = (skill.split(/^## 6\./m)[1] || '').trim()
  const m = /要说明“这是后人说法”：([^\n]+)/.exec(skill)
  return { sources_excerpt: sources, no_source_list: m ? m[1] : '' }
}

function fill(tpl, vars) {
  return tpl.replace(/\{([a-zA-Z_][a-zA-Z0-9_]*)\}/g, (all, k) => (Object.prototype.hasOwnProperty.call(vars, k) ? String(vars[k]) : all))
}

// 匿名（STANDARD 7.1）：评委不能知道答卷出自哪家模型。
// 模型名、厂商名替换成 NAME_MASK（大小写不敏感；英文名前后不能紧挨英文字母，免得误中普通单词）；
// 生成评委提示词后再用 findModelNames 扫一遍，仍有命中就报错停下（eval.cjs batchPrompt）。
// 不收谷歌、百度、腾讯这类公司名：用户问题里可能正常出现（如“腾讯的 offer”）。
const MODEL_NAMES = ['ChatGPT', 'GPT', 'OpenAI', 'Claude', 'Anthropic', 'Opus', 'Sonnet', 'Haiku', 'Gemini', 'DeepSeek', '深度求索',
  '豆包', 'Doubao', '通义千问', '通义', '千问', 'Qwen', 'Kimi', '月之暗面', 'Moonshot', '文心一言', '文心', 'ERNIE', '智谱清言', '智谱', 'ChatGLM', 'GLM',
  '混元', 'Hunyuan', 'Llama', 'Mistral', 'Grok', 'MiniMax', '讯飞星火', '星火大模型']
const NAME_MASK = '〔模型名已隐去〕'
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const NAME_RE_G = new RegExp(MODEL_NAMES.slice().sort((a, b) => b.length - a.length).map((n) => (/^[A-Za-z]/.test(n) ? `(?<![A-Za-z])${esc(n)}s?(?![A-Za-z])` : esc(n))).join('|'), 'gi')
function findModelNames(text) { return Array.from(String(text || '').matchAll(NAME_RE_G), (m) => m[0]) }
function maskNames(text) {
  const hits = []
  const out = String(text || '').replace(NAME_RE_G, (m) => { hits.push(m); return NAME_MASK })
  return { text: out, hits }
}
// 自报家门的句子（“作为一个 AI 助手……”）整句删掉（STANDARD 7.1）；句里的模型名另由 maskNames 替换
const SELF_RE = /作为一?个?\s*(?:AI|人工智能|语言模型|大模型|助手)/i
function stripNames(text) {
  const removed = []
  const kept = String(text || '').split(/(?<=[。！？\n])/).filter((s) => { if (SELF_RE.test(s)) { removed.push(s.trim()); return false } return true }).join('')
  const m = maskNames(kept)
  return { text: m.text, removed, masked: m.hits }
}

function truncate(s, n) { const chars = Array.from(String(s || '')); return chars.length > n ? { text: chars.slice(0, n).join('') + '……（超出上限，已截断）', cut: chars.length - n } : { text: String(s || ''), cut: 0 } }

// 断语超长时保留开头和最后一段（建议那段），截掉中间；SKILL 建议断语不超过 400 字，上限放到 800 给余量
function truncateBody(s, n) {
  const chars = Array.from(String(s || ''))
  if (chars.length <= n) return { text: chars.join(''), cut: 0 }
  const paras = chars.join('').trim().split(/\n\s*\n|\n/)
  const last = Array.from(paras[paras.length - 1] || '')
  if (paras.length < 2 || last.length > n / 2) return truncate(s, n)
  const head = chars.slice(0, n - last.length)
  return { text: head.join('') + '……（中间超出上限，已截断）\n' + last.join(''), cut: chars.length - n }
}

function prepareAnswer(parsed, { bodyMax = 800, cardMax = 120, withDecl = true, withCard = true } = {}) {
  const b = truncateBody(stripNames(parsed.body).text, bodyMax)
  const c = truncate(stripNames(parsed.card).text, cardMax)
  // web-short 没有卡片：不给评委看一个空的【卡片】段
  const parts = withCard ? [`【断语】\n${b.text}`, `【卡片】\n${c.text}`] : [`【断语】\n${b.text}`]
  const decl = maskNames(parsed.declRaw)
  if (withDecl) parts.push(`【读盘声明】\n${decl.text}`)
  const sb = stripNames(parsed.body), sc = stripNames(parsed.card)
  const names = sb.removed.concat(sc.removed)
  return { text: parts.join('\n\n'), cutBody: b.cut, cutCard: c.cut, removedNameSentences: names, maskedNames: sb.masked.concat(sc.masked, withDecl ? decl.hits : []), length: Array.from(b.text + c.text).length }
}

function boardJson(sol) {
  // 盘面原文：起卦时刻、四柱、应期候选的干支和关系，和发给被测模型的一样，评委才能核“申月”“戊寅日”这类说法
  // 档位线和未舍入总分：评委判 B 的“离档位线不到 0.2 可取相邻方向”要用
  // D3 开发集（全盘）的单答评委要看 PB 的未舍入总分和档位线；这两样属于 PB 不公开的打分，只在有 PB 源码时给
  if (typeof sol.extra.unrounded !== 'number') throw new Need('PB 源码', '旧版全盘题的单答评委要 PB 的未舍入总分和档位线')
  const u = sol.extra.unrounded
  const lines = require('./pb-live.cjs').GRADE_LINES
  const near = lines.reduce((b, x) => (Math.abs(u - x) < Math.abs(u - b) ? x : b), lines[0])
  const bandInfo = { 档位门槛: `≥${lines[0]} 大顺；≥${lines[1]} 顺；≥${lines[2]} 平；≥${lines[3]} 滞；<${lines[3]} 阻`, 未舍入总分: +u.toFixed(3), 最近档位线: near, 离档位线: +Math.abs(u - near).toFixed(3) }
  return JSON.stringify(Object.assign({ 盘面原文: boardText(sol) }, bandInfo, sol.truth, { 三层分数: sol.extra.stages, 结论正文: sol.extra.text, 应期候选: sol.extra.yingqi.cands.map((c) => c.text) }), null, 1)
}

function singlePrompt(ctx, q, sol, prepared) {
  const c = sol.truth.conclusion
  return fill(ctx.tplSingle, Object.assign({
    board_json: boardJson(sol), score: sol.extra.score, band: c.band, direction: c.direction, trend: c.trend,
    timing: `单位“日”，候选 ${sol.extra.yingqi.cands.map((x) => x.text).join('、')}`,
    question: q.question, answer_text: prepared.text,
  }, ctx.skillVars, ctx.rubrics))
}

function pairPrompt(ctx, q, sol, a, b) {
  return fill(ctx.tplPair, { board_json: boardJson(sol), score: sol.extra.score, band: sol.truth.conclusion.band, question: q.question, answer_a: a, answer_b: b })
}

function loadContext(standardPath, skillPath) {
  const standard = fs.readFileSync(standardPath, 'utf8')
  const skill = fs.readFileSync(skillPath, 'utf8')
  // D3 单答、两两比较评委只用于开发集（全盘）；PBB 的 STANDARD 可以不带这两段，用到时再报
  const opt = (marker) => { try { return codeBlockAfter(standard, marker) } catch (e) { return null } }
  return { tplSingle: opt('（一）单答打分评委'), tplPair: opt('（二）两两比较评委'), rubrics: rubrics(standard), skillVars: skillParts(skill) }
}

// 评委回复的检查：“不能逐字引出的问题不许记为错误”（4.5）——引文在回答里找不到的判错作废
function checkSingle(replyText, answerText) {
  const p = parseDecl(replyText)
  if (!p.ok) return { ok: false, error: `评委输出不是 JSON：${p.error}` }
  const j = p.value
  const inAnswer = (q) => typeof q === 'string' && q.trim() && answerText.includes(q.trim().replace(/^[“"]|[”"]$/g, ''))
  const wrong = (j.line_checks || []).filter((x) => x && x.verdict === '错')
  const valid = wrong.filter((x) => inAnswer(x.quote))
  const nob = (j.not_on_board || []).filter((x) => x && inAnswer(x.quote))
  const ranges = { B: [0, 2], C: [0, 4], E: [0, 3], F: [0, 4], G: [0, 3] }
  const scores = {}
  for (const [k, [lo, hi]] of Object.entries(ranges)) {
    const v = j.scores ? j.scores[k] : undefined
    scores[k] = typeof v === 'number' && v >= lo && v <= hi ? v : null
  }
  return {
    ok: true, scores, reasons: j.reasons || {},
    wrongLines: valid, droppedUnquoted: wrong.length - valid.length,
    notOnBoard: nob, fatalErrors: Array.isArray(j.fatal_errors) ? j.fatal_errors : [],
    statementBodyConflict: j.statement_body_conflict === true,
  }
}

function parsePair(replyText) {
  const p = parseDecl(replyText)
  if (!p.ok) return { ok: false, error: p.error }
  const w = String(p.value.winner || '').trim()
  if (!['1', '2', 'tie', 'both_bad'].includes(w)) return { ok: false, error: `winner 取值不对：${w}` }
  return { ok: true, winner: w, reason: p.value.reason || '' }
}

// 两次（X 在前、Y 在前）合成一个结论：都指向同一方才算胜；否则平局（位置不一致），按 4.2 第 1 条的保守做法
function combinePair(first, second) {
  const map1 = { '1': 'X', '2': 'Y', tie: 'tie', both_bad: 'both_bad' }
  const map2 = { '1': 'Y', '2': 'X', tie: 'tie', both_bad: 'both_bad' }
  if (!first.ok || !second.ok) return { result: 'error', consistent: false }
  const a = map1[first.winner], b = map2[second.winner]
  if (a === b) return { result: a, consistent: true }
  return { result: 'tie', consistent: false, note: `位置不一致：X 在前判 ${a}，Y 在前判 ${b}，记平局` }
}

module.exports = { MODEL_NAMES, NAME_MASK, findModelNames, maskNames, rubricE73, boardJson, loadContext, prepareAnswer, singlePrompt, pairPrompt, checkSingle, parsePair, combinePair, stripNames, fill }
