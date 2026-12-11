// @vitest-environment node
import { getCompareItems, type CompareItem } from './compare'

// Route every query through one transaction so the test can insert rows and roll back.
const { target } = vi.hoisted(() => ({ target: { current: null as unknown } }))
vi.mock('@/db/client', async (orig) => {
  const real = await orig<typeof import('@/db/client')>()
  const sql = new Proxy(real.sql, {
    apply: (t, thisArg, args) => Reflect.apply((target.current ?? t) as never, thisArg, args),
    get: (t, prop) => {
      const base = (target.current ?? t) as object
      const v = Reflect.get(base, prop) as unknown
      return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(base) : v
    },
  })
  return { ...real, sql }
})

const series = (a: CompareItem['admission']) => a?.series ?? []

test('compare items keep order and skip missing', async () => {
  const items = await getCompareItems([1002, 999999, 101])
  expect(items.map((i) => i.programId)).toEqual([1002, 101])
  expect(items[0].requirementSummary).toMatchObject({ kind: 'us_sat', year: 2024, satTotal: { p25: 1510, p75: 1580 } })
  expect(items[1].admission).toMatchObject({ kind: 'tw_distribution' })
  expect(series(items[1].admission).map((s) => s.year)).toEqual([2026, 2025, 2024])
})
test('US item uses school-level data, has tuition, strengths and url-bearing sources', async () => {
  const [us, tw] = await getCompareItems([1002, 101])
  expect(us.institution).toMatchObject({ id: 10, country: 'US' })
  expect(us.admission).toMatchObject({ kind: 'us_rate' })
  expect(series(us.admission)[0]).toEqual({ year: 2024, rate: 0.0361 })
  expect(us.tuition).not.toBeNull()
  expect(us.sources.length).toBeGreaterThan(0)
  for (const s of [...us.sources, ...tw.sources]) expect(s).toEqual({ name: expect.any(String), url: expect.any(String), fetchedAt: expect.any(String) })
  expect(new Set(tw.sources.map((s) => `${s.name}\n${s.url}`)).size).toBe(tw.sources.length)
  expect(tw.topStrengthFields.length).toBeLessThanOrEqual(3)
  expect(tw.requirementSummary).toMatchObject({ kind: 'tw_apply', year: 2026 })
})
test('empty input', async () => {
  expect(await getCompareItems([])).toEqual([])
})

test('US requirementSummary skips a newer year that has no SAT/ACT data', async () => {
  const real = (await vi.importActual<typeof import('@/db/client')>('@/db/client')).sql
  class Rollback extends Error {}
  let year: number | undefined
  try {
    await real.begin(async (tx) => {
      await tx`insert into admission_stat (program_id, year, pathway, admission_rate, source_id, source_url, fetched_at)
        values (1001, 2025, 'us_freshman', 0.03, 4, 'https://collegescorecard.ed.gov/school/?243744', now())`
      target.current = tx
      try {
        const [item] = await getCompareItems([1002])
        year = item.requirementSummary?.year
      } finally {
        target.current = null
      }
      throw new Rollback()
    })
  } catch (e) {
    if (!(e instanceof Rollback)) throw e
  }
  expect(year).toBe(2024)
})

test('caseCount: TW program counts its public cases, US program counts the whole school', async () => {
  const items = await getCompareItems([101, 102, 1002])
  expect(items.map((i) => [i.programId, i.caseCount])).toEqual([[101, 1], [102, 0], [1002, 1]])
})
