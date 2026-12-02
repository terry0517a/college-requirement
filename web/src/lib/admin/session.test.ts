import { createSessionToken, verifySessionToken } from './session'

const t0 = new Date('2026-12-01T00:00:00Z')

test('valid for 12 hours, then expires', () => {
  const tok = createSessionToken('s', t0)
  expect(verifySessionToken('s', tok, new Date('2026-12-01T11:59:00Z'))).toBe(true)
  expect(verifySessionToken('s', tok, new Date('2026-12-01T12:00:01Z'))).toBe(false)
})

test('tampered, foreign-secret, malformed and missing tokens are rejected', () => {
  const tok = createSessionToken('s', t0); const [exp, sig] = tok.split('.')
  expect(verifySessionToken('s', `${Number(exp) + 1}.${sig}`, t0)).toBe(false)
  expect(verifySessionToken('other', tok, t0)).toBe(false)
  for (const bad of [undefined, '', 'abc', '.', `${exp}.`, `${exp}.zz`]) expect(verifySessionToken('s', bad, t0)).toBe(false)
})
