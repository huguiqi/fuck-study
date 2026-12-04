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
      @subject-grade-change="onSubjectGradeChange"
      @patch="onFormPatch"
    />
    <template #footer>
      <Button :label="t.common.actions.cancel" text @click="visible = false" />
      <Button :label="t.common.actions.save" :loading="saving" @click="save" />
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
      @subject-grade-change="onSubjectGradeChange"
      @patch="onFormPatch"
    />
    <div v-if="showFooter" class="panel-footer">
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
  WrongBookAiDraft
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
    /** AI 校对预填；有值时标题改用校对文案 */
    draft?: WrongBookAiDraft | null
    /** 嵌入统一录入壳时不包 Dialog */
    embedded?: boolean
    /** 嵌入时是否显示底部保存按钮（统一壳可自管 footer） */
    showFooter?: boolean
    /** 嵌入时由父级传入的默认来源 */
    defaultSource?: string | null
  }>(),
  {
    embedded: false,
    showFooter: true,
    defaultSource: null
  }
)

const visible = defineModel<boolean>('visible', { default: false })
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

function resetForm(): void {
  Object.assign(form, props.draft ? formFromDraft(props.draft) : createEmptyForm())
  if (!props.draft && props.defaultSource?.trim()) {
    form.source = props.defaultSource.trim()
  }
  void loadKnowledge()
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

function onSubjectGradeChange(): void {
  form.knowledgeId = null
  void loadKnowledge()
}

function onFormPatch(partial: Partial<AddForm>): void {
  Object.assign(form, partial)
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
    if (!props.embedded) visible.value = false
    toast.add({ severity: 'success', summary: t.common.status.success, detail: t.wrongbook.addSuccess, life: 2200 })
    emit('saved')
  } catch (error) {
    fail(messageOf(error))
  } finally {
    saving.value = false
  }
}

defineExpose({ save, saving, resetForm })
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
