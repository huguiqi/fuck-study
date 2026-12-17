/**
 * 照片自动分题：vision LLM only（对齐 WN question-split 图片路径）。
 */
import { z } from 'zod'
import {
  MAX_SPLIT_ITEM_REGIONS,
  MAX_SPLIT_QUESTIONS,
  MIN_SPLIT_REGION_SIZE,
  type SplitDraftRegion,
  type WrongSplitQuestion,
  type WrongSplitResult
} from '../../shared/image-crop'
import { completeChat } from './client'
import { aiStatus } from './config'
import { SPLIT_IMAGE_SYSTEM, SPLIT_IMAGE_USER } from './split-prompt'

const rawRegion = z.object({
  x: z.coerce.number(),
  y: z.coerce.number(),
  w: z.coerce.number(),
  h: z.coerce.number()
})

const rawQuestion = z
  .object({
    label: z.union([z.string(), z.number()]).nullish(),
    text: z.string().nullish(),
    regions: z.array(z.unknown()).nullish(),
    hasFigure: z.boolean().nullish(),
    unclear: z.boolean().nullish(),
    partial: z.boolean().nullish()
  })
  .passthrough()

const rawResult = z.object({
  quality: z.string().nullish(),
  questions: z.array(z.unknown())
})

function stripThinkingTags(text: string): string {
  return text
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/<thinking>[\s\S]*?<\/thinking>/gi, '')
}

function salvageQuestions(text: string): unknown[] {
  const start = text.search(/"questions"\s*:\s*\[/)
  if (start === -1) return []
  const objects: unknown[] = []
  let index = text.indexOf('[', start) + 1
  let depth = 0
  let inString = false
  let escaped = false
  let objectStart = -1
  for (; index < text.length; index++) {
    const char = text[index]
    if (inString) {
      if (escaped) escaped = false
      else if (char === '\\') escaped = true
      else if (char === '"') inString = false
      continue
    }
    if (char === '"') inString = true
    else if (char === '{') {
      if (depth === 0) objectStart = index
      depth++
    } else if (char === '}') {
      depth--
      if (depth === 0 && objectStart !== -1) {
        try {
          objects.push(JSON.parse(text.slice(objectStart, index + 1)))
        } catch {
          // skip
        }
        objectStart = -1
      }
    } else if (char === ']' && depth === 0) break
  }
  return objects
}

function readJson(text: string): { value: z.infer<typeof rawResult>; truncated: boolean } {
  let body = stripThinkingTags(text)
  const block = body.match(/```(?:json)?\s*([\s\S]*?)```/)
  if (block) body = block[1]
  const start = body.indexOf('{')
  const end = body.lastIndexOf('}')
  if (start !== -1 && end > start) {
    try {
      const parsed = rawResult.safeParse(JSON.parse(body.slice(start, end + 1)))
      if (parsed.success) return { value: parsed.data, truncated: false }
    } catch {
      // salvage
    }
  }
  const salvaged = salvageQuestions(body)
  if (salvaged.length === 0) {
    throw new Error('AI_RESPONSE_ERROR: 分题结果无法解析')
  }
  return { value: { questions: salvaged }, truncated: true }
}

function cleanLabel(value: string | number | null | undefined): string | null {
  if (value === null || value === undefined) return null
  const label = String(value)
    .trim()
    .replace(/[.．、:：)）]+$/, '')
    .slice(0, 20)
  return label || null
}

function normalizeSplitRegion(raw: unknown): SplitDraftRegion | null {
  const parsed = rawRegion.safeParse(raw)
  if (!parsed.success) return null
  const { x, y, w, h } = parsed.data
  if (![x, y, w, h].every(Number.isFinite)) return null
  const left = Math.max(0, Math.min(1000, x))
  const top = Math.max(0, Math.min(1000, y))
  const right = Math.max(0, Math.min(1000, x + w))
  const bottom = Math.max(0, Math.min(1000, y + h))
  const width = (right - left) / 1000
  const height = (bottom - top) / 1000
  if (width < MIN_SPLIT_REGION_SIZE || height < MIN_SPLIT_REGION_SIZE) return null
  const round = (value: number) => Math.round(value * 10000) / 10000
  return { x: round(left / 1000), y: round(top / 1000), width: round(width), height: round(height) }
}

function stripDottedQuestionNumber(text: string): string {
  return text.replace(/^\s*\d{1,3}[.、．]\s*/, '')
}

function parseImageSplit(
  questions: unknown[],
  quality: string | null | undefined
): WrongSplitQuestion[] {
  const result: WrongSplitQuestion[] = []
  for (const entry of questions) {
    const parsed = rawQuestion.safeParse(entry)
    if (!parsed.success) continue
    const text = stripDottedQuestionNumber((parsed.data.text || '').trim()).slice(0, 4000)
    const regions = (parsed.data.regions || [])
      .map((region) => normalizeSplitRegion(region))
      .filter((region): region is SplitDraftRegion => region !== null)
      .slice(0, MAX_SPLIT_ITEM_REGIONS)
    if (!text && regions.length === 0) continue
    result.push({
      label: cleanLabel(parsed.data.label),
      text,
      regions,
      hasFigure: parsed.data.hasFigure === true,
      unclear: parsed.data.unclear === true,
      partial: parsed.data.partial === true,
      unlocated: regions.length === 0
    })
  }
  void quality
  return result
}

function ensureConfigured(userId?: number | null): void {
  const status = aiStatus(userId)
  if (!status.configured) {
    throw new Error(status.hint || 'AI 未配置')
  }
}

function mimeFromDataUrl(dataUrl: string): string {
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,/i)
  return match?.[1] || 'image/jpeg'
}

export async function splitWrongImage(input: {
  imageBase64: string
  userId?: number | null
}): Promise<WrongSplitResult> {
  ensureConfigured(input.userId)
  const raw = await completeChat({
    system: SPLIT_IMAGE_SYSTEM,
    user: SPLIT_IMAGE_USER,
    image: {
      base64: input.imageBase64,
      mimeType: mimeFromDataUrl(input.imageBase64)
    },
    userId: input.userId
  })
  const { value, truncated } = readJson(raw)
  const questions = parseImageSplit(value.questions, value.quality).slice(0, MAX_SPLIT_QUESTIONS)
  return {
    quality: value.quality?.trim() || null,
    questions,
    truncated
  }
}
