/**
 * wrong-notebook 交换 JSON v1 的精简解析（纯函数，无框架依赖）。
 * 兼容：format/version 信封、{ questions }、纯数组；字段别名 text/stem 等。
 * CSV / Markdown 由 wrong-import-parse 调度，不得改动本文件 JSON 语义。
 */

export const WRONG_NOTEBOOK_FORMAT = 'wrong-notebook-questions' as const
export const WRONG_NOTEBOOK_VERSION = 1
export const MAX_WRONG_IMPORT_QUESTIONS = 5000
export const MAX_WRONG_IMPORT_TEXT = 20000
export const MAX_WRONG_IMPORT_ANALYSIS = 50000
/** 单题图片数量上限（对齐 WN） */
export const MAX_WRONG_IMPORT_IMAGES = 10
/** 单张图片 dataUrl 长度上限（约 5MB base64 文本） */
export const MAX_WRONG_IMPORT_IMAGE_DATA_URL = 5 * 1024 * 1024
/** 配图 SVG 长度上限（宽松） */
export const MAX_WRONG_IMPORT_FIGURE_SVG = 500_000

/** 调用方可显式指定；xlsx/docx 留给 U3，本切片会报未支持 */
export type WrongImportFormatHint = 'json' | 'csv' | 'md' | 'xlsx' | 'docx'

export type WrongImportDetectedFormat =
  | 'wrong-notebook-v1'
  | 'questions-array'
  | 'plain-array'
  | 'json'
  | 'csv'
  | 'markdown'
  | 'md'
  | 'xlsx'
  | 'docx'

export type WrongImportFigureSource = 'svg' | 'image' | 'upload'

export interface WrongImportImage {
  dataUrl: string
  alt?: string
}

export interface WrongImportDraft {
  stem: string
  answer?: string
  solution?: string
  subject?: string
  gradeSemester?: string
  source?: string
  questionType?: string
  difficultyStars?: number
  knowledgePoints?: string[]
  /** 交换 JSON images[]；多图由 UI/合成层纵向合成 originalImage */
  images?: WrongImportImage[]
  figureSvg?: string
  figureImage?: string
  figureSource?: WrongImportFigureSource
}

export interface WrongImportParseResult {
  format: WrongImportDetectedFormat
  warnings: string[]
  questions: WrongImportDraft[]
  errors: { index: number; message: string }[]
}

function optionalString(value: unknown, max: number): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  if (!trimmed) return undefined
  return trimmed.length > max ? trimmed.slice(0, max) : trimmed
}

function normalizeKnowledge(value: unknown): string[] | undefined {
  if (value === undefined || value === null || value === '') return undefined
  const raw: unknown[] = typeof value === 'string'
    ? value.split(/[、，,;；]/)
    : Array.isArray(value)
      ? value
      : []
  const points = raw
    .map((item) => (typeof item === 'string' ? item.trim() : ''))
    .filter(Boolean)
    .map((item) => item.slice(0, 200))
    .slice(0, 100)
  return points.length > 0 ? points : undefined
}

function normalizeStars(value: unknown): number | undefined {
  if (value === undefined || value === null || value === '') return undefined
  const num = typeof value === 'number' ? value : Number(String(value).trim())
  if (!Number.isInteger(num) || num < 1 || num > 5) return undefined
  return num
}

const IMAGE_DATA_URL_PATTERN = /^data:image\/(png|jpeg|webp);base64,/i

function normalizeImages(
  value: unknown,
  index: number
): { images: WrongImportImage[] } | { error: string } {
  if (value === undefined || value === null) return { images: [] }
  if (!Array.isArray(value)) return { error: `第 ${index + 1} 题：images 不是数组` }
  const images: WrongImportImage[] = []
  for (let i = 0; i < value.length && images.length < MAX_WRONG_IMPORT_IMAGES; i++) {
    const item = value[i]
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return { error: `第 ${index + 1} 题：images[${i}] 结构不正确` }
    }
    const row = item as Record<string, unknown>
    const dataUrl = typeof row.dataUrl === 'string' ? row.dataUrl.trim() : ''
    if (!dataUrl) continue
    if (!IMAGE_DATA_URL_PATTERN.test(dataUrl)) {
      return { error: `第 ${index + 1} 题：images[${i}] 仅支持 png/jpeg/webp data URL` }
    }
    if (dataUrl.length > MAX_WRONG_IMPORT_IMAGE_DATA_URL) {
      return { error: `第 ${index + 1} 题：images[${i}] 过大` }
    }
    const alt = optionalString(row.alt, 200)
    images.push(alt ? { dataUrl, alt } : { dataUrl })
  }
  return { images }
}

function normalizeFigureFields(
  row: Record<string, unknown>,
  index: number
):
  | { figureSvg?: string; figureImage?: string; figureSource?: WrongImportFigureSource }
  | { error: string } {
  const out: {
    figureSvg?: string
    figureImage?: string
    figureSource?: WrongImportFigureSource
  } = {}

  const figureSvg = optionalString(row.figureSvg, MAX_WRONG_IMPORT_FIGURE_SVG)
  if (figureSvg) out.figureSvg = figureSvg

  const figureImage = optionalString(row.figureImage, MAX_WRONG_IMPORT_IMAGE_DATA_URL)
  if (figureImage) {
    if (!IMAGE_DATA_URL_PATTERN.test(figureImage)) {
      return { error: `第 ${index + 1} 题：figureImage 仅支持 png/jpeg/webp data URL` }
    }
    out.figureImage = figureImage
  }

  const rawSource = row.figureSource
  if (rawSource === 'svg' || rawSource === 'image' || rawSource === 'upload') {
    // 交换格式 upload 导出时常映射为 image；入库仍保留 upload 语义供 UI
    out.figureSource = rawSource
  } else if (rawSource !== undefined && rawSource !== null && rawSource !== '') {
    return { error: `第 ${index + 1} 题：figureSource 无效` }
  }

  return out
}

function normalizeOne(raw: unknown, index: number): { draft: WrongImportDraft } | { error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { error: `第 ${index + 1} 题：结构不是对象` }
  }
  const row = raw as Record<string, unknown>
  const stem =
    optionalString(row.text, MAX_WRONG_IMPORT_TEXT) ??
    optionalString(row.stem, MAX_WRONG_IMPORT_TEXT) ??
    optionalString(row.questionText, MAX_WRONG_IMPORT_TEXT)
  if (!stem) return { error: `第 ${index + 1} 题：题干为空` }

  const draft: WrongImportDraft = { stem }
  const answer =
    optionalString(row.answer, MAX_WRONG_IMPORT_TEXT) ??
    optionalString(row.answerText, MAX_WRONG_IMPORT_TEXT)
  if (answer) draft.answer = answer

  const solution =
    optionalString(row.analysis, MAX_WRONG_IMPORT_ANALYSIS) ??
    optionalString(row.solution, MAX_WRONG_IMPORT_ANALYSIS)
  if (solution) draft.solution = solution

  const subject = optionalString(row.subject, 100) ?? optionalString(row.subjectName, 100)
  if (subject) draft.subject = subject

  const gradeSemester =
    optionalString(row.gradeSemester, 100) ??
    (row.grade !== undefined && row.grade !== null ? String(row.grade).trim() : undefined)
  if (gradeSemester) draft.gradeSemester = gradeSemester

  const source = optionalString(row.source, 200)
  if (source) draft.source = source

  const questionType =
    optionalString(row.questionType, 100) ?? optionalString(row.type, 100)
  if (questionType) draft.questionType = questionType

  const stars = normalizeStars(row.difficultyStars ?? row.difficulty)
  if (stars !== undefined) draft.difficultyStars = stars

  const knowledge = normalizeKnowledge(row.knowledgePoints ?? row.knowledge)
  if (knowledge) draft.knowledgePoints = knowledge

  const imagesResult = normalizeImages(row.images, index)
  if ('error' in imagesResult) return imagesResult
  if (imagesResult.images.length > 0) draft.images = imagesResult.images

  const figureResult = normalizeFigureFields(row, index)
  if ('error' in figureResult) return figureResult
  if (figureResult.figureSvg) draft.figureSvg = figureResult.figureSvg
  if (figureResult.figureImage) draft.figureImage = figureResult.figureImage
  if (figureResult.figureSource) draft.figureSource = figureResult.figureSource

  return { draft }
}

function extractList(parsed: unknown): {
  list: unknown[]
  format: WrongImportParseResult['format']
  warnings: string[]
} {
  const warnings: string[] = []
  if (Array.isArray(parsed)) {
    return { list: parsed, format: 'plain-array', warnings }
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('JSON 结构不正确：需要数组或对象')
  }
  const obj = parsed as Record<string, unknown>
  if (!Array.isArray(obj.questions)) {
    throw new Error('JSON 结构不正确：应为数组或 { questions: [...] }')
  }

  if (obj.format === WRONG_NOTEBOOK_FORMAT) {
    if (obj.version !== WRONG_NOTEBOOK_VERSION) {
      warnings.push(
        obj.version === undefined
          ? '缺少 version，按 v1 宽松解析'
          : `version=${String(obj.version)}，按 v1 宽松解析`
      )
    }
    return { list: obj.questions, format: 'wrong-notebook-v1', warnings }
  }

  if (obj.format !== undefined) {
    warnings.push(`未知 format=${String(obj.format)}，按 questions 数组解析`)
  } else {
    warnings.push('缺少 format，按 questions 数组解析')
  }
  return { list: obj.questions, format: 'questions-array', warnings }
}

/** 解析错题导入 JSON 文本（不落库）。保持 wrong-notebook-questions v1 / 数组别名兼容。 */
export function parseWrongImportJson(raw: string): WrongImportParseResult {
  const trimmed = raw.trim()
  if (!trimmed) throw new Error('文件内容为空')

  let parsed: unknown
  try {
    parsed = JSON.parse(trimmed)
  } catch {
    throw new Error('JSON 解析失败')
  }

  const { list, format, warnings } = extractList(parsed)
  const questions: WrongImportDraft[] = []
  const errors: { index: number; message: string }[] = []

  const limited = list.slice(0, MAX_WRONG_IMPORT_QUESTIONS)
  if (list.length > MAX_WRONG_IMPORT_QUESTIONS) {
    warnings.push(`题目超过 ${MAX_WRONG_IMPORT_QUESTIONS} 道，已截断`)
  }

  limited.forEach((item, index) => {
    const result = normalizeOne(item, index)
    if ('error' in result) errors.push({ index, message: result.error })
    else questions.push(result.draft)
  })

  if (questions.length === 0) {
    throw new Error(errors[0]?.message || '没有解析到有效题目')
  }

  return { format, warnings, questions, errors }
}
