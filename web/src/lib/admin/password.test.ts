import { checkPassword } from './password'

test('matches only the configured password; empty or unset never matches', () => {
  const saved = process.env.ADMIN_PASSWORD
  try {
    process.env.ADMIN_PASSWORD = 'pw-one'
    expect(checkPassword('pw-one')).toBe(true); expect(checkPassword('pw-onE')).toBe(false); expect(checkPassword('')).toBe(false)
    process.env.ADMIN_PASSWORD = ''; expect(checkPassword('')).toBe(false)
    delete process.env.ADMIN_PASSWORD; expect(checkPassword('')).toBe(false); expect(checkPassword('undefined')).toBe(false)
  } finally {
    if (saved === undefined) delete process.env.ADMIN_PASSWORD
    else process.env.ADMIN_PASSWORD = saved
  }
})
