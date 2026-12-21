#!/usr/bin/env node
'use strict'

const path = require('node:path')
const { spawnSync } = require('node:child_process')
const args = process.argv.slice(2)
const commands = ['ask', 'judge', 'grade', 'report', 'make-paste', 'import-paste', 'reveal', 'render']
if (!args.length || ['-h', '--help', 'help'].includes(args[0])) {
  console.log(`PBBench · Meihua practice
  pbbench demo                        Run 10 practice questions offline
  pbbench <command> [options]         ${commands.join(', ')}
  pbbench --version
Reports: ./runs/<run>/report.md (override with PBB_RUNS)
Guide: https://github.com/PBlossom-Labs/pbbench/blob/main/docs/practice.md`)
} else if (args[0] === '--version') {
  console.log(require('./package.json').version)
} else if (args[0] === 'demo' && args.length === 1) {
  run(['ask', '--run', 'demo', '--system', 'demo', '--provider', 'demo'])
  run(['judge', '--run', 'demo', '--provider', 'demo', '--judge-name', 'demo-judge'])
  run(['report', '--run', 'demo'])
} else if (commands.includes(args[0])) {
  run(args)
} else {
  console.error('Use pbbench --help for available commands.')
  process.exitCode = 1
}

function run(argv) {
  const entry = path.join(__dirname, 'harness/tracks/meihua/eval.cjs')
  const result = spawnSync(process.execPath, [entry, ...argv], {
    stdio: 'inherit',
    env: { ...process.env, PBB_RUNS: process.env.PBB_RUNS || path.resolve('runs') }
  })
  if (result.error) throw result.error
  if (result.status !== 0) process.exit(result.status ?? 1)
}
