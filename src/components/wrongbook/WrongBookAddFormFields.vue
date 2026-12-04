<template>
  <div class="add-form-wrap">
    <p class="add-hint">{{ hint }}</p>
    <div class="form-grid">
      <label class="field">
        <span>{{ t.wrongbook.formSubject }} *</span>
        <Select
          :model-value="form.subjectId"
          :options="subjects"
          option-label="name"
          option-value="id"
          :placeholder="t.wrongbook.formSubject"
          @update:model-value="patch({ subjectId: $event as number | null })"
          @change="emit('subjectGradeChange')"
        />
      </label>
      <label class="field">
        <span>{{ t.wrongbook.formGrade }}</span>
        <Select
          :model-value="form.grade"
          :options="gradeOptions"
          option-label="label"
          option-value="value"
          @update:model-value="patch({ grade: $event as number })"
          @change="emit('subjectGradeChange')"
        />
      </label>
      <label class="field">
        <span>{{ t.wrongbook.formType }}</span>
        <Select
          :model-value="form.type"
          :options="typeOptions"
          option-label="label"
          option-value="value"
          @update:model-value="patch({ type: $event as QuestionType })"
        />
      </label>
      <label class="field">
        <span>{{ t.wrongbook.formDifficulty }}</span>
        <Select
          :model-value="form.difficulty"
          :options="difficultyOptions"
          option-label="label"
          option-value="value"
          @update:model-value="patch({ difficulty: $event as number })"
        />
      </label>
      <label class="field field-full">
        <span>{{ t.wrongbook.formKnowledge }}</span>
        <Select
          :model-value="form.knowledgeId"
          :options="knowledgeOptions"
          option-label="label"
          option-value="id"
          :placeholder="t.practice.choosePlaceholder"
          :disabled="!form.subjectId"
          show-clear
          @update:model-value="patch({ knowledgeId: $event as number | null })"
        />
      </label>
      <label class="field field-full">
        <span>{{ t.wrongbook.formStem }} *</span>
        <Textarea
          :model-value="form.stem"
          rows="4"
          auto-resize
          @update:model-value="patch({ stem: String($event ?? '') })"
        />
      </label>
      <label v-if="showOptions" class="field field-full">
        <span>{{ t.wrongbook.formOptions }}</span>
        <Textarea
          :model-value="form.optionsText"
          rows="3"
          :placeholder="t.wrongbook.formOptionsHint"
          @update:model-value="patch({ optionsText: String($event ?? '') })"
        />
      </label>
      <label class="field field-full">
        <span>{{ t.wrongbook.formAnswer }}</span>
        <InputText
          :model-value="form.answerText"
          @update:model-value="patch({ answerText: String($event ?? '') })"
        />
        <small class="hint">{{ t.wrongbook.formAnswerHint }}</small>
      </label>
      <label class="field field-full">
        <span>{{ t.wrongbook.formSolution }}</span>
        <Textarea
          :model-value="form.solution"
          rows="3"
          auto-resize
          @update:model-value="patch({ solution: String($event ?? '') })"
        />
      </label>
      <label class="field field-full">
        <span>{{ t.wrongbook.formSource }}</span>
        <InputText
          :model-value="form.source"
          :placeholder="t.wrongbook.formSourcePlaceholder"
          @update:model-value="patch({ source: String($event ?? '') })"
        />
      </label>
    </div>
  </div>
</template>

<script setup lang="ts">
import InputText from 'primevue/inputtext'
import Select from 'primevue/select'
import Textarea from 'primevue/textarea'
import { t } from '@/i18n'
import type { QuestionType, Subject } from '@shared/types'

type AddFormFields = {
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

defineProps<{
  form: AddFormFields
  subjects: Subject[]
  gradeOptions: { label: string; value: number }[]
  typeOptions: { label: string; value: string }[]
  difficultyOptions: { label: string; value: number }[]
  knowledgeOptions: { id: number; label: string }[]
  showOptions: boolean
  hint: string
}>()

const emit = defineEmits<{
  subjectGradeChange: []
  patch: [partial: Partial<AddFormFields>]
}>()

function patch(partial: Partial<AddFormFields>): void {
  emit('patch', partial)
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
