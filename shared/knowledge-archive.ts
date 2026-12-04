/**
 * 错题归档知识点：chips → knowledge_id（主标签）+ knowledgePoints[] 透传。
 * 多 KP 关联表由 SP-18 media/schema 拥有；此处只定义解析结果与挂接钩子契约。
 */

export interface KnowledgeArchiveInput {
  /** 校验页 chips（名称） */
  knowledgePoints?: string[] | null
  /** 用户显式选择的主知识点 id */
  knowledgeId?: number | null
}

export interface KnowledgeArchiveResolved {
  /** 写入 bank.question.knowledge_id 的主标签 */
  primaryKnowledgeId: number | null
  /** 规范化后的 chips（去空、截断） */
  knowledgePoints: string[]
  /** 已解析到的 id 列表（含主标签）；供 SP-18 join 挂接 */
  knowledgeIds: number[]
}

export function normalizeKnowledgePointNames(raw: unknown): string[] {
  if (raw === undefined || raw === null || raw === '') return []
  const list: unknown[] = typeof raw === 'string' ? raw.split(/[、，,;；\n]/) : Array.isArray(raw) ? raw : []
  const points = list
    .map((item) => (typeof item === 'string' ? item.trim() : ''))
    .filter(Boolean)
    .map((item) => item.slice(0, 200))
  return [...new Set(points)].slice(0, 100)
}

/**
 * SP-18 落地后的 join 挂接入口（本切片默认 no-op）。
 * media PR 合入后可替换为真实 `attachQuestionKnowledgeLinks(questionId, knowledgeIds)`。
 */
export type AttachQuestionKnowledgeFn = (
  questionId: number,
  knowledgeIds: number[],
  knowledgePoints: string[]
) => void

let attachQuestionKnowledgeImpl: AttachQuestionKnowledgeFn | null = null

/** 供 SP-18 / 测试注入多 KP join 实现 */
export function setAttachQuestionKnowledgeHandler(handler: AttachQuestionKnowledgeFn | null): void {
  attachQuestionKnowledgeImpl = handler
}

export function attachQuestionKnowledgeLinks(
  questionId: number,
  knowledgeIds: number[],
  knowledgePoints: string[]
): void {
  if (!attachQuestionKnowledgeImpl) return
  if (knowledgeIds.length === 0 && knowledgePoints.length === 0) return
  attachQuestionKnowledgeImpl(questionId, knowledgeIds, knowledgePoints)
}
