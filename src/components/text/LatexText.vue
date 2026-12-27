<template>
  <span class="latex-text" v-html="html"></span>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { splitMathText } from '@/lib/latex-math'
import { normalizeLatexSource, renderKatexHtml } from '@/lib/render-katex'

const props = defineProps<{ text: string }>()

const fractionPattern = /(?<![\d/])(\d{1,4})\s*\/\s*(\d{1,4})(?![\d/])/g

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function renderPlain(value: string): string {
  return escapeHtml(normalizeLatexSource(value))
    .replace(
      fractionPattern,
      '<span class="frac"><span class="frac-num">$1</span><span class="frac-den">$2</span></span>'
    )
    .replace(/\\textbf\{([^{}]*)\}/g, '<strong>$1</strong>')
    .replace(/\\#/g, '#')
    .replace(/\\_/g, '_')
    .replace(/\\textsuperscript\{([^{}]*)\}/g, '<sup>$1</sup>')
    .replace(/\\uline\{([^{}]*)\}/g, '<span class="latex-underline">$1</span>')
    .replace(/\\ldots(?![a-zA-Z])/g, '…')
    .replace(/\\textless(?![a-zA-Z])/g, '&#60;')
    .replace(/\\textgreater(?![a-zA-Z])/g, '&#62;')
    .replace(/\\textasciitilde(?![a-zA-Z])/g, '&#126;')
    .replace(/\\textquotesingle(?![a-zA-Z])/g, '&#39;')
    .replace(/~/g, '&nbsp;')
    .replace(/([\u31c0-\u31e3])/g, '<span class="stroke-glyph-inline">$1</span>')
}

const html = computed<string>(() => {
  return splitMathText(props.text ?? '')
    .map((piece) =>
      piece.type === 'math' ? renderKatexHtml(piece.value, piece.displayMode) : renderPlain(piece.value)
    )
    .join('')
})
</script>

<style scoped>
.latex-text {
  white-space: pre-wrap;
  word-break: break-word;
}

.latex-text :deep(.stroke-glyph-inline) {
  font-size: 1.45em;
  line-height: 1;
  vertical-align: -0.06em;
}

.latex-text :deep(.latex-underline) {
  padding: 0 0.1em;
  border-bottom: 1px solid currentColor;
}

.latex-text :deep(.frac) {
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  vertical-align: middle;
  height: 2.3em;
  margin: 0 0.16em;
  font-size: 0.92em;
  line-height: 1;
  white-space: nowrap;
}

.latex-text :deep(.frac-num),
.latex-text :deep(.frac-den) {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 1.15em;
  padding: 0 0.18em;
  line-height: 1;
}

.latex-text :deep(.frac-num) {
  padding-bottom: 0.08em;
}

.latex-text :deep(.frac-den) {
  border-top: 1px solid currentColor;
  padding-top: 0.12em;
}
</style>
