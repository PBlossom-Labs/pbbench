// 手动答题：网页版聊天里整段复制回来的回答，尽量还原成 API 答卷的样子（SKILL 第 1 节三段：【断语】【卡片】【读盘声明】）。
// 只做“看得出原样”的还原：去掉渲染和复制带来的痕迹、把读盘声明里的 JSON 对象原样抠出来；看不出的不猜，交给人看。
'use strict'
const { splitAnswer, parseDecl, parseDeclLine } = require('./parse.cjs')

// 粘贴消息：SKILL 原文 + 分隔行 + 用户消息。SKILL 那段等于 API 的 system，后一段等于 API 的 user，逐字一致。
const PASTE_SEP = '\n\n────────\n\n'
const pasteMessage = (messages) => messages[0].content + PASTE_SEP + messages[1].content

const MARKS = ['断语', '卡片', '读盘声明']
// 复制代码块时网页常带的按钮字、语言名
const JUNK_LINE = /^\s*(复制代码|复制|Copy code|Copy|Copied!?|已复制|json|JSON|javascript|代码|编辑|Edit)\s*$/
// 一行只有标签（可能带 #、**、>、冒号、方括号）→ 规范成【标签】
const LABEL_LINE = new RegExp(`^\\s*(?:>\\s*)?(?:#{1,6}\\s*)?(?:\\*\\*|__)?\\s*[【\\[]?\\s*(${MARKS.join('|')})\\s*[】\\]]?\\s*(?:\\*\\*|__)?\\s*[:：]?\\s*(?:\\*\\*|__)?\\s*$`)
const TURN2_LINE = /^\s*(?:#{1,6}\s*)?(?:\*\*|__)?\s*[【\[]?\s*第二轮(?:回答|追问的回答)?\s*[】\]]?\s*(?:\*\*|__)?\s*[:：]?\s*$/m
const TURN1_LINE = /^\s*(?:#{1,6}\s*)?(?:\*\*|__)?\s*[【\[]?\s*第一轮(?:回答)?\s*[】\]]?\s*(?:\*\*|__)?\s*[:：]?\s*$/m

// 从 s 的 from 位置起，找第一个完整的 {…}（认字符串里的花括号和转义）
function balancedObject(s, from = 0) {
  const a = s.indexOf('{', from)
  if (a < 0) return null
  let depth = 0, inStr = false, esc = false
  for (let i = a; i < s.length; i++) {
    const c = s[i]
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue }
    if (c === '"') inStr = true
    else if (c === '{') depth++
    else if (c === '}') { depth--; if (depth === 0) return { start: a, end: i + 1, text: s.slice(a, i + 1) } }
  }
  return null
}

function cleanText(text) {
  const fixes = []
  let s = String(text || '').replace(/\r\n?/g, '\n').replace(/[​‌‍﻿]/g, '').replace(/ /g, ' ')
  const lines = s.split('\n'), out = []
  for (const l of lines) {
    if (JUNK_LINE.test(l)) { fixes.push(`去掉复制痕迹“${l.trim()}”`); continue }
    const m = LABEL_LINE.exec(l)
    if (m && l.trim() !== `【${m[1]}】`) { out.push(`【${m[1]}】`); fixes.push(`标题“${l.trim()}”认作【${m[1]}】`); continue }
    out.push(l)
  }
  s = out.join('\n')
  // 行内加粗的标签：**【断语】**正文 → 【断语】正文
  const s2 = s.replace(/(?:\*\*|__)\s*(【(?:断语|卡片|读盘声明)】)\s*(?:\*\*|__)/g, '$1')
  if (s2 !== s) { fixes.push('去掉标签外的加粗'); s = s2 }
  return { text: s, fixes }
}

// 还原一轮回答。返回 { ok, text, fixes, problems }：ok=false 时不导入，problems 写明认不出的地方
function recoverAnswer(raw) {
  const { text, fixes } = cleanText(raw)
  const problems = []
  const sp = splitAnswer(text)
  if (sp.missing.length === MARKS.length) { problems.push('三段标题【断语】【卡片】【读盘声明】一个都没找到'); return { ok: false, text, fixes, problems } }
  // 读盘声明：从【读盘声明】往后抠第一个完整 JSON 对象；没有标题时退回全文最后一个对象
  const li = text.search(/【读盘声明】/)
  let obj = null
  if (li >= 0) obj = balancedObject(text, li)
  else {
    for (let k = 0, o; (o = balancedObject(text, k)); k = o.end) obj = o
    if (obj) fixes.push('没有【读盘声明】标题，取全文最后一个 JSON 对象')
  }
  if (!obj) { problems.push(li >= 0 ? '【读盘声明】后面找不到完整的 {…}（可能复制时截断了）' : '没有【读盘声明】，全文也找不到 JSON 对象'); return { ok: false, text, fixes, problems } }
  const pd = parseDecl(obj.text)
  if (!pd.ok) { problems.push(`读盘声明的 JSON 修不好：${pd.error}`); return { ok: false, text, fixes, problems } }
  // 重新拼成规范三段：声明前后多出来的说明文字记下但不进声明
  const head = li >= 0 ? text.slice(0, li) : text.slice(0, obj.start)
  const before = (li >= 0 ? text.slice(li + '【读盘声明】'.length, obj.start) : '').replace(/```\w*/g, '').trim()
  const after = text.slice(obj.end).replace(/```/g, '').trim()
  if (before) fixes.push(`读盘声明前多出的文字不算进声明：“${before.slice(0, 30)}”`)
  if (after) fixes.push(`读盘声明后多出的文字不算进声明：“${after.slice(0, 30)}”`)
  if (!/```/.test(text.slice(li >= 0 ? li : 0, obj.start))) fixes.push('补回读盘声明的 ```json 围栏')
  const headClean = head.replace(/\n{3,}/g, '\n\n').trimEnd()
  const out = `${headClean}${li >= 0 ? '' : '\n\n'}\n\n【读盘声明】\n\`\`\`json\n${obj.text}\n\`\`\`\n`.replace(/^\n+/, '')
  if (sp.missing.includes('断语')) problems.push('缺【断语】')
  return { ok: !problems.length, text: out.replace(/\n\n\n+/g, '\n\n'), fixes: fixes.concat(pd.fixes.map((x) => `声明 JSON：${x}`)), problems }
}

// web-short：两段（【断语】、一行【读盘声明】）。声明行认不出就不导入
// opts.bodyWithoutLabel（import-paste --body-without-label，默认关）：整份答卷都没写【断语】标题、但有【读盘声明】的，
// 把声明前的正文当断语，记一条修补；默认照旧算“缺【断语】”、不导入，交人看
function recoverShort(raw, opts = {}) {
  const { text, fixes } = cleanText(raw)
  const problems = []
  const sp = splitAnswer(text)
  const li = text.search(/【读盘声明】/)
  if (sp.missing.includes('断语')) {
    if (opts.bodyWithoutLabel && li > 0 && text.slice(0, li).trim()) fixes.push('没写【断语】标题，按【读盘声明】前的正文当断语（--body-without-label）')
    else problems.push('缺【断语】')
  }
  const declRaw = li >= 0 ? text.slice(li + '【读盘声明】'.length) : text
  if (li < 0) fixes.push('没有【读盘声明】标题，在全文里找声明行')
  const pd = parseDeclLine(declRaw)
  if (!pd.ok) { problems.push(`读盘声明行认不出：${pd.error}`); return { ok: false, text, fixes, problems } }
  if (sp.card) fixes.push('多出的【卡片】不算（web-short 没有卡片）')
  const body = sp.body || (li >= 0 ? text.slice(0, li) : '').trim()
  // 写了多行声明（先错一行、注“以下面这一行为准”、再写改正行）：原样留下从第一行到最后一行，存档看得到改正过程；
  // 程序判分仍取最后一行（parseDeclLine）
  const dl = declRaw.split('\n').map((l) => l.trim())
  const isDecl = (l) => /体\s*[=＝:：]/.test(l) && /[｜|]/.test(l)
  const first = dl.findIndex(isDecl), last = dl.length - 1 - dl.slice().reverse().findIndex(isDecl)
  const declOut = first >= 0 && last > first ? dl.slice(first, last + 1).filter(Boolean).map((l) => l.replace(/^[*_`]+|[*_`]+$/g, '')).join('\n') : pd.line.replace(/^[*_`]+|[*_`]+$/g, '')
  const out = `【断语】\n${body}\n\n【读盘声明】\n${declOut}\n`
  return { ok: !problems.length, text: out, fixes: fixes.concat(pd.fixes.map((x) => `声明行：${x}`)), problems }
}

// 一个文件里拆两轮：认“## 第二轮”“**第二轮**”“第二轮：”这类单独一行的标题
function splitPasteTurns(raw) {
  const s = String(raw || '').replace(/\r\n?/g, '\n')
  const i2 = s.search(TURN2_LINE)
  const strip1 = (x) => x.replace(TURN1_LINE, '').trim()
  if (i2 < 0) return { t1: strip1(s), t2: undefined }
  const rest = s.slice(i2), nl = rest.indexOf('\n')
  return { t1: strip1(s.slice(0, i2)), t2: (nl < 0 ? '' : rest.slice(nl + 1)).trim() }
}

// 第二轮回答只去复制痕迹，不要求三段
const recoverTurn2 = (raw) => { const { text, fixes } = cleanText(raw); return { text: text.trim(), fixes } }

module.exports = { PASTE_SEP, pasteMessage, cleanText, recoverAnswer, recoverShort, recoverTurn2, splitPasteTurns, balancedObject }
