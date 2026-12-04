/**
 * 题库/错题导入多图合成 — 纯布局（对齐 wrong-notebook question-images.ts）。
 * 像素绘制在渲染进程 `src/lib/compose-import-images.ts`（canvas），避免 shared 依赖 DOM。
 */

/** 合成后图片的最长边（像素） */
export const QUESTION_IMAGE_MAX_LONG_EDGE = 1600
/** 合成后图片的目标体积上限（字节） */
export const QUESTION_IMAGE_MAX_BYTES = 1024 * 1024
/** 合成 JPEG 初始质量 */
export const QUESTION_IMAGE_QUALITY = 0.85
/** 多图拼接时的间距（像素，在目标宽度坐标系下） */
export const IMAGE_GAP = 16

export interface ImageDimensions {
  width: number
  height: number
}

export interface CompositeLayout {
  canvasWidth: number
  canvasHeight: number
  placements: Array<ImageDimensions & { y: number }>
}

/** 可注入的像素渲染器（浏览器 canvas / 测试假实现） */
export interface ImageRendererSource {
  width: number
  height: number
}

export interface ImageRenderer {
  renderComposite(
    images: ImageRendererSource[],
    layout: CompositeLayout,
    draw: (index: number, x: number, y: number, w: number, h: number) => void
  ): Promise<string>
  renderSingle(
    image: ImageRendererSource,
    maxLongEdge: number,
    maxBytes: number,
    draw: (x: number, y: number, w: number, h: number) => void
  ): Promise<string>
}

/** 计算单张图在目标宽度下的等比缩放尺寸 */
export function scaleToWidth(width: number, height: number, targetWidth: number): ImageDimensions {
  if (width <= 0) return { width: targetWidth, height: 0 }
  const scale = targetWidth / width
  return {
    width: targetWidth,
    height: Math.max(1, Math.round(height * scale))
  }
}

/** 计算合成画布的总体尺寸（等宽缩放 + 间距） */
export function computeCompositeSize(
  images: ImageDimensions[],
  gap: number = IMAGE_GAP
): ImageDimensions {
  if (images.length === 0) return { width: 0, height: 0 }
  const width = Math.max(...images.map((img) => img.width))
  const totalHeight = images.reduce((sum, img) => sum + img.height, 0) + gap * (images.length - 1)
  return { width, height: totalHeight }
}

/** 计算每张图在合成画布中的纵向偏移 */
export function computeImageOffsets(images: ImageDimensions[], gap: number = IMAGE_GAP): number[] {
  const offsets: number[] = []
  let current = 0
  for (const img of images) {
    offsets.push(current)
    current += img.height + gap
  }
  return offsets
}

/** 按最长边限制计算输出尺寸（只缩小不放大） */
export function computeOutputSize(
  width: number,
  height: number,
  maxLongEdge: number = QUESTION_IMAGE_MAX_LONG_EDGE
): ImageDimensions {
  const longEdge = Math.max(width, height)
  if (longEdge <= maxLongEdge) return { width, height }
  const scale = maxLongEdge / longEdge
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale))
  }
}

/** 计算完整合成布局（纯函数） */
export function computeCompositeLayout(
  images: ImageDimensions[],
  gap: number = IMAGE_GAP
): CompositeLayout {
  if (images.length === 0) {
    return { canvasWidth: 0, canvasHeight: 0, placements: [] }
  }
  const targetWidth = Math.max(...images.map((i) => i.width))
  const scaled = images.map((img) => scaleToWidth(img.width, img.height, targetWidth))
  const { width, height } = computeCompositeSize(scaled, gap)
  const offsets = computeImageOffsets(scaled, gap)
  return {
    canvasWidth: width,
    canvasHeight: height,
    placements: scaled.map((dims, i) => ({ ...dims, y: offsets[i]! }))
  }
}

export function estimateDataUrlBytes(dataUrl: string): number {
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1)
  return Math.floor(base64.length * (3 / 4))
}
