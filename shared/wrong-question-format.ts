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
