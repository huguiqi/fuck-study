import { isVendorProvider, resolveVendorConfig, type VendorProviderId, VENDOR_PRESETS } from './vendor-presets'

export interface AiRuntimeConfig {
  provider: string
  apiKey: string
  baseUrl: string
  model: string
  configured: boolean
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

/** 解析 AI_PROVIDER（默认 minimax），与 wrong-notebook 环境变量约定一致 */
export function resolveAiRuntimeConfig(): AiRuntimeConfig {
  const provider = (env('AI_PROVIDER') || 'minimax').toLowerCase()

  if (provider === 'openai') {
    const apiKey = env('OPENAI_API_KEY')
    return {
      provider: 'openai',
      apiKey,
      baseUrl: env('OPENAI_BASE_URL') || 'https://api.openai.com/v1',
      model: env('OPENAI_MODEL') || 'gpt-4o',
      configured: Boolean(apiKey)
    }
  }

  if (provider === 'azure') {
    const apiKey = env('AZURE_OPENAI_API_KEY')
    const endpoint = env('AZURE_OPENAI_ENDPOINT').replace(/\/+$/, '')
    const deployment = env('AZURE_OPENAI_DEPLOYMENT')
    const version = env('AZURE_OPENAI_API_VERSION') || '2024-06-01'
    const baseUrl = endpoint
      ? `${endpoint}/openai/deployments/${deployment}`
      : ''
    return {
      provider: 'azure',
      apiKey,
      baseUrl: baseUrl ? `${baseUrl}?api-version=${version}` : '',
      model: env('AZURE_OPENAI_MODEL') || deployment,
      configured: Boolean(apiKey && endpoint && deployment)
    }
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

  const vendor = provider as VendorProviderId
  const fromEnv = readPrefix(VENDOR_PRESETS[vendor].envPrefix)
  const resolved = resolveVendorConfig(vendor, {
    apiKey: fromEnv.apiKey || undefined,
    baseUrl: fromEnv.baseUrl || undefined,
    model: fromEnv.model || undefined
  })
  return {
    provider: vendor,
    ...resolved,
    configured: Boolean(resolved.apiKey)
  }
}

export function aiStatus(): {
  configured: boolean
  provider: string
  model: string
  baseUrl: string
  hint: string
} {
  const cfg = resolveAiRuntimeConfig()
  if (cfg.provider === 'anthropic' || cfg.provider === 'gemini') {
    return {
      configured: false,
      provider: cfg.provider,
      model: '',
      baseUrl: '',
      hint: `P2 主进程当前通过 OpenAI 兼容 Chat Completions 调用；请改用 AI_PROVIDER=minimax（或 glm/qwen/openai/ollama 等）并配置对应 *_API_KEY`
    }
  }
  if (!isVendorProvider(cfg.provider) && cfg.provider !== 'openai' && cfg.provider !== 'azure') {
    return {
      configured: false,
      provider: cfg.provider,
      model: '',
      baseUrl: '',
      hint: `未知 AI_PROVIDER=${cfg.provider}；默认可用 minimax`
    }
  }
  if (!cfg.configured) {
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
      hint: `未配置 ${prefix}_API_KEY（本机环境变量，勿写入仓库）`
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
