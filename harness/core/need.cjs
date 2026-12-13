// PBlossom Bench（PBB）公共部分：缺外部依赖时抛的错。selftest 遇到它记“跳过（需要 …）”，不算失败。
'use strict'
class Need extends Error {
  constructor(what, why) { super(`需要 ${what}：${why}`); this.code = 'PBB_NEED'; this.what = what }
}
const isNeed = (e) => e && e.code === 'PBB_NEED'
module.exports = { Need, isNeed }
