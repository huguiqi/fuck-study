/**
 * DOCX → WrongImportDraft[] (Electron main).
 * mammoth extracts plain text; wrong-text-split splits numbered questions.
 * Weak structure → single draft + warning (校对入口).
 */
import mammoth from 'mammoth'
import {
  MAX_WRONG_IMPORT_QUESTIONS,
  type WrongImportParseResult
} from '../../../shared/wrong-question-format'
import { splitWrongImportText } from './wrong-text-split'

/** Old binary .doc magic (OLE compound file) */
function looksLikeLegacyDoc(buffer: Buffer): boolean {
  return buffer.length >= 8 && buffer[0] === 0xd0 && buffer[1] === 0xcf && buffer[2] === 0x11 && buffer[3] === 0xe0
}

/** ZIP local file header — docx is a zip package */
function looksLikeZip(buffer: Buffer): boolean {
  return buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b
}

export async function parseWrongDocx(buffer: Buffer): Promise<WrongImportParseResult> {
  if (!buffer?.length) throw new Error('DOCX 文件为空')
  if (looksLikeLegacyDoc(buffer)) {
    throw new Error('不支持旧版 .doc，请另存为 .docx 后再导入')
  }
  if (!looksLikeZip(buffer)) {
    throw new Error('不是有效的 .docx 文件')
  }

  let text: string
  try {
    const result = await mammoth.extractRawText({ buffer })
    text = result.value ?? ''
    if (result.messages?.length) {
      // mammoth warnings are soft; surface a few
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : '未知错误'
    throw new Error(`DOCX 解析失败：${message}`, { cause: error })
  }

  const split = splitWrongImportText(text)
  return {
    format: 'docx',
    warnings: split.warnings.slice(0, 20),
    questions: split.questions.slice(0, MAX_WRONG_IMPORT_QUESTIONS),
    errors: []
  }
}
