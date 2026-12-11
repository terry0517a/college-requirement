import { getAppSecret, hmacHex } from './secret'

test('hmacHex is stable, 64 hex chars, and separator-safe', () => {
  expect(hmacHex('k', ['a', 'b'])).toMatch(/^[0-9a-f]{64}$/)
  expect(hmacHex('k', ['a', 'b'])).toBe(hmacHex('k', ['a', 'b']))
  expect(hmacHex('k', ['ab', ''])).not.toBe(hmacHex('k', ['a', 'b']))
})

test('getAppSecret rejects missing and short values', () => {
  const saved = process.env.APP_SECRET
  try {
    delete process.env.APP_SECRET
    expect(getAppSecret()).toBeNull()
    process.env.APP_SECRET = 'short'
    expect(getAppSecret()).toBeNull()
    process.env.APP_SECRET = '0123456789abcdef'
    expect(getAppSecret()).toBe('0123456789abcdef')
  } finally {
    if (saved === undefined) delete process.env.APP_SECRET
    else process.env.APP_SECRET = saved
  }
})
