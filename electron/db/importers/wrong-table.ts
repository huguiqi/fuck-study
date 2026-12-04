/**
 * Table rows → WrongImportDraft[] (shared by XLSX; U2 CSV can reuse).
 * Column aliases aligned with wrong-notebook table parser + fuck-study admin import.
 */
import {
  MAX_WRONG_IMPORT_QUESTIONS,
  type WrongImportDraft,
  type WrongImportParseResult
} from '../../../shared/wrong-question-format'

type ColumnField =
  | 'text'
  | 'answer'
  | 'analysis'
  | 'knowledgePoints'
  | 'difficultyStars'
  | 'subject'
  | 'gradeSemester'
  | 'source'
  | 'questionType'
  | 'unknown'

const OPTION_PREFIX = 'option_'
const OPTION_LABELS = ['A', 'B', 'C', 'D', 'E', 'F'] as const

function normalizeColumnName(raw: string): string {
  let s = raw.trim().toLowerCase()
  s = s.replace(/\u3000/g, '')
  s = s.replace(/[Ａ-Ｚａ-ｚ０-９]/g, (ch) => {
    const code = ch.charCodeAt(0)
    if (code >= 0xff01 && code <= 0xff5e) return String.fromCharCode(code - 0xfee0)
    return ch
  })
  return s.replace(/[\s\u3000]+/g, '')
}

const COLUMN_ALIAS_MAP: Record<string, ColumnField> = {
  题干: 'text',
  题目: 'text',
  题目内容: 'text',
  题目文本: 'text',
  question: 'text',
  text: 'text',
  stem: 'text',
  答案: 'answer',
  参考答案: 'answer',
  正确答案: 'answer',
  answer: 'answer',
  解析: 'analysis',
  答案解析: 'analysis',
  分析: 'analysis',
  详解: 'analysis',
  analysis: 'analysis',
  explanation: 'analysis',
  solution: 'analysis',
  知识点: 'knowledgePoints',
  考点: 'knowledgePoints',
  knowledge: 'knowledgePoints',
  knowledgepoints: 'knowledgePoints',
  tags: 'knowledgePoints',
  难度: 'difficultyStars',
  难度星级: 'difficultyStars',
  difficulty: 'difficultyStars',
  difficultystars: 'difficultyStars',
  学科: 'subject',
  科目: 'subject',
  subject: 'subject',
  年级: 'gradeSemester',
  年级学期: 'gradeSemester',
  grade: 'gradeSemester',
  gradesemester: 'gradeSemester',
  来源: 'source',
  出处: 'source',
  source: 'source',
  题型: 'questionType',
  type: 'questionType',
  questiontype: 'questionType'
}

interface ColumnMapping {
  field: ColumnField | `option_${number}`
  rawName: string
}

function matchOptionColumn(normalized: string): number | null {
  const prefixMatch = normalized.match(/^(?:选项|选择|choice|option)([a-f])$/)
  if (prefixMatch) {
    return OPTION_LABELS.indexOf(prefixMatch[1].toUpperCase() as (typeof OPTION_LABELS)[number])
  }
  if (/^[a-f]$/.test(normalized)) {
    return OPTION_LABELS.indexOf(normalized.toUpperCase() as (typeof OPTION_LABELS)[number])
  }
  return null
}

function buildColumnMapping(headerRow: string[]): ColumnMapping[] | null {
  const mapping: ColumnMapping[] = []
  let hasTextColumn = false

  for (const rawCell of headerRow) {
    const cell = String(rawCell)
    const normalized = normalizeColumnName(cell)
    if (!normalized) continue

    const field = COLUMN_ALIAS_MAP[normalized]
    if (field) {
      if (field === 'text') hasTextColumn = true
      mapping.push({ field, rawName: cell })
      continue
    }

    const optionIdx = matchOptionColumn(normalized)
    if (optionIdx !== null && optionIdx < OPTION_LABELS.length) {
      mapping.push({ field: `${OPTION_PREFIX}${optionIdx}`, rawName: cell })
      continue
    }

    mapping.push({ field: 'unknown', rawName: cell })
  }

  return hasTextColumn ? mapping : null
}

export function cellToString(value: unknown): string {
  if (value === null || value === undefined) return ''
  if (typeof value === 'string') return value
  if (typeof value === 'number') {
    if (Number.isInteger(value)) return String(value)
    return String(value)
  }
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE'
  if (value instanceof Date) return value.toISOString().slice(0, 10)
  return String(value)
}

function parseDifficultyStars(raw: string): number | undefined {
  const s = raw.trim()
  if (!s) return undefined
  const starMatch = s.match(/^([★☆]+)$/)
  if (starMatch) {
    const full = starMatch[1].split('').filter((c) => c === '★').length
    return full >= 1 && full <= 5 ? full : undefined
  }
  const num = Number(s)
  if (!Number.isNaN(num) && Number.isInteger(num) && num >= 1 && num <= 5) return num
  const difficultyMap: Record<string, number> = {
    易: 1,
    较易: 2,
    容易: 1,
    中等: 3,
    中: 3,
    较难: 4,
    难: 5,
    困难: 5
  }
  return difficultyMap[s]
}

function extractField(
  mapping: ColumnMapping[],
  row: unknown[],
  field: ColumnField
): string {
  for (let i = 0; i < mapping.length; i++) {
    if (mapping[i].field === field) return cellToString(row[i]).trim()
  }
  return ''
}

function extractOptions(mapping: ColumnMapping[], row: unknown[]): string[] {
  const options: string[] = []
  for (let i = 0; i < mapping.length; i++) {
    const field = mapping[i].field
    if (typeof field === 'string' && field.startsWith(OPTION_PREFIX)) {
      const idx = Number(field.slice(OPTION_PREFIX.length))
      const value = cellToString(row[i]).trim()
      if (value) options[idx] = value
    }
  }
  return options.filter((v) => v !== undefined && v !== '')
}

function isRowEmpty(row: unknown[]): boolean {
  return row.every((cell) => cellToString(cell).trim() === '')
}

/**
 * Parse 2D table rows (first recognizable header in first 5 rows) into wrong-import drafts.
 */
export function parseWrongTableRows(
  rows: unknown[][],
  options?: { format?: WrongImportParseResult['format']; defaultSource?: string }
): WrongImportParseResult {
  const warnings: string[] = []
  const errors: { index: number; message: string }[] = []
  const format = options?.format ?? 'xlsx'

  if (!rows || rows.length === 0) {
    throw new Error('表格为空')
  }

  let headerIdx = -1
  let columnMapping: ColumnMapping[] | null = null
  const maxHeaderSearch = Math.min(5, rows.length)
  for (let i = 0; i < maxHeaderSearch; i++) {
    const candidate = buildColumnMapping(rows[i].map((c) => cellToString(c)))
    if (candidate) {
      headerIdx = i
      columnMapping = candidate
      break
    }
  }

  if (headerIdx === -1 || !columnMapping) {
    throw new Error('未识别到题干列（需要「题干/题目/stem/text」等表头）')
  }

  for (const col of columnMapping.filter((m) => m.field === 'unknown')) {
    warnings.push(`忽略未知列：${col.rawName}`)
  }

  const questions: WrongImportDraft[] = []

  for (let i = headerIdx + 1; i < rows.length; i++) {
    const row = rows[i]
    if (isRowEmpty(row)) continue

    const text = extractField(columnMapping, row, 'text')
    if (!text) {
      errors.push({ index: questions.length, message: `第 ${i + 1} 行：题干为空` })
      continue
    }

    let stem = text
    const optionValues = extractOptions(columnMapping, row)
    if (optionValues.length > 0) {
      const optionLines = optionValues.map((opt, idx) => {
        const label = OPTION_LABELS[idx] ?? String(idx + 1)
        return `${label}．${opt}`
      })
      stem = `${text}\n${optionLines.join('\n')}`
    }

    const draft: WrongImportDraft = { stem }

    const answer = extractField(columnMapping, row, 'answer')
    if (answer) draft.answer = answer

    const analysis = extractField(columnMapping, row, 'analysis')
    if (analysis) draft.solution = analysis

    const knowledgeRaw = extractField(columnMapping, row, 'knowledgePoints')
    if (knowledgeRaw) {
      const points = knowledgeRaw
        .split(/[、，,;；]/)
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 100)
      if (points.length) draft.knowledgePoints = points
    }

    const difficultyRaw = extractField(columnMapping, row, 'difficultyStars')
    const stars = difficultyRaw ? parseDifficultyStars(difficultyRaw) : undefined
    if (stars) draft.difficultyStars = stars

    const subject = extractField(columnMapping, row, 'subject')
    if (subject) draft.subject = subject

    const gradeSemester = extractField(columnMapping, row, 'gradeSemester')
    if (gradeSemester) draft.gradeSemester = gradeSemester

    const source = extractField(columnMapping, row, 'source')
    if (source) draft.source = source
    else if (options?.defaultSource) draft.source = options.defaultSource

    const questionType = extractField(columnMapping, row, 'questionType')
    if (questionType) draft.questionType = questionType

    questions.push(draft)
    if (questions.length >= MAX_WRONG_IMPORT_QUESTIONS) {
      warnings.push(`题目超过 ${MAX_WRONG_IMPORT_QUESTIONS} 道，已截断`)
      break
    }
  }

  if (questions.length === 0) {
    throw new Error(errors[0]?.message || '没有解析到有效题目')
  }

  return { format, warnings, questions, errors }
}
