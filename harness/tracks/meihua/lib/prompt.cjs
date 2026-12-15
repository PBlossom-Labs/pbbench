// 拼被测模型的消息：系统提示词 = SKILL.md 全文；用户消息照 SKILL.md 第 5 节“输入”的格式排盘，
// 应期单位一律“日”（STANDARD 对照表 timing.unit 一行、ALIGNMENT 待确认 4）。
//
// 盘面档位（STANDARD 8.2（一））：
//   全盘：程序给出各层关系、四令五态、三层分数、档次、走势、结论正文（D3 开发集就是全盘）。
//   半盘：去掉三层分数、总分、档次、走势、结论正文，其余照旧（方向由模型自己下）。
//   裸盘：只给起卦时刻、四柱、本卦和动爻（互、变、体用、各层生克、四令五态都由模型自己推）。
//         动爻断辞算“动爻”的一部分照给（它是爻辞原文，不是推出来的）；应期候选要靠体用推，不给；应期单位照给。
'use strict'
const { Need } = require('../../../core/need.cjs')
const fs = require('fs')

const LEVELS = ['全盘', '半盘', '裸盘']
const LEVEL_NOTE = {
  全盘: '',
  半盘: '盘面档位：半盘（不给分数、档次、走势、结论正文，方向由你自己下）',
  裸盘: '盘面档位：裸盘（只给起卦时刻、四柱、本卦和动爻；互卦、变卦、体用、各层关系、四令五态由你自己推）',
}

// 星期按公历日期算（用 UTC，不受本机时区影响）：'2031-03-04' → '周二'
const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
function weekdayOf(date) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(date))
  if (!m) throw new Error(`算星期要 YYYY-MM-DD：${date}`)
  return WEEK[new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay()]
}
// 盘面起卦行里的时刻：新写法“2031-03-04（周二）05:06”，旧写法“2031-03-04 05:06”都认，返回“YYYY-MM-DD HH:MM”
const WHEN_IN_BOARD = /起卦：(\d{4}-\d{2}-\d{2})(?:（周[日一二三四五六]）| )(\d{2}:\d{2})/
function whenFromBoard(text) { const m = WHEN_IN_BOARD.exec(String(text)); return m ? `${m[1]} ${m[2]}` : null }

function boardText(sol, level = '全盘') {
  if (!LEVELS.includes(level)) throw new Error(`不认识的盘面档位：${level}（只有 ${LEVELS.join('、')}）`)
  const t = sol.truth, e = sol.extra
  const [y, mo, d, h] = sol.ganzhi.split(/\s+/)
  const p = t.pan, ty = t.tiyong
  const when = sol.timestamp.slice(0, 16)
  const one = (c) => `${c.text}（${c.gzs.map((g) => `${g.gz}，${g.rel}`).join('；')}）`
  const cands = e.yingqi.cands.map(one).join('、')
  const L = {
    when: `起卦：${when.slice(0, 10)}（${weekdayOf(when)}）${when.slice(11)}（年${y} 月${mo} 日${d} 时${h}）`,
    ben: `本卦：${p.ben.name}（上${p.ben.upper} 下${p.ben.lower}）  动爻：${p.moving_line.label}（第 ${p.moving_line.index} 爻，${p.moving_line.yinyang}）  动爻断辞：${e.yaoWords || '爻辞无断辞'}`,
    hu: `互卦：${p.hu.name}（上互${p.hu.upper} 下互${p.hu.lower}）from_bian=${p.hu.from_bian}`,
    bian: `变卦：${p.bian.name}（上${p.bian.upper} 下${p.bian.lower}）`,
    tiyong: `体：${ty.ti.pos}卦${ty.ti.gua}（${ty.ti.wuxing}）  用：${ty.yong.pos}卦${ty.yong.gua}（${ty.yong.wuxing}）`,
    rel: `关系：本卦 ${ty.rel_ben}；体互（${e.tiHu}）${ty.rel_ti_hu}；用互（${e.yongHu}）${ty.rel_yong_hu}；变卦（${e.bianYong}）${ty.rel_bian}`,
    season: `四令五态（体${ty.ti.gua}${ty.ti.wuxing}）：年 ${ty.season.year} 月 ${ty.season.month} 日 ${ty.season.day} 时 ${ty.season.hour}`,
    // 下面两行是“三层分数、总分、档次、走势、结论正文”五样，半盘、裸盘都不给
    // 全盘才给：PB 的三层分数、总分和结论正文不公开，没有 PB 源码时（从 practice-boards.json 读盘）出不了全盘
    get scores() { if (!e.stages) throw new Need('PB 源码', '全盘要 PB 的三层分数和总分'); return `三层分数：${e.stages.map((s) => `${s.label} ${s.score}`).join(' ')}   总分 ${e.score}   档次 ${t.conclusion.band}   走势 ${t.conclusion.trend}` },
    get text() { if (e.text === undefined) throw new Need('PB 源码', '全盘要 PB 的结论正文'); return `结论正文：${e.text}` },
    unit: `应期单位：日`,
    cands: e.yingqi.limit ? yingqiLine(e.yingqi, one) : `应期候选（日）：${cands || '无'}`,
  }
  const keys = {
    全盘: ['when', 'ben', 'hu', 'bian', 'tiyong', 'rel', 'season', 'scores', 'text', 'unit', 'cands'],
    半盘: ['when', 'ben', 'hu', 'bian', 'tiyong', 'rel', 'season', 'unit', 'cands'],
    裸盘: ['when', 'ben', 'unit'],
  }[level]
  return keys.map((k) => L[k]).join('\n')
}

// 应期一行（PLAN-v0.5 4.6，PB 73b1ec5 起）：“应期（日）：N 日内（到 X 月 X 日）；候选按 PB 排名：① …（干支，关系）② … ③ …”。
// 期限超出 60 天窗口时写“期限在 60 天外，只按生克排”；PB 一段都没给（0 段）时照 PB 的 emptyText 按走向写缺的是哪类日子：
// 吉“期限内无生体、比和之日”，凶“期限内无克体之日”，平“期限内无生体、比和、克体之日”（盘里只存走向 lane，按它取同一句）。候选按 PB 名次排（cands 已按 rank 排好）；旧盘（没有 limit）照旧格式
const CIRCLED = ['①', '②', '③', '④', '⑤']
const YQ_EMPTY = { 吉: '期限内无生体、比和之日', 凶: '期限内无克体之日', 平: '期限内无生体、比和、克体之日' }
function emptyLine(yq) {
  const t = yq.emptyText || YQ_EMPTY[yq.lane]
  if (!t) throw new Error(`应期 0 段要知道走向（lane）：${yq.lane}`)
  return t
}
function yingqiLine(yq, one) {
  const L = yq.limit
  const head = L.beyond ? `期限在 ${L.cap} 天外，只按生克排` : `${L.n} 日内（到 ${+L.until.slice(5, 7)} 月 ${+L.until.slice(8, 10)} 日）`
  const ranked = yq.cands.slice().sort((a, b) => a.rank - b.rank)
  const list = ranked.map((c, i) => `${CIRCLED[i] || `(${i + 1})`} ${one(c)}`).join(' ')
  return `应期（日）：${head}；${list ? `候选按 PB 排名：${list}` : emptyLine(yq)}`
}

// q.level 缺省为全盘（D3 开发集）；实战题按题集里标的档位出
function userMessage(q, sol, level = q.level || '全盘') {
  const note = LEVEL_NOTE[level]
  return `${note ? note + '\n' : ''}${boardText(sol, level)}\n问题：${q.question}`
}

// 评委看到的盘（STANDARD 7.2 的 {board_full}）：发给被测模型的半盘原文，加 PB 算出的档次、方向、走势和是否贴着档位线。
// PB 的三层分数、总分、未舍入分、档位线数值、结论正文都不给（不公开），所以没有 PB 源码也能出评委提示词。
function judgeBoard(sol) {
  const c = sol.truth.conclusion, near = require('./pb.cjs').nearLine(sol)
  return `${boardText(sol, '半盘')}\n档次：${c.band}　方向：${c.direction}　走势：${c.trend}\n贴着档位线：${near ? '是（相邻的两个方向都算和档次一致）' : '否'}`
}

function buildMessages(skillPath, q, sol, level) {
  return [
    { role: 'system', content: fs.readFileSync(skillPath, 'utf8') },
    { role: 'user', content: userMessage(q, sol, level) },
  ]
}

// SKILL 第 5 节示例盘：起卦时刻、本卦、动爻。出题时任何一题的这三样都不得和示例相同（模型会照抄示例）
function exampleBoard(skillText) {
  const sec = String(skillText).split(/\n## 5\. /)[1]
  if (!sec) return null
  const when = whenFromBoard(sec), ben = /本卦：(\S+?)（[^）]*）\s+动爻：(\S+?)（/.exec(sec)
  return when && ben ? { when, ben: ben[1], moving: ben[2] } : null
}
function checkNotExample(skillText, items) {
  const ex = exampleBoard(skillText)
  if (!ex) throw new Error('SKILL 第 5 节找不到示例盘（起卦、本卦、动爻）')
  const same = items.filter(({ sol }) => sol.timestamp.slice(0, 16) === ex.when && sol.truth.pan.ben.name === ex.ben && sol.truth.pan.moving_line.label === ex.moving).map(({ id }) => id)
  if (same.length) throw new Error(`这些题的盘和 SKILL 示例盘相同（${ex.ben} ${ex.moving} ${ex.when}），换题或换示例：${same.join(', ')}`)
  return ex
}

module.exports = { weekdayOf, whenFromBoard, yingqiLine, exampleBoard, checkNotExample, judgeBoard, boardText, userMessage, buildMessages, LEVELS }
