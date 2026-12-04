import { completeChat } from './client'
import { aiStatus } from './config'
import { generateAnalyzeRequest, generateReanswerRequest } from './prompts'
import { parseQuestionResponse, type ParsedAiQuestion } from './response-parser'
import type { QuestionType, WrongBookAiDraft } from '../../shared/types'

const TYPE_MAP: Record<string, QuestionType> = {
  single_choice: 'single',
  multiple_choice: 'multiple',
  true_false: 'judge',
  fill_blank: 'fill',
  calculation: 'calculation',
  solution: 'short_answer',
  reading: 'short_answer',
  cloze: 'cloze',
  writing: 'short_answer',
  other: 'short_answer',
  single: 'single',
  multiple: 'multiple',
  judge: 'judge',
  fill: 'fill',
  short_answer: 'short_answer'
}

const CN_GRADE: Record<string, number> = {
  一: 1,
  二: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
  十: 10,
  十一: 11,
  十二: 12
}

function mapDifficulty(stars?: number): number {
  if (!stars) return 2
  if (stars <= 2) return 1
  if (stars === 3) return 2
  return 3
}

function mapType(raw?: string): QuestionType {
  if (!raw) return 'short_answer'
  const key = raw.trim()
  return TYPE_MAP[key] ?? TYPE_MAP[key.toLowerCase()] ?? 'short_answer'
}

function parseGrade(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback
  const text = raw.trim()
  if (/^\d{1,2}$/.test(text)) {
    const num = Number(text)
    return num >= 1 && num <= 12 ? num : fallback
  }
  const digit = text.match(/(\d{1,2})\s*年级/)
  if (digit) {
    const num = Number(digit[1])
    return num >= 1 && num <= 12 ? num : fallback
  }
  const cn = text.match(/([一二三四五六七八九十]{1,3})\s*年级/)
  if (cn && CN_GRADE[cn[1]]) return CN_GRADE[cn[1]]
  return fallback
}

function ensureConfigured(userId?: number | null): void {
  const status = aiStatus(userId)
  if (!status.configured) {
    throw new Error(status.hint || 'AI 未配置')
  }
}

function toDraft(
  parsed: ParsedAiQuestion,
  opts: {
    subjectHint?: string | null
    defaultGrade: number
    forceStem?: string
    source: string
  }
): WrongBookAiDraft {
  const stem = (opts.forceStem || parsed.questionText || '').trim()
  if (!stem) throw new Error('识别结果缺少题干')

  return {
    stem,
    answerText: parsed.answerText,
    solution: parsed.analysis,
    subjectName: parsed.subject !== '其他' ? parsed.subject : opts.subjectHint || parsed.subject,
    grade: parseGrade(parsed.gradeSemester, opts.defaultGrade),
    type: mapType(parsed.questionType),
    difficulty: mapDifficulty(parsed.difficultyStars),
    knowledgePoints: parsed.knowledgePoints,
    source: opts.source,
    wrongAnswerText: parsed.wrongAnswerText || undefined,
    mistakeAnalysis: parsed.mistakeAnalysis || undefined
  }
}

function parseDataUrl(imageBase64: string): { base64: string; mimeType: string } {
  const match = imageBase64.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/)
  if (match) return { mimeType: match[1], base64: match[2] }
  if (/^[A-Za-z0-9+/=\s]+$/.test(imageBase64) && imageBase64.replace(/\s/g, '').length > 100) {
    return { mimeType: 'image/jpeg', base64: imageBase64.replace(/\s/g, '') }
  }
  throw new Error('图片须为 data:image/(jpeg|png|webp);base64,... 或裸 base64')
}

export async function analyzeWrongImage(input: {
  imageBase64: string
  subjectHint?: string | null
  gradeSemester?: string | null
  defaultGrade?: number
  userId?: number | null
}): Promise<WrongBookAiDraft> {
  ensureConfigured(input.userId)
  const image = parseDataUrl(input.imageBase64)
  const prompt = generateAnalyzeRequest(input.subjectHint, input.gradeSemester)
  const text = await completeChat({
    system: prompt.system,
    user: prompt.user,
    image: { base64: image.base64, mimeType: image.mimeType },
    userId: input.userId
  })
  const parsed = parseQuestionResponse(text, 'analyze')
  const draft = toDraft(parsed, {
    subjectHint: input.subjectHint,
    defaultGrade: input.defaultGrade ?? 1,
    source: '错题AI识图'
  })
  const hasFigureRaw = (text.match(/<has_figure>\s*(true|false)\s*<\/has_figure>/i)?.[1] || '').toLowerCase()
  // 默认保留整题原图（figure 流水线由 P0 补齐；校验 UI 可先预览原图）
  return {
    ...draft,
    originalImageUrl: input.imageBase64.startsWith('data:')
      ? input.imageBase64
      : `data:${image.mimeType};base64,${image.base64}`,
    hasFigure: hasFigureRaw === 'true'
  }
}

export async function analyzeWrongText(input: {
  questionText: string
  subjectHint?: string | null
  gradeSemester?: string | null
  defaultGrade?: number
  userId?: number | null
}): Promise<WrongBookAiDraft> {
  ensureConfigured(input.userId)
  const questionText = input.questionText.trim()
  if (!questionText) throw new Error('题干不能为空')
  if (questionText.length > 20000) throw new Error('题干过长')

  const prompt = generateReanswerRequest(questionText, input.subjectHint, input.gradeSemester)
  const text = await completeChat({
    system: prompt.system,
    user: prompt.user,
    userId: input.userId
  })
  const parsed = parseQuestionResponse(text, 'reanswer')
  return toDraft(parsed, {
    subjectHint: input.subjectHint,
    defaultGrade: input.defaultGrade ?? 1,
    forceStem: questionText,
    source: '错题AI解题'
  })
}

/**
 * 校验页「重新解答」：按校正后题干重跑 reanswer。
 * 可选附带原图（当前主进程文本链路可忽略；保留字段对齐 WN）。
 */
export async function reanswerWrongQuestion(input: {
  questionText: string
  subjectHint?: string | null
  gradeSemester?: string | null
  defaultGrade?: number
  userId?: number | null
  imageBase64?: string | null
}): Promise<WrongBookAiDraft> {
  const draft = await analyzeWrongText(input)
  return {
    ...draft,
    source: draft.source || '错题AI重新解答',
    // 保留调用方原图，便于校验页预览不丢
    originalImageUrl: input.imageBase64?.startsWith('data:') ? input.imageBase64 : draft.originalImageUrl
  }
}

export { aiStatus }
