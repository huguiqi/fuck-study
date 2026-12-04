/**
 * 错题导入统一调度：JSON 仍走 parseWrongImportJson（v1 / 数组兼容不回归）；
 * CSV / Markdown 另路；xlsx/docx 留给 U3。
 */

import { parseWrongImportCsv } from './wrong-import-csv'
import { parseWrongImportMarkdown } from './wrong-import-md'
import {
  parseWrongImportJson,
  type WrongImportFormatHint,
  type WrongImportParseResult
} from './wrong-question-format'

function extensionOf(fileName: string): string {
  const match = fileName.toLowerCase().match(/(\.[a-z0-9]+)$/)
  return match?.[1] ?? ''
}

/**
 * 嗅探导入格式。显式 format 优先；否则按扩展名；再按内容猜测。
 * JSON 判定保守：扩展名 .json，或内容以 { / [ 开头且可 JSON.parse。
 */
export function detectWrongImportFormat(
  raw: string,
  fileName = '',
  format?: WrongImportFormatHint | null
): WrongImportFormatHint {
  if (format === 'xlsx' || format === 'docx') return format
  if (format === 'json' || format === 'csv' || format === 'md') return format

  const ext = extensionOf(fileName)
  if (ext === '.json') return 'json'
  if (ext === '.csv') return 'csv'
  if (ext === '.md' || ext === '.markdown' || ext === '.txt') return 'md'
  if (ext === '.xlsx' || ext === '.xls') return 'xlsx'
  if (ext === '.docx' || ext === '.doc') return 'docx'

  const trimmed = raw.replace(/^\uFEFF/, '').trim()
  if (!trimmed) return 'json'

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      JSON.parse(trimmed)
      return 'json'
    } catch {
      // fall through
    }
  }

  const firstLine = trimmed.split(/\r?\n/, 1)[0] ?? ''
  if (
    /[,;\t]/.test(firstLine) &&
    /(题干|题目|stem|text|question)/i.test(firstLine.replace(/\s/g, ''))
  ) {
    return 'csv'
  }

  if (
    /^#{1,6}\s/m.test(trimmed) ||
    /(?:^|\n)(?:-{3,}|\*{3,})(?:\n|$)/.test(trimmed) ||
    /^(?:【\s*答案\s*】|答案\s*[:：])/m.test(trimmed)
  ) {
    return 'md'
  }

  return 'json'
}

/** 统一入口：JSON 保持原 parseWrongImportJson 行为 */
export function parseWrongImport(
  raw: string,
  options: { fileName?: string; format?: WrongImportFormatHint | null } = {}
): WrongImportParseResult {
  const kind = detectWrongImportFormat(raw, options.fileName ?? '', options.format)
  if (kind === 'json') return parseWrongImportJson(raw)
  if (kind === 'csv') return parseWrongImportCsv(raw)
  if (kind === 'md') return parseWrongImportMarkdown(raw)
  if (kind === 'xlsx') throw new Error('XLSX 导入尚未支持（U3）')
  throw new Error('DOCX 导入尚未支持（U3）')
}
