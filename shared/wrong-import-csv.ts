/**
 * 错题 CSV 纯解析（RFC 4180 风格 + 列别名），对齐 wrong-notebook table/csv 思路。
 * 输出 WrongImportDraft，不依赖 PapaParse / DOM。
 */

import {
  MAX_WRONG_IMPORT_ANALYSIS,
  MAX_WRONG_IMPORT_QUESTIONS,
  MAX_WRONG_IMPORT_TEXT,
  type WrongImportDraft,
  type WrongImportParseResult
} from './wrong-question-format'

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

type ColumnMapping = {
  field: ColumnField | `option_${number}`
  rawName: string
}

const OPTION_PREFIX = 'option_'
const OPTION_LABELS = ['A', 'B', 'C', 'D', 'E', 'F'] as const
const MAX_OPTIONS = 6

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

function normalizeColumnName(raw: string): string {
  let s = raw.trim().toLowerCase()
  // Strip fullwidth space (U+3000) then collapse remaining whitespace.
  s = s.replace(/[\u3000]/g, '')
  s = s.replace(/[\uFF01-\uFF5E]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
  return s.replace(/[\s\u3000]+/g, '')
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
    if (optionIdx !== null && optionIdx < MAX_OPTIONS) {
      mapping.push({ field: `${OPTION_PREFIX}${optionIdx}`, rawName: cell })
      continue
    }

    mapping.push({ field: 'unknown', rawName: cell })
  }

  return hasTextColumn ? mapping : null
}

function detectDelimiter(text: string): ',' | ';' | '\t' {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? ''
  const candidates: Array<',' | ';' | '\t'> = [',', ';', '\t']
  let best: ',' | ';' | '\t' = ','
  let bestCount = 0
  for (const cand of candidates) {
    const count = firstLine.split(cand).length - 1
    if (count > bestCount) {
      bestCount = count
      best = cand
    }
  }
  return best
}

/** RFC 4180 风格 CSV → 二维字符串表 */
export function parseCsvText(text: string): { rows: string[][]; delimiter: ',' | ';' | '\t' } {
  const delimiter = detectDelimiter(text)
  const rows: string[][] = []
  let currentRow: string[] = []
  let currentField = ''
  let inQuotes = false
  let i = 0

  if (text.charCodeAt(0) === 0xfeff) i = 1

  while (i < text.length) {
    const ch = text[i]

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          currentField += '"'
          i += 2
        } else {
          inQuotes = false
          i += 1
        }
      } else {
        currentField += ch
        i += 1
      }
      continue
    }

    if (ch === '"' && currentField === '') {
      inQuotes = true
      i += 1
      continue
    }

    if (ch === delimiter) {
      currentRow.push(currentField)
      currentField = ''
      i += 1
      continue
    }

    if (ch === '\r') {
      if (text[i + 1] === '\n') i += 1
      currentRow.push(currentField)
      currentField = ''
      rows.push(currentRow)
      currentRow = []
      i += 1
      continue
    }

    if (ch === '\n') {
      currentRow.push(currentField)
      currentField = ''
      rows.push(currentRow)
      currentRow = []
      i += 1
      continue
    }

    currentField += ch
    i += 1
  }

  if (currentField !== '' || currentRow.length > 0) {
    currentRow.push(currentField)
    rows.push(currentRow)
  }

  return {
    rows: rows.filter((row) => row.some((cell) => cell.trim() !== '')),
    delimiter
  }
}

function cellTrim(value: unknown): string {
  if (value === null || value === undefined) return ''
  return String(value).trim()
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

function extractField(mapping: ColumnMapping[], row: string[], field: ColumnField): string {
  for (let i = 0; i < mapping.length; i++) {
    if (mapping[i].field === field) return cellTrim(row[i])
  }
  return ''
}

function extractOptions(mapping: ColumnMapping[], row: string[]): string[] {
  const options: string[] = []
  for (let i = 0; i < mapping.length; i++) {
    const field = mapping[i].field
    if (typeof field === 'string' && field.startsWith(OPTION_PREFIX)) {
      const idx = Number(field.slice(OPTION_PREFIX.length))
      const value = cellTrim(row[i])
      if (value) options[idx] = value
    }
  }
  return options.filter((v) => v !== undefined && v !== '')
}

function clip(text: string, max: number): string {
  return text.length > max ? text.slice(0, max) : text
}

/** 表格行 → WrongImportDraft 列表 */
export function parseCsvTableRows(rows: string[][]): WrongImportParseResult {
  const warnings: string[] = []
  const errors: { index: number; message: string }[] = []

  if (!rows.length) throw new Error('CSV 内容为空')

  let headerIdx = -1
  let columnMapping: ColumnMapping[] | null = null
  const maxHeaderSearch = Math.min(5, rows.length)
  for (let i = 0; i < maxHeaderSearch; i++) {
    const candidate = buildColumnMapping(rows[i])
    if (candidate) {
      headerIdx = i
      columnMapping = candidate
      break
    }
  }

  if (headerIdx < 0 || !columnMapping) {
    throw new Error('CSV 未识别到题干列（支持：题干 / stem / text / question 等）')
  }

  for (const col of columnMapping.filter((m) => m.field === 'unknown')) {
    warnings.push(`忽略未知列：${col.rawName}`)
  }

  const questions: WrongImportDraft[] = []
  for (let i = headerIdx + 1; i < rows.length; i++) {
    const row = rows[i]
    if (row.every((cell) => !cellTrim(cell))) continue

    let text = extractField(columnMapping, row, 'text')
    if (!text) {
      errors.push({ index: questions.length, message: `第 ${i - headerIdx} 行：题干为空` })
      continue
    }

    const options = extractOptions(columnMapping, row)
    if (options.length > 0) {
      const optionLines = options.map((opt, idx) => {
        const label = OPTION_LABELS[idx] ?? String(idx + 1)
        return `${label}．${opt}`
      })
      text = `${text}\n${optionLines.join('\n')}`
    }

    const draft: WrongImportDraft = { stem: clip(text, MAX_WRONG_IMPORT_TEXT) }

    const answer = extractField(columnMapping, row, 'answer')
    if (answer) draft.answer = clip(answer, MAX_WRONG_IMPORT_TEXT)

    const analysis = extractField(columnMapping, row, 'analysis')
    if (analysis) draft.solution = clip(analysis, MAX_WRONG_IMPORT_ANALYSIS)

    const subject = extractField(columnMapping, row, 'subject')
    if (subject) draft.subject = clip(subject, 100)

    const gradeSemester = extractField(columnMapping, row, 'gradeSemester')
    if (gradeSemester) draft.gradeSemester = clip(gradeSemester, 100)

    const source = extractField(columnMapping, row, 'source')
    if (source) draft.source = clip(source, 200)

    const questionType = extractField(columnMapping, row, 'questionType')
    if (questionType) draft.questionType = clip(questionType, 100)

    const difficultyRaw = extractField(columnMapping, row, 'difficultyStars')
    const stars = difficultyRaw ? parseDifficultyStars(difficultyRaw) : undefined
    if (stars !== undefined) draft.difficultyStars = stars

    const knowledgeRaw = extractField(columnMapping, row, 'knowledgePoints')
    if (knowledgeRaw) {
      const points = knowledgeRaw
        .split(/[、，,;；]/)
        .map((s) => s.trim())
        .filter(Boolean)
        .map((s) => s.slice(0, 200))
        .slice(0, 100)
      if (points.length) draft.knowledgePoints = points
    }

    questions.push(draft)
    if (questions.length >= MAX_WRONG_IMPORT_QUESTIONS) {
      warnings.push(`题目超过 ${MAX_WRONG_IMPORT_QUESTIONS} 道，已截断`)
      break
    }
  }

  if (questions.length === 0) {
    throw new Error(errors[0]?.message || '没有解析到有效题目')
  }

  return {
    format: 'csv',
    warnings,
    questions,
    errors
  }
}

/** 解析错题导入 CSV 文本 */
export function parseWrongImportCsv(raw: string): WrongImportParseResult {
  const trimmed = raw.replace(/^\uFEFF/, '').trim()
  if (!trimmed) throw new Error('文件内容为空')
  const { rows } = parseCsvText(trimmed)
  return parseCsvTableRows(rows)
}
