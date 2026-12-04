/**
 * 多知识点同步（SP-22 调用侧）。
 *
 * SP-18（media/schema）拥有 `bank.question_knowledge` 关联表与图列迁移。
 * 本文件不改 schema.ts：表未就绪时安全 no-op，仅保证 create 载荷里的 knowledgeIds 可调用本 helper。
 *
 * TODO(SP-18): 合并后可改为直接 import 正式 helper，或让 createQuestion 内建同步。
 */
import { getDb } from '../connection'

export interface SyncQuestionKnowledgeResult {
  synced: boolean
  written: number
  reason?: string
}

function hasQuestionKnowledgeTable(): boolean {
  try {
    const row = getDb()
      .prepare(
        "SELECT name FROM bank.sqlite_master WHERE type = 'table' AND name = 'question_knowledge'"
      )
      .get() as { name?: string } | undefined
    return Boolean(row?.name)
  } catch {
    return false
  }
}

/**
 * 将 knowledgeIds 写入关联表；首个视为主 KP（sort=0）。
 * 表不存在时返回 synced:false（调用方仍应写 question.knowledge_id）。
 */
export function syncQuestionKnowledgeTags(
  questionId: number,
  knowledgeIds: number[]
): SyncQuestionKnowledgeResult {
  const ids = [...new Set(knowledgeIds.filter((id) => Number.isInteger(id) && id > 0))]
  if (!ids.length) {
    return { synced: false, written: 0, reason: 'empty' }
  }

  if (!hasQuestionKnowledgeTable()) {
    return {
      synced: false,
      written: 0,
      reason: 'question_knowledge table not ready (SP-18)'
    }
  }

  const db = getDb()
  const clear = db.prepare('DELETE FROM bank.question_knowledge WHERE question_id = ?')
  const insert = db.prepare(
    'INSERT OR IGNORE INTO bank.question_knowledge(question_id, knowledge_id, sort) VALUES (?, ?, ?)'
  )

  const tx = db.transaction(() => {
    clear.run(questionId)
    let written = 0
    ids.forEach((knowledgeId, index) => {
      const result = insert.run(questionId, knowledgeId, index)
      if (result.changes > 0) written += 1
    })
    return written
  })

  const written = tx()
  return { synced: true, written }
}

/** 读回关联表 id 列表；表缺失时返回 [] */
export function listQuestionKnowledgeIds(questionId: number): number[] {
  if (!hasQuestionKnowledgeTable()) return []
  try {
    const rows = getDb()
      .prepare(
        'SELECT knowledge_id AS id FROM bank.question_knowledge WHERE question_id = ? ORDER BY sort ASC, knowledge_id ASC'
      )
      .all(questionId) as { id: number }[]
    return rows.map((row) => row.id)
  } catch {
    return []
  }
}
