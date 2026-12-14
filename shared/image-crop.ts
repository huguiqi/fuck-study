/**
 * 对齐 wrong-notebook `image-crop.ts`：相对坐标、旋转几何（无 DOM）。
 * 画布绘制见 renderer `src/lib/crop/render-region.ts`。
 */

/** 擦除笔画的一个点，坐标相对整张图片（0～1） */
export interface ErasePoint {
  x: number
  y: number
}

/** 覆盖做题笔迹的白色笔画；半径相对整张图片宽度 */
export interface EraseStroke {
  points: ErasePoint[]
  radius: number
}

/** 裁剪前对原图顺时针旋转的角度（度） */
export const IMAGE_ROTATIONS = [0, 90, 180, 270] as const
export type ImageRotation = (typeof IMAGE_ROTATIONS)[number]

/** 以图片宽高为 1 的相对坐标表示的矩形区域 */
export interface ImageRegion {
  x: number
  y: number
  width: number
  height: number
  /** 显示与裁剪时顺时针旋转的角度；坐标均相对旋转后的画面 */
  rotation?: ImageRotation
  erase?: EraseStroke[]
}

/** 旋转后的画面尺寸；90/270 度时宽高互换 */
export function rotatedFrameSize(
  width: number,
  height: number,
  rotation: ImageRotation = 0
): { width: number; height: number } {
  const swapped = rotation === 90 || rotation === 270
  return { width: swapped ? height : width, height: swapped ? width : height }
}

/** 裁剪几何：区域在旋转后画面中的像素矩形、对应的原图像素矩形，以及输出尺寸 */
export interface RotatedCropGeometry {
  rotation: ImageRotation
  frameWidth: number
  frameHeight: number
  fx: number
  fy: number
  fw: number
  fh: number
  sx: number
  sy: number
  sw: number
  sh: number
  outputWidth: number
  outputHeight: number
}

/** 把相对旋转画面的区域换算为原图裁剪矩形；越界坐标按画面边界裁剪 */
export function rotatedCropGeometry(
  sourceWidth: number,
  sourceHeight: number,
  region: ImageRegion
): RotatedCropGeometry {
  const rotation: ImageRotation = (IMAGE_ROTATIONS as readonly number[]).includes(region.rotation ?? 0)
    ? ((region.rotation ?? 0) as ImageRotation)
    : 0
  const frame = rotatedFrameSize(sourceWidth, sourceHeight, rotation)
  const clamp = (value: number) => Math.min(1, Math.max(0, value))
  const fx = Math.round(clamp(region.x) * frame.width)
  const fy = Math.round(clamp(region.y) * frame.height)
  const fw = Math.max(1, Math.min(frame.width - fx, Math.round(clamp(region.width) * frame.width)))
  const fh = Math.max(1, Math.min(frame.height - fy, Math.round(clamp(region.height) * frame.height)))
  let sx: number
  let sy: number
  let sw: number
  let sh: number
  switch (rotation) {
    case 90:
      sx = fy
      sy = frame.width - fx - fw
      sw = fh
      sh = fw
      break
    case 180:
      sx = sourceWidth - fx - fw
      sy = sourceHeight - fy - fh
      sw = fw
      sh = fh
      break
    case 270:
      sx = sourceWidth - fy - fh
      sy = fx
      sw = fh
      sh = fw
      break
    default:
      sx = fx
      sy = fy
      sw = fw
      sh = fh
  }
  return {
    rotation,
    frameWidth: frame.width,
    frameHeight: frame.height,
    fx,
    fy,
    fw,
    fh,
    sx,
    sy,
    sw,
    sh,
    outputWidth: fw,
    outputHeight: fh
  }
}

/** 规范化拖拽得到的两个角点为矩形，并限制在图片范围内 */
export function regionFromPoints(ax: number, ay: number, bx: number, by: number): ImageRegion {
  const clamp = (value: number) => Math.min(1, Math.max(0, value))
  const x1 = clamp(Math.min(ax, bx))
  const y1 = clamp(Math.min(ay, by))
  const x2 = clamp(Math.max(ax, bx))
  const y2 = clamp(Math.max(ay, by))
  return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 }
}

export function toSafeImageSrc(src: string): string | undefined {
  return /^(blob:|data:image\/)/i.test(src) ? src : undefined
}

/** 自动分题区域最小边（相对 0～1） */
export const MIN_SPLIT_REGION_SIZE = 0.01
/** 一题最多区域数 */
export const MAX_SPLIT_ITEM_REGIONS = 4
/** 单次分题最多题数 */
export const MAX_SPLIT_QUESTIONS = 40
/** 拼段上限（对齐 WN） */
export const MAX_CROP_PARTS = 4
/** 裁片四周留白（相对整图） */
export const REGION_PADDING = 0.008

export interface SplitDraftRegion {
  x: number
  y: number
  width: number
  height: number
}

export interface WrongSplitQuestion {
  label: string | null
  text: string
  regions: SplitDraftRegion[]
  hasFigure: boolean
  unclear: boolean
  partial: boolean
  unlocated: boolean
}

export interface WrongSplitResult {
  quality: string | null
  questions: WrongSplitQuestion[]
  truncated: boolean
}
