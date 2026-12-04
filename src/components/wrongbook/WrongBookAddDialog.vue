<template>
  <Dialog
    v-if="!embedded"
    v-model:visible="visible"
    modal
    :header="dialogHeader"
    :style="{ width: 'min(640px, 94vw)' }"
    :dismissable-mask="false"
    :draggable="false"
  >
    <WrongBookAddFormFields
      :form="form"
      :subjects="subjects"
      :grade-options="gradeOptions"
      :type-options="typeOptions"
      :difficulty-options="difficultyOptions"
      :knowledge-options="knowledgeOptions"
      :show-options="showOptions"
      :hint="dialogHint"
      :duplicate="duplicate"
      @subject-grade-change="onSubjectGradeChange"
      @patch="onFormPatch"
      @add-chip="onAddChip"
      @remove-chip="onRemoveChip"
    />
    <template #footer>
      <Button :label="t.common.actions.cancel" text @click="visible = false" />
      <Button
        v-if="!requireReviewGate"
        :label="t.common.actions.save"
        :loading="saving"
        @click="save"
      />
    </template>
  </Dialog>

  <div v-else class="add-panel">
    <WrongBookAddFormFields
      :form="form"
      :subjects="subjects"
      :grade-options="gradeOptions"
      :type-options="typeOptions"
      :difficulty-options="difficultyOptions"
      :knowledge-options="knowledgeOptions"
      :show-options="showOptions"
      :hint="dialogHint"
      :duplicate="duplicate"
      @subject-grade-change="onSubjectGradeChange"
      @patch="onFormPatch"
      @add-chip="onAddChip"
      @remove-chip="onRemoveChip"
    />
    <div v-if="showFooter && !requireReviewGate" class="panel-footer">
      <Button :label="t.common.actions.save" :loading="saving" @click="save" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import Button from 'primevue/button'
import Dialog from 'primevue/dialog'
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
  WrongBookAiDraft,
  WrongBookDuplicateHit
} from '@shared/types'
import WrongBookAddFormFields from '@/components/wrongbook/WrongBookAddFormFields.vue'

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
  knowledgePoints: string[]
  existingQuestionId: number | null
  stem: string
  optionsText: string
  answerText: string
  solution: string
  source: string
}

const props = withDefaults(
  defineProps<{
    subjects: Subject[]
    userId: number
    defaultSubjectId?: number | null
    defaultGrade?: number | null
    draft?: WrongBookAiDraft | null
    embedded?: boolean
    showFooter?: boolean
    /** 为 true 时禁止 wrongApi.add 直存，须走 AI 校对闸门 */
    requireReviewGate?: boolean
    defaultSource?: string | null
  }>(),
  {
    embedded: false,
    showFooter: true,
    requireReviewGate: false,
    defaultSource: null
  }
)

/** 手动录入 → AI 闸门所需快照（不含直存） */
interface ManualGateInput {
  subjectId: number
  subjectName: string
  grade: number
  type: QuestionType
  difficulty: number
  knowledgeId: number | null
  knowledgePoints: string[]
  stem: string
  answerText: string
  solution: string
  source: string
}

const visible = defineModel<boolean>('visible', { default: false })
const emit = defineEmits<{
  saved: []
}>()

const toast = useToast()
const saving = ref(false)
const knowledgeTree = ref<KnowledgePoint[]>([])
const duplicate = ref<WrongBookDuplicateHit | null>(null)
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

watch(
  () => (props.embedded ? true : visible.value),
  (open) => {
    if (!open) return
    resetForm()
  },
  { immediate: props.embedded }
)

watch(
  () => props.draft,
  () => {
    if (props.embedded || visible.value) resetForm()
  }
)

watch(
  () => [form.subjectId, form.grade, form.type, form.stem] as const,
  () => {
    void refreshDuplicate()
  }
)

function resetForm(): void {
  Object.assign(form, props.draft ? formFromDraft(props.draft) : createEmptyForm())
  if (!props.draft && props.defaultSource?.trim()) {
    form.source = props.defaultSource.trim()
  }
  duplicate.value = null
  void loadKnowledge()
  void refreshDuplicate()
}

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
    knowledgePoints: [],
    existingQuestionId: null,
    stem: '',
    optionsText: '',
    answerText: '',
    solution: '',
    source: props.defaultSource?.trim() || ''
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
  return {
    subjectId: resolveSubjectId(draft.subjectName),
    grade: draft.grade && draft.grade >= 1 && draft.grade <= 6 ? draft.grade : (props.defaultGrade ?? 1),
    type: draft.type ?? 'short_answer',
    difficulty: draft.difficulty ?? 2,
    knowledgeId: null,
    knowledgePoints: [...(draft.knowledgePoints ?? [])],
    existingQuestionId: draft.existingQuestionId ?? null,
    stem: draft.stem,
    optionsText: '',
    answerText: draft.answerText ?? '',
    solution: draft.solution ?? '',
    source: draft.source ?? props.defaultSource?.trim() ?? ''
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

async function refreshDuplicate(): Promise<void> {
  if (!form.subjectId || !form.stem.trim()) {
    duplicate.value = null
    return
  }
  try {
    duplicate.value = await wrongApi.findDuplicate({
      subjectId: form.subjectId,
      grade: form.grade,
      type: form.type,
      stem: form.stem,
      options: textToOptions()
    })
  } catch {
    duplicate.value = null
  }
}

function onSubjectGradeChange(): void {
  form.knowledgeId = null
  void loadKnowledge()
}

function onFormPatch(partial: Partial<AddForm>): void {
  Object.assign(form, partial)
}

function onAddChip(chip: string): void {
  if (form.knowledgePoints.includes(chip)) return
  form.knowledgePoints = [...form.knowledgePoints, chip]
}

function onRemoveChip(index: number): void {
  form.knowledgePoints = form.knowledgePoints.filter((_, i) => i !== index)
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

/**
 * 校验并返回闸门输入；失败时 toast 并返回 null。
 * 不调用 wrongApi.add。
 */
function getGateInput(): ManualGateInput | null {
  const stem = form.stem.trim()
  if (!stem) {
    fail(t.wrongbook.formStemRequired)
    return null
  }
  if (!form.subjectId) {
    fail(t.wrongbook.formSubjectRequired)
    return null
  }
  const subject = props.subjects.find((item) => item.id === form.subjectId)
  if (!subject) {
    fail(t.wrongbook.formSubjectRequired)
    return null
  }
  return {
    subjectId: form.subjectId,
    subjectName: subject.name,
    grade: form.grade,
    type: form.type,
    difficulty: form.difficulty,
    knowledgeId: form.knowledgeId,
    knowledgePoints: [...form.knowledgePoints],
    stem,
    answerText: form.answerText.trim(),
    solution: form.solution.trim(),
    source: form.source.trim()
  }
}

async function save(): Promise<void> {
  if (props.requireReviewGate) {
    fail(t.wrongbook.manualGateBlocked)
    return
  }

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
    knowledgePoints: form.knowledgePoints,
    type: form.type,
    difficulty: form.difficulty,
    stem,
    options: textToOptions(),
    answer,
    solution: form.solution.trim() || null,
    source: form.source.trim() || null,
    existingQuestionId: form.existingQuestionId,
    media: props.draft?.media ?? null
  }

  saving.value = true
  try {
    const result = await wrongApi.add(input)
    if (!props.embedded) visible.value = false
    toast.add({
      severity: 'success',
      summary: t.common.status.success,
      detail: result.linked ? t.wrongbook.linkedSuccess : t.wrongbook.createdSuccess,
      life: 2200
    })
    emit('saved')
  } catch (error) {
    fail(messageOf(error))
  } finally {
    saving.value = false
  }
}

defineExpose({ save, saving, resetForm, getGateInput })
</script>

<style scoped>
.add-panel {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.panel-footer {
  display: flex;
  justify-content: flex-end;
  padding-top: 4px;
}
</style>
