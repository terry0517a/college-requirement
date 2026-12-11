// @vitest-environment node
import { getWriteSql } from '@/db/write-client'
import {
  CASES_PER_PAGE,
  countCasesForPrograms,
  getCase,
  listCaseIdsForSitemap,
  listCases,
  recentCases,
  type CaseFilter,
} from './cases'

const all: CaseFilter = { country: null, institutionId: null, programId: null, year: null, result: null, page: 1 }
const ids = async (f: Partial<CaseFilter>) => (await listCases({ ...all, ...f })).rows.map((c) => c.id)

test('hidden cases never appear', async () => {
  expect(await ids({ institutionId: 1 })).toEqual([9001])
  expect(await getCase(9003)).toBeNull()
  expect(await ids({ programId: 102 })).toEqual([])
  expect(await listCaseIdsForSitemap(10)).toEqual([9002, 9001])
})

test('list is newest first and maps names, scores and dates', async () => {
  const { rows, total } = await listCases(all)
  expect(total).toBe(2)
  expect(rows.map((c) => c.id)).toEqual([9002, 9001])
  expect(rows[1]).toMatchObject({
    id: 9001,
    institution: { id: 1, country: 'TW', nameZh: '國立臺灣大學', nameEn: 'National Taiwan University' },
    program: { id: 101, nameZh: '資訊工程學系', nameEn: null },
    majorText: null,
    applyYear: 115,
    channel: 'tw_apply',
    result: 'admitted',
    scores: { gsat: { 國文: 13, 英文: 14, 數學A: 15 } },
    projectsText: 'Robotics club lead',
    createdAt: '2026-11-01T02:00:00.000Z',
  })
  expect(rows[1].story).toContain('<b>x</b>')
  expect(rows[0].program).toBeNull()
  expect(rows[0].majorText).toBe('Computer Science')
})

test('filters: country, year, result', async () => {
  expect(await ids({ country: 'US' })).toEqual([9002])
  expect(await ids({ country: 'TW' })).toEqual([9001])
  expect(await ids({ result: 'admitted' })).toEqual([9001])
  expect(await ids({ year: 2026 })).toEqual([9002])
  expect(await ids({ year: 115, result: 'rejected' })).toEqual([])
  expect(await ids({ programId: 101 })).toEqual([9001])
})

test('a case whose program was deleted still lists, with program null and majorText kept', async () => {
  const w = getWriteSql()!
  const [c] = await w<{ id: number }[]>`
    insert into case_submission (institution_id, program_id, major_text, apply_year, channel, result,
      manage_token_hash, content_hash)
    values (1, null, '測試科系', 115, 'tw_apply', 'admitted', repeat('d', 64), repeat('e', 64)) returning id`
  try {
    const { rows } = await listCases({ ...all, institutionId: 1 })
    const found = rows.find((r) => r.id === c.id)
    expect(found).toMatchObject({ program: null, majorText: '測試科系', institution: { id: 1 } })
    expect((await getCase(c.id))?.program).toBeNull()
    // (web_writer cannot delete programs, so program_id null is the state on delete set null leaves)
    // school-wide recent list includes it; a program filter does not
    expect((await recentCases(1, null)).map((r) => r.id)).toContain(c.id)
    expect((await recentCases(1, 101)).map((r) => r.id)).toEqual([9001])
  } finally {
    await w`delete from case_submission where id = ${c.id}`
  }
})

test('countCasesForPrograms returns 0 for programs without cases', async () => {
  expect(await countCasesForPrograms([101, 102, 201])).toEqual({ 101: 1, 102: 0, 201: 0 })
  expect(await countCasesForPrograms([])).toEqual({})
})

test('page beyond the end returns no rows but the right total', async () => {
  expect(CASES_PER_PAGE).toBe(20)
  expect(await listCases({ ...all, page: 99 })).toEqual({ rows: [], total: 2 })
})

test('getCase returns a published case, null for unknown ids', async () => {
  expect((await getCase(9002))?.id).toBe(9002)
  expect(await getCase(424242)).toBeNull()
})
