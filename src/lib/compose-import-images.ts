/**
 * 渲染进程：将 WrongImportDraft.images[] 纵向合成为 originalImage data URL。
 */
import {
  composeOriginalFromDataUrls,
  createCanvasRenderer
} from '@shared/question-images'
import type { QuestionMediaPayload } from '@shared/types'

export async function buildMediaFromImportDraft(draft: {
  images?: { dataUrl: string; alt?: string }[]
  figureSvg?: string
  figureImage?: string
  figureSource?: 'svg' | 'image' | 'upload'
}): Promise<QuestionMediaPayload | null> {
  const media: QuestionMediaPayload = {}
  const urls = (draft.images ?? []).map((item) => item.dataUrl).filter(Boolean)
  if (urls.length > 0) {
    try {
      media.originalImage = await composeOriginalFromDataUrls(urls, createCanvasRenderer())
    } catch {
      media.originalImage = urls[0] ?? null
    }
  }
  if (draft.figureSvg) media.figureSvg = draft.figureSvg
  if (draft.figureImage) media.figureImage = draft.figureImage
  if (draft.figureSource) media.figureSource = draft.figureSource
  media.hasFigure = Boolean(draft.figureSvg || draft.figureImage)

  if (
    !media.originalImage &&
    !media.figureSvg &&
    !media.figureImage &&
    !media.hasFigure
  ) {
    return null
  }
  return media
}
