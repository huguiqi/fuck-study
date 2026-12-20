<template>
  <Dialog
    v-model:visible="visible"
    modal
    header="裁剪图片"
    :style="{ width: 'min(900px, 96vw)' }"
    :content-style="{ padding: 0, display: 'flex', flexDirection: 'column', maxHeight: '90vh' }"
    :dismissable-mask="false"
    :draggable="false"
    @hide="emitClose"
  >
    <div class="crop-stage">
      <div ref="scrollRef" class="crop-scroll" @wheel.prevent="onWheel">
        <div class="crop-center" :style="{ transform: `scale(${zoom})`, transformOrigin: 'center center' }">
          <!-- multi -->
          <div
            v-if="mode === 'multi'"
            ref="frameRef"
            class="img-frame multi"
            @pointerdown="onMultiDown"
            @pointermove="onMultiMove"
            @pointerup="onMultiUp"
            @pointercancel="onMultiUp"
          >
            <img ref="imgRef" :src="displaySrc" alt="" class="crop-img" draggable="false" @load="onImgLoad">
            <div
              v-for="(region, index) in multiRegions"
              :key="index"
              class="multi-box"
              :style="boxStyle(region)"
            >
              <span class="multi-index">{{ index + 1 }}</span>
              <button type="button" class="multi-remove" @click.stop="removeMulti(index)">×</button>
            </div>
            <div v-if="drawing" class="multi-box drafting" :style="boxStyle(drawing)" />
          </div>

          <!-- single / auto -->
          <div v-else ref="frameRef" class="img-frame">
            <img ref="imgRef" :src="displaySrc" alt="" class="crop-img" draggable="false" @load="onImgLoad">
            <div
              class="crop-mask"
              :class="{ erasing }"
              @pointerdown="onCropPointerDown"
              @pointermove="onCropPointerMove"
              @pointerup="onCropPointerUp"
              @pointercancel="onCropPointerUp"
            >
              <div class="crop-box" :style="boxStyle(crop)">
                <template v-if="!erasing">
                  <span
                    v-for="handle in handles"
                    :key="handle"
                    class="handle"
                    :data-handle="handle"
                    @pointerdown.stop="startResize($event, handle)"
                  />
                </template>
              </div>
              <canvas
                v-show="eraseEnabled"
                ref="eraseCanvasRef"
                class="erase-canvas"
                :class="{ active: erasing }"
                @pointerdown="onEraseDown"
                @pointermove="onEraseMove"
                @pointerup="onEraseUp"
                @pointercancel="onEraseUp"
              />
            </div>
          </div>
        </div>
      </div>

      <div class="float-left">
        <Button icon="pi pi-replay" text rounded size="small" title="向左旋转" @click="rotate(-90)" />
        <Button icon="pi pi-refresh" text rounded size="small" title="向右旋转" @click="rotate(90)" />
      </div>
      <div class="float-right">
        <Button icon="pi pi-minus" text rounded size="small" :disabled="zoom <= 1" @click="zoomOut" />
        <span class="zoom-label">{{ Math.round(zoom * 100) }}%</span>
        <Button icon="pi pi-plus" text rounded size="small" :disabled="zoom >= 5" @click="zoomIn" />
      </div>
    </div>

    <div class="crop-footer">
      <div v-if="showModeTabs" class="mode-tabs">
        <button
          v-for="item in availableModes"
          :key="item"
          type="button"
          class="mode-tab"
          :class="{ active: mode === item }"
          @click="setMode(item)"
        >
          {{ modeLabel[item] }}
        </button>
      </div>

      <div v-if="eraseEnabled && mode !== 'multi'" class="erase-row">
        <Button
          :label="erasing ? '完成擦除' : '擦除做题痕迹'"
          icon="pi pi-eraser"
          size="small"
          :severity="erasing ? 'secondary' : undefined"
          :outlined="!erasing"
          @click="toggleErase"
        />
        <template v-if="erasing">
          <div class="brush-tabs">
            <button
              v-for="brush in brushSizes"
              :key="brush.key"
              type="button"
              class="brush-tab"
              :class="{ active: brushSize === brush.key }"
              @click="brushSize = brush.key"
            >
              {{ brush.label }}
            </button>
          </div>
          <Button
            v-if="strokes.length"
            label="撤销"
            icon="pi pi-undo"
            size="small"
            text
            @click="undoErase"
          />
          <Button
            v-if="strokes.length"
            label="清空"
            icon="pi pi-trash"
            size="small"
            text
            @click="clearErase"
          />
        </template>
      </div>

      <div class="actions">
        <p class="hint">{{ hintText }}</p>
        <div class="action-btns">
          <Button
            v-if="mode === 'multi' && multiRegions.length"
            label="清空框选"
            text
            size="small"
            @click="multiRegions = []"
          />
          <Button label="取消" severity="secondary" outlined size="small" @click="emitClose" />
          <Button
            v-if="mode === 'single' && allowAddPart"
            label="下一段在另一张"
            severity="secondary"
            size="small"
            :disabled="partCount >= maxParts"
            @click="emitAddPart"
          />
          <Button
            v-if="mode === 'multi'"
            :label="`开始识别（${multiRegions.length}）`"
            size="small"
            :disabled="multiRegions.length === 0"
            @click="confirmMulti"
          />
          <Button
            v-else
            :label="confirmLabel"
            size="small"
            @click="confirmSingle"
          />
        </div>
      </div>
    </div>
  </Dialog>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import Dialog from 'primevue/dialog'
import Button from 'primevue/button'
import {
  MAX_CROP_PARTS,
  regionFromPoints,
  toSafeImageSrc,
  type EraseStroke,
  type ImageRegion,
  type ImageRotation
} from '../../../../shared/image-crop'
import { rotatePreviewDataUrl } from '@/lib/crop/render-region'

defineOptions({ inheritAttrs: false })

export type CropMode = 'single' | 'auto' | 'multi'

export type CropMultiConfirmPayload = {
  /** 原始图（未旋转预览），与 region.rotation 一起裁剪 */
  imageSrc: string
  regions: ImageRegion[]
}

const props = withDefaults(
  defineProps<{
    modelValue: boolean
    imageSrc: string
    allowMulti?: boolean
    allowAuto?: boolean
    allowAddPart?: boolean
    partCount?: number
    eraseEnabled?: boolean
  }>(),
  {
    allowMulti: true,
    allowAuto: true,
    allowAddPart: true,
    partCount: 0,
    eraseEnabled: true
  }
)

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  close: []
  /** 单题确认 / 自动分题区域 */
  confirm: [payload: { mode: 'single' | 'auto'; region: ImageRegion }]
  /** 手工框选确认（勿用 multi：易与 attrs/fallthrough 混淆） */
  multiConfirm: [payload: CropMultiConfirmPayload]
  addPart: [region: ImageRegion]
}>()

const visible = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value)
})

const modeLabel: Record<CropMode, string> = {
  single: '单题裁剪',
  auto: '自动分题',
  multi: '手工框选'
}

const brushSizes = [
  { key: 'thin' as const, pixels: 3, label: '细' },
  { key: 'medium' as const, pixels: 7, label: '中' },
  { key: 'thick' as const, pixels: 14, label: '粗' }
]

const mode = ref<CropMode>('single')
const zoom = ref(1)
const rotation = ref<ImageRotation>(0)
const displaySrc = ref('')
const crop = ref<ImageRegion>({ x: 0.05, y: 0.05, width: 0.9, height: 0.9 })
const multiRegions = ref<ImageRegion[]>([])
const drawing = ref<ImageRegion | null>(null)
const erasing = ref(false)
const brushSize = ref<'thin' | 'medium' | 'thick'>('medium')
const strokes = ref<EraseStroke[]>([])
const strokeIndex = ref<number | null>(null)

const imgRef = ref<HTMLImageElement | null>(null)
const frameRef = ref<HTMLElement | null>(null)
const eraseCanvasRef = ref<HTMLCanvasElement | null>(null)
const scrollRef = ref<HTMLElement | null>(null)

const handles = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const
type Handle = (typeof handles)[number]

const maxParts = MAX_CROP_PARTS
const availableModes = computed<CropMode[]>(() => {
  if (props.partCount > 0) return ['single']
  const list: CropMode[] = ['single']
  if (props.allowAuto) list.push('auto')
  if (props.allowMulti) list.push('multi')
  return list
})
const showModeTabs = computed(() => availableModes.value.length > 1)

const hintText = computed(() => {
  if (mode.value === 'multi') {
    return `拖动拉框选择多道题（已选 ${multiRegions.value.length}）。`
  }
  if (erasing.value) return '在题目上涂抹以擦除做题痕迹；完成后点「完成擦除」。'
  if (mode.value === 'auto') return '框选整页或试卷区域，确认后由 AI 自动分题。'
  if (props.partCount > 0) {
    return `这是第 ${props.partCount + 1} 段，确认后将与前面各段拼成一题。`
  }
  return '💡 拖动选框调整裁剪区域，滚轮可缩放图片'
})

const confirmLabel = computed(() => {
  if (mode.value === 'auto') return '自动识别题目'
  if (props.partCount > 0) return `确认（共 ${props.partCount + 1} 段）`
  return '确认'
})

watch(
  () => [props.modelValue, props.imageSrc] as const,
  async ([open, src]) => {
    if (!open) return
    resetState()
    const safe = toSafeImageSrc(src)
    displaySrc.value = safe || ''
    rotation.value = 0
    await nextTick()
    redrawErase()
  },
  { immediate: true }
)

watch([crop, strokes, erasing, zoom, displaySrc], () => {
  void nextTick(() => redrawErase())
})

function resetState(): void {
  mode.value = props.partCount > 0 ? 'single' : 'single'
  zoom.value = 1
  crop.value = { x: 0.02, y: 0.02, width: 0.96, height: 0.96 }
  multiRegions.value = []
  drawing.value = null
  erasing.value = false
  strokes.value = []
  strokeIndex.value = null
}

function emitClose(): void {
  emit('update:modelValue', false)
  emit('close')
}

function setMode(next: CropMode): void {
  mode.value = next
  zoom.value = 1
  if (next === 'multi') {
    erasing.value = false
    strokes.value = []
  }
}

async function rotate(delta: 90 | -90): Promise<void> {
  const next = (((rotation.value + delta) % 360) + 360) % 360 as ImageRotation
  rotation.value = next
  crop.value = { x: 0.02, y: 0.02, width: 0.96, height: 0.96 }
  multiRegions.value = []
  strokes.value = []
  zoom.value = 1
  const safe = toSafeImageSrc(props.imageSrc)
  if (!safe) return
  displaySrc.value = await rotatePreviewDataUrl(safe, next)
}

function zoomIn(): void {
  zoom.value = Math.min(5, Math.round((zoom.value + 0.25) * 100) / 100)
}
function zoomOut(): void {
  zoom.value = Math.max(1, Math.round((zoom.value - 0.25) * 100) / 100)
}
function onWheel(event: WheelEvent): void {
  if (event.deltaY < 0) zoomIn()
  else zoomOut()
}

function onImgLoad(): void {
  redrawErase()
}

function boxStyle(region: ImageRegion): Record<string, string> {
  return {
    left: `${region.x * 100}%`,
    top: `${region.y * 100}%`,
    width: `${region.width * 100}%`,
    height: `${region.height * 100}%`
  }
}

function relPoint(event: PointerEvent): { x: number; y: number } {
  const frame = frameRef.value
  if (!frame) return { x: 0, y: 0 }
  const rect = frame.getBoundingClientRect()
  const scale = zoom.value || 1
  // getBoundingClientRect already includes CSS transform scale
  return {
    x: Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)),
    y: Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height))
  }
}

/* —— single crop drag / resize —— */
type DragKind = 'move' | 'resize' | null
const dragKind = ref<DragKind>(null)
const activeHandle = ref<Handle | null>(null)
const dragOrigin = ref<{ x: number; y: number; crop: ImageRegion } | null>(null)

function onCropPointerDown(event: PointerEvent): void {
  if (erasing.value || event.button !== 0) return
  const target = event.target as HTMLElement
  if (target.dataset.handle) return
  const point = relPoint(event)
  const inside =
    point.x >= crop.value.x &&
    point.x <= crop.value.x + crop.value.width &&
    point.y >= crop.value.y &&
    point.y <= crop.value.y + crop.value.height
  dragKind.value = inside ? 'move' : 'resize'
  if (!inside) {
    // click outside → new box from point
    crop.value = { x: point.x, y: point.y, width: 0.01, height: 0.01 }
    activeHandle.value = 'se'
    dragKind.value = 'resize'
  }
  dragOrigin.value = { x: point.x, y: point.y, crop: { ...crop.value } }
  ;(event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId)
}

function startResize(event: PointerEvent, handle: Handle): void {
  if (erasing.value) return
  dragKind.value = 'resize'
  activeHandle.value = handle
  const point = relPoint(event)
  dragOrigin.value = { x: point.x, y: point.y, crop: { ...crop.value } }
  ;(event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId)
}

function onCropPointerMove(event: PointerEvent): void {
  if (!dragKind.value || !dragOrigin.value) return
  const point = relPoint(event)
  const origin = dragOrigin.value
  if (dragKind.value === 'move') {
    const dx = point.x - origin.x
    const dy = point.y - origin.y
    const width = origin.crop.width
    const height = origin.crop.height
    crop.value = {
      x: Math.min(1 - width, Math.max(0, origin.crop.x + dx)),
      y: Math.min(1 - height, Math.max(0, origin.crop.y + dy)),
      width,
      height
    }
    return
  }
  const handle = activeHandle.value || 'se'
  const c = origin.crop
  let x1 = c.x
  let y1 = c.y
  let x2 = c.x + c.width
  let y2 = c.y + c.height
  if (handle.includes('w')) x1 = point.x
  if (handle.includes('e')) x2 = point.x
  if (handle.includes('n')) y1 = point.y
  if (handle.includes('s')) y2 = point.y
  crop.value = regionFromPoints(x1, y1, x2, y2)
}

function onCropPointerUp(): void {
  dragKind.value = null
  activeHandle.value = null
  dragOrigin.value = null
}

/* —— multi —— */
const multiOrigin = ref<{ x: number; y: number } | null>(null)

function onMultiDown(event: PointerEvent): void {
  if (event.button !== 0) return
  const point = relPoint(event)
  multiOrigin.value = point
  drawing.value = { x: point.x, y: point.y, width: 0.01, height: 0.01 }
  ;(event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId)
}

function onMultiMove(event: PointerEvent): void {
  if (!multiOrigin.value) return
  const point = relPoint(event)
  drawing.value = regionFromPoints(multiOrigin.value.x, multiOrigin.value.y, point.x, point.y)
}

function onMultiUp(event?: PointerEvent): void {
  if (event?.currentTarget instanceof HTMLElement && event.pointerId != null) {
    try {
      event.currentTarget.releasePointerCapture(event.pointerId)
    } catch {
      // already released
    }
  }
  if (drawing.value && drawing.value.width > 0.02 && drawing.value.height > 0.02) {
    multiRegions.value = [...multiRegions.value, drawing.value]
  }
  drawing.value = null
  multiOrigin.value = null
}

function removeMulti(index: number): void {
  multiRegions.value = multiRegions.value.filter((_, i) => i !== index)
}

/* —— erase —— */
function toggleErase(): void {
  erasing.value = !erasing.value
  strokeIndex.value = null
}

function undoErase(): void {
  strokes.value = strokes.value.slice(0, -1)
}

function clearErase(): void {
  strokes.value = []
}

function brushPixels(): number {
  return brushSizes.find((item) => item.key === brushSize.value)?.pixels ?? 7
}

function onEraseDown(event: PointerEvent): void {
  if (!erasing.value || event.button !== 0) return
  event.preventDefault()
  event.stopPropagation()
  const canvas = eraseCanvasRef.value
  if (!canvas) return
  canvas.setPointerCapture(event.pointerId)
  const rect = canvas.getBoundingClientRect()
  const point = {
    x: Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)),
    y: Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height))
  }
  strokeIndex.value = strokes.value.length
  strokes.value = [
    ...strokes.value,
    { points: [point], radius: canvas.clientWidth ? brushPixels() / canvas.clientWidth : 0.006 }
  ]
}

function onEraseMove(event: PointerEvent): void {
  const index = strokeIndex.value
  if (index === null) return
  const canvas = eraseCanvasRef.value
  if (!canvas) return
  const rect = canvas.getBoundingClientRect()
  const point = {
    x: Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)),
    y: Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height))
  }
  strokes.value = strokes.value.map((stroke, i) => {
    if (i !== index) return stroke
    const last = stroke.points[stroke.points.length - 1]
    if (last && Math.abs(last.x - point.x) < 0.0005 && Math.abs(last.y - point.y) < 0.0005) {
      return stroke
    }
    return { ...stroke, points: [...stroke.points, point] }
  })
}

function onEraseUp(): void {
  strokeIndex.value = null
}

function redrawErase(): void {
  const canvas = eraseCanvasRef.value
  const image = imgRef.value
  if (!canvas || !image || mode.value === 'multi') return
  const width = image.clientWidth
  const height = image.clientHeight
  if (!width || !height) return
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.clearRect(0, 0, width, height)
  // strokes are relative to full display image
  ctx.fillStyle = '#ffffff'
  ctx.strokeStyle = '#ffffff'
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const stroke of strokes.value) {
    if (!stroke.points.length) continue
    const points = stroke.points.map((p) => ({ x: p.x * width, y: p.y * height }))
    const radius = Math.max(0.5, stroke.radius * width)
    if (points.length === 1) {
      ctx.beginPath()
      ctx.arc(points[0].x, points[0].y, radius, 0, Math.PI * 2)
      ctx.fill()
      continue
    }
    ctx.beginPath()
    ctx.moveTo(points[0].x, points[0].y)
    for (const p of points.slice(1)) ctx.lineTo(p.x, p.y)
    ctx.lineWidth = radius * 2
    ctx.stroke()
  }
}

function selectedRegion(): ImageRegion {
  const base =
    crop.value.width > 0.005 && crop.value.height > 0.005
      ? { ...crop.value }
      : { x: 0, y: 0, width: 1, height: 1 }
  return {
    ...base,
    rotation: rotation.value,
    ...(strokes.value.length ? { erase: strokes.value } : {})
  }
}

function closeDialog(): void {
  emit('update:modelValue', false)
}

function confirmSingle(): void {
  const region = selectedRegion()
  emit('confirm', { mode: mode.value === 'auto' ? 'auto' : 'single', region })
  // 先交给父组件开分析，再关窗，避免 hide 时序冲掉后续
  void nextTick(() => closeDialog())
}

function confirmMulti(): void {
  if (!multiRegions.value.length) return
  const regions = multiRegions.value.map((region) => ({
    ...region,
    rotation: rotation.value
  }))
  const imageSrc = props.imageSrc
  emit('multiConfirm', { imageSrc, regions })
  void nextTick(() => closeDialog())
}

function emitAddPart(): void {
  emit('addPart', selectedRegion())
  void nextTick(() => closeDialog())
}
</script>

<style scoped>
.crop-stage {
  position: relative;
  background: #0b0b0b;
  min-height: 48vh;
  max-height: 58vh;
  overflow: hidden;
}
.crop-scroll {
  width: 100%;
  height: 58vh;
  overflow: auto;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding: 1.25rem;
  box-sizing: border-box;
}
.crop-center {
  margin: auto;
}
.img-frame {
  position: relative;
  display: inline-block;
  max-width: 100%;
  user-select: none;
  touch-action: none;
}
.crop-img {
  display: block;
  max-width: min(820px, 88vw);
  max-height: 52vh;
  object-fit: contain;
}
.crop-mask {
  position: absolute;
  inset: 0;
}
.crop-mask.erasing {
  cursor: crosshair;
}
.crop-box {
  position: absolute;
  border: 1.5px dashed #fff;
  box-shadow: 0 0 0 9999px rgba(0, 0, 0, 0.45);
  box-sizing: border-box;
}
.handle {
  position: absolute;
  width: 10px;
  height: 10px;
  background: #fff;
  border: 1px solid #333;
  box-sizing: border-box;
}
.handle[data-handle='nw'] { left: -5px; top: -5px; cursor: nwse-resize; }
.handle[data-handle='n'] { left: calc(50% - 5px); top: -5px; cursor: ns-resize; }
.handle[data-handle='ne'] { right: -5px; top: -5px; cursor: nesw-resize; }
.handle[data-handle='e'] { right: -5px; top: calc(50% - 5px); cursor: ew-resize; }
.handle[data-handle='se'] { right: -5px; bottom: -5px; cursor: nwse-resize; }
.handle[data-handle='s'] { left: calc(50% - 5px); bottom: -5px; cursor: ns-resize; }
.handle[data-handle='sw'] { left: -5px; bottom: -5px; cursor: nesw-resize; }
.handle[data-handle='w'] { left: -5px; top: calc(50% - 5px); cursor: ew-resize; }
.erase-canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
}
.erase-canvas.active {
  pointer-events: auto;
  cursor: crosshair;
}
.multi {
  cursor: crosshair;
}
.multi-box {
  position: absolute;
  border: 2px solid #3b82f6;
  background: rgba(59, 130, 246, 0.15);
  box-sizing: border-box;
}
.multi-box.drafting {
  border-style: dashed;
}
.multi-index {
  position: absolute;
  left: 2px;
  top: 2px;
  background: #3b82f6;
  color: #fff;
  font-size: 11px;
  padding: 0 4px;
  border-radius: 3px;
}
.multi-remove {
  position: absolute;
  right: 2px;
  top: 2px;
  border: none;
  background: rgba(0, 0, 0, 0.55);
  color: #fff;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  cursor: pointer;
  line-height: 1;
}
.float-left,
.float-right {
  position: absolute;
  top: 0.65rem;
  display: flex;
  align-items: center;
  gap: 0.15rem;
  background: rgba(255, 255, 255, 0.92);
  border-radius: 8px;
  padding: 0.15rem;
}
.float-left { left: 0.65rem; }
.float-right { right: 0.65rem; }
.zoom-label {
  font-size: 12px;
  min-width: 2.5rem;
  text-align: center;
  color: #333;
}
.crop-footer {
  padding: 0.85rem 1rem 1rem;
  border-top: 1px solid var(--p-content-border-color, #e5e7eb);
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}
.mode-tabs {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.25rem;
  max-width: 28rem;
  background: var(--p-content-hover-background, #f3f4f6);
  padding: 0.25rem;
  border-radius: 8px;
}
.mode-tab {
  border: none;
  background: transparent;
  border-radius: 6px;
  padding: 0.45rem 0.5rem;
  font-size: 0.875rem;
  cursor: pointer;
  color: var(--p-text-muted-color, #6b7280);
}
.mode-tab.active {
  background: var(--p-content-background, #fff);
  color: var(--p-text-color, #111);
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
}
.erase-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}
.brush-tabs {
  display: flex;
  gap: 0.2rem;
  background: var(--p-content-hover-background, #f3f4f6);
  padding: 0.15rem;
  border-radius: 6px;
}
.brush-tab {
  border: none;
  background: transparent;
  border-radius: 4px;
  padding: 0.25rem 0.55rem;
  font-size: 0.75rem;
  cursor: pointer;
}
.brush-tab.active {
  background: var(--p-content-background, #fff);
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
}
.actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}
.hint {
  margin: 0;
  font-size: 0.85rem;
  color: var(--p-text-muted-color, #6b7280);
  flex: 1;
  min-width: 12rem;
}
.action-btns {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  justify-content: flex-end;
}
</style>
