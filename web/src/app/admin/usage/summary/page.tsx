import Link from 'next/link'
import { connection } from 'next/server'
import { getWriteSql } from '@/db/write-client'
import { getDictionary } from '@/i18n/dictionaries'
import { caseSummary } from '@/lib/cases/admin'
import { taipeiDay } from '@/lib/server/taipei-time'
import { getUsageStats } from '@/lib/usage/stats'
import AdminShell from '../../AdminShell'

const n = (v: number) => v.toLocaleString('en-US')

async function Summary() {
  await connection()
  const sql = getWriteSql()
  if (!sql) return <p>尚未設定 DATABASE_WRITE_URL，無法顯示統計。</p>
  const now = new Date()
  const [s, cs, dict] = await Promise.all([getUsageStats(sql, now), caseSummary(sql, now), getDictionary('zh')])
  const items: [string, number][] = [
    ['累計不重複訪客（瀏覽器＋網路組合）', s.lifetime.visitors],
    ['累計造訪人次', s.lifetime.visits],
    ['累計瀏覽次數', s.lifetime.views],
    ['國家／地區數', s.lifetime.countries],
    ['累計投稿案例數', cs.submittedEver],
    ['目前公開案例數', cs.published],
  ]
  return (
    <div className="print-keep space-y-6">
      <h1 className="text-3xl font-semibold">{dict.site.name}</h1>
      <p>統計期間：{s.since ?? '—'} 至 {taipeiDay(now)}</p>
      <dl className="grid grid-cols-2 gap-6">
        {items.map(([label, value]) => (
          <div key={label}>
            <dt className="text-sm">{label}</dt>
            <dd className="text-4xl font-semibold tabular-nums">{n(value)}</dd>
          </div>
        ))}
      </dl>
      <div className="space-y-1 text-sm">
        <p>造訪人次：每天的不重複訪客加總；瀏覽次數：頁面載入的總和。</p>
        <p>
          累計不重複訪客（瀏覽器＋網路組合）：同一個人換了網路或換了瀏覽器會再算一次，所以通常高於實際人數；共用同一網路且瀏覽器種類相同的人只算一次。建議引用累計造訪人次與每日不重複訪客。
        </p>
        <p>不存 IP、不使用 cookie；日界以台北時間為準，機器人不計入。</p>
      </div>
      <p className="print:hidden">
        <Link href="/admin/usage" className="text-sm underline">回到使用統計</Link>
      </p>
    </div>
  )
}

export default function SummaryPage() {
  return (
    <AdminShell>
      {/* When printing, hide everything in <main> except the summary (tabs, logout, links). */}
      <style>{'@media print { main > :not(.print-keep) { display: none !important } }'}</style>
      <Summary />
    </AdminShell>
  )
}
