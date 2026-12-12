'use server'

import { cookies, headers } from 'next/headers'
import { updateTag } from 'next/cache'
import { redirect } from 'next/navigation'
import { getWriteSql } from '@/db/write-client'
import { checkPassword } from '@/lib/admin/password'
import { requireAdmin } from '@/lib/admin/guard'
import { SESSION_COOKIE, SESSION_HOURS, createSessionToken } from '@/lib/admin/session'
import { deleteCase, setCaseStatus } from '@/lib/cases/admin'
import { clientInfo } from '@/lib/server/client-info'
import { rateLimitCount, rateLimitHit, rateLimitRelease } from '@/lib/server/rate-limit'
import { getAppSecret, hmacHex } from '@/lib/server/secret'
import { taipeiDay } from '@/lib/server/taipei-time'

type LoginState = { error: string | null }

const MAX_FAILS = 5
const WINDOW_MS = 15 * 60 * 1000

export async function loginAction(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const secret = getAppSecret()
  const sql = getWriteSql()
  const adminPassword = process.env.ADMIN_PASSWORD
  if (!secret || !sql || !adminPassword) return { error: '後台尚未設定' }

  const now = new Date()
  const { ip } = clientInfo(await headers())
  const key = hmacHex(secret, ['login', taipeiDay(now), ip ?? 'unknown'])

  const since = new Date(now.getTime() - WINDOW_MS)
  const locked = { error: '嘗試次數過多，請 15 分鐘後再試' }
  // Already locked out: refuse without writing, so repeated requests cannot grow the table.
  if ((await rateLimitCount(sql, 'login_fail', key, since)) >= MAX_FAILS) return locked
  // Otherwise record the attempt first, then decide from a count that includes it: requests
  // sent at the same moment cannot all slip under the limit before a failure is written.
  await rateLimitHit(sql, 'login_fail', key, now)
  if ((await rateLimitCount(sql, 'login_fail', key, since)) > MAX_FAILS) return locked

  const password = formData.get('password')
  if (typeof password !== 'string' || !checkPassword(password)) return { error: '密碼錯誤' }

  // A successful login leaves no failure counted against the source.
  await rateLimitRelease(sql, 'login_fail', key, now)

  ;(await cookies()).set(SESSION_COOKIE, createSessionToken(secret, adminPassword, now), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/admin',
    maxAge: SESSION_HOURS * 60 * 60,
  })
  redirect('/admin/cases')
}

export async function logoutAction(): Promise<void> {
  await requireAdmin()
  ;(await cookies()).delete({ name: SESSION_COOKIE, path: '/admin' })
  redirect('/admin/login')
}

// Case actions are public endpoints: each one checks the session and the id itself, and
// ends with updateTag('cases') so the cached public pages drop a takedown at once.
const validId = (id: unknown): id is number => typeof id === 'number' && Number.isSafeInteger(id) && id > 0 && id <= 2147483647

async function changeCase(id: number, run: (sql: NonNullable<ReturnType<typeof getWriteSql>>, id: number) => Promise<unknown>) {
  await requireAdmin()
  const sql = getWriteSql()
  if (sql && validId(id)) {
    await run(sql, id)
    updateTag('cases')
  }
}

export async function hideCaseAction(id: number): Promise<void> {
  await changeCase(id, (sql, i) => setCaseStatus(sql, i, 'hidden', new Date()))
}

export async function restoreCaseAction(id: number): Promise<void> {
  await changeCase(id, (sql, i) => setCaseStatus(sql, i, 'published', new Date()))
}

export async function deleteCaseAction(id: number): Promise<void> {
  await changeCase(id, (sql, i) => deleteCase(sql, i))
}
