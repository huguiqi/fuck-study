<template>
  <div class="kp-wrap">
    <div v-if="showLabel || showAiButton" class="kp-head">
      <label v-if="showLabel" class="label">{{ labelText }}</label>
      <Button
        v-if="showAiButton"
        type="button"
        class="ai-btn"
        size="small"
        outlined
        icon="pi pi-sparkles"
        :label="aiBusy ? aiBusyLabel : aiButtonLabel"
        :loading="aiBusy"
        :disabled="aiDisabled || aiBusy"
        @click="emit('aiSuggest')"
      />
    </div>
    <div class="kp-field">
      <div class="kp-box" @click="focusInput">
        <span v-for="tag in model" :key="tag" class="kp-item">
          {{ tag }}
          <button type="button" class="kp-x" :aria-label="`remove ${tag}`" @click.stop="remove(tag)">
            ×
          </button>
        </span>
        <input
          ref="inputRef"
          v-model="query"
          class="kp-input"
          :placeholder="model.length ? '' : placeholderText"
          :disabled="disabled"
          @keydown="onKeydown"
          @input="open = true"
          @focus="open = true"
          @blur="onBlur"
        >
      </div>
      <ul v-if="open && suggestions.length" class="suggest">
        <li
          v-for="(item, index) in suggestions"
          :key="item"
          :class="{ active: index === active }"
          @mousedown.prevent="add(item)"
        >
          {{ item }}
        </li>
      </ul>
    </div>
    <p v-if="hintText" class="hint">{{ hintText }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import Button from 'primevue/button'
import { t } from '@/i18n'

const model = defineModel<string[]>({ required: true })

const props = withDefaults(
  defineProps<{
    /** 知识点树扁平名，用于建议 */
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

const query = ref('')
const open = ref(false)
const active = ref(0)
const inputRef = ref<HTMLInputElement | null>(null)

const labelText = computed(() => props.label ?? t.wrongbook.aiChipsLabel)
const placeholderText = computed(() => props.placeholder ?? t.wrongbook.aiChipsPlaceholder)
const hintText = computed(() => props.hint ?? t.wrongbook.aiChipsHint)
const aiButtonLabel = computed(() => props.aiButtonLabel ?? t.wrongbook.aiSuggestTags)
const aiBusyLabel = computed(() => props.aiBusyLabel ?? t.wrongbook.aiSuggestTagsRunning)

const suggestions = computed(() => {
  const q = query.value.trim().toLowerCase()
  const pool = (props.options ?? []).filter((name) => !model.value.includes(name))
  if (!q) return pool.slice(0, 8)
  return pool.filter((name) => name.toLowerCase().includes(q)).slice(0, 8)
})

watch(suggestions, () => {
  active.value = 0
})

function focusInput(): void {
  if (props.disabled) return
  inputRef.value?.focus()
}

function add(raw: string): void {
  const tag = raw.trim()
  if (!tag || model.value.includes(tag)) {
    query.value = ''
    return
  }
  model.value = [...model.value, tag]
  query.value = ''
  open.value = false
}

function remove(tag: string): void {
  model.value = model.value.filter((item) => item !== tag)
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Enter') {
    event.preventDefault()
    if (suggestions.value[active.value]) add(suggestions.value[active.value])
    else if (query.value.trim()) add(query.value)
    return
  }
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    active.value = Math.min(active.value + 1, Math.max(0, suggestions.value.length - 1))
    return
  }
  if (event.key === 'ArrowUp') {
    event.preventDefault()
    active.value = Math.max(active.value - 1, 0)
    return
  }
  if (event.key === 'Backspace' && !query.value && model.value.length) {
    remove(model.value[model.value.length - 1])
  }
  if (event.key === 'Escape') open.value = false
}

function onBlur(): void {
  window.setTimeout(() => {
    open.value = false
  }, 120)
}
</script>

<style scoped>
.kp-wrap {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.kp-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.label {
  font-size: 13px;
  color: var(--ink-soft);
}

.ai-btn {
  flex-shrink: 0;
}

.kp-field {
  position: relative;
}

.kp-box {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
  min-height: 42px;
  padding: 6px 8px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--bg-sunken);
  cursor: text;
}

.kp-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 8px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--ink-faint) 18%, transparent);
  font-size: 12.5px;
  color: var(--ink);
}

.kp-x {
  border: 0;
  background: transparent;
  color: var(--ink-faint);
  cursor: pointer;
  font-size: 14px;
  line-height: 1;
  padding: 0 2px;
}

.kp-input {
  flex: 1;
  min-width: 120px;
  border: 0;
  outline: none;
  background: transparent;
  color: var(--ink);
  font-size: 13px;
}

.suggest {
  position: absolute;
  z-index: 40;
  left: 0;
  right: 0;
  top: calc(100% + 4px);
  margin: 0;
  padding: 4px;
  list-style: none;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--bg-raised);
  box-shadow: 0 8px 24px color-mix(in srgb, #000 18%, transparent);
  max-height: 180px;
  overflow: auto;
}

.suggest li {
  padding: 6px 8px;
  border-radius: 6px;
  font-size: 13px;
  cursor: pointer;
}

.suggest li.active,
.suggest li:hover {
  background: var(--accent-soft);
}

.hint {
  margin: 0;
  font-size: 12px;
  color: var(--ink-faint);
  line-height: 1.5;
}
</style>
