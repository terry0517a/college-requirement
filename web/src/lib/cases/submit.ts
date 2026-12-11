import 'server-only'
import { createHash, randomBytes } from 'node:crypto'
import type { ISql, Sql } from 'postgres'
import { getWriteSql } from '@/db/write-client'
import { getAppSecret, hmacHex } from '@/lib/server/secret'
import { rateLimitCount, rateLimitHit } from '@/lib/server/rate-limit'
import { taipeiDay } from '@/lib/server/taipei-time'
import { contentHash, moderate, type Target } from './moderate'
import type { CaseInput, FieldError, RejectReason } from './types'

export type SubmitResult =
  | { ok: true; id: number; token: string }
  | { ok: false; errors: FieldError[] }
  | { ok: 'dropped' }

const MAX_ATTEMPTS_PER_HOUR = 30
const MAX_SUCCESS_PER_DAY = 5
const HOUR_MS = 60 * 60 * 1000

// True when both the write connection and the app secret are configured, i.e. a
// submission can actually be stored. Read per request (env can differ from build time).
export const submissionsAvailable = (): boolean => getWriteSql() !== null && getAppSecret() !== null

export const sha256Hex = (s: string) => createHash('sha256').update(s).digest('hex')

async function countRejection(q: ISql, now: Date, reason: RejectReason): Promise<void> {
  const day = taipeiDay(now)
  await q`
    insert into submission_rejection_daily (day, reason, count) values (${day}, ${reason}, 1)
    on conflict (day, reason) do update set count = submission_rejection_daily.count + 1`
}

async function loadTarget(q: ISql, raw: string): Promise<Target | null> {
  const s = (raw ?? '').normalize('NFKC').trim()
  if (!/^\d{1,9}$/.test(s)) return null
  const id = Number(s)
  const [inst] = await q<{ country_code: string }[]>`select country_code from institution where id = ${id}`
  if (!inst) return null
  const country = inst.country_code === 'TW' ? 'TW' : inst.country_code === 'US' ? 'US' : null
  if (!country) return null
  const programIds =
    country === 'TW'
      ? (await q<{ id: number }[]>`select id from program where institution_id = ${id}`).map((r) => r.id)
      : []
  return { institutionId: id, country, programIds }
}

export async function submitCase(
  sql: Sql,
  input: CaseInput,
  meta: { ip: string | null; ua: string; now: Date; secret: string },
): Promise<SubmitResult> {
  const { now } = meta
  const day = taipeiDay(now)
  const key = hmacHex(meta.secret, ['submit', day, meta.ip ?? 'unknown', meta.ua])
  const dayStart = new Date(`${day}T00:00:00+08:00`)
  const token = randomBytes(32).toString('hex')

  // One source at a time, so concurrent requests cannot slip past the limits.
  return (await sql.begin(async (tx): Promise<SubmitResult> => {
    await tx`select pg_advisory_xact_lock(hashtext(${key}))`

    if ((await rateLimitCount(tx, 'submit_attempt', key, new Date(now.getTime() - HOUR_MS))) >= MAX_ATTEMPTS_PER_HOUR) {
      await countRejection(tx, now, 'rate_limit')
      return { ok: false, errors: [{ field: 'form', reason: 'rate_limit', code: 'rateLimit' }] }
    }
    await rateLimitHit(tx, 'submit_attempt', key, now)

    const target = await loadTarget(tx, input.institutionId)
    const m = moderate(input, target, now)
    if (m.ok === 'dropped') {
      await countRejection(tx, now, 'honeypot')
      return { ok: 'dropped' }
    }
    if (m.ok === false) {
      for (const reason of new Set(m.errors.map((e) => e.reason))) await countRejection(tx, now, reason)
      return { ok: false, errors: m.errors }
    }

    if ((await rateLimitCount(tx, 'submit', key, dayStart)) >= MAX_SUCCESS_PER_DAY) {
      await countRejection(tx, now, 'rate_limit')
      return { ok: false, errors: [{ field: 'form', reason: 'rate_limit', code: 'dailyLimit' }] }
    }

    const c = m.value
    const inserted = await tx<{ id: number }[]>`
      insert into case_submission (institution_id, program_id, major_text, apply_year, channel, result, scores,
        projects_text, experiences_text, story, manage_token_hash, content_hash, created_at)
      values (${c.institutionId}, ${c.programId}, ${c.majorText}, ${c.applyYear}, ${c.channel}, ${c.result},
        ${tx.json(c.scores as never)}, ${c.projectsText}, ${c.experiencesText}, ${c.story},
        ${sha256Hex(token)}, ${contentHash(c)}, ${now})
      on conflict (content_hash) do nothing
      returning id`
    if (inserted.length === 0) {
      await countRejection(tx, now, 'duplicate')
      return { ok: false, errors: [{ field: 'form', reason: 'duplicate', code: 'duplicate' }] }
    }
    await tx`update site_counter set value = value + 1 where key = 'cases_submitted'`
    await rateLimitHit(tx, 'submit', key, now)
    return { ok: true, id: inserted[0].id, token }
  })) as SubmitResult
}
