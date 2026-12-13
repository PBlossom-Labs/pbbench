// 应期候选日的生克（审查第 2 条）：评委判“某日对体的生克说反”时，程序拿 PB 盘表核一遍。
// 盘表：sol.extra.yingqi.cands 每段起止日期和每天的干支、对体关系。
// 从评委意见里抽出它说的日期／干支，再到答卷原文里找答卷对这几天说的关系，和盘表比：
//   全部一致 → 'consistent'（评委这条被程序推翻，不计）；有一处不一致 → 'contradicts'（程序确认读错）；找不到 → 'unknown'（照评委）。
'use strict'
const REL = /生体|克体|体泄|体克|比和/
const GZ = /[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥]/g
const DATE = /(\d{1,2})\s*(?:月|\.)\s*(\d{1,2})\s*日?/g

function dayTable(sol) {
  const days = []
  for (const c of (sol.extra.yingqi && sol.extra.yingqi.cands) || []) {
    const d0 = new Date(`${c.start}T00:00:00Z`)
    ;(c.gzs || []).forEach((g, i) => {
      const d = new Date(d0.getTime() + i * 86400000)
      days.push({ md: `${d.getUTCMonth() + 1}.${d.getUTCDate()}`, gz: g.gz, rel: g.rel })
    })
  }
  return days
}
// 文本里提到的盘表日子（按日期或干支）
function mentionedDays(text, days) {
  const out = new Set()
  for (const m of String(text).matchAll(DATE)) { const k = `${+m[1]}.${+m[2]}`; days.filter((d) => d.md === k).forEach((d) => out.add(d)) }
  for (const m of String(text).matchAll(GZ)) days.filter((d) => d.gz === m[0]).forEach((d) => out.add(d))
  return Array.from(out)
}
// 答卷里紧跟某一天（日期或干支）之后、同一句里的第一个关系词
function statedRels(answer, day) {
  const res = []
  const [mo, da] = day.md.split('.')
  const keys = [new RegExp(`${mo}\\s*(?:月|\\.)\\s*${da}(?!\\d)\\s*日?`, 'g'), new RegExp(day.gz, 'g')]
  for (const re of keys) for (const m of String(answer).matchAll(re)) {
    const tail = answer.slice(m.index + m[0].length, m.index + m[0].length + 16).split(/[。；;！？\n]/)[0]
    // 下一个日期或干支之前的那段才算这一天的
    const cut = tail.search(/\d{1,2}\s*(?:月|\.)\s*\d|[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥]/)
    const seg = cut >= 0 ? tail.slice(0, cut) : tail
    const r = REL.exec(seg)
    if (r) res.push(r[0])
  }
  return res
}
function verifyDateClaim(judgeText, answer, sol) {
  const days = dayTable(sol)
  const ds = mentionedDays(judgeText, days)
  if (!ds.length) return { verdict: 'unknown', why: '评委意见里没有盘表上的日期或干支' }
  const found = []
  for (const d of ds) for (const r of statedRels(answer, d)) found.push({ day: `${d.md}（${d.gz}）`, said: r, pb: d.rel })
  if (!found.length) return { verdict: 'unknown', why: '答卷里没找到对这几天的关系说法' }
  const bad = found.filter((x) => x.said !== x.pb)
  return { verdict: bad.length ? 'contradicts' : 'consistent', found }
}
const isDateClaim = (text) => /日|候选|应期|吉期/.test(String(text)) && (/(\d{1,2})\s*(?:月|\.)\s*(\d{1,2})/.test(String(text)) || /[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥]/.test(String(text)))

module.exports = { dayTable, verifyDateClaim, isDateClaim, statedRels }
