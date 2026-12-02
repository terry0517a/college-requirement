import 'server-only'
import type { Sql } from 'postgres'
import { rateLimitPrune } from '@/lib/server/rate-limit'
import { taipeiDay, taipeiMonth } from '@/lib/server/taipei-time'

// Each statement aggregates exactly the rows it deletes (delete … returning), so a
// visit written while the rollup runs is either in both the per-type rows and the
// 'all' row, or in neither and stays for the next run. A row that arrives for a day
// or month that is already rolled up is deleted without being counted: that under-
// counts by a handful of visits at midnight but keeps usage_daily internally consistent.
export async function rollupUsage(sql: Sql, now: Date): Promise<void> {
  const today = taipeiDay(now)
  const month = taipeiMonth(now)
  await sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(4207)`
    await tx`
      with gone as (
        delete from visit_day where day < ${today} returning day, visitor, page_type, views
      ), fresh as (
        select * from gone
        where not exists (select 1 from usage_daily u where u.day = gone.day and u.page_type = 'all')
      ), per_type as (
        insert into usage_daily (day, page_type, visitors, views)
        select day, page_type, count(distinct visitor)::int, sum(views)::int
        from fresh group by day, page_type
        on conflict do nothing
      )
      insert into usage_daily (day, page_type, visitors, views)
      select day, 'all', count(distinct visitor)::int, sum(views)::int
      from fresh group by day
      on conflict do nothing`
    await tx`
      with gone as (
        delete from visit_month where month < ${month} returning month, visitor
      )
      insert into usage_monthly (month, visitors)
      select month, count(distinct visitor)::int
      from gone
      where not exists (select 1 from usage_monthly u where u.month = gone.month)
      group by month
      on conflict do nothing`
  })
  // Keeps rows from the last 2 days: longer than the 15-minute login window and the
  // one Taipei day the visit_new cap counts over.
  await rateLimitPrune(sql, now)
}
