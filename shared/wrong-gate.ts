/**
 * 错题入库闸门：批量 AI 策略 (b)。
 * 已有完整答案+解析 → 可跳过 AI，仍须人工确认；否则逐题 AI。
 */

export function hasCompleteAnswerAndAnalysis(input: {
  answer?: string | null
  solution?: string | null
  analysis?: string | null
}): boolean {
  const answer = (input.answer ?? '').trim()
  const solution = (input.solution ?? input.analysis ?? '').trim()
  return answer.length > 0 && solution.length > 0
}

/** 策略 (b)：true = 可跳过 AI（仍人工确认） */
export function shouldSkipAiForImportDraft(draft: {
  answer?: string | null
  solution?: string | null
}): boolean {
  return hasCompleteAnswerAndAnalysis(draft)
}
