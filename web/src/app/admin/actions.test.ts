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

import { deleteCaseAction, hideCaseAction, loginAction, restoreCaseAction } from './actions'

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
  expect(await sql`select 1 from rate_limit_event where purpose = 'login_fail'`).toHaveLength(0)
  expect(set.mock.calls[0][2]).toMatchObject({ httpOnly: true, sameSite: 'strict', path: '/admin', maxAge: 43200 })
})

test('after 5 failures even the right password is refused, without a cookie', async () => {
  for (let i = 0; i < 5; i++) expect((await loginAction({ error: null }, form('nope'))).error).toBe('密碼錯誤')
  const res = await loginAction({ error: null }, form(process.env.ADMIN_PASSWORD!))
  expect(res).toEqual({ error: '嘗試次數過多，請 15 分鐘後再試' })
  expect(set).not.toHaveBeenCalled()
})

test('simultaneous wrong attempts: at most 5 get compared, the rest are locked out', async () => {
  const results = await Promise.all(Array.from({ length: 10 }, () => loginAction({ error: null }, form('nope'))))
  expect(results.filter((r) => r.error === '密碼錯誤').length).toBeLessThanOrEqual(5)
  expect(results.filter((r) => r.error === '嘗試次數過多，請 15 分鐘後再試').length).toBeGreaterThanOrEqual(5)
  expect(await loginAction({ error: null }, form(process.env.ADMIN_PASSWORD!))).toEqual({ error: '嘗試次數過多，請 15 分鐘後再試' })
  expect(set).not.toHaveBeenCalled()
})

test('attempts made while locked out add no rows', async () => {
  for (let i = 0; i < 5; i++) await loginAction({ error: null }, form('nope'))
  const before = await sql`select 1 from rate_limit_event where purpose = 'login_fail'`
  for (let i = 0; i < 3; i++) {
    expect(await loginAction({ error: null }, form('nope'))).toEqual({ error: '嘗試次數過多，請 15 分鐘後再試' })
  }
  expect(await sql`select 1 from rate_limit_event where purpose = 'login_fail'`).toHaveLength(before.length)
  expect(before).toHaveLength(5)
})

test('case actions called without a session redirect to login and change nothing', async () => {
  const state = async () => await sql`select id, status from case_submission where id between 9001 and 9003 order by id`
  const before = await state()
  for (const act of [hideCaseAction, restoreCaseAction, deleteCaseAction]) {
    for (const id of [9001, 9003]) await expect(act(id)).rejects.toThrow('REDIRECT:/admin/login')
  }
  expect(await state()).toEqual(before)
})
