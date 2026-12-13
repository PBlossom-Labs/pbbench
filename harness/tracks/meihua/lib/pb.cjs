// PBlossom Bench（PBB）梅花分项：盘从哪来。
//   默认：读 practice-boards.json（tracks/meihua/ 下，或环境变量 PBB_BOARDS 指定），只含按原书推出的盘和 PB 的公开结论
//         （档次、方向、走势、是否贴档位线），不含 PB 的三层分数、总分和结论正文。
//   指定 PB 源码时（环境变量 PBB_PB_REPO，或命令行 --pb <路径>）：用 PB 源码实时排盘（lib/pb-live.cjs），并可用来重新生成那份 JSON。
// 盘的形状两种来源一样：{ id, code, ganzhi, timestamp, truth, extra }。从 JSON 读时 extra 没有 stages、score、unrounded、text，
// 用到它们的地方（全盘 boardText、贴线距离）改用 nearLine，或抛 Need（selftest 记“跳过”）。
'use strict'
const fs = require('fs')
const path = require('path')
const { Need } = require('../../../core/need.cjs')
const { trackDir } = require('../../../core/paths.cjs')

const DIRS = { 大顺: '顺', 顺: '顺', 平: '平', 滞: '阻', 蹇: '阻' }
const TRIGRAM_ELEMENT = { 乾: '金', 兑: '金', 离: '火', 震: '木', 巽: '木', 坎: '水', 艮: '土', 坤: '土' }
const NEAR_LINE = 0.2 // B 维度贴线容差（STANDARD 2.2）：离最近档位线不到 0.2 分算贴线

let LIVE = null
function usePB(repo) { if (repo) process.env.PBB_PB_REPO = path.resolve(repo); LIVE = null }
function live() {
  if (!process.env.PBB_PB_REPO) return null
  if (!LIVE) LIVE = require('./pb-live.cjs')
  return LIVE
}
const hasPB = () => !!process.env.PBB_PB_REPO

const boardsFile = () => path.resolve(process.env.PBB_BOARDS || path.join(trackDir('meihua'), 'practice-boards.json'))
let BOARDS = null, BOARDS_FROM = null
function boards() {
  const f = boardsFile()
  if (BOARDS && BOARDS_FROM === f) return BOARDS
  if (!fs.existsSync(f)) throw new Need('practice-boards.json', `没找到 ${f}，也没指定 PB 源码（PBB_PB_REPO）`)
  BOARDS = JSON.parse(fs.readFileSync(f, 'utf8')); BOARDS_FROM = f
  return BOARDS
}

function solve(q) {
  const L = live()
  if (L) return L.solve(q)
  const b = boards().boards.find((x) => x.id === q.id)
  if (!b) throw new Need('PB 源码', `${q.id} 不在 practice-boards.json 里（不在练习题里的题只能用 PB 实算）`)
  if (q.when && b.when !== q.when) throw new Error(`${q.id}：题集起卦时刻 ${q.when}，practice-boards.json 是 ${b.when}`)
  if (q.nums && JSON.stringify(b.nums) !== JSON.stringify(q.nums.map(Number))) throw new Error(`${q.id}：题集报数 ${q.nums}，practice-boards.json 是 ${b.nums}`)
  return { id: b.id, code: b.pbc, ganzhi: b.ganzhi, timestamp: b.timestamp, truth: b.truth, extra: b.extra, fromBoards: true }
}

function hexNames() {
  const L = live()
  return L ? L.hexNames() : boards().hexNames
}

// 贴线：有 PB 源码时按未舍入分算；从 JSON 读时用里面的 nearLine
function nearLine(sol) {
  if (sol.extra && typeof sol.extra.nearLine === 'boolean') return sol.extra.nearLine
  const L = live()
  if (L && sol.extra && typeof sol.extra.unrounded === 'number') return L.lineDistance(sol.extra.unrounded) < NEAR_LINE
  throw new Need('PB 源码', '这张盘没有 nearLine，算贴线要 PB 的未舍入分')
}

// 指纹：有 PB 源码时记 commit；没有时记 practice-boards.json 的 SHA-256
function version() {
  if (hasPB()) {
    try {
      const { execFileSync } = require('child_process')
      const repo = process.env.PBB_PB_REPO
      const commit = execFileSync('git', ['-C', repo, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
      const dirty = execFileSync('git', ['-C', repo, 'status', '--porcelain', '--', 'miniprogram/utils', 'miniprogram/data'], { encoding: 'utf8' }).trim() !== ''
      return { source: 'PB 源码', commit, pbCodeDirty: dirty }
    } catch (e) { return { source: 'PB 源码', commit: null, error: e.message } }
  }
  const f = boardsFile()
  if (!fs.existsSync(f)) return { source: '无', commit: null }
  const sha = require('crypto').createHash('sha256').update(fs.readFileSync(f)).digest('hex').slice(0, 12)
  return { source: 'practice-boards.json', commit: boards().pbCommit || null, boardsSha: sha }
}

module.exports = { solve, hexNames, nearLine, version, usePB, hasPB, boards, boardsFile, DIRS, TRIGRAM_ELEMENT, NEAR_LINE }
