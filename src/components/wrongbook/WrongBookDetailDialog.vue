<template>
  <Dialog
    :visible="visible"
    modal
    :header="t.wrongbook.detailTitle"
    :style="{ width: 'min(960px, 94vw)' }"
    :dismissable-mask="false"
    :draggable="false"
    @update:visible="onVisibleChange"
  >
    <div v-if="localItem" class="detail">
      <div class="row detail-tags">
        <Tag :value="t.common.questionTypes[localItem.question.type]" severity="secondary" />
        <Tag
          :value="t.common.difficulty[localItem.question.difficulty]"
          :severity="difficultySeverity(localItem.question.difficulty)"
        />
        <Tag v-if="isCustomQuestionId(localItem.question.id)" :value="t.common.generated" severity="info" />
        <Tag
          v-if="statusLabel"
          :value="statusLabel"
          :severity="localItem.mistakeStatus === 'wrong_attempt' ? 'warn' : 'secondary'"
        />
        <span class="subject-name">{{ subjectName }}</span>
      </div>

      <QuestionRenderer
        :question="localItem.question"
        :model-value="null"
        readonly
        :show-correct="false"
      />

      <div class="grid-2x2">
        <section class="field-card">
          <header class="field-head">
            <strong class="field-title answer">{{ t.wrongbook.formAnswer }}</strong>
            <div class="field-actions">
              <Button
                :label="regenerating ? t.wrongbook.regeneratingAnswer : t.wrongbook.regenerateAnswer"
                icon="pi pi-sparkles"
                size="small"
                text
                :loading="regenerating"
                :disabled="editingKey !== null || regenerating"
                @click="regenerateAnswer"
              />
              <Button
                v-if="editingKey !== 'answer'"
                :label="t.wrongbook.editField"
                icon="pi pi-pencil"
                size="small"
                text
                :disabled="editingKey !== null || regenerating"
                @click="startEdit('answer')"
              />
            </div>
          </header>
          <p class="regen-hint">{{ t.wrongbook.regenerateAnswerHint }}</p>
          <Textarea
            v-if="editingKey === 'answer'"
            v-model="editBuffer"
            rows="5"
            auto-resize
            class="field-editor"
          />
          <div v-else class="field-body">
            <LatexText v-if="answerTextDisplay" :text="answerTextDisplay" />
            <span v-else class="empty">{{ t.wrongbook.fieldEmpty }}</span>
          </div>
          <div v-if="editingKey === 'answer'" class="edit-bar">
            <Button :label="t.wrongbook.cancelEdit" text size="small" @click="cancelEdit" />
            <Button
              :label="t.wrongbook.saveField"
              size="small"
              :loading="saving"
              @click="saveEdit('answer')"
            />
          </div>
        </section>

        <section class="field-card">
          <header class="field-head">
            <strong class="field-title">{{ t.wrongbook.formWrongAnswer }}</strong>
            <div class="field-actions">
              <Tag
                v-if="statusLabel"
                :value="statusLabel"
                severity="secondary"
                class="inline-status"
              />
              <Button
                v-if="editingKey !== 'wrong'"
                :label="t.wrongbook.editField"
                icon="pi pi-pencil"
                size="small"
                text
                :disabled="editingKey !== null || regenerating"
                @click="startEdit('wrong')"
              />
            </div>
          </header>
          <Textarea
            v-if="editingKey === 'wrong'"
            v-model="editBuffer"
            rows="5"
            auto-resize
            class="field-editor"
          />
          <div v-else class="field-body">
            <LatexText v-if="localItem.wrongAnswerText" :text="localItem.wrongAnswerText" />
            <span v-else class="empty">{{ t.wrongbook.fieldEmpty }}</span>
          </div>
          <div v-if="editingKey === 'wrong'" class="edit-bar">
            <Button :label="t.wrongbook.cancelEdit" text size="small" @click="cancelEdit" />
            <Button
              :label="t.wrongbook.saveField"
              size="small"
              :loading="saving"
              @click="saveEdit('wrong')"
            />
          </div>
        </section>

        <section class="field-card">
          <header class="field-head">
            <strong class="field-title">{{ t.wrongbook.formSolution }}</strong>
            <Button
              v-if="editingKey !== 'solution'"
              :label="t.wrongbook.editField"
              icon="pi pi-pencil"
              size="small"
              text
              :disabled="editingKey !== null || regenerating"
              @click="startEdit('solution')"
            />
          </header>
          <Textarea
            v-if="editingKey === 'solution'"
            v-model="editBuffer"
            rows="6"
            auto-resize
            class="field-editor"
          />
          <div v-else class="field-body">
            <LatexText v-if="localItem.question.solution" :text="localItem.question.solution" />
            <span v-else class="empty">{{ t.wrongbook.fieldEmpty }}</span>
          </div>
          <div v-if="editingKey === 'solution'" class="edit-bar">
            <Button :label="t.wrongbook.cancelEdit" text size="small" @click="cancelEdit" />
            <Button
              :label="t.wrongbook.saveField"
              size="small"
              :loading="saving"
              @click="saveEdit('solution')"
            />
          </div>
        </section>

        <section class="field-card">
          <header class="field-head">
            <strong class="field-title">{{ t.wrongbook.formMistakeAnalysis }}</strong>
            <Button
              v-if="editingKey !== 'mistake'"
              :label="t.wrongbook.editField"
              icon="pi pi-pencil"
              size="small"
              text
              :disabled="editingKey !== null || regenerating"
              @click="startEdit('mistake')"
            />
          </header>
          <Textarea
            v-if="editingKey === 'mistake'"
            v-model="editBuffer"
            rows="6"
            auto-resize
            class="field-editor"
          />
          <div v-else class="field-body">
            <LatexText v-if="localItem.mistakeAnalysis" :text="localItem.mistakeAnalysis" />
            <span v-else class="empty">{{ t.wrongbook.fieldEmpty }}</span>
          </div>
          <div v-if="editingKey === 'mistake'" class="edit-bar">
            <Button :label="t.wrongbook.cancelEdit" text size="small" @click="cancelEdit" />
            <Button
              :label="t.wrongbook.saveField"
              size="small"
              :loading="saving"
              @click="saveEdit('mistake')"
            />
          </div>
        </section>
      </div>
    </div>

    <template #footer>
      <Button :label="t.common.actions.close" text @click="onVisibleChange(false)" />
      <Button
        v-if="localItem"
        :label="localItem.mastered ? t.wrongbook.unmarkMastered : t.wrongbook.markMastered"
        size="small"
        @click="emit('master', localItem)"
      />
    </template>
  </Dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import Button from 'primevue/button'
import Dialog from 'primevue/dialog'
import Tag from 'primevue/tag'
import Textarea from 'primevue/textarea'
import { useToast } from 'primevue/usetoast'
import { wrongApi } from '@/api'
import { t } from '@/i18n'
import { isCustomQuestionId } from '@shared/constants'
import { getMistakeStatusLabel } from '@shared/mistake-status'
import type { Question, WrongBookItem } from '@shared/types'
import QuestionRenderer from '@/components/question/QuestionRenderer.vue'
import LatexText from '@/components/text/LatexText.vue'

type EditKey = 'answer' | 'wrong' | 'solution' | 'mistake'

const props = defineProps<{
  visible: boolean
  item: WrongBookItem | null
  subjectName: string
  userId: number
}>()

const emit = defineEmits<{
  'update:visible': [value: boolean]
  master: [item: WrongBookItem]
  updated: [item: WrongBookItem]
}>()

const toast = useToast()
const localItem = ref<WrongBookItem | null>(null)
const editingKey = ref<EditKey | null>(null)
const editBuffer = ref('')
const saving = ref(false)
const regenerating = ref(false)

const statusLabel = computed(() =>
  localItem.value ? getMistakeStatusLabel(localItem.value.mistakeStatus) : ''
)

const answerTextDisplay = computed(() =>
  localItem.value ? answerToText(localItem.value.question) : ''
)

watch(
  () => [props.visible, props.item] as const,
  ([visible, item]) => {
    if (!visible) {
      cancelEdit()
      return
    }
    localItem.value = item ? { ...item, question: { ...item.question } } : null
    cancelEdit()
  },
  { immediate: true }
)

function onVisibleChange(value: boolean): void {
  emit('update:visible', value)
}

function difficultySeverity(value: number): 'success' | 'warn' | 'danger' {
  if (value >= 3) return 'danger'
  if (value === 2) return 'warn'
  return 'success'
}

function answerToText(question: Question): string {
  const answer = question.answer
  if (question.type === 'single' || question.type === 'judge' || question.type === 'calculation') {
    return String(answer ?? '')
  }
  if (question.type === 'multiple') {
    return Array.isArray(answer) ? answer.map((item) => String(item)).join(',') : String(answer ?? '')
  }
  if (question.type === 'fill' || question.type === 'cloze' || question.type === 'sorting') {
    return Array.isArray(answer) ? answer.map((item) => String(item)).join('|') : String(answer ?? '')
  }
  if (question.type === 'matching') {
    if (answer && typeof answer === 'object' && !Array.isArray(answer)) {
      return Object.entries(answer)
        .map(([key, value]) => `${key}:${String(value)}`)
        .join(',')
    }
    return ''
  }
  if (answer && typeof answer === 'object' && !Array.isArray(answer)) {
    const reference = (answer as { reference?: unknown }).reference
    return reference === undefined || reference === null ? '' : String(reference)
  }
  return String(answer ?? '')
}

function startEdit(key: EditKey): void {
  if (!localItem.value) return
  editingKey.value = key
  if (key === 'answer') editBuffer.value = answerToText(localItem.value.question)
  else if (key === 'solution') editBuffer.value = localItem.value.question.solution ?? ''
  else if (key === 'wrong') editBuffer.value = localItem.value.wrongAnswerText ?? ''
  else editBuffer.value = localItem.value.mistakeAnalysis ?? ''
}

function cancelEdit(): void {
  editingKey.value = null
  editBuffer.value = ''
}

function fail(detail: string): void {
  toast.add({ severity: 'error', summary: t.common.status.error, detail, life: 3200 })
}

async function saveEdit(key: EditKey): Promise<void> {
  if (!localItem.value || !props.userId) return
  saving.value = true
  try {
    const payload =
      key === 'answer'
        ? { answerText: editBuffer.value }
        : key === 'solution'
          ? { solution: editBuffer.value }
          : key === 'wrong'
            ? { wrongAnswerText: editBuffer.value }
            : { mistakeAnalysis: editBuffer.value }
    const updated = await wrongApi.updateFields({
      userId: props.userId,
      id: localItem.value.id,
      ...payload
    })
    localItem.value = updated
    emit('updated', updated)
    cancelEdit()
    toast.add({
      severity: 'success',
      summary: t.common.status.success,
      detail: t.wrongbook.saveField,
      life: 1800
    })
  } catch (error) {
    fail(error instanceof Error ? error.message : t.common.status.error)
  } finally {
    saving.value = false
  }
}

async function regenerateAnswer(): Promise<void> {
  if (!localItem.value || !props.userId) return
  regenerating.value = true
  try {
    const draft = await wrongApi.reanswer({
      questionText: localItem.value.question.stem,
      subjectHint: props.subjectName !== '—' ? props.subjectName : null,
      defaultGrade: localItem.value.question.grade,
      userId: props.userId,
      originalImage: localItem.value.question.originalImage ?? null,
      hasFigure: localItem.value.question.hasFigure,
      figureSvg: localItem.value.question.figureSvg ?? null,
      figureImage: localItem.value.question.figureImage ?? null,
      figureUploadImage: localItem.value.question.figureUploadImage ?? null,
      figureSource: localItem.value.question.figureSource ?? undefined,
      figureScale: localItem.value.question.figureScale ?? undefined,
      figureAlign: localItem.value.question.figureAlign ?? undefined,
      analysisFigureSvg: localItem.value.question.analysisFigureSvg ?? null,
      knowledgePoints: localItem.value.question.knowledgeNames
    })
    // 只覆写答析；错答/错因/知识点保持不变
    const updated = await wrongApi.updateFields({
      userId: props.userId,
      id: localItem.value.id,
      answerText: draft.answerText ?? '',
      solution: draft.solution ?? ''
    })
    localItem.value = updated
    emit('updated', updated)
    toast.add({
      severity: 'success',
      summary: t.wrongbook.regenerateAnswer,
      detail: t.wrongbook.regenerateAnswerSuccess,
      life: 2200
    })
  } catch (error) {
    fail(error instanceof Error ? error.message : t.common.status.error)
  } finally {
    regenerating.value = false
  }
}
</script>

<style scoped>
.detail {
  display: flex;
  flex-direction: column;
  gap: 14px;
  font-size: 13.5px;
}

.detail-tags {
  flex-wrap: wrap;
}

.subject-name {
  font-size: 12.5px;
  color: var(--ink-soft);
  letter-spacing: 0.04em;
}

.grid-2x2 {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

@media (max-width: 720px) {
  .grid-2x2 {
    grid-template-columns: 1fr;
  }
}

.field-card {
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--bg-sunken);
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-height: 140px;
}

.field-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.field-title {
  font-size: 13px;
  color: var(--ink);
}

.field-title.answer {
  color: color-mix(in srgb, var(--accent, #4ea1ff) 85%, var(--ink));
}

.field-actions {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
  justify-content: flex-end;
}

.regen-hint {
  margin: 0;
  font-size: 11.5px;
  color: var(--ink-faint);
  line-height: 1.4;
}

.field-body {
  flex: 1;
  line-height: 1.7;
  color: var(--ink-soft);
  white-space: pre-wrap;
}

.field-editor {
  width: 100%;
}

.edit-bar {
  display: flex;
  justify-content: flex-end;
  gap: 6px;
}

.empty {
  color: var(--ink-faint);
}

.inline-status {
  margin-right: 2px;
}
</style>
