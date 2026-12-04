<template>
  <div class="preview-pane">
    <section class="card">
      <header class="card-head">
        <strong>{{ t.wrongbook.aiPreviewQuestion }}</strong>
        <div v-if="mediaTabs.length" class="media-tabs">
          <button
            v-for="tab in mediaTabs"
            :key="tab.id"
            type="button"
            class="media-tab"
            :class="{ active: mediaTab === tab.id }"
            @click="mediaTab = tab.id"
          >
            {{ tab.label }}
          </button>
        </div>
      </header>
      <div class="card-body">
        <div v-if="activeMedia" class="media">
          <img
            v-if="activeMedia.kind === 'image'"
            :src="activeMedia.src"
            alt=""
            class="media-img"
          >
          <div
            v-else
            class="media-svg"
            v-html="activeMedia.svg"
          />
        </div>
        <div v-if="stemHtml" class="md" v-html="stemHtml" />
        <p v-else-if="!activeMedia" class="empty">{{ t.wrongbook.aiPreviewEmpty }}</p>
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
      <header class="card-head"><strong>{{ t.wrongbook.aiPreviewAnalysis }}</strong></header>
      <div class="card-body">
        <div v-if="analysisHtml" class="md" v-html="analysisHtml" />
        <p v-else class="empty">{{ t.wrongbook.aiPreviewEmpty }}</p>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { t } from '@/i18n'
import type { FigureSource, WrongBookAiDraft } from '@shared/types'

const props = defineProps<{
  stem: string
  answerText: string
  solution: string
  draft?: WrongBookAiDraft | null
}>()

type MediaTabId = 'original' | 'figure' | 'analysisFigure'

const mediaTab = ref<MediaTabId>('original')

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** 轻量 Markdown：标题 / 粗体 / 换行；足够校验预览 */
function renderMd(raw: string): string {
  const text = raw.trim()
  if (!text) return ''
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

const stemHtml = computed(() => renderMd(props.stem))
const answerHtml = computed(() => renderMd(props.answerText))
const analysisHtml = computed(() => renderMd(props.solution))

function resolveFigureSrc(draft: WrongBookAiDraft): { kind: 'image' | 'svg'; src?: string; svg?: string } | null {
  const source: FigureSource = draft.figureSource || 'svg'
  const upload = draft.figureUploadImage
  const image = draft.figureImage
  const svg = draft.figureSvg
  if (source === 'upload' && upload) return { kind: 'image', src: upload }
  if (source === 'image' && image) return { kind: 'image', src: image }
  if (svg) return { kind: 'svg', svg }
  if (image) return { kind: 'image', src: image }
  if (upload) return { kind: 'image', src: upload }
  return null
}

const mediaTabs = computed(() => {
  const draft = props.draft
  if (!draft) return [] as { id: MediaTabId; label: string }[]
  const tabs: { id: MediaTabId; label: string }[] = []
  if (draft.originalImageUrl) tabs.push({ id: 'original', label: t.wrongbook.aiPreviewOriginal })
  if (draft.hasFigure || draft.figureSvg || draft.figureImage || draft.figureUploadImage) {
    tabs.push({ id: 'figure', label: t.wrongbook.aiPreviewFigure })
  }
  if (draft.analysisFigureSvg) {
    tabs.push({ id: 'analysisFigure', label: t.wrongbook.aiPreviewAnalysisFigure })
  }
  return tabs
})

watch(
  mediaTabs,
  (tabs) => {
    if (!tabs.some((tab) => tab.id === mediaTab.value)) {
      mediaTab.value = tabs[0]?.id ?? 'original'
    }
  },
  { immediate: true }
)

const activeMedia = computed(() => {
  const draft = props.draft
  if (!draft) return null
  if (mediaTab.value === 'original' && draft.originalImageUrl) {
    return { kind: 'image' as const, src: draft.originalImageUrl }
  }
  if (mediaTab.value === 'figure') return resolveFigureSrc(draft)
  if (mediaTab.value === 'analysisFigure' && draft.analysisFigureSvg) {
    return { kind: 'svg' as const, svg: draft.analysisFigureSvg }
  }
  return null
})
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

.media {
  margin-bottom: 10px;
}

.media-img {
  max-width: 100%;
  max-height: 220px;
  object-fit: contain;
  border-radius: 8px;
  display: block;
}

.media-svg :deep(svg) {
  max-width: 100%;
  height: auto;
}

.md :deep(h1),
.md :deep(h2),
.md :deep(h3),
.md :deep(h4) {
  margin: 0 0 8px;
  font-size: 15px;
}

.empty {
  margin: 0;
  color: var(--ink-faint);
}
</style>
