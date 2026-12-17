/** 错题作答状态（对齐 wrong-notebook mistake-status） */

export type MistakeStatus = 'not_attempted' | 'wrong_attempt' | 'unknown'

export const MISTAKE_STATUSES: MistakeStatus[] = [
  'not_attempted',
  'wrong_attempt',
  'unknown'
]

export function normalizeMistakeStatus(status?: unknown): MistakeStatus {
  if (status === 'not_attempted' || status === 'wrong_attempt' || status === 'unknown') {
    return status
  }
  return 'unknown'
}

/** 非空错误解答原文 → 强制 wrong_attempt */
export function normalizeMistakeStatusForSave(
  status?: unknown,
  wrongAnswerText?: string | null
): MistakeStatus {
  if ((wrongAnswerText || '').trim()) {
    return 'wrong_attempt'
  }
  return normalizeMistakeStatus(status)
}

export function getMistakeStatusLabel(status?: string | null): string {
  const normalized = normalizeMistakeStatus(status)
  const labels: Record<MistakeStatus, string> = {
    not_attempted: '不会做',
    wrong_attempt: '做错了',
    unknown: '未判断'
  }
  return labels[normalized]
}
