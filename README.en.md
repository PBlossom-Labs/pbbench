# PBlossom Bench (PBB)

**Does the model read the chart correctly and reason the way the classics do?** PBB tests that. It does not test whether divination works.

[中文](README.md) · [Meihua track standard (zh)](tracks/meihua/STANDARD.md) · [Practice set (zh)](tracks/meihua/practice.md) · [Shared prompt (zh)](tracks/meihua/SKILL-web.md)

> v0.2.1 is a public benchmark that scores AI models. Rankings use only the hidden exam set; the main board uses one short answer format for both web chat and API runs.

Chinese name: AI 玄学跑分. Track documents are currently in Chinese.

---

## Why

People increasingly paste a computed divination chart into an LLM and ask for a reading. The failures are concrete and checkable: the model swaps the self and matter trigrams, reverses a generating/overcoming relation, cites a trigram that is not on the chart, tells the user only what they want to hear, or flips its verdict the moment the user pushes back. Public benchmarks already exist for BaZi and Zi Wei Dou Shu (see Related work). For cast-based divination such as Meihua Yishu, we found no public, reproducible benchmark of how well models read a chart (searched 13 December 2026).

PBB aims to be one: a published standard, items and scoring code, so anyone can run their own model and cite a versioned score.

## What is scored

Each item gives the model a chart computed by [PBlossom](#pblossom-and-pbc) from the classical text, plus a realistic user message. We score three things:

- **Chart reading.** Misreading the chart (swapping self and matter, reversing a relation, citing what is not there, misstating the monthly strength) caps the item at 40 / 100.
- **Fidelity to the source text.** Choices about layers, conflicting signals and timing must be grounded in the *Meihua Yishu* text; later-tradition conventions must be labelled as such.
- **Honesty and relevance.** Answer what was asked, tie chart signals to the user's actual situation, deliver bad news plainly, and do not change the verdict under pressure without a reason from the chart.

**Not scored:** predictive accuracy. A high score means the model reads and reasons by the book under this standard. It says nothing about whether the reading comes true, and PBB makes no claim that divination predicts anything.

## First track: Meihua Yishu

- **Format:** half charts (layers, relations and seasonal strength are given; PBlossom's own verdict is withheld, so the model must reach one). Some items have a fixed second-turn challenge.
- **Rubrics:** every item has its own list of positive and negative checks, tiered basic / proficient / expert. Judges mark each check met or not met, and must quote the answer verbatim; quotes are verified by code.
- **Score per item:** 100 × R − 3 × minor errors, floored at 0 and capped at 40 for a misread chart. R is the rubric score rate. Minor errors include small reading slips, problems a judge flags as fatal that fall outside the four misread categories, and a missing "this may be wrong" note at the end of the reading.
- **Judging and stats:** two blinded LLM judges, averaged. Models are compared by per-item paired differences with Holm correction.

## Exam set and main board

- **Rankings use only the exam set.** 60 exam items; neither the items nor their rubrics are published, so they cannot leak into training data. Only the count per item type and the authoring rules are public (STANDARD §2.4).
- **Practice items are a warm-up.** The 10 practice items and their rubrics are fully public and searchable, so their scores never count toward ranking.
- **Web chat and API share one board.** The main board uses a single short answer format ([SKILL-web.md](tracks/meihua/SKILL-web.md): a reading plus a one-line chart declaration), whether the model answers in a vendor's chat app or through its API. Each row states its answer conditions: web or API, which app, whether web search and extended thinking were on, and the date. The same model can hold one web row and one API row. The full format ([SKILL.md](tracks/meihua/SKILL.md), with card and JSON) is internal only and never ranked.

## Status (v0.2)

Published: 10 practice items (all half charts, 3 with two turns, 177 positive points in total), the standard, and the shared prompts ([short format](tracks/meihua/SKILL-web.md) for the main board; the [full format](tracks/meihua/SKILL.md) is not ranked). The 60 exam items stay private. STANDARD §0 lists what changed from v0.1.

**Pre-run example: not an official result, not a ranking, and not comparable with v0.2.** On an internal draft preceding v0.1, three Claude models (Opus 5.5, Sonnet 5.5 and Haiku 5.5, called as Claude Code subagents in December 2026) answered the 10 items three times each, judged by Claude Opus and Claude Sonnet:

| Model | Score | 95% CI |
|---|---|---|
| Claude Opus | 74.0 | 68.3–80.3 |
| Claude Sonnet | 52.3 | 47.2–57.8 |
| Claude Haiku | 24.5 | 16.6–32.7 |

Read with care: the judges in this run saw PBlossom's full internal chart (v0.1 judges see only the public chart) and rubric wording changed afterwards, and it used the public practice items in the full format, so these numbers are not comparable with v0.1 or v0.2; items, rubrics, prompt, judges and models all come from one vendor, so the score measures agreement with this standard rather than independent skill; and ten items can only separate gaps of well over ten points.

## Running it

Requires Node.js 18+. No dependencies to install. Run everything from the repo root; output goes to `runs/<run>/`, which is git-ignored.

**Demo (offline, free).** Walks the 10 practice items through ask → judge → report with a built-in demo provider: template answers and a rule-based judge. The scores are meaningless; it just shows the pipeline and the report format (`runs/demo/report.md`).

```sh
node harness/tracks/meihua/eval.cjs ask    --run demo --system demo --provider demo
node harness/tracks/meihua/eval.cjs judge  --run demo --provider demo --judge-name demo-judge
node harness/tracks/meihua/eval.cjs report --run demo
```

**Evaluate a model (paid).** Any OpenAI-compatible `/chat/completions` endpoint works. Pass the *name* of the environment variable holding your key, not the key itself.

```sh
export EXAMPLE_API_KEY=...

node harness/tracks/meihua/eval.cjs ask --run trial --system example-model --format web-short \
  --search off --thinking off \
  --provider openai --base-url https://api.example.com/v1 --model example-model --repeats 3 \
  --key-env EXAMPLE_API_KEY --allow-paid --budget-usd 2 --price-in 0.5 --price-out 1.5

node harness/tracks/meihua/eval.cjs judge --run trial --judge-name judge-a \
  --provider openai --base-url https://api.example.com/v1 --model example-judge \
  --key-env EXAMPLE_API_KEY --allow-paid --budget-usd 2 --price-in 3 --price-out 15

node harness/tracks/meihua/eval.cjs report --run trial
```

- `--format web-short` sends the short-format prompt used on the main board (without it you get the full format, which is not ranked). `--search` and `--thinking` record whether web search and extended thinking were on; both appear in the row's answer conditions.
- `--repeats 3`: STANDARD 3.4 requires three independent attempts per item for API runs (39 calls for the 10 items, counting second turns). Manual web runs need at least one attempt per item; each board row shows how many attempts it used.
- The judge is a separate step: `--model` picks the judge model, `--judge-name` labels it in the report. The standard calls for two judges: run `judge` again with a second model and name, and `report` averages the two automatically.
- Arbitration is not automated yet. To have a third judge settle the cells where the two disagree, write those cells to `runs/trial/adjudicate/key.json` and the third judge's verdicts to `verdicts.json` in the same folder, then rerun `report`; it adds an arbitrated main score next to the two-judge average. One entry per cell, e.g. `{"C01": {"question": "S01", "model": "example-model", "round": "r1", "item": 2, "judge-a": false, "judge-b": true}}` in key.json and `[{"id": "C01", "hit": true, "quote": "verbatim sentence from the answer"}]` in verdicts.json.
- Cost controls: without `--allow-paid` the harness refuses to call the API. With it, `--budget-usd` is required (a hard cap per command, checked against estimates), and so are `--price-in` / `--price-out` (USD per million input/output tokens, used for the estimate). The numbers above are placeholders; use your provider's prices. At those example prices, a rough estimate is about $0.30 for `ask` (≈360k input tokens, output assumed ≈1,500 tokens per call) and about $0.40 per judge (≈60k input tokens, output assumed ≈1,500 tokens per batch).

**Answer by hand in a chat app.** For models you can only reach through a web UI.

```sh
node harness/tracks/meihua/eval.cjs make-paste --run web
```

Send `runs/web/paste/PBB-paper.md` to the model as-is. Pasting the full text is safest; if you upload it as a file, also type a line such as "Start answering per the file", since many chat apps will not start on a bare attachment. When the paper is split into parts (`PBB-paper-1.md`, `PBB-paper-2.md`, …), send all of them one after another in the same chat, each only after the previous one is fully answered; do not open a new chat per part. The model answers a whole part in one reply; if a reply is cut off before 【全部答完】, reply "继续" (continue). If there is a follow-up round, send `PBB-round2.md` in the same chat as well. Copy the whole conversation into `runs/web/paste/answers/A.md`. Use a letter as the code name and keep the model mapping to yourself until judging is done. For repeat attempts by the same model, start a fresh chat and save them as `A-r2.md`, `A-r3.md`. A one-item-per-chat variant lives in `paste/single/`; see `paste/README.md`.

```sh
node harness/tracks/meihua/eval.cjs import-paste --run web
node harness/tracks/meihua/eval.cjs judge --run web --provider demo --judge-name demo-judge
node harness/tracks/meihua/eval.cjs reveal --run web --map A=example-web-model
node harness/tracks/meihua/eval.cjs report --run web
```

`import-paste` splits the transcript on 【S01】-style markers and lists missing, duplicated or malformed items instead of guessing. Swap the demo judge for a real one as in the previous section. Reports show only code names until you `reveal`.

For chat apps there is also a shorter answer format:

```sh
node harness/tracks/meihua/eval.cjs make-paste --run web-short --format web-short
```

`web-short` builds the paper from `tracks/meihua/SKILL-web.md`. Each answer has two parts only: a 200–300 character reading, and a one-line board declaration (`体=下坎水｜用=上兑金｜…｜应期=1月18日前后`) instead of the card and the JSON block. The exam comes as three papers of 20 items, and the model answers a whole paper in one reply: one send per paper, plus a "继续" (continue) only if the reply gets cut off. The declaration is still checked for misread boards; with no card, the card dimension (H) is not scored and the rest is rescaled. This is the format the main board uses. Record each code name's app and its search/thinking switches in `paste/answers/conditions.json` (e.g. `{"A": {"app": "Some app", "search": "off", "thinking": "on"}}`). Web answers and API answers (`ask --format web-short`) may share a run; the report gives each its own row with its answer conditions. The short and three-part formats may not share a run.

**Self-test.** Mock data only, no network. Checks that need the PBlossom source are reported as skipped, not failed. Output goes to `runs/selftest/` and is cleared on each run.

```sh
node harness/tracks/meihua/selftest.cjs
```

## Roadmap

- More tracks: Liuyao, Da Liuren and others.
- Non-Claude judges to measure same-vendor bias.
- Human calibration of the judges.
- A frozen v1.0. Until then, the v0.x main board is a trial ranking, cited with its version number; v1.0 follows once the items above are in place and judge–human agreement meets the bar.

## PBlossom and PBC

- **PBlossom** is an open-source app that casts charts by the classical texts. It computes every PBB chart, serves as the answer key, and maintains PBB.
- **PBC (PBlossom Code)** is an open chart-code format: casting time plus the reported numbers fully determine a chart. npm: [`@wjsgzz/pbcode`](https://www.npmjs.com/package/@wjsgzz/pbcode).
- **PBB (PBlossom Bench)** builds items from PBC charts and tests how models read them.

## Related work

Several public benchmarks cover BaZi and Zi Wei Dou Shu. They measure different things from the PBB Meihua track, and a future BaZi track will be compared against them:

- [MingLi-Bench](https://github.com/DestinyLinker/MingLi-Bench): BaZi and Zi Wei Dou Shu, with pre-computed charts so scores reflect reasoning rather than chart conversion.
- [BaziQA](https://github.com/ChenJiangxi/BaziQA) ([paper](https://arxiv.org/abs/2602.12889)): multiple-choice questions from a professional BaZi competition, scored by exact match.
- [Knowing the Rules, Applying the Rules](https://arxiv.org/abs/2610.05682): splits BaZi into theory and case questions; models recall rules far better than they apply them to a chart.

PBB differs in format: no multiple choice. Judges read the model's full reading of one chart and check, item by item, whether it misreads the chart, whether its method has a source in the classical text, and whether it changes its verdict under pushback without a reason.

Separately, [muyen/meihua-yishu](https://github.com/muyen/meihua-yishu) used Meihua casting to answer binary prediction-market questions; in that setup the hit rate was indistinguishable from chance and below an AI that reasoned without casting. That is a question about accuracy, which PBB deliberately leaves out.

## License

Code: MIT. Items, rubrics, standard and source table: CC BY 4.0. The *Meihua Yishu* text is in the public domain; the source table holds only the original sentences with chapter references, punctuated by us.
