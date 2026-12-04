/**
 * Lightweight numbered-question splitter for DOCX (and leave-adapter for U2 Markdown).
 * Deterministic; no AI. Weak structure → single draft + warning.
 */
import {
  MAX_WRONG_IMPORT_QUESTIONS,
  MAX_WRONG_IMPORT_TEXT,
  type WrongImportDraft
} from '../../../shared/wrong-question-format'

const LEADING_SPACE = /^[\s\u3000]+/
const CHINESE_DIGITS = '一二三四五六七八九十'

type NumberFamily = 'dot' | 'comma' | 'paren' | 'ti' | 'example' | 'q' | 'cn'

interface NumberMatch {
  value: number
  family: NumberFamily
  prefixLength: number
  label: string
}

function chineseToNumber(text: string): number {
  if (/^\d+$/.test(text)) return Number(text)
  if (text === '十') return 10
  const tenIndex = text.indexOf('十')
  if (tenIndex === -1) return CHINESE_DIGITS.indexOf(text) + 1
  const tens = tenIndex === 0 ? 1 : CHINESE_DIGITS.indexOf(text[0]) + 1
  const ones = tenIndex === text.length - 1 ? 0 : CHINESE_DIGITS.indexOf(text[tenIndex + 1]) + 1
  return tens * 10 + ones
}

const NUMBER_PATTERNS: Array<{ family: NumberFamily; pattern: RegExp }> = [
  { family: 'dot', pattern: /^(\d{1,3})\s*(?:．|\.(?!\d))\s*/ },
  { family: 'comma', pattern: /^(\d{1,3})\s*[、，,](?!\d)\s*/ },
  { family: 'paren', pattern: /^(\d{1,3})\s*[)）]\s*/ },
  { family: 'ti', pattern: /^第\s*(\d{1,3}|[一二三四五六七八九十]{1,3})\s*题\s*[.．、:：]?\s*/ },
  { family: 'example', pattern: /^(?:例题?|练习|习题)\s*(\d{1,3})\s*[.．、:：]?\s*/ },
  { family: 'q', pattern: /^(?:Q|Question|Problem|Exercise)\s*(\d{1,3})\s*[.．:：)]?\s+/i },
  { family: 'cn', pattern: /^([一二三四五六七八九十]{1,3})\s*[、.．]\s*/ }
]

const FIELD_MARKERS: Array<{ key: keyof WrongImportDraft | 'analysis'; pattern: RegExp }> = [
  { key: 'answer', pattern: /^【?\s*(?:答案|参考答案)\s*】?\s*[:：]?\s*/i },
  { key: 'analysis', pattern: /^【?\s*(?:解析|分析|详解)\s*】?\s*[:：]?\s*/i },
  { key: 'questionType', pattern: /^【?\s*(?:题型)\s*】?\s*[:：]?\s*/i },
  { key: 'subject', pattern: /^【?\s*(?:学科|科目)\s*】?\s*[:：]?\s*/i },
  { key: 'source', pattern: /^【?\s*(?:来源|出处)\s*】?\s*[:：]?\s*/i }
]

function matchQuestionNumber(line: string): NumberMatch | null {
  const trimmed = line.replace(LEADING_SPACE, '')
  for (const { family, pattern } of NUMBER_PATTERNS) {
    const match = trimmed.match(pattern)
    if (!match || trimmed.length <= match[0].length) continue
    const value = chineseToNumber(match[1])
    if (!Number.isFinite(value) || value <= 0) continue
    return { value, family, prefixLength: match[0].length, label: match[1] }
  }
  return null
}

function stripPrefix(line: string, match: NumberMatch): string {
  return line.replace(LEADING_SPACE, '').slice(match.prefixLength).trim()
}

function applyFieldMarkers(lines: string[], draft: WrongImportDraft): string {
  const stemLines: string[] = []
  let mode: 'stem' | 'answer' | 'analysis' = 'stem'
  const answerLines: string[] = []
  const analysisLines: string[] = []

  for (const rawLine of lines) {
    const line = rawLine.replace(LEADING_SPACE, '')
    let consumed = false
    for (const marker of FIELD_MARKERS) {
      const m = line.match(marker.pattern)
      if (!m) continue
      const rest = line.slice(m[0].length).trim()
      if (marker.key === 'answer') {
        mode = 'answer'
        if (rest) answerLines.push(rest)
      } else if (marker.key === 'analysis') {
        mode = 'analysis'
        if (rest) analysisLines.push(rest)
      } else if (marker.key === 'questionType' && rest) {
        draft.questionType = rest.slice(0, 100)
        mode = 'stem'
      } else if (marker.key === 'subject' && rest) {
        draft.subject = rest.slice(0, 100)
        mode = 'stem'
      } else if (marker.key === 'source' && rest) {
        draft.source = rest.slice(0, 200)
        mode = 'stem'
      }
      consumed = true
      break
    }
    if (consumed) continue
    if (mode === 'answer') answerLines.push(line)
    else if (mode === 'analysis') analysisLines.push(line)
    else stemLines.push(rawLine)
  }

  if (answerLines.length) draft.answer = answerLines.join('\n').trim().slice(0, MAX_WRONG_IMPORT_TEXT)
  if (analysisLines.length) draft.solution = analysisLines.join('\n').trim()
  return stemLines.join('\n').trim()
}

export interface WrongTextSplitResult {
  questions: WrongImportDraft[]
  warnings: string[]
  detected: boolean
}

/**
 * Split plain text into wrong-import drafts by numbered question markers.
 */
export function splitWrongImportText(text: string): WrongTextSplitResult {
  const warnings: string[] = []
  const cleaned = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim()
  if (!cleaned) throw new Error('文档内容为空')

  const lines = cleaned.split('\n')
  const starts: Array<{ lineIndex: number; match: NumberMatch }> = []

  for (let i = 0; i < lines.length; i++) {
    const match = matchQuestionNumber(lines[i])
    if (!match) continue
    // Prefer non-cn families when mixed; collect all first then pick best family sequence.
    starts.push({ lineIndex: i, match })
  }

  const byFamily = new Map<NumberFamily, typeof starts>()
  for (const item of starts) {
    const list = byFamily.get(item.match.family) ?? []
    list.push(item)
    byFamily.set(item.match.family, list)
  }

  let best: typeof starts = []
  for (const list of byFamily.values()) {
    // Prefer ascending sequences of length >= 2
    const ascending: typeof starts = []
    for (const item of list) {
      if (ascending.length === 0) {
        ascending.push(item)
        continue
      }
      const prev = ascending[ascending.length - 1]
      if (item.match.value === prev.match.value + 1) ascending.push(item)
      else if (item.match.value === 1 && ascending.length < 2) {
        ascending.length = 0
        ascending.push(item)
      }
    }
    if (ascending.length > best.length) best = ascending
  }

  if (best.length < 2) {
    const draft: WrongImportDraft = { stem: '' }
    const stem = applyFieldMarkers(lines, draft)
    draft.stem = stem.slice(0, MAX_WRONG_IMPORT_TEXT)
    if (!draft.stem) throw new Error('没有解析到有效题目')
    warnings.push('未识别到多道编号题，整篇作为一题导入（可在校对时拆分）')
    return { questions: [draft], warnings, detected: false }
  }

  const questions: WrongImportDraft[] = []
  for (let i = 0; i < best.length; i++) {
    const start = best[i].lineIndex
    const end = i + 1 < best.length ? best[i + 1].lineIndex : lines.length
    const block = lines.slice(start, end)
    const first = stripPrefix(block[0] ?? '', best[i].match)
    const bodyLines = [first, ...block.slice(1)]
    const draft: WrongImportDraft = { stem: '' }
    const stem = applyFieldMarkers(bodyLines, draft)
    draft.stem = stem.slice(0, MAX_WRONG_IMPORT_TEXT)
    if (!draft.stem) {
      warnings.push(`题号 ${best[i].match.label}：题干为空，已跳过`)
      continue
    }
    questions.push(draft)
    if (questions.length >= MAX_WRONG_IMPORT_QUESTIONS) {
      warnings.push(`题目超过 ${MAX_WRONG_IMPORT_QUESTIONS} 道，已截断`)
      break
    }
  }

  if (questions.length === 0) throw new Error('没有解析到有效题目')
  return { questions, warnings, detected: true }
}
