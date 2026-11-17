import 'server-only'
import { sql } from '@/db/client'
import type { SieveStep, TwApplyRequirement } from '@/db/types'
import type { FitData, FitInstitution, FitProgram, Prov } from '@/lib/fit/types'
import { toNum } from './program'

const iso = (d: Date | string) => new Date(d).toISOString()

type ProvRow = { source_name: string; source_url: string; fetched_at: Date | string }
const prov = (r: ProvRow): Prov => ({ name: r.source_name, url: r.source_url, fetchedAt: iso(r.fetched_at) })

export async function getFitData(country: 'TW' | 'US'): Promise<FitData> {
  const insts = await sql<{ id: number; name_zh: string | null; name_en: string | null; region: string | null }[]>`
    select i.id, i.name_zh, i.name_en, i.region from institution i
    where i.country_code = ${country} and exists (select 1 from program p where p.institution_id = i.id)
    order by i.id`

  const strengthRows = await sql<{ institution_id: number; field_name: string }[]>`
    select institution_id, field_name from (
      select st.institution_id, st.field_name,
             row_number() over (partition by st.institution_id order by sum(st.works_count) desc, st.field_name) as rn
      from strength st join institution i on i.id = st.institution_id
      where i.country_code = ${country}
      group by st.institution_id, st.field_name) x
    where rn <= 3 order by institution_id, rn`
  const strengths = new Map<number, string[]>()
  for (const r of strengthRows) strengths.set(r.institution_id, [...(strengths.get(r.institution_id) ?? []), r.field_name])

  const progRows = await sql<
    { id: number; institution_id: number; name_zh: string | null; name_en: string | null; field_code: string | null; code: string | null }[]
  >`
    select p.id, p.institution_id, p.name_zh, p.name_en, p.field_code, p.code
    from program p join institution i on i.id = p.institution_id
    where i.country_code = ${country} order by p.id`

  const satMap = new Map<number, FitInstitution['sat']>()
  const tuitionMap = new Map<number, FitInstitution['tuition']>()
  const sieveMap = new Map<number, NonNullable<FitProgram['tw']>['sieve']>()
  const thrMap = new Map<number, NonNullable<FitProgram['tw']>['thresholds']>()

  if (country === 'US') {
    const sat = await sql<(ProvRow & { institution_id: number; year: number; p25: number; p75: number })[]>`
      select * from (
        select x.*, row_number() over (partition by institution_id order by year desc) as rn from (
          select distinct on (p.institution_id, r.year) p.institution_id, r.year,
                 (r.requirement->'sat'->'total'->>'p25')::float8 as p25,
                 (r.requirement->'sat'->'total'->>'p75')::float8 as p75,
                 s.name as source_name, r.source_url, r.fetched_at
          from admission_requirement r
          join program p on p.id = r.program_id and p.code = 'all'
          join institution i on i.id = p.institution_id and i.country_code = 'US'
          join source s on s.id = r.source_id
          where r.pathway = 'us_freshman'
            and r.requirement->'sat'->'total'->>'p25' is not null
            and r.requirement->'sat'->'total'->>'p75' is not null
          order by p.institution_id, r.year, r.fetched_at desc, r.id desc) x) y
      where rn <= 3 order by institution_id, year desc`
    const by = new Map<number, (typeof sat)[number][]>()
    for (const r of sat) by.set(r.institution_id, [...(by.get(r.institution_id) ?? []), r])
    for (const [id, rs] of by) {
      satMap.set(id, {
        p25: rs.reduce((a, r) => a + r.p25, 0) / rs.length,
        p75: rs.reduce((a, r) => a + r.p75, 0) / rs.length,
        years: rs.map((r) => r.year),
        source: prov(rs[0]),
      })
    }
    const costs = await sql<{ institution_id: number; year: number; local: number | null; oos: number | null; currency: string }[]>`
      select distinct on (c.institution_id) c.institution_id, c.year,
        max(c.tuition) filter (where c.residency = 'local')::float8 as local,
        max(c.tuition) filter (where c.residency = 'out_of_state')::float8 as oos,
        max(c.currency) as currency
      from cost c join institution i on i.id = c.institution_id and i.country_code = 'US'
      where c.residency in ('local', 'out_of_state')
      group by c.institution_id, c.year
      order by c.institution_id, c.year desc`
    for (const c of costs) tuitionMap.set(c.institution_id, { year: c.year, local: c.local, outOfState: c.oos, currency: c.currency })
  } else {
    const sieves = await sql<(ProvRow & { program_id: number; year: number; sieve: SieveStep[] })[]>`
      select distinct on (a.program_id) a.program_id, a.year, a.sieve, s.name as source_name, a.source_url, a.fetched_at
      from admission_stat a join source s on s.id = a.source_id
      where a.pathway = 'tw_apply' and a.sieve is not null and jsonb_array_length(a.sieve) > 0
      order by a.program_id, a.year desc, a.fetched_at desc, a.id desc`
    for (const r of sieves) {
      sieveMap.set(r.program_id, {
        year: r.year,
        steps: r.sieve.map((s) => ({ label: s.label, subjects: s.subjects, min: toNum(s.min_score) })),
        source: prov(r),
      })
    }
    const reqs = await sql<(ProvRow & { program_id: number; year: number; requirement: TwApplyRequirement })[]>`
      select distinct on (r.program_id) r.program_id, r.year, r.requirement, s.name as source_name, r.source_url, r.fetched_at
      from admission_requirement r join source s on s.id = r.source_id
      where r.pathway = 'tw_apply'
      order by r.program_id, r.year desc, r.fetched_at desc, r.id desc`
    for (const r of reqs) {
      const values: Record<string, string> = {}
      for (const [k, v] of Object.entries(r.requirement.thresholds ?? {})) if (v !== null && v !== undefined && v !== '') values[k] = v as string
      if (Object.keys(values).length) thrMap.set(r.program_id, { year: r.year, values, source: prov(r) })
    }
  }

  const institutions: FitInstitution[] = insts.map((i) => ({
    id: i.id,
    country,
    nameZh: i.name_zh,
    nameEn: i.name_en,
    region: i.region,
    tuition: tuitionMap.get(i.id) ?? null,
    strengthFields: strengths.get(i.id) ?? [],
    sat: satMap.get(i.id) ?? null,
  }))
  const programs: FitProgram[] = progRows.map((p) => {
    const sieve = sieveMap.get(p.id) ?? null
    const thresholds = thrMap.get(p.id) ?? null
    return {
      id: p.id,
      instId: p.institution_id,
      nameZh: p.name_zh,
      nameEn: p.name_en,
      field: p.field_code,
      code: p.code,
      tw: sieve || thresholds ? { sieve, thresholds } : null,
    }
  })
  return { institutions, programs }
}
