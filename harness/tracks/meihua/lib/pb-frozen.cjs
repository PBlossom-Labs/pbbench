// 按指定的 PB commit 出盘面（考试卷冻结时用的 commit 和现在的 PB 不同时，盘面核对要按冻结的那个来）。
// 做法：在临时目录开 PB 的 git worktree（--detach 到那个 commit），起一个子进程用它算 boardText，算完删掉 worktree。
// 子进程只读 PB 源码、不写任何东西；worktree 放系统临时目录，用完即删（失败也删）。
'use strict'
const fs = require('fs')
const os = require('os')
const path = require('path')
const { execFileSync } = require('child_process')

const git = (repo, args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const headOf = (repo) => git(repo, ['rev-parse', 'HEAD'])
const sameCommit = (a, b) => !!a && !!b && (a.startsWith(b) || b.startsWith(a))

// qs：[{ id, nums, when, level }]；返回 { id: boardText }
function boardsAtCommit(repo, commit, qs, level = '半盘') {
  repo = path.resolve(repo)
  const full = git(repo, ['rev-parse', `${commit}^{commit}`])
  const run = (pbDir) => {
    const script = `const pb=require(${JSON.stringify(path.join(__dirname, 'pb.cjs'))});const P=require(${JSON.stringify(path.join(__dirname, 'prompt.cjs'))});` +
      `const qs=JSON.parse(process.argv[1]);const out={};for(const q of qs)out[q.id]=P.boardText(pb.solve(q),q.level||${JSON.stringify(level)});process.stdout.write(JSON.stringify(out))`
    return JSON.parse(execFileSync(process.execPath, ['-e', script, JSON.stringify(qs.map((q) => ({ id: q.id, nums: q.nums, when: q.when, level: q.level })))], { encoding: 'utf8', env: Object.assign({}, process.env, { PBB_PB_REPO: pbDir }), maxBuffer: 64 << 20 }))
  }
  if (sameCommit(headOf(repo), full) && git(repo, ['status', '--porcelain', '--', 'miniprogram/utils', 'miniprogram/data']) === '') return { commit: full, worktree: false, boards: run(repo) }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pbb-pb-'))
  const wt = path.join(dir, 'pb')
  try {
    git(repo, ['worktree', 'add', '--detach', wt, full])
    return { commit: full, worktree: true, boards: run(wt) }
  } finally {
    try { git(repo, ['worktree', 'remove', '--force', wt]) } catch (e) { /* 下面 prune 兜底 */ }
    try { git(repo, ['worktree', 'prune']) } catch (e) { /* 忽略 */ }
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

module.exports = { boardsAtCommit, headOf, sameCommit }
