/**
 * Wrong-book import format registry.
 *
 * JSON stays in shared/wrong-question-format.ts (wrong-notebook-questions v1).
 * U2: csv / md · U3: xlsx / docx — all register here; do not fork IPC.
 */
import type { WrongImportFileFormat } from '../../../shared/wrong-import-contract'
import type { WrongImportParseResult } from '../../../shared/wrong-question-format'
import { parseWrongImportJson } from '../../../shared/wrong-question-format'
import { parseWrongImportCsv } from '../../../shared/wrong-import-csv'
import { parseWrongImportMarkdown } from '../../../shared/wrong-import-md'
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
  csv: ({ raw }) => {
    if (!raw?.trim()) throw new Error('文件内容为空')
    return parseWrongImportCsv(raw)
  },
  md: ({ raw }) => {
    if (!raw?.trim()) throw new Error('文件内容为空')
    return parseWrongImportMarkdown(raw)
  },
  xlsx: ({ buffer }) => {
    if (!buffer?.length) throw new Error('XLSX 文件为空')
    return parseWrongXlsx(buffer)
  },
  docx: ({ buffer }) => {
    if (!buffer?.length) throw new Error('DOCX 文件为空')
    return parseWrongDocx(buffer)
  }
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
