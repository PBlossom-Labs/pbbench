# Practice guide

[Home](../README.en.md) · [中文](practice.md)

Run these examples from the repository root. They use the public practice set. Prices are examples only.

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
