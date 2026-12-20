#!/usr/bin/env node
// PBB v0.5 单题短卷的程序核对。输入为每个模型一个文件夹，每份原始答卷 <题号>.md。
// node harness/tracks/meihua/tools/check-readings.cjs runs/extension/{astra,sol,terra,flash}
// 需要本地冻结盘源仓库和题集。仅输出汇总；不代替评委对断语的评分或候选日复核。
'use strict'
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const { createHash } = require('node:crypto')
const { recoverShort } = require('../lib/paste.cjs')
const { splitAnswer, parseDeclLine } = require('../lib/parse.cjs')
const { flagsOf } = require('../lib/devset.cjs')
const { gradeA, gradeB } = require('../lib/grade.cjs')
const pb = require('../lib/pb.cjs')
const { boardText } = require('../lib/prompt.cjs')

const sha = data => createHash('sha256').update(data).digest('hex')
const percent = (count, total) => total ? Number((100 * count / total).toFixed(2)) : null
function check(dir, solutions) {
  const counts = { expected: solutions.size, missing: 0, invalid: 0, graded: 0,
    directionCount: 0, directionMatch: 0, declarationPass: 0, programMisread: 0, generalErrors: 0, fatalErrors: 0, errors: {} }
  for (const [id, { sol, flags }] of solutions) {
    const file = path.join(dir, id + '.md')
    if (!fs.existsSync(file)) { counts.missing++; continue }
    const raw = fs.readFileSync(file, 'utf8').replace(/\r\n?/g, '\n')
    const marks = [...raw.matchAll(/^[\s#>*_]*【\s*(5[ABC]\d\d)\s*】/gm)]
    const seg = raw.slice(marks[0]?.index || 0).replace(/^\s*[#>*_]*\s*【\s*5[ABC]\d\d\s*】/, '')
      .split(/^[\s#>*_]*【\s*全部答完\s*】/m)[0]
    const answer = recoverShort(seg)
    const parsed = splitAnswer(answer.text)
    if (marks.length !== 1 || marks[0][1] !== id || !answer.ok || !parsed.body) {
      counts.invalid++
      continue
    }
    const decl = parseDeclLine(parsed.declRaw)
    const b = gradeB(decl, sol, flags)
    if (b.score !== '不计') {
      counts.directionCount++
      if (b.score === 2) counts.directionMatch++
    }
    const a = gradeA(parsed, decl, sol, null, { level: '半盘', format: 'web-short' })
    counts.graded++
    if (a.declAllCorrect) counts.declarationPass++
    if (!a.pass) counts.programMisread++
    counts.generalErrors += a.general.length
    counts.fatalErrors += a.fatal.length
    for (const item of [...a.fatal, ...a.general]) {
      const key = item.field || item.type
      counts.errors[key] = (counts.errors[key] || 0) + 1
    }
  }
  return { ...counts, complete: counts.graded === counts.expected,
    directionMatchPct: percent(counts.directionMatch, counts.directionCount),
    declarationPassPct: percent(counts.declarationPass, counts.graded),
    programMisreadPct: percent(counts.programMisread, counts.graded) }
}

function main(dirs) {
  if (!dirs.length || dirs.some(dir => !fs.statSync(dir).isDirectory())) throw Error('请指定答卷目录')
  const root = path.resolve(__dirname, '../../../..')
  const repo = process.env.PBB_PB_REPO || path.resolve(root, '../PBlossom')
  const papers = process.env.PBB_PAPERS || path.join(root, 'runs/v0.5/exam/papers')
  const set = fs.readFileSync(process.env.PBB_EXAM_SET || path.join(repo, 'docs/meihua-eval/v0.5/tools/exam-v05.json'))
  const manifest = JSON.parse(fs.readFileSync(path.join(papers, 'papers.json')))
  if (manifest.pbCommit !== '74a9eeccb504bbceedf318ff8cb4fbf60a7edeef' ||
      manifest.examSetSha256 !== 'fe27f3e00a04c5e868942597159fd1d4e0b4758d29c3ddd5e21e160cdc871311' ||
      sha(set) !== manifest.examSetSha256) throw Error('题集或盘源与冻结值不符')
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'pbb-check-'))
  try {
    const archive = execFileSync('git', ['-C', repo, 'archive', manifest.pbCommit, 'miniprogram/utils', 'miniprogram/data'], { maxBuffer: 64 << 20 })
    execFileSync('tar', ['-xf', '-', '-C', temp], { input: archive })
    pb.usePB(temp)
    const solutions = new Map()
    for (const q of JSON.parse(set)) {
      const sol = pb.solve(q)
      const paper = fs.readFileSync(path.join(papers, q.id + '.md'), 'utf8')
      if (!paper.includes(boardText(sol, '半盘')) || sha(paper).slice(0, 12) !== manifest.papers[q.id].sha12)
        throw Error(q.id + ' 冻结试卷不匹配')
      solutions.set(q.id, { sol, flags: flagsOf(q) })
    }
    if (solutions.size !== 60) throw Error('题数异常')
    console.log(JSON.stringify(Object.fromEntries(dirs.map(dir => [path.basename(dir), check(dir, solutions)])), null, 2))
  } finally {
    fs.rmSync(temp, { recursive: true, force: true })
  }
}
if (require.main === module) main(process.argv.slice(2))
module.exports = { check }
