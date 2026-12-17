/**
 * 渲染进程：按 ImageRegion 从原图裁剪并应用擦除白笔；多段纵向拼接。
 */
import {
  REGION_PADDING,
  rotatedCropGeometry,
  type EraseStroke,
  type ImageRegion,
  type ImageRotation,
  type RotatedCropGeometry,
  type SplitDraftRegion
} from '../../../shared/image-crop'

const DEFAULT_MAX_LONG_EDGE = 4096
const DEFAULT_MAX_PIXELS = 2560 * 1920
const STACK_GAP = 16
const STACK_MAX_LONG_EDGE = 8192
const STACK_MAX_PIXELS = 24 * 1024 * 1024

export function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.decoding = 'async'
    image.onload = () => {
      if (!image.naturalWidth || !image.naturalHeight) {
        reject(new Error('IMAGE_EMPTY'))
        return
      }
      resolve(image)
    }
    image.onerror = () => reject(new Error('IMAGE_DECODE_FAILED'))
    image.src = src
  })
}

function applyEraseStrokesToFrame(
  context: CanvasRenderingContext2D,
  strokes: EraseStroke[],
  frame: { width: number; height: number },
  region: { sx: number; sy: number; sw: number; sh: number },
  output: { width: number; height: number }
): void {
  if (strokes.length === 0) return
  const scaleX = output.width / region.sw
  const scaleY = output.height / region.sh
  context.save()
  context.fillStyle = '#ffffff'
  context.strokeStyle = '#ffffff'
  context.lineCap = 'round'
  context.lineJoin = 'round'
  for (const stroke of strokes) {
    if (stroke.points.length === 0) continue
    const points = stroke.points.map((point) => ({
      x: (point.x * frame.width - region.sx) * scaleX,
      y: (point.y * frame.height - region.sy) * scaleY
    }))
    const radius = Math.max(0.5, stroke.radius * frame.width * scaleX)
    if (points.length === 1) {
      context.beginPath()
      context.arc(points[0].x, points[0].y, radius, 0, Math.PI * 2)
      context.fill()
      continue
    }
    context.beginPath()
    context.moveTo(points[0].x, points[0].y)
    for (const point of points.slice(1)) context.lineTo(point.x, point.y)
    context.lineWidth = radius * 2
    context.stroke()
  }
  context.restore()
}

export function drawRotatedCrop(
  context: CanvasRenderingContext2D,
  source: CanvasImageSource,
  geometry: RotatedCropGeometry,
  width: number,
  height: number,
  erase: EraseStroke[] = []
): void {
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, width, height)
  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = 'high'
  context.save()
  switch (geometry.rotation) {
    case 90:
      context.translate(width, 0)
      context.rotate(Math.PI / 2)
      break
    case 180:
      context.translate(width, height)
      context.rotate(Math.PI)
      break
    case 270:
      context.translate(0, height)
      context.rotate(-Math.PI / 2)
      break
    default:
      break
  }
  const swapped = geometry.rotation === 90 || geometry.rotation === 270
  context.drawImage(
    source,
    geometry.sx,
    geometry.sy,
    geometry.sw,
    geometry.sh,
    0,
    0,
    swapped ? height : width,
    swapped ? width : height
  )
  context.restore()
  applyEraseStrokesToFrame(
    context,
    erase,
    { width: geometry.frameWidth, height: geometry.frameHeight },
    { sx: geometry.fx, sy: geometry.fy, sw: geometry.fw, sh: geometry.fh },
    { width, height }
  )
}

function computeOutputSize(
  width: number,
  height: number,
  maxLongEdge: number,
  maxPixels: number
): { width: number; height: number } {
  const scale = Math.min(
    1,
    maxLongEdge / Math.max(width, height),
    Math.sqrt(maxPixels / Math.max(1, width * height))
  )
  return {
    width: Math.max(1, Math.floor(width * scale)),
    height: Math.max(1, Math.floor(height * scale))
  }
}

function canvasToJpegDataUrl(canvas: HTMLCanvasElement, quality = 0.9): string {
  return canvas.toDataURL('image/jpeg', quality)
}

/** 从已解码图片按相对区域裁剪，返回 JPEG data URL */
export function renderRegionToDataUrl(
  source: HTMLImageElement,
  region: ImageRegion,
  limits?: { maxLongEdge?: number; maxPixels?: number; quality?: number }
): string {
  const geometry = rotatedCropGeometry(source.naturalWidth, source.naturalHeight, region)
  const size = computeOutputSize(
    geometry.outputWidth,
    geometry.outputHeight,
    limits?.maxLongEdge ?? DEFAULT_MAX_LONG_EDGE,
    limits?.maxPixels ?? DEFAULT_MAX_PIXELS
  )
  const canvas = document.createElement('canvas')
  canvas.width = size.width
  canvas.height = size.height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('CANVAS_UNSUPPORTED')
  drawRotatedCrop(ctx, source, geometry, size.width, size.height, region.erase ?? [])
  return canvasToJpegDataUrl(canvas, limits?.quality ?? 0.9)
}

export async function renderRegionFromSrc(src: string, region: ImageRegion): Promise<string> {
  const image = await loadHtmlImage(src)
  return renderRegionToDataUrl(image, region)
}

export function padSplitRegion(region: SplitDraftRegion, padding = REGION_PADDING): SplitDraftRegion {
  const x = Math.max(0, region.x - padding)
  const y = Math.max(0, region.y - padding)
  const right = Math.min(1, region.x + region.width + padding)
  const bottom = Math.min(1, region.y + region.height + padding)
  return { x, y, width: right - x, height: bottom - y }
}

/** 一题多个区域纵向拼接为一张 JPEG data URL */
export function renderQuestionRegionsToDataUrl(
  page: HTMLImageElement,
  regions: SplitDraftRegion[]
): string {
  const padded = regions.map((region) => padSplitRegion(region))
  if (padded.length === 0) {
    return renderRegionToDataUrl(page, { x: 0, y: 0, width: 1, height: 1 })
  }
  if (padded.length === 1) {
    return renderRegionToDataUrl(page, padded[0])
  }
  const pieces = padded.map((region) => {
    const geometry = rotatedCropGeometry(page.naturalWidth, page.naturalHeight, region)
    return { geometry, region }
  })
  const widest = Math.max(...pieces.map((piece) => piece.geometry.fw))
  let top = 0
  const rects = pieces.map((piece) => {
    const scale = widest / piece.geometry.fw
    const width = Math.round(piece.geometry.fw * scale)
    const height = Math.round(piece.geometry.fh * scale)
    const rect = { x: 0, y: top, width, height, piece }
    top += height + STACK_GAP
    return rect
  })
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(...rects.map((rect) => rect.width))
  canvas.height = top - STACK_GAP
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('CANVAS_UNSUPPORTED')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  for (const rect of rects) {
    const temp = document.createElement('canvas')
    temp.width = rect.piece.geometry.fw
    temp.height = rect.piece.geometry.fh
    const tctx = temp.getContext('2d')
    if (!tctx) continue
    drawRotatedCrop(
      tctx,
      page,
      rect.piece.geometry,
      rect.piece.geometry.fw,
      rect.piece.geometry.fh,
      []
    )
    ctx.drawImage(temp, rect.x, rect.y, rect.width, rect.height)
  }
  const sized = computeOutputSize(canvas.width, canvas.height, STACK_MAX_LONG_EDGE, STACK_MAX_PIXELS)
  if (sized.width === canvas.width && sized.height === canvas.height) {
    return canvasToJpegDataUrl(canvas, 0.9)
  }
  const out = document.createElement('canvas')
  out.width = sized.width
  out.height = sized.height
  const octx = out.getContext('2d')
  if (!octx) throw new Error('CANVAS_UNSUPPORTED')
  octx.drawImage(canvas, 0, 0, sized.width, sized.height)
  return canvasToJpegDataUrl(out, 0.9)
}

/** 多张已裁片段纵向拼成一题图（字号按同宽缩放） */
export async function stackPartDataUrls(parts: string[]): Promise<string> {
  if (parts.length === 0) throw new Error('NO_PARTS')
  if (parts.length === 1) return parts[0]
  const images = await Promise.all(parts.map((part) => loadHtmlImage(part)))
  const widest = Math.max(...images.map((image) => image.naturalWidth))
  let top = 0
  const layout = images.map((image) => {
    const scale = widest / image.naturalWidth
    const width = Math.round(image.naturalWidth * scale)
    const height = Math.round(image.naturalHeight * scale)
    const rect = { image, y: top, width, height }
    top += height + STACK_GAP
    return rect
  })
  const canvas = document.createElement('canvas')
  canvas.width = widest
  canvas.height = top - STACK_GAP
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('CANVAS_UNSUPPORTED')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  for (const rect of layout) {
    ctx.drawImage(rect.image, 0, rect.y, rect.width, rect.height)
  }
  const sized = computeOutputSize(canvas.width, canvas.height, STACK_MAX_LONG_EDGE, STACK_MAX_PIXELS)
  if (sized.width === canvas.width && sized.height === canvas.height) {
    return canvasToJpegDataUrl(canvas, 0.9)
  }
  const out = document.createElement('canvas')
  out.width = sized.width
  out.height = sized.height
  const octx = out.getContext('2d')
  if (!octx) throw new Error('CANVAS_UNSUPPORTED')
  octx.drawImage(canvas, 0, 0, sized.width, sized.height)
  return canvasToJpegDataUrl(out, 0.9)
}

/** 生成旋转预览 data URL（整图） */
export async function rotatePreviewDataUrl(
  src: string,
  rotation: ImageRotation
): Promise<string> {
  if (rotation === 0) return src
  const image = await loadHtmlImage(src)
  return renderRegionToDataUrl(image, { x: 0, y: 0, width: 1, height: 1, rotation })
}
