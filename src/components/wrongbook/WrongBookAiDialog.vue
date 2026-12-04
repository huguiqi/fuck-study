<template>
  <Dialog
    v-model:visible="visible"
    modal
    :header="t.wrongbook.aiTitle"
    :style="{ width: 'min(680px, 96vw)' }"
    :dismissable-mask="false"
    :draggable="false"
  >
    <p class="hint">
      {{ t.wrongbook.aiHint }}
      <RouterLink class="settings-link" to="/settings">{{ t.wrongbook.aiOpenSettings }}</RouterLink>
    </p>

    <div class="status" :class="{ ok: status?.configured, bad: status && !status.configured }">
      <template v-if="statusLoading"><i class="pi pi-spin pi-spinner" /> {{ t.common.status.loading }}</template>
      <template v-else-if="status">
        <span>{{ status.provider }}{{ status.model ? ` · ${status.model}` : '' }}</span>
        <span v-if="!status.configured" class="msg">{{ status.hint || t.wrongbook.aiNotConfigured }}</span>
      </template>
    </div>

    <div v-if="isMiniMaxCodeProvider" class="minimax-box">
      <div class="minimax-head">
        <strong>{{ t.wrongbook.minimaxCode }}</strong>
        <span class="muted small">
          {{ mmStatus?.autoCheckin ? t.wrongbook.minimaxAutoCheckinOn : t.wrongbook.minimaxAutoCheckinOff }}
        </span>
      </div>
      <p v-if="mmStatus?.loggedIn" class="muted small">
        {{ t.wrongbook.minimaxLoggedIn }}
        <template v-if="mmStatus.name || mmStatus.email"> · {{ mmStatus.name || mmStatus.email }}</template>
        <template v-if="mmStatus.lastCheckin"> · {{ mmStatus.lastCheckin.date }} {{ mmStatus.lastCheckin.status }}</template>
      </p>
      <div class="minimax-actions">
        <Button
          v-if="!mmStatus?.loggedIn"
          :label="mmPolling ? t.wrongbook.minimaxPolling : t.wrongbook.minimaxLogin"
          size="small"
          outlined
          :loading="mmPolling"
          @click="startMiniMaxLogin"
        />
        <template v-else>
          <Button :label="t.wrongbook.minimaxCheckin" size="small" outlined :loading="mmChecking" @click="manualCheckin" />
          <Button :label="t.wrongbook.minimaxLogout" size="small" text @click="doLogout" />
        </template>
      </div>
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
import { RouterLink } from 'vue-router'
import Button from 'primevue/button'
import Dialog from 'primevue/dialog'
import Select from 'primevue/select'
import Textarea from 'primevue/textarea'
import { useToast } from 'primevue/usetoast'
import { wrongApi } from '@/api'
import { t } from '@/i18n'
import type { Subject, WrongBookAiDraft, WrongBookAiStatus } from '@shared/types'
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
const imagePreview = ref('')
const fileInput = ref<HTMLInputElement | null>(null)
const analyzing = ref(false)
const statusLoading = ref(false)
const status = ref<WrongBookAiStatus | null>(null)
const subjectId = ref(0)
const reviewVisible = ref(false)
const draft = ref<WrongBookAiDraft | null>(null)
const mmStatus = ref<Awaited<ReturnType<typeof wrongApi.minimaxCodeStatus>> | null>(null)
const mmPolling = ref(false)
const mmChecking = ref(false)
let pollTimer: ReturnType<typeof setInterval> | null = null

const subjectOptions = computed(() => [
  { label: t.wrongbook.allSubjects, value: 0 },
  ...props.subjects.map((subject) => ({ label: subject.name, value: subject.id }))
])

const subjectHint = computed(() => {
  if (!subjectId.value) return null
  return props.subjects.find((subject) => subject.id === subjectId.value)?.name ?? null
})

const isMiniMaxCodeProvider = computed(() => {
  const provider = status.value?.provider
  return provider === 'minimax-code' || provider === 'minimax-code-global'
})

const canAnalyze = computed(() => {
  if (!status.value?.configured) return false
  if (mode.value === 'text') return questionText.value.trim().length > 0
  return imageBase64.value.length > 0
})

watch(visible, (open) => {
  if (!open) {
    stopPoll()
    return
  }
  questionText.value = ''
  imageBase64.value = ''
  imagePreview.value = ''
  draft.value = null
  subjectId.value = props.defaultSubjectId || props.subjects[0]?.id || 0
  void loadStatus()
})

async function loadStatus(): Promise<void> {
  statusLoading.value = true
  try {
    status.value = await wrongApi.aiStatus(props.userId)
    const site = status.value.provider === 'minimax-code-global' ? 'global' : 'cn'
    mmStatus.value = await wrongApi.minimaxCodeStatus(site)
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

function minimaxSite(): 'cn' | 'global' {
  return status.value?.provider === 'minimax-code-global' ? 'global' : 'cn'
}

async function startMiniMaxLogin(): Promise<void> {
  stopPoll()
  const site = minimaxSite()
  try {
    const login = await wrongApi.minimaxCodeLoginStart(site)
    mmPolling.value = true
    pollTimer = setInterval(() => {
      void (async () => {
        try {
          const result = await wrongApi.minimaxCodeLoginPoll(site)
          if (result.status === 'ok') {
            stopPoll()
            await loadStatus()
            toast.add({ severity: 'success', summary: t.wrongbook.minimaxCode, detail: t.wrongbook.minimaxLoggedIn, life: 2200 })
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
    const record = await wrongApi.minimaxCodeCheckin(minimaxSite())
    await loadStatus()
    toast.add({
      severity: record.status === 'failed' ? 'error' : 'success',
      summary: t.wrongbook.minimaxCheckin,
      detail: record.status === 'failed' ? record.error || record.status : `${record.status}${record.points != null ? ` · ${record.points}` : ''}`,
      life: 2800
    })
  } catch (error) {
    toast.add({ severity: 'error', summary: t.common.status.error, detail: messageOf(error), life: 3500 })
  } finally {
    mmChecking.value = false
  }
}

async function doLogout(): Promise<void> {
  await wrongApi.minimaxCodeLogout(minimaxSite())
  await loadStatus()
}

function pickImage(): void {
  fileInput.value?.click()
}

function onFile(event: Event): void {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  if (!/^image\/(jpeg|png|webp)$/i.test(file.type) && !/\.(jpe?g|png|webp)$/i.test(file.name)) {
    toast.add({ severity: 'warn', summary: t.wrongbook.aiEntry, detail: t.wrongbook.aiImageHint, life: 3000 })
    return
  }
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

async function runAnalyze(): Promise<void> {
  if (!canAnalyze.value) return
  analyzing.value = true
  try {
    const common = {
      subjectHint: subjectHint.value,
      defaultGrade: props.defaultGrade ?? 1,
      userId: props.userId
    }
    draft.value =
      mode.value === 'text'
        ? await wrongApi.analyzeText({ questionText: questionText.value.trim(), ...common })
        : await wrongApi.analyzeImage({ imageBase64: imageBase64.value, ...common })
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

.settings-link {
  margin-left: 6px;
  color: var(--accent);
  text-decoration: none;
}

.settings-link:hover {
  text-decoration: underline;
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

.minimax-box {
  margin-bottom: 12px;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--bg-sunken);
}

.minimax-head {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 6px;
  font-size: 13px;
}

.minimax-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }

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
