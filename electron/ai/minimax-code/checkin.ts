/**
 * 对齐 wrong-notebook minimax-code/checkin.ts：北京时间每日自动签到。
 * MINIMAX_CODE_AUTO_CHECKIN / MINIMAX_CODE_GLOBAL_AUTO_CHECKIN 默认开启（!== 'false'）。
 */

import { claimCheckin, fetchCheckinStatus } from './api'
import { withAccessToken } from './auth'
import { MINIMAX_CODE_SITE_IDS, type MiniMaxCodeSite } from './constants'
import {
  readMiniMaxCodeState,
  updateMiniMaxCodeState,
  type MiniMaxCodeCheckinRecord,
  type MiniMaxCodeState
} from './store'

export const CHECKIN_TIME_ZONE = 'Asia/Shanghai'
const FIRST_CHECK_DELAY_MS = 60 * 1000
const CHECK_INTERVAL_MS = 60 * 60 * 1000

const globalScheduler = globalThis as typeof globalThis & {
  __minimaxCodeCheckinTimer?: ReturnType<typeof setInterval>
}

function envFlag(name: string): boolean {
  return process.env[name] !== 'false'
}

export function isAutoCheckinEnabled(site: MiniMaxCodeSite): boolean {
  return site === 'global'
    ? envFlag('MINIMAX_CODE_GLOBAL_AUTO_CHECKIN')
    : envFlag('MINIMAX_CODE_AUTO_CHECKIN')
}

export function checkinDate(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: CHECKIN_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(now)
}

export function shouldAutoCheckin(
  state: MiniMaxCodeState,
  autoCheckin: boolean | undefined,
  now = new Date()
): boolean {
  if (autoCheckin === false || !state.account || state.account.invalid) return false
  const last = state.lastCheckin
  return !last || last.date !== checkinDate(now) || last.status === 'failed'
}

export async function runCheckin(
  trigger: MiniMaxCodeCheckinRecord['trigger'],
  site: MiniMaxCodeSite = 'cn'
): Promise<MiniMaxCodeCheckinRecord> {
  const now = new Date()
  let record: MiniMaxCodeCheckinRecord
  try {
    const result = await withAccessToken(site, async (token) => {
      const today = await fetchCheckinStatus(site, token)
      if (today?.checkedToday) {
        return {
          status: 'already' as const,
          points: today.points + today.bonusPoints,
          streakDays: today.streakDays
        }
      }
      return claimCheckin(site, token, today)
    })
    record = { date: checkinDate(now), trigger, at: now.toISOString(), ...result }
    console.info('[minimax-code:checkin] finished', { site, trigger, status: record.status })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    record = { date: checkinDate(now), status: 'failed', trigger, error: message, at: now.toISOString() }
    console.warn('[minimax-code:checkin] failed', { site, trigger, error: message })
  }
  updateMiniMaxCodeState((state) => {
    const last = state.lastCheckin
    const keep = record.status === 'failed' && last?.date === record.date && last.status !== 'failed'
    return keep ? state : { ...state, lastCheckin: record }
  }, site)
  return record
}

export async function autoCheckinIfDue(site: MiniMaxCodeSite = 'cn'): Promise<void> {
  if (!shouldAutoCheckin(readMiniMaxCodeState(site), isAutoCheckinEnabled(site))) return
  await runCheckin('auto', site)
}

/** 应用启动时调用：1 分钟后检查，之后每小时检查两站 */
export function startCheckinScheduler(): void {
  if (globalScheduler.__minimaxCodeCheckinTimer) return
  const tick = () => {
    for (const site of MINIMAX_CODE_SITE_IDS) {
      autoCheckinIfDue(site).catch((error) =>
        console.error('[minimax-code:checkin] crashed', { site, error })
      )
    }
  }
  setTimeout(tick, FIRST_CHECK_DELAY_MS).unref?.()
  globalScheduler.__minimaxCodeCheckinTimer = setInterval(tick, CHECK_INTERVAL_MS)
  globalScheduler.__minimaxCodeCheckinTimer.unref?.()
  console.info('[minimax-code:checkin] scheduler started', {
    cnAuto: isAutoCheckinEnabled('cn'),
    globalAuto: isAutoCheckinEnabled('global')
  })
}

export function minimaxCodeAccountStatus(site: MiniMaxCodeSite = 'cn'): {
  loggedIn: boolean
  invalid: boolean
  name: string | null
  email: string | null
  userId: string | null
  autoCheckin: boolean
  lastCheckin: MiniMaxCodeCheckinRecord | null
} {
  const state = readMiniMaxCodeState(site)
  return {
    loggedIn: Boolean(state.account && !state.account.invalid),
    invalid: Boolean(state.account?.invalid),
    name: state.account?.name ?? null,
    email: state.account?.email ?? null,
    userId: state.account?.userId ?? null,
    autoCheckin: isAutoCheckinEnabled(site),
    lastCheckin: state.lastCheckin ?? null
  }
}
