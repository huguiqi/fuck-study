<template>
  <!-- 兼容旧路径：产品文案统一为「知识点」，实现见 KnowledgePointsInput -->
  <KnowledgePointsInput
    v-model="model"
    :options="options"
    :label="label"
    :placeholder="placeholder"
    :hint="hint"
    :show-label="showLabel"
    :show-ai-button="showAiButton"
    :ai-busy="aiBusy"
    :ai-disabled="aiDisabled"
    :ai-button-label="aiButtonLabel"
    :ai-busy-label="aiBusyLabel"
    :disabled="disabled"
    @ai-suggest="emit('aiSuggest')"
  />
</template>

<script setup lang="ts">
import KnowledgePointsInput from '@/components/knowledge/KnowledgePointsInput.vue'

const model = defineModel<string[]>({ required: true })

withDefaults(
  defineProps<{
    options?: string[]
    label?: string
    placeholder?: string
    hint?: string
    showLabel?: boolean
    showAiButton?: boolean
    aiBusy?: boolean
    aiDisabled?: boolean
    aiButtonLabel?: string
    aiBusyLabel?: string
    disabled?: boolean
  }>(),
  {
    options: () => [],
    showLabel: true,
    showAiButton: false,
    aiBusy: false,
    aiDisabled: false,
    disabled: false
  }
)

const emit = defineEmits<{
  aiSuggest: []
}>()
</script>
