<template>
  <Dialog
    v-model:visible="visible"
    modal
    :header="t.wrongbook.aiTitle"
    :style="{ width: 'min(680px, 96vw)' }"
    :dismissable-mask="false"
    :draggable="false"
  >
    <p class="hint">{{ t.wrongbook.aiHint }}</p>

    <div class="status" :class="{ ok: status?.configured, bad: status && !status.configured }">
      <template v-if="statusLoading"><i class="pi pi-spin pi-spinner" /> {{ t.common.status.loading }}</template>
      <template v-else-if="status">
        <span>{{ status.provider }}{{ status.model ? ` · ${status.model}` : '' }}</span>
        <span v-if="!status.configured" class="msg">{{ status.hint || t.wrongbook.aiNotConfigured }}</span>
        <span v-else-if="status.checkIn" class="msg muted">
          {{ status.checkIn.enabled ? t.wrongbook.aiCheckInOn : t.wrongbook.aiCheckInOff }}
          <template v-if="status.checkIn.lastAt || status.checkIn.lastResult">
            · {{ status.checkIn.lastResult || '' }}
            <template v-if="status.checkIn.lastAt"> {{ formatCheckInAt(status.checkIn.lastAt) }}</template>
          </template>
        </span>
      </template>
    </div>

    <div class="tabs">
      <Button
        :label="t.wrongbook.aiTabText"
        size="small"
        :outlined="mode !== 'text'"
        @click="mode = 'text'"
      />
      <Button
        :label="t.wrongbook.aiTabImage"
        size="small"
        :outlined="mode !== 'image'"
        @click="mode = 'image'"
      />
    </div>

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

    <div v-if="mode === 'text'" class="pane">
      <Textarea v-model="questionText" rows="8" auto-resize :placeholder="t.wrongbook.aiTextPlaceholder" />
    </div>

    <div v-else class="pane">
      <p class="muted small">{{ t.wrongbook.aiImageHint }}</p>
      <div class="drop" @click="pickImage">
        <img v-if="imagePreview" :src="imagePreview" alt="" class="preview" />
        <template v-else>
          <i class="pi pi-image" />
          <span>{{ t.wrongbook.aiPickImage }}</span>
        </template>
      </div>
      <input
        ref="fileInput"
        type="file"
        accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
        class="file-input"
        @change="onFile"
      />
    </div>

    <template #footer>
      <Button :label="t.common.actions.cancel" text @click="visible = false" />
      <Button
        :label="analyzing ? t.wrongbook.aiAnalyzing : t.wrongbook.aiAnalyze"
        size="small"
        :loading="analyzing"
        :disabled="!canAnalyze"
        @click="runAnalyze"
      />
    </template>
  </Dialog>

  <WrongBookAddDialog
    v-model:visible="reviewVisible"
    :subjects="subjects"
    :user-id="userId"
    :default-subject-id="subjectId || defaultSubjectId || null"
    :default-grade="defaultGrade ?? null"
    :draft="draft"
    @saved="onSaved"
  />
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import Button from 'primevue/button'
import Dialog from 'primevue/dialog'
import Select from 'primevue/select'
import Textarea from 'primevue/textarea'
import { useToast } from 'primevue/usetoast'
import { wrongApi, type WrongBookAiAnalyzeDraft, type WrongBookAiStatusPayload } from '@/api'
import { t } from '@/i18n'
import type { Subject, WrongBookAiDraft } from '@shared/types'
import WrongBookAddDialog from '@/components/wrongbook/WrongBookAddDialog.vue'

const props = defineProps<{
  subjects: Subject[]
  userId: number
  defaultSubjectId?: number | null
  defaultGrade?: number | null
}>()

const visible = defineModel<boolean>('visible', { required: true })
const emit = defineEmits<{
  saved: []
}>()

const toast = useToast()
const mode = ref<'text' | 'image'>('text')
const questionText = ref('')
const imageBase64 = ref('')
const imageMimeType = ref('image/jpeg')
const imagePreview = ref('')
const fileInput = ref<HTMLInputElement | null>(null)
const analyzing = ref(false)
const statusLoading = ref(false)
const status = ref<WrongBookAiStatusPayload | null>(null)
const subjectId = ref(0)
const reviewVisible = ref(false)
const draft = ref<WrongBookAiDraft | null>(null)

const subjectOptions = computed(() => [
  { label: t.wrongbook.allSubjects, value: 0 },
  ...props.subjects.map((subject) => ({ label: subject.name, value: subject.id }))
])

const canAnalyze = computed(() => {
  // Status is advisory; allow attempt so stub channels can be exercised once IPC lands.
  if (mode.value === 'text') return questionText.value.trim().length > 0
  return imageBase64.value.length > 0
})

watch(visible, (open) => {
  if (!open) return
  questionText.value = ''
  imageBase64.value = ''
  imageMimeType.value = 'image/jpeg'
  imagePreview.value = ''
  draft.value = null
  subjectId.value = props.defaultSubjectId || props.subjects[0]?.id || 0
  void loadStatus()
})

async function loadStatus(): Promise<void> {
  statusLoading.value = true
  try {
    status.value = await wrongApi.aiStatus()
  } catch (error) {
    status.value = {
      configured: false,
      provider: '?',
      hint: error instanceof Error ? error.message : t.wrongbook.aiNotConfigured
    }
  } finally {
    statusLoading.value = false
  }
}

function pickImage(): void {
  fileInput.value?.click()
}

function mimeFromFile(file: File): string {
  if (file.type && /^image\/(jpeg|png|webp)$/i.test(file.type)) return file.type
  const name = file.name.toLowerCase()
  if (name.endsWith('.png')) return 'image/png'
  if (name.endsWith('.webp')) return 'image/webp'
  return 'image/jpeg'
}

function onFile(event: Event): void {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  if (!/^image\/(jpeg|png|webp)$/i.test(file.type) && !/\.(jpe?g|png|webp)$/i.test(file.name)) {
    toast.add({ severity: 'warn', summary: t.wrongbook.aiEntry, detail: t.wrongbook.aiImageHint, life: 3000 })
    return
  }
  imageMimeType.value = mimeFromFile(file)
  const reader = new FileReader()
  reader.onload = () => {
    const result = String(reader.result || '')
    imageBase64.value = result
    imagePreview.value = result
  }
  reader.readAsDataURL(file)
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : t.common.status.error
}

function formatCheckInAt(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleString('zh-CN', { hour12: false })
}

/** Map agreed IPC draft (+ legacy aliases) into AddDialog's WrongBookAiDraft. */
function toReviewDraft(raw: WrongBookAiAnalyzeDraft): WrongBookAiDraft {
  const answer =
    raw.answer != null && String(raw.answer).trim()
      ? String(raw.answer).trim()
      : (raw.answerText ?? '').trim()
  return {
    stem: raw.stem,
    answerText: answer || undefined,
    solution: raw.solution,
    subjectName: raw.subjectHint || raw.subjectName,
    grade: raw.grade,
    type: raw.type,
    difficulty: raw.difficulty,
    knowledgePoints: raw.knowledgePoints,
    source: raw.source
  }
}

async function runAnalyze(): Promise<void> {
  if (!canAnalyze.value) return
  analyzing.value = true
  try {
    const common = {
      userId: props.userId || undefined,
      language: 'zh',
      subjectId: subjectId.value || undefined
    }
    const raw =
      mode.value === 'text'
        ? await wrongApi.analyzeText({ questionText: questionText.value.trim(), ...common })
        : await wrongApi.analyzeImage({
            imageBase64: imageBase64.value,
            mimeType: imageMimeType.value,
            ...common
          })
    draft.value = toReviewDraft(raw)
    visible.value = false
    reviewVisible.value = true
  } catch (error) {
    toast.add({ severity: 'error', summary: t.common.status.error, detail: messageOf(error), life: 4000 })
  } finally {
    analyzing.value = false
  }
}

function onSaved(): void {
  emit('saved')
}
</script>

<style scoped>
.hint {
  margin: 0 0 10px;
  font-size: 12.5px;
  line-height: 1.65;
  color: var(--ink-faint);
}

.status {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: 12px;
  padding: 8px 10px;
  border-radius: 8px;
  font-size: 12px;
  background: var(--bg-sunken);
}

.status.ok { color: var(--ink-soft); }
.status.bad { color: #a14a3a; }
.status .msg { line-height: 1.5; }

.tabs { display: flex; gap: 8px; margin-bottom: 12px; }

.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 12px;
  font-size: 13px;
  color: var(--ink-soft);
}

.field :deep(.p-select) { width: 100%; }

.pane { display: flex; flex-direction: column; gap: 8px; }
.pane :deep(textarea) { width: 100%; }

.drop {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 180px;
  border: 1px dashed color-mix(in srgb, var(--ink-faint) 55%, transparent);
  border-radius: 12px;
  background: var(--bg-sunken);
  cursor: pointer;
  color: var(--ink-faint);
  overflow: hidden;
}

.preview {
  max-width: 100%;
  max-height: 260px;
  object-fit: contain;
}

.file-input { display: none; }
.muted { color: var(--ink-faint); }
.small { font-size: 12px; }
</style>
