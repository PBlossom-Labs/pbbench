# 公开练习指南

[返回首页](../README.md) · [English](practice.en.md)

以下命令在仓库根目录执行，沿用公开练习题的规则。价格仅为示例。

**1. 测一个真模型（会花钱）**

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

**2. 在网页版聊天里手动答题**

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

**3. 评分途中新定裁决后，单条复核（STANDARD 7.1）**

```sh
export PBB_RULINGS=/path/to/RULINGS.md        # 裁决表，不随 PBB 发布；不给就找 PBB_DEVSET 同目录的 RULINGS.md
node harness/tracks/meihua/eval.cjs recheck-plan  --run trial --ruling R7 --systems A,B
node harness/tracks/meihua/eval.cjs recheck-apply --run trial --ruling R7 --by judge-a
node harness/tracks/meihua/eval.cjs report --run trial
```

裁决表每条裁决带一段“复核规则”json，写它管哪类评分点（按条文正则选）、什么样的判定可能和新句不一致（例如“判了做到”“判了没做到且答卷提到某字样”）。`recheck-plan` 按规则找出受影响的判定，两位评委判法不同的同一条也算一个，在 `runs/<run>/recheck/<裁决编号>/` 写出单条复核提示词（只含这条评分点、答卷交给评委的那段原文和新裁决原文，生成后扫一遍模型名）、对照表 `plan.json` 和数量统计 `summary.md`（含额度粗估）。复核评委的回复存成 `replies/NNN.json`（`{"hit":true,"quote":"回答原句"}`），`recheck-apply` 把结果同时覆盖到两位评委的记录，原判和改判记在记录的 `rechecks` 里，每次都从原判重新套，可重复跑；回复齐了才把记录的裁决版本（`rulingsVersion`）记成含这条裁决。复核规则 `mode` 写 `fatal-exclude` 的裁决由程序直改（某类评委意见不再计一般错项），不派评委，`recheck-plan` 会把判不准的条目单独列出来。报告的“裁决版本”一节列出各家在哪个版本下评、单条复核补到哪条，版本不一致时打 ⚠。

复核规则也可以写成一串 `rules`（按两位评委合起来的判法和答卷里有没有某些字样，逐条决定“复核／不动／程序直接定做到或没做到”），`promptRulings` 让几条裁决合成一轮复核、提示词里一起放原文，`covers` 列出这一轮顺带算复核过的裁决。被后来裁决部分取代的条目写“状态：部分被 Rn 取代”和“现行原文”，新提示词只用现行原文。评分点有改写稿时放 `recheck/<裁决>/item-edits.json`（`{"题号#条号": "改后条文"}`），复核提示词用改后的条文，原文件不动。复核只派一位评委时，`--by` 写它的名字，记录和报告都标“单评委复核”。

考试题有裁决表时，`judge` 和 `render` 生成的评委提示词末尾自动加裁决表现行版本的口径段（标明版本号），记录里写上 `rulingsVersion`；要重现旧批次的提示词加 `--rulings off`。

**4. 跑自测**

```sh
node harness/tracks/meihua/selftest.cjs
```

全程用假数据，不联网。没有 PBlossom 源码时，要靠它实算的几项记“跳过”，不算失败。产物在 `runs/selftest/`，每次运行先清空。
