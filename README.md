# PBlossom Bench · PBB

[English](README.en.md) · [在线榜单](https://about.pblossom.art/pbb/) · [综合与单项报告](reports/combined.md) · [梅花易数 v0.5 原报告](reports/v0.5.md) · [梅花练习题](tracks/meihua/practice.md) · [梅花评分程序](harness/tracks/meihua)

**给不同模型同一张盘，看它们能否读对、讲清依据、回答眼前的问题。** PBB 目前评测梅花易数和八字。分数衡量回答与评分标准的一致程度，不能换算成预测命中率。

## 综合成绩 · 试测

每项 60 题，各占一半。用表中两个单项分取平均，保留两位小数方便复算。只列两项都已完成的模型和模式。

| 模型或模式 | 梅花易数 | 八字 | 综合 |
| --- | ---: | ---: | ---: |
| GPT-6.3 Astra | 86.9 | 98.0 | **92.45** |
| GPT-6.2 Sol | 83.4 | 95.9 | **89.65** |
| DeepSeek V4.1-Flash-1214 API | 78.1 | 89.5 | **83.80** |
| GPT-6.1 Terra | 78.6 | 86.1 | **82.35** |
| DeepSeek 网页深度思考 | 70.1 | 86.1 | **78.10** |
| DeepSeek V4-Pro-0813 API | 70.9 | 75.1 | **73.00** |
| 豆包专家 | 64.3 | 76.0 | **70.15** |
| DeepSeek 网页普通 | 52.9 | 54.2 | **53.55** |
| 豆包快速 | 54.6 | 26.9 | **40.75** |

MiniMax M4 High 的梅花易数成绩为 78.1，八字尚未完成，暂不列入综合榜。

梅花前期逐题作答，后续与八字均为每卷 20 题。Astra 和 Sol 同时担任评委，可能偏向同系列模型。综合分相近时，现有证据不足以分出高下。[查看单项成绩和评测条件](reports/combined.md)

## 在本地跑一遍梅花易数示例

使用 Node.js 18 或更高版本。在项目目录安装命令行工具后，可以离线跑完 10 道梅花练习题。无需 API 密钥。

```sh
npm install --save-dev @pblossom/bench
npx pbbench demo
```

报告写入当前目录的 `runs/demo/report.md`。运行 `npx pbbench --help` 查看命令。包中只提供公开练习材料，不含正式试卷和模型答卷。按[练习指南](docs/practice.md)操作时，可用 `npx pbbench` 替换 `node harness/tracks/meihua/eval.cjs`。

也可以直接在仓库根目录运行以下三步。

```sh
node harness/tracks/meihua/eval.cjs ask --run demo --system demo --provider demo
node harness/tracks/meihua/eval.cjs judge --run demo --provider demo --judge-name demo-judge
node harness/tracks/meihua/eval.cjs report --run demo
```

打开 `runs/demo/report.md` 查看报告。示例用固定答卷演示 10 道公开练习题的流程，分数没有模型比较意义。运行 `npm --prefix harness test` 检查评分程序。

## 资料

- [用 API 或网页版测试自己的模型（梅花易数）](docs/practice.md)
- [v0.5 首批比较方案](tracks/meihua/thresholds-v0.5.json) · [统计与复核程序](harness/tracks/meihua/lib/v05.cjs)
- [早期公开练习标准](tracks/meihua/STANDARD.md) · [练习提示词](tracks/meihua/SKILL-web.md) · [练习盘面](tracks/meihua/practice-boards.json)
- [代码许可 MIT](LICENSE) · [内容许可 CC BY 4.0](LICENSE-CONTENT.md)

引用成绩时请同时注明 PBB 版本、模型标识、推理档位和评测批次。不同版本的分数不能直接比较。
