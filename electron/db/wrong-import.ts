import { getDb } from './connection'
import {
  fillEmptyQuestionMediaOnLink,
  linkOrInsertQuestion
} from './repositories/question.repo'
import { markWrong } from './repositories/session.shared'
import {
  archiveQuestionKnowledge,
  mergeArchiveQuestionKnowledge,
  resolveKnowledgeForArchive
} from './repositories/knowledge-archive.repo'
import type { WrongImportDraft, WrongImportParseResult } from '../../shared/wrong-question-format'
import {
  isBinaryWrongImportFormat,
  resolveWrongImportFormat,
  type WrongImportFileFormat
} from '../../shared/wrong-import-contract'
import { shouldSkipAiForImportDraft } from '../../shared/wrong-gate'
import type {
  QuestionAnswer,
  QuestionType,
  WrongBookImportParseResult,
  WrongBookImportPreview,
  WrongBookImportResult
} from '../../shared/types'
import { parseWrongImportByFormat } from './importers/wrong-format-registry'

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
  single_choice: 'single',
  multiple_choice: 'multiple',
  true_false: 'judge',
  fill_blank: 'fill',
  solution: 'short_answer',
  reading: 'short_answer',
  writing: 'short_answer',
  other: 'short_answer',
  单选: 'single',
  单选题: 'single',
  多选: 'multiple',
  多选题: 'multiple',
  判断: 'judge',
  判断题: 'judge',
  填空: 'fill',
  填空题: 'fill',
  简答: 'short_answer',
  简答题: 'short_answer',
  解答: 'short_answer',
  解答题: 'short_answer',
  完形填空: 'cloze',
  连线: 'matching',
  排序: 'sorting',
  计算: 'calculation',
  计算题: 'calculation'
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
  return TYPE_ALIASES[key] ?? TYPE_ALIASES[key.toLowerCase()] ?? 'short_answer'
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

function buildAnswer(type: QuestionType, answerText?: string): QuestionAnswer {
  if (!answerText) {
    return type === 'short_answer' ? { reference: '', keywords: [] } : ''
  }
  if (type === 'short_answer') return { reference: answerText, keywords: [] }
  if (type === 'single' || type === 'judge') {
    if (/^\d+$/.test(answerText)) return Number(answerText)
  }
  if (type === 'multiple') {
    const values = answerText.split(/[,|，]/).map((part) => Number(part.trim()))
    if (values.every((value) => Number.isInteger(value) && value >= 0)) return values
  }
  if (type === 'fill' || type === 'cloze' || type === 'sorting') {
    return answerText.split('|').map((part) => part.trim()).filter(Boolean)
  }
  if (type === 'calculation') {
    return /^-?\d+(\.\d+)?$/.test(answerText) ? Number(answerText) : answerText
  }
  return { reference: answerText, keywords: [] }
}

function resolveSubjectId(
  name: string | undefined,
  fallbackSubjectId: number | undefined,
  subjectByName: Map<string, number>
): number {
  if (name) {
    const id = subjectByName.get(name)
    if (id) return id
    // 宽松：语文/数学/英语等去掉「学科」后缀
    const stripped = name.replace(/学科$/, '').trim()
    const again = subjectByName.get(stripped)
    if (again) return again
  }
  if (fallbackSubjectId && fallbackSubjectId > 0) return fallbackSubjectId
  if (name) throw new Error(`未知学科：${name}`)
  throw new Error('缺少学科：请在导入时选择默认学科，或在 JSON 中提供 subject')
}

function previewRow(draft: WrongImportDraft): Record<string, unknown> {
  const imageCount = draft.images?.length ?? 0
  const hasFigure = Boolean(draft.figureSvg || draft.figureImage)
  return {
    stem: draft.stem.slice(0, 80),
    subject: draft.subject ?? '',
    grade: draft.gradeSemester ?? '',
    type: draft.questionType ?? 'short_answer',
    answer: draft.answer ?? '',
    solution: draft.solution ? draft.solution.slice(0, 40) : '',
    source: draft.source ?? '',
    knowledge: draft.knowledgePoints?.join('、') ?? '',
    images: imageCount > 0 ? `${imageCount}张` : '',
    figure: hasFigure ? '有' : '',
    skipAi: shouldSkipAiForImportDraft(draft) ? '可跳过AI' : '需AI'
  }
}

export type WrongImportSourceInput = {
  fileName: string
  format?: WrongImportFileFormat
  raw?: string
  base64?: string
}

async function parseWrongImportSource(input: WrongImportSourceInput): Promise<WrongImportParseResult> {
  const format = resolveWrongImportFormat(input.fileName, input.format)
  const buffer =
    input.base64 && input.base64.length > 0 ? Buffer.from(input.base64, 'base64') : undefined

  if (isBinaryWrongImportFormat(format)) {
    if (!buffer?.length) throw new Error(`${format.toUpperCase()} 需要二进制内容（base64）`)
    return parseWrongImportByFormat(format, { buffer, fileName: input.fileName })
  }

  const raw = input.raw?.trim() ? input.raw : buffer ? buffer.toString('utf8') : ''
  if (!raw.trim()) throw new Error('文件内容为空')
  return parseWrongImportByFormat(format, { raw, fileName: input.fileName })
}

export async function previewWrongImport(
  input: WrongImportSourceInput
): Promise<WrongBookImportPreview> {
  const parsed = await parseWrongImportSource(input)
  const preview = parsed.questions.slice(0, 5).map(previewRow)
  return {
    kind: 'wrong-questions',
    format: parsed.format,
    total: parsed.questions.length,
    preview,
    columns: [
      'stem',
      'subject',
      'grade',
      'type',
      'answer',
      'solution',
      'source',
      'knowledge',
      'images',
      'figure',
      'skipAi'
    ],
    warnings: [...parsed.warnings, ...parsed.errors.map((item) => item.message)].slice(0, 20)
  }
}

/** 闸门：完整草稿（含 images/figure*），不落库；标记策略 (b) skipAi */
export async function parseWrongImportForGate(
  input: WrongImportSourceInput
): Promise<WrongBookImportParseResult> {
  const parsed = await parseWrongImportSource(input)
  return {
    kind: 'wrong-questions',
    format: parsed.format,
    warnings: parsed.warnings,
    errors: parsed.errors,
    questions: parsed.questions.map((draft) => ({
      stem: draft.stem,
      answer: draft.answer,
      solution: draft.solution,
      subject: draft.subject,
      gradeSemester: draft.gradeSemester,
      source: draft.source,
      questionType: draft.questionType,
      difficultyStars: draft.difficultyStars,
      knowledgePoints: draft.knowledgePoints,
      images: draft.images,
      figureSvg: draft.figureSvg,
      figureImage: draft.figureImage,
      figureSource: draft.figureSource,
      skipAi: shouldSkipAiForImportDraft(draft)
    }))
  }
}

/** @deprecated Prefer previewWrongImport({ raw, fileName }) — kept for call-site migration */
export async function previewWrongImportRaw(raw: string, fileName: string): Promise<WrongBookImportPreview> {
  return previewWrongImport({ raw, fileName })
}

export async function commitWrongImport(input: {
  userId: number
  fileName: string
  format?: WrongImportFileFormat
  raw?: string
  base64?: string
  defaultSubjectId?: number
  defaultGrade?: number
}): Promise<WrongBookImportResult> {
  const parsed = await parseWrongImportSource(input)
  const db = getDb()
  const subjects = db
    .prepare("SELECT id, name FROM bank.subject WHERE stage = 'primary'")
    .all() as { id: number; name: string }[]
  const subjectByName = new Map(subjects.map((item) => [item.name, item.id]))

  const defaultGrade = input.defaultGrade && input.defaultGrade >= 1 ? input.defaultGrade : 1
  let inserted = 0
  let linked = 0
  const errors: string[] = []

  /**
   * 直写路径仍用 link-or-insert（兼容旧调用）。
   * UI 闸门应走 parseWrongImportForGate → 人工确认 → wrong:add。
   */
  parsed.questions.forEach((draft, index) => {
    try {
      const subjectId = resolveSubjectId(draft.subject, input.defaultSubjectId, subjectByName)
      const type = mapType(draft.questionType)
      const grade = parseGrade(draft.gradeSemester, defaultGrade)
      const difficulty = mapDifficulty(draft.difficultyStars)
      const answer = buildAnswer(type, draft.answer)
      const options = null
      const knowledge = resolveKnowledgeForArchive({
        subjectId,
        grade,
        knowledgePoints: draft.knowledgePoints
      })

      const media = {
        originalImage: draft.images?.[0]?.dataUrl ?? null,
        figureSvg: draft.figureSvg ?? null,
        figureImage: draft.figureImage ?? null,
        figureSource: draft.figureSource ?? null,
        hasFigure: Boolean(draft.figureSvg || draft.figureImage)
      }

      const { question, linked: wasLinked } = linkOrInsertQuestion({
        subjectId,
        grade,
        knowledgeId: knowledge.primaryKnowledgeId,
        knowledgeIds: knowledge.knowledgeIds,
        type,
        difficulty,
        stem: draft.stem,
        options,
        answer,
        solution: draft.solution ?? null,
        score: 2,
        source: draft.source?.trim() || `错题导入:${input.fileName}`,
        originalImage: media.originalImage ?? undefined,
        figureSvg: media.figureSvg ?? undefined,
        figureImage: media.figureImage ?? undefined,
        figureSource: media.figureSource ?? undefined,
        hasFigure: media.hasFigure
      })

      if (wasLinked) {
        fillEmptyQuestionMediaOnLink(question.id, media)
        mergeArchiveQuestionKnowledge(question.id, knowledge)
        linked += 1
      } else {
        archiveQuestionKnowledge(question.id, knowledge)
        inserted += 1
      }
      markWrong(input.userId, question.id)
    } catch (error) {
      const message = error instanceof Error ? error.message : '未知错误'
      errors.push(`第 ${index + 1} 题：${message}`)
    }
  })

  return {
    inserted,
    linked,
    skipped: 0,
    errors: errors.slice(0, 20),
    warnings: parsed.warnings.slice(0, 10)
  }
}
