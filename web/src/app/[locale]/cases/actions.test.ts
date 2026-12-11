// @vitest-environment node
import { createHash } from 'node:crypto'
import { getWriteSql } from '@/db/write-client'

const updateTag = vi.fn()
vi.mock('next/cache', () => ({ updateTag: (t: string) => updateTag(t) }))
vi.mock('next/headers', () => ({
  headers: async () => new Headers({ 'x-forwarded-for': '203.0.113.7', 'user-agent': 'actions-test' }),
}))
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT:${to}`)
  },
  notFound: () => {
    throw new Error('NOT_FOUND')
  },
}))

const submitFail = { on: false }
vi.mock('@/lib/cases/submit', async (orig) => {
  const real = await orig<typeof import('@/lib/cases/submit')>()
  return {
    ...real,
    submitCase: (...a: Parameters<typeof real.submitCase>) => {
      if (submitFail.on) {
        const e = new Error('duplicate key value violates … 0912345678')
        e.name = 'PostgresError'
        return Promise.reject(e)
      }
      return real.submitCase(...a)
    },
  }
})

import { deleteOwnCaseAction, submitCaseAction } from './actions'

const sql = getWriteSql()!
const idle = { status: 'idle' } as const

function form(over: Record<string, string> = {}): FormData {
  const f = new FormData()
  const base: Record<string, string> = {
    institutionId: '1',
    programId: '101',
    applyYear: '115',
    channel: 'tw_apply',
    result: 'admitted',
    story: `actions test ${Date.now()} ${Math.random()}`,
    website: '',
    startedAt: String(Date.now() - 60_000),
  }
  for (const [k, v] of Object.entries({ ...base, ...over })) f.set(k, v)
  return f
}

async function clean() {
  await sql`delete from case_submission where id > 9100`
  await sql`delete from rate_limit_event`
  await sql`delete from submission_rejection_daily`
  await sql`update site_counter set value = 3 where key = 'cases_submitted'`
}

const env = { ...process.env }
beforeEach(async () => {
  updateTag.mockClear()
  await clean()
})
afterEach(() => {
  process.env.DATABASE_WRITE_URL = env.DATABASE_WRITE_URL
  process.env.APP_SECRET = env.APP_SECRET
})
afterAll(async () => {
  await clean()
  await sql.end()
})

test('without a write connection or app secret the form reports unavailable', async () => {
  delete process.env.APP_SECRET
  expect(await submitCaseAction(idle, form())).toEqual({ status: 'unavailable' })
  process.env.APP_SECRET = env.APP_SECRET
  delete process.env.DATABASE_WRITE_URL
  expect(await submitCaseAction(idle, form())).toEqual({ status: 'unavailable' })
  expect(updateTag).not.toHaveBeenCalled()
})

test('a good case returns its id and a token whose hash is stored, and refreshes the cases tag', async () => {
  const r = await submitCaseAction(idle, form())
  if (r.status !== 'done' || r.id === null || r.token === null) throw new Error(`unexpected ${JSON.stringify(r)}`)
  expect(r.token).toMatch(/^[0-9a-f]{64}$/)
  const [row] = await sql`select manage_token_hash, status from case_submission where id = ${r.id}`
  expect(row).toEqual({ manage_token_hash: createHash('sha256').update(r.token).digest('hex'), status: 'published' })
  expect(updateTag).toHaveBeenCalledWith('cases')
})

test('the honeypot drops the case silently: done, without id or token, nothing stored', async () => {
  expect(await submitCaseAction(idle, form({ website: 'http://spam' }))).toEqual({ status: 'done', id: null, token: null })
  expect(await sql`select 1 from case_submission where id > 9100`).toHaveLength(0)
  expect(updateTag).not.toHaveBeenCalled()
})

test('moderation errors come back as field errors; nothing is stored', async () => {
  const r = await submitCaseAction(idle, form({ story: '請打 0912345678' }))
  expect(r).toEqual({ status: 'error', errors: [{ field: 'story', reason: 'contact', code: 'contact_phone' }] })
  expect(await sql`select 1 from case_submission where id > 9100`).toHaveLength(0)
})

test('a huge value is refused before moderation and before any database work', async () => {
  const r = await submitCaseAction(idle, form({ story: 'x'.repeat(10_001) }))
  expect(r).toEqual({ status: 'error', errors: [{ field: 'story', reason: 'format', code: 'tooLong' }] })
  expect(await sql`select 1 from rate_limit_event`).toHaveLength(0)
})

test('deleteOwnCaseAction deletes with the token and redirects to the list; a wrong token is not found', async () => {
  const r = await submitCaseAction(idle, form())
  if (r.status !== 'done' || r.token === null) throw new Error('no token')
  updateTag.mockClear()
  await expect(deleteOwnCaseAction('en', 'b'.repeat(64))).rejects.toThrow('NOT_FOUND')
  expect(updateTag).not.toHaveBeenCalled()
  await expect(deleteOwnCaseAction('en', r.token)).rejects.toThrow('REDIRECT:/en/cases?deleted=1')
  expect(updateTag).toHaveBeenCalledWith('cases')
  expect(await sql`select 1 from case_submission where id = ${r.id!}`).toHaveLength(0)
  await expect(deleteOwnCaseAction('en', r.token)).rejects.toThrow('NOT_FOUND')
})

test('a forged locale falls back to zh in the redirect', async () => {
  const r = await submitCaseAction(idle, form())
  if (r.status !== 'done' || r.token === null) throw new Error('no token')
  await expect(deleteOwnCaseAction('//evil.example' as never, r.token)).rejects.toThrow('REDIRECT:/zh/cases?deleted=1')
})

test('a database failure reports unavailable and logs only the error name', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  submitFail.on = true
  try {
    expect(await submitCaseAction(idle, form({ story: 'secret 0912345678' }))).toEqual({ status: 'unavailable' })
    expect(log).toHaveBeenCalledTimes(1)
    expect(log.mock.calls[0]).toEqual(['cases: submit failed', 'PostgresError'])
  } finally {
    submitFail.on = false
    log.mockRestore()
  }
})
