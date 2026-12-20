export const IPC = {
  userList: 'user:list',
  userCreate: 'user:create',
  userUpdate: 'user:update',
  userDelete: 'user:delete',
  userVerifyPin: 'user:verify-pin',

  subjectList: 'subject:list',
  knowledgeTree: 'knowledge:tree',

  questionPage: 'question:page',
  questionCreate: 'question:create',
  questionUpdate: 'question:update',
  questionDelete: 'question:delete',
  questionTypeStats: 'question:type-stats',
  /** 按题读取 userData 媒体为 data URL / SVG */
  questionMedia: 'question:media',

  practiceCreate: 'practice:create',
  practiceGet: 'practice:get',
  practiceList: 'practice:list',
  practiceDoing: 'practice:doing',
  practiceDiscardDoing: 'practice:discard-doing',
  practiceAnswer: 'practice:answer',
  practiceFinish: 'practice:finish',
  practiceGrade: 'practice:grade',
  practiceResult: 'practice:result',

  examTemplates: 'exam:templates',
  examStart: 'exam:start',
  examGet: 'exam:get',
  examAnswer: 'exam:answer',
  examSubmit: 'exam:submit',
  examRecords: 'exam:records',
  examResult: 'exam:result',

  wrongPage: 'wrong:page',
  wrongAdd: 'wrong:add',
  /** 详情：编辑参考答案/解析/错答/错因（答析写 question，错答/错因写 wrong_book） */
  wrongUpdateFields: 'wrong:updateFields',
  wrongImportPreview: 'wrong:import-preview',
  wrongImportCommit: 'wrong:import-commit',
  /** 闸门：解析完整草稿（含 images/figure*），不落库 */
  wrongImportParse: 'wrong:import-parse',
  /** 规范化 fingerprint 查重 */
  wrongFindDuplicate: 'wrong:find-duplicate',
  // P2 AI channels: camelCase (agreed with UI slice / p2-parallel-split)
  wrongAiStatus: 'wrong:aiStatus',
  wrongAnalyzeImage: 'wrong:analyzeImage',
  wrongAnalyzeText: 'wrong:analyzeText',
  /** 照片自动分题（vision LLM，返回 0～1 regions） */
  wrongSplitImage: 'wrong:splitImage',
  /** 校验页「重新解答」：按校正后题干 reanswer（保留已有图字段） */
  wrongReanswer: 'wrong:reanswer',
  /** 仅识别知识点（对齐 WN AI 识别标签 preview） */
  wrongSuggestKnowledgeTags: 'wrong:suggestKnowledgeTags',
  wrongMinimaxCodeStatus: 'wrong:minimaxCodeStatus',
  wrongMinimaxCodeLoginStart: 'wrong:minimaxCodeLoginStart',
  wrongMinimaxCodeLoginPoll: 'wrong:minimaxCodeLoginPoll',
  wrongMinimaxCodeLogout: 'wrong:minimaxCodeLogout',
  wrongMinimaxCodeCheckin: 'wrong:minimaxCodeCheckin',
  // U4：全局预置 + 按用户选择
  aiListProviders: 'ai:listProviders',
  aiGetUserProvider: 'ai:getUserProvider',
  aiSetUserProvider: 'ai:setUserProvider',
  wrongMaster: 'wrong:master',
  wrongRemove: 'wrong:remove',
  wrongSummary: 'wrong:summary',

  characterList: 'character:list',
  characterDetail: 'character:detail',
  characterStrokeData: 'character:stroke-data',
  characterExplain: 'character:explain',

  ttsSynthesize: 'tts:synthesize',

  englishWords: 'english:words',

  asrStatus: 'asr:status',
  asrTranscribe: 'asr:transcribe',

  printSave: 'print:save',
  printPreview: 'print:preview',
  printPreviewPdf: 'print:preview-pdf',
  printPayload: 'print:payload',
  printReady: 'print:ready',
  printSaveJob: 'print:save-job',
  printPrint: 'print:print',
  printBuild: 'print:build',
  printGenerate: 'print:generate',
  printTemplateList: 'print-template:list',
  printTemplateGet: 'print-template:get',
  printTemplateSave: 'print-template:save',
  printTemplateDelete: 'print-template:delete',
  printBatch: 'print:batch',

  statsOverview: 'stats:overview',
  statsSubjects: 'stats:subjects',
  statsTrend: 'stats:trend',

  incentiveOverview: 'incentive:overview',
  incentiveAchievements: 'incentive:achievements',
  incentiveDailyGet: 'incentive:daily-get',
  incentiveDailyAnswer: 'incentive:daily-answer',
  incentiveCalendar: 'incentive:calendar',
  incentiveGrowth: 'incentive:growth',

  goalGet: 'goal:get',
  goalSet: 'goal:set',

  levelList: 'level:list',
  levelStart: 'level:start',
  levelSubmit: 'level:submit',

  challengeStart: 'challenge:start',
  challengeSubmit: 'challenge:submit',

  familyList: 'family:list',
  familyCreate: 'family:create',
  familyGet: 'family:get',
  familySubmit: 'family:submit',

  portfolioList: 'portfolio:list',
  portfolioRemove: 'portfolio:remove',

  relayCreate: 'relay:create',
  relayGet: 'relay:get',
  relayAnswer: 'relay:answer',
  relayVoid: 'relay:void',
  relayHistory: 'relay:history',

  importPreview: 'import:preview',
  importParseDrafts: 'import:parseDrafts',
  importCommit: 'import:commit'
} as const

export const IPC_CHANNELS = Object.values(IPC) as string[]
