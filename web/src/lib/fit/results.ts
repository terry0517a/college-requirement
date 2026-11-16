import type { Profile } from '@/lib/profile/schema'
import { displayName } from '@/lib/names'
import { computeFit } from './compute'
import type { FitData, FitInstitution, FitProgram, FitResult, Tier } from './types'

export type ResultRow = { program: FitProgram; inst: FitInstitution; fit: FitResult }

/**
 * Programs in scope grouped by tier. With interest fields: only programs of those fields;
 * without: all Taiwan programs and only whole-school (code 'all') US rows.
 * Each group is sorted by score descending, then school name, then program id.
 */
export function buildResults(profile: Profile, data: FitData[]): Record<Tier, ResultRow[]> {
  const out: Record<Tier, ResultRow[]> = { reach: [], match: [], safety: [], insufficient: [] }
  const wanted = new Set(profile.fields)
  for (const d of data) {
    const insts = new Map(d.institutions.map((i) => [i.id, i]))
    for (const program of d.programs) {
      const inst = insts.get(program.instId)
      if (!inst) continue
      const inScope =
        wanted.size > 0
          ? program.field !== null && wanted.has(program.field)
          : inst.country === 'TW' || program.code === 'all'
      if (!inScope) continue
      const fit = computeFit(profile, program, inst)
      out[fit.tier].push({ program, inst, fit })
    }
  }
  const school = (r: ResultRow) => displayName('zh', r.inst.nameZh, r.inst.nameEn)
  for (const rows of Object.values(out)) {
    rows.sort(
      (a, b) =>
        b.fit.score - a.fit.score || school(a).localeCompare(school(b)) || a.program.id - b.program.id,
    )
  }
  return out
}
