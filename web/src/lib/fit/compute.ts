import { GSAT_SUBJECTS, type GsatSubject, type Profile } from '@/lib/profile/schema'
import { actToSat, gsatToSat, standardValue, type StandardLabel } from './convert'
import { FIELD_TO_OPENALEX } from './fields'
import type { FitInstitution, FitProgram, FitResult, Prov, Reason, Tier } from './types'

export const USD_PER_TWD = 1 / 32
export const TIER_ORDER: Tier[] = ['reach', 'match', 'safety', 'insufficient']

const LABELS: readonly string[] = ['頂標', '前標', '均標', '後標', '底標']
const LISTENING_RANK: Record<string, number> = { A: 3, B: 2, C: 1, F: 0 }
const round10 = (n: number) => Math.round(n / 10) * 10
const isGsat = (s: string): s is GsatSubject => (GSAT_SUBJECTS as readonly string[]).includes(s)

const insufficient = (reason: Reason): FitResult => ({ tier: 'insufficient', score: 0, approximate: false, reasons: [reason] })
const reason = (key: Reason['key'], params: Reason['params'] = {}, source?: Prov): Reason =>
  source ? { key, params, source } : { key, params }

function twFit(profile: Profile, program: FitProgram): FitResult {
  const g = profile.grades
  if (!g || g.system !== 'tw_gsat') return insufficient(reason('needGsat'))
  const tw = program.tw
  const thresholds = tw?.thresholds ?? null
  const sieve = tw?.sieve ?? null

  let usedStandardsYear: number | null = null
  const failures: Reason[] = []
  const blockers: Reason[] = []
  if (thresholds) {
    for (const [subject, label] of Object.entries(thresholds.values)) {
      if (subject === '英聽') {
        if (!(label in LISTENING_RANK)) {
          blockers.push(reason('unknownSubject', { subject, year: thresholds.year }, thresholds.source))
        } else if (g.listening === null) {
          blockers.push(reason('missingSubject', { subject, year: thresholds.year }, thresholds.source))
        } else if (LISTENING_RANK[g.listening] < LISTENING_RANK[label]) {
          failures.push(reason('belowListening', { subject, label, score: g.listening, year: thresholds.year }, thresholds.source))
        }
        continue
      }
      if (!isGsat(subject) || !LABELS.includes(label)) {
        blockers.push(reason('unknownSubject', { subject, year: thresholds.year }, thresholds.source))
        continue
      }
      const std = standardValue(subject, label as StandardLabel, thresholds.year)
      if (!std) {
        blockers.push(reason('unknownSubject', { subject, year: thresholds.year }, thresholds.source))
        continue
      }
      usedStandardsYear = std.year
      const level = g.gsat[subject]
      if (level === undefined) blockers.push(reason('missingSubject', { subject, year: thresholds.year }, thresholds.source))
      else if (level < std.value) failures.push(reason('belowThreshold', { subject, label, value: std.value, score: level, year: thresholds.year }, thresholds.source))
    }
  }
  const info: Reason[] = []
  if (thresholds && usedStandardsYear !== null && usedStandardsYear !== thresholds.year) {
    info.push(reason('standardsYear', { year: usedStandardsYear }, thresholds.source))
  }

  if (failures.length > 0) return { tier: 'reach', score: -1, approximate: false, reasons: [...failures, ...info] }
  if (blockers.length > 0) return insufficient(blockers[0])

  const steps = sieve ? sieve.steps.filter((s) => s.min !== null) : []
  if (!sieve || steps.length === 0) return insufficient(reason('noSieve', thresholds ? { year: thresholds.year } : {}, thresholds?.source))

  // A step whose subjects could not be identified (empty list) cannot be scored: not enough data.
  for (const step of steps) {
    if (step.subjects.length === 0) return insufficient(reason('unknownSubject', { subject: step.label || '—', year: sieve.year }, sieve.source))
  }

  let worst: { margin: number; subjects: string; score: number; min: number } | null = null
  for (const step of steps) {
    let total = 0
    for (const subject of step.subjects) {
      if (!isGsat(subject)) return insufficient(reason('unknownSubject', { subject }, sieve.source))
      const level = g.gsat[subject]
      if (level === undefined) return insufficient(reason('missingSubject', { subject }, sieve.source))
      total += level
    }
    const min = step.min as number
    const margin = total - min
    if (worst === null || margin < worst.margin) worst = { margin, subjects: step.subjects.join('+'), score: total, min }
  }
  const w = worst as NonNullable<typeof worst>
  const tier: Tier = w.margin < 0 ? 'reach' : w.margin <= 2 ? 'match' : 'safety'
  return {
    tier,
    score: w.margin / 3,
    approximate: false,
    reasons: [
      reason('sieveMargin', { margin: w.margin, year: sieve.year, subjects: w.subjects, score: w.score, min: w.min }, sieve.source),
      ...info,
    ],
  }
}

function usFit(profile: Profile, inst: FitInstitution): FitResult {
  const g = profile.grades
  if (!g) return insufficient(reason('noGrades'))
  let sat: number | null = null
  let approximate = false
  const info: Reason[] = []
  if (g.system === 'tw_gsat') {
    const conv = gsatToSat(g.gsat)
    if (!conv) return insufficient(reason('tooFewSubjects'))
    sat = conv.sat
    approximate = true
    const raw = Object.entries(g.gsat).map(([s, v]) => `${s} ${v}`).join(', ')
    info.push(reason('convertedFromGsat', { sat, percentile: Math.round(conv.percentile * 10) / 10, subjects: conv.subjects, gsat: raw }))
  } else if (g.sat) {
    sat = g.sat.rw + g.sat.math
  } else if (g.act !== null) {
    const conv = actToSat(g.act)
    if (conv === null) return insufficient(reason('needTest'))
    sat = conv
    approximate = true
    info.push(reason('convertedFromAct', { act: g.act, sat }))
  } else {
    return insufficient(reason('needTest'))
  }
  if (!inst.sat) return insufficient(reason('noSatRange'))
  const { p25, p75, years, source } = inst.sat
  const tier: Tier = sat < p25 ? 'reach' : sat <= p75 ? 'match' : 'safety'
  const mid = (p25 + p75) / 2
  const score = (sat - mid) / Math.max(p75 - p25, 10)
  return {
    tier,
    score,
    approximate,
    reasons: [reason('satVsRange', { sat, p25: round10(p25), p75: round10(p75), years: years.join(',') }, source), ...info],
  }
}

export function modifiers(profile: Profile, inst: FitInstitution): { delta: number; reasons: Reason[] } {
  let delta = 0
  const reasons: Reason[] = []
  const wanted = new Set(profile.fields.flatMap((f) => FIELD_TO_OPENALEX[f] ?? []))
  const matched = inst.strengthFields.filter((f) => wanted.has(f))
  if (matched.length > 0) {
    delta += 0.5
    reasons.push(reason('strengthMatch', { fields: matched.join(', ') }))
  }
  if (profile.budget && inst.tuition) {
    const t = inst.tuition
    const inState = profile.residence.country === 'US' && profile.residence.usState !== null && profile.residence.usState === inst.region
    const basis = inState && t.local !== null ? 'local' : 'out_of_state'
    const tuition = basis === 'local' ? t.local : t.outOfState
    if (tuition !== null && t.currency === 'USD') {
      const fixed = profile.budget.currency === 'TWD'
      const budgetUsd = fixed ? profile.budget.amount * USD_PER_TWD : profile.budget.amount
      const within = tuition <= budgetUsd
      delta += within ? 0.5 : -0.5
      reasons.push(reason(within ? 'withinBudget' : 'overBudget', { tuition, budget: Math.round(budgetUsd), year: t.year, basis }))
      if (fixed) reasons.push(reason('fixedRate', { rate: 32 }))
    }
  }
  return { delta, reasons }
}

export function computeFit(profile: Profile, program: FitProgram, inst: FitInstitution): FitResult {
  if (!profile.grades) return insufficient(reason('noGrades'))
  const base = inst.country === 'TW' ? twFit(profile, program) : usFit(profile, inst)
  if (base.tier === 'insufficient') return base
  const m = modifiers(profile, inst)
  return { ...base, score: base.score + m.delta, reasons: [...base.reasons, ...m.reasons] }
}

export function summarize(results: FitResult[]): Record<Tier, number> {
  const out: Record<Tier, number> = { reach: 0, match: 0, safety: 0, insufficient: 0 }
  for (const r of results) out[r.tier]++
  return out
}
