import { GSAT_SUBJECTS } from '@/lib/profile/schema'
import { AST_SUBJECTS, type CaseInput, type FieldError } from './types'

// Anything longer is not a real form value: refuse it before moderation does any work.
export const MAX_FORM_VALUE = 10_000

const TEXT_FIELDS = [
  'institutionId',
  'programId',
  'majorText',
  'applyYear',
  'channel',
  'result',
  'projectsText',
  'experiencesText',
  'story',
  'website',
  'startedAt',
] as const

// Score inputs are named `scores.<key>`; moderation reports errors under `<key>`.
export const SCORE_KEYS = [
  ...GSAT_SUBJECTS.map((s) => `gsat.${s}`),
  ...AST_SUBJECTS.map((s) => `ast.${s}`),
  'schoolRankPct',
  'sat',
  'act',
  'gpa',
]

/** Builds CaseInput from untrusted form data: known names only, strings only, bounded length. */
export function readCaseInput(formData: FormData): { input: CaseInput } | { errors: FieldError[] } {
  const errors: FieldError[] = []
  const str = (name: string, field: string): string => {
    const v = formData.get(name)
    if (typeof v !== 'string') return ''
    if (v.length > MAX_FORM_VALUE) {
      errors.push({ field, reason: 'format', code: 'tooLong' })
      return ''
    }
    return v
  }
  const fields = Object.fromEntries(TEXT_FIELDS.map((f) => [f, str(f, f)])) as Record<
    (typeof TEXT_FIELDS)[number],
    string
  >
  const scores: Record<string, string> = {}
  for (const k of SCORE_KEYS) {
    const v = str(`scores.${k}`, k)
    if (v !== '') scores[k] = v
  }
  if (errors.length > 0) return { errors }
  return { input: { ...fields, scores } }
}
