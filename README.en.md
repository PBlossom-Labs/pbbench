# PBlossom Bench · PBB

[中文](README.md) · [v0.5 protocol and results](reports/v0.5.md) · [Practice set](tracks/meihua/practice.md) · [Evaluation code](harness/tracks/meihua)

**How well can a model read a chart, support a judgment and answer the question that was asked?** PBB tests these skills on Chinese-language Meihua Yishu readings.

Consider “Will I get my entire deposit back?” A reply that says “You may get some money back” misses the distinction between a partial and a full refund. Item-specific criteria capture distinctions like this. Judges must quote the passage that earned credit.

## Meihua Yishu · v0.5

[Full results](reports/v0.5.md) · 60 questions per model. Both judges used Medium. Scores measure rubric agreement out of 100.

| Model | Astra judge | Sol judge | Final |
| --- | ---: | ---: | ---: |
| Astra 6.3 | 86.9 | 84.7 | **86.9** |
| Sol 6.2 | 83.3 | 82.4 | **83.4** |
| Terra 6.1 | 80.5 | 76.9 | **78.6** |
| DeepSeek Flash | 78.4 | 77.5 | **78.1** |

Each model receives 60 separate questions with precomputed charts. The reference conclusion is withheld. Each response includes a short interpretation and a single structured line describing the chart.

| Measure | What it captures |
| --- | --- |
| Chart declaration | Automated checks against the chart, including roles, element relationships and seasonal strength. |
| Process score | Blind review of the evidence, trade-offs and relevance to the question. A major chart misreading caps the item at 40/100. |
| Outcome check | Predictions compared with known outcomes on separate cases. Reported independently. |

The process score measures agreement with the PBB rubric. It does not estimate predictive accuracy. [See the evaluation conditions and results](reports/v0.5.md).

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
