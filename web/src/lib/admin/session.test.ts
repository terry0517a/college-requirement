import { createSessionToken, verifySessionToken } from './session'

const t0 = new Date('2026-12-01T00:00:00Z')
const PW = 'password-a'

test('valid for 12 hours, then expires', () => {
  const tok = createSessionToken('s', PW, t0)
  expect(tok).toMatch(/^\d+\.[0-9a-f]{64}$/)
  expect(verifySessionToken('s', PW, tok, new Date('2026-12-01T11:59:00Z'))).toBe(true)
  expect(verifySessionToken('s', PW, tok, new Date('2026-12-01T12:00:01Z'))).toBe(false)
})

test('tampered, foreign-secret, malformed and missing tokens are rejected', () => {
  const tok = createSessionToken('s', PW, t0); const [exp, sig] = tok.split('.')
  expect(verifySessionToken('s', PW, `${Number(exp) + 1}.${sig}`, t0)).toBe(false)
  expect(verifySessionToken('other', PW, tok, t0)).toBe(false)
  for (const bad of [undefined, '', 'abc', '.', `${exp}.`, `${exp}.zz`]) expect(verifySessionToken('s', PW, bad, t0)).toBe(false)
})

test('changing the admin password invalidates existing sessions', () => {
  const tok = createSessionToken('s', PW, t0)
  expect(verifySessionToken('s', 'password-b', tok, t0)).toBe(false)
})

test('no admin password: no token is valid', () => {
  const tok = createSessionToken('s', PW, t0)
  expect(verifySessionToken('s', undefined, tok, t0)).toBe(false)
  expect(verifySessionToken('s', '', tok, t0)).toBe(false)
})
