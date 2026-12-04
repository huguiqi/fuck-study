/**
 * 精简自 wrong-notebook `response-parser.ts`：XML 标签抽取 + 关键字段校验。
 */

export interface ParsedAiQuestion {
  questionText: string
  answerText: string
  analysis: string
  subject: string
  /** 完整知识点列表（≡ WN tags）；入库时 match/create 叶子 → 主 knowledge_id */
  knowledgePoints: string[]
  wrongAnswerText: string
  mistakeAnalysis: string
  mistakeStatus: string
  difficultyStars?: number
  questionType?: string
  gradeSemester?: string
  requiresImage?: boolean
  hasFigure?: boolean
  /** 原始 figure_box 文本，供后处理裁剪 */
  figureBoxRaw?: string | null
}

function stripThinkingTags(text: string): string {
  return text
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/<thinking>[\s\S]*?<\/thinking>/gi, '')
}

export function extractTag(text: string, tagName: string): string | null {
  const cleaned = stripThinkingTags(text)
  const startTag = `<${tagName}>`
  const endTag = `</${tagName}>`
  const startIndex = cleaned.indexOf(startTag)
  if (startIndex === -1) return null

  const contentStartIndex = startIndex + startTag.length
  const endIndex = cleaned.lastIndexOf(endTag)
  if (endIndex === -1 && tagName === 'analysis') {
    return cleaned.substring(contentStartIndex).trim()
  }
  if (endIndex === -1 || contentStartIndex >= endIndex) return null
  return cleaned.substring(contentStartIndex, endIndex).trim()
}

export function splitKnowledgePoints(raw: string | null | undefined): string[] {
  return (raw || '')
    .split(/[,，\n]/)
    .map((item) => item.trim())
    .filter((item) => item.length > 0)
    .slice(0, 20)
}

function stripDottedQuestionNumber(text: string): string {
  return text.replace(/^\s*\d{1,3}[.、．]\s*/, '')
}

function parseDifficultyStars(raw: string | null): number | undefined {
  if (!raw) return undefined
  const num = Number(raw.trim())
  if (!Number.isInteger(num) || num < 1 || num > 5) return undefined
  return num
}

function parseBoolTag(raw: string | null | undefined): boolean | undefined {
  if (raw == null) return undefined
  const v = raw.trim().toLowerCase()
  if (v === 'true') return true
  if (v === 'false') return false
  return undefined
}

const VALID_SUBJECTS = [
  '数学',
  '科学',
  '物理',
  '化学',
  '生物',
  '英语',
  '语文',
  '历史',
  '地理',
  '政治',
  '其他'
] as const

/** 图片识别 / 文字重解共用：要求 answer_text + analysis；analyze 另需 question_text */
export function parseQuestionResponse(
  text: string,
  mode: 'analyze' | 'reanswer'
): ParsedAiQuestion {
  const rawQuestionText = extractTag(text, 'question_text')
  const questionText = rawQuestionText ? stripDottedQuestionNumber(rawQuestionText) : null
  const answerText = extractTag(text, 'answer_text')
  const analysis = extractTag(text, 'analysis')

  if (mode === 'analyze' && (!questionText || !answerText || !analysis)) {
    throw new Error(
      'Invalid AI response: Missing critical XML tags (<question_text>, <answer_text>, or <analysis>)'
    )
  }
  if (mode === 'reanswer' && (!answerText || !analysis)) {
    throw new Error('Invalid AI response: Missing critical XML tags (<answer_text> or <analysis>)')
  }

  const subjectRaw = extractTag(text, 'subject')
  let subject = '其他'
  if (subjectRaw && (VALID_SUBJECTS as readonly string[]).includes(subjectRaw)) {
    subject = subjectRaw
  }

  const mistakeStatusRaw = (extractTag(text, 'mistake_status') || 'unknown').trim()
  const mistakeStatus = ['wrong_attempt', 'not_attempted', 'unknown'].includes(mistakeStatusRaw)
    ? mistakeStatusRaw
    : 'unknown'

  return {
    questionText: questionText || '',
    answerText: answerText || '',
    analysis: analysis || '',
    subject,
    knowledgePoints: splitKnowledgePoints(extractTag(text, 'knowledge_points')),
    wrongAnswerText: extractTag(text, 'wrong_answer_text') || '',
    mistakeAnalysis: extractTag(text, 'mistake_analysis') || '',
    mistakeStatus,
    difficultyStars: parseDifficultyStars(extractTag(text, 'difficulty_stars')),
    questionType: extractTag(text, 'question_type') || undefined,
    gradeSemester: extractTag(text, 'grade_semester') || undefined,
    requiresImage: parseBoolTag(extractTag(text, 'requires_image')),
    hasFigure: parseBoolTag(extractTag(text, 'has_figure')),
    figureBoxRaw: mode === 'analyze' ? extractTag(text, 'figure_box') : null
  }
}
