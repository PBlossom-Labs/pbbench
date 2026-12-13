// PBlossom Bench（PBB）公共部分：运行目录、元数据和报告里通用的小工具。各分项的报告正文在分项自己的 eval.cjs 里。
'use strict'
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')

const sha12 = (f) => (f && fs.existsSync(f) ? crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex').slice(0, 12) : null)
const readJson = (f, d) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : d)
const writeJson = (f, v) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(v, null, 2) + '\n') }
// base/<子目录>/*.json 全读出来
function readTree(base) {
  const out = []
  if (!fs.existsSync(base)) return out
  for (const d of fs.readdirSync(base)) for (const f of fs.readdirSync(path.join(base, d))) if (f.endsWith('.json')) out.push(readJson(path.join(base, d, f)))
  return out
}
const pct = (a, b) => (b ? `${(100 * a / b).toFixed(1)}%（${a}/${b}）` : '—')
const pctf = (x) => (x === null || x === undefined ? '—' : `${(100 * x).toFixed(1)}%`)
const countBy = (arr, f) => arr.reduce((m, x) => { const k = f(x); m[k] = (m[k] || 0) + 1; return m }, {})
// markdown 表格：head 是列名数组，rows 是二维数组
const mdTable = (head, rows) => [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.map((x) => (x === null || x === undefined ? '—' : String(x))).join(' | ')} |`)]

// 运行元数据：每次子命令往 <run>/meta.json 追加一条；文件指纹和建 run 时不同就警告（改了文档就该开新 run）
// fingerprint() 由分项给，返回 { 文档名: sha12, ..., pb: { commit } }
function makeMetaLogger(fingerprint, keys) {
  return function logMeta(dir, entry) {
    const f = path.join(dir, 'meta.json')
    const meta = readJson(f, { created: new Date().toISOString(), fingerprint: fingerprint(), events: [] })
    const now = fingerprint()
    const changed = keys.filter((k) => meta.fingerprint[k] !== undefined && now[k] !== meta.fingerprint[k])
    if (now.pb && meta.fingerprint.pb && now.pb.commit !== meta.fingerprint.pb.commit) changed.push('PB commit')
    if (changed.length) console.warn(`警告：${changed.join('、')} 与本 run 建立时不同（冻结规则）。已记入 meta.json`)
    meta.events.push(Object.assign({ time: new Date().toISOString(), fingerprint: now, changedSinceCreate: changed }, entry))
    writeJson(f, meta)
    return meta
  }
}

module.exports = { sha12, readJson, writeJson, readTree, pct, pctf, countBy, mdTable, makeMetaLogger }
