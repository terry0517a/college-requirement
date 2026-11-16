import { describe, expect, test } from 'vitest'
import { emptyProfile, type Profile } from '@/lib/profile/schema'
import { buildResults } from './results'
import type { FitData, FitInstitution, FitProgram, Prov } from './types'

const prov: Prov = { name: 'test', url: 'https://example.test', fetchedAt: '2026-01-01' }
const inst = (o: Partial<FitInstitution>): FitInstitution => ({
  id: 1, country: 'US', nameZh: null, nameEn: null, region: null, tuition: null, strengthFields: [], sat: null, ...o,
})
const prog = (id: number, instId: number, field: string | null, code: string | null): FitProgram => ({
  id, instId, nameZh: null, nameEn: null, field, code, tw: null,
})
const sat = (p25: number, p75: number) => ({ p25, p75, years: [2024], source: prov })
const profile = (fields: string[]): Profile => ({
  ...emptyProfile(),
  fields,
  grades: { system: 'us', gpa: null, sat: { rw: 700, math: 700 }, act: null },
})

const data: FitData = {
  institutions: [
    inst({ id: 1, nameEn: 'Alpha', sat: sat(1300, 1500) }),
    inst({ id: 2, nameEn: 'Beta', sat: sat(1100, 1300) }),
    inst({ id: 3, nameEn: 'NoRange', sat: null }),
  ],
  programs: [
    prog(10, 1, null, 'all'),
    prog(11, 1, 'cs', 'cs1'),
    prog(20, 2, null, 'all'),
    prog(21, 2, 'bio', 'bio1'),
    prog(30, 3, null, 'all'),
    prog(99, 404, null, 'all'),
  ],
}

describe('buildResults', () => {
  test('no interests: only whole-school US rows', () => {
    const r = buildResults(profile([]), [data])
    const ids = Object.values(r).flat().map((x) => x.program.id).sort()
    expect(ids).toEqual([10, 20, 30])
  })
  test('interest cs: only that field', () => {
    const r = buildResults(profile(['cs']), [data])
    expect(Object.values(r).flat().map((x) => x.program.id)).toEqual([11])
  })
  test('sorted by score descending within a tier; insufficient is its own group', () => {
    const r = buildResults(profile([]), [data])
    expect(r.insufficient.map((x) => x.program.id)).toEqual([30])
    for (const tier of ['reach', 'match', 'safety'] as const) {
      const s = r[tier].map((x) => x.fit.score)
      expect(s).toEqual([...s].sort((a, b) => b - a))
      expect(r[tier].every((x) => x.fit.tier === tier)).toBe(true)
    }
    expect(r.match.map((x) => x.program.id)).toEqual([10])
    expect(r.safety.map((x) => x.program.id)).toEqual([20])
  })
  test('program with missing institution is skipped', () => {
    const r = buildResults(profile([]), [data])
    expect(Object.values(r).flat().some((x) => x.program.id === 99)).toBe(false)
  })
})
