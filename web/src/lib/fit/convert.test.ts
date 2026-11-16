import { describe, expect, test } from 'vitest'
import { GSAT_SUBJECTS } from '@/lib/profile/schema'
import pct from './data/gsat-percentiles.json'
import {
  CONVERSION_SOURCES,
  LATEST_STANDARDS_YEAR,
  actToSat,
  gsatSubjectPercentile,
  gsatToSat,
  satFromPercentile,
  standardValue,
} from './convert'

const cumOf = (s: (typeof GSAT_SUBJECTS)[number]): number[] => pct.subjects[s]

describe('conversion reference data', () => {
  test('five standards are consistent with the cumulative table (頂標 = 88th percentile)', () => {
    for (const s of GSAT_SUBJECTS) {
      const top = standardValue(s, '頂標', 2026)!.value
      const cum = cumOf(s)
      expect(cum[top]).toBeGreaterThanOrEqual(12)
      expect(top === 15 || cum[top + 1] < 12).toBe(true)
    }
  })
  test('cumulative tables are monotone and start at 100', () => {
    for (const s of GSAT_SUBJECTS) {
      const c = cumOf(s)
      expect(c).toHaveLength(16)
      expect(c[0]).toBeCloseTo(100, 0)
      for (let i = 1; i < 16; i++) expect(c[i]).toBeLessThanOrEqual(c[i - 1])
    }
  })
  test('every data file carries a source', () => {
    expect(CONVERSION_SOURCES).toHaveLength(4)
    for (const s of CONVERSION_SOURCES) {
      expect(s.url).toMatch(/^https:\/\//)
      expect(s.retrievedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    }
  })
})

describe('standardValue', () => {
  test('uses the exact year when published', () => {
    expect(standardValue('數學A', '均標', 2026)).toEqual({ value: 8, year: 2026 })
    expect(LATEST_STANDARDS_YEAR).toBe(2026)
  })
  test('falls back to the latest published year', () => {
    expect(standardValue('英文', '頂標', 2027)).toEqual({ value: 13, year: 2026 })
    expect(standardValue('英文', '頂標', 2020)).toEqual({ value: 13, year: 2026 })
  })
})

describe('gsatSubjectPercentile', () => {
  test('uses the midpoint of the level band', () => {
    // 國文 15: cum 2.17 -> 100 - 2.17 + 2.17 / 2
    expect(gsatSubjectPercentile('國文', 15)).toBeCloseTo(98.915, 3)
    // 國文 14: cum 7.18, next 2.17 -> 100 - 7.18 + 5.01 / 2
    expect(gsatSubjectPercentile('國文', 14)).toBeCloseTo(95.325, 3)
  })
})

describe('satFromPercentile', () => {
  test('clamps and rounds to 10', () => {
    expect(satFromPercentile(0)).toBeGreaterThanOrEqual(400)
    expect(satFromPercentile(100)).toBeLessThanOrEqual(1600)
    expect(satFromPercentile(81) % 10).toBe(0)
  })
  test('interpolates the College Board table', () => {
    expect(satFromPercentile(81)).toBe(1200)
    expect(satFromPercentile(50)).toBe(1010)
  })
})

describe('gsatToSat', () => {
  test('needs at least three subjects', () => {
    expect(gsatToSat({ 英文: 15, 數學A: 15 })).toBeNull()
    const r = gsatToSat({ 國文: 15, 英文: 15, 數學A: 15, 自然: 15 })!
    expect(r.subjects).toBe(4)
    expect(r.sat % 10).toBe(0)
    expect(r.sat).toBeGreaterThanOrEqual(1400)
  })
  test('higher grades never convert lower', () => {
    const lo = gsatToSat({ 國文: 10, 英文: 10, 數學A: 10 })!
    const hi = gsatToSat({ 國文: 12, 英文: 12, 數學A: 12 })!
    expect(lo.sat).toBeLessThanOrEqual(hi.sat)
  })
})

describe('actToSat', () => {
  test('ACT concordance', () => {
    expect(actToSat(36)).toBe(1590)
    expect(actToSat(25)).toBe(1210)
    expect(actToSat(0)).toBeNull()
    expect(actToSat(37)).toBeNull()
    expect(actToSat(20.5)).toBeNull()
  })
})
