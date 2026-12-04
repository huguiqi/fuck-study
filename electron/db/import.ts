import Papa from 'papaparse'
import {
  extractImageFields,
  hasCompleteAnswerAndAnalysis,
  normalizeKnowledgeTags,
  type BankGateDraft
} from '../../shared/bank-ai-gate'
import type { ImportPreview, ImportResult, QuestionAnswer, QuestionType } from '../../shared/types'
import { getDb } from './connection'
import { createQuestion } from './repositories/question.repo'

const HEADER_ALIASES: Record<string, string> = {
  学科: 'subject',
  subject: 'subject',
  年级: 'grade',
  grade: 'grade',
  题型: 'type',
  type: 'type',
  题干: 'stem',
  stem: 'stem',
  text: 'stem',
  questionText: 'stem',
  选项: 'options',
  options: 'options',
  答案: 'answer',
  answer: 'answer',
  answerText: 'answer',
  解析: 'solution',
  solution: 'solution',
  analysis: 'solution',
  难度: 'difficulty',
  difficulty: 'difficulty',
  difficultyStars: 'difficulty',
  知识点: 'knowledge',
  knowledge: 'knowledge',
  knowledgePoints: 'knowledge',
  tags: 'knowledge',
  考点: 'knowledge'
}

const TYPE_ALIASES: Record<string, QuestionType> = {
  single: 'single',
  multiple: 'multiple',
  judge: 'judge',
  fill: 'fill',
  short_answer: 'short_answer',
  cloze: 'cloze',
  matching: 'matching',
  sorting: 'sorting',
  calculation: 'calculation',
  单选: 'single',
  多选: 'multiple',
  判断: 'judge',
  填空: 'fill',
  简答: 'short_answer',
  完形填空: 'cloze',
  连线: 'matching',
  排序: 'sorting',
  计算: 'calculation'
}

function normalizeRow(raw: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(raw)) {
    const target = HEADER_ALIASES[key.trim()] ?? key.trim()
    result[target] = value
  }
  return result
}

function splitList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((item) => String(item))
  if (typeof value !== 'string') return []
  const text = value.trim()
  if (!text) return []
  return text.split(/\s*[|｜,，]\s*/).filter(Boolean)
}

function parseOptions(value: unknown): unknown {
  if (value === undefined || value === null || value === '') return null
  if (typeof value !== 'string') return value
  const text = value.trim()
  if (text.startsWith('{') || text.startsWith('[')) {
    try {
      return JSON.parse(text)
    } catch {
      return splitList(text)
    }
  }
  return splitList(text)
}

function parseAnswer(type: QuestionType, value: unknown, options: unknown): QuestionAnswer {
  const raw = typeof value === 'string' ? value.trim() : value
  if (raw === undefined || raw === null || raw === '') throw new Error('答案为空')

  if (type === 'single' || type === 'judge') {
    if (typeof raw === 'number') return raw
    const text = String(raw)
    if (/^\d+$/.test(text)) return Number(text)
    if (Array.isArray(options)) {
      const index = options.findIndex((item) => String(item) === text)
      if (index >= 0) return index
    }
    return text === '对' || text.toLowerCase() === 'true' ? 0 : 1
  }

  if (type === 'multiple') {
    if (Array.isArray(raw)) return raw.map((item) => Number(item))
    return splitList(raw).map((item) => Number(item))
  }

  if (type === 'fill' || type === 'cloze') {
    return splitList(raw)
  }

  if (type === 'sorting') {
    return splitList(raw)
  }

  if (type === 'calculation') {
    const text = String(raw)
    return /^-?\d+(\.\d+)?$/.test(text) ? Number(text) : text
  }

  if (type === 'matching') {
    if (typeof raw === 'object') return raw as Record<string, string>
    const text = String(raw).trim()
    if (text.startsWith('{')) return JSON.parse(text) as Record<string, string>
    const pairs = text.split(/\s*[|｜,，]\s*/).filter(Boolean)
    return Object.fromEntries(
      pairs.map((pair) => {
        const [key, val] = pair.split(/\s*[:：]\s*/)
        return [key, val]
      })
    )
  }

  if (typeof raw === 'object') return raw as Record<string, string>
  return { reference: String(raw), keywords: [] }
}

function parseRows(raw: string, fileName: string): Record<string, unknown>[] {
  const trimmed = raw.trim()
  if (!trimmed) throw new Error('文件内容为空')

  let rows: Record<string, unknown>[]

  if (fileName.toLowerCase().endsWith('.json') || trimmed.startsWith('[') || trimmed.startsWith('{')) {
    const parsed = JSON.parse(trimmed) as unknown
    if (Array.isArray(parsed)) rows = parsed as Record<string, unknown>[]
    else if (parsed && typeof parsed === 'object' && Array.isArray((parsed as { questions?: unknown }).questions)) {
      rows = (parsed as { questions: Record<string, unknown>[] }).questions
    } else {
      throw new Error('JSON 结构不正确，应为数组或 { questions: [...] }')
    }
  } else {
    const result = Papa.parse<Record<string, unknown>>(trimmed, {
      header: true,
      skipEmptyLines: true
    })
    if (result.errors.length > 0 && result.data.length === 0) {
      throw new Error(`CSV 解析失败：${result.errors[0].message}`)
    }
    rows = result.data
  }

  return rows.map(normalizeRow).filter((row) => String(row.stem ?? '').trim())
}

function mapDifficulty(value: unknown): number {
  const difficulty = Number(value ?? 2)
  if ([1, 2, 3].includes(difficulty)) return difficulty
  // difficultyStars 1-5 → 1-3
  if (difficulty >= 1 && difficulty <= 5) {
    if (difficulty <= 2) return 1
    if (difficulty === 3) return 2
    return 3
  }
  return 2
}

function rowToGateDraft(row: Record<string, unknown>): BankGateDraft {
  const typeKey = String(row.type ?? row.questionType ?? 'single').trim()
  const type = TYPE_ALIASES[typeKey] ?? TYPE_ALIASES[typeKey.toLowerCase()] ?? 'short_answer'
  const grade = Number(row.grade ?? 1)
  const stem = String(row.stem ?? '').trim()
  const options = parseOptions(row.options)
  let answerText: string
  try {
    const answer = parseAnswer(type, row.answer, options)
    answerText =
      typeof answer === 'string' || typeof answer === 'number'
        ? String(answer)
        : JSON.stringify(answer)
  } catch {
    answerText = row.answer == null ? '' : String(row.answer).trim()
  }
  const solution = row.solution ? String(row.solution).trim() : ''
  const images = extractImageFields(row)
  return {
    subjectName: String(row.subject ?? '数学').trim() || '数学',
    grade: Number.isInteger(grade) && grade >= 1 && grade <= 12 ? grade : 1,
    type,
    difficulty: mapDifficulty(row.difficulty),
    stem,
    options,
    answerText,
    solution,
    score: 2,
    source: '批量导入',
    knowledgePoints: normalizeKnowledgeTags(row.knowledge),
    skippedAi: hasCompleteAnswerAndAnalysis(answerText, solution),
    ...images
  }
}

export function parseImportSource(raw: string, fileName: string): ImportPreview {
  const normalized = parseRows(raw, fileName)
  if (normalized.length === 0) throw new Error('没有解析到有效题目，请检查表头与内容')

  return {
    kind: 'questions',
    total: normalized.length,
    preview: normalized.slice(0, 5),
    columns: Object.keys(normalized[0])
  }
}

/** 闸门用：解析全部草稿，不入库 */
export function parseImportDrafts(raw: string, fileName: string): BankGateDraft[] {
  const normalized = parseRows(raw, fileName)
  if (normalized.length === 0) throw new Error('没有解析到有效题目，请检查表头与内容')
  return normalized.map(rowToGateDraft)
}

export function commitImportSource(raw: string, fileName: string): ImportResult {
  return commitImport(parseRows(raw, fileName))
}

export function commitImport(rows: Record<string, unknown>[]): ImportResult {
  const db = getDb()
  const subjects = db.prepare("SELECT id, name FROM subject WHERE stage = 'primary'").all() as {
    id: number
    name: string
  }[]
  const subjectByName = new Map(subjects.map((item) => [item.name, item.id]))

  let inserted = 0
  let skipped = 0
  const errors: string[] = []

  rows.forEach((raw, index) => {
    const row = normalizeRow(raw)
    try {
      const draft = rowToGateDraft(row)
      const subjectId = subjectByName.get(draft.subjectName ?? '数学')
      if (!subjectId) throw new Error(`未知学科：${draft.subjectName}`)

      const type = draft.type as QuestionType
      if (!TYPE_ALIASES[type] && !Object.values(TYPE_ALIASES).includes(type)) {
        throw new Error(`未知题型：${draft.type}`)
      }

      const options = draft.options
      const answer = parseAnswer(type, draft.answerText || row.answer, options)

      createQuestion({
        subjectId,
        grade: draft.grade,
        type,
        difficulty: draft.difficulty,
        stem: draft.stem,
        options,
        answer,
        solution: draft.solution || null,
        score: 2,
        source: draft.source ?? '批量导入',
        knowledgePoints: draft.knowledgePoints,
        originalImage: draft.originalImage,
        hasFigure: draft.hasFigure,
        figureSvg: draft.figureSvg,
        figureImage: draft.figureImage,
        figureUploadImage: draft.figureUploadImage,
        figureSource: draft.figureSource,
        figureScale: draft.figureScale,
        figureAlign: draft.figureAlign,
        analysisFigureSvg: draft.analysisFigureSvg
      })
      inserted += 1
    } catch (error) {
      const message = error instanceof Error ? error.message : '未知错误'
      if (message.includes('UNIQUE')) skipped += 1
      else errors.push(`第 ${index + 1} 行：${message}`)
    }
  })

  return { inserted, skipped, errors: errors.slice(0, 20) }
}
