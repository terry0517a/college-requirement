import { getWriteSql } from '@/db/write-client'
import { deleteCaseByToken, findCaseByToken } from './manage'
import { submitCase } from './submit'
import type { CaseInput } from './types'

const sql = getWriteSql()!
const NOW = new Date('2026-12-01T02:00:00Z')
const meta = { ip: '1.2.3.4', ua: 'UA1', now: NOW, secret: process.env.APP_SECRET! }
const good: CaseInput = {
  institutionId: '1',
  programId: '101',
  majorText: '',
  applyYear: '115',
  channel: 'tw_apply',
  result: 'admitted',
  scores: {},
  projectsText: '',
  experiencesText: '',
  story: '管理連結測試內容',
  website: '',
  startedAt: String(NOW.getTime() - 20000),
}

async function clean() {
  await sql`delete from case_submission where id > 9100`
  await sql`delete from rate_limit_event`
  await sql`delete from submission_rejection_daily`
  await sql`update site_counter set value = 3 where key = 'cases_submitted'`
}
beforeEach(clean)
afterAll(async () => {
  await clean()
  await sql.end()
})

test('token finds and deletes exactly its own case, including a hidden one', async () => {
  const a = await submitCase(sql, good, meta)
  const b = await submitCase(sql, { ...good, story: '另一個人的內容' }, meta)
  assert(a.ok === true && b.ok === true)
  await sql`update case_submission set status = 'hidden' where id = ${a.id}`

  const own = await findCaseByToken(sql, a.token)
  expect(own).toEqual({
    id: a.id,
    institutionId: 1,
    institutionNameZh: '國立臺灣大學',
    institutionNameEn: 'National Taiwan University',
    programNameZh: '資訊工程學系',
    programNameEn: null,
    majorText: null,
    applyYear: 115,
    channel: 'tw_apply',
    result: 'admitted',
    status: 'hidden',
    createdAt: NOW.toISOString(),
  })
  expect(await deleteCaseByToken(sql, a.token)).toBe(true)
  expect(await findCaseByToken(sql, a.token)).toBeNull()
  expect(await deleteCaseByToken(sql, a.token)).toBe(false)
  expect((await findCaseByToken(sql, b.token))?.id).toBe(b.id)
  expect(await sql`select id from case_submission where id = ${b.id}`).toHaveLength(1)
})

test('the stored hash is not usable as a token', async () => {
  const a = await submitCase(sql, good, meta)
  assert(a.ok === true)
  const [{ h }] = await sql`select manage_token_hash h from case_submission where id = ${a.id}`
  expect(await findCaseByToken(sql, h)).toBeNull()
  expect(await deleteCaseByToken(sql, h)).toBe(false)
})

test('uppercase form of a valid token is rejected', async () => {
  const a = await submitCase(sql, good, meta)
  assert(a.ok === true)
  expect(await findCaseByToken(sql, a.token.toUpperCase())).toBeNull()
  expect(await deleteCaseByToken(sql, a.token.toUpperCase())).toBe(false)
  expect(await sql`select id from case_submission where id = ${a.id}`).toHaveLength(1)
})

test.each(['', 'abc', 'z'.repeat(64), 'a'.repeat(63), 'A'.repeat(64), 'a'.repeat(64)])(
  'bad or unknown token %s → null / false',
  async (t) => {
    expect(await findCaseByToken(sql, t)).toBeNull()
    expect(await deleteCaseByToken(sql, t)).toBe(false)
  },
)
