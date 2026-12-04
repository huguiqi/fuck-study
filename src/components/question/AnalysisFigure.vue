<template>
  <figure v-if="src" class="analysis-figure">
    <img :src="src" alt="解析配图" class="analysis-figure__img" />
  </figure>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { figureSvgToDataUri } from '@shared/figure-svg'

const props = defineProps<{
  svg?: string | null
}>()

const src = computed(() => {
  if (!props.svg) return null
  const value = props.svg.trim()
  if (!value) return null
  if (value.startsWith('data:')) return value
  return figureSvgToDataUri(value)
})
</script>

<style scoped>
.analysis-figure {
  margin: 12px 0;
}

.analysis-figure__img {
  display: block;
  margin: 0 auto;
  height: auto;
  max-width: 100%;
  max-height: 360px;
  border-radius: 4px;
  border: 1px solid var(--p-content-border-color, #e5e7eb);
  background: #fff;
  padding: 8px;
}
</style>
