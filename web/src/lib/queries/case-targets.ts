import 'server-only'
import { sql } from '@/db/client'

// Schools a case can be filed under: Taiwan and US institutions only. Taiwan schools
// carry their programs (a case must name one when the school has any); US schools
// never do (the site's US programs are broad fields, not majors).

export type CaseTarget = {
  institutionId: number
  country: 'TW' | 'US'
  nameZh: string | null
  nameEn: string | null
  programs: { id: number; nameZh: string | null; nameEn: string | null }[]
}

const MAX_RESULTS = 10
const MAX_QUERY = 100

const escapeLike = (s: string) => s.replace(/[\\%_]/g, '\\$&')

type Row = { id: number; country_code: 'TW' | 'US'; name_zh: string | null; name_en: string | null }

async function withPrograms(rows: Row[]): Promise<CaseTarget[]> {
  const twIds = rows.filter((r) => r.country_code === 'TW').map((r) => r.id)
  const programs = twIds.length
    ? await sql<{ id: number; institution_id: number; name_zh: string | null; name_en: string | null }[]>`
        select id, institution_id, name_zh, name_en from program
        where institution_id = any(${twIds}::int[])
        order by coalesce(name_zh, name_en), id`
    : []
  return rows.map((r) => ({
    institutionId: r.id,
    country: r.country_code,
    nameZh: r.name_zh,
    nameEn: r.name_en,
    programs:
      r.country_code === 'TW'
        ? programs
            .filter((p) => p.institution_id === r.id)
            .map((p) => ({ id: p.id, nameZh: p.name_zh, nameEn: p.name_en }))
        : [],
  }))
}

/** Case-insensitive substring match on the Chinese or English name; 臺 and 台 match each other. */
export async function searchCaseTargets(raw: string): Promise<CaseTarget[]> {
  const q = [...raw.normalize('NFKC').trim()].slice(0, MAX_QUERY).join('')
  if ([...q].length < 2) return []
  const norm = q.replaceAll('臺', '台')
  const like = `%${escapeLike(norm)}%`
  const prefix = `${escapeLike(norm)}%`
  const rows = await sql<Row[]>`
    select i.id, i.country_code, i.name_zh, i.name_en
    from institution i
    where i.country_code in ('TW', 'US')
      and (translate(i.name_zh, '臺', '台') ilike ${like} escape '\\' or i.name_en ilike ${like} escape '\\')
    order by
      case when translate(i.name_zh, '臺', '台') ilike ${prefix} escape '\\' or i.name_en ilike ${prefix} escape '\\'
        then 0 else 1 end,
      length(coalesce(i.name_zh, i.name_en)), i.id
    limit ${MAX_RESULTS}`
  return withPrograms([...rows])
}

export async function getCaseTarget(id: number): Promise<CaseTarget | null> {
  const rows = await sql<Row[]>`
    select id, country_code, name_zh, name_en from institution
    where id = ${id} and country_code in ('TW', 'US')`
  if (rows.length === 0) return null
  return (await withPrograms([...rows]))[0]
}
