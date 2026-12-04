/**
 * 题目媒体层：大图落 userData/question-media/<questionId>/，列存 file: 令牌或短 SVG TEXT。
 * 语义对齐 wrong-notebook ErrorItem 图字段；物理存储适配 Electron + SQLite。
 */
import { app } from 'electron'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const QUESTION_MEDIA_KINDS = [
  'original_image',
  'figure_image',
  'figure_upload_image',
  'figure_svg',
  'analysis_figure_svg'
] as const

export type QuestionMediaKind = (typeof QUESTION_MEDIA_KINDS)[number]

const FILE_PREFIX = 'file:'
/** 小于此长度的 SVG 可直接进 TEXT 列，避免碎文件 */
const INLINE_SVG_MAX = 64 * 1024

const KIND_BASENAME: Record<QuestionMediaKind, string> = {
  original_image: 'original',
  figure_image: 'figure-image',
  figure_upload_image: 'figure-upload',
  figure_svg: 'figure',
  analysis_figure_svg: 'analysis-figure'
}

export function isQuestionMediaKind(value: unknown): value is QuestionMediaKind {
  return typeof value === 'string' && (QUESTION_MEDIA_KINDS as readonly string[]).includes(value)
}

export function questionMediaRoot(): string {
  return join(app.getPath('userData'), 'question-media')
}

export function questionMediaDir(questionId: number): string {
  return join(questionMediaRoot(), String(questionId))
}

function ensureDir(questionId: number): string {
  const dir = questionMediaDir(questionId)
  mkdirSync(dir, { recursive: true })
  return dir
}

function extFromMime(mime: string): string {
  const lower = mime.toLowerCase()
  if (lower.includes('jpeg') || lower.includes('jpg')) return 'jpg'
  if (lower.includes('webp')) return 'webp'
  if (lower.includes('gif')) return 'gif'
  if (lower.includes('svg')) return 'svg'
  return 'png'
}

function mimeFromExt(ext: string): string {
  switch (ext.toLowerCase()) {
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg'
    case 'webp':
      return 'image/webp'
    case 'gif':
      return 'image/gif'
    case 'svg':
      return 'image/svg+xml'
    default:
      return 'image/png'
  }
}

function parseDataUrl(value: string): { mime: string; buffer: Buffer } | null {
  const match = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(value)
  if (!match) return null
  const mime = (match[1] || 'application/octet-stream').trim()
  const isBase64 = Boolean(match[2])
  const payload = match[3] ?? ''
  const buffer = isBase64 ? Buffer.from(payload, 'base64') : Buffer.from(decodeURIComponent(payload), 'utf8')
  return { mime, buffer }
}

function isSvgMarkup(value: string): boolean {
  const trimmed = value.trim()
  return trimmed.startsWith('<svg') || trimmed.startsWith('<?xml')
}

function isFileToken(value: string): boolean {
  return value.startsWith(FILE_PREFIX)
}

function fileToken(filename: string): string {
  return `${FILE_PREFIX}${filename}`
}

function filenameFromToken(token: string): string {
  return token.slice(FILE_PREFIX.length)
}

/** 列值 → 可渲染 data URL / SVG 原文；缺失返回 null */
export function readQuestionMedia(
  questionId: number,
  columnValue: string | null | undefined
): string | null {
  if (!columnValue) return null
  const value = columnValue.trim()
  if (!value) return null

  if (value.startsWith('data:')) return value
  if (isSvgMarkup(value)) return value

  if (isFileToken(value) || (!value.includes('/') && !value.includes('\\'))) {
    const filename = isFileToken(value) ? filenameFromToken(value) : value
    if (!filename || filename.includes('..')) return null
    const path = join(questionMediaDir(questionId), filename)
    if (!existsSync(path)) return null
    const buffer = readFileSync(path)
    const ext = filename.includes('.') ? filename.slice(filename.lastIndexOf('.') + 1) : 'png'
    if (ext.toLowerCase() === 'svg') {
      return buffer.toString('utf8')
    }
    return `data:${mimeFromExt(ext)};base64,${buffer.toString('base64')}`
  }

  return value
}

/**
 * 将 data URL / SVG 写入磁盘（大图）或返回可内联的 TEXT。
 * 空值清理该 kind 常见文件名后返回 null。
 */
export function writeQuestionMedia(
  questionId: number,
  kind: QuestionMediaKind,
  value: string | null | undefined
): string | null {
  if (value == null || !String(value).trim()) {
    clearKindFiles(questionId, kind)
    return null
  }

  const raw = String(value).trim()
  const dir = ensureDir(questionId)
  const base = KIND_BASENAME[kind]

  if (raw.startsWith('data:')) {
    const parsed = parseDataUrl(raw)
    if (!parsed) return null
    const ext = extFromMime(parsed.mime)
    const filename = `${base}.${ext}`
    clearKindFiles(questionId, kind)
    writeFileSync(join(dir, filename), parsed.buffer)
    return fileToken(filename)
  }

  if (isSvgMarkup(raw) || kind === 'figure_svg' || kind === 'analysis_figure_svg') {
    if (raw.length <= INLINE_SVG_MAX) {
      clearKindFiles(questionId, kind)
      return raw
    }
    const filename = `${base}.svg`
    clearKindFiles(questionId, kind)
    writeFileSync(join(dir, filename), raw, 'utf8')
    return fileToken(filename)
  }

  // 已是 file: 令牌则原样保留（同一题目内复用）
  if (isFileToken(raw)) return raw

  return raw
}

function clearKindFiles(questionId: number, kind: QuestionMediaKind): void {
  const dir = questionMediaDir(questionId)
  if (!existsSync(dir)) return
  const base = KIND_BASENAME[kind]
  for (const ext of ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg']) {
    const path = join(dir, `${base}.${ext}`)
    if (existsSync(path)) {
      try {
        rmSync(path)
      } catch {
        // ignore
      }
    }
  }
}

export function deleteQuestionMediaDir(questionId: number): void {
  const dir = questionMediaDir(questionId)
  if (!existsSync(dir)) return
  try {
    rmSync(dir, { recursive: true, force: true })
  } catch {
    // ignore
  }
}

/** IPC：按题 + kind 读出可渲染内容 */
export function serveQuestionMedia(
  questionId: number,
  kind: QuestionMediaKind,
  columnValue: string | null | undefined
): string | null {
  return readQuestionMedia(questionId, columnValue)
}
