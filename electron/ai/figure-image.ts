/**
 * 对齐 wrong-notebook `figure-image.ts`：按 figure_box 裁剪配图区并缩放。
 * Electron 侧用 nativeImage，避免引入 sharp（媒体 schema 切片另管存储）。
 */

import { nativeImage } from 'electron'
import { figureBoxToRegion, type FigureBox } from './figure-box'

export interface PreparedFigureImage {
  base64: string
  mimeType: string
  width: number | null
  height: number | null
  cropped: boolean
}

const MIN_LONG_SIDE = 800
const MAX_LONG_SIDE = 1600

function loadImage(base64: string, mimeType: string): Electron.NativeImage {
  const dataUrl = base64.startsWith('data:')
    ? base64
    : `data:${mimeType || 'image/jpeg'};base64,${base64}`
  const fromData = nativeImage.createFromDataURL(dataUrl)
  if (!fromData.isEmpty()) return fromData
  return nativeImage.createFromBuffer(Buffer.from(base64.replace(/^data:[^;]+;base64,/, ''), 'base64'))
}

/**
 * 准备重绘用配图：有 box 时裁剪（四周留白），长边缩放到 800~1600，输出 PNG。
 * 解码失败时原样返回整张图。
 */
export async function prepareFigureImage(
  base64: string,
  mimeType: string,
  box: FigureBox | null
): Promise<PreparedFigureImage> {
  const original: PreparedFigureImage = {
    base64,
    mimeType,
    width: null,
    height: null,
    cropped: false
  }

  try {
    const img = loadImage(base64, mimeType)
    if (img.isEmpty()) return original
    const { width, height } = img.getSize()
    if (!width || !height) return original

    const region = box
      ? figureBoxToRegion(box, width, height)
      : { left: 0, top: 0, width, height }

    let work = box
      ? img.crop({
          x: region.left,
          y: region.top,
          width: region.width,
          height: region.height
        })
      : img

    const size = work.getSize()
    const longSide = Math.max(size.width, size.height)
    const scale = Math.min(Math.max(longSide, MIN_LONG_SIDE), MAX_LONG_SIDE) / longSide
    if (Math.abs(scale - 1) > 0.01) {
      work = work.resize({
        width: Math.max(1, Math.round(size.width * scale)),
        height: Math.max(1, Math.round(size.height * scale))
      })
    }

    const png = work.toPNG()
    const out = work.getSize()
    return {
      base64: png.toString('base64'),
      mimeType: 'image/png',
      width: out.width,
      height: out.height,
      cropped: !!box
    }
  } catch {
    return original
  }
}
