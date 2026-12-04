/**
 * 与 wrong-notebook `src/lib/ai/vendor-presets.ts` 对齐的 OpenAI 兼容渠道预设（纯数据）。
 * 不引入 React/Next；env 前缀：`<PREFIX>_API_KEY` / `_BASE_URL` / `_MODEL`。
 */

export interface VendorPreset {
  name: string
  nameEn: string
  baseUrl: string
  model: string
  envPrefix: string
  consoleUrl: string
  defaultApiKey?: string
}

export const VENDOR_PRESETS = {
  minimax: {
    name: 'MiniMax',
    nameEn: 'MiniMax',
    baseUrl: 'https://api.minimax.cn/v1',
    model: 'MiniMax-M3.1-Flash',
    envPrefix: 'MINIMAX',
    consoleUrl: 'https://platform.minimax.cn'
  },
  glm: {
    name: '智谱 GLM',
    nameEn: 'Zhipu GLM',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    model: 'glm-5.3-flash',
    envPrefix: 'GLM',
    consoleUrl: 'https://open.bigmodel.cn'
  },
  deepseek: {
    name: 'DeepSeek',
    nameEn: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com',
    model: 'deepseek-v4-flash',
    envPrefix: 'DEEPSEEK',
    consoleUrl: 'https://platform.deepseek.com'
  },
  kimi: {
    name: 'Kimi',
    nameEn: 'Kimi',
    baseUrl: 'https://api.moonshot.cn/v1',
    model: 'kimi-k3.1-pro',
    envPrefix: 'KIMI',
    consoleUrl: 'https://platform.kimi.com'
  },
  qwen: {
    name: '千问 Qwen',
    nameEn: 'Qwen',
    baseUrl: 'https://token-plan.cn-beijing.maas.aliyuncs.com/compatible-mode/v1',
    model: 'qwen3.8-max',
    envPrefix: 'QWEN',
    consoleUrl: 'https://bailian.console.aliyun.com'
  },
  stepfun: {
    name: '阶跃星辰 StepFun',
    nameEn: 'StepFun',
    baseUrl: 'https://api.stepfun.com/step_plan/v1',
    model: 'step-5-preview',
    envPrefix: 'STEPFUN',
    consoleUrl: 'https://platform.stepfun.com'
  },
  volcengine: {
    name: '火山引擎 豆包',
    nameEn: 'Volcengine Doubao',
    baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
    model: 'doubao-seed-evolving',
    envPrefix: 'VOLCENGINE',
    consoleUrl: 'https://console.volcengine.com/ark'
  },
  'volcengine-agent': {
    name: '火山引擎 Agent Plan',
    nameEn: 'Volcengine Agent Plan',
    baseUrl: 'https://ark.cn-beijing.volces.com/api/plan/v3',
    model: 'doubao-seed-evolving',
    envPrefix: 'VOLCENGINE_AGENT',
    consoleUrl: 'https://console.volcengine.com/ark'
  },
  'volcengine-coding': {
    name: '火山引擎 Coding Plan',
    nameEn: 'Volcengine Coding Plan',
    baseUrl: 'https://ark.cn-beijing.volces.com/api/coding/v3',
    model: 'doubao-seed-evolving',
    envPrefix: 'VOLCENGINE_CODING',
    consoleUrl: 'https://console.volcengine.com/ark'
  },
  'volcengine-free': {
    name: '火山引擎（免费试用）',
    nameEn: 'Volcengine (free trial)',
    baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
    model: 'doubao-seed-evolving',
    envPrefix: 'VOLCENGINE_FREE',
    consoleUrl: 'https://console.volcengine.com/ark'
  },
  siliconflow: {
    name: '硅基流动 SiliconFlow',
    nameEn: 'SiliconFlow',
    baseUrl: 'https://api.siliconflow.cn/v1',
    model: 'THUDM/GLM-Z1-9B-0414',
    envPrefix: 'SILICONFLOW',
    consoleUrl: 'https://cloud.siliconflow.cn'
  },
  'siliconflow-global': {
    name: '硅基流动（国际站）',
    nameEn: 'SiliconFlow (international)',
    baseUrl: 'https://api.siliconflow.com/v1',
    model: 'Qwen/Qwen2.5-VL-7B-Instruct',
    envPrefix: 'SILICONFLOW_GLOBAL',
    consoleUrl: 'https://cloud.siliconflow.com'
  },
  ollama: {
    name: 'Ollama（本地）',
    nameEn: 'Ollama (local)',
    baseUrl: 'http://localhost:11434/v1',
    model: 'qwen3-vl:8b',
    envPrefix: 'OLLAMA',
    consoleUrl: 'https://ollama.com',
    defaultApiKey: 'ollama'
  },
  'openai-responses': {
    name: 'OpenAI Responses API（通用）',
    nameEn: 'OpenAI Responses API (compatible)',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o',
    envPrefix: 'OPENAI_RESPONSES',
    consoleUrl: 'https://platform.openai.com/api-keys'
  }
} as const satisfies Record<string, VendorPreset>

export type VendorProviderId = keyof typeof VENDOR_PRESETS

export const VENDOR_PROVIDER_IDS = Object.keys(VENDOR_PRESETS) as VendorProviderId[]

export function isVendorProvider(provider: unknown): provider is VendorProviderId {
  return typeof provider === 'string' && Object.prototype.hasOwnProperty.call(VENDOR_PRESETS, provider)
}

export function getVendorName(provider: VendorProviderId, language: string): string {
  const preset = VENDOR_PRESETS[provider]
  return language === 'zh' ? preset.name : preset.nameEn
}

export function hasDefaultApiKey(provider: VendorProviderId): boolean {
  return Boolean((VENDOR_PRESETS[provider] as VendorPreset).defaultApiKey)
}

export function resolveVendorConfig(
  provider: VendorProviderId,
  overrides?: { apiKey?: string; baseUrl?: string; model?: string }
): { apiKey: string; baseUrl: string; model: string } {
  const preset: VendorPreset = VENDOR_PRESETS[provider]
  return {
    apiKey: overrides?.apiKey || preset.defaultApiKey || '',
    baseUrl: overrides?.baseUrl || preset.baseUrl,
    model: overrides?.model || preset.model
  }
}
