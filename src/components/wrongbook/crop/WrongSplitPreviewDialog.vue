<template>
  <Dialog
    v-model:visible="visible"
    modal
    header="自动分题预览"
    :style="{ width: 'min(760px, 96vw)' }"
    :dismissable-mask="false"
    :draggable="false"
  >
    <p class="hint">
      AI 识别到 {{ items.length }} 道题。取消勾选可跳过；确认后逐题识别并进入校对闸门。
      <span v-if="truncated" class="warn">（回复可能被截断）</span>
    </p>
    <div
      v-if="errorTitle"
      class="recognize-prompt"
      role="alert"
    >
      <strong>{{ errorTitle }}</strong>
      <p>{{ t.wrongbook.recognizeEmptyReason }}：{{ errorReason }}</p>
    </div>
    <div class="preview-stage">
      <img :src="pageSrc" alt="" class="page-img">
      <div
        v-for="(item, index) in items"
        :key="index"
        class="region"
        :class="{ off: !item.selected, unlocated: item.unlocated }"
        :style="regionStyle(item)"
      >
        <span class="badge">{{ item.label || index + 1 }}</span>
      </div>
    </div>
    <ul class="list">
      <li v-for="(item, index) in items" :key="index">
        <Checkbox v-model="item.selected" :binary="true" :input-id="`split-${index}`" />
        <label :for="`split-${index}`">
          <strong>{{ item.label || `第 ${index + 1} 题` }}</strong>
          <span class="excerpt">{{ item.text || (item.unlocated ? '（未定位区域）' : '（无转写）') }}</span>
        </label>
      </li>
    </ul>
    <template #footer>
      <Button label="返回裁剪" severity="secondary" outlined @click="onBack" />
      <Button
        label="确认分题并识别"
        :disabled="selectedCount === 0"
        :loading="confirming"
        @click="onConfirm"
      />
    </template>
  </Dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import Dialog from 'primevue/dialog'
import Button from 'primevue/button'
import Checkbox from 'primevue/checkbox'
import { t } from '@/i18n'
import type { WrongSplitQuestion } from '../../../../shared/image-crop'

type PreviewItem = WrongSplitQuestion & { selected: boolean }

const props = defineProps<{
  modelValue: boolean
  pageSrc: string
  questions: WrongSplitQuestion[]
  truncated?: boolean
  confirming?: boolean
  errorTitle?: string
  errorReason?: string
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  back: []
  confirm: [questions: WrongSplitQuestion[]]
}>()

const visible = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value)
})

const items = ref<PreviewItem[]>([])

watch(
  () => [props.modelValue, props.questions] as const,
  ([open, questions]) => {
    if (!open) return
    items.value = questions.map((question) => ({
      ...question,
      selected: !question.unlocated && question.regions.length > 0
    }))
  },
  { immediate: true }
)

const selectedCount = computed(() => items.value.filter((item) => item.selected).length)

function regionStyle(item: PreviewItem): Record<string, string> {
  const region = item.regions[0]
  if (!region) {
    return { display: 'none' }
  }
  return {
    left: `${region.x * 100}%`,
    top: `${region.y * 100}%`,
    width: `${region.width * 100}%`,
    height: `${region.height * 100}%`
  }
}

function onBack(): void {
  emit('update:modelValue', false)
  emit('back')
}

function onConfirm(): void {
  const selected = items.value
    .filter((item) => item.selected)
    .map(({ selected: _selected, ...rest }) => rest)
  emit('confirm', selected)
}
</script>

<style scoped>
.hint {
  margin: 0 0 0.75rem;
  color: var(--p-text-muted-color, #6b7280);
  font-size: 0.9rem;
}
.warn {
  color: #b45309;
}
.recognize-prompt {
  margin: 0 0 0.75rem;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid color-mix(in srgb, var(--danger, #dc2626) 35%, transparent);
  background: var(--danger-soft, rgba(220, 38, 38, 0.1));
  color: var(--danger, #dc2626);
}
.recognize-prompt strong {
  display: block;
  font-size: 13.5px;
  line-height: 1.45;
}
.recognize-prompt p {
  margin: 6px 0 0;
  font-size: 12.5px;
  line-height: 1.55;
  word-break: break-word;
}
.preview-stage {
  position: relative;
  display: inline-block;
  max-width: 100%;
  margin-bottom: 0.75rem;
  background: #111;
}
.page-img {
  display: block;
  max-width: 100%;
  max-height: 42vh;
  object-fit: contain;
}
.region {
  position: absolute;
  border: 2px solid #22c55e;
  background: rgba(34, 197, 94, 0.18);
  box-sizing: border-box;
}
.region.off {
  opacity: 0.25;
  border-color: #9ca3af;
}
.region.unlocated {
  display: none;
}
.badge {
  position: absolute;
  left: 2px;
  top: 2px;
  background: #16a34a;
  color: #fff;
  font-size: 11px;
  padding: 0 4px;
  border-radius: 3px;
}
.list {
  list-style: none;
  margin: 0;
  padding: 0;
  max-height: 28vh;
  overflow: auto;
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}
.list li {
  display: flex;
  gap: 0.55rem;
  align-items: flex-start;
}
.list label {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  cursor: pointer;
}
.excerpt {
  color: var(--p-text-muted-color, #6b7280);
  font-size: 0.82rem;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
</style>
