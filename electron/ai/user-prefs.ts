/**
 * 按登录用户（SQLite user.id）持久化 AI 提供商选择与密钥覆盖。
 * 存 userData/ai-user-prefs/<userId>.json（mode 0o600），不入库、不进 git。
 */

import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { app } from 'electron'
import {
  DEFAULT_AI_PROVIDER,
  isAiProviderId,
  type AiProviderId,
  type AiProviderOverride,
  type UserAiProviderPrefs
} from '../../shared/ai-providers'

function prefsDir(): string {
  if (process.env.STUDY_AI_USER_PREFS_DIR) return process.env.STUDY_AI_USER_PREFS_DIR
  try {
    return join(app.getPath('userData'), 'ai-user-prefs')
  } catch {
    return join(process.cwd(), 'ai-user-prefs')
  }
}

function prefsPath(userId: number): string {
  return join(prefsDir(), `${userId}.json`)
}

function sanitizeOverride(raw: unknown): AiProviderOverride {
  if (!raw || typeof raw !== 'object') return {}
  const o = raw as Record<string, unknown>
  const out: AiProviderOverride = {}
  if (typeof o.apiKey === 'string') out.apiKey = o.apiKey
  if (typeof o.baseUrl === 'string') out.baseUrl = o.baseUrl
  if (typeof o.model === 'string') out.model = o.model
  if (typeof o.endpoint === 'string') out.endpoint = o.endpoint
  if (typeof o.deployment === 'string') out.deployment = o.deployment
  if (typeof o.apiVersion === 'string') out.apiVersion = o.apiVersion
  return out
}

function parsePrefs(raw: unknown): UserAiProviderPrefs {
  if (!raw || typeof raw !== 'object') {
    return { provider: DEFAULT_AI_PROVIDER, overrides: {} }
  }
  const data = raw as Record<string, unknown>
  const provider = isAiProviderId(data.provider) ? data.provider : DEFAULT_AI_PROVIDER
  const overrides: Partial<Record<AiProviderId, AiProviderOverride>> = {}
  if (data.overrides && typeof data.overrides === 'object') {
    for (const [key, value] of Object.entries(data.overrides as Record<string, unknown>)) {
      if (isAiProviderId(key)) overrides[key] = sanitizeOverride(value)
    }
  }
  return { provider, overrides }
}

export function readUserAiPrefs(userId: number): UserAiProviderPrefs {
  if (!Number.isInteger(userId) || userId <= 0) {
    return { provider: DEFAULT_AI_PROVIDER, overrides: {} }
  }
  try {
    const parsed = JSON.parse(readFileSync(prefsPath(userId), 'utf-8')) as unknown
    return parsePrefs(parsed)
  } catch {
    return { provider: DEFAULT_AI_PROVIDER, overrides: {} }
  }
}

export function writeUserAiPrefs(userId: number, prefs: UserAiProviderPrefs): UserAiProviderPrefs {
  if (!Number.isInteger(userId) || userId <= 0) {
    throw new Error('userId 无效')
  }
  const provider = isAiProviderId(prefs.provider) ? prefs.provider : DEFAULT_AI_PROVIDER
  const next: UserAiProviderPrefs = {
    provider,
    overrides: prefs.overrides ?? {}
  }
  const file = prefsPath(userId)
  mkdirSync(dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.tmp`
  writeFileSync(tmp, JSON.stringify(next, null, 2), { mode: 0o600 })
  renameSync(tmp, file)
  return next
}

/** 更新当前选中提供商，并可写入该渠道覆盖（apiKey 空串表示清除） */
export function setUserAiProvider(
  userId: number,
  input: {
    provider: AiProviderId
    override?: AiProviderOverride
  }
): UserAiProviderPrefs {
  const current = readUserAiPrefs(userId)
  const overrides = { ...(current.overrides ?? {}) }
  if (input.override) {
    const prev = overrides[input.provider] ?? {}
    const merged: AiProviderOverride = { ...prev }
    for (const key of ['apiKey', 'baseUrl', 'model', 'endpoint', 'deployment', 'apiVersion'] as const) {
      if (input.override[key] !== undefined) {
        const value = input.override[key]?.trim() ?? ''
        if (value) merged[key] = value
        else delete merged[key]
      }
    }
    overrides[input.provider] = merged
  }
  return writeUserAiPrefs(userId, { provider: input.provider, overrides })
}

export function getUserProviderOverride(
  userId: number,
  provider?: AiProviderId
): { provider: AiProviderId; override: AiProviderOverride } {
  const prefs = readUserAiPrefs(userId)
  const id = provider && isAiProviderId(provider) ? provider : prefs.provider
  return { provider: id, override: prefs.overrides?.[id] ?? {} }
}
