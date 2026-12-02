import { getWriteSql } from '@/db/write-client'
import { recordVisit } from './record'

const sql = getWriteSql()!
const S = process.env.APP_SECRET!
const V = { ip: '1.2.3.4', ua: 'UA1', country: 'TW', pageType: 'home' as const, secret: S }
const rows = async (q: TemplateStringsArray, ...a: never[]) => [...(await sql(q, ...a))]
const one = async (q: TemplateStringsArray, ...a: never[]) => ({ ...(await rows(q, ...a))[0] })

async function clean() {
  for (const t of ['visit_day', 'visit_month', 'visitor_seen', 'usage_daily', 'usage_monthly', 'rate_limit_event']) {
    await sql.unsafe(`delete from ${t}`)
  }
}
beforeEach(clean)
afterAll(async () => {
  await clean()
  await sql.end()
})

test('50 reloads: one visitor, 50 views, one lifetime visitor', async () => {
  for (let i = 0; i < 50; i++) await recordVisit(sql, { ...V, now: new Date('2026-12-01T02:00:00Z') })
  expect(await one`select count(*)::int n, sum(views)::int v from visit_day`).toEqual({ n: 1, v: 50 })
  expect(await one`select count(*)::int n from visitor_seen`).toEqual({ n: 1 })
})

test('same browser on both sides of Taipei midnight counts once per day, once ever', async () => {
  await recordVisit(sql, { ...V, now: new Date('2026-12-01T15:59:59Z') })
  await recordVisit(sql, { ...V, now: new Date('2026-12-01T16:00:00Z') })
  expect(await one`select count(distinct day)::int n from visit_day`).toEqual({ n: 2 })
  expect(await one`select count(*)::int n, min(first_day)::text d from visitor_seen`).toEqual({
    n: 1,
    d: '2026-12-01',
  })
})

test('no raw ip or ua is stored anywhere', async () => {
  await recordVisit(sql, { ...V, now: new Date('2026-12-01T02:00:00Z') })
  for (const t of ['visit_day', 'visit_month', 'visitor_seen']) {
    const dump = JSON.stringify(await sql.unsafe(`select * from ${t}`))
    expect(dump).not.toContain('1.2.3.4')
    expect(dump).not.toContain('UA1')
  }
})

const T = new Date('2026-12-01T02:00:00Z')

test('one source gets at most 30 new visitor codes a day; the rest leave no row anywhere', async () => {
  for (let i = 0; i < 100; i++) await recordVisit(sql, { ...V, ua: `UA-${i}`, now: T })
  expect(await one`select count(distinct visitor)::int n from visit_day where day='2026-12-01'`).toEqual({ n: 30 })
  expect(await one`select count(*)::int n from visit_month`).toEqual({ n: 30 })
  expect(await one`select count(*)::int n from visitor_seen`).toEqual({ n: 30 })
  // The 31st and later browsers are not recorded even on a later visit the same day.
  await recordVisit(sql, { ...V, ua: 'UA-99', now: T })
  expect(await one`select count(*)::int n from visitor_seen`).toEqual({ n: 30 })
})

test('visitors already seen today keep counting after the source reaches the cap', async () => {
  for (let i = 0; i < 30; i++) await recordVisit(sql, { ...V, ua: `UA-${i}`, now: T })
  await recordVisit(sql, { ...V, ua: 'UA-0', now: T })
  expect(await one`select views from visit_day where visitor = (
    select visitor from visit_day order by views desc limit 1)`).toEqual({ views: 2 })
})

test('the cap is per source and per Taipei day', async () => {
  for (let i = 0; i < 31; i++) await recordVisit(sql, { ...V, ua: `UA-${i}`, now: T })
  await recordVisit(sql, { ...V, ip: '5.6.7.8', ua: 'UA-new', now: T })
  await recordVisit(sql, { ...V, ua: 'UA-next-day', now: new Date('2026-12-01T16:00:00Z') })
  expect(await one`select count(distinct visitor)::int n from visit_day where day='2026-12-01'`).toEqual({ n: 31 })
  expect(await one`select count(*)::int n from visit_day where day='2026-12-02'`).toEqual({ n: 1 })
})

test('views stop at 500 per day, visitor and page type', async () => {
  for (let i = 0; i < 600; i++) await recordVisit(sql, { ...V, now: T })
  expect(await one`select views from visit_day`).toEqual({ views: 500 })
})
