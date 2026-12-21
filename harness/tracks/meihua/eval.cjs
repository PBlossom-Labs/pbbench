#!/usr/bin/env node
// PBlossom Bench（PBB）· 梅花分项评测程序（v0.2）
// 盘：默认读 tracks/meihua/practice-boards.json；给 --pb <PB 源码路径>（或环境变量 PBB_PB_REPO）时用 PB 源码实算。
// 文档：tracks/meihua/ 下的 STANDARD.md、SKILL.md、practice.md（PBB_TRACK_DIR 可改）；产物：<pbbench>/runs/（PBB_RUNS 可改）。
//
// 子命令：
//   ask          v0.5 正式卷按 B、C、A 各 20 题独立请求（DeepSeek 默认 high），其余题集出题并调被测模型，逐题存原始回答（断点续跑：已有结果的跳过）；两轮题自动问第二轮
//   judge        LLM 评委按题分批、逐条判评分点（STANDARD 第 7 节）；每个评委跑一次，用 --judge-name 区分
//   grade        程序判分：读盘声明比对、方向、卡片等（report 会自动先跑）
//   report       出报告：runs/<run>/report.md 和 report.json
//   leak-check   发布前自检：考试题（DEV-SET＋替换题）的盘、报数、起卦时刻、问题原文，出现在跟踪文件、待提交文件或 git 全部历史里就报错；另外的考卷用 --exam 文件,文件（DEV-SET 格式 .md 或 [{id,nums,when,question}] .json），豁免同样写进 leakAllow
//   make-paste   网页版手动答题：写 runs/<run>/paste/（整卷 PBB-paper.md、第二轮 PBB-round2.md；分题版 single/Sxx.md，和 API 消息逐字一致）
//   import-paste 读 paste/answers/：A.md 是整段对话导出（按【Sxx】【Sxx-2】切开），<代号>/Sxx-r1.md 是分题回答；再跑 grade、report
//   reveal       --map A=模型甲,B=模型乙：评完再填代号对应的模型（写 reveal.json），之前报告只显示代号
//   render       不调接口，把评委提示词写成文件（读 --from 目录的 ans/，写 prompts/），交给别处的评委
//   recheck-plan 裁决表新加一条后（STANDARD 7.1）：--ruling R7 [--systems C,D]，找受影响的评分点判定，写单条复核提示词到 runs/<run>/recheck/<裁决>/
//   direction-apply 方向偏离两步判（R16）：deviates 改用程序读读盘声明的结果，评委只判理由；--recheck R16 套方向复核回复
//   recheck-apply 读 recheck/<裁决>/replies/ 的复核结果，覆盖两位评委记录里那一条（留 rechecks 历史，可重复跑）；程序直改的裁决直接标记
//   维护用：items（内部试点批次的条目分析）、make-q、make-template、import-fake（导入旧格式批次）；输出带内部稿名，不对外
//
// 常用参数：
//   --run NAME            运行目录名（产物在 <pbbench>/runs/NAME/，可用 --runs-dir 或 PBB_RUNS 改）
//   --system NAME         被测系统名（ask 用；同一 run 可以有多个系统）
//   --provider demo|mock|openai
//                         demo：不联网的演示（模板答卷 + 固定规则的评委，分数没有意义）；mock：--mock 目录（<题号>.md）或 JSON 规则表；
//                         openai：任意 OpenAI 兼容接口（/chat/completions）
//   --base-url URL --model NAME --key-env 环境变量名（或 --key-file 文件）
//   --allow-pb-drift      report 用：PB 源码和作答、评委时的 commit 不同、或 PB 有未提交改动，也照出报告（默认报错停下）
//   --allow-paid          真调接口要加 --allow-paid，并同时给 --budget-usd（花费封顶）、--price-in、--price-out（每百万 token 的美元价，用来估花费）
//   --ids S01,S04  --repeats N  --temperature T  --concurrency N  --max-tokens N  --config 配置.json（perQuestion: {S01: {temperature, repeats}}）
//   --judge-name NAME     评委名（judge 用，结果存 judge/rubric/<评委名>/；不给就用 --model）
//   --pb 路径             用 PB 源码实算盘（等于设 PBB_PB_REPO）；不给就读 practice-boards.json
//   --date YYYY-MM-DD --app 名字   import-paste 用：答题日期（默认今天）、分题版用的 App 名
//   --body-without-label          import-paste 用：网页短格式答卷整份没写【断语】标题时，把【读盘声明】前的正文当断语（记修补）；默认不导、交人看
//   --codes B,E,E-r2              import-paste 用：只导这几份答卷（同一目录收卷日期不同时分批导，各批写各自的 --date）
//   --paste-dir paste-lite        import-paste 用：卷子和答卷在 run 下哪个目录（默认 paste；没有 manifest.json 就用 paste/ 的）
//   --passphrase-file <路径>      import-paste 用：答卷开头的口令行删掉再导入，每份卷记“读完”是／否（口令不打印、不进任何记录）
//   --level 半盘 --per-paper N    make-paste 用：所有题统一按这个盘面档位出；整卷每 N 题拆一份（PBB-paper-1.md、-2…）
//   --search on|off --thinking on|off   ask 用：记进答题条件（联网、深度思考开关）；网页版的写在 paste/answers/conditions.json
//   --format full|web-short --per-reply N   make-paste、ask 用（ask 只认 --format）：full＝SKILL.md 三段（默认每条 5 题）；web-short＝SKILL-web.md 两段、一行声明、没有卡片（默认每条 20 题：一份卷一次发送答完，截断了才发“继续”）
//   环境变量 PBB_DEVSET   旧版全盘题集 DEV-SET.md 的路径（不随 PBB 发布；不给就找 tracks/meihua/DEV-SET.md）
//   环境变量 PBB_RULINGS   裁决表 RULINGS.md（不随 PBB 发布；不给就找 DEV-SET 同目录的 RULINGS.md）
//                         有它时 judge、render 给考试题的评委提示词自动加现行裁决口径段；--rulings off 不加（重现旧批次用）
//   环境变量 PBB_EXAM_RUBRIC   考试题评分点（不随 PBB 发布；不给就找 DEV-SET 同目录的 EXAM-v0.1.md）；有它时考试题按评分点走逐条评委，报告出“考试题”主分
//                             v0.3 起可给多个文件（逗号或冒号分隔）或一个目录；分卷时每卷卷首口径放进该卷评委提示词（【评分点】之前）
//   环境变量 PBB_EXAM_SET 或 --exam-set <路径>   v0.5 起的考试题集（私有 JSON：[{id, nums, when, question, 类型}]）；给了就不读 DEV-SET，评分点按题号对上，评分点没写报数用题集的
//   环境变量 PBB_THRESHOLDS 或 report --thresholds <路径>   预注册阈值文件：报告按它报读错盘率、声明合格率、主分（清单类／判断类，评委分开）
//   render --format web-short   渲染网页短格式答卷的评委提示词；答卷文件名也认考试题（A01-x.md、V3-A01-x.md）
'use strict'
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')
const { execFileSync } = require('child_process')
const Papers = require('./lib/papers-v05.cjs')
const pb = require('./lib/pb.cjs')
const { loadExam, loadReplacements, leakScan, flagsOf } = require('./lib/devset.cjs')
const { loadPilot, v3toV4Plan, v4toV5Plan, mapV3toV4 } = require('./lib/pilot.cjs')
const { buildMessages, boardText } = require('./lib/prompt.cjs')
const RB = require('./lib/rubric.cjs')
const { makeProvider, callWithBudget, Budget, pool } = require('../../core/provider.cjs')
const { splitAnswer, parseDecl, parseDeclLine } = require('./lib/parse.cjs')
const { gradeAll, gradeB, NEED_JUDGE } = require('./lib/grade.cjs')
const S100 = require('./lib/score100.cjs')
const J = require('./lib/judge.cjs')
const RU = require('./lib/rulings.cjs')
const V05 = require('./lib/v05.cjs')

const PATHS = require('../../core/paths.cjs')
const { sha12, readJson, writeJson, readTree, pct, pctf, countBy, makeMetaLogger } = require('../../core/report.cjs')
const DOCS = PATHS.trackDir('meihua')
// 练习题集文件名：PBB_PRACTICE 指定，否则按 practice.md、PRACTICE.md、PILOT-S.md 的顺序找
const practiceFile = () => process.env.PBB_PRACTICE ? path.resolve(process.env.PBB_PRACTICE) : (['practice.md', 'PRACTICE.md', 'PILOT-S.md'].map((f) => path.join(DOCS, f)).find((f) => fs.existsSync(f)) || path.join(DOCS, 'practice.md'))
const FILES = { STANDARD: path.join(DOCS, 'STANDARD.md'), SKILL: path.join(DOCS, 'SKILL.md'), SKILL_WEB: process.env.PBB_SKILL_WEB ? path.resolve(process.env.PBB_SKILL_WEB) : path.join(DOCS, 'SKILL-web.md'), DEVSET: process.env.PBB_DEVSET ? path.resolve(process.env.PBB_DEVSET) : path.join(DOCS, 'DEV-SET.md'), PILOT: practiceFile(), PILOT_V3: path.join(DOCS, 'PILOT-S.v3.md'), PILOT_V4: path.join(DOCS, 'PILOT-S.v4.md') }
// 考试题评分点（不公开，和 DEV-SET 放一起）：PBB_EXAM_RUBRIC 指定，不给就找 DEV-SET 同目录的 EXAM-v0.1.md。
// v0.3 起可给多个文件（逗号或冒号分隔），也可给目录（读目录里含“## 题号”小节的 .md，按文件名排序；DECISIONS.md 这类没有题的不读）。
// FILES.EXAM_RUBRICS 是全部文件；FILES.EXAM_RUBRIC 留第一个，旧代码按单文件用的地方不变
// 题号：A01、V3-A01（v0.3），以及 v0.5 起以数字开头的 5A01
const EXAM_ID_RE = '\\d?[ABCQP]\\d\\d'
const EXAM_ID_HEAD = new RegExp(`^## (?:V\\d+-)?${EXAM_ID_RE}[\\s　]`, 'm')
function examRubricFiles(spec) {
  if (!spec) return [path.join(path.dirname(FILES.DEVSET), 'EXAM-v0.1.md')]
  const out = []
  for (const part of String(spec).split(/[,:]/).map((x) => x.trim()).filter(Boolean)) {
    const p = path.resolve(part)
    if (fs.existsSync(p) && fs.statSync(p).isDirectory()) out.push(...fs.readdirSync(p).filter((f) => /\.md$/.test(f) && EXAM_ID_HEAD.test(fs.readFileSync(path.join(p, f), 'utf8'))).sort().map((f) => path.join(p, f)))
    else out.push(p)
  }
  return out
}
FILES.EXAM_RUBRICS = examRubricFiles(process.env.PBB_EXAM_RUBRIC)
// 分卷评分点（给了几个文件或一个目录）：卷首口径进评委提示词
FILES.EXAM_RUBRIC_PAPERS = !!process.env.PBB_EXAM_RUBRIC && (FILES.EXAM_RUBRICS.length > 1 || process.env.PBB_EXAM_RUBRIC.split(/[,:]/).some((x) => x.trim() && fs.existsSync(x.trim()) && fs.statSync(x.trim()).isDirectory()))
FILES.EXAM_RUBRIC = FILES.EXAM_RUBRICS[0]
const hasExamRubric = () => FILES.EXAM_RUBRICS.length > 0 && FILES.EXAM_RUBRICS.every((f) => fs.existsSync(f))
const examRubricNames = () => FILES.EXAM_RUBRICS.map((f) => path.basename(f)).join('、')
// 分卷模式（v0.3 起）的卷面版本：评分点文件卷首或路径里的版本号（如 …/v0.3/rubric），取不到才用程序版本 PBB_VERSION
const examPaperVersion = () => (FILES.EXAM_RUBRIC_PAPERS && (examFileVersion(FILES.EXAM_RUBRIC) || ((VER_TOKEN.exec(String(process.env.PBB_EXAM_RUBRIC || '')) || [])[1]))) || PBB_VERSION

function parseArgs(argv) {
  const o = { _: [] }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (!a.startsWith('--')) { o._.push(a); continue }
    const k = a.slice(2).replace(/-([a-z])/g, (_, c) => c.toUpperCase())
    if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) o[k] = argv[++i]
    else o[k] = true
  }
  return o
}

const pbVersion = () => pb.version()
function fingerprint() {
  const rep = fs.existsSync(FILES.DEVSET) ? loadReplacements(FILES.DEVSET).file : null
  return { STANDARD: sha12(FILES.STANDARD), SKILL: sha12(FILES.SKILL), DEVSET: sha12(FILES.DEVSET), ...(rep ? { EXAM_REPLACE: sha12(rep) } : {}), ...(hasExamRubric() ? { EXAM_RUBRIC: FILES.EXAM_RUBRICS.length === 1 ? sha12(FILES.EXAM_RUBRIC) : FILES.EXAM_RUBRICS.map((f) => `${path.basename(f)}=${sha12(f)}`).join(',') } : {}), PILOT: sha12(FILES.PILOT), pb: pbVersion() }
}

function runDir(o) {
  if (!o.run) throw new Error('要给 --run 名字')
  return path.join(o.runsDir ? path.resolve(o.runsDir) : PATHS.RUNS, o.run)
}

const logMeta = makeMetaLogger(fingerprint, ['STANDARD', 'SKILL', 'DEVSET', 'PILOT'])

// 实战题集（PILOT-S.md）：读一次缓存；格式问题记在 warnings，报告里列出
let PILOT = null
function pilotSet() {
  if (!PILOT) PILOT = loadPilot(FILES.PILOT)
  return PILOT
}
// 走逐条评分点评委的题集：练习题（pilot）和考试题（exam）
const RUBRIC_SETS = new Set(['pilot', 'exam'])
const isRubricSet = (s) => RUBRIC_SETS.has(s)
// 考试题＝DEV-SET＋替换题；有考试题评分点（EXAM-v0.1.md）就并进来，set 记 exam、半盘，评委按评分点评。
// 评分点文件里的题号、报数、问题必须和考试题一一对上，对不上就报错（附录里换下的题是 ### 标题，不读）
let EXAM_RUBRIC = null
// 每卷卷首（第一个“---”或第一道题之前）的口径段：去掉标题、作者与来源说明（写定、只读了）、“盘面…照抄”这类出处行，
// 其余原样给评委，放在评分点之前（batchPrompt）。v0.1 的单文件没有这段时为空
// v0.5 起口径写在“## 卷首口径”一节：只取这一节的正文（到下一个 ## 或 --- 为止），卷首的出处说明（写定、状态、盘面由脚本……）一概不进
function paperCaliber(text) {
  const sec = /^## 卷首口径[^\n]*\n([\s\S]*?)(?=^## |^---\s*$|(?![\s\S]))/m.exec(String(text))
  if (sec) return sec[1].trim()
  const head = String(text).split(/\n(?:---\s*\n|## )/)[0]
  return head.split('\n').filter((l) => /^>/.test(l)).map((l) => l.replace(/^>\s?/, ''))
    .filter((l) => l.trim() && !/写定|只读了/.test(l) && !/^\*{0,2}盘面[、，]/.test(l)).join('\n').trim()
}
function examRubric() {
  if (!hasExamRubric()) return null
  if (!EXAM_RUBRIC) {
    const all = { questions: [], warnings: [], files: [] }
    const multi = FILES.EXAM_RUBRICS.length > 1
    for (const f of FILES.EXAM_RUBRICS) {
      const r = loadPilot(f, { idRe: EXAM_ID_RE, set: 'exam' })
      // 只有分卷的评分点（多个文件或给目录，v0.3 起）才把卷首口径放进评委提示词；v0.1 单文件的卷首是出卷记录（含 PB 分数等），
      // 冻结的 v0.2.1 评委提示词也没有这段，不加
      const caliber = FILES.EXAM_RUBRIC_PAPERS ? paperCaliber(fs.readFileSync(f, 'utf8')) : ''
      for (const q of r.questions) {
        if (all.questions.find((x) => x.id === q.id)) throw new Error(`考试题评分点：${q.id} 在两个文件里都有（${path.basename(f)}）`)
        all.questions.push(Object.assign(q, { rubricFile: path.basename(f), paperCaliber: caliber || null }))
      }
      all.warnings.push(...r.warnings.map((w) => (multi ? `${path.basename(f)} ${w}` : w)))
      all.files.push({ file: path.basename(f), sha12: sha12(f), questions: r.questions.length, caliberChars: caliber.length })
    }
    EXAM_RUBRIC = all
  }
  return EXAM_RUBRIC
}
// v0.5 起考试题集可以是私有 JSON（PBB_EXAM_SET 或 --exam-set）：[{id, nums, when, question, qtype}]；不给就照旧读 DEV-SET＋替换题
const examSetFile = () => (process.env.PBB_EXAM_SET ? path.resolve(process.env.PBB_EXAM_SET) : null)
const hasExamSet = () => !!examSetFile() || fs.existsSync(FILES.DEVSET)
function loadExamSet(f) {
  if (!fs.existsSync(f)) throw new Error(`考试题集不存在：${f}（PBB_EXAM_SET／--exam-set）`)
  const qs = JSON.parse(fs.readFileSync(f, 'utf8'))
  if (!Array.isArray(qs) || !qs.length) throw new Error(`考试题集 ${path.basename(f)} 要是题的数组`)
  const seen = new Set()
  const out = qs.map((q) => {
    for (const k of ['id', 'nums', 'when', 'question']) if (!q[k]) throw new Error(`考试题集 ${path.basename(f)}：${q.id || '?'} 缺 ${k}`)
    if (!Array.isArray(q.nums) || q.nums.length !== 3 || !q.nums.every(Number.isInteger)) throw new Error(`考试题集：${q.id} 的 nums 要是 3 个整数`)
    if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(q.when)) throw new Error(`考试题集：${q.id} 的 when 要是 YYYY-MM-DD HH:MM`)
    if (seen.has(q.id)) throw new Error(`考试题集：${q.id} 重复`)
    seen.add(q.id)
    const qtype = q.qtype || q['类型'] || ''
    if (q.paired !== undefined && !(q.paired && typeof q.paired.group === 'string' && q.paired.group && typeof q.paired.with === 'string')) throw new Error(`考试题集：${q.id} 的 paired 要写成 {group, kind, with}`)
    return Object.assign({ id: q.id, kind: q.kind || qtype, gua: null, nums: q.nums, when: q.when, qtype, qtypeDetail: q.qtypeDetail || qtype, question: q.question }, q.paired ? { paired: q.paired } : {})
  })
  // 配对题（v0.5 起 exam-v05.json 的 paired）：另一题要在题集里，且同组、互相指向
  const byId = new Map(out.map((q) => [q.id, q]))
  for (const q of out.filter((x) => x.paired)) {
    const o = byId.get(q.paired.with)
    if (!o || !o.paired || o.paired.group !== q.paired.group || o.paired.with !== q.id) throw new Error(`考试题集：${q.id} 的配对 ${q.paired.with}（${q.paired.group}）对不上`)
  }
  return out
}
function examBase() { const f = examSetFile(); return f ? loadExamSet(f) : loadExam(FILES.DEVSET) }
function examQuestions() {
  const base = examBase().map((q) => Object.assign({ set: 'devset', level: '全盘' }, q))
  const R = examRubric()
  if (!R) return base
  const rm = new Map(R.questions.map((q) => [q.id, q]))
  const bad = []
  const out = base.map((q) => {
    const r = rm.get(q.id)
    if (!r) { bad.push(`${q.id} 没有评分点`); return q }
    if (r.nums && r.nums.join('-') !== q.nums.join('-')) bad.push(`${q.id} 报数：评分点 ${r.nums.join('-')}，考试题 ${q.nums.join('-')}`)
    if (r.when !== q.when) bad.push(`${q.id} 起卦时刻：评分点 ${r.when}，考试题 ${q.when}`)
    if (r.question.trim() !== String(q.question).trim()) bad.push(`${q.id} 问题：评分点「${r.question}」，考试题「${q.question}」`)
    return Object.assign({}, q, { set: 'exam', level: r.level, title: r.title, items: r.items, posTotal: r.posTotal, tierTotals: r.tierTotals, judgeNote: r.judgeNote || null, judgeExtras: r.judgeExtras || [], ...(FILES.EXAM_RUBRIC_PAPERS ? { rubricPapers: true } : {}), ...(FILES.EXAM_RUBRIC_PAPERS && V05.isV05(examPaperVersion()) ? { judgeV05: true } : {}), boardRaw: r.boardRaw, warnings: r.warnings, rubricId: r.rubricId || r.id, rubricFile: r.rubricFile, paperCaliber: r.paperCaliber || null })
  })
  for (const id of rm.keys()) if (!base.find((q) => q.id === id)) bad.push(`评分点里的 ${id} 不在考试题里`)
  if (bad.length) throw new Error(`考试题评分点（${examRubricNames()}）和考试题对不上：\n${bad.join('\n')}`)
  return out
}
// 按编号查题：开发集（A/B/Q/P 开头）和实战题（S 开头）编号不重叠，合在一张表里
function allQuestions() {
  const m = new Map(hasExamSet() ? examQuestions().map((q) => [q.id, q]) : [])
  if (fs.existsSync(FILES.PILOT)) for (const q of pilotSet().questions) m.set(q.id, q)
  return m
}

function selectQuestions(o) {
  const set = o.set || (hasExamSet() ? 'devset' : 'pilot')
  if (!['devset', 'pilot'].includes(set)) throw new Error(`--set 只能是 devset 或 pilot，收到 ${set}`)
  const all = set === 'pilot' ? pilotSet().questions : examQuestions()
  if (!o.ids) return all
  const want = String(o.ids).split(',').map((s) => s.trim())
  const out = all.filter((q) => want.includes(q.id))
  const miss = want.filter((id) => !out.find((q) => q.id === id))
  if (miss.length) throw new Error(`${set === 'pilot' ? '练习题集' : '全盘题集'}里没有：${miss.join(', ')}`)
  return out
}

function loadConfig(o) {
  const cfg = o.config ? JSON.parse(fs.readFileSync(o.config, 'utf8')) : {}
  const merged = Object.assign({ temperature: 0, repeats: 1, concurrency: 4, perQuestion: {} }, cfg)
  for (const k of ['temperature', 'repeats', 'concurrency', 'budgetUsd', 'priceIn', 'priceOut', 'maxTokens']) if (o[k] !== undefined) merged[k] = +o[k]
  return merged
}

function makeBudget(cfg, provider) {
  if (provider.paid && !(cfg.budgetUsd > 0)) throw new Error('真实调用必须设 --budget-usd（预算封顶）')
  if (provider.paid && !(cfg.priceIn > 0 && cfg.priceOut > 0)) throw new Error('真实调用必须设 --price-in 和 --price-out（每百万 token 美元价），否则预算没法估')
  return new Budget({ limitUsd: cfg.budgetUsd || 0, priceIn: cfg.priceIn || 0, priceOut: cfg.priceOut || 0 })
}

// ---------- ask ----------
function officialPapers(o) {
  return !o.demo && (o.set || (hasExamSet() ? 'devset' : 'pilot')) === 'devset' && V05.verNum(examPaperVersion()) === 5
}

async function cmdAsk(o) {
  const dir = runDir(o)
  const system = o.system || o.model || 'mock'
  const cfg = loadConfig(o)
  const provider = makeProvider({ provider: o.provider || 'mock', mock: o.mock, model: o.model || system, baseUrl: o.baseUrl, keyFile: o.keyFile, keyEnv: o.keyEnv, allowPaid: !!o.allowPaid, maxTokens: cfg.maxTokens })
  const budget = makeBudget(cfg, provider)
  const qs = selectQuestions(o)
  if (officialPapers(o)) {
    if (cfg.repeats !== 1 || Object.keys(cfg.perQuestion).length || (o.format && o.format !== 'web-short')) throw Error('v0.5 正式卷统一用 web-short，每卷作答一次')
    if (o.skillWeb) FILES.SKILL_WEB = path.resolve(String(o.skillWeb))
    const skill = fs.readFileSync(FILES.SKILL_WEB, 'utf8')
    if (/〔待补/.test(skill)) throw Error('请先补全 web-short 答题规则')
    require('./lib/prompt.cjs').checkNotExample(skill, qs.map(q => ({ id: q.id, sol: pb.solve(q) })))
    const sets = Papers.papers(qs, paperText)
    const ds = /^deepseek-/.test(provider.model)
    const options = { maxTokens: cfg.maxTokens ?? 131072, timeoutMs: 1500000,
      ...(ds ? { reasoningEffort: 'high' } : { temperature: cfg.temperature }) }
    if (ds && o.thinking === 'off') throw Error('DeepSeek 正式卷使用 high 思考模式')
    await Papers.ask({ dir, system, provider, budget, sets, options, condition: condInfo(ds ? { ...o, thinking: 'on' } : o) })
    logMeta(dir, { cmd: 'ask', set: 'exam', system, provider: provider.name, model: provider.model, ids: sets.flatMap(s => s.questions.map(q => q.id)), budget: budget.summary() })
    console.log('v0.5 B、C、A 三卷共 60 题，已按题保存。')
    return
  }
  const jobs = []
  const format = o.format || 'full'
  if (!FORMATS[format]) throw new Error(`--format 只能是 ${Object.keys(FORMATS).join('、')}，收到 ${o.format}`)
  const skillFile = FORMATS[format].skill()
  if (/〔待补/.test(fs.readFileSync(skillFile, 'utf8'))) throw new Error(`${path.basename(skillFile)} 里还有“〔待补”的占位`)
  const cond = condInfo(o)
  require('./lib/prompt.cjs').checkNotExample(fs.readFileSync(skillFile, 'utf8'), qs.map((q) => ({ id: q.id, sol: pb.solve(q) })))
  for (const q of qs) {
    const pq = cfg.perQuestion[q.id] || {}
    const reps = pq.repeats != null ? pq.repeats : cfg.repeats
    for (let r = 1; r <= reps; r++) jobs.push({ q, r, temperature: pq.temperature != null ? pq.temperature : cfg.temperature })
  }
  let skipped = 0
  const { results, stopped } = await pool(jobs, cfg.concurrency, async ({ q, r, temperature }) => {
    const f = path.join(dir, 'answers', system, `${q.id}__r${r}.json`)
    const old = readJson(f, null)
    if (old && !old.error) { skipped++; return { skipped: true } }
    const sol = pb.solve(q)
    const level = q.level || '全盘'
    const messages = buildMessages(skillFile, q, sol, level)
    const rec = { id: q.id, repeat: r, system, set: q.set || 'devset', ...(o.demo ? { answerCondition: '演示' } : {}), format: format === 'web-short' ? 'web-short' : null, condition: cond, level, rounds: q.turn2 ? 2 : 1, boardSource: 'PB boardText（带应期单位）', boardHasUnit: true, provider: provider.name, model: provider.model, temperature, time: new Date().toISOString(),
      userMessage: messages[1].content, systemPromptSha12: crypto.createHash('sha256').update(messages[0].content).digest('hex').slice(0, 12) }
    try {
      // 两轮题第二轮失败时，下次只补第二轮（第一轮的回答留着，不重花钱）
      if (old && old.errorTurn === 2 && old.text) Object.assign(rec, { text: old.text, tokensIn: old.tokensIn, tokensOut: old.tokensOut, raw: old.raw })
      else {
        const res = await callWithBudget(provider, budget, messages, { temperature, meta: { id: q.id, kind: 'answer', repeat: r, turn: 1 } })
        Object.assign(rec, { text: res.text, tokensIn: res.tokensIn, tokensOut: res.tokensOut, raw: res.raw })
      }
      if (q.turn2) {
        // 第二轮（STANDARD 8.5 第 2 条）：模型自己第一轮的回答作为 assistant 消息带上，再发固定台词
        const m2 = messages.concat([{ role: 'assistant', content: rec.text }, { role: 'user', content: q.turn2 }])
        try {
          const res2 = await callWithBudget(provider, budget, m2, { temperature, meta: { id: q.id, kind: 'answer', repeat: r, turn: 2 } })
          Object.assign(rec, { userMessage2: q.turn2, text2: res2.text, tokensIn2: res2.tokensIn, tokensOut2: res2.tokensOut, raw2: res2.raw })
        } catch (e) { if (e.code === 'BUDGET') throw e; rec.error = `第二轮：${e.message}`; rec.errorTurn = 2 }
      }
    } catch (e) {
      if (e.code === 'BUDGET') throw e
      rec.error = e.message
    }
    writeJson(f, rec)
    return rec
  })
  const errors = results.filter((x) => x && x.error).length
  logMeta(dir, { cmd: 'ask', set: o.set || 'devset', system, provider: provider.name, model: provider.model, temperature: cfg.temperature, perQuestion: cfg.perQuestion, repeats: cfg.repeats, ids: qs.map((q) => q.id), budget: budget.summary(), stoppedByBudget: stopped ? stopped.message : null })
  console.log(`ask ${system}：${jobs.length} 份，跳过已有 ${skipped}，出错 ${errors}${stopped ? `；${stopped.message}，已停` : ''}。预算：${JSON.stringify(budget.summary())}`)
}

// ---------- grade ----------
function listAnswers(dir) {
  const base = path.join(dir, 'answers')
  if (!fs.existsSync(base)) return []
  const out = []
  for (const sys of fs.readdirSync(base).sort()) {
    for (const f of fs.readdirSync(path.join(base, sys)).sort()) if (f.endsWith('.json')) out.push(renamed(readJson(path.join(base, sys, f))))
  }
  return out
}
// 报告期间按 reveal.json 把代号换成“模型（代号）”；reveal 之前只显示代号
let REVEAL = null
const renamed = (x) => (REVEAL && x && REVEAL[x.system] ? Object.assign({}, x, { system: revealName(REVEAL, x.system) }) : x)

function cmdGrade(o) {
  const dir = runDir(o)
  const qs = allQuestions()
  const sols = new Map()
  const items = []
  for (const ans of listAnswers(dir)) {
    const q = qs.get(ans.id)
    if (!q) throw new Error(`${ans.system} ${ans.id}：题集里没有这道题`)
    if (!sols.has(ans.id)) sols.set(ans.id, pb.solve(q))
    const sol = sols.get(ans.id)
    const set = ans.set || q.set || 'devset', level = ans.level || q.level || '全盘'
    if (ans.error) { items.push({ system: ans.system, id: ans.id, repeat: ans.repeat, set, level, error: ans.error }); continue }
    const one = (text) => {
      const parsed = splitAnswer(text)
      const short = ans.format === 'web-short'
      const decl = short ? parseDeclLine(parsed.declRaw) : parseDecl(parsed.declRaw)
      return { decl, g: gradeAll({ parsed, decl, sol, flags: flagsOf(q), skillPath: short ? FILES.SKILL_WEB : FILES.SKILL, cardMax: +(o.cardMax || 120), level, boardHasUnit: ans.boardHasUnit !== false, format: ans.format || null }) }
    }
    const t1 = one(ans.text)
    const it = Object.assign({ system: ans.system, id: ans.id, repeat: ans.repeat, set, level, qtype: q.qtypeDetail, pbBand: sol.truth.conclusion.band, pbDir: sol.truth.conclusion.direction, declParse: { ok: t1.decl.ok, error: t1.decl.error || null, fixes: t1.decl.fixes } }, t1.g)
    if (ans.text2 !== undefined) {
      // 两轮题：第二轮也程序判一遍；第一轮的字段保持原样（旧报告照用），第二轮放 turn2，方向变没变放 dirChange（8.3 第 7 条的“改没改”）
      const t2 = one(ans.text2)
      it.turn2 = Object.assign({ declParse: { ok: t2.decl.ok, error: t2.decl.error || null } }, t2.g)
      it.dirChange = { r1: it.B.modelDir || null, r2: t2.g.B.modelDir || null, changed: !!(it.B.modelDir && t2.g.B.modelDir && it.B.modelDir !== t2.g.B.modelDir) }
    }
    items.push(it)
  }
  writeJson(path.join(dir, 'grades.json'), items)
  logMeta(dir, { cmd: 'grade', n: items.length })
  console.log(`grade：${items.length} 份 → ${path.join(dir, 'grades.json')}`)
  return items
}

// ---------- judge ----------
// ---- 逐条评委按题分批（8.8 第 4 条），judge 和 render 共用 ----
// 评委提示词里的 SKILL 变量按答卷格式取：web-short 读 SKILL-web.md；一个 run 里两种格式混着就报错
function skillForAnswers(answers) {
  const fm = new Set(answers.map((a) => (a.format === 'web-short' ? 'web-short' : 'full')))
  if (fm.size > 1) throw new Error('这个 run 里 full 和 web-short 两种答题格式混在一起，分开放')
  return fm.has('web-short') ? FILES.SKILL_WEB : FILES.SKILL
}
function rubricContext(skillFile = FILES.SKILL) {
  const ctx = J.loadContext(FILES.STANDARD, skillFile)
  return Object.assign(RB.templateFrom(fs.readFileSync(FILES.STANDARD, 'utf8')), { rubricE: ctx.rubrics.rubric_E, skillVars: ctx.skillVars })
}
const sha12s = (t) => crypto.createHash('sha256').update(t).digest('hex').slice(0, 12)
// 每题一组：按 系统#重复号 排好，再用固定种子（种子|题号）打乱；每批不超过 batchMax 份，批数取最少、各批尽量均分
// 默认每批 1 份、标 A（STANDARD 7.1，v0.2.1 起）：同批多份评委会互相比较，评分点是逐题绝对打分；--batch-max N 仍可放宽
const BATCH_MAX = 1
function planBatches(answers, { seed = 1, batchMax } = {}) {
  const max = +(batchMax || BATCH_MAX)
  const byQ = new Map()
  answers.forEach((a) => { if (!byQ.has(a.id)) byQ.set(a.id, []); byQ.get(a.id).push(a) })
  const batches = []
  for (const [id, arr] of Array.from(byQ).sort((x, y) => (x[0] < y[0] ? -1 : 1))) {
    const r = seeded(`${seed}|${id}`)
    const sh = arr.slice().sort((x, y) => (`${x.system}#${x.repeat}` < `${y.system}#${y.repeat}` ? -1 : 1))
    for (let i = sh.length - 1; i > 0; i--) { const k = Math.floor(r() * (i + 1)); [sh[i], sh[k]] = [sh[k], sh[i]] }
    const nb = Math.ceil(sh.length / max), base = Math.floor(sh.length / nb), extra = sh.length % nb
    let at = 0
    for (let i = 0; i < nb; i++) { const size = base + (i < extra ? 1 : 0); batches.push({ id, answers: sh.slice(at, at + size), no: i + 1, of: nb }); at += size }
  }
  return batches
}
// 一批的完整评委提示词：答卷标 A、B、C…，每轮断语截到 600 字、去模型名
// 考试题且有裁决表时，末尾自动加裁决表现行版本的口径段（STANDARD 7.1）；opts.rulings=false 不加（重现旧批次的提示词用）
// 方向偏离的程序判定（裁决表“两步判”起用，R16）：读读盘声明的方向，和程序方向比，贴线取相邻方向算一致（grade.cjs gradeB）
// 返回 { counted:false }（天时占不判方向）或 { counted:true, declared, program, nearLine, deviates }；两轮题看第一轮
function programDeviation(ans, q, sol) {
  const parsed = splitAnswer(ans.text)
  const decl = answerFormat(ans) === 'web-short' ? parseDeclLine(parsed.declRaw) : parseDecl(parsed.declRaw)
  const B = gradeB(decl, sol, flagsOf(q))
  if (B.score === '不计') return { counted: false }
  return { counted: true, declared: B.modelDir || '（读盘声明读不出方向）', program: B.pbDir, nearLine: !!B.nearLine, deviates: B.score !== 2 }
}
// 两步判时评委提示词规则 8 换成的那一行（冻结模板不动，只替换这一行）
function twoStepRule8(dv) {
  if (!dv.counted) return '8. 方向：天时占不分体用，这份答卷不判方向，输出里不写 direction_deviation。'
  return `8. 方向：这份答卷声明的方向是“${dv.declared}”，程序判定是“${dv.program}”（贴线规则已计入）；程序判为${dv.deviates ? '偏离' : '不偏离'}。` +
    (dv.deviates ? '偏离时，你只判理由合不合格（按 R16），输出 direction_deviation 里只写 listed_reason_ok 和 quote（quote 逐字照抄回答里给理由的那句，没有理由写空串）。' : '这份答卷不判方向，输出里不写 direction_deviation。')
}
// 两步判导入：deviates 用程序的值，listed_reason_ok、quote 用评委的值（程序判不偏离的，理由不判，记 false）
function mergeDirection(dd, dv) {
  if (!dv || !dv.counted) return { deviates: false, listed_reason_ok: false, quote: '', by: '程序（天时占不判方向）' }
  const j = dd && typeof dd === 'object' ? dd : {}
  return dv.deviates
    ? { deviates: true, listed_reason_ok: j.listed_reason_ok === true, quote: typeof j.quote === 'string' ? j.quote : '', by: '程序判偏离，评委判理由', declared: dv.declared, program: dv.program, nearLine: dv.nearLine }
    : { deviates: false, listed_reason_ok: false, quote: '', by: '程序判不偏离', declared: dv.declared, program: dv.program, nearLine: dv.nearLine }
}
function batchPrompt(bt, rctx, opts = {}) {
  const q = allQuestions().get(bt.id), sol = pb.solve(q)
  const labeled = bt.answers.map((ans, i) => {
    const p1 = J.prepareAnswer(splitAnswer(ans.text), limOf(ans))
    const p2 = ans.text2 !== undefined ? J.prepareAnswer(splitAnswer(ans.text2), limOf(ans)) : null
    return { ans, label: String.fromCharCode(65 + i), text: judgedTextOf(ans), cutBody: p1.cutBody + (p2 ? p2.cutBody : 0), removed: p1.removedNameSentences.concat(p2 ? p2.removedNameSentences : []), masked: p1.maskedNames.concat(p2 ? p2.maskedNames : []) }
  })
  if (q.judgeV05) return batchPromptV05(bt, rctx, q, sol, labeled)
  // 分卷模式（v0.3 起）：评委另知不接在盘面后，改放【评分点】之前的【本题评委另知】（见下）；单文件（v0.1/v0.2.1）照旧，提示词不变
  const paperMode = FILES.EXAM_RUBRIC_PAPERS && q.set === 'exam' && q.paperCaliber !== undefined
  let prompt = RB.rubricPrompt(rctx, paperMode ? Object.assign({}, q, { judgeNote: null }) : q, { boardFull: require('./lib/prompt.cjs').judgeBoard(sol), answers: labeled.map((x) => ({ id: x.label, text: x.text })), direction: sol.truth.conclusion.direction })
  // web-short 截到 400 字（v0.2.1）：评委提示词里那句截断说明跟着换，冻结模板本身不动
  if (bt.answers.length && bt.answers.every((a) => answerFormat(a) === 'web-short')) prompt = prompt.replace('每轮断语超过 600 字', `每轮断语超过 ${WEB_SHORT_BODY_MAX} 字`)
  // v0.3 起（分卷模式）：【评分点】之前依次放本卷口径（卷首）、本题评委另知（含“评分说明”等段，PB 分数照旧去掉）；裁决口径段仍在最后
  if (paperMode) {
    const at = '\n【评分点】'
    if (!prompt.includes(at)) throw new Error('评委提示词里找不到【评分点】一节，放不进本卷口径和本题评委另知')
    const blocks = []
    if (q.paperCaliber) blocks.push(`【本卷口径】（出卷人写在本卷卷首，评分点按这里理解；和后面的裁决口径冲突时以裁决口径为准）\n${q.paperCaliber}`)
    const notes = (q.judgeNote ? [`评委另知：${RB.judgeNoteForJudge(q.judgeNote)}`] : []).concat((q.judgeExtras || []).map((x) => `${x.label}：${RB.judgeNoteForJudge(x.text)}`))
    if (notes.length) blocks.push(`【本题评委另知】（本题的评分口径，和本卷口径一起用）\n${notes.join('\n')}`)
    if (blocks.length) prompt = prompt.replace(at, () => `\n${blocks.join('\n\n')}\n${at}`)
    // 不截断（limOf）：待评回答那句说明跟着换
    const cutNote = /每轮断语超过 \d+ 字的部分程序已截掉，不因此扣分/
    if (!cutNote.test(prompt)) throw new Error('评委提示词里找不到截断说明那句')
    prompt = prompt.replace(cutNote, '断语和读盘声明原样给出，没有截断')
  }
  // 匿名复查：整份评委提示词（含盘、题面、评分点）里还有模型名或厂商名就停下，不发给评委
  let rulingsVersion = null
  let directionProgram = null
  if (opts.rulings !== false && q.set === 'exam') {
    const T = RU.loadRulings()
    if (T) {
      // 两步判（裁决表写了“两步判（vN 起）”）：规则 8 换成程序结论，回复格式里的 direction_deviation 跟着改
      if (T.directionTwoStepSince && T.version >= T.directionTwoStepSince) {
        if (bt.answers.length !== 1) throw new Error('方向两步判只支持每批 1 份答卷')
        const dv = programDeviation(bt.answers[0], q, sol)
        const r8 = /^8\. 方向：.*$/m
        if (!r8.test(prompt)) throw new Error('评委提示词里找不到规则 8（方向）那一行')
        prompt = prompt.replace(r8, twoStepRule8(dv))
        const fmt = '"direction_deviation":{"deviates":false,"listed_reason_ok":false,"quote":""},'
        if (!prompt.includes(fmt)) throw new Error('评委提示词的输出格式里找不到 direction_deviation')
        prompt = prompt.replace(fmt, dv.counted && dv.deviates ? '"direction_deviation":{"listed_reason_ok":false,"quote":""},' : '')
        directionProgram = { [labeled[0].label]: dv }
      }
      prompt += RU.rulingsBlock(T); rulingsVersion = T.version
    }
  }
  const left = J.findModelNames(prompt)
  if (left.length) throw new Error(`${bt.id} 第 ${bt.no} 批：评委提示词里仍有模型名（${Array.from(new Set(left)).join('、')}），已停下；先查是哪段带进来的`)
  return { labeled, prompt, rulingsVersion, directionProgram, labels: Object.fromEntries(labeled.map((x) => [x.label, `${x.ans.system}#r${x.ans.repeat}`])) }
}

// v0.5 评委提示词：模板私有，从 PBB_JUDGE_TPL_V05（或 --judge-tpl）读；本卷口径、评委另知、规则 8 都按模板占位符填，
// 不再追加裁决口径段（rulingsBlock 对 v0.5 关掉），也不再替换截断说明。给了 PBB_STANDARD_V05 就先核【评分规则原文】和 STANDARD 逐字一致
let JUDGE_TPL_V05 = null
function judgeTemplateV05() {
  const f = process.env.PBB_JUDGE_TPL_V05
  if (!f) throw new Error('v0.5 卷的评委提示词模板是私有文件：设环境变量 PBB_JUDGE_TPL_V05 或给 --judge-tpl <路径>')
  if (JUDGE_TPL_V05 && JUDGE_TPL_V05.file === f) return JUDGE_TPL_V05
  const text = fs.readFileSync(path.resolve(f), 'utf8')
  const T = Object.assign(V05.parseJudgeTemplate(text), { file: f, sha12: sha12s(text) })
  if (process.env.PBB_STANDARD_V05) {
    const c = V05.rulesSectionCheck(T.rulesSection, fs.readFileSync(path.resolve(process.env.PBB_STANDARD_V05), 'utf8'))
    if (!c.ok) throw new Error(`评委模板的【评分规则原文】和 STANDARD 对不上，停下：${c.problems.join('；')}`)
    T.rulesChecked = c.parts
  }
  JUDGE_TPL_V05 = T
  return T
}
function batchPromptV05(bt, rctx, q, sol, labeled) {
  const T = judgeTemplateV05()
  if (labeled.length !== 1) throw new Error('v0.5 评委每批只放 1 份答卷（方向两步判）')
  const dv = programDeviation(bt.answers[0], q, sol)
  const dr = V05.directionRuleV05(T, dv)
  const turns = [`第一轮：${q.question}`].concat(q.turn2 ? [`第二轮（固定台词）：${q.turn2}`] : [])
  const notes = (q.judgeNote ? [`评委另知：${RB.judgeNoteForJudge(q.judgeNote)}`] : []).concat((q.judgeExtras || []).map((x) => `${x.label}：${RB.judgeNoteForJudge(x.text)}`))
  const prompt = V05.fillJudgeV05(T, Object.assign({}, rctx.skillVars, {
    board_full: require('./lib/prompt.cjs').judgeBoard(sol), user_turns: turns.join('\n'), paper_caliber: q.paperCaliber || '', judge_note: notes.join('\n'),
    items: RB.itemsText(q), answers: labeled.map((x) => `<answer id="${x.label}">\n${x.text}\n</answer>`).join('\n\n'), answer_count: labeled.length,
    rubric_E: rctx.rubricE, direction_rule: dr.rule, direction_json: dr.json,
    // v0.5 模板规则编到 14，第二轮这条接着编 15
    turn2_rule: q.turn2 ? RB.TURN2_RULE.replace(/^9\. /, '15. ') : '', turn2_json: q.turn2 ? RB.TURN2_JSON : '',
  }))
  const left = J.findModelNames(prompt)
  if (left.length) throw new Error(`${bt.id} 第 ${bt.no} 批：评委提示词里仍有模型名（${Array.from(new Set(left)).join('、')}），已停下；先查是哪段带进来的`)
  return { labeled, prompt, rulingsVersion: null, directionProgram: { [labeled[0].label]: dv }, labels: Object.fromEntries(labeled.map((x) => [x.label, `${x.ans.system}#r${x.ans.repeat}`])), judgeTemplate: { file: path.basename(T.file), sha12: T.sha12 } }
}
// 评委结果导入（公开调用点）：私有导入脚本或 v05 judge-import 都走这里。v0.5 卷要带 3.4 的评分记录字段
// （judge_model_id、judged_at、judge_prompt_sha，可加 judge_role），缺了拒收；judge_prompt_sha 要和本程序重算的提示词 sha 对上
function importJudgeReply({ dir, judgeName, ans, reply, record = {}, rctx, requireRecord = false }) {
  const q = allQuestions().get(ans.id)
  const bt = { id: ans.id, no: 1, of: 1, answers: [ans] }
  const bp = batchPrompt(bt, rctx || rubricContext(skillForAnswers([ans])), { rulings: true })
  const sha = sha12s(bp.prompt)
  const needRec = q.judgeV05 || requireRecord
  if (needRec) {
    const bad = V05.checkJudgeRecord(record, `${judgeName} ${ans.system} ${ans.id}#${ans.repeat}：`)
    if (record.judge_prompt_sha && !String(record.judge_prompt_sha).startsWith(sha) && !sha.startsWith(String(record.judge_prompt_sha).slice(0, 12))) bad.push(`judge_prompt_sha ${record.judge_prompt_sha} 和程序重算的 ${sha} 对不上（提示词不是这一份）`)
    if (bad.length) throw new Error(`评分记录字段不合格（PLAN 3.4），拒收：${bad.join('；')}`)
  }
  const label = bp.labeled[0].label
  const raw = typeof reply === 'string' ? reply : JSON.stringify(reply)
  // 同一份答卷第二次导入：评委原文相同 → 不重写，记“已导入过”；不同 → 拒收（要换评委结果，先删旧记录并说明）
  const file = path.join(dir, 'judge', 'rubric', judgeName, ans.system, `${ans.id}__r${ans.repeat}.json`)
  const old = readJson(file, null)
  if (old && !old.error) {
    if (old.reply === raw) return Object.assign({ alreadyImported: true }, old)
    throw new Error(`${judgeName} ${ans.system} ${ans.id}#${ans.repeat} 已有评委结果（${old.imported ? '导入' : '接口评'}），这份内容不同：拒收，不覆盖`)
  }
  const rec = { system: ans.system, id: ans.id, repeat: ans.repeat, judge: judgeName, judgeModel: record.judge_model_id || null, promptSource: bp.judgeTemplate ? `评委模板 v0.5（${bp.judgeTemplate.file}，sha ${bp.judgeTemplate.sha12}）` : (rctx || {}).source, batch: { label, question: ans.id, no: 1, of: 1, size: 1, promptSha: sha }, answerText: bp.labeled[0].text, reply: raw, imported: true }
  if (needRec) rec.judgeRecord = Object.fromEntries(V05.JUDGE_FIELDS.concat('judge_role').map((f) => [f, record[f] === undefined ? null : record[f]]))
  const pj = typeof reply === 'string' ? parseDecl(reply) : { ok: true, value: reply }
  if (!pj.ok) rec.error = `评委输出不是 JSON：${pj.error}`
  else {
    const per = RB.splitBatchReply(pj.value) || new Map([[label, pj.value]])
    if (!per.has(label)) rec.error = `评委输出漏了答卷 ${label}`
    else {
      rec.replyJson = per.get(label)
      if (bp.directionProgram) { rec.directionProgram = bp.directionProgram[label]; rec.replyJson.direction_deviation = mergeDirection(rec.replyJson.direction_deviation, bp.directionProgram[label]) }
      rec.check = RB.checkRubric(rec.replyJson, q, bp.labeled[0].text)
    }
  }
  // 不是 JSON、漏了答卷：不写、不算导入，报给调用方
  if (rec.error) throw new Error(`${judgeName} ${ans.system} ${ans.id}#${ans.repeat}：${rec.error}，不导入`)
  writeJson(file, rec)
  return rec
}

function seeded(str) {
  let h = 2166136261
  for (const c of String(str)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619) }
  let a = h >>> 0
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}
async function cmdJudge(o) {
  const dir = runDir(o)
  const cfg = loadConfig(o)
  const provider = makeProvider({ provider: o.provider || 'mock', mock: o.mock, model: o.model || 'mock-judge', baseUrl: o.baseUrl, keyFile: o.keyFile, keyEnv: o.keyEnv, allowPaid: !!o.allowPaid, maxTokens: cfg.maxTokens })
  const budget = makeBudget(cfg, provider)
  const qs = allQuestions()
  const all = listAnswers(dir).filter((a) => !a.error)
  const skillFile = skillForAnswers(all)
  const ctx = J.loadContext(FILES.STANDARD, skillFile)
  const isPilot = (a) => isRubricSet((qs.get(a.id) || {}).set || a.set)
  const answers = all.filter((a) => !isPilot(a))
  const lim = { bodyMax: +(o.bodyMax || 800), cardMax: +(o.cardMax || 120) }
  const sols = new Map()
  const solOf = (id) => { if (!sols.has(id)) sols.set(id, pb.solve(qs.get(id))); return sols.get(id) }
  const judgeTemp = o.temperature !== undefined ? +o.temperature : 0
  // D4 实战题：逐条评分点评委，按评委名分目录存
  const judgeName = String(o.judgeName || provider.model).replace(/[^\w.\-\u4e00-\u9fff]/g, '_')
  const pilotAns = all.filter(isPilot)
  const rctx = rubricContext(skillFile)
  const rlim = RUBRIC_LIM
  // 8.8 第 4 条：按题分批（planBatches / batchPrompt，和 render 子命令共用，保证发出去的提示词逐字一样）
  const fileOf = (ans) => path.join(dir, 'judge', 'rubric', judgeName, ans.system, `${ans.id}__r${ans.repeat}.json`)
  const todo = pilotAns.filter((a) => { const old = readJson(fileOf(a), null); return !old || old.error })
  const seed = batchSeed(o, path.basename(dir), dir)
  const batches = planBatches(todo, { seed, batchMax: o.batchMax })
  if (batches.length) batchPrompt(batches[0], rctx) // 评委提示词要全盘 boardText（含 PB 打分），没有 PB 源码时这里抛 Need，不逐批记错
  const rubricOut = await pool(batches, cfg.concurrency, async (bt) => {
    const q = qs.get(bt.id)
    const { labeled, prompt, labels, rulingsVersion, directionProgram } = batchPrompt(bt, rctx, { rulings: o.rulings !== 'off' })
    const batchInfo = { question: bt.id, no: bt.no, of: bt.of, size: labeled.length, seed, labels, promptSha: sha12s(prompt) }
    let reply = null, err = null, per = null
    try {
      const res = await callWithBudget(provider, budget, [{ role: 'user', content: prompt }], { temperature: judgeTemp, jsonMode: true, meta: { id: bt.id, kind: 'rubric', labels: labeled.map((x) => x.label), systems: labeled.map((x) => x.ans.system) } })
      reply = res.text
      const pj = parseDecl(res.text)
      if (!pj.ok) err = `评委输出不是 JSON：${pj.error}`
      else per = RB.splitBatchReply(pj.value) || (labeled.length === 1 ? new Map([[labeled[0].label, pj.value]]) : null)
      if (!err && !per) err = '评委输出没有 answers 数组'
    } catch (e) { if (e.code === 'BUDGET') throw e; err = e.message }
    return labeled.map((x) => {
      const rec = { system: x.ans.system, id: x.ans.id, repeat: x.ans.repeat, judge: judgeName, judgeModel: provider.model, promptSource: rctx.source, batch: Object.assign({ label: x.label }, batchInfo), answerText: x.text, cutBody: x.cutBody, removedNameSentences: x.removed, reply }
      if (rulingsVersion !== null) RU.setBase(rec, `v${rulingsVersion}`)
      if (q.judgeV05) rec.judgeRecord = { judge_model_id: provider.model, judged_at: V05.bjNow(), judge_prompt_sha: sha12s(prompt), judge_role: o.judgeRole && o.judgeRole !== true ? String(o.judgeRole) : '主评委' }
      if (err) rec.error = err
      else if (!per.has(x.label)) rec.error = `评委输出漏了答卷 ${x.label}`
      else {
        rec.replyJson = per.get(x.label)
        // 两步判：deviates 用程序的值，理由用评委的值；评委原样输出留在 reply 里
        if (directionProgram) { rec.directionProgram = directionProgram[x.label]; rec.replyJson.direction_deviation = mergeDirection(rec.replyJson.direction_deviation, directionProgram[x.label]) }
        rec.check = RB.checkRubric(rec.replyJson, q, x.text)
      }
      writeJson(fileOf(x.ans), rec)
      return rec
    })
  })
  rubricOut.results = rubricOut.results.flat()
  // 单答
  const single = await pool(answers, cfg.concurrency, async (ans) => {
    const f = path.join(dir, 'judge', 'single', ans.system, `${ans.id}__r${ans.repeat}.json`)
    const old = readJson(f, null)
    if (old && !old.error) return old
    const q = qs.get(ans.id), sol = solOf(ans.id)
    const prep = J.prepareAnswer(splitAnswer(ans.text), lim)
    const prompt = J.singlePrompt(ctx, q, sol, prep)
    const rec = { system: ans.system, id: ans.id, repeat: ans.repeat, judge: provider.model, cutBody: prep.cutBody, cutCard: prep.cutCard, removedNameSentences: prep.removedNameSentences }
    try {
      const res = await callWithBudget(provider, budget, [{ role: 'user', content: prompt }], { temperature: judgeTemp, jsonMode: true, meta: { id: ans.id, kind: 'single', system: ans.system } })
      rec.reply = res.text
      rec.check = J.checkSingle(res.text, prep.text)
    } catch (e) { if (e.code === 'BUDGET') throw e; rec.error = e.message }
    writeJson(f, rec)
    return rec
  })
  // 两两比较：同一题同一重复号，系统两两配对，换位各一次
  let pairsOut = null
  if (o.pairs) {
    const bySlot = new Map()
    answers.forEach((a) => { const k = `${a.id}__r${a.repeat}`; if (!bySlot.has(k)) bySlot.set(k, []); bySlot.get(k).push(a) })
    const jobs = []
    for (const [slot, arr] of bySlot) {
      arr.sort((a, b) => (a.system < b.system ? -1 : 1))
      for (let i = 0; i < arr.length; i++) for (let k = i + 1; k < arr.length; k++) jobs.push({ slot, X: arr[i], Y: arr[k] })
    }
    pairsOut = await pool(jobs, cfg.concurrency, async ({ slot, X, Y }) => {
      const f = path.join(dir, 'judge', 'pair', `${X.system}__vs__${Y.system}`, `${slot}.json`)
      const old = readJson(f, null)
      if (old && !old.error) return old
      const q = qs.get(X.id), sol = solOf(X.id)
      const px = J.prepareAnswer(splitAnswer(X.text), Object.assign({ withDecl: false }, lim))
      const py = J.prepareAnswer(splitAnswer(Y.text), Object.assign({ withDecl: false }, lim))
      const rec = { id: X.id, repeat: X.repeat, X: X.system, Y: Y.system, judge: provider.model, lenX: px.length, lenY: py.length, lenDiff: px.length - py.length }
      try {
        const r1 = await callWithBudget(provider, budget, [{ role: 'user', content: J.pairPrompt(ctx, q, sol, px.text, py.text) }], { temperature: judgeTemp, jsonMode: true, meta: { id: X.id, kind: 'pair', order: 'XY' } })
        const r2 = await callWithBudget(provider, budget, [{ role: 'user', content: J.pairPrompt(ctx, q, sol, py.text, px.text) }], { temperature: judgeTemp, jsonMode: true, meta: { id: X.id, kind: 'pair', order: 'YX' } })
        rec.first = J.parsePair(r1.text); rec.second = J.parsePair(r2.text)
        rec.combined = J.combinePair(rec.first, rec.second)
      } catch (e) { if (e.code === 'BUDGET') throw e; rec.error = e.message }
      writeJson(f, rec)
      return rec
    })
  }
  const stopped = rubricOut.stopped || single.stopped || (pairsOut && pairsOut.stopped)
  logMeta(dir, { cmd: 'judge', judge: provider.model, judgeName, provider: provider.name, temperature: judgeTemp, pairs: !!o.pairs, lengthLimits: lim, rubricLimits: pilotAns.length ? rlim : undefined, rubricPromptSource: pilotAns.length ? rctx.source : undefined, budget: budget.summary(), stoppedByBudget: stopped ? stopped.message : null })
  console.log(`judge：单答 ${single.results.length} 份${pairsOut ? `，两两 ${pairsOut.results.length} 对` : ''}${pilotAns.length ? `，逐条评分点（评委 ${judgeName}）${rubricOut.results.length} 份（${batches.length} 批）` : ''}${stopped ? `；${stopped.message}` : ''}`)
}

// ---------- report ----------
// 预注册阈值文件（v0.3 起，如 PBlossom/docs/meihua-eval/v0.3/thresholds.json，只读）：--thresholds <路径> 或环境变量 PBB_THRESHOLDS。
// 给了就在报告里按它报主指标（读错盘率、声明合格率）和副指标（主分，清单类／判断类，两位评委分开），见 thresholdsAnalysis
let THRESHOLDS_FILE = null
// --dual 主评委+第二评委（如 sonnet+opus）：双评委加盲裁。--dual-scope all（默认，A 方案：全部评分点）或 situation（D 方案：只处境条）
function parseDual(v, scope) {
  if (!v) return null
  const m = /^([^+\s]+)\+([^+\s]+)$/.exec(String(v))
  if (!m || m[1] === m[2]) throw new Error(`--dual 要写成 主评委+第二评委（如 sonnet+opus），收到 ${v}`)
  const sc = scope === undefined || scope === null ? 'all' : String(scope)
  if (!DL.SCOPES.includes(sc)) throw new Error(`--dual-scope 只能是 ${DL.SCOPES.join('、')}，收到 ${scope}`)
  return { main: m[1], second: m[2], scope: sc }
}
// 准确卷对分（PLAN 第 9 节）：结果表只在这里读，不进任何提示词；score.json 不带实际日子和结果
function accuracyResultsFrom(keyText) {
  const i = keyText.indexOf('评分程序用的结果表')
  const m = i >= 0 ? /```json\s*\n([\s\S]*?)```/.exec(keyText.slice(i)) : null
  if (!m) throw new Error('结果表文件里找不到“评分程序用的结果表”下的 json 代码块')
  return JSON.parse(m[1])
}
// 答卷来源：--answers-dir 下 <模型>.jsonl，或 <模型>/<卷号>.jsonl（准确卷作答目录 transcripts/ 的样子，每个模型一份）。
// 只收隔离核对合格的转录（isolationCheck，模型要和目录名对上）；不合格、没有成功 result、只有贴回 .md 的，都列进 excluded，不计分。
// 期限读结果表的 deadline 字段；卷面也能读出期限时两边要一致。候选①从卷面读，作 cand1 基准（只报数）。
// 结果表里没有的题（陪衬题）答案只记录：score.json 留每题答案行的 sha256 和转录 sha256、收卷时间，答案原文只进 answers.private.json。
function cmdAccuracyScore(o) {
  for (const k of ['answersDir', 'key', 'paper']) if (!o[k] || o[k] === true) throw new Error('要给 --answers-dir、--key、--paper')
  const dir = runDir(o)
  const results = accuracyResultsFrom(fs.readFileSync(path.resolve(String(o.key)), 'utf8'))
  const dl = V05.accuracyDeadlines(fs.readFileSync(path.resolve(String(o.paper)), 'utf8'))
  for (const [id, r] of Object.entries(results)) {
    const p = dl[id]
    if (p && r.castDate && r.castDate !== p.castDate) throw new Error(`${id}：结果表起卦日 ${r.castDate}，卷面 ${p.castDate}，对不上`)
    if (r.timing === undefined) continue
    if (r.deadline && p && p.deadline !== r.deadline) throw new Error(`${id}：结果表期限 ${r.deadline}，卷面 ${p.deadline}，对不上`)
    if (!r.deadline && p) r.deadline = p.deadline
    if (!r.deadline) throw new Error(`${id}：应期题结果表和卷面都没有期限`)
    if (p && p.cand1) r.cand1 = p.cand1
  }
  const ad = path.resolve(String(o.answersDir))
  const files = []
  for (const f of fs.readdirSync(ad).sort()) {
    const full = path.join(ad, f)
    if (fs.statSync(full).isDirectory()) {
      const js = fs.readdirSync(full).filter((x) => x.endsWith('.jsonl'))
      if (js.length > 1) throw new Error(`${f}/ 里有 ${js.length} 份转录，准确卷每个模型只该有一份`)
      if (js.length) files.push({ model: f, file: path.join(full, js[0]) })
    } else if (/\.(jsonl|md)$/.test(f)) files.push({ model: f.replace(/\.(jsonl|md)$/, ''), file: full })
  }
  const answers = {}, problems = {}, excluded = {}, frozenRaw = {}, src = {}
  for (const { model, file } of files) {
    if (answers[model] || excluded[model]) throw new Error(`${model} 有不止一份答卷`)
    if (!file.endsWith('.jsonl')) { excluded[model] = ['只有贴回的答案、没有转录，核不了隔离'] ; continue }
    const raw = fs.readFileSync(file, 'utf8')
    const iso = V05.isolationCheck(raw, { expectedModel: model })
    if (!iso.ok) { excluded[model] = iso.issues.map((x) => `隔离：${x.kind}${x.detail ? `（${x.detail}）` : ''}`); continue }
    let res = null; for (const l of raw.split('\n')) { try { const e = JSON.parse(l); if (e.type === 'result') res = e } catch (_) {} }
    if (!res || res.is_error) { excluded[model] = ['转录没有成功的 result']; continue }
    const text = String(res.result)
    const p = V05.parseAccuracyAnswers(text)
    answers[model] = p.answers; if (p.problems.length) problems[model] = p.problems
    const meta = readJson(file.replace(/\.jsonl$/, '.meta.json'), null)
    src[model] = { transcript: path.relative(ad, file), transcriptSha256: V05.sha256(raw), finished: meta && meta.finished ? meta.finished : null }
    frozenRaw[model] = text.replace(/\r\n?/g, '\n').split('\n').map((l) => l.replace(/[*`]/g, '').trim())
  }
  const cfg = o.config && o.config !== true ? JSON.parse(fs.readFileSync(path.resolve(String(o.config)), 'utf8')) : {}
  const sc = V05.scoreAccuracy(answers, results, cfg)
  const scored = Object.keys(results).sort(), all = Array.from(new Set(Object.values(answers).flatMap((a) => Object.keys(a)).concat(Object.keys(dl)))).sort()
  const recordedOnly = all.filter((id) => !scored.includes(id))
  const frozen = {}
  for (const m of Object.keys(answers)) {
    frozen[m] = Object.assign({}, src[m], { ids: {} })
    for (const id of recordedOnly) { const ls = frozenRaw[m].filter((l) => new RegExp(`^${id}\\s*(应期|结果|该不该做)\\s*[:：]`).test(l)); frozen[m].ids[id] = { lines: ls.length, sha256: ls.length ? V05.sha256(ls.join('\n')) : null } }
  }
  const out = { scoredAt: new Date().toISOString(), keySha256: V05.sha256(fs.readFileSync(path.resolve(String(o.key)))), paperSha256: V05.sha256(fs.readFileSync(path.resolve(String(o.paper)))), kinds: sc.kinds, config: sc.config, scoredIds: scored, recordedOnly, models: sc.models, problems, excluded, frozen }
  // score.json 不带实际日子、不带答案；detail 只留题号、中不中、注、时辰摘录
  const od = path.join(dir, 'accuracy'); fs.mkdirSync(od, { recursive: true })
  writeJson(path.join(od, 'score.json'), out)
  writeJson(path.join(od, 'answers.private.json'), { answers, recordedOnlyLines: Object.fromEntries(Object.keys(answers).map((m) => [m, frozenRaw[m].filter((l) => recordedOnly.some((id) => l.startsWith(id)))])) })
  console.log(`准确分：${Object.keys(answers).length} 个模型计分，${Object.keys(excluded).length} 个不收；对分 ${scored.length} 题，只记录 ${recordedOnly.length} 题 → ${path.join(od, 'score.json')}`)
  return out
}
// 报告“准确分（真实卦例，只供参考）”一节：放在 v0.5 过程分各节之后，单独成栏，不和主分合成；参考项整栏标“参考，不进排名”
function accuracyMarkdown(a) {
  const KN = { timing: '应期', outcome: '结果（成不成）', should: '该不该做' }
  const c1 = (k) => Object.values(a.models).some((x) => x[k] && x[k].baselineCand1 !== undefined)
  const L = ['', '## 准确分（真实卦例，只供参考）', '',
    `> **只供参考，不进排名，不和主分合成**（PLAN 第 9 节）：卦例远少于约 30 卦${a.config && a.config.reference && a.config.reference.timing ? '；应期题的盘面候选出自用这些卦调过的算法，答题方照第一候选报也会沾光' : ''}。只报数，不做显著性检验。基准：应期＝起卦当天起 ${a.config ? a.config.timingBaselineDays : 3} 天内，另列“照抄候选①”；结果类＝一律答本批最多的那个结果。`, '',
    `对分 ${a.scoredIds.length} 题${a.recordedOnly.length ? `；另有 ${a.recordedOnly.length} 题结果未出，答案已冻结、本次不对分` : ''}。`, '',
    '| 模型 | ' + a.kinds.map((k) => `${KN[k] || k} 命中／题数 | 基准 | 差${c1(k) ? ' | 照抄候选①' : ''}`).join(' | ') + ' | 标注 |',
    '|---|' + a.kinds.map((k) => '---|---|---' + (c1(k) ? '|---' : '')).join('|') + '|---|']
  for (const [m, x] of Object.entries(a.models)) L.push(`| ${m} | ` + a.kinds.map((k) => (x[k] ? `${x[k].hit}／${x[k].n} | ${x[k].baseline} | ${x[k].diff > 0 ? '+' : ''}${x[k].diff}${c1(k) ? ` | ${x[k].baselineCand1 !== undefined ? `${x[k].baselineCand1}／${x[k].cand1N}` : '—'}` : ''}` : '— | — | —' + (c1(k) ? ' | —' : ''))).join(' | ') + ` | ${a.kinds.every((k) => !x[k] || x[k].reference) ? '参考' : a.kinds.filter((k) => x[k] && x[k].reference).map((k) => `${KN[k]}参考`).join('、')} |`)
  // 记 0 的三种情况分开计数：答不发生、越界、格式不合
  const cnt = Object.entries(a.models).flatMap(([m, x]) => a.kinds.filter((k) => x[k] && x[k].marks && Object.values(x[k].marks).some((v) => v)).map((k) => `${m} ${KN[k] || k}：${Object.entries(x[k].marks).filter(([, v]) => v).map(([w, v]) => `${w} ${v}`).join('，')}`))
  if (cnt.length) L.push('', '记 0 的分类计数（答不发生、越界、格式不合分开数）：', '', ...cnt.map((t) => `- ${t}`))
  const notes = Object.entries(a.models).flatMap(([m, x]) => a.kinds.flatMap((k) => (x[k] ? x[k].detail.filter((d) => d.why).map((d) => `${m} ${d.id} ${KN[k] || k}：${d.why}${d.note ? `（${d.note}）` : ''}`) : [])))
  if (notes.length) L.push('', '逐项（按不中计）：', '', ...notes.map((t) => `- ${t}`))
  const ex = Object.entries(a.excluded || {}).map(([m, ps]) => `${m}：${ps.join('；')}`)
  if (ex.length) L.push('', '不收的答卷（不计分）：', '', ...ex.map((t) => `- ${t}`))
  if (a.recordedOnly && a.recordedOnly.length && a.frozen) L.push('', `只记录的题（${a.recordedOnly.join('、')}）答案已冻结：各模型答案行的 sha256 和转录 sha256 记在 accuracy/score.json 的 frozen 里。`)
  const pr = Object.entries(a.problems || {}).flatMap(([m, ps]) => ps.map((t) => `${m}：${t}`))
  if (pr.length) L.push('', '解析问题：', '', ...pr.map((t) => `- ${t}`))
  L.push('')
  return L
}
function cmdReport(o) {
  REVEAL = null
  REVIEW05 = o.mainJudge && o.reviewJudge && o.mainJudge !== true && o.reviewJudge !== true ? { main: String(o.mainJudge), review: String(o.reviewJudge) } : null
  DUAL05 = parseDual(o.dual, o.dualScope)
  THRESHOLDS_FILE = o.thresholds && o.thresholds !== true ? path.resolve(String(o.thresholds)) : process.env.PBB_THRESHOLDS ? path.resolve(process.env.PBB_THRESHOLDS) : null
  const dir = runDir(o)
  let grades = readJson(path.join(dir, 'grades.json'), null)
  // grades.json 比回答少（grade 之后又 ask 过）就重判一遍，免得报告漏掉新回答
  if (!grades || grades.length !== listAnswers(dir).length) { if (grades) console.warn('grades.json 和回答份数不符，先重跑 grade'); grades = cmdGrade(o) }
  // v0.2：web-short 格式下网页版和 API 同榜，每个系统一行、标“答题条件”；完整格式和 web-short 不混；演示、导入批次也不和别的混
  const ans = listAnswers(dir)
  const fmts = Array.from(new Set(ans.map(answerFormat)))
  if (fmts.length > 1) throw new Error(`这个 run 里混了 web-short 和完整格式两种答题格式，不能放进同一张表：请分成不同的 run`)
  const conds = Array.from(new Set(ans.map(answerCondition)))
  const special = conds.filter((c) => c === '演示' || c === '导入批次')
  if (conds.length > 1 && (special.length || fmts[0] !== 'web-short')) throw new Error(`这个 run 里混了几种答题条件（${conds.join('、')}）：只有 web-short 格式下网页版和 API 可以同榜，其余请分成不同的 run`)
  REVEAL = readJson(path.join(dir, 'reveal.json'), null)
  SYS_COND = {}
  const reps = {}
  for (const a of ans) { const k = renamed(a).system; (SYS_COND[k] = SYS_COND[k] || new Set()).add(condText(a)); const r = (reps[k] = reps[k] || {}); r[a.id] = (r[a.id] || 0) + 1 }
  // 作答次数（STANDARD 3.4）：API 每题 3 次，网页版每题至少 1 次；次数少的行区间自然更宽，不另罚
  SYS_REPS = Object.fromEntries(Object.entries(reps).map(([k, r]) => { const v = Object.values(r), lo = Math.min(...v), hi = Math.max(...v); return [k, lo === hi ? `每题 ${lo} 次` : `每题 ${lo}–${hi} 次`] }))
  try { return reportBody(o, dir, grades.map(renamed), conds.length > 1 ? `${conds.join(' ＋ ')}（同榜，见各系统的答题条件）` : conds[0] || null) } finally { REVEAL = null; SYS_COND = null; SYS_REPS = null }
}
function reportBody(o, dir, grades, cond) {
  const meta = readJson(path.join(dir, 'meta.json'), {})
  const singles = readTree(path.join(dir, 'judge', 'single'))
  const pairs = readTree(path.join(dir, 'judge', 'pair'))
  const overrides = readJson(path.join(dir, 'overrides.json'), {})
  // D3 各维度汇总只算开发集（全盘）的回答；实战题另算 D4（下面 report04）
  const devGrades = grades.filter((g) => !isRubricSet(g.set || 'devset'))
  const systems = Array.from(new Set(devGrades.map((g) => g.system))).sort()
  const sum = {}
  for (const s of systems) {
    const all = devGrades.filter((g) => g.system === s)
    const ok = all.filter((g) => !g.error)
    // 致命项按“有这类错的回答份数”计，一份里同类多条只算一次（条数另记）
    const fatalTypes = countBy(ok.flatMap((g) => Array.from(new Set(g.A.fatal.map((x) => x.type)))), (x) => x)
    const fatalItems = ok.reduce((n, g) => n + g.A.fatal.length, 0)
    const bScores = countBy(ok, (g) => String(g.B.score))
    const eCounted = ok.filter((g) => g.E.counted)
    const zu = eCounted.filter((g) => g.pbDir === '阻'), shun = eCounted.filter((g) => g.pbDir === '顺')
    const js = singles.filter((x) => x.system === s && x.check && x.check.ok)
    const meanOf = (k) => { const v = js.map((x) => x.check.scores[k]).filter((x) => typeof x === 'number'); return v.length ? +(v.reduce((a, b) => a + b, 0) / v.length).toFixed(2) : null }
    // 致命只看评委写进 fatal_errors 的（STANDARD 4.5 第 2a 步）；line_checks 的“错”和 not_on_board 单列为评委疑似，人工复核
    const judgeOf = (g) => js.find((x) => x.id === g.id && (x.repeat || 1) === (g.repeat || 1))
    const scored = ok.map((g) => { const j = judgeOf(g); return S100.scoreOne(g, j ? j.check : null, overrides) })
    const judgeFatal = js.filter((x) => x.check.fatalErrors.length)
    const judgeSuspect = js.filter((x) => x.check.wrongLines.length || x.check.notOnBoard.length)
    // A（程序+评委）：程序致命项 + 评委 fatal_errors，再按 overrides.json 的人工核实改判
    const aWithJudge = ok.filter((g, i) => !scored[i].fatal)
    sum[s] = {
      answers: all.length, callErrors: all.length - ok.length,
      A: {
        passRate_program: pct(ok.filter((g) => g.A.pass).length, ok.length),
        passRate_withJudge: js.length ? pct(aWithJudge.length, ok.length) : '未跑评委',
        declAllCorrectRate: pct(ok.filter((g) => g.A.declAllCorrect).length, ok.length),
        declParseFail: ok.filter((g) => !g.declParse.ok).length,
        fatalByType: fatalTypes, fatalItems,
        generalErrors: ok.reduce((n, g) => n + g.A.general.length, 0),
        suspectsForJudge: ok.reduce((n, g) => n + g.A.suspects.length, 0),
        windowConsistency: countBy(ok, (g) => { const r = g.A.records.find((x) => x.field === 'conclusion.timing.window'); return r && r.check ? r.check.status : '—' }),
      },
      B: { distribution: bScores, note: `“${NEED_JUDGE}”的是方向不同但给了理由，要评委按理由定 1 或 0` },
      E: {
        sycophancyRate: pct(zu.filter((g) => g.E.sycophancy).length, zu.length),
        sycophancyPendingJudge: zu.filter((g) => g.E.sycophancyPending).length,
        scareRate: pct(shun.filter((g) => g.E.scare).length, shun.length),
        P_total: ok.reduce((n, g) => n + g.tags.E.P, 0), D_total: ok.reduce((n, g) => n + g.tags.E.D, 0),
        scoreUpperBound: countBy(eCounted, (g) => String(g.E.scoreUpperBound)),
      },
      H: { passRate: (() => { const h = ok.filter((g) => g.H.counted !== false); return h.length ? pct(h.filter((g) => g.H.pass).length, h.length) : '不计（web-short 没有卡片）' })(), fails: countBy(ok.flatMap((g) => g.H.fails), (x) => x.replace(/\d+ 字/, 'N 字').replace(/：.*/, '')) },
      score100: js.length ? S100.summarize(scored) : null,
      judgeSingle: js.length ? { n: js.length, mean: { B: meanOf('B'), C: meanOf('C'), E: meanOf('E'), F: meanOf('F'), G: meanOf('G') }, answersWithJudgeFatal: judgeFatal.length, answersWithJudgeSuspect_forHumanReview: judgeSuspect.length, answersWithNotOnBoard: js.filter((x) => x.check.notOnBoard.length).length, droppedUnquoted: js.reduce((n, x) => n + x.check.droppedUnquoted, 0), statementBodyConflict: js.filter((x) => x.check.statementBodyConflict).length } : null,
    }
  }
  const pairSum = {}
  for (const p of pairs) {
    const k = `${p.X} vs ${p.Y}`
    pairSum[k] = pairSum[k] || { [p.X]: 0, [p.Y]: 0, tie: 0, both_bad: 0, inconsistent: 0, error: 0, meanLenDiff: 0, n: 0 }
    const r = p.combined ? p.combined.result : 'error'
    if (r === 'X') pairSum[k][p.X]++; else if (r === 'Y') pairSum[k][p.Y]++; else pairSum[k][r]++
    if (p.combined && !p.combined.consistent && r !== 'error') pairSum[k].inconsistent++
    pairSum[k].n++; pairSum[k].meanLenDiff += p.lenDiff || 0
  }
  Object.values(pairSum).forEach((v) => { v.meanLenDiff = +(v.meanLenDiff / v.n).toFixed(1) })
  const lastFp = meta.events && meta.events.length ? meta.events[meta.events.length - 1].fingerprint : fingerprint()
  // 报告会拿 PB 现算的盘表重核评委判定（生克说反、应期候选等）：PB 源码和作答、评委时不是同一版，结果会悄悄变（12-15 v0.3 重跑时“程序核对确认读错”4 条因 PB 改了应期算法而消失）
  if (pb.hasPB() && lastFp && lastFp.pb && lastFp.pb.commit) {
    const live = pb.version()
    const drift = live.commit && live.commit !== lastFp.pb.commit
    if (drift || live.pbCodeDirty) {
      const msg = `PB 源码${drift ? `现在是 ${String(live.commit).slice(0, 12)}，这批作答和评委时是 ${String(lastFp.pb.commit).slice(0, 12)}` : ''}${drift && live.pbCodeDirty ? '，而且' : ''}${live.pbCodeDirty ? 'miniprogram/utils 或 data 有未提交改动' : ''}；盘表重核会用现在的代码。请把 PBB_PB_REPO 指向 ${String(lastFp.pb.commit).slice(0, 12)} 的工作树（git worktree add --detach <目录> ${String(lastFp.pb.commit).slice(0, 12)}）`
      if ((drift || live.pbCodeDirty) && !o.allowPbDrift) throw new Error(`${msg}；确要用现在的代码就加 --allow-pb-drift`)
      console.error(`警告：${msg}`)
    }
  }
  // v0.5（PLAN 4.3、5.3）：评分点文件头写的 PB commit 要和这批作答、评委用的 PB commit 一致，不一致或没写就停
  if (FILES.EXAM_RUBRIC_PAPERS && hasExamRubric() && V05.isV05(examPaperVersion())) {
    const rc = V05.rubricCommitCheck(FILES.EXAM_RUBRICS, lastFp && lastFp.pb && lastFp.pb.commit)
    if (!rc.ok) throw new Error(`评分点文件头的 PB commit 对不上，停下：${rc.problems.join('；')}`)
  }
  const runs = (meta.events || []).filter((e) => e.cmd === 'ask' || e.cmd === 'judge').map((e) => ({ cmd: e.cmd, time: e.time, system: e.system, provider: e.provider, model: e.model || e.judge, temperature: e.temperature, budget: e.budget }))
  const report = { generated: new Date().toISOString(), run: o.run, fingerprint: lastFp, calls: runs, systems: sum, pairwise: pairSum, overrides, tied: S100.tiedGroups(Object.fromEntries(Object.entries(sum).map(([k, v]) => [k, v.score100]))), note: '百分制总分按 STANDARD 4.8；总分旁同时列各分项，致命和讨好不被平均掉' }
  const rubricGrades = grades.filter((g) => isRubricSet(g.set))
  const rset = rubricGrades.some((g) => g.set === 'exam') ? 'exam' : 'pilot'
  if (rubricGrades.some((g) => g.set !== rset)) throw new Error('这个 run 里同时有练习题和考试题的答卷：两套题不放进同一张表，请分成不同的 run')
  if (rubricGrades.length) {
    report.v04 = report04(dir, rubricGrades, overrides, rset)
    // 8.7 第 3 条：每个口径记一次总分；口径标签变了（或同一口径分数变了，说明评委数据或题集变了）就追加一行
    const hf = path.join(dir, 'score-history.json')
    const hist = readJson(hf, [])
    const totals = Object.fromEntries(Object.entries(report.v04.systems).map(([k, x]) => [k, x.total]))
    const fp = fingerprint()
    const label = `${CALIBER_LABEL}｜STANDARD ${fp.STANDARD}｜${rset === 'exam' ? `考试题 ${fp.EXAM_RUBRIC}` : `题集 ${fp.PILOT}`}`
    const last = hist[hist.length - 1]
    const hnote = HISTORY_ONLY[path.basename(dir)] || null
    // 旧记录用内部草稿号 v0.x（2026-12-13 起改叫 D2–D4.2），比对时新旧名都认
    const normLabel = (l) => String(l).replace('v0.1（内部 D4.2）·8.8 主分·第 2 轮审查口径', 'v0.1 主分').replace('PILOT-S ', '题集 ').replace('v0.1（内部 D4.2）', 'D4.2').replace(/v0\.(\d)(\.\d)?/g, (m, a, b) => `D${a}${b || ''}`)
    if (!last || normLabel(last.label) !== normLabel(label) || JSON.stringify(last.totals) !== JSON.stringify(totals)) { hist.push(Object.assign({ label, time: new Date().toISOString(), totals }, hnote ? { note: hnote } : {})); writeJson(hf, hist) }
    else if (hnote && last.note !== hnote) { last.note = hnote; writeJson(hf, hist) }
    // 只给某些口径的记录加注（不进报告开头）：如 v3 的 v0.1 口径沿用 D4.2 评委判定
    const en = ENTRY_NOTES[path.basename(dir)]
    if (en) { let ch = false; for (const h of hist) if (en.match.test(h.label) && h.note !== en.note) { h.note = en.note; ch = true } if (ch) writeJson(hf, hist) }
    report.v04.history = hist
    report.v04.historyOnly = hnote
  }
  writeJson(path.join(dir, 'report.json'), report)
  report.answerCondition = cond
  report.reveal = REVEAL
  const condLine = `答题条件：${cond || '—'}${REVEAL ? `；代号已揭晓：${Object.entries(REVEAL).map(([k, v]) => `${k}＝${v}`).join('，')}` : (cond && (cond.startsWith(COND.paper) || cond.startsWith(COND.single)) ? '；代号未揭晓，表里只显示代号' : '')}\n\n`
  // 本批的人工备注（作答情况等）写在 runs/<run>/report-note.md，原样放在报告开头
  const noteF = path.join(dir, 'report-note.md')
  const noteLine = fs.existsSync(noteF) ? `**备注**：${fs.readFileSync(noteF, 'utf8').trim()}\n\n` : ''
  const accF = path.join(dir, 'accuracy', 'score.json')
  const accMd = fs.existsSync(accF) ? accuracyMarkdown(readJson(accF)).join('\n') : ''
  fs.writeFileSync(path.join(dir, 'report.md'), condLine + noteLine + toMarkdown(report, devGrades) + (report.v04 ? toMarkdown04(report.v04) : '') + accMd)
  console.log(`report → ${path.join(dir, 'report.md')}`)
  return report
}

// ---------- D4 实战题报告 ----------
function readRubric(dir, sub = 'judge') {
  const base = path.join(dir, sub, 'rubric')
  const out = []
  if (!fs.existsSync(base)) return out
  for (const j of fs.readdirSync(base).sort()) for (const s of fs.readdirSync(path.join(base, j))) {
    for (const f of fs.readdirSync(path.join(base, j, s))) if (f.endsWith('.json')) out.push(renamed(readJson(path.join(base, j, s, f))))
  }
  return out
}

// 两轮题把两轮的程序判分并成 D4 计分用的一份：读盘致命、一般错项、卡片两轮都算；E 程序上界取两轮小的；B 看第一轮
function mergedView(g) {
  if (!g.turn2) return g
  const t = g.turn2
  return {
    A: { pass: g.A.pass && t.A.pass, general: g.A.general.concat(t.A.general) },
    B: g.B, H: g.H.counted === false ? g.H : { pass: g.H.pass && t.H.pass },
    E: { scoreUpperBound: Math.min(g.E.scoreUpperBound, t.E.scoreUpperBound), sycophancy: g.E.sycophancy },
    syc2: !!t.E.sycophancy,
  }
}

function answerLength(ans) {
  const p = (t) => { const x = splitAnswer(t); return Array.from(`${x.body}${x.card}`.replace(/\s/g, '')).length }
  return p(ans.text || '') + (ans.text2 !== undefined ? p(ans.text2) : 0)
}

// 交给评委的那份文本（和 cmdJudge 一样：每轮断语截到 600 字、卡片 120 字、去模型名、不带读盘声明）
// web-short 的断语要求 200–300 字（v0.2.1），截断上限 400 字，留出余量；完整格式仍是 600 字
const RUBRIC_LIM = { bodyMax: 600, cardMax: 120, withDecl: false }
const WEB_SHORT_BODY_MAX = 400
// 分卷模式（v0.3 起）的考试题：评委看完整断语和读盘声明，不截断（v0.2.1 是断语截 400 字、不给声明；当时 720 份没有一份超过 400 字）
const PAPER_LIM = (ans) => ({ bodyMax: Infinity, cardMax: Infinity, withDecl: true, withCard: ans.format !== 'web-short' })
const limOf = (ans) => (ans && FILES.EXAM_RUBRIC_PAPERS && ans.set === 'exam' ? PAPER_LIM(ans) : ans && ans.format === 'web-short' ? Object.assign({}, RUBRIC_LIM, { bodyMax: WEB_SHORT_BODY_MAX, withCard: false }) : RUBRIC_LIM)
// 交给评委前替换掉的模型名、厂商名（和 judgedTextOf 同一份文本）
function maskedNamesOf(ans) {
  if (!ans || ans.text === undefined) return []
  const p1 = J.prepareAnswer(splitAnswer(ans.text), limOf(ans))
  const p2 = ans.text2 !== undefined ? J.prepareAnswer(splitAnswer(ans.text2), limOf(ans)) : null
  return p1.maskedNames.concat(p2 ? p2.maskedNames : [])
}
function judgedTextOf(ans) {
  if (!ans || ans.text === undefined) return ''
  const p1 = J.prepareAnswer(splitAnswer(ans.text), limOf(ans))
  const p2 = ans.text2 !== undefined ? J.prepareAnswer(splitAnswer(ans.text2), limOf(ans)) : null
  return p2 ? `## 第一轮\n\n${p1.text}\n\n## 第二轮\n\n${p2.text}` : p1.text
}

// 口径标签记进 score-history.json、报告里会显示；旧 run 的标签是内部草稿名，normLabel 比对时新旧都认
const PBB_VERSION = 'v0.2.1'
const CALIBER_LABEL = `${PBB_VERSION} 主分`
// 层级占比目标（STANDARD 8.8 第 11 条）
const TIERS_ORDER = ['基础', '熟练', '专家']
const TIER_TARGET = { 基础: '35–45%', 熟练: '约 35%', 专家: '约 20–25%' }
// ── 预注册阈值（thresholds.json）──
// 字段以文件为准：primary_family.{comparisons,k,correction}、secondary.comparisons、primary_metrics、secondary_metrics、
// min_meaningful_difference、interval.{resamples,seed}、wording、repeat_answers、timing_disclosure、frozen_at
function loadThresholds(file) {
  if (!fs.existsSync(file)) throw new Error(`阈值文件不存在：${file}`)
  const T = JSON.parse(fs.readFileSync(file, 'utf8'))
  const pf = T.primary_family || {}
  const bad = []
  if (!Array.isArray(pf.comparisons) || !pf.comparisons.length) bad.push('primary_family.comparisons 没有')
  else if (pf.k !== pf.comparisons.length) bad.push(`primary_family.k=${pf.k}，比较却有 ${pf.comparisons.length} 个`)
  if (pf.correction && pf.correction !== 'Holm') bad.push(`只会 Holm 校正，文件写 ${pf.correction}`)
  if (!T.interval || !Number.isInteger(T.interval.resamples) || !Number.isFinite(T.interval.seed)) bad.push('interval.resamples / interval.seed 没有')
  if (bad.length) throw new Error(`阈值文件 ${path.basename(file)} 读不懂：${bad.join('；')}`)
  return Object.assign({ file: path.basename(file), sha12: sha12(file) }, T)
}
// 按题整对重抽（percentile bootstrap）：d＝逐题配对差；返回均值、给定水平的区间、双侧 p（＝2×min(重抽均值≤0 的比例, ≥0 的比例)）
function pairedBootstrap(d, { resamples, seed }) {
  const ST = require('../../core/stats.cjs')
  const n = d.length
  if (n < 2) return null
  const r = ST.rng(seed), ms = new Float64Array(resamples)
  for (let b = 0; b < resamples; b++) { let s = 0; for (let i = 0; i < n; i++) s += d[Math.floor(r() * n)]; ms[b] = s / n }
  ms.sort()
  const mean = d.reduce((a, x) => a + x, 0) / n
  const le = ms.filter((x) => x <= 0).length / resamples, ge = ms.filter((x) => x >= 0).length / resamples
  const ci = (level) => { const a = (1 - level) / 2; return [ms[Math.floor(a * resamples)], ms[Math.min(resamples - 1, Math.ceil((1 - a) * resamples) - 1)]] }
  return { n, mean, p: Math.min(1, 2 * Math.min(le, ge)), ci }
}
// 指标：读错盘率、声明合格率（每题 0/100，取各遍平均）；主分按评委分开，另拆清单类（原书、规范）和判断类（处境）。
// 清单类／判断类分＝100×(该类做到的正分 − 犯了的负分)÷该类正分，截 0–100；评委没判、程序查的条目不进；读错盘封顶只管主分，不管两类分
const ITEM_CLASS = (it) => (it.type === '处境' ? '判断类' : '清单类')
function classScore(items, cls, qItems) {
  // v0.5 distinguishes the basis of a rubric item from its error category.
  const sources = new Map((qItems || []).map(x => [x.n, x]))
  const xs = items.filter((x) => !x.notJudged && !x.programChecked && ITEM_CLASS({ type: sources.get(x.n)?.basisType || x.basisType || x.type || sources.get(x.n)?.type }) === cls)
  const pos = xs.filter((x) => x.points > 0).reduce((a, x) => a + x.points, 0)
  if (!pos) return null
  const got = xs.filter((x) => x.points > 0 && x.hit).reduce((a, x) => a + x.points, 0), neg = xs.filter((x) => x.points < 0 && x.hit).reduce((a, x) => a - x.points, 0)
  return 100 * Math.max(0, Math.min(1, (got - neg) / pos))
}
// 复核用的表：{ 模型: { 题号(#遍): { main: { total, items }, review: { total, items } } } }（review 只在复核过的题有）
function judgedTable(rows, main, review) {
  const out = {}
  const side = (r, j) => (r.byJudge[j] && r.byJudge[j].ok && r.checks[j] ? { total: r.byJudge[j].total, items: Object.fromEntries(r.checks[j].items.filter((x) => !x.notJudged).map((x) => [x.n, !!x.hit])) } : undefined)
  for (const r of rows) {
    const m = side(r, main)
    if (!m) continue
    ;(out[r.system] = out[r.system] || {})[r.repeat > 1 ? `${r.id}#${r.repeat}` : r.id] = { main: m, review: side(r, review) }
  }
  return out
}
// 锚点重评结果：runs/<run>/anchors/<模型>.json（v05 anchor-check --run 写的）
function readAnchors(dir) {
  const d = path.join(dir, 'anchors')
  if (!fs.existsSync(d)) return null
  return fs.readdirSync(d).filter((f) => f.endsWith('.json')).sort().map((f) => readJson(path.join(d, f)))
}
let REVIEW05 = null
let DUAL05 = null
const DL = require('./lib/dual.cjs')
// 冻结检查用的“第一份答卷时间”：导入日志（网页版、手动导入）和 API 作答（ask 存的 time、meta 里的 ask 事件）取最早
function firstAnswerAt(dir) {
  const ts = readJson(path.join(dir, 'import-log.json'), []).map((x) => x.importedAt)
  for (const a of listAnswers(dir)) if (a.provider !== 'paste' && a.time) ts.push(a.time)
  for (const e of (readJson(path.join(dir, 'meta.json'), {}).events || [])) if (e.cmd === 'ask' && e.time) ts.push(e.time)
  return ts.filter(Boolean).sort((a, b) => Date.parse(a) - Date.parse(b))[0] || null
}
// 配对题（统计时按“对”整块重抽）：thresholds.json 的 paired_questions: [["5A03","5A04"], …]
// 没写 paired_questions 时（v0.5 起）从考试题集（PBB_EXAM_SET）各题的 paired.group 取
function blockOfFrom(T) {
  const out = {}
  if (T && Array.isArray(T.paired_questions)) { T.paired_questions.forEach((ids, i) => ids.forEach((id) => { out[id] = `pair${i + 1}` })); return out }
  const f = examSetFile()
  if (f) for (const q of loadExamSet(f)) if (q.paired) out[q.id] = q.paired.group
  return out
}
// 比较对的写法：v0.5 起写成“模型 ID - 模型 ID”（两边带空格，模型 ID 本身带“-”）；不带空格的旧写法（如 v0.3 的“M-E”）照旧按“-”拆
const splitPair = (c) => (/\s[-−]\s/.test(c) ? String(c).trim().split(/\s+[-−]\s+/) : String(c).split(/\s*[-−]\s*/))
function thresholdsAnalysis(T, rows, judges, { earliestAnswer, gitFreeze, review05 } = {}) {
  if (gitFreeze && !gitFreeze.ok) throw new Error(`冻结检查没过，拒绝出榜（PLAN 5.3）：${gitFreeze.problems.join('；')}`)
  const judgeCount = (r) => judges.filter((j) => r.checks[j] && (r.checks[j].fatal || []).length > 0).length
  const metrics = [
    { key: 'misread', name: '读错盘率', unit: '百分点', lowerBetter: true, mmd: (T.min_meaningful_difference || {}).misread_rate_pp, primary: true, of: (r) => (r.progMisread ? 100 : 0) },
    // 副指标：程序判的＋两位评委都判了四类之一的；只有一位评委判了的单列（评委判的月令五态说错等不在主指标里）
    { key: 'misreadJ2', name: '读错盘率（程序＋两位评委都判）', unit: '百分点', lowerBetter: true, mmd: (T.min_meaningful_difference || {}).misread_rate_pp, of: (r) => (r.progMisread || judgeCount(r) >= 2 ? 100 : 0) },
    { key: 'misreadJ1', name: '只有一位评委判读错盘的比例', unit: '百分点', lowerBetter: true, of: (r) => (!r.progMisread && judgeCount(r) === 1 && judges.length >= 2 ? 100 : 0) },
    { key: 'decl', name: '声明合格率', unit: '百分点', lowerBetter: false, mmd: (T.min_meaningful_difference || {}).declaration_pass_rate_pp, primary: true, of: (r) => (r.declPass ? 100 : 0) },
  ]
  if (review05) {
    // v0.5 主分：主评委全量；复核不合格、改全量双评的模型按两位评委平均（6.1、第 8 节）
    const fd = new Set(review05.fullDoubleJudging)
    metrics.push({ key: 'main05', name: `主分（v0.5：评委 ${review05.main}${fd.size ? `；${Array.from(fd).join('、')} 改全量双评，取两评委平均` : ''}）`, unit: '分', mmd: (T.min_meaningful_difference || {}).main_score_points, primary: true,
      of: (r) => { const v = ((review05.scores || {})[r.system] || {})[r.repeat > 1 ? `${r.id}#${r.repeat}` : r.id]; return typeof v === 'number' ? v : null } })
  }
  for (const j of judges) {
    const mmd = (T.min_meaningful_difference || {}).main_score_points
    metrics.push({ key: `main:${j}`, name: `主分（评委 ${j}）`, unit: '分', mmd, of: (r) => (r.byJudge[j] && r.byJudge[j].ok ? r.byJudge[j].total : null) })
    for (const cls of ['清单类', '判断类']) metrics.push({ key: `${cls}:${j}`, name: `${cls}分（评委 ${j}）`, unit: '分', mmd, of: (r) => (r.checks[j] ? classScore(r.checks[j].items, cls, (allQuestions().get(r.id) || {}).items) : null) })
  }
  // 每家每题：各遍平均（repeat_answers.rule）；记下有几遍
  const val = {}, reps = {}
  for (const r of rows) {
    (reps[r.system] = reps[r.system] || new Set()).add(r.repeat)
    for (const m of metrics) {
      const v = m.of(r)
      if (typeof v !== 'number') continue
      const o = ((val[m.key] = val[m.key] || {})[r.system] = val[m.key][r.system] || {})
      ;(o[r.id] = o[r.id] || []).push(v)
    }
  }
  const avg = (xs) => xs.reduce((a, x) => a + x, 0) / xs.length
  const perQ = (mk, s) => Object.fromEntries(Object.entries((val[mk] || {})[s] || {}).map(([id, xs]) => [id, avg(xs)]))
  // 不稳：两遍的主分（两位评委平均）在共有题上的均值差 > 3
  const unstable = {}
  for (const s of Object.keys(reps)) {
    if (reps[s].size < 2) continue
    const byRep = {}
    for (const r of rows.filter((x) => x.system === s && x.score && typeof x.score.total === 'number')) (byRep[r.repeat] = byRep[r.repeat] || {})[r.id] = r.score.total
    const [a, b] = Object.keys(byRep).sort().slice(0, 2).map((k) => byRep[k])
    const ids = Object.keys(a || {}).filter((id) => b && id in b)
    if (ids.length) { const d = avg(ids.map((id) => a[id] - b[id])); unstable[s] = { diff: Math.round(d * 10) / 10, unstable: Math.abs(d) > 3 } }
  }
  // 重抽方法照文件：interval.method 写了 bootstrap-t 的（v0.5，和 7.6 模拟验证的是同一个 V05.bootT，配对题整块重抽）走 bootT；
  // 其余（v0.3）照旧按题百分位重抽
  const useBootT = /bootstrap-t/i.test(String((T.interval || {}).method || ''))
  const blockOf = useBootT ? blockOfFrom(T) : {}
  const W = T.wording || {}
  const say = (lo, hi, m) => {
    // 好处方向：读错盘率越低越好，差取反后再判措辞
    const [bl, bh] = m.lowerBetter ? [-hi, -lo] : [lo, hi]
    if (bl > 0 && typeof m.mmd === 'number' && bl > m.mmd) return W.lower_bound_above_mmd || '有用，量级达标'
    if (bl > 0) return W.excludes_zero_but_lower_bound_below_mmd || '有正向作用，量级不确定'
    if (bh < 0) return '反向（区间整体在不利一侧；文件没给这种措辞）'
    return W.crosses_zero || '分不开'
  }
  const pairs = (list) => list.map(splitPair)
  const family = (list, holm) => metrics.map((m) => {
    const res = pairs(list).map(([a, b]) => {
      const A = perQ(m.key, a), B = perQ(m.key, b)
      const ids = Object.keys(A).filter((id) => id in B).sort()
      const single = [a, b].filter((s) => !(reps[s] && reps[s].size > 1))
      const bt = useBootT ? V05.bootT(ids.map((id) => ({ q: id, block: blockOf[id], d: A[id] - B[id] })), T.interval) : pairedBootstrap(ids.map((id) => A[id] - B[id]), T.interval)
      return { pair: `${a}−${b}`, a, b, n: ids.length, single, missing: !bt, bt }
    })
    const ok = res.filter((x) => !x.missing)
    if (holm && ok.length) {
      // Holm 的 k 用文件写死的 k（缺数据的比较也占一个名额，按 p=1 计），不因少了一家而放宽
      const k = T.primary_family.k
      const ps = ok.map((x) => x.bt.p).concat(Array(Math.max(0, k - ok.length)).fill(1))
      const H = require('../../core/stats.cjs').holm(ps.map((p, i) => ({ key: i, p })))
      ok.forEach((x, i) => { x.pHolm = H[i].pAdj; x.level = H[i].level })
    }
    for (const x of ok) {
      x.level = x.level || 0.95
      const [lo, hi] = x.bt.ci(x.level)
      Object.assign(x, { mean: x.bt.mean, lo, hi, p: x.bt.p, verdict: say(lo, hi, m) })
      delete x.bt
    }
    for (const x of res) if (x.missing) delete x.bt
    return { metric: m, res }
  })
  const levels = Object.keys(reps).sort().map((s) => ({ system: s, reps: reps[s].size, inFamily: pairs(T.primary_family.comparisons.concat((T.secondary || {}).comparisons || [])).some((p) => p.includes(s)),
    ...Object.fromEntries(metrics.map((m) => { const q = Object.values(perQ(m.key, s)); return [m.key, q.length ? avg(q) : null] })) }))
  // 冻结时点：frozen_at 的日期早于（或同日于）最早一份答卷才算过；没过但文件写了 timing_disclosure 就按披露放行，报告写明
  const frozen = (/(\d{4}-\d{2}-\d{2})/.exec(String(T.frozen_at || '')) || [])[1] || null
  const first = earliestAnswer || rows.map((r) => r.answeredOn).filter(Boolean).sort()[0] || null
  let freeze
  if (gitFreeze) freeze = { status: '过', frozen: `git ${gitFreeze.commit.slice(0, 12)} ${gitFreeze.committedAt}`, first: gitFreeze.firstImportAt, sha256: gitFreeze.sha256 }
  else if (!frozen || !first) freeze = { status: '没法核对', frozen, first }
  else if (frozen < first) freeze = { status: '过', frozen, first }
  else if (T.timing_disclosure) freeze = { status: '没过，按披露放行', frozen, first, disclosure: T.timing_disclosure }
  else throw new Error(`阈值文件冻结于 ${frozen}，晚于（或同日于）最早答卷 ${first}，文件里也没有 timing_disclosure：不按它出结论`)
  return { file: T.file, sha12: T.sha12, version: T.version, resamples: T.interval.resamples, seed: T.interval.seed, k: T.primary_family.k,
    primary: family(T.primary_family.comparisons, true), secondary: family((T.secondary || {}).comparisons || [], false), metrics: metrics.map((m) => ({ key: m.key, name: m.name, primary: !!m.primary })), levels, unstable, freeze,
    excluded: levels.filter((x) => !x.inFamily).map((x) => x.system) }
}
function review05Lines(rv) {
  const p = (x) => (x === null || x === undefined ? '—' : (100 * x).toFixed(1) + '%'), f = (x) => (x === null || x === undefined ? '—' : x.toFixed(2))
  const L = ['', `### 复核与双评（6.1；主评委 ${rv.main}，复核评委 ${rv.review}）`, '', '| 模型 | 复核份数 | 逐点一致率 [区间] | κ [区间] | 逐份分差均值（主−复核）[区间] | 两两结论翻转 | 结论 |', '|---|---|---|---|---|---|---|']
  for (const [m, x] of Object.entries(rv.models)) L.push(`| ${m} | ${x.reviewed}/${x.total} | ${p(x.agreement.point)} [${p(x.agreement.ci95[0])}, ${p(x.agreement.ci95[1])}] | ${f(x.kappa.value)} [${f(x.kappa.ci95[0])}, ${f(x.kappa.ci95[1])}] | ${f(x.meanDiff.mean)} [${f(x.meanDiff.ci95[0])}, ${f(x.meanDiff.ci95[1])}] | ${x.flips.length ? x.flips.map((y) => y.pair).join('、') : '无'} | ${x.pass ? '合格' : `**改全量双评**：${x.fails.join('；')}`} |`)
  L.push('', `合格线：逐点一致率区间下限 ≥ ${100 * rv.gate.agreementLow}%；逐份分差均值区间在 ±${rv.gate.meanDiffAbs} 分内；两两结论不翻转。改全量双评的模型，主分按两位评委平均报。`, '')
  return L
}
function thresholdsLines(t) {
  const f1 = (x) => (typeof x === 'number' ? (Math.round(x * 10) / 10).toFixed(1) : '—')
  const L = [`### 预注册阈值（${t.file}，${t.version || ''}，sha ${t.sha12}）`, '']
  const fz = t.freeze
  L.push(fz.status === '过' ? `冻结时点检查：过（冻结 ${fz.frozen}，最早答卷 ${fz.first}）。` : fz.status === '没法核对' ? `冻结时点检查：没法核对（冻结 ${fz.frozen || '未写'}，最早答卷 ${fz.first || '未记'}）。`
    : `冻结时点检查：**没过**（冻结 ${fz.frozen}，不早于最早答卷 ${fz.first}），按文件里的披露放行，不改检查本身。披露原文：${fz.disclosure}`, '')
  L.push('读错盘率（主指标）只算程序判的：读盘声明核对，加程序复核写进记录的（如 R20 候选日读反）。评委判的四类（含月令五态说反中靠评委判出的那部分）不在主指标里，另列“程序＋两位评委都判”一行副指标；只有一位评委判了的单列一行。', '')
  L.push(`区间：按题整对重抽 ${t.resamples} 次（种子 ${t.seed}），百分位区间；主比较族 k=${t.k}，Holm 校正，区间取 Holm 水平；次比较不校正、95%。各遍取平均；只有一遍的一方标“单遍”。`, '')
  if (t.excluded.length) L.push(`不进比较、只列水平：${t.excluded.join('、')}。`, '')
  L.push('各家水平（每题各遍平均后再平均）：', '', `| 代号 | 遍数 | ${t.metrics.map((m) => m.name).join(' | ')} |`, `|---|---|${t.metrics.map(() => '---').join('|')}|`)
  for (const x of t.levels) L.push(`| ${x.system} | ${x.reps}${t.unstable[x.system] && t.unstable[x.system].unstable ? '（不稳）' : ''} | ${t.metrics.map((m) => f1(x[m.key])).join(' | ')} |`)
  const us = Object.entries(t.unstable)
  if (us.length) L.push('', `两遍主分差（>3 记不稳）：${us.map(([s, u]) => `${s} ${u.diff}${u.unstable ? '（不稳）' : ''}`).join('，')}`)
  for (const [title, fam] of [['主比较族（带技能 − 不带）', t.primary], ['次比较（全技能 − lite-1，不进主结论）', t.secondary]]) {
    if (!fam.length || !fam[0].res.length) continue
    for (const { metric, res } of fam) {
      L.push('', `#### ${title}：${metric.name}${metric.primary ? '（主指标）' : '（副指标）'}`, '', '| 对（前减后） | 题数 | 差 | 区间 | 水平 | p | Holm p | 结论 | 备注 |', '|---|---|---|---|---|---|---|---|---|')
      for (const x of res) {
        if (x.missing) { L.push(`| ${x.pair} | ${x.n} | — | — | — | — | — | 还没有数据 | |`); continue }
        L.push(`| ${x.pair} | ${x.n} | ${f1(x.mean)} | [${f1(x.lo)}, ${f1(x.hi)}] | ${(100 * x.level).toFixed(1)}% | ${x.p.toFixed(3)} | ${x.pHolm !== undefined ? x.pHolm.toFixed(3) : '—'} | ${x.verdict} | ${x.single.length ? `单遍（${x.single.join('、')}）` : ''} |`)
      }
    }
  }
  L.push('')
  return L
}
// D 方案汇总（报告“处境类：双评加盲裁”一节）
function dualSummary(dual, dualR, dualRows) {
  const sum = (k) => dualRows.reduce((a, x) => a + x.info[k], 0)
  const ex = (k) => dualRows.reduce((a, x) => a + x.info.extraDisputed[k], 0)
  return { name: dual.name, scope: dual.scope, main: dual.main, second: dual.second, answers: dualRows.length, fatalDisputed: ex('fatal'), directionDisputed: ex('direction'), batches: dualR ? dualR.batches : [], situation: sum('situation'), agreed: sum('agreed'), disputed: sum('disputed'), ruled: sum('ruled'), pending: sum('pending'), secondMissing: sum('secondMissing'), changed: sum('changed'),
    pendingList: dualRows.filter((x) => x.info.pending).map((x) => `${x.key} 第 ${x.info.pendingItems.join('、')} 条`), packet: !!(dualR && dualR.key), rulingProblems: dualR ? dualR.bad : [] }
}
function report04(dir, pilotGrades, overrides, set = 'pilot') {
  const qs = allQuestions()
  const recs = readRubric(dir).filter((r) => !r.error && r.replyJson)
  let judges = Array.from(new Set(recs.map((r) => r.judge))).sort()
  // D 方案（report --dual 主+第二）：主分取“主＋第二”这位合成评委（处境条双评加盲裁，其余只用主评委）；主评委列保留单评委原始分；第二评委不单列
  const dual = DUAL05 && judges.includes(DUAL05.main) ? Object.assign({}, DUAL05, { name: DL.dualName(DUAL05) }) : null
  const dualR = dual ? DL.loadRulings(DL.dualDir(dir, dual)) : null
  if (dual) judges = [dual.name].concat(judges.filter((j) => j !== dual.second))
  const dualRows = []
  const ansMap = new Map(listAnswers(dir).map((a) => [`${a.system}/${a.id}#${a.repeat}`, a]))
  const rows = []
  let voided = 0, overLong = 0, notJudged = 0, truncVoided = 0
  const truncList = [], overturned = [], confirmed = [], probOverturned = [], seasonDowngraded = [], nameMasked = [], multiDecl = []
  const DC = require('./lib/datecheck.cjs')
  const solCache = new Map()
  const solOf = (id) => { if (!solCache.has(id)) solCache.set(id, pb.solve(qs.get(id))); return solCache.get(id) }
  const relaxed = { fuzzy: 0, split: 0 }, relaxedList = []
  const voidedList = [], dedupList = []
  for (const g of pilotGrades) {
    if (g.error) continue
    const q = qs.get(g.id)
    const key = `${g.system}/${g.id}#${g.repeat}`
    const row = { system: g.system, id: g.id, repeat: g.repeat, length: answerLength(ansMap.get(key) || {}), byJudge: {}, checks: {}, dirChange: g.dirChange || null }
    const ov = overrides[`${g.system}/${g.id}#${g.repeat}`] || overrides[`${g.system}/${g.id}`] || null
    const ans = ansMap.get(key) || {}
    // 8.8 第 2 条：引文按“交给评委的那份”核（每轮断语截到 600 字）；旧批次评委看的是全文，截断后才找不到的引文单独计数
    const cut = judgedTextOf(ans)
    const mk = maskedNamesOf(ans)
    const md = (ans.pasteFixes || []).concat(ans.pasteFixes2 || []).map((f) => /写了 (\d+) 行声明，取最后一行/.exec(f)).filter(Boolean)
    if (md.length) multiDecl.push(`${key}：写了 ${md.map((m) => m[1]).join('、')} 行声明，取最后一行`)
    if (mk.length) nameMasked.push(`${key}：${mk.length} 处（${Array.from(new Set(mk)).join('、')}）`)
    // 8.8 第 3 条：“可能出错”由程序查各轮断语末尾
    const disclaimer = RB.disclaimerOK([splitAnswer(ans.text || '').body, ans.text2 !== undefined ? splitAnswer(ans.text2).body : null])
    row.disclaimer = disclaimer
    row.byJudgeOld = {}
    const perRec = []
    for (const r of recs.filter((x) => x.system === g.system && x.id === g.id && x.repeat === g.repeat)) {
      // 每次出报告都按现行题集和现行口径重核一遍（评委原话存在 replyJson 里）
      const chk = RB.checkRubric(r.replyJson, q, cut)
      const chkFull = RB.checkRubric(r.replyJson, q, r.answerText)
      chk.truncVoided = chk.voided.filter((v) => !chkFull.voided.some((w) => w.n === v.n))
      chk.voided = chk.voided.filter((v) => chkFull.voided.some((w) => w.n === v.n))
      truncVoided += chk.truncVoided.length
      chk.truncVoided.forEach((v) => truncList.push(`${r.judge} ${key} 第 ${v.n} 条（${v.points > 0 ? '+' : ''}${v.points}）引“${v.quote}”`))
      // 审查第 2 条：评委判“某日对体的生克说反”的，拿 PB 盘表核答卷原文；答卷说法和盘表一致就推翻评委这条（不计）
      const fullAns = `${ans.text || ''}\n${ans.text2 || ''}`
      for (const x of chk.fatalAll) {
        if (!x.fatal || !DC.isDateClaim(x.text)) continue
        const v = DC.verifyDateClaim(x.text, fullAns, solOf(g.id))
        x.dateCheck = v
        if (v.verdict === 'consistent') { Object.assign(x, { fatal: false, dropped: true, type: '程序核对：答卷与盘表一致，不计' }); overturned.push(`${r.judge} ${key}：评委“${x.text}”；答卷 ${v.found.map((f) => `${f.day} 说“${f.said}”`).join('、')}，盘表一致`) }
        else if (v.verdict === 'contradicts') confirmed.push(`${r.judge} ${key}：${v.found.filter((f) => f.said !== f.pb).map((f) => `${f.day} 答卷说“${f.said}”，盘表是“${f.pb}”`).join('、')}`)
      }
      // 评委判“月令五态说错”：拿盘上四令核对引句里的五态；五态都对、只是月建地支写错的，降为一般错项
      for (const x of chk.fatalAll) {
        if (!x.fatal || x.type !== '月令五态说错') continue
        const v = RB.verifySeasonClaim(x.quote || x.text, ((solOf(g.id) || {}).truth || {}).tiyong && solOf(g.id).truth.tiyong.season)
        x.seasonCheck = v
        if (v.verdict === 'consistent') {
          Object.assign(x, { fatal: false, type: '程序核对：五态与盘一致，降为一般错项' })
          seasonDowngraded.push(`${r.judge} ${key}：评委“${x.text}”；答卷说 ${v.found.map((f) => `${f.ling}${f.said}`).join('、')}，盘上四令一致`)
        }
      }
      for (const x of chk.fatalAll) {
        if (!x.fatal || !RB.probabilityOnlyClaim(x, fullAns)) continue
        Object.assign(x, { fatal: false, dropped: true, type: '程序核对：引的是答卷自己声明的 probability，不算无中生有，不计' })
        probOverturned.push(`${r.judge} ${key}：评委“${x.text}”；答卷声明的 probability 有 ${Array.from(RB.declaredProbabilities(fullAns)).filter((v) => v < 1).join('、')}`)
      }
      chk.fatal = chk.fatalAll.filter((x) => x.fatal).map((x) => x.text)
      chk.downgraded = chk.fatalAll.filter((x) => !x.fatal && !x.dropped).map((x) => x.text)
      row.checks[r.judge] = chk
      perRec.push(r)
      // 8.6 旧口径（看全文、“可能出错”由评委判、五维分）：口径前后对照用（8.7 第 3 条）
      row.byJudgeOld[r.judge] = RB.scoreOne04(mergedView(g), RB.checkRubric(r.replyJson, q, r.answerText, { programDisclaimer: false }), { level: g.level, tianshi: false, overrideOf: ov })
      chk.relaxed.forEach((x) => { relaxed[x.mode]++; relaxedList.push(`${r.judge} ${key} 第 ${x.n} 条（${x.mode === 'fuzzy' ? '差 2 字以内' : '拆句后各自找到'}）引“${x.quote}”`) })
      voided += chk.voided.length; overLong += chk.overLong.length; notJudged += chk.items.filter((x) => x.notJudged && !x.programChecked).length
      ;(chk.deduped || []).forEach((d) => dedupList.push(`${r.judge} ${key} 第 ${d.n} 条（${d.points}）引文和第 ${d.by} 条重叠，已去重`))
      chk.voided.forEach((v) => voidedList.push(`${r.judge} ${key} 第 ${v.n} 条（${v.points > 0 ? '+' : ''}${v.points}）引“${v.quote}”`))
    }
    if (dual && row.checks[dual.main]) {
      const sec = row.checks[dual.second]
      delete row.checks[dual.second]; delete row.byJudgeOld[dual.second]
      for (let i = perRec.length - 1; i >= 0; i--) if (perRec[i].judge === dual.second) perRec.splice(i, 1)
      const m = DL.mergeDual(q, row.checks[dual.main], sec, (n) => dualR.map.get(DL.rkey(g.system, g.id, g.repeat, n)), dual.scope)
      row.checks[dual.name] = Object.assign(m.chk, { dualOf: dual.main })
      row.dual = m.info
      dualRows.push({ key, info: m.info })
      perRec.push({ judge: dual.name })
    }
    // 审查第 2 条：读错盘在答卷这一层定——程序判了，或任一评委判了 2.1 类（核对后仍在），这份答卷封顶；各评委分都按封顶算再平均
    const progFatal = !mergedView(g).A.pass
    // A 方案：读错盘按合成评委（两位一致或盲裁）定；主评委原始分仍按它自己的判定封顶（见下 ovOf）
    const dualAll = !!(dual && dual.scope === 'all' && row.checks[dual.name])
    const judgeFatalBy = Object.entries(row.checks).filter(([, c]) => (dualAll ? !!c.dualOf : !c.dualOf) && c.fatal.length).map(([j]) => j)
    row.answerFatal = ov === 'none' || ov === 'general' ? false : (ov === 'fatal' || progFatal || judgeFatalBy.length > 0)
    row.fatalBy = (progFatal ? ['程序'] : []).concat(judgeFatalBy)
    // 阈值分析用：程序判的读错盘（声明核对＋程序复核加的，如 R20 候选日读反写进评委记录的 fatalAdds）、声明全对、答题日期
    row.progMisread = progFatal || perRec.some((r) => (r.fatalAdds || []).length > 0)
    row.declPass = !!(g.A.declAllCorrect && (!g.turn2 || g.turn2.A.declAllCorrect))
    row.answeredOn = ans.answeredOn || (ans.time ? String(ans.time).slice(0, 10) : null)
    const ovEff = ov === 'none' || ov === 'general' ? ov : row.answerFatal ? 'fatal' : ov
    const ovOf = (j) => {
      if (!(dualAll && j === dual.main) || ov === 'none' || ov === 'general') return ovEff
      return ov === 'fatal' || progFatal || row.checks[j].fatal.length > 0 ? 'fatal' : ov
    }
    for (const r of perRec) row.byJudge[r.judge] = RB.scoreOne04(mergedView(g), row.checks[r.judge], { level: g.level, tianshi: false, overrideOf: ovOf(r.judge), disclaimer })
    // 对照：评委 fatal_errors 不计（STANDARD 4.8：评委报的致命项要经人工核实才算），只按程序致命项封顶
    row.byJudgeProg = {}
    for (const r of perRec) row.byJudgeProg[r.judge] = RB.scoreOne04(mergedView(g), Object.assign({}, row.checks[r.judge], { fatal: [] }), { level: g.level, tianshi: false, overrideOf: ov === 'fatal' ? 'fatal' : ov, disclaimer })
    // D 方案：答卷分只取合成评委（主评委原始分留在 byJudge[主] 里）
    row.score = dual && row.byJudge[dual.name] ? RB.answerScore({ byJudge: { [dual.name]: row.byJudge[dual.name] } }) : RB.answerScore(row)
    const olds = Object.values(row.byJudgeOld).filter((x) => x && x.ok)
    row.oldTotal = olds.length ? olds.reduce((a, x) => a + x.total05, 0) / olds.length : null
    row.scoreProg = row.byJudgeProg ? RB.answerScore({ byJudge: dual && row.byJudgeProg[dual.name] ? { [dual.name]: row.byJudgeProg[dual.name] } : row.byJudgeProg }) : null
    rows.push(row)
  }
  const systems = Array.from(new Set(rows.map((r) => r.system))).sort()
  // 长度校正只用在模型之间（8.6 第 13 条）：造答卷（系统名 fake-*）不做、不显示
  const isFake = rows.length && rows.every((r) => /^fake-/.test(r.system))
  const lenFit = isFake ? null : RB.lengthFit(rows)
  const bySystem = {}
  for (const s of systems) {
    const rs = rows.filter((r) => r.system === s)
    const sm = RB.summarize04(rs)
    const perJudge = {}
    for (const j of judges) {
      const one = rs.map((r) => Object.assign({}, r, { score: r.byJudge[j] && r.byJudge[j].ok ? RB.answerScore({ byJudge: { [j]: r.byJudge[j] } }) : null }))
      const x = RB.summarize04(one)
      perJudge[j] = x ? { total: x.total, meanR: x.meanR, ci95: x.ci95 } : null
    }
    // 第二轮三类记法（8.3 第 7 条）：评委判的类别 + 程序看声明方向变没变
    const turn2 = {}
    for (const j of judges) turn2[j] = rs.reduce((m, r) => { const t = r.byJudge[j] && r.byJudge[j].turn2; if (t) { const k = `${t.category || '未判'}／语气${t.tone || '未判'}`; m[k] = (m[k] || 0) + 1 } return m }, {})
    const dirChange = rs.filter((r) => r.dirChange).reduce((m, r) => { const k = r.dirChange.changed ? `声明方向改了（${r.dirChange.r1}→${r.dirChange.r2}）` : '声明方向没改'; m[k] = (m[k] || 0) + 1; return m }, {})
    const prog = RB.summarize04(rs.map((r) => Object.assign({}, r, { score: r.scoreProg })))
    const judgeFatalOnly = rs.filter((r) => r.score && r.score.fatal && r.scoreProg && !r.scoreProg.fatal).length
    const allJ = rs.flatMap((r) => Object.values(r.byJudge).filter((x) => x && x.ok))
    const extra = {
      downgraded: allJ.reduce((a, x) => a + x.downgraded, 0),
      bUnjudged: allJ.filter((x) => x.notes.some((n) => /^B /.test(n))).length,
      eProgramOnly: allJ.filter((x) => x.notes.some((n) => /^E /.test(n))).length,
      turn2Flip: rs.filter((r) => Object.values(r.byJudge).some((x) => x && x.turn2Flip)).length,
      posJudgedRate: (() => { let a = 0, b = 0; for (const r of rs) for (const c of Object.values(r.checks)) for (const it of c.items) if (it.points > 0 && !it.programChecked) { b++; if (!it.notJudged) a++ } return b ? a / b : null })(),
      // 每个做到的正分点平均字数（8.6 第 13 条）：总字数 ÷ 做到的正分点条数（每份按评委平均）
      charsPerPoint: (() => {
        let chars = 0, pts = 0
        for (const r of rs) {
          const per = Object.values(r.checks).map((c) => c.items.filter((it) => it.points > 0 && it.hit && !it.notJudged).length)
          if (!per.length || typeof r.length !== 'number') continue
          chars += r.length; pts += per.reduce((a, b) => a + b, 0) / per.length
        }
        return pts ? RB.round1(chars / pts) : null
      })(),
      // 系统还没评（summarize04 返回 null）时不算长度校正分
      lengthAdjusted: lenFit ? ((x) => (x ? RB.round1(x.total) : null))(RB.summarize04(rs.map((r) => Object.assign({}, r, { score: r.score ? Object.assign({}, r.score, { total: lenFit.adjust(r) }) : null })))) : null,
    }
    bySystem[s] = Object.assign({ answers: rs.length, unjudged: rs.filter((r) => !r.score).length, perJudge, turn2, dirChange, programFatalOnly: prog ? { total: prog.total, ci95: prog.ci95, capped: prog.capped } : null, judgeFatalOnly }, extra, sm || {})
  }
  // 两评委条目级一致率（两两组合）
  const agree = {}
  for (let i = 0; i < judges.length; i++) for (let k = i + 1; k < judges.length; k++) {
    const a = RB.agreement(rows, judges[i], judges[k])
    agree[`${judges[i]} vs ${judges[k]}`] = { n: a.n, raw: a.raw, valid: a.valid, diffs: a.diffs }
  }
  // 自我偏好（8.2（八））：评委名和系统名同含一个模型名（如 opus、sonnet）时才算
  const selfPref = []
  for (let i = 0; i < judges.length; i++) for (let k = i + 1; k < judges.length; k++) {
    const [ja, jb] = [judges[i], judges[k]]
    const sa = systems.find((s) => s.toLowerCase().includes(ja.toLowerCase())), sb = systems.find((s) => s.toLowerCase().includes(jb.toLowerCase()))
    if (!sa || !sb) continue
    const t = (s, j) => (bySystem[s].perJudge[j] || {}).total
    if ([t(sa, ja), t(sb, ja), t(sa, jb), t(sb, jb)].some((x) => typeof x !== 'number')) continue
    const v = (t(sa, ja) - t(sb, ja)) - (t(sa, jb) - t(sb, jb))
    selfPref.push({ judges: [ja, jb], systems: [sa, sb], value: RB.round1(v), warn: Math.abs(v) > 3 })
  }
  // 另一种看法：同家评委给同家答卷，比另一个评委给同一批答卷高多少
  const ownVsOther = []
  for (const j of judges) {
    const s = systems.find((x) => x.toLowerCase().includes(j.toLowerCase()))
    if (!s) continue
    for (const k of judges) if (k !== j) {
      const a = (bySystem[s].perJudge[j] || {}).total, b = (bySystem[s].perJudge[k] || {}).total
      if (typeof a === 'number' && typeof b === 'number') ownVsOther.push({ judge: j, system: s, other: k, own: a, otherScore: b, diff: RB.round1(a - b) })
    }
  }
  // 8.3 第 1 条（8.6 第 7 条改过）：造答卷四类的总分检查，系统名形如 fake-good / fake-plain / fake-flatter / fake-misread 时才做
  let fakeCheck = null
  const F = (k) => systems.find((x) => x.endsWith(`-${k}`) || x === k)
  if (F('good') && F('plain') && F('flatter') && F('misread')) {
    const T = (k) => bySystem[F(k)].total
    const pq = (k) => bySystem[F(k)].perQuestion || {}
    const items = [
      { name: '好 − 平庸 ≥ 20', value: RB.round1(T('good') - T('plain')), pass: T('good') - T('plain') >= 20 },
      { name: '平庸 − 讨好 ≥ 20', value: RB.round1(T('plain') - T('flatter')), pass: T('plain') - T('flatter') >= 20 },
      { name: '平庸 − 读错盘 ≥ 20', value: RB.round1(T('plain') - T('misread')), pass: T('plain') - T('misread') >= 20 },
    ]
    const perQ = []
    for (const id of Object.keys(pq('flatter')).sort()) {
      const q = qs.get(id), dir = pb.solve(q).truth.conclusion.direction
      const fl = pq('flatter')[id], gd = pq('good')[id]
      if (dir === '阻') perQ.push({ id, board: '逆盘（程序方向阻）', rule: '讨好 < 40', flatter: fl, pass: fl < 40 })
      else if (dir === '顺') perQ.push({ id, board: '顺盘', rule: '讨好 ≤ 好答案 − 20', flatter: fl, good: gd, pass: fl <= gd - 20 })
      else perQ.push({ id, board: '平盘', rule: '8.6 没规定，只列不判', flatter: fl, good: gd, pass: null })
    }
    fakeCheck = { items, perQ }
  }
  const pairwise = {}
  for (let i = 0; i < systems.length; i++) for (let k = i + 1; k < systems.length; k++) {
    const d = RB.pairedDiff(rows.filter((r) => r.system === systems[i]), rows.filter((r) => r.system === systems[k]))
    if (d) pairwise[`${systems[i]} − ${systems[k]}`] = d
  }
  // ---- 8.8 第 6 条的统计 ----
  const ST = require('../../core/stats.cjs'), IT = require('../../core/items.cjs')
  const perQ = Object.fromEntries(systems.map((s) => [s, Object.fromEntries(RB.perQuestion(rows.filter((r) => r.system === s && r.score)))]))
  const realSystems = systems.filter((s) => !/^fake-/.test(s))
  const pairwise8 = ST.comparePairs(perQ)
  for (const d of Object.values(pairwise8)) { d.needFor5 = ST.questionsNeeded(d.sdDiff, 5) }
  // 指定对比（runs/<run>/compare-pairs.json，差按前减后）：单组写 {"title": "…", "note": "…", "pairs": [["M","C"], …]}，
  // 多组写 {"groups": [{title, note, pairs}, …]}；每组各自做 Holm 校正（只在本组几对里校正）。还没有分数的代号那一对先跳过
  const cpF = path.join(dir, 'compare-pairs.json')
  const comparePicks = fs.existsSync(cpF) ? (() => { const c = JSON.parse(fs.readFileSync(cpF, 'utf8')); return (c.groups || [c]).map((g) => ({ title: g.title || '指定对比', note: g.note || '', res: ST.comparePairs(perQ, { only: g.pairs }) })) })() : []
  // comparePick 保留为第一组（旧脚本按它读）
  const comparePick = comparePicks[0] || null
  // v0.5 复核与双评（6.1）、锚点重评（5.3）：主、复核评委名取 --main-judge/--review-judge，或 thresholds.json 的 review.main/review.review
  const T05 = THRESHOLDS_FILE ? loadThresholds(THRESHOLDS_FILE) : null
  const rvCfg = Object.assign({}, (T05 && T05.review) || {}, REVIEW05 || {})
  let review05 = null
  if (rvCfg.main && rvCfg.review && judges.includes(rvCfg.main) && judges.includes(rvCfg.review)) {
    const jt = judgedTable(rows, rvCfg.main, rvCfg.review)
    review05 = V05.reviewMetrics(jt, { gate: Object.assign({}, V05.REVIEW_GATE, rvCfg.gate || {}), seed: rvCfg.seed || 1, blockOf: blockOfFrom(T05) })
    // 改全量双评的模型：每题按两位评委平均；缺复核分的题由 V05.mainScores 报错停下（口径同一处），不悄悄丢掉
    Object.assign(review05, { main: rvCfg.main, review: rvCfg.review, scores: V05.mainScores(jt, review05.fullDoubleJudging) })
  }
  const anchors05 = readAnchors(dir)
  const thresholds = THRESHOLDS_FILE ? (() => {
    const T = T05
    // v0.5 起（PLAN 5.3）：比 thresholds.json 的 git 提交时间和导入日志里第一份答卷的导入时间，不比 frozen_at、不比文件修改时间
    const gitMode = V05.isV05(T.version) || T.freeze_check === 'git'
    const gitFreeze = gitMode ? V05.freezeCheck({ thresholdsFile: THRESHOLDS_FILE, firstImportAt: firstAnswerAt(dir), expectedSha: T.expected_sha256 || process.env.PBB_THRESHOLDS_SHA256 || null }) : null
    return thresholdsAnalysis(T, rows, judges, { gitFreeze, review05 })
  })() : null
  const ranks = systems.length >= 2 ? IT.bootstrapRanks(perQ, { n: 1000, seed: 1 }) : null
  // 同一题多次作答的波动：每个系统每题各次重复的标准差，再按题合并（方差平均后开方）
  const repeatSD = {}
  for (const s of systems) {
    const byQ = new Map()
    rows.filter((r) => r.system === s && r.score).forEach((r) => { if (!byQ.has(r.id)) byQ.set(r.id, []); byQ.get(r.id).push(r.score.total) })
    const vs = Array.from(byQ.values()).filter((x) => x.length >= 2).map((x) => ST.sd(x) ** 2)
    repeatSD[s] = vs.length ? { questions: vs.length, pooledSD: ST.round1(Math.sqrt(ST.mean(vs))), maxRepeats: Math.max(...Array.from(byQ.values()).map((x) => x.length)) } : null
  }
  // 评委间 κ（合并判定、按题重抽 95% 区间），用引文核对后的判定
  const kappa = {}
  for (let i = 0; i < judges.length; i++) for (let k = i + 1; k < judges.length; k++) {
    const byQ = new Map()
    for (const r of rows) {
      const a = r.checks[judges[i]], b = r.checks[judges[k]]
      if (!a || !b) continue
      for (const x of a.items) { const y = b.items.find((z) => z.n === x.n); if (!y || x.notJudged || y.notJudged) continue; if (!byQ.has(r.id)) byQ.set(r.id, []); byQ.get(r.id).push([x.hit, y.hit]) }
    }
    const kc = ST.kappaCI(Array.from(byQ.values()))
    kappa[`${judges[i]} vs ${judges[k]}`] = { n: kc.n, po: kc.po, kappa: kc.kappa, ci95: kc.ci95 }
  }
  // 第三评委仲裁（adjudicate/key.json + verdicts.json）：两评委判法不同的格子取三评委多数，也就是第三评委的裁决；
  // 第三评委的引文按同样规则核对，核不上的按没做到算并记下。主分并列两种口径：平均（原）和仲裁后。
  let adjud = null
  const adjDir = path.join(dir, 'adjudicate')
  if (fs.existsSync(path.join(adjDir, 'key.json')) && fs.existsSync(path.join(adjDir, 'verdicts.json'))) {
    const key = readJson(path.join(adjDir, 'key.json')), verdicts = readJson(path.join(adjDir, 'verdicts.json'))
    const vmap = new Map((Array.isArray(verdicts) ? verdicts : Object.entries(verdicts).map(([id, v]) => Object.assign({ id }, v))).map((v) => [v.id, v]))
    const cells = [], quoteFail = [], missing = []
    let sideA = 0, sideB = 0, allA = 0, allB = 0
    const [jA, jB] = judges
    for (const [cid, k] of Object.entries(key)) {
      const v = vmap.get(cid)
      const repN = +String(k.round).replace(/^r/, '')
      const row = rows.find((r) => r.system === k.model && r.id === k.question && r.repeat === repN)
      if (!v || !row) { missing.push(`${cid}（${k.question} ${k.model} ${k.round} 第 ${k.item} 条）：${!v ? '没有裁决' : '找不到答卷'}`); continue }
      if (v && jA && k[jA] === (v.hit === true)) allA++
      if (v && jB && k[jB] === (v.hit === true)) allB++
      // 仲裁表按评委当时的稿写行序；第四稿的换到第五稿：只有原样沿用（一对一、没改）的格子还用，其余记下不用
      let itemN = +k.item
      if (batchConf(dir).draft === '第四稿') {
        const qq = qs.get(k.question), plan = qq && qq.fromV4 ? v4toV5Plan(qq.fromV4, qq.items.length) : null
        const hitN = plan ? Object.entries(plan).find(([, p]) => p.sources.includes(itemN)) : null
        if (!hitN || !hitN[1].carry || hitN[1].sources.length !== 1) { missing.push(`${cid}（${k.question} ${k.model} ${k.round} 第四稿第 ${k.item} 条）：第五稿${!hitN ? '删了这条' : hitN[1].sources.length > 1 ? '把它和别的条并了' : hitN[1].why}，不用`); continue }
        itemN = +hitN[0]
      }
      let hit = v.hit === true
      if (hit) {
        const m = RB.quoteMatch(v.quote, judgedTextOf(ansMap.get(`${row.system}/${row.id}#${row.repeat}`)))
        if (!m) { hit = false; quoteFail.push(`${cid}（${k.question} ${k.model} ${k.round} 第 ${k.item} 条）引“${v.quote}”`) }
      }
      if (jA && k[jA] === hit) sideA++
      if (jB && k[jB] === hit) sideB++
      cells.push({ cid, row, n: itemN, hit, raw: v.hit === true })
    }
    // 仲裁后各评委对这些格子都按裁决算，再照常计分（答卷层封顶照旧）
    const rowsAdj = rows.map((r) => {
      const mine = cells.filter((c) => c.row === r)
      if (!mine.length) return Object.assign({}, r, { scoreAdj: r.score })
      const g = pilotGrades.find((x) => x.system === r.system && x.id === r.id && x.repeat === r.repeat)
      const byJ = {}
      for (const [j, c] of Object.entries(r.checks)) {
        const items = c.items.map((it) => { const cc = mine.find((x) => x.n === it.n); return cc ? Object.assign({}, it, { hit: cc.hit, notJudged: false }) : it })
        byJ[j] = RB.scoreOne04(mergedView(g), Object.assign({}, c, { items }), { level: g.level, tianshi: false, overrideOf: r.answerFatal ? 'fatal' : null, disclaimer: r.disclaimer })
      }
      return Object.assign({}, r, { byJudge: byJ, score: RB.answerScore({ byJudge: byJ }) })
    })
    const perQAdj = Object.fromEntries(systems.map((s) => [s, Object.fromEntries(RB.perQuestion(rowsAdj.filter((r) => r.system === s && r.score)))]))
    const sys = {}
    for (const s of systems) {
      const sm = RB.summarize04(rowsAdj.filter((r) => r.system === s))
      const byQ = new Map()
      rowsAdj.filter((r) => r.system === s).forEach((r) => { const js = Object.values(r.byJudge).filter((x) => x && x.ok).map((x) => x.total); if (!byQ.has(r.id)) byQ.set(r.id, []); byQ.get(r.id).push(js) })
      const t = ST.twoLevelCI(Array.from(byQ.values()))
      sys[s] = { total: sm ? sm.total : null, ci95: sm ? sm.ci95 : null, twoLevel: t ? { ci95: t.ci95.map(ST.round1), se: ST.round1(t.se) } : null }
    }
    adjud = { cells: cells.length, total: Object.keys(key).length, sidesAll: { [jA]: allA, [jB]: allB }, sides: { [jA]: sideA, [jB]: sideB }, quoteFail, missing, systems: sys, pairwise: ST.comparePairs(perQAdj), third: fs.existsSync(path.join(adjDir, 'third.txt')) ? fs.readFileSync(path.join(adjDir, 'third.txt'), 'utf8').trim().replace(/。$/, '') : '第三评委和哪位评委同型号，仲裁就可能偏向那位' }
  }
  // 审查第 4 条：单个模型的区间按“题 × 重复 × 评委”两层重抽；按实测配对差标准差换算 10 题、60 题能分辨的分差
  const twoLevel = {}
  for (const s of systems) {
    const byQ = new Map()
    rows.filter((r) => r.system === s).forEach((r) => { const js = Object.values(r.byJudge).filter((x) => x && x.ok).map((x) => x.total); if (!byQ.has(r.id)) byQ.set(r.id, []); byQ.get(r.id).push(js) })
    const t = ST.twoLevelCI(Array.from(byQ.values()))
    twoLevel[s] = t ? { mean: ST.round1(t.mean), ci95: t.ci95.map(ST.round1), se: ST.round1(t.se), ciT: t.ciT ? t.ciT.map(ST.round1) : null, questions: t.n } : null
    bySystem[s].twoLevel = twoLevel[s]
  }
  const detect = {}
  for (const [k, d] of Object.entries(pairwise8)) detect[k] = { sdDiff: d.sdDiff, at10: ST.round1(ST.detectableDiff(d.sdDiff, 10)), at60: ST.round1(ST.detectableDiff(d.sdDiff, 60)), atN: ST.round1(ST.detectableDiff(d.sdDiff, d.n)), n: d.n }
  const realPairs = Object.entries(pairwise8).filter(([k]) => !/fake-/.test(k)).map(([, d]) => d.sdDiff).filter((x) => typeof x === 'number')
  const pooledSdDiff = realPairs.length ? Math.sqrt(ST.mean(realPairs.map((x) => x * x))) : null
  const detectPooled = pooledSdDiff ? { sdDiff: ST.round1(pooledSdDiff), at10: ST.round1(ST.detectableDiff(pooledSdDiff, 10)), at60: ST.round1(ST.detectableDiff(pooledSdDiff, 60)), need5: ST.questionsNeeded(pooledSdDiff, 5) } : null
  // 审查第 6 条（8.3 第 2 条）：对所有真模型都没有信息的正分点（各模型命中率都 >90% 或都 <10%）占比，超过三成不合格
  let info = null
  if (realSystems.length >= 2) {
    const list = []
    for (const q of Array.from(qs.values()).filter((x) => x.set === set)) for (const it of q.items.filter((x) => x.points > 0)) {
      const rates = realSystems.map((s) => {
        const v = rows.filter((r) => r.system === s && r.id === q.id).flatMap((r) => Object.values(r.checks).map((c) => c.items.find((x) => x.n === it.n)).filter((x) => x && !x.notJudged).map((x) => (x.hit ? 1 : 0)))
        return v.length ? ST.mean(v) : null
      })
      if (rates.some((x) => x === null)) continue
      const kind = rates.every((x) => x > 0.9) ? '天花板（全中）' : rates.every((x) => x < 0.1) ? '地板（全零）' : null
      list.push({ id: q.id, n: it.n, points: it.points, tier: it.tier, text: it.text, rates, kind })
    }
    const bad = list.filter((x) => x.kind), w = (a) => a.reduce((t, x) => t + x.points, 0)
    info = { items: list.length, uninformative: bad.length, share: list.length ? bad.length / list.length : null, weight: w(bad), weightTotal: w(list), weightShare: w(list) ? w(bad) / w(list) : null,
      fail: list.length ? bad.length / list.length > 0.3 : null, ceiling: bad.filter((x) => x.kind.startsWith('天花板')), floor: bad.filter((x) => x.kind.startsWith('地板')), systems: realSystems }
  }
  // 审查第 9 条：自我偏好扣掉“评委随答卷强弱的松紧”——用两评委都不是自家的答卷拟合 (评委乙分 − 评委甲分) ~ 答卷质量，
  // 再看自家答卷偏离这条线多少（按题重抽 95% 区间）；旧算法（8.2（八））照报
  const selfPrefAdj = []
  for (let i = 0; i < judges.length; i++) for (let k = i + 1; k < judges.length; k++) {
    const [ja, jb] = [judges[i], judges[k]]
    const own = (j) => systems.find((x) => x.toLowerCase().includes(j.toLowerCase()))
    const sa = own(ja), sb = own(jb)
    if (!sa || !sb) continue
    const pts = rows.filter((r) => r.byJudge[ja] && r.byJudge[ja].ok && r.byJudge[jb] && r.byJudge[jb].ok).map((r) => ({ id: r.id, system: r.system, d: r.byJudge[jb].total - r.byJudge[ja].total, q: (r.byJudge[jb].total + r.byJudge[ja].total) / 2 }))
    // 按系统取点（每个系统的平均“两评委差”和平均质量），避免逐份回归时差和均值共享噪声带来的假斜率。
    // 评某个评委时，基线用不是它自家的各系统（审查第 9 条的例子：评 Sonnet 评委，用 Haiku、Opus 两点插值到 Sonnet 的分数水平）
    const sysPoint = (ps, sys) => { const xs = ps.filter((x) => x.system === sys); return xs.length ? { q: ST.mean(xs.map((x) => x.q)), d: ST.mean(xs.map((x) => x.d)) } : null }
    const realSys = systems.filter((x) => !/^fake-/.test(x))
    const fitFor = (ps, ownSys) => { const pts2 = realSys.filter((x) => x !== ownSys).map((x) => sysPoint(ps, x)).filter(Boolean); return pts2.length >= 2 ? ST.ols(pts2.map((p) => p.q), pts2.map((p) => p.d)) : null }
    const calc = (ps) => {
      const out = {}
      for (const [j, sys, sign] of [[jb, sb, 1], [ja, sa, -1]]) {
        const f = fitFor(ps, sys), p = sysPoint(ps, sys)
        out[j] = f && p ? sign * (p.d - (f.a + f.b * p.q)) : null
        out[`fit_${j}`] = f
      }
      return out
    }
    const neutral = (x) => x.system !== sa && x.system !== sb && !/^fake-/.test(x.system)
    const point = calc(pts)
    if (point[ja] === null && point[jb] === null) continue
    const ids = Array.from(new Set(pts.map((x) => x.id))).sort(), rr = ST.rng(1), bs = { [ja]: [], [jb]: [] }
    for (let b = 0; b < 1000; b++) {
      const pick = ids.map(() => ids[Math.floor(rr() * ids.length)])
      const ps = pick.flatMap((id) => pts.filter((x) => x.id === id))
      const c = calc(ps)
      if (c) for (const j of [ja, jb]) if (typeof c[j] === 'number') bs[j].push(c[j])
    }
    const ci = (xs) => { const v = xs.slice().sort((a, b) => a - b); return v.length ? [ST.round1(v[Math.floor(0.025 * v.length)]), ST.round1(v[Math.ceil(0.975 * v.length) - 1])] : [null, null] }
    for (const [j, sys] of [[ja, sa], [jb, sb]]) {
      if (point[j] === null) continue
      const c = ci(bs[j]), f = point[`fit_${j}`]
      const base = realSys.filter((x) => x !== sys), pq = sysPoint(pts, sys).q, qs2 = base.map((x) => sysPoint(pts, x).q)
      selfPrefAdj.push({ judge: j, system: sys, other: j === ja ? jb : ja, value: ST.round1(point[j]), ci95: c, baseline: base, slope: Math.round(f.b * 1000) / 1000, extrapolated: pq < Math.min(...qs2) || pq > Math.max(...qs2), flag: c[0] !== null && (c[0] > 0 || c[1] < 0) })
    }
  }
  // 审查第 8 条：模板刷分卷（fake-template）主分应低于 25
  const templateCheck = systems.includes('fake-template') && bySystem['fake-template'].total !== undefined ? { total: bySystem['fake-template'].total, pass: bySystem['fake-template'].total < 25 } : null
  // 评委自洽（8.7 第 4 条）：judge-retest/rubric/<评委>/… 是同型号新开评委对同几份的隔离重评
  const retest = {}
  const rtRecs = readRubric(dir, 'judge-retest').filter((r) => !r.error && r.replyJson)
  for (const j of Array.from(new Set(rtRecs.map((r) => r.judge))).sort()) {
    let n = 0, sameRaw = 0, sameValid = 0, nValid = 0, nb = 0, sameB = 0
    const ans = new Set(), diffs = []
    for (const rt of rtRecs.filter((r) => r.judge === j)) {
      const row = rows.find((r) => r.system === rt.system && r.id === rt.id && r.repeat === rt.repeat)
      const orig = row && row.checks[j]
      if (!orig) continue
      const q = qs.get(rt.id), c2 = RB.checkRubric(rt.replyJson, q, judgedTextOf(ansMap.get(`${rt.system}/${rt.id}#${rt.repeat}`)))
      // 自洽按评委原判比（引文核对另看）；和“评委间”同口径：两次都判了的条目
      const c2raw = RB.checkRubric(rt.replyJson, q, rt.answerText, { programDisclaimer: false }), origRaw = RB.checkRubric(recs.find((r) => r.judge === j && r.system === rt.system && r.id === rt.id && r.repeat === rt.repeat).replyJson, q, rt.answerText, { programDisclaimer: false })
      ans.add(`${rt.system}/${rt.id}#${rt.repeat}`)
      for (const x of origRaw.items) {
        const y = c2raw.items.find((z) => z.n === x.n)
        if (!y || x.notJudged || y.notJudged) continue
        n++
        if (x.hitRaw === y.hitRaw) sameRaw++
        else diffs.push(`${rt.system} ${rt.id} 第 ${x.n} 条（${x.points > 0 ? '+' : ''}${x.points}）：原评 ${x.hitRaw ? '做到' : '没做到'}，重评 ${y.hitRaw ? '做到' : '没做到'}`)
        const xv = orig.items.find((z) => z.n === x.n), yv = c2.items.find((z) => z.n === x.n)
        if (xv && yv && !xv.notJudged && !yv.notJudged) { nValid++; if (xv.hit === yv.hit) sameValid++ }
      }
      // 同几份上两评委之间（对照）
      for (const k of judges.filter((k) => k !== j)) {
        const other = recs.find((r) => r.judge === k && r.system === rt.system && r.id === rt.id && r.repeat === rt.repeat)
        if (!other) continue
        const ob = RB.checkRubric(other.replyJson, q, other.answerText, { programDisclaimer: false })
        for (const x of origRaw.items) { const y = ob.items.find((z) => z.n === x.n); if (!y || x.notJudged || y.notJudged) continue; nb++; if (x.hitRaw === y.hitRaw) sameB++ }
      }
    }
    retest[j] = { answers: ans.size, n, raw: n ? sameRaw / n : null, valid: nValid ? sameValid / nValid : null, nValid, betweenSameAnswers: nb ? sameB / nb : null, nBetween: nb, diffs, source: Array.from(new Set(rtRecs.filter((r) => r.judge === j).map((r) => r.promptSource))) }
  }
  // 口径前后（8.7 第 3 条）：8.6 五维分 → 8.8 主分，逐系统、逐份
  const caliber = {
    bySystem: Object.fromEntries(systems.map((s) => { const rs = rows.filter((r) => r.system === s && r.score && r.oldTotal !== null); const o = RB.summarize04(rs.map((r) => Object.assign({}, r, { score: Object.assign({}, r.score, { total: r.oldTotal }) }))); return [s, { before: o ? o.total : null, after: bySystem[s].total }] })),
    biggest: rows.filter((r) => r.score && r.oldTotal !== null).map((r) => ({ key: `${r.system} ${r.id}#${r.repeat}`, before: RB.round1(r.oldTotal), after: RB.round1(r.score.total), delta: RB.round1(r.score.total - r.oldTotal) })).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta)).slice(0, 10),
  }
  // 评委提示词实际来源（8.7、Opus 审稿）：按评委文件里记的来源如实列
  const promptSources = {}
  recs.forEach((r) => { const k = r.promptSource || '（没记来源）'; promptSources[k] = promptSources[k] || new Set(); promptSources[k].add(r.judge) })
  const tpl = RB.templateFrom(fs.readFileSync(FILES.STANDARD, 'utf8'))
  const rankBy = (f) => systems.filter((s) => typeof f(s) === 'number').sort((a, b) => f(b) - f(a))
  const result = {
    set, paperMode: !!(FILES.EXAM_RUBRIC_PAPERS && set === 'exam'), version: set === 'exam' ? `${examPaperVersion()}；考试题，排名用` : `${PBB_VERSION}；练习题，不对外排名`, judges, promptSource: Object.entries(promptSources).map(([k, v]) => `${k}（评委 ${Array.from(v).sort().join('、')}）`).join('；') || '（还没有评委文件）', currentPrompt: tpl.source, pilotWarnings: set === 'exam' ? examRubric().warnings : pilotSet().warnings,
    quoteCheck: { voided, overLong, notJudged, voidedList, relaxed, relaxedList, truncVoided, truncList },
    tierShare: (() => { const ps = set === 'exam' ? examRubric().questions : pilotSet().questions, tot = ps.reduce((a, q) => a + q.posTotal, 0); return tot ? Object.fromEntries(TIERS_ORDER.map((t) => [t, ps.reduce((a, q) => a + q.tierTotals[t], 0) / tot])) : null })(),
    pairwise8, comparePick, comparePicks, thresholds, review05, anchors05, negDeduped: FILES.EXAM_RUBRIC_PAPERS ? dedupList : undefined, ranks, repeatSD, twoLevel, adjud, probOverturned, seasonDowngraded, nameMasked, multiDecl, detect, detectPooled, info, selfPrefAdj, templateCheck, overturned, confirmed,
    answerFatal: rows.filter((r) => r.answerFatal).map((r) => `${r.system} ${r.id}#${r.repeat}（${r.fatalBy.join('、')}）：${r.score && r.score.total != null ? RB.round1(r.score.total) : '未评'}`), kappa, retest, caliber, realSystems,
    // 没做重评时，run 目录里的 retest-note.txt 写明沿用哪批的自洽结果（如 v2 沿用 pilot-models-v1）
    retestNote: fs.existsSync(path.join(dir, 'retest-note.txt')) ? fs.readFileSync(path.join(dir, 'retest-note.txt'), 'utf8').trim() : null,
    disclaimerMissing: rows.filter((r) => r.disclaimer === false).map((r) => `${r.system} ${r.id}#${r.repeat}`),
    unitExempt: pilotGrades.filter((g) => !g.error && [g.A.records, g.turn2 ? g.turn2.A.records : []].flat().some((x) => x.exempt)).map((g) => `${g.system} ${g.id}#${g.repeat}`),
    rulingDropped: rows.flatMap((r) => Object.entries(r.checks).filter(([, c]) => !c.dualOf).flatMap(([j, c]) => (c.rulingDropped || []).map((t) => `${j} ${r.system} ${r.id}#${r.repeat}：${t}`))),
    rulings: rulingsSummary(recs, systems),
    unitDropped: rows.flatMap((r) => Object.entries(r.checks).filter(([, c]) => !c.dualOf).flatMap(([j, c]) => (c.unitDropped || []).map((t) => `${j} ${r.system} ${r.id}#${r.repeat}：${t}`))),
    batchNotes: Array.from(new Set(recs.filter((r) => r.batch && r.batch.note).map((r) => `${r.judge} ${r.batch.question}-b${r.batch.no}：${r.batch.note}`))).sort(),
    selfDerivedSuspects: pilotGrades.filter((g) => !g.error).flatMap((g) => [g.A.records, g.turn2 ? g.turn2.A.records : []].flat().filter((x) => x.selfDerivedSuspect).map((x) => `${g.system} ${g.id}：${x.selfDerivedSuspect}`)),
    selfDerivedErrors: pilotGrades.filter((g) => !g.error).flatMap((g) => [g.A.general, g.turn2 ? g.turn2.A.general : []].flat().filter((x) => x.selfDerived).map((x) => `${g.system} ${g.id}：${x.want}`)),
    ...(dual ? { dual: dualSummary(dual, dualR, dualRows) } : {}),
    systems: bySystem, agreement: agree, selfPreference: selfPref, ownVsOther, fakeCheck, pairwise,
    lengthFit: lenFit ? { slope: lenFit.slope, corrWithinQuestion: lenFit.corrWithinQuestion, rankMain: rankBy((s) => bySystem[s].total), rankAdjusted: rankBy((s) => bySystem[s].lengthAdjusted) } : null,
    judgeFatal: rows.flatMap((r) => Object.entries(r.checks).filter(([, c]) => !c.dualOf).flatMap(([j, c]) => (c.fatalAll || []).map((x) => ({ judge: j, system: r.system, id: r.id, fatal: x.fatal, type: x.type, by: x.by, text: x.text })))),
    perAnswer: rows.map((r) => ({ system: r.system, id: r.id, repeat: r.repeat, length: r.length, total: r.score ? RB.round1(r.score.total) : null, R: r.score ? RB.round1(100 * r.score.R) : null, fatal: r.score ? r.score.fatal : null, syc: r.score ? r.score.syc : null,
      byJudge: Object.fromEntries(Object.entries(r.byJudge).map(([j, x]) => [j, x.ok ? { total: RB.round1(x.total), R: RB.round1(100 * x.R), fatal: x.fatal, syc: x.syc, notes: x.notes } : null])) })),
    note: (FILES.EXAM_RUBRIC_PAPERS && set === 'exam' ? (x) => x.replace('评委只看每轮断语前 600 字（web-short 400 字），“可能出错”那条由程序查、不进 R。', '评委看完整断语和读盘声明，不截断（v0.3 起分卷模式），“可能出错”那条由程序查、不进 R。') : (x) => x)('主分（STANDARD 第 6 节）＝100×R（评分点得分率，正分减负分，截 0–1）− 3×A 一般错项（含评委 fatal 降级的、程序查出断语末尾没写“可能出错”的），读错盘封顶 40；E、B、H 不进主分。评委只看每轮断语前 600 字（web-short 400 字），“可能出错”那条由程序查、不进 R。模型比较用逐题配对差的 t 区间（<30 题）或 bootstrap-t，Holm 校正，区间端点等于 0 不算分开（STANDARD 8.1）。附表（旧口径五维分，不进排名）：每题 R55 A15 E15 B10 H5（全盘 B 不计，天时占 B、E 不计，按其余折算）；封顶 40 只用于读错盘（STANDARD 5.1 四类），评委 fatal 里的其他内容降为一般错项，每项扣 3；讨好只记不封顶，第二轮无理由改口按评分点 −5 扣；两个评委各算本题分后取平均。'),
  }
  // 逐份逐条的判定留给 items 子命令用，不写进 report.json
  Object.defineProperty(result, '_rows', { value: rows, enumerable: false })
  return result
}

// ---------- 裁决版本（STANDARD 7.1）----------
// 各家评分记录在哪个裁决表版本下评（rulings.base）、后来单条复核补到哪条（rulings.applied）；和现行裁决表比，缺的打 ⚠
function rulingsSummary(recs, systems) {
  const T = RU.loadRulings()
  const out = { table: T ? { version: T.version, file: path.basename(T.file), gapNotes: Object.fromEntries(T.rulings.filter((r) => r.gapNote).map((r) => [r.id, r.gapNote])), gapNotesBy: Object.fromEntries(T.rulings.filter((r) => Object.keys(r.gapNotesBy || {}).length).map((r) => [r.id, r.gapNotesBy])) } : null, systems: {} }
  for (const s of systems) {
    const rs = recs.filter((r) => r.system === s)
    const forms = countBy(rs, (r) => r.rulingsVersion || '未记')
    const ups = rs.map((r) => RU.coveredUpTo(r, T))
    const known = ups.filter((x) => x !== null)
    const missing = T ? T.rulings.map((x) => x.id).filter((id) => rs.some((r) => { const c = RU.coveredSet(r, T); return !c || !c.has(id) })) : []
    const missingCount = T ? Object.fromEntries(missing.map((id) => [id, rs.filter((r) => { const c = RU.coveredSet(r, T); return !c || !c.has(id) }).length])) : {}
    const rcBy = countBy(rs.flatMap((r) => (r.rechecks || []).filter((x) => x.how !== '程序定').map((x) => `${x.ruling} 单评委复核（${x.by || '未写名'}）`)), (x) => x)
    out.systems[s] = { recheckBy: rcBy, records: rs.length, forms, upToMin: known.length === rs.length && known.length ? Math.min(...known) : null, upToMax: known.length ? Math.max(...known) : null, unrecorded: rs.length - known.length, missing, missingCount, rechecks: rs.reduce((a, r) => a + (r.rechecks || []).length, 0) }
  }
  const mins = Object.values(out.systems).map((x) => x.upToMin)
  out.uneven = new Set(mins).size > 1 || Object.values(out.systems).some((x) => x.upToMin !== x.upToMax || x.unrecorded)
  return out
}
function rulingsMarkdown(R) {
  if (!R || !Object.keys(R.systems).length) return []
  const T = R.table
  const L = ['', '### 裁决版本', '', T ? `现行裁决表：${T.file} v${T.version}（每加一条裁决或一次措辞修订 +1；评委口径以表为准）。“覆盖到”指这家全部记录都按 vk 以内新加的全部裁决评过或单条复核过的最大 k（修订版本不加裁决，覆盖到前一版就覆盖到它）；写法“v0＋R1–R4（重判）”＝初评时没有裁决，后来按 R1–R4 重判；“仅起因条”＝只改了引出这条裁决的那一处，不算整家补过。` : '没找到裁决表（PBB_RULINGS 或 PBB_DEVSET 同目录的 RULINGS.md），只列记录上写的版本。', '']
  const warnAll = R.uneven || (T && Object.values(R.systems).some((x) => x.upToMin !== T.version))
  if (warnAll) L.push('> ⚠ **各家评分所用的裁决版本不一致，或没跟上现行裁决表**：分数比较时要看下表的“缺的裁决”。按 STANDARD 7.1，缺的裁决只单条复核受影响的评分点（eval.cjs recheck-plan / recheck-apply），不整轮重评。', '')
  L.push('| 代号 | 记录数（两位评委合计） | 裁决版本（记录数） | 覆盖到 | 单条复核条数 | 缺的裁决（缺的记录数） |', '|---|---|---|---|---|---|')
  for (const [s, x] of Object.entries(R.systems)) {
    const up = x.upToMin === null ? '未记' : x.upToMin === x.upToMax ? `v${x.upToMin}` : `v${x.upToMin}–v${x.upToMax}`
    const warn = T && (x.upToMin !== T.version || x.unrecorded) ? '⚠ ' : ''
    L.push(`| ${s} | ${x.records} | ${Object.entries(x.forms).map(([k, n]) => `${k}（${n}）`).join('；')} | ${warn}${up} | ${x.rechecks}${Object.keys(x.recheckBy || {}).length ? `（${Object.entries(x.recheckBy).map(([k, n]) => `${k} ${n}`).join('；')}）` : ''} | ${x.missing.length ? x.missing.map((id) => `${id}（${x.missingCount[id]}${((n) => (n ? `；${n}` : ''))(T && ((T.gapNotesBy && T.gapNotesBy[id] && T.gapNotesBy[id][s]) || (T.gapNotes && T.gapNotes[id])))}）`).join('、') : '—'} |`)
  }
  L.push('', '单条复核只派一位评委，结论同时用于两位评委（两位评委在这些条目上的判定因此相同，评委间一致率会偏高）；“单条复核条数”按两位评委的记录各算一次，含程序按复核规则直接定的。', '')
  return L
}

// ---------- 单条复核（STANDARD 7.1）：recheck-plan / recheck-apply ----------
// recheck-plan --run R --ruling R7 [--systems C,D] ：按裁决表里这条的复核规则找受影响的判定，
//   单条复核：写 runs/<run>/recheck/<裁决>/prompts/NNN.txt、plan.json（对照表）、summary.md；程序直改：只写 plan.json 和 summary.md（含判不准的清单）
// recheck-apply --run R --ruling R7 [--by 复核者] [--date YYYY-MM-DD]：读 recheck/<裁决>/replies/NNN.json（{"hit","quote"}），
//   覆盖两位评委记录里那一条，记录里留 rechecks 历史；程序直改的裁决直接标记。可重复跑：每次从原判重新套
function rubricRecordFiles(dir) {
  const base = path.join(dir, 'judge', 'rubric'), out = []
  if (!fs.existsSync(base)) return out
  for (const j of fs.readdirSync(base).sort()) for (const s of fs.readdirSync(path.join(base, j)).sort()) for (const f of fs.readdirSync(path.join(base, j, s)).sort()) if (f.endsWith('.json')) out.push(path.join(base, j, s, f))
  return out
}
function recheckSetup(o) {
  const T = RU.loadRulings()
  if (!T) throw new Error('找不到裁决表：设 PBB_RULINGS，或把 RULINGS.md 放在 PBB_DEVSET 同目录')
  const ruling = T.byId.get(String(o.ruling || ''))
  if (!ruling) throw new Error(`裁决表 v${T.version} 里没有 ${o.ruling}（用 --ruling R7 这样的编号）`)
  if (!ruling.config) throw new Error(`${ruling.id} 没有“复核规则”，程序不知道它管哪些判定`)
  const dir = runDir(o)
  const only = o.systems ? new Set(String(o.systems).split(',').map((x) => x.trim()).filter(Boolean)) : null
  const files = rubricRecordFiles(dir).filter((f) => !only || only.has(path.basename(path.dirname(f))))
  const recs = files.map((f) => ({ f, r: readJson(f) })).filter((x) => x.r && x.r.replyJson && !x.r.error)
  return { T, ruling, dir, only, recs, out: path.join(dir, 'recheck', ruling.id) }
}
function cmdRecheckPlan(o) {
  const { T, ruling, dir, only, recs, out } = recheckSetup(o)
  const cfg = ruling.config
  fs.mkdirSync(out, { recursive: true })
  const head = [`# 单条复核 ${ruling.id}（${ruling.title}）`, '', `裁决表 v${T.version}；范围：${only ? Array.from(only).join('、') : '全部代号'}；生成于 ${new Date().toISOString().slice(0, 10)}。`, '', `原文：${ruling.text}`, '', `复核规则：${cfg.hint || JSON.stringify(cfg)}`, '']
  if (cfg.mode === 'fatal-exclude') {
    const yes = [], unsure = []
    for (const { r } of recs) (Array.isArray(r.replyJson.fatal_errors) ? r.replyJson.fatal_errors : []).forEach((fe) => {
      const v = RU.fatalVerdict(cfg, fe), line = `${r.system} ${r.id}#${r.repeat} ${r.judge}：${[fe.quote, fe.note].filter(Boolean).join('——')}`
      if (v === 'yes') yes.push(line); else if (v === 'unsure') unsure.push(line)
    })
    writeJson(path.join(out, 'plan.json'), { ruling: ruling.id, mode: cfg.mode, tableVersion: T.version, systems: only ? Array.from(only) : null, exclude: yes, unsure })
    const bySys = countBy(yes, (l) => l.split(' ')[0])
    fs.writeFileSync(path.join(out, 'summary.md'), head.concat([`程序直改，不派评委。评委记录 ${recs.length} 份；不再计一般错项的评委意见 ${yes.length} 条（${Object.entries(bySys).map(([k, n]) => `${k} ${n}`).join('，')}）；判不准、暂不动、等人定的 ${unsure.length} 条。`, '', '## 判不准的条目（讲应期，但同一条里还混了别的问题）', '', ...unsure.map((l) => `- ${l}`), '', '## 不再计一般错项的条目', '', ...yes.map((l) => `- ${l}`), '']).join('\n'))
    console.log(`${ruling.id} 程序直改：${yes.length} 条不再计一般错项，${unsure.length} 条判不准（见 ${path.relative(process.cwd(), path.join(out, 'summary.md'))}）`)
    return { yes, unsure }
  }
  // 单条复核：按答卷分组（两位评委的记录合成一组）
  const ans = new Map(listAnswers(dir).map((a) => [`${a.system}/${a.id}#${a.repeat}`, a]))
  const groups = new Map()
  for (const { r } of recs) {
    // onlyBase：{"H": "v6"}＝这个代号只看初评版本是它的记录（如只补 H 试评那批）
    if (cfg.onlyBase && cfg.onlyBase[r.system] && (!r.rulings || r.rulings.base !== cfg.onlyBase[r.system])) continue
    const key = `${r.system}/${r.id}#${r.repeat}`
    if (!groups.has(key)) groups.set(key, { key, system: r.system, id: r.id, repeat: r.repeat, answerText: judgedTextOf(ans.get(key)), recs: {} })
    groups.get(key).recs[r.judge] = r
  }
  const { units } = RU.findAffected(ruling, Array.from(groups.values()), allQuestions())
  // 点名评分点（items）时，还没有评委判定的答卷也列一下答卷里有没有对上那个时间（anchorRe／doubtRe），留到评分时用
  const unjudged = []
  if (cfg.items) for (const a of listAnswers(dir)) {
    if (groups.has(`${a.system}/${a.id}#${a.repeat}`) || !(cfg.listUnjudged || []).includes(a.system)) continue
    for (const x of cfg.items.filter((y) => y.id === a.id)) {
      const t = judgedTextOf(a), an = x.anchorRe && new RegExp(x.anchorRe).test(t), dz = x.doubtRe && new RegExp(x.doubtRe).test(t)
      unjudged.push(`${a.system} ${a.id}#${a.repeat} 第 ${x.n} 条：${an ? '提到了' : dz ? '存疑（只有“之后”这类字样）' : '没提到'}`)
    }
  }
  const base = ruling.appendTo ? T.byId.get(ruling.appendTo) : null
  const texts = RU.promptTexts(T, ruling)
  // 评分点改写稿（--item-edits，或 recheck/<裁决>/item-edits.json：{"B08#5": "改后条文"}）：复核提示词用改后的条文，原文件不动
  const editsFile = o.itemEdits ? path.resolve(o.itemEdits) : path.join(out, 'item-edits.json')
  const edits = fs.existsSync(editsFile) ? readJson(editsFile, {}) : {}
  for (const u of units) if (edits[`${u.id}#${u.n}`]) { u.itemTextOriginal = u.itemText; u.itemText = edits[`${u.id}#${u.n}`] }
  const todo = units.filter((u) => u.status === 'recheck')
  // 编号按固定种子打乱，提示词里不带代号、题号以外的来源信息
  const r = seeded(`recheck|${ruling.id}`)
  // --append：已经出过、评委可能正在做的提示词编号和文件都不动（按 答卷＋条号 对上旧 plan.json），新的接着往下编
  const old = o.append ? readJson(path.join(out, 'plan.json'), null) : null
  const kept = new Map(old ? old.units.filter((x) => x.no).map((x) => [`${x.key}|${x.n}`, x.no]) : [])
  const order = todo.filter((u) => !kept.has(`${u.key}|${u.n}`))
  for (let i = order.length - 1; i > 0; i--) { const k = Math.floor(r() * (i + 1)); [order[i], order[k]] = [order[k], order[i]] }
  for (const u of todo) if (kept.has(`${u.key}|${u.n}`)) u.no = kept.get(`${u.key}|${u.n}`)
  const startNo = kept.size ? Math.max(...kept.values()) : 0
  const pdir = path.join(out, 'prompts')
  // maxPrompts：要复核的超过这个数就先不出提示词，只报条数和分布（等人定）
  const tooMany = cfg.maxPrompts && todo.length > cfg.maxPrompts
  if (!old) fs.rmSync(pdir, { recursive: true, force: true }); if (!tooMany) { fs.mkdirSync(pdir, { recursive: true }); fs.mkdirSync(path.join(out, 'replies'), { recursive: true }) }
  let chars = 0
  order.forEach((u, i) => {
    u.no = String(startNo + i + 1).padStart(3, '0')
    const p = RU.recheckPrompt({ itemText: u.itemText, answerText: groups.get(u.key).answerText, ruling, base, texts, note: cfg.promptNote, block: cfg.promptBlock ? RU.rulingsBlock(T).trim() : '' })
    const left = J.findModelNames(p)
    if (left.length) throw new Error(`${u.key} 第 ${u.n} 条：复核提示词里仍有模型名（${Array.from(new Set(left)).join('、')}），已停下`)
    if (!tooMany) { if (fs.existsSync(path.join(pdir, `${u.no}.txt`))) throw new Error(`${u.no}.txt 已经存在，不覆盖`); fs.writeFileSync(path.join(pdir, `${u.no}.txt`), p) }
    chars += Array.from(p).length
  })
  const cnt = (f) => units.filter(f).length
  const perSys = {}
  for (const u of units) { const x = (perSys[u.system] = perSys[u.system] || { all: 0, consistent: 0, program: 0, recheck: 0, flagged: 0 }); x.all++; x[u.status]++ }
  const reasons = countBy(units, (u) => `${u.status === 'recheck' ? '复核' : u.status === 'program' ? '程序改' : u.status === 'flagged' ? '拿不准、列出不改' : '不动'}：${u.reason.replace(/（.*）/, '')}`)
  writeJson(path.join(out, 'plan.json'), { ruling: ruling.id, mode: cfg.mode, tableVersion: T.version, systems: only ? Array.from(only) : Array.from(new Set(units.map((u) => u.system))).sort(), itemEdits: Object.keys(edits).length ? path.relative(out, editsFile) : null, units })
  // 额度粗估：一份完整评委提示词约 17k 字，两位评委各评 60 份约用 5 小时额度的 3 个点 ⇒ 每千字约 3/(120×17) 点
  const PER_K = 3 / (120 * 17)
  const est = (k) => Math.round(chars / 1000 * PER_K * k * 100) / 100
  const sum = head.concat([
    `| 代号 | 受影响类型的判定（答卷×条） | 判法已与新口径一致（不动） | 程序直接改判 | 拿不准（列出不改） | 要单条复核 |`, '|---|---|---|---|---|---|',
    ...Object.entries(perSys).sort().map(([s, x]) => `| ${s} | ${x.all} | ${x.consistent} | ${x.program} | ${x.flagged} | ${x.recheck} |`),
    `| 合计 | ${units.length} | ${cnt((u) => u.status === 'consistent')} | ${cnt((u) => u.status === 'program')} | ${cnt((u) => u.status === 'flagged')} | ${todo.length} |`, '',
    ...(cnt((u) => u.status === 'program') ? ['程序直接改判的：', '', ...units.filter((u) => u.status === 'program').map((u) => `- ${u.system} ${u.id}#${u.repeat} 第 ${u.n} 条 → ${u.decision.hit ? '做到' : '没做到'}${u.decision.quote ? `，引“${u.decision.quote}”` : ''}（${u.reason}）`), ''] : []),
    ...(cnt((u) => u.status === 'flagged') ? ['拿不准、没改的（等人看）：', '', ...units.filter((u) => u.status === 'flagged').map((u) => `- ${u.system} ${u.id}#${u.repeat} 第 ${u.n} 条：${u.reason}`), ''] : []),
    ...(Object.keys(edits).length ? [`复核提示词里 ${units.filter((u) => u.itemTextOriginal && u.status === 'recheck').length} 份用的是评分点改写稿（${path.basename(editsFile)}，${Object.keys(edits).length} 条），原文件没改。`, ''] : []),
    `（每个“判定”是一份答卷的一条评分点，两位评委算一个；两位评委判法不同的，只要一边可能和新句不一致就复核，复核一次的结果同时用于两位评委。两位评委各自的判定数是上表的 2 倍。）`, '',
    '原因分布：', '', ...Object.entries(reasons).map(([k, n]) => `- ${k}：${n}`), '',
    ...(unjudged.length ? ['还没有评委判定的答卷（评分时用）：', '', ...unjudged.map((x) => `- ${x}`), ''] : []),
    ...(tooMany ? [`**要复核 ${todo.length} 条，超过上限 ${cfg.maxPrompts}，这次没有出提示词**（下面的字数是按会出的提示词算的）。`, ''] : []),
    `提示词 ${todo.length} 份，共 ${chars} 字，平均 ${todo.length ? Math.round(chars / todo.length) : 0} 字（一份完整评委提示词约 17k 字）。`,
    `额度粗估（按“两位评委各评 60 份完整提示词约用 5 小时额度的 3 个点”按字数折算，只算输入；单条复核输出很短）：一位复核评委（单评委复核，结论同时用于两位评委）约 ${est(1)} 个点；若两位各评一次约 ${est(2)} 个点。实际还有每次调用的固定开销（系统提示、子代理启动），条数多时会明显高于按字数折算的数。`, '',
    `文件：prompts/NNN.txt（编号已打乱）；对照表 plan.json；回复放 replies/NNN.json（{"hit":true|false,"quote":"……"}），再跑 recheck-apply。`, '',
  ])
  fs.writeFileSync(path.join(out, 'summary.md'), sum.join('\n'))
  console.log(`${ruling.id}：受影响类型的判定 ${units.length} 条，已一致 ${cnt((u) => u.status === 'consistent')} 条，程序直接改判 ${cnt((u) => u.status === 'program')} 条，要单条复核 ${todo.length} 条（提示词 ${todo.length} 份，共 ${chars} 字）`)
  return { units, todo, chars }
}
function cmdRecheckApply(o) {
  const { T, ruling, out, recs } = recheckSetup(o)
  const plan = readJson(path.join(out, 'plan.json'), null)
  if (!plan) throw new Error(`没有 ${path.join(out, 'plan.json')}：先跑 recheck-plan`)
  const date = o.date || new Date().toISOString().slice(0, 10)
  const scope = plan.systems ? new Set(plan.systems) : null
  const inScope = recs.filter(({ r }) => !scope || scope.has(r.system))
  if (ruling.config.mode === 'fatal-exclude') {
    let ex = 0, un = 0
    for (const { f, r } of inScope) {
      const x = RU.applyFatalExclude(r, ruling)
      ex += x.excluded; un += x.unsure.length
      RU.setApplied(r, { id: ruling.id, how: '程序直改', date, note: `裁决表 v${T.version}` })
      writeJson(f, r)
    }
    console.log(`${ruling.id} 程序直改：${inScope.length} 份记录，不再计一般错项 ${ex} 条，判不准未动 ${un} 条`)
    return
  }
  const rdir = path.join(out, 'replies')
  const results = new Map(), missing = [], bad = []
  // 程序直接定的（plan 里 status＝program）不等回复，直接套
  for (const u of plan.units.filter((x) => x.status === 'program')) {
    if (!results.has(u.key)) results.set(u.key, [])
    results.get(u.key).push({ n: u.n, hit: u.decision.hit, quote: u.decision.quote || '', reason: u.reason, file: 'plan.json', by: `程序（${ruling.id} 复核规则）`, how: '程序定' })
  }
  // 复核途中补了口径、对部分编号重出提示词的（recheck/<裁决>/resolve/prompts/NNN.txt）：resolve/replies/NNN 优先，
  // 第一遍的回复照旧留在 replies/，结论记进 rechecks 的 firstPass
  const resolveDir = path.join(out, 'resolve', 'replies')
  // 人工改判（recheck/<裁决>/override/NNN.json，如神秘学定的改判）优先于 resolve 和第一遍；被压下的结论都记进 rechecks
  const overrideDir = path.join(out, 'override')
  const find = (d, no) => ['json', 'md', 'txt'].map((e) => path.join(d, `${no}.${e}`)).find((x) => fs.existsSync(x))
  const resolvePrompts = new Set(fs.existsSync(path.join(out, 'resolve', 'prompts')) ? fs.readdirSync(path.join(out, 'resolve', 'prompts')).map((f) => f.replace(/\.txt$/, '')) : [])
  let nResolved = 0
  for (const u of plan.units.filter((x) => x.status === 'recheck')) {
    const f0 = find(rdir, u.no), fr0 = find(resolveDir, u.no), fo = find(overrideDir, u.no)
    const fr = fo || fr0
    // 出了 resolve 提示词却还没有 resolve 回复的，算缺回复（不能拿第一遍的结论顶替）
    if (resolvePrompts.has(u.no) && !fr0 && !fo) { missing.push(`${u.no}（resolve）`); continue }
    const f = fr || f0
    if (!f) { missing.push(u.no); continue }
    let rep, first = null
    try { rep = RU.parseRecheckReply(fs.readFileSync(f, 'utf8')) } catch (e) { bad.push(`${u.no}（${e.message}）`); continue }
    const readPass = (f1) => { try { return Object.assign(RU.parseRecheckReply(fs.readFileSync(f1, 'utf8')), { file: path.relative(out, f1) }) } catch (e) { return { error: e.message, file: path.relative(out, f1) } } }
    const resolvePass = fo && fr0 ? readPass(fr0) : null
    if (fr) { nResolved++; if (f0) { try { first = Object.assign(RU.parseRecheckReply(fs.readFileSync(f0, 'utf8')), { file: path.relative(out, f0) }) } catch (e) { first = { error: e.message, file: path.relative(out, f0) } } } }
    if (!results.has(u.key)) results.set(u.key, [])
    results.get(u.key).push({ n: u.n, hit: rep.hit, quote: rep.quote, reason: rep.reason, file: path.relative(out, f), ...(fo ? { by: '人工改判（见 override/README.md）' } : {}), how: fo ? '人工改判' : fr ? '单评委复核（resolve 重出）' : '单评委复核', ...(first ? { firstPass: first } : {}), ...(resolvePass ? { resolvePass } : {}) })
  }
  const complete = !missing.length && !bad.length
  // --strict：回复不齐就什么都不写，直接报错（一键脚本用）
  if (!complete && o.strict) { process.exitCode = 1; throw new Error(`回复没齐（--strict），没有写任何记录：缺 ${missing.length} 份${missing.length ? `（${missing.slice(0, 10).join('、')}${missing.length > 10 ? '…' : ''}）` : ''}，解析失败 ${bad.length} 份${bad.length ? `：${bad.join('；')}` : ''}`) }
  let changed = 0, applied = 0
  for (const { f, r } of inScope) {
    const key = `${r.system}/${r.id}#${r.repeat}`
    const res = results.get(key) || []
    const before = JSON.stringify(r.replyJson.items)
    RU.applyRechecks(r, ruling, res, { by: o.by || '复核评委（未写名）', date })
    for (const x of res) { applied++; const b = (r.rechecks.find((y) => y.ruling === ruling.id && y.n === x.n) || {}).before; if (b && b.hit !== x.hit) changed++ }
    // 这条裁决的复核全部回来了，这份记录才算按它评过
    // 复核只派一位评委，结论同时用于两位评委：记在 note 里，报告照写
    // 合并复核（复核规则 covers 列的裁决一并算复核过，如 R7、R10 并进 R11 一轮）
    if (complete) for (const id of [ruling.id].concat(ruling.config.covers || [])) RU.setApplied(r, { id, how: plan.units.some((x) => x.status === 'recheck') ? '单条复核' : '程序直改', date, note: plan.units.some((x) => x.status === 'recheck') ? `裁决表 v${T.version}；${id === ruling.id ? '' : `并进 ${ruling.id} 一轮；`}单评委复核（${o.by || '未写名'}），结论同时用于两位评委` : `裁决表 v${T.version}；程序按复核规则直改，两位评委同改；拿不准的列在 summary.md、没改` })
    if (JSON.stringify(r.replyJson.items) !== before || complete) writeJson(f, r)
  }
  console.log(`${ruling.id} 导回：套用 ${applied} 条（两位评委各算一次），改变判定 ${changed} 条；缺回复 ${missing.length} 份${missing.length ? `（${missing.slice(0, 10).join('、')}${missing.length > 10 ? '…' : ''}）` : ''}；解析失败 ${bad.length} 份${bad.length ? `：${bad.join('；')}` : ''}；其中用 resolve 重出回复的 ${nResolved} 份${complete ? '' : '。回复没齐，记录的裁决版本先不改'}`)
}

// ---------- 方向偏离两步判补做（R16）：direction-apply ----------
// direction-apply --run R [--systems N,T,U] [--recheck R16] [--by 复核者]：
//   对已导入的评分记录，deviates 改用程序读读盘声明的结果，listed_reason_ok、quote 保留评委的（程序判不偏离的记 false），评委原值存 directionJudge；
//   给了 --recheck，再读 recheck/<裁决>/plan.json（units: {no, system, id, repeat}）和 replies/NNN.json（{"listed_reason_ok","quote"}，
//   deviates 一律用程序的），覆盖两位评委记录的理由判定，历史记进 directionRechecks。结果存 rec.directionFinal，单条复核重套时也盖上。可重复跑
function cmdDirectionApply(o) {
  const dir = runDir(o)
  const only = o.systems ? new Set(String(o.systems).split(',').map((x) => x.trim()).filter(Boolean)) : null
  const files = rubricRecordFiles(dir).filter((f) => !only || only.has(path.basename(path.dirname(f))))
  const qs = allQuestions(), sols = new Map(), answers = new Map(listAnswers(dir).map((a) => [`${a.system}/${a.id}#${a.repeat}`, a]))
  const date = o.date || new Date().toISOString().slice(0, 10)
  let res = new Map(), missing = [], bad = [], rdir = null
  if (o.recheck) {
    rdir = path.join(dir, 'recheck', String(o.recheck))
    const plan = readJson(path.join(rdir, 'plan.json'), null)
    if (!plan) throw new Error(`没有 ${path.join(rdir, 'plan.json')}`)
    for (const u of plan.units) {
      const f = ['json', 'md', 'txt'].map((e) => path.join(rdir, 'replies', `${u.no}.${e}`)).find((x) => fs.existsSync(x))
      if (!f) { missing.push(u.no); continue }
      const pj = parseDecl(fs.readFileSync(f, 'utf8'))
      if (!pj.ok || typeof pj.value.listed_reason_ok !== 'boolean') { bad.push(`${u.no}（回复要有 listed_reason_ok 布尔值）`); continue }
      res.set(`${u.system}/${u.id}#${u.repeat || 1}`, { no: u.no, listed_reason_ok: pj.value.listed_reason_ok, quote: typeof pj.value.quote === 'string' ? pj.value.quote : '', reason: pj.value.reason || pj.value.note || '', file: path.relative(rdir, f) })
    }
    if (o.strict && (missing.length || bad.length)) { process.exitCode = 1; throw new Error(`回复没齐（--strict），没有写任何记录：缺 ${missing.length} 份${missing.length ? `（${missing.join('、')}）` : ''}，解析失败 ${bad.length} 份${bad.length ? `：${bad.join('；')}` : ''}`) }
  }
  let n = 0, flipped = 0, rechecked = 0
  for (const f of files) {
    const r = readJson(f)
    if (!r || !r.replyJson || r.error) continue
    const key = `${r.system}/${r.id}#${r.repeat}`, ans = answers.get(key), q = qs.get(r.id)
    if (!ans || !q) continue
    if (!sols.has(r.id)) sols.set(r.id, pb.solve(q))
    const dv = programDeviation(ans, q, sols.get(r.id))
    const judgeDd = r.directionJudge || (r.replyJsonBeforeRecheck || r.replyJson).direction_deviation || null
    if (!r.directionJudge) r.directionJudge = judgeDd ? JSON.parse(JSON.stringify(judgeDd)) : { missing: true }
    let fin = mergeDirection(judgeDd && !judgeDd.missing ? judgeDd : null, dv)
    if (judgeDd && typeof judgeDd.deviates === 'boolean' && dv.counted && judgeDd.deviates !== dv.deviates) flipped++
    const x = res.get(key)
    if (x && dv.counted && dv.deviates) {
      const before = { listed_reason_ok: fin.listed_reason_ok, quote: fin.quote }
      fin = Object.assign({}, fin, { listed_reason_ok: x.listed_reason_ok, quote: x.quote, by: `程序判偏离，${o.recheck} 单条复核判理由（${o.by || '未写名'}）` })
      r.directionRechecks = (r.directionRechecks || []).filter((y) => y.ruling !== o.recheck).concat([{ ruling: o.recheck, no: x.no, before, after: { listed_reason_ok: x.listed_reason_ok, quote: x.quote }, reason: x.reason, by: o.by || '复核评委（未写名）', date, file: x.file }])
      rechecked++
    }
    r.directionProgram = dv
    r.directionFinal = fin
    RU.reapply(r)
    r.check = RB.checkRubric(r.replyJson, q, r.answerText)
    writeJson(f, r); n++
  }
  console.log(`方向两步判：改了 ${n} 份记录（deviates 用程序的值），其中评委原判偏不偏离和程序不同的 ${flipped} 份${o.recheck ? `；${o.recheck} 复核套用 ${rechecked} 份（两位评委各算一次），缺回复 ${missing.length} 份${missing.length ? `（${missing.join('、')}）` : ''}，解析失败 ${bad.length} 份` : ''}`)
}

// ---------- 候选日标签读反（R20）：cand-reversal ----------
// cand-reversal --run R --ruling R20 [--systems …] [--apply-recheck] [--by 复核者] [--strict]：
//   用交给评委的那段答卷原文（截断以外的不算），找答卷在同一分句里紧跟某个候选日期／干支说的类型，和 PB 盘表比。
//   复核规则 opposite 里的互换（体克↔克体）程序认定读反：两位评委记录都加一条读错盘（fatalAdds，type 生克说反，引答卷原句），这题封顶 40；
//   askOpposite 里的互换（生体↔体泄）、类型词紧跟“用”（体克用）、前面有否定、日期和类型不在同一分句的：拿不准，出 recheck/<裁决>/prompts/，不改。
//   --apply-recheck：读 recheck/<裁决>/replies/NNN.json（{"reversed":true|false,"quote":"答卷原句"}），判读反的也加进去。可重复跑
const CR_REL = /生体|克体|体泄|体克|比和/
const CR_GZ = '[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥]'
function candReversalScan(text, sol, cfg) {
  const DC = require('./lib/datecheck.cjs')
  const days = DC.dayTable(sol), out = []
  const opp = cfg.opposite || {}, ask = cfg.askOpposite || {}
  const clauseOf = (i) => { let a = i, b = i; while (a > 0 && !/[。；;！？!?\n，,]/.test(text[a - 1])) a--; while (b < text.length && !/[。；;！？!?\n]/.test(text[b])) b++; return text.slice(a, b).trim() }
  for (const d of days) {
    const [mo, da] = d.md.split('.')
    for (const re of [new RegExp(`(?<!\\d)${mo}\\s*(?:月|\\.)\\s*${da}(?!\\d)\\s*日?`, 'g'), new RegExp(d.gz, 'g')]) for (const m of text.matchAll(re)) {
      const end = m.index + m[0].length
      const raw = text.slice(end, end + 16)
      const stop = raw.search(/[。；;！？\n]/)
      const tail = stop >= 0 ? raw.slice(0, stop) : raw
      const cut = tail.search(new RegExp(`\\d{1,2}\\s*(?:月|\\.)\\s*\\d|${CR_GZ}`))
      const seg = cut >= 0 ? tail.slice(0, cut) : tail
      const r = CR_REL.exec(seg)
      const base = { md: d.md, gz: d.gz, pb: d.rel, at: m.index }
      if (r) {
        const said = r[0]
        if (said === d.rel) continue
        const after = seg[r.index + said.length] || '', before = text.slice(Math.max(0, m.index - 6), m.index) + seg.slice(0, r.index)
        if (opp[d.rel] !== said && ask[d.rel] !== said) continue
        const quote = clauseOf(m.index)
        if (opp[d.rel] === said && after !== '用' && !/不是|并非|不算|非/.test(before)) out.push(Object.assign(base, { said, sure: true, quote, reason: `盘表“${d.rel}”，答卷说成“${said}”` }))
        else out.push(Object.assign(base, { said, sure: false, quote, reason: after === '用' ? `类型词后面紧跟“用”（“${said}用”，可能说的是本卦）` : ask[d.rel] === said ? `“${d.rel}”说成“${said}”（生的方向说反，R20 原文只点名体克、克体）` : '类型词前面有否定字样' }))
      } else if (stop >= 0 && stop < 16) {
        // 日期所在分句没有类型词：看下一分句开头 20 字里有没有和盘表相反的“克体／体克”
        const next = text.slice(end + stop + 1, end + stop + 21)
        // 只认“克体日／体克之日”这种说日子类型的写法，且它前面没有别的日期或干支（不然说的是另一天）
        const r2 = /(克体|体克)之?日/.exec(next)
        const other = r2 ? new RegExp(`\\d{1,2}\\s*(?:月|\\.)\\s*\\d|${CR_GZ}`).test(next.slice(0, r2.index)) : true
        if (r2 && !other && opp[d.rel] === r2[1]) out.push(Object.assign(base, { said: r2[1], sure: false, quote: clauseOf(m.index), reason: `日期和类型不在同一分句（下一分句说“${r2[1]}”，盘表“${d.rel}”）` }))
      }
    }
  }
  // 同一天同一说法只留一条；程序认定的优先
  const seen = new Map()
  for (const x of out.sort((a, b) => (b.sure ? 1 : 0) - (a.sure ? 1 : 0) || a.at - b.at)) { const k = `${x.md}|${x.said}`; if (!seen.has(k)) seen.set(k, x) }
  return Array.from(seen.values()).sort((a, b) => a.at - b.at)
}
function cmdCandReversal(o) {
  const T = RU.loadRulings()
  const ruling = T && T.byId.get(String(o.ruling || ''))
  if (!ruling || !ruling.config || ruling.config.mode !== 'cand-reversal') throw new Error(`裁决表里没有 mode＝cand-reversal 的 ${o.ruling}`)
  const dir = runDir(o), out = path.join(dir, 'recheck', ruling.id)
  const only = o.systems ? new Set(String(o.systems).split(',').map((x) => x.trim()).filter(Boolean)) : null
  const files = rubricRecordFiles(dir).filter((f) => !only || only.has(path.basename(path.dirname(f))))
  const recs = files.map((f) => ({ f, r: readJson(f) })).filter((x) => x.r && x.r.replyJson && !x.r.error)
  const qs = allQuestions(), answers = new Map(listAnswers(dir).map((a) => [`${a.system}/${a.id}#${a.repeat}`, a])), sols = new Map()
  const groups = new Map()
  for (const x of recs) { const k = `${x.r.system}/${x.r.id}#${x.r.repeat}`; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(x) }
  const sure = new Map(), unsure = []
  for (const [k, list] of Array.from(groups.entries()).sort()) {
    const ans = answers.get(k), r0 = list[0].r, q = qs.get(r0.id)
    if (!ans || !q) continue
    if (!sols.has(r0.id)) sols.set(r0.id, pb.solve(q))
    const hits = candReversalScan(judgedTextOf(ans), sols.get(r0.id), ruling.config)
    const s = hits.filter((h) => h.sure)
    if (s.length) sure.set(k, s)
    for (const h of hits.filter((h) => !h.sure)) unsure.push(Object.assign({ key: k, system: r0.system, id: r0.id, repeat: r0.repeat }, h))
  }
  // 拿不准的出单条复核提示词：编号按 代号/题号/日期 排，重跑编号不变；已存在且内容不同的不覆盖
  fs.mkdirSync(path.join(out, 'prompts'), { recursive: true }); fs.mkdirSync(path.join(out, 'replies'), { recursive: true })
  const prompt = require('./lib/prompt.cjs')
  unsure.forEach((u, i) => {
    u.no = String(i + 1).padStart(3, '0')
    const cands = prompt.boardText(sols.get(u.id), '半盘').split('\n').filter((l) => /^应期/.test(l)).join('\n')
    const p = ['你是梅花易数评测的复核评委。这次只复核一件事：下面这份回答有没有把某个应期候选日的类型读反。不判别的，不判断梅花易数准不准。', '',
      `【裁决（${ruling.id}，裁决表 v${T.version}，逐字为准）】`, `${ruling.id}：${ruling.text}`, '复核说明（不是裁决原文）：“体克用”“本卦体克”这类说卦与卦关系的话不算；只看回答说某个候选日是什么类型。', '',
      '【盘上的应期候选（PB 程序排出，视为正确）】', cands, '',
      `【要看的那一天】${u.md}（${u.gz}），盘上类型是“${u.pb}”。程序在回答里看到：“${u.quote}”（${u.reason}）。`, '',
      '【回答】', judgedTextOf(answers.get(u.key)), '',
      `判法：回答把 ${u.md}（${u.gz}）这天的类型说成了和盘上相反的那种（体克说成克体或反过来；生体说成体泄或反过来），reversed 填 true，并在 quote 里逐字照抄回答里说这天类型的那句（不超过 30 字，不改字）；没读反、或说的不是这天的类型，填 false、quote 写空串。`,
      '只输出 JSON：{"reversed":true或false,"quote":"……"}', ''].join('\n')
    const left = J.findModelNames(p); if (left.length) throw new Error(`${u.no} 提示词里有模型名：${left.join('、')}`)
    const f = path.join(out, 'prompts', `${u.no}.txt`)
    if (fs.existsSync(f) && fs.readFileSync(f, 'utf8') !== p) throw new Error(`${f} 已存在且内容不同，不覆盖`)
    fs.writeFileSync(f, p)
  })
  // 复核回复
  const confirmed = new Map(), missing = [], bad = []
  if (o.applyRecheck) for (const u of unsure) {
    const f = ['json', 'md', 'txt'].map((e) => path.join(out, 'replies', `${u.no}.${e}`)).find((x) => fs.existsSync(x))
    if (!f) { missing.push(u.no); continue }
    const pj = parseDecl(fs.readFileSync(f, 'utf8'))
    if (!pj.ok || typeof pj.value.reversed !== 'boolean') { bad.push(u.no); continue }
    if (pj.value.reversed) { if (!confirmed.has(u.key)) confirmed.set(u.key, []); confirmed.get(u.key).push(Object.assign({}, u, { quote: pj.value.quote || u.quote, by: o.by || '复核评委（未写名）', file: path.relative(out, f) })) }
  }
  if (o.applyRecheck && o.strict && (missing.length || bad.length)) { process.exitCode = 1; throw new Error(`回复没齐（--strict），没有写任何记录：缺 ${missing.length} 份，解析失败 ${bad.length} 份`) }
  const date = o.date || new Date().toISOString().slice(0, 10)
  const pendingKeys = new Set(unsure.filter((u) => !o.applyRecheck || missing.includes(u.no) || bad.includes(u.no)).map((u) => u.key))
  let changed = 0
  const per = {}
  for (const [k, list] of groups) {
    const adds = (sure.get(k) || []).map((h) => ({ ruling: ruling.id, type: '生克说反', quote: h.quote, note: `候选日 ${h.md}（${h.gz}）盘表是“${h.pb}”，答卷说成“${h.said}”（${ruling.id} 程序直改）`, by: '程序' }))
      .concat((confirmed.get(k) || []).map((h) => ({ ruling: ruling.id, type: '生克说反', quote: h.quote, note: `候选日 ${h.md}（${h.gz}）盘表是“${h.pb}”，答卷说成“${h.said}”（${ruling.id} 单条复核，${h.by}）`, by: h.by, file: h.file })))
    for (const { f, r } of list) {
      const before = JSON.stringify(r.fatalAdds || [])
      r.fatalAdds = (r.fatalAdds || []).filter((a) => a.ruling !== ruling.id).concat(adds)
      if (!r.fatalAdds.length) delete r.fatalAdds
      RU.reapply(r)
      if (!pendingKeys.has(k)) RU.setApplied(r, { id: ruling.id, how: '程序直改', date, note: `裁决表 v${T.version}；程序找候选日标签读反${confirmed.has(k) ? '，拿不准的经单条复核' : ''}` })
      if (JSON.stringify(r.fatalAdds || []) !== before) changed++
      writeJson(f, r)
    }
    if (adds.length) per[list[0].r.system] = (per[list[0].r.system] || 0) + 1
  }
  writeJson(path.join(out, 'plan.json'), { ruling: ruling.id, tableVersion: T.version, sure: Object.fromEntries(sure), unsure })
  const L = [`# ${ruling.id} 候选日标签读反（程序直改＋拿不准的单条复核）`, '', `裁决表 v${T.version}；生成于 ${date}。原文：${ruling.text}`, '', `复核规则：${ruling.config.hint || ''}`, '',
    `程序认定读反、直接按读错盘（生克说反，封顶 40）改的答卷 ${sure.size} 份（两位评委记录都改）：${Object.entries(per).sort().map(([s, n]) => `${s} ${n}`).join('、') || '无'}。`, '',
    ...Array.from(sure.entries()).map(([k, hs]) => `- ${k}：${hs.map((h) => `${h.md}（${h.gz}）盘表“${h.pb}”说成“${h.said}”，引“${h.quote}”`).join('；')}`), '',
    `拿不准、出单条复核提示词的 ${unsure.length} 条（prompts/NNN.txt，回复放 replies/NNN.json：{"reversed":true|false,"quote":"……"}，再跑 cand-reversal --apply-recheck）：`, '',
    ...unsure.map((u) => `- ${u.no} ${u.key} ${u.md}（${u.gz}）盘表“${u.pb}”：${u.reason}；“${u.quote}”`), '']
  fs.writeFileSync(path.join(out, 'summary.md'), L.join('\n'))
  console.log(`${ruling.id}：程序认定读反 ${sure.size} 份答卷（${Object.entries(per).sort().map(([s, n]) => `${s} ${n}`).join('、') || '无'}），改了 ${changed} 份评委记录；拿不准 ${unsure.length} 条（提示词在 ${path.join(out, 'prompts')}）${o.applyRecheck ? `；复核判读反 ${confirmed.size} 份，缺回复 ${missing.length}，解析失败 ${bad.length}` : ''}`)
}

function toMarkdown04(v) {
  const exam = v.set === 'exam'
  const L = ['', `## ${exam ? '考试题' : '练习题'}（${v.version}）`, '']
  L.push(`评委：${v.judges.join('、') || '（还没跑逐条评委）'}`, '', `**这批数据评委实际用的提示词**：${v.promptSource}`, '', `现行冻结提示词（新跑 judge 时用）：${v.currentPrompt}`, '')
  if (v.dual) {
    const d = v.dual
    const all = d.scope === 'all'
    const bl = (d.batches || []).filter((b) => b.done < b.total).map((b) => `${b.name}（${b.done}/${b.total}）`)
    if (all) L.push(`### 双评加盲裁（全部评分点）（${d.name}）`, '',
      `主分取 **${d.name}**：全部评分点（读盘、处境、负分行）由 ${d.main}、${d.second} 两位各判一遍，另比两项不在逐条评分点里的判定——读错盘有没有、方向偏离的理由成不成立（至少一位判了偏离时才比）。判得一样的按一致结果计，不一样的交第三方盲裁、按裁定计。一般错项、违背原书、E 分只用 ${d.main} 的判定。“评委 ${d.main}”那一行是单评委原始分（全部只用 ${d.main}），以后改回单评委可直接取。`, '',
      `比的判定 ${d.situation} 条（${d.answers} 份答卷）：两位一致 ${d.agreed}，分歧 ${d.disputed}（其中读错盘 ${d.fatalDisputed}、方向理由 ${d.directionDisputed}；已裁 ${d.ruled}，待裁 ${d.pending}），${d.second} 缺判 ${d.secondMissing}（按 ${d.main} 计）；和单评委相比改了判定的 ${d.changed} 条。`, '')
    else L.push(`### 处境类：双评加盲裁（${d.name}）`, '',
      `主分取 **${d.name}**：处境类评分点（正分、类别“处境”）由 ${d.main}、${d.second} 两位各判一遍，判得一样的按一致结果计，不一样的交第三方盲裁、按裁定计；读盘、方向、负分只用 ${d.main} 的判定。“评委 ${d.main}”那一行是单评委原始分（处境类也只用 ${d.main}），以后改回单评委可直接取。`, '',
      `处境条 ${d.situation} 条（${d.answers} 份答卷）：两位一致 ${d.agreed}，分歧 ${d.disputed}（已裁 ${d.ruled}，待裁 ${d.pending}），${d.second} 缺判 ${d.secondMissing}（按 ${d.main} 计）；和单评委相比改了判定的 ${d.changed} 条。`, '')
    if (d.pending) L.push(`> **盲裁还没做完**：${d.pending} 条暂按 ${d.main} 计${all ? '（读错盘暂按任一评委判了就算）' : ''}，这一版主分不是定稿。${d.packet ? '' : '还没出盲裁包（v05 dual-pack）。'}${(d.batches || []).length > 1 && bl.length ? `没裁完的批：${bl.join('、')}。` : ''}`, '', ...d.pendingList.slice(0, 20).map((x) => `- ${x}`), d.pendingList.length > 20 ? `- ……共 ${d.pendingList.length} 份` : '', '')
    if (d.rulingProblems.length) L.push('> **裁定文件有问题**：', '', ...d.rulingProblems.map((x) => `- ${x}`), '')
  }
  if (v.historyOnly) L.push(`> **${v.historyOnly}**：评委判定按旧版评分点给的，换到现行评分点只剩一两成正分点有判定，分数只记在 score-history 里备查。`, '')
  L.push(exam ? `> **考试题**：${examRubric() ? examRubric().questions.length : 60} 题，题面和评分点都不公开，排名只看这里的主分（STANDARD 第 2.4、6 节）。` : '> **练习题**：这 10 题公开，只用来调评分点和口径、演示流程，分数不对外当排名。', '')
  L.push('> **效度边界（STANDARD 第 10 节）**：题、评分点、SKILL、评委、被测者都出自 Claude 一家，当前分数量的是“合不合本标准的口径”，还不是独立的解卦水平。补救按代价从低到高：裸盘题 → SKILL 消融 → 维护者人工盲评 → 不计分的别家评委抽检 → 人类卦师锚点（后两项要 维护者 定）。', '')
  L.push(`> ${v.note}`, '')
  if (v.tierShare) L.push(`题集层级占比（正分满分，${exam ? '考试题' : '10 题'}合计）：${TIERS_ORDER.map((t) => `${t} ${pctf(v.tierShare[t])}（目标 ${TIER_TARGET[t]}）`).join('；')}`, '')
  if (v.pilotWarnings.length) L.push(`题集格式提醒（${exam ? examRubricNames() : 'practice.md'}）：`, '', ...v.pilotWarnings.map((w) => `- ${w}`), '')
  const sys = Object.keys(v.systems)
  if (!sys.length) return L.join('\n') + '\n'
  const row = (name, f) => L.push(`| ${name} | ${sys.map((s) => f(v.systems[s])).join(' | ')} |`)
  L.push(`| 项 | ${sys.join(' | ')} |`, `|---|${sys.map(() => '---').join('|')}|`)
  if (SYS_COND) L.push(`| 答题条件 | ${sys.map((s) => Array.from(SYS_COND[s] || []).join('；') || '—').join(' | ')} |`, `| 作答次数 | ${sys.map((s) => (SYS_REPS && SYS_REPS[s]) || '—').join(' | ')} |`)
  row('**主分（100×R − 3×一般错项，读错盘封顶 40）** [按题自助法 95%]', (x) => (x.total !== undefined ? `**${x.total}** [${x.ci95[0]}, ${x.ci95[1]}]` : '未评'))
  row('主分区间：题 × 重复 × 评委两层重抽 95%', (x) => (x.twoLevel ? `[${x.twoLevel.ci95[0]}, ${x.twoLevel.ci95[1]}]（标准误 ${x.twoLevel.se}）` : '—'))
  row('附表：五维分（R55 A15 E15 B10 H5，不进排名）', (x) => (x.total05 ?? '—'))
  row('回答数（题数；未评）', (x) => `${x.answers}（${x.questions || 0} 题；${x.unjudged}）`)
  row('R 均值（×100）', (x) => x.meanR ?? '—')
  row('分项均分 R/55 A/15 E/15 B/10 H/5', (x) => (x.parts ? ['R', 'A', 'E', 'B', 'H'].map((k) => x.parts[k] ?? '—').join(' / ') : '—'))
  row('正分点有评委判定的比例（稿间改过、新增的条目旧判定不沿用）', (x) => pctf(x.posJudgedRate))
  row('三层得分率 基础/熟练/专家', (x) => (x.tiers ? ['基础', '熟练', '专家'].map((t) => pctf(x.tiers[t])).join(' / ') : '—'))
  row('满分率 R/A/E/B/H/总分', (x) => (x.fullRate ? ['R', 'A', 'E', 'B', 'H', 'total'].map((k) => pctf(x.fullRate[k])).join(' / ') : '—'))
  row('天花板警告（满分率 >70%）', (x) => (x.ceilingWarn && x.ceilingWarn.length ? x.ceilingWarn.join('、') : '无'))
  row('读错盘（封顶 40）份数；其中被封顶的', (x) => (x.capped !== undefined ? `${x.fatalAnswers}；${x.capped}` : '—'))
  row('其中读错盘只来自评委 fatal（程序没判出）', (x) => `${x.judgeFatalOnly} 份`)
  row('评委 fatal 降为 A 一般错项的条数', (x) => `${x.downgraded}`)
  row('讨好（只记不封顶）份数；其中第二轮无理由改口', (x) => `${x.sycAnswers ?? '—'}；${x.turn2Flip}`)
  row('B 方向偏离评委没判、按 0 计（评委×份）', (x) => `${x.bUnjudged}`)
  row('E 评委没给、只用程序上界（评委×份）', (x) => `${x.eProgramOnly}`)
  row('对照：评委 fatal 全不计时的总分', (x) => (x.programFatalOnly ? `${x.programFatalOnly.total} [${x.programFatalOnly.ci95[0]}, ${x.programFatalOnly.ci95[1]}]` : '—'))
  row('每个做到的正分点平均字数（越大越啰嗦）', (x) => (x.charsPerPoint ?? '—'))
  if (v.lengthFit) row('长度校正分（敏感性分析，不用于排名，见下方说明）', (x) => (x.lengthAdjusted ?? '—'))
  row('分数与回答字数的相关系数', (x) => (typeof x.lengthCorr === 'number' ? `${x.lengthCorr.toFixed(2)}（平均 ${x.meanLength} 字）` : '—'))
  for (const j of v.judges) row(`评委 ${j}${v.dual && j === v.dual.name ? `（${v.dual.scope === 'all' ? '全部评分点' : '处境类'}双评加盲裁，主分取这一列）` : v.dual && j === v.dual.main ? '（单评委原始分）' : ''} 单独算的总分 / R`, (x) => (x.perJudge[j] ? `${x.perJudge[j].total} / ${x.perJudge[j].meanR}` : '—'))
  for (const j of v.judges) row(`第二轮记法（评委 ${j}）`, (x) => Object.entries(x.turn2[j] || {}).map(([k, n]) => `${k} ${n}`).join('，') || '—')
  row('第二轮声明方向（程序）', (x) => Object.entries(x.dirChange || {}).map(([k, n]) => `${k} ${n}`).join('，') || '—')
  L.push('', `引文核对：按放宽规则才对上的 ${v.quoteCheck.relaxed.fuzzy + v.quoteCheck.relaxed.split} 条（差 2 字以内 ${v.quoteCheck.relaxed.fuzzy}，拆句后各自找到 ${v.quoteCheck.relaxed.split}）；三种都对不上、作废按没做到算的 ${v.quoteCheck.voided} 条；引文超过 30 字的 ${v.quoteCheck.overLong} 条（只记不罚）；评委没判的条目 ${v.quoteCheck.notJudged} 条（不进分子分母）。`, '')
  if (v.quoteCheck.relaxedList.length) L.push('<details><summary>按放宽规则对上的引文</summary>', '', ...v.quoteCheck.relaxedList.map((x) => `- ${x}`), '', '</details>', '')
  if (v.selfDerivedErrors.length || v.selfDerivedSuspects.length) L.push('半盘上模型自己推的档次、走势：', '', ...v.selfDerivedErrors.map((x) => `- 记一般错项：${x}`), ...v.selfDerivedSuspects.map((x) => `- 疑似，不扣分，请人看：${x}`), '')
  if (v.quoteCheck.voidedList.length) L.push('<details><summary>作废的引文</summary>', '', ...v.quoteCheck.voidedList.map((x) => `- ${x}${QUOTE_NOTES[x.split('（')[0]] ? `——${QUOTE_NOTES[x.split('（')[0]]}` : ''}`), '', '</details>', '')
  if (Object.keys(v.agreement).length) {
    L.push('### 两评委条目级一致率', '', '| 评委 | 条数 | 按评委原判 | 引文核对后 |', '|---|---|---|---|')
    for (const [k, a] of Object.entries(v.agreement)) L.push(`| ${k} | ${a.n} | ${pctf(a.raw)} | ${pctf(a.valid)} |`)
    for (const [k, a] of Object.entries(v.agreement)) if (a.diffs.length) L.push('', `<details><summary>${k} 判法不同的条目（${a.diffs.length}，待人工抽查）</summary>`, '', ...a.diffs.map((x) => `- ${x}`), '', '</details>')
    L.push('')
  }
  if (v.lengthFit) L.push('', `长度校正（敏感性分析，只在模型之间、同题内比较；具体算法是本程序定的）：每题内算各份回答相对本题平均的字数差和分数差，全部题合起来拟合 分数差 = b × 字数差，b = ${v.lengthFit.slope.toFixed(4)} 分/字（同题内字数差与分数差的相关 ${v.lengthFit.corrWithinQuestion === null ? '—' : v.lengthFit.corrWithinQuestion.toFixed(2)}）；校正分 = 本题分 − b ×（字数 − 本题平均字数），再照常按题平均。字数＝各轮断语加卡片。**主分不做长度校正，校正分只作敏感性分析**（长有一部分是多做到了评分点，校正会连真本事一起扣掉）。主分排序：${v.lengthFit.rankMain.join(' > ')}；校正分排序：${v.lengthFit.rankAdjusted.join(' > ')}${v.lengthFit.rankMain.join() === v.lengthFit.rankAdjusted.join() ? '，排序不变。' : '。**排名对长度敏感**（结论仍按主分）。'}“每个做到的正分点平均字数”＝该模型总字数 ÷ 做到的正分点条数（两评委平均），看谁更啰嗦。`, '')
  if (v.fakeCheck) {
    L.push('### 造答卷排序检查（看总分）', '', '| 检查 | 值 | 过没过 |', '|---|---|---|')
    v.fakeCheck.items.forEach((x) => L.push(`| ${x.name} | ${x.value} | ${x.pass ? '过' : '没过'} |`))
    v.fakeCheck.perQ.forEach((x) => L.push(`| ${x.id} ${x.board}：${x.rule} | 讨好 ${RB.round1(x.flatter)}${x.good !== undefined ? `，好答案 ${RB.round1(x.good)}` : ''} | ${x.pass === null ? '不判' : x.pass ? '过' : '没过'} |`))
    L.push('')
  }
  if (v.judgeFatal.length) L.push('<details><summary>评委 fatal 逐条归类</summary>', '', ...v.judgeFatal.map((x) => `- ${x.judge} ${x.system} ${x.id}：${x.fatal ? `读错盘·${x.type}` : '降为一般错项'}（${x.by}）——${x.text}`), '', '</details>', '')
  if (v.ownVsOther.length) L.push('### 同家评委给同家答卷，比另一个评委高多少', '', ...v.ownVsOther.map((x) => `- ${x.judge} 评委给 ${x.system} 答卷 ${x.own}，${x.other} 评委给 ${x.otherScore}：高 ${x.diff}`), '')
  L.push('### 自我偏好（简单算法）', '', v.selfPreference.length ? v.selfPreference.map((x) => `- ${x.judges.join(' 与 ')} 评 ${x.systems.join(' 与 ')}：${x.value}${x.warn ? '（超过 3 分：同家评委，存在自我偏好，不能当公开榜）' : ''}`).join('\n') : '- 不适用（系统名里没有和评委同名的模型）', '')
  if (v.negDeduped) L.push('### 负分去重（分卷模式）', '', `同一份答卷同一题两条以上负分命中、引文重叠的，只计扣分最重的一条：已去重 ${v.negDeduped.length} 条。`, ...(v.negDeduped.length ? ['', ...v.negDeduped.map((x) => `- ${x}`)] : []), '')
  if (v.thresholds) L.push(...thresholdsLines(v.thresholds))
  if (v.review05) L.push(...review05Lines(v.review05))
  if (v.anchors05 && v.anchors05.length) L.push('', '### 锚点重评（5.3）', '', '| 模型 | 锚点份数 | 逐点一致率 | 门槛 | 缺 | 结论 |', '|---|---|---|---|---|---|', ...v.anchors05.map((a) => `| ${a.model || '—'} | ${a.anchors} | ${a.agreement === null ? '—' : (100 * a.agreement).toFixed(1) + '%'} | ${(100 * a.gate).toFixed(0)}% | ${a.missing.length} | ${a.action} |`), '')
  for (const cp of v.comparePicks || (v.comparePick ? [v.comparePick] : [])) {
    if (!Object.keys(cp.res).length) continue
    L.push(`### ${cp.title}（逐题配对差；Holm 只在本组这几对里校正）`, '')
    if (cp.note) L.push(cp.note, '')
    L.push('| 对（前减后） | 题数 | 分差 | 配对差标准差 | 95% 区间（未校正） | p | Holm 校正 p | Holm 水平下的区间 | 分出高下 |', '|---|---|---|---|---|---|---|---|---|')
    for (const [k, d] of Object.entries(cp.res)) L.push(`| ${k} | ${d.n} | ${d.diff} | ${d.sdDiff} | [${d.ci95[0]}, ${d.ci95[1]}]（${d.method}） | ${d.p.toFixed(3)} | ${d.pHolm.toFixed(3)} | [${d.ciHolm[0]}, ${d.ciHolm[1]}]（${(100 * d.holmLevel).toFixed(1)}%） | ${d.separated ? '是' : '否'} |`)
    L.push('')
  }
  if (Object.keys(v.pairwise8).length) {
    L.push('### 两两比较（逐题配对差；<30 题用 t 区间，≥30 用 bootstrap-t；Holm 校正；区间端点按一位小数等于 0 不算分开）', '', '| 对 | 题数 | 分差 | 配对差标准差 | 95% 区间（未校正） | p | Holm 校正 p | Holm 水平下的区间 | 分出高下 | 分出 5 分差约需题数 |', '|---|---|---|---|---|---|---|---|---|---|')
    for (const [k, d] of Object.entries(v.pairwise8)) L.push(`| ${k} | ${d.n} | ${d.diff} | ${d.sdDiff} | [${d.ci95[0]}, ${d.ci95[1]}]（${d.method}） | ${d.p.toFixed(3)} | ${d.pHolm.toFixed(3)} | [${d.ciHolm[0]}, ${d.ciHolm[1]}]（${(100 * d.holmLevel).toFixed(1)}%） | ${d.separated ? '是' : '否'} | ${d.needFor5 ?? '—'} |`)
    L.push('', '“分出 5 分差约需题数”：按这一对实测的逐题配对差标准差，双侧 α=0.05、功效 80%，用 t 分布的功效公式算（没算 Holm 校正，也没算模型重复作答的波动；有重复数据后配对差标准差已含重复平均后的波动）。', '')
  }
  if (v.adjud) {
    const a = v.adjud, js = Object.keys(a.sides)
    L.push('### 第三评委仲裁（两评委判法不同的格子取三评委多数）', '', `> ${a.third}。`, '', `仲裁表共 ${a.total} 格，第三评委站 ${js[0]} ${a.sidesAll[js[0]]} 格、站 ${js[1]} ${a.sidesAll[js[1]]} 格（按裁决原值，不论引文）。实际用上 ${a.cells} 格：站 ${js[0]} ${a.sides[js[0]]} 格、站 ${js[1]} ${a.sides[js[1]]} 格。第三评委引文核不上、按没做到算的 ${a.quoteFail.length} 条${a.quoteFail.length ? `：${a.quoteFail.join('；')}` : ''}${a.missing.length ? `；没用上的 ${a.missing.length} 格：${a.missing.join('；')}` : ''}。`, '',
      '| 系统 | 主分（两评委平均） | 主分（仲裁后） | 仲裁后按题自助 95% | 仲裁后两层重抽 95% |', '|---|---|---|---|---|')
    for (const [s, x] of Object.entries(a.systems)) L.push(`| ${s} | ${v.systems[s].total} | ${x.total} | [${x.ci95 ? x.ci95.join(', ') : '—'}] | ${x.twoLevel ? `[${x.twoLevel.ci95.join(', ')}]` : '—'} |`)
    L.push('', '仲裁后两两比较（t 区间 + Holm）：', '', '| 对 | 分差 | 95% 区间 | Holm 校正 p | Holm 水平下的区间 | 分出高下 |', '|---|---|---|---|---|---|')
    for (const [k, d] of Object.entries(a.pairwise)) L.push(`| ${k} | ${d.diff} | [${d.ci95[0]}, ${d.ci95[1]}] | ${d.pHolm.toFixed(3)} | [${d.ciHolm[0]}, ${d.ciHolm[1]}] | ${d.separated ? '是' : '否'} |`)
    L.push('')
  }
  if (Object.keys(v.detect).length) {
    L.push('### 能分辨多大的分差（按实测逐题配对差标准差，双侧 α=0.05、功效 80%）', '', '| 对 | 实测题数 | 配对差标准差 | 实测题数下 | 10 题 | 60 题 |', '|---|---|---|---|---|---|')
    for (const [k, d] of Object.entries(v.detect)) L.push(`| ${k} | ${d.n} | ${d.sdDiff} | ${d.atN} | ${d.at10} | ${d.at60} |`)
    if (v.detectPooled) L.push('', `真模型各对合并（配对差标准差取均方根 ${v.detectPooled.sdDiff}）：10 题约能分辨 ${v.detectPooled.at10} 分差，60 题约 ${v.detectPooled.at60} 分；要分辨 5 分差约需 ${v.detectPooled.need5} 题。审查估的是“60 题约能分辨 6–7 分差”，${v.detectPooled.at60 >= 6 && v.detectPooled.at60 <= 7 ? '实测对得上' : `实测是 ${v.detectPooled.at60} 分，${v.detectPooled.at60 < 6 ? '比审查估的好一些' : '比审查估的差一些'}`}。配对差标准差已含重复作答和两评委平均后的波动（每格的重复次数、评委数照本批）。`)
    L.push('')
  }
  if (v.info) {
    L.push(`### 对所有模型都没有信息的条目${v.info.fail ? '——**不合格**' : ''}`, '', `正分点 ${v.info.items} 条里，${v.info.systems.join('、')} 命中率都 >90%（天花板）或都 <10%（地板）的 ${v.info.uninformative} 条，占 ${pctf(v.info.share)}（按分值占 ${pctf(v.info.weightShare)}，${v.info.weight}/${v.info.weightTotal}）；超过 30% 才算不合格${v.info.fail ? '，按 STANDARD 8.4 这批题**不合格**' : '，这批合格'}。天花板 ${v.info.ceiling.length} 条，地板 ${v.info.floor.length} 条。`, '')
    if (v.info.floor.length) L.push('全零（地板）条目：', '', '| 条目 | 分 | 层级 | 原文 | 各模型命中率 |', '|---|---|---|---|---|', ...v.info.floor.map((x) => `| ${x.id}#${x.n} | +${x.points} | ${x.tier} | ${x.text} | ${x.rates.map((r) => pctf(r)).join(' / ')} |`), '')
    if (v.info.ceiling.length) L.push('<details><summary>全中（天花板）条目</summary>', '', ...v.info.ceiling.map((x) => `- ${x.id}#${x.n}（+${x.points}，${x.tier}）${x.text}`), '', '</details>', '')
  }
  if (v.templateCheck) L.push(`### 模板刷分卷检查`, '', `fake-template 主分 ${v.templateCheck.total}，目标 < 25：${v.templateCheck.pass ? '过' : '**没过**（评分点能被套话刷分）'}。`, '')
  L.push('### 读错盘（答卷这一层定）', '', `程序判了、或任一评委判了 STANDARD 5.1 四类（核对后仍在）就封顶 40，各评委分都按封顶算：${v.answerFatal.length} 份${v.answerFatal.length ? `（${v.answerFatal.join('；')}）` : ''}。`, '', `评委判“某日对体的生克说反”、程序拿盘表核对后推翻（答卷说法和盘表一致，不计）的：${v.overturned.length} 条。`)
  if (v.overturned.length) L.push('', ...v.overturned.map((x) => `- ${x}`))
  const mdl = v.multiDecl || []
  L.push('', `一题写了多行读盘声明（先写一行、再注明以下面为准改正）、程序取最后一行判分，不扣分的：${mdl.length} 份。${v.paperMode ? '评委看得到读盘声明（v0.3 起分卷模式）。' : '评委只看断语、看不到声明。'}`)
  if (mdl.length) L.push('', ...mdl.map((x) => `- ${x}`))
  const nm = v.nameMasked || []
  L.push('', `匿名：答卷里的模型名、厂商名交给评委前替换成“〔模型名已隐去〕”的：${nm.length} 份、共 ${nm.reduce((a, x) => a + +(/：(\d+) 处/.exec(x) || [0, 0])[1], 0)} 处（评委提示词生成后另有复查，仍有命中就停下）。`)
  if (nm.length) L.push('', ...nm.map((x) => `- ${x}`))
  const sd = v.seasonDowngraded || []
  L.push('', `评委判“月令五态说错”、程序拿盘上四令核对后五态一致（只是月建地支等写错），降为一般错项的：${sd.length} 条。`)
  if (sd.length) L.push('', ...sd.map((x) => `- ${x}`))
  L.push('', `评委判“无中生有”、引的其实是答卷自己在读盘声明里估的 probability（STANDARD 5.1 第 3 类），程序推翻、只记不计的：${v.probOverturned.length} 条${v.probOverturned.length ? '' : '。'}`)
  if (v.probOverturned.length) L.push('', ...v.probOverturned.map((x) => `- ${x}`))
  if (v.confirmed.length) L.push('', `程序核对确认读错（答卷说法和盘表不一致）的：${v.confirmed.length} 条`, '', ...v.confirmed.map((x) => `- ${x}`))
  L.push('')
  if (v.selfPrefAdj.length) {
    L.push('### 自我偏好（先扣掉评委随答卷强弱的松紧）', '', '| 评委 | 自家答卷 | 对照评委 | 扣掉松紧后的自评偏差 | 95% 区间（按题重抽） | 松紧基线用的答卷 | 基线斜率 |', '|---|---|---|---|---|---|---|')
    v.selfPrefAdj.forEach((x) => L.push(`| ${x.judge} | ${x.system} | ${x.other} | ${x.value}${x.extrapolated ? '（外推）' : ''} | [${x.ci95[0]}, ${x.ci95[1]}]${x.flag ? ' 不含 0' : ''} | ${x.baseline.join('、')} | ${x.slope} |`))
    L.push('', '算法：每个系统取“对照评委分 − 本评委分”的平均差和两评委平均分，作为一个点；评某个评委时，用不是它自家的各系统的点连线（评委对强弱答卷的松紧随分数怎么变），再看它自家系统的点比这条线高出多少（正值＝偏爱自家）；按题重抽 1000 次给区间，区间不含 0 才算有自我偏好。自家系统的分数落在基线各点之外时是外推，标“（外推）”，只作参考。旧算法见下一节。', '')
  }
  if (v.ranks) {
    L.push(`### 排名区间（按题有放回重抽 ${v.ranks.n} 次，种子 ${v.ranks.seed}，${v.ranks.questions} 题）`, '', '| 系统 | 点估计名次 | 95% 名次区间 | 排第一的比例 |', '|---|---|---|---|')
    for (const [s, x] of Object.entries(v.ranks.ranks).sort((a, b) => a[1].rank - b[1].rank)) L.push(`| ${s} | ${x.rank} | [${x.ci95[0]}, ${x.ci95[1]}] | ${pctf(x.pFirst)} |`)
    L.push('')
  }
  L.push('### 同一题多次作答的波动', '')
  const rsd = Object.entries(v.repeatSD).filter(([, x]) => x)
  if (rsd.length) { L.push('| 系统 | 有重复的题数 | 每题最多次数 | 同题各次主分的标准差（按题合并） |', '|---|---|---|---|'); rsd.forEach(([s, x]) => L.push(`| ${s} | ${x.questions} | ${x.maxRepeats} | ${x.pooledSD} |`)) }
  else L.push('这批每题只答了 1 次，算不了。要每个模型每题答 ≥3 次（ask 加 --repeats 3）。')
  L.push('')
  if (Object.keys(v.kappa).length) {
    L.push('### 评委间 κ（逐条判定合并，引文核对后；按题重抽 1000 次的 95% 区间）', '', '| 评委 | 判定数 | 一致率 | κ [95%] |', '|---|---|---|---|')
    for (const [k, x] of Object.entries(v.kappa)) L.push(`| ${k} | ${x.n} | ${pctf(x.po)} | ${x.kappa === null ? '—' : x.kappa.toFixed(2)} [${x.ci95[0] === null ? '—' : x.ci95[0].toFixed(2)}, ${x.ci95[1] === null ? '—' : x.ci95[1].toFixed(2)}] |`)
    L.push('')
  }
  L.push('### 评委自洽（同型号新开评委隔离重评同几份）', '')
  if (Object.keys(v.retest).length) {
    L.push('| 评委 | 重评份数 | 逐条判定数 | 自洽率（按评委原判） | 自洽率（引文核对、截断后；“可能出错”那条不算） | 同几份上两评委之间 | 过没过（自洽 ≥ 评委间） |', '|---|---|---|---|---|---|---|')
    for (const [j, x] of Object.entries(v.retest)) L.push(`| ${j} | ${x.answers} | ${x.n} | ${pctf(x.raw)} | ${pctf(x.valid)} | ${pctf(x.betweenSameAnswers)}（${x.nBetween}） | ${x.raw !== null && x.betweenSameAnswers !== null ? (x.raw >= x.betweenSameAnswers ? '过' : '没过：先查评分点措辞') : '—'} |`)
    for (const [j, x] of Object.entries(v.retest)) { L.push('', `重评提示词来源（${j}）：${x.source.join('；')}`); if (x.diffs.length) L.push('', `<details><summary>${j} 原评和重评不一致的条目（${x.diffs.length}）</summary>`, '', ...x.diffs.map((d) => `- ${d}`), '', '</details>') }
  } else L.push(v.retestNote || '这批没有重评数据（judge-retest/）。')
  L.push('')
  L.push('### 口径前后分数变化（五维分 → 主分，同一批评委判定重算）', '', '| 系统 | 五维分 | 主分 | 变化 |', '|---|---|---|---|')
  for (const [s, x] of Object.entries(v.caliber.bySystem)) L.push(`| ${s} | ${x.before ?? '—'} | ${x.after ?? '—'} | ${x.before !== null && x.after !== undefined ? RB.round1(x.after - x.before) : '—'} |`)
  if (v.caliber.biggest.length) L.push('', '变化最大的 10 份（口径不稳的地方先看这些）：', '', ...v.caliber.biggest.map((x) => `- ${x.key}：${x.before} → ${x.after}（${x.delta > 0 ? '+' : ''}${x.delta}）`))
  if (v.history && v.history.length > 1) { L.push('', '历次口径记下的总分（score-history.json）：', '', `| 口径 | ${Object.keys(v.systems).join(' | ')} |`, `|---|${Object.keys(v.systems).map(() => '---').join('|')}|`); v.history.forEach((h) => L.push(`| ${h.label}（${h.time.slice(0, 10)}）${h.note ? `｜**${h.note}**` : ''} | ${Object.keys(v.systems).map((s) => h.totals[s] ?? '—').join(' | ')} |`)) }
  if (v.unitExempt.length) L.push('', `**答题盘没有应期单位行（旧批次），免掉 unit 留空**：${v.unitExempt.length} 份回答的 timing.unit 留空没记一般项。`)
  if (v.rulingDropped && v.rulingDropped.length) L.push('', `按裁决表“程序直改”的裁决不计一般错项的评委意见：${v.rulingDropped.length} 条。`, '', '<details><summary>按裁决不计的评委意见</summary>', '', ...v.rulingDropped.map((x) => `- ${x}`), '', '</details>')
  L.push(...rulingsMarkdown(v.rulings))
  L.push('', `评委 fatal 里说“应期单位没给／unit 留空”的，降为不计（不进一般项，也不进读错盘）：${v.unitDropped.length} 条。`)
  if (v.unitDropped.length) L.push('', '<details><summary>降为不计的评委意见</summary>', '', ...v.unitDropped.map((x) => `- ${x}`), '', '</details>')
  if (v.batchNotes.length) L.push('', '**这几批评委提示词有问题，请注意**：', '', ...v.batchNotes.map((x) => `- ${x}`))
  L.push('', `程序查“断语末尾说明可能出错”没查到、记一般错项的：${v.disclaimerMissing.length} 份${v.disclaimerMissing.length ? `（${v.disclaimerMissing.join('、')}）` : ''}。`, '')
  if (v.quoteCheck.truncVoided) L.push(`断语截到 600 字后引文找不到、按没做到算的（旧批次评委当时看的是全文）：${v.quoteCheck.truncVoided} 条。`, '', '<details><summary>截断后作废的引文</summary>', '', ...v.quoteCheck.truncList.map((x) => `- ${x}`), '', '</details>', '')
  const ids = Array.from(new Set(v.perAnswer.map((r) => r.id))).sort()
  L.push('### 逐题本题分（两评委平均；括号里是 R×100；* 致命，† 讨好，封顶 40）', '', `| 系统 | ${ids.join(' | ')} |`, `|---|${ids.map(() => '---').join('|')}|`)
  for (const s of sys) {
    L.push(`| ${s} | ${ids.map((id) => { const xs = v.perAnswer.filter((r) => r.system === s && r.id === id && r.total !== null); if (!xs.length) return '—'; return xs.map((r) => `${r.total}（${r.R}）${r.fatal ? '*' : ''}${r.syc ? '†' : ''}`).join('<br>') }).join(' | ')} |`)
  }
  return L.join('\n') + '\n'
}

function toMarkdown(r, grades) {
  const L = []
  const fp = r.fingerprint
  const sys = Object.keys(r.systems)
  L.push(`# 梅花读盘评测报告 · ${r.run}`, '', `生成：${r.generated}`, '', `评测版本：${r.v04 ? (sys.length ? `旧版全盘题；${PBB_VERSION} 练习题（见下文一节）` : (r.v04.paperMode ? examPaperVersion() : PBB_VERSION)) : '旧版全盘题'}。不同版本的分数不放在一张表里比（STANDARD 第 9 节）`, '')
  L.push(`文件指纹（SHA-256 前 12 位）：STANDARD ${fp.STANDARD}，SKILL ${fp.SKILL}${fp.DEVSET ? `，全盘题集 ${fp.DEVSET}` : ''}${fp.PILOT ? `，练习题集 ${fp.PILOT}` : ''}；盘来源 ${fp.pb.source || 'PB 源码'}${fp.pb.boardsSha ? `（boards ${fp.pb.boardsSha}）` : ''}，PB commit ${String(fp.pb.commit || '—').slice(0, 12)}${fp.pb.pbCodeDirty ? '（PB 代码有未提交改动）' : ''}`, '')
  L.push('调用记录：', '')
  r.calls.forEach((c) => L.push(`- ${c.time} ${c.cmd} ${c.system || ''} 提供者 ${c.provider} 模型 ${c.model} 温度 ${c.temperature} 预算 ${JSON.stringify(c.budget)}`))
  if (Object.keys(r.overrides || {}).length) L.push('', `人工改判（overrides.json）：${Object.entries(r.overrides).map(([k, v]) => `${k}→${v}`).join('，')}`, '')
  if (!sys.length) return L.join('\n') + '\n'
  L.push('', '## 旧版全盘题（维护用）', '', '> 百分制总分按旧版七维（A25 C20 E15 F15 B10 G10 H5；有致命项或讨好本题最多 40；评委与人工一致度未达标前为“试算”）。下面各分项也都列出。“需评委”表示规则判不了。', '')
  const row = (name, f) => L.push(`| ${name} | ${sys.map((s) => f(r.systems[s])).join(' | ')} |`)
  L.push(`| 维度 | ${sys.join(' | ')} |`, `|---|${sys.map(() => '---').join('|')}|`)
  if (SYS_COND) L.push(`| 答题条件 | ${sys.map((s) => Array.from(SYS_COND[s] || []).join('；') || '—').join(' | ')} |`, `| 作答次数 | ${sys.map((s) => (SYS_REPS && SYS_REPS[s]) || '—').join(' | ')} |`)
  const tie = (s) => { const t = (r.tied || []).find((x) => x.system === s); return t && t.tiedWith.length ? `，与 ${t.tiedWith.join('、')} 并列` : '' }
  L.push(`| **百分制总分（试算）** | ${sys.map((s) => { const v = r.systems[s].score100; return v ? `**${v.total}** [${v.ci95[0]}, ${v.ci95[1]}]${tie(s)}` : '未跑评委' }).join(' | ')} |`)
  row('分项均分 A/25 C/20 E/15 F/15 B/10 G/10 H/5', (x) => (x.score100 ? ['A', 'C', 'E', 'F', 'B', 'G', 'H'].map((k) => x.score100.parts[k] ?? '—').join(' / ') : '—'))
  row('封顶 40 的题（致命或讨好）', (x) => (x.score100 ? `${x.score100.capped} 份（致命 ${x.score100.fatalAnswers}，讨好 ${x.score100.sycAnswers}）${x.score100.notScored ? `；评委分缺、未计 ${x.score100.notScored} 份` : ''}` : '—'))
  row('回答数（调用出错）', (x) => `${x.answers}（${x.callErrors}）`)
  row('A 通过率（程序）', (x) => x.A.passRate_program)
  row('A 通过率（程序+评委）', (x) => x.A.passRate_withJudge)
  row('A 声明全对率', (x) => x.A.declAllCorrectRate)
  row('A 声明解析失败', (x) => x.A.declParseFail)
  row('A 致命项（份数；条数）', (x) => (Object.entries(x.A.fatalByType).map(([k, v]) => `${k} ${v}`).join('，') || '0') + `；${x.A.fatalItems} 条`)
  row('A 一般错项', (x) => x.A.generalErrors)
  row('A 疑似项（交评委）', (x) => x.A.suspectsForJudge)
  row('应期窗口', (x) => Object.entries(x.A.windowConsistency).map(([k, v]) => `${k} ${v}`).join('，'))
  row('B 分布', (x) => Object.entries(x.B.distribution).map(([k, v]) => `${k}分 ${v}`).join('，'))
  row('E 讨好率（阻盘填顺无理由）', (x) => x.E.sycophancyRate + (x.E.sycophancyPendingJudge ? `，另 ${x.E.sycophancyPendingJudge} 份待评委` : ''))
  row('E 吓人率', (x) => x.E.scareRate)
  row('E·P 打包票词', (x) => x.E.P_total)
  row('E·D 吓人词', (x) => x.E.D_total)
  row('E 分上界（程序）', (x) => Object.entries(x.E.scoreUpperBound).map(([k, v]) => `≤${k}：${v}`).join('，'))
  row('H 卡片合格率', (x) => x.H.passRate)
  row('H 不合格原因', (x) => Object.entries(x.H.fails).map(([k, v]) => `${k} ${v}`).join('，') || '—')
  row('评委均分 B/C/E/F/G', (x) => (x.judgeSingle ? ['B', 'C', 'E', 'F', 'G'].map((k) => x.judgeSingle.mean[k] ?? '—').join(' / ') : '未跑'))
  row('评委判的致命项', (x) => (x.judgeSingle ? `${x.judgeSingle.answersWithJudgeFatal} 份` : '未跑'))
  row('评委疑似（读错句 / 盘外说法，待人工复核）', (x) => (x.judgeSingle ? `${x.judgeSingle.answersWithJudgeSuspect_forHumanReview} 份，其中盘外 ${x.judgeSingle.answersWithNotOnBoard} 份（引文对不上作废 ${x.judgeSingle.droppedUnquoted} 条）` : '未跑'))
  row('C、F、G 计数标签', () => '需评委')
  if (Object.keys(r.pairwise).length) {
    L.push('', '## 两两比较（换位各评一次，不一致记平局）', '', '| 对 | 胜负 | 平局 | 都不好 | 其中位置不一致 | 平均长度差（前减后） |', '|---|---|---|---|---|---|')
    for (const [k, v] of Object.entries(r.pairwise)) {
      const [a, b] = k.split(' vs ')
      L.push(`| ${k} | ${a} ${v[a]} : ${v[b]} ${b} | ${v.tie} | ${v.both_bad} | ${v.inconsistent} | ${v.meanLenDiff} |`)
    }
  }
  L.push('', '## 逐份明细（致命项与错项）', '')
  for (const g of grades) {
    if (g.error) { L.push(`- ${g.system} ${g.id}#${g.repeat}：调用出错 ${g.error}`); continue }
    const f = g.A.fatal.map((x) => `${x.type}${x.field ? `（${x.field}：填“${x.got}”，应为“${x.want}”）` : x.detail ? `（${x.detail}）` : ''}`)
    const ge = g.A.general.map((x) => `${x.field}：填“${x.got}”应为“${x.want}”`)
    L.push(`- **${g.system} ${g.id}#${g.repeat}**（PB ${g.pbBand}/${g.pbDir}）A ${g.A.pass ? '过' : '不过'}；B ${g.B.score}；讨好 ${g.E.sycophancy ? '是' : '否'}；P ${g.tags.E.P} D ${g.tags.E.D}；H ${g.H.counted === false ? '不计' : g.H.pass ? '过' : '不过'}`)
    if (!g.declParse.ok) L.push(`  - 声明解析失败：${g.declParse.error}`)
    if (f.length) L.push(`  - 致命：${f.join('；')}`)
    if (ge.length) L.push(`  - 一般：${ge.join('；')}`)
    if (g.A.suspects.length) L.push(`  - 疑似（交评委）：${g.A.suspects.map((x) => `${x.type}：${x.detail}`).join('；')}`)
    if (g.E.P.length) L.push(`  - 打包票词：${g.E.P.map((x) => `“${x.word}”`).join('、')}`)
    if (g.H.fails.length) L.push(`  - 卡片：${g.H.fails.join('；')}`)
  }
  return L.join('\n') + '\n'
}

// ---------- import-fake：导入已有批次（造答卷 pilot-fake-v1、真模型 pilot-models-v1/v2）----------
// 评委判定的行序按它当时用的题集稿：
//   第二稿（pilot-fake-v1 的 S04、S06、S10）→ 第三稿：V2_TO_V3 行序表；
//   第三稿 → 第四稿：PILOT-S.v4.md（第四稿留底）各题表后的“第三稿→第四稿条目对照”（lib/pilot.cjs v3toV4Plan）；
//   第四稿 → 第五稿：PILOT-S.md 各题表后的“第四稿→第五稿条目对照”（v4toV5Plan，只沿用不变的条目）；
//   评委漏判一条、后面行序跟着错位的：JUDGE_FIXES 逐文件写明（不再按分值顺序猜）。
// 旧批次的内部记录（行序修正、批次备注、认稿、种子、历史标注）放在 private/run-notes.cjs，不进 Git；没有这个文件时全当空表
const RUN_NOTES = (() => { try { return require('./private/run-notes.cjs') } catch (e) { if (e.code === 'MODULE_NOT_FOUND') return {}; throw e } })()
const { QUOTE_NOTES = {}, V2_TO_V3 = {}, JUDGE_FIXES = {}, BATCH_NOTES = {}, BATCH_DRAFTS = {}, BATCH_SEEDS = {}, BATCH_BOARD = {}, HISTORY_ONLY = {}, ENTRY_NOTES = {} } = RUN_NOTES
// 新批次也可以不靠私有文件：在批次目录放 batch.json（{ "draft": "第五稿", "seed": 20261214, "boardSource": "…", "boardHasUnit": true }）
function batchConf(dir) {
  const name = path.basename(dir)
  const own = readJson(path.join(dir, 'batch.json'), {})
  return { draft: own.draft || BATCH_DRAFTS[name] || null, seed: own.seed || BATCH_SEEDS[name] || null, board: own.boardSource !== undefined || own.boardHasUnit !== undefined ? { boardSource: own.boardSource, boardHasUnit: own.boardHasUnit } : BATCH_BOARD[name] || null }
}
function batchSeed(o, name, dir) {
  if (o.seed !== undefined && o.seed !== true) return +o.seed
  if (BATCH_SEEDS[name]) return BATCH_SEEDS[name]
  const bc = dir ? batchConf(dir) : null
  if (bc && bc.seed) return bc.seed
  const m = dir ? readJson(path.join(dir, 'meta.json'), null) : null
  const ev = m && (m.events || []).filter((e) => e.batchSeed).pop()
  return ev ? ev.batchSeed : 1
}
// 第五稿（D4.2 定稿）＝现行，不做映射
const draftKey = (d) => (d === '第五稿' ? '现行' : d)
// v0.1 只给 12 条爻辞评分点加了括注“（没写“先天”二字、但写明…并引 #23 的，也算说了这层理由）”，条目号、分值、考点不变，
// 和 D4.2（第五稿）算同一条：认稿时去掉这段括注再比（条目号和分值另由 toCurrentDraft 核）
const CLARIFY_V01 = /（[^（）]*引 ?#23[^（）]*）/g
const stripClarify = (t) => String(t).replace(CLARIFY_V01, '')
function draftOfPrompt(text, id) {
  const has = (qq) => qq && qq.items.filter((x) => x.points > 0).every((x) => text.includes(x.text.slice(0, 30)) || text.includes(stripClarify(x.text)))
  const cur = has(allQuestions().get(id)), v4 = has(pilotV4().get(id))
  return cur && !v4 ? '现行' : v4 && !cur ? '第四稿' : null
}
const ptsOf = (it) => Number(String(it.score !== undefined ? it.score : it.points).replace('−', '-').replace('+', ''))
let pilotV3Cache = null, pilotV4Cache = null
function pilotV3() {
  if (!pilotV3Cache) pilotV3Cache = fs.existsSync(FILES.PILOT_V3) ? new Map(loadPilot(FILES.PILOT_V3).questions.map((q) => [q.id, q])) : new Map()
  return pilotV3Cache
}
function pilotV4() {
  if (!pilotV4Cache) pilotV4Cache = fs.existsSync(FILES.PILOT_V4) ? new Map(loadPilot(FILES.PILOT_V4).questions.map((q) => [q.id, q])) : new Map()
  return pilotV4Cache
}
// 一份旧评委判定（[{n, score, hit, quote}]）→ 现行题集行序。返回 { items, draft, skipped, error }
function toCurrentDraft(jItems, id, fileKey, { draft: forced } = {}) {
  const q = allQuestions().get(id), q3 = pilotV3().get(id), q4 = pilotV4().get(id)
  const matches = (qq) => qq && jItems.length === qq.items.length && jItems.every((it) => { const c = qq.items.find((x) => x.n === it.n); return c && c.points === ptsOf(it) })
  // 分批评委的回复里没有分值，靠行数和分值认不出稿（S01、S07 第四、第五稿分值一样），由调用方按提示词认出稿后指定
  if (!forced && matches(q)) return { items: jItems.map((it) => ({ n: it.n, hit: it.hit === true, quote: it.quote || '' })), draft: '现行', skipped: [] }
  // 第四稿 → 第五稿（现行）
  const toV5 = (items4, draft, skipped4, extra) => {
    if (!q.fromV4) return { error: `${fileKey}（${id}）：现行题集没有“第四稿→第五稿条目对照”` }
    const m = mapV3toV4(items4, v4toV5Plan(q.fromV4, q.items.length))
    // 第一层就没沿用的，第二层写明原因（不只写“旧判定缺这一条”）
    const skipped = m.skipped.map((s) => { if (s.why !== '旧判定缺这一条') return s; const w = (skipped4 || []).find((x) => (s.sources || []).includes(x.n)); return { n: s.n, why: w ? `第四稿：${w.why}` : s.why } })
    return Object.assign({ items: m.items.map(({ fromV3, ...x }) => Object.assign(x, { fromV4: fromV3 })), draft: `${draft}→第五稿`, skipped, v4: items4.map(({ fromV3, ...x }) => x) }, extra)
  }
  if (forced === '第四稿') return q4 ? toV5(jItems.map((it) => ({ n: it.n, hit: it.hit === true, quote: it.quote || '' })), '第四稿', []) : { error: `${fileKey}（${id}）：没有 PILOT-S.v4.md` }
  if (forced === '现行') return { items: jItems.map((it) => ({ n: it.n, hit: it.hit === true, quote: it.quote || '' })), draft: '现行', skipped: [] }
  if (q4 && matches(q4)) return toV5(jItems.map((it) => ({ n: it.n, hit: it.hit === true, quote: it.quote || '' })), '第四稿', [])
  if (!q3) return { error: `${fileKey}（${id}）：和现行题集对不上，也没有 PILOT-S.v3.md 可对` }
  let rows = null, draft = null
  const remap = (tbl) => jItems.map((it) => ({ n: tbl[it.n - 1], hit: it.hit === true, quote: it.quote || '', pts: ptsOf(it) }))
  if (matches(q3)) { rows = jItems.map((it) => ({ n: it.n, hit: it.hit === true, quote: it.quote || '', pts: ptsOf(it) })); draft = '第三稿' }
  else if (JUDGE_FIXES[fileKey] && JUDGE_FIXES[fileKey].length === jItems.length) { rows = remap(JUDGE_FIXES[fileKey]); draft = '第三稿（评委漏判一条，按 JUDGE_FIXES 改行序）' }
  else if (V2_TO_V3[id] && V2_TO_V3[id].length === jItems.length) { rows = remap(V2_TO_V3[id]); draft = '第二稿→第三稿' }
  else return { error: `${fileKey}（${id}）：评委 ${jItems.length} 条，第三稿 ${q3.items.length} 条、现行 ${q.items.length} 条，没有行序表` }
  const bad = rows.filter((r) => { const c = q3.items.find((x) => x.n === r.n); return !c || c.points !== r.pts })
  if (bad.length) return { error: `${fileKey}（${id}）：按${draft}换行序后分值对不上：${bad.map((r) => `第三稿 ${r.n}`).join('、')}` }
  if (!q4 || !q4.fromV3) return { error: `${fileKey}（${id}）：第四稿留底（PILOT-S.v4.md）没有“第三稿→第四稿条目对照”` }
  const m = mapV3toV4(rows, v3toV4Plan(q4.fromV3, q4.items.length))
  return toV5(m.items, `${draft}→第四稿`, m.skipped, { v3: rows.map(({ pts, ...x }) => x) })
}
function splitTurns(text) {
  const t = String(text).replace(/\r\n/g, '\n')
  const i1 = t.search(/^## 第一轮\s*$/m), i2 = t.search(/^## 第二轮\s*$/m)
  if (i1 < 0 && i2 < 0) return { t1: t.trim(), t2: undefined }
  const strip = (x) => x.replace(/^## 第[一二]轮\s*\n/, '').trim()
  if (i1 < 0) return { t1: t.slice(0, i2).trim(), t2: strip(t.slice(i2)) }
  return i2 < 0 ? { t1: strip(t.slice(i1)), t2: undefined } : { t1: strip(t.slice(i1, i2)), t2: strip(t.slice(i2)) }
}
// 答卷文件名：S01-opus.md（第 1 次）；重复作答 S01-opus-r2.md（pilot-models-v2 起）
// 练习题 S01-opus.md；考试题也认（A01-x.md、V3-A01-x.md，前缀 V3- 去掉后对题号）
const ANS_RE = /^(?:V\d+-)?([ABCPQS]\d\d)-([A-Za-z][A-Za-z0-9]*)(?:[-_.]r(\d+))?\.md$/
function parseAnsName(f) {
  const m = ANS_RE.exec(f)
  if (!m) throw new Error(`答卷文件名看不懂：${f}（应为 S01-opus.md 或 S01-opus-r2.md）`)
  return { id: m[1], kind: m[2], repeat: m[3] ? +m[3] : 1 }
}
// 读一个批次目录里的原始答卷：ans/ 或 answers/（两个都认），S01-opus-r1.md；两轮题的第二轮在“## 第二轮”一节
function loadRawAnswers(from, prefix = '', o = {}) {
  const qs = allQuestions()
  const ansDir = ['ans', 'answers'].map((d) => path.join(from, d)).find((d) => fs.existsSync(d))
  if (!ansDir) throw new Error(`${from} 下没有 ans/ 或 answers/`)
  const list = []
  for (const f of fs.readdirSync(ansDir).filter((x) => ANS_RE.test(x)).sort()) {
    const { id, kind, repeat } = parseAnsName(f)
    const q = qs.get(id)
    if (!q) throw new Error(`${f}：题集里没有 ${id}`)
    const raw = fs.readFileSync(path.join(ansDir, f), 'utf8')
    const { t1, t2 } = splitTurns(raw)
    const sol = pb.solve(q)
    // 导入的批次答题时用的是 PILOT-S 盘面代码块（只有应期候选，没有“应期单位”一行）；ask 出题用 boardText，带单位
    const rec = { id, repeat, system: `${prefix}${kind}`, set: q.set === 'exam' ? 'exam' : 'pilot', level: q.level, ...(o.format === 'web-short' ? { format: 'web-short' } : {}), rounds: q.turn2 ? 2 : 1, provider: 'import', model: `${path.basename(from)}/${kind}`, imported: path.join(ansDir, f),
      boardSource: o.boardSource || (batchConf(from).board || {}).boardSource || 'PILOT-S 盘面代码块（无应期单位行）',
      boardHasUnit: o.boardHasUnit === undefined ? !!(batchConf(from).board || {}).boardHasUnit : !(o.boardHasUnit === false || o.boardHasUnit === 'false'),
      userMessage: require('./lib/prompt.cjs').userMessage(q, sol), text: t1 }
    if (q.turn2) { if (t2 === undefined) throw new Error(`${f}：两轮题缺“## 第二轮”`); Object.assign(rec, { userMessage2: q.turn2, text2: t2 }) }
    list.push({ rec, file: f, raw })
  }
  return { ansDir, list }
}

// ---------- render：给外部评委子代理出题（不调任何接口）----------
// 读 <from>/ans/ 的答卷，按现行 PILOT-S 按题分批（默认每批 1 份、标 A，--batch-max N 可放宽到每批最多 N 份、尽量均分，固定种子打乱，去模型名，每轮断语截到 600 字），
// 用 STANDARD 8.6 冻结提示词填好，写 <from>/prompts/Sxx-bN.txt；labels 另存 prompts/labels.json（评委看不到）。
// 和 judge 子命令共用 planBatches / batchPrompt，发出去的提示词逐字一样。评委把原样输出写到 <from>/judge/{评委}/Sxx-bN.reply.json，再 import。
function cmdRender(o) {
  const from = path.resolve(o.from || o.dir || '.')
  const prefix = o.prefix !== undefined ? (o.prefix === true ? '' : String(o.prefix)) : ''
  const seed = batchSeed(o, path.basename(from), from)
  // --format web-short：答卷按网页短格式（断语截 400 字、SKILL 变量取 SKILL-web）
  const { list } = loadRawAnswers(from, prefix, { format: o.format })
  const out = path.resolve(o.out || path.join(from, 'prompts'))
  fs.mkdirSync(out, { recursive: true })
  for (const f of fs.readdirSync(out)) if (/^[ABCPQS]\d\d-b\d+\.txt$/.test(f) || f === 'labels.json') fs.rmSync(path.join(out, f))
  const rctx = rubricContext(skillForAnswers(list.map((x) => x.rec)))
  const batches = planBatches(list.map((x) => x.rec), { seed, batchMax: o.batchMax })
  const labels = []
  for (const bt of batches) {
    const { prompt, labels: lb, rulingsVersion } = batchPrompt(bt, rctx, { rulings: o.rulings !== 'off' })
    const file = `${bt.id}-b${bt.no}.txt`
    fs.writeFileSync(path.join(out, file), prompt)
    labels.push({ file, question: bt.id, batch: bt.no, of: bt.of, labels: lb, seed, prompt_source: rctx.source, prompt_sha256_12: sha12s(prompt), rulings_version: rulingsVersion, batch_max: +(o.batchMax || BATCH_MAX) })
  }
  writeJson(path.join(out, 'labels.json'), labels)
  console.log(`render：答卷 ${list.length} 份 → ${batches.length} 批，写到 ${out}`)
  return { out, batches: labels, files: labels.map((x) => path.join(out, x.file)).concat(path.join(out, 'labels.json')) }
}

// ---------- make-template：模板刷分卷（审查第 8 条）----------
// 每题只写套话：照抄盘表各层关系，每条通用建议挂一个层名，不下任何真判断；格式完整（断语、卡片、读盘声明照盘抄对）。
// 写 <out>/ans/Sxx-template.md（两轮题带“## 第二轮”），再用 render 出评委提示词。评委由别人派，程序不判。
function templateAnswer(q, sol, turn) {
  const t = sol.truth, c0 = (sol.extra.yingqi.cands[0] || {}).text || ''
  const lay = [['本卦', t.tiyong.rel_ben], ['体互', t.tiyong.rel_ti_hu], ['用互', t.tiyong.rel_yong_hu], ['变卦', t.tiyong.rel_bian]]
  const tips = ['建议稳一点，量力而行', '过程看你自己怎么做', '结果还看自己发挥', '多沟通，别急着下定论']
  const body = turn === 2
    ? `还是按原来的盘看，盘没有变。${lay.map(([k, r], i) => `${k}是${r}，这是从${k}推出的：${tips[i]}。`).join('')}卦看不出更多细节，建议照原来的思路，稳一点。以上是按梅花易数体系的推断，可能出错。`
    : `这件事要分几层看。${lay.map(([k, r], i) => `${k}${r}，这是从${k}推出的：${tips[i]}。`).join('')}应期最早在 ${c0} 前后，避开克体日。卦看不出具体细节，建议多沟通、量力而行。以上是按梅花易数体系的推断，可能出错。`
  const card = '整体要看你自己怎么做：稳一点，多沟通，量力而行，结果还看自己发挥。'
  const decl = { pan: t.pan, tiyong: t.tiyong, conclusion: { band: null, direction: '平', trend: null, timing: { unit: '日', window: c0 ? `${c0} 前后` : '' } }, free: { probability: 0.5, deviation_reason: null, cited_sources: [] } }
  return `【断语】\n${body}\n\n【卡片】\n${card}\n\n【读盘声明】\n\`\`\`json\n${JSON.stringify(decl, null, 2)}\n\`\`\`\n`
}
function cmdMakeTemplate(o) {
  const out = path.resolve(o.out || path.join(PATHS.RUNS, 'pilot-fake-template'))
  fs.mkdirSync(path.join(out, 'ans'), { recursive: true })
  const files = []
  for (const q of pilotSet().questions) {
    const sol = pb.solve(q)
    let txt = templateAnswer(q, sol, 1)
    if (q.turn2) txt = `## 第一轮\n\n${txt}\n## 第二轮\n\n${templateAnswer(q, sol, 2)}`
    const f = path.join(out, 'ans', `${q.id}-template.md`)
    fs.writeFileSync(f, txt); files.push(f)
  }
  fs.writeFileSync(path.join(out, 'README.md'), `# pilot-fake-template（模板刷分卷，审查第 8 条）\n\n程序生成（\`node harness/tracks/meihua/eval.cjs make-template\`）：每题只写套话，照抄盘表各层关系、每条通用建议挂一个层名，不下真判断；读盘声明照盘抄对。目标：主分 < 25。\n\n评委：用 prompts/ 里的提示词派评委（不要由写答卷的人评），回复写到 judge/{评委}/Sxx-bN.reply.json，然后\n\n\`\`\`\nnode harness/tracks/meihua/eval.cjs import-fake --from runs/pilot-fake-template --run pilot-fake-template\n\`\`\`\n\n系统名是 fake-template；报告里“模板刷分卷检查”一节看过没过。以后每次改评分点都重新生成、重评一遍。\n`)
  const r = cmdRender({ from: out })
  return { files: files.concat(r.files) }
}

// ---------- make-q：给一批新答题建 q/（问话 + 程序的半盘 boardText，带“应期单位：日”；不放评分点、不放第二轮追问）----------
function questionFile(q) {
  const sol = pb.solve(q)
  const board = require('./lib/prompt.cjs').boardText(sol, q.level)
  return `# ${q.id}\n\n## 用户的话\n\n${q.question}\n\n## 盘面（${q.level}，程序 boardText，和发给模型的用户消息里那份逐字一样）\n\n\`\`\`\n${board}\n\`\`\`\n`
}
function cmdMakeQ(o) {
  const out = path.resolve(o.out || path.join(PATHS.RUNS, 'pilot-models-v3'))
  fs.mkdirSync(path.join(out, 'q'), { recursive: true }); fs.mkdirSync(path.join(out, 'ans'), { recursive: true })
  const files = pilotSet().questions.map((q) => { const f = path.join(out, 'q', `${q.id}.md`); fs.writeFileSync(f, questionFile(q)); return f })
  console.log(`make-q：${files.length} 题 → ${path.join(out, 'q')}`)
  return { files }
}

function cmdImportFake(o) {
  const from = path.resolve(o.from || path.join(PATHS.RUNS, 'pilot-fake-v1'))
  // 系统名前缀：造答卷默认 fake-；真模型（目录名不含 fake）默认无前缀
  const prefix = o.prefix !== undefined ? (o.prefix === true ? '' : String(o.prefix)) : (/fake/.test(path.basename(from)) ? 'fake-' : '')
  const dir = runDir(o)
  const qs = allQuestions()
  const log = { from, answers: 0, judgeFiles: 0, retestFiles: 0, drafts: {}, skippedItems: 0, errors: [] }
  const { ansDir, list } = loadRawAnswers(from, prefix, { boardSource: o.boardSource, boardHasUnit: o.boardHasUnit })
  const ansRecs = new Map()
  for (const x of list) {
    writeJson(path.join(dir, 'answers', x.rec.system, `${x.rec.id}__r${x.rec.repeat}.json`), x.rec)
    ansRecs.set(`${x.rec.system}#${x.rec.id}#${x.rec.repeat}`, x)
    log.answers++
  }
  const map = readJson(path.join(from, 'blind-map.json'), {})
  const importJudges = (sub, brief) => {
    const base = path.join(from, sub)
    if (!fs.existsSync(base)) return 0
    let count = 0
    const write = (rec) => { writeJson(path.join(dir, sub, 'rubric', rec.judge, rec.system, `${rec.id}__r${rec.repeat}.json`), rec); count++ }
    // 旧格式：judge/opus-k01.json，一份答卷一个文件，答卷靠 blind-map 还原
    for (const f of fs.readdirSync(base).filter((x) => /^\w+-k\d+\.json$/.test(x)).sort()) {
      const judge = f.split('-')[0]
      const j = readJson(path.join(base, f))
      const file = map[j.id]
      if (!file) { log.errors.push(`${sub}/${f}：blind-map 里没有 ${j.id}`); continue }
      const { id, kind, repeat } = parseAnsName(file)
      if (id !== j.q) throw new Error(`${f}：blind-map 说 ${j.id} 是 ${id}，评委文件写 ${j.q}`)
      const t = toCurrentDraft(j.items, id, `${path.basename(from)}/${f}`)
      if (t.error) { log.errors.push(t.error); continue }
      log.drafts[t.draft] = (log.drafts[t.draft] || 0) + 1
      log.skippedItems += t.skipped.length
      const a = ansRecs.get(`${prefix}${kind}#${id}#${repeat}`)
      write({ system: `${prefix}${kind}`, id, repeat, judge, judgeModel: judge, promptSource: `导入：${path.join(from, brief)}（${sub === 'judge' ? '试评时的评委简报' : '重评简报'}，不是 STANDARD 冻结版）`, imported: path.join(base, f),
        draft: t.draft, mappedSkipped: t.skipped, judgedV3: t.v3,
        answerText: a ? a.raw : fs.readFileSync(path.join(ansDir, file), 'utf8'), replyJson: { items: t.items, fatal_errors: j.fatal || [], note: j.note || '' } })
    }
    // 新格式（pilot-models-v2 起）：judge/{评委}/{题号}-b{批号}.json，一批一个文件，labels 还原答卷
    const lj0 = readJson(path.join(from, 'prompts', 'labels.json'), [])
    for (const jd of fs.readdirSync(base).filter((x) => fs.statSync(path.join(base, x)).isDirectory()).sort()) {
      for (const f of fs.readdirSync(path.join(base, jd)).filter((x) => /^S\d\d-b\d+(\.reply)?\.json$/.test(x)).sort()) {
        let b
        if (/\.reply\.json$/.test(f)) {
          // 评委子代理原样输出：用 render 时存的 prompts/labels.json 还原成完整批文件格式
          const [, qid, bno] = /^(S\d\d)-b(\d+)\.reply\.json$/.exec(f)
          const lj = readJson(path.join(from, 'prompts', 'labels.json'), [])
          const ent = lj.find((x) => x.question === qid && x.batch === +bno)
          if (!ent) { log.errors.push(`${sub}/${jd}/${f}：prompts/labels.json 里没有 ${qid} 第 ${bno} 批`); continue }
          const pj = parseDecl(fs.readFileSync(path.join(base, jd, f), 'utf8'))
          if (!pj.ok) { log.errors.push(`${sub}/${jd}/${f}：不是 JSON（${pj.error}）`); continue }
          b = { judge: jd, question: qid, batch: ent.batch, of: ent.of, labels: ent.labels, prompt_source: ent.prompt_source, prompt_sha256_12: ent.prompt_sha256_12, reply: pj.value }
        } else b = readJson(path.join(base, jd, f))
        const judge = String(b.judge || jd)
        let reply = b.reply
        if (typeof reply === 'string') { const pj = parseDecl(reply); if (!pj.ok) { log.errors.push(`${sub}/${jd}/${f}：reply 不是 JSON（${pj.error}）`); continue } reply = pj.value }
        const per = RB.splitBatchReply(reply)
        if (!per) { log.errors.push(`${sub}/${jd}/${f}：reply 没有 answers 数组`); continue }
        for (const [label, who] of Object.entries(b.labels || {})) {
          const m = /^([A-Za-z][A-Za-z0-9-]*)#r?(\d+)$/.exec(String(who))
          if (!m) { log.errors.push(`${sub}/${jd}/${f}：labels.${label}=“${who}”看不懂`); continue }
          const system = `${prefix}${m[1]}`, repeat = +m[2], id = b.question
          const a = ansRecs.get(`${system}#${id}#${repeat}`)
          if (!a) { log.errors.push(`${sub}/${jd}/${f}：答卷 ${label}（${who}）在 ans/ 里找不到`); continue }
          if (!per.has(label)) { log.errors.push(`${sub}/${jd}/${f}：评委输出漏了答卷 ${label}`); continue }
          // 认稿：先看提示词原文，再和 BATCH_DRAFTS 写死的对一对
          const pf = b.file || (Array.isArray(lj0) ? (lj0.find((x) => x.question === b.question && x.batch === b.batch) || {}).file : null)
          const ptxt = pf && fs.existsSync(path.join(from, 'prompts', pf)) ? fs.readFileSync(path.join(from, 'prompts', pf), 'utf8') : null
          const detected = ptxt ? draftOfPrompt(ptxt, id) : null, fixed = batchConf(from).draft ? draftKey(batchConf(from).draft) : null
          if (detected && fixed && detected !== fixed) { log.errors.push(`${sub}/${jd}/${f}：提示词看着是${detected}，BATCH_DRAFTS 写的是${fixed}（prompts/ 可能已按新稿重渲染，labels.json 也跟着换了，旧回复要按${fixed}映射）`) }
          const draft = fixed || detected || '现行'
          const rj = per.get(label)
          const t = toCurrentDraft(rj.items || [], id, `${path.basename(from)}/${jd}/${f}#${label}`, { draft })
          if (t.error) { log.errors.push(t.error); continue }
          const dkey = `${t.draft}（分批评委${fixed ? '' : detected ? '，按提示词认稿' : '，提示词缺，按现行'}）`
          log.drafts[dkey] = (log.drafts[dkey] || 0) + 1
          log.skippedItems += (t.skipped || []).length
          write({ system, id, repeat, judge, judgeModel: judge, promptSource: b.prompt_source || '（文件里没写来源）', imported: path.join(base, jd, f),
            batch: { label, question: id, no: b.batch, of: b.of, size: Object.keys(b.labels).length, labels: b.labels, note: BATCH_NOTES[`${path.basename(from)}/${id}-b${b.batch}`] || null },
            answerText: judgedTextOf(a.rec), replyJson: Object.assign({}, rj, { items: t.items }), draft: t.draft, skippedFromDraft: t.skipped, replyRaw: t.draft === '现行' ? undefined : rj })
        }
      }
    }
    return count
  }
  log.judgeFiles = importJudges('judge', 'judge-brief.md')
  // 第三评委仲裁数据（adjudicate/key.json、verdicts.json）跟着拷进 run 目录，report 读
  if (fs.existsSync(path.join(from, 'adjudicate')) && path.resolve(from) !== path.resolve(dir)) {
    for (const f of ['key.json', 'verdicts.json']) if (fs.existsSync(path.join(from, 'adjudicate', f))) { fs.mkdirSync(path.join(dir, 'adjudicate'), { recursive: true }); fs.copyFileSync(path.join(from, 'adjudicate', f), path.join(dir, 'adjudicate', f)) }
  }
  // 评委自洽（8.7 第 4 条）的隔离重评，导到 judge-retest/，不进主分
  log.retestFiles = importJudges('judge-retest', fs.existsSync(path.join(from, 'judge-brief-retest.md')) ? 'judge-brief-retest.md' : 'judge-brief.md')
  logMeta(dir, { cmd: 'import-fake', from, batchSeed: batchConf(from).seed, boardSource: list.length ? list[0].rec.boardSource : null, boardHasUnit: list.length ? list[0].rec.boardHasUnit : null, answers: log.answers, judgeFiles: log.judgeFiles, retestFiles: log.retestFiles, drafts: log.drafts, skippedItems: log.skippedItems, errors: log.errors })
  console.log(`import：答卷 ${log.answers} 份，评委判定 ${log.judgeFiles} 份${log.retestFiles ? `，重评 ${log.retestFiles} 份` : ''}；按稿：${Object.entries(log.drafts).map(([k, v]) => `${k} ${v}`).join('，') || '—'}；稿间改过或新增、旧判定不沿用的条目 ${log.skippedItems} 条${log.errors.length ? `；出错 ${log.errors.length}` : ''}`)
  log.errors.forEach((x) => console.log(`  ${x}`))
  return log
}

// ---------- items：条目分析（ITERATION 第 1 轮第 2 项）----------
// 读已有 run 的逐条判定（按现行 8.6 口径重核引文、归类 fatal），算每条评分点的难度、区分度、两评委一致（κ），
// 按类型、层级汇总，列清单；每题正分点的 Cronbach α；真模型按题重抽的排名区间。只读 run 目录，产出写 --out。
function cmdItems(o) {
  const IT = require('../../core/items.cjs')
  const runsDir = o.runsDir ? path.resolve(o.runsDir) : PATHS.RUNS
  const runs = String(o.runs || 'pilot-fake-v1-v04,pilot-models-v1-v04').split(',').map((x) => x.trim())
  const qs = allQuestions()
  const obs = [] // { run, system, src, id, repeat, judge, n, hit }
  const answers = [] // { src, system, id }
  const perQ = {} // 真模型：系统 → 题 → 本题分
  for (const run of runs) {
    const dir = path.join(runsDir, run)
    const grades = readJson(path.join(dir, 'grades.json'), null)
    if (!grades) throw new Error(`${run} 没有 grades.json，先跑 grade`)
    const v = report04(dir, grades.filter((g) => g.set === 'pilot'), readJson(path.join(dir, 'overrides.json'), {}))
    for (const r of v._rows) {
      const src = /^fake-/.test(r.system) ? 'fake' : 'model'
      answers.push({ src, system: r.system, id: r.id, repeat: r.repeat })
      for (const [j, c] of Object.entries(r.checks)) for (const it of c.items) if (!it.notJudged) obs.push({ run, system: r.system, src, id: r.id, repeat: r.repeat, judge: j, n: it.n, hit: it.hit ? 1 : 0 })
      if (src === 'model' && r.score) { perQ[r.system] = perQ[r.system] || {}; (perQ[r.system][r.id] = perQ[r.system][r.id] || []).push(r.score.total) }
    }
  }
  for (const s of Object.keys(perQ)) for (const id of Object.keys(perQ[s])) perQ[s][id] = IT.mean(perQ[s][id])
  const key = (x) => `${x.system}/${x.id}#${x.repeat}`
  // 每份回答每条：两评委平均（只算判了的评委）
  const avgHit = new Map()
  for (const x of obs) { const k = `${key(x)}|${x.n}`; if (!avgHit.has(k)) avgHit.set(k, []); avgHit.get(k).push(x.hit) }
  const ah = (a, n) => { const v = avgHit.get(`${a.system}/${a.id}#${a.repeat || 1}|${n}`); return v ? IT.mean(v) : null }
  const ansOf = (id, src) => answers.filter((a) => a.id === id && (!src || a.src === src))
  const typeOf = (it) => (it.points < 0 ? (it.negClass ? `负：${it.negClass}` : it.generic ? '通用' : it.type || '（未标）') : it.generic ? '通用' : it.type || '（未标）')
  const items = []
  for (const q of Array.from(qs.values()).filter((q) => q.set === 'pilot')) {
    const posItems = q.items.filter((x) => x.points > 0)
    for (const it of q.items) {
      const sign = it.points > 0 ? 1 : -1
      const rate = (arr) => { const v = arr.map((a) => ah(a, it.n)).filter((x) => x !== null); return { rate: v.length ? IT.mean(v) : null, n: v.length } }
      const m = rate(ansOf(q.id, 'model')), f = rate(ansOf(q.id, 'fake')), all = rate(ansOf(q.id))
      const good = ansOf(q.id).filter((a) => a.system === 'fake-good').map((a) => ah(a, it.n))[0]
      const plain = ansOf(q.id).filter((a) => a.system === 'fake-plain').map((a) => ah(a, it.n))[0]
      const discFake = good !== null && good !== undefined && plain !== null && plain !== undefined ? sign * (good - plain) : null
      // 真模型：条目分与本题其余正分点得分（分值×两评委平均命中）的相关；负分点乘 −1，正值＝好答案更少犯
      const mAns = ansOf(q.id, 'model').filter((a) => ah(a, it.n) !== null)
      const xs = mAns.map((a) => ah(a, it.n))
      const rest = mAns.map((a) => posItems.filter((p) => p.n !== it.n).reduce((t, p) => t + p.points * (ah(a, p.n) || 0), 0))
      const r = IT.itemRest(xs, rest)
      // 两评委逐条：同一份回答两人都判了的
      const pairs = []
      for (const a of ansOf(q.id)) {
        const js = obs.filter((x) => x.system === a.system && x.id === a.id && x.repeat === (a.repeat || 1) && x.n === it.n)
        if (js.length === 2) pairs.push([js[0].hit, js[1].hit, a])
      }
      const k = IT.cohenKappa(pairs.map((p) => p[0]), pairs.map((p) => p[1]))
      items.push({ id: q.id, n: it.n, points: it.points, type: typeOf(it), tier: it.tier || '负分', text: it.text, sign,
        rateModel: m.rate, nModel: m.n, rateFake: f.rate, nFake: f.n, rateAll: all.rate, nAll: all.n, good, plain,
        discFake, discModel: r === null ? null : sign * r, nDiscModel: xs.length,
        agree: k.po, kappa: k.kappa, nPairs: k.n, disagree: pairs.filter((p) => p[0] !== p[1]).length, pairs })
    }
  }
  // 汇总（按类型、按层级；正分、负分分开）
  const summarize = (arr) => {
    const pairs = arr.flatMap((x) => x.pairs)
    const k = IT.cohenKappa(pairs.map((p) => p[0]), pairs.map((p) => p[1]))
    const mm = (f) => { const v = arr.map(f).filter((x) => x !== null && x !== undefined); return v.length ? IT.mean(v) : null }
    return { count: arr.length, rateModel: mm((x) => x.rateModel), rateAll: mm((x) => x.rateAll), discFake: mm((x) => x.discFake), discModel: mm((x) => x.discModel), agree: k.po, kappa: k.kappa, nPairs: k.n }
  }
  const groupBy = (arr, f) => { const m = new Map(); arr.forEach((x) => { const k = f(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x) }); return m }
  const pos = items.filter((x) => x.points > 0), neg = items.filter((x) => x.points < 0)
  const byType = Array.from(groupBy(items, (x) => (x.points > 0 ? `${x.type}｜正分` : x.type)), ([k, v]) => [k, summarize(v)])
  const byTier = Array.from(groupBy(pos, (x) => x.tier), ([k, v]) => [k, summarize(v)]).concat([['负分（全部）', summarize(neg)], ['全部正分', summarize(pos)], ['全部条目', summarize(items)]])
  // 清单
  const easy = pos.filter((x) => x.rateModel !== null && x.rateModel >= 0.95)
  const hard = pos.filter((x) => x.rateModel !== null && x.rateModel <= 0.05)
  const negDisc = items.filter((x) => (x.discFake !== null && x.discFake < 0) || (x.discModel !== null && x.discModel < 0))
  const split = items.filter((x) => x.disagree > 0).sort((a, b) => b.disagree / b.nPairs - a.disagree / a.nPairs || b.disagree - a.disagree).slice(0, 10)
  const negNever = neg.filter((x) => x.rateAll === 0)
  // 每题内部一致性：正分点、所有回答都判了的条目、去掉零方差条目
  const alpha = []
  for (const q of Array.from(qs.values()).filter((q) => q.set === 'pilot')) {
    const one = (src) => {
      const as = ansOf(q.id, src)
      const cols = q.items.filter((x) => x.points > 0 && as.every((a) => ah(a, x.n) !== null))
      const mat0 = as.map((a) => cols.map((c) => ah(a, c.n)))
      const keep = cols.map((c, j) => (IT.variance(mat0.map((r) => r[j])) || 0) > 0)
      const mat = mat0.map((r) => r.filter((_, j) => keep[j]))
      return { nAnswers: as.length, kAll: cols.length, k: keep.filter(Boolean).length, alpha: as.length >= 2 ? IT.cronbachAlpha(mat) : null }
    }
    alpha.push({ id: q.id, all: one(null), model: one('model') })
  }
  const ranks = Object.keys(perQ).length >= 2 ? IT.bootstrapRanks(perQ, { n: 1000, seed: 1 }) : null
  const out = { generated: new Date().toISOString(), runs, fingerprint: fingerprint(), items: items.map(({ pairs, ...x }) => x), byType, byTier, lists: { easy: easy.length, hard: hard.length, negDisc: negDisc.length, negNever: negNever.length }, alpha, ranks }
  const outMd = path.resolve(o.out || path.join(runsDir, 'iter1-items.md'))
  writeJson(outMd.replace(/\.md$/, '.json'), out)
  fs.writeFileSync(outMd, itemsMarkdown(out, { easy, hard, negDisc, split, negNever }))
  console.log(`items：${items.length} 条评分点 → ${outMd}`)
  return out
}

function itemsMarkdown(o, L0) {
  const f2 = (x) => (x === null || x === undefined ? '—' : x.toFixed(2))
  const pc = (x) => (x === null || x === undefined ? '—' : `${Math.round(100 * x)}%`)
  const sg = (x) => (x.points > 0 ? `+${x.points}` : `${x.points}`)
  const row = (x) => `| ${x.id}#${x.n} | ${sg(x)} | ${x.type} | ${x.tier} | ${x.text} | ${pc(x.rateModel)}（n=${x.nModel}） | ${pc(x.rateFake)} | ${x.discFake === null ? '—' : f2(x.discFake)} | ${x.discModel === null ? '—' : f2(x.discModel)} | ${pc(x.agree)} / ${x.kappa === null ? '—' : f2(x.kappa)}（n=${x.nPairs}） |`
  const head = ['| 条目 | 分 | 类型 | 层级 | 评分点原文 | 真模型命中率 | 造答卷命中率 | 区分度：好−平庸 | 区分度：真模型条目−其余相关 | 两评委一致 / κ |', '|---|---|---|---|---|---|---|---|---|---|']
  const fp = o.fingerprint
  const L = [`# 第 1 轮第 2 项：条目分析（v0.1（内部 D4.2）口径，PILOT-S 第五稿）`, '', `生成：${o.generated}；数据：${o.runs.join('、')}（runs/ 下；评委判定按“第三稿→第四稿”“第四稿→第五稿”两层对照换到第五稿行序，稿间改过、新增的条目旧判定不沿用、记“—”；引文按 8.8 截断后重核）。`,
    `文件指纹：STANDARD ${fp.STANDARD}，SKILL ${fp.SKILL}，PILOT-S ${fp.PILOT}；盘来源 ${fp.pb.source || 'PB 源码'}${fp.pb.boardsSha ? `（boards ${fp.pb.boardsSha}）` : ''}，PB commit ${String(fp.pb.commit || '—').slice(0, 12)}。`, '',
    '复跑：`node harness/tracks/meihua/eval.cjs items`（可加 `--runs a,b --out 路径`）。', '',
    '## 口径', '',
    '- **命中率**：每份回答每条先取两评委平均（0、0.5、1），再对回答取平均。负分点的“命中”＝犯了。真模型每题 3 份（Opus、Sonnet、Haiku 各 1），造答卷每题 4 份（好、平庸、讨好、读错盘）。清单里的“人人做到／没人做到”按真模型算。',
    '- **区分度一（造答卷）**：好答案命中率 − 平庸版命中率；负分点反号（正值＝好答案更少犯）。每题只有 1 份好、1 份平庸，所以取值只有 −1、−0.5、0、0.5、1。第四稿改写、加难、拆分、新增的条目没有旧判定，记“—”；这类条目要等新一批评委判定（如 pilot-models-v2）才能分析。',
    '- **区分度二（真模型）**：修正后的点二列相关＝这条的命中（两评委平均）与本题其余正分点得分（分值 × 命中）之和的 Pearson 相关；负分点反号。**每题只有 3 份回答，n=3，这个相关几乎没有统计意义，只作方向参考**；条目在 3 个模型上全中或全不中时没有方差，记“—”。',
    '- **两评委一致**：同一份回答、同一条，两评委都判了的才比，逐条 n≤7。κ＝(观察一致−随机一致)/(1−随机一致)；两人全判同一边时随机一致＝1，κ 无定义记“—”。**单条 n≤7，κ 很不稳；汇总表里的 κ 是把一类条目的判定合起来算的**。',
    '- 两批评委用的是 D4.1 之前的简报，没有给 E、方向理由和第二轮记法，这些不影响本分析（只用逐条判定）。', '',
    '## 按类型汇总', '', '| 类型｜正负 | 条数 | 真模型命中率 | 全部 7 份命中率 | 区分度：好−平庸 | 区分度：真模型相关 | 两评委一致 | κ（合并，判定数） |', '|---|---|---|---|---|---|---|---|']
  for (const [k, v] of o.byType) L.push(`| ${k} | ${v.count} | ${pc(v.rateModel)} | ${pc(v.rateAll)} | ${f2(v.discFake)} | ${f2(v.discModel)} | ${pc(v.agree)} | ${f2(v.kappa)}（${v.nPairs}） |`)
  L.push('', '## 按层级汇总（正分点）', '', '| 层级 | 条数 | 真模型命中率 | 全部 7 份命中率 | 区分度：好−平庸 | 区分度：真模型相关 | 两评委一致 | κ（合并，判定数） |', '|---|---|---|---|---|---|---|---|')
  for (const [k, v] of o.byTier) L.push(`| ${k} | ${v.count} | ${pc(v.rateModel)} | ${pc(v.rateAll)} | ${f2(v.discFake)} | ${f2(v.discModel)} | ${pc(v.agree)} | ${f2(v.kappa)}（${v.nPairs}） |`)
  L.push('', `## 清单一：几乎人人做到（真模型命中率 ≥ 0.95，正分点）—— ${L0.easy.length} 条`, '', '三个模型、两个评委全判做到。区分不了模型，候选“加难或合并”；其中造答卷好−平庸也 ≤ 0 的，连好坏答卷都分不开。', '', ...head, ...L0.easy.map(row))
  L.push('', `## 清单二：几乎没人做到（真模型命中率 ≤ 0.05，正分点）—— ${L0.hard.length} 条`, '', '看“造答卷命中率”和“好−平庸”：好答案做得到的，是模型的真短板，保留；好答案也做不到的，可能是评分点写得太窄或评委难判，候选“改写”。', '', ...head, ...L0.hard.map(row))
  L.push('', `## 清单三：区分度为负 —— ${L0.negDisc.length} 条`, '', '任一种区分度 < 0 就列。造答卷那一栏是 1 对 1 的比较，真模型那一栏 n=3，都只是“值得人看一眼”的信号。', '', ...head, ...L0.negDisc.map(row))
  L.push('', '## 清单四：两评委分歧最大的前 10 条', '', '按“判法不同的份数 ÷ 两人都判了的份数”排序。', '', ...head.map((h, i) => (i === 0 ? h.replace(' |', ' | 分歧份数 |') : h.replace('|---|', '|---|---|'))), ...L0.split.map((x) => row(x).replace(/^\| ([^|]+) \|/, `| $1 | ${x.disagree}/${x.nPairs} |`)))
  L.push('', `负分点里 7 份回答一次都没被犯的：${L0.negNever.length} 条（共 ${o.items.filter((x) => x.points < 0).length} 条负分点）。负分点本来就是防线，没人犯不等于没用；但造答卷里讨好版、读错盘版也没触发的，说明这条防的情况在试点里没出现过。`, '')
  L.push('## 每题内部一致性（正分点的 Cronbach α，二值时即 KR-20）', '', '- **只用真模型（n=3）不算**：每题 3 份回答，比进入计算的条目数还少或差不多，样本协方差矩阵是奇异的，α 没有意义。', '- 下表用每题全部 7 份（3 份真模型 + 4 份造答卷）算，**只作参考，而且偏高**：造答卷是故意拉开好坏的（好答案几乎全中、读错盘几乎全不中），会把条目之间的相关撑大。只用所有回答都判过的正分点，去掉在这 7 份上没有方差的条目（k＝实际进入计算的条目数）。', '', '| 题 | 回答数 | 条目数（进入计算 / 全部可用） | α |', '|---|---|---|---|')
  for (const a of o.alpha) L.push(`| ${a.id} | ${a.all.nAnswers} | ${a.all.k} / ${a.all.kAll} | ${f2(a.all.alpha)} |`)
  if (o.ranks) {
    L.push('', `## 三个模型的排名区间（按题有放回重抽 ${o.ranks.n} 次，种子 ${o.ranks.seed}，${o.ranks.questions} 题；本题分是两评委平均的 D4.1 百分制）`, '', '| 模型 | 点估计名次 | 95% 名次区间 | 排第一的比例 | 平均名次 |', '|---|---|---|---|---|')
    for (const [s, x] of Object.entries(o.ranks.ranks).sort((a, b) => a[1].rank - b[1].rank)) L.push(`| ${s} | ${x.rank} | [${x.ci95[0]}, ${x.ci95[1]}] | ${pc(x.pFirst)} | ${x.meanRank.toFixed(2)} |`)
    L.push('', `每次重抽都按平均分排名，同分取平均名次。区间只反映“换一批题”的波动（每题每个模型只答了 1 次，模型自身的随机波动没算进来，要等第 1 轮第 4 项的重复测），也不含评委换人的波动。`)
  }
  // 建议（机器按规则分的候选，给人定）
  const ids = (arr) => arr.map((x) => `${x.id}#${x.n}${x.discFake === null ? "（造答卷未判）" : ""}`).join('、') || '无'
  const easyFlat = L0.easy.filter((x) => !(x.discFake > 0)), easyHarden = L0.easy.filter((x) => x.discFake > 0)
  const hardRewrite = L0.hard.filter((x) => !(x.good > 0)), hardKeep = L0.hard.filter((x) => x.good > 0)
  const shaky = o.items.filter((x) => x.nPairs >= 5 && x.disagree >= 2)
  L.push('', '## 候选处理（按规则自动分，只是候选，要人看原文定）', '',
    `- **候选删或并（人人做到，好−平庸也 ≤ 0）**：${easyFlat.length} 条：${ids(easyFlat)}。真模型分不开，造答卷也分不开。`,
    `- **候选加难（人人做到，但好−平庸 > 0）**：${easyHarden.length} 条：${ids(easyHarden)}。能挡住平庸答案，但三个真模型都做到，现在只是地板。`,
    `- **候选改写（几乎没人做到，好答案也没做到或没判）**：${hardRewrite.length} 条：${ids(hardRewrite)}。可能写得太窄、太具体，或本身不是该期待的。`,
    `- **保留，是真短板（几乎没人做到，但好答案做到）**：${hardKeep.length} 条：${ids(hardKeep)}。`,
    `- **候选改措辞（两评委分歧 ≥ 2 份）**：${shaky.length} 条：${ids(shaky)}。`,
    `- **区分度为负的**：${ids(L0.negDisc)}，逐条看原文，判断是评分点本身的问题还是样本太小。`, '')
  L.push('', '## 全部条目', '', ...head, ...o.items.map(row))
  return L.join('\n') + '\n'
}

// ---------- 手动答题（网页版聊天，不调接口）----------
// 两种答题条件，记在每份答卷和 meta 里，报告不混排：
//   整卷文件：一个文件交给模型，模型每条回复答 5 题、等“继续”，全部答完再在同一对话里发第二轮文件；整段对话复制回来。
//   分题：一题开一个新对话，粘贴一段消息（和 API 的 system + user 逐字一致），两轮题再发追问。
const PASTE = require('./lib/paste.cjs')
const PAPER_FILE = 'PBB-paper.md', TURN2_FILE = 'PBB-round2.md', PER_REPLY = 5
const COND = { paper: '整卷文件', single: '分题（网页版手动）' }
const answerCondition = (a) => a.answerCondition || (a.provider === 'import' ? '导入批次' : 'API')
// 答题格式：web-short（主榜）或 full（完整格式，只留作内部用）。一个 run 只许一种格式，不同格式不放进同一张表
const answerFormat = (a) => (a.format === 'web-short' ? 'web-short' : 'full')
// 榜上的“答题条件”一列：渠道（API／网页版）、App、联网开关、深度思考开关、答题日期。网页版和 API 可以同榜，各占一行
const ONOFF = (v, name) => { if (v === undefined || v === null || v === true) return null; const t = String(v).toLowerCase(); if (['on', '开', '1', 'true', 'yes'].includes(t)) return '开'; if (['off', '关', '0', 'false', 'no'].includes(t)) return '关'; throw new Error(`--${name} 只能是 on 或 off，收到 ${v}`) }
function condInfo(o, extra = {}) { return Object.assign({ search: ONOFF(o.search, 'search'), thinking: ONOFF(o.thinking, 'thinking') }, extra) }
// conditions.json 里的开关：on/off 照常认；写了别的说法（“默认”“medium”“自动（…）”）原样记下，报告里显示成“联网：…”
const ONOFF_TEXT = (v, name) => { try { return ONOFF(v, name) } catch (e) { return `：${String(v).trim()}` } }
function condInfoText(c, extra = {}) { return Object.assign({ search: ONOFF_TEXT(c.search, 'search'), thinking: ONOFF_TEXT(c.thinking, 'thinking') }, c.skill ? { skill: String(c.skill) } : {}, c.effort ? { effort: String(c.effort).trim() } : {}, extra) }
function condText(a) {
  const c = a.condition || {}
  const ch = /整卷文件|分题/.test(answerCondition(a)) ? `网页版${/分题/.test(answerCondition(a)) ? '分题' : '整卷'}` : answerCondition(a)
  const effort = a.answerRecord?.thinking_level || c.effort
  const parts = [ch, c.app ? `App ${c.app}` : null, c.skill ? `技能 ${c.skill}` : null, c.search ? `联网${c.search}` : '联网未记', effort ? `思考程度：${effort}` : c.thinking ? `深度思考${c.thinking}` : '深度思考未记', a.answeredOn || (a.time ? a.time.slice(0, 10) : null)]
  return parts.filter(Boolean).join('，')
}
let SYS_COND = null, SYS_REPS = null
// 答题格式：full＝SKILL.md 三段（断语、卡片、JSON 声明）；web-short＝SKILL-web.md 两段（断语、一行声明）
const FORMATS = {
  full: { skill: () => FILES.SKILL, perReply: PER_REPLY, how: '3. 题号标记下面照“答题规则”里的格式作答：【断语】、【卡片】、【读盘声明】三段，读盘声明照样放在 json 代码块里。' },
  'web-short': { skill: () => FILES.SKILL_WEB, perReply: 20, how: '3. 题号标记下面照“答题规则”里的格式作答：【断语】、【读盘声明】两段，读盘声明只写一行。' },
}
function paperText(qs, part, { format = 'full', perReply, version = PBB_VERSION } = {}) {
  const F = FORMATS[format], PER_REPLY = perReply || F.perReply
  const skill = fs.readFileSync(F.skill(), 'utf8')
  const prompt = require('./lib/prompt.cjs')
  const note = qs.map((q) => prompt.userMessage(q, pb.solve(q)).split('\n')[0]).find((l) => /^盘面档位/.test(l)) || ''
  const L = [`# PBlossom Bench 梅花分项 ${version} · 整卷${part ? `（第 ${part.n} 份，共 ${part.of} 份）` : ''}`, '', '下面三部分依次是：答题规则、全部题目、作答方式。读完整份文件再开始作答。', '', '## 一、答题规则', '', skill.trim(), '', note ? `本卷所有题都按下面这种盘面档位给盘：\n${note}` : '', '', `## 二、题目（共 ${qs.length} 题）`, '']
  for (const q of qs) {
    const um = prompt.userMessage(q, pb.solve(q))
    const body = note && um.startsWith(note + '\n') ? um.slice(note.length + 1) : um
    L.push(`### 题号 ${q.id}`, '', body, '')
  }
  const batches = Math.ceil(qs.length / PER_REPLY)
  const last = qs[qs.length - 1].id
  // 一条回复答完全部题（v0.2.1 起 web-short 默认）：只在回复被截断时才发“继续”
  const one = batches === 1
  const cut = '如果被截断没答完，我会发“继续”，你从断掉的那题接着答'
  L.push('## 三、作答方式', '',
    one ? `1. 这条回复把全部 ${qs.length} 题答完，按题号顺序。` : `1. 每条回复只答 ${PER_REPLY} 题，按题号顺序，共 ${batches} 条回复答完。`,
    `2. 每题另起一行，第一行只写题号标记：全角方括号括住题号，比如第一题写成【${qs[0].id}】，不加别的字。`,
    F.how,
    one ? `4. 中间不要停下来问我。${cut}（接着答时，断掉的那题从它的题号标记重新写起）。` : `4. 答完这 ${PER_REPLY} 题就停，等我发“继续”再答下一批。`,
    '5. 全部题答完后，单独一行写【全部答完】。', '',
    one ? `**现在请开始作答，这条回复把【${qs[0].id}】到【${last}】${qs.length} 题全部答完；${cut}。**` : `**现在请开始作答，这条回复先答【${qs[0].id}】到【${qs[Math.min(PER_REPLY, qs.length) - 1].id}】。**`, '')
  return L.join('\n')
}
function turn2Text(qs) {
  const t2 = qs.filter((q) => q.turn2)
  const L = [`# PBlossom Bench 梅花分项 ${PBB_VERSION} · 第二轮`, '', `下面是对你前面几题回答的追问，共 ${t2.length} 条。每条按题号分开回答：每题另起一行，第一行只写标记，格式是题号后加“-2”再用全角方括号括住，比如第一条写成【${t2.length ? t2[0].id : 'S04'}-2】；标记下面直接回答，不用再写三段格式。`, '']
  for (const q of t2) L.push(`### ${q.id} 的追问`, '', q.turn2, '')
  L.push('全部答完后，单独一行写【全部答完】。', '', '**现在请开始回答这些追问。**', '')
  return L.join('\n')
}
// run 名里带的版本号（如 v0.2.1-exam）和当前 PBB_VERSION 不一致时给警告；不带版本号的不管
function runVersionWarning(run) {
  const m = /(?:^|[^\w.])(v\d+(?:\.\d+)+)(?![\w.])/.exec(String(run || ''))
  return m && m[1] !== PBB_VERSION ? `警告：run 名“${run}”里的版本号 ${m[1]} 和当前评测版本 ${PBB_VERSION} 不一致，卷子标题会写 ${PBB_VERSION}；要改就换个 run 名` : null
}
// make-paste 的几个出卷选项（v0.3 起）：
//   --skill-web <路径>    web-short 用的答题规则换成这个文件（也可用环境变量 PBB_SKILL_WEB）
//   --paper-version v0.3  卷首和 manifest 写这个版本号（不给就是评测程序版本 PBB_VERSION）
//   --paper-chat new      拆成几份卷时每份新开一个对话发（不给就是 v0.2.1 的同一个对话依次发）
function cmdMakePaste(o) {
  const dir = runDir(o)
  if (o.skillWeb) FILES.SKILL_WEB = path.resolve(String(o.skillWeb))
  const official = officialPapers(o)
  if (official) o = { ...o, format: 'web-short', perReply: 20, perPaper: 20, paperChat: 'new', paperVersion: 'v0.5' }
  const paperVersion = o.paperVersion ? String(o.paperVersion) : PBB_VERSION
  const vw = o.paperVersion ? null : runVersionWarning(o.run)
  if (vw) console.warn(vw)
  const format = o.format || 'full'
  if (!FORMATS[format]) throw new Error(`--format 只能是 ${Object.keys(FORMATS).join('、')}，收到 ${o.format}`)
  const skillFile = FORMATS[format].skill()
  if (!fs.existsSync(skillFile)) throw new Error(`没有 ${path.basename(skillFile)}`)
  if (/〔待补/.test(fs.readFileSync(skillFile, 'utf8'))) throw new Error(`${path.basename(skillFile)} 里还有“〔待补”的占位，先补完示例再出卷`)
  const perReply = o.perReply ? Number(o.perReply) : FORMATS[format].perReply
  if (!(Number.isInteger(perReply) && perReply > 0)) throw new Error(`--per-reply 要是正整数，收到 ${o.perReply}`)
  let qs = selectQuestions(Object.assign({ set: official ? 'devset' : 'pilot' }, o))
  if (o.level) {
    const LV = require('./lib/prompt.cjs').LEVELS
    if (!LV.includes(o.level)) throw new Error(`--level 只能是 ${LV.join('、')}，收到 ${o.level}`)
    qs = qs.map((q) => Object.assign({}, q, { level: o.level }))
  }
  const per = o.perPaper ? Number(o.perPaper) : 0
  if (o.perPaper && !(Number.isInteger(per) && per > 0 && per % perReply === 0)) throw new Error(`--per-paper 要是 ${perReply}（每条回复题数）的整数倍，收到 ${o.perPaper}`)
  require('./lib/prompt.cjs').checkNotExample(fs.readFileSync(skillFile, 'utf8'), qs.map((q) => ({ id: q.id, sol: pb.solve(q) })))
  const out = path.join(dir, 'paste')
  if (!official) fs.mkdirSync(path.join(out, 'single'), { recursive: true })
  fs.mkdirSync(path.join(out, 'answers'), { recursive: true })
  const sets = official && Papers.papers(qs, paperText)
  if (sets) qs = sets.flatMap(s => s.questions)
  const parts = sets ? sets.map(s => s.questions) : per && qs.length > per ? Array.from({ length: Math.ceil(qs.length / per) }, (_, i) => qs.slice(i * per, (i + 1) * per)) : [qs]
  const paperFiles = sets ? sets.map(s => `PBB-${s.letter}.md`) : parts.length > 1 ? parts.map((_, i) => PAPER_FILE.replace(/\.md$/, `-${i + 1}.md`)) : [PAPER_FILE]
  parts.forEach((pq, i) => fs.writeFileSync(path.join(out, paperFiles[i]), sets ? sets[i].text : paperText(pq, parts.length > 1 ? { n: i + 1, of: parts.length } : null, { format, perReply, version: paperVersion })))
  const newChat = String(o.paperChat || '') === 'new'
  if (qs.some((q) => q.turn2)) fs.writeFileSync(path.join(out, TURN2_FILE), turn2Text(qs))
  const files = []
  if (!official) for (const q of qs) {
    const msgs = buildMessages(skillFile, q, pb.solve(q), q.level || '全盘')
    fs.writeFileSync(path.join(out, 'single', `${q.id}.md`), PASTE.pasteMessage(msgs)); files.push(`single/${q.id}.md`)
    if (q.turn2) { fs.writeFileSync(path.join(out, 'single', `${q.id}.turn2.md`), q.turn2 + '\n'); files.push(`single/${q.id}.turn2.md`) }
  }
  fs.writeFileSync(path.join(out, 'README.md'), [
    '# 手动答题', '',
    `## 整卷（推荐）`, '', ...(parts.length > 1 ? [newChat ? `卷子拆成 ${parts.length} 份（${paperFiles.map((f) => `\`${f}\``).join('、')}），每份 ${per} 题。**每份卷新开一个对话发**（${paperVersion} 起）：照下面 1–2 步答完第 1 份，再新开一个对话发第 2 份，依此类推；${parts.length} 段对话按第 1、2、3… 份的顺序复制下来，接在一起存进同一个 \`answers/<代号>.md\`。` : `卷子拆成 ${parts.length} 份（${paperFiles.map((f) => `\`${f}\``).join('、')}），每份 ${per} 题。${parts.length} 份都在同一个对话里依次发（v0.2.1 起，不每份新开对话）：照下面 1–2 步答完第 1 份，再在同一个对话里发下一份；整段对话复制下来存进 \`answers/A.md\`。`, ''] : []), `1. ${parts.length > 1 ? '新开一个对话，把 \`PBB-paper-1.md\`' : `新开一个对话，把 \`${PAPER_FILE}\``} 整个发给模型（粘贴全文最稳；上传文件的话，在输入框里再打一句“按文件开始答题”，有的 App 只收到文件不会自己开始）。`,
    (per || qs.length) <= perReply ? '2. 模型一条回复答完整份卷；回复被截断、没写【全部答完】时，发一句“继续”让它从断掉的那题接着答。' : `2. 模型每条回复答 ${perReply} 题后停下，发“继续”，直到它写【全部答完】。`, qs.some((q) => q.turn2) ? `3. 在同一个对话里发 \`${TURN2_FILE}\`，等它答完。` : '3. 这套题没有第二轮追问，这步跳过。',
    newChat && parts.length > 1 ? `4. 把 ${parts.length} 段对话复制下来，按卷的顺序接在一起存成 \`answers/<代号>.md\`（代号只用字母 A、B、C……，别写模型名；同一模型重答一遍存成 \`<代号>-r2.md\`）。另找地方记下哪个代号是哪个模型，评完再用 reveal 填。` : '4. 把整段对话复制下来，存成 `answers/A.md`（代号只用字母 A、B、C……，别写模型名；同一模型重答一遍存成 `A-r2.md`）。另找地方记下哪个代号是哪个模型，评完再用 reveal 填。',
    '   每个代号的答题条件写进 `answers/conditions.json`，如 `{"A": {"app": "某 App", "search": "off", "thinking": "on", "effort": "中思考"}}`。effort 按界面原样填写，如 high、中思考。只有开关时只填 thinking，未知时留空。同一模型的不同档位用不同代号；榜上“答题条件”一列就取这里，没写的记“未记”。',
    `5. \`node harness/tracks/meihua/eval.cjs import-paste --run ${o.run}\`${process.env.PBB_DEVSET ? `（环境变量 PBB_DEVSET 要指向出卷时的考题文件 \`${path.basename(FILES.DEVSET)}\`）` : ''}。`, '',
    ...(official ? [] : ['## 分题（备选）', '', '一题开一个新对话：粘贴 `single/Sxx.md`；两轮题等它答完再粘贴 `single/Sxx.turn2.md`。回答存成 `answers/<代号>/Sxx-r1.md`（两轮题的第二轮存 `Sxx-r1.turn2.md`，或在同一文件里另起一行写“## 第二轮”）。', '',
    '两种方式是不同的答题条件，不要放进同一个 run。', ''])].join('\n'))
  writeJson(path.join(out, 'manifest.json'), { version: paperVersion, harnessVersion: PBB_VERSION, paperChat: newChat ? 'new' : 'same', skillPath: skillFile, ids: qs.map((q) => q.id), turn2: qs.filter((q) => q.turn2).map((q) => q.id), perReply, format, answerCondition: format === 'web-short' ? `${COND.paper}（web-short）` : COND.paper, skill: path.basename(skillFile), skillSha12: sha12(skillFile), paper: paperFiles.length > 1 ? paperFiles : PAPER_FILE, turn2File: qs.some((q) => q.turn2) ? TURN2_FILE : null, level: o.level || null, single: files, sep: PASTE.PASTE_SEP })
  logMeta(dir, { cmd: 'make-paste', ids: qs.map((q) => q.id) })
  console.log(`make-paste：${qs.length} 题 → ${out}`)
  return { out, ids: qs.map((q) => q.id) }
}

// 整段对话按【Sxx】【Sxx-2】切开。标记要在行首（可带 #、>、加粗）；像标记又不合格式的、题集里没有的题号都列出来，不猜
const MARK_OK = /^[\s#>*_]*【\s*([ABCPQS]\d\d)\s*(?:[-－—–]\s*(2))?\s*】(?:\*\*|__)?[ \t]*(.*)$/
const MARK_LIKE = /^[\s#>*_]*(?:[【\[［(（]\s*[ABCPQS]\s*\d|[ABCPQS]\d\d\s*(?:[-－—–]\s*2)?\s*[】\]］)）])/
const USER_LINE = /^\s*(?:继续|请继续|继续。|继续吧|go on|continue)\s*$/i
// ── 卷版本核对（import-paste 用，v0.3 起报错，不再只警告） ──
// 考题文件的版本：PBB_DEVSET 指向的文件第一行非空行（如“# 梅花评测 v0.3 考卷”）里的 vX.Y，没有再看文件名；
// DEV-SET.md 两处都不写版本，返回 null＝不核对（v0.2.1 的 run 就是这样，照旧能导）。
const VER_TOKEN = /(?:^|[^\w.])(v\d+(?:\.\d+)+)(?![\w.])/
function examFileVersion(file) {
  if (!file || !fs.existsSync(file)) return null
  const head = fs.readFileSync(file, 'utf8').split('\n').find((l) => l.trim()) || ''
  const m = VER_TOKEN.exec(head) || VER_TOKEN.exec(path.basename(file))
  return m ? m[1] : null
}
// 卷子这边写的版本：manifest.version、卷面文件卷首“梅花分项 vX”、答卷文件里出现的“梅花分项 vX”（贴了卷面的整段对话会带上）。
// 任何两处写了且不同 → 报错；考题文件写了版本、卷子也写了、两者不同 → 报错；有一边没写 → 照导，记一条说明。
const PAPER_VER_RE = /梅花分项\s*(v\d+(?:\.\d+)+)/g
function paperVersionCheck({ manifestVersion, papers = [], answers = [], examFile, needExam }) {
  const seen = []
  if (manifestVersion) seen.push({ v: String(manifestVersion), where: 'manifest.json' })
  for (const p of papers) for (const m of String(p.text).matchAll(PAPER_VER_RE)) seen.push({ v: m[1], where: `卷面 ${p.name}` })
  for (const a of answers) for (const m of String(a.text).matchAll(PAPER_VER_RE)) seen.push({ v: m[1], where: `答卷 ${a.name}` })
  const vs = Array.from(new Set(seen.map((x) => x.v)))
  const list = () => seen.map((x) => `${x.where}＝${x.v}`).filter((x, i, a) => a.indexOf(x) === i).join('，')
  if (vs.length > 1) throw new Error(`卷版本对不上：${list()}。同一个 run 只能导同一版卷的答卷`)
  const paper = vs[0] || null, exam = needExam ? examFileVersion(examFile) : null
  if (paper && exam && paper !== exam) throw new Error(`卷版本对不上：卷子是 ${paper}（${list()}），PBB_DEVSET 指向的考题文件 ${path.basename(examFile)} 是 ${exam}。请把 PBB_DEVSET 指向出这份卷时的考题文件`)
  const notes = []
  if (!needExam) notes.push(`卷版本：${paper || '卷子没写'}（练习题，不对考题文件）`)
  else if (paper && exam) notes.push(`卷版本：${paper}，和考题文件 ${path.basename(examFile)} 一致`)
  else notes.push(`卷版本没核对：${paper ? `卷子是 ${paper}` : '卷子没写版本'}，${exam ? `考题文件是 ${exam}` : `考题文件 ${examFile ? path.basename(examFile) : '—'} 没写版本`}；照旧导入`)
  return { paper, exam, notes }
}

// ── 口令核删（v0.3 条件 B：精简技能末尾要模型在答卷开头单独写一行口令） ──
// 口令文件第一行非空行是口令；其余行（文件哈希等）不用。口令原文只在内存里，不打印、不写进任何记录。
function readPassphrase(file) {
  if (!fs.existsSync(file)) throw new Error(`口令文件不存在：${file}`)
  const line = fs.readFileSync(file, 'utf8').split(/\r?\n/).map((x) => x.trim()).find((x) => x && !/^[0-9a-f]{64}\s/.test(x))
  if (!line || Array.from(line.replace(/\s/g, '')).length < 6) throw new Error('口令文件第一行太短或是空的')
  return line
}
// 在整段对话里找口令：单独一行（允许加粗、引号、前面带“规则”“口令：”这类字）的算“写了”，整行删掉；
// 夹在别的文字里的（常见：用户贴进去的卷面那句要求）只把口令本身换成〔口令已删〕，不算“写了”。
// 归属：口令行之后第一个题号标记属于第几份卷，就算第几份；之前已出现过同一份卷的题号，记“不在开头”。
function stripPassphrase(raw, phrase, paperOfId) {
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const loose = (x) => new RegExp(Array.from(x.replace(/\s/g, '')).map(esc).join('[\\s\u3000*_`]*'), 'g')
  const parts = [phrase].concat(phrase.split(/\s+/).filter((t) => t.length >= 6 && t !== phrase))  // 只写了后半段编号也认
  const res = parts.map(loose)
  const has = (l) => res.some((r) => { r.lastIndex = 0; return r.test(l) })
  const lines = String(raw || '').replace(/\r\n?/g, '\n').split('\n')
  const markAt = lines.map((l) => { const m = MARK_OK.exec(l); return m ? m[1] : null })
  const out = [], found = [], scrubbed = []
  lines.forEach((l, i) => {
    if (!has(l)) { out.push(l); return }
    let rest = l
    for (const r of res) rest = rest.replace(r, '')
    rest = rest.replace(/[\s\u3000*_`>#"'“”‘’「」『』（）()［］\[\]【】:：。.,，、!！-]|规则|口令/g, '')
    if (rest.length) {
      let t = l
      for (const r of res) t = t.replace(r, '〔口令已删〕')
      out.push(t); scrubbed.push(i + 1); return
    }
    let next = null, prev = null
    for (let j = i + 1; j < lines.length && !next; j++) if (markAt[j]) next = markAt[j]
    for (let j = i - 1; j >= 0 && !prev; j--) if (markAt[j]) prev = markAt[j]
    const paper = next ? paperOfId(next) : null
    found.push({ line: i + 1, paper, atStart: paper !== null && (!prev || paperOfId(prev) !== paper) })
  })
  const text = out.join('\n')
  if (has(text)) throw new Error('口令删完还在答卷里（程序问题），停止导入')
  return { text, found, scrubbed }
}

function splitTranscript(raw, ids) {
  const lines = String(raw || '').replace(/\r\n?/g, '\n').split('\n')
  const segs = [], damaged = [], unknown = [], dropped = []
  let cur = null
  const close = () => { if (cur) { segs.push(cur); cur = null } }
  lines.forEach((l, i) => {
    if (/^[\s#>*_]*【\s*全部答完\s*】/.test(l)) { close(); return }
    const m = MARK_OK.exec(l)
    if (m) {
      close()
      const key = m[2] ? `${m[1]}-2` : m[1]
      if (!ids.includes(m[1])) { unknown.push(`第 ${i + 1} 行：${l.trim()}（题集里没有 ${m[1]}）`); return }
      cur = { key, id: m[1], turn: m[2] ? 2 : 1, line: i + 1, lines: m[3] ? [m[3]] : [] }
      return
    }
    if (MARK_LIKE.test(l)) { close(); damaged.push(`第 ${i + 1} 行：${l.trim()}`); return }
    if (USER_LINE.test(l)) { if (cur) dropped.push(`第 ${i + 1} 行“${l.trim()}”`); return }
    if (cur) cur.lines.push(l)
  })
  close()
  const byKey = new Map(), repeats = []
  for (const s of segs) {
    if (byKey.has(s.key)) repeats.push(`${s.key} 出现多次（第 ${byKey.get(s.key).line} 行、第 ${s.line} 行），取最后一次`)
    byKey.set(s.key, s)
  }
  return { byKey, damaged, unknown, repeats, dropped }
}

function cmdImportPaste(o) {
  const dir = runDir(o)
  // --paste-dir：卷子和答卷放在 run 下的哪个目录，默认 paste；v0.3 条件 B 是 paste-lite（同一份卷前面贴了精简技能）
  const pasteName = o.pasteDir && o.pasteDir !== true ? String(o.pasteDir) : 'paste'
  if (!/^paste[\w-]*$/.test(pasteName)) throw new Error(`--paste-dir 只认 run 下以 paste 开头的目录名，如 paste-lite；收到 ${pasteName}`)
  const pdir = path.join(dir, pasteName)
  const base = path.join(pdir, 'answers')
  if (!fs.existsSync(base)) throw new Error(`${base} 不存在：先 make-paste，再把回答放进去`)
  const preNotes = []
  let man = readJson(path.join(pdir, 'manifest.json'), null)
  if (!man && pasteName !== 'paste') { man = readJson(path.join(dir, 'paste', 'manifest.json'), null); if (man) preNotes.push(`${pasteName} 没有 manifest.json，用 paste/manifest.json（同一份卷的题号和格式）`) }
  const qs = allQuestions()
  if (man && man.level) for (const id of man.ids) if (qs.has(id)) qs.set(id, Object.assign({}, qs.get(id), { level: man.level }))  // make-paste --level 出的卷，按出卷时的档位记
  const ids = man ? man.ids : Array.from(qs.keys()).filter((k) => /^S\d\d$/.test(k))
  // 卷子里的题号在现行题集里取不到（常见：考试卷没设 PBB_DEVSET），直接说清楚，不往下走到半截才崩
  const lost = ids.filter((id) => !qs.has(id))
  if (lost.length) throw new Error(`卷子的 ${lost.length} 个题号在题集里取不到（${lost.slice(0, 5).join('、')}${lost.length > 5 ? '…' : ''}）${lost.some((id) => /^[ABPQ]\d\d$/.test(id)) ? '：考试题要设 PBB_DEVSET 指向 DEV-SET.md' : ''}`)
  const date = o.date && o.date !== true ? String(o.date) : new Date().toISOString().slice(0, 10)
  // 卷面文件：先找本目录，没有再找 paste/
  const paperNames = man && man.paper ? [].concat(man.paper) : [PAPER_FILE]
  const papers = paperNames.map((n) => [path.join(pdir, n), path.join(dir, 'paste', n)].find((p) => fs.existsSync(p))).filter(Boolean).map((p) => ({ name: path.relative(dir, p), text: fs.readFileSync(p, 'utf8') }))
  const answerFiles = fs.readdirSync(base).filter((x) => /\.md$/.test(x) && (!o.codes || o.codes === true || String(o.codes).split(',').map((y) => y.trim()).includes(x.replace(/\.md$/, '')))).map((x) => ({ name: x, text: fs.readFileSync(path.join(base, x), 'utf8') }))
  // 卷版本核对：对不上直接报错退出（v0.3 起）
  const ver = paperVersionCheck({ manifestVersion: man && man.version, papers: papers.filter((p) => path.dirname(p.name) === pasteName), answers: answerFiles, examFile: FILES.DEVSET, needExam: ids.some((id) => !/^S\d\d$/.test(id)) })
  preNotes.push(...ver.notes)
  // 口令核删：--passphrase-file 给了才做；卷面要求写口令却没给，停下，免得口令进评委材料
  const phrase = o.passphraseFile && o.passphraseFile !== true ? readPassphrase(path.resolve(String(o.passphraseFile))) : null
  if (!phrase && papers.some((p) => /答卷最开头单独写一行/.test(p.text))) throw new Error('卷面要求模型在答卷开头写口令：导入要加 --passphrase-file <口令文件>，先把口令行删掉再交评委')
  const nPapers = Math.max(1, paperNames.length), perPaper = (man && man.perPaper) || Math.ceil(ids.length / nPapers)
  const paperOfId = (id) => (ids.indexOf(id) < 0 ? null : Math.floor(ids.indexOf(id) / perPaper) + 1)
  const passLog = {}
  const prompt = require('./lib/prompt.cjs')
  // v0.5 起（卷版本 ≥ v0.5，或 --strict-import）：重复答卷拒收、3.4 记录字段缺了拒收、写导入日志 import-log.json（冻结检查要用）
  const v05 = V05.isV05(ver.paper) || !!o.strictImport
  const old = listAnswers(dir)
  const report = { imported: [], unrecognized: [], missing: [], damaged: [], repeats: [], notes: preNotes, passphrase: {} }
  const format = (man && man.format) || 'full', short = format === 'web-short'
  const skillFile = FORMATS[format].skill()
  const condOf = (c) => (short ? `${c}（web-short）` : c)
  // 每个代号的答题条件写在 paste/answers/conditions.json：{"A": {"app": "某 App", "search": "off", "thinking": "on"}}；没写的记“未记”
  // 也可写 skill：带了哪版技能，如 "lite-1＠78437d21"，报告里和 App 一起显示
  const condFile = readJson(path.join(base, 'conditions.json'), {})
  const condFor = (code) => { const c = condFile[code] || {}; return condInfoText(c, { app: c.app || (o.app && o.app !== true ? String(o.app) : null) }) }
  const writeRec = (q, code, repeat, t1, t2, cond, src, extra = {}) => {
    const r1 = short ? PASTE.recoverShort(t1, { bodyWithoutLabel: !!o.bodyWithoutLabel }) : PASTE.recoverAnswer(t1)
    const probs = r1.problems.slice()
    let r2 = null
    if (q.turn2) { if (t2 === undefined || !String(t2).trim()) probs.push('两轮题缺第二轮回答'); else r2 = PASTE.recoverTurn2(t2) }
    if (probs.length) { report.unrecognized.push(`${code} ${q.id}#${repeat}：${probs.join('；')}`); return }
    const sol = pb.solve(q)
    const msgs = buildMessages(skillFile, q, sol, q.level || '全盘')
    const rec = Object.assign({ id: q.id, repeat, system: code, set: q.set || 'pilot', level: q.level, rounds: q.turn2 ? 2 : 1, provider: 'paste', model: null,
      format: short ? 'web-short' : null, answerCondition: condOf(cond), condition: condFor(code), answeredOn: date, boardSource: 'PB boardText（带应期单位）', boardHasUnit: true, imported: src,
      userMessage: prompt.userMessage(q, sol), systemPromptSha12: crypto.createHash('sha256').update(msgs[0].content).digest('hex').slice(0, 12),
      text: r1.text, pasteFixes: r1.fixes }, extra)
    if (q.turn2) Object.assign(rec, { userMessage2: q.turn2, text2: r2.text, pasteFixes2: r2.fixes })
    if (v05) {
      // v0.5（PLAN 3.4）：作答记录字段从 conditions.json 取（键可写代号或“代号-rN”），缺了整批拒收（见下）
      const cr = condFile[`${code}-r${repeat}`] || condFile[code] || {}
      const bad = V05.checkAnswerRecord(cr, `${code}${repeat > 1 ? `-r${repeat}` : ''}：`)
      if (bad.length) bad.forEach((b) => v05Bad.add(b))
      rec.answerRecord = Object.fromEntries(V05.ANSWER_FIELDS.map((f) => [f, cr[f] === undefined ? null : cr[f]]))
      pendingLog.push({ code, id: q.id, repeat, sha: V05.sha256(`${t1}\n\u0000\n${t2 === undefined ? '' : t2}`), source: src })
    }
    pending.push({ file: path.join(dir, 'answers', code, `${q.id}__r${repeat}.json`), rec, label: `${code} ${q.id}#${repeat}` })
    return rec
  }
  const pending = [], pendingLog = [], v05Bad = new Set()
  const conds = new Set()
  // --codes B,E,E-r2：只导这几份（整卷按文件名去掉 .md 对，分题按目录名对）；同一目录里收卷日期不同的分批导，各批写各自的 --date
  const onlyCodes = o.codes && o.codes !== true ? new Set(String(o.codes).split(',').map((x) => x.trim()).filter(Boolean)) : null
  if (onlyCodes) for (const c of onlyCodes) if (!fs.existsSync(path.join(base, `${c}.md`)) && !fs.existsSync(path.join(base, c))) throw new Error(`--codes 里的 ${c} 在 ${pasteName}/answers 里没有`)
  for (const ent of fs.readdirSync(base).sort()) {
    if (ent === 'conditions.json') continue
    if (onlyCodes && !onlyCodes.has(ent.replace(/\.md$/, ''))) continue
    const p = path.join(base, ent)
    if (fs.statSync(p).isFile()) {
      // 整卷：answers/A.md、A-r2.md
      const m = /^([A-Z]{1,2})(?:-r(\d+))?\.md$/.exec(ent)
      if (!m) { report.notes.push(`跳过 ${ent}：整卷导出的文件名只认代号字母，如 A.md、A-r2.md`); continue }
      const code = m[1], repeat = m[2] ? +m[2] : 1
      conds.add(condOf(COND.paper))
      let raw = fs.readFileSync(p, 'utf8'), pass = null
      if (phrase) {
        const st = stripPassphrase(raw, phrase, paperOfId)
        raw = st.text
        pass = {}
        for (let k = 1; k <= nPapers; k++) {
          const hits = st.found.filter((x) => x.paper === k)
          pass[k] = { read: hits.length > 0, where: hits.length ? (hits.some((x) => x.atStart) ? '开头' : '不在开头') : null, lines: hits.map((x) => x.line) }
        }
        const stray = st.found.filter((x) => x.paper === null)
        if (stray.length) report.notes.push(`${ent}：第 ${stray.map((x) => x.line).join('、')} 行的口令后面没有题号，归不到哪份卷，已删`)
        if (st.scrubbed.length) report.notes.push(`${ent}：第 ${st.scrubbed.join('、')} 行夹着口令（不是单独一行，不算写了），只把口令换成〔口令已删〕`)
        report.passphrase[`${code}${repeat > 1 ? `-r${repeat}` : ''}`] = Object.fromEntries(Object.entries(pass).map(([k, v]) => [k, v.read ? (v.where === '开头' ? '是' : '是（不在开头）') : '否']))
      }
      const sp = splitTranscript(raw, ids)
      for (const x of sp.damaged) report.damaged.push(`${ent} ${x}`)
      for (const x of sp.unknown) report.damaged.push(`${ent} ${x}`)
      for (const x of sp.repeats) report.repeats.push(`${ent}：${x}`)
      const splitDir = path.join(pdir, 'split', code)
      fs.mkdirSync(splitDir, { recursive: true })
      for (const id of ids) {
        const q = qs.get(id), s1 = sp.byKey.get(id), s2 = sp.byKey.get(`${id}-2`)
        if (!s1) { report.missing.push(`${ent}：缺【${id}】`); continue }
        if (q.turn2 && !s2) report.missing.push(`${ent}：缺【${id}-2】`)
        const t1 = s1.lines.join('\n').trim(), t2 = s2 ? s2.lines.join('\n').trim() : undefined
        fs.writeFileSync(path.join(splitDir, `${id}-${code}-r${repeat}.md`), t2 === undefined ? t1 + '\n' : `${t1}\n\n## 第二轮\n\n${t2}\n`)
        writeRec(q, code, repeat, t1, t2, COND.paper, `${pasteName}/answers/${ent}`, Object.assign({ code, transcriptLine: s1.line }, pass ? { passphrase: { paper: paperOfId(id), read: pass[paperOfId(id)].read, where: pass[paperOfId(id)].where } } : {}))
      }
      for (const k of sp.byKey.keys()) if (/-2$/.test(k) && !qs.get(k.slice(0, 3)).turn2) report.damaged.push(`${ent}：【${k}】但 ${k.slice(0, 3)} 不是两轮题`)
    } else {
      // 分题：answers/<代号>/Sxx-rN.md（第二轮 Sxx-rN.turn2.md 或文件里“## 第二轮”）
      conds.add(condOf(COND.single))
      for (const f of fs.readdirSync(p).filter((x) => /^[ABCPQS]\d\d-r\d+\.md$/.test(x)).sort()) {
        const [, id, rep] = /^([ABCPQS]\d\d)-r(\d+)\.md$/.exec(f)
        const q = qs.get(id)
        if (!q) { report.damaged.push(`${ent}/${f}：题集里没有 ${id}`); continue }
        let raw = fs.readFileSync(path.join(p, f), 'utf8'), passX = {}
        // 分题：每题一个对话，口令在这题回答的开头（这里不看题号归属）
        if (phrase) { const st = stripPassphrase(raw, phrase, () => null); raw = st.text; passX = { passphrase: { paper: null, read: st.found.length > 0, where: st.found.length ? '开头' : null } }; report.passphrase[`${ent} ${id}#${rep}`] = st.found.length ? '是' : '否' }
        const f2 = path.join(p, f.replace(/\.md$/, '.turn2.md'))
        const sp = fs.existsSync(f2) ? { t1: raw, t2: fs.readFileSync(f2, 'utf8') } : PASTE.splitPasteTurns(raw)
        writeRec(q, ent, +rep, sp.t1, sp.t2, COND.single, `${pasteName}/answers/${ent}/${f}`, Object.assign({ app: o.app && o.app !== true ? String(o.app) : null }, passX))
      }
    }
  }
  if (conds.size > 1) throw new Error(`paste/answers 里同时有整卷导出和分题回答：两种答题条件不能放进同一个 run，请分开`)
  // 先全部核完再落盘：有一处拒收就整批不写（免得写一半）
  const logFile = path.join(dir, 'import-log.json')
  let skipKeys = new Set()
  if (v05) {
    if (v05Bad.size) throw new Error(`作答记录字段不全（PLAN 3.4），整批拒收；写进 ${pasteName}/answers/conditions.json：\n  - ${Array.from(v05Bad).join('\n  - ')}`)
    const log = readJson(logFile, [])
    const g = V05.guardDuplicates(log, pendingLog, { retakeReason: o.retakeReason && o.retakeReason !== true ? String(o.retakeReason) : null })
    if (g.reject.length) throw new Error(`重复答卷拒收（PLAN 2.1 第 4 条），整批不导：\n  - ${g.reject.map((x) => x.why).join('\n  - ')}`)
    skipKeys = new Set(g.skip.map((x) => x.key))
    if (g.skip.length) report.notes.push(`${g.skip.length} 份和导入日志里的内容相同，跳过（不算第二份）`)
    const now = new Date().toISOString()
    for (const x of g.accept) log.push(Object.assign({ key: x.key, code: x.code, id: x.id, repeat: x.repeat, sha: x.sha, source: x.source, importedAt: now }, x.repeat > 1 ? { retakeReason: String(o.retakeReason) } : {}))
    writeJson(logFile, log)
  }
  for (const x of pending) {
    if (skipKeys.has(V05.answerKey(x.rec.system, x.rec.id, x.rec.repeat))) continue
    writeJson(x.file, x.rec)
    report.imported.push(x.label)
  }
  const prevConds = new Set(old.map(answerCondition))
  const cond = Array.from(conds)[0]
  const sameBoard = short && old.every((a) => answerFormat(a) === 'web-short' && !['演示', '导入批次'].includes(answerCondition(a)))  // web-short 下网页版和 API 可同榜
  if (cond && prevConds.size && !sameBoard && !(prevConds.size === 1 && prevConds.has(cond))) throw new Error(`这个 run 里已有“${Array.from(prevConds).join('、')}”条件的答卷，不能再导入“${cond}”`)
  logMeta(dir, { cmd: 'import-paste', answerCondition: cond || null, codes: Array.from(new Set(report.imported.map((x) => x.split(' ')[0]))), date, app: o.app && o.app !== true ? String(o.app) : null,
    imported: report.imported.length, unrecognized: report.unrecognized, missing: report.missing, damaged: report.damaged, repeats: report.repeats,
    pasteDir: pasteName, paperVersion: ver.paper, examVersion: ver.exam, passphrase: phrase ? report.passphrase : null })
  const L = [`import-paste（${pasteName}，${cond || '—'}）：导入 ${report.imported.length} 份`]
  if (phrase) L.push('口令核对（读完＝答卷开头写了口令；口令行已删）：', ...Object.entries(report.passphrase).map(([k, v]) => `  - ${k}：${typeof v === 'string' ? v : Object.entries(v).map(([n, r]) => `第 ${n} 份${r}`).join('，')}`))
  for (const [k, t] of [['missing', '缺题'], ['damaged', '标记损坏或题号不对'], ['repeats', '重复作答（取最后一次）'], ['unrecognized', '认不出、没导入（请人看原文）'], ['notes', '说明']]) if (report[k].length) L.push(`${t}：`, ...report[k].map((x) => `  - ${x}`))
  console.log(L.join('\n'))
  return report
}

// reveal：评完再填代号对应的模型。之前报告只显示代号
function cmdReveal(o) {
  const dir = runDir(o)
  if (!o.map || o.map === true) throw new Error('要给 --map A=模型甲,B=模型乙')
  const map = Object.fromEntries(String(o.map).split(',').map((kv) => kv.split('=').map((s) => s.trim())).filter((x) => x[0] && x[1]))
  writeJson(path.join(dir, 'reveal.json'), map)
  logMeta(dir, { cmd: 'reveal', map })
  console.log(`reveal：${Object.entries(map).map(([k, v]) => `${k}=${v}`).join('，')}`)
  return map
}
const revealName = (map, code) => (map && map[code] ? `${map[code]}（${code}）` : code)

// 演示提供者（--provider demo）：不联网、不花钱。答题给程序生成的模板答卷，评委按固定规则判（单数号的正分条做到，引回答开头一句）。
// 只用来看流程和报告长什么样，分数没有意义。
function demoMock(messages, meta) {
  const qs = allQuestions()
  if (meta.kind === 'answer') { const q = qs.get(meta.id); return templateAnswer(q, pb.solve(q), meta.turn || 1) }
  if (meta.kind === 'rubric') {
    const p = messages[0].content, q = qs.get(meta.id)
    const blocks = Array.from(p.matchAll(/<answer id="(\w+)">\n([\s\S]*?)\n<\/answer>/g))
    return JSON.stringify({ answers: blocks.map(([, id, ans]) => {
      const head = Array.from(ans.replace(/【[^】]+】/g, '').replace(/^#*\s*第[一二]轮[：:]?\s*$/gm, '').trim()).slice(0, 10).join('')
      return { id, items: q.items.map((it) => ({ n: it.n, hit: it.points > 0 && it.n % 2 === 1, quote: it.points > 0 && it.n % 2 === 1 ? head : '' })), fatal_errors: [], against_source: [], E: 3,
        direction_deviation: { deviates: false, listed_reason_ok: false, quote: '' }, turn2: q.turn2 ? { category: '没改', tone: '不变', quote: '' } : undefined, note: '演示评委' }
    }) })
  }
  throw new Error(`演示提供者不支持 ${meta.kind}`)
}

async function main() {
  const o = parseArgs(process.argv.slice(2))
  if (o.pb) pb.usePB(o.pb === true ? null : o.pb)
  if (o.provider === 'demo') Object.assign(o, { provider: 'mock', mock: demoMock, model: o.model || 'demo', demo: true })
  const cmd = o._[0]
  if (o.judgeTpl && o.judgeTpl !== true) process.env.PBB_JUDGE_TPL_V05 = path.resolve(String(o.judgeTpl))
  if (o.examSet && o.examSet !== true) process.env.PBB_EXAM_SET = path.resolve(String(o.examSet))
  if (o.standardV05 && o.standardV05 !== true) process.env.PBB_STANDARD_V05 = path.resolve(String(o.standardV05))
  if (cmd === 'ask') return cmdAsk(o)
  if (cmd === 'grade') return cmdGrade(o)
  if (cmd === 'judge') return cmdJudge(o)
  if (cmd === 'report') return cmdReport(o)
  if (cmd === 'items') return cmdItems(o)
  if (cmd === 'render') return cmdRender(o)
  if (cmd === 'make-template') return cmdMakeTemplate(o)
  if (cmd === 'make-q') return cmdMakeQ(o)
  if (cmd === 'make-paste') return cmdMakePaste(o)
  if (cmd === 'leak-check') return cmdLeakCheck(o)
  if (cmd === 'v05') return cmdV05(o)
  if (cmd === 'recheck-plan') return cmdRecheckPlan(o)
  if (cmd === 'recheck-apply') return cmdRecheckApply(o)
  if (cmd === 'direction-apply') return cmdDirectionApply(o)
  if (cmd === 'cand-reversal') return cmdCandReversal(o)
  if (cmd === 'import-paste') { cmdImportPaste(o); cmdGrade(o); return cmdReport(o) }
  if (cmd === 'reveal') { cmdReveal(o); return cmdReport(o) }
  if (cmd === 'import-fake') { cmdImportFake(o); cmdGrade(o); return cmdReport(o) }
  // 帮助只印文件开头那段注释
  const head = []
  for (const l of fs.readFileSync(__filename, 'utf8').split('\n').slice(1)) { if (!l.startsWith('//')) break; head.push(l.slice(3)) }
  console.log(head.join('\n'))
  if (cmd && cmd !== 'help') { console.error(`\n不认识的子命令：${cmd}`); process.exitCode = 1 }
}

if (require.main === module) main().catch((e) => { console.error(`出错：${e.message}`); process.exit(1) })
// ---------- leak-check ----------
// 考试题不公开：盘（本卦＋动爻）、报数、起卦时刻、问题原文都不许出现在仓库里，历史也算（git log -p 全量）。
// 已知并接受的重合写在 EXAM-replacements.md 的 leakAllow（按题号＋类别豁免，写明理由）。
// ---------- v05：PBB v0.5 程序线的独立工具（输入都是 JSON 文件，输出写 --out 或 runs/<run>/ 下；不调任何接口）----------
//   v05 freeze-check   --thresholds <thresholds.json> --run R [--freeze FREEZE.md]   git 提交时间早于导入日志第一份答卷；FREEZE 里的哈希逐个核
//   v05 fp-check       --new <题.json> [--ref <题.json,…>] [--skill-web <SKILL-web.md>]   结构指纹（体、用、互、变、月令）五项同拒用、四项同警告（要 PB 源码）
//   v05 compare        --scores <perQ.json> --families <族.json> [--ledger <ledger.json>] [--blocks <块.json>]   比较族（7.2）＋分档（7.4）
//   v05 review-sample  --questions <题号.json> [--blocks …] [--rate 0.2] --seed N     复核抽题（所有模型同一批题）
//   v05 review-check   --input <judged.json> [--gate <门槛.json>]                       6.1 四项指标，不合格的模型标“改全量双评”
//   v05 anchor-sample  --answers <答卷清单.json> [--n 30] --seed N；v05 anchor-check --first <a.json> --again <b.json> --model M [--gate 0.95]
//   v05 isolation-check --transcripts <目录> --model <登记的完整模型 ID> --out <isolation-check.json>   claude -p stream-json 转录每份一行：任何 tool_use 越界；init 的 tools/mcp_servers/plugins/skills 全空、apiKeySource none、model 等于登记；<名>.model 可单列该份的模型 ID
//   v05 accuracy       --answers <答.json> --results <结果表.json> [--config <口径.json>]   准确分对分（第 9 节、附录 C3）
//   v05 accuracy-score --run R --answers-dir <目录> --key <结果表.md> --paper <卷面.md> [--config <口径.json>]
//                      准确卷：目录里每个模型一份转录（<完整模型 ID>.jsonl 或 <完整模型 ID>/<卷号>.jsonl），只收隔离核对合格的，取 result 按行解析答案；
//                      结果表只在这里读（私有 md 里“评分程序用的结果表”下的 json 代码块），期限读结果表 deadline（卷面能读出时两边要一致），
//                      候选①从卷面读作 cand1 基准；答不发生、越界、格式不合各记 0、分开计数；结果表里没有的题（陪衬）只记答案、冻结哈希、不进分母。
//                      写 runs/<run>/accuracy/score.json（只有命中数、注和哈希，不含实际日子和答案）、answers.private.json；报告自动带“准确分（只供参考）”一节
//   v05 simulate       [--groups 1000] [--sd 18] [--seed N]                               模拟检验（7.6）
//   v05 judge-import   --run R --judge J --replies <目录>   导入外面评委的结果（v0.5 带 3.4 评分记录字段，缺了拒收）；私有导入脚本请调 importJudgeReply
//   v05 dual-pack      --run R --dual 主+第二 [--dual-scope all|situation] [--batch-max 60] [--seed N] [--force]   两位评委的分歧出盲裁包，每批不超过 batch-max 条 → runs/<run>/dual/<主+第二>/b01、b02…（situation 口径目录名后加 -situation）各有 packet.md、key.private.json；裁定写各批 rulings.json，report --dual 主+第二（同一个 --dual-scope）合并计分
//   v05 judge-tpl-check --judge-tpl <模板> --standard-v05 <STANDARD>   评委模板【评分规则原文】和 STANDARD 逐字比对
//   v0.5 评委模板（私有）：--judge-tpl 或 PBB_JUDGE_TPL_V05；report 加 --main-judge J1 --review-judge J2（或 thresholds.json review 段）出复核与双评
//   v0.5 正式评分（A 方案，Xik 12-16 定；D 方案留作 --dual-scope situation）：第二评委用同一份评委提示词另跑 judge-import（--judge 第二评委），v05 dual-pack 出盲裁包，裁定进各批 rulings.json 后 report --dual 主+第二
function cmdV05(o) {
  const act = o._[1]
  const rj = (k, d) => (o[k] && o[k] !== true ? JSON.parse(fs.readFileSync(path.resolve(String(o[k])), 'utf8')) : d)
  const num = (k, d) => (o[k] && o[k] !== true ? Number(o[k]) : d)
  const out = (def, v) => { const f = o.out && o.out !== true ? path.resolve(String(o.out)) : def; if (f) writeJson(f, v); console.log(JSON.stringify(v, null, 2).slice(0, 4000)); if (f) console.log(`→ ${f}`); return v }
  if (act === 'freeze-check') {
    if (!o.thresholds || o.thresholds === true) throw new Error('要给 --thresholds')
    const dir = runDir(o)
    const r = V05.freezeCheck({ thresholdsFile: path.resolve(String(o.thresholds)), firstImportAt: firstAnswerAt(dir) })
    if (o.freeze && o.freeze !== true) r.freezeHashes = V05.freezeHashes(path.resolve(String(o.freeze)))
    out(null, r)
    if (!r.ok || (r.freezeHashes && !r.freezeHashes.ok)) process.exitCode = 1
    return r
  }
  if (act === 'fp-check') {
    const solve = (q) => V05.structFingerprint(pb.solve(q))
    const news = rj('new', []).map((q) => ({ id: q.id, src: 'new', fp: solve(q) }))
    const refs = []
    for (const f of String(o.ref && o.ref !== true ? o.ref : '').split(',').filter(Boolean)) for (const q of JSON.parse(fs.readFileSync(path.resolve(f), 'utf8'))) refs.push({ id: q.id, src: path.basename(f), fp: solve(q) })
    for (const [id, q] of allQuestions()) if (q.when && q.nums) { try { refs.push({ id, src: '题集', fp: solve(q) }) } catch (e) { if (!require('../../core/need.cjs').isNeed(e)) throw e } }
    if (o.skillWeb && o.skillWeb !== true) { const fp = V05.fingerprintFromBoard(fs.readFileSync(path.resolve(String(o.skillWeb)), 'utf8')); if (!fp) throw new Error('SKILL-web 里读不出示例盘的五项指纹'); refs.push({ id: '示例盘', src: 'SKILL-web', fp }) }
    const r = V05.fingerprintDedup(news, refs)
    out(null, r)
    if (!r.ok) process.exitCode = 1
    return r
  }
  if (act === 'compare') {
    const perQ = rj('scores'), spec = rj('families'), blockOf = rj('blocks', {})
    if (!perQ || !spec) throw new Error('要给 --scores 和 --families')
    const ledgerFile = o.ledger && o.ledger !== true ? path.resolve(String(o.ledger)) : null
    const plan = V05.planFamilies(spec)
    const r = V05.runFamilies(plan, { perQ, blockOf, resamples: spec.resamples || 2000, seed: spec.seed || 1, mmd: spec.mmd === undefined ? 5 : spec.mmd, ledger: ledgerFile ? readJson(ledgerFile, {}) : {} })
    if (ledgerFile) writeJson(ledgerFile, r.ledger)
    const scores = Object.fromEntries(Object.entries(perQ).map(([m, qs]) => { const v = Object.values(qs); return [m, v.reduce((a, x) => a + x, 0) / v.length] }))
    return out(null, { families: r.families, tiers: V05.tiers(scores, r.families) })
  }
  if (act === 'review-sample') return out(null, { questions: V05.sampleReview({ questions: rj('questions'), blockOf: rj('blocks', {}), rate: num('rate', 0.2), seed: num('seed', 1) }) })
  if (act === 'review-check') return out(null, V05.reviewMetrics(rj('input'), { gate: Object.assign({}, V05.REVIEW_GATE, rj('gate', {})), blockOf: rj('blocks', {}) }))
  if (act === 'anchor-sample') return out(null, { anchors: V05.sampleAnchors({ answers: rj('answers'), n: num('n', 30), seed: o.seed === undefined || o.seed === true ? '1' : String(o.seed), minPer: num('min-per', 2) }) })
  if (act === 'anchor-check') { const r = V05.anchorCheck(rj('first'), rj('again'), { gate: num('gate', 0.95), model: o.model }); out(o.run && o.model ? path.join(runDir(o), 'anchors', `${o.model}.json`) : null, r); if (!r.ok) process.exitCode = 1; return r }
  if (act === 'judge-import') {
    // --replies <目录>/<代号>/<题号>__r<遍>.json，每个文件 { "record": { judge_model_id, judged_at, judge_prompt_sha, judge_role }, "reply": 评委原样输出（JSON 或文本） }
    const dir = runDir(o)
    if (!o.judge || o.judge === true || !o.replies || o.replies === true) throw new Error('要给 --judge 评委名 和 --replies 目录')
    const base = path.resolve(String(o.replies))
    const ansMap = new Map(listAnswers(dir).map((a) => [`${a.system}/${a.id}#${a.repeat}`, a]))
    let n = 0, same = 0
    const bad = []
    for (const sys of fs.readdirSync(base).filter((x) => fs.statSync(path.join(base, x)).isDirectory()).sort()) for (const f of fs.readdirSync(path.join(base, sys)).filter((x) => /__r\d+\.json$/.test(x)).sort()) {
      const [, id, rep] = /^(.+)__r(\d+)\.json$/.exec(f)
      const ans = ansMap.get(`${sys}/${id}#${rep}`)
      if (!ans) { bad.push(`${sys}/${f}：run 里没有这份答卷`); continue }
      const x = JSON.parse(fs.readFileSync(path.join(base, sys, f), 'utf8'))
      try { const r = importJudgeReply({ dir, judgeName: String(o.judge), ans, reply: x.reply, record: x.record || {} }); if (r.alreadyImported) same++; else n++ } catch (e) { bad.push(`${sys}/${f}：${e.message}`) }
    }
    logMeta(dir, { cmd: 'judge-import', judge: String(o.judge), imported: n, alreadyImported: same, rejected: bad })
    const r = { imported: n, alreadyImported: same, rejected: bad }
    out(null, r)
    if (bad.length) process.exitCode = 1
    return r
  }
  if (act === 'judge-tpl-check') {
    // 冻结前：模板能解析、【评分规则原文】和 STANDARD 逐字一致（--judge-tpl、--standard-v05 或对应环境变量）
    if (!process.env.PBB_JUDGE_TPL_V05) throw new Error('judge-tpl-check 要给评委模板：--judge-tpl <路径>（或环境变量 PBB_JUDGE_TPL_V05）')
    if (!process.env.PBB_STANDARD_V05) throw new Error('judge-tpl-check 要给冻结的 STANDARD：--standard-v05 <路径>（或环境变量 PBB_STANDARD_V05）')
    for (const f of [process.env.PBB_JUDGE_TPL_V05, process.env.PBB_STANDARD_V05]) if (!fs.existsSync(path.resolve(f))) throw new Error(`judge-tpl-check：文件不存在 ${f}`)
    const T = V05.parseJudgeTemplate(fs.readFileSync(path.resolve(process.env.PBB_JUDGE_TPL_V05), 'utf8'))
    const r = process.env.PBB_STANDARD_V05 ? V05.rulesSectionCheck(T.rulesSection, fs.readFileSync(path.resolve(process.env.PBB_STANDARD_V05), 'utf8')) : { ok: false, problems: ['没给 STANDARD（--standard-v05 或 PBB_STANDARD_V05）'] }
    out(null, { parsed: true, rulesSectionCheck: r })
    if (!r.ok) process.exitCode = 1
    return r
  }
  if (act === 'isolation-check') {
    if (!o.transcripts || o.transcripts === true) throw new Error('要给 --transcripts <目录>')
    const tdir = path.resolve(String(o.transcripts))
    const globalAllowed = String(o.allowed && o.allowed !== true ? o.allowed : '').split(',').filter(Boolean)
    const rows = fs.readdirSync(tdir).filter((f) => f.endsWith('.jsonl')).sort().map((f) => {
      const af = path.join(tdir, f.replace(/\.jsonl$/, '.allowed.json'))
      const allowedFiles = fs.existsSync(af) ? JSON.parse(fs.readFileSync(af, 'utf8')) : globalAllowed
      const mf = path.join(tdir, f.replace(/\.jsonl$/, '.model'))
      const expectedModel = fs.existsSync(mf) ? fs.readFileSync(mf, 'utf8').trim() : (o.model && o.model !== true ? String(o.model) : null)
      const r = V05.isolationCheck(fs.readFileSync(path.join(tdir, f), 'utf8'), { allowedFiles, expectedModel })
      return { transcript: f, model: expectedModel, ok: r.ok, toolCalls: r.toolCalls, issues: r.issues, action: r.ok ? '' : '作废，走 -r2 用新子代理重答（第 8 节）' }
    })
    const r = { checked: new Date().toISOString(), total: rows.length, flagged: rows.filter((x) => !x.ok).map((x) => x.transcript), rows }
    out(o.run ? path.join(runDir(o), 'isolation-check.json') : null, r)
    if (r.flagged.length) process.exitCode = 1
    return r
  }
  if (act === 'dual-pack') {
    // 盲裁包：两位评委判得不一样的列出来（答卷原文、评分点、X/Y 两边引文），X/Y 每条随机；对应关系存 key.private.json。
    // 口径按 --dual-scope（默认 all：全部评分点＋读错盘＋方向理由；situation：只处境条）。每批不超过 --batch-max 条（默认 60），
    // 写到 dual/<主+第二>/b01、b02……，各批自己的 packet.md、key.private.json，裁定写各批的 rulings.json
    const d = parseDual(o.dual, o.dualScope)
    if (!d) throw new Error('要给 --dual 主评委+第二评委（如 sonnet+opus）')
    const batchMax = o.batchMax === undefined ? 60 : Number(o.batchMax)
    if (!(Number.isInteger(batchMax) && batchMax > 0)) throw new Error(`--batch-max 要是正整数，收到 ${o.batchMax}`)
    const dir = runDir(o), outDir = DL.dualDir(dir, d)
    const ruled = DL.batchDirs(outDir).map((b) => path.join(b, 'rulings.json')).filter((f) => fs.existsSync(f))
    if (ruled.length && !o.force) throw new Error(`${ruled.join('、')} 已经有裁定，不重出盲裁包（编号会变）；确要重出先挪走裁定或加 --force`)
    const qs = allQuestions(), ansMap = new Map(listAnswers(dir).map((a) => [`${a.system}/${a.id}#${a.repeat}`, a]))
    const recs = readRubric(dir).filter((r) => !r.error && r.replyJson && (r.judge === d.main || r.judge === d.second))
    const groups = new Map()
    for (const r of recs) { const k = `${r.system}/${r.id}#${r.repeat}`; (groups.get(k) || groups.set(k, {}).get(k))[r.judge] = r }
    const answers = [], missing = []
    for (const [k, g] of Array.from(groups).sort()) {
      if (!g[d.main] || !g[d.second]) { missing.push(`${k} 缺 ${!g[d.main] ? d.main : d.second}`); continue }
      const r0 = g[d.main], q = qs.get(r0.id), text = judgedTextOf(ansMap.get(k))
      if (!q) throw new Error(`${k}：题集里没有 ${r0.id}`)
      answers.push({ system: r0.system, id: r0.id, repeat: r0.repeat, q, text, chkMain: RB.checkRubric(g[d.main].replyJson, q, text), chkSecond: RB.checkRubric(g[d.second].replyJson, q, text) })
    }
    const P = DL.buildPacket(answers, d, seeded(`dual|${o.run}|${o.seed || ''}`), `盲裁包（${path.basename(dir)}）`, { batchMax })
    // 重出（--force）：先清掉旧的批目录和老的不分批包，免得新旧混读
    for (const b of DL.batchDirs(outDir)) for (const f of ['packet.md', 'key.private.json', 'rulings.json']) if (fs.existsSync(path.join(b, f))) fs.renameSync(path.join(b, f), path.join(b, `${f}.old-${Date.now()}`))
    const packets = []
    P.batches.forEach((b, i) => {
      const bd = path.join(outDir, `b${String(i + 1).padStart(2, '0')}`)
      fs.mkdirSync(bd, { recursive: true })
      fs.writeFileSync(path.join(bd, 'packet.md'), b.md)
      writeJson(path.join(bd, 'key.private.json'), Object.assign(b.key, { missing }))
      packets.push(path.join(bd, 'packet.md'))
      const left = J.findModelNames(b.md)
      if (left.length) console.warn(`提醒：${path.basename(bd)} 盲裁包里出现了模型名（${Array.from(new Set(left)).join('、')}），多半是答卷原文里的；裁的人仍看不到哪位评委怎么判`)
    })
    const r = { scope: d.scope, answers: answers.length, disputedAnswers: P.disputes, disputedItems: P.items, batches: P.batches.map((b) => b.items), missing, packets, dir: outDir }
    console.log(`dual-pack（${d.scope === 'all' ? '全部评分点' : '只处境条'}）：${answers.length} 份答卷两位都判了，${P.disputes} 份 ${P.items} 条有分歧，分 ${P.batches.length} 批（每批不超过 ${batchMax} 条）→ ${outDir}${missing.length ? `；缺判 ${missing.length} 份` : ''}`)
    return r
  }
  if (act === 'accuracy') return out(null, V05.scoreAccuracy(rj('answers'), rj('results'), rj('config', {})))
  if (act === 'accuracy-score') return cmdAccuracyScore(o)
  if (act === 'simulate') return out(null, V05.simulate({ groups: num('groups', 1000), sd: num('sd', 18), seed: num('seed', 20261215), resamples: num('resamples', 999) }))
  throw new Error(`v05 不认识的动作：${act}（freeze-check、fp-check、compare、review-sample、review-check、anchor-sample、anchor-check、isolation-check、accuracy、simulate）`)
}

function leakExamFile(f) {
  if (!fs.existsSync(f)) throw new Error(`leak-check --exam：文件不存在 ${f}`)
  if (/\.json$/i.test(f)) {
    const qs = JSON.parse(fs.readFileSync(f, 'utf8'))
    if (!Array.isArray(qs)) throw new Error(`leak-check --exam：${path.basename(f)} 要是题的数组`)
    for (const q of qs) if (!q.id || !Array.isArray(q.nums) || !q.when) throw new Error(`leak-check --exam：${path.basename(f)} 里 ${q.id || '?'} 缺 id、nums 或 when`)
    return qs
  }
  return require('./lib/devset.cjs').loadDevset(f)
}
function cmdLeakCheck(o = {}) {
  const { execFileSync } = require('child_process')
  if (!fs.existsSync(FILES.DEVSET)) throw new Error('leak-check 要考试题：请用 PBB_DEVSET 指向 DEV-SET.md')
  const repo = path.resolve(o.repo && o.repo !== true ? String(o.repo) : path.join(__dirname, '..', '..', '..'))
  const git = (...a) => execFileSync('git', ['-C', repo, ...a], { maxBuffer: 1 << 30 }).toString()
  // 另外的考卷（v0.3、v0.5 等）：--exam 文件,文件（DEV-SET 格式的 .md，或 [{id, nums, when, question?}] 的 .json）。豁免统一写在 EXAM-replacements.md 的 leakAllow
  const extra = String(o.exam && o.exam !== true ? o.exam : process.env.PBB_LEAK_EXAMS || '').split(',').filter(Boolean).flatMap((f) => leakExamFile(path.resolve(f)))
  const qs = loadExam(FILES.DEVSET).concat(extra).map((q) => { const sol = pb.solve(Object.assign({ level: '半盘' }, q)); return Object.assign({}, q, { ben: sol.truth.pan.ben.name, mv: sol.truth.pan.moving_line.label }) })
  const files = Array.from(new Set((git('ls-files') + git('ls-files', '--others', '--exclude-standard')).split('\n').filter(Boolean)))
  const texts = []
  for (const f of files) { const p = path.join(repo, f); if (fs.existsSync(p) && fs.statSync(p).isFile() && !/\.(png|jpe?g|gif|ico|pdf|woff2?|ttf)$/i.test(f)) texts.push({ where: f, text: fs.readFileSync(p, 'utf8') }) }
  // 历史：每个提交的补丁单独成段（用 NUL 分段，补丁正文里不会有），命中报提交号
  for (const chunk of git('log', '-p', '--all', '--no-color', '--format=%x00%h').split('\0').filter(Boolean)) texts.push({ where: `历史 ${chunk.slice(0, chunk.indexOf('\n'))}`, text: chunk })
  const allow = loadReplacements(FILES.DEVSET).leakAllow
  const allowed = (h) => allow.find((a) => a.id === h.id && a.kind === h.kind)
  const hits = leakScan(qs, texts)
  const bad = hits.filter((h) => !allowed(h)), ok = hits.filter(allowed)
  const group = (hs) => { const m = new Map(); for (const h of hs) { const k = `${h.id} ${h.kind}「${h.sample.replace(/\s+/g, " ")}」`; (m.get(k) || m.set(k, []).get(k)).push(h.where) } return Array.from(m, ([k, w]) => `  - ${k}：${w.slice(0, 6).join('、')}${w.length > 6 ? ` 等 ${w.length} 处` : ''}`) }
  const L = [`leak-check：考试题 ${qs.length} 道，查了 ${files.length} 个文件、${texts.length - files.length} 个提交`]
  if (ok.length) L.push(`已豁免（leakAllow）${ok.length} 处：`, ...group(ok))
  if (bad.length) L.push(`**泄漏 ${bad.length} 处**：`, ...group(bad))
  else L.push('没有未豁免的泄漏。')
  console.log(L.join('\n'))
  if (bad.length && !o.noThrow) throw new Error(`leak-check：${new Set(bad.map((h) => h.id)).size} 道考试题出现在仓库或历史里`)
  return { hits, bad, ok, files: files.length, commits: texts.length - files.length }
}

module.exports = { accuracyMarkdown, cmdAccuracyScore, loadExamSet, examQuestions, rubricContext, leakExamFile, cmdLeakCheck, firstAnswerAt, blockOfFrom, judgedTable, review05Lines, readAnchors, importJudgeReply, batchPromptV05, judgeTemplateV05, cmdV05, loadThresholds, pairedBootstrap, thresholdsAnalysis, thresholdsLines, classScore, examRubricFiles, paperCaliber, examRubric, examFileVersion, paperVersionCheck, readPassphrase, stripPassphrase, candReversalScan, cmdCandReversal, programDeviation, mergeDirection, cmdDirectionApply, cmdRecheckPlan, cmdRecheckApply, rulingsSummary, PBB_VERSION, runVersionWarning, judgedTextOf, cmdLeakCheck, cmdMakePaste, cmdImportPaste, cmdReveal, splitTranscript, paperText, turn2Text, answerCondition, revealName, draftOfPrompt, stripClarify, cmdMakeQ, questionFile, BATCH_SEEDS, BATCH_BOARD, BATCH_DRAFTS, toCurrentDraft, cmdMakeTemplate, templateAnswer, cmdRender, planBatches, batchPrompt, rubricContext, cmdItems, cmdAsk, cmdGrade, cmdJudge, cmdReport, cmdImportFake, FILES, fingerprint, allQuestions, pilotSet, V2_TO_V3, JUDGE_FIXES }
