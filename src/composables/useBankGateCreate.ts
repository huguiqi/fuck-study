import {
  hasCompleteAnswerAndAnalysis,
  normalizeKnowledgeTags,
  resolveKnowledgeIds,
  type BankGateDraft
} from '@shared/bank-ai-gate'
import type { KnowledgePoint, NewQuestion, QuestionAnswer, QuestionType, Subject } from '@shared/types'
import { contentApi, questionApi, wrongApi } from '@/api'

function flattenKnowledge(list: KnowledgePoint[]): { id: number; name: string }[] {
  return list.flatMap((item) => [
    { id: item.id, name: item.name },
    ...(item.children ? flattenKnowledge(item.children) : [])
  ])
}

function parseAnswerText(type: QuestionType, text: string): QuestionAnswer {
  const trimmed = text.trim()
  if (!trimmed) throw new Error('答案为空')

  if (type === 'single' || type === 'judge') {
    const value = Number(trimmed)
    if (Number.isInteger(value) && value >= 0) return value
    return trimmed
  }
  if (type === 'multiple') {
    const values = trimmed
      .split(/[,|，]/)
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => Number(part))
    if (values.every((value) => Number.isInteger(value) && value >= 0)) return values
    return trimmed
  }
  if (type === 'fill' || type === 'cloze' || type === 'sorting') {
    return trimmed.split('|').map((part) => part.trim()).filter(Boolean)
  }
  if (type === 'matching') {
    if (trimmed.startsWith('{')) return JSON.parse(trimmed) as Record<string, string>
    const pairs = trimmed.split(/[,，]/).map((part) => part.trim()).filter(Boolean)
    return Object.fromEntries(
      pairs.map((pair) => {
        const [key, value] = pair.split(/[:：]/)
        return [key.trim(), (value ?? '').trim()]
      })
    )
  }
  if (type === 'calculation') {
    const value = Number(trimmed)
    return Number.isFinite(value) ? value : trimmed
  }
  try {
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) return JSON.parse(trimmed) as QuestionAnswer
  } catch {
    // fall through
  }
  return { reference: trimmed, keywords: [] }
}

export function draftToNewQuestion(
  draft: BankGateDraft,
  opts: {
    subjectId: number
    knowledgeIds?: number[]
  }
): NewQuestion {
  const type = (draft.type as QuestionType) || 'short_answer'
  const knowledgeIds =
    opts.knowledgeIds && opts.knowledgeIds.length > 0
      ? opts.knowledgeIds
      : draft.knowledgeIds && draft.knowledgeIds.length > 0
        ? draft.knowledgeIds
        : undefined

  return {
    subjectId: opts.subjectId,
    grade: draft.grade,
    knowledgeIds,
    knowledgeId: knowledgeIds?.[0] ?? null,
    knowledgePoints: draft.knowledgePoints,
    type,
    difficulty: draft.difficulty || 2,
    stem: draft.stem.trim(),
    options: draft.options ?? null,
    answer: parseAnswerText(type, draft.answerText),
    solution: draft.solution.trim() || null,
    score: draft.score ?? 2,
    source: draft.source ?? '题库录入',
    originalImage: draft.originalImage,
    hasFigure: draft.hasFigure,
    figureSvg: draft.figureSvg,
    figureImage: draft.figureImage,
    figureUploadImage: draft.figureUploadImage,
    figureSource: draft.figureSource,
    figureScale: draft.figureScale,
    figureAlign: draft.figureAlign,
    analysisFigureSvg: draft.analysisFigureSvg
  }
}

export async function resolveDraftKnowledgeIds(
  draft: BankGateDraft,
  subjectId: number
): Promise<number[]> {
  if (draft.knowledgeIds && draft.knowledgeIds.length > 0) return draft.knowledgeIds
  const points = normalizeKnowledgeTags(draft.knowledgePoints)
  if (!points.length) return []
  const tree = await contentApi.knowledge(subjectId, draft.grade)
  return resolveKnowledgeIds(points, flattenKnowledge(tree))
}

export function resolveSubjectId(
  subjects: Subject[],
  draft: BankGateDraft,
  fallback?: number | null
): number | null {
  if (draft.subjectId) return draft.subjectId
  if (draft.subjectName) {
    const hit = subjects.find(
      (subject) =>
        subject.name === draft.subjectName ||
        subject.name === draft.subjectName!.replace(/学科$/, '')
    )
    if (hit) return hit.id
  }
  return fallback ?? subjects[0]?.id ?? null
}

export async function prepareGateDraft(input: {
  stem: string
  answerText?: string
  solution?: string
  subjectName?: string | null
  grade: number
  type?: QuestionType
  difficulty?: number
  options?: unknown
  knowledgePoints?: string[]
  source?: string
  userId?: number | null
  images?: Partial<BankGateDraft>
}): Promise<BankGateDraft> {
  const stem = input.stem.trim()
  if (!stem) throw new Error('题干不能为空')

  const base: BankGateDraft = {
    subjectName: input.subjectName ?? undefined,
    grade: input.grade,
    type: input.type ?? 'short_answer',
    difficulty: input.difficulty ?? 2,
    stem,
    options: input.options,
    answerText: (input.answerText ?? '').trim(),
    solution: (input.solution ?? '').trim(),
    knowledgePoints: normalizeKnowledgeTags(input.knowledgePoints),
    source: input.source ?? '题库录入',
    ...input.images
  }

  if (hasCompleteAnswerAndAnalysis(base.answerText, base.solution)) {
    return { ...base, skippedAi: true }
  }

  const ai = await wrongApi.analyzeText({
    questionText: stem,
    subjectHint: input.subjectName,
    gradeSemester: `${input.grade}年级`,
    defaultGrade: input.grade,
    userId: input.userId ?? undefined
  })

  return {
    ...base,
    skippedAi: false,
    stem: ai.stem || stem,
    answerText: ai.answerText?.trim() || base.answerText,
    solution: ai.solution?.trim() || base.solution,
    type: ai.type ?? base.type,
    difficulty: ai.difficulty ?? base.difficulty,
    subjectName: ai.subjectName || base.subjectName,
    grade: ai.grade ?? base.grade,
    knowledgePoints:
      ai.knowledgePoints && ai.knowledgePoints.length > 0
        ? normalizeKnowledgeTags(ai.knowledgePoints)
        : base.knowledgePoints,
    source: ai.source || base.source
  }
}

export async function createFromGateDraft(
  draft: BankGateDraft,
  subjects: Subject[],
  fallbackSubjectId?: number | null
): Promise<void> {
  if (!draft.stem.trim()) throw new Error('题干不能为空')
  if (!draft.answerText.trim()) throw new Error('请填写答案后再确认入库')
  if (!draft.solution.trim()) throw new Error('请填写解析后再确认入库')

  const subjectId = resolveSubjectId(subjects, draft, fallbackSubjectId)
  if (!subjectId) throw new Error('请选择学科')

  // Resolve tags → knowledgeIds[]; SP-18 createQuestion persists all via question_knowledge.
  const knowledgeIds = await resolveDraftKnowledgeIds(draft, subjectId)
  const input = draftToNewQuestion(
    { ...draft, knowledgeIds },
    { subjectId, knowledgeIds }
  )
  await questionApi.create(input)
}
