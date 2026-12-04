<template>
  <!--
    TODO(SP-19 / AI review confirm UI): swap this local panel for the shared review component
    once that slice lands. Keep props/events compatible: draft + confirm/cancel/reanswer.
  -->
  <div class="bank-ai-review">
    <div class="review-grid">
      <section class="review-form">
        <div class="review-head">
          <h3>{{ t.admin.gateReviewTitle }}</h3>
          <Tag
            v-if="draft.skippedAi"
            :value="t.admin.gateSkippedAi"
            severity="warn"
          />
          <Tag
            v-else
            :value="t.admin.gateAiFilled"
            severity="success"
          />
        </div>

        <label class="field">
          <span>{{ t.admin.formStem }}</span>
          <Textarea v-model="local.stem" rows="4" />
        </label>

        <label v-if="showOptions" class="field">
          <span>{{ t.admin.formOptions }}</span>
          <Textarea v-model="local.optionsText" rows="3" :placeholder="t.admin.formOptionsHint" />
        </label>

        <div class="row-2">
          <label class="field">
            <span>{{ t.admin.formType }}</span>
            <Select
              v-model="local.type"
              :options="typeOptions"
              option-label="label"
              option-value="value"
            />
          </label>
          <label class="field">
            <span>{{ t.admin.formDifficulty }}</span>
            <Select
              v-model="local.difficulty"
              :options="difficultyOptions"
              option-label="label"
              option-value="value"
            />
          </label>
        </div>

        <label class="field">
          <span>{{ t.admin.gateKnowledgeChips }}</span>
          <div class="chip-row">
            <Tag
              v-for="(tag, index) in local.knowledgePoints"
              :key="`${tag}-${index}`"
              :value="tag"
              severity="secondary"
              class="chip"
              @click="removeTag(index)"
            >
              <template #default>
                <span>{{ tag }}</span>
                <i class="pi pi-times chip-x" />
              </template>
            </Tag>
            <InputText
              v-model="tagInput"
              class="chip-input"
              :placeholder="t.admin.gateKnowledgePlaceholder"
              @keydown.enter.prevent="addTag"
            />
          </div>
          <small class="hint">{{ t.admin.gateKnowledgeHint }}</small>
        </label>

        <Button
          class="reanswer-btn"
          icon="pi pi-refresh"
          :label="t.admin.gateReanswer"
          :loading="reanswering"
          outlined
          @click="emit('reanswer', snapshot())"
        />
        <small class="hint">{{ t.admin.gateReanswerHint }}</small>
      </section>

      <section class="review-preview">
        <div class="preview-block">
          <h4>{{ t.admin.gatePreviewStem }}</h4>
          <p class="preview-body">{{ local.stem || '—' }}</p>
        </div>
        <div class="preview-block">
          <h4>{{ t.admin.formAnswer }}</h4>
          <Textarea v-model="local.answerText" rows="3" />
        </div>
        <div class="preview-block">
          <h4>{{ t.admin.formSolution }}</h4>
          <Textarea v-model="local.solution" rows="6" />
        </div>

        <div v-if="hasImagePreview" class="preview-block media-block">
          <h4>{{ t.admin.gateImagePreview }}</h4>
          <div class="media-row">
            <figure v-if="local.originalImage" class="media-card">
              <figcaption>{{ t.admin.gateOriginalImage }}</figcaption>
              <img :src="local.originalImage" alt="" />
            </figure>
            <figure v-if="figurePreview" class="media-card">
              <figcaption>{{ t.admin.gateFigureImage }}</figcaption>
              <div v-if="isSvg(figurePreview)" class="svg-host" v-html="figurePreview" />
              <img v-else :src="figurePreview" alt="" />
            </figure>
            <figure v-if="local.analysisFigureSvg" class="media-card">
              <figcaption>{{ t.admin.gateAnalysisFigure }}</figcaption>
              <div class="svg-host" v-html="local.analysisFigureSvg" />
            </figure>
          </div>
        </div>
      </section>
    </div>

    <footer class="review-foot">
      <Button :label="t.common.actions.cancel" text @click="emit('cancel')" />
      <Button
        :label="confirmLabel"
        icon="pi pi-check"
        :loading="confirming"
        @click="emit('confirm', snapshot())"
      />
    </footer>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import Button from 'primevue/button'
import InputText from 'primevue/inputtext'
import Select from 'primevue/select'
import Tag from 'primevue/tag'
import Textarea from 'primevue/textarea'
import { t } from '@/i18n'
import { ALL_TYPES } from '@shared/constants'
import type { BankGateDraft } from '@shared/bank-ai-gate'
import type { QuestionType } from '@shared/types'

const props = defineProps<{
  draft: BankGateDraft
  confirming?: boolean
  reanswering?: boolean
  confirmLabel?: string
}>()

const emit = defineEmits<{
  confirm: [draft: BankGateDraft]
  cancel: []
  reanswer: [draft: BankGateDraft]
}>()

interface LocalDraft {
  stem: string
  optionsText: string
  type: QuestionType
  difficulty: number
  answerText: string
  solution: string
  knowledgePoints: string[]
  originalImage?: string | null
  figureSvg?: string | null
  figureImage?: string | null
  figureUploadImage?: string | null
  figureSource?: BankGateDraft['figureSource']
  analysisFigureSvg?: string | null
  hasFigure?: boolean
  figureScale?: number
  figureAlign?: BankGateDraft['figureAlign']
  skippedAi?: boolean
  subjectName?: string
  subjectId?: number | null
  grade: number
  score?: number
  source?: string | null
  knowledgeIds?: number[]
  options?: unknown
}

const local = reactive<LocalDraft>(fromDraft(props.draft))
const tagInput = ref('')

const typeOptions = ALL_TYPES.filter((value) => value !== 'pinyin_word').map((value) => ({
  label: t.common.questionTypes[value],
  value
}))
const difficultyOptions = [1, 2, 3].map((value) => ({ label: t.common.difficulty[value], value }))

const showOptions = computed(
  () =>
    local.type === 'single' ||
    local.type === 'multiple' ||
    local.type === 'judge' ||
    local.type === 'sorting'
)

const figurePreview = computed(() => {
  const source = local.figureSource ?? 'svg'
  if (source === 'upload' && local.figureUploadImage) return local.figureUploadImage
  if (source === 'image' && local.figureImage) return local.figureImage
  return local.figureSvg || local.figureImage || local.figureUploadImage || null
})

const hasImagePreview = computed(
  () => Boolean(local.originalImage || figurePreview.value || local.analysisFigureSvg)
)

const confirmLabel = computed(() => props.confirmLabel ?? t.admin.gateConfirmSave)

watch(
  () => props.draft,
  (draft) => {
    Object.assign(local, fromDraft(draft))
  },
  { deep: true }
)

function fromDraft(draft: BankGateDraft): LocalDraft {
  return {
    stem: draft.stem,
    optionsText: Array.isArray(draft.options)
      ? draft.options.map((item) => String(item)).join('\n')
      : '',
    type: (draft.type as QuestionType) || 'short_answer',
    difficulty: draft.difficulty || 2,
    answerText: draft.answerText || '',
    solution: draft.solution || '',
    knowledgePoints: [...(draft.knowledgePoints ?? [])],
    originalImage: draft.originalImage,
    figureSvg: draft.figureSvg,
    figureImage: draft.figureImage,
    figureUploadImage: draft.figureUploadImage,
    figureSource: draft.figureSource,
    analysisFigureSvg: draft.analysisFigureSvg,
    hasFigure: draft.hasFigure,
    figureScale: draft.figureScale,
    figureAlign: draft.figureAlign,
    skippedAi: draft.skippedAi,
    subjectName: draft.subjectName,
    subjectId: draft.subjectId,
    grade: draft.grade,
    score: draft.score,
    source: draft.source,
    knowledgeIds: draft.knowledgeIds ? [...draft.knowledgeIds] : undefined,
    options: draft.options
  }
}

function optionsFromText(): unknown {
  const lines = local.optionsText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  if (lines.length === 0) return local.options ?? null
  return lines
}

function snapshot(): BankGateDraft {
  return {
    subjectName: local.subjectName,
    subjectId: local.subjectId,
    grade: local.grade,
    type: local.type,
    difficulty: local.difficulty,
    stem: local.stem.trim(),
    options: optionsFromText(),
    answerText: local.answerText.trim(),
    solution: local.solution.trim(),
    score: local.score,
    source: local.source,
    knowledgePoints: [...local.knowledgePoints],
    knowledgeIds: local.knowledgeIds,
    skippedAi: local.skippedAi,
    originalImage: local.originalImage,
    hasFigure: local.hasFigure || Boolean(figurePreview.value),
    figureSvg: local.figureSvg,
    figureImage: local.figureImage,
    figureUploadImage: local.figureUploadImage,
    figureSource: local.figureSource,
    figureScale: local.figureScale,
    figureAlign: local.figureAlign,
    analysisFigureSvg: local.analysisFigureSvg
  }
}

function addTag(): void {
  const value = tagInput.value.trim()
  if (!value) return
  if (!local.knowledgePoints.includes(value)) local.knowledgePoints.push(value)
  tagInput.value = ''
}

function removeTag(index: number): void {
  local.knowledgePoints.splice(index, 1)
}

function isSvg(value: string): boolean {
  const trimmed = value.trim()
  return trimmed.startsWith('<svg') || trimmed.startsWith('<?xml')
}
</script>

<style scoped>
.bank-ai-review {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.review-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 16px;
}

.review-form,
.review-preview {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}

.review-head {
  display: flex;
  align-items: center;
  gap: 8px;
}

.review-head h3 {
  margin: 0;
  font-size: 15px;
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

.row-2 {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

.chip-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
  padding: 8px;
  border: 1px solid var(--line);
  border-radius: var(--radius-sm);
  background: var(--bg-sunken);
}

.chip {
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.chip-x {
  font-size: 10px;
  opacity: 0.7;
}

.chip-input {
  flex: 1;
  min-width: 120px;
  border: none !important;
  box-shadow: none !important;
  background: transparent !important;
}

.hint {
  font-size: 11.5px;
  line-height: 1.5;
  color: var(--ink-faint);
}

.reanswer-btn {
  align-self: flex-start;
}

.preview-block h4 {
  margin: 0 0 6px;
  font-size: 12.5px;
  color: var(--ink-soft);
}

.preview-body {
  margin: 0;
  padding: 10px 12px;
  border-radius: var(--radius-sm);
  background: var(--bg-sunken);
  white-space: pre-wrap;
  line-height: 1.6;
  font-size: 13.5px;
}

.media-row {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.media-card {
  margin: 0;
  flex: 1 1 140px;
  max-width: 220px;
}

.media-card figcaption {
  font-size: 11px;
  color: var(--ink-faint);
  margin-bottom: 4px;
}

.media-card img,
.svg-host {
  width: 100%;
  max-height: 140px;
  object-fit: contain;
  border: 1px solid var(--line);
  border-radius: var(--radius-sm);
  background: #fff;
  overflow: auto;
}

.review-foot {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding-top: 4px;
  border-top: 1px solid var(--line);
}

@media (max-width: 860px) {
  .review-grid {
    grid-template-columns: 1fr;
  }
}
</style>
