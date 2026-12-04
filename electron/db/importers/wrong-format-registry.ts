/**
 * Wrong-book import format registry.
 *
 * U3 owns: xlsx, docx
 * U2 leave-adapters: csv, md — register parsers here when landing; do not fork IPC.
 * JSON stays in shared/wrong-question-format.ts
 */
import type { WrongImportFileFormat } from '../../../shared/wrong-import-contract'
import type { WrongImportParseResult } from '../../../shared/wrong-question-format'
import { parseWrongImportJson } from '../../../shared/wrong-question-format'
import { parseWrongDocx } from './wrong-docx'
import { parseWrongXlsx } from './wrong-xlsx'

export type WrongImportParser = (input: {
  raw?: string
  buffer?: Buffer
  fileName: string
}) => Promise<WrongImportParseResult> | WrongImportParseResult

const parsers: Partial<Record<WrongImportFileFormat, WrongImportParser>> = {
  json: ({ raw }) => {
    if (!raw?.trim()) throw new Error('文件内容为空')
    return parseWrongImportJson(raw)
  },
  xlsx: ({ buffer }) => {
    if (!buffer?.length) throw new Error('XLSX 文件为空')
    return parseWrongXlsx(buffer)
  },
  docx: ({ buffer }) => {
    if (!buffer?.length) throw new Error('DOCX 文件为空')
    return parseWrongDocx(buffer)
  }
  // U2 merge: csv / md → register here
  // csv: ({ raw }) => parseWrongCsv(raw),
  // md: ({ raw }) => parseWrongMarkdown(raw),
}

export function registerWrongImportParser(
  format: WrongImportFileFormat,
  parser: WrongImportParser
): void {
  parsers[format] = parser
}

export function getWrongImportParser(format: WrongImportFileFormat): WrongImportParser {
  const parser = parsers[format]
  if (!parser) {
    if (format === 'csv' || format === 'md') {
      throw new Error(`${format.toUpperCase()} 导入尚未接入（等待 U2 注册解析器）`)
    }
    throw new Error(`不支持的导入格式：${format}`)
  }
  return parser
}

export async function parseWrongImportByFormat(
  format: WrongImportFileFormat,
  input: { raw?: string; buffer?: Buffer; fileName: string }
): Promise<WrongImportParseResult> {
  return getWrongImportParser(format)(input)
}
