import 'server-only'
import { createHash, timingSafeEqual } from 'node:crypto'
import { hmacHex } from '@/lib/server/secret'

export const SESSION_COOKIE = 'admin_session'
export const SESSION_HOURS = 12

// The token is bound to a hash of the admin password, so changing ADMIN_PASSWORD
// logs out every session.
const sign = (secret: string, password: string, expiresAtMs: string) =>
  hmacHex(secret, ['admin', createHash('sha256').update(password).digest('hex'), expiresAtMs])

export function createSessionToken(secret: string, password: string, now: Date): string {
  const expiresAtMs = String(now.getTime() + SESSION_HOURS * 60 * 60 * 1000)
  return `${expiresAtMs}.${sign(secret, password, expiresAtMs)}`
}

export function verifySessionToken(
  secret: string,
  password: string | undefined,
  token: string | undefined,
  now: Date,
): boolean {
  if (!token || !password) return false
  const m = /^(\d{1,16})\.([0-9a-f]{64})$/.exec(token)
  if (!m) return false
  const expected = Buffer.from(sign(secret, password, m[1]), 'hex')
  const given = Buffer.from(m[2], 'hex')
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return false
  return Number(m[1]) > now.getTime()
}
