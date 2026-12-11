import { createHash } from 'node:crypto'
import { GSAT_SUBJECTS } from '@/lib/profile/schema'
import { taipeiDay } from '@/lib/server/taipei-time'
import { findContacts, hasAdKeyword, normalizeForScan } from './patterns'
import {
  AST_SUBJECTS,
  CASE_LIMITS,
  TW_CHANNELS,
  US_CHANNELS,
  type CaseInput,
  type CaseResult,
  type Channel,
  type CleanCase,
  type FieldError,
  type Scores,
} from './types'

export type Target = { institutionId: number; country: 'TW' | 'US'; programIds: number[] }

export type ModerateResult =
  | { ok: true; value: CleanCase }
  | { ok: false; errors: FieldError[] }
  | { ok: 'dropped' }

const MIN_FILL_MS = 5000
const RESULTS: readonly CaseResult[] = ['admitted', 'waitlisted', 'rejected']

const fmtErr = (field: string, code: string): FieldError => ({ field, reason: 'format', code })

function intOf(raw: string | undefined): number | null {
  const s = (raw ?? '').normalize('NFKC').trim()
  return /^\d+$/.test(s) ? Number(s) : null
}

function parseScore(key: string, raw: string): number | null {
  const s = raw.normalize('NFKC').trim()
  if (key === 'gpa') {
    if (!/^\d(\.\d{1,2})?$/.test(s)) return null
    const n = Number(s)
    return n <= 5 ? n : null
  }
  const n = intOf(s)
  if (n === null) return null
  if (key.startsWith('gsat.')) return n <= 15 ? n : null
  if (key.startsWith('ast.')) return n <= 60 ? n : null
  if (key === 'schoolRankPct') return n >= 1 && n <= 100 ? n : null
  if (key === 'sat') return n >= 400 && n <= 1600 && n % 10 === 0 ? n : null
  if (key === 'act') return n >= 1 && n <= 36 ? n : null
  return null
}

function cleanText(s: string): string | null {
  const t = (s ?? '').trim()
  return t === '' ? null : t
}

export function moderate(input: CaseInput, target: Target | null, now: Date): ModerateResult {
  if (cleanText(input.website) !== null) return { ok: 'dropped' }

  const started = cleanText(input.startedAt) === null ? NaN : Number(input.startedAt)
  if (!Number.isFinite(started) || now.getTime() - started < MIN_FILL_MS) {
    return { ok: false, errors: [{ field: 'form', reason: 'too_fast', code: 'tooFast' }] }
  }

  const errors: FieldError[] = []

  let programId: number | null = null
  if (!target) {
    errors.push(fmtErr('institutionId', 'schoolRequired'))
  } else if (target.country === 'TW' && target.programIds.length > 0) {
    const p = intOf(input.programId)
    if (p === null && cleanText(input.programId) === null) errors.push(fmtErr('programId', 'programRequired'))
    else if (p === null || !target.programIds.includes(p)) errors.push(fmtErr('programId', 'programInvalid'))
    else programId = p
  }

  const channels: readonly string[] | null = target ? (target.country === 'TW' ? TW_CHANNELS : US_CHANNELS) : null
  const channelOk = channels !== null && channels.includes(input.channel)
  if (channels !== null && !channelOk) errors.push(fmtErr('channel', 'channelInvalid'))

  const resultOk = (RESULTS as readonly string[]).includes(input.result)
  if (!resultOk) errors.push(fmtErr('result', 'resultInvalid'))

  const year = intOf(input.applyYear)
  if (target) {
    const west = Number(taipeiDay(now).slice(0, 4))
    const [lo, hi] = target.country === 'TW' ? [west - 1911 - 10, west - 1911 + 1] : [west - 10, west + 1]
    if (year === null || year < lo || year > hi) errors.push(fmtErr('applyYear', 'yearInvalid'))
  } else if (year === null) {
    errors.push(fmtErr('applyYear', 'yearInvalid'))
  }

  // Scores: fields that do not apply to this country/channel are dropped silently.
  const scores: Scores = {}
  let scoresFilled = 0
  if (target) {
    const tw = target.country === 'TW'
    const applicable: string[] = []
    if (tw) {
      for (const s of GSAT_SUBJECTS) applicable.push(`gsat.${s}`)
      if (input.channel === 'tw_star') applicable.push('schoolRankPct')
      if (input.channel === 'tw_exam') for (const s of AST_SUBJECTS) applicable.push(`ast.${s}`)
    } else {
      applicable.push('sat', 'act', 'gpa')
    }
    for (const key of applicable) {
      const raw = cleanText(input.scores?.[key] ?? '')
      if (raw === null) continue
      scoresFilled++
      const v = parseScore(key, raw)
      if (v === null) {
        errors.push(fmtErr(key, 'scoreInvalid'))
        continue
      }
      if (key.startsWith('gsat.')) (scores.gsat ??= {})[key.slice(5) as (typeof GSAT_SUBJECTS)[number]] = v
      else if (key.startsWith('ast.')) (scores.ast ??= {})[key.slice(4) as (typeof AST_SUBJECTS)[number]] = v
      else (scores as Record<string, number>)[key] = v
    }
  }

  const texts = {
    majorText: cleanText(input.majorText),
    projectsText: cleanText(input.projectsText),
    experiencesText: cleanText(input.experiencesText),
    story: cleanText(input.story),
  }
  const limits: Record<keyof typeof texts, number> = {
    majorText: CASE_LIMITS.major,
    projectsText: CASE_LIMITS.projects,
    experiencesText: CASE_LIMITS.experiences,
    story: CASE_LIMITS.story,
  }
  for (const k of Object.keys(texts) as (keyof typeof texts)[]) {
    const t = texts[k]
    if (t !== null && [...t].length > limits[k]) errors.push(fmtErr(k, 'tooLong'))
  }

  if (
    scoresFilled === 0 &&
    texts.projectsText === null &&
    texts.experiencesText === null &&
    texts.story === null
  ) {
    errors.push(fmtErr('story', 'needContent'))
  }

  if (errors.length > 0) return { ok: false, errors }

  for (const k of Object.keys(texts) as (keyof typeof texts)[]) {
    const t = texts[k]
    if (t === null) continue
    for (const kind of findContacts(t)) errors.push({ field: k, reason: 'contact', code: `contact_${kind}` })
    if (hasAdKeyword(t)) errors.push({ field: k, reason: 'ad', code: 'ad' })
  }
  if (errors.length > 0) return { ok: false, errors }
  if (!target || year === null) return { ok: false, errors: [fmtErr('institutionId', 'schoolRequired')] }

  return {
    ok: true,
    value: {
      institutionId: target.institutionId,
      programId,
      majorText: texts.majorText,
      applyYear: year,
      channel: input.channel as Channel,
      result: input.result as CaseResult,
      scores,
      projectsText: texts.projectsText,
      experiencesText: texts.experiencesText,
      story: texts.story,
    },
  }
}

function stable(v: unknown): string {
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>
    return `{${Object.keys(o)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stable(o[k])}`)
      .join(',')}}`
  }
  return JSON.stringify(v)
}

export function contentHash(c: CleanCase): string {
  const flat = (s: string | null) => normalizeForScan(s ?? '').replace(/\s+/g, '')
  const body = [
    c.institutionId,
    c.programId,
    c.applyYear,
    c.channel,
    c.result,
    flat(c.projectsText),
    flat(c.experiencesText),
    flat(c.story),
    flat(c.majorText),
    stable(c.scores),
  ].join('|')
  return createHash('sha256').update(body).digest('hex')
}
