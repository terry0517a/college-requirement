import { getWriteSql } from '@/db/write-client'
import { getUsageStats, usageCsv, type UsageStats } from './stats'

const sql = getWriteSql()!
const now = new Date('2026-12-01T04:00:00Z')
const H = (c: string) => c.repeat(64)

async function clean() {
  for (const t of ['visit_day', 'visit_month', 'visitor_seen', 'usage_daily', 'usage_monthly']) {
    await sql.unsafe(`delete from ${t}`)
  }
}
async function seed() {
  await sql`insert into usage_daily (day, page_type, visitors, views) values
    ('2026-11-29','all',1,2), ('2026-11-29','home',1,2),
    ('2026-11-30','all',2,6), ('2026-11-30','home',2,4), ('2026-11-30','school',1,2)`
  await sql`insert into usage_monthly (month, visitors) values ('2026-11', 2)`
  await sql`insert into visitor_seen (visitor, first_day, country) values
    (${H('a')}, '2026-11-29', 'TW'), (${H('b')}, '2026-11-30', 'TW'), (${H('c')}, '2026-12-01', 'US')`
  await sql`insert into visit_day (day, visitor, page_type, views) values
    ('2026-12-01', ${H('a')}, 'home', 3), ('2026-12-01', ${H('c')}, 'home', 2)`
  await sql`insert into visit_month (month, visitor) values ('2026-12', ${H('a')}), ('2026-12', ${H('c')})`
}
beforeEach(async () => {
  await clean()
  await seed()
})
afterAll(async () => {
  await clean()
  await sql.end()
})

test('lifetime adds rolled-up days and today', async () => {
  const s = await getUsageStats(sql, now)
  expect(s.since).toBe('2026-11-29')
  expect(s.lifetime).toEqual({ visitors: 3, visits: 5, views: 13, countries: 2 })
  expect(s.yesterday).toEqual({ visitors: 2, views: 6 })
  expect(s.last7).toEqual({ visits: 5, views: 13 })
  expect(s.last30).toEqual({ visits: 5, views: 13 })
  expect(s.allDaily.map((d) => d.day)).toEqual(['2026-11-29', '2026-11-30', '2026-12-01'])
  expect(s.today).toEqual({ visitors: 2, views: 5 })
  expect(s.visitorRows).toBe(3)
})

test('calling twice does not double count', async () => {
  await getUsageStats(sql, now)
  expect((await getUsageStats(sql, now)).lifetime).toEqual({ visitors: 3, visits: 5, views: 13, countries: 2 })
})

test('daily has exactly 30 entries, oldest first, zero-filled, ending today', async () => {
  const s = await getUsageStats(sql, now)
  expect(s.daily).toHaveLength(30)
  expect(s.daily.at(-1)).toEqual({ day: '2026-12-01', visitors: 2, views: 5 })
  expect(s.daily[0]).toEqual({ day: '2026-11-02', visitors: 0, views: 0 })
  expect(s.daily.find((d) => d.day === '2026-11-30')).toEqual({ day: '2026-11-30', visitors: 2, views: 6 })
})

test('last7 covers 7 days ending today inclusive', async () => {
  await sql`insert into usage_daily (day, page_type, visitors, views) values
    ('2026-11-25','all',4,9), ('2026-11-24','all',7,70)`
  const s = await getUsageStats(sql, now)
  expect(s.last7).toEqual({ visits: 9, views: 22 }) // 11/25..12/01
  expect(s.last30.visits).toBe(16)
})

test('monthly includes the current month from live data', async () => {
  const s = await getUsageStats(sql, now)
  expect(s.monthly).toEqual([
    { month: '2026-11', visitors: 2, views: 8 },
    { month: '2026-12', visitors: 2, views: 5 },
  ])
})

test('pages are the top page types over 30 days, without all', async () => {
  const s = await getUsageStats(sql, now)
  expect(s.pages).toEqual([
    { pageType: 'home', views: 11 },
    { pageType: 'school', views: 2 },
  ])
})

test('countries exclude null from the count but list null visitors', async () => {
  await sql`insert into visitor_seen (visitor, first_day, country) values (${H('d')}, '2026-12-01', null)`
  const s = await getUsageStats(sql, now)
  expect(s.lifetime.countries).toBe(2)
  expect(s.countries).toEqual([
    { country: 'TW', visitors: 2 },
    { country: 'US', visitors: 1 },
    { country: null, visitors: 1 },
  ])
})

test('yesterday live rows are rolled up, not double counted', async () => {
  const later = new Date('2026-12-02T04:00:00Z')
  const s = await getUsageStats(sql, later)
  expect(s.yesterday).toEqual({ visitors: 2, views: 5 })
  expect(s.today).toEqual({ visitors: 0, views: 0 })
  expect(s.lifetime.visits).toBe(5)
  expect(s.lifetime.views).toBe(13)
})

test('empty database: since is null and every number is 0', async () => {
  await clean()
  const s = await getUsageStats(sql, now)
  expect(s.since).toBeNull()
  expect(s.lifetime).toEqual({ visitors: 0, visits: 0, views: 0, countries: 0 })
  expect(s.today).toEqual({ visitors: 0, views: 0 })
  expect(s.last30).toEqual({ visits: 0, views: 0 })
  expect(s.daily).toHaveLength(30)
  expect(s.allDaily).toEqual([])
  expect(s.pages).toEqual([])
  expect(s.countries).toEqual([])
  expect(s.visitorRows).toBe(0)
})

test('01:00 in Taipei is already the next day and month', async () => {
  // 2026-11-30T17:00Z is 2026-12-01 01:00 in Taipei (still 11/30 in UTC).
  const s = await getUsageStats(sql, new Date('2026-11-30T17:00:00Z'))
  expect(s.today).toEqual({ visitors: 2, views: 5 })
  expect(s.yesterday).toEqual({ visitors: 2, views: 6 })
  expect(s.daily.at(-1)?.day).toBe('2026-12-01')
  expect(s.monthly.at(-1)).toEqual({ month: '2026-12', visitors: 2, views: 5 })
})

test('csv starts with a BOM and has the four sections', () => {
  const s = {
    since: '2026-11-29',
    lifetime: { visitors: 3, visits: 5, views: 13, countries: 2 },
    allDaily: [{ day: '2026-11-29', visitors: 1, views: 2 }],
    monthly: [{ month: '2026-11', visitors: 2, views: 8 }],
    countries: [{ country: 'TW', visitors: 2 }, { country: null, visitors: 1 }],
  } as UsageStats
  const csv = usageCsv(s, { submittedEver: 12, published: 7 })
  expect(csv.startsWith('\uFEFF')).toBe(true)
  const lines = csv.slice(1).split('\n')
  for (const h of ['summary', 'daily', 'monthly', 'countries']) expect(lines).toContain(h)
  expect(lines).toContain('day,visitors,views')
  expect(lines).toContain('2026-11-29,1,2')
  expect(lines).toContain('since,2026-11-29')
  expect(lines).toContain('2026-11,2,8')
  expect(lines).toContain('TW,2')
  expect(lines).toContain(',1')
  expect(lines).toContain('cases_submitted,12')
  expect(lines).toContain('cases_published,7')
  expect(usageCsv(s, null).split('\n')).not.toContain('cases_submitted,12')
})
