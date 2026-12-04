/**
 * 对齐 wrong-notebook minimax-code/api.ts（OAuth 设备码 + 签到）。
 */

import { createHash, randomBytes } from 'node:crypto'
import { MINIMAX_CODE_SITES, type MiniMaxCodeSite } from './constants'
import type { DeviceLogin } from './store'

const CLIENT_ID = 'mcode-public'
const SCOPE = 'agent.default'
const AUDIENCE = 'agent-backend'
const DEVICE_GRANT = 'urn:ietf:params:oauth:grant-type:device_code'
const SIGNIN_QUERY = 'timezone_offset=28800&is_desktop=1&client=desktop'
const REQUEST_TIMEOUT_MS = 20_000

export class MiniMaxCodeAuthError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'MiniMaxCodeAuthError'
  }
}

export interface TokenSet {
  accessToken: string
  refreshToken: string | null
  expiresAt: string
}

export interface MiniMaxCodeProfile {
  userId: string
  name: string | null
  email: string | null
}

export interface MiniMaxCodeCheckinStatus {
  checkedToday: boolean
  streakDays: number
  points: number
  bonusPoints: number
}

export interface MiniMaxCodeClaimResult {
  status: 'checked-in' | 'already'
  points: number
  streakDays: number
}

interface BaseResp {
  base_resp?: { status_code?: number; status_msg?: string }
}

function base64Url(buf: Buffer): string {
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_')
}

async function request(url: string, init: RequestInit = {}): Promise<Response> {
  return fetch(url, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) })
}

async function readJson<T>(res: Response): Promise<T | null> {
  const text = await res.text().catch(() => '')
  try {
    return text ? (JSON.parse(text) as T) : null
  } catch {
    return null
  }
}

async function postForm<T>(
  url: string,
  fields: Record<string, string>
): Promise<{ res: Response; body: T | null }> {
  const res = await request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams(fields).toString()
  })
  return { res, body: await readJson<T>(res) }
}

function expiresAtFrom(expiresIn: unknown): string {
  const seconds = Number(expiresIn) > 0 ? Number(expiresIn) : 3600
  return new Date(Date.now() + seconds * 1000).toISOString()
}

async function callAgentApi<T extends BaseResp>(
  site: MiniMaxCodeSite,
  token: string,
  path: string,
  init: RequestInit = {}
): Promise<T> {
  const res = await request(`${MINIMAX_CODE_SITES[site].agentBase}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', ...init.headers }
  })
  if (res.status === 401) throw new MiniMaxCodeAuthError('MiniMax Code token rejected (401)')
  if (!res.ok) throw new Error(`MiniMax Code request failed: HTTP ${res.status}`)
  const data = await readJson<T>(res)
  if (!data || data.base_resp?.status_code !== 0) {
    throw new Error(`MiniMax Code request failed: ${data?.base_resp?.status_msg || 'invalid response'}`)
  }
  return data
}

export async function startDeviceLogin(site: MiniMaxCodeSite = 'cn'): Promise<DeviceLogin> {
  const verifier = base64Url(randomBytes(32))
  const challenge = base64Url(createHash('sha256').update(verifier).digest())
  const { res, body } = await postForm<{
    device_code?: string
    user_code?: string
    verification_uri_complete?: string
    expires_in?: number
    interval?: number
  }>(`${MINIMAX_CODE_SITES[site].accountBase}/oauth2/device/code`, {
    client_id: CLIENT_ID,
    scope: SCOPE,
    audience: AUDIENCE,
    code_challenge: challenge,
    code_challenge_method: 'S256'
  })
  if (!res.ok || !body?.device_code || !body.verification_uri_complete) {
    throw new Error(`MiniMax Code device login failed: HTTP ${res.status}`)
  }
  const url = String(body.verification_uri_complete)
  if (!url.startsWith('https://')) throw new Error('MiniMax Code returned a non-https authorization URL')
  return {
    url,
    userCode: body.user_code ? String(body.user_code) : null,
    deviceCode: String(body.device_code),
    verifier,
    expiresAt: expiresAtFrom(Math.max(60, Number(body.expires_in) || 300)),
    intervalMs: Math.max(2000, (Number(body.interval) || 3) * 1000)
  }
}

export async function pollDeviceLogin(
  site: MiniMaxCodeSite,
  login: Pick<DeviceLogin, 'deviceCode' | 'verifier'>
): Promise<TokenSet | null> {
  const { res, body } = await postForm<{
    error?: string
    access_token?: string
    refresh_token?: string
    expires_in?: number
  }>(`${MINIMAX_CODE_SITES[site].accountBase}/oauth2/token`, {
    grant_type: DEVICE_GRANT,
    device_code: login.deviceCode,
    client_id: CLIENT_ID,
    code_verifier: login.verifier
  })
  const error = body?.error
  if (res.status === 400 && (error === 'authorization_pending' || error === 'slow_down')) return null
  if (error === 'expired_token') throw new Error('MINIMAX_CODE_LOGIN_EXPIRED')
  if (error === 'access_denied') throw new Error('MINIMAX_CODE_LOGIN_DENIED')
  if (!res.ok || !body?.access_token) {
    throw new Error(`MiniMax Code login failed: HTTP ${res.status}${error ? ` ${error}` : ''}`)
  }
  return {
    accessToken: String(body.access_token),
    refreshToken: body.refresh_token ? String(body.refresh_token) : null,
    expiresAt: expiresAtFrom(body.expires_in)
  }
}

export async function refreshTokens(site: MiniMaxCodeSite, refreshToken: string): Promise<TokenSet> {
  const { res, body } = await postForm<{
    access_token?: string
    refresh_token?: string
    expires_in?: number
  }>(`${MINIMAX_CODE_SITES[site].accountBase}/oauth2/token`, {
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
    client_id: CLIENT_ID,
    scope: SCOPE,
    audience: AUDIENCE
  })
  if (res.status === 400 || res.status === 401) {
    throw new MiniMaxCodeAuthError(`MiniMax Code refresh rejected: HTTP ${res.status}`)
  }
  if (!res.ok || !body?.access_token) throw new Error(`MiniMax Code refresh failed: HTTP ${res.status}`)
  return {
    accessToken: String(body.access_token),
    refreshToken: body.refresh_token ? String(body.refresh_token) : refreshToken,
    expiresAt: expiresAtFrom(body.expires_in)
  }
}

export async function fetchProfile(site: MiniMaxCodeSite, token: string): Promise<MiniMaxCodeProfile> {
  const data = await callAgentApi<BaseResp & { user_id?: string | number; user_name?: string; email?: string }>(
    site,
    token,
    '/matrix/api/v1/user/profile'
  )
  return { userId: String(data.user_id || ''), name: data.user_name || null, email: data.email || null }
}

interface SigninDay {
  is_today?: boolean
  status?: number
  day_no?: number
  points?: number
  bonus_points?: number
}

export async function fetchCheckinStatus(
  site: MiniMaxCodeSite,
  token: string
): Promise<MiniMaxCodeCheckinStatus | null> {
  const data = await callAgentApi<BaseResp & { data?: { days?: SigninDay[] } }>(
    site,
    token,
    `/minimax-cloud/api/v1/signin/status?${SIGNIN_QUERY}`
  )
  const today = (data.data?.days || []).find((day) => day.is_today)
  if (!today) return null
  return {
    checkedToday: today.status === 3,
    streakDays: today.day_no || 0,
    points: today.points || 0,
    bonusPoints: today.bonus_points || 0
  }
}

export async function claimCheckin(
  site: MiniMaxCodeSite,
  token: string,
  today?: MiniMaxCodeCheckinStatus | null
): Promise<MiniMaxCodeClaimResult> {
  const data = await callAgentApi<
    BaseResp & { data?: { claim_result?: number; points?: number; day_no?: number } }
  >(site, token, `/minimax-cloud/api/v1/signin/claim?${SIGNIN_QUERY}`, { method: 'POST' })
  const result = data.data || {}
  return {
    status: result.claim_result === 2 ? 'already' : 'checked-in',
    points: Number(result.points) || (today ? today.points + today.bonusPoints : 0),
    streakDays: result.day_no || today?.streakDays || 0
  }
}
