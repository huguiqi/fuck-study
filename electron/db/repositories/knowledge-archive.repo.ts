/**
 * chips → knowledgeIds（SP-18 question_knowledge）+ 主 knowledge_id。
 * 不自建 join 表 / migration；挂接走 question.repo sync/merge API。
 */
import { getDb } from '../connection'
import {
  normalizeKnowledgePointNames,
  type KnowledgeArchiveResolved
} from '../../../shared/knowledge-archive'
import {
  mergeQuestionKnowledgeIds,
  syncQuestionKnowledgeIds
} from './question.repo'

function flattenKnowledgeNames(
  subjectId: number,
  grade: number
): { id: number; name: string; normalized: string }[] {
  const rows = getDb()
    .prepare(
      `SELECT id, name FROM bank.knowledge_point
       WHERE subject_id = ? AND (grade IS NULL OR grade = ?)`
    )
    .all(subjectId, grade) as { id: number; name: string }[]
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    normalized: row.name.normalize('NFKC').trim().toLowerCase()
  }))
}

function matchByName(
  catalog: { id: number; name: string; normalized: string }[],
  chip: string
): number | null {
  const key = chip.normalize('NFKC').trim().toLowerCase()
  if (!key) return null
  const exact = catalog.find((item) => item.normalized === key)
  if (exact) return exact.id
  const contains = catalog.find(
    (item) => item.normalized.includes(key) || key.includes(item.normalized)
  )
  return contains?.id ?? null
}

/**
 * 归档知识点：显式 knowledgeId / knowledgeIds 优先；chips 按名匹配补齐。
 */
export function resolveKnowledgeForArchive(input: {
  subjectId: number
  grade: number
  knowledgeId?: number | null
  knowledgeIds?: number[] | null
  knowledgePoints?: string[] | null
}): KnowledgeArchiveResolved {
  const knowledgePoints = normalizeKnowledgePointNames(input.knowledgePoints)
  const catalog = flattenKnowledgeNames(input.subjectId, input.grade)
  const knowledgeIds: number[] = []
  const seen = new Set<number>()

  const push = (id: number | null | undefined): void => {
    if (id == null || !Number.isInteger(id) || id <= 0 || seen.has(id)) return
    seen.add(id)
    knowledgeIds.push(id)
  }

  for (const id of input.knowledgeIds ?? []) push(id)
  push(input.knowledgeId ?? null)

  for (const chip of knowledgePoints) {
    push(matchByName(catalog, chip))
  }

  const primaryKnowledgeId = knowledgeIds[0] ?? null
  return { primaryKnowledgeId, knowledgePoints, knowledgeIds }
}

/** create 路径：替换写入 SP-18 question_knowledge */
export function archiveQuestionKnowledge(
  questionId: number,
  resolved: KnowledgeArchiveResolved
): void {
  if (resolved.knowledgeIds.length === 0) return
  syncQuestionKnowledgeIds(questionId, resolved.knowledgeIds)
}

/** link 路径：合并进已有 question_knowledge */
export function mergeArchiveQuestionKnowledge(
  questionId: number,
  resolved: KnowledgeArchiveResolved
): void {
  if (resolved.knowledgeIds.length === 0) return
  mergeQuestionKnowledgeIds(questionId, resolved.knowledgeIds)
}
