import { completeChat } from './client'
import { aiStatus } from './config'
import { generateAnalysisFigureSvg, redrawAnalyzedFigure } from './figure-pipeline'
import {
  generateAnalyzeRequest,
  generateReanswerRequest,
  generateTagSuggestRequest
} from './prompts'
import {
  extractTag,
  parseQuestionResponse,
  splitKnowledgePoints,
  type ParsedAiQuestion
} from './response-parser'
import { DEFAULT_FIGURE_ALIGN, DEFAULT_FIGURE_SCALE } from '../../shared/figure-scale'
import { normalizeMistakeStatus } from '../../shared/mistake-status'
import type {
  FigureAlign,
  FigureSource,
  QuestionType,
  WrongBookAiDraft
} from '../../shared/types'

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

function toDataUrl(base64: string, mimeType: string): string {
  if (base64.startsWith('data:')) return base64
  return `data:${mimeType};base64,${base64}`
}

function toDraft(
  parsed: ParsedAiQuestion,
  opts: {
    subjectHint?: string | null
    defaultGrade: number
    forceStem?: string
    source: string
    originalImage?: string | null
    hasFigure?: boolean
    figureSvg?: string | null
    figureImage?: string | null
    figureUploadImage?: string | null
    figureSource?: FigureSource
    figureScale?: number
    figureAlign?: FigureAlign
    analysisFigureSvg?: string | null
    /** 调用方可覆盖/合并完整知识点列表 */
    knowledgePoints?: string[]
  }
): WrongBookAiDraft {
  const stem = (opts.forceStem || parsed.questionText || '').trim()
  if (!stem) throw new Error('识别结果缺少题干')

  // 完整列表优先：传入覆盖 > AI 解析；不得折叠成单字符串
  const knowledgePoints =
    opts.knowledgePoints && opts.knowledgePoints.length > 0
      ? opts.knowledgePoints
      : parsed.knowledgePoints

  return {
    stem,
    answerText: parsed.answerText,
    solution: parsed.analysis,
    subjectName: parsed.subject !== '其他' ? parsed.subject : opts.subjectHint || parsed.subject,
    grade: parseGrade(parsed.gradeSemester, opts.defaultGrade),
    type: mapType(parsed.questionType),
    difficulty: mapDifficulty(parsed.difficultyStars),
    knowledgePoints,
    // knowledgeId 在入库时由 knowledgePoints match/create KP leaf 解析；AI 草稿不填
    knowledgeId: undefined,
    source: opts.source,
    wrongAnswerText: parsed.wrongAnswerText || undefined,
    mistakeAnalysis: parsed.mistakeAnalysis || undefined,
    mistakeStatus: normalizeMistakeStatus(parsed.mistakeStatus),
    originalImage: opts.originalImage ?? null,
    hasFigure: opts.hasFigure ?? parsed.hasFigure ?? false,
    figureSvg: opts.figureSvg ?? null,
    figureImage: opts.figureImage ?? null,
    figureUploadImage: opts.figureUploadImage ?? null,
    figureSource: opts.figureSource ?? 'svg',
    figureScale: opts.figureScale ?? DEFAULT_FIGURE_SCALE,
    figureAlign: opts.figureAlign ?? DEFAULT_FIGURE_ALIGN,
    analysisFigureSvg: opts.analysisFigureSvg ?? null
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
  const originalImage = toDataUrl(image.base64, image.mimeType)
  const prompt = generateAnalyzeRequest(input.subjectHint, input.gradeSemester)
  const text = await completeChat({
    system: prompt.system,
    user: prompt.user,
    image: { base64: image.base64, mimeType: image.mimeType },
    userId: input.userId
  })
  const parsed = parseQuestionResponse(text, 'analyze')

  // figure 后处理：crop + SVG redraw + sanitize（失败不影响文字草稿）
  const figure = await redrawAnalyzedFigure({
    hasFigureRaw:
      parsed.hasFigure === true
        ? 'true'
        : parsed.hasFigure === false
          ? 'false'
          : extractTag(text, 'has_figure'),
    figureBoxRaw: parsed.figureBoxRaw,
    imageBase64: image.base64,
    mimeType: image.mimeType,
    questionText: parsed.questionText,
    userId: input.userId
  })

  const analysisFigure = await generateAnalysisFigureSvg({
    questionText: parsed.questionText,
    analysis: parsed.analysis,
    figureSvg: figure.figureSvg,
    userId: input.userId
  })

  return toDraft(parsed, {
    subjectHint: input.subjectHint,
    defaultGrade: input.defaultGrade ?? 1,
    source: '错题AI识图',
    originalImage,
    hasFigure: figure.hasFigure,
    figureSvg: figure.figureSvg,
    figureImage: figure.figureImage,
    figureSource: figure.figureSource,
    analysisFigureSvg: analysisFigure.analysisFigureSvg
  })
}

async function runReanswerCore(input: {
  questionText: string
  subjectHint?: string | null
  gradeSemester?: string | null
  defaultGrade?: number
  userId?: number | null
  source: string
  generateAnalysisFigure?: boolean
  originalImage?: string | null
  hasFigure?: boolean
  figureSvg?: string | null
  figureImage?: string | null
  figureUploadImage?: string | null
  figureSource?: FigureSource
  figureScale?: number
  figureAlign?: FigureAlign
  analysisFigureSvg?: string | null
  knowledgePoints?: string[]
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

  let analysisFigureSvg = input.analysisFigureSvg ?? null
  const shouldGenAnalysis = input.generateAnalysisFigure !== false
  if (shouldGenAnalysis) {
    const analysisFigure = await generateAnalysisFigureSvg({
      questionText,
      analysis: parsed.analysis,
      figureSvg: input.figureSvg,
      userId: input.userId
    })
    analysisFigureSvg = analysisFigure.analysisFigureSvg
  }

  return toDraft(parsed, {
    subjectHint: input.subjectHint,
    defaultGrade: input.defaultGrade ?? 1,
    forceStem: questionText,
    source: input.source,
    originalImage: input.originalImage ?? null,
    hasFigure: input.hasFigure,
    figureSvg: input.figureSvg ?? null,
    figureImage: input.figureImage ?? null,
    figureUploadImage: input.figureUploadImage ?? null,
    figureSource: input.figureSource,
    figureScale: input.figureScale,
    figureAlign: input.figureAlign,
    analysisFigureSvg,
    // 透传完整列表；若调用方未传则用 AI 新产出的完整列表
    knowledgePoints: input.knowledgePoints
  })
}

/** 文字识题/解题（内部走 reanswer 协议） */
export async function analyzeWrongText(input: {
  questionText: string
  subjectHint?: string | null
  gradeSemester?: string | null
  defaultGrade?: number
  userId?: number | null
}): Promise<WrongBookAiDraft> {
  return runReanswerCore({
    ...input,
    source: '错题AI解题',
    generateAnalysisFigure: true
  })
}

/**
 * 根据校正后的题干重新解答。可带回已有原图/配图字段；
 * knowledgePoints 完整列表经 IPC 透传，入库时再 match/create → primary knowledge_id。
 */
export async function reanswerWrongQuestion(input: {
  questionText: string
  subjectHint?: string | null
  gradeSemester?: string | null
  defaultGrade?: number
  userId?: number | null
  generateAnalysisFigure?: boolean
  originalImage?: string | null
  /** 兼容旧校验页字段；等同 originalImage */
  imageBase64?: string | null
  hasFigure?: boolean
  figureSvg?: string | null
  figureImage?: string | null
  figureUploadImage?: string | null
  figureSource?: FigureSource
  figureScale?: number
  figureAlign?: FigureAlign
  analysisFigureSvg?: string | null
  knowledgePoints?: string[]
}): Promise<WrongBookAiDraft> {
  const { imageBase64, originalImage, ...rest } = input
  return runReanswerCore({
    ...rest,
    originalImage: originalImage ?? imageBase64 ?? null,
    source: '错题AI重新解答'
  })
}

/**
 * 仅识别知识点（对齐 WN retag preview）：回填 knowledgePoints，不改答案/解析。
 */
export async function suggestKnowledgeTags(input: {
  questionText: string
  answerText?: string | null
  analysis?: string | null
  subjectHint?: string | null
  gradeSemester?: string | null
  allowedTags?: string[]
  userId?: number | null
}): Promise<{ knowledgePoints: string[] }> {
  const questionText = input.questionText.trim()
  if (!questionText) throw new Error('题干不能为空')

  const prompt = generateTagSuggestRequest({
    questionText,
    answerText: input.answerText,
    analysis: input.analysis,
    subject: input.subjectHint,
    gradeSemester: input.gradeSemester,
    allowedTags: input.allowedTags ?? []
  })
  const text = await completeChat({
    system: prompt.system,
    user: prompt.user,
    userId: input.userId ?? undefined
  })
  const knowledgePoints = splitKnowledgePoints(extractTag(text, 'knowledge_points'))
  if (knowledgePoints.length === 0) {
    throw new Error('未识别到知识点')
  }
  return { knowledgePoints }
}

export { aiStatus }
