#!/usr/bin/env node
// PBlossom Bench（PBB）梅花分项：用 PB 源码把练习题的盘固定成 practice-boards.json，并逐字核对。
// 需要 PB 源码：PBB_PB_REPO=<PB 仓库根> node harness/tracks/meihua/tools/export-boards.cjs [--out 路径] [--check]
//   --check  不写文件，只核对现有 JSON 和 PB 实算是否逐字一致
// 放进去的：PBC 卦码、起卦时刻和报数、四柱、本互变、动爻和断辞、体用、各层关系、四令五态、应期单位和候选（带干支和关系）、
//   PB 的公开结论（档次、方向、走势）和“是否贴档位线”（B 维度贴线容差用），以及给模型的半盘 boardText、64 卦名。
// 不放：PB 的三层分数、总分、未舍入分、档位线数值、结论正文（PB 打分不公开）。
'use strict'
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')
if (!process.env.PBB_PB_REPO) { console.error('需要 PBB_PB_REPO（PB 源码仓库根目录）'); process.exit(2) }
const live = require('../lib/pb-live.cjs')
const { boardText, userMessage } = require('../lib/prompt.cjs')
const { loadPilot } = require('../lib/pilot.cjs')
const E = require('../eval.cjs')
const { trackDir } = require('../../../core/paths.cjs')

const args = process.argv.slice(2)
const outIdx = args.indexOf('--out')
const OUT = path.resolve(outIdx >= 0 ? args[outIdx + 1] : path.join(trackDir('meihua'), 'practice-boards.json'))
const CHECK = args.includes('--check')

function publicExtra(sol) {
  const e = sol.extra
  return {
    tiHu: e.tiHu, yongHu: e.yongHu, bianYong: e.bianYong, lingZhi: e.lingZhi, ling: e.ling, yaoWords: e.yaoWords,
    yingqi: e.yingqi, boardTrigrams: e.boardTrigrams, boardHexNames: e.boardHexNames,
    nearLine: live.lineDistance(e.unrounded) < 0.2,
  }
}

function build() {
  const qs = loadPilot(E.FILES.PILOT).questions
  const commit = (() => { try { return require('child_process').execFileSync('git', ['-C', live.REPO, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim() } catch (e) { return null } })()
  const boards = qs.map((q) => {
    const sol = live.solve(q)
    return {
      id: q.id, pbc: sol.code, when: q.when, nums: q.nums.map(Number), timestamp: sol.timestamp, ganzhi: sol.ganzhi, level: q.level,
      truth: sol.truth, extra: publicExtra(sol),
      boardText: { [q.level]: boardText(sol, q.level) },
    }
  })
  return {
    format: 'pbb-meihua-boards/1',
    note: 'PBlossom Bench（PBB）梅花分项练习题的盘。按原书推出的盘和 PB 的公开结论；不含 PB 的三层分数、总分和结论正文。由 tools/export-boards.cjs 从 PB 源码生成。',
    pbCommit: commit,
    practiceSha: crypto.createHash('sha256').update(fs.readFileSync(E.FILES.PILOT)).digest('hex').slice(0, 12),
    nearLineTolerance: 0.2,
    hexNames: live.hexNames(),
    boards,
  }
}

// 核对：JSON 读回来，走无 PB 的路径（lib/pb.cjs 从 JSON 读盘）出 boardText 和用户消息，和 PB 实算逐字比
function verify(file) {
  const data = JSON.parse(fs.readFileSync(file, 'utf8'))
  const qs = loadPilot(E.FILES.PILOT).questions
  const bad = []
  for (const q of qs) {
    const b = data.boards.find((x) => x.id === q.id)
    if (!b) { bad.push(`${q.id}：JSON 里没有`); continue }
    const sol = live.solve(q)
    const fromJson = { id: b.id, code: b.pbc, ganzhi: b.ganzhi, timestamp: b.timestamp, truth: b.truth, extra: b.extra }
    if (boardText(fromJson, q.level) !== boardText(sol, q.level)) bad.push(`${q.id}：从 JSON 重出的 ${q.level} boardText 和 PB 实算不同`)
    if (b.boardText[q.level] !== boardText(sol, q.level)) bad.push(`${q.id}：JSON 里存的 boardText 和 PB 实算不同`)
    if (userMessage(q, fromJson) !== userMessage(q, sol)) bad.push(`${q.id}：用户消息不同`)
    if (JSON.stringify(b.truth) !== JSON.stringify(sol.truth)) bad.push(`${q.id}：truth 不同`)
    const pe = publicExtra(sol)
    for (const k of Object.keys(pe)) if (JSON.stringify(b.extra[k]) !== JSON.stringify(pe[k])) bad.push(`${q.id}：extra.${k} 不同`)
    if (b.pbc !== sol.code) bad.push(`${q.id}：PBC 卦码不同`)
    for (const k of ['stages', 'score', 'unrounded', 'text']) if (k in b.extra) bad.push(`${q.id}：不该有 extra.${k}`)
  }
  if (JSON.stringify(data.hexNames) !== JSON.stringify(live.hexNames())) bad.push('64 卦名不同')
  return { n: qs.length, bad }
}

if (require.main === module) {
  if (!CHECK) { fs.mkdirSync(path.dirname(OUT), { recursive: true }); fs.writeFileSync(OUT, JSON.stringify(build(), null, 2) + '\n'); console.log(`写入 ${OUT}`) }
  const r = verify(OUT)
  console.log(r.bad.length ? `核对：${r.n} 题，${r.bad.length} 处不一致\n${r.bad.join('\n')}` : `核对：${r.n} 题，boardText、用户消息、truth、公开 extra、PBC 卦码、64 卦名都和 PB 实算逐字一致；不含三层分数、总分、未舍入分、结论正文`)
  if (r.bad.length) process.exitCode = 1
}
module.exports = { build, verify }
