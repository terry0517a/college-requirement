import { getWriteSql } from '@/db/write-client'
import { recordVisit } from './record'

const sql = getWriteSql()!
const S = process.env.APP_SECRET!
const V = { ip: '1.2.3.4', ua: 'UA1', country: 'TW', pageType: 'home' as const, secret: S }
const rows = async (q: TemplateStringsArray, ...a: never[]) => [...(await sql(q, ...a))]
const one = async (q: TemplateStringsArray, ...a: never[]) => ({ ...(await rows(q, ...a))[0] })

async function clean() {
  for (const t of ['visit_day', 'visit_month', 'visitor_seen', 'usage_daily', 'usage_monthly']) {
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
