<template>
  <div class="page">
    <header class="page-head">
      <div>
        <p class="page-eyebrow">{{ t.nav.groupManage }}</p>
        <h1 class="page-title">{{ t.admin.importTitle }}</h1>
        <p class="page-desc">{{ t.admin.gateImportDesc }}</p>
      </div>
      <Button
        :label="t.common.actions.back"
        icon="pi pi-arrow-left"
        size="small"
        outlined
        @click="router.push('/admin/questions')"
      />
    </header>

    <div class="import-grid">
      <section class="paper-card panel">
        <h2 class="section-title">{{ t.admin.importFieldsTitle }}</h2>
        <ul class="field-list">
          <li v-for="field in t.admin.importFields" :key="field">{{ field }}</li>
          <li>knowledge / knowledgePoints / tags：知识点标签（可多个）</li>
          <li>JSON 可带 originalImage / figure* / analysisFigureSvg / images[]</li>
        </ul>
        <Button
          :label="t.admin.templateDownload"
          icon="pi pi-download"
          size="small"
          outlined
          class="full"
          @click="downloadTemplate"
        />
      </section>

      <section class="paper-card panel">
        <template v-if="result">
          <h2 class="section-title">{{ t.admin.importDone }}</h2>

          <div class="result-stats">
            <div class="result-tile">
              <span>{{ t.admin.importInserted }}</span>
              <strong class="num">{{ result.inserted }}</strong>
            </div>
            <div class="result-tile">
              <span>{{ t.admin.importSkipped }}</span>
              <strong class="num">{{ result.skipped }}</strong>
            </div>
          </div>

          <div class="result-errors">
            <div class="muted small">{{ t.admin.importErrors }}</div>
            <p v-if="result.errors.length === 0" class="all-clear">
              <i class="pi pi-check-circle" /> {{ t.admin.noErrors }}
            </p>
            <ul v-else class="error-list">
              <li v-for="(item, index) in result.errors" :key="index">{{ item }}</li>
            </ul>
          </div>

          <div class="row actions">
            <Button :label="t.admin.reselect" icon="pi pi-refresh" size="small" outlined @click="reselect" />
            <Button
              :label="t.admin.tabQuestions"
              icon="pi pi-list"
              size="small"
              @click="router.push('/admin/questions')"
            />
          </div>
        </template>

        <template v-else>
          <div class="spread">
            <h2 class="section-title">{{ t.admin.chooseFile }}</h2>
            <span v-if="fileName" class="muted small file-name">{{ fileName }}</span>
          </div>

          <div
            class="drop-zone"
            :class="{ dragging }"
            @click="openPicker"
            @dragover.prevent="onDragOver"
            @dragleave.prevent="onDragLeave"
            @drop.prevent="onDrop"
          >
            <i class="pi pi-cloud-upload" />
            <p class="drop-title">{{ t.admin.chooseFile }}</p>
            <p class="muted small">{{ t.admin.dropHint }}</p>
            <Button
              :label="t.admin.chooseFile"
              icon="pi pi-folder-open"
              size="small"
              outlined
              @click.stop="openPicker"
            />
          </div>

          <input
            ref="fileInput"
            type="file"
            accept=".csv,.json"
            class="file-input"
            @change="onFileChange"
          />

          <div v-if="previewing" class="loading muted">
            <i class="pi pi-spin pi-spinner" /> {{ t.common.status.loading }}
          </div>

          <div v-else-if="preview" class="preview">
            <div class="spread preview-head">
              <strong>{{ t.admin.previewTitle }}</strong>
              <span class="muted small">{{ t.admin.previewCount(preview.total) }}</span>
            </div>

            <div class="preview-section">
              <span class="muted small">{{ t.admin.previewColumns }}</span>
              <div class="tag-row">
                <Tag v-for="column in preview.columns" :key="column" :value="column" severity="secondary" />
              </div>
            </div>

            <div class="preview-scroll">
              <table class="preview-table">
                <thead>
                  <tr>
                    <th v-for="column in preview.columns" :key="column">{{ column }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="(item, index) in preview.preview" :key="index">
                    <td
                      v-for="column in preview.columns"
                      :key="column"
                      :title="formatCell(item[column])"
                    >
                      {{ formatCell(item[column]) }}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <Button
              class="full"
              icon="pi pi-sparkles"
              :label="importing ? t.admin.gateSolving : t.admin.gateStartReview"
              :loading="importing"
              @click="startGateImport"
            />
          </div>

          <div v-else-if="!previewing" class="preview-empty muted small">
            {{ t.admin.dropHint }}
          </div>
        </template>
      </section>
    </div>

    <Dialog
      v-model:visible="gateVisible"
      modal
      :header="gateHeader"
      :style="{ width: '960px', maxWidth: '96vw' }"
      :dismissable-mask="false"
      :draggable="false"
      @hide="onGateHide"
    >
      <div v-if="preparingCurrent" class="loading muted">
        <i class="pi pi-spin pi-spinner" /> {{ t.admin.gateSolving }}
      </div>
      <BankAiReviewPanel
        v-else-if="currentDraft"
        :draft="currentDraft"
        :confirming="savingCurrent"
        :reanswering="preparingCurrent"
        :confirm-label="
          gateIndex + 1 < gateQueue.length ? t.admin.gateConfirmNext : t.admin.gateConfirmSave
        "
        @confirm="onGateConfirm"
        @cancel="gateVisible = false"
        @reanswer="onGateReanswer"
      />
    </Dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import Button from 'primevue/button'
import Dialog from 'primevue/dialog'
import Tag from 'primevue/tag'
import { useToast } from 'primevue/usetoast'
import BankAiReviewPanel from '@/components/admin/BankAiReviewPanel.vue'
import {
  createFromGateDraft,
  prepareGateDraft
} from '@/composables/useBankGateCreate'
import { contentApi, importApi } from '@/api'
import { t } from '@/i18n'
import { useAuthStore } from '@/stores/auth.store'
import type { BankGateDraft } from '@shared/bank-ai-gate'
import type { ImportPreview, ImportResult, QuestionType, Subject } from '@shared/types'

const router = useRouter()
const toast = useToast()
const auth = useAuthStore()

const fileInput = ref<HTMLInputElement | null>(null)
const fileName = ref('')
const rawText = ref('')
const preview = ref<ImportPreview | null>(null)
const result = ref<ImportResult | null>(null)
const previewing = ref(false)
const importing = ref(false)
const dragging = ref(false)

const subjects = ref<Subject[]>([])
const gateVisible = ref(false)
const gateQueue = ref<BankGateDraft[]>([])
const gateIndex = ref(0)
const currentDraft = ref<BankGateDraft | null>(null)
const preparingCurrent = ref(false)
const savingCurrent = ref(false)
const inserted = ref(0)
const skipped = ref(0)
const errors = ref<string[]>([])

const gateHeader = computed(() =>
  t.admin.gateBatchProgress(Math.min(gateIndex.value + 1, gateQueue.value.length || 1), gateQueue.value.length || 1)
)

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : t.common.status.error
}

function fail(detail: string): void {
  toast.add({ severity: 'error', summary: t.common.status.error, detail, life: 3200 })
}

function openPicker(): void {
  fileInput.value?.click()
}

function onDragOver(): void {
  dragging.value = true
}

function onDragLeave(): void {
  dragging.value = false
}

function onDrop(event: DragEvent): void {
  dragging.value = false
  const file = event.dataTransfer?.files?.[0]
  if (file) void handleFile(file)
}

async function onFileChange(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (file) await handleFile(file)
}

async function handleFile(file: File): Promise<void> {
  const name = file.name.toLowerCase()
  if (!name.endsWith('.csv') && !name.endsWith('.json')) {
    fail(t.admin.dropHint)
    return
  }

  previewing.value = true
  preview.value = null
  result.value = null
  try {
    const raw = await file.text()
    const parsed = await importApi.preview(raw, file.name)
    rawText.value = raw
    fileName.value = file.name
    preview.value = parsed
  } catch (error) {
    rawText.value = ''
    fileName.value = ''
    fail(messageOf(error))
  } finally {
    previewing.value = false
  }
}

async function ensureSubjects(): Promise<void> {
  if (subjects.value.length > 0) return
  subjects.value = await contentApi.subjects()
}

async function startGateImport(): Promise<void> {
  if (!rawText.value || !fileName.value) return
  importing.value = true
  try {
    await ensureSubjects()
    const drafts = await importApi.parseDrafts(rawText.value, fileName.value)
    if (!drafts.length) throw new Error('没有解析到有效题目')
    gateQueue.value = drafts
    gateIndex.value = 0
    inserted.value = 0
    skipped.value = 0
    errors.value = []
    gateVisible.value = true
    await loadCurrentDraft()
  } catch (error) {
    fail(messageOf(error))
  } finally {
    importing.value = false
  }
}

async function loadCurrentDraft(): Promise<void> {
  const seed = gateQueue.value[gateIndex.value]
  if (!seed) {
    finishGate()
    return
  }
  preparingCurrent.value = true
  currentDraft.value = null
  try {
    currentDraft.value = await prepareGateDraft({
      stem: seed.stem,
      answerText: seed.answerText,
      solution: seed.solution,
      subjectName: seed.subjectName,
      grade: seed.grade,
      type: seed.type as QuestionType,
      difficulty: seed.difficulty,
      options: seed.options,
      knowledgePoints: seed.knowledgePoints,
      source: seed.source ?? '批量导入',
      userId: auth.currentUser?.id,
      images: {
        originalImage: seed.originalImage,
        hasFigure: seed.hasFigure,
        figureSvg: seed.figureSvg,
        figureImage: seed.figureImage,
        figureUploadImage: seed.figureUploadImage,
        figureSource: seed.figureSource,
        figureScale: seed.figureScale,
        figureAlign: seed.figureAlign,
        analysisFigureSvg: seed.analysisFigureSvg
      }
    })
    currentDraft.value.subjectId = seed.subjectId
    currentDraft.value.score = seed.score
  } catch (error) {
    errors.value.push(`第 ${gateIndex.value + 1} 题：${messageOf(error)}`)
    gateIndex.value += 1
    await loadCurrentDraft()
  } finally {
    preparingCurrent.value = false
  }
}

async function onGateReanswer(draft: BankGateDraft): Promise<void> {
  preparingCurrent.value = true
  try {
    currentDraft.value = await prepareGateDraft({
      stem: draft.stem,
      answerText: '',
      solution: '',
      subjectName: draft.subjectName,
      grade: draft.grade,
      type: draft.type as QuestionType,
      difficulty: draft.difficulty,
      options: draft.options,
      knowledgePoints: draft.knowledgePoints,
      source: draft.source ?? '批量导入',
      userId: auth.currentUser?.id,
      images: {
        originalImage: draft.originalImage,
        hasFigure: draft.hasFigure,
        figureSvg: draft.figureSvg,
        figureImage: draft.figureImage,
        figureUploadImage: draft.figureUploadImage,
        figureSource: draft.figureSource,
        figureScale: draft.figureScale,
        figureAlign: draft.figureAlign,
        analysisFigureSvg: draft.analysisFigureSvg
      }
    })
  } catch (error) {
    fail(messageOf(error))
  } finally {
    preparingCurrent.value = false
  }
}

async function onGateConfirm(draft: BankGateDraft): Promise<void> {
  savingCurrent.value = true
  try {
    await createFromGateDraft(draft, subjects.value)
    inserted.value += 1
    gateIndex.value += 1
    if (gateIndex.value >= gateQueue.value.length) {
      finishGate()
      return
    }
    await loadCurrentDraft()
  } catch (error) {
    const message = messageOf(error)
    if (message.includes('UNIQUE') || message.includes('fingerprint') || message.includes('已存在')) {
      skipped.value += 1
      gateIndex.value += 1
      if (gateIndex.value >= gateQueue.value.length) {
        finishGate()
        return
      }
      await loadCurrentDraft()
    } else {
      fail(message)
    }
  } finally {
    savingCurrent.value = false
  }
}

function finishGate(): void {
  gateVisible.value = false
  currentDraft.value = null
  result.value = {
    inserted: inserted.value,
    skipped: skipped.value,
    errors: errors.value.slice(0, 20)
  }
  toast.add({ severity: 'success', summary: t.admin.importDone, life: 2600 })
}

function onGateHide(): void {
  if (result.value) return
  if (inserted.value > 0 || skipped.value > 0 || errors.value.length > 0) {
    result.value = {
      inserted: inserted.value,
      skipped: skipped.value,
      errors: errors.value.slice(0, 20)
    }
  }
}

function reselect(): void {
  result.value = null
  preview.value = null
  rawText.value = ''
  fileName.value = ''
  openPicker()
}

function formatCell(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—'
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

function downloadTemplate(): void {
  const blob = new Blob(['\ufeff' + t.admin.templateContent], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = t.admin.templateFileName
  link.click()
  URL.revokeObjectURL(url)
}
</script>

<style scoped>
.import-grid {
  display: grid;
  grid-template-columns: 300px minmax(0, 1fr);
  gap: 16px;
  align-items: start;
}

.panel {
  padding: 14px 20px;
}

.field-list {
  margin: 10px 0 12px;
  padding-left: 16px;
  font-size: 12.5px;
  line-height: 1.9;
  color: var(--ink-soft);
}

.field-list li {
  margin-bottom: 2px;
  word-break: break-word;
}

.full {
  width: 100%;
}

.small {
  font-size: 12px;
}

.file-name {
  max-width: 220px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.drop-zone {
  margin-top: 10px;
  padding: 20px 18px;
  border: 1px dashed var(--line-strong);
  border-radius: var(--radius);
  background: var(--bg-sunken);
  text-align: center;
  cursor: pointer;
  transition: border-color 0.1s ease, background 0.1s ease;
}

.drop-zone:hover,
.drop-zone.dragging {
  border-color: var(--accent);
  background: var(--accent-soft);
}

.drop-zone > i {
  font-size: 28px;
  color: var(--ink-faint);
}

.drop-title {
  margin: 8px 0 2px;
  font-family: var(--font-display);
  font-size: 15px;
  color: var(--ink);
}

.drop-zone p {
  margin: 4px 0 8px;
}

.file-input {
  display: none;
}

.loading {
  padding: 32px 12px;
  text-align: center;
  font-size: 13px;
}

.preview {
  margin-top: 16px;
}

.preview-head {
  padding-bottom: 10px;
  border-bottom: 1px solid var(--line);
}

.preview-section {
  margin-top: 12px;
}

.tag-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
}

.preview-scroll {
  margin-top: 12px;
  max-height: 260px;
  overflow: auto;
  border: 1px solid var(--line);
  border-radius: var(--radius-sm);
}

.preview-table {
  width: 100%;
  min-width: 560px;
  border-collapse: collapse;
  font-size: 12.5px;
}

.preview-table th {
  position: sticky;
  top: 0;
  z-index: 1;
  background: var(--bg-elevated);
  text-align: left;
  padding: 8px 10px;
  border-bottom: 1px solid var(--line);
  white-space: nowrap;
}

.preview-table td {
  padding: 8px 10px;
  border-bottom: 1px solid var(--line);
  max-width: 180px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.preview-empty {
  margin-top: 18px;
  text-align: center;
}

.result-stats {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
  margin: 12px 0;
}

.result-tile {
  padding: 12px;
  border-radius: var(--radius-sm);
  background: var(--bg-sunken);
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12.5px;
}

.result-tile .num {
  font-size: 22px;
  font-family: var(--font-display);
}

.result-errors {
  margin-top: 8px;
}

.all-clear {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--ok, #2e7d32);
  font-size: 13px;
}

.error-list {
  margin: 8px 0 0;
  padding-left: 18px;
  font-size: 12.5px;
  color: var(--ink-soft);
  max-height: 180px;
  overflow: auto;
}

.actions {
  margin-top: 14px;
  display: flex;
  gap: 8px;
}

@media (max-width: 860px) {
  .import-grid {
    grid-template-columns: 1fr;
  }
}
</style>
