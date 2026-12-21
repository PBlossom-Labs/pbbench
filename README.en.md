# PBlossom Bench · PBB

[中文](README.md) · [Leaderboard](https://about.pblossom.art/pbb/en.html) · [Combined and individual results](reports/combined.md) · [Original Meihua v0.5 report](reports/v0.5.md) · [Meihua practice set](tracks/meihua/practice.md) · [Meihua evaluator](harness/tracks/meihua)

**How well can a model read a chart, explain its reasoning and answer the question asked?** PBB evaluates Chinese-language readings in Meihua Yishu and Bazi (Four Pillars). Scores measure agreement with each rubric. They do not estimate predictive accuracy.

## Combined results · Pilot

Each track has 60 questions. For models that completed both tracks, we average the two scores shown below and keep two decimal places so readers can check the arithmetic.

| Model or mode | Meihua | Bazi | Combined |
| --- | ---: | ---: | ---: |
| GPT-6.3 Astra | 86.9 | 98.0 | **92.45** |
| GPT-6.2 Sol | 83.4 | 95.9 | **89.65** |
| DeepSeek V4.1-Flash-1214 API | 78.1 | 89.5 | **83.80** |
| GPT-6.1 Terra | 78.6 | 86.1 | **82.35** |
| DeepSeek · DeepThink (web) | 70.1 | 86.1 | **78.10** |
| DeepSeek V4-Pro-0813 API | 70.9 | 75.1 | **73.00** |
| Doubao · Expert | 64.3 | 76.0 | **70.15** |
| DeepSeek · Standard (web) | 52.9 | 54.2 | **53.55** |
| Doubao · Fast | 54.6 | 26.9 | **40.75** |

MiniMax M4 High scored 78.1 in Meihua. Its Bazi run is incomplete, so it has no combined score.

Early Meihua runs used individual prompts. Later runs and all Bazi runs used 20 questions per paper. Astra and Sol also judged responses, which may favor models in their family. Small differences do not establish a reliable ranking. [Track results and evaluation conditions](reports/combined.md)

## Run the offline Meihua demo

Install the CLI with Node.js 18 or later. The demo runs all ten public Meihua practice questions offline without an API key.

```sh
npm install --save-dev @pblossom/bench
npx pbbench demo
```

Open `runs/demo/report.md` in your working directory. Run `npx pbbench --help` for commands. The package excludes benchmark exams and model submissions. In the [practice guide](docs/practice.en.md), substitute `npx pbbench` for `node harness/tracks/meihua/eval.cjs`.

To run the same demo from a source checkout, start at the repository root.

```sh
node harness/tracks/meihua/eval.cjs ask --run demo --system demo --provider demo
node harness/tracks/meihua/eval.cjs judge --run demo --provider demo --judge-name demo-judge
node harness/tracks/meihua/eval.cjs report --run demo
```

Open `runs/demo/report.md`. The demo uses scripted responses to illustrate the pipeline on ten public practice questions. Its scores have no bearing on model performance. Run `npm --prefix harness test` to check the evaluator.

## Resources

- [Evaluate a model on Meihua via API or chat](docs/practice.en.md)
- [First-cohort comparison plan](tracks/meihua/thresholds-v0.5.json) · [Statistics and review code](harness/tracks/meihua/lib/v05.cjs)
- [Earlier practice standard](tracks/meihua/STANDARD.md) · [Practice instructions](tracks/meihua/SKILL-web.md) · [Practice charts](tracks/meihua/practice-boards.json)
- [MIT license for code](LICENSE) · [CC BY 4.0 for content](LICENSE-CONTENT.md)

Cite the PBB version, model ID, reasoning effort and cohort alongside each score. Scores across versions are not comparable.
