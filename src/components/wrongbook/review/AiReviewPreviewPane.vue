<template>
  <div class="preview-pane">
    <section class="card">
      <header class="card-head">
        <strong>{{ t.wrongbook.aiPreviewQuestion }}</strong>
        <div v-if="showOriginalToggle" class="media-tabs">
          <button
            type="button"
            class="media-tab"
            :class="{ active: showOriginal }"
            @click="showOriginal = true"
          >
            {{ t.wrongbook.aiPreviewOriginal }}
          </button>
          <button
            type="button"
            class="media-tab"
            :class="{ active: !showOriginal }"
            @click="showOriginal = false"
          >
            {{ t.wrongbook.aiPreviewFigure }}
          </button>
        </div>
      </header>
      <div class="card-body">
        <img
          v-if="showOriginal && draft?.originalImage"
          :src="draft.originalImage"
          alt=""
          class="original-img"
        >
        <QuestionFigure
          v-else-if="hasStemFigure"
          :svg="draft?.figureSvg"
          :image="draft?.figureImage"
          :upload-image="draft?.figureUploadImage"
          :source="draft?.figureSource"
          :scale="draft?.figureScale ?? undefined"
          :align="draft?.figureAlign ?? undefined"
        />
        <div v-if="stemHtml" class="md" v-html="stemHtml" />
        <p v-else-if="!draft?.originalImage && !hasStemFigure" class="empty">
          {{ t.wrongbook.aiPreviewEmpty }}
        </p>
      </div>
    </section>

    <section class="card">
      <header class="card-head"><strong>{{ t.wrongbook.aiPreviewAnswer }}</strong></header>
      <div class="card-body">
        <div v-if="answerHtml" class="md" v-html="answerHtml" />
        <p v-else class="empty">{{ t.wrongbook.aiPreviewEmpty }}</p>
      </div>
    </section>

    <section class="card">
      <header class="card-head">
        <strong>{{ t.wrongbook.aiPreviewWrongAnswer }}</strong>
        <span v-if="statusLabel" class="status-badge">{{ statusLabel }}</span>
      </header>
      <div class="card-body">
        <div v-if="wrongAnswerHtml" class="md" v-html="wrongAnswerHtml" />
        <p v-else class="empty">{{ t.wrongbook.aiPreviewEmpty }}</p>
      </div>
    </section>

    <section class="card">
      <header class="card-head"><strong>{{ t.wrongbook.aiPreviewAnalysis }}</strong></header>
      <div class="card-body">
        <AnalysisFigure v-if="draft?.analysisFigureSvg" :svg="draft.analysisFigureSvg" />
        <div v-if="analysisHtml" class="md" v-html="analysisHtml" />
        <p v-else-if="!draft?.analysisFigureSvg" class="empty">{{ t.wrongbook.aiPreviewEmpty }}</p>
      </div>
    </section>

    <section class="card">
      <header class="card-head"><strong>{{ t.wrongbook.aiPreviewMistakeAnalysis }}</strong></header>
      <div class="card-body">
        <div v-if="mistakeHtml" class="md" v-html="mistakeHtml" />
        <p v-else class="empty">{{ t.wrongbook.aiPreviewEmpty }}</p>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { t } from '@/i18n'
import AnalysisFigure from '@/components/question/AnalysisFigure.vue'
import QuestionFigure from '@/components/question/QuestionFigure.vue'
import { splitMathText } from '@/lib/latex-math'
import { renderKatexHtml } from '@/lib/render-katex'
import { getMistakeStatusLabel, type MistakeStatus } from '@shared/mistake-status'
import type { WrongBookAiDraft } from '@shared/types'

const props = defineProps<{
  stem: string
  answerText: string
  solution: string
  wrongAnswerText?: string
  mistakeAnalysis?: string
  mistakeStatus?: MistakeStatus
  draft?: WrongBookAiDraft | null
}>()

const showOriginal = ref(false)

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** 轻量 Markdown：标题 / 粗体 / 换行；只处理公式以外的文字 */
function renderMdPlain(text: string): string {
  return escapeHtml(text)
    .replace(/^######\s+(.+)$/gm, '<h6>$1</h6>')
    .replace(/^#####\s+(.+)$/gm, '<h5>$1</h5>')
    .replace(/^####\s+(.+)$/gm, '<h4>$1</h4>')
    .replace(/^###\s+(.+)$/gm, '<h3>$1</h3>')
    .replace(/^##\s+(.+)$/gm, '<h2>$1</h2>')
    .replace(/^#\s+(.+)$/gm, '<h1>$1</h1>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\n/g, '<br>')
}

/** 预览：先抽出 $ / $$ / \( \) / \[ \] 公式交给 KaTeX，再渲染其余 Markdown */
function renderMd(raw: string): string {
  const text = raw.trim()
  if (!text) return ''
  return splitMathText(text)
    .map((piece) =>
      piece.type === 'math' ? renderKatexHtml(piece.value, piece.displayMode) : renderMdPlain(piece.value)
    )
    .join('')
}

const stemHtml = computed(() => renderMd(props.stem))
const answerHtml = computed(() => renderMd(props.answerText))
const analysisHtml = computed(() => renderMd(props.solution))
const wrongAnswerHtml = computed(() => renderMd(props.wrongAnswerText ?? ''))
const mistakeHtml = computed(() => renderMd(props.mistakeAnalysis ?? ''))
const statusLabel = computed(() =>
  props.mistakeStatus ? getMistakeStatusLabel(props.mistakeStatus) : ''
)

const hasStemFigure = computed(() => {
  const draft = props.draft
  if (!draft) return false
  return Boolean(
    draft.hasFigure || draft.figureSvg || draft.figureImage || draft.figureUploadImage
  )
})

const showOriginalToggle = computed(
  () => Boolean(props.draft?.originalImage) && hasStemFigure.value
)

watch(
  () => [props.draft?.originalImage, hasStemFigure.value] as const,
  ([original, figure]) => {
    // 有配图默认看配图；仅有原图时显示原图
    showOriginal.value = Boolean(original) && !figure
  },
  { immediate: true }
)
</script>

<style scoped>
.preview-pane {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.card {
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--bg-sunken);
  overflow: hidden;
}

.card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 12px;
  border-bottom: 1px solid var(--line);
  font-size: 13px;
}

.status-badge {
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--ink-faint) 18%, transparent);
  color: var(--ink-soft);
}

.card-body {
  padding: 12px;
  font-size: 13.5px;
  line-height: 1.65;
  color: var(--ink);
  min-height: 64px;
}

.media-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.media-tab {
  border: 1px solid var(--line);
  background: transparent;
  color: var(--ink-faint);
  border-radius: 999px;
  padding: 2px 8px;
  font-size: 11.5px;
  cursor: pointer;
}

.media-tab.active {
  color: var(--ink);
  border-color: var(--line-strong);
  background: var(--bg-raised);
}

.original-img {
  max-width: 100%;
  max-height: 220px;
  object-fit: contain;
  border-radius: 8px;
  display: block;
  margin-bottom: 10px;
}

.md :deep(h1),
.md :deep(h2),
.md :deep(h3),
.md :deep(h4) {
  margin: 0 0 8px;
  font-size: 15px;
}

.md :deep(.katex-display) {
  margin: 0.55em 0;
  overflow-x: auto;
}

.empty {
  margin: 0;
  color: var(--ink-faint);
}
</style>
