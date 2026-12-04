/**
 * chips → knowledge_id 解析；多 KP join 挂接留给 SP-18。
 */
import { getDb } from '../connection'
import {
  attachQuestionKnowledgeLinks,
  normalizeKnowledgePointNames,
  type KnowledgeArchiveResolved
} from '../../../shared/knowledge-archive'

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
 * 归档知识点：显式 knowledgeId 优先作主标签；否则按 chips 顺序匹配。
 * knowledgePoints[] 全量保留；匹配到的 ids 供 SP-18 join。
 */
export function resolveKnowledgeForArchive(input: {
  subjectId: number
  grade: number
  knowledgeId?: number | null
  knowledgePoints?: string[] | null
}): KnowledgeArchiveResolved {
  const knowledgePoints = normalizeKnowledgePointNames(input.knowledgePoints)
  const catalog = flattenKnowledgeNames(input.subjectId, input.grade)
  const knowledgeIds: number[] = []

  for (const chip of knowledgePoints) {
    const id = matchByName(catalog, chip)
    if (id != null && !knowledgeIds.includes(id)) knowledgeIds.push(id)
  }

  let primaryKnowledgeId: number | null = input.knowledgeId ?? null
  if (primaryKnowledgeId != null && !knowledgeIds.includes(primaryKnowledgeId)) {
    knowledgeIds.unshift(primaryKnowledgeId)
  }
  if (primaryKnowledgeId == null && knowledgeIds.length > 0) {
    primaryKnowledgeId = knowledgeIds[0]!
  }

  return { primaryKnowledgeId, knowledgePoints, knowledgeIds }
}

/** 创建后/link 后挂接多 KP（SP-18 注入前为 no-op） */
export function archiveQuestionKnowledge(
  questionId: number,
  resolved: KnowledgeArchiveResolved
): void {
  attachQuestionKnowledgeLinks(questionId, resolved.knowledgeIds, resolved.knowledgePoints)
}
