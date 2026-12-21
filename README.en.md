# PBlossom Bench · PBB

[中文](README.md) · [v0.5 protocol and results](reports/v0.5.md) · [Practice set](tracks/meihua/practice.md) · [Evaluation code](harness/tracks/meihua)

**How well can a model read a chart, support a judgment and answer the question that was asked?** PBB tests these skills on Chinese-language Meihua Yishu readings.

Consider “Will I get my entire deposit back?” A reply that says “You may get some money back” misses the distinction between a partial and a full refund. Item-specific criteria capture distinctions like this. Judges must quote the passage that earned credit.

## Rubric agreement · v0.5 Meihua extension

Preliminary results · 60 questions per model. All four share a tier. Pairwise comparisons support an advantage for Astra over Terra and Flash. Human review and real-case results are pending. The human reviewer helped design the rubric, so this check measures adherence to that rubric. [PBB 0.5](reports/v0.5.md)

| Model | Mean | 95% interval | Rank interval |
|---|---:|---:|---:|
| Astra 6.3 | **86.9** | 82.5–90.5 | 1 |
| Sol 6.2 | **83.4** | 78.9–87.3 | 2 |
| Terra 6.1 | **78.6** | 73.5–82.8 | 3–4 |
| DeepSeek V4.1-Flash-1214 | **78.1** | 73.4–82.5 | 3–4 |

Each model receives 60 separate questions with precomputed charts. The reference conclusion is withheld. Each response includes a short interpretation and a single structured line describing the chart.

| Measure | What it captures |
| --- | --- |
| Chart declaration | Automated checks against the chart, including roles, element relationships and seasonal strength. |
| Process score | Blind review of the evidence, trade-offs and relevance to the question. A major chart misreading caps the item at 40/100. |
| Outcome check | Predictions compared with known outcomes on separate cases. Reported independently. |

The process score measures agreement with the PBB rubric. It does not estimate predictive accuracy. [See the evaluation conditions and results](reports/v0.5.md).

## Three-paper results

New API and web runs use three papers of 20 questions each. Each paper starts with a fresh context. The earlier scores above come from single-question runs. [Test conditions](reports/v0.5.md#web)

| Model or mode | Score |
| --- | ---: |
| MiniMax M4 High | 78.1 |
| DeepSeek V4-Pro-0813 | 70.9 |
| DeepSeek · DeepThink | 70.1 |
| Doubao · Expert | 64.3 |
| Doubao · Fast | 54.6 |
| DeepSeek · Standard | 52.9 |

## Run the offline demo

From the repository root, use Node.js 18 or later. No API key or network access is required.

```sh
node harness/tracks/meihua/eval.cjs ask --run demo --system demo --provider demo
node harness/tracks/meihua/eval.cjs judge --run demo --provider demo --judge-name demo-judge
node harness/tracks/meihua/eval.cjs report --run demo
```

Open `runs/demo/report.md`. The demo uses scripted responses to illustrate the pipeline on ten public practice questions. Its scores have no bearing on model performance. Run `npm --prefix harness test` to check the evaluator.

## Resources

- [Evaluate a model via API or chat](docs/practice.en.md)

- [First-cohort comparison plan](tracks/meihua/thresholds-v0.5.json) · [Statistics and review code](harness/tracks/meihua/lib/v05.cjs)
- [Earlier practice standard](tracks/meihua/STANDARD.md) · [Practice instructions](tracks/meihua/SKILL-web.md) · [Practice charts](tracks/meihua/practice-boards.json)
- [MIT license for code](LICENSE) · [CC BY 4.0 for content](LICENSE-CONTENT.md)

Cite the PBB version, model ID, reasoning effort and cohort alongside each score. Scores across versions are not comparable.
