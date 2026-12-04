<template>
  <Dialog
    v-model:visible="visible"
    modal
    :header="dialogHeader"
    :style="{ width: 'min(640px, 94vw)' }"
    :dismissable-mask="false"
    :draggable="false"
  >
    <p class="add-hint">{{ dialogHint }}</p>
    <div class="form-grid">
      <label class="field">
        <span>{{ t.wrongbook.formSubject }} *</span>
        <Select
          v-model="form.subjectId"
          :options="subjects"
          option-label="name"
          option-value="id"
          :placeholder="t.wrongbook.formSubject"
          @change="onSubjectGradeChange"
        />
      </label>
      <label class="field">
        <span>{{ t.wrongbook.formGrade }}</span>
        <Select
          v-model="form.grade"
          :options="gradeOptions"
          option-label="label"
          option-value="value"
          @change="onSubjectGradeChange"
        />
      </label>
      <label class="field">
        <span>{{ t.wrongbook.formType }}</span>
        <Select
          v-model="form.type"
          :options="typeOptions"
          option-label="label"
          option-value="value"
        />
      </label>
      <label class="field">
        <span>{{ t.wrongbook.formDifficulty }}</span>
        <Select
          v-model="form.difficulty"
          :options="difficultyOptions"
          option-label="label"
          option-value="value"
        />
      </label>
      <label class="field field-full">
        <span>{{ t.wrongbook.formKnowledge }}</span>
        <Select
          v-model="form.knowledgeId"
          :options="knowledgeOptions"
          option-label="label"
          option-value="id"
          :placeholder="t.practice.choosePlaceholder"
          :disabled="!form.subjectId"
          show-clear
        />
      </label>
      <label class="field field-full">
        <span>{{ t.wrongbook.formStem }} *</span>
        <Textarea v-model="form.stem" rows="4" auto-resize />
      </label>
      <label v-if="showOptions" class="field field-full">
        <span>{{ t.wrongbook.formOptions }}</span>
        <Textarea v-model="form.optionsText" rows="3" :placeholder="t.wrongbook.formOptionsHint" />
      </label>
      <label class="field field-full">
        <span>{{ t.wrongbook.formAnswer }}</span>
        <InputText v-model="form.answerText" />
        <small class="hint">{{ t.wrongbook.formAnswerHint }}</small>
      </label>
      <label class="field field-full">
        <span>{{ t.wrongbook.formSolution }}</span>
        <Textarea v-model="form.solution" rows="3" auto-resize />
      </label>
      <label class="field field-full">
        <span>{{ t.wrongbook.formSource }}</span>
        <InputText v-model="form.source" :placeholder="t.wrongbook.formSourcePlaceholder" />
      </label>
    </div>
    <template #footer>
      <Button :label="t.common.actions.cancel" text @click="visible = false" />
      <Button :label="t.common.actions.save" :loading="saving" @click="save" />
    </template>
  </Dialog>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import Button from 'primevue/button'
import Dialog from 'primevue/dialog'
import InputText from 'primevue/inputtext'
import Select from 'primevue/select'
import Textarea from 'primevue/textarea'
import { useToast } from 'primevue/usetoast'
import { contentApi, wrongApi } from '@/api'
import { t } from '@/i18n'
import { ALL_TYPES, GRADE_LABEL } from '@shared/constants'
import type {
  KnowledgePoint,
  QuestionAnswer,
  QuestionType,
  Subject,
  WrongBookAddInput,
  WrongBookAiDraft
} from '@shared/types'

interface KnowledgeOption {
  id: number
  label: string
}

interface AddForm {
  subjectId: number | null
  grade: number
  type: QuestionType
  difficulty: number
  knowledgeId: number | null
  stem: string
  optionsText: string
  answerText: string
  solution: string
  source: string
}

const props = defineProps<{
  subjects: Subject[]
  userId: number
  defaultSubjectId?: number | null
  defaultGrade?: number | null
  /** AI 校对预填；有值时标题改用校对文案 */
  draft?: WrongBookAiDraft | null
}>()

const visible = defineModel<boolean>('visible', { required: true })
const emit = defineEmits<{
  saved: []
}>()

const toast = useToast()
const saving = ref(false)
const knowledgeTree = ref<KnowledgePoint[]>([])
const form = reactive<AddForm>(createEmptyForm())

const gradeOptions = [1, 2, 3, 4, 5, 6].map((value) => ({ label: GRADE_LABEL(value), value }))
const typeOptions = ALL_TYPES.filter((value) => value !== 'pinyin_word').map((value) => ({
  label: t.common.questionTypes[value],
  value
}))
const difficultyOptions = [1, 2, 3].map((value) => ({ label: t.common.difficulty[value], value }))

const showOptions = computed(
  () => form.type === 'single' || form.type === 'multiple' || form.type === 'judge' || form.type === 'sorting'
)
const knowledgeOptions = computed(() => flattenKnowledge(knowledgeTree.value))
const dialogHeader = computed(() => (props.draft ? t.wrongbook.aiReviewTitle : t.wrongbook.addTitle))
const dialogHint = computed(() => (props.draft ? t.wrongbook.aiReviewHint : t.wrongbook.addHint))

watch(visible, (open) => {
  if (!open) return
  Object.assign(form, props.draft ? formFromDraft(props.draft) : createEmptyForm())
  void loadKnowledge()
})

function flattenKnowledge(list: KnowledgePoint[], depth = 0): KnowledgeOption[] {
  return list.flatMap((item) => [
    { id: item.id, label: `${'  '.repeat(depth)}${item.name}` },
    ...(item.children ? flattenKnowledge(item.children, depth + 1) : [])
  ])
}

function createEmptyForm(): AddForm {
  return {
    subjectId: props.defaultSubjectId || props.subjects[0]?.id || null,
    grade: props.defaultGrade ?? 1,
    type: 'short_answer',
    difficulty: 2,
    knowledgeId: null,
    stem: '',
    optionsText: '',
    answerText: '',
    solution: '',
    source: ''
  }
}

function resolveSubjectId(name?: string): number | null {
  if (name) {
    const hit = props.subjects.find(
      (subject) => subject.name === name || subject.name === name.replace(/学科$/, '')
    )
    if (hit) return hit.id
  }
  return props.defaultSubjectId || props.subjects[0]?.id || null
}

function formFromDraft(draft: WrongBookAiDraft): AddForm {
  const subjectHint =
    draft.subjectName ||
    (draft as WrongBookAiDraft & { subjectHint?: string }).subjectHint
  const answerText =
    draft.answerText ??
    (typeof (draft as WrongBookAiDraft & { answer?: unknown }).answer === 'string'
      ? ((draft as WrongBookAiDraft & { answer?: string }).answer ?? '')
      : '')
  return {
    subjectId: resolveSubjectId(subjectHint),
    grade: draft.grade && draft.grade >= 1 && draft.grade <= 6 ? draft.grade : (props.defaultGrade ?? 1),
    type: draft.type ?? 'short_answer',
    difficulty: draft.difficulty ?? 2,
    knowledgeId: null,
    stem: draft.stem,
    optionsText: '',
    answerText,
    solution: draft.solution ?? '',
    source: draft.source ?? ''
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : t.common.status.error
}

function fail(detail: string): void {
  toast.add({ severity: 'error', summary: t.common.status.error, detail, life: 3200 })
}

async function loadKnowledge(): Promise<void> {
  if (!form.subjectId) {
    knowledgeTree.value = []
    return
  }
  try {
    knowledgeTree.value = await contentApi.knowledge(form.subjectId, form.grade)
  } catch {
    knowledgeTree.value = []
  }
}

function onSubjectGradeChange(): void {
  form.knowledgeId = null
  void loadKnowledge()
}

function textToOptions(): unknown {
  const lines = form.optionsText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  if (lines.length === 0) return null
  if (form.type === 'single' || form.type === 'multiple' || form.type === 'judge' || form.type === 'sorting') {
    return lines
  }
  return null
}

function textToAnswer(): QuestionAnswer | null | undefined {
  const text = form.answerText.trim()
  if (!text) return undefined

  if (form.type === 'single' || form.type === 'judge') {
    const value = Number(text)
    return Number.isInteger(value) && value >= 0 ? value : null
  }
  if (form.type === 'multiple') {
    const values = text
      .split(/[,|，]/)
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => Number(part))
    return values.length > 0 && values.every((value) => Number.isInteger(value) && value >= 0)
      ? values
      : null
  }
  if (form.type === 'fill' || form.type === 'cloze' || form.type === 'sorting') {
    const values = text
      .split('|')
      .map((part) => part.trim())
      .filter(Boolean)
    return values.length > 0 ? values : null
  }
  if (form.type === 'matching') {
    const pairs = text
      .split(/[,，]/)
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => part.split(/[:：]/))
    if (pairs.some((pair) => pair.length !== 2 || !pair[0].trim() || !pair[1].trim())) return null
    return Object.fromEntries(pairs.map(([key, value]) => [key.trim(), value.trim()]))
  }
  if (form.type === 'calculation') {
    const value = Number(text)
    return Number.isFinite(value) ? value : text
  }
  return { reference: text, keywords: [] }
}

async function save(): Promise<void> {
  const stem = form.stem.trim()
  if (!stem) {
    fail(t.wrongbook.formStemRequired)
    return
  }
  if (!form.subjectId) {
    fail(t.wrongbook.formSubjectRequired)
    return
  }
  if (!props.userId) {
    fail(t.common.status.error)
    return
  }

  const answer = textToAnswer()
  if (answer === null) {
    fail(t.wrongbook.formAnswer)
    return
  }

  const input: WrongBookAddInput = {
    userId: props.userId,
    subjectId: form.subjectId,
    grade: form.grade,
    knowledgeId: form.knowledgeId,
    type: form.type,
    difficulty: form.difficulty,
    stem,
    options: textToOptions(),
    answer,
    solution: form.solution.trim() || null,
    source: form.source.trim() || null
  }

  saving.value = true
  try {
    await wrongApi.add(input)
    visible.value = false
    toast.add({ severity: 'success', summary: t.common.status.success, detail: t.wrongbook.addSuccess, life: 2200 })
    emit('saved')
  } catch (error) {
    fail(messageOf(error))
  } finally {
    saving.value = false
  }
}
</script>

<style scoped>
.add-hint {
  margin: 0 0 14px;
  font-size: 12.5px;
  line-height: 1.6;
  color: var(--ink-faint);
}

.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px 16px;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 13px;
  color: var(--ink-soft);
}

.field :deep(input),
.field :deep(textarea),
.field :deep(.p-select) {
  width: 100%;
}

.field-full {
  grid-column: 1 / -1;
}

.hint {
  font-size: 11.5px;
  line-height: 1.6;
  color: var(--ink-faint);
}
</style>
