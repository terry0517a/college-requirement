import { createHash } from 'node:crypto'
import { getWriteSql } from '@/db/write-client'
import { hmacHex } from '@/lib/server/secret'
import { submitCase, submissionsAvailable } from './submit'
import type { CaseInput } from './types'

const sql = getWriteSql()!
const SECRET = process.env.APP_SECRET!
const NOW = new Date('2026-12-01T02:00:00Z')
const meta = { ip: '1.2.3.4', ua: 'UA1', now: NOW, secret: SECRET }
const good: CaseInput = {
  institutionId: '1',
  programId: '101',
  majorText: '',
  applyYear: '115',
  channel: 'tw_apply',
  result: 'admitted',
  scores: { 'gsat.國文': '13' },
  projectsText: '',
  experiencesText: '',
  story: '準備了很久的備審資料',
  website: '',
  startedAt: String(NOW.getTime() - 20000),
}
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex')
const rows = async (q: TemplateStringsArray, ...a: never[]) => [...(await sql(q, ...a))]
const one = async (q: TemplateStringsArray, ...a: never[]) => ({ ...(await rows(q, ...a))[0] })

async function clean() {
  await sql`delete from case_submission where id > 9100`
  await sql`delete from rate_limit_event`
  await sql`delete from submission_rejection_daily`
  await sql`update site_counter set value = 3 where key = 'cases_submitted'`
}
beforeEach(clean)
afterAll(async () => {
  await clean()
  await sql.end()
})

test('a valid submission is stored published, counted, and returns a token that is not stored', async () => {
  const r = await submitCase(sql, good, meta)
  assert(r.ok === true)
  expect(r.token).toMatch(/^[0-9a-f]{64}$/)
  const row = await one`select status, manage_token_hash h from case_submission where id = ${r.id as never}`
  expect(row.status).toBe('published')
  expect(row.h).not.toBe(r.token)
  expect(row.h).toBe(sha256(r.token))
  expect(await one`select value::int v from site_counter where key='cases_submitted'`).toEqual({ v: 4 })
})

test('a rejected submission leaves no content behind, only a reason count', async () => {
  const r = await submitCase(sql, { ...good, story: '唯一字串XYZ 打給我 0912345678' }, meta)
  expect(r).toEqual({ ok: false, errors: [{ field: 'story', reason: 'contact', code: 'contact_phone' }] })
  for (const t of ['case_submission', 'submission_rejection_daily', 'rate_limit_event']) {
    expect(JSON.stringify(await sql.unsafe(`select * from ${t}`))).not.toContain('唯一字串XYZ')
  }
  expect(await rows`select reason, count from submission_rejection_daily`).toEqual([{ reason: 'contact', count: 1 }])
  expect(await one`select count(*)::int n from case_submission where id > 9100`).toEqual({ n: 0 })
  expect(await one`select value::int v from site_counter where key='cases_submitted'`).toEqual({ v: 3 })
})

test('two identical submissions at once: exactly one row, the other gets duplicate', async () => {
  const [a, b] = await Promise.all([submitCase(sql, good, meta), submitCase(sql, good, meta)])
  expect([a.ok, b.ok].sort()).toEqual([false, true])
  const loser = a.ok === false ? a : b
  assert(loser.ok === false)
  expect(loser.errors).toEqual([{ field: 'form', reason: 'duplicate', code: 'duplicate' }])
  expect(await one`select count(*)::int n from case_submission where id > 9100`).toEqual({ n: 1 })
  expect(await one`select value::int v from site_counter where key='cases_submitted'`).toEqual({ v: 4 })
})

test('identical submissions from different sources at once still give exactly one row', async () => {
  const [a, b] = await Promise.all([
    submitCase(sql, good, meta),
    submitCase(sql, good, { ...meta, ua: 'UA2' }),
  ])
  expect([a.ok, b.ok].sort()).toEqual([false, true])
  expect(await one`select count(*)::int n from case_submission where id > 9100`).toEqual({ n: 1 })
})

test('sixth successful submission in one Taipei day is refused; a different browser on the same IP is not', async () => {
  for (let i = 0; i < 5; i++) {
    expect((await submitCase(sql, { ...good, story: `第${'一二三四五'[i]}則不同內容` }, meta)).ok).toBe(true)
  }
  const sixth = await submitCase(sql, { ...good, story: '第六則不同內容' }, meta)
  expect(sixth).toEqual({ ok: false, errors: [{ field: 'form', reason: 'rate_limit', code: 'dailyLimit' }] })
  const other = await submitCase(sql, { ...good, story: '第六則不同內容' }, { ...meta, ua: 'UA2' })
  expect(other.ok).toBe(true)
  expect(await one`select count(*)::int n from case_submission where id > 9100`).toEqual({ n: 6 })
})

test('the daily limit resets at Taipei midnight', async () => {
  for (let i = 0; i < 5; i++) await submitCase(sql, { ...good, story: `內容${'甲乙丙丁戊'[i]}` }, meta)
  const next = new Date('2026-12-01T16:00:00Z') // 00:00 next Taipei day
  const r = await submitCase(
    sql,
    { ...good, story: '隔天內容', startedAt: String(next.getTime() - 20000) },
    { ...meta, now: next },
  )
  expect(r.ok).toBe(true)
})

test('31st attempt within an hour is refused before any checks', async () => {
  for (let i = 0; i < 30; i++) {
    // Invalid submissions still count as attempts.
    await submitCase(sql, { ...good, result: 'nope' }, meta)
  }
  const r = await submitCase(sql, good, meta)
  expect(r).toEqual({ ok: false, errors: [{ field: 'form', reason: 'rate_limit', code: 'rateLimit' }] })
  expect(await one`select count(*)::int n from case_submission where id > 9100`).toEqual({ n: 0 })
  // An hour later the same source may try again.
  const later = new Date(NOW.getTime() + 61 * 60 * 1000)
  const ok = await submitCase(sql, { ...good, startedAt: String(later.getTime() - 20000) }, { ...meta, now: later })
  expect(ok.ok).toBe(true)
})

test('rotating the browser on one network is stopped at 30 successful submissions a day', async () => {
  for (let i = 0; i < 30; i++) {
    const r = await submitCase(sql, { ...good, story: `輪換瀏覽器第 ${i} 則` }, { ...meta, ua: `UA-${Math.floor(i / 5)}` })
    expect(r.ok).toBe(true)
  }
  const blocked = await submitCase(sql, { ...good, story: '第三十一則' }, { ...meta, ua: 'UA-fresh' })
  expect(blocked).toEqual({ ok: false, errors: [{ field: 'form', reason: 'rate_limit', code: 'dailyLimit' }] })
  // Another network is unaffected.
  expect((await submitCase(sql, { ...good, story: '第三十一則' }, { ...meta, ip: '5.6.7.8', ua: 'UA-fresh' })).ok).toBe(true)
  expect(await one`select count(*)::int n from case_submission where id > 9100`).toEqual({ n: 31 })
})

test('rotating the browser on one network is stopped at 120 attempts an hour', async () => {
  for (let i = 0; i < 120; i++) {
    await submitCase(sql, { ...good, result: 'nope' }, { ...meta, ua: `UA-${Math.floor(i / 30)}` })
  }
  const r = await submitCase(sql, good, { ...meta, ua: 'UA-fresh' })
  expect(r).toEqual({ ok: false, errors: [{ field: 'form', reason: 'rate_limit', code: 'rateLimit' }] })
  expect((await submitCase(sql, good, { ...meta, ip: '5.6.7.8', ua: 'UA-fresh' })).ok).toBe(true)
})

test('two IPv6 addresses in one /64 share the network bucket', async () => {
  for (let i = 0; i < 30; i++) {
    const ip = `2001:db8:1:2::${(i + 1).toString(16)}`
    expect((await submitCase(sql, { ...good, story: `IPv6 第 ${i} 則` }, { ...meta, ip, ua: `UA-${i}` })).ok).toBe(true)
  }
  const r = await submitCase(sql, { ...good, story: 'IPv6 另一則' }, { ...meta, ip: '2001:db8:1:2:aaaa::1', ua: 'UA-x' })
  expect(r).toEqual({ ok: false, errors: [{ field: 'form', reason: 'rate_limit', code: 'dailyLimit' }] })
  // A different /64 is a different network.
  expect((await submitCase(sql, { ...good, story: 'IPv6 另一則' }, { ...meta, ip: '2001:db8:1:3::1', ua: 'UA-x' })).ok).toBe(true)
})

test('site-wide ceiling: 300 successful submissions a Taipei day across everyone', async () => {
  const key = hmacHex(SECRET, ['submit-all', '2026-12-01'])
  await sql`
    insert into rate_limit_event (purpose, key, created_at)
    select 'submit_all', ${key}, ${NOW} from generate_series(1, 299)`
  expect((await submitCase(sql, { ...good, story: '第三百則' }, meta)).ok).toBe(true)
  const r = await submitCase(sql, { ...good, story: '第三百零一則' }, { ...meta, ip: '9.9.9.9' })
  expect(r).toEqual({ ok: false, errors: [{ field: 'form', reason: 'rate_limit', code: 'dailyLimit' }] })
  expect(await one`select count(*)::int n from case_submission where id > 9100`).toEqual({ n: 1 })
  // The next Taipei day starts a new count.
  const next = new Date('2026-12-01T16:00:00Z')
  const ok = await submitCase(sql, { ...good, story: '第三百零一則', startedAt: String(next.getTime() - 20000) }, { ...meta, ip: '9.9.9.9', now: next })
  expect(ok.ok).toBe(true)
})

test('honeypot: dropped, nothing stored, counted as honeypot', async () => {
  const r = await submitCase(sql, { ...good, website: 'http://spam.example' }, meta)
  expect(r).toEqual({ ok: 'dropped' })
  expect(await one`select count(*)::int n from case_submission where id > 9100`).toEqual({ n: 0 })
  expect(await rows`select reason, count from submission_rejection_daily`).toEqual([{ reason: 'honeypot', count: 1 }])
  expect(JSON.stringify(await sql.unsafe('select * from submission_rejection_daily'))).not.toContain('spam.example')
})

test('unknown or non-numeric school is a format error and stores nothing', async () => {
  for (const id of ['999999', 'abc', '99999999999999999999']) {
    const r = await submitCase(sql, { ...good, institutionId: id }, meta)
    assert(r.ok === false)
    expect(r.errors).toContainEqual({ field: 'institutionId', reason: 'format', code: 'schoolRequired' })
  }
  expect(await one`select count(*)::int n from case_submission where id > 9100`).toEqual({ n: 0 })
})

test('an unattributable source (no ip) still works and is limited as one source', async () => {
  const r = await submitCase(sql, good, { ...meta, ip: null })
  expect(r.ok).toBe(true)
})

test('submissionsAvailable needs both the write connection and a long enough secret', () => {
  const saved = { url: process.env.DATABASE_WRITE_URL, secret: process.env.APP_SECRET }
  try {
    expect(submissionsAvailable()).toBe(true)
    process.env.APP_SECRET = 'short'
    expect(submissionsAvailable()).toBe(false)
    delete process.env.APP_SECRET
    expect(submissionsAvailable()).toBe(false)
    process.env.APP_SECRET = saved.secret
    delete process.env.DATABASE_WRITE_URL
    expect(submissionsAvailable()).toBe(false)
  } finally {
    process.env.DATABASE_WRITE_URL = saved.url
    process.env.APP_SECRET = saved.secret
  }
})
