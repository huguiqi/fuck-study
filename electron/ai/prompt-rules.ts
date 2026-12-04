/** 与 wrong-notebook prompts/shared.ts 对齐的规则片段（可 copy） */

export const QUESTION_TYPE_RULES = `填写题目类型，只能是以下 key 之一：single_choice（单选题）、multiple_choice（多选题）、true_false（判断题）、fill_blank（填空题）、calculation（计算题）、solution（解答题）、reading（阅读理解）、cloze（完形填空）、writing（写作）、other（其他）。
若题型不明确，填 other。`

export const DIFFICULTY_STARS_RULES = `请参考《高思学校竞赛数学导引》的星级标准，结合题目所在年级评定难度：
- 1 星：课本基础题。
- 2 星：校内拔高题。
- 3 星：常规奥数/综合应用。
- 4 星：较难综合题。
- 5 星：竞赛压轴。
非数学学科按同样 1~5 级划分。`

export const FIGURE_BOX_RULES = `如果 has_figure 为 true，填写配图位置 x1,y1,x2,y2（坐标按图片宽高归一化到 0~1000）。无配图则留空。`

export const DRAFT_FILTER_RULES = `【过滤草稿与思考过程规则】
- question_text 只转录原题本身，必须过滤掉手写草稿、竖式演算、试算、圈画、旁批以及填在横线里的手写答案；已被手写填入的填空处必须还原为空白（____ 或空括号）。
- wrong_answer_text 和 mistake_analysis 只记录正式错误答案或正式解题步骤；仅有草稿时必须留空。`
