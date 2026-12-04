/**
 * 空图资产补全钩子。物理列由 SP-18 media/schema 拥有；
 * 列未就绪时检测后 no-op，避免本切片做 schema migration。
 */
import { getDb } from '../connection'
import {
  hasAnyMediaAsset,
  mergeEmptyMediaAssets,
  type QuestionMediaAssets
} from '../../../shared/question-media'

const MEDIA_COLUMNS = [
  'original_image',
  'has_figure',
  'figure_svg',
  'figure_image',
  'figure_upload_image',
  'figure_source',
  'figure_scale',
  'figure_align',
  'analysis_figure_svg'
] as const

let mediaColumnsCache: Set<string> | null = null

function listQuestionColumns(): Set<string> {
  if (mediaColumnsCache) return mediaColumnsCache
  try {
    const rows = getDb().prepare('PRAGMA bank.table_info(question)').all() as { name: string }[]
    mediaColumnsCache = new Set(rows.map((row) => row.name))
  } catch {
    mediaColumnsCache = new Set()
  }
  return mediaColumnsCache
}

/** 测试或 media 迁移后可清缓存 */
export function resetQuestionMediaColumnCache(): void {
  mediaColumnsCache = null
}

function readExistingMedia(questionId: number, columns: Set<string>): QuestionMediaAssets {
  const selectCols = MEDIA_COLUMNS.filter((col) => columns.has(col))
  if (selectCols.length === 0) return {}
  const row = getDb()
    .prepare(`SELECT ${selectCols.join(', ')} FROM bank.question WHERE id = ?`)
    .get(questionId) as Record<string, unknown> | undefined
  if (!row) return {}
  return {
    originalImage: (row.original_image as string | null | undefined) ?? null,
    hasFigure:
      row.has_figure === undefined || row.has_figure === null ? null : Boolean(row.has_figure),
    figureSvg: (row.figure_svg as string | null | undefined) ?? null,
    figureImage: (row.figure_image as string | null | undefined) ?? null,
    figureUploadImage: (row.figure_upload_image as string | null | undefined) ?? null,
    figureSource: (row.figure_source as QuestionMediaAssets['figureSource']) ?? null,
    figureScale: (row.figure_scale as number | null | undefined) ?? null,
    figureAlign: (row.figure_align as QuestionMediaAssets['figureAlign']) ?? null,
    analysisFigureSvg: (row.analysis_figure_svg as string | null | undefined) ?? null
  }
}

/**
 * link 时空资产补全；create 时写入可用列。
 * 无媒体列时静默跳过（等 SP-18）。
 */
export function applyQuestionMediaAssets(
  questionId: number,
  incoming: QuestionMediaAssets | null | undefined,
  mode: 'create' | 'link'
): void {
  if (!hasAnyMediaAsset(incoming) && !incoming?.hasFigure) return
  const columns = listQuestionColumns()
  const writable = MEDIA_COLUMNS.filter((col) => columns.has(col))
  if (writable.length === 0) return

  const existing = mode === 'link' ? readExistingMedia(questionId, columns) : {}
  const merged =
    mode === 'link' ? mergeEmptyMediaAssets(existing, incoming) : mergeEmptyMediaAssets({}, incoming)

  const sets: string[] = []
  const params: unknown[] = []

  const put = (col: string, value: unknown): void => {
    if (!columns.has(col)) return
    sets.push(`${col} = ?`)
    params.push(value)
  }

  if (columns.has('original_image') && merged.originalImage != null) {
    if (mode === 'create' || !existing.originalImage) put('original_image', merged.originalImage)
  }
  if (columns.has('figure_svg') && merged.figureSvg != null) {
    if (mode === 'create' || !existing.figureSvg) put('figure_svg', merged.figureSvg)
  }
  if (columns.has('figure_image') && merged.figureImage != null) {
    if (mode === 'create' || !existing.figureImage) put('figure_image', merged.figureImage)
  }
  if (columns.has('figure_upload_image') && merged.figureUploadImage != null) {
    if (mode === 'create' || !existing.figureUploadImage) {
      put('figure_upload_image', merged.figureUploadImage)
    }
  }
  if (columns.has('analysis_figure_svg') && merged.analysisFigureSvg != null) {
    if (mode === 'create' || !existing.analysisFigureSvg) {
      put('analysis_figure_svg', merged.analysisFigureSvg)
    }
  }
  if (columns.has('has_figure') && merged.hasFigure != null) {
    if (mode === 'create' || existing.hasFigure == null) {
      put('has_figure', merged.hasFigure ? 1 : 0)
    }
  }
  if (columns.has('figure_source') && merged.figureSource != null) {
    if (mode === 'create' || !existing.figureSource) put('figure_source', merged.figureSource)
  }
  if (columns.has('figure_scale') && merged.figureScale != null) {
    if (mode === 'create' || existing.figureScale == null) put('figure_scale', merged.figureScale)
  }
  if (columns.has('figure_align') && merged.figureAlign != null) {
    if (mode === 'create' || !existing.figureAlign) put('figure_align', merged.figureAlign)
  }

  if (sets.length === 0) return
  params.push(questionId)
  getDb()
    .prepare(
      `UPDATE bank.question SET ${sets.join(', ')}, updated_at = datetime('now','localtime') WHERE id = ?`
    )
    .run(...params)
}
