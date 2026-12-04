/**
 * 对齐 wrong-notebook minimax-code/store.ts：凭据与签到记录存 userData，不入库。
 */

import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { app } from 'electron'
import type { MiniMaxCodeSite } from './constants'

export interface MiniMaxCodeAccount {
  accessToken: string
  refreshToken: string | null
  expiresAt: string
  userId: string | null
  name: string | null
  email: string | null
  loggedInAt: string
  invalid?: boolean
}

export interface MiniMaxCodeCheckinRecord {
  date: string
  status: 'checked-in' | 'already' | 'failed'
  trigger: 'auto' | 'manual'
  points?: number
  streakDays?: number
  error?: string
  at: string
}

export interface DeviceLogin {
  url: string
  userCode: string | null
  deviceCode: string
  verifier: string
  expiresAt: string
  intervalMs: number
}

export interface MiniMaxCodeState {
  account?: MiniMaxCodeAccount
  pendingLogin?: DeviceLogin
  lastCheckin?: MiniMaxCodeCheckinRecord
}

export interface MiniMaxCodeStore {
  cn?: MiniMaxCodeState
  global?: MiniMaxCodeState
}

function stateFilePath(): string {
  // Electron：用户数据目录；测试时可 STUDY_MINIMAX_CODE_PATH 覆盖
  if (process.env.STUDY_MINIMAX_CODE_PATH) return process.env.STUDY_MINIMAX_CODE_PATH
  try {
    return join(app.getPath('userData'), 'minimax-code.json')
  } catch {
    return join(process.cwd(), 'minimax-code.json')
  }
}

function readStore(): MiniMaxCodeStore {
  try {
    const parsed = JSON.parse(readFileSync(stateFilePath(), 'utf-8')) as Record<string, unknown>
    if (!parsed || typeof parsed !== 'object') return {}
    const legacy = ['account', 'pendingLogin', 'lastCheckin'].some((key) => key in parsed)
    return legacy ? { cn: parsed as MiniMaxCodeState } : (parsed as MiniMaxCodeStore)
  } catch {
    return {}
  }
}

export function readMiniMaxCodeState(site: MiniMaxCodeSite = 'cn'): MiniMaxCodeState {
  return readStore()[site] ?? {}
}

export function updateMiniMaxCodeState(
  update: (state: MiniMaxCodeState) => MiniMaxCodeState,
  site: MiniMaxCodeSite = 'cn'
): MiniMaxCodeState {
  const next = update(readMiniMaxCodeState(site))
  const store = readStore()
  const file = stateFilePath()
  mkdirSync(dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.tmp`
  writeFileSync(tmp, JSON.stringify({ ...store, [site]: next }, null, 2), { mode: 0o600 })
  renameSync(tmp, file)
  return next
}
