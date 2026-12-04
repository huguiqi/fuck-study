import {
  DEFAULT_AI_PROVIDER,
  isAiProviderId,
  isVendorProviderId,
  type AiProviderId,
  type AiProviderOverride,
  type UserAiProviderPrefs
} from '../../shared/ai-providers'
import { MINIMAX_CODE_SITES, type MiniMaxCodeSite } from './minimax-code/constants'
import { readMiniMaxCodeState } from './minimax-code/store'
import { readUserAiPrefs } from './user-prefs'
import {
  isVendorProvider,
  resolveVendorConfig,
  type VendorProviderId,
  VENDOR_PRESETS
} from './vendor-presets'

export interface ResolveAiOptions {
  userId?: number | null
  /** 不落盘的临时偏好（设置页预览非当前渠道） */
  prefs?: UserAiProviderPrefs | null
}

export interface AiRuntimeConfig {
  provider: string
  apiKey: string
  baseUrl: string
  model: string
  configured: boolean
  /** MiniMax Code OAuth 站点 */
  minimaxCodeSite?: MiniMaxCodeSite
  /** Azure 专用（client 拼 chat/completions URL） */
  azure?: {
    endpoint: string
    deployment: string
    apiVersion: string
  }
}

function env(name: string): string {
  return (process.env[name] ?? '').trim()
}

function readPrefix(prefix: string): { apiKey: string; baseUrl: string; model: string } {
  return {
    apiKey: env(`${prefix}_API_KEY`),
    baseUrl: env(`${prefix}_BASE_URL`),
    model: env(`${prefix}_MODEL`)
  }
}

function loadPrefs(opts?: ResolveAiOptions | number | null): UserAiProviderPrefs | null {
  if (opts && typeof opts === 'object' && opts.prefs) return opts.prefs
  const userId =
    typeof opts === 'number'
      ? opts
      : opts && typeof opts === 'object'
        ? opts.userId
        : opts
  if (userId && Number.isInteger(userId) && userId > 0) return readUserAiPrefs(userId)
  return null
}

function resolveProviderId(opts?: ResolveAiOptions | number | null): AiProviderId {
  const prefs = loadPrefs(opts)
  if (prefs && isAiProviderId(prefs.provider)) return prefs.provider
  const fromEnv = env('AI_PROVIDER').toLowerCase()
  if (isAiProviderId(fromEnv)) return fromEnv
  return DEFAULT_AI_PROVIDER
}

function userOverride(
  opts: ResolveAiOptions | number | null | undefined,
  provider: AiProviderId
): AiProviderOverride {
  const prefs = loadPrefs(opts)
  return prefs?.overrides?.[provider] ?? {}
}

function resolveOpenAi(override: AiProviderOverride): AiRuntimeConfig {
  const apiKey = override.apiKey || env('OPENAI_API_KEY')
  return {
    provider: 'openai',
    apiKey,
    baseUrl: override.baseUrl || env('OPENAI_BASE_URL') || 'https://api.openai.com/v1',
    model: override.model || env('OPENAI_MODEL') || 'gpt-4o',
    configured: Boolean(apiKey)
  }
}

function resolveAzure(override: AiProviderOverride): AiRuntimeConfig {
  const apiKey = override.apiKey || env('AZURE_OPENAI_API_KEY')
  const endpoint = (override.endpoint || env('AZURE_OPENAI_ENDPOINT')).replace(/\/+$/, '')
  const deployment = override.deployment || env('AZURE_OPENAI_DEPLOYMENT')
  const version = override.apiVersion || env('AZURE_OPENAI_API_VERSION') || '2024-06-01'
  const model = override.model || env('AZURE_OPENAI_MODEL') || deployment
  const baseUrl = endpoint && deployment ? `${endpoint}/openai/deployments/${deployment}` : ''
  return {
    provider: 'azure',
    apiKey,
    baseUrl: baseUrl ? `${baseUrl}?api-version=${version}` : '',
    model,
    configured: Boolean(apiKey && endpoint && deployment),
    azure: { endpoint, deployment, apiVersion: version }
  }
}

function resolveMiniMaxCode(provider: 'minimax-code' | 'minimax-code-global', override: AiProviderOverride): AiRuntimeConfig {
  const site: MiniMaxCodeSite = provider === 'minimax-code-global' ? 'global' : 'cn'
  const account = readMiniMaxCodeState(site).account
  const modelEnv = site === 'global' ? env('MINIMAX_CODE_GLOBAL_MODEL') : env('MINIMAX_CODE_MODEL')
  return {
    provider,
    apiKey: '',
    baseUrl: MINIMAX_CODE_SITES[site].llmBaseUrl,
    model: override.model || modelEnv || MINIMAX_CODE_SITES[site].defaultModel,
    configured: Boolean(account && !account.invalid),
    minimaxCodeSite: site
  }
}

function resolveVendor(provider: VendorProviderId, override: AiProviderOverride): AiRuntimeConfig {
  const fromEnv = readPrefix(VENDOR_PRESETS[provider].envPrefix)
  const resolved = resolveVendorConfig(provider, {
    apiKey: override.apiKey || fromEnv.apiKey || undefined,
    baseUrl: override.baseUrl || fromEnv.baseUrl || undefined,
    model: override.model || fromEnv.model || undefined
  })
  return {
    provider,
    ...resolved,
    configured: Boolean(resolved.apiKey)
  }
}

/**
 * 解析当前 AI 运行时配置。
 * - 有 userId：优先该用户在 userData/ai-user-prefs 中的选择与覆盖
 * - 可传 prefs 做不落盘预览
 * - 否则：环境变量 AI_PROVIDER / *_API_KEY（开发与无用户场景）
 * - 默认：minimax-code
 */
export function resolveAiRuntimeConfig(
  userIdOrOpts?: number | null | ResolveAiOptions
): AiRuntimeConfig {
  const provider = resolveProviderId(userIdOrOpts)
  const override = userOverride(userIdOrOpts, provider)

  if (provider === 'openai') return resolveOpenAi(override)
  if (provider === 'azure') return resolveAzure(override)
  if (provider === 'minimax-code' || provider === 'minimax-code-global') {
    return resolveMiniMaxCode(provider, override)
  }
  if (provider === 'anthropic' || provider === 'gemini') {
    return {
      provider,
      apiKey: '',
      baseUrl: '',
      model: '',
      configured: false
    }
  }
  if (!isVendorProvider(provider)) {
    return {
      provider,
      apiKey: '',
      baseUrl: '',
      model: '',
      configured: false
    }
  }
  return resolveVendor(provider as VendorProviderId, override)
}

export function aiStatus(userIdOrOpts?: number | null | ResolveAiOptions): {
  configured: boolean
  provider: string
  model: string
  baseUrl: string
  hint: string
} {
  const cfg = resolveAiRuntimeConfig(userIdOrOpts)
  if (cfg.provider === 'anthropic' || cfg.provider === 'gemini') {
    return {
      configured: false,
      provider: cfg.provider,
      model: '',
      baseUrl: '',
      hint: `P2 主进程当前通过 OpenAI 兼容 Chat Completions 调用；请改用 minimax（或 glm/qwen/openai/ollama 等）并配置对应 API Key`
    }
  }
  const isMiniMaxCode = cfg.provider === 'minimax-code' || cfg.provider === 'minimax-code-global'
  if (
    !isVendorProviderId(cfg.provider) &&
    cfg.provider !== 'openai' &&
    cfg.provider !== 'azure' &&
    !isMiniMaxCode
  ) {
    return {
      configured: false,
      provider: cfg.provider,
      model: '',
      baseUrl: '',
      hint: `未知 AI 提供商=${cfg.provider}；默认可用 minimax-code`
    }
  }
  if (!cfg.configured) {
    if (isMiniMaxCode) {
      return {
        configured: false,
        provider: cfg.provider,
        model: cfg.model,
        baseUrl: cfg.baseUrl,
        hint: 'MiniMax Code 未登录：在设置页或 AI 识别对话框完成设备码登录（凭据存本机 userData/minimax-code.json）'
      }
    }
    const prefix =
      cfg.provider === 'openai'
        ? 'OPENAI'
        : cfg.provider === 'azure'
          ? 'AZURE_OPENAI'
          : isVendorProvider(cfg.provider)
            ? VENDOR_PRESETS[cfg.provider].envPrefix
            : 'MINIMAX'
    return {
      configured: false,
      provider: cfg.provider,
      model: cfg.model,
      baseUrl: cfg.baseUrl,
      hint: `未配置 API Key（可在设置页填写，或设本机环境变量 ${prefix}_API_KEY；勿写入仓库）`
    }
  }
  return {
    configured: true,
    provider: cfg.provider,
    model: cfg.model,
    baseUrl: cfg.baseUrl,
    hint: ''
  }
}
