import 'server-only'
import { sql } from '@/db/client'
import type { Channel, CaseResult, Scores } from '@/lib/cases/types'

// Public read side of case submissions. Only the case_public view is read
// (plus institution/program for names); never the underlying table.

export type PublicCase = {
  id: number
  institution: { id: number; country: 'TW' | 'US'; nameZh: string | null; nameEn: string | null }
  program: { id: number; nameZh: string | null; nameEn: string | null } | null
  majorText: string | null
  applyYear: number
  channel: Channel
  result: CaseResult
  scores: Scores
  projectsText: string | null
  experiencesText: string | null
  story: string | null
  createdAt: string
}

export type CaseFilter = {
  country: 'TW' | 'US' | null
  institutionId: number | null
  programId: number | null
  year: number | null
  result: CaseResult | null
  page: number
}

export const CASES_PER_PAGE = 20

type Row = {
  id: number
  inst_id: number
  country: 'TW' | 'US'
  inst_zh: string | null
  inst_en: string | null
  prog_id: number | null
  prog_zh: string | null
  prog_en: string | null
  major_text: string | null
  apply_year: number
  channel: Channel
  result: CaseResult
  scores: Scores | null
  projects_text: string | null
  experiences_text: string | null
  story: string | null
  created_at: Date | string
}

// program is left-joined: a case whose program was deleted keeps program_id null.
const select = sql`
  select c.id, i.id as inst_id, i.country_code as country, i.name_zh as inst_zh, i.name_en as inst_en,
    p.id as prog_id, p.name_zh as prog_zh, p.name_en as prog_en,
    c.major_text, c.apply_year, c.channel, c.result, c.scores,
    c.projects_text, c.experiences_text, c.story, c.created_at
  from case_public c
  join institution i on i.id = c.institution_id
  left join program p on p.id = c.program_id`

function toCase(r: Row): PublicCase {
  return {
    id: r.id,
    institution: { id: r.inst_id, country: r.country, nameZh: r.inst_zh, nameEn: r.inst_en },
    program: r.prog_id === null ? null : { id: r.prog_id, nameZh: r.prog_zh, nameEn: r.prog_en },
    majorText: r.major_text,
    applyYear: r.apply_year,
    channel: r.channel,
    result: r.result,
    scores: r.scores ?? {},
    projectsText: r.projects_text,
    experiencesText: r.experiences_text,
    story: r.story,
    createdAt: new Date(r.created_at).toISOString(),
  }
}

/** Newest first. */
export async function listCases(f: CaseFilter): Promise<{ rows: PublicCase[]; total: number }> {
  const where = sql`
    where (${f.country}::text is null or i.country_code = ${f.country})
      and (${f.institutionId}::int is null or c.institution_id = ${f.institutionId})
      and (${f.programId}::int is null or c.program_id = ${f.programId})
      and (${f.year}::int is null or c.apply_year = ${f.year})
      and (${f.result}::text is null or c.result = ${f.result})`
  const page = Math.max(1, Math.floor(f.page) || 1)
  const [{ n }] = await sql<{ n: number }[]>`
    select count(*)::int as n
    from case_public c join institution i on i.id = c.institution_id ${where}`
  const rows = await sql<Row[]>`
    ${select} ${where}
    order by c.created_at desc, c.id desc
    limit ${CASES_PER_PAGE} offset ${(page - 1) * CASES_PER_PAGE}`
  return { rows: rows.map(toCase), total: n }
}

export async function getCase(id: number): Promise<PublicCase | null> {
  const [r] = await sql<Row[]>`${select} where c.id = ${id}`
  return r ? toCase(r) : null
}

/** Every requested id gets an entry (0 when it has no public case). */
export async function countCasesForPrograms(programIds: number[]): Promise<Record<number, number>> {
  const out: Record<number, number> = Object.fromEntries(programIds.map((id) => [id, 0]))
  if (!programIds.length) return out
  const rows = await sql<{ program_id: number; n: number }[]>`
    select program_id, count(*)::int as n from case_public
    where program_id in ${sql(programIds)} group by program_id`
  for (const r of rows) out[r.program_id] = r.n
  return out
}

/** All public cases of one school (used for US school-level programs). */
export async function countCasesForInstitution(institutionId: number): Promise<number> {
  const [{ n }] = await sql<{ n: number }[]>`
    select count(*)::int as n from case_public where institution_id = ${institutionId}`
  return n
}

/** Latest 5; programId null means the whole school, including cases without a program. */
export async function recentCases(institutionId: number, programId: number | null): Promise<PublicCase[]> {
  const rows = await sql<Row[]>`
    ${select}
    where c.institution_id = ${institutionId}
      and (${programId}::int is null or c.program_id = ${programId})
    order by c.created_at desc, c.id desc limit 5`
  return rows.map(toCase)
}

export async function listCaseIdsForSitemap(limit: number): Promise<number[]> {
  const rows = await sql<{ id: number }[]>`
    select id from case_public order by created_at desc, id desc limit ${limit}`
  return rows.map((r) => r.id)
}
