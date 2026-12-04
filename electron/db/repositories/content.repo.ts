import { getDb } from '../connection'
import { STAGE_CONFIG } from '../../../shared/constants'
import type { KnowledgePoint, Stage, Subject } from '../../../shared/types'

interface SubjectRow {
  id: number
  stage: string
  name: string
  icon: string | null
  sort: number
}

interface KnowledgeRow {
  id: number
  subject_id: number
  grade: number
  parent_id: number | null
  name: string
  sort: number
}

export function listSubjects(stage: Stage = 'primary', grade?: number): Subject[] {
  const rows = getDb()
    .prepare('SELECT id, stage, name, icon, sort FROM bank.subject WHERE stage = ? ORDER BY sort ASC, id ASC')
    .all(stage) as SubjectRow[]

  let list = rows.map((row) => ({
    id: row.id,
    stage: row.stage as Stage,
    name: row.name,
    icon: row.icon ?? 'pi pi-circle',
    sort: row.sort
  }))

  if (grade) {
    const allowed = STAGE_CONFIG[stage]?.subjectsByGrade?.[grade]
    if (allowed) list = list.filter((item) => allowed.includes(item.name))
  }
  return list
}

export function getSubject(id: number): Subject | null {
  const row = getDb()
    .prepare('SELECT id, stage, name, icon, sort FROM bank.subject WHERE id = ?')
    .get(id) as SubjectRow | undefined
  if (!row) return null
  return {
    id: row.id,
    stage: row.stage as Stage,
    name: row.name,
    icon: row.icon ?? 'pi pi-circle',
    sort: row.sort
  }
}

export function listKnowledgeTree(subjectId: number, grade: number): KnowledgePoint[] {
  const rows = getDb()
    .prepare(
      'SELECT id, subject_id, grade, parent_id, name, sort FROM bank.knowledge_point WHERE subject_id = ? AND grade = ? ORDER BY sort ASC, id ASC'
    )
    .all(subjectId, grade) as KnowledgeRow[]

  const nodes = new Map<number, KnowledgePoint>()
  const roots: KnowledgePoint[] = []

  for (const row of rows) {
    nodes.set(row.id, {
      id: row.id,
      subjectId: row.subject_id,
      grade: row.grade,
      parentId: row.parent_id,
      name: row.name,
      sort: row.sort,
      children: []
    })
  }

  for (const node of nodes.values()) {
    if (node.parentId && nodes.has(node.parentId)) {
      nodes.get(node.parentId)!.children!.push(node)
    } else {
      roots.push(node)
    }
  }
  return roots
}

/**
 * 按名称找或建知识点叶子（对齐 WN tag：chips = 选/建叶子）。
 * 返回去重后的 id 列表；调用方把首个当作主 knowledge_id。
 */
export function ensureKnowledgeLeaves(
  subjectId: number,
  grade: number,
  names: string[]
): { ids: number[]; names: string[] } {
  const db = getDb()
  const normalized = [
    ...new Set(
      names
        .map((name) => name.trim())
        .filter((name) => name.length > 0)
        .slice(0, 20)
    )
  ]
  if (normalized.length === 0) return { ids: [], names: [] }

  const find = db.prepare(
    'SELECT id FROM bank.knowledge_point WHERE subject_id = ? AND grade = ? AND name = ? AND parent_id IS NULL LIMIT 1'
  )
  const findAny = db.prepare(
    'SELECT id FROM bank.knowledge_point WHERE subject_id = ? AND grade = ? AND name = ? LIMIT 1'
  )
  const insert = db.prepare(
    'INSERT INTO bank.knowledge_point(subject_id, grade, parent_id, name, sort) VALUES (?, ?, NULL, ?, ?)'
  )
  const maxSort = db
    .prepare(
      'SELECT COALESCE(MAX(sort), 0) AS m FROM bank.knowledge_point WHERE subject_id = ? AND grade = ?'
    )
    .get(subjectId, grade) as { m: number }

  let nextSort = (maxSort?.m ?? 0) + 1
  const ids: number[] = []
  for (const name of normalized) {
    const existing =
      (find.get(subjectId, grade, name) as { id: number } | undefined) ||
      (findAny.get(subjectId, grade, name) as { id: number } | undefined)
    if (existing) {
      ids.push(existing.id)
      continue
    }
    const result = insert.run(subjectId, grade, name, nextSort++)
    ids.push(Number(result.lastInsertRowid))
  }
  return { ids, names: normalized }
}

/** 写入一题的多知识点关联（全量替换） */
export function setQuestionKnowledgeLinks(questionId: number, knowledgeIds: number[]): void {
  const db = getDb()
  db.prepare('DELETE FROM bank.question_knowledge WHERE question_id = ?').run(questionId)
  const insert = db.prepare(
    'INSERT OR IGNORE INTO bank.question_knowledge(question_id, knowledge_id, sort) VALUES (?, ?, ?)'
  )
  knowledgeIds.forEach((knowledgeId, index) => {
    insert.run(questionId, knowledgeId, index)
  })
}

export function knowledgeIdsUnder(subjectId: number, grade: number, ids: number[]): number[] {
  if (ids.length === 0) return []
  const all = getDb()
    .prepare('SELECT id, parent_id FROM bank.knowledge_point WHERE subject_id = ? AND grade = ?')
    .all(subjectId, grade) as { id: number; parent_id: number | null }[]
  const children = new Map<number, number[]>()
  for (const row of all) {
    if (row.parent_id) {
      if (!children.has(row.parent_id)) children.set(row.parent_id, [])
      children.get(row.parent_id)!.push(row.id)
    }
  }
  const result = new Set<number>()
  const walk = (id: number): void => {
    result.add(id)
    for (const child of children.get(id) ?? []) walk(child)
  }
  ids.forEach(walk)
  return [...result]
}
