<template>
  <figure v-if="src" class="question-figure" :class="alignClass">
    <img
      :src="src"
      alt="题目配图"
      class="question-figure__img"
      :style="imgStyle"
    />
  </figure>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import {
  normalizeFigureAlign,
  normalizeFigureScale,
  normalizeFigureSource,
  type FigureAlign
} from '@shared/figure-scale'
import { figureSvgToDataUri } from '@shared/figure-svg'

const props = defineProps<{
  svg?: string | null
  image?: string | null
  uploadImage?: string | null
  source?: string | null
  scale?: number
  align?: FigureAlign | string | null
}>()

const effectiveSource = computed(() =>
  normalizeFigureSource(props.source, {
    svg: props.svg,
    image: props.image,
    upload: props.uploadImage
  })
)

const src = computed(() => {
  const source = effectiveSource.value
  if (source === 'upload') return props.uploadImage || null
  if (source === 'image') return props.image || null
  if (props.svg) {
    return props.svg.trim().startsWith('data:') ? props.svg : figureSvgToDataUri(props.svg)
  }
  return props.image || props.uploadImage || null
})

const figureScale = computed(() => normalizeFigureScale(props.scale))
const figureAlign = computed(() => normalizeFigureAlign(props.align))

const alignClass = computed(() => `is-${figureAlign.value}`)

const imgStyle = computed(() => {
  const scale = figureScale.value
  return {
    maxHeight: '360px',
    zoom: String(scale / 100),
    maxWidth: `${Math.min(scale, 100)}%`
  }
})
</script>

<style scoped>
.question-figure {
  margin: 12px 0;
}

.question-figure__img {
  display: block;
  height: auto;
  max-width: 100%;
  border-radius: 4px;
  border: 1px solid var(--p-content-border-color, #e5e7eb);
  background: #fff;
  padding: 8px;
}

.is-left .question-figure__img {
  margin-left: 0;
  margin-right: auto;
}

.is-center .question-figure__img {
  margin-left: auto;
  margin-right: auto;
}

.is-right .question-figure__img {
  margin-left: auto;
  margin-right: 0;
}
</style>
