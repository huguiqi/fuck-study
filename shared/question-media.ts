/**
 * 题目图像资产（逻辑字段，对齐 WN / 大纲 §6.1）。
 * 物理列与 userData 落盘由 SP-18 media/schema 拥有；本切片只定义合并语义与载荷。
 */

export type FigureSource = 'svg' | 'image' | 'upload'

export interface QuestionMediaAssets {
  originalImage?: string | null
  hasFigure?: boolean | null
  figureSvg?: string | null
  figureImage?: string | null
  figureUploadImage?: string | null
  figureSource?: FigureSource | null
  figureScale?: number | null
  figureAlign?: 'left' | 'center' | 'right' | null
  analysisFigureSvg?: string | null
}

const ASSET_KEYS: (keyof QuestionMediaAssets)[] = [
  'originalImage',
  'figureSvg',
  'figureImage',
  'figureUploadImage',
  'analysisFigureSvg'
]

function isEmptyAsset(value: unknown): boolean {
  if (value === undefined || value === null) return true
  if (typeof value === 'string') return value.trim().length === 0
  return false
}

/**
 * link 已有题时：已有原图/配图不覆盖；仅当对应资产为空且本次有值时补全（大纲 §6.4）。
 * hasFigure / figureSource / scale / align：仅在空时补。
 */
export function mergeEmptyMediaAssets(
  existing: QuestionMediaAssets | null | undefined,
  incoming: QuestionMediaAssets | null | undefined
): QuestionMediaAssets {
  const base: QuestionMediaAssets = { ...(existing ?? {}) }
  if (!incoming) return base

  for (const key of ASSET_KEYS) {
    if (isEmptyAsset(base[key]) && !isEmptyAsset(incoming[key])) {
      ;(base as Record<string, unknown>)[key] = incoming[key]
    }
  }

  if (base.hasFigure == null && incoming.hasFigure != null) {
    base.hasFigure = incoming.hasFigure
  } else if (!base.hasFigure) {
    base.hasFigure = Boolean(
      base.figureSvg || base.figureImage || base.figureUploadImage || incoming.hasFigure
    )
  }

  if (isEmptyAsset(base.figureSource) && !isEmptyAsset(incoming.figureSource)) {
    base.figureSource = incoming.figureSource
  }
  if (base.figureScale == null && incoming.figureScale != null) {
    base.figureScale = incoming.figureScale
  }
  if (isEmptyAsset(base.figureAlign) && !isEmptyAsset(incoming.figureAlign)) {
    base.figureAlign = incoming.figureAlign
  }

  return base
}

/** 是否有任一图像资产需要写入 */
export function hasAnyMediaAsset(assets: QuestionMediaAssets | null | undefined): boolean {
  if (!assets) return false
  return ASSET_KEYS.some((key) => !isEmptyAsset(assets[key]))
}
