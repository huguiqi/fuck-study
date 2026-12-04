/** 与 wrong-notebook prompts/shared.ts 对齐的规则片段 */

export const QUESTION_TYPE_RULES = `填写题目类型，只能是以下 key 之一：single_choice（单选题）、multiple_choice（多选题）、true_false（判断题）、fill_blank（填空题）、calculation（计算题）、solution（解答题）、reading（阅读理解）、cloze（完形填空）、writing（写作）、other（其他）。
若题型不明确，填 other。`

export const DIFFICULTY_STARS_RULES = `请参考《高思学校竞赛数学导引》的星级标准，结合题目所在年级评定难度：
- 1 星：课本基础题。
- 2 星：校内拔高题。
- 3 星：常规奥数/综合应用。
- 4 星：较难综合题。
- 5 星：竞赛压轴。
非数学学科按同样 1~5 级划分。`

/** 识别时定位配图：只给位置，配图由后续请求在裁剪区上单独重绘 */
export const FIGURE_BOX_RULES = `如果 has_figure 为 true，填写配图在整张图片中的位置，格式为 x1,y1,x2,y2：(x1,y1) 为左上角、(x2,y2) 为右下角，坐标按图片宽高归一化到 0~1000（图片左上角为 0,0，右下角为 1000,1000）。框住整个配图及图中的标注文字，不要包含题干和选项文字；有多个配图时框住全部配图。如果 has_figure 为 false，请留空。`

export const DRAFT_FILTER_RULES = `【过滤草稿与思考过程规则】
- question_text 只转录原题本身，必须过滤掉手写草稿、竖式演算、试算、圈画、旁批以及填在横线里的手写答案；已被手写填入的填空处必须还原为空白（____ 或空括号）。
- wrong_answer_text 和 mistake_analysis 只记录正式错误答案或正式解题步骤；仅有草稿时必须留空。`

/** SVG 重绘共用规则（题干配图 / 解析配图） */
export const FIGURE_SVG_RULES = `- 输出一个完整的 <svg> 元素，包含 xmlns="http://www.w3.org/2000/svg" 和 viewBox（建议宽 400~600），不要用 Markdown 代码块包裹。
- 白色背景、黑色线条（stroke="#000"，线宽 1.5~2），需要区分的区域可用浅灰填充；不要使用彩色装饰。
- 按原图比例和相对位置绘制，保留原题印刷标注：顶点字母、数字、长度、角度、单位、箭头和虚线等，文字用 <text>（font-size 14~18）；必须过滤掉人在图上手写的草稿、演算、思考批注、圈画和涂改痕迹。
- 只使用基本图形元素：line、polyline、polygon、rect、circle、ellipse、path、text、g、defs、marker。
- 必须是合法 XML：同一元素的属性不能重复；<line> 只画一条线段，折线用 <polyline points="...">。
- 严禁使用 <image>、<script>、<foreignObject>、外部链接、外部字体或事件属性。`

export const FIGURE_ACCURACY_RULES = `- 箭头方向必须与原图一致：画每个箭头前对照原图确认起点和终点，箭头标记（marker-end）画在终点一端。
- 相连的线段必须共用同一端点坐标；带转折的连线用一条 <polyline> 画完，不要断开或错开。
- 文字标注放在原图中对应的位置，紧挨它所标注的线、箭头或区域，不要与线条重叠。
- 不要增加原图没有的元素，也不要遗漏原图中的线、箭头、虚线和标注。`
