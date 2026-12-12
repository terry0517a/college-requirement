// @vitest-environment node
import { getCaseTarget, searchCaseTargets } from './case-targets'

test('a query shorter than 2 characters returns nothing', async () => {
  expect(await searchCaseTargets('')).toEqual([])
  expect(await searchCaseTargets('  臺 ')).toEqual([])
})

test('matches Chinese names, treating 臺 and 台 alike, with the school programs', async () => {
  for (const q of ['臺灣大學', '台灣大學']) {
    const r = await searchCaseTargets(q)
    expect(r.map((t) => t.institutionId)).toEqual([1])
    expect(r[0]).toMatchObject({ country: 'TW', nameZh: '國立臺灣大學', nameEn: 'National Taiwan University' })
    expect(r[0].programs.map((p) => p.id).sort()).toEqual([101, 102, 103])
    expect(r[0].programs.find((p) => p.id === 101)).toEqual({ id: 101, nameZh: '資訊工程學系', nameEn: null })
  }
})

test('matches English names case-insensitively; US schools have no programs', async () => {
  const r = await searchCaseTargets('stanford')
  expect(r).toEqual([{ institutionId: 10, country: 'US', nameZh: null, nameEn: 'Stanford University', programs: [] }])
})

test('LIKE wildcards in the query are literal and at most 10 schools come back', async () => {
  expect(await searchCaseTargets('%%')).toEqual([])
  expect(await searchCaseTargets('__')).toEqual([])
  const many = await searchCaseTargets('測試大學')
  expect(many).toHaveLength(10)
  expect(many.every((t) => t.country === 'TW')).toBe(true)
})

test('getCaseTarget returns one TW or US school by id', async () => {
  expect((await getCaseTarget(1))?.programs.map((p) => p.id).sort()).toEqual([101, 102, 103])
  expect(await getCaseTarget(10)).toMatchObject({ institutionId: 10, country: 'US', programs: [] })
  expect(await getCaseTarget(3)).toMatchObject({ institutionId: 3, country: 'TW', programs: [] })
  expect(await getCaseTarget(999999)).toBeNull()
})
