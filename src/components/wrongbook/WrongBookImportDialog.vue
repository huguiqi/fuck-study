<template>
  <Dialog
    v-model:visible="visible"
    modal
    :header="t.wrongbook.importTitle"
    :style="{ width: 'min(720px, 96vw)' }"
    :dismissable-mask="false"
    :draggable="false"
  >
    <p class="hint">{{ t.wrongbook.importHint }}</p>

    <div class="defaults">
      <label class="field">
        <span>{{ t.wrongbook.importDefaultSubject }}</span>
        <Select
          v-model="selectedSubjectId"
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
          v-model="selectedGrade"
          :options="gradeOptions"
          option-label="label"
          option-value="value"
          size="small"
        />
      </label>
    </div>

    <template v-if="result">
      <div class="result-stats">
        <div class="tile">
          <span>{{ t.wrongbook.importInserted }}</span>
          <strong>{{ result.inserted }}</strong>
        </div>
        <div class="tile">
          <span>{{ t.wrongbook.importLinked }}</span>
          <strong>{{ result.linked }}</strong>
        </div>
      </div>
      <div class="block">
        <div class="muted small">{{ t.wrongbook.importErrors }}</div>
        <p v-if="result.errors.length === 0" class="ok"><i class="pi pi-check-circle" /> {{ t.wrongbook.importNoErrors }}</p>
        <ul v-else class="error-list">
          <li v-for="(item, index) in result.errors" :key="index">{{ item }}</li>
        </ul>
      </div>
      <ul v-if="result.warnings.length" class="warn-list">
        <li v-for="(item, index) in result.warnings" :key="index">{{ item }}</li>
      </ul>
    </template>

    <template v-else>
      <div
        class="drop-zone"
        :class="{ dragging }"
        @click="openPicker"
        @dragover.prevent="dragging = true"
        @dragleave.prevent="dragging = false"
        @drop.prevent="onDrop"
      >
        <i class="pi pi-cloud-upload" />
        <p>{{ t.wrongbook.importChoose }}</p>
        <p class="muted small">{{ t.wrongbook.importDropHint }}</p>
      </div>
      <input
        ref="fileInput"
        type="file"
        accept=".json,.xlsx,.docx,application/json,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        class="file-input"
        @change="onFileChange"
      />

      <div v-if="previewing" class="loading muted">
        <i class="pi pi-spin pi-spinner" /> {{ t.common.status.loading }}
      </div>

      <div v-else-if="preview" class="preview">
        <div class="preview-head">
          <strong>{{ t.wrongbook.importPreview }}</strong>
          <span class="muted small">{{ t.wrongbook.importCount(preview.total) }} · {{ t.wrongbook.importFormat }}: {{ preview.format }}</span>
        </div>
        <ul v-if="preview.warnings.length" class="warn-list">
          <li v-for="(item, index) in preview.warnings" :key="index">{{ item }}</li>
        </ul>
        <div class="preview-scroll">
          <table>
            <thead>
              <tr>
                <th v-for="column in preview.columns" :key="column">{{ column }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(row, index) in preview.preview" :key="index">
                <td v-for="column in preview.columns" :key="column" :title="cell(row[column])">
                  {{ cell(row[column]) }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </template>

    <template #footer>
      <Button :label="t.common.actions.cancel" text @click="visible = false" />
      <Button v-if="result" :label="t.wrongbook.importReselect" outlined size="small" @click="reselect" />
      <Button
        v-else
        :label="t.wrongbook.importConfirm"
        size="small"
        :loading="importing"
        :disabled="!preview || !raw"
        @click="confirmImport"
      />
    </template>
  </Dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import Button from 'primevue/button'
import Dialog from 'primevue/dialog'
import Select from 'primevue/select'
import { useToast } from 'primevue/usetoast'
import { wrongApi } from '@/api'
import { t } from '@/i18n'
import { GRADE_LABEL } from '@shared/constants'
import { sniffWrongImportFormat } from '@shared/wrong-import-contract'
import type { Subject, WrongBookImportPreview, WrongBookImportResult } from '@shared/types'

const props = defineProps<{
  subjects: Subject[]
  userId: number
  defaultSubjectId?: number | null
  defaultGrade?: number | null
}>()

const visible = defineModel<boolean>('visible', { required: true })
const emit = defineEmits<{
  imported: []
}>()

const toast = useToast()
const fileInput = ref<HTMLInputElement | null>(null)
const dragging = ref(false)
const previewing = ref(false)
const importing = ref(false)
const fileName = ref('')
const raw = ref('')
const base64 = ref('')
const preview = ref<WrongBookImportPreview | null>(null)
const result = ref<WrongBookImportResult | null>(null)
const selectedSubjectId = ref(0)
const selectedGrade = ref(1)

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

const subjectOptions = computed(() => [
  { label: t.wrongbook.allSubjects, value: 0 },
  ...props.subjects.map((subject) => ({ label: subject.name, value: subject.id }))
])
const gradeOptions = [1, 2, 3, 4, 5, 6].map((value) => ({ label: GRADE_LABEL(value), value }))

watch(visible, (open) => {
  if (!open) return
  reselect()
  selectedSubjectId.value = props.defaultSubjectId || props.subjects[0]?.id || 0
  selectedGrade.value = props.defaultGrade ?? 1
})

function cell(value: unknown): string {
  if (value === undefined || value === null) return ''
  const text = String(value)
  return text.length > 48 ? `${text.slice(0, 48)}…` : text
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : t.common.status.error
}

function openPicker(): void {
  fileInput.value?.click()
}

function reselect(): void {
  raw.value = ''
  base64.value = ''
  fileName.value = ''
  preview.value = null
  result.value = null
  if (fileInput.value) fileInput.value.value = ''
}

async function loadFile(file: File): Promise<void> {
  const format = sniffWrongImportFormat(file.name)
  // U3: json/xlsx/docx. U2 owns csv/md — leave adapters until registered.
  if (!format || format === 'csv' || format === 'md') {
    toast.add({
      severity: 'warn',
      summary: t.wrongbook.importUnsupported,
      detail: t.wrongbook.importDropHint,
      life: 2800
    })
    return
  }
  previewing.value = true
  result.value = null
  try {
    fileName.value = file.name
    if (format === 'xlsx' || format === 'docx') {
      raw.value = ''
      base64.value = await fileToBase64(file)
      preview.value = await wrongApi.importPreview({
        fileName: file.name,
        format,
        base64: base64.value
      })
    } else {
      base64.value = ''
      raw.value = await file.text()
      preview.value = await wrongApi.importPreview({
        fileName: file.name,
        format,
        raw: raw.value
      })
    }
  } catch (error) {
    raw.value = ''
    base64.value = ''
    preview.value = null
    toast.add({ severity: 'error', summary: t.common.status.error, detail: messageOf(error), life: 3500 })
  } finally {
    previewing.value = false
  }
}

function onFileChange(event: Event): void {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (file) void loadFile(file)
}

function onDrop(event: DragEvent): void {
  dragging.value = false
  const file = event.dataTransfer?.files?.[0]
  if (file) void loadFile(file)
}

async function confirmImport(): Promise<void> {
  if ((!raw.value && !base64.value) || !props.userId) return
  if (!selectedSubjectId.value) {
    const missingSubject = preview.value?.preview.some((row) => !String(row.subject ?? '').trim())
    if (missingSubject) {
      toast.add({
        severity: 'warn',
        summary: t.wrongbook.importJson,
        detail: t.wrongbook.importNeedSubject,
        life: 3200
      })
      return
    }
  }

  importing.value = true
  try {
    const format = sniffWrongImportFormat(fileName.value) ?? undefined
    result.value = await wrongApi.importCommit({
      userId: props.userId,
      fileName: fileName.value || 'import.json',
      format,
      raw: raw.value || undefined,
      base64: base64.value || undefined,
      defaultSubjectId: selectedSubjectId.value || undefined,
      defaultGrade: selectedGrade.value
    })
    toast.add({
      severity: 'success',
      summary: t.wrongbook.importDone,
      detail: t.wrongbook.importSuccess(result.value.inserted, result.value.linked),
      life: 2800
    })
    emit('imported')
  } catch (error) {
    toast.add({ severity: 'error', summary: t.common.status.error, detail: messageOf(error), life: 3500 })
  } finally {
    importing.value = false
  }
}
</script>

<style scoped>
.hint {
  margin: 0 0 12px;
  font-size: 12.5px;
  line-height: 1.65;
  color: var(--ink-faint);
}

.defaults {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 14px;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 13px;
  color: var(--ink-soft);
}

.field :deep(.p-select) { width: 100%; }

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
}

.drop-zone.dragging {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 8%, var(--bg-sunken));
}

.drop-zone i { font-size: 22px; color: var(--accent); }

.file-input { display: none; }

.loading { display: flex; align-items: center; gap: 8px; margin-top: 12px; }

.preview { margin-top: 14px; }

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

th, td {
  padding: 6px 8px;
  border-bottom: 1px solid color-mix(in srgb, var(--ink-faint) 22%, transparent);
  text-align: left;
  white-space: nowrap;
  max-width: 160px;
  overflow: hidden;
  text-overflow: ellipsis;
}

th { color: var(--ink-faint); font-weight: 600; background: var(--bg-sunken); }

.result-stats {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  margin-bottom: 12px;
}

.tile {
  display: flex;
  justify-content: space-between;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--bg-sunken);
}

.warn-list, .error-list {
  margin: 8px 0 0;
  padding-left: 18px;
  font-size: 12px;
  color: var(--ink-soft);
}

.ok { margin: 6px 0 0; color: var(--accent); font-size: 13px; }

.muted { color: var(--ink-faint); }
.small { font-size: 12px; }
</style>
