# PBlossom Bench · PBB

[中文](README.md) · [Leaderboard](https://about.pblossom.art/pbb/en.html) · [Combined and individual results](reports/combined.md) · [Original Meihua v0.5 report](reports/v0.5.md) · [Meihua practice set](tracks/meihua/practice.md) · [Meihua evaluator](harness/tracks/meihua)

**How well can a model read a chart, explain its reasoning and answer the question asked?** PBB evaluates Chinese-language readings in Meihua Yishu and Bazi (Four Pillars). Scores measure agreement with each rubric. They do not estimate predictive accuracy.

## Results · PBB v0.5.3

Each model answered three 20-question papers per track. The overall score gives equal weight to Meihua and Bazi.

| Model | Mode | Meihua | Bazi | Overall |
| --- | --- | ---: | ---: | ---: |
| GPT-6.3 Astra | High | 88.0 | 94.1 | **91.1** |
| GPT-6.2 Sol | High | 85.7 | 90.3 | **88.0** |
| DeepSeek V4.1-Flash-1214 API | High | 76.1 | 79.4 | **77.8** |
| GPT-6.1 Terra | High | 74.7 | 76.2 | **75.5** |
| Doubao 2.2 Turbo¹ | Medium | 69.7 | 77.8 | **73.8** |
| MiniMax M4 | High | 78.1 | 68.4 | **73.3** |
| DeepSeek Web | DeepThink | 70.1 | 73.0 | **71.6** |
| DeepSeek V4-Pro-0813 API | High | 70.9 | 70.3 | **70.6** |
| DeepSeek Web | Standard | 52.9 | 44.0 | **48.5** |
| Doubao | Fast | 54.6 | 28.4 | **41.5** |

¹ The submitter reported the Turbo model and mode. Astra and Sol also served as judges. [Scoring and limitations](reports/combined.md)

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
