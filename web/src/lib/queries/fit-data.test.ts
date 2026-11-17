// @vitest-environment node
import { getFitData } from './fit-data'

test('TW: program 101 has latest sieve (2026) and thresholds as numbers', async () => {
  const d = await getFitData('TW')
  const p = d.programs.find((x) => x.id === 101)!
  expect(p.tw!.sieve).toMatchObject({
    year: 2026,
    steps: [
      { label: expect.any(String), subjects: ['英文', '自然'], min: 26 },
      { label: expect.any(String), subjects: ['數學A'], min: 15 },
    ],
  })
  expect(p.tw!.sieve!.source).toMatchObject({ name: '大學甄選入學委員會', url: 'https://www.cac.edu.tw/apply115/pict/001.png' })
  expect(p.tw!.sieve!.source.fetchedAt).toBe('2026-10-30T03:00:00.000Z')
  expect(p.tw!.thresholds).toMatchObject({ year: 2026, values: { 英文: '頂標', 數學A: '頂標', 自然: '頂標' } })
  expect(Object.values(p.tw!.thresholds!.values)).not.toContain(null)
  expect(p.field).toBe('cs')
  expect(() => JSON.stringify(d)).not.toThrow()
})

test('TW: thresholds without sieve; program without CAC data has tw null', async () => {
  const d = await getFitData('TW')
  const h = d.programs.find((x) => x.id === 103)!
  expect(h.tw!.sieve).toBeNull()
  expect(h.tw!.thresholds).toMatchObject({ year: 2026, values: { 國文: '均標', 英文: '均標', 社會: '均標' } })
  expect(Object.keys(h.tw!.thresholds!.values)).toHaveLength(3)
  expect(d.programs.find((x) => x.id === 201)!.tw).toBeNull()
  expect(d.programs.find((x) => x.id === 102)!.tw).toBeNull()
})

test('TW: institution 3 (no programs) is excluded; NTU strengthFields', async () => {
  const d = await getFitData('TW')
  expect(d.institutions.find((i) => i.id === 3)).toBeUndefined()
  expect(d.institutions.every((i) => i.country === 'TW')).toBe(true)
  expect(d.programs.every((p) => d.institutions.some((i) => i.id === p.instId))).toBe(true)
  const ntu = d.institutions.find((i) => i.id === 1)!
  expect(ntu.strengthFields).toHaveLength(3)
  expect(ntu.strengthFields[0]).toBe('Medicine')
  expect(ntu.sat).toBeNull()
  expect(ntu.tuition).toBeNull()
})

test('US: Stanford sat averages three years', async () => {
  const s = (await getFitData('US')).institutions.find((i) => i.id === 10)!
  expect(s.sat!.p25).toBeCloseTo(1500)
  expect(s.sat!.p75).toBeCloseTo(1573.33, 1)
  expect(s.sat!.years).toEqual([2024, 2023, 2022])
  expect(s.sat!.source.name).toBe('College Scorecard (U.S. Department of Education)')
  expect(s.tuition).toMatchObject({ year: 2024, local: 68544, outOfState: 68544, currency: 'USD' })
  expect(s.region).toBe('CA')
  expect(s.strengthFields[0]).toBe('Computer Science')
})

test('US: test-optional school has sat null; programs include all and CIP', async () => {
  const d = await getFitData('US')
  const t = d.institutions.find((i) => i.id === 11)!
  expect(t.sat).toBeNull()
  expect(t.tuition).toMatchObject({ year: 2024, local: 12000, outOfState: 30000 })
  expect(d.institutions.find((i) => i.id === 12)).toBeUndefined()
  const ps = d.programs.filter((p) => p.instId === 10)
  expect(ps.map((p) => p.code).sort()).toEqual(['11', '14', 'all'])
  expect(ps.every((p) => p.tw === null)).toBe(true)
  expect(ps.find((p) => p.code === '11')).toMatchObject({ id: 1002, field: 'cs', nameEn: 'Computer and Information Sciences' })
})
