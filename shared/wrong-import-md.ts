/**
 * 错题 Markdown / 纯文本拆题：按分隔线、标题或题号拆分，并识别【答案】等行首标记。
 * 弱结构（拆不出多题）时整份作为一道题，交由预览校对。
 */

import {
  MAX_WRONG_IMPORT_ANALYSIS,
  MAX_WRONG_IMPORT_QUESTIONS,
  MAX_WRONG_IMPORT_TEXT,
  type WrongImportDraft,
  type WrongImportParseResult
} from './wrong-question-format'

const HR_SPLIT = /(?:^|\n)(?:-{3,}|\*{3,}|_{3,})(?:\n|$)/
const ATX_HEADING = /^(#{1,6})\s+(.+)$/
const NUMBERED_START =
  /^(?:第\s*\d{1,3}\s*题|(?:\d{1,3})\s*(?:[．.、，,](?!\d)|[)）]|[:：](?!\d))|Q\s*\d{1,3}|Question\s+\d{1,3}|例\s*\d{1,3})\s*/i

const MARK_PATTERNS = {
  answer: /^(?:【\s*答案\s*】|答案\s*[:：])\s*(.*)$/,
  analysis: /^(?:【\s*(?:解析|分析|详解)\s*】|(?:解析|分析|详解)\s*[:：])\s*(.*)$/,
  knowledge: /^(?:【\s*知识点\s*】|知识点\s*[:：])\s*(.*)$/,
  difficulty: /^(?:【\s*难度\s*】|难度\s*[:：])\s*(.*)$/,
  questionType: /^(?:【\s*题型\s*】|题型\s*[:：])\s*(.*)$/,
  subject: /^(?:【\s*(?:学科|科目)\s*】|(?:学科|科目)\s*[:：])\s*(.*)$/,
  grade: /^(?:【\s*年级\s*】|年级\s*[:：])\s*(.*)$/,
  source: /^(?:【\s*(?:来源|出处)\s*】|(?:来源|出处)\s*[:：])\s*(.*)$/
} as const

type MarkKey = keyof typeof MARK_PATTERNS

const DIFFICULTY_WORDS: Record<string, number> = {
  易: 1,
  较易: 2,
  容易: 1,
  中等: 3,
  中: 3,
  较难: 4,
  难: 5,
  困难: 5
}

function clip(text: string, max: number): string {
  return text.length > max ? text.slice(0, max) : text
}

function parseDifficulty(raw: string): number | undefined {
  const text = raw.trim()
  if (!text) return undefined
  const numeric = text.match(/^(\d{1,2})\s*(?:星|级)?$/)
  if (numeric) {
    const value = Number(numeric[1])
    return value >= 1 && value <= 5 ? value : undefined
  }
  if (/^[★☆]{1,5}$/.test(text)) {
    const filled = (text.match(/★/g) ?? []).length
    return filled >= 1 ? filled : undefined
  }
  return DIFFICULTY_WORDS[text]
}

function extractMarkedFields(block: string): {
  stem: string
  answer?: string
  solution?: string
  knowledgePoints?: string[]
  difficultyStars?: number
  questionType?: string
  subject?: string
  gradeSemester?: string
  source?: string
} {
  const lines = block.replace(/\r\n/g, '\n').split('\n')
  const collected: Record<MarkKey, string[]> = {
    answer: [],
    analysis: [],
    knowledge: [],
    difficulty: [],
    questionType: [],
    subject: [],
    grade: [],
    source: []
  }
  const body: string[] = []
  let currentKey: MarkKey | null = null

  for (const line of lines) {
    let matched: MarkKey | null = null
    for (const key of Object.keys(MARK_PATTERNS) as MarkKey[]) {
      const match = line.match(MARK_PATTERNS[key])
      if (!match) continue
      matched = key
      currentKey = key
      const rest = match[1].trim()
      if (rest) collected[key].push(rest)
      break
    }
    if (!matched) {
      if (currentKey && line.trim()) collected[currentKey].push(line.trim())
      else body.push(line)
    }
  }

  const stem = body.join('\n').trim()
  const result: ReturnType<typeof extractMarkedFields> = { stem }
  const answer = collected.answer.join('\n').trim()
  if (answer) result.answer = clip(answer, MAX_WRONG_IMPORT_TEXT)
  const solution = collected.analysis.join('\n').trim()
  if (solution) result.solution = clip(solution, MAX_WRONG_IMPORT_ANALYSIS)
  const knowledge = collected.knowledge
    .flatMap((item) => item.split(/[、，,;；]/))
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => s.slice(0, 200))
    .slice(0, 100)
  if (knowledge.length) result.knowledgePoints = knowledge
  const difficultyText = collected.difficulty.join(' ').trim()
  const stars = difficultyText ? parseDifficulty(difficultyText) : undefined
  if (stars !== undefined) result.difficultyStars = stars
  const questionType = collected.questionType.join(' ').trim()
  if (questionType) result.questionType = clip(questionType, 100)
  const subject = collected.subject.join(' ').trim()
  if (subject) result.subject = clip(subject, 100)
  const grade = collected.grade.join(' ').trim()
  if (grade) result.gradeSemester = clip(grade, 100)
  const source = collected.source.join(' ').trim()
  if (source) result.source = clip(source, 200)
  return result
}

function stripLeadingNumber(text: string): string {
  return text.replace(NUMBERED_START, '').trim()
}

/** 去掉块首 ATX 标题标记；纯序号标题只作分隔，不并入题干 */
function stripLeadingHeading(text: string): string {
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  const first = lines[0]?.trim() ?? ''
  const match = first.match(ATX_HEADING)
  if (!match) return text.trim()
  const title = match[2].trim()
  const rest = lines.slice(1).join('\n').trim()
  if (!rest) return title
  if (/^(?:\d{1,3}|题\s*\d{1,3}|第\s*\d{1,3}\s*题)$/i.test(title)) return rest
  return `${title}\n${rest}`.trim()
}

function splitByHorizontalRules(raw: string): string[] | null {
  const parts = raw
    .split(HR_SPLIT)
    .map((part) => part.trim())
    .filter(Boolean)
  return parts.length >= 2 ? parts : null
}

function splitByAtxHeadings(raw: string): string[] | null {
  const lines = raw.replace(/\r\n/g, '\n').split('\n')
  const blocks: string[] = []
  let current: string[] = []
  let sawHeading = false

  for (const line of lines) {
    const match = line.match(ATX_HEADING)
    if (match) {
      const title = match[2].trim()
      // 跳过文档级总标题（仅一级且尚未开始拆题）
      if (!sawHeading && match[1] === '#' && current.length === 0 && blocks.length === 0) {
        const restLooksLikeDocTitle = !NUMBERED_START.test(title)
        if (restLooksLikeDocTitle) {
          sawHeading = true
          continue
        }
      }
      if (current.some((item) => item.trim())) {
        blocks.push(current.join('\n').trim())
      }
      current = [title]
      sawHeading = true
      continue
    }
    current.push(line)
  }
  if (current.some((item) => item.trim())) blocks.push(current.join('\n').trim())
  return blocks.length >= 2 ? blocks : null
}

function splitByNumberedLines(raw: string): string[] | null {
  const lines = raw.replace(/\r\n/g, '\n').split('\n')
  const starts: number[] = []
  for (let i = 0; i < lines.length; i++) {
    if (NUMBERED_START.test(lines[i].trim())) starts.push(i)
  }
  if (starts.length < 2) return null

  const blocks: string[] = []
  for (let i = 0; i < starts.length; i++) {
    const from = starts[i]
    const to = i + 1 < starts.length ? starts[i + 1] : lines.length
    const block = lines.slice(from, to).join('\n').trim()
    if (block) blocks.push(block)
  }
  return blocks.length >= 2 ? blocks : null
}

function toDraft(block: string, index: number): { draft: WrongImportDraft } | { error: string } {
  const marked = extractMarkedFields(stripLeadingHeading(block))
  let stem = stripLeadingNumber(marked.stem || '')
  // 若整块只有标记没有正文，退回去标题后的原文
  if (!stem) stem = stripLeadingNumber(stripLeadingHeading(block))
  if (!stem) return { error: `第 ${index + 1} 题：题干为空` }

  const draft: WrongImportDraft = { stem: clip(stem, MAX_WRONG_IMPORT_TEXT) }
  if (marked.answer) draft.answer = marked.answer
  if (marked.solution) draft.solution = marked.solution
  if (marked.subject) draft.subject = marked.subject
  if (marked.gradeSemester) draft.gradeSemester = marked.gradeSemester
  if (marked.source) draft.source = marked.source
  if (marked.questionType) draft.questionType = marked.questionType
  if (marked.difficultyStars !== undefined) draft.difficultyStars = marked.difficultyStars
  if (marked.knowledgePoints) draft.knowledgePoints = marked.knowledgePoints
  return { draft }
}

/** 解析错题导入 Markdown / 纯文本 */
export function parseWrongImportMarkdown(raw: string): WrongImportParseResult {
  const trimmed = raw.replace(/^\uFEFF/, '').trim()
  if (!trimmed) throw new Error('文件内容为空')

  const warnings: string[] = []
  const blocks =
    splitByHorizontalRules(trimmed) ??
    splitByAtxHeadings(trimmed) ??
    splitByNumberedLines(trimmed) ??
    [trimmed]

  if (blocks.length === 1) {
    warnings.push('未识别到多题分隔（--- / 标题 / 题号），整份按一道题导入')
  }

  const limited = blocks.slice(0, MAX_WRONG_IMPORT_QUESTIONS)
  if (blocks.length > MAX_WRONG_IMPORT_QUESTIONS) {
    warnings.push(`题目超过 ${MAX_WRONG_IMPORT_QUESTIONS} 道，已截断`)
  }

  const questions: WrongImportDraft[] = []
  const errors: { index: number; message: string }[] = []
  limited.forEach((block, index) => {
    const result = toDraft(block, index)
    if ('error' in result) errors.push({ index, message: result.error })
    else questions.push(result.draft)
  })

  if (questions.length === 0) {
    throw new Error(errors[0]?.message || '没有解析到有效题目')
  }

  return {
    format: 'markdown',
    warnings,
    questions,
    errors
  }
}
