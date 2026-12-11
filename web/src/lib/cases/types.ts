import type { GsatSubject } from '@/lib/profile/schema'

export const TW_CHANNELS = ['tw_apply', 'tw_star', 'tw_exam', 'tw_other'] as const
export const US_CHANNELS = ['us_ed', 'us_ea', 'us_rd', 'us_rolling', 'us_transfer', 'us_other'] as const
export type Channel = (typeof TW_CHANNELS)[number] | (typeof US_CHANNELS)[number]
export type CaseResult = 'admitted' | 'waitlisted' | 'rejected'
export const AST_SUBJECTS = ['數甲', '物理', '化學', '生物', '歷史', '地理', '公民'] as const

export type Scores = {
  gsat?: Partial<Record<GsatSubject, number>> // 0-15 integer
  schoolRankPct?: number // 1-100 integer, tw_star only
  ast?: Partial<Record<(typeof AST_SUBJECTS)[number], number>> // 0-60 integer, tw_exam only
  sat?: number // 400-1600, multiple of 10
  act?: number // 1-36 integer
  gpa?: number // 0-5.0, at most two decimals
}

export const CASE_LIMITS = { projects: 300, experiences: 300, story: 2000, major: 100 }

// Raw form values, all strings.
export type CaseInput = {
  institutionId: string
  programId: string
  majorText: string
  applyYear: string
  channel: string
  result: string
  scores: Record<string, string> // keys: 'gsat.國文', 'ast.物理', 'schoolRankPct', 'sat', 'act', 'gpa'
  projectsText: string
  experiencesText: string
  story: string
  website: string // honeypot
  startedAt: string // form load time, ms
}

export type CleanCase = {
  institutionId: number
  programId: number | null
  majorText: string | null
  applyYear: number
  channel: Channel
  result: CaseResult
  scores: Scores
  projectsText: string | null
  experiencesText: string | null
  story: string | null
}

export type RejectReason = 'format' | 'contact' | 'ad' | 'duplicate' | 'too_fast' | 'rate_limit' | 'honeypot'
// code maps to dictionary key caseForm.errors.<code>
export type FieldError = { field: string; reason: RejectReason; code: string }
