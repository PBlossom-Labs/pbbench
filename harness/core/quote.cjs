// PBlossom Bench（PBB）公共部分：评委引文核对。评委说“做到了”必须逐字引出原句，程序核对引文在回答里找不找得到。
// 各分项共用；繁简对照表和依据括注“（#9）”的写法目前按梅花分项定，别的分项可以照样传入或扩充。
'use strict'
const PUNCT = /[\s“”"‘’'「」『』《》〈〉（）()【】[\]{}，,。、；;：:！!？?—–\-·•*#>`_~|]/g
// 繁简：评委常把回答里的简体原书句改写成繁体照录（试评里见过“克體多者則愈凶”），只换字形不算编造，核对前统一成简体
const T2S = '體体則则於于後后雖虽無无謀谋遲迟為为離离兌兑風风澤泽濟济歸归損损漸渐豐丰謙谦頤颐蠱蛊臨临觀观賁贲剝剥復复過过壯壮晉晋渙涣節节剋克陰阴陽阳順顺滯滞時时隨随師师訟讼進进喜喜應应變变卦卦當当遇遇憂忧終终凶凶勝胜負负尋寻種种輕轻見见謂谓讓让氣气與与們们說说這这會会發发來来從从還还麼么樣样'
const T2S_MAP = {}
for (let i = 0; i < T2S.length; i += 2) T2S_MAP[T2S[i]] = T2S[i + 1]
// 依据括注“（#9）”“（#22、#24）”不是内容，评委引文常省掉，核对前两边都去掉
const CITE = /[（(]\s*#\d+(?:\s*[、，,]\s*#?\d+)*\s*[）)]/g
function normQ(s) { return String(s || '').replace(CITE, '').replace(/#\d*/g, '').replace(PUNCT, '').replace(/./gu, (c) => T2S_MAP[c] || c) }
// 引文里的省略号当成“中间省掉了”：各段按顺序都在回答里出现才算找到
// 引文核对（8.6 第 12 条）：三种情况都算对上，都不满足才作废——
//   exact：去掉标点、空白（和依据括注、繁简差别）后原文里能找到；引文里的省略号当“中间省掉了”，各段按顺序都在；
//   fuzzy：和原文某一段只差 2 个字以内（编辑距离 ≤ 2；引文去标点后不足 6 字的不放宽，免得短引文随便对上）；
//   split：两句并成一句的，按句号、分号、问号、感叹号拆开后，每句各自都能找到（每句至少 2 字）。
// 返回 'exact' | 'fuzzy' | 'split' | null
const FUZZY_MAX = 2, FUZZY_MIN_LEN = 6
// 引文 q 和原文 a 的任一子串之间的最小编辑距离（Sellers 算法），超过上限提前返回
function substrDistance(q, a, cap = FUZZY_MAX) {
  const m = q.length
  let prev = new Array(m + 1)
  for (let i = 0; i <= m; i++) prev[i] = i
  let best = prev[m]
  for (let j = 1; j <= a.length; j++) {
    const cur = new Array(m + 1)
    cur[0] = 0
    for (let i = 1; i <= m; i++) cur[i] = Math.min(prev[i] + 1, cur[i - 1] + 1, prev[i - 1] + (q[i - 1] === a[j - 1] ? 0 : 1))
    if (cur[m] < best) best = cur[m]
    if (best === 0) return 0
    prev = cur
  }
  return best <= cap ? best : cap + 1
}
function quoteMatch(quote, answer) {
  const raw = String(quote || '')
  const frags = raw.split(/…+|\.{3,}|⋯+/).map(normQ).filter(Boolean)
  if (!frags.length) return null
  const a = normQ(answer)
  let from = 0, ok = true
  for (const f of frags) { const i = a.indexOf(f, from); if (i < 0) { ok = false; break } from = i + f.length }
  if (ok) return 'exact'
  // 放宽一：差 2 字以内（有省略号时各段距离加起来算）
  let dist = 0
  for (const f of frags) {
    const cs = Array.from(f)
    if (cs.length < FUZZY_MIN_LEN && a.indexOf(f) < 0) { dist = FUZZY_MAX + 1; break }
    dist += a.indexOf(f) >= 0 ? 0 : substrDistance(cs, Array.from(a), FUZZY_MAX - dist)
    if (dist > FUZZY_MAX) break
  }
  if (dist <= FUZZY_MAX) return 'fuzzy'
  // 放宽二：拆句后各自能找到
  const parts = raw.split(/…+|\.{3,}|⋯+|[。；;！!？?]/).map(normQ).filter((x) => Array.from(x).length >= 2)
  if (parts.length >= 2 && parts.every((x) => a.indexOf(x) >= 0)) return 'split'
  return null
}
function quoteFound(quote, answer) { return quoteMatch(quote, answer) !== null }

module.exports = { PUNCT, T2S_MAP, CITE, normQ, FUZZY_MAX, FUZZY_MIN_LEN, substrDistance, quoteMatch, quoteFound }
