import { getWriteSql } from '@/db/write-client'
import { isAdmin } from '@/lib/admin/guard'
import { taipeiDay } from '@/lib/server/taipei-time'
import { getUsageStats, usageCsv } from '@/lib/usage/stats'

const NO_STORE = { 'Cache-Control': 'no-store' }

export async function GET(): Promise<Response> {
  if (!(await isAdmin())) return new Response('Unauthorized', { status: 401, headers: NO_STORE })
  const sql = getWriteSql()
  if (!sql) return new Response('Not configured', { status: 503, headers: NO_STORE })
  const now = new Date()
  const csv = usageCsv(await getUsageStats(sql, now))
  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="usage-${taipeiDay(now)}.csv"`,
      ...NO_STORE,
    },
  })
}
