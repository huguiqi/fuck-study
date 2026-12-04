/**
 * 全局 AI 提供商预置清单（与 wrong-notebook AI_PROVIDER_IDS / VENDOR_PRESETS 对齐）。
 * 纯数据，主进程与渲染进程均可引用；密钥不在此文件。
 */

export const VENDOR_PROVIDER_IDS = [
  'minimax',
  'glm',
  'deepseek',
  'kimi',
  'qwen',
  'stepfun',
  'volcengine',
  'volcengine-agent',
  'volcengine-coding',
  'volcengine-free',
  'siliconflow',
  'siliconflow-global',
  'ollama',
  'openai-responses'
] as const

export type VendorProviderId = (typeof VENDOR_PROVIDER_IDS)[number]

/** 设置页下拉顺序：vendor → MiniMax Code → 一等渠道 */
export const AI_PROVIDER_IDS = [
  ...VENDOR_PROVIDER_IDS,
  'minimax-code',
  'minimax-code-global',
  'anthropic',
  'azure',
  'openai',
  'gemini'
] as const

export type AiProviderId = (typeof AI_PROVIDER_IDS)[number]

export const DEFAULT_AI_PROVIDER: AiProviderId = 'minimax-code'

export type AiProviderAuthKind = 'api-key' | 'oauth' | 'unsupported'

export interface AiProviderMeta {
  id: AiProviderId
  name: string
  nameEn: string
  authKind: AiProviderAuthKind
  /** API Key 类渠道的默认 baseUrl / model（展示用；实际解析见主进程 preset） */
  defaultBaseUrl?: string
  defaultModel?: string
  consoleUrl?: string
  /** Azure 等特殊字段 */
  fields?: Array<'apiKey' | 'baseUrl' | 'model' | 'endpoint' | 'deployment' | 'apiVersion'>
}

const VENDOR_META: Record<VendorProviderId, Omit<AiProviderMeta, 'id' | 'authKind'>> = {
  minimax: {
    name: 'MiniMax',
    nameEn: 'MiniMax',
    defaultBaseUrl: 'https://api.minimax.cn/v1',
    defaultModel: 'MiniMax-M3.1-Flash',
    consoleUrl: 'https://platform.minimax.cn',
    fields: ['apiKey', 'baseUrl', 'model']
  },
  glm: {
    name: '智谱 GLM',
    nameEn: 'Zhipu GLM',
    defaultBaseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    defaultModel: 'glm-5.3-flash',
    consoleUrl: 'https://open.bigmodel.cn',
    fields: ['apiKey', 'baseUrl', 'model']
  },
  deepseek: {
    name: 'DeepSeek',
    nameEn: 'DeepSeek',
    defaultBaseUrl: 'https://api.deepseek.com',
    defaultModel: 'deepseek-v4-flash',
    consoleUrl: 'https://platform.deepseek.com',
    fields: ['apiKey', 'baseUrl', 'model']
  },
  kimi: {
    name: 'Kimi',
    nameEn: 'Kimi',
    defaultBaseUrl: 'https://api.moonshot.cn/v1',
    defaultModel: 'kimi-k3.1-pro',
    consoleUrl: 'https://platform.kimi.com',
    fields: ['apiKey', 'baseUrl', 'model']
  },
  qwen: {
    name: '千问 Qwen',
    nameEn: 'Qwen',
    defaultBaseUrl: 'https://token-plan.cn-beijing.maas.aliyuncs.com/compatible-mode/v1',
    defaultModel: 'qwen3.8-max',
    consoleUrl: 'https://bailian.console.aliyun.com',
    fields: ['apiKey', 'baseUrl', 'model']
  },
  stepfun: {
    name: '阶跃星辰 StepFun',
    nameEn: 'StepFun',
    defaultBaseUrl: 'https://api.stepfun.com/step_plan/v1',
    defaultModel: 'step-5-preview',
    consoleUrl: 'https://platform.stepfun.com',
    fields: ['apiKey', 'baseUrl', 'model']
  },
  volcengine: {
    name: '火山引擎 豆包',
    nameEn: 'Volcengine Doubao',
    defaultBaseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
    defaultModel: 'doubao-seed-evolving',
    consoleUrl: 'https://console.volcengine.com/ark',
    fields: ['apiKey', 'baseUrl', 'model']
  },
  'volcengine-agent': {
    name: '火山引擎 Agent Plan',
    nameEn: 'Volcengine Agent Plan',
    defaultBaseUrl: 'https://ark.cn-beijing.volces.com/api/plan/v3',
    defaultModel: 'doubao-seed-evolving',
    consoleUrl: 'https://console.volcengine.com/ark',
    fields: ['apiKey', 'baseUrl', 'model']
  },
  'volcengine-coding': {
    name: '火山引擎 Coding Plan',
    nameEn: 'Volcengine Coding Plan',
    defaultBaseUrl: 'https://ark.cn-beijing.volces.com/api/coding/v3',
    defaultModel: 'doubao-seed-evolving',
    consoleUrl: 'https://console.volcengine.com/ark',
    fields: ['apiKey', 'baseUrl', 'model']
  },
  'volcengine-free': {
    name: '火山引擎（免费试用）',
    nameEn: 'Volcengine (free trial)',
    defaultBaseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
    defaultModel: 'doubao-seed-evolving',
    consoleUrl: 'https://console.volcengine.com/ark',
    fields: ['apiKey', 'baseUrl', 'model']
  },
  siliconflow: {
    name: '硅基流动 SiliconFlow',
    nameEn: 'SiliconFlow',
    defaultBaseUrl: 'https://api.siliconflow.cn/v1',
    defaultModel: 'THUDM/GLM-Z1-9B-0414',
    consoleUrl: 'https://cloud.siliconflow.cn',
    fields: ['apiKey', 'baseUrl', 'model']
  },
  'siliconflow-global': {
    name: '硅基流动（国际站）',
    nameEn: 'SiliconFlow (international)',
    defaultBaseUrl: 'https://api.siliconflow.com/v1',
    defaultModel: 'Qwen/Qwen2.5-VL-7B-Instruct',
    consoleUrl: 'https://cloud.siliconflow.com',
    fields: ['apiKey', 'baseUrl', 'model']
  },
  ollama: {
    name: 'Ollama（本地）',
    nameEn: 'Ollama (local)',
    defaultBaseUrl: 'http://localhost:11434/v1',
    defaultModel: 'qwen3-vl:8b',
    consoleUrl: 'https://ollama.com',
    fields: ['apiKey', 'baseUrl', 'model']
  },
  'openai-responses': {
    name: 'OpenAI Responses API（通用）',
    nameEn: 'OpenAI Responses API (compatible)',
    defaultBaseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o',
    consoleUrl: 'https://platform.openai.com/api-keys',
    fields: ['apiKey', 'baseUrl', 'model']
  }
}

const BUILTIN_META: Record<Exclude<AiProviderId, VendorProviderId>, Omit<AiProviderMeta, 'id'>> = {
  'minimax-code': {
    name: 'MiniMax Code OAuth',
    nameEn: 'MiniMax Code OAuth',
    authKind: 'oauth',
    defaultModel: 'MiniMax-M3.1-Flash',
    consoleUrl: 'https://platform.minimaxi.com',
    fields: ['model']
  },
  'minimax-code-global': {
    name: 'MiniMax Code OAuth（国际版）',
    nameEn: 'MiniMax Code OAuth (international)',
    authKind: 'oauth',
    defaultModel: 'MiniMax-M3.1-Flash',
    consoleUrl: 'https://platform.minimax.io',
    fields: ['model']
  },
  openai: {
    name: 'OpenAI / Compatible',
    nameEn: 'OpenAI / Compatible',
    authKind: 'api-key',
    defaultBaseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o',
    consoleUrl: 'https://platform.openai.com/api-keys',
    fields: ['apiKey', 'baseUrl', 'model']
  },
  azure: {
    name: 'Azure OpenAI',
    nameEn: 'Azure OpenAI',
    authKind: 'api-key',
    defaultModel: 'gpt-4o',
    consoleUrl: 'https://portal.azure.com',
    fields: ['apiKey', 'endpoint', 'deployment', 'apiVersion', 'model']
  },
  anthropic: {
    name: 'Anthropic / Compatible',
    nameEn: 'Anthropic / Compatible',
    authKind: 'unsupported',
    fields: ['apiKey', 'baseUrl', 'model']
  },
  gemini: {
    name: 'Google Gemini',
    nameEn: 'Google Gemini',
    authKind: 'unsupported',
    fields: ['apiKey', 'baseUrl', 'model']
  }
}

export function isAiProviderId(value: unknown): value is AiProviderId {
  return typeof value === 'string' && (AI_PROVIDER_IDS as readonly string[]).includes(value)
}

export function isVendorProviderId(value: unknown): value is VendorProviderId {
  return typeof value === 'string' && (VENDOR_PROVIDER_IDS as readonly string[]).includes(value)
}

export function getAiProviderMeta(id: AiProviderId): AiProviderMeta {
  if (isVendorProviderId(id)) {
    return { id, authKind: 'api-key', ...VENDOR_META[id] }
  }
  return { id, ...BUILTIN_META[id] }
}

export function listAiProviderMetas(): AiProviderMeta[] {
  return AI_PROVIDER_IDS.map(getAiProviderMeta)
}

export function aiProviderDisplayName(id: AiProviderId, language: 'zh' | 'en' = 'zh'): string {
  const meta = getAiProviderMeta(id)
  return language === 'zh' ? meta.name : meta.nameEn
}

/** 单渠道用户覆盖（密钥仅本机 userData，不进仓库） */
export interface AiProviderOverride {
  apiKey?: string
  baseUrl?: string
  model?: string
  /** Azure */
  endpoint?: string
  deployment?: string
  apiVersion?: string
}

/** 按登录用户持久化的 AI 偏好 */
export interface UserAiProviderPrefs {
  provider: AiProviderId
  /** 各渠道私有覆盖；仅保存当前用户自己的 Key/URL/Model */
  overrides?: Partial<Record<AiProviderId, AiProviderOverride>>
}

export interface UserAiProviderView {
  userId: number
  provider: AiProviderId
  override: AiProviderOverride
  /** 返回给 UI 时密钥脱敏 */
  hasApiKey: boolean
  configured: boolean
  hint: string
  model: string
  baseUrl: string
}
