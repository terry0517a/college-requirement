import 'server-only'
import type { Sql } from 'postgres'
import { hmacHex } from '@/lib/server/secret'
import { taipeiDay, taipeiMonth } from '@/lib/server/taipei-time'
import type { PageType } from './page-type'

export async function recordVisit(
  sql: Sql,
  v: { ip: string; ua: string; country: string | null; pageType: PageType; now: Date; secret: string },
): Promise<void> {
  const day = taipeiDay(v.now)
  const month = taipeiMonth(v.now)
  const dayId = hmacHex(v.secret, ['day', day, v.ip, v.ua])
  const monthId = hmacHex(v.secret, ['month', month, v.ip, v.ua])
  const everId = hmacHex(v.secret, ['ever', v.ip, v.ua])
  await sql.begin(async (tx) => {
    await tx`
      insert into visit_day (day, visitor, page_type, views)
      values (${day}, ${dayId}, ${v.pageType}, 1)
      on conflict (day, visitor, page_type) do update set views = visit_day.views + 1`
    await tx`
      insert into visit_month (month, visitor) values (${month}, ${monthId})
      on conflict do nothing`
    await tx`
      insert into visitor_seen (visitor, first_day, country) values (${everId}, ${day}, ${v.country})
      on conflict do nothing`
  })
}
