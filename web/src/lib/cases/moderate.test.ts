import { describe, expect, test } from 'vitest'
import { contentHash, moderate, type Target } from './moderate'
import type { CaseInput, CleanCase } from './types'

const now = new Date('2026-12-01T04:00:00Z')
const tw: Target = { institutionId: 1, country: 'TW', programIds: [101, 102] }
const us: Target = { institutionId: 2, country: 'US', programIds: [] }
const base: CaseInput = {
  institutionId: '1',
  programId: '101',
  majorText: '',
  applyYear: '115',
  channel: 'tw_apply',
  result: 'admitted',
  scores: { 'gsat.國文': '13' },
  projectsText: '',
  experiencesText: '',
  story: '',
  website: '',
  startedAt: String(now.getTime() - 60000),
}
const usBase: CaseInput = { ...base, institutionId: '2', programId: '', applyYear: '2026', channel: 'us_rd', scores: { sat: '1500' } }

const errs = (r: ReturnType<typeof moderate>) => (r.ok === false ? r.errors : null)

test('valid input is cleaned', () => {
  expect(moderate(base, tw, now)).toEqual({
    ok: true,
    value: expect.objectContaining({
      institutionId: 1, programId: 101, applyYear: 115, channel: 'tw_apply', result: 'admitted',
      scores: { gsat: { 國文: 13 } }, story: null, majorText: null,
    }),
  })
})

test('honeypot filled → dropped', () => expect(moderate({ ...base, website: 'x' }, tw, now)).toEqual({ ok: 'dropped' }))

test('submitted in under 5 seconds → too_fast', () => {
  const r = moderate({ ...base, startedAt: String(now.getTime() - 4000) }, tw, now)
  expect(r).toEqual({ ok: false, errors: [{ field: 'form', reason: 'too_fast', code: 'tooFast' }] })
  expect(moderate({ ...base, startedAt: 'abc' }, tw, now)).toEqual(r)
  expect(moderate({ ...base, startedAt: '' }, tw, now)).toEqual(r)
})

test('whitespace-only content counts as empty → needContent', () => {
  const r = moderate({ ...base, scores: {}, story: ' \n ', projectsText: '  ', experiencesText: '\t' }, tw, now)
  expect(errs(r)).toEqual([{ field: 'story', reason: 'format', code: 'needContent' }])
  expect(errs(moderate({ ...base, scores: { 'gsat.國文': '  ' }, story: ' ' }, tw, now))).toEqual([
    { field: 'story', reason: 'format', code: 'needContent' },
  ])
})

test('whitespace-only optional fields are stored as null, text is trimmed', () => {
  const r = moderate({ ...base, majorText: '   ', story: '  好  ' }, tw, now)
  expect(r).toEqual({ ok: true, value: expect.objectContaining({ majorText: null, story: '好' }) })
})

test('program is required for a Taiwan school that has programs, not for one that has none', () => {
  expect(errs(moderate({ ...base, programId: '' }, tw, now))).toEqual([{ field: 'programId', reason: 'format', code: 'programRequired' }])
  expect(errs(moderate({ ...base, programId: '  ' }, tw, now))).toEqual([{ field: 'programId', reason: 'format', code: 'programRequired' }])
  const none: Target = { institutionId: 1, country: 'TW', programIds: [] }
  expect(moderate({ ...base, programId: '' }, none, now)).toEqual({ ok: true, value: expect.objectContaining({ programId: null }) })
})

test('a program from another school is rejected', () => {
  expect(errs(moderate({ ...base, programId: '999' }, tw, now))).toEqual([{ field: 'programId', reason: 'format', code: 'programInvalid' }])
  expect(errs(moderate({ ...base, programId: 'x' }, tw, now))).toEqual([{ field: 'programId', reason: 'format', code: 'programInvalid' }])
})

test('unknown school → schoolRequired', () => {
  expect(errs(moderate(base, null, now))).toContainEqual({ field: 'institutionId', reason: 'format', code: 'schoolRequired' })
})

test('US school: program ignored, gsat dropped, sat kept', () => {
  const r = moderate({ ...usBase, programId: '101', scores: { 'gsat.國文': '13', sat: '1500' } }, us, now)
  expect(r).toEqual({ ok: true, value: expect.objectContaining({ programId: null, scores: { sat: 1500 }, channel: 'us_rd' }) })
})

test('Taiwan school drops sat/act/gpa; rank only for tw_star; ast only for tw_exam', () => {
  const scores = { 'gsat.英文': '14', sat: '9999', act: '99', gpa: '9', schoolRankPct: '5', 'ast.物理': '55' }
  expect(moderate({ ...base, scores }, tw, now)).toEqual({ ok: true, value: expect.objectContaining({ scores: { gsat: { 英文: 14 } } }) })
  expect(moderate({ ...base, channel: 'tw_star', scores }, tw, now)).toEqual({
    ok: true, value: expect.objectContaining({ scores: { gsat: { 英文: 14 }, schoolRankPct: 5 } }),
  })
  expect(moderate({ ...base, channel: 'tw_exam', scores }, tw, now)).toEqual({
    ok: true, value: expect.objectContaining({ scores: { gsat: { 英文: 14 }, ast: { 物理: 55 } } }),
  })
})

test('channel must match the country', () => {
  expect(errs(moderate({ ...base, channel: 'us_ed' }, tw, now))).toEqual([{ field: 'channel', reason: 'format', code: 'channelInvalid' }])
  expect(errs(moderate({ ...usBase, channel: 'tw_apply' }, us, now))).toEqual([{ field: 'channel', reason: 'format', code: 'channelInvalid' }])
})

test('result must be one of the three', () => {
  expect(errs(moderate({ ...base, result: 'maybe' }, tw, now))).toEqual([{ field: 'result', reason: 'format', code: 'resultInvalid' }])
})

test.each([
  ['gsat.國文', '16', 'tw_apply'], ['gsat.國文', '13.5', 'tw_apply'], ['gsat.國文', '-1', 'tw_apply'],
  ['sat', '1605', 'us_rd'], ['sat', '390', 'us_rd'], ['sat', '1505', 'us_rd'],
  ['act', '37', 'us_rd'], ['act', '0', 'us_rd'],
  ['gpa', '5.1', 'us_rd'], ['gpa', '3.999', 'us_rd'],
  ['ast.物理', '61', 'tw_exam'], ['schoolRankPct', '0', 'tw_star'], ['schoolRankPct', '101', 'tw_star'],
])('score %s=%s is rejected', (key, value, channel) => {
  const isUs = channel.startsWith('us_')
  const r = moderate({ ...(isUs ? usBase : base), channel, scores: { [key]: value } }, isUs ? us : tw, now)
  expect(errs(r)).toEqual([{ field: key, reason: 'format', code: 'scoreInvalid' }])
})

test.each([['gsat.國文', '0'], ['gsat.國文', '15'], ['sat', '400'], ['sat', '1600'], ['act', '36'], ['gpa', '5'], ['gpa', '3.95']])(
  'boundary score %s=%s is accepted', (key, value) => {
    const isUs = !key.startsWith('gsat')
    expect(moderate({ ...(isUs ? usBase : base), scores: { [key]: value } }, isUs ? us : tw, now).ok).toBe(true)
  })

test('year window: ROC 105–116 accepted for Taiwan in 2026, 104 and 117 rejected; 2016–2027 for US', () => {
  const tY = (y: string) => moderate({ ...base, applyYear: y }, tw, now).ok
  expect([tY('105'), tY('116')]).toEqual([true, true])
  expect([tY('104'), tY('117'), tY('abc'), tY('')]).toEqual([false, false, false, false])
  const uY = (y: string) => moderate({ ...usBase, applyYear: y }, us, now).ok
  expect([uY('2016'), uY('2027')]).toEqual([true, true])
  expect([uY('2015'), uY('2028')]).toEqual([false, false])
})

test('year window follows Taipei time at the year boundary', () => {
  const lateDec31Utc = new Date('2026-12-31T17:00:00Z') // already 2027-01-01 in Taipei
  const r = (y: string) => moderate({ ...base, applyYear: y, startedAt: '0' }, tw, lateDec31Utc).ok
  expect([r('117'), r('106')]).toEqual([true, true])
  expect(r('105')).toBe(false)
})

test('story of 2000 code points passes, 2001 fails; emoji count as one', () => {
  expect(moderate({ ...base, story: '😀'.repeat(2000) }, tw, now).ok).toBe(true)
  expect(errs(moderate({ ...base, story: '😀'.repeat(2001) }, tw, now))).toEqual([{ field: 'story', reason: 'format', code: 'tooLong' }])
  expect(errs(moderate({ ...base, projectsText: 'a'.repeat(301) }, tw, now))).toEqual([{ field: 'projectsText', reason: 'format', code: 'tooLong' }])
  expect(errs(moderate({ ...base, experiencesText: 'a'.repeat(301) }, tw, now))).toEqual([{ field: 'experiencesText', reason: 'format', code: 'tooLong' }])
  expect(errs(moderate({ ...base, majorText: 'a'.repeat(101) }, tw, now))).toEqual([{ field: 'majorText', reason: 'format', code: 'tooLong' }])
  expect(moderate({ ...base, majorText: 'a'.repeat(100), projectsText: 'a'.repeat(300) }, tw, now).ok).toBe(true)
})

test('format errors are returned together and suppress contact/ad checks', () => {
  const r = moderate({ ...base, result: 'x', channel: 'zzz', story: '0912345678 代寫' }, tw, now)
  expect(errs(r)).toEqual([
    { field: 'channel', reason: 'format', code: 'channelInvalid' },
    { field: 'result', reason: 'format', code: 'resultInvalid' },
  ])
})

test('phone number in the story is reported per field and kind', () => {
  expect(moderate({ ...base, story: '歡迎打給我 0912-345-678' }, tw, now)).toEqual({
    ok: false, errors: [{ field: 'story', reason: 'contact', code: 'contact_phone' }],
  })
})

test.each([
  ['０９１２－３４５－６７８'], ['0912 345 678'], ['0912-345-678'], ['(02) 2345-6789'], ['+886 912 345 678'],
])('contact details split by full-width digits, spaces or hyphens are still blocked: %s', (phone) => {
  expect(errs(moderate({ ...base, experiencesText: `找我 ${phone}` }, tw, now))).toEqual([
    { field: 'experiencesText', reason: 'contact', code: 'contact_phone' },
  ])
})

test('contacts and ads are reported across fields, together', () => {
  const r = moderate({ ...base, majorText: 'ig: abc_1', story: '看 https://x.com 想要代寫可私訊我' }, tw, now)
  expect(errs(r)).toEqual([
    { field: 'majorText', reason: 'contact', code: 'contact_social' },
    { field: 'story', reason: 'contact', code: 'contact_url' },
    { field: 'story', reason: 'ad', code: 'ad' },
  ])
})

describe('contentHash', () => {
  const c: CleanCase = {
    institutionId: 1, programId: 101, majorText: null, applyYear: 115, channel: 'tw_apply', result: 'admitted',
    scores: { gsat: { 國文: 13, 英文: 14 } }, projectsText: 'Hello World', experiencesText: null, story: '面試 很 順利', 
  }
  test('ignores spacing and case', () => {
    expect(contentHash({ ...c, projectsText: ' hello   world ', story: '面試很順利' })).toBe(contentHash(c))
    expect(contentHash(c)).toMatch(/^[0-9a-f]{64}$/)
  })
  test('ignores score key order', () => {
    expect(contentHash({ ...c, scores: { gsat: { 英文: 14, 國文: 13 } } })).toBe(contentHash(c))
  })
  test('differs when the result, program or scores differ', () => {
    expect(contentHash({ ...c, result: 'rejected' })).not.toBe(contentHash(c))
    expect(contentHash({ ...c, programId: 102 })).not.toBe(contentHash(c))
    expect(contentHash({ ...c, scores: { gsat: { 國文: 12, 英文: 14 } } })).not.toBe(contentHash(c))
  })
})
