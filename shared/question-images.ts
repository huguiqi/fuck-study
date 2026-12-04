/**
 * 题库/错题导入多图合成（对齐 wrong-notebook `question-images.ts`）。
 * 纯布局可单测；像素绘制通过可注入 ImageRenderer（浏览器 canvas / Electron 适配）。
 */

/** 合成后图片的最长边（像素） */
export const QUESTION_IMAGE_MAX_LONG_EDGE = 1600
/** 合成后图片的目标体积上限（字节） */
export const QUESTION_IMAGE_MAX_BYTES = 1024 * 1024
/** 合成 JPEG 初始质量 */
export const QUESTION_IMAGE_QUALITY = 0.85
/** 多图拼接时的间距（像素，在目标宽度坐标系下） */
export const IMAGE_GAP = 16
/** 每次缩小的比例（体积仍超限时） */
const SHRINK_STEP = 0.85

export interface ImageDimensions {
  width: number
  height: number
}

/** 一张待合成的源图 */
export interface SourceImage {
  /** 解码后的绘制源（ImageBitmap / HTMLImageElement / CanvasImageSource） */
  source: CanvasImageSource
  width: number
  height: number
}

export interface CompositeLayout {
  canvasWidth: number
  canvasHeight: number
  placements: Array<ImageDimensions & { y: number }>
}

export interface ImageRenderer {
  renderComposite(images: SourceImage[], layout: CompositeLayout): Promise<string>
  renderSingle(image: SourceImage, maxLongEdge: number, maxBytes: number): Promise<string>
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

function estimateDataUrlBytes(dataUrl: string): number {
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1)
  return Math.floor(base64.length * (3 / 4))
}

/** 浏览器 canvas renderer（渲染进程） */
export function createCanvasRenderer(): ImageRenderer {
  const createCanvas = (width: number, height: number): HTMLCanvasElement => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    return canvas
  }

  const drawWhite = (ctx: CanvasRenderingContext2D, width: number, height: number): void => {
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, width, height)
  }

  const toJpeg = (canvas: HTMLCanvasElement, quality: number): string =>
    canvas.toDataURL('image/jpeg', quality)

  return {
    async renderComposite(images, layout) {
      const canvas = createCanvas(layout.canvasWidth, layout.canvasHeight)
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('CANVAS_UNSUPPORTED')
      drawWhite(ctx, layout.canvasWidth, layout.canvasHeight)
      ctx.imageSmoothingEnabled = true
      ctx.imageSmoothingQuality = 'high'
      for (let i = 0; i < images.length; i++) {
        const placement = layout.placements[i]!
        const img = images[i]!
        ctx.drawImage(
          img.source,
          0,
          0,
          img.width,
          img.height,
          0,
          placement.y,
          placement.width,
          placement.height
        )
      }
      let dataUrl = toJpeg(canvas, QUESTION_IMAGE_QUALITY)
      let scale = 1
      while (estimateDataUrlBytes(dataUrl) > QUESTION_IMAGE_MAX_BYTES && scale > 0.1) {
        scale *= SHRINK_STEP
        const w = Math.max(1, Math.round(layout.canvasWidth * scale))
        const h = Math.max(1, Math.round(layout.canvasHeight * scale))
        const small = createCanvas(w, h)
        const smallCtx = small.getContext('2d')
        if (!smallCtx) throw new Error('CANVAS_UNSUPPORTED')
        drawWhite(smallCtx, w, h)
        smallCtx.imageSmoothingEnabled = true
        smallCtx.imageSmoothingQuality = 'high'
        for (let i = 0; i < images.length; i++) {
          const placement = layout.placements[i]!
          const img = images[i]!
          smallCtx.drawImage(
            img.source,
            0,
            0,
            img.width,
            img.height,
            0,
            Math.round(placement.y * scale),
            Math.round(placement.width * scale),
            Math.round(placement.height * scale)
          )
        }
        dataUrl = toJpeg(small, QUESTION_IMAGE_QUALITY)
      }
      return dataUrl
    },

    async renderSingle(image, maxLongEdge, maxBytes) {
      const output = computeOutputSize(image.width, image.height, maxLongEdge)
      const canvas = createCanvas(output.width, output.height)
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('CANVAS_UNSUPPORTED')
      drawWhite(ctx, output.width, output.height)
      ctx.imageSmoothingEnabled = true
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(image.source, 0, 0, image.width, image.height, 0, 0, output.width, output.height)
      let dataUrl = toJpeg(canvas, QUESTION_IMAGE_QUALITY)
      let scale = 1
      while (estimateDataUrlBytes(dataUrl) > maxBytes && scale > 0.1) {
        scale *= SHRINK_STEP
        const w = Math.max(1, Math.round(output.width * scale))
        const h = Math.max(1, Math.round(output.height * scale))
        const small = createCanvas(w, h)
        const smallCtx = small.getContext('2d')
        if (!smallCtx) throw new Error('CANVAS_UNSUPPORTED')
        drawWhite(smallCtx, w, h)
        smallCtx.imageSmoothingEnabled = true
        smallCtx.imageSmoothingQuality = 'high'
        smallCtx.drawImage(image.source, 0, 0, image.width, image.height, 0, 0, w, h)
        dataUrl = toJpeg(small, QUESTION_IMAGE_QUALITY)
      }
      return dataUrl
    }
  }
}

/**
 * 把一题的多张图片合成并压缩为一张 JPEG data URL。
 * 单张也走压缩。renderer 可注入以便测试 / Electron。
 */
export async function composeQuestionImage(
  images: SourceImage[],
  renderer?: ImageRenderer
): Promise<string> {
  if (images.length === 0) throw new Error('NO_IMAGES')
  const active =
    renderer ?? (typeof document !== 'undefined' ? createCanvasRenderer() : undefined)
  if (!active) {
    throw new Error('IMAGE_RENDERER_REQUIRED')
  }
  if (images.length === 1) {
    return active.renderSingle(images[0]!, QUESTION_IMAGE_MAX_LONG_EDGE, QUESTION_IMAGE_MAX_BYTES)
  }
  const dims = images.map((img) => ({ width: img.width, height: img.height }))
  const layout = computeCompositeLayout(dims)
  return active.renderComposite(images, layout)
}

/** data URL → ImageBitmap（浏览器） */
export async function decodeDataUrl(dataUrl: string): Promise<ImageBitmap> {
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1)
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  const mime = dataUrl.slice(5, dataUrl.indexOf(';'))
  const blob = new Blob([bytes], { type: mime })
  return createImageBitmap(blob)
}

export async function sourceImageFromDataUrl(dataUrl: string): Promise<SourceImage> {
  const bitmap = await decodeDataUrl(dataUrl)
  return { source: bitmap, width: bitmap.width, height: bitmap.height }
}

/**
 * 从多张 data URL 合成 originalImageUrl（渲染进程便捷入口）。
 * 无 document 时抛 IMAGE_RENDERER_REQUIRED——主进程请注入 renderer 或交给 UI 合成。
 */
export async function composeOriginalFromDataUrls(
  dataUrls: string[],
  renderer?: ImageRenderer
): Promise<string> {
  if (dataUrls.length === 0) throw new Error('NO_IMAGES')
  if (typeof document === 'undefined' && !renderer) {
    // 主进程无法 canvas：单张原样返回，多张仍要求 renderer
    if (dataUrls.length === 1) return dataUrls[0]!
    throw new Error('IMAGE_RENDERER_REQUIRED')
  }
  const sources = await Promise.all(dataUrls.map((url) => sourceImageFromDataUrl(url)))
  return composeQuestionImage(sources, renderer)
}
