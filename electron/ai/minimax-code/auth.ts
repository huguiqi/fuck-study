/**
 * 对齐 wrong-notebook minimax-code/auth.ts。
 */

import {
  fetchProfile,
  MiniMaxCodeAuthError,
  pollDeviceLogin,
  refreshTokens,
  startDeviceLogin
} from './api'
import type { MiniMaxCodeSite } from './constants'
import { readMiniMaxCodeState, updateMiniMaxCodeState, type MiniMaxCodeAccount, type DeviceLogin } from './store'

const REFRESH_AHEAD_MS = 5 * 60 * 1000

const globalRefresh = globalThis as typeof globalThis & {
  __minimaxCodeRefresh?: Partial<Record<MiniMaxCodeSite, Promise<string>>>
}

export type LoginPollResult =
  | { status: 'pending' }
  | { status: 'ok'; account: Pick<MiniMaxCodeAccount, 'name' | 'email' | 'userId'> }
  | { status: 'expired' | 'denied' | 'none' }

export async function startLogin(
  site: MiniMaxCodeSite = 'cn'
): Promise<Pick<DeviceLogin, 'url' | 'userCode' | 'expiresAt' | 'intervalMs'>> {
  const login = await startDeviceLogin(site)
  updateMiniMaxCodeState((state) => ({ ...state, pendingLogin: login }), site)
  return { url: login.url, userCode: login.userCode, expiresAt: login.expiresAt, intervalMs: login.intervalMs }
}

export async function pollLogin(site: MiniMaxCodeSite = 'cn'): Promise<LoginPollResult> {
  const pending = readMiniMaxCodeState(site).pendingLogin
  if (!pending) return { status: 'none' }
  if (Date.parse(pending.expiresAt) <= Date.now()) {
    updateMiniMaxCodeState(({ pendingLogin: _expired, ...state }) => state, site)
    return { status: 'expired' }
  }

  let tokens
  try {
    tokens = await pollDeviceLogin(site, pending)
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    if (message === 'MINIMAX_CODE_LOGIN_EXPIRED' || message === 'MINIMAX_CODE_LOGIN_DENIED') {
      updateMiniMaxCodeState(({ pendingLogin: _done, ...state }) => state, site)
      return { status: message === 'MINIMAX_CODE_LOGIN_EXPIRED' ? 'expired' : 'denied' }
    }
    throw error
  }
  if (!tokens) return { status: 'pending' }

  const profile = await fetchProfile(site, tokens.accessToken).catch(() => null)
  const account: MiniMaxCodeAccount = {
    ...tokens,
    userId: profile?.userId || null,
    name: profile?.name || null,
    email: profile?.email || null,
    loggedInAt: new Date().toISOString()
  }
  updateMiniMaxCodeState(({ pendingLogin: _done, ...state }) => ({ ...state, account }), site)
  console.info('[minimax-code] logged in', { site, userId: account.userId })
  return { status: 'ok', account: { name: account.name, email: account.email, userId: account.userId } }
}

export function logout(site: MiniMaxCodeSite = 'cn'): void {
  updateMiniMaxCodeState(({ account: _a, pendingLogin: _p, ...state }) => state, site)
}

async function refreshAccount(site: MiniMaxCodeSite): Promise<string> {
  const account = readMiniMaxCodeState(site).account
  if (!account?.refreshToken || account.invalid) throw new Error('AI_AUTH_ERROR: MiniMax Code login expired')
  try {
    const tokens = await refreshTokens(site, account.refreshToken)
    updateMiniMaxCodeState(
      (state) => (state.account ? { ...state, account: { ...state.account, ...tokens, invalid: false } } : state),
      site
    )
    return tokens.accessToken
  } catch (error) {
    if (error instanceof MiniMaxCodeAuthError) {
      updateMiniMaxCodeState(
        (state) => (state.account ? { ...state, account: { ...state.account, invalid: true } } : state),
        site
      )
      throw new Error('AI_AUTH_ERROR: MiniMax Code login expired', { cause: error })
    }
    throw error
  }
}

export async function getAccessToken(
  site: MiniMaxCodeSite = 'cn',
  options: { force?: boolean } = {}
): Promise<string> {
  const account = readMiniMaxCodeState(site).account
  if (!account) throw new Error('AI_AUTH_ERROR: MiniMax Code is not logged in')
  if (account.invalid) throw new Error('AI_AUTH_ERROR: MiniMax Code login expired')
  if (!options.force && Date.parse(account.expiresAt) - Date.now() > REFRESH_AHEAD_MS) {
    return account.accessToken
  }
  const pending = globalRefresh.__minimaxCodeRefresh ?? {}
  if (!pending[site]) {
    pending[site] = refreshAccount(site).finally(() => {
      delete pending[site]
    })
    globalRefresh.__minimaxCodeRefresh = pending
  }
  return pending[site]!
}

export async function withAccessToken<T>(
  site: MiniMaxCodeSite,
  fn: (token: string) => Promise<T>
): Promise<T> {
  const token = await getAccessToken(site)
  try {
    return await fn(token)
  } catch (error) {
    const rejected =
      error instanceof MiniMaxCodeAuthError ||
      (error instanceof Error && error.message.startsWith('AI_AUTH_ERROR'))
    if (!rejected) throw error
    return fn(await getAccessToken(site, { force: true }))
  }
}
