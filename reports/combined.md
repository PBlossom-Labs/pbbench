# PBB v0.5.3 · 综合成绩 / Results

[中文](../README.md) · [English](../README.en.md) · [在线榜单 / Leaderboard](https://about.pblossom.art/pbb/)

| 模型 | 思考档位或模式 | 梅花 | 八字 | 综合 |
| --- | --- | ---: | ---: | ---: |
| GPT-6.3 Astra | 高思考 | 88.0 | 94.1 | **91.1** |
| GPT-6.2 Sol | 高思考 | 85.7 | 90.3 | **88.0** |
| DeepSeek V4.1-Flash-1214 API | 高思考 | 76.1 | 79.4 | **77.8** |
| GPT-6.1 Terra | 高思考 | 74.7 | 76.2 | **75.5** |
| 豆包 2.2 Turbo¹ | 中思考 | 69.7 | 77.8 | **73.8** |
| MiniMax M4 | 高思考 | 78.1 | 68.4 | **73.3** |
| DeepSeek 网页版 | 深度思考 | 70.1 | 73.0 | **71.6** |
| DeepSeek V4-Pro-0813 API | 高思考 | 70.9 | 70.3 | **70.6** |
| DeepSeek 网页版 | 普通 | 52.9 | 44.0 | **48.5** |
| 豆包 | 快速 | 54.6 | 28.4 | **41.5** |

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

¹ 豆包 2.2 Turbo 的型号和中思考档位依据提交者提供的信息，未独立核验。网页模式按界面名称记录，实际后端版本未知。DeepSeek 网页普通模式的八字 A 卷缺少结束标记，20 道题的字段齐全，按原文评分。

¹ The submitter identified Doubao 2.2 Turbo and its Medium setting. We could not independently verify that session. Web modes refer to the visible controls, not a confirmed backend version. DeepSeek Standard omitted the end marker on Bazi paper A. All 20 responses were complete and scored as submitted.

MiniMax Code 网页显示 M4 high。梅花沿用 2026-12-21 同档位完整成绩，八字于 2026-12-25 完成新版三卷。后端版本与联网状态未独立核实。

MiniMax Code displayed M4 high. We reused the complete Meihua results from December 21, 2026, at the same setting. M4 completed all three revised Bazi papers on December 25. The backend version and web access settings were not independently verified.

## 试卷与计分 / Method

每科分三卷，每卷 20 题，分别在独立会话作答。梅花沿用冻结题目与评分规则，复用同一模型和模式的完整合卷答卷。Terra 补测合卷，Flash 的已有合卷按正式标准重新双评。八字重写了全部 60 题的情境、问题和分析评分标准，全部使用新版答卷。两版差异不能直接归因于模型能力变化。

Each track uses three independent sessions of 20 questions. We retained matching full-paper Meihua submissions because the questions and rubric were unchanged. Terra took the batched test for this edition. Flash’s existing papers received a fresh dual review. All Bazi submissions use revised scenarios, questions and analysis criteria. Changes across editions cannot isolate changes in model performance.

两科分别取 60 题均分，四舍五入到一位小数，再取两科平均值。综合分按两科平均值排序，显示一位小数。分数衡量回答与评分规则的符合程度，不能用来推算现实预测命中率。

We round each 60-question mean to one decimal before averaging the two tracks. The leaderboard sorts by that average and displays one decimal. Scores measure rubric agreement, not real-world predictive accuracy.

GPT-6.3 Astra 和 GPT-6.2 Sol 均使用 medium 独立匿名评分，可能存在同系列偏好。梅花逐项盲裁分歧。八字读盘占 30 分，分析占 70 分。分析的七项判断中，若至少三项有分歧，由独立的 Astra 会话重新裁定，否则取两位评委的平均分。

GPT-6.3 Astra and GPT-6.2 Sol judged anonymized answers independently at medium effort. They may favor related models. Meihua disagreements were resolved item by item. Bazi assigns 30 points to chart reading and 70 to analysis. A fresh Astra session adjudicated answers with disagreements on at least three of seven analysis criteria. Otherwise we averaged both judgments.

## 八字明细 / Bazi breakdown

| 模型与模式 / Model and mode | 读盘 / 30 | 分析 / 70 | 复核题数 / Reviews |
| --- | ---: | ---: | ---: |
| GPT-6.3 Astra · High | 30.0 | 64.1 | 0 |
| GPT-6.2 Sol · High | 29.8 | 60.5 | 0 |
| DeepSeek V4.1-Flash-1214 API · High | 30.0 | 49.4 | 2 |
| GPT-6.1 Terra · High | 29.4 | 46.8 | 4 |
| Doubao 2.2 Turbo¹ · Medium | 29.2 | 48.6 | 2 |
| DeepSeek Web · DeepThink | 29.8 | 43.2 | 3 |
| DeepSeek V4-Pro-0813 API · High | 30.0 | 40.3 | 6 |
| MiniMax M4 · High | 29.3 | 39.1 | 7 |
| DeepSeek Web · Standard | 10.0 | 34.0 | 5 |
| Doubao · Fast | 7.1 | 21.3 | 1 |

分项独立取整，合计可能相差 0.1 分。 / Components are rounded independently and may differ from the total by 0.1.

[历史梅花报告 / Previous Meihua report](v0.5.md)
