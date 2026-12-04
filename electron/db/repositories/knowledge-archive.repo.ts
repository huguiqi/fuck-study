/**
 * chips → knowledgeIds（SP-18 question_knowledge）+ 主 knowledge_id。
 * 不自建 join 表 / migration；挂接走 question.repo sync/merge API。
 * 未命中的 chip 走 ensureKnowledgeLeaves 建叶子（WN tag：match/create）。
 */
import {
  normalizeKnowledgePointNames,
  type KnowledgeArchiveResolved
} from '../../../shared/knowledge-archive'
import { ensureKnowledgeLeaves } from './content.repo'
import {
  mergeQuestionKnowledgeIds,
  syncQuestionKnowledgeIds
} from './question.repo'

/**
 * 归档知识点：显式 knowledgeId / knowledgeIds 优先；
 * chips 按名精确匹配，未命中则新建叶子后再并入 id 列表。
 */
export function resolveKnowledgeForArchive(input: {
  subjectId: number
  grade: number
  knowledgeId?: number | null
  knowledgeIds?: number[] | null
  knowledgePoints?: string[] | null
}): KnowledgeArchiveResolved {
  const knowledgePoints = normalizeKnowledgePointNames(input.knowledgePoints)
  const knowledgeIds: number[] = []
  const seen = new Set<number>()

  const push = (id: number | null | undefined): void => {
    if (id == null || !Number.isInteger(id) || id <= 0 || seen.has(id)) return
    seen.add(id)
    knowledgeIds.push(id)
  }

  for (const id of input.knowledgeIds ?? []) push(id)
  push(input.knowledgeId ?? null)

  if (knowledgePoints.length > 0) {
    const { ids } = ensureKnowledgeLeaves(input.subjectId, input.grade, knowledgePoints)
    for (const id of ids) push(id)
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
