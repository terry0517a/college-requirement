import 'server-only'
import { timingSafeEqual } from 'node:crypto'
import { hmacHex } from '@/lib/server/secret'

export const SESSION_COOKIE = 'admin_session'
export const SESSION_HOURS = 12

export function createSessionToken(secret: string, now: Date): string {
  const expiresAtMs = now.getTime() + SESSION_HOURS * 60 * 60 * 1000
  return `${expiresAtMs}.${hmacHex(secret, ['admin', String(expiresAtMs)])}`
}

export function verifySessionToken(secret: string, token: string | undefined, now: Date): boolean {
  if (!token) return false
  const m = /^(\d{1,16})\.([0-9a-f]{64})$/.exec(token)
  if (!m) return false
  const expected = Buffer.from(hmacHex(secret, ['admin', m[1]]), 'hex')
  const given = Buffer.from(m[2], 'hex')
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return false
  return Number(m[1]) > now.getTime()
}
