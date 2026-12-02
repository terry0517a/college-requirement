// @vitest-environment node
import { getWriteSql } from '@/db/write-client'
import { rateLimitCount, rateLimitHit, rateLimitPrune, rateLimitRelease } from './rate-limit'

const K1 = 'a'.repeat(64)
const K2 = 'b'.repeat(64)
const sql = getWriteSql()!

beforeEach(async () => {
  await sql`delete from rate_limit_event`
})
afterAll(async () => {
  await sql`delete from rate_limit_event`
  await sql.end()
})

test('counts only hits for the same purpose and key since the given time', async () => {
  await rateLimitHit(sql, 'login_fail', K1, new Date('2026-12-01T00:00:00Z'))
  await rateLimitHit(sql, 'login_fail', K1, new Date('2026-12-01T00:10:00Z'))
  await rateLimitHit(sql, 'login_fail', K2, new Date('2026-12-01T00:10:00Z'))
  expect(await rateLimitCount(sql, 'login_fail', K1, new Date('2026-12-01T00:05:00Z'))).toBe(1)
  expect(await rateLimitCount(sql, 'submit', K1, new Date('2026-11-30T00:00:00Z'))).toBe(0)
})

test('prune removes records older than 2 days', async () => {
  const now = new Date('2026-12-05T00:00:00Z')
  await rateLimitHit(sql, 'submit', K1, new Date('2026-12-02T23:59:00Z'))
  await rateLimitHit(sql, 'submit', K1, new Date('2026-12-03T00:01:00Z'))
  await rateLimitPrune(sql, now)
  expect(await rateLimitCount(sql, 'submit', K1, new Date('2026-01-01T00:00:00Z'))).toBe(1)
})

test('release removes exactly one matching hit', async () => {
  const t = new Date('2026-12-01T00:00:00Z')
  await rateLimitHit(sql, 'login_fail', K1, t)
  await rateLimitHit(sql, 'login_fail', K1, t)
  await rateLimitRelease(sql, 'login_fail', K1, t)
  expect(await rateLimitCount(sql, 'login_fail', K1, new Date('2026-01-01T00:00:00Z'))).toBe(1)
})
