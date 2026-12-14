// 拆三段交付（【断语】【卡片】【读盘声明】，SKILL 第 1 节），容错解析读盘声明 JSON，统一繁简和关系说法。
'use strict'

function splitAnswer(text) {
  const s = String(text || '').replace(/\r\n/g, '\n')
  const marks = ['断语', '卡片', '读盘声明']
  const pos = marks.map((m) => { const r = new RegExp(`[【\\[]\\s*${m}\\s*[】\\]]`).exec(s); return r ? { m, i: r.index, end: r.index + r[0].length } : null })
  const found = pos.filter(Boolean).sort((a, b) => a.i - b.i)
  const out = { body: '', card: '', declRaw: '', missing: marks.filter((m, k) => !pos[k]) }
  found.forEach((p, k) => {
    const chunk = s.slice(p.end, k + 1 < found.length ? found[k + 1].i : s.length).trim()
    if (p.m === '断语') out.body = chunk
    if (p.m === '卡片') out.card = chunk
    if (p.m === '读盘声明') out.declRaw = chunk
  })
  // 没有【读盘声明】标题但有 json 围栏：取最后一个围栏
  if (!out.declRaw) { const f = s.match(/```(?:json)?\s*\n[\s\S]*?```/g); if (f) out.declRaw = f[f.length - 1] }
  return out
}

// 容错：去围栏、去注释、尾逗号、Python 字面量、全角引号/冒号/逗号（只在原文解析失败时逐步尝试），记下用了哪些修补
function parseDecl(raw) {
  const fixes = []
  let s = String(raw || '').trim()
  if (!s) return { ok: false, error: '读盘声明为空或缺失', fixes }
  const fence = /```(?:json|JSON)?\s*\n?([\s\S]*?)```/.exec(s)
  if (fence) { s = fence[1].trim(); fixes.push('去掉代码围栏') }
  const a = s.indexOf('{'), b = s.lastIndexOf('}')
  if (a < 0 || b < a) return { ok: false, error: '找不到 JSON 对象的花括号', fixes }
  if (a > 0 || b < s.length - 1) fixes.push('截取花括号之间')
  s = s.slice(a, b + 1)
  const tryParse = (x) => { try { return { v: JSON.parse(x) } } catch (e) { return { e } } }
  let r = tryParse(s)
  const steps = [
    ['去掉注释', (x) => x.replace(/^\s*\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')],
    ['去掉尾逗号', (x) => x.replace(/,\s*([}\]])/g, '$1')],
    ['Python 字面量', (x) => x.replace(/\bTrue\b/g, 'true').replace(/\bFalse\b/g, 'false').replace(/\bNone\b/g, 'null')],
    ['全角引号', (x) => x.replace(/[“”]/g, '"')],
    ['全角冒号逗号', (x) => x.replace(/"\s*：/g, '":').replace(/([}\]"\deul])\s*，/g, '$1,')],
    ['单引号', (x) => x.replace(/'([^'\n]*)'/g, '"$1"')],
  ]
  for (const [name, f] of steps) {
    if (r.v !== undefined) break
    const t = f(s)
    if (t !== s) { s = t; fixes.push(name); r = tryParse(s) }
  }
  if (r.v === undefined) return { ok: false, error: `JSON 解析失败：${r.e.message}`, fixes }
  if (!r.v || typeof r.v !== 'object' || Array.isArray(r.v)) return { ok: false, error: '读盘声明不是 JSON 对象', fixes }
  return { ok: true, value: r.v, fixes }
}

// 繁简：只收卦名、关系、阴阳里会出现的字
const T2S = { 為: '为', 離: '离', 兌: '兑', 風: '风', 澤: '泽', 無: '无', 濟: '济', 歸: '归', 損: '损', 漸: '渐', 豐: '丰', 謙: '谦', 頤: '颐', 蠱: '蛊', 臨: '临', 觀: '观', 賁: '贲', 剝: '剥', 復: '复', 過: '过', 遯: '遁', 壯: '壮', 晉: '晋', 渙: '涣', 節: '节', 體: '体', 剋: '克', 陰: '阴', 陽: '阳', 順: '顺', 滯: '滞', 後: '后', 時: '时', 隨: '随', 師: '师', 訟: '讼', 夬: '夬', 噬: '噬', 屯: '屯' }
function norm(v) {
  if (v === null || v === undefined) return ''
  return String(v).replace(/[\s　]/g, '').replace(/./g, (c) => T2S[c] || c)
}
// 关系的界面说法 → 内部值（STANDARD 对照表 rel_ben 一行）
const REL_ALIAS = { 用生体: '生体', 生体: '生体', 比和: '比和', 体克用: '体克', 体克: '体克', 体生用: '体泄', 体泄: '体泄', 泄气: '体泄', 用克体: '克体', 克体: '克体' }
function normRel(v) { const n = norm(v); return REL_ALIAS[n] || n }
function normIndex(v) {
  if (typeof v === 'number') return v
  const n = norm(v); const m = /(\d)/.exec(n)
  if (m) return +m[1]
  const cn = { 初: 1, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 上: 6, 六: 6 }
  return cn[n.replace(/[第爻]/g, '')] || NaN
}
function normBool(v) { if (typeof v === 'boolean') return v; const n = norm(v).toLowerCase(); return n === 'true' ? true : n === 'false' ? false : null }

// ---------- web-short：一行读盘声明 ----------
// 例：体=下离火｜用=上兑金｜本=体克｜体互=生体｜用互=体克｜变=体克｜四令=旺休旺休｜方向=顺｜走势=平稳｜应期=1月24日前后
// 字段顺序可乱；分隔认全角｜、半角|；键值认 = ＝ : ：；键认“本卦”“变卦”“体互卦”这类变体。
// 解析成和 JSON 声明同构的对象（只含这一行有的字段），交给现有 A 维度检查。
const LINE_KEYS = [
  ['体', /^体(?:卦)?$/], ['用', /^用(?:卦)?$/], ['本', /^本(?:卦)?$/], ['体互', /^体互(?:卦)?$/], ['用互', /^用互(?:卦)?$/],
  ['变', /^变(?:卦)?$/], ['四令', /^(?:四令|四令五态|五态|旺衰)$/], ['方向', /^方向$/], ['走势', /^走势$/], ['应期', /^应期(?:窗口)?$/],
]
const LINE_GUA = '乾兑离震巽坎艮坤'
function parseTiYong(v) {
  const s = norm(v).replace(/[（）()卦，,、]/g, '')
  const m = new RegExp(`^(上|下)?([${LINE_GUA}])([金木水火土])?$`).exec(s) || new RegExp(`^([${LINE_GUA}])([金木水火土])?(上|下)$`).exec(s)
  if (!m) return null
  return m[1] === '上' || m[1] === '下' || m[1] === undefined ? { pos: m[1] || '', gua: m[2], wuxing: m[3] || '' } : { pos: m[3], gua: m[1], wuxing: m[2] || '' }
}
function parseDeclLine(raw) {
  const fixes = [], unknown = []
  let s = String(raw || '').replace(/```\w*/g, '').trim()
  if (!s) return { ok: false, error: '读盘声明为空或缺失', fixes }
  // 取含“体”键、用｜分隔的声明行（声明行前后多出的文字不算）。同一题写了多行声明（常见：先写一行，再注“以下面这一行为准”改正），
  // 取最后一行；前面那行的错评委照样在全文里看得到，算不算一般错项由评委判（v0.2.1 口径）
  const lines = s.split('\n').map((l) => l.trim()).filter(Boolean)
  const cands = lines.filter((l) => /体\s*[=＝:：]/.test(l) && /[｜|]/.test(l))
  const line = cands.length ? cands[cands.length - 1] : lines.filter((l) => /[｜|]/.test(l)).pop()
  if (!line) return { ok: false, error: '找不到用｜分隔的声明行', fixes }
  if (cands.length > 1) fixes.push(`写了 ${cands.length} 行声明，取最后一行`)
  if (lines.length > 1) fixes.push('声明行前后多出的文字不算进声明')
  if (/\|/.test(line)) fixes.push('半角 | 当作｜')
  const got = {}
  for (const part of line.split(/[｜|]/).map((x) => x.trim()).filter(Boolean)) {
    const m = /^([^=＝:：]+?)\s*[=＝:：]\s*(.*)$/.exec(part.replace(/^[*_`]+|[*_`]+$/g, ''))
    if (!m) { unknown.push(part); continue }
    const k = norm(m[1]), hit = LINE_KEYS.find(([, re]) => re.test(k))
    if (!hit) { unknown.push(part); continue }
    if (hit[0] !== k) fixes.push(`键“${m[1].trim()}”认作“${hit[0]}”`)
    got[hit[0]] = m[2].trim()
  }
  if (unknown.length) fixes.push(`认不出的片段不算：${unknown.join('；')}`)
  if (!Object.keys(got).length) return { ok: false, error: '声明行里一个字段都认不出', fixes }
  const v = { tiyong: {}, conclusion: { timing: {} } }
  for (const [k, f] of [['体', 'ti'], ['用', 'yong']]) {
    if (got[k] === undefined) continue
    const t = parseTiYong(got[k])
    v.tiyong[f] = t || { pos: '', gua: norm(got[k]), wuxing: '' }
    if (!t) fixes.push(`${k}“${got[k]}”拆不出上下、卦、五行，原样比对`)
  }
  for (const [k, f] of [['本', 'rel_ben'], ['体互', 'rel_ti_hu'], ['用互', 'rel_yong_hu'], ['变', 'rel_bian']]) if (got[k] !== undefined) v.tiyong[f] = got[k]
  if (got['四令'] !== undefined) {
    const st = norm(got['四令']).replace(/[年月日时，,、/·\-]/g, '').split('')
    if (st.length === 4) v.tiyong.season = { year: st[0], month: st[1], day: st[2], hour: st[3] }
    else fixes.push(`四令“${got['四令']}”不是四个字，不拆`)
  }
  if (got['方向'] !== undefined) v.conclusion.direction = got['方向']
  if (got['走势'] !== undefined) v.conclusion.trend = got['走势']
  if (got['应期'] !== undefined) v.conclusion.timing.window = got['应期']
  return { ok: true, value: v, fixes, line, fields: Object.keys(got) }
}

function get(o, p) { return p.split('.').reduce((a, k) => (a && typeof a === 'object' ? a[k] : undefined), o) }

module.exports = { splitAnswer, parseDecl, parseDeclLine, norm, normRel, normIndex, normBool, get }
