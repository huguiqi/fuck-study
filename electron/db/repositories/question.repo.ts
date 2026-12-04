import { createHash } from 'node:crypto'
import { getDb } from '../connection'
import {
  deleteQuestionMediaDir,
  readQuestionMedia,
  writeQuestionMedia,
  type QuestionMediaKind
} from '../question-media'
import { CUSTOM_QUESTION_ID_BASE } from '../../../shared/constants'
import { fingerprintMaterial } from '../../../shared/fingerprint'
import {
  DEFAULT_FIGURE_ALIGN,
  DEFAULT_FIGURE_SCALE,
  normalizeFigureAlign,
  normalizeFigureScale,
  normalizeFigureSource,
  type FigureAlign,
  type FigureSource
} from '../../../shared/figure-scale'
import { mergeEmptyMediaAssets, type QuestionMediaAssets } from '../../../shared/question-media'
import { normalizeKnowledgeTags, resolveKnowledgeIds } from '../../../shared/bank-ai-gate'
import type {
  NewQuestion,
  Question,
  QuestionFilter,
  QuestionPage,
  QuestionType,
  WrongBookDuplicateHit
} from '../../../shared/types'

export interface QuestionRow {
  id: number
  subject_id: number
  stage: string
  grade: number
  knowledge_id: number | null
  knowledge_name?: string | null
  type: string
  difficulty: number
  stem: string
  options: string | null
  answer: string
  solution: string | null
  score: number
  source: string | null
  original_image?: string | null
  has_figure?: number | null
  figure_svg?: string | null
  figure_image?: string | null
  figure_upload_image?: string | null
  figure_source?: string | null
  figure_scale?: number | null
  figure_align?: string | null
  analysis_figure_svg?: string | null
}

const BASE_SELECT = `
  SELECT q.id, q.subject_id, q.stage, q.grade, q.knowledge_id, k.name AS knowledge_name,
         q.type, q.difficulty, q.stem, q.options, q.answer, q.solution, q.score, q.source,
         q.original_image, q.has_figure, q.figure_svg, q.figure_image, q.figure_upload_image,
         q.figure_source, q.figure_scale, q.figure_align, q.analysis_figure_svg
  FROM bank.question q
  LEFT JOIN bank.knowledge_point k ON k.id = q.knowledge_id
`

function parseJson(value: string | null): unknown {
  if (!value) return null
  try {
    return JSON.parse(value)
  } catch {
    return value
  }
}

function resolveMediaField(
  questionId: number,
  columnValue: string | null | undefined
): string | null {
  return readQuestionMedia(questionId, columnValue)
}

function loadKnowledgeIds(questionId: number): { ids: number[]; names: string[] } {
  const rows = getDb()
    .prepare(
      `SELECT qk.knowledge_id AS id, kp.name AS name
       FROM bank.question_knowledge qk
       LEFT JOIN bank.knowledge_point kp ON kp.id = qk.knowledge_id
       WHERE qk.question_id = ?
       ORDER BY qk.sort ASC, qk.knowledge_id ASC`
    )
    .all(questionId) as { id: number; name: string | null }[]
  return {
    ids: rows.map((row) => row.id),
    names: rows.map((row) => row.name ?? '')
  }
}

function resolvePrimaryKnowledgeId(
  input: Pick<NewQuestion, 'knowledgeId' | 'knowledgeIds'>
): number | null {
  if (input.knowledgeIds && input.knowledgeIds.length > 0) {
    return input.knowledgeIds[0] ?? null
  }
  return input.knowledgeId ?? null
}

/** Resolve knowledgeIds for create/update; also match knowledgePoints tags when ids absent. */
function normalizeKnowledgeIds(input: NewQuestion): number[] {
  const fromList = (input.knowledgeIds ?? []).filter(
    (id): id is number => Number.isInteger(id) && id > 0
  )
  if (fromList.length > 0) {
    const seen = new Set<number>()
    const unique: number[] = []
    for (const id of fromList) {
      if (seen.has(id)) continue
      seen.add(id)
      unique.push(id)
    }
    return unique
  }
  const points = normalizeKnowledgeTags(input.knowledgePoints)
  if (points.length > 0) {
    try {
      const catalog = getDb()
        .prepare(
          'SELECT id, name FROM bank.knowledge_point WHERE subject_id = ? AND grade = ? ORDER BY sort ASC, id ASC'
        )
        .all(input.subjectId, input.grade) as { id: number; name: string }[]
      const resolved = resolveKnowledgeIds(points, catalog)
      if (resolved.length > 0) return resolved
    } catch {
      // catalog lookup optional
    }
  }
  if (input.knowledgeId != null && Number.isInteger(input.knowledgeId) && input.knowledgeId > 0) {
    return [input.knowledgeId]
  }
  return []
}

function syncQuestionKnowledge(questionId: number, knowledgeIds: number[]): void {
  const db = getDb()
  db.prepare('DELETE FROM bank.question_knowledge WHERE question_id = ?').run(questionId)
  const insert = db.prepare(
    'INSERT OR IGNORE INTO bank.question_knowledge(question_id, knowledge_id, sort) VALUES (?, ?, ?)'
  )
  knowledgeIds.forEach((knowledgeId, index) => {
    insert.run(questionId, knowledgeId, index)
  })
}

/** SP-18 API：写入/替换 question_knowledge（错题归档等多 KP 入口） */
export function syncQuestionKnowledgeIds(questionId: number, knowledgeIds: number[]): void {
  const unique: number[] = []
  const seen = new Set<number>()
  for (const id of knowledgeIds) {
    if (!Number.isInteger(id) || id <= 0 || seen.has(id)) continue
    seen.add(id)
    unique.push(id)
  }
  syncQuestionKnowledge(questionId, unique)
  const primary = unique[0] ?? null
  if (primary != null) {
    getDb()
      .prepare(
        `UPDATE bank.question SET knowledge_id = COALESCE(knowledge_id, ?),
         updated_at = datetime('now','localtime') WHERE id = ?`
      )
      .run(primary, questionId)
  }
}

/** link 已有题：合并知识点（保留已有顺序，追加新 id），走 SP-18 question_knowledge */
export function mergeQuestionKnowledgeIds(questionId: number, incomingIds: number[]): number[] {
  const existing = loadKnowledgeIds(questionId).ids
  const merged = [...existing]
  const seen = new Set(existing)
  for (const id of incomingIds) {
    if (!Number.isInteger(id) || id <= 0 || seen.has(id)) continue
    seen.add(id)
    merged.push(id)
  }
  syncQuestionKnowledgeIds(questionId, merged)
  return merged
}

function isBlankMedia(value: unknown): boolean {
  if (value === undefined || value === null) return true
  if (typeof value === 'string') return value.trim().length === 0
  return false
}

/**
 * link 时空资产补全（大纲 §6.4）：已有不覆盖；空列才写入。
 * 复用 SP-18 writeQuestionMedia，不重复 migration。
 */
export function fillEmptyQuestionMediaOnLink(
  questionId: number,
  incoming: QuestionMediaAssets | null | undefined
): void {
  if (!incoming) return
  const existingSnap = readExistingFigureColumns(questionId)
  const existing: QuestionMediaAssets = {
    originalImage: resolveMediaField(questionId, existingSnap.original_image),
    hasFigure: Boolean(existingSnap.has_figure),
    figureSvg: resolveMediaField(questionId, existingSnap.figure_svg),
    figureImage: resolveMediaField(questionId, existingSnap.figure_image),
    figureUploadImage: resolveMediaField(questionId, existingSnap.figure_upload_image),
    figureSource: existingSnap.figure_source,
    figureScale: existingSnap.figure_scale,
    figureAlign: existingSnap.figure_align,
    analysisFigureSvg: resolveMediaField(questionId, existingSnap.analysis_figure_svg)
  }
  const merged = mergeEmptyMediaAssets(existing, incoming)

  const nextOriginal = isBlankMedia(existing.originalImage)
    ? writeQuestionMedia(questionId, 'original_image', merged.originalImage)
    : existingSnap.original_image
  const nextFigureSvg = isBlankMedia(existing.figureSvg)
    ? writeQuestionMedia(questionId, 'figure_svg', merged.figureSvg)
    : existingSnap.figure_svg
  const nextFigureImage = isBlankMedia(existing.figureImage)
    ? writeQuestionMedia(questionId, 'figure_image', merged.figureImage)
    : existingSnap.figure_image
  const nextFigureUpload = isBlankMedia(existing.figureUploadImage)
    ? writeQuestionMedia(questionId, 'figure_upload_image', merged.figureUploadImage)
    : existingSnap.figure_upload_image
  const nextAnalysis = isBlankMedia(existing.analysisFigureSvg)
    ? writeQuestionMedia(questionId, 'analysis_figure_svg', merged.analysisFigureSvg)
    : existingSnap.analysis_figure_svg

  const hasFigure =
    Boolean(existing.hasFigure) ||
    Boolean(nextFigureSvg) ||
    Boolean(nextFigureImage) ||
    Boolean(nextFigureUpload) ||
    merged.hasFigure === true

  const figureSource = isBlankMedia(existing.figureSource)
    ? normalizeFigureSource(merged.figureSource ?? existingSnap.figure_source, {
        svg: nextFigureSvg,
        image: nextFigureImage,
        upload: nextFigureUpload
      })
    : existingSnap.figure_source
  const figureScale =
    existing.figureScale == null
      ? normalizeFigureScale(merged.figureScale ?? existingSnap.figure_scale)
      : existingSnap.figure_scale
  const figureAlign = isBlankMedia(existing.figureAlign)
    ? normalizeFigureAlign(merged.figureAlign ?? existingSnap.figure_align)
    : existingSnap.figure_align

  getDb()
    .prepare(
      `UPDATE bank.question SET
         original_image = ?, has_figure = ?, figure_svg = ?, figure_image = ?,
         figure_upload_image = ?, figure_source = ?, figure_scale = ?, figure_align = ?,
         analysis_figure_svg = ?, updated_at = datetime('now','localtime')
       WHERE id = ?`
    )
    .run(
      nextOriginal,
      hasFigure ? 1 : 0,
      nextFigureSvg,
      nextFigureImage,
      nextFigureUpload,
      figureSource,
      figureScale,
      figureAlign,
      nextAnalysis,
      questionId
    )
}

type FigureColumnSnapshot = {
  original_image: string | null
  has_figure: number
  figure_svg: string | null
  figure_image: string | null
  figure_upload_image: string | null
  figure_source: FigureSource
  figure_scale: number
  figure_align: FigureAlign
  analysis_figure_svg: string | null
}

function readExistingFigureColumns(questionId: number): FigureColumnSnapshot {
  const row = getDb()
    .prepare(
      `SELECT original_image, has_figure, figure_svg, figure_image, figure_upload_image,
              figure_source, figure_scale, figure_align, analysis_figure_svg
       FROM bank.question WHERE id = ?`
    )
    .get(questionId) as
    | {
        original_image: string | null
        has_figure: number | null
        figure_svg: string | null
        figure_image: string | null
        figure_upload_image: string | null
        figure_source: string | null
        figure_scale: number | null
        figure_align: string | null
        analysis_figure_svg: string | null
      }
    | undefined

  return {
    original_image: row?.original_image ?? null,
    has_figure: row?.has_figure ? 1 : 0,
    figure_svg: row?.figure_svg ?? null,
    figure_image: row?.figure_image ?? null,
    figure_upload_image: row?.figure_upload_image ?? null,
    figure_source: normalizeFigureSource(row?.figure_source, {
      svg: row?.figure_svg,
      image: row?.figure_image,
      upload: row?.figure_upload_image
    }),
    figure_scale: normalizeFigureScale(row?.figure_scale ?? DEFAULT_FIGURE_SCALE),
    figure_align: normalizeFigureAlign(row?.figure_align ?? DEFAULT_FIGURE_ALIGN),
    analysis_figure_svg: row?.analysis_figure_svg ?? null
  }
}

/**
 * 写入图字段。undefined = 保留原值（update 兼容旧调用方）；null/'' = 清空。
 */
function persistFigureColumns(
  questionId: number,
  input: NewQuestion,
  existing?: FigureColumnSnapshot
): FigureColumnSnapshot {
  const base = existing ?? {
    original_image: null,
    has_figure: 0,
    figure_svg: null,
    figure_image: null,
    figure_upload_image: null,
    figure_source: 'svg' as FigureSource,
    figure_scale: DEFAULT_FIGURE_SCALE,
    figure_align: DEFAULT_FIGURE_ALIGN,
    analysis_figure_svg: null
  }

  const pick = (
    kind: QuestionMediaKind,
    next: string | null | undefined,
    prev: string | null
  ): string | null => {
    if (next === undefined) return prev
    return writeQuestionMedia(questionId, kind, next)
  }

  const original_image = pick('original_image', input.originalImage, base.original_image)
  const figure_svg = pick('figure_svg', input.figureSvg, base.figure_svg)
  const figure_image = pick('figure_image', input.figureImage, base.figure_image)
  const figure_upload_image = pick(
    'figure_upload_image',
    input.figureUploadImage,
    base.figure_upload_image
  )
  const analysis_figure_svg = pick(
    'analysis_figure_svg',
    input.analysisFigureSvg,
    base.analysis_figure_svg
  )

  const hasFigure =
    input.hasFigure === true ||
    Boolean(figure_svg) ||
    Boolean(figure_image) ||
    Boolean(figure_upload_image)

  return {
    original_image,
    has_figure: hasFigure ? 1 : 0,
    figure_svg,
    figure_image,
    figure_upload_image,
    figure_source: normalizeFigureSource(input.figureSource ?? base.figure_source, {
      svg: figure_svg,
      image: figure_image,
      upload: figure_upload_image
    }),
    figure_scale: normalizeFigureScale(input.figureScale ?? base.figure_scale),
    figure_align: normalizeFigureAlign(input.figureAlign ?? base.figure_align),
    analysis_figure_svg
  }
}

export function mapQuestion(row: QuestionRow): Question {
  const figureSvg = resolveMediaField(row.id, row.figure_svg)
  const figureImage = resolveMediaField(row.id, row.figure_image)
  const figureUploadImage = resolveMediaField(row.id, row.figure_upload_image)
  const { ids: knowledgeIds, names: knowledgeNames } = loadKnowledgeIds(row.id)
  const resolvedIds =
    knowledgeIds.length > 0
      ? knowledgeIds
      : row.knowledge_id != null
        ? [row.knowledge_id]
        : []

  return {
    id: row.id,
    subjectId: row.subject_id,
    stage: row.stage as Question['stage'],
    grade: row.grade,
    knowledgeId: row.knowledge_id ?? resolvedIds[0] ?? null,
    knowledgeName: row.knowledge_name ?? null,
    knowledgeIds: resolvedIds,
    knowledgeNames:
      knowledgeNames.length > 0
        ? knowledgeNames
        : row.knowledge_name
          ? [row.knowledge_name]
          : [],
    type: row.type as QuestionType,
    difficulty: row.difficulty,
    stem: row.stem,
    options: parseJson(row.options),
    answer: parseJson(row.answer) as Question['answer'],
    solution: row.solution,
    score: row.score,
    source: row.source,
    originalImage: resolveMediaField(row.id, row.original_image),
    hasFigure: Boolean(row.has_figure) || Boolean(figureSvg || figureImage || figureUploadImage),
    figureSvg,
    figureImage,
    figureUploadImage,
    figureSource: normalizeFigureSource(row.figure_source, {
      svg: figureSvg,
      image: figureImage,
      upload: figureUploadImage
    }),
    figureScale: normalizeFigureScale(row.figure_scale),
    figureAlign: normalizeFigureAlign(row.figure_align),
    analysisFigureSvg: resolveMediaField(row.id, row.analysis_figure_svg)
  }
}

export function fingerprintOf(input: {
  subjectId: number
  grade: number
  type: string
  stem: string
  options?: unknown
}): string {
  return createHash('sha1').update(fingerprintMaterial(input)).digest('hex')
}

export function findQuestionIdByFingerprint(fingerprint: string): number | null {
  const row = getDb()
    .prepare('SELECT id FROM bank.question WHERE fingerprint = ?')
    .get(fingerprint) as { id: number } | undefined
  return row?.id ?? null
}

export function findDuplicateQuestion(input: {
  subjectId: number
  grade: number
  type: string
  stem: string
  options?: unknown
}): WrongBookDuplicateHit | null {
  const fingerprint = fingerprintOf(input)
  const row = getDb()
    .prepare(
      `SELECT q.id, q.stem, q.subject_id, q.grade, q.type, q.knowledge_id, q.source,
              k.name AS knowledge_name
       FROM bank.question q
       LEFT JOIN bank.knowledge_point k ON k.id = q.knowledge_id
       WHERE q.fingerprint = ?`
    )
    .get(fingerprint) as
    | {
        id: number
        stem: string
        subject_id: number
        grade: number
        type: string
        knowledge_id: number | null
        source: string | null
        knowledge_name: string | null
      }
    | undefined
  if (!row) return null
  return {
    questionId: row.id,
    stem: row.stem,
    subjectId: row.subject_id,
    grade: row.grade,
    type: row.type as QuestionType,
    knowledgeId: row.knowledge_id,
    knowledgeName: row.knowledge_name,
    source: row.source
  }
}

/**
 * link-or-insert：指纹命中则返回已有题；否则 create。
 * UNIQUE 竞态时回查 fingerprint。
 */
export function linkOrInsertQuestion(input: NewQuestion): { question: Question; linked: boolean } {
  const fingerprint = fingerprintOf({
    subjectId: input.subjectId,
    grade: input.grade,
    type: input.type,
    stem: input.stem,
    options: input.options ?? undefined
  })
  const existingId = findQuestionIdByFingerprint(fingerprint)
  if (existingId) {
    const question = getQuestion(existingId)
    if (question) return { question, linked: true }
  }

  try {
    return { question: createQuestion(input), linked: false }
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    if (message.includes('UNIQUE')) {
      const again = findQuestionIdByFingerprint(fingerprint)
      if (again) {
        const question = getQuestion(again)
        if (question) return { question, linked: true }
      }
    }
    throw error
  }
}

function buildWhere(filter: QuestionFilter): { sql: string; params: unknown[] } {
  const clauses: string[] = []
  const params: unknown[] = []

  if (filter.stage) {
    clauses.push('q.stage = ?')
    params.push(filter.stage)
  }
  if (filter.subjectId) {
    clauses.push('q.subject_id = ?')
    params.push(filter.subjectId)
  }
  if (filter.grade) {
    clauses.push('q.grade = ?')
    params.push(filter.grade)
  }
  if (filter.types && filter.types.length > 0) {
    clauses.push(`q.type IN (${filter.types.map(() => '?').join(',')})`)
    params.push(...filter.types)
  }
  if (filter.difficulties && filter.difficulties.length > 0) {
    clauses.push(`q.difficulty IN (${filter.difficulties.map(() => '?').join(',')})`)
    params.push(...filter.difficulties)
  }
  if (filter.knowledgeIds && filter.knowledgeIds.length > 0) {
    const placeholders = filter.knowledgeIds.map(() => '?').join(',')
    // 主列或关联表任一命中
    clauses.push(
      `(q.knowledge_id IN (${placeholders}) OR q.id IN (
        SELECT question_id FROM bank.question_knowledge WHERE knowledge_id IN (${placeholders})
      ))`
    )
    params.push(...filter.knowledgeIds, ...filter.knowledgeIds)
  }
  if (filter.keyword) {
    const keyword = filter.keyword.trim().replace(/[\\%_]/g, (char) => `\\${char}`)
    clauses.push("q.stem LIKE ? ESCAPE '\\'")
    params.push(`%${keyword}%`)
  }

  return {
    sql: clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '',
    params
  }
}

export function pageQuestions(filter: QuestionFilter): QuestionPage {
  const page = Math.max(1, filter.page ?? 1)
  const pageSize = Math.min(100, Math.max(1, filter.pageSize ?? 20))
  const where = buildWhere(filter)
  const db = getDb()

  const total = (
    db
      .prepare(`SELECT COUNT(*) AS count FROM bank.question q ${where.sql}`)
      .get(...where.params) as { count: number }
  ).count

  const rows = db
    .prepare(`${BASE_SELECT} ${where.sql} ORDER BY q.id DESC LIMIT ? OFFSET ?`)
    .all(...where.params, pageSize, (page - 1) * pageSize) as QuestionRow[]

  return { items: rows.map(mapQuestion), total, page, pageSize }
}

export function sampleQuestions(filter: QuestionFilter, limit: number): Question[] {
  const where = buildWhere(filter)
  const size = Math.min(200, Math.max(1, Math.floor(limit)))
  const rows = getDb()
    .prepare(`${BASE_SELECT} ${where.sql} ORDER BY RANDOM() LIMIT ?`)
    .all(...where.params, Math.min(600, size * 3)) as QuestionRow[]
  const seen = new Set<string>()
  const picked: Question[] = []
  for (const row of rows) {
    const question = mapQuestion(row)
    const key = `${question.type}|${question.stem.trim()}|${JSON.stringify(question.options ?? null)}`
    if (seen.has(key)) continue
    seen.add(key)
    picked.push(question)
    if (picked.length >= size) break
  }
  return picked
}

export function getQuestion(id: number): Question | null {
  if (id >= CUSTOM_QUESTION_ID_BASE) {
    const row = getDb()
      .prepare(
        `SELECT cq.id + ? AS id, cq.subject_id, 'primary' AS stage, cq.grade, cq.knowledge_id,
                k.name AS knowledge_name, cq.type, cq.difficulty, cq.stem, cq.options, cq.answer,
                cq.solution, cq.score, cq.source,
                NULL AS original_image, 0 AS has_figure, NULL AS figure_svg, NULL AS figure_image,
                NULL AS figure_upload_image, 'svg' AS figure_source, 100 AS figure_scale,
                'center' AS figure_align, NULL AS analysis_figure_svg
         FROM custom_question cq
         LEFT JOIN bank.knowledge_point k ON k.id = cq.knowledge_id
         WHERE cq.id = ?`
      )
      .get(CUSTOM_QUESTION_ID_BASE, id - CUSTOM_QUESTION_ID_BASE) as QuestionRow | undefined
    if (!row) return null
    const question = mapQuestion(row)
    // 自定义题无关联表，用单 knowledge_id
    if (row.knowledge_id != null) {
      question.knowledgeIds = [row.knowledge_id]
      question.knowledgeNames = row.knowledge_name ? [row.knowledge_name] : []
    }
    return question
  }
  const row = getDb().prepare(`${BASE_SELECT} WHERE q.id = ?`).get(id) as QuestionRow | undefined
  return row ? mapQuestion(row) : null
}

export function pickRandomQuestions(
  filter: QuestionFilter,
  count: number,
  exclude: number[] = []
): Question[] {
  const where = buildWhere(filter)
  const conditions: string[] = []
  const params: unknown[] = [...where.params]

  if (where.sql) conditions.push(where.sql.replace(/^WHERE\s+/, ''))
  if (exclude.length > 0) {
    conditions.push(`q.id NOT IN (${exclude.map(() => '?').join(',')})`)
    params.push(...exclude)
  }

  const sql = `${BASE_SELECT} ${conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''} ORDER BY RANDOM() LIMIT ?`
  const rows = getDb().prepare(sql).all(...params, Math.max(1, count)) as QuestionRow[]
  return rows.map(mapQuestion)
}

export function createQuestion(input: NewQuestion): Question {
  const db = getDb()
  const fingerprint = fingerprintOf({
    subjectId: input.subjectId,
    grade: input.grade,
    type: input.type,
    stem: input.stem,
    options: input.options ?? undefined
  })
  const subject = db.prepare('SELECT stage FROM bank.subject WHERE id = ?').get(input.subjectId) as
    | { stage: string }
    | undefined
  if (!subject) throw new Error('学科不存在')

  const knowledgeIds = normalizeKnowledgeIds(input)
  const primaryKnowledgeId = resolvePrimaryKnowledgeId({
    knowledgeId: input.knowledgeId,
    knowledgeIds
  })

  const result = db
    .prepare(
      `INSERT INTO bank.question(
         subject_id, stage, grade, knowledge_id, type, difficulty, stem, options, answer,
         solution, score, source, fingerprint,
         original_image, has_figure, figure_svg, figure_image, figure_upload_image,
         figure_source, figure_scale, figure_align, analysis_figure_svg
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 0, NULL, NULL, NULL, 'svg', 100, 'center', NULL)`
    )
    .run(
      input.subjectId,
      subject.stage,
      input.grade,
      primaryKnowledgeId,
      input.type,
      input.difficulty ?? 2,
      input.stem,
      input.options === undefined || input.options === null ? null : JSON.stringify(input.options),
      JSON.stringify(input.answer),
      input.solution ?? null,
      input.score ?? 2,
      input.source ?? '手动录入',
      fingerprint
    )

  const questionId = Number(result.lastInsertRowid)
  const media = persistFigureColumns(questionId, input)
  db.prepare(
    `UPDATE bank.question SET
       original_image = ?, has_figure = ?, figure_svg = ?, figure_image = ?,
       figure_upload_image = ?, figure_source = ?, figure_scale = ?, figure_align = ?,
       analysis_figure_svg = ?, updated_at = datetime('now','localtime')
     WHERE id = ?`
  ).run(
    media.original_image,
    media.has_figure,
    media.figure_svg,
    media.figure_image,
    media.figure_upload_image,
    media.figure_source,
    media.figure_scale,
    media.figure_align,
    media.analysis_figure_svg,
    questionId
  )
  syncQuestionKnowledge(questionId, knowledgeIds)
  return getQuestion(questionId)!
}

export function updateQuestion(id: number, input: NewQuestion): Question {
  const db = getDb()
  const subject = db.prepare('SELECT stage FROM bank.subject WHERE id = ?').get(input.subjectId) as
    | { stage: string }
    | undefined
  if (!subject) throw new Error('学科不存在')

  const fingerprint = fingerprintOf({
    subjectId: input.subjectId,
    grade: input.grade,
    type: input.type,
    stem: input.stem,
    options: input.options ?? undefined
  })

  const knowledgeIds = normalizeKnowledgeIds(input)
  const primaryKnowledgeId = resolvePrimaryKnowledgeId({
    knowledgeId: input.knowledgeId,
    knowledgeIds
  })
  const media = persistFigureColumns(id, input, readExistingFigureColumns(id))

  db.prepare(
    `UPDATE bank.question SET subject_id = ?, stage = ?, grade = ?, knowledge_id = ?, type = ?,
       difficulty = ?, stem = ?, options = ?, answer = ?, solution = ?, score = ?, source = ?,
       fingerprint = ?,
       original_image = ?, has_figure = ?, figure_svg = ?, figure_image = ?,
       figure_upload_image = ?, figure_source = ?, figure_scale = ?, figure_align = ?,
       analysis_figure_svg = ?,
       updated_at = datetime('now','localtime')
     WHERE id = ?`
  ).run(
    input.subjectId,
    subject.stage,
    input.grade,
    primaryKnowledgeId,
    input.type,
    input.difficulty ?? 2,
    input.stem,
    input.options === undefined || input.options === null ? null : JSON.stringify(input.options),
    JSON.stringify(input.answer),
    input.solution ?? null,
    input.score ?? 2,
    input.source ?? '手动录入',
    fingerprint,
    media.original_image,
    media.has_figure,
    media.figure_svg,
    media.figure_image,
    media.figure_upload_image,
    media.figure_source,
    media.figure_scale,
    media.figure_align,
    media.analysis_figure_svg,
    id
  )
  syncQuestionKnowledge(id, knowledgeIds)
  return getQuestion(id)!
}

export function deleteQuestion(id: number): void {
  getDb().prepare('DELETE FROM bank.paper_question WHERE question_id = ?').run(id)
  getDb().prepare('DELETE FROM bank.question_knowledge WHERE question_id = ?').run(id)
  getDb().prepare('DELETE FROM bank.question WHERE id = ?').run(id)
  deleteQuestionMediaDir(id)
}

/** 按列读出媒体（供 IPC question:media） */
export function getQuestionMediaColumn(
  questionId: number,
  kind: QuestionMediaKind
): string | null {
  const columnByKind: Record<QuestionMediaKind, string> = {
    original_image: 'original_image',
    figure_image: 'figure_image',
    figure_upload_image: 'figure_upload_image',
    figure_svg: 'figure_svg',
    analysis_figure_svg: 'analysis_figure_svg'
  }
  const column = columnByKind[kind]
  const row = getDb()
    .prepare(`SELECT ${column} AS value FROM bank.question WHERE id = ?`)
    .get(questionId) as { value: string | null } | undefined
  if (!row) return null
  return readQuestionMedia(questionId, row.value)
}

export function typeStats(filter: QuestionFilter): { type: QuestionType; count: number }[] {
  const where = buildWhere(filter)
  return getDb()
    .prepare(`SELECT q.type AS type, COUNT(*) AS count FROM bank.question q ${where.sql} GROUP BY q.type`)
    .all(...where.params) as { type: QuestionType; count: number }[]
}

export function countQuestions(filter: QuestionFilter): number {
  const where = buildWhere(filter)
  return (
    getDb()
      .prepare(`SELECT COUNT(*) AS count FROM bank.question q ${where.sql}`)
      .get(...where.params) as { count: number }
  ).count
}
