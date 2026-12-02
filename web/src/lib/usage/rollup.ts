import 'server-only'
import type { Sql } from 'postgres'
import { rateLimitPrune } from '@/lib/server/rate-limit'
import { taipeiDay, taipeiMonth } from '@/lib/server/taipei-time'

export async function rollupUsage(sql: Sql, now: Date): Promise<void> {
  const today = taipeiDay(now)
  const month = taipeiMonth(now)
  await sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(4207)`
    await tx`
      insert into usage_daily (day, page_type, visitors, views)
      select day, page_type, count(distinct visitor)::int, sum(views)::int
      from visit_day where day < ${today}
      group by day, page_type
      on conflict do nothing`
    await tx`
      insert into usage_daily (day, page_type, visitors, views)
      select day, 'all', count(distinct visitor)::int, sum(views)::int
      from visit_day where day < ${today}
      group by day
      on conflict do nothing`
    await tx`delete from visit_day where day < ${today}`
    await tx`
      insert into usage_monthly (month, visitors)
      select month, count(distinct visitor)::int
      from visit_month where month < ${month}
      group by month
      on conflict do nothing`
    await tx`delete from visit_month where month < ${month}`
  })
  // Keeps rows from the last 2 days: longer than the 15-minute login window and the
  // one Taipei day the visit_new cap counts over.
  await rateLimitPrune(sql, now)
}
