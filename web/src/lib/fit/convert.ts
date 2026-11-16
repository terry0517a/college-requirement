import type { GsatSubject } from '@/lib/profile/schema'
import actSat from './data/act-sat.json'
import gsatPercentiles from './data/gsat-percentiles.json'
import gsatStandards from './data/gsat-standards.json'
import satPercentiles from './data/sat-percentiles.json'

export type StandardLabel = '頂標' | '前標' | '均標' | '後標' | '底標'

type Standards = Record<string, Record<string, Record<string, number>>>
const standardsByYear = gsatStandards.years as Standards
const years = Object.keys(standardsByYear)
  .map(Number)
  .sort((a, b) => a - b)

export const LATEST_STANDARDS_YEAR: number = years[years.length - 1]

export function standardValue(
  subject: GsatSubject,
  label: StandardLabel,
  year: number,
): { value: number; year: number } | null {
  const earlier = years.filter((y) => y <= year)
  const used = earlier.length > 0 ? earlier[earlier.length - 1] : LATEST_STANDARDS_YEAR
  const value = standardsByYear[String(used)]?.[subject]?.[label]
  return typeof value === 'number' ? { value, year: used } : null
}

const cumulative = gsatPercentiles.subjects as Record<GsatSubject, number[]>

/** Percentile (0-100) of a GSAT level: the midpoint of the band the level covers. */
export function gsatSubjectPercentile(subject: GsatSubject, level: number): number {
  const cum = cumulative[subject]
  const at = cum[level]
  const next = level >= 15 ? 0 : cum[level + 1]
  return 100 - at + (at - next) / 2
}

const satTotal = satPercentiles.total as [number, number][]

/** SAT total for a percentile: linear interpolation, rounded to 10, clamped to 400-1600. */
export function satFromPercentile(p: number): number {
  const first = satTotal[0]
  const last = satTotal[satTotal.length - 1]
  let raw: number
  if (p <= first[1]) raw = first[0]
  else if (p >= last[1]) raw = last[0]
  else {
    const j = satTotal.findIndex(([, pc]) => pc >= p)
    if (satTotal[j][1] === p) {
      const same = satTotal.filter(([, pc]) => pc === p).map(([s]) => s)
      raw = (Math.min(...same) + Math.max(...same)) / 2
    } else {
      const [s0, p0] = satTotal[j - 1]
      const [s1, p1] = satTotal[j]
      raw = s0 + ((p - p0) / (p1 - p0)) * (s1 - s0)
    }
  }
  return Math.min(1600, Math.max(400, Math.round(raw / 10) * 10))
}

export function gsatToSat(
  gsat: Partial<Record<GsatSubject, number>>,
): { sat: number; percentile: number; subjects: number } | null {
  const ps: number[] = []
  for (const [subject, level] of Object.entries(gsat)) {
    if (typeof level === 'number' && Number.isInteger(level) && level >= 0 && level <= 15 && subject in cumulative) {
      ps.push(gsatSubjectPercentile(subject as GsatSubject, level))
    }
  }
  if (ps.length < 3) return null
  const percentile = ps.reduce((a, b) => a + b, 0) / ps.length
  return { sat: satFromPercentile(percentile), percentile, subjects: ps.length }
}

export function actToSat(act: number): number | null {
  if (!Number.isInteger(act)) return null
  const v = (actSat.table as Record<string, number>)[String(act)]
  return typeof v === 'number' ? v : null
}

export const CONVERSION_SOURCES: { name: string; url: string; retrievedAt: string }[] = [
  gsatStandards.source,
  gsatPercentiles.source,
  satPercentiles.source,
  actSat.source,
]
