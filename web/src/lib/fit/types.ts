// Shared data shapes for fit computation. Browser-safe: no server imports.

export type Prov = { name: string; url: string; fetchedAt: string }
export type FitInstitution = {
  id: number
  country: 'TW' | 'US'
  nameZh: string | null
  nameEn: string | null
  region: string | null
  tuition: { year: number; local: number | null; outOfState: number | null; currency: string } | null
  strengthFields: string[]
  sat: { p25: number; p75: number; years: number[]; source: Prov } | null
}
export type FitProgram = {
  id: number
  instId: number
  nameZh: string | null
  nameEn: string | null
  field: string | null
  code: string | null
  tw: {
    sieve: { year: number; steps: { label: string; subjects: string[]; min: number | null }[]; source: Prov } | null
    thresholds: { year: number; values: Record<string, string>; source: Prov } | null
  } | null
}
export type FitData = { institutions: FitInstitution[]; programs: FitProgram[] }
export type Tier = 'reach' | 'match' | 'safety' | 'insufficient'
export type ReasonKey =
  | 'noGrades'
  | 'needGsat'
  | 'missingSubject'
  | 'unknownSubject'
  | 'belowThreshold'
  | 'belowListening'
  | 'noSieve'
  | 'sieveMargin'
  | 'standardsYear'
  | 'noSatRange'
  | 'needTest'
  | 'tooFewSubjects'
  | 'satVsRange'
  | 'convertedFromGsat'
  | 'convertedFromAct'
  | 'strengthMatch'
  | 'withinBudget'
  | 'overBudget'
  | 'fixedRate'
export type Reason = { key: ReasonKey; params: Record<string, string | number>; source?: Prov }
export type FitResult = { tier: Tier; score: number; approximate: boolean; reasons: Reason[] }
