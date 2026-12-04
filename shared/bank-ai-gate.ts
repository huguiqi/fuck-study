/**
 * 题库新增/批量 AI 闸门纯函数（P3 / SP-22）。
 * 批量策略 (b)：已有完整答案+解析可跳过 AI，仍须人工确认。
 * knowledge_id ≡ WN tag；多标签经 knowledgeIds[] / knowledgePoints 传递，关联表由 SP-18 落库。
 */

export interface BankKnowledgeCatalogItem {
  id: number
  name: string
}

/** 图字段：与 SP-18 NewQuestion 对齐；本切片只透传，不改 schema */
export interface BankQuestionImageFields {
  originalImage?: string | null
  hasFigure?: boolean
  figureSvg?: string | null
  figureImage?: string | null
  figureUploadImage?: string | null
  figureSource?: 'svg' | 'image' | 'upload'
  figureScale?: number
  figureAlign?: 'left' | 'center' | 'right'
  analysisFigureSvg?: string | null
}

export interface BankGateDraft extends BankQuestionImageFields {
  subjectName?: string
  subjectId?: number | null
  grade: number
  type: string
  difficulty: number
  stem: string
  options?: unknown
  /** 规范化后的答案文本（校验 UI 编辑） */
  answerText: string
  solution: string
  score?: number
  source?: string | null
  /** WN-style tags；入库前解析为 knowledgeIds */
  knowledgePoints: string[]
  /** 已解析的知识点 id（可选；优先于 knowledgePoints 匹配） */
  knowledgeIds?: number[]
  /** 是否已跳过 AI（策略 b） */
  skippedAi?: boolean
}

export function hasCompleteAnswerAndAnalysis(
  answer: unknown,
  solution: unknown
): boolean {
  const answerText =
    typeof answer === 'string'
      ? answer.trim()
      : answer === null || answer === undefined
        ? ''
        : String(answer).trim()
  const solutionText = typeof solution === 'string' ? solution.trim() : ''
  return answerText.length > 0 && solutionText.length > 0
}

export function normalizeKnowledgeTags(value: unknown): string[] {
  if (value === undefined || value === null || value === '') return []
  const raw: unknown[] = typeof value === 'string'
    ? value.split(/[、，,;；|/｜\n]+/)
    : Array.isArray(value)
      ? value
      : []
  const seen = new Set<string>()
  const points: string[] = []
  for (const item of raw) {
    const text = typeof item === 'string' ? item.trim() : String(item ?? '').trim()
    if (!text) continue
    const clipped = text.slice(0, 200)
    const key = clipped.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    points.push(clipped)
    if (points.length >= 32) break
  }
  return points
}

/** 按名称精确/包含匹配 catalog；未命中的 tag 仍保留在 knowledgePoints 供 UI 展示 */
export function resolveKnowledgeIds(
  points: string[],
  catalog: BankKnowledgeCatalogItem[]
): number[] {
  if (!points.length || !catalog.length) return []
  const byExact = new Map(catalog.map((item) => [item.name.trim().toLowerCase(), item.id]))
  const ids: number[] = []
  const seen = new Set<number>()

  for (const point of points) {
    const key = point.trim().toLowerCase()
    if (!key) continue
    let id = byExact.get(key)
    if (id === undefined) {
      const fuzzy = catalog.find(
        (item) =>
          item.name.toLowerCase().includes(key) || key.includes(item.name.toLowerCase())
      )
      id = fuzzy?.id
    }
    if (id === undefined || seen.has(id)) continue
    seen.add(id)
    ids.push(id)
  }
  return ids
}

export function primaryKnowledgeId(
  knowledgeIds: number[] | undefined,
  fallback?: number | null
): number | null {
  if (knowledgeIds && knowledgeIds.length > 0) return knowledgeIds[0]
  return fallback ?? null
}

export function extractImageFields(row: Record<string, unknown>): BankQuestionImageFields {
  const pick = (keys: string[]): string | null | undefined => {
    for (const key of keys) {
      const value = row[key]
      if (typeof value === 'string' && value.trim()) return value.trim()
    }
    return undefined
  }

  const originalImage =
    pick(['originalImage', 'originalImageUrl', 'original_image']) ??
    extractFirstImageDataUrl(row.images)
  const figureSvg = pick(['figureSvg', 'figure_svg'])
  const figureImage = pick(['figureImage', 'figure_image'])
  const figureUploadImage = pick(['figureUploadImage', 'figure_upload_image'])
  const analysisFigureSvg = pick(['analysisFigureSvg', 'analysis_figure_svg'])
  const figureSourceRaw = pick(['figureSource', 'figure_source'])
  const figureSource =
    figureSourceRaw === 'svg' || figureSourceRaw === 'image' || figureSourceRaw === 'upload'
      ? figureSourceRaw
      : undefined

  const scaleRaw = row.figureScale ?? row.figure_scale
  const figureScale =
    typeof scaleRaw === 'number' && Number.isFinite(scaleRaw)
      ? Math.min(200, Math.max(10, Math.round(scaleRaw)))
      : undefined

  const alignRaw = pick(['figureAlign', 'figure_align'])
  const figureAlign =
    alignRaw === 'left' || alignRaw === 'center' || alignRaw === 'right' ? alignRaw : undefined

  const hasFigure =
    row.hasFigure === true ||
    row.has_figure === 1 ||
    row.has_figure === true ||
    Boolean(figureSvg || figureImage || figureUploadImage)

  const fields: BankQuestionImageFields = {}
  if (originalImage) fields.originalImage = originalImage
  if (hasFigure) fields.hasFigure = true
  if (figureSvg) fields.figureSvg = figureSvg
  if (figureImage) fields.figureImage = figureImage
  if (figureUploadImage) fields.figureUploadImage = figureUploadImage
  if (figureSource) fields.figureSource = figureSource
  if (figureScale !== undefined) fields.figureScale = figureScale
  if (figureAlign) fields.figureAlign = figureAlign
  if (analysisFigureSvg) fields.analysisFigureSvg = analysisFigureSvg
  return fields
}

function extractFirstImageDataUrl(images: unknown): string | undefined {
  if (!Array.isArray(images) || images.length === 0) return undefined
  const first = images[0]
  if (typeof first === 'string' && first.startsWith('data:image/')) return first
  if (first && typeof first === 'object') {
    const dataUrl = (first as { dataUrl?: unknown }).dataUrl
    if (typeof dataUrl === 'string' && dataUrl.startsWith('data:image/')) return dataUrl
  }
  return undefined
}
