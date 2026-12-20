# PBlossom Bench · PBB

[English](README.en.md) · [v0.5 评测说明](reports/v0.5.md) · [公开练习题](tracks/meihua/practice.md) · [评分程序](harness/tracks/meihua)

**给不同模型同一张盘，看它们能否读对、讲清依据、回答眼前的问题。**

比如，问的是「押金能全退吗」，回答「有机会拿回钱」漏掉了最关键的「全」字。PBB 把这类差别写成逐题评分点。评委要给分，就得指出回答中哪句话做到了。

## v0.5 · 梅花易数

[完整评测报告](reports/v0.5.md) · 每个模型独立回答 60 题，两位评委均使用 Medium。专业分析分满分 100。

| 模型 | Astra 评分 | Sol 评分 | 裁定后 |
| --- | ---: | ---: | ---: |
| Astra 6.3 | 86.9 | 84.7 | **86.9** |
| Sol 6.2 | 83.3 | 82.4 | **83.4** |
| Terra 6.1 | 80.5 | 76.9 | **78.6** |
| DeepSeek Flash | 78.4 | 77.5 | **78.1** |

每个模型独立回答 60 题。题面给出排好的盘，隐去程序的判断。模型交一段回答和一行读盘声明。

| 指标 | 看什么 |
| --- | --- |
| 读盘声明 | 程序逐项核对体用、生克、旺衰等信息。 |
| 过程分 | 匿名评委逐条核对判断依据、取舍和具体处境。读错盘的题最高 40 分。 |
| 结果核验 | 用已知结果的独立案例核对预测，单独报告，不计入过程分。 |

过程分衡量回答与 PBB 评分标准的一致程度，不能换算成预测准确率。[查看测试条件与结果](reports/v0.5.md)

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
