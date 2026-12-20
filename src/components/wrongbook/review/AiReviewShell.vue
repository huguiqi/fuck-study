<template>
  <Dialog
    v-model:visible="visible"
    modal
    :header="t.wrongbook.aiReviewTitle"
    :style="{ width: 'min(1080px, 96vw)' }"
    :dismissable-mask="false"
    :draggable="false"
    class="ai-review-dialog"
  >
    <p class="product">{{ t.wrongbook.aiReviewProduct }}</p>
    <p class="hint">{{ t.wrongbook.aiReviewHint }}</p>

    <div class="dual">
      <div class="left">
        <div class="meta-grid">
          <label class="field">
            <span>{{ t.wrongbook.formSubject }}</span>
            <Select
              v-model="form.subjectId"
              :options="subjectOptions"
              option-label="label"
              option-value="value"
              size="small"
              @change="onSubjectGradeChange"
            />
          </label>
          <label class="field">
            <span>{{ t.wrongbook.formSource }}</span>
            <InputText v-model="form.source" :placeholder="t.wrongbook.formSourcePlaceholder" />
          </label>
          <label class="field">
            <span>{{ t.wrongbook.formType }}</span>
            <Select
              v-model="form.type"
              :options="typeOptions"
              option-label="label"
              option-value="value"
              size="small"
            />
          </label>
          <label class="field">
            <span>{{ t.wrongbook.formGrade }}</span>
            <Select
              v-model="form.grade"
              :options="gradeOptions"
              option-label="label"
              option-value="value"
              size="small"
              @change="onSubjectGradeChange"
            />
          </label>
          <label class="field">
            <span>{{ t.wrongbook.formDifficulty }}</span>
            <Select
              v-model="form.difficulty"
              :options="difficultyOptions"
              option-label="label"
              option-value="value"
              size="small"
            />
          </label>
        </div>

        <label class="field">
          <span>{{ t.wrongbook.formStem }}</span>
          <Textarea v-model="form.stem" rows="7" auto-resize />
        </label>

        <Button
          class="reanswer-btn"
          :label="reanswering ? t.wrongbook.aiReanswering : t.wrongbook.aiReanswer"
          icon="pi pi-refresh"
          :loading="reanswering"
          :disabled="!form.stem.trim() || reanswering"
          @click="runReanswer"
        />
        <p class="reanswer-hint">{{ t.wrongbook.aiReanswerHint }}</p>

        <KnowledgeChipsInput
          v-model="knowledgePoints"
          :options="knowledgeNameOptions"
          :show-ai-button="true"
          :ai-busy="suggestingTags"
          :ai-disabled="!form.stem.trim()"
          @ai-suggest="suggestTags"
        />

        <label class="field">
          <span>{{ t.wrongbook.formAnswer }}</span>
          <Textarea v-model="form.answerText" rows="4" auto-resize />
        </label>

        <label class="field">
          <span>{{ t.wrongbook.formSolution }}</span>
          <Textarea v-model="form.solution" rows="6" auto-resize />
        </label>

        <label class="field">
          <span>{{ t.wrongbook.formWrongAnswer }}</span>
          <Textarea
            v-model="form.wrongAnswerText"
            rows="4"
            auto-resize
            :placeholder="t.wrongbook.formWrongAnswerHint"
            @update:model-value="onWrongAnswerChange"
          />
        </label>

        <label class="field">
          <span>{{ t.wrongbook.formMistakeAnalysis }}</span>
          <Textarea
            v-model="form.mistakeAnalysis"
            rows="4"
            auto-resize
            :placeholder="t.wrongbook.formMistakeAnalysisHint"
          />
        </label>

        <label class="field">
          <span>{{ t.wrongbook.formMistakeStatus }}</span>
          <Select
            v-model="form.mistakeStatus"
            :options="mistakeStatusOptions"
            option-label="label"
            option-value="value"
            size="small"
          />
        </label>
      </div>

      <AiReviewPreviewPane
        class="right"
        :stem="form.stem"
        :answer-text="form.answerText"
        :solution="form.solution"
        :wrong-answer-text="form.wrongAnswerText"
        :mistake-analysis="form.mistakeAnalysis"
        :mistake-status="form.mistakeStatus"
        :draft="previewDraft"
      />
    </div>

    <template #footer>
      <Button :label="t.common.actions.cancel" text @click="visible = false" />
      <Button
        :label="t.wrongbook.aiDraftSave"
        outlined
        size="small"
        :disabled="!form.stem.trim()"
        @click="saveLocalDraft"
      />
      <Button
        v-if="hasLocalDraft"
        :label="t.wrongbook.aiDraftLoad"
        text
        size="small"
        @click="restoreLocalDraft"
      />
      <Button
        :label="t.wrongbook.aiConfirmSave"
        size="small"
        :loading="saving"
        @click="confirmSave"
      />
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
import {
  getMistakeStatusLabel,
  normalizeMistakeStatus,
  normalizeMistakeStatusForSave,
  type MistakeStatus
} from '@shared/mistake-status'
import type {
  KnowledgePoint,
  QuestionAnswer,
  QuestionType,
  Subject,
  WrongBookAddInput,
  WrongBookAiDraft
} from '@shared/types'
import AiReviewPreviewPane from './AiReviewPreviewPane.vue'
import KnowledgeChipsInput from './KnowledgeChipsInput.vue'
import {
  clearAiReviewDraft,
  loadAiReviewDraft,
  saveAiReviewDraft
} from './ai-review-draft'

interface ReviewForm {
  subjectId: number | null
  grade: number
  type: QuestionType
  difficulty: number
  stem: string
  answerText: string
  solution: string
  source: string
  wrongAnswerText: string
  mistakeAnalysis: string
  mistakeStatus: MistakeStatus
}

const props = defineProps<{
  subjects: Subject[]
  userId: number
  defaultSubjectId?: number | null
  defaultGrade?: number | null
  draft?: WrongBookAiDraft | null
}>()

const visible = defineModel<boolean>('visible', { required: true })
const emit = defineEmits<{
  saved: []
}>()

const toast = useToast()
const saving = ref(false)
const reanswering = ref(false)
const suggestingTags = ref(false)
const knowledgeTree = ref<KnowledgePoint[]>([])
const knowledgePoints = ref<string[]>([])
const liveDraft = ref<WrongBookAiDraft | null>(null)
const hasLocalDraft = ref(false)

const form = reactive<ReviewForm>(emptyForm())

const gradeOptions = [1, 2, 3, 4, 5, 6].map((value) => ({ label: GRADE_LABEL(value), value }))
const typeOptions = ALL_TYPES.filter((value) => value !== 'pinyin_word').map((value) => ({
  label: t.common.questionTypes[value],
  value
}))
const difficultyOptions = [1, 2, 3].map((value) => ({ label: t.common.difficulty[value], value }))
const mistakeStatusOptions = (
  ['wrong_attempt', 'not_attempted', 'unknown'] as MistakeStatus[]
).map((value) => ({ label: getMistakeStatusLabel(value), value }))
const subjectOptions = computed(() =>
  props.subjects.map((subject) => ({ label: subject.name, value: subject.id }))
)

const knowledgeNameOptions = computed(() => flattenNames(knowledgeTree.value))

const previewDraft = computed<WrongBookAiDraft | null>(() => {
  const base = liveDraft.value || props.draft || null
  if (!base) return null
  return {
    ...base,
    stem: form.stem,
    answerText: form.answerText,
    solution: form.solution,
    wrongAnswerText: form.wrongAnswerText,
    mistakeAnalysis: form.mistakeAnalysis,
    mistakeStatus: form.mistakeStatus,
    knowledgePoints: knowledgePoints.value
  }
})

const subjectHint = computed(() => {
  if (!form.subjectId) return null
  return props.subjects.find((subject) => subject.id === form.subjectId)?.name ?? null
})

watch(visible, (open) => {
  if (!open) return
  resetFromDraft(props.draft)
  hasLocalDraft.value = Boolean(loadAiReviewDraft(props.userId))
})

watch(
  () => props.draft,
  (draft) => {
    if (visible.value) resetFromDraft(draft)
  }
)

function emptyForm(): ReviewForm {
  return {
    subjectId: props.defaultSubjectId || props.subjects[0]?.id || null,
    grade: props.defaultGrade ?? 1,
    type: 'short_answer',
    difficulty: 2,
    stem: '',
    answerText: '',
    solution: '',
    source: '',
    wrongAnswerText: '',
    mistakeAnalysis: '',
    mistakeStatus: 'unknown'
  }
}

function onWrongAnswerChange(): void {
  form.mistakeStatus = normalizeMistakeStatusForSave(form.mistakeStatus, form.wrongAnswerText)
}

function flattenNames(list: KnowledgePoint[]): string[] {
  const out: string[] = []
  const walk = (nodes: KnowledgePoint[]): void => {
    for (const node of nodes) {
      out.push(node.name)
      if (node.children?.length) walk(node.children)
    }
  }
  walk(list)
  return out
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

function resetFromDraft(draft?: WrongBookAiDraft | null): void {
  liveDraft.value = draft ? { ...draft } : null
  if (!draft) {
    Object.assign(form, emptyForm())
    knowledgePoints.value = []
    void loadKnowledge()
    return
  }
  form.subjectId = resolveSubjectId(draft.subjectName)
  form.grade = draft.grade && draft.grade >= 1 && draft.grade <= 6 ? draft.grade : (props.defaultGrade ?? 1)
  form.type = draft.type ?? 'short_answer'
  form.difficulty = draft.difficulty ?? 2
  form.stem = draft.stem
  form.answerText = draft.answerText ?? ''
  form.solution = draft.solution ?? ''
  form.source = draft.source ?? ''
  form.wrongAnswerText = draft.wrongAnswerText ?? ''
  form.mistakeAnalysis = draft.mistakeAnalysis ?? ''
  form.mistakeStatus = normalizeMistakeStatusForSave(
    draft.mistakeStatus,
    draft.wrongAnswerText
  )
  knowledgePoints.value = [...(draft.knowledgePoints ?? [])]
  void loadKnowledge()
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
  void loadKnowledge()
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : t.common.status.error
}

function fail(detail: string): void {
  toast.add({ severity: 'error', summary: t.common.status.error, detail, life: 3200 })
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

async function suggestTags(): Promise<void> {
  const stem = form.stem.trim()
  if (!stem) {
    fail(t.wrongbook.aiSuggestTagsNeedStem)
    return
  }
  suggestingTags.value = true
  try {
    const result = await wrongApi.suggestKnowledgeTags({
      questionText: stem,
      answerText: form.answerText.trim() || undefined,
      analysis: form.solution.trim() || undefined,
      subjectHint: subjectHint.value,
      grade: form.grade,
      allowedTags: knowledgeNameOptions.value,
      userId: props.userId
    })
    const points = (result.knowledgePoints ?? []).map((item) => item.trim()).filter(Boolean)
    if (points.length === 0) {
      fail(t.wrongbook.aiSuggestTagsEmpty)
      return
    }
    knowledgePoints.value = [...new Set(points)]
    toast.add({
      severity: 'success',
      summary: t.wrongbook.aiSuggestTagsSuccess,
      life: 2200
    })
  } catch (error) {
    fail(messageOf(error))
  } finally {
    suggestingTags.value = false
  }
}

async function runReanswer(): Promise<void> {
  const stem = form.stem.trim()
  if (!stem) return
  reanswering.value = true
  try {
    const result = await wrongApi.reanswer({
      questionText: stem,
      subjectHint: subjectHint.value,
      defaultGrade: form.grade,
      userId: props.userId,
      originalImage: liveDraft.value?.originalImage || props.draft?.originalImage || null,
      hasFigure: liveDraft.value?.hasFigure ?? props.draft?.hasFigure,
      figureSvg: liveDraft.value?.figureSvg ?? props.draft?.figureSvg ?? null,
      figureImage: liveDraft.value?.figureImage ?? props.draft?.figureImage ?? null,
      figureUploadImage: liveDraft.value?.figureUploadImage ?? props.draft?.figureUploadImage ?? null,
      figureSource: liveDraft.value?.figureSource ?? props.draft?.figureSource ?? undefined,
      figureScale: liveDraft.value?.figureScale ?? props.draft?.figureScale ?? undefined,
      figureAlign: liveDraft.value?.figureAlign ?? props.draft?.figureAlign ?? undefined,
      analysisFigureSvg: liveDraft.value?.analysisFigureSvg ?? props.draft?.analysisFigureSvg ?? null,
      knowledgePoints: [...knowledgePoints.value]
    })
    form.answerText = result.answerText ?? form.answerText
    form.solution = result.solution ?? form.solution
    if (result.wrongAnswerText !== undefined) {
      form.wrongAnswerText = result.wrongAnswerText ?? ''
    }
    if (result.mistakeAnalysis !== undefined) {
      form.mistakeAnalysis = result.mistakeAnalysis ?? ''
    }
    form.mistakeStatus = normalizeMistakeStatusForSave(
      result.mistakeStatus ?? form.mistakeStatus,
      form.wrongAnswerText
    )
    if (result.type) form.type = result.type
    if (result.difficulty) form.difficulty = result.difficulty
    if (result.knowledgePoints?.length) knowledgePoints.value = [...result.knowledgePoints]
    liveDraft.value = {
      ...(liveDraft.value || props.draft || { stem }),
      ...result,
      stem,
      wrongAnswerText: form.wrongAnswerText,
      mistakeAnalysis: form.mistakeAnalysis,
      mistakeStatus: form.mistakeStatus,
      originalImage:
        liveDraft.value?.originalImage ||
        props.draft?.originalImage ||
        result.originalImage ||
        null
    }
    toast.add({
      severity: 'success',
      summary: t.wrongbook.aiReanswer,
      detail: t.wrongbook.aiReanswerSuccess,
      life: 2200
    })
  } catch (error) {
    fail(messageOf(error))
  } finally {
    reanswering.value = false
  }
}

function saveLocalDraft(): void {
  if (!form.stem.trim()) return
  const draft: WrongBookAiDraft = {
    ...(liveDraft.value || props.draft || { stem: form.stem }),
    stem: form.stem.trim(),
    answerText: form.answerText,
    solution: form.solution,
    source: form.source,
    type: form.type,
    difficulty: form.difficulty,
    grade: form.grade,
    subjectName: subjectHint.value || undefined,
    knowledgePoints: [...knowledgePoints.value],
    wrongAnswerText: form.wrongAnswerText,
    mistakeAnalysis: form.mistakeAnalysis,
    mistakeStatus: form.mistakeStatus
  }
  saveAiReviewDraft(props.userId, {
    draft,
    form: {
      subjectId: form.subjectId,
      grade: form.grade,
      type: form.type,
      difficulty: form.difficulty,
      stem: form.stem,
      answerText: form.answerText,
      solution: form.solution,
      source: form.source,
      knowledgePoints: [...knowledgePoints.value],
      wrongAnswerText: form.wrongAnswerText,
      mistakeAnalysis: form.mistakeAnalysis,
      mistakeStatus: form.mistakeStatus
    }
  })
  hasLocalDraft.value = true
  toast.add({
    severity: 'success',
    summary: t.wrongbook.aiDraftSave,
    detail: t.wrongbook.aiDraftSaved,
    life: 2200
  })
}

function restoreLocalDraft(): void {
  const local = loadAiReviewDraft(props.userId)
  if (!local) return
  liveDraft.value = { ...local.draft }
  form.subjectId = local.form.subjectId
  form.grade = local.form.grade
  form.type = local.form.type as QuestionType
  form.difficulty = local.form.difficulty
  form.stem = local.form.stem
  form.answerText = local.form.answerText
  form.solution = local.form.solution
  form.source = local.form.source
  form.wrongAnswerText = local.form.wrongAnswerText ?? ''
  form.mistakeAnalysis = local.form.mistakeAnalysis ?? ''
  form.mistakeStatus = normalizeMistakeStatus(
    local.form.mistakeStatus ?? local.draft.mistakeStatus
  )
  form.mistakeStatus = normalizeMistakeStatusForSave(form.mistakeStatus, form.wrongAnswerText)
  knowledgePoints.value = [...local.form.knowledgePoints]
  void loadKnowledge()
}

async function confirmSave(): Promise<void> {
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

  const draftMedia = liveDraft.value || props.draft
  const mediaPayload = {
    originalImage: draftMedia?.originalImage ?? draftMedia?.media?.originalImage ?? null,
    hasFigure: draftMedia?.hasFigure ?? draftMedia?.media?.hasFigure ?? null,
    figureSvg: draftMedia?.figureSvg ?? draftMedia?.media?.figureSvg ?? null,
    figureImage: draftMedia?.figureImage ?? draftMedia?.media?.figureImage ?? null,
    figureUploadImage: draftMedia?.figureUploadImage ?? draftMedia?.media?.figureUploadImage ?? null,
    figureSource: draftMedia?.figureSource ?? draftMedia?.media?.figureSource ?? null,
    figureScale: draftMedia?.figureScale ?? draftMedia?.media?.figureScale ?? null,
    figureAlign: draftMedia?.figureAlign ?? draftMedia?.media?.figureAlign ?? null,
    analysisFigureSvg: draftMedia?.analysisFigureSvg ?? draftMedia?.media?.analysisFigureSvg ?? null
  }
  const input: WrongBookAddInput = {
    userId: props.userId,
    subjectId: form.subjectId,
    grade: form.grade,
    knowledgePoints: [...knowledgePoints.value],
    type: form.type,
    difficulty: form.difficulty,
    stem,
    answer,
    solution: form.solution.trim() || null,
    source: form.source.trim() || null,
    existingQuestionId: draftMedia?.existingQuestionId ?? null,
    media: mediaPayload,
    wrongAnswerText: form.wrongAnswerText.trim() || '',
    mistakeAnalysis: form.mistakeAnalysis.trim() || '',
    mistakeStatus: normalizeMistakeStatusForSave(form.mistakeStatus, form.wrongAnswerText)
  }

  saving.value = true
  try {
    await wrongApi.add(input)
    clearAiReviewDraft(props.userId)
    visible.value = false
    toast.add({
      severity: 'success',
      summary: t.common.status.success,
      detail: t.wrongbook.addSuccess,
      life: 2200
    })
    emit('saved')
  } catch (error) {
    fail(messageOf(error))
  } finally {
    saving.value = false
  }
}
</script>

<style scoped>
.product {
  margin: 0 0 4px;
  font-size: 13px;
  color: var(--ink-soft);
}

.hint {
  margin: 0 0 12px;
  font-size: 12.5px;
  color: var(--ink-faint);
  line-height: 1.55;
}

.dual {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 16px;
  max-height: min(70vh, 760px);
  overflow: auto;
}

.left {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.meta-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 13px;
  color: var(--ink-soft);
}

.field :deep(.p-select),
.field :deep(input),
.field :deep(textarea) {
  width: 100%;
}

.reanswer-btn {
  width: 100%;
}

.reanswer-hint {
  margin: -2px 0 4px;
  font-size: 12px;
  color: var(--ink-faint);
  line-height: 1.45;
}

@media (max-width: 900px) {
  .dual {
    grid-template-columns: 1fr;
  }

  .meta-grid {
    grid-template-columns: 1fr;
  }
}
</style>
