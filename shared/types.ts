import type { FigureAlign, FigureSource } from './figure-scale'
import type { MistakeStatus } from './mistake-status'

export type { MistakeStatus } from './mistake-status'

export type Stage = 'primary' | 'junior' | 'senior'

export type QuestionType =
  | 'single'
  | 'multiple'
  | 'judge'
  | 'fill'
  | 'short_answer'
  | 'cloze'
  | 'matching'
  | 'sorting'
  | 'calculation'
  | 'pinyin_word'

export interface Subject {
  id: number
  stage: Stage
  name: string
  icon: string
  sort: number
}

export interface KnowledgePoint {
  id: number
  subjectId: number
  grade: number
  parentId: number | null
  name: string
  sort: number
  children?: KnowledgePoint[]
}

export interface User {
  id: number
  name: string
  avatar: string | null
  stage: Stage
  grade: number
  role: 'student' | 'parent' | 'teacher'
  hasPin: boolean
  createdAt: string
}

/** 答案类型随题型变化，落库为 JSON 字符串 */
export type QuestionAnswer =
  | number
  | number[]
  | string
  | string[]
  | Record<string, unknown>

export type { FigureAlign, FigureSource } from './figure-scale'

export interface Question {

  id: number
  subjectId: number
  stage: Stage
  grade: number
  /** 主/首个知识点（兼容旧逻辑） */
  knowledgeId: number | null
  knowledgeName?: string | null
  /** 全部知识点 id（含主 KP；有关联表时优先） */
  knowledgeIds?: number[]
  knowledgeNames?: string[]
  type: QuestionType
  difficulty: number
  stem: string
  options: unknown
  answer: QuestionAnswer
  solution: string | null
  score: number
  source: string | null
  /** 整题原图：data URL 或可渲染内容 */
  originalImage?: string | null
  hasFigure?: boolean
  figureSvg?: string | null
  figureImage?: string | null
  figureUploadImage?: string | null
  figureSource?: FigureSource
  figureScale?: number
  figureAlign?: FigureAlign
  /** 解析区辅助 SVG；不得替代题干配图层 */
  analysisFigureSvg?: string | null
}

export interface CharacterSummary {
  char: string
  grade: number
}

export interface EnglishWord {
  id: number
  word: string
  grade: number
  volume: string | null
  phonetic: string | null
  meaning: string
  sentence: string | null
  sentenceZh: string | null
}

export interface CharacterStroke {
  name: string
  glyph: string
  type: string | null
  foldCount: number | null
}

export interface CharacterCode {
  unicode: string
  gbk: string
  sijiao: string
  cangjie: string
  fiveStroke: string
  uniform: string
}

export interface CharacterDetail {
  char: string
  pinyin: string
  initial: string
  final: string
  tone: number
  polyphonic: string[]
  isPolyphonic: boolean
  radical: string | null
  radicalCount: number | null
  structure: string | null
  strokeCount: number
  strokes: CharacterStroke[]
  words: string[]
  idioms: string[]
  traditional: string | null
  fiveElement: string | null
  method: string | null
  markSpell: string | null
  codes: CharacterCode
}

export interface QuestionFilter {
  subjectId?: number
  grade?: number
  stage?: Stage
  types?: QuestionType[]
  difficulties?: number[]
  knowledgeIds?: number[]
  keyword?: string
  page?: number
  pageSize?: number
}

export interface QuestionPage {
  items: Question[]
  total: number
  page: number
  pageSize: number
}

export interface NewQuestion {
  subjectId: number
  grade: number
  /** 主/首个知识点；若同时传 knowledgeIds，以 knowledgeIds[0] 为准 */
  knowledgeId?: number | null
  /** 全部知识点；写入关联表，首个同步到 knowledge_id */
  knowledgeIds?: number[]
  /** 未解析的 tag 名；create 侧可再匹配 catalog（可选透传） */
  knowledgePoints?: string[]
  type: QuestionType
  difficulty: number
  stem: string
  options?: unknown
  answer: QuestionAnswer
  solution?: string | null
  score?: number
  source?: string | null
  /** 图字段：有则透传；列/媒体层由 SP-18 负责 */
  originalImage?: string | null
  hasFigure?: boolean
  figureSvg?: string | null
  figureImage?: string | null
  figureUploadImage?: string | null
  figureSource?: FigureSource
  figureScale?: number
  figureAlign?: FigureAlign
  analysisFigureSvg?: string | null
}

export type PaperType = 'practice' | 'exam'

export interface PaperQuestion {
  questionId: number
  sort: number
  score: number
  question: Question
}

export interface Paper {
  id: number
  title: string
  stage: Stage
  grade: number | null
  subjectId: number | null
  type: PaperType
  duration: number | null
  totalScore: number | null
  questions: PaperQuestion[]
}

export interface CustomPracticeConfig {
  /** 要生成的题型；与标准题型互斥 */
  type: QuestionType
  /** 生成参数，键来自 shared/question-params.ts */
  params: Record<string, string | number | boolean>
}

export interface PracticeConfig {
  userId: number
  subjectId: number
  grade: number
  types: QuestionType[]
  difficulties: number[]
  count: number
  knowledgeIds?: number[]
  mode: 'random' | 'wrong' | 'knowledge'
  /** 自定义组卷：由生成器实时生成，不写入题库 */
  custom?: CustomPracticeConfig
}

export interface PracticeRecord {
  id: number
  userId: number
  paperId: number | null
  subjectId: number | null
  grade: number | null
  questionCount: number
  correctCount: number
  durationSec: number
  status: 'doing' | 'done'
  startedAt: string
  finishedAt: string | null
}

export interface ExamRecord {
  id: number
  userId: number
  paperId: number
  totalScore: number | null
  userScore: number | null
  durationSec: number
  status: 'doing' | 'done' | 'expired'
  startedAt: string
  finishedAt: string | null
}

export interface AnswerRecord {
  id: number
  recordId: number
  recordType: PaperType
  questionId: number
  userAnswer: unknown
  isCorrect: boolean | null
  score: number
  answeredAt: string
}

export interface PracticeSession {
  record: PracticeRecord
  paper: Paper
  answers: AnswerRecord[]
}

export interface ExamSession {
  record: ExamRecord
  paper: Paper
  answers: AnswerRecord[]
}

export interface ResultItem {
  question: Question
  userAnswer: unknown
  isCorrect: boolean | null
  score: number
  order: number
  answerId: number | null
}

export interface SessionResult {
  title: string
  type: PaperType
  recordId: number
  questionCount: number
  correctCount: number
  wrongCount: number
  pendingCount: number
  userScore: number
  totalScore: number
  durationSec: number
  accuracy: number
  items: ResultItem[]
  /** 本次结算获得的成长值，仅交卷返回时存在 */
  growthGained?: number
  /** 本次结算解锁的成就代码 */
  unlockedAchievements?: string[]
}

export interface WrongBookItem {
  id: number
  question: Question
  wrongCount: number
  lastWrongAt: string
  mastered: boolean
  /** 学生正式错误解答原文（入本行） */
  wrongAnswerText?: string
  /** 错因分析（入本行） */
  mistakeAnalysis?: string
  /** 作答状态：做错了 / 不会做 / 未判断 */
  mistakeStatus?: MistakeStatus
}

/** 题目图像载荷（逻辑字段；落库由 SP-18 media 切片负责） */
export interface QuestionMediaPayload {
  originalImage?: string | null
  hasFigure?: boolean | null
  figureSvg?: string | null
  figureImage?: string | null
  figureUploadImage?: string | null
  figureSource?: 'svg' | 'image' | 'upload' | null
  figureScale?: number | null
  figureAlign?: 'left' | 'center' | 'right' | null
  analysisFigureSvg?: string | null
}

/** 错题本直接录入：link-or-insert 再建 markWrong */
export interface WrongBookAddInput {
  userId: number
  subjectId: number
  grade: number
  /** 主/首个知识点；若同时传 knowledgeIds，以 knowledgeIds[0] 为准（SP-18） */
  knowledgeId?: number | null
  /** SP-18：全部知识点 id（首个同步 knowledge_id + question_knowledge） */
  knowledgeIds?: number[]
  /**
   * 校验页 chips / AI 名称列表（≡ WN tags）。
   * 入库路径：match/create KP leaf → knowledgeIds + primary knowledge_id。
   */
  knowledgePoints?: string[]
  type?: QuestionType
  difficulty?: number
  stem: string
  options?: unknown
  answer?: QuestionAnswer
  solution?: string | null
  source?: string | null
  score?: number
  /** 选择已有题：显式 link，跳过 fingerprint create */
  existingQuestionId?: number | null
  /** 错误解答原文 → wrong_book.wrong_answer_text */
  wrongAnswerText?: string | null
  /** 错因分析 → wrong_book.mistake_analysis */
  mistakeAnalysis?: string | null
  /** 作答状态；非空错答时强制 wrong_attempt */
  mistakeStatus?: MistakeStatus | null
  /** 图像资产；create 走 NewQuestion 图字段，link 时空资产补全 */
  media?: QuestionMediaPayload | null
  /** 兼容 AI 校验页扁平图字段；入库时折叠进 media */
  originalImage?: string | null
  hasFigure?: boolean
  figureSvg?: string | null
  figureImage?: string | null
  figureUploadImage?: string | null
  figureSource?: FigureSource
  figureScale?: number
  figureAlign?: FigureAlign
  analysisFigureSvg?: string | null
}

/** addWrongEntry 结果：区分新建 / 指纹命中 link / 显式选择已有题 */
export interface WrongBookAddResult extends WrongBookItem {
  linked: boolean
  /** create | fingerprint-link | explicit-link */
  linkMode: 'created' | 'fingerprint' | 'explicit'
}

/** 详情四宫格编辑 / 重新生成答析（只写传入的字段） */
export interface WrongBookUpdateFieldsInput {
  userId: number
  /** wrong_book.id */
  id: number
  /** 参考答案文本；写入 question.answer（按题型规范化） */
  answerText?: string | null
  /** 解析；写入 question.solution */
  solution?: string | null
  wrongAnswerText?: string | null
  mistakeAnalysis?: string | null
  mistakeStatus?: MistakeStatus | null
}

/** 指纹查重候选 */
export interface WrongBookDuplicateHit {
  questionId: number
  stem: string
  subjectId: number
  grade: number
  type: QuestionType
  knowledgeId: number | null
  knowledgeName?: string | null
  source: string | null
}

/** AI 识别/解题后的校对草稿（入本前人工确认） */
export interface WrongBookAiDraft {
  stem: string
  answerText?: string
  solution?: string
  subjectName?: string
  grade?: number
  type?: QuestionType
  difficulty?: number
  /**
   * 完整知识点名称列表（可多个）。IPC/草稿必须保留完整列表直到入库；
   * 入库时 match/create KP leaf → knowledgeIds + 主 knowledge_id。
   */
  knowledgePoints?: string[]
  /** 可选：入库解析后的主 knowledge_id；AI 侧不填 */
  knowledgeId?: number | null
  /** 可选：入库解析后的全部 knowledgeIds；AI 侧不填 */
  knowledgeIds?: number[]
  source?: string
  wrongAnswerText?: string
  mistakeAnalysis?: string
  mistakeStatus?: MistakeStatus
  // --- 配图字段名对齐 SP-18 Question（非 originalImageUrl） ---
  /** 整题拍照/导入原图 data URL；识图默认保留 */
  originalImage?: string | null
  hasFigure?: boolean
  figureSvg?: string | null
  figureImage?: string | null
  figureUploadImage?: string | null
  figureSource?: FigureSource | null
  figureScale?: number | null
  figureAlign?: FigureAlign | null
  /** 解析步骤辅助 SVG；不得替代题干配图层 */
  analysisFigureSvg?: string | null
  /** 导入/识图带入的图像资产（确认前可预览） */
  media?: QuestionMediaPayload | null
  /** 策略 (b)：已有完整答析跳过 AI，仍须人工确认 */
  skippedAi?: boolean
  /** 批量闸门中的序号（文件导入） */
  gateIndex?: number
  /** 选择已有题预填 */
  existingQuestionId?: number | null
}

export interface WrongBookAiStatus {
  configured: boolean
  provider: string
  model: string
  baseUrl: string
  hint: string
}

export interface AiProviderListItem {
  id: string
  name: string
  nameEn: string
  authKind: 'api-key' | 'oauth' | 'unsupported'
  defaultBaseUrl: string
  defaultModel: string
  consoleUrl: string
  fields: string[]
  isDefault: boolean
}

export interface AiProviderOverride {
  apiKey?: string
  baseUrl?: string
  model?: string
  endpoint?: string
  deployment?: string
  apiVersion?: string
}

export interface UserAiProviderView {
  userId: number
  provider: string
  override: AiProviderOverride
  hasApiKey: boolean
  configured: boolean
  hint: string
  model: string
  baseUrl: string
}

export interface WrongBookFilter {
  userId: number
  subjectId?: number
  grade?: number
  mastered?: boolean
  page?: number
  pageSize?: number
}

export interface WrongBookPage {
  items: WrongBookItem[]
  total: number
}

export interface StatsOverview {
  practiceCount: number
  examCount: number
  answeredCount: number
  correctCount: number
  accuracy: number
  studyMinutes: number
  wrongCount: number
  masteredCount: number
}

export interface SubjectStat {
  subjectId: number
  name: string
  answered: number
  correct: number
  accuracy: number
}

export interface TrendPoint {
  date: string
  answered: number
  correct: number
  accuracy: number
}

export interface ImportPreview {
  kind: 'questions'
  total: number
  preview: Record<string, unknown>[]
  columns: string[]
}

export interface ImportResult {
  inserted: number
  skipped: number
  errors: string[]
}

export type WrongBookImportFormatHint = 'json' | 'csv' | 'md' | 'xlsx' | 'docx'

export type WrongBookImportDetectedFormat =
  | 'wrong-notebook-v1'
  | 'questions-array'
  | 'plain-array'
  | 'json'
  | 'csv'
  | 'markdown'
  | 'md'
  | 'xlsx'
  | 'docx'

export interface WrongBookImportPreview {
  kind: 'wrong-questions'
  format: WrongBookImportDetectedFormat
  total: number
  preview: Record<string, unknown>[]
  columns: string[]
  warnings: string[]
}

/** 闸门用：完整解析草稿（含图字段），不落库 */
export interface WrongBookImportParseResult {
  kind: 'wrong-questions'
  format: WrongBookImportDetectedFormat
  warnings: string[]
  errors: { index: number; message: string }[]
  questions: Array<{
    stem: string
    answer?: string
    solution?: string
    subject?: string
    gradeSemester?: string
    source?: string
    questionType?: string
    difficultyStars?: number
    knowledgePoints?: string[]
    images?: { dataUrl: string; alt?: string }[]
    figureSvg?: string
    figureImage?: string
    figureSource?: 'svg' | 'image' | 'upload'
    /** 策略 (b)：可跳过 AI */
    skipAi: boolean
  }>
}

export interface WrongBookImportResult {
  /** 新建题并入本 */
  inserted: number
  /** 题库已有同指纹题，仅 markWrong 入本 */
  linked: number
  skipped: number
  errors: string[]
  warnings: string[]
}

export interface WrongBookImportInput {
  userId: number
  fileName: string
  /** Text payload (json/csv/md). Optional when base64 is set. */
  raw?: string
  /** Binary payload (xlsx/docx) as base64. */
  base64?: string
  /** Explicit format; otherwise sniffed from fileName. JSON 路径保持 wrong-notebook-questions v1 兼容。 */
  format?: WrongBookImportFormatHint
  defaultSubjectId?: number
  defaultGrade?: number
}

export interface ExamTemplate {
  paper: Paper
  bestScore: number | null
  attemptCount: number
}

/** IPC 统一响应结构，对齐 HTTP 语义：code=200 成功，4xx 参数错误，5xx 内部错误 */
export interface IpcResponse<T> {
  code: number
  message: string
  data?: T
}

export interface HistoryItem {
  id: number
  type: PaperType
  title: string
  subjectName: string
  grade: number
  questionCount: number
  correctCount: number
  score: number
  totalScore: number
  accuracy: number
  durationSec: number
  startedAt: string
  finishedAt: string | null
}

export interface DoingPracticeItem {
  id: number
  title: string
  subjectName: string
  questionCount: number
  startedAt: string
  resumable: boolean
}

/** 成长值等级信息 */
export interface GrowthLevel {
  index: number
  name: string
  min: number
  nextAt: number | null
}

export interface IncentiveOverview {
  growth: number
  level: GrowthLevel
  streak: number
  today: { answered: number; correct: number; accuracy: number }
  weekGrowth: number
}

export interface AchievementItem {
  code: string
  title: string
  description: string
  unlocked: boolean
  unlockedAt: string | null
}

export interface DailyChallenge {
  date: string
  question: Question
  answered: boolean
  isCorrect: boolean | null
  userAnswer: unknown
  answer: QuestionAnswer | null
  solution: string | null
}

export interface StudyCalendarDay {
  date: string
  answered: number
  correct: number
}

export interface GrowthPoint {
  date: string
  delta: number
}

/** 通用答题提交项，玩法类功能共用 */
export interface QuizAnswerInput {
  questionId: number
  answer: unknown
}

export type GoalKind = 'count' | 'accuracy'

export interface WeeklyGoal {
  weekStart: string
  kind: GoalKind
  target: number
  current: number
  achieved: boolean
}

export type LevelStatus = 'locked' | 'current' | 'passed'

export interface LevelNode {
  index: number
  knowledgeId: number
  name: string
  questionCount: number
  status: LevelStatus
  bestRate: number | null
}

export interface LevelQuiz {
  subjectId: number
  levelIndex: number
  name: string
  questions: Question[]
}

export interface LevelOutcome {
  rate: number
  correct: number
  total: number
  passed: boolean
  unlockedNext: boolean
  bestRate: number
}

export interface TimedChallenge {
  questions: Question[]
  seconds: number
  bestScore: number
  plays: number
}

export interface ChallengeOutcome {
  score: number
  correct: number
  wrong: number
  bestScore: number
  improved: boolean
}

export interface FamilyEntry {
  userId: number
  name: string
  correct: number
  total: number
  durationSec: number
  finishedAt: string | null
}

export interface FamilyMatchSummary {
  id: number
  title: string
  subjectId: number
  subjectName: string
  grade: number
  questionCount: number
  endDate: string | null
  createdAt: string
  entryCount: number
  joined: boolean
}

export interface FamilyMatchDetail extends FamilyMatchSummary {
  questions: Question[]
  entries: FamilyEntry[]
}

export interface FamilyOutcome {
  correct: number
  total: number
  durationSec: number
  entries: FamilyEntry[]
}

export interface PrintHistoryItem {
  id: number
  title: string
  subjectName: string
  grade: number | null
  questionCount: number
  pages: number
  createdAt: string
}

export interface PrintHistoryPage {
  items: PrintHistoryItem[]
  total: number
}

export type RelayStatus = 'running' | 'finished' | 'void'

export interface RelayMatch {
  id: number
  subjectId: number
  subjectName: string
  grade: number
  questionCount: number
  turnSeconds: number
  currentIndex: number
  currentUserId: number | null
  status: RelayStatus
  userA: number
  userB: number
  nameA: string
  nameB: string
  correctA: number
  correctB: number
  createdAt: string
  finishedAt: string | null
  winnerId: number | null
}

export interface RelayQuestionState {
  match: RelayMatch
  question: Question | null
  answered: { index: number; userId: number; isCorrect: boolean | null }[]
}

export interface RelayTurnOutcome {
  isCorrect: boolean | null
  finished: boolean
  winnerId: number | null
  state: RelayQuestionState
}

/** 自定义标题栏窗口控制 API，由 preload 暴露到渲染进程 */
export interface StudyWindowApi {
  minimize: () => void
  toggleMaximize: () => void
  close: () => void
  /** Sync frameless window chrome with light/dark surface (hex #rrggbb). */
  setBackgroundColor: (color: string) => void
  onMaximizeChange: (callback: (maximized: boolean) => void) => () => void
}

export interface StudyApi {
  invoke: (channel: string, payload?: unknown) => Promise<unknown>
  window: StudyWindowApi
}
