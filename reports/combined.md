# PBB · 双项试测 / Two-track pilot

[中文首页](../README.md) · [English](../README.en.md) · [梅花易数原报告 / Original Meihua report](v0.5.md)

## 综合成绩 / Combined results

每项 60 题，满分 100 分。按服务和模式配对，只纳入两项都完成的模型。综合分取两个单项分各自四舍五入到一位小数后的平均值。保留两位小数方便复算，不代表能分辨这么小的能力差距。

Each track has 60 questions and a maximum score of 100. We match runs by service and mode and require complete results on both tracks. The combined score is the mean of the two displayed one-decimal scores. The second decimal makes the calculation reproducible. It does not indicate measurement precision.

| 模型或模式 / Model or mode | 梅花 / Meihua | 八字 / Bazi | 综合 / Combined |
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

**这些分数衡量回答与各自评分标准的一致程度，不能换算成预测命中率。** 两项考查的内容和评分细则不同，等权平均仅供试测参考。两项均未完成人工校准。Astra 和 Sol 既是参测模型也是评委，匿名评分仍可能偏向同系列模型。

**Scores measure rubric agreement. They do not estimate predictive accuracy.** The tracks assess different skills under different rubrics. Equal weighting is exploratory. Human calibration is pending for both tracks. Astra and Sol took part as both candidates and judges, so anonymizing responses may still leave a bias toward models in the same family.

## 梅花易数 / Meihua Yishu v0.5

同一组 60 题，前四款逐题独立作答，其余每卷 20 题，按 B、C、A 的顺序分别开新会话。两种方式的上下文不同。[原报告的统计比较](v0.5.md)只覆盖逐题组，不能用于合卷或综合排名。

All models received the same 60 questions. The first four rows used a fresh prompt per question. The remaining runs used three fresh sessions with 20 questions each, in the order B, C, A. Context differs across formats. The [original statistical comparisons](v0.5.md) cover only the single-question cohort and cannot establish ranks for the paper runs or combined results.

| 模型或模式 / Model or mode | 得分 / Score | 作答方式 / Format |
| --- | ---: | --- |
| GPT-6.3 Astra | 86.9 | 逐题 / Single |
| GPT-6.2 Sol | 83.4 | 逐题 / Single |
| GPT-6.1 Terra | 78.6 | 逐题 / Single |
| DeepSeek V4.1-Flash-1214 API | 78.1 | 逐题 / Single |
| MiniMax M4 High | 78.1 | 合卷 / Papers |
| DeepSeek V4-Pro-0813 API | 70.9 | 合卷 / Papers |
| DeepSeek · DeepThink (web) | 70.1 | 合卷 / Papers |
| Doubao · Expert | 64.3 | 合卷 / Papers |
| Doubao · Fast | 54.6 | 合卷 / Papers |
| DeepSeek · Standard (web) | 52.9 | 合卷 / Papers |

MiniMax M4 High 的八字未完成，仅列梅花成绩。[合卷测试详情](v0.5.md#web)

MiniMax M4 High has an incomplete Bazi run and appears only in Meihua. [Paper test conditions](v0.5.md#web)

## 八字 / Bazi (Four Pillars)

60 张合成命盘覆盖 20 个主题。所有模型按 B、C、A 顺序作答，每卷 20 题，各开新会话。读盘 30 分，其中三项十神各 6 分，根位 12 分。分析按子平法评分，七项各 10 分，考查盘面依据、解释、限制条件和对具体处境的回应。各列独立四舍五入。

The Bazi pilot covers 20 topics across 60 synthetic charts. Every model worked through papers B, C and A in fresh sessions of 20 questions each. Chart reading awards six points for each of three Ten Gods classifications and 12 for identifying root positions. Seven ten-point criteria assess analysis under the Ziping tradition, including chart evidence, explanation, limitations and relevance to the situation. Each column is rounded independently.

| 模型或模式 / Model or mode | 总分 / 100 | 读盘 Reading / 30 | 分析 Analysis / 70 | 复评题数 / Adjudicated items |
| --- | ---: | ---: | ---: | ---: |
| GPT-6.3 Astra | 98.0 | 29.7 | 68.3 | 1 |
| GPT-6.2 Sol | 95.9 | 29.6 | 66.3 | 1 |
| DeepSeek V4.1-Flash-1214 API | 89.5 | 30.0 | 59.5 | 3 |
| DeepSeek · DeepThink (web) | 86.1 | 30.0 | 56.1 | 1 |
| GPT-6.1 Terra | 86.1 | 29.3 | 56.8 | 0 |
| Doubao · Expert | 76.0 | 29.7 | 46.3 | 3 |
| DeepSeek V4-Pro-0813 API | 75.1 | 22.9 | 52.2 | 4 |
| DeepSeek · Standard (web) | 54.2 | 10.5 | 43.7 | 1 |
| Doubao · Fast | 26.9 | 4.4 | 22.5 | 1 |

两位评委 GPT-6.3 Astra 和 GPT-6.2 Sol 均以 medium 档独立评分，各占一半。若至少三项判断不同，另开 Astra 会话独立裁定。根位按题面要求用年、月、日、时标注。若放宽为允许将地支换算成对应位置，DeepSeek V4-Pro 的八字分会从 75.1 升至 76.7。表中沿用原标准。

GPT-6.3 Astra and GPT-6.2 Sol judged independently at medium reasoning effort with equal weight. Disagreement on at least three criteria triggered adjudication in a fresh Astra session. The rubric requires root positions by year, month, day or hour. Accepting Earthly Branches mapped to those positions would raise DeepSeek V4-Pro’s Bazi score from 75.1 to 76.7. The tables retain the original rule.

## 版本与模式 / Versions and modes

DeepSeek 的两个 API 版本名沿用梅花报告。八字测试接口仅返回服务名 `deepseek-flash` 和 `deepseek-v4-pro`，无法据此确认日期版本。网页模式分开计分，后台版本可能变化。

DeepSeek API labels follow the Meihua report. The Bazi API responses identified only `deepseek-flash` and `deepseek-v4-pro`, leaving the dated versions unverified. Each web mode is scored separately. Its underlying model may change between runs.
