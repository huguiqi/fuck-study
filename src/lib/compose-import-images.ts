/**
 * 渲染进程：多图纵向合成 originalImage（对齐 WN question-images canvas 路径）。
 */
import {
  QUESTION_IMAGE_MAX_BYTES,
  QUESTION_IMAGE_MAX_LONG_EDGE,
  QUESTION_IMAGE_QUALITY,
  computeCompositeLayout,
  computeOutputSize,
  estimateDataUrlBytes
} from '@shared/question-images'
import type { QuestionMediaPayload } from '@shared/types'

const SHRINK_STEP = 0.85

async function decodeDataUrl(dataUrl: string): Promise<ImageBitmap> {
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1)
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  const mime = dataUrl.slice(5, dataUrl.indexOf(';'))
  const blob = new Blob([bytes], { type: mime })
  return createImageBitmap(blob)
}

async function composeOriginalFromDataUrls(dataUrls: string[]): Promise<string> {
  if (dataUrls.length === 0) throw new Error('NO_IMAGES')
  const bitmaps = await Promise.all(dataUrls.map((url) => decodeDataUrl(url)))

  const toJpeg = (canvas: HTMLCanvasElement, quality: number): string =>
    canvas.toDataURL('image/jpeg', quality)

  const drawWhite = (ctx: CanvasRenderingContext2D, w: number, h: number): void => {
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, w, h)
  }

  if (bitmaps.length === 1) {
    const image = bitmaps[0]!
    const output = computeOutputSize(image.width, image.height, QUESTION_IMAGE_MAX_LONG_EDGE)
    const canvas = document.createElement('canvas')
    canvas.width = output.width
    canvas.height = output.height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('CANVAS_UNSUPPORTED')
    drawWhite(ctx, output.width, output.height)
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(image, 0, 0, image.width, image.height, 0, 0, output.width, output.height)
    let dataUrl = toJpeg(canvas, QUESTION_IMAGE_QUALITY)
    let scale = 1
    while (estimateDataUrlBytes(dataUrl) > QUESTION_IMAGE_MAX_BYTES && scale > 0.1) {
      scale *= SHRINK_STEP
      const w = Math.max(1, Math.round(output.width * scale))
      const h = Math.max(1, Math.round(output.height * scale))
      const small = document.createElement('canvas')
      small.width = w
      small.height = h
      const smallCtx = small.getContext('2d')
      if (!smallCtx) throw new Error('CANVAS_UNSUPPORTED')
      drawWhite(smallCtx, w, h)
      smallCtx.drawImage(image, 0, 0, image.width, image.height, 0, 0, w, h)
      dataUrl = toJpeg(small, QUESTION_IMAGE_QUALITY)
    }
    return dataUrl
  }

  const dims = bitmaps.map((img) => ({ width: img.width, height: img.height }))
  const layout = computeCompositeLayout(dims)
  const canvas = document.createElement('canvas')
  canvas.width = layout.canvasWidth
  canvas.height = layout.canvasHeight
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('CANVAS_UNSUPPORTED')
  drawWhite(ctx, layout.canvasWidth, layout.canvasHeight)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  for (let i = 0; i < bitmaps.length; i++) {
    const placement = layout.placements[i]!
    const img = bitmaps[i]!
    ctx.drawImage(
      img,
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
    const small = document.createElement('canvas')
    small.width = w
    small.height = h
    const smallCtx = small.getContext('2d')
    if (!smallCtx) throw new Error('CANVAS_UNSUPPORTED')
    drawWhite(smallCtx, w, h)
    for (let i = 0; i < bitmaps.length; i++) {
      const placement = layout.placements[i]!
      const img = bitmaps[i]!
      smallCtx.drawImage(
        img,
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
}

export async function buildMediaFromImportDraft(draft: {
  images?: { dataUrl: string; alt?: string }[]
  figureSvg?: string
  figureImage?: string
  figureSource?: 'svg' | 'image' | 'upload'
}): Promise<QuestionMediaPayload | null> {
  const media: QuestionMediaPayload = {}
  const urls = (draft.images ?? []).map((item) => item.dataUrl).filter(Boolean)
  if (urls.length > 0) {
    try {
      media.originalImage = await composeOriginalFromDataUrls(urls)
    } catch {
      media.originalImage = urls[0] ?? null
    }
  }
  if (draft.figureSvg) media.figureSvg = draft.figureSvg
  if (draft.figureImage) media.figureImage = draft.figureImage
  if (draft.figureSource) media.figureSource = draft.figureSource
  media.hasFigure = Boolean(draft.figureSvg || draft.figureImage)

  if (!media.originalImage && !media.figureSvg && !media.figureImage && !media.hasFigure) {
    return null
  }
  return media
}
