import { NextRequest } from 'next/server'
import { afterEach, expect, test, vi } from 'vitest'

const getOwnCase = vi.fn()
vi.mock('@/lib/cases/manage', () => ({ getOwnCase: (t: string) => getOwnCase(t) }))

const { proxy } = await import('./proxy')
const TOKEN = 'a'.repeat(64)
const req = () => new NextRequest(`http://localhost/zh/cases/manage/${TOKEN}`)

afterEach(() => {
  getOwnCase.mockReset()
  vi.useRealTimers()
})

test('an unknown manage token is rewritten to the 404 page', async () => {
  getOwnCase.mockResolvedValue(null)
  const res = await proxy(req())
  expect(res?.headers.get('x-middleware-rewrite')).toContain('/zh/404')
})

test('a known manage token passes through to the page', async () => {
  getOwnCase.mockResolvedValue({ id: 1 })
  expect(await proxy(req())).toBeUndefined()
})

test('a database error lets the request through', async () => {
  getOwnCase.mockRejectedValue(new Error('db down'))
  expect(await proxy(req())).toBeUndefined()
})

test('a lookup that never finishes lets the request through after about 2.5 seconds', async () => {
  vi.useFakeTimers()
  getOwnCase.mockReturnValue(new Promise(() => {}))
  let settled = false
  const p = proxy(req()).then((r) => {
    settled = true
    return r
  })
  await vi.advanceTimersByTimeAsync(2000)
  expect(settled).toBe(false)
  await vi.advanceTimersByTimeAsync(600)
  expect(settled).toBe(true)
  expect(await p).toBeUndefined()
})
