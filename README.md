# PBlossom Bench · PBB

[English](README.en.md) · [v0.5 评测说明](reports/v0.5.md) · [公开练习题](tracks/meihua/practice.md) · [评分程序](harness/tracks/meihua)

**给不同模型同一张盘，看它们能否读对、讲清依据、回答眼前的问题。**

比如，问的是「押金能全退吗」，回答「有机会拿回钱」漏掉了最关键的「全」字。PBB 把这类差别写成逐题评分点。评委要给分，就得指出回答中哪句话做到了。

## 与 PBB 标准的一致度 · v0.5 梅花易数扩展组

初步结果 · 每款 60 题。四款同档，单独比较时 Astra 对 Terra、Flash 的分差有统计支持。人工盲评和真实案例核验待完成。人工评分者参与了标准制定，盲评用于检查评委是否按标准打分。 [PBB 0.5](reports/v0.5.md)

| 模型 | 均分 | 95% 区间 | 名次区间 |
|---|---:|---:|---:|
| Astra 6.3 | **86.9** | 82.5–90.5 | 1 |
| Sol 6.2 | **83.4** | 78.9–87.3 | 2 |
| Terra 6.1 | **78.6** | 73.5–82.8 | 3–4 |
| DeepSeek V4.1-Flash-1214 | **78.1** | 73.4–82.5 | 3–4 |

每个模型独立回答 60 题。题面给出排好的盘，隐去程序的判断。模型交一段回答和一行读盘声明。

| 指标 | 看什么 |
| --- | --- |
| 读盘声明 | 程序逐项核对体用、生克、旺衰等信息。 |
| 过程分 | 匿名评委逐条核对判断依据、取舍和具体处境。读错盘的题最高 40 分。 |
| 结果核验 | 用已知结果的独立案例核对预测，单独报告，不计入过程分。 |

过程分衡量回答与 PBB 评分标准的一致程度，不能换算成预测准确率。[查看测试条件与结果](reports/v0.5.md)

## 合卷成绩 · 每卷 20 题

新增评测统一用三份试卷，API 和网页版每卷都开新对话。上表保留原单题成绩。[评测条件](reports/v0.5.md#web)

| 模型或模式 | 得分 |
| --- | ---: |
| MiniMax M4 High | 78.1 |
| DeepSeek V4-Pro-0813 | 70.9 |
| DeepSeek · 深度思考 | 70.1 |
| 豆包 · 专家 | 64.3 |
| 豆包 · 快速 | 54.6 |
| DeepSeek · 普通 | 52.9 |

## 在本地跑一遍

需要 Node.js 18 或更高版本。在仓库根目录执行以下命令，无需密钥或联网。

```sh
node harness/tracks/meihua/eval.cjs ask --run demo --system demo --provider demo
node harness/tracks/meihua/eval.cjs judge --run demo --provider demo --judge-name demo-judge
node harness/tracks/meihua/eval.cjs report --run demo
```

打开 `runs/demo/report.md` 查看报告。示例用固定答卷演示 10 道公开练习题的流程，分数没有模型比较意义。运行 `npm --prefix harness test` 检查评分程序。

## 资料

- [用 API 或网页版测试自己的模型](docs/practice.md)

- [v0.5 首批比较方案](tracks/meihua/thresholds-v0.5.json) · [统计与复核程序](harness/tracks/meihua/lib/v05.cjs)
- [早期公开练习标准](tracks/meihua/STANDARD.md) · [练习提示词](tracks/meihua/SKILL-web.md) · [练习盘面](tracks/meihua/practice-boards.json)
- [代码许可 MIT](LICENSE) · [内容许可 CC BY 4.0](LICENSE-CONTENT.md)

引用成绩时请同时注明 PBB 版本、模型标识、推理档位和评测批次。不同版本的分数不能直接比较。
