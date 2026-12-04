/**
 * XLSX → WrongImportDraft[] (Electron main).
 * Uses read-excel-file/node (ESM — dynamic import for Electron main).
 */
import {
  MAX_WRONG_IMPORT_QUESTIONS,
  type WrongImportDraft,
  type WrongImportParseResult
} from '../../../shared/wrong-question-format'
import { parseWrongTableRows } from './wrong-table'

export async function parseWrongXlsx(buffer: Buffer): Promise<WrongImportParseResult> {
  if (!buffer?.length) throw new Error('XLSX 文件为空')

  let sheets: Array<{ sheet: string; data: unknown[][] }>
  try {
    const mod = await import('read-excel-file/node')
    const readXlsxFile = mod.default
    sheets = (await readXlsxFile(buffer)) as Array<{ sheet: string; data: unknown[][] }>
  } catch (error) {
    const message = error instanceof Error ? error.message : '未知错误'
    throw new Error(`XLSX 解析失败：${message}`, { cause: error })
  }

  if (!sheets?.length) throw new Error('XLSX 中没有工作表')

  const allQuestions: WrongImportDraft[] = []
  const allErrors: { index: number; message: string }[] = []
  const allWarnings: string[] = []
  let questionOffset = 0

  for (const sheetData of sheets) {
    const rows = sheetData.data
    if (!rows || rows.length === 0) continue

    try {
      const result = parseWrongTableRows(rows, { format: 'xlsx' })
      allWarnings.push(...result.warnings.map((w) => `[${sheetData.sheet}] ${w}`))
      for (const err of result.errors) {
        allErrors.push({
          index: err.index < 0 ? -1 : err.index + questionOffset,
          message: `[${sheetData.sheet}] ${err.message}`
        })
      }
      allQuestions.push(...result.questions)
      questionOffset += result.questions.length
      if (allQuestions.length >= MAX_WRONG_IMPORT_QUESTIONS) {
        allWarnings.push(`题目超过 ${MAX_WRONG_IMPORT_QUESTIONS} 道，已截断`)
        break
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : '解析失败'
      // Skip sheets without a stem header when other sheets already yielded questions
      if (allQuestions.length > 0 && message.includes('未识别到题干列')) {
        allWarnings.push(`[${sheetData.sheet}] 跳过：${message}`)
        continue
      }
      if (allQuestions.length === 0 && sheets.length > 1) {
        allWarnings.push(`[${sheetData.sheet}] ${message}`)
        continue
      }
      throw new Error(`[${sheetData.sheet}] ${message}`, { cause: error })
    }
  }

  if (allQuestions.length === 0) {
    throw new Error(allErrors[0]?.message || allWarnings[0] || '没有解析到有效题目')
  }

  return {
    format: 'xlsx',
    warnings: allWarnings.slice(0, 20),
    questions: allQuestions.slice(0, MAX_WRONG_IMPORT_QUESTIONS),
    errors: allErrors.slice(0, 20)
  }
}
