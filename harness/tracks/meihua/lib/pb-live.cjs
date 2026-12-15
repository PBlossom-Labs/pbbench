// 用 PBlossom（PB）源码实时排盘、算标准答案。只在指定了 PB 源码时用（环境变量 PBB_PB_REPO 或命令行 --pb），
// 没有 PB 源码时评测程序从 practice-boards.json 读盘（lib/pb.cjs）。PB 的整卦打分不公开，这里只在本机调用、不外传。
// 写法：先装 wx.base64ToArrayBuffer 垫片，打开 SHOW_VERDICT 开关，再走 cast-code → performDivination → decorateResult。
'use strict'
const path = require('path')
global.wx = global.wx || {}
if (!global.wx.base64ToArrayBuffer) {
  global.wx.base64ToArrayBuffer = (b) => { const x = Buffer.from(b, 'base64'); return x.buffer.slice(x.byteOffset, x.byteOffset + x.length) }
}
const REPO = process.env.PBB_PB_REPO ? path.resolve(process.env.PBB_PB_REPO) : null
if (!REPO) throw new Error('pb-live 需要 PBB_PB_REPO（PB 源码仓库根目录）')
const U = path.join(REPO, 'miniprogram', 'utils')
require(path.join(U, 'features.js')).SHOW_VERDICT = true
const castCode = require(path.join(U, 'cast-code.js'))
const div = require(path.join(U, 'divination.js'))
const { scoreMeihua, relation, stateOf, TRIGRAM_ELEMENT } = require(path.join(U, 'meihua-score.js'))
const YAO_SCORES = require(path.join(U, 'yao-score-data.js'))
const { yingqiLimit } = require('./v05.cjs')

const DIRS = { 大顺: '顺', 顺: '顺', 平: '平', 滞: '阻', 蹇: '阻' }
const GRADE_LINES = [4.2, 3.2, 2.0, 1.0]

function castOf(q) {
  const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(q.when)
  if (!m) throw new Error(`${q.id} 起卦时刻格式不对：${q.when}`)
  return { method: 'meihua', time: { y: +m[1], mo: +m[2], d: +m[3], h: +m[4], mi: +m[5], s: 0 }, numbers: q.nums }
}

function addDays(iso, n) {
  const d = new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) + n * 86400000)
  return d.toISOString().slice(0, 10)
}

// 一题的完整标准答案：truth 与读盘声明逐字段同构；extra 是给提示词和 B 维度用的其余输出
function solve(q) {
  const code = castCode.encode(castOf(q), { identity: true })
  const input = castCode.toInput(castCode.decode(code).cast)
  const r = div.decorateResult(Object.assign(div.performDivination(input.nums, input.wallMs), { viewedAt: input.wallMs }))
  const [ben, bian, hu] = r.cards
  const c = r.conclusion
  if (!c) throw new Error(`${q.id} PB 没给出结论（SHOW_VERDICT 未生效？）`)
  const tiUpper = ben.lines[1] && ben.lines[1].roleLabel === '体'
  const tiEl = ben.tiElement
  const ling = {}
  const lingZhi = {}
  ;(ben.lingData || []).forEach((l) => { ling[l.label] = l.element; lingZhi[l.label] = l.zhi })
  const rows = hu.huDetail.rows
  const bianYong = tiUpper ? bian.lowerName : bian.upperName
  // 动爻：lines 自上而下排
  const idx = ben.lines.findIndex((l) => l.isChanging)
  const pos = 6 - idx
  const yang = ben.lines[idx].isYang
  // 未舍入的分数（B 维度贴线容差要用）：照 divination.js makeConclusion 的入参重算一遍
  const entry = (YAO_SCORES[`${ben.upperNum}-${ben.lowerNum}`] || [])[pos - 1]
  const sc = scoreMeihua({ ti: ben.tiName, yong: ben.yongName, tiHu: rows[0].name, yongHu: rows[1].name, bianYong, ling, yao: entry ? entry[0] : 0 })
  const unrounded = sc.capped ? 3.8 : sc.raw
  if (sc.grade !== c.grade) throw new Error(`${q.id} 重算档次 ${sc.grade} 与 PB ${c.grade} 不一致`)
  // 应期候选（按日）：days[0].key 是峰值那天，不一定是段首；段的起止按显示文字“9.25–9.27”解析，年份取峰值日的年份推
  const yq = c.yingqi
  const limit = yingqiLimit(q.id, { ganzhiText: r.ganzhiText, timestamp: r.timestamp, upper: ben.upperName, lower: ben.lowerName, centerText: yq && yq.centerText })
  const cands = (yq ? yq.picks : []).map((p) => {
    const d = p.days[0]
    const ky = +d.key.slice(0, 4), km = +d.key.slice(5, 7)
    const md = d.date.split('–').map((x) => x.split('.').map(Number))
    const iso = (m, dd, y) => `${y}-${String(m).padStart(2, '0')}-${String(dd).padStart(2, '0')}`
    const y0 = md[0][0] === 12 && km === 1 ? ky - 1 : ky
    const start = iso(md[0][0], md[0][1], y0)
    const last = md[md.length - 1]
    const end = iso(last[0], last[1], last[0] < md[0][0] ? y0 + 1 : y0)
    if (end < start || addDays(start, d.gzs.length - 1) !== end) throw new Error(`${q.id} 应期段解析不一致：${d.date}`)
    return { start, end, text: d.date, gzs: d.gzs, pct: p.pctText, rank: p.rank }
  // PB 73b1ec5 起（卦数作“N 日内”期限）：候选按 PB 名次排，第一名是分数最高的段，不一定最早（PLAN 4.6）；
  // 旧算法（标题“约 N 天后，X 月 X 日前后”）照旧按日期排，重现旧批次的盘面逐字不变
  }).sort(limit ? (a, b) => a.rank - b.rank : (a, b) => (a.start < b.start ? -1 : 1))
  const season = {}
  ;['年', '月', '日', '时'].forEach((k, i) => { season[['year', 'month', 'day', 'hour'][i]] = stateOf(ling[k], tiEl) })
  const truth = {
    pan: {
      ben: { name: ben.name, upper: ben.upperName, lower: ben.lowerName },
      hu: { name: hu.name, upper: hu.upperName, lower: hu.lowerName, from_bian: !!c.fromBian },
      bian: { name: bian.name, upper: bian.upperName, lower: bian.lowerName },
      moving_line: { index: pos, yinyang: yang ? '阳' : '阴', label: c.yao ? c.yao.name : '' },
    },
    tiyong: {
      ti: { pos: tiUpper ? '上' : '下', gua: ben.tiName, wuxing: tiEl },
      yong: { pos: tiUpper ? '下' : '上', gua: ben.yongName, wuxing: ben.yongElement },
      rel_ben: relation(ben.yongElement, tiEl),
      rel_ti_hu: relation(TRIGRAM_ELEMENT[rows[0].name], tiEl),
      rel_yong_hu: relation(TRIGRAM_ELEMENT[rows[1].name], tiEl),
      rel_bian: relation(TRIGRAM_ELEMENT[bianYong], tiEl),
      season,
    },
    conclusion: { band: c.grade, direction: DIRS[c.grade], trend: c.trend, timing: { unit: '日', window: cands.length ? cands[0].text : '' } },
  }
  return {
    id: q.id,
    code: castCode.format(code),
    ganzhi: r.ganzhiText, // 年 月 日 时
    timestamp: r.timestamp,
    truth,
    extra: {
      tiHu: rows[0].name, yongHu: rows[1].name, bianYong,
      lingZhi, ling,
      yaoWords: c.yao ? c.yao.words : '',
      stages: c.stages.map((s) => ({ label: s.label, score: s.scoreText, rel: s.rel })),
      score: c.score, unrounded, text: c.text,
      yingqi: Object.assign({ center: yq ? yq.centerText : '', lane: yq ? yq.lane : '', cands }, limit ? { limit } : {}),
      boardTrigrams: Array.from(new Set([ben.upperName, ben.lowerName, hu.upperName, hu.lowerName, bian.upperName, bian.lowerName])),
      boardHexNames: [ben.name, hu.name, bian.name],
    },
  }
}

// 64 卦名（检查正文里有没有引用盘上没有的卦名）：拿 PB 自己排一遍
let HEX_NAMES = null
function hexNames() {
  if (HEX_NAMES) return HEX_NAMES
  const s = new Set()
  for (let u = 1; u <= 8; u++) for (let l = 1; l <= 8; l++) {
    const r = div.performDivination([u, l, 1], Date.UTC(2026, 0, 10, 4, 0, 0))
    s.add(r.cards[0].name)
  }
  HEX_NAMES = Array.from(s)
  return HEX_NAMES
}

// 分数离最近档位线的距离（用未舍入分）
function lineDistance(score) {
  return Math.min(...GRADE_LINES.map((g) => Math.abs(score - g)))
}

module.exports = { solve, yingqiLimit, hexNames, lineDistance, DIRS, TRIGRAM_ELEMENT, REPO, GRADE_LINES, castCode }
