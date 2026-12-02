import 'server-only'
import type { ISql, Sql } from 'postgres'
import { normalizeIpForLongTerm, normalizeUaForLongTerm } from '@/lib/server/client-info'
import { rateLimitCount, rateLimitHit } from '@/lib/server/rate-limit'
import { hmacHex } from '@/lib/server/secret'
import { taipeiDay, taipeiMonth } from '@/lib/server/taipei-time'
import type { PageType } from './page-type'

// Anti-inflation limits (final review, 2026-12-02): one source (IP) creates at most
// MAX_NEW_PER_SOURCE new day codes per Taipei day, and one visitor's views of one page
// type stop counting at MAX_VIEWS per day. Over a limit, nothing is recorded.
export const MAX_NEW_PER_SOURCE = 30
export const MAX_VIEWS = 500

type Visit = { ip: string; ua: string; country: string | null; pageType: PageType; now: Date; secret: string }

export async function recordVisit(sql: Sql, v: Visit): Promise<void> {
  const day = taipeiDay(v.now)
  const month = taipeiMonth(v.now)
  const dayId = hmacHex(v.secret, ['day', day, v.ip, v.ua])
  // Month and lifetime codes use the IPv6 /64 and a version-less user-agent (errs low).
  const ip = normalizeIpForLongTerm(v.ip)
  const ua = normalizeUaForLongTerm(v.ua)
  const monthId = hmacHex(v.secret, ['month', month, ip, ua])
  const everId = hmacHex(v.secret, ['ever', ip, ua])

  const write = (q: ISql) => q`
    with d as (
      insert into visit_day (day, visitor, page_type, views)
      values (${day}, ${dayId}, ${v.pageType}, 1)
      on conflict (day, visitor, page_type) do update set views = visit_day.views + 1
      where visit_day.views < ${MAX_VIEWS}
    ), m as (
      insert into visit_month (month, visitor) values (${month}, ${monthId})
      on conflict do nothing
    )
    insert into visitor_seen (visitor, first_day, country) values (${everId}, ${day}, ${v.country})
    on conflict do nothing`
  const seenToday = async (q: ISql) =>
    (await q`select 1 from visit_day where day = ${day} and visitor = ${dayId} limit 1`).length > 0

  if (await seenToday(sql)) {
    await write(sql)
    return
  }
  // Keyed on the normalised IP so rotating addresses inside one IPv6 /64 shares one cap.
  const srcKey = hmacHex(v.secret, ['visit_src', day, ip])
  const dayStart = new Date(`${day}T00:00:00+08:00`)
  await sql.begin(async (tx) => {
    // One source at a time, so concurrent requests cannot all slip under the cap.
    await tx`select pg_advisory_xact_lock(hashtext(${srcKey}))`
    if (!(await seenToday(tx))) {
      if ((await rateLimitCount(tx, 'visit_new', srcKey, dayStart)) >= MAX_NEW_PER_SOURCE) return
      await rateLimitHit(tx, 'visit_new', srcKey, v.now)
    }
    await write(tx)
  })
}
