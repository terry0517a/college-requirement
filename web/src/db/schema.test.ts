// @vitest-environment node
import { is } from 'drizzle-orm'
import { getTableConfig, PgTable } from 'drizzle-orm/pg-core'
import { sql } from './client'
import * as schema from './schema'

const tables = Object.values(schema).filter((v) => is(v, PgTable)) as PgTable[]

test('schema covers the expected tables', () => {
  expect(tables.map((t) => getTableConfig(t).name).sort()).toEqual([
    'admission_requirement',
    'admission_stat',
    'case_public',
    'case_submission',
    'cost',
    'field',
    'institution',
    'institution_stat',
    'program',
    'rate_limit_event',
    'site_counter',
    'source',
    'strength',
    'submission_rejection_daily',
    'usage_daily',
    'usage_monthly',
    'visit_day',
    'visit_month',
    'visitor_seen',
  ])
})

test.each(tables.map((t) => [getTableConfig(t).name, t] as const))(
  'every column of %s exists in the database',
  async (name, table) => {
    const rows = await sql<{ column_name: string }[]>`
      select column_name from information_schema.columns
      where table_schema = 'public' and table_name = ${name}`
    const dbColumns = new Set(rows.map((r) => r.column_name))
    for (const col of getTableConfig(table).columns) {
      expect(dbColumns, `${name}.${col.name}`).toContain(col.name)
    }
  },
)

test('seed has two published cases and one hidden, and the counter matches', async () => {
  const published = await sql<{ id: number }[]>`select id from case_public order by id`
  expect(published.map((r) => r.id)).toEqual([9001, 9002])
  const [hidden] = await sql<{ n: number }[]>`
    select count(*)::int as n from case_submission where status = 'hidden'`
  expect(hidden.n).toBe(1)
  const [counter] = await sql<{ value: string }[]>`
    select value from site_counter where key = 'cases_submitted'`
  expect(Number(counter.value)).toBe(3)
})

afterAll(async () => {
  await sql.end()
})
