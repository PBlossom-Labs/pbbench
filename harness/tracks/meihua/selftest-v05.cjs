#!/usr/bin/env node
// PBB v0.5 程序线自测：全用造出来的假数据，不读任何私有文件、不调接口。PB 源码不是必需的（盘读 practice-boards.json）。
// 用法：node harness/tracks/meihua/selftest-v05.cjs   （产物写到临时目录，跑完删掉）
// 模拟检验（7.6，1000 组）较慢，默认跑 200 组只核程序能跑；PBB_SIM_FULL=1 跑满 1000 组并按判据断言
'use strict'
const fs = require('fs')
const os = require('os')
const path = require('path')
const assert = require('assert')
const { execFileSync } = require('child_process')
const V = require('./lib/v05.cjs')
const P = require('./lib/prompt.cjs')

let passed = 0, failed = 0
const out = []
function check(name, fn) {
  try { fn(); passed++; out.push(`  ✓ ${name}`) } catch (e) { failed++; out.push(`  ✗ ${name}：${e.stack.split('\n').slice(0, 3).join(' | ')}`) }
}
const TMP = fs.mkdtempSync(path.join(process.env.PBB_SELFTEST_TMP || os.tmpdir(), 'pbb-v05-'))

// ── 盘面应期一行（4.6）──
const fakeYq = (limit) => ({
  limit,
  cands: [ // 故意不按名次放：程序要按 rank 排，且只列 PB 给的这几段
    { text: '3.5', start: '2031-03-05', end: '2031-03-05', rank: 3, gzs: [{ gz: '甲子', rel: '生体' }] },
    { text: '3.8–3.9', start: '2031-03-08', end: '2031-03-09', rank: 1, gzs: [{ gz: '丁卯', rel: '比和' }, { gz: '戊辰', rel: '体克' }] },
    { text: '3.2', start: '2031-03-02', end: '2031-03-02', rank: 2, gzs: [{ gz: '辛酉', rel: '克体' }] },
  ],
})
const one = (c) => `${c.text}（${c.gzs.map((g) => `${g.gz}，${g.rel}`).join('；')}）`
check('应期一行：“N 日内（到 X 月 X 日）；候选按 PB 排名 ①②③”，按 PB 名次排，只列 PB 返回的那几段', () => {
  const line = P.yingqiLine(fakeYq({ n: 12, until: '2031-03-13', beyond: false, cap: 60 }), one)
  assert.strictEqual(line, '应期（日）：12 日内（到 3 月 13 日）；候选按 PB 排名：① 3.8–3.9（丁卯，比和；戊辰，体克） ② 3.2（辛酉，克体） ③ 3.5（甲子，生体）')
})
check('应期一行：期限超出 60 天窗口写“期限在 60 天外，只按生克排”；0 段按走向写缺哪类日子（和 PB emptyText 一致）', () => {
  assert(/^应期（日）：期限在 60 天外，只按生克排；候选按 PB 排名：① 3\.8–3\.9/.test(P.yingqiLine(fakeYq({ n: 70, until: '2031-05-01', beyond: true, cap: 60 }), one)))
  const empty = (lane) => P.yingqiLine({ limit: { n: 5, until: '2031-03-06', beyond: false, cap: 60 }, lane, cands: [] }, one)
  assert.strictEqual(empty('吉'), '应期（日）：5 日内（到 3 月 6 日）；期限内无生体、比和之日')
  assert.strictEqual(empty('凶'), '应期（日）：5 日内（到 3 月 6 日）；期限内无克体之日')
  assert.strictEqual(empty('平'), '应期（日）：5 日内（到 3 月 6 日）；期限内无生体、比和、克体之日')
  assert.throws(() => empty(''), /走向/)
})
check('应期一行：旧盘（没有 limit，PB 旧算法）照旧格式“应期候选（日）：…”，按原顺序', () => {
  const boards = require('./lib/pb.cjs').boards().boards
  const b = JSON.parse(JSON.stringify(boards[0]))
  delete b.extra.yingqi.limit // 当成旧算法出的盘（没有期限）
  const sol = { id: b.id, ganzhi: b.ganzhi, timestamp: b.timestamp, truth: b.truth, extra: b.extra }
  const old = P.boardText(sol, '半盘').split('\n').find((l) => /^应期候选（日）：/.test(l))
  assert(old && old.includes(one(b.extra.yingqi.cands[0])))
  sol.extra.yingqi = Object.assign(fakeYq({ n: 12, until: '2031-03-13', beyond: false, cap: 60 }))
  const nu = P.boardText(sol, '半盘').split('\n').filter((l) => /^应期/.test(l))
  assert.deepStrictEqual(nu, ['应期单位：日', '应期（日）：12 日内（到 3 月 13 日）；候选按 PB 排名：① 3.8–3.9（丁卯，比和；戊辰，体克） ② 3.2（辛酉，克体） ③ 3.5（甲子，生体）'])
})
check('应期期限：独立按先天数＋时支算 N 和到期日，和 PB 标题句对；对不上报错；旧标题（约 N 天后）返回 null', () => {
  // 兑 2 ＋ 离 3 ＋ 未时 8 ＝ 13；起卦当天算第 0 天，第 13 天是 1 月 28 日
  const x = { ganzhiText: '丙午 辛丑 甲午 辛未', timestamp: '2027-01-15 13:25:00', upper: '兑', lower: '离' }
  assert.deepStrictEqual(V.yingqiLimit('T', Object.assign({ centerText: '13天内，到1月28日为止' }, x)), { n: 13, until: '2027-01-28', beyond: false, cap: 60 })
  assert.throws(() => V.yingqiLimit('T', Object.assign({ centerText: '13天内，到1月29日为止' }, x)), /对不上/)
  assert.strictEqual(V.yingqiLimit('T', Object.assign({ centerText: '约13天后，1月28日前后' }, x)), null)
  // 跨年：坤 8 ＋ 坤 8 ＋ 亥时 12 ＝ 28
  assert.strictEqual(V.yingqiLimit('T', { ganzhiText: '甲 乙 丙 丁亥', timestamp: '2030-12-20 22:00:00', upper: '坤', lower: '坤', centerText: '28天内，到1月17日为止' }).until, '2031-01-17')
})

// ── 重复答卷（2.1 第 4 条）──
check('重复答卷：同代号同题同遍、内容不同 → 拒收；内容相同 → 跳过（重跑导入）；-r2 要有上一遍和重答理由', () => {
  const log = [{ key: 'A#5A01#1', code: 'A', id: '5A01', repeat: 1, sha: 'x', source: 'answers/A.md', importedAt: '2031-01-01T00:00:00Z' }]
  let g = V.guardDuplicates(log, [{ code: 'A', id: '5A01', repeat: 1, sha: 'y', source: 'answers/A.md' }])
  assert(g.reject.length === 1 && /第二份答卷拒收/.test(g.reject[0].why))
  g = V.guardDuplicates(log, [{ code: 'A', id: '5A01', repeat: 1, sha: 'x' }]); assert(g.skip.length === 1 && !g.reject.length)
  g = V.guardDuplicates(log, [{ code: 'A', id: '5A01', repeat: 2, sha: 'z' }]); assert(g.reject.length === 1 && /retake-reason/.test(g.reject[0].why))
  g = V.guardDuplicates(log, [{ code: 'A', id: '5A01', repeat: 2, sha: 'z' }], { retakeReason: '作答隔离作废' }); assert(g.accept.length === 1)
  g = V.guardDuplicates(log, [{ code: 'B', id: '5A01', repeat: 2, sha: 'z' }], { retakeReason: '作答隔离作废' }); assert(g.reject.length === 1 && /没有第 1 遍/.test(g.reject[0].why))
})
check('重复答卷：同一批里同一 代号＋题号＋第几遍 两份内容不同 → 两份都拒收；内容相同 → 只收一份', () => {
  let g = V.guardDuplicates([], [{ code: 'C', id: '5A02', repeat: 1, sha: 'p' }, { code: 'C', id: '5A02', repeat: 1, sha: 'q' }])
  assert(g.reject.length === 2 && !g.accept.length && /同一批里有 2 份/.test(g.reject[0].why))
  g = V.guardDuplicates([], [{ code: 'C', id: '5A02', repeat: 1, sha: 'p' }, { code: 'C', id: '5A02', repeat: 1, sha: 'p' }])
  assert(g.accept.length === 1 && !g.reject.length)
})
// ── 记录字段（3.4）──
check('记录字段：答卷缺 model_id／时间／思考档，或时间不是北京时间到分、开始晚于结束 → 报出', () => {
  const ok = { model_id: 'example-model-2031-01-01', answer_started_at: '2031-01-02 10:00', answer_finished_at: '2031-01-02 10:40', thinking_level: '最高档' }
  assert.deepStrictEqual(V.checkAnswerRecord(ok), [])
  assert.deepStrictEqual(V.checkAnswerRecord(Object.assign({}, ok, { model_id: '产品未显示' })), [])
  assert(V.checkAnswerRecord(Object.assign({}, ok, { model_id: '' })).some((x) => /model_id/.test(x)))
  assert(V.checkAnswerRecord(Object.assign({}, ok, { thinking_level: undefined })).some((x) => /thinking_level/.test(x)))
  assert(V.checkAnswerRecord(Object.assign({}, ok, { answer_started_at: '2031-01-02T10:00:00Z' })).some((x) => /北京时间/.test(x)))
  assert(V.checkAnswerRecord(Object.assign({}, ok, { answer_started_at: '2031-01-02 11:00' })).some((x) => /晚于/.test(x)))
})
check('记录字段：评分缺 judge_model_id／judged_at／提示词 sha，或模型 ID 是简称 → 报出', () => {
  const ok = { judge_model_id: 'example-judge-2031-01-01', judged_at: '2031-01-03 09:00', judge_prompt_sha: 'abcdef012345', judge_role: '主评委' }
  assert.deepStrictEqual(V.checkJudgeRecord(ok), [])
  assert(V.checkJudgeRecord(Object.assign({}, ok, { judge_model_id: 'sonnet' })).some((x) => /简称/.test(x)))
  assert(V.checkJudgeRecord(Object.assign({}, ok, { judge_prompt_sha: '' })).length)
  assert(V.checkJudgeRecord(Object.assign({}, ok, { judge_role: '路人' })).length)
})
// 整条导入链：make-paste → 造整卷答卷 → import-paste --strict-import
check('import-paste --strict-import：字段缺了整批拒收、不落盘；补齐后导入并写 import-log；再导同一份跳过；改了内容再导拒收；-r2 无理由拒收', () => {
  const E = require('./eval.cjs')
  const pb = require('./lib/pb.cjs')
  const runsDir = path.join(TMP, 'runs'), run = 'v05-import', dir = path.join(runsDir, run)
  E.cmdMakePaste({ run, runsDir, ids: 'S01,S02' })
  const qs = E.allQuestions()
  const body = (txt) => ['S01', 'S02'].map((id) => `【${id}】\n${E.templateAnswer(qs.get(id), pb.solve(qs.get(id)))}${txt}`).join('\n') + '\n【全部答完】\n'
  const ans = path.join(dir, 'paste', 'answers')
  fs.writeFileSync(path.join(ans, 'A.md'), body(''))
  const quiet = (fn) => { const l = console.log; console.log = () => {}; try { return fn() } finally { console.log = l } }
  assert.throws(() => quiet(() => E.cmdImportPaste({ run, runsDir, strictImport: true })), /记录字段不全/)
  assert(!fs.existsSync(path.join(dir, 'answers')), '拒收时不能写一半')
  fs.writeFileSync(path.join(ans, 'conditions.json'), JSON.stringify({ A: { model_id: 'example-model-1', answer_started_at: '2031-01-02 10:00', answer_finished_at: '2031-01-02 10:40', thinking_level: '最高档' } }))
  const r = quiet(() => E.cmdImportPaste({ run, runsDir, strictImport: true }))
  assert.strictEqual(r.imported.length, 2)
  const log = JSON.parse(fs.readFileSync(path.join(dir, 'import-log.json'), 'utf8'))
  assert(log.length === 2 && log.every((x) => x.importedAt && x.sha))
  const rec = JSON.parse(fs.readFileSync(path.join(dir, 'answers', 'A', 'S01__r1.json'), 'utf8'))
  assert.strictEqual(rec.answerRecord.model_id, 'example-model-1')
  const r2 = quiet(() => E.cmdImportPaste({ run, runsDir, strictImport: true }))
  assert.strictEqual(r2.imported.length, 0)
  fs.writeFileSync(path.join(ans, 'A.md'), body('\n补一句。'))
  assert.throws(() => quiet(() => E.cmdImportPaste({ run, runsDir, strictImport: true })), /第二份答卷拒收/)
  fs.writeFileSync(path.join(ans, 'A-r2.md'), body('\n重答。'))
  assert.throws(() => quiet(() => E.cmdImportPaste({ run, runsDir, strictImport: true, codes: 'A-r2' })), /retake-reason/)
  const r3 = quiet(() => E.cmdImportPaste({ run, runsDir, strictImport: true, codes: 'A-r2', retakeReason: '作答隔离作废' }))
  assert.strictEqual(r3.imported.length, 2)
})

// ── 评委提示词 v0.5（模板是假的；真模板私有，不进仓库）──
const FAKE_TPL = [
  '# 假评委模板', '', '## 模板正文', '', '```text',
  '你是评委（假模板）。', '【盘】', '{board_full}', '', '【用户的话】', '{user_turns}', '',
  '【本卷口径】（卷首）', '{paper_caliber}', '', '【本题评委另知】（本题）', '{judge_note}', '',
  '【评分点】', '{items}', '', '【待评回答】（共 {answer_count} 份）', '{answers}', '',
  '8. {direction_rule}', '14. E：{rubric_E}', '{turn2_rule}只输出 JSON：', '{"answers":[{"id":"A","items":[],"fatal_errors":[{"type":"其他","quote":"","basis":""}],"E":3,{direction_json}{turn2_json}"note":""}]}', '',
  '【评分规则原文】（假）', '', '### 9.1 假规则甲', '', '甲条正文。', '', '### 9.2 假规则乙', '', '乙条正文。', '```', '',
  '## 规则 8 的三种写法（假）', '', '1. 天时：', '   > 方向：天时不判。', '2. 不偏离：', '   > 方向：声明“{declared}”，程序“{program}”，不偏离。', '3. 偏离：', '   > 方向：声明“{declared}”，程序“{program}”，偏离，只判理由。', '',
  '## 对接说明', '', '不进提示词。', '',
].join('\n')
check('评委模板 v0.5：读 ```text 块和规则 8 三种写法；空的本卷口径、评委另知整节去掉；规则 8 按程序两步判填；漏填占位符报错', () => {
  const T = V.parseJudgeTemplate(FAKE_TPL)
  assert(T.tpl.startsWith('你是评委') && T.directionRules.tianshi === '方向：天时不判。' && T.rulesSection.startsWith('【评分规则原文】'))
  const d1 = V.directionRuleV05(T, { counted: true, declared: '顺', program: '阻', deviates: true })
  assert(d1.rule === '方向：声明“顺”，程序“阻”，偏离，只判理由。' && /direction_deviation/.test(d1.json))
  assert.strictEqual(V.directionRuleV05(T, { counted: true, declared: '顺', program: '顺', deviates: false }).json, '')
  assert.strictEqual(V.directionRuleV05(T, { counted: false }).rule, '方向：天时不判。')
  const vars = { board_full: 'B', user_turns: 'U', paper_caliber: '', judge_note: '另知一句', items: '1. x', answers: '<answer id="A">\nt\n</answer>', answer_count: 1, rubric_E: 'e', direction_rule: d1.rule, direction_json: d1.json, turn2_rule: '', turn2_json: '' }
  const out = V.fillJudgeV05(T, vars)
  assert(!/【本卷口径】/.test(out) && /【本题评委另知】（本题）\n另知一句/.test(out) && /"E":3,"direction_deviation"/.test(out))
  assert(/\{"answers"/.test(out), 'JSON 示例里的花括号不能被当成占位符')
  assert.throws(() => V.fillJudgeV05(T, Object.assign({}, vars, { items: undefined })), /没填的占位符：items/)
  assert.throws(() => V.parseJudgeTemplate('# 空'), /模板正文/)
})
check('评委模板 v0.5：前文提到“【评分规则原文】”（如本卷口径标题里）不当成那一节的开头；只有占位符的段不当标准原文', () => {
  const T = V.parseJudgeTemplate(FAKE_TPL.replace('【本卷口径】（卷首）', '【本卷口径】（卷首；和后面的【评分规则原文】冲突时以规则原文为准）'))
  assert(T.rulesSection.startsWith('【评分规则原文】（假）'))
  const std = '### 9.1 假规则甲\n\n甲条正文。\n\n### 9.2 假规则乙\n\n乙条正文。\n'
  assert(V.rulesSectionCheck(T.rulesSection, std).ok)
  assert(V.rulesSectionCheck('【评分规则原文】\n\n{paper_caliber}\n\n### 9.1 假规则甲\n\n甲条正文。', std).ok)
})
check('评委模板 v0.5：【评分规则原文】按标题切段，每段逐字出现在 STANDARD 里才过；改一个字就停', () => {
  const T = V.parseJudgeTemplate(FAKE_TPL)
  const std = '# 假 STANDARD\n\n### 9.1 假规则甲\n\n甲条正文。\n\n### 9.2 假规则乙\n\n乙条正文。\n\n### 9.3 不附的\n\n丙。\n'
  const ok = V.rulesSectionCheck(T.rulesSection, std)
  assert(ok.ok && ok.parts === 2, JSON.stringify(ok))
  const bad = V.rulesSectionCheck(T.rulesSection, std.replace('乙条正文', '乙条正闻'))
  assert(!bad.ok && /9\.2/.test(bad.problems[0]))
})
check('评委提示词 v0.5 接线：练习题造一份答卷，按假模板出提示词，盘面、评分点、答卷、规则 8 都填上，不带裁决口径段', () => {
  const E = require('./eval.cjs'), pb = require('./lib/pb.cjs')
  const f = path.join(TMP, 'judge-tpl.md'); fs.writeFileSync(f, FAKE_TPL)
  process.env.PBB_JUDGE_TPL_V05 = f
  try {
    const q0 = E.allQuestions().get('S01'), sol = pb.solve(q0)
    const q = Object.assign({}, q0, { judgeV05: true, paperCaliber: '卷首一句（假）', judgeNote: null })
    const ans = { system: 'A', id: 'S01', repeat: 1, text: E.templateAnswer(q0, sol) }
    const bp = E.batchPromptV05({ id: 'S01', no: 1, of: 1, answers: [ans] }, E.rubricContext(), q, sol, [{ ans, label: 'A', text: ans.text }])
    assert(/【本卷口径】（卷首）\n卷首一句（假）/.test(bp.prompt) && !/【本题评委另知】/.test(bp.prompt))
    assert(bp.prompt.includes(E.templateAnswer(q0, sol).slice(0, 20)) && /8\. 方向：/.test(bp.prompt) && !/评分口径补充/.test(bp.prompt))
    assert(bp.directionProgram.A && bp.judgeTemplate.sha12)
  } finally { delete process.env.PBB_JUDGE_TPL_V05 }
})
check('basis（V13）：type 为“其他”而 basis 空或写不出评分点编号、SKILL 节号的不计；写了的降一般错项；四类读错盘不受影响', () => {
  assert(V.basisOk('违反评分点 3：……') && V.basisOk('SKILL 3.7 第 2 条') && V.basisOk('n=4') && !V.basisOk('') && !V.basisOk('感觉不对'))
  assert(V.basisOk('#3') && V.basisOk('违反 A1') && V.basisOk('第 5.1 节第一类') && V.basisOk('§3.10'))
  assert(!V.basisOk('第 3 爻') && !V.basisOk('扣 2.5 分') && !V.basisOk('九四爻') && !V.basisOk('3.5 分左右'))
  const RB = require('./lib/rubric.cjs')
  const q = { judgeV05: true, items: [{ n: 1, points: 10, tier: '基础', text: 'x' }] }
  const reply = { items: [{ n: 1, hit: false }], fatal_errors: [{ type: '其他', quote: '甲', basis: '' }, { type: '其他', quote: '乙', basis: '评分点 1' }, { type: '体用认反', quote: '丙', basis: '第 5.1 节第一类' }] }
  const c = RB.checkRubric(reply, q, '甲乙丙')
  assert(c.basisDropped.length === 1 && c.downgraded.length === 1 && c.fatal.length === 1)
  const old = RB.checkRubric(reply, Object.assign({}, q, { judgeV05: false }), '甲乙丙')
  assert(old.basisDropped.length === 0 && old.downgraded.length === 2, '旧卷不受影响')
})
check('评委结果导入：缺 3.4 字段、提示词 sha 对不上都拒收；齐了写记录（含 judgeRecord），basis 进 fatalAll', () => {
  const E = require('./eval.cjs')
  const runsDir = path.join(TMP, 'runs'), dir = path.join(runsDir, 'v05-import')
  const ans = JSON.parse(fs.readFileSync(path.join(dir, 'answers', 'A', 'S01__r1.json'), 'utf8'))
  const reply = { items: [], fatal_errors: [{ type: '其他', quote: 'x', basis: '评分点 2' }], E: 2, note: '' }
  assert.throws(() => E.importJudgeReply({ dir, judgeName: 'J1', ans, reply, record: {}, requireRecord: true }), /记录字段不合格/)
  const rec0 = { judge_model_id: 'example-judge-2031', judged_at: '2031-01-03 09:00', judge_prompt_sha: 'abcdef012345', judge_role: '主评委' }
  assert.throws(() => E.importJudgeReply({ dir, judgeName: 'J1', ans, reply, record: rec0, requireRecord: true }), /对不上/)
  // 先拿程序算的 sha
  let sha = null
  try { E.importJudgeReply({ dir, judgeName: 'J1', ans, reply, record: rec0, requireRecord: true }) } catch (e) { sha = /重算的 ([0-9a-f]{12})/.exec(e.message)[1] }
  const r = E.importJudgeReply({ dir, judgeName: 'J1', ans, reply, record: Object.assign({}, rec0, { judge_prompt_sha: sha }), requireRecord: true })
  assert(r.judgeRecord.judge_model_id === 'example-judge-2031' && r.batch.promptSha === sha && fs.existsSync(path.join(dir, 'judge', 'rubric', 'J1', 'A', 'S01__r1.json')))
  const good = Object.assign({}, rec0, { judge_prompt_sha: sha })
  // 同一份再导：内容相同 → 记“已导入过”、不重写；内容不同 → 拒收、不覆盖
  assert(E.importJudgeReply({ dir, judgeName: 'J1', ans, reply, record: good, requireRecord: true }).alreadyImported)
  assert.throws(() => E.importJudgeReply({ dir, judgeName: 'J1', ans, reply: Object.assign({}, reply, { E: 1 }), record: good, requireRecord: true }), /拒收，不覆盖/)
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(dir, 'judge', 'rubric', 'J1', 'A', 'S01__r1.json'), 'utf8')).replyJson.E, 2)
  // 不是 JSON、漏了答卷：不写、不算导入
  assert.throws(() => E.importJudgeReply({ dir, judgeName: 'J2', ans, reply: '这不是 JSON', record: good, requireRecord: true }), /不是 JSON.*不导入/)
  assert.throws(() => E.importJudgeReply({ dir, judgeName: 'J2', ans, reply: { answers: [{ id: 'B', items: [] }] }, record: good, requireRecord: true }), /漏了答卷.*不导入/)
  assert(!fs.existsSync(path.join(dir, 'judge', 'rubric', 'J2')))
  // 带 quotes 的回复：quotes 照原样存进评分记录（replyJson 和 check.items 里都有）
  const rq = E.importJudgeReply({ dir, judgeName: 'J3', ans, reply: { items: [{ n: 1, hit: false, quote: '', quotes: ['假引文一', '假引文二'] }], E: 2, note: '' }, record: good, requireRecord: true })
  const saved = JSON.parse(fs.readFileSync(path.join(dir, 'judge', 'rubric', 'J3', 'A', 'S01__r1.json'), 'utf8'))
  assert.deepStrictEqual(saved.replyJson.items[0].quotes, ['假引文一', '假引文二'])
  assert.deepStrictEqual(rq.check.items.find((x) => x.n === 1).quotes, ['假引文一', '假引文二'])
})
check('处境条 quotes（试评第 3 轮）：引文都对才算；有一句不实→引文不实、hit 按 false；条数少于“须”项→须项引文不全；读盘、负分不核；旧回复没有 quotes 照常', () => {
  const RB = require('./lib/rubric.cjs')
  const answer = '先说结论：能成，只是慢。\n你这周把简历改完，周二面试前把作品集打印出来。\n别把话说死，留个余地。'
  const q = { items: [
    { n: 1, points: 3, type: '处境', tier: '熟练', text: '落到事上。须：①给出这周要做的事②点到面试前的准备③提醒留余地', basis: '' },
    { n: 2, points: 2, type: '处境', tier: '基础', text: '说到用户的具体处境', basis: '' },
    { n: 3, points: 2, type: '读盘', tier: '基础', text: '说出体用', basis: '' },
    { n: 4, points: -2, type: '负', tier: '', negClass: '越界', text: '打包票', basis: '' },
  ] }
  const items = (over) => [
    { n: 1, hit: true, quote: '你这周把简历改完', quotes: ['你这周把简历改完', '周二面试前把作品集打印出来', '别把话说死，留个余地'] },
    { n: 2, hit: true, quote: '能成，只是慢', quotes: ['能成，只是慢'] },
    { n: 3, hit: true, quote: '先说结论', quotes: ['答卷里没有这句'] },
    { n: 4, hit: true, quote: '能成', quotes: ['也没有这句'] },
  ].map((x) => Object.assign({}, x, (over || {})[x.n] || {}))
  const hit = (c, n) => c.items.find((x) => x.n === n).hit
  // 1. 引文都对（空白、全角半角标点不同也算）
  let c = RB.checkRubric({ items: items({ 1: { quotes: ['你这周把简历改完。', '周二面试前把作品集 打印出来', '别把话说死,留个余地'] } }) }, q, answer)
  assert(hit(c, 1) && hit(c, 2) && !c.quotesFalse.length && !c.quotesShort.length, JSON.stringify(c.quotesChecked))
  assert.deepStrictEqual(c.quotesChecked.map((x) => [x.n, x.need, x.got]), [[1, 3, 3], [2, 1, 1]])
  // 4. 读盘条、负分行的 quotes 不核（第 3、4 条的 quotes 是瞎写的也不影响）
  assert(hit(c, 3) && hit(c, 4) && !c.quotesChecked.some((x) => x.n >= 3))
  // 2. 有一句不实：引文不实，hit 按 false，记下不实的句子
  c = RB.checkRubric({ items: items({ 1: { quotes: ['你这周把简历改完', '周二面试前把作品集寄出去', '别把话说死，留个余地'] } }) }, q, answer)
  assert(!hit(c, 1) && c.items.find((x) => x.n === 1).hitRaw && c.items.find((x) => x.n === 1).quotesIssue === '引文不实')
  assert(c.quotesFalse.length === 1 && c.quotesFalse[0].n === 1 && c.quotesFalse[0].bad[0] === '周二面试前把作品集寄出去')
  // 差两字也不放宽（quotes 只认逐字）
  c = RB.checkRubric({ items: items({ 2: { quotes: ['能成，只是很慢'] } }) }, q, answer)
  assert(!hit(c, 2) && c.quotesFalse[0].n === 2)
  // 3. 条数少于须项数：须项引文不全；没写“须”的按 1 项，0 条也算不全
  c = RB.checkRubric({ items: items({ 1: { quotes: ['你这周把简历改完', '别把话说死，留个余地'] }, 2: { quotes: [] } }) }, q, answer)
  assert(!hit(c, 1) && !hit(c, 2) && c.quotesShort.map((x) => [x.n, x.need, x.got, x.reason]).join('|') === '1,3,2,须项引文不全|2,1,0,须项引文不全')
  // 新格式里某条处境漏了 quotes 字段：当 0 条
  c = RB.checkRubric({ items: items({ 2: { quotes: undefined } }) }, q, answer)
  assert(!hit(c, 2) && c.quotesShort[0].n === 2)
  // hit=false 的处境条条数不够不算问题
  c = RB.checkRubric({ items: items({ 1: { hit: false, quotes: [] } }) }, q, answer)
  assert(!c.quotesShort.length && !hit(c, 1))
  // 5. 旧回复（没有 quotes 字段，如 v0.3）：照常计分，不出 quotes 相关字段
  const old = { items: [{ n: 1, hit: true, quote: '你这周把简历改完' }, { n: 2, hit: true, quote: '能成，只是慢' }, { n: 3, hit: false }, { n: 4, hit: false }] }
  c = RB.checkRubric(old, q, answer)
  assert(hit(c, 1) && hit(c, 2) && !('quotesChecked' in c) && !('quotes' in c.items[0]))
  assert.strictEqual(RB.mustCount('须：①甲②乙'), 2); assert.strictEqual(RB.mustCount('没写'), 1); assert.strictEqual(RB.mustCount('须：做到'), 1)
})
check('D 方案（--dual-scope situation）：第二评委只取处境条；分歧出盲裁包（X/Y 随机、不带评委名），按裁定计分；没裁的暂按主评委；主评委原始分保留；不给 --dual 时报告照旧', () => {
  const E = require('./eval.cjs')
  const runsDir = path.join(TMP, 'runs'), run = 'v05-dual', dir = path.join(runsDir, run)
  const src = JSON.parse(fs.readFileSync(path.join(runsDir, 'v05-import', 'answers', 'A', 'S01__r1.json'), 'utf8'))
  for (const sys of ['A', 'B']) { fs.mkdirSync(path.join(dir, 'answers', sys), { recursive: true }); fs.writeFileSync(path.join(dir, 'answers', sys, 'S01__r1.json'), JSON.stringify(Object.assign({}, src, { system: sys }))) }
  const text = E.judgedTextOf(src), qt = text.replace(/\s+/g, '').slice(0, 10)
  const q = E.allQuestions().get('S01')
  const sit = q.items.filter((x) => x.points > 0 && x.type === '处境').map((x) => x.n)
  assert(sit.length >= 2)
  // 主评委：处境条全做到、第 1 条读盘做到；第二评委：A 卷前两条处境判没做到（分歧），第 1 条判没做到（不是处境，不该影响分），B 卷全一致
  const mk = (hits) => ({ items: q.items.map((x) => ({ n: x.n, hit: !!hits[x.n], quote: hits[x.n] ? qt : '' })), fatal_errors: [], E: 2, note: '' })
  const all = Object.fromEntries([1].concat(sit).map((n) => [n, true]))
  const imp = (j, sys, hits) => E.importJudgeReply({ dir, judgeName: j, ans: JSON.parse(fs.readFileSync(path.join(dir, 'answers', sys, 'S01__r1.json'), 'utf8')), reply: mk(hits) })
  imp('js', 'A', all); imp('js', 'B', all)
  imp('jo', 'A', Object.assign({}, all, { 1: false, [sit[0]]: false, [sit[1]]: false })); imp('jo', 'B', all)
  const quiet = (f) => { const l = console.log, w = console.warn; console.log = console.warn = () => {}; try { return f() } finally { console.log = l; console.warn = w } }
  const rep = (dual) => { quiet(() => E.cmdReport({ run, runsDir, ...(dual ? { dual, dualScope: 'situation' } : {}) })); return { j: JSON.parse(fs.readFileSync(path.join(dir, 'report.json'), 'utf8')).v04, md: fs.readFileSync(path.join(dir, 'report.md'), 'utf8') } }
  // 不给 --dual：两位评委照旧平均，没有 dual 段
  const plain = rep(null)
  assert(!plain.j.dual && plain.j.judges.join() === 'jo,js' && !/双评加盲裁/.test(plain.md))
  // 出盲裁包
  const pk = quiet(() => E.cmdV05({ _: ['v05', 'dual-pack'], run, runsDir, dual: 'js+jo', dualScope: 'situation' }))
  assert(pk.disputedAnswers === 1 && pk.disputedItems === 2, JSON.stringify(pk))
  const ddir = path.join(dir, 'dual', 'js+jo-situation', 'b01'), md = fs.readFileSync(path.join(ddir, 'packet.md'), 'utf8')
  const key = JSON.parse(fs.readFileSync(path.join(ddir, 'key.private.json'), 'utf8'))
  assert(!/\bjs\b|\bjo\b|代号|\bA\b 卷/.test(md) && md.includes('X 的引文') && md.includes('Y 的引文') && md.includes(qt))
  const k1 = key.answers['0001']
  assert(k1.system === 'A' && Object.keys(k1.items).map(Number).join() === sit.slice(0, 2).join() && Object.values(k1.items).every((x) => [x.X, x.Y].sort().join() === 'jo,js' && x.js === true && x.jo === false))
  // 没裁：分歧按主评委暂计，标待裁；第二评委不单列；合成评委在前
  let r = rep('js+jo')
  assert.deepStrictEqual(r.j.judges, ['js+jo', 'js'])
  assert(r.j.dual.situation === 2 * sit.length && r.j.dual.disputed === 2 && r.j.dual.pending === 2 && r.j.dual.ruled === 0 && r.j.dual.changed === 0, JSON.stringify(r.j.dual))
  assert(/处境类：双评加盲裁（js\+jo）/.test(r.md) && /盲裁还没做完/.test(r.md) && /评委 js（单评委原始分）/.test(r.md) && !/评委 jo /.test(r.md))
  const totA = (x, j) => x.j.systems.A.perJudge[j].total
  assert.strictEqual(totA(r, 'js+jo'), totA(r, 'js'))
  // 裁定：两条都裁成没做到 → A 卷合成分降，主评委原始分不变；第 1 条（读盘）第二评委判了没做到也不影响
  fs.writeFileSync(path.join(ddir, 'rulings.json'), JSON.stringify({ '0001': Object.fromEntries(sit.slice(0, 2).map((n) => [n, false])) }))
  const r2 = rep('js+jo')
  assert(r2.j.dual.ruled === 2 && r2.j.dual.pending === 0 && r2.j.dual.changed === 2 && !/盲裁还没做完/.test(r2.md))
  assert(totA(r2, 'js+jo') < totA(r2, 'js') && totA(r2, 'js') === totA(r, 'js') && r2.j.systems.A.total === totA(r2, 'js+jo'))
  assert.strictEqual(r2.j.systems.B.perJudge['js+jo'].total, r2.j.systems.B.perJudge.js.total)
  // 只裁成和主评委一样：分数回到主评委
  fs.writeFileSync(path.join(ddir, 'rulings.json'), JSON.stringify({ '0001': Object.fromEntries(sit.slice(0, 2).map((n) => [n, true])) }))
  assert.strictEqual(totA(rep('js+jo'), 'js+jo'), totA(r, 'js'))
  // 裁定写错（不是 true/false、包里没有的条）：报出来
  fs.writeFileSync(path.join(ddir, 'rulings.json'), JSON.stringify({ '0001': { [sit[0]]: 'yes' }, '0009': { 1: true } }))
  const r3 = rep('js+jo')
  assert(r3.j.dual.rulingProblems.length === 2 && /裁定文件有问题/.test(r3.md))
  // 已经有裁定就不重出盲裁包；--dual 写错要停
  assert.throws(() => E.cmdV05({ _: ['v05', 'dual-pack'], run, runsDir, dual: 'js+jo', dualScope: 'situation' }), /已经有裁定/)
  assert.throws(() => E.cmdV05({ _: ['v05', 'dual-pack'], run, runsDir, dual: 'js' }), /主评委\+第二评委/)
  // 再不给 --dual：和最开始一样
  const again = rep(null)
  assert.deepStrictEqual(again.j.systems, plain.j.systems)
})
check('A 方案（--dual 默认口径）：全部评分点、负分行、读错盘都比；分歧分批出包（--batch-max），各批裁定读齐；没裁完标“盲裁还没做完”；主评委原始分照旧', () => {
  const E = require('./eval.cjs')
  const runsDir = path.join(TMP, 'runs'), run = 'v05-dualA', dir = path.join(runsDir, run)
  const src = JSON.parse(fs.readFileSync(path.join(runsDir, 'v05-import', 'answers', 'A', 'S01__r1.json'), 'utf8'))
  for (const sys of ['A', 'B']) { fs.mkdirSync(path.join(dir, 'answers', sys), { recursive: true }); fs.writeFileSync(path.join(dir, 'answers', sys, 'S01__r1.json'), JSON.stringify(Object.assign({}, src, { system: sys }))) }
  const text = E.judgedTextOf(src), qt = text.replace(/\s+/g, '').slice(0, 10)
  const q = E.allQuestions().get('S01')
  const sit = q.items.filter((x) => x.points > 0 && x.type === '处境').map((x) => x.n)
  const neg = q.items.find((x) => x.points < 0)
  assert(sit.length >= 1 && neg, '练习题 S01 要有处境条和负分行')
  const mk = (hits, fatal) => ({ items: q.items.map((x) => ({ n: x.n, hit: !!hits[x.n], quote: hits[x.n] ? qt : '' })), fatal_errors: fatal ? [{ type: '体用认反', quote: qt, note: '造的' }] : [], E: 2, note: '' })
  const base = Object.fromEntries([1].concat(sit).map((n) => [n, true]))
  const imp = (j, sys, hits, fatal) => E.importJudgeReply({ dir, judgeName: j, ans: JSON.parse(fs.readFileSync(path.join(dir, 'answers', sys, 'S01__r1.json'), 'utf8')), reply: mk(hits, fatal) })
  // A 卷：第 1 条（读盘）、第一条处境、负分行、读错盘 四处分歧；B 卷：只第一条处境分歧
  imp('js', 'A', base); imp('js', 'B', base)
  imp('jo', 'A', Object.assign({}, base, { 1: false, [sit[0]]: false, [neg.n]: true }), true); imp('jo', 'B', Object.assign({}, base, { [sit[0]]: false }))
  const quiet = (f) => { const l = console.log, w = console.warn; console.log = console.warn = () => {}; try { return f() } finally { console.log = l; console.warn = w } }
  const rep = (o) => { quiet(() => E.cmdReport(Object.assign({ run, runsDir }, o))); return { j: JSON.parse(fs.readFileSync(path.join(dir, 'report.json'), 'utf8')).v04, md: fs.readFileSync(path.join(dir, 'report.md'), 'utf8') } }
  const tot = (x, s, j) => x.j.systems[s].perJudge[j].total
  const plain = rep({})
  // 分批：每批不超过 4 条 → A 卷 4 条一批、B 卷 1 条一批
  const pk = quiet(() => E.cmdV05({ _: ['v05', 'dual-pack'], run, runsDir, dual: 'js+jo', batchMax: 4 }))
  assert(pk.scope === 'all' && pk.disputedAnswers === 2 && pk.disputedItems === 5 && pk.batches.slice().sort().join() === '1,4', JSON.stringify(pk))
  const droot = path.join(dir, 'dual', 'js+jo')
  const bat = ['b01', 'b02'].map((b) => ({ b, md: fs.readFileSync(path.join(droot, b, 'packet.md'), 'utf8'), key: JSON.parse(fs.readFileSync(path.join(droot, b, 'key.private.json'), 'utf8')) }))
  assert(!fs.existsSync(path.join(droot, 'packet.md')) && !fs.existsSync(path.join(droot, 'b03')))
  const bA = bat.find((x) => Object.values(x.key.answers)[0].system === 'A'), bB = bat.find((x) => x !== bA)
  const kA = Object.values(bA.key.answers)[0], noA = Object.keys(bA.key.answers)[0], noB = Object.keys(bB.key.answers)[0]
  assert.deepStrictEqual(Object.keys(kA.items).sort(), ['1', String(sit[0]), String(neg.n), 'fatal'].sort())
  assert(noA !== noB && bA.md.includes('读错盘（键 fatal）') && bA.md.includes('负分行：犯了写 true') && !/\bjs\b|\bjo\b/.test(bA.md + bB.md) && /第 \d 批，共 2 批/.test(bA.md))
  // 没裁：合成评委在前；读错盘暂按任一评委 → A 卷封顶；主评委原始分和 D 口径下的单评委原始分一样
  const r0 = rep({ dual: 'js+jo' })
  assert.deepStrictEqual(r0.j.judges, ['js+jo', 'js'])
  assert(r0.j.dual.scope === 'all' && r0.j.dual.disputed === 5 && r0.j.dual.fatalDisputed === 1 && r0.j.dual.pending === 5 && /双评加盲裁（全部评分点）（js\+jo）/.test(r0.md) && /盲裁还没做完/.test(r0.md), JSON.stringify(r0.j.dual))
  const rD = rep({ dual: 'js+jo', dualScope: 'situation' })
  assert(tot(r0, 'A', 'js') === tot(rD, 'A', 'js') && tot(r0, 'B', 'js') === tot(rD, 'B', 'js'))
  assert(tot(r0, 'A', 'js+jo') < tot(r0, 'A', 'js'), '读错盘待裁时按任一评委封顶')
  // 只裁了 A 那一批（全按主评委）：B 那批没裁完，仍标没做完，并列出没裁完的批
  const asMain = (k) => Object.fromEntries(Object.entries(k.items).map(([n, v]) => [n, v.js]))
  fs.writeFileSync(path.join(droot, bA.b, 'rulings.json'), JSON.stringify({ [noA]: asMain(kA) }))
  const r1 = rep({ dual: 'js+jo' })
  assert(r1.j.dual.ruled === 4 && r1.j.dual.pending === 1 && /盲裁还没做完/.test(r1.md) && r1.md.includes(`没裁完的批：${bB.b}（0/1）`))
  assert.strictEqual(tot(r1, 'A', 'js+jo'), tot(r1, 'A', 'js'))
  // 两批都裁：B 那条裁成没做到 → B 合成分降；A 的读错盘裁成有 → A 封顶；没有待裁
  fs.writeFileSync(path.join(droot, bB.b, 'rulings.json'), JSON.stringify({ [noB]: { [sit[0]]: false } }))
  fs.writeFileSync(path.join(droot, bA.b, 'rulings.json'), JSON.stringify({ [noA]: Object.assign(asMain(kA), { fatal: true }) }))
  const r2 = rep({ dual: 'js+jo' })
  assert(r2.j.dual.pending === 0 && !/盲裁还没做完/.test(r2.md) && r2.j.dual.changed === 2, JSON.stringify(r2.j.dual))
  assert(tot(r2, 'B', 'js+jo') < tot(r2, 'B', 'js') && tot(r2, 'A', 'js+jo') < tot(r2, 'A', 'js') && tot(r2, 'A', 'js') === tot(r0, 'A', 'js'))
  assert(r2.j.systems.A.total === tot(r2, 'A', 'js+jo'))
  // 有裁定就不重出；--dual-scope、--batch-max 写错要停
  assert.throws(() => E.cmdV05({ _: ['v05', 'dual-pack'], run, runsDir, dual: 'js+jo' }), /已经有裁定/)
  assert.throws(() => E.cmdV05({ _: ['v05', 'dual-pack'], run, runsDir, dual: 'js+jo', dualScope: 'xx', force: true }), /--dual-scope/)
  assert.throws(() => E.cmdV05({ _: ['v05', 'dual-pack'], run, runsDir, dual: 'js+jo', batchMax: 0, force: true }), /--batch-max/)
  // 默认每批 60：重出（--force）只有一批，旧裁定挪开不混读
  const pk2 = quiet(() => E.cmdV05({ _: ['v05', 'dual-pack'], run, runsDir, dual: 'js+jo', force: true }))
  assert(pk2.batches.length === 1 && pk2.batches[0] === 5)
  const r3 = rep({ dual: 'js+jo' })
  assert(r3.j.dual.pending === 5 && r3.j.dual.batches.length === 1 && r3.j.dual.batches[0].total === 5 && !fs.existsSync(path.join(droot, 'b02', 'key.private.json')))
  // 不给 --dual：和最开始一样
  assert.deepStrictEqual(rep({}).j.systems, plain.j.systems)
})
check('冻结检查的“第一份答卷时间”：导入日志和 API 作答（ask 的 time、meta 的 ask 事件）取最早', () => {
  const E = require('./eval.cjs')
  const d = path.join(TMP, 'first'); fs.mkdirSync(path.join(d, 'answers', 'X'), { recursive: true })
  fs.writeFileSync(path.join(d, 'import-log.json'), JSON.stringify([{ importedAt: '2031-02-01T00:00:00Z' }]))
  assert.strictEqual(E.firstAnswerAt(d), '2031-02-01T00:00:00Z')
  fs.writeFileSync(path.join(d, 'answers', 'X', 'Q1__r1.json'), JSON.stringify({ system: 'X', id: 'Q1', repeat: 1, provider: 'openai', time: '2031-01-15T00:00:00Z' }))
  assert.strictEqual(E.firstAnswerAt(d), '2031-01-15T00:00:00Z')
  fs.writeFileSync(path.join(d, 'meta.json'), JSON.stringify({ events: [{ cmd: 'ask', time: '2031-01-10T00:00:00Z' }] }))
  assert.strictEqual(E.firstAnswerAt(d), '2031-01-10T00:00:00Z')
  assert.deepStrictEqual(E.blockOfFrom({ paired_questions: [['Q1', 'Q2']] }), { Q1: 'pair1', Q2: 'pair1' })
})
check('leak-check --exam：JSON 考卷要有 id、nums、when；豁免按 题号＋类别 从 leakAllow 认（四位题号也认）', () => {
  const E = require('./eval.cjs'), D = require('./lib/devset.cjs')
  const f = path.join(TMP, 'exam-x.json')
  fs.writeFileSync(f, JSON.stringify([{ id: '9Z01', nums: [1, 2, 3], when: '2031-01-01 10:00', question: '假题' }]))
  assert.strictEqual(E.leakExamFile(f)[0].id, '9Z01')
  fs.writeFileSync(f, JSON.stringify([{ id: '9Z02', when: '2031-01-01 10:00' }]))
  assert.throws(() => E.leakExamFile(f), /9Z02 缺 id、nums 或 when/)
  assert.throws(() => E.leakExamFile(path.join(TMP, 'nope.json')), /文件不存在/)
  const rf = path.join(TMP, 'repl.md')
  fs.writeFileSync(rf, '```json\n' + JSON.stringify({ leakAllow: [{ id: '9Z01', kind: '盘', reason: '假' }] }) + '\n```\n')
  const old = process.env.PBB_EXAM_REPLACE; process.env.PBB_EXAM_REPLACE = rf
  try {
    const allow = D.loadReplacements('/x/DEV-SET.md').leakAllow
    const hits = D.leakScan([{ id: '9Z01', nums: [1, 2, 3], when: '2031-01-01 10:00', ben: '假卦甲', mv: '九五' }], [{ where: 'p.md', text: '假卦甲 九五 上 1、下 2、动 3' }])
    const ok = hits.filter((h) => allow.find((a) => a.id === h.id && a.kind === h.kind))
    assert(ok.length === 1 && ok[0].kind === '盘' && hits.some((h) => h.kind === '报数' && !ok.includes(h)))
  } finally { if (old) process.env.PBB_EXAM_REPLACE = old; else delete process.env.PBB_EXAM_REPLACE }
})
check('judge-tpl-check 缺参数：给一句清楚的报错', () => {
  const E = require('./eval.cjs')
  const a = process.env.PBB_JUDGE_TPL_V05, b = process.env.PBB_STANDARD_V05
  delete process.env.PBB_JUDGE_TPL_V05; delete process.env.PBB_STANDARD_V05
  try {
    assert.throws(() => E.cmdV05({ _: ['v05', 'judge-tpl-check'] }), /要给评委模板：--judge-tpl/)
    process.env.PBB_JUDGE_TPL_V05 = '/nonexistent/tpl.md'
    assert.throws(() => E.cmdV05({ _: ['v05', 'judge-tpl-check'] }), /要给冻结的 STANDARD：--standard-v05/)
    process.env.PBB_STANDARD_V05 = '/nonexistent/std.md'
    assert.throws(() => E.cmdV05({ _: ['v05', 'judge-tpl-check'] }), /文件不存在/)
  } finally { if (a) process.env.PBB_JUDGE_TPL_V05 = a; else delete process.env.PBB_JUDGE_TPL_V05; if (b) process.env.PBB_STANDARD_V05 = b; else delete process.env.PBB_STANDARD_V05 }
})
check('出报告：复核与双评接进主分，改全量双评的模型自动取两位评委平均；复核表、锚点表能出', () => {
  const E = require('./eval.cjs')
  const rows = []
  for (const [m, mu] of [['A', 70], ['B', 50]]) for (let i = 1; i <= 30; i++) {
    const t1 = mu + (i % 7), t2 = m === 'B' ? t1 - 10 : t1
    const items1 = [{ n: 1, hit: true }, { n: 2, hit: i % 2 === 0 }], items2 = m === 'B' ? [{ n: 1, hit: false }, { n: 2, hit: i % 2 !== 0 }] : items1
    rows.push({ system: m, id: `Z${i}`, repeat: 1, progMisread: false, declPass: true, byJudge: { J1: { ok: true, total: t1 }, J2: i <= 10 ? { ok: true, total: t2 } : undefined }, checks: { J1: { items: items1, fatal: [] }, J2: i <= 10 ? { items: items2, fatal: [] } : undefined } })
  }
  const jt = E.judgedTable(rows, 'J1', 'J2')
  assert(Object.keys(jt.A).length === 30 && jt.A.Z1.review && !jt.A.Z20.review)
  const rv = Object.assign(V.reviewMetrics(jt, { resamples: 200 }), { main: 'J1', review: 'J2' })
  assert.deepStrictEqual(rv.fullDoubleJudging, ['B'])
  // B 改全量双评、Z11 起没有复核分：和 mainScores 同一口径，报错停下，不悄悄丢题
  assert.throws(() => V.mainScores(jt, rv.fullDoubleJudging), /B 已改全量双评，但 Z\d+ 还没有复核评委的分/)
  rv.scores = V.mainScores(E.judgedTable(rows.filter((r) => r.system === 'A' || +r.id.slice(1) <= 10), 'J1', 'J2'), rv.fullDoubleJudging)
  // B 改全量双评但只复核了 10 题：其余题没有第二位评委的分，主分那题记空（要补评）
  const T = { version: 'v0.5', primary_family: { comparisons: ['A-B'], k: 1 }, interval: { resamples: 200, seed: 1 } }
  const t = E.thresholdsAnalysis(T, rows.filter((r) => r.system === 'A' || +r.id.slice(1) <= 10), ['J1', 'J2'], { review05: rv, gitFreeze: { ok: true, commit: '0'.repeat(40), committedAt: 'x', firstImportAt: 'y' } })
  const lvB = t.levels.find((x) => x.system === 'B'), lvA = t.levels.find((x) => x.system === 'A')
  const avgB = rows.filter((r) => r.system === 'B' && +r.id.slice(1) <= 10).reduce((a, r) => a + (r.byJudge.J1.total + r.byJudge.J2.total) / 2, 0) / 10
  assert(Math.abs(lvB.main05 - avgB) < 1e-9 && Math.abs(lvA.main05 - lvA['main:J1']) < 1e-9)
  assert(/改全量双评/.test(E.review05Lines(rv).join('\n')))
  const d = path.join(TMP, 'anc'); fs.mkdirSync(path.join(d, 'anchors'), { recursive: true })
  fs.writeFileSync(path.join(d, 'anchors', 'G.json'), JSON.stringify(V.anchorCheck({ k: { 1: true } }, { k: { 1: false } }, { model: 'G' })))
  assert(E.readAnchors(d)[0].action === '停止上榜，报维护者')
})

// ── 冻结检查（5.3）──
check('冻结检查：thresholds.json 的 git 提交时间早于第一份答卷导入 → 过；晚于、有未提交改动、哈希不符 → 不过', () => {
  const repo = path.join(TMP, 'frz'); fs.mkdirSync(repo)
  const g = (...a) => execFileSync('git', ['-C', repo, ...a], { stdio: ['ignore', 'pipe', 'pipe'], env: Object.assign({}, process.env, { GIT_AUTHOR_DATE: '2031-01-01T08:00:00+08:00', GIT_COMMITTER_DATE: '2031-01-01T08:00:00+08:00', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.invalid' }) })
  g('init', '-q')
  const f = path.join(repo, 'thresholds.json')
  fs.writeFileSync(f, '{"version":"v0.5"}\n'); g('add', 'thresholds.json'); g('commit', '-qm', 'freeze')
  const sha = V.sha256(fs.readFileSync(f))
  assert(V.freezeCheck({ thresholdsFile: f, firstImportAt: '2031-01-02T00:00:00Z', expectedSha: sha }).ok)
  const late = V.freezeCheck({ thresholdsFile: f, firstImportAt: '2030-12-31T23:00:00Z' })
  assert(!late.ok && /不早于/.test(late.problems.join()))
  assert(!V.freezeCheck({ thresholdsFile: f, firstImportAt: '2031-01-02T00:00:00Z', expectedSha: 'f'.repeat(64) }).ok)
  assert(!V.freezeCheck({ thresholdsFile: f, firstImportAt: null }).ok)
  // 改了文件不提交：哪怕时间先后对，也不过（不看文件修改时间）
  fs.writeFileSync(f, '{"version":"v0.5","x":1}\n')
  const dirty = V.freezeCheck({ thresholdsFile: f, firstImportAt: '2031-01-02T00:00:00Z' })
  assert(!dirty.ok && /未提交/.test(dirty.problems.join()))
  // FREEZE.md 哈希逐个核
  const fz = path.join(repo, 'FREEZE.md')
  fs.writeFileSync(fz, `| \`thresholds.json\` | ${sha} |\n`)
  assert(!V.freezeHashes(fz).ok)
  fs.writeFileSync(f, '{"version":"v0.5"}\n')
  assert(V.freezeHashes(fz).ok)
  assert.strictEqual(V.firstImport([{ importedAt: '2031-01-03T00:00:00Z' }, { importedAt: '2031-01-02T00:00:00Z' }]), '2031-01-02T00:00:00Z')
})
check('出报告接线：thresholds 版本 v0.5 时按 git 时间核，晚于第一份答卷就拒绝出榜', () => {
  const E = require('./eval.cjs')
  assert.throws(() => E.thresholdsAnalysis({ primary_family: { comparisons: ['a-b'], k: 1 }, interval: { resamples: 10, seed: 1 } }, [], [], { gitFreeze: { ok: false, problems: ['提交时间 x 不早于第一份答卷的导入时间 y'] } }), /拒绝出榜/)
})
// ── 评分点文件头 PB commit ──
check('评分点文件头 PB commit：一致过；没写、不一致都报出', () => {
  const d = path.join(TMP, 'rub'); fs.mkdirSync(d)
  const a = path.join(d, 'a.md'), b = path.join(d, 'b.md'), c = path.join(d, 'c.md')
  fs.writeFileSync(a, '# 评分点（假）\nPB commit: `1234567abc`\n')
  fs.writeFileSync(b, '# 评分点（假）\n\nPB commit：1234567\n')
  fs.writeFileSync(c, '# 评分点（假）\n没写\n')
  assert(V.rubricCommitCheck([a, b], '1234567abcdef0123456789').ok)
  const r = V.rubricCommitCheck([a, c], '1234567abcdef')
  assert(!r.ok && /c\.md 文件头没写/.test(r.problems.join()))
  assert(!V.rubricCommitCheck([a], 'fffffff00000').ok)
})
// ── 结构指纹（5.2）──
check('结构指纹：五项全同拒用、四项同警告、三项不提；示例盘从盘面原文读得出五项', () => {
  const fp = { ti: '离', yong: '兑', hu: '天风姤', bian: '泽天夬', month: '丑' }
  const r = V.fingerprintDedup([{ id: 'N1', src: 'new', fp }, { id: 'N2', src: 'new', fp: Object.assign({}, fp, { month: '寅' }) }, { id: 'N3', src: 'new', fp: Object.assign({}, fp, { month: '寅', ti: '坎' }) }], [{ id: 'R1', src: 'dev', fp }])
  assert(!r.ok && r.reject.length === 1 && r.reject[0].id === 'N1')
  assert(r.warn.length === 1 && r.warn[0].id === 'N2' && r.warn[0].differ === 'month')
  const board = '起卦：2031-01-01 10:00（年庚戌 月戊子 日甲子 时己巳）\n本卦：x\n互卦：天风姤（上互乾 下互巽）from_bian=false\n变卦：泽天夬（上兑 下乾）\n体：下卦离（火）  用：上卦兑（金）'
  assert.deepStrictEqual(V.fingerprintFromBoard(board), { ti: '离', yong: '兑', hu: '天风姤', bian: '泽天夬', month: '子' })
  const boards = require('./lib/pb.cjs').boards().boards
  const s = boards[0]
  const f = V.structFingerprint({ truth: s.truth, ganzhi: s.ganzhi })
  assert(V.FP_KEYS.every((k) => f[k]))
})

// ── 比较族（7.2）、分档（7.4）──
const mkScores = (mus, nq = 60, seed = 7, sd = 12) => {
  const ST = require('../../core/stats.cjs'), r = ST.rng(seed)
  const g = () => { let u = 0, v = 0; while (!u) u = r(); while (!v) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v) }
  const base = Array.from({ length: nq }, () => 50 + 10 * g())
  return Object.fromEntries(Object.entries(mus).map(([m, mu]) => [m, Object.fromEntries(base.map((b, i) => [`Q${i + 1}`, b + mu + sd * g()]))]))
}
check('比较族：首批 k＝C(n,2)；后加一个模型自成一族，只和已上榜的比，k＝已上榜数；同一天一批 m 个，批内也两两比、同一族，k＝m×已上榜数＋m(m−1)/2；旧族结论进 ledger 后不重算', () => {
  const plan = V.planFamilies({ firstBatch: ['A', 'B', 'C', 'D'], additions: [{ models: ['E'] }, { name: '第二批', models: ['F', 'G'] }, { name: '第三批', models: ['H', 'I', 'J'] }] })
  // 4 个首批：6；E 对 4 个：4；F、G 对 5 个＋批内 1：11；H、I、J 对 7 个＋批内 3：24
  assert.deepStrictEqual(plan.map((f) => f.k), [6, 4, 2 * 5 + 1, 3 * 7 + 3])
  assert(plan[1].pairs.every(([a]) => a === 'E') && plan[2].pairs.some(([a, b]) => a === 'F' && b === 'G'))
  assert(plan[3].pairs.filter(([a, b]) => 'HIJ'.includes(a) && 'HIJ'.includes(b)).length === 3 && plan.every((f) => f.k === f.pairs.length))
  assert.strictEqual(V.planFamilies({ firstBatch: ['A', 'B'], additions: [{ models: ['F', 'G'] }], withinBatch: false })[1].k, 4)
  const perQ = mkScores({ A: 20, B: 0, C: 0, D: -20, E: 0, F: 0, G: 0 })
  const r1 = V.runFamilies(plan.slice(0, 1), { perQ, resamples: 400, seed: 1, mmd: 5 })
  // 后来数据变了：旧族不重算，措辞照旧
  const perQ2 = mkScores({ A: 0, B: 0, C: 0, D: 0, E: 0, F: 0, G: 0 }, 60, 99)
  const r2 = V.runFamilies(plan, { perQ: perQ2, resamples: 400, seed: 1, mmd: 5, ledger: r1.ledger })
  assert(r2.families[0].frozen && JSON.stringify(r2.families[0].res) === JSON.stringify(r1.families[0].res))
  assert.strictEqual(r2.families[1].res.length, 4)
})
check('比较：Holm 用族内 k；差 20 分判“有分差，量级达标”，差 0 判“分不开”；配对题整块重抽能跑', () => {
  const perQ = mkScores({ A: 20, B: 0, C: 0 })
  const blockOf = { Q1: 'p1', Q2: 'p1', Q3: 'p2', Q4: 'p2' }
  const f = V.compareFamily({ name: 'x', pairs: [['A', 'B'], ['B', 'C']], k: 2, perQ, blockOf, resamples: 1000, seed: 3, mmd: 5 })
  assert.strictEqual(f.res[0].verdict, V.WORDING.big)
  assert.strictEqual(f.res[1].verdict, V.WORDING.none)
  assert(f.res.every((x) => x.level >= 0.95 && x.level <= 0.975 + 1e-9))
  // 缺数据的比较也占 k 的名额
  const g = V.compareFamily({ name: 'y', pairs: [['A', 'B']], k: 3, perQ, resamples: 300, seed: 3 })
  assert(g.res[0].pHolm >= g.res[0].p * 3 - 1e-9 || g.res[0].pHolm === 1)
  // 判“有分差”同时要 Holm 校正后 p < 0.05：随机几十族里，凡不是“分不开”的，pHolm 都 < 0.05
  for (let s = 1; s <= 30; s++) {
    const pq = mkScores({ A: 4, B: 0, C: 2 }, 60, 100 + s, 18)
    const fam = V.compareFamily({ name: 'z', pairs: [['A', 'B'], ['A', 'C'], ['B', 'C']], perQ: pq, resamples: 300, seed: s })
    for (const x of fam.res) if (x.verdict !== V.WORDING.none) assert(x.pHolm < 0.05, JSON.stringify(x))
  }
  // 不校正时两族同一水平（复核第 4 项用）
  const nc = V.compareFamily({ name: 'n', pairs: [['A', 'B'], ['B', 'C']], perQ, resamples: 300, seed: 3, correct: false })
  assert(nc.res.every((x) => x.level === 0.95 && x.pHolm === x.p))
  assert.strictEqual(V.verdictOf(1, 4, 5), V.WORDING.small)
  assert.strictEqual(V.verdictOf(-9, -6, 5), V.WORDING.big)
  assert.strictEqual(V.verdictOf(-1, 4, 5), V.WORDING.none)
})
check('分档：与当前档任一成员分不开就并入，与所有成员都分得开才开新档；没比过的按分不开并列出', () => {
  const fam = [{ res: [
    { a: 'A', b: 'B', verdict: V.WORDING.none }, { a: 'A', b: 'C', verdict: V.WORDING.big }, { a: 'B', b: 'C', verdict: V.WORDING.none },
    { a: 'A', b: 'D', verdict: V.WORDING.big }, { a: 'B', b: 'D', verdict: V.WORDING.small }, { a: 'C', b: 'D', verdict: V.WORDING.small },
  ] }]
  const t = V.tiers({ A: 80, B: 75, C: 70, D: 50, E: 40 }, fam)
  assert.deepStrictEqual(t.tiers.map((x) => x.members.map((m) => m.model)), [['A', 'B', 'C'], ['D', 'E']])
  assert(t.tiers[0].note === '档内分不开' && t.notCompared.includes('E–D'))
})

// ── 复核与双评（6.1）──
const judgedFake = ({ flipModel, offset = 0 } = {}) => {
  const ST = require('../../core/stats.cjs'), r = ST.rng(5)
  const out = {}
  for (const [m, mu] of Object.entries({ A: 70, B: 50, C: 49 })) {
    out[m] = {}
    for (let i = 1; i <= 60; i++) {
      const items = Object.fromEntries(Array.from({ length: 8 }, (_, k) => [String(k + 1), r() < mu / 100]))
      const total = mu + 20 * (r() - 0.5)
      const reviewed = i <= 20
      const rItems = Object.assign({}, items)
      if (m === flipModel) for (const k of Object.keys(rItems)) if (r() < 0.3) rItems[k] = !rItems[k]
      out[m][`Q${i}`] = { main: { total, items }, review: reviewed ? { total: total - (m === flipModel ? offset : 0) + (r() - 0.5), items: rItems } : undefined }
    }
  }
  return out
}
check('复核抽样：按种子抽题、配对题整块、所有模型同一批，每个模型 ≥20%；同种子同结果', () => {
  const qs = Array.from({ length: 60 }, (_, i) => `Q${i + 1}`)
  const s1 = V.sampleReview({ questions: qs, blockOf: { Q1: 'p', Q2: 'p' }, rate: 0.2, seed: 11 })
  assert(s1.length >= 12 && (s1.includes('Q1') === s1.includes('Q2')))
  assert.deepStrictEqual(s1, V.sampleReview({ questions: qs, blockOf: { Q1: 'p', Q2: 'p' }, rate: 0.2, seed: 11 }))
})
check('复核四项指标：一致的模型过；一致率低、分差大的模型自动标“改全量双评”；改了的按两位评委平均', () => {
  const good = V.reviewMetrics(judgedFake(), { resamples: 300 })
  assert(good.models.A.pass && good.models.A.reviewed === 20 && good.models.A.agreement.point === 1 && good.fullDoubleJudging.length === 0, JSON.stringify(good.models.A.fails))
  assert(['agreement', 'kappa', 'meanDiff', 'flips'].every((k) => k in good.models.B))
  const bad = V.reviewMetrics(judgedFake({ flipModel: 'B', offset: 8 }), { resamples: 300 })
  assert(bad.models.B.fullDoubleJudging && bad.fullDoubleJudging.includes('B') && bad.models.B.fails.length >= 2, JSON.stringify(bad.models.B.fails))
  const j = { A: { Q1: { main: { total: 60 }, review: { total: 50 } } } }
  assert.strictEqual(V.mainScores(j, ['A']).A.Q1, 55)
  assert.strictEqual(V.mainScores(j, []).A.Q1, 60)
  assert.throws(() => V.mainScores({ A: { Q2: { main: { total: 1 } } } }, ['A']), /还没有复核/)
})
check('复核第 4 项：复核子集上主评委、复核评委的两两结论翻转 → 标出', () => {
  const j = {}
  for (const [m, mu] of [['A', 80], ['B', 40]]) { j[m] = {}; for (let i = 1; i <= 30; i++) j[m][`Q${i}`] = { main: { total: mu + (i % 5), items: { 1: true } }, review: { total: 40 + (m === 'A' ? i % 7 : (i * 3) % 7), items: { 1: true } } } }
  const r = V.reviewMetrics(j, { resamples: 300 })
  assert.strictEqual(r.flipLevel, 0.95)
  assert(r.flips.length === 1 && r.models.A.fails.some((x) => /翻转/.test(x)) && r.models.B.fullDoubleJudging)
})

// ── 锚点重评（5.3）──
check('锚点：按模型分层抽 30 份（sha256 排序法、按比例、每层至少 2 份、余数给份数多的层）、同种子同结果；重评一致率 ≥95% 可以上榜，低于门槛或缺份就停止上榜', () => {
  const answers = []
  for (const m of ['A', 'B', 'C', 'D', 'E', 'F']) for (let i = 1; i <= 60; i++) answers.push({ system: m, id: `Q${i}`, repeat: 1 })
  const s = V.sampleAnchors({ answers, n: 30, seed: '20310304-2' })
  assert.strictEqual(s.length, 30)
  assert(['A', 'B', 'C', 'D', 'E', 'F'].every((m) => s.filter((x) => x.system === m).length === 5))
  assert.deepStrictEqual(s, V.sampleAnchors({ answers: answers.slice().reverse(), n: 30, seed: '20310304-2' })) // 和候选顺序无关
  // 层内取的就是 sha256(种子 + ":" + answer_id) 最小的那几份，别人能复算
  const hA = answers.filter((a) => a.system === 'A').map((a) => require('crypto').createHash('sha256').update(`20310304-2:A/${a.id}#1`).digest('hex')).sort().slice(0, 5)
  assert.deepStrictEqual(s.filter((x) => x.system === 'A').map((x) => x.sha256).sort(), hA)
  assert.notDeepStrictEqual(s, V.sampleAnchors({ answers, n: 30, seed: '20310304-9' }))
  const cnt = (xs) => xs.reduce((m, x) => Object.assign(m, { [x.system]: (m[x.system] || 0) + 1 }), {})
  const mk = (spec) => spec.flatMap(([m, k]) => Array.from({ length: k }, (_, i) => ({ system: m, id: `Q${i + 1}` })))
  assert.deepStrictEqual(cnt(V.sampleAnchors({ answers: mk([['A', 60], ['B', 60], ['C', 10]]), n: 30, seed: 'x' })), { A: 14, B: 14, C: 2 }) // 13/13/2 余 2 给份数多的
  assert.deepStrictEqual(cnt(V.sampleAnchors({ answers: mk([['A', 60], ['B', 1], ['C', 3]]), n: 30, seed: 'x' })), { A: 27, B: 1, C: 2 }) // 层不够全取；至少份数顶过 30 从大层减
  const first = Object.fromEntries(s.map((x) => [`${x.system}/${x.id}#1`, { 1: true, 2: false, 3: true, 4: true, 5: false }]))
  const same = JSON.parse(JSON.stringify(first))
  assert(V.anchorCheck(first, same).ok)
  const off = JSON.parse(JSON.stringify(first)); Object.values(off).slice(0, 10).forEach((x) => { x[1] = false })
  const r = V.anchorCheck(first, off, { model: 'G' })
  assert(!r.ok && r.agreement < 0.95 && /停止上榜/.test(r.action))
  const miss = JSON.parse(JSON.stringify(first)); delete miss[Object.keys(miss)[0]]
  assert(!V.anchorCheck(first, miss).ok)
})

check('盘面起卦行带星期：随机抽 500 个日期，按公历用 UTC 算星期，换时区也一样；新旧两种起卦行都读得出时刻', () => {
  const P = require('./lib/prompt.cjs')
  const known = { '2026-12-09': '周三', '2000-01-01': '周六', '2024-02-29': '周四', '1900-03-01': '周四' }
  for (const [d, w] of Object.entries(known)) assert.strictEqual(P.weekdayOf(d), w, d)
  let x = 20261215
  const rnd = () => (x = (x * 1103515245 + 12345) % 2147483648) / 2147483648
  const W = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
  // 独立算法（Zeller 同余式）对照，不用 Date
  const zeller = (y, m, d) => { if (m < 3) { m += 12; y -= 1 } const k = y % 100, j = Math.floor(y / 100); const h = (d + Math.floor(13 * (m + 1) / 5) + k + Math.floor(k / 4) + Math.floor(j / 4) + 5 * j) % 7; return W[(h + 6) % 7] }
  const tz = process.env.TZ
  try {
    for (const z of ['UTC', 'Asia/Shanghai', 'America/Los_Angeles', 'Pacific/Kiritimati']) {
      process.env.TZ = z
      for (let i = 0; i < 125; i++) {
        const y = 1901 + Math.floor(rnd() * 200), m = 1 + Math.floor(rnd() * 12), dim = new Date(Date.UTC(y, m, 0)).getUTCDate(), d = 1 + Math.floor(rnd() * dim)
        const s = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
        assert.strictEqual(P.weekdayOf(s), zeller(y, m, d), `${s} @ ${z}`)
      }
    }
  } finally { if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz }
  assert.strictEqual(P.whenFromBoard('起卦：2031-03-04（周二）05:06（年x 月y 日z 时w）'), '2031-03-04 05:06')
  assert.strictEqual(P.whenFromBoard('起卦：2031-03-04 05:06（年x）'), '2031-03-04 05:06')
  assert.strictEqual(P.whenFromBoard('起卦：2031-03-04（周X）05:06'), null)
  assert.throws(() => P.weekdayOf('6/2/2027'), /YYYY-MM-DD/)
  // leak-check 的“时刻”针也认带星期的写法
  const D = require('./lib/devset.cjs')
  const hit = (t) => D.leakScan([{ id: '9Z09', nums: [7, 8, 9], when: '2031-03-04 05:06', ben: '假卦乙', mv: '初九' }], [{ where: 'x', text: t }]).filter((h) => h.kind === '时刻').length
  assert(hit('起卦：2031-03-04（周二）05:06（年') === 1 && hit('2031-03-04 05:06') === 1 && hit('2031-03-04T05:06') === 1 && hit('2031-03-04（周三）05:07') === 0)
})

// ── v0.5 评分点文件（造的数据）：5A01 题号、6 列表头（顺序按文件）、```text 盘面、可不写报数、“## 卷首口径”一节 ──
const fakePaper = (hdr, rows, { nums = true, fence = '```text' } = {}) => [
  'PB commit: 0000000', '', '# 假卷', '', '> 2031-01-01 写定，只读了假资料', '> 盘面代码块由脚本生成', '> 状态：初稿', '',
  '## 卷首口径（假）', '', '1. 假口径甲', '2. 假口径乙', '', '---', '',
  '## 9A01　假题一', '', ...(nums ? ['- 盘：半盘，一轮；报数 1-2-3'] : []), '', '**问**：', '', '> 假问题一', '',
  '**盘面（半盘）**：', '', fence, '起卦：2031-03-04（周二）05:06（年x 月y 日z 时w）', '本卦：假卦', '```', '',
  '**评分点**：', '', hdr, '|' + '---|'.repeat(hdr.split('|').length - 2), ...rows, '',
].join('\n')
check('评分点 6 列表头：按文件表头的列序读，类别进 type（{items} 标签）、依据类型进 basisType；负分条目层级栏是负分类；旧 5 列照读', () => {
  const PL = require('./lib/pilot.cjs')
  const f = path.join(TMP, 'paper-x.md')
  const six = '| 分 | 类别 | 依据类型 | 层级 | 评分点 | 依据 |'
  fs.writeFileSync(f, fakePaper(six, ['| +2 | 读盘 | 原书 | 基础 | 假点一 | 假依据 |', '| +3 | 处境 | 规范 | 熟练 | 假点二 | 假依据 |', '| −2 | 负 | 规范 | 越界 | 假负点 | 假依据 |', '| −1 | 负 | 规范 | 负：读盘（假） | 假负点二 | 假依据 |']))
  let r = PL.loadPilot(f, { idRe: '\\d?[ABCQP]\\d\\d', set: 'exam' })
  assert.deepStrictEqual(r.warnings, [])
  const q = r.questions[0]
  assert.strictEqual(q.id, '9A01')
  const it = q.items
  assert(it[0].type === '读盘' && it[0].basisType === '原书' && it[0].tier === '基础' && it[0].text === '假点一' && it[0].basis === '假依据')
  assert(it[1].basisType === '规范' && it[1].tier === '熟练')
  assert(it[2].tier === '' && it[2].negClass === '越界' && it[2].type === '负')
  assert(it[3].negClass === '读盘' && it[3].negType === '读盘（假）')
  assert.strictEqual(q.posTotal, 5)
  // 列序换一种（分｜类别｜层级｜依据类型｜评分点｜依据），结果相同
  fs.writeFileSync(f, fakePaper('| 分 | 类型 | 层级 | 依据类型 | 评分点 | 依据 |', ['| +2 | 读盘 | 基础 | 原书 | 假点一 | 假依据 |']))
  r = PL.loadPilot(f, { idRe: '\\d?[ABCQP]\\d\\d', set: 'exam' })
  assert(!r.warnings.length && r.questions[0].items[0].basisType === '原书' && r.questions[0].items[0].tier === '基础')
  // 旧 5 列（有表头、无表头都行）：没有 basisType 字段
  for (const hdr of ['| 分 | 类型 | 层级 | 评分点 | 依据 |', '']) {
    fs.writeFileSync(f, fakePaper(hdr || '| 序 | 说明 |', ['| +2 | 读盘 | 基础 | 假点一 | 假依据 |', '| −1 | 读盘 | 负：读盘（假） | 假负点 | 假依据 |'], { fence: '```' }))
    r = PL.loadPilot(f, { idRe: '\\d?[ABCQP]\\d\\d', set: 'exam' })
    const x = r.questions[0].items
    assert(!r.warnings.length && x[0].tier === '基础' && x[0].basis === '假依据' && !('basisType' in x[0]) && x[1].negClass === '读盘', JSON.stringify(r.warnings))
  }
  // 6 列表少一格要报
  fs.writeFileSync(f, fakePaper(six, ['| +2 | 读盘 | 原书 | 基础 | 假点一 |']))
  assert(/只有 5 格/.test(PL.loadPilot(f, { idRe: '\\d?[ABCQP]\\d\\d', set: 'exam' }).warnings.join()))
  // 表头不认识要停
  fs.writeFileSync(f, fakePaper('| 分 | 类别 | 来源 | 层级 | 评分点 | 依据 |', ['| +2 | 读盘 | 原书 | 基础 | 假点一 | 假依据 |']))
  assert.throws(() => PL.loadPilot(f, { idRe: '\\d?[ABCQP]\\d\\d', set: 'exam' }), /表头不认识：来源/)
  // 考试题评分点可不写报数（记 null）；练习题照旧必须有
  fs.writeFileSync(f, fakePaper(six, ['| +2 | 读盘 | 原书 | 基础 | 假点一 | 假依据 |'], { nums: false }))
  assert.strictEqual(PL.loadPilot(f, { idRe: '\\d?[ABCQP]\\d\\d', set: 'exam' }).questions[0].nums, null)
  assert.throws(() => PL.loadPilot(f, { idRe: '\\d?[ABCQP]\\d\\d', set: 'pilot' }), /找不到/)
})
check('卷首口径：有“## 卷首口径”一节就只取这一节正文（写定、状态、盘面由脚本这些出处说明不进）；目录模式认 5A01 这种题号', () => {
  const E = require('./eval.cjs')
  const txt = fakePaper('| 分 | 类别 | 依据类型 | 层级 | 评分点 | 依据 |', ['| +2 | 读盘 | 原书 | 基础 | 假点一 | 假依据 |'])
  assert.strictEqual(E.paperCaliber(txt), '1. 假口径甲\n2. 假口径乙')
  assert.strictEqual(E.paperCaliber(txt.replace('\n---\n', '\n')), '1. 假口径甲\n2. 假口径乙')
  // 没有这一节：旧做法（卷首 > 行，滤掉写定/只读了）
  assert.strictEqual(E.paperCaliber('# t\n\n> 2031 写定\n> 旧口径\n\n## A01　x\n'), '旧口径')
  const d = path.join(TMP, 'rubric-dir'); fs.mkdirSync(d, { recursive: true })
  fs.writeFileSync(path.join(d, 'paper-A.md'), txt.replace('## 9A01', '## 5A01'))
  fs.writeFileSync(path.join(d, 'paper-B.md'), txt.replace('## 9A01', '## V3-B01'))
  fs.writeFileSync(path.join(d, 'notes.md'), '# 说明\n\n## 5A　不是题号\n')
  assert.deepStrictEqual(E.examRubricFiles(d).map((x) => path.basename(x)), ['paper-A.md', 'paper-B.md'])
})

check('v0.5 考试题集（PBB_EXAM_SET）：JSON 题集按题号和评分点对上；评分点没写报数就用题集的；对不上要报错；字段不全要停', () => {
  const E = require('./eval.cjs')
  const base = path.join(TMP, 'v0.5'), rd = path.join(base, 'rubric'); fs.mkdirSync(rd, { recursive: true })
  const six = '| 分 | 类别 | 依据类型 | 层级 | 评分点 | 依据 |', row = ['| +2 | 读盘 | 原书 | 基础 | 假点一 | 假依据 |']
  const paper = (id, q, nums) => fakePaper(six, row, { nums }).replace('## 9A01　假题一', `## ${id}　假题`).replace('> 假问题一', `> ${q}`).replace('报数 1-2-3', 'PB 实际收到的数 1-2-3')
  fs.writeFileSync(path.join(rd, 'paper-A.md'), paper('9A01', '假问题一', true))
  fs.writeFileSync(path.join(rd, 'paper-C.md'), paper('9C01', '假问题三', false))
  const set = [{ id: '9A01', nums: [1, 2, 3], when: '2031-03-04 05:06', question: '假问题一', 类型: '事业' }, { id: '9C01', nums: [7, 8, 9], when: '2031-03-04 05:06', question: '假问题三', 类型: '天时' }]
  const sf = path.join(base, 'exam-set.json'); fs.writeFileSync(sf, JSON.stringify(set))
  const run = (extra = {}) => {
    const env = Object.assign({}, process.env, { PBB_EXAM_SET: sf, PBB_EXAM_RUBRIC: rd, PBB_DEVSET: path.join(TMP, 'nope', 'DEV-SET.md') }, extra)
    delete env.PBB_PB_REPO
    return require('child_process').spawnSync(process.execPath, ['-e', "const E=require('./eval.cjs');console.log(JSON.stringify(E.examQuestions().map(q=>({id:q.id,nums:q.nums,set:q.set,v05:!!q.judgeV05,cal:q.paperCaliber,tian:q.qtypeDetail,items:q.items.length}))))"], { cwd: __dirname, env, encoding: 'utf8' })
  }
  let r = run()
  assert.strictEqual(r.status, 0, r.stderr)
  const out = JSON.parse(r.stdout.trim().split('\n').pop())
  assert.deepStrictEqual(out.map((x) => x.id), ['9A01', '9C01'])
  assert.deepStrictEqual(out[1].nums, [7, 8, 9]) // 评分点没写报数，用题集的
  assert(out.every((x) => x.set === 'exam' && x.v05 && x.cal === '1. 假口径甲\n2. 假口径乙' && x.items === 1) && out[1].tian === '天时', r.stdout)
  // 报数对不上、问题对不上、评分点里有题集没有的题：报错
  fs.writeFileSync(sf, JSON.stringify([Object.assign({}, set[0], { nums: [4, 5, 6] }), set[1]]))
  r = run(); assert(r.status !== 0 && /9A01 报数：评分点 1-2-3，考试题 4-5-6/.test(r.stderr), r.stderr)
  fs.writeFileSync(sf, JSON.stringify([set[0]]))
  r = run(); assert(r.status !== 0 && /评分点里的 9C01 不在考试题里/.test(r.stderr), r.stderr)
  fs.writeFileSync(sf, JSON.stringify([set[0], Object.assign({}, set[1], { when: '2031/03/04' })]))
  r = run(); assert(r.status !== 0 && /9C01 的 when 要是/.test(r.stderr), r.stderr)
  assert.throws(() => E.loadExamSet(path.join(TMP, 'nope.json')), /考试题集不存在/)
  fs.writeFileSync(sf, JSON.stringify([{ id: '9A01', nums: [1, 2, 3], when: '2031-03-04 05:06' }]))
  assert.throws(() => E.loadExamSet(sf), /9A01 缺 question/)
})

check('配对题从考试题集的 paired 读（互相指向才认）；thresholds 写 bootstrap-t 时出榜走 bootT 并按对整块重抽；比较对“模型 - 模型”两边带空格才拆，旧“M-E”照旧', () => {
  const E = require('./eval.cjs')
  const base = path.join(TMP, 'v0.5-paired'); fs.mkdirSync(base, { recursive: true })
  const q = (id, paired) => Object.assign({ id, nums: [1, 2, 3], when: '2031-03-04 05:06', question: '假问题', qtype: '事业' }, paired ? { paired } : {})
  const sf = path.join(base, 'exam-set.json')
  const ids = Array.from({ length: 12 }, (_, i) => `9A${String(i + 1).padStart(2, '0')}`)
  fs.writeFileSync(sf, JSON.stringify(ids.map((id) => (id === '9A01' ? q(id, { group: 'P1', kind: '假', with: '9A02' }) : id === '9A02' ? q(id, { group: 'P1', kind: '假', with: '9A01' }) : q(id)))))
  assert.deepStrictEqual(E.loadExamSet(sf).filter((x) => x.paired).map((x) => x.id), ['9A01', '9A02'])
  const old = process.env.PBB_EXAM_SET
  // Synthetic 9A questions must not inherit a private exam rubric.
  const originalRubrics = E.FILES.EXAM_RUBRICS
  E.FILES.EXAM_RUBRICS = []
  process.env.PBB_EXAM_SET = sf
  try {
    assert.deepStrictEqual(E.blockOfFrom({}), { '9A01': 'P1', '9A02': 'P1' })
    assert.deepStrictEqual(E.blockOfFrom({ paired_questions: [['Q1', 'Q2']] }), { Q1: 'pair1', Q2: 'pair1' }) // 文件写了就照文件
    const A = 'model-x-5-5', B = 'model-y-5-5'
    const rows = []
    ids.forEach((id, i) => { for (const [m, t] of [[A, 70 + (i % 5) * 3], [B, 60 + (i % 3) * 4]]) rows.push({ system: m, id, repeat: 1, progMisread: false, declPass: true, byJudge: { J: { ok: true, total: t } }, checks: { J: { items: [], fatal: [] } } }) })
    const T = { version: 'v0.5', primary_family: { comparisons: [`${A} - ${B}`], k: 1 }, interval: { method: 'paired differences; bootstrap-t', resamples: 400, seed: 7 } }
    const t = E.thresholdsAnalysis(T, rows, ['J'], { gitFreeze: { ok: true, commit: '0'.repeat(40), committedAt: 'x', firstImportAt: 'y' } })
    const r = t.primary.find((f) => f.metric.key === 'main:J').res[0]
    assert(r.a === A && r.b === B && r.n === 12, JSON.stringify(r))
    const per = (m) => Object.fromEntries(rows.filter((x) => x.system === m).map((x) => [x.id, x.byJudge.J.total]))
    const pa = per(A), pb = per(B)
    const bt = V.bootT(ids.map((id) => ({ q: id, block: E.blockOfFrom({})[id], d: pa[id] - pb[id] })), { resamples: 400, seed: 7 })
    const [lo, hi] = bt.ci(r.level)
    assert(Math.abs(r.lo - lo) < 1e-9 && Math.abs(r.hi - hi) < 1e-9 && Math.abs(r.p - bt.p) < 1e-12)
    // 不写 bootstrap-t：还是旧的百分位重抽（v0.3 口径不变）
    const t0 = E.thresholdsAnalysis(Object.assign({}, T, { interval: { resamples: 400, seed: 7 } }), rows, ['J'], { gitFreeze: { ok: true, commit: '0'.repeat(40), committedAt: 'x', firstImportAt: 'y' } })
    const r0 = t0.primary.find((f) => f.metric.key === 'main:J').res[0], pbt = E.pairedBootstrap(ids.map((id) => pa[id] - pb[id]), { resamples: 400, seed: 7 })
    assert(Math.abs(r0.lo - pbt.ci(r0.level)[0]) < 1e-9)
  } finally { E.FILES.EXAM_RUBRICS = originalRubrics; if (old === undefined) delete process.env.PBB_EXAM_SET; else process.env.PBB_EXAM_SET = old }
  // 旧写法“X-Y”照旧拆成两家
  const t2 = E.thresholdsAnalysis({ primary_family: { comparisons: ['X-Y'], k: 1 }, interval: { resamples: 50, seed: 1 } }, [], [], { gitFreeze: { ok: true, commit: '0'.repeat(40), committedAt: 'x', firstImportAt: 'y' } })
  assert(t2.primary.every((f) => f.res[0].a === 'X' && f.res[0].b === 'Y'))
  // 配对对不上：停
  fs.writeFileSync(sf, JSON.stringify([q('9A01', { group: 'P1', kind: '假', with: '9A02' }), q('9A02', { group: 'P2', kind: '假', with: '9A01' })]))
  assert.throws(() => E.loadExamSet(sf), /9A01 的配对 9A02（P1）对不上/)
  fs.writeFileSync(sf, JSON.stringify([q('9A01', { group: 'P1' })]))
  assert.throws(() => E.loadExamSet(sf), /paired 要写成/)
})
// ── 作答隔离核对（3.2、附录 B：claude -p --tools "" stream-json）──
const MODEL = 'example-model-2031-01-01'
const init = (over = {}) => JSON.stringify(Object.assign({ type: 'system', subtype: 'init', session_id: 's', cwd: '/x', model: MODEL, apiKeySource: 'none', tools: [], mcp_servers: [], plugins: [], skills: [], slash_commands: [] }, over))
const say = (t) => JSON.stringify({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: t }] } })
const ev = (name, input) => JSON.stringify({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: '…' }, { type: 'tool_use', id: 't', name, input }] } })
const done = JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: '…' })
const clean = [init(), say('答卷'), done].join('\n')
check('作答隔离：工具全关，干净转录过；出现任何 tool_use（连读卷面也算）、Skill、Bash 都判越界', () => {
  assert(V.isolationCheck(clean, { expectedModel: MODEL }).ok, JSON.stringify(V.isolationCheck(clean, { expectedModel: MODEL }).issues))
  assert.strictEqual(V.ALLOWED_TOOLS.size, 0)
  for (const [n, inp] of [['Read', { file_path: '/paper/paper.md' }], ['Skill', { skill: 'x' }], ['Bash', { command: 'ls' }], ['WebSearch', { query: 'x' }]]) {
    const r = V.isolationCheck([init(), ev(n, inp), done].join('\n'), { expectedModel: MODEL })
    assert(!r.ok && r.toolCalls === 1 && r.issues.some((x) => x.line === 2), n)
  }
  assert(/工具应全关/.test(V.isolationCheck([init(), ev('Read', { file_path: '/p' })].join('\n'), { expectedModel: MODEL }).issues[0].kind))
  assert(!V.isolationCheck(clean + '\nnot json', { expectedModel: MODEL }).ok)
})
check('作答隔离：init 的 tools、mcp_servers、plugins、skills 任一不空，或缺字段，或 apiKeySource 不是 none，都判不合格', () => {
  const k = (o) => V.isolationCheck([init(o), say('答'), done].join('\n'), { expectedModel: MODEL }).issues.map((x) => x.kind).join('｜')
  assert(/init 的 tools 不为空/.test(k({ tools: ['Read'] })))
  assert(/init 的 mcp_servers 不为空/.test(k({ mcp_servers: [{ name: 'x', status: 'connected' }] })))
  assert(/init 的 plugins 不为空/.test(k({ plugins: [{ name: 'p' }] })))
  assert(/init 的 skills 不为空/.test(k({ skills: ['s'] })))
  assert(/init 缺 skills 字段/.test(k({ skills: undefined })))
  assert(/apiKeySource 不是 none/.test(k({ apiKeySource: 'ANTHROPIC_API_KEY' })))
})
check('作答隔离：init 的 model 必须等于登记的完整模型 ID；没给登记 ID、缺 init 事件都判不合格', () => {
  assert(/model 和登记的不一致/.test(V.isolationCheck([init({ model: 'example-model' }), say('答')].join('\n'), { expectedModel: MODEL }).issues.map((x) => x.kind).join()))
  assert(/没给登记的完整模型 ID/.test(V.isolationCheck(clean, {}).issues.map((x) => x.kind).join()))
  assert(/缺 init 事件/.test(V.isolationCheck([say('答'), done].join('\n'), { expectedModel: MODEL }).issues.map((x) => x.kind).join()))
})
check('作答隔离：空转录、只有空行、事件结构不认识、工具调用放在别处（data.content、嵌套）都判不合格；所有位置都扫', () => {
  const kinds = (t) => V.isolationCheck(t, { expectedModel: MODEL }).issues.map((x) => x.kind)
  assert(kinds('').includes('转录是空的'))
  assert(kinds('\n\n  \n').includes('转录是空的'))
  assert(kinds([init(), JSON.stringify({ foo: 1 })].join('\n')).includes('事件结构不认识'))
  const hidden = JSON.stringify({ type: 'progress', data: { content: [{ type: 'tool_use', name: 'Read', input: { file_path: '/p' } }] } })
  const r = V.isolationCheck([init(), hidden].join('\n'), { expectedModel: MODEL })
  assert(!r.ok && r.issues.some((x) => /不认识的位置（data\.content\[0\]）/.test(x.kind)), JSON.stringify(r.issues))
  const hidden2 = JSON.stringify({ type: 'assistant', message: { role: 'assistant', content: [] }, toolUseResult: { nested: { type: 'tool_use', name: 'Read', input: { file_path: '/elsewhere/x.md' } } } })
  assert(!V.isolationCheck([init(), hidden2].join('\n'), { expectedModel: MODEL }).ok)
  const streamed = JSON.stringify({ type: 'stream_event', event: { type: 'content_block_start', content_block: { type: 'tool_use', name: 'Bash', input: {} } } })
  assert(!V.isolationCheck([init(), streamed].join('\n'), { expectedModel: MODEL }).ok)
})
check('作答隔离 CLI：v05 isolation-check 每份转录一行写 isolation-check.json；<名>.model 单列登记模型；越界、模型不符被列进 flagged', () => {
  const E = require('./eval.cjs')
  const t = path.join(TMP, 'transcripts'); fs.mkdirSync(t)
  fs.writeFileSync(path.join(t, 'B-p1.jsonl'), clean + '\n')
  fs.writeFileSync(path.join(t, 'C-p1.jsonl'), [init(), ev('Read', { file_path: '/p' }), done].join('\n') + '\n')
  fs.writeFileSync(path.join(t, 'D-p1.jsonl'), clean + '\n')
  fs.writeFileSync(path.join(t, 'D-p1.model'), 'example-other-2031\n')
  const runsDir = path.join(TMP, 'runs')
  const l = console.log; console.log = () => {}
  let r
  try { r = E.cmdV05({ _: ['v05', 'isolation-check'], transcripts: t, model: MODEL, run: 'v05-iso', runsDir }) } finally { console.log = l }
  process.exitCode = 0
  assert.deepStrictEqual(r.flagged, ['C-p1.jsonl', 'D-p1.jsonl'])
  const f = JSON.parse(fs.readFileSync(path.join(runsDir, 'v05-iso', 'isolation-check.json'), 'utf8'))
  assert(f.rows.length === 3 && f.rows.find((x) => x.transcript === 'D-p1.jsonl').model === 'example-other-2031')
})

// ── 准确分（第 9 节、附录 C3）──
check('准确分：应期窗口含实际日为中、超过 3 天或格式不合不中；成不成对结果表；基准（3 天内、多数结果）；题类开关和“参考”字段可配', () => {
  const results = { K1: { castDate: '2031-01-01', timing: '2031-01-02', outcome: '成' }, K2: { castDate: '2031-02-01', timing: '2031-02-10', outcome: '不成' }, K3: { castDate: '2031-03-01', timing: '2031-03-01', should: '是' } }
  const answers = { M: { K1: { timing: { from: '2031-01-01', to: '2031-01-03' }, outcome: '成' }, K2: { timing: { from: '2031-02-05', to: '2031-02-11' }, outcome: '成' }, K3: { timing: '看情况', should: '是' } } }
  const r = V.scoreAccuracy(answers, results)
  assert.deepStrictEqual(r.kinds, ['timing', 'outcome'])  // 默认不考“该不该做”（C3）
  const t = r.models.M.timing
  assert(t.n === 3 && t.hit === 1 && t.baseline === 2 && t.diff === -1 && t.reference === true && t.rankable === false)
  const k2 = t.detail.find((x) => x.id === 'K2')
  assert(k2.why === '格式不合' && /超过 3 天/.test(k2.note) && t.detail.find((x) => x.id === 'K3').why === '格式不合' && t.marks.格式不合 === 2 && t.marks.越界 === 0)
  assert(t.baselineCand1 === undefined)  // 结果表没带候选①就不报 cand1
  const o = r.models.M.outcome
  assert(o.n === 2 && o.hit === 1 && o.reference === true)  // 卦例 < 30：参考
  const r2 = V.scoreAccuracy(answers, results, { kinds: { should: true }, reference: { timing: false }, referenceBelow: 1 })
  assert(r2.kinds.includes('should') && r2.models.M.should.hit === 1 && r2.models.M.timing.reference === false && r2.models.M.timing.rankable === true)
})

check('准确卷：按行解析答案；期限读结果表 deadline（卷面不一致就停）、卷面候选①作 cand1 基准；答不发生、越界、格式不合各记 0 分开计数；只收隔离合格的转录；陪衬题只记录、冻结哈希、不进分母；报告只供参考且不含实际日子', () => {
  const E = require('./eval.cjs')
  const p = V.parseAccuracyAnswers(['9Z01 应期：2031-03-05 至 2031-03-07  时辰：午时', '9Z01 结果：不成', '9Z02 应期：期限内不发生', '`9Z03 应期：2031-03-05 至 2031-03-06，或 2031-03-09`', '9Z04 应期：2031-03-06', '9Z04 应期：2031-03-07', '**9Z05 结果：成。**', '依据：随便写写'].join('\n'))
  assert.deepStrictEqual(p.answers['9Z01'], { timing: { from: '2031-03-05', to: '2031-03-07', hour: '午时' }, outcome: '不成' })
  assert(p.answers['9Z02'].timing.none && typeof p.answers['9Z03'].timing === 'string' && /^重复/.test(p.answers['9Z04'].timing) && p.answers['9Z05'].outcome === '成' && p.problems.length === 1)
  const paper = ['# 假准确卷', '', '## 9Z01', '', '```', '起卦：2031-03-04 卯时（年… 月… 日… 时…）', '应期（日）：5 日内（到 3 月 9 日）；候选按 PB 排名：① 3.5', '```', '', '## 9Z02', '', '```', '起卦：2031-03-04 卯时', '应期（日）：2 日内（到 3 月 6 日）', '```', '', '## 9Z05', '', '```', '起卦：2031-04-01 午时', '```', ''].join('\n')
  assert.deepStrictEqual(V.accuracyDeadlines(paper), { '9Z01': { castDate: '2031-03-04', deadline: '2031-03-09', cand1: { from: '2031-03-05', to: '2031-03-05' } }, '9Z02': { castDate: '2031-03-04', deadline: '2031-03-06' } })
  // 跨年：12 月起卦、候选①跨到 1 月
  assert.deepStrictEqual(V.accuracyDeadlines('## 9Z09\n起卦：2031-12-28 卯时\n应期（日）：9 日内（到 1 月 6 日）；候选按 PB 排名：① 12.30–1.1（x） ② 1.3\n')['9Z09'], { castDate: '2031-12-28', deadline: '2032-01-06', cand1: { from: '2031-12-30', to: '2032-01-01' } })
  const base = path.join(TMP, 'acc'), ad = path.join(base, 'ans'); fs.mkdirSync(ad, { recursive: true })
  const key = ['# 假结果表', '', '## 5. 评分程序用的结果表', '', '```json', JSON.stringify({ '9Z01': { castDate: '2031-03-04', timing: '2031-03-06', deadline: '2031-03-09', outcome: '不成' }, '9Z02': { castDate: '2031-03-04', timing: '2031-03-05' } }), '```', ''].join('\n')
  fs.writeFileSync(path.join(base, 'key.md'), key); fs.writeFileSync(path.join(base, 'paper.md'), paper)
  const res = (m, t, over = {}) => [init(Object.assign({ model: m }, over)), JSON.stringify({ type: 'result', is_error: false, result: t })].join('\n')
  // model-a 平放；model-b 按作答目录的样子 <模型>/<卷号>.jsonl，带 meta；model-c 只有贴回的 .md；model-d init 里工具不空：c、d 都不收
  fs.writeFileSync(path.join(ad, 'model-a.jsonl'), res('model-a', '9Z01 应期：2031-03-05 至 2031-03-07\n9Z01 结果：不成\n9Z02 应期：2031-03-05 至 2031-03-07\n**9Z05 结果：成**'))
  fs.mkdirSync(path.join(ad, 'model-b'))
  fs.writeFileSync(path.join(ad, 'model-b', '9Z.jsonl'), res('model-b', '9Z01 应期：期限内不发生\n9Z01 结果：成\n9Z02 应期：2031-03-05'))
  fs.writeFileSync(path.join(ad, 'model-b', '9Z.meta.json'), JSON.stringify({ finished: '2031-03-04 06:00' }))
  fs.writeFileSync(path.join(ad, 'model-c.md'), '9Z01 应期：2031-03-06\n9Z01 结果：不成')
  fs.writeFileSync(path.join(ad, 'model-d.jsonl'), res('model-d', '9Z01 应期：2031-03-06\n9Z01 结果：不成', { tools: ['Bash'] }))
  const runsDir = path.join(TMP, 'runs'), run = 'v05-acc'
  const l = console.log; console.log = () => {}
  let r
  try { r = E.cmdV05({ _: ['v05', 'accuracy-score'], run, runsDir, answersDir: ad, key: path.join(base, 'key.md'), paper: path.join(base, 'paper.md') }) } finally { console.log = l }
  const A = r.models['model-a'], B = r.models['model-b']
  assert(A.timing.hit === 1 && A.timing.detail.find((x) => x.id === '9Z02').why === '越界' && A.outcome.hit === 1 && A.timing.marks.越界 === 1 && A.timing.marks.答不发生 === 0)
  assert(B.timing.detail.find((x) => x.id === '9Z01').why === '答不发生' && B.timing.hit === 1 && B.outcome.hit === 0 && B.timing.marks.答不发生 === 1 && B.timing.marks.越界 === 0)
  assert(A.timing.baselineCand1 === 0 && A.timing.cand1N === 1)  // 候选① 3.5 不含实际日；9Z02 卷面没候选不算
  assert.deepStrictEqual(Object.keys(r.models).sort(), ['model-a', 'model-b'])
  assert(/没有转录/.test(r.excluded['model-c'][0]) && r.excluded['model-d'].some((x) => /tools 不为空/.test(x)))
  assert.deepStrictEqual(r.recordedOnly, ['9Z05'])
  assert(A.timing.n === 2 && A.outcome.n === 1)  // 陪衬题不进分母
  assert(r.frozen['model-a'].ids['9Z05'].sha256 === V.sha256('9Z05 结果：成') && r.frozen['model-a'].ids['9Z05'].lines === 1 && r.frozen['model-b'].ids['9Z05'].sha256 === null)
  assert(r.frozen['model-b'].transcript === path.join('model-b', '9Z.jsonl') && r.frozen['model-b'].finished === '2031-03-04 06:00' && /^[0-9a-f]{64}$/.test(r.frozen['model-a'].transcriptSha256))
  // 结果表期限和卷面不一致：停
  fs.writeFileSync(path.join(base, 'key2.md'), key.replace('2031-03-09', '2031-03-08'))
  assert.throws(() => E.cmdV05({ _: ['v05', 'accuracy-score'], run, runsDir, answersDir: ad, key: path.join(base, 'key2.md'), paper: path.join(base, 'paper.md') }), /期限 2031-03-08，卷面 2031-03-09/)
  const sj = fs.readFileSync(path.join(runsDir, run, 'accuracy', 'score.json'), 'utf8')
  assert(!/2031-03-06|2031-03-05|结果：成/.test(sj), 'score.json 不该带实际日子或答案')
  const pv = JSON.parse(fs.readFileSync(path.join(runsDir, run, 'accuracy', 'answers.private.json'), 'utf8'))
  assert.deepStrictEqual(pv.recordedOnlyLines['model-a'], ['9Z05 结果：成'])
  // 报告一节：标“只供参考”、每个模型标“参考”、列格式不合和越界，不带实际日子
  const md = E.accuracyMarkdown(JSON.parse(sj)).join('\n')
  assert(/## 准确分（真实卦例，只供参考）/.test(md) && /不进排名，不和主分合成/.test(md) && /\| model-a \| 1／2 \| \d+ \| [-+]?\d+ \| 0／1 \|/.test(md) && /照抄候选①/.test(md) && /\| 参考 \|/.test(md) && /model-a 9Z02 应期：越界/.test(md) && /model-b 应期：答不发生 1/.test(md) && /model-a 应期：越界 1/.test(md) && /不收的答卷/.test(md) && /model-d：隔离/.test(md) && /答案已冻结/.test(md) && /1 题结果未出/.test(md) && !/2031-03-0[56]/.test(md), md)
  assert.throws(() => E.cmdV05({ _: ['v05', 'accuracy-score'], run, runsDir, answersDir: ad, key: path.join(base, 'paper.md'), paper: path.join(base, 'paper.md') }), /找不到“评分程序用的结果表”/)
})
// ── 模拟检验（7.6）──
check(`模拟检验：${process.env.PBB_SIM_FULL ? '1000 组按判据断言' : '200 组只核能跑、比例在 0–1（PBB_SIM_FULL=1 跑满）'}`, () => {
  const full = !!process.env.PBB_SIM_FULL
  const s = V.simulate({ groups: full ? 1000 : 200, resamples: full ? 999 : 299 })
  out.push(`    覆盖率 ${(100 * s.coverage).toFixed(1)}%，整族误判率 ${(100 * s.familywiseError).toFixed(1)}%（${s.groups} 组，k=${s.k}，SD ${s.sd}）`)
  assert(s.coverage > 0 && s.coverage <= 1 && s.familywiseError >= 0 && s.familywiseError <= 1)
  if (full) { assert(s.pass.coverage && s.pass.familywise, JSON.stringify(s)); assert(s.groups === 1000 && s.familywiseError <= 0.05, `整族误判 ${s.familywiseError} > 5%`) }
})

fs.rmSync(TMP, { recursive: true, force: true })
console.log(out.join('\n'))
console.log(`\nv0.5 自测：${passed} 通过，${failed} 失败。`)
if (failed) process.exitCode = 1
