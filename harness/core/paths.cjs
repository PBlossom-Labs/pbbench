// PBlossom Bench（PBB）公共部分：目录约定。都可以用环境变量改，不写死任何个人路径。
//   PBB_ROOT        pbbench 仓库根（默认：本文件往上两级）
//   PBB_RUNS        运行产物目录（默认 <PBB_ROOT>/runs，不进 Git）
//   PBB_TRACK_DIR   某个分项的文档目录（默认 <PBB_ROOT>/tracks/<分项>）
'use strict'
const path = require('path')
const ROOT = path.resolve(process.env.PBB_ROOT || path.join(__dirname, '..', '..'))
const RUNS = path.resolve(process.env.PBB_RUNS || path.join(ROOT, 'runs'))
const trackDir = (track) => path.resolve(process.env.PBB_TRACK_DIR || path.join(ROOT, 'tracks', track))
module.exports = { ROOT, RUNS, trackDir }
