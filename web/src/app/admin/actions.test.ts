// @vitest-environment node
import { getWriteSql } from '@/db/write-client'

const set = vi.fn()
const del = vi.fn()
vi.mock('next/headers', () => ({
  headers: async () => new Headers({ 'x-forwarded-for': '203.0.113.9' }),
  cookies: async () => ({ set, delete: del, get: () => undefined }),
}))
vi.mock('next/navigation', () => ({
  redirect: (to: string) => { throw new Error(`REDIRECT:${to}`) },
}))

import { loginAction } from './actions'

const sql = getWriteSql()!
const form = (pw: string) => { const f = new FormData(); f.set('password', pw); return f }
const clear = () => sql`delete from rate_limit_event where purpose = 'login_fail'`

beforeEach(async () => { set.mockClear(); await clear() })
afterAll(async () => { await clear(); await sql.end() })

test('wrong password is reported and sets no cookie', async () => {
  expect(await loginAction({ error: null }, form('nope'))).toEqual({ error: '密碼錯誤' })
  expect(set).not.toHaveBeenCalled()
})

test('right password sets the session cookie and redirects', async () => {
  await expect(loginAction({ error: null }, form(process.env.ADMIN_PASSWORD!))).rejects.toThrow('REDIRECT:/admin/usage')
  expect(set).toHaveBeenCalledTimes(1)
  expect(set.mock.calls[0][0]).toBe('admin_session')
  expect(set.mock.calls[0][2]).toMatchObject({ httpOnly: true, sameSite: 'strict', path: '/admin', maxAge: 43200 })
})

test('after 5 failures even the right password is refused, without a cookie', async () => {
  for (let i = 0; i < 5; i++) expect((await loginAction({ error: null }, form('nope'))).error).toBe('密碼錯誤')
  const res = await loginAction({ error: null }, form(process.env.ADMIN_PASSWORD!))
  expect(res).toEqual({ error: '嘗試次數過多，請 15 分鐘後再試' })
  expect(set).not.toHaveBeenCalled()
})
