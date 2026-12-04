/**
 * 对齐 wrong-notebook `src/lib/minimax-code/constants.ts`（去掉 ThinkingLevel 依赖）。
 */

export type MiniMaxCodeSite = 'cn' | 'global'

export interface MiniMaxCodeSiteConfig {
  accountBase: string
  agentBase: string
  llmBaseUrl: string
  defaultModel: string
  models: readonly string[]
}

export const MINIMAX_CODE_SITES: Record<MiniMaxCodeSite, MiniMaxCodeSiteConfig> = {
  cn: {
    accountBase: 'https://account.minimax.cn',
    agentBase: 'https://agent.minimax.cn',
    llmBaseUrl: 'https://agent.minimax.cn/mavis/api/v1/llm',
    defaultModel: 'MiniMax-M3.1-Flash',
    models: ['MiniMax-M3.1-Flash', 'MiniMax-M3', 'MiniMax-M2.7-highspeed', 'MiniMax-M2.7']
  },
  global: {
    accountBase: 'https://account.minimax.io',
    agentBase: 'https://agent.minimax.io',
    llmBaseUrl: 'https://agent.minimax.io/mavis/api/v1/llm',
    defaultModel: 'MiniMax-M3.1-Flash',
    models: [
      'MiniMax-M3.1-Flash',
      'MiniMax-M3.1-Flash-Preview',
      'MiniMax-M3',
      'MiniMax-M2.7-highspeed',
      'MiniMax-M2.7'
    ]
  }
}

export const MINIMAX_CODE_SITE_IDS = Object.keys(MINIMAX_CODE_SITES) as MiniMaxCodeSite[]

export function isMiniMaxCodeSite(value: unknown): value is MiniMaxCodeSite {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(MINIMAX_CODE_SITES, value)
}

export function resolveMiniMaxCodeSite(value: string | null | undefined): MiniMaxCodeSite {
  return isMiniMaxCodeSite(value) ? value : 'cn'
}

export const MINIMAX_CODE_HEADERS = {
  'User-Agent': 'MiniMaxAgent',
  'X-Mavis-Agent-Id': 'main'
} as const

export interface MiniMaxCodeConfig {
  model?: string
  /** 每日自动签到，默认开启（MINIMAX_CODE_AUTO_CHECKIN !== 'false'） */
  autoCheckin?: boolean
}
