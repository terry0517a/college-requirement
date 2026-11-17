import { describe, expect, test } from 'vitest'
import { emptyProfile, type GsatSubject, type ListeningLevel, type Profile } from '@/lib/profile/schema'
import { TIER_ORDER, computeFit, summarize } from './compute'
import type { FitInstitution, FitProgram, Prov } from './types'

const prov: Prov = { name: 'test', url: 'https://example.test', fetchedAt: '2026-01-01' }
const inst = (o: Partial<FitInstitution>): FitInstitution => ({
  id: 1, country: 'TW', nameZh: null, nameEn: null, region: null, tuition: null, strengthFields: [], sat: null, ...o,
})
const ntu = inst({ id: 1, country: 'TW', nameZh: '臺灣大學' })
const stanford = inst({
  id: 2, country: 'US', nameEn: 'Stanford', region: 'CA',
  tuition: { year: 2024, local: 68544, outOfState: 68544, currency: 'USD' },
  strengthFields: ['Computer Science', 'Engineering', 'Medicine'],
  sat: { p25: 1500, p75: 1573.33, years: [2022, 2023, 2024], source: prov },
})
const testOptional = inst({
  id: 3, country: 'US', nameEn: 'Test-Optional', region: 'IL',
  tuition: { year: 2024, local: 12000, outOfState: 30000, currency: 'USD' }, sat: null,
})

const prog = (id: number, tw: FitProgram['tw'], code: string | null = null): FitProgram => ({
  id, instId: 1, nameZh: null, nameEn: null, field: null, code, tw,
})
const sieve101 = {
  year: 2026,
  steps: [{ label: '第一步', subjects: ['英文', '自然'], min: 26 }, { label: '第二步', subjects: ['數學A'], min: 15 }],
  source: prov,
}
const thr = (year: number, values: Record<string, string>) => ({ year, values, source: prov })
const p101 = prog(101, { sieve: sieve101, thresholds: thr(2026, { 英文: '頂標', 數學A: '頂標', 自然: '頂標' }) })
const p103 = prog(103, { sieve: null, thresholds: thr(2026, { 國文: '均標', 英文: '均標', 社會: '均標' }) })
const p1001 = { ...prog(1001, null, 'all'), instId: 2 }
const withSieve = (steps: [string, number | null][]): FitProgram =>
  prog(102, {
    sieve: { year: 2026, steps: steps.map(([s, min], i) => ({ label: `步驟${i + 1}`, subjects: s ? s.split('+') : [], min })), source: prov },
    thresholds: thr(2026, { 英文: '頂標', 數學A: '頂標', 自然: '頂標' }),
  })
const withThresholdYear = (year: number) => prog(104, { sieve: sieve101, thresholds: thr(year, { 英文: '頂標' }) })

const tw = (gsat: Partial<Record<GsatSubject, number>>, listening: ListeningLevel | null = null): Profile => ({
  ...emptyProfile(), grades: { system: 'tw_gsat', gsat, listening },
})
const usProfile = (g: { gpa?: number; sat?: { rw: number; math: number }; act?: number }, residence?: Profile['residence']): Profile => ({
  ...emptyProfile(),
  grades: { system: 'us', gpa: g.gpa ?? null, sat: g.sat ?? null, act: g.act ?? null },
  ...(residence ? { residence } : {}),
})

describe('Taiwan programs', () => {
  test('match: passes thresholds, weakest sieve margin 0', () => {
    const r = computeFit(tw({ 英文: 15, 自然: 15, 數學A: 15 }), p101, ntu)
    expect(r.tier).toBe('match')
    expect(r.approximate).toBe(false)
    expect(r.reasons).toContainEqual(expect.objectContaining({ key: 'sieveMargin', params: expect.objectContaining({ margin: 0, year: 2026 }) }))
  })
  test('safety: every step +3 or more', () => {
    expect(computeFit(tw({ 英文: 15, 自然: 15, 數學A: 15 }), withSieve([['數學A', 12], ['英文+自然', 27]]), ntu).tier).toBe('safety')
  })
  test('reach: below a sieve step', () => {
    expect(computeFit(tw({ 英文: 13, 自然: 13, 數學A: 14 }), p101, ntu).tier).toBe('reach')
  })
  test('reach: fails a threshold (英文 12 < 頂標 13)', () => {
    const r = computeFit(tw({ 英文: 12, 自然: 15, 數學A: 15 }), p101, ntu)
    expect(r.tier).toBe('reach')
    expect(r.reasons[0]).toMatchObject({ key: 'belowThreshold', params: { subject: '英文', label: '頂標', value: 13, score: 12 }, source: prov })
  })
  test('insufficient: missing subject names it', () => {
    expect(computeFit(tw({ 英文: 15, 自然: 15 }), p101, ntu)).toMatchObject({
      tier: 'insufficient', reasons: [{ key: 'missingSubject', params: { subject: '數學A' } }],
    })
  })
  test('insufficient: thresholds pass but no sieve', () => {
    expect(computeFit(tw({ 國文: 15, 英文: 15, 社會: 15 }), p103, ntu).reasons[0].key).toBe('noSieve')
  })
  test('null min_score steps are skipped; unknown subject is insufficient', () => {
    const skipped = computeFit(tw({ 英文: 15, 自然: 15, 數學A: 15 }), withSieve([['數學A', null], ['英文+自然', 27]]), ntu)
    expect(skipped.tier).toBe('safety')
    const unknown = computeFit(tw({ 英文: 15, 自然: 15, 數學A: 15 }), withSieve([['物理', 10]]), ntu)
    expect(unknown).toMatchObject({ tier: 'insufficient', reasons: [{ key: 'unknownSubject', params: { subject: '物理' } }] })
  })
  test('step with unidentifiable (empty) subjects is insufficient and names the step', () => {
    const r = computeFit(tw({ 英文: 15, 自然: 15, 數學A: 15 }), withSieve([['英文+自然', 20], ['', 12]]), ntu)
    expect(r).toMatchObject({ tier: 'insufficient', reasons: [{ key: 'unknownSubject', params: { subject: '步驟2' } }] })
    // a step with no min is still skipped even when its subjects are empty
    expect(computeFit(tw({ 英文: 15, 自然: 15, 數學A: 15 }), withSieve([['', null], ['英文+自然', 20]]), ntu).tier).toBe('safety')
  })
  test('threshold-originated reasons carry the data year', () => {
    const r = computeFit(tw({ 英文: 12, 自然: 15 }), p101, ntu)
    expect(r.reasons[0]).toMatchObject({ key: 'belowThreshold', params: { year: 2026 } })
    expect(computeFit(tw({ 英文: 15, 自然: 15 }), p101, ntu).reasons[0]).toMatchObject({ key: 'missingSubject', params: { subject: '數學A', year: 2026 } })
  })
  test('listening threshold: missing is insufficient, lower level fails', () => {
    const p = prog(105, { sieve: sieve101, thresholds: thr(2026, { 英聽: 'B' }) })
    const g = { 英文: 15, 自然: 15, 數學A: 15 }
    expect(computeFit(tw(g), p, ntu).reasons[0]).toMatchObject({ key: 'missingSubject', params: { subject: '英聽' } })
    expect(computeFit(tw(g, 'C'), p, ntu).reasons[0]).toMatchObject({ key: 'belowListening', params: { subject: '英聽', label: 'B', score: 'C' } })
    expect(computeFit(tw(g, 'A'), p, ntu).tier).toBe('match')
  })
  test('US-system student on a TW program needs GSAT', () => {
    expect(computeFit(usProfile({ sat: { rw: 700, math: 700 } }), p101, ntu).reasons[0].key).toBe('needGsat')
  })
  test('no grades is insufficient', () => {
    expect(computeFit(emptyProfile(), p101, ntu).reasons[0].key).toBe('noGrades')
  })
  test('2027 thresholds use 2026 standards and say so', () => {
    const r = computeFit(tw({ 英文: 15, 自然: 15, 數學A: 15 }), withThresholdYear(2027), ntu)
    expect(r.reasons).toContainEqual(expect.objectContaining({ key: 'standardsYear', params: { year: 2026 } }))
  })
})

describe('US programs', () => {
  test('SAT in range is match, above p75 is safety, below p25 is reach', () => {
    const t = (rw: number, math: number) => computeFit(usProfile({ sat: { rw, math } }), p1001, stanford)
    const m = t(750, 800)
    expect(m.tier).toBe('match')
    expect(m.approximate).toBe(false)
    expect(m.reasons[0]).toMatchObject({ key: 'satVsRange', source: prov })
    expect(t(800, 800).tier).toBe('safety')
    expect(t(700, 700).tier).toBe('reach')
  })
  test('SAT range in reasons is rounded to the nearest 10', () => {
    const r = computeFit(usProfile({ sat: { rw: 750, math: 800 } }), p1001, stanford)
    expect(r.reasons[0]).toMatchObject({ key: 'satVsRange', params: { p25: 1500, p75: 1570, years: '2022,2023,2024' } })
  })
  test('ACT converts and is approximate', () => {
    const r = computeFit(usProfile({ act: 35 }), p1001, stanford)
    expect(r.approximate).toBe(true)
    expect(r.reasons).toContainEqual(expect.objectContaining({ key: 'convertedFromAct', params: expect.objectContaining({ act: 35 }) }))
  })
  test('GSAT converts (>=3 subjects) and is approximate', () => {
    const r = computeFit(tw({ 國文: 15, 英文: 15, 數學A: 15 }), p1001, stanford)
    expect(r.approximate).toBe(true)
    expect(r.tier).not.toBe('insufficient')
    expect(r.reasons).toContainEqual(expect.objectContaining({ key: 'convertedFromGsat', params: expect.objectContaining({ gsat: '國文 15, 英文 15, 數學A 15' }) }))
    expect(computeFit(tw({ 國文: 15, 英文: 15 }), p1001, stanford)).toMatchObject({
      tier: 'insufficient', reasons: [{ key: 'tooFewSubjects' }],
    })
  })
  test('GPA only is insufficient (needTest); no SAT range is insufficient (noSatRange)', () => {
    expect(computeFit(usProfile({ gpa: 3.9 }), p1001, stanford)).toMatchObject({ tier: 'insufficient', reasons: [{ key: 'needTest' }] })
    expect(computeFit(usProfile({ sat: { rw: 700, math: 700 } }), p1001, testOptional)).toMatchObject({
      tier: 'insufficient', reasons: [{ key: 'noSatRange' }],
    })
  })
  test('modifiers move score but never tier', () => {
    const g = { sat: { rw: 760, math: 790 } }
    const base = computeFit(usProfile(g), p1001, stanford)
    const rich = computeFit({ ...usProfile(g), fields: ['cs'], budget: { amount: 100000, currency: 'USD' } }, p1001, stanford)
    expect(rich.tier).toBe(base.tier)
    expect(rich.score).toBeCloseTo(base.score + 1)
    const poor = computeFit({ ...usProfile(g), budget: { amount: 1000000, currency: 'TWD' } }, p1001, stanford)
    expect(poor.tier).toBe(base.tier)
    expect(poor.reasons).toContainEqual(expect.objectContaining({ key: 'overBudget' }))
    expect(poor.reasons).toContainEqual(expect.objectContaining({ key: 'fixedRate' }))
    expect(poor.score).toBeCloseTo(base.score - 0.5)
  })
  test('in-state student gets local tuition', () => {
    const p1002 = { ...prog(1002, null, 'all'), instId: 3 }
    const withSat = { ...testOptional, sat: stanford.sat }
    const g = { sat: { rw: 760, math: 790 } }
    const budget = { amount: 20000, currency: 'USD' as const }
    const il = computeFit({ ...usProfile(g, { country: 'US', usState: 'IL' }), budget }, p1002, withSat)
    expect(il.reasons).toContainEqual(expect.objectContaining({ key: 'withinBudget', params: expect.objectContaining({ tuition: 12000 }) }))
    const ca = computeFit({ ...usProfile(g, { country: 'US', usState: 'CA' }), budget }, p1002, withSat)
    expect(ca.reasons).toContainEqual(expect.objectContaining({ key: 'overBudget', params: expect.objectContaining({ tuition: 30000 }) }))
  })
})

test('summarize counts tiers', () => {
  const r = (tier: 'reach' | 'match' | 'safety' | 'insufficient') => ({ tier, score: 0, approximate: false, reasons: [] })
  expect(summarize([r('reach'), r('reach'), r('match'), r('insufficient')])).toEqual({ reach: 2, match: 1, safety: 0, insufficient: 1 })
  expect(TIER_ORDER).toEqual(['reach', 'match', 'safety', 'insufficient'])
})
