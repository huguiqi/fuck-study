/**
 * 识图后配图流水线：parseFigureBox → 裁剪 → SVG 重绘 → sanitize；
 * 以及解析配图 analysisFigureSvg 生成钩子。对齐 wrong-notebook redrawAnalyzedFigure。
 */

import { completeChat } from './client'
import { parseFigureBox, type FigureBox } from './figure-box'
import { prepareFigureImage } from './figure-image'
import { sanitizeFigureSvg } from './figure-svg'
import { generateAnalysisFigureRequest, generateFigureRequest } from './prompts'
import { extractTag } from './response-parser'

export interface FigureAssets {
  hasFigure: boolean
  figureSvg: string | null
  figureImage: string | null
  figureSource: 'svg' | 'image' | 'upload'
}

export interface AnalysisFigureResult {
  analysisFigureSvg: string | null
}

function parseHasFigureFlag(raw: string | null | undefined): boolean {
  return raw?.trim().toLowerCase() === 'true'
}

/**
 * 识别完成后重绘配图。失败时尽量保留裁剪原图，不影响文字识别结果。
 */
export async function redrawAnalyzedFigure(input: {
  hasFigureRaw: string | null | undefined
  figureBoxRaw: string | null | undefined
  imageBase64: string
  mimeType: string
  questionText: string
  userId?: number | null
}): Promise<FigureAssets> {
  const hasFigure = parseHasFigureFlag(input.hasFigureRaw)
  if (!hasFigure) {
    return { hasFigure: false, figureSvg: null, figureImage: null, figureSource: 'svg' }
  }

  const box: FigureBox | null = parseFigureBox(input.figureBoxRaw)
  const prepared = await prepareFigureImage(input.imageBase64, input.mimeType, box)
  const figureImage = prepared.cropped
    ? `data:image/png;base64,${prepared.base64}`
    : null

  try {
    const canvas =
      prepared.width && prepared.height
        ? { width: prepared.width, height: prepared.height, cropped: prepared.cropped }
        : null
    const prompt = generateFigureRequest(input.questionText, canvas)
    const text = await completeChat({
      system: prompt.system,
      user: prompt.user,
      image: { base64: prepared.base64, mimeType: prepared.mimeType },
      userId: input.userId
    })
    const redrawHasFigure = parseHasFigureFlag(extractTag(text, 'has_figure'))
    const svg = sanitizeFigureSvg(extractTag(text, 'figure_svg'))
    if (redrawHasFigure && svg) {
      return {
        hasFigure: true,
        figureSvg: svg,
        figureImage,
        figureSource: 'svg'
      }
    }
  } catch {
    // 重绘失败：保留裁剪图，校对页可重试
  }

  return {
    hasFigure: true,
    figureSvg: null,
    figureImage,
    figureSource: figureImage ? 'image' : 'svg'
  }
}

/**
 * 为解析生成辅助配图。解析无需图或失败时返回 null（不得替代题干配图层）。
 */
export async function generateAnalysisFigureSvg(input: {
  questionText: string
  analysis: string
  figureSvg?: string | null
  userId?: number | null
}): Promise<AnalysisFigureResult> {
  const questionText = input.questionText.trim()
  const analysis = input.analysis.trim()
  if (!questionText || !analysis) return { analysisFigureSvg: null }

  try {
    const prompt = generateAnalysisFigureRequest(questionText, analysis, input.figureSvg)
    const text = await completeChat({
      system: prompt.system,
      user: prompt.user,
      userId: input.userId
    })
    const needsFigure = parseHasFigureFlag(extractTag(text, 'analysis_has_figure'))
    if (!needsFigure) return { analysisFigureSvg: null }
    const svg = sanitizeFigureSvg(extractTag(text, 'analysis_figure_svg'))
    return { analysisFigureSvg: svg }
  } catch {
    return { analysisFigureSvg: null }
  }
}
