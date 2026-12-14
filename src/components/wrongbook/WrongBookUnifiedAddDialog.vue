<template>
  <Dialog
    v-model:visible="visible"
    modal
    :header="t.wrongbook.unifiedTitle"
    :style="{ width: 'min(760px, 96vw)' }"
    :dismissable-mask="false"
    :draggable="false"
    @hide="onHide"
  >
    <p class="shell-hint">{{ t.wrongbook.unifiedHint }}</p>

    <div class="mode-tabs" role="tablist">
      <button
        v-for="tab in modeTabs"
        :key="tab.id"
        type="button"
        class="mode-tab"
        :class="{ active: mode === tab.id }"
        role="tab"
        :aria-selected="mode === tab.id"
        @click="mode = tab.id"
      >
        <i :class="tab.icon" />
        <span>{{ tab.label }}</span>
      </button>
    </div>

    <label v-if="mode !== 'manual'" class="field source-field">
      <span>{{ t.wrongbook.sourceLabel }}</span>
      <InputText v-model="source" :placeholder="t.wrongbook.sourcePlaceholder" />
    </label>

    <!-- Image AI -->
    <div v-show="mode === 'image'" class="pane">
      <AiStatusBlock
        :status="status"
        :status-loading="statusLoading"
        :mm-status="mmStatus"
        :mm-polling="mmPolling"
        :mm-checking="mmChecking"
        @login="startMiniMaxLogin"
        @checkin="manualCheckin"
        @logout="doLogout"
      />
      <label class="field">
        <span>{{ t.wrongbook.formSubject }}</span>
        <Select
          v-model="subjectId"
          :options="subjectOptions"
          option-label="label"
          option-value="value"
          size="small"
        />
      </label>
      <div
        class="drop"
        :class="{ dragging: imageDragging, filled: !!imagePreview }"
        @click="pickImage"
        @dragover.prevent="imageDragging = true"
        @dragleave.prevent="imageDragging = false"
        @drop.prevent="onImageDrop"
      >
        <img v-if="imagePreview" :src="imagePreview" alt="" class="image-preview">
        <template v-else>
          <i class="pi pi-cloud-upload drop-icon" />
          <strong>{{ t.wrongbook.imageDropTitle }}</strong>
          <span>{{ t.wrongbook.imageDropHint }}</span>
          <span class="muted small">{{ t.wrongbook.imageFormats }}</span>
        </template>
      </div>
      <input
        ref="imageInput"
        type="file"
        accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
        class="file-input"
        @change="onImageFile"
      >
      <div class="paste-row">
        <Button
          :label="t.wrongbook.pasteClipboard"
          icon="pi pi-clipboard"
          size="small"
          outlined
          :loading="pasting"
          @click="pasteFromClipboard"
        />
        <span class="muted small">{{ t.wrongbook.pasteShortcutHint }}</span>
      </div>
    </div>

    <!-- Text AI -->
    <div v-show="mode === 'text'" class="pane">
      <AiStatusBlock
        :status="status"
        :status-loading="statusLoading"
        :mm-status="mmStatus"
        :mm-polling="mmPolling"
        :mm-checking="mmChecking"
        @login="startMiniMaxLogin"
        @checkin="manualCheckin"
        @logout="doLogout"
      />
      <label class="field">
        <span>{{ t.wrongbook.formSubject }}</span>
        <Select
          v-model="subjectId"
          :options="subjectOptions"
          option-label="label"
          option-value="value"
          size="small"
        />
      </label>
      <Textarea
        v-model="questionText"
        rows="8"
        auto-resize
        :placeholder="t.wrongbook.aiTextPlaceholder"
      />
    </div>

    <!-- Manual：填表 → AI 解答 → AiReviewShell 确认，禁止直存 -->
    <div v-show="mode === 'manual'" class="pane">
      <AiStatusBlock
        :status="status"
        :status-loading="statusLoading"
        :mm-status="mmStatus"
        :mm-polling="mmPolling"
        :mm-checking="mmChecking"
        @login="startMiniMaxLogin"
        @checkin="manualCheckin"
        @logout="doLogout"
      />
      <p class="muted small">{{ t.wrongbook.manualGateHint }}</p>
      <WrongBookAddDialog
        v-if="visible"
        ref="manualRef"
        embedded
        require-review-gate
        :show-footer="false"
        :subjects="subjects"
        :user-id="userId"
        :default-subject-id="defaultSubjectId || null"
        :default-grade="defaultGrade ?? null"
        :default-source="source"
      />
    </div>

    <!-- File import -->
    <div v-show="mode === 'file'" class="pane">
      <p class="muted small">{{ t.wrongbook.importHint }}</p>
      <div class="defaults">
        <label class="field">
          <span>{{ t.wrongbook.importDefaultSubject }}</span>
          <Select
            v-model="importSubjectId"
            :options="subjectOptions"
            option-label="label"
            option-value="value"
            size="small"
          />
          <small class="muted">{{ t.wrongbook.importDefaultSubjectHint }}</small>
        </label>
        <label class="field">
          <span>{{ t.wrongbook.importDefaultGrade }}</span>
          <Select
            v-model="importGrade"
            :options="gradeOptions"
            option-label="label"
            option-value="value"
            size="small"
          />
        </label>
      </div>

      <template v-if="importResult">
        <div class="result-stats">
          <div class="tile">
            <span>{{ t.wrongbook.importInserted }}</span>
            <strong>{{ importResult.inserted }}</strong>
          </div>
          <div class="tile">
            <span>{{ t.wrongbook.importLinked }}</span>
            <strong>{{ importResult.linked }}</strong>
          </div>
        </div>
        <div class="muted small">{{ t.wrongbook.importErrors }}</div>
        <p v-if="importResult.errors.length === 0" class="ok">
          <i class="pi pi-check-circle" /> {{ t.wrongbook.importNoErrors }}
        </p>
        <ul v-else class="error-list">
          <li v-for="(item, index) in importResult.errors" :key="index">{{ item }}</li>
        </ul>
      </template>

      <template v-else>
        <div
          class="drop-zone"
          :class="{ dragging: fileDragging }"
          @click="openFilePicker"
          @dragover.prevent="fileDragging = true"
          @dragleave.prevent="fileDragging = false"
          @drop.prevent="onFileDrop"
        >
          <i class="pi pi-cloud-upload" />
          <p>{{ t.wrongbook.importChoose }}</p>
          <p class="muted small">{{ t.wrongbook.importDropHint }}</p>
          <p class="muted small">{{ t.wrongbook.importFileAccept }}</p>
        </div>
        <input
          ref="fileInput"
          type="file"
          accept=".json,.csv,.md,.markdown,.xlsx,.docx,application/json,text/csv,text/markdown,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          class="file-input"
          @change="onImportFileChange"
        >

        <div v-if="importPreviewing" class="loading muted">
          <i class="pi pi-spin pi-spinner" /> {{ t.common.status.loading }}
        </div>

        <div v-else-if="importPreview" class="preview">
          <div class="preview-head">
            <strong>{{ t.wrongbook.importPreview }}</strong>
            <span class="muted small">
              {{ t.wrongbook.importCount(importPreview.total) }} · {{ t.wrongbook.importFormat }}:
              {{ importPreview.format }}
            </span>
          </div>
          <ul v-if="importPreview.warnings.length" class="warn-list">
            <li v-for="(item, index) in importPreview.warnings" :key="index">{{ item }}</li>
          </ul>
          <div class="preview-scroll">
            <table>
              <thead>
                <tr>
                  <th v-for="column in importPreview.columns" :key="column">{{ column }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(row, index) in importPreview.preview" :key="index">
                  <td
                    v-for="column in importPreview.columns"
                    :key="column"
                    :title="cell(row[column])"
                  >
                    {{ cell(row[column]) }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </template>
    </div>

    <template #footer>
      <Button :label="t.common.actions.cancel" text @click="visible = false" />
      <template v-if="mode === 'image' || mode === 'text' || mode === 'manual'">
        <Button
          :label="analyzing ? t.wrongbook.aiAnalyzing : t.wrongbook.aiAnalyze"
          size="small"
          :loading="analyzing"
          :disabled="!canAnalyze"
          @click="mode === 'manual' ? runManualAnalyze() : runAnalyze()"
        />
      </template>
      <template v-else>
        <Button
          v-if="importResult"
          :label="t.wrongbook.importReselect"
          outlined
          size="small"
          @click="reselectImport"
        />
        <Button
          v-else
          :label="t.wrongbook.importConfirm"
          size="small"
          :loading="importing"
          :disabled="!importPreview || (!importRaw && !importBase64)"
          @click="confirmImport"
        />
      </template>
    </template>
  </Dialog>

  <AiReviewShell
    v-model:visible="reviewVisible"
    :subjects="subjects"
    :user-id="userId"
    :default-subject-id="subjectId || defaultSubjectId || null"
    :default-grade="gateDefaultGrade"
    :draft="draft"
    @saved="onGateItemSaved"
  />

  <WrongImageCropper
    v-model="cropVisible"
    :image-src="cropSrc"
    :part-count="cropParts.length"
    :allow-auto="cropParts.length === 0"
    :allow-multi="cropParts.length === 0"
    :allow-add-part="true"
    @confirm="onCropConfirm"
    @multi-confirm="onCropMulti"
    @add-part="onCropAddPart"
    @close="onCropClose"
  />

  <WrongSplitPreviewDialog
    v-model="splitVisible"
    :page-src="splitPageSrc"
    :questions="splitQuestions"
    :truncated="splitTruncated"
    :confirming="splitConfirming"
    @back="onSplitBack"
    @confirm="onSplitConfirm"
  />
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import Button from 'primevue/button'
import Dialog from 'primevue/dialog'
import InputText from 'primevue/inputtext'
import Select from 'primevue/select'
import Textarea from 'primevue/textarea'
import { useToast } from 'primevue/usetoast'
import { wrongApi } from '@/api'
import { t } from '@/i18n'
import { GRADE_LABEL } from '@shared/constants'
import { sniffWrongImportFormat } from '@shared/wrong-import-contract'
import type {
  Subject,
  WrongBookAiDraft,
  WrongBookAiStatus,
  WrongBookImportParseResult,
  WrongBookImportPreview,
  WrongBookImportResult
} from '@shared/types'
import type { ImageRegion, WrongSplitQuestion } from '@shared/image-crop'
import WrongBookAddDialog from '@/components/wrongbook/WrongBookAddDialog.vue'
import AiStatusBlock from '@/components/wrongbook/AiStatusBlock.vue'
import AiReviewShell from '@/components/wrongbook/review/AiReviewShell.vue'
import WrongImageCropper from '@/components/wrongbook/crop/WrongImageCropper.vue'
import type { CropMultiConfirmPayload } from '@/components/wrongbook/crop/WrongImageCropper.vue'
import WrongSplitPreviewDialog from '@/components/wrongbook/crop/WrongSplitPreviewDialog.vue'
import { buildMediaFromImportDraft } from '@/lib/compose-import-images'
import {
  loadHtmlImage,
  renderQuestionRegionsToDataUrl,
  renderRegionFromSrc,
  renderRegionToDataUrl,
  stackPartDataUrls
} from '@/lib/crop/render-region'

type EntryMode = 'image' | 'text' | 'manual' | 'file'

const props = defineProps<{
  subjects: Subject[]
  userId: number
  defaultSubjectId?: number | null
  defaultGrade?: number | null
}>()

const visible = defineModel<boolean>('visible', { required: true })
const emit = defineEmits<{
  saved: []
  imported: []
}>()

const toast = useToast()
const mode = ref<EntryMode>('image')
const source = ref('')
const subjectId = ref(0)

const modeTabs: { id: EntryMode; label: string; icon: string }[] = [
  { id: 'image', label: t.wrongbook.modeImage, icon: 'pi pi-camera' },
  { id: 'text', label: t.wrongbook.modeText, icon: 'pi pi-pencil' },
  { id: 'manual', label: t.wrongbook.modeManual, icon: 'pi pi-file-edit' },
  { id: 'file', label: t.wrongbook.modeFile, icon: 'pi pi-upload' }
]

const subjectOptions = computed(() => [
  { label: t.wrongbook.allSubjects, value: 0 },
  ...props.subjects.map((subject) => ({ label: subject.name, value: subject.id }))
])
const gradeOptions = [1, 2, 3, 4, 5, 6].map((value) => ({ label: GRADE_LABEL(value), value }))

const subjectHint = computed(() => {
  if (!subjectId.value) return null
  return props.subjects.find((subject) => subject.id === subjectId.value)?.name ?? null
})

/* —— AI shared —— */
const statusLoading = ref(false)
const status = ref<WrongBookAiStatus | null>(null)
const mmStatus = ref<Awaited<ReturnType<typeof wrongApi.minimaxCodeStatus>> | null>(null)
const mmPolling = ref(false)
const mmChecking = ref(false)
let pollTimer: ReturnType<typeof setInterval> | null = null

const questionText = ref('')
const imageBase64 = ref('')
const imagePreview = ref('')
const imageInput = ref<HTMLInputElement | null>(null)
const imageDragging = ref(false)
const pasting = ref(false)
const analyzing = ref(false)
const reviewVisible = ref(false)
const draft = ref<WrongBookAiDraft | null>(null)

/** 裁剪弹窗 */
const cropVisible = ref(false)
const cropSrc = ref('')
/** 「下一段在另一张」已暂存的 JPEG data URL */
const cropParts = ref<string[]>([])
const awaitingNextPart = ref(false)

/** 自动分题预览 */
const splitVisible = ref(false)
const splitPageSrc = ref('')
const splitQuestions = ref<WrongSplitQuestion[]>([])
const splitTruncated = ref(false)
const splitConfirming = ref(false)

const canAnalyze = computed(() => {
  if (!status.value?.configured) return false
  if (mode.value === 'text') return questionText.value.trim().length > 0
  if (mode.value === 'image') return imageBase64.value.length > 0
  if (mode.value === 'manual') return true
  return false
})

/* —— Manual —— */
type ManualGateInput = {
  subjectId: number
  subjectName: string
  grade: number
  type: WrongBookAiDraft['type']
  difficulty: number
  knowledgeId: number | null
  knowledgePoints: string[]
  stem: string
  answerText: string
  solution: string
  source: string
}
const manualRef = ref<{ getGateInput: () => ManualGateInput | null } | null>(null)

/* —— File —— */
const fileInput = ref<HTMLInputElement | null>(null)
const fileDragging = ref(false)
const importPreviewing = ref(false)
const importing = ref(false)
const importFileName = ref('')
const importRaw = ref('')
const importBase64 = ref('')
const importPreview = ref<WrongBookImportPreview | null>(null)
const importResult = ref<WrongBookImportResult | null>(null)
const importSubjectId = ref(0)
const importGrade = ref(1)
/** 文件导入闸门队列（策略 b） */
const gateQueue = ref<WrongBookAiDraft[]>([])
const gateIndex = ref(0)
const gateStats = ref({ inserted: 0, linked: 0 })
const gateDefaultGrade = computed(() =>
  mode.value === 'file' ? importGrade.value : (props.defaultGrade ?? 1)
)
const usingImageGateQueue = computed(
  () => mode.value === 'image' && gateQueue.value.length > 0
)

async function fileToBase64(file: File): Promise<string> {
  const buffer = await file.arrayBuffer()
  const bytes = new Uint8Array(buffer)
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

watch(visible, (open) => {
  if (!open) {
    stopPoll()
    removePasteListener()
    return
  }
  resetShell()
  addPasteListener()
  void loadStatus()
})

watch(mode, (next) => {
  if (next === 'image' || next === 'text' || next === 'manual') void loadStatus()
})

function resetShell(): void {
  mode.value = 'image'
  source.value = ''
  questionText.value = ''
  imageBase64.value = ''
  imagePreview.value = ''
  draft.value = null
  cropVisible.value = false
  cropSrc.value = ''
  cropParts.value = []
  awaitingNextPart.value = false
  splitVisible.value = false
  splitPageSrc.value = ''
  splitQuestions.value = []
  splitTruncated.value = false
  splitConfirming.value = false
  gateQueue.value = []
  gateIndex.value = 0
  subjectId.value = props.defaultSubjectId || props.subjects[0]?.id || 0
  importSubjectId.value = props.defaultSubjectId || props.subjects[0]?.id || 0
  importGrade.value = props.defaultGrade ?? 1
  reselectImport()
}

function onHide(): void {
  stopPoll()
  removePasteListener()
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : t.common.status.error
}

function cell(value: unknown): string {
  if (value === undefined || value === null) return ''
  const text = String(value)
  return text.length > 48 ? `${text.slice(0, 48)}…` : text
}

/* —— Paste (image mode) —— */
function onWindowPaste(event: ClipboardEvent): void {
  if (!visible.value || mode.value !== 'image') return
  const target = event.target as HTMLElement | null
  if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
    return
  }
  const file = extractImageFromClipboard(event.clipboardData)
  if (!file) return
  event.preventDefault()
  void applyImageFile(file)
}

function addPasteListener(): void {
  window.addEventListener('paste', onWindowPaste)
}

function removePasteListener(): void {
  window.removeEventListener('paste', onWindowPaste)
}

function extractImageFromClipboard(data: DataTransfer | null): File | null {
  if (!data) return null
  for (const item of Array.from(data.items || [])) {
    if (item.type.startsWith('image/')) {
      const file = item.getAsFile()
      if (file) return file
    }
  }
  for (const file of Array.from(data.files || [])) {
    if (file.type.startsWith('image/') || /\.(jpe?g|png|webp)$/i.test(file.name)) return file
  }
  return null
}

async function pasteFromClipboard(): Promise<void> {
  pasting.value = true
  try {
    if (!navigator.clipboard?.read) {
      toast.add({
        severity: 'warn',
        summary: t.wrongbook.pasteClipboard,
        detail: t.wrongbook.pasteUnsupported,
        life: 3200
      })
      return
    }
    const items = await navigator.clipboard.read()
    for (const item of items) {
      const type = item.types.find((entry) => entry.startsWith('image/'))
      if (!type) continue
      const blob = await item.getType(type)
      const ext = type.split('/')[1] || 'png'
      await applyImageFile(new File([blob], `clipboard.${ext}`, { type }))
      return
    }
    toast.add({
      severity: 'warn',
      summary: t.wrongbook.pasteClipboard,
      detail: t.wrongbook.pasteEmpty,
      life: 2800
    })
  } catch {
    toast.add({
      severity: 'warn',
      summary: t.wrongbook.pasteClipboard,
      detail: t.wrongbook.pasteUnsupported,
      life: 3200
    })
  } finally {
    pasting.value = false
  }
}

function pickImage(): void {
  imageInput.value?.click()
}

function onImageFile(event: Event): void {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (file) void applyImageFile(file)
}

function onImageDrop(event: DragEvent): void {
  imageDragging.value = false
  const file = event.dataTransfer?.files?.[0]
  if (file) void applyImageFile(file)
}

async function applyImageFile(file: File): Promise<void> {
  if (!/^image\/(jpeg|png|webp)$/i.test(file.type) && !/\.(jpe?g|png|webp)$/i.test(file.name)) {
    toast.add({ severity: 'warn', summary: t.wrongbook.modeImage, detail: t.wrongbook.imageFormats, life: 3000 })
    return
  }
  const reader = new FileReader()
  reader.onload = () => {
    const result = String(reader.result || '')
    imageBase64.value = result
    imagePreview.value = result
    cropSrc.value = result
    if (!awaitingNextPart.value) {
      cropParts.value = []
    }
    cropVisible.value = true
  }
  reader.readAsDataURL(file)
}

/* —— AI status / MiniMax —— */
async function loadStatus(): Promise<void> {
  statusLoading.value = true
  try {
    status.value = await wrongApi.aiStatus()
    mmStatus.value = await wrongApi.minimaxCodeStatus('cn')
  } catch (error) {
    status.value = {
      configured: false,
      provider: '?',
      model: '',
      baseUrl: '',
      hint: error instanceof Error ? error.message : t.wrongbook.aiNotConfigured
    }
  } finally {
    statusLoading.value = false
  }
}

function stopPoll(): void {
  if (pollTimer) {
    clearInterval(pollTimer)
    pollTimer = null
  }
  mmPolling.value = false
}

async function startMiniMaxLogin(): Promise<void> {
  stopPoll()
  try {
    const login = await wrongApi.minimaxCodeLoginStart('cn')
    mmPolling.value = true
    pollTimer = setInterval(() => {
      void (async () => {
        try {
          const result = await wrongApi.minimaxCodeLoginPoll('cn')
          if (result.status === 'ok') {
            stopPoll()
            await loadStatus()
            toast.add({
              severity: 'success',
              summary: t.wrongbook.minimaxCode,
              detail: t.wrongbook.minimaxLoggedIn,
              life: 2200
            })
          } else if (result.status === 'expired' || result.status === 'denied') {
            stopPoll()
            toast.add({ severity: 'warn', summary: t.wrongbook.minimaxCode, detail: result.status, life: 3000 })
          }
        } catch (error) {
          stopPoll()
          toast.add({ severity: 'error', summary: t.common.status.error, detail: messageOf(error), life: 3500 })
        }
      })()
    }, Math.max(2000, login.intervalMs || 3000))
  } catch (error) {
    toast.add({ severity: 'error', summary: t.common.status.error, detail: messageOf(error), life: 3500 })
  }
}

async function manualCheckin(): Promise<void> {
  mmChecking.value = true
  try {
    const record = await wrongApi.minimaxCodeCheckin('cn')
    await loadStatus()
    toast.add({
      severity: record.status === 'failed' ? 'error' : 'success',
      summary: t.wrongbook.minimaxCheckin,
      detail:
        record.status === 'failed'
          ? record.error || record.status
          : `${record.status}${record.points != null ? ` · ${record.points}` : ''}`,
      life: 2800
    })
  } catch (error) {
    toast.add({ severity: 'error', summary: t.common.status.error, detail: messageOf(error), life: 3500 })
  } finally {
    mmChecking.value = false
  }
}

async function doLogout(): Promise<void> {
  await wrongApi.minimaxCodeLogout('cn')
  await loadStatus()
}

async function runAnalyze(): Promise<void> {
  if (!canAnalyze.value) return
  if (mode.value === 'image') {
    // 图片入口：先裁剪，不直接整图识别
    cropSrc.value = imageBase64.value
    cropVisible.value = true
    return
  }
  analyzing.value = true
  try {
    const common = {
      subjectHint: subjectHint.value,
      defaultGrade: props.defaultGrade ?? 1
    }
    const analyzed = await wrongApi.analyzeText({
      questionText: questionText.value.trim(),
      ...common
    })
    if (source.value.trim() && !analyzed.source) {
      analyzed.source = source.value.trim()
    }
    draft.value = analyzed
    gateQueue.value = []
    reviewVisible.value = true
  } catch (error) {
    toast.add({ severity: 'error', summary: t.common.status.error, detail: messageOf(error), life: 4000 })
  } finally {
    analyzing.value = false
  }
}

function analyzeCommon() {
  return {
    subjectHint: subjectHint.value,
    defaultGrade: props.defaultGrade ?? 1
  }
}

function stampSource(draftItem: WrongBookAiDraft): WrongBookAiDraft {
  if (source.value.trim() && !draftItem.source) {
    draftItem.source = source.value.trim()
  }
  return draftItem
}

async function analyzeOneImage(imageDataUrl: string): Promise<WrongBookAiDraft> {
  return stampSource(await wrongApi.analyzeImage({ imageBase64: imageDataUrl, ...analyzeCommon() }))
}

async function openReviewForDrafts(drafts: WrongBookAiDraft[]): Promise<void> {
  if (drafts.length === 0) {
    throw new Error('没有可识别的题目')
  }
  if (drafts.length === 1) {
    gateQueue.value = []
    gateIndex.value = 0
    draft.value = drafts[0]
    reviewVisible.value = true
    return
  }
  gateQueue.value = drafts
  gateIndex.value = 0
  gateStats.value = { inserted: 0, linked: 0 }
  draft.value = drafts[0]
  reviewVisible.value = true
  toast.add({
    severity: 'info',
    summary: t.wrongbook.modeImage,
    detail: t.wrongbook.importGateProgress(1, drafts.length),
    life: 2800
  })
}

async function onCropConfirm(payload: { mode: 'single' | 'auto'; region: ImageRegion }): Promise<void> {
  const src = cropSrc.value || imageBase64.value
  if (!src) return
  analyzing.value = true
  try {
    const cropped = await renderRegionFromSrc(src, payload.region)
    if (payload.mode === 'auto') {
      splitPageSrc.value = cropped
      const split = await wrongApi.splitImage({ imageBase64: cropped })
      if (!split.questions.length) {
        throw new Error('没有识别到题目。请检查照片后重试，或改用手工框选。')
      }
      splitQuestions.value = split.questions
      splitTruncated.value = split.truncated
      splitVisible.value = true
      return
    }
    let finalImage = cropped
    if (cropParts.value.length > 0) {
      finalImage = await stackPartDataUrls([...cropParts.value, cropped])
    }
    cropParts.value = []
    awaitingNextPart.value = false
    imageBase64.value = finalImage
    imagePreview.value = finalImage
    await openReviewForDrafts([await analyzeOneImage(finalImage)])
  } catch (error) {
    toast.add({ severity: 'error', summary: t.common.status.error, detail: messageOf(error), life: 4000 })
  } finally {
    analyzing.value = false
  }
}

async function onCropMulti(payload: CropMultiConfirmPayload): Promise<void> {
  const regions = Array.isArray(payload?.regions) ? payload.regions : []
  const src = payload?.imageSrc || cropSrc.value || imageBase64.value
  if (!src) {
    toast.add({
      severity: 'warn',
      summary: t.wrongbook.modeImage,
      detail: '缺少原图，请重新选择图片后再框选',
      life: 3500
    })
    return
  }
  if (regions.length === 0) {
    toast.add({
      severity: 'warn',
      summary: t.wrongbook.cropMulti,
      detail: '请先框选至少一道题',
      life: 3000
    })
    return
  }
  analyzing.value = true
  toast.add({
    severity: 'info',
    summary: t.wrongbook.cropMulti,
    detail: `正在识别 ${regions.length} 道题…`,
    life: 2500
  })
  try {
    const page = await loadHtmlImage(src)
    const images = regions.map((region) => renderRegionToDataUrl(page, region))
    imagePreview.value = images[0] || imagePreview.value
    imageBase64.value = images[0] || imageBase64.value
    const drafts: WrongBookAiDraft[] = []
    for (const image of images) {
      drafts.push(await analyzeOneImage(image))
    }
    await openReviewForDrafts(drafts)
  } catch (error) {
    toast.add({ severity: 'error', summary: t.common.status.error, detail: messageOf(error), life: 4000 })
  } finally {
    analyzing.value = false
  }
}

async function onCropAddPart(region: ImageRegion): Promise<void> {
  const src = cropSrc.value || imageBase64.value
  if (!src) return
  try {
    const part = await renderRegionFromSrc(src, region)
    cropParts.value = [...cropParts.value, part]
    awaitingNextPart.value = true
    toast.add({
      severity: 'info',
      summary: t.wrongbook.modeImage,
      detail: `已暂存第 ${cropParts.value.length} 段，请选择下一张图片继续裁剪`,
      life: 3200
    })
    pickImage()
  } catch (error) {
    toast.add({ severity: 'error', summary: t.common.status.error, detail: messageOf(error), life: 3500 })
  }
}

function onCropClose(): void {
  if (!awaitingNextPart.value) return
  // 取消下一张时仍保留已暂存段，用户可再点「开始识别」继续
}

function onSplitBack(): void {
  splitVisible.value = false
  cropVisible.value = true
}

async function onSplitConfirm(questions: WrongSplitQuestion[]): Promise<void> {
  splitConfirming.value = true
  analyzing.value = true
  try {
    const page = await loadHtmlImage(splitPageSrc.value)
    const images: string[] = []
    for (const question of questions) {
      if (!question.regions.length) continue
      images.push(renderQuestionRegionsToDataUrl(page, question.regions))
    }
    if (images.length === 0) {
      throw new Error('没有可用的题目区域，请改用手工框选。')
    }
    splitVisible.value = false
    const drafts: WrongBookAiDraft[] = []
    for (const image of images) {
      drafts.push(await analyzeOneImage(image))
    }
    imagePreview.value = images[0]
    imageBase64.value = images[0]
    await openReviewForDrafts(drafts)
  } catch (error) {
    toast.add({ severity: 'error', summary: t.common.status.error, detail: messageOf(error), life: 4000 })
  } finally {
    splitConfirming.value = false
    analyzing.value = false
  }
}

function onAiSaved(): void {
  visible.value = false
  emit('saved')
}

function advanceGateOrFinish(): void {
  gateIndex.value += 1
  if (gateIndex.value >= gateQueue.value.length) {
    reviewVisible.value = false
    draft.value = null
    importResult.value = {
      inserted: gateStats.value.inserted,
      linked: gateStats.value.linked,
      skipped: 0,
      errors: [],
      warnings: []
    }
    toast.add({
      severity: 'success',
      summary: t.wrongbook.importGateDone,
      detail: t.wrongbook.importSuccess(gateStats.value.inserted, gateStats.value.linked),
      life: 2800
    })
    emit('imported')
    return
  }
  draft.value = gateQueue.value[gateIndex.value] ?? null
  reviewVisible.value = true
}

function onGateItemSaved(): void {
  if ((mode.value === 'file' || usingImageGateQueue.value) && gateQueue.value.length > 0) {
    // linked vs created counted loosely as inserted; exact from add result not bubbled — treat as inserted
    gateStats.value.inserted += 1
    advanceGateOrFinish()
    return
  }
  onAiSaved()
}

/**
 * 手动录入强制 AI 闸门：analyzeText/reanswer → AiReviewShell 确认，禁止直存。
 */
async function runManualAnalyze(): Promise<void> {
  if (!status.value?.configured) {
    toast.add({
      severity: 'warn',
      summary: t.wrongbook.modeManual,
      detail: t.wrongbook.aiNotConfigured,
      life: 3200
    })
    return
  }
  const snap = manualRef.value?.getGateInput()
  if (!snap) return

  analyzing.value = true
  try {
    const analyzed = await wrongApi.analyzeText({
      questionText: snap.stem,
      subjectHint: snap.subjectName,
      defaultGrade: snap.grade,
      userId: props.userId
    })
    draft.value = {
      ...analyzed,
      stem: analyzed.stem || snap.stem,
      type: analyzed.type ?? snap.type,
      difficulty: analyzed.difficulty ?? snap.difficulty,
      grade: analyzed.grade ?? snap.grade,
      subjectName: analyzed.subjectName || snap.subjectName,
      source: snap.source || analyzed.source || source.value.trim() || undefined,
      knowledgePoints: analyzed.knowledgePoints?.length
        ? analyzed.knowledgePoints
        : snap.knowledgePoints,
      answerText: analyzed.answerText || snap.answerText || undefined,
      solution: analyzed.solution || snap.solution || undefined
    }
    subjectId.value = snap.subjectId
    reviewVisible.value = true
  } catch (error) {
    toast.add({ severity: 'error', summary: t.common.status.error, detail: messageOf(error), life: 4000 })
  } finally {
    analyzing.value = false
  }
}

/* —— File —— */
function openFilePicker(): void {
  fileInput.value?.click()
}

function reselectImport(): void {
  importRaw.value = ''
  importBase64.value = ''
  importFileName.value = ''
  importPreview.value = null
  importResult.value = null
  gateQueue.value = []
  gateIndex.value = 0
  gateStats.value = { inserted: 0, linked: 0 }
  if (fileInput.value) fileInput.value.value = ''
}

/**
 * Multi-format import via wrong:import-preview / wrong:import-commit.
 * JSON keeps wrong-notebook-questions v1 / {questions} / array path;
 * CSV/MD use text raw; XLSX/DOCX use base64.
 */
async function loadImportFile(file: File): Promise<void> {
  const format = sniffWrongImportFormat(file.name)
  if (!format) {
    toast.add({
      severity: 'warn',
      summary: t.wrongbook.importUnsupported,
      detail: t.wrongbook.importDropHint,
      life: 2800
    })
    return
  }

  importPreviewing.value = true
  importResult.value = null
  try {
    importFileName.value = file.name
    if (format === 'xlsx' || format === 'docx') {
      importRaw.value = ''
      importBase64.value = await fileToBase64(file)
      importPreview.value = await wrongApi.importPreview({
        fileName: file.name,
        format,
        base64: importBase64.value
      })
    } else {
      // JSON (incl. v1) / CSV / MD — text path
      importBase64.value = ''
      importRaw.value = await file.text()
      importPreview.value = await wrongApi.importPreview({
        fileName: file.name,
        format,
        raw: importRaw.value
      })
    }
  } catch (error) {
    importRaw.value = ''
    importBase64.value = ''
    importFileName.value = ''
    importPreview.value = null
    toast.add({ severity: 'error', summary: t.common.status.error, detail: messageOf(error), life: 3500 })
  } finally {
    importPreviewing.value = false
  }
}

function onImportFileChange(event: Event): void {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (file) void loadImportFile(file)
}

function onFileDrop(event: DragEvent): void {
  fileDragging.value = false
  const file = event.dataTransfer?.files?.[0]
  if (file) void loadImportFile(file)
}

async function buildGateDrafts(
  parsed: WrongBookImportParseResult
): Promise<WrongBookAiDraft[]> {
  const drafts: WrongBookAiDraft[] = []
  const defaultSubjectName =
    props.subjects.find((item) => item.id === importSubjectId.value)?.name ?? undefined

  for (let index = 0; index < parsed.questions.length; index++) {
    const item = parsed.questions[index]!
    const media = await buildMediaFromImportDraft(item)
    let draftItem: WrongBookAiDraft = {
      stem: item.stem,
      answerText: item.answer,
      solution: item.solution,
      subjectName: item.subject || defaultSubjectName,
      grade: importGrade.value,
      knowledgePoints: item.knowledgePoints,
      source: item.source || source.value.trim() || undefined,
      media,
      skippedAi: item.skipAi,
      gateIndex: index
    }

    if (!item.skipAi) {
      toast.add({
        severity: 'info',
        summary: t.wrongbook.importGateProgress(index + 1, parsed.questions.length),
        detail: t.wrongbook.importGateNeedAi,
        life: 1800
      })
      try {
        const analyzed = await wrongApi.analyzeText({
          questionText: item.stem,
          subjectHint: item.subject || defaultSubjectName || null,
          gradeSemester: item.gradeSemester || null,
          defaultGrade: importGrade.value,
          userId: props.userId
        })
        draftItem = {
          ...draftItem,
          stem: analyzed.stem || draftItem.stem,
          answerText: analyzed.answerText || draftItem.answerText,
          solution: analyzed.solution || draftItem.solution,
          subjectName: analyzed.subjectName || draftItem.subjectName,
          grade: analyzed.grade ?? draftItem.grade,
          type: analyzed.type ?? draftItem.type,
          difficulty: analyzed.difficulty ?? draftItem.difficulty,
          knowledgePoints: analyzed.knowledgePoints?.length
            ? analyzed.knowledgePoints
            : draftItem.knowledgePoints,
          wrongAnswerText: analyzed.wrongAnswerText,
          mistakeAnalysis: analyzed.mistakeAnalysis,
          skippedAi: false,
          media: draftItem.media ?? analyzed.media
        }
      } catch (error) {
        toast.add({
          severity: 'warn',
          summary: t.wrongbook.importGateNeedAi,
          detail: `${t.wrongbook.importGateProgress(index + 1, parsed.questions.length)}: ${messageOf(error)}`,
          life: 3200
        })
        // 仍进入人工确认，允许用户手填
      }
    } else {
      toast.add({
        severity: 'info',
        summary: t.wrongbook.importGateProgress(index + 1, parsed.questions.length),
        detail: t.wrongbook.importGateSkipAi,
        life: 1400
      })
    }

    drafts.push(draftItem)
  }
  return drafts
}

/**
 * 文件导入强制 AI 闸门（策略 b）：
 * 有完整答析可跳过 AI，仍须逐题人工确认；不再直写 import-commit。
 */
async function confirmImport(): Promise<void> {
  if ((!importRaw.value && !importBase64.value) || !props.userId) return
  if (!importSubjectId.value) {
    const missingSubject = importPreview.value?.preview.some((row) => !String(row.subject ?? '').trim())
    if (missingSubject) {
      toast.add({
        severity: 'warn',
        summary: t.wrongbook.modeFile,
        detail: t.wrongbook.importNeedSubject,
        life: 3200
      })
      return
    }
  }
  importing.value = true
  try {
    const format = sniffWrongImportFormat(importFileName.value) ?? undefined
    const parsed = await wrongApi.importParse({
      fileName: importFileName.value || 'import.json',
      format,
      raw: importRaw.value || undefined,
      base64: importBase64.value || undefined
    })
    gateQueue.value = await buildGateDrafts(parsed)
    gateIndex.value = 0
    gateStats.value = { inserted: 0, linked: 0 }
    if (gateQueue.value.length === 0) {
      throw new Error('没有可入库的题目')
    }
    toast.add({
      severity: 'info',
      summary: t.wrongbook.modeFile,
      detail: t.wrongbook.importGateHint,
      life: 3200
    })
    draft.value = gateQueue.value[0] ?? null
    subjectId.value = importSubjectId.value || subjectId.value
    reviewVisible.value = true
  } catch (error) {
    toast.add({ severity: 'error', summary: t.common.status.error, detail: messageOf(error), life: 3500 })
  } finally {
    importing.value = false
  }
}

onBeforeUnmount(() => {
  stopPoll()
  removePasteListener()
})
</script>

<style scoped>
.shell-hint {
  margin: 0 0 12px;
  font-size: 12.5px;
  line-height: 1.6;
  color: var(--ink-faint);
}

.mode-tabs {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
  margin-bottom: 14px;
}

.mode-tab {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 10px 8px;
  border: 1px solid color-mix(in srgb, var(--ink-faint) 35%, transparent);
  border-radius: 10px;
  background: var(--bg-sunken);
  color: var(--ink-soft);
  cursor: pointer;
  font-size: 12px;
  line-height: 1.3;
}

.mode-tab i { font-size: 16px; }

.mode-tab.active {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 12%, var(--bg-sunken));
  color: var(--accent);
  font-weight: 600;
}

.source-field { margin-bottom: 12px; }

.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 10px;
  font-size: 13px;
  color: var(--ink-soft);
}

.field :deep(input),
.field :deep(textarea),
.field :deep(.p-select) {
  width: 100%;
}

.pane {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-height: 200px;
}

.pane :deep(textarea) { width: 100%; }

.drop {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 200px;
  padding: 16px;
  border: 1px dashed color-mix(in srgb, var(--ink-faint) 55%, transparent);
  border-radius: 12px;
  background: var(--bg-sunken);
  cursor: pointer;
  color: var(--ink-faint);
  text-align: center;
  overflow: hidden;
}

.drop.dragging,
.drop-zone.dragging {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 8%, var(--bg-sunken));
}

.drop-icon { font-size: 28px; color: var(--accent); }

.image-preview {
  max-width: 100%;
  max-height: 260px;
  object-fit: contain;
}

.paste-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.file-input { display: none; }

.defaults {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.drop-zone {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 28px 16px;
  border: 1px dashed color-mix(in srgb, var(--ink-faint) 55%, transparent);
  border-radius: 12px;
  background: var(--bg-sunken);
  cursor: pointer;
  text-align: center;
}

.drop-zone i { font-size: 22px; color: var(--accent); }

.loading { display: flex; align-items: center; gap: 8px; }

.preview-head {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 8px;
}

.preview-scroll {
  overflow: auto;
  max-height: 220px;
  border: 1px solid color-mix(in srgb, var(--ink-faint) 30%, transparent);
  border-radius: 8px;
}

table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
}

th,
td {
  padding: 6px 8px;
  border-bottom: 1px solid color-mix(in srgb, var(--ink-faint) 22%, transparent);
  text-align: left;
  white-space: nowrap;
  max-width: 160px;
  overflow: hidden;
  text-overflow: ellipsis;
}

th {
  color: var(--ink-faint);
  font-weight: 600;
  background: var(--bg-sunken);
}

.result-stats {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.tile {
  display: flex;
  justify-content: space-between;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--bg-sunken);
}

.warn-list,
.error-list {
  margin: 8px 0 0;
  padding-left: 18px;
  font-size: 12px;
  color: var(--ink-soft);
}

.ok { margin: 6px 0 0; color: var(--accent); font-size: 13px; }

.muted { color: var(--ink-faint); }
.small { font-size: 12px; }

@media (max-width: 640px) {
  .mode-tabs { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .defaults { grid-template-columns: 1fr; }
}
</style>
