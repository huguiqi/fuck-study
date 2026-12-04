/**
 * 错题归档知识点契约：chips → knowledgeIds + 主 knowledge_id。
 * 入库 match/create：未命中 chip 由 ensureKnowledgeLeaves 建叶子后再写 id。
 * 多 KP 落库走 SP-18 `question_knowledge`（syncQuestionKnowledgeIds / mergeQuestionKnowledgeIds），
 * 本文件不拥有 migration / join 表。
 */

export interface KnowledgeArchiveInput {
  knowledgePoints?: string[] | null
  knowledgeId?: number | null
  knowledgeIds?: number[] | null
}

export interface KnowledgeArchiveResolved {
  /** 写入 bank.question.knowledge_id 的主标签 */
  primaryKnowledgeId: number | null
  /** 规范化后的 chips（去空、截断） */
  knowledgePoints: string[]
  /** 已解析到的 id 列表（含主标签）；写入 SP-18 question_knowledge */
  knowledgeIds: number[]
}

export function normalizeKnowledgePointNames(raw: unknown): string[] {
  if (raw === undefined || raw === null || raw === '') return []
  const list: unknown[] =
    typeof raw === 'string' ? raw.split(/[、，,;；\n]/) : Array.isArray(raw) ? raw : []
  const points = list
    .map((item) => (typeof item === 'string' ? item.trim() : ''))
    .filter(Boolean)
    .map((item) => item.slice(0, 200))
  return [...new Set(points)].slice(0, 100)
}
