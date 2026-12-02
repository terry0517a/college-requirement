import { getWriteSql } from '@/db/write-client'
import * as record from '@/lib/usage/record'
import { POST } from './route'

const sql = getWriteSql()!
const rows = async (q: TemplateStringsArray, ...a: never[]) => [...(await sql(q, ...a))]
const one = async (q: TemplateStringsArray, ...a: never[]) => ({ ...(await rows(q, ...a))[0] })

const req = (path: unknown, headers: Record<string, string> = {}) =>
  new Request('http://x/api/visit', {
    method: 'POST',
    body: JSON.stringify({ path }),
    headers: {
      'content-type': 'application/json',
      'user-agent': 'Mozilla/5.0 Chrome/130',
      'x-forwarded-for': '1.2.3.4',
      ...headers,
    },
  })

async function clean() {
  for (const t of ['visit_day', 'visit_month', 'visitor_seen', 'usage_daily', 'usage_monthly']) {
    await sql.unsafe(`delete from ${t}`)
  }
}
beforeEach(clean)
afterEach(() => vi.restoreAllMocks())
afterAll(async () => {
  await clean()
  await sql.end()
})

const count = () => one`select count(*)::int n from visit_day`

test('counts a normal page view', async () => {
  const res = await POST(req('/zh/explore'))
  expect(res.status).toBe(204)
  expect(res.headers.get('cache-control')).toBe('no-store')
  expect(await count()).toEqual({ n: 1 })
})

test.each([
  ['admin path', () => req('/admin/usage')],
  ['bot', () => req('/zh', { 'user-agent': 'Googlebot' })],
  [
    'no ip',
    () =>
      new Request('http://x/api/visit', {
        method: 'POST',
        body: '{"path":"/zh"}',
        headers: { 'user-agent': 'Mozilla/5.0 Chrome/130' },
      }),
  ],
  [
    'bad json',
    () =>
      new Request('http://x/api/visit', {
        method: 'POST',
        body: 'nope',
        headers: { 'x-forwarded-for': '1.2.3.4', 'user-agent': 'Mozilla/5.0 Chrome/130' },
      }),
  ],
  ['non-string path', () => req(42)],
  ['oversized body', () => req('/zh/' + 'a'.repeat(2000))],
])('%s: 204 and nothing written', async (_n, make) => {
  expect((await POST(make())).status).toBe(204)
  expect(await count()).toEqual({ n: 0 })
})

test('missing APP_SECRET: 204 and nothing written', async () => {
  const saved = process.env.APP_SECRET
  delete process.env.APP_SECRET
  try {
    expect((await POST(req('/zh'))).status).toBe(204)
  } finally {
    process.env.APP_SECRET = saved
  }
  expect(await count()).toEqual({ n: 0 })
})

test('database error: still 204, and the log carries no ip or ua', async () => {
  vi.spyOn(record, 'recordVisit').mockRejectedValue(new Error('boom 1.2.3.4'))
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  expect((await POST(req('/zh'))).status).toBe(204)
  expect(log).toHaveBeenCalled()
  expect(JSON.stringify(log.mock.calls)).not.toMatch(/1\.2\.3\.4|Chrome/)
})
