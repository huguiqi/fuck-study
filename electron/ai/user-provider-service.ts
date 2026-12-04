/**
 * 用户 AI 提供商设置：列出全局预置、读写当前用户选择。
 */

import {
  DEFAULT_AI_PROVIDER,
  getAiProviderMeta,
  isAiProviderId,
  listAiProviderMetas,
  type AiProviderId,
  type AiProviderOverride,
  type UserAiProviderView
} from '../../shared/ai-providers'
import { aiStatus, resolveAiRuntimeConfig } from './config'
import { readUserAiPrefs, setUserAiProvider } from './user-prefs'

export function listAiProviders() {
  return listAiProviderMetas().map((meta) => ({
    id: meta.id,
    name: meta.name,
    nameEn: meta.nameEn,
    authKind: meta.authKind,
    defaultBaseUrl: meta.defaultBaseUrl ?? '',
    defaultModel: meta.defaultModel ?? '',
    consoleUrl: meta.consoleUrl ?? '',
    fields: meta.fields ?? [],
    isDefault: meta.id === DEFAULT_AI_PROVIDER
  }))
}

function maskApiKey(apiKey: string | undefined): string {
  if (!apiKey) return ''
  if (apiKey.length <= 8) return '••••••••'
  return `${apiKey.slice(0, 3)}••••${apiKey.slice(-2)}`
}

export function getUserAiProvider(userId: number, provider?: string | null): UserAiProviderView {
  if (!Number.isInteger(userId) || userId <= 0) throw new Error('userId 无效')
  const prefs = readUserAiPrefs(userId)
  const id: AiProviderId =
    provider && isAiProviderId(provider) ? provider : prefs.provider || DEFAULT_AI_PROVIDER
  const override = prefs.overrides?.[id] ?? {}
  const meta = getAiProviderMeta(id)

  const status = aiStatus({
    userId,
    prefs: { provider: id, overrides: prefs.overrides }
  })

  return {
    userId,
    provider: id,
    override: {
      apiKey: override.apiKey ? maskApiKey(override.apiKey) : '',
      baseUrl: override.baseUrl ?? '',
      model: override.model ?? '',
      endpoint: override.endpoint ?? '',
      deployment: override.deployment ?? '',
      apiVersion: override.apiVersion ?? ''
    },
    hasApiKey: Boolean(override.apiKey),
    configured: status.configured,
    hint: status.hint || (meta.authKind === 'unsupported' ? '该渠道尚未接入' : ''),
    model: status.model,
    baseUrl: status.baseUrl
  }
}

export function setUserAiProviderService(
  userId: number,
  input: {
    provider: string
    /** 仅传用户改动的字段；apiKey 省略=保留原密钥，空串=清除 */
    override?: AiProviderOverride
    clearApiKey?: boolean
  }
): UserAiProviderView {
  if (!Number.isInteger(userId) || userId <= 0) throw new Error('userId 无效')
  if (!isAiProviderId(input.provider)) {
    throw new Error(`未知 AI 提供商: ${input.provider}`)
  }

  const override = input.override ? { ...input.override } : undefined
  if (override) {
    if (input.clearApiKey) {
      override.apiKey = ''
    } else if (override.apiKey !== undefined && override.apiKey.includes('•')) {
      // 掩码回传视为未修改
      delete override.apiKey
    }
  }

  setUserAiProvider(userId, {
    provider: input.provider,
    override
  })
  void resolveAiRuntimeConfig(userId)
  return getUserAiProvider(userId)
}
