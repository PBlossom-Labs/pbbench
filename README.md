# AI 玄学跑分

**PBlossom Bench（PBB）** · 测大模型读盘读得对不对、断法合不合原书，不测算得准不准。

[English](README.en.md) · [梅花分项标准](tracks/meihua/STANDARD.md) · [练习题](tracks/meihua/practice.md) · [统一提示词](tracks/meihua/SKILL-web.md)

> v0.2.1：公开评测，给各家 AI 打分。排名只看不公开的考试题；主榜统一用短格式，网页版和 API 同榜。

---

## 这是什么

越来越多的人把排好的卦盘、命盘贴给大模型，请它“帮我看看”。常见的毛病很具体：体用说反、生克说反、引用盘上根本没有的卦、专挑好听的说、被追问一句就改口。八字、紫微已经有人做了公开评测（见文末“相关工作”），可梅花易数这类起卦占断，“哪个模型读盘更靠谱”，据我们检索（2026-12-13），还没有公开、可复现的评测。

AI 玄学跑分想做成这件事的评价体系：像通用 AI 跑分一样，有公开的标准、题目和评分程序，谁都能拿自己的模型来跑，分数可以带着版本号引用。

## 测什么，不测什么

每道题给模型一张由 [PBlossom](#和-pblossompbc-的关系) 按古籍排好的盘，再加一段像真人来问的话。我们看三件事：

| 看什么 | 举例 |
|---|---|
| 读盘有没有读错 | 体用认反、生克说反、无中生有、月令旺衰说错，一律本题封顶 40 分 |
| 断法合不合原书 | 取舍、层次、应期取法有没有《梅花易數》原文依据；后人说法有没有标明 |
| 话说得是否老实切题 | 正面回答所问，把盘上信号落到用户处境，坏消息照直说，被追问没有新理由不改口 |

**不测**：玄学准不准。分数高只说明模型在这套口径下读得对、说得合规，不说明它算得准，也不证明梅花易数能预测任何事。我们不把事后应验计入任何分数。

## 第一个分项：梅花易数

- **题型**：半盘（给卦、体用、各层生克和旺衰，不给程序的结论，方向由模型自己下）；部分题有两轮追问。
- **评分点**：每题一张评分点表，有正分有负分，分基础、熟练、专家三层。评委逐条只判“做到 / 没做到”，判做到必须逐字引出回答原句，程序再核对引文。
- **主分**：单题 100 × R − 3 × 一般错项数，最低 0 分，读错盘的题最多 40。R 是评分点得分率；一般错项除了读盘小错，也包括评委写进 fatal 但不属于读错盘四类的问题，以及断语末尾漏了“可能出错”的说明。
- **评委**：两位 LLM 评委盲评取平均，模型之间用逐题配对差比较，多对比较做 Holm 校正。

细则见 [STANDARD.md](tracks/meihua/STANDARD.md)。

## 考试题与主榜

- **排名只看考试题。** 考试题 60 道，题面和评分点都不公开，免得被模型训练读进去；只公开每类题的数量和出题规则（[STANDARD](tracks/meihua/STANDARD.md) 第 2.4 节）。
- **练习题只作热身。** 10 道练习题连同评分点全部公开，联网就能搜到，分数不进排名。
- **网页版和 API 同榜。** 主榜统一用短格式（[SKILL-web.md](tracks/meihua/SKILL-web.md)：一段断语加一行读盘声明），在聊天 App 网页版里答和调 API 答都行。榜上每行标“答题条件”：网页版还是 API、哪个 App、联网和深度思考开没开、哪天答的；同一个模型的网页版和 API 可以各占一行。完整格式（[SKILL.md](tracks/meihua/SKILL.md)，带卡片和 JSON）不进主榜，只留作内部用。

## v0.2 现状

- 公开 [10 道练习题](tracks/meihua/practice.md)（全部半盘，其中 3 道两轮追问，正分合计 177 分）、[评分标准](tracks/meihua/STANDARD.md) 和统一提示词（主榜用[短格式](tracks/meihua/SKILL-web.md)；[完整格式](tracks/meihua/SKILL.md)不进主榜）。
- 60 道考试题不公开。v0.2 相对 v0.1 改了什么，见 STANDARD 第 0 节。

**预跑示例**（不是正式成绩，不作排名，**和 v0.2 的分数不可比**）：在 v0.1 之前的内部草稿上，三个 Claude 模型（Opus 5.5、Sonnet 5.5、Haiku 5.5，2026 年 12 月经 Claude Code 子代理调用）在这 10 道题上各答 3 次，两位评委（Claude Opus、Claude Sonnet）评分：

| 模型 | 主分 | 95% 区间 |
|---|---|---|
| Claude Opus | 74.0 | 68.3–80.3 |
| Claude Sonnet | 52.3 | 47.2–57.8 |
| Claude Haiku | 24.5 | 16.6–32.7 |

看这组数字要记住：

- 用的是内部草稿的评分点和判定，评委看的是 PBlossom 的全盘（v0.1 起的评委只看公开盘面），之后又改过评分点措辞；题目是公开练习题、格式是完整格式，**和 v0.1、v0.2 的分数都不可比**；
- 题、评分点、提示词、评委、被测模型都出自 Claude 一家，分数只量“合不合本口径”，还不是独立的解卦水平；
- 10 道题太少，只能分出十几分以上的差距。

## 怎么跑

只要 Node.js 18 或更新版本，不用装别的依赖。下面的命令都在仓库根目录执行，结果写进 `runs/<run 名>/`，这个目录不进 Git。

**1. 先把流程走一遍（不联网，不花钱）**

```sh
node harness/tracks/meihua/eval.cjs ask    --run demo --system demo --provider demo
node harness/tracks/meihua/eval.cjs judge  --run demo --provider demo --judge-name demo-judge
node harness/tracks/meihua/eval.cjs report --run demo
```

`demo` 用程序生成的模板答卷，评委也按固定规则打分，10 道练习题从出题一直走到报告，报告在 `runs/demo/report.md`。分数没有意义，只是让你看清流程和报告长什么样。

**2. 测一个真模型（会花钱）**

任何 OpenAI 兼容接口都能接。key 放在环境变量里，命令里只写变量名：

```sh
export EXAMPLE_API_KEY=...   # 换成你的 key

node harness/tracks/meihua/eval.cjs ask --run trial --system example-model --format web-short \
  --search off --thinking off \
  --provider openai --base-url https://api.example.com/v1 --model example-model --repeats 3 \
  --key-env EXAMPLE_API_KEY --allow-paid --budget-usd 2 --price-in 0.5 --price-out 1.5

node harness/tracks/meihua/eval.cjs judge --run trial --judge-name judge-a \
  --provider openai --base-url https://api.example.com/v1 --model example-judge \
  --key-env EXAMPLE_API_KEY --allow-paid --budget-usd 2 --price-in 3 --price-out 15

node harness/tracks/meihua/eval.cjs report --run trial
```

`--format web-short` 发主榜用的短格式提示词（不加就是完整格式，不进主榜）；`--search`、`--thinking` 记下联网和深度思考开没开，写进榜上的“答题条件”。STANDARD 3.4 要求 API 每题独立答 3 次，所以 ask 加 `--repeats 3`（10 题共 39 次调用，两轮题多一次）；网页版手动作答每题至少 1 次就行，榜上每行列出作答次数。

评委单独跑一步，`--model` 填评委用的模型，`--judge-name` 是它在报告里的名字。STANDARD 要两位评委：换一个评委模型和名字再跑一次 judge，report 会自动取两人的平均。两人判法不同的格子要第三位评委仲裁时，程序还不会自动出仲裁题：把这些格子写进 `runs/trial/adjudicate/key.json`，第三位评委的裁决写进同目录的 `verdicts.json`，再跑 report，报告会多出“仲裁后”的主分，和两人平均的主分并列。格式是每格一条，如 key.json 写 `{"C01": {"question": "S01", "model": "example-model", "round": "r1", "item": 2, "judge-a": false, "judge-b": true}}`，verdicts.json 写 `[{"id": "C01", "hit": true, "quote": "回答原句"}]`。

花钱的开关在这三处：不加 `--allow-paid`，程序直接拒绝调用接口；加了就必须给 `--budget-usd`，即这一条命令最多花多少美元，估算到顶就停；还要给 `--price-in` 和 `--price-out`，即接口每百万输入、输出 token 的美元价，程序靠它估花费。上面的数字只是例子，按你用的接口填。按例子里的价格粗算：ask 输入约 36 万 token、输出按每次约 1500 token 算，约 0.3 美元；每位评委输入约 6 万 token、输出按每批约 1500 token 算，约 0.4 美元。

**3. 在网页版聊天里手动答题**

```sh
node harness/tracks/meihua/eval.cjs make-paste --run web
```

把 `runs/web/paste/PBB-paper.md` 整个发给模型：粘贴全文最稳；上传文件的话，输入框里再打一句“按文件开始答题”，不少 App 只收到文件不会自己开始。卷子拆成几份（`PBB-paper-1.md`、`PBB-paper-2.md`……）时，几份都在同一个对话里依次发，前一份答完再发下一份，不每份新开对话。模型一条回复答完一份卷；回复被截断、没写【全部答完】时，回一句“继续”。有第二轮追问的，再在同一个对话里发 `PBB-round2.md`。答完把整段对话复制下来，存成 `runs/web/paste/answers/A.md`。代号只用字母，哪个字母是哪个模型先自己记着。同一个模型重答，开新对话再做一遍，存成 `A-r2.md`、`A-r3.md`。想一题一个对话，用 `paste/single/` 里的分题版，做法见 `paste/README.md`。

```sh
node harness/tracks/meihua/eval.cjs import-paste --run web
node harness/tracks/meihua/eval.cjs judge --run web --provider demo --judge-name demo-judge
node harness/tracks/meihua/eval.cjs reveal --run web --map A=example-web-model
node harness/tracks/meihua/eval.cjs report --run web
```

`import-paste` 按【S01】这样的标记切题，缺题、标记坏了、认不出的都列出来，不替你猜。评委这步照第 2 节换成真评委；这里的 `demo` 只为走通流程。评完再 `reveal`，在这之前报告里只有代号。

网页版也可以用更短的格式答：

```sh
node harness/tracks/meihua/eval.cjs make-paste --run web-short --format web-short
```

主榜用的就是这种短格式。`web-short` 用 `tracks/meihua/SKILL-web.md` 出卷，每题只交两段：200–300 字的断语，加一行读盘声明（`体=下坎水｜用=上兑金｜…｜应期=1月18日前后`），不写卡片和 JSON。考试题出成三份卷，每份 20 题，一条回复全部答完：每份卷一次发送，回复被截断时才补一句“继续”。读盘声明照样查读错盘；没有卡片，卡片那一项（H）不计，按其余各项折算。每个代号的 App 名和联网、深度思考开关写进 `paste/answers/conditions.json`（如 `{"A": {"app": "某 App", "search": "off", "thinking": "on"}}`）。短格式下网页版和 API（`ask --format web-short`）的答卷可以放进同一个 run，报告按“答题条件”分行；短格式和三段格式不能混在一个 run。

**4. 评分途中新定裁决后，单条复核（STANDARD 7.1）**

```sh
export PBB_RULINGS=/path/to/RULINGS.md        # 裁决表，不随 PBB 发布；不给就找 PBB_DEVSET 同目录的 RULINGS.md
node harness/tracks/meihua/eval.cjs recheck-plan  --run trial --ruling R7 --systems A,B
node harness/tracks/meihua/eval.cjs recheck-apply --run trial --ruling R7 --by judge-a
node harness/tracks/meihua/eval.cjs report --run trial
```

裁决表每条裁决带一段“复核规则”json，写它管哪类评分点（按条文正则选）、什么样的判定可能和新句不一致（例如“判了做到”“判了没做到且答卷提到某字样”）。`recheck-plan` 按规则找出受影响的判定，两位评委判法不同的同一条也算一个，在 `runs/<run>/recheck/<裁决编号>/` 写出单条复核提示词（只含这条评分点、答卷交给评委的那段原文和新裁决原文，生成后扫一遍模型名）、对照表 `plan.json` 和数量统计 `summary.md`（含额度粗估）。复核评委的回复存成 `replies/NNN.json`（`{"hit":true,"quote":"回答原句"}`），`recheck-apply` 把结果同时覆盖到两位评委的记录，原判和改判记在记录的 `rechecks` 里，每次都从原判重新套，可重复跑；回复齐了才把记录的裁决版本（`rulingsVersion`）记成含这条裁决。复核规则 `mode` 写 `fatal-exclude` 的裁决由程序直改（某类评委意见不再计一般错项），不派评委，`recheck-plan` 会把判不准的条目单独列出来。报告的“裁决版本”一节列出各家在哪个版本下评、单条复核补到哪条，版本不一致时打 ⚠。

复核规则也可以写成一串 `rules`（按两位评委合起来的判法和答卷里有没有某些字样，逐条决定“复核／不动／程序直接定做到或没做到”），`promptRulings` 让几条裁决合成一轮复核、提示词里一起放原文，`covers` 列出这一轮顺带算复核过的裁决。被后来裁决部分取代的条目写“状态：部分被 Rn 取代”和“现行原文”，新提示词只用现行原文。评分点有改写稿时放 `recheck/<裁决>/item-edits.json`（`{"题号#条号": "改后条文"}`），复核提示词用改后的条文，原文件不动。复核只派一位评委时，`--by` 写它的名字，记录和报告都标“单评委复核”。

考试题有裁决表时，`judge` 和 `render` 生成的评委提示词末尾自动加裁决表现行版本的口径段（标明版本号），记录里写上 `rulingsVersion`；要重现旧批次的提示词加 `--rulings off`。

**5. 跑自测**

```sh
node harness/tracks/meihua/selftest.cjs
```

全程用假数据，不联网。没有 PBlossom 源码时，要靠它实算的几项记“跳过”，不算失败。产物在 `runs/selftest/`，每次运行先清空。

## 路线

- **更多分项**：六爻、大六壬等。
- **非 Claude 评委**：引入其他家的评委抽检，量同家评委的偏好。
- **人工校准**：人工盲评，算评委与人的一致度。
- **冻结版**：v0.x 的主榜是试行排名，带版本号引用；上面几项补齐、评委与人的一致度达标后，发第一个冻结版 v1.0。

## 和 PBlossom、PBC 的关系

- **PBlossom**：按古籍排盘的开源 App。PBB 的盘都由它实算，标准答案以它的程序输出为准，PBB 也由它出品维护。
- **PBC（PBlossom Code，开放卦码）**：一张盘的开放编码格式，起卦时刻加报数就能唯一还原盘面。npm 包 [`@wjsgzz/pbcode`](https://www.npmjs.com/package/@wjsgzz/pbcode)。
- **PBB（PBlossom Bench）**：拿 PBC 描述的盘出题，测大模型怎么读这张盘。

## 相关工作

八字、紫微方面已有几项公开评测，PBB 的梅花分项和它们测的不是同一样东西，以后加八字分项时会对照它们：

- [MingLi-Bench](https://github.com/DestinyLinker/MingLi-Bench)：八字、紫微斗数，直接给排好的盘，让分数只反映推断，不反映排盘。
- [BaziQA](https://github.com/ChenJiangxi/BaziQA)（[论文](https://arxiv.org/abs/2602.12889)）：用八字比赛的历年真题出选择题，按标准答案判对错。
- [Knowing the Rules, Applying the Rules](https://arxiv.org/abs/2610.05682)：把八字分成理论题和案例题，发现模型背规则远好于在盘上用规则。

PBB 的不同在于：不出选择题，看模型对着一张盘的完整断语，逐条判它读盘有没有读错、断法有没有原书出处、被追问时会不会无理由改口。

另外，[muyen/meihua-yishu](https://github.com/muyen/meihua-yishu) 做过一个实验：用梅花起卦让 AI 判断预测市场的二元问题。在它的设定下，命中率和抛硬币分不开，也低于 AI 不起卦、只靠推理的对照组。那是“准不准”的问题，PBB 不测这个。

## 许可

- 代码：MIT
- 题目、评分点、评分标准、依据表：CC BY 4.0
- 《梅花易數》原文属于公有领域；依据表只收原句和卷篇出处，标点由我们自己加。
