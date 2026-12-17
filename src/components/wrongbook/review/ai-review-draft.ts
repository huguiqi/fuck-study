import type { MistakeStatus, WrongBookAiDraft } from '@shared/types'

export interface AiReviewLocalDraft {
  savedAt: string
  userId: number
  draft: WrongBookAiDraft
  form: {
    subjectId: number | null
    grade: number
    type: string
    difficulty: number
    stem: string
    answerText: string
    solution: string
    source: string
    knowledgePoints: string[]
    wrongAnswerText?: string
    mistakeAnalysis?: string
    mistakeStatus?: MistakeStatus
  }
}

const keyOf = (userId: number): string => `fuck-study:ai-review-draft:v1:${userId}`

/** 本机暂存（未提交入库） */
export function saveAiReviewDraft(userId: number, payload: Omit<AiReviewLocalDraft, 'savedAt' | 'userId'>): void {
  if (typeof localStorage === 'undefined') return
  const record: AiReviewLocalDraft = {
    savedAt: new Date().toISOString(),
    userId,
    draft: payload.draft,
    form: payload.form
  }
  localStorage.setItem(keyOf(userId), JSON.stringify(record))
}

export function loadAiReviewDraft(userId: number): AiReviewLocalDraft | null {
  if (typeof localStorage === 'undefined') return null
  try {
    const raw = localStorage.getItem(keyOf(userId))
    if (!raw) return null
    const parsed = JSON.parse(raw) as AiReviewLocalDraft
    if (!parsed?.draft?.stem || parsed.userId !== userId) return null
    return parsed
  } catch {
    return null
  }
}

export function clearAiReviewDraft(userId: number): void {
  if (typeof localStorage === 'undefined') return
  localStorage.removeItem(keyOf(userId))
}
