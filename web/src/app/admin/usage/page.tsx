import Link from 'next/link'
import { connection } from 'next/server'
import { getWriteSql } from '@/db/write-client'
import { caseSummary } from '@/lib/cases/admin'
import { getUsageStats, type UsageStats } from '@/lib/usage/stats'
import AdminShell from '../AdminShell'

const n = (v: number) => v.toLocaleString('en-US')
const h2 = 'mb-2 mt-8 text-lg font-semibold'
const th = 'border-b border-line px-2 py-1 text-left font-medium'
const td = 'border-b border-line px-2 py-1 tabular-nums'

const PAGE_TYPE: Record<string, string> = {
  home: '首頁',
  explore: '探索',
  school: '學校頁',
  program: '校系頁',
  compare: '比較',
  profile: '個人檔案',
  results: '結果',
  cases: '案例',
  case_new: '投稿',
  about: '關於',
  other: '其他',
}

function Big({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded border border-line p-4">
      <div className="text-sm text-subtle">{label}</div>
      <div className="text-3xl font-semibold tabular-nums">{n(value)}</div>
    </div>
  )
}

function Chart({ daily }: { daily: UsageStats['daily'] }) {
  const max = Math.max(1, ...daily.map((d) => d.visitors))
  const W = 600
  const H = 160
  const slot = W / daily.length
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="近 30 天每日不重複訪客" className="w-full text-brand">
      {daily.map((d, i) => {
        const h = (d.visitors / max) * (H - 4)
        return (
          <rect key={d.day} x={i * slot + 1} y={H - h} width={slot - 2} height={h} fill="currentColor">
            <title>{`${d.day}：${n(d.visitors)} 位訪客，${n(d.views)} 次瀏覽`}</title>
          </rect>
        )
      })}
    </svg>
  )
}

function Table({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <table className="w-full text-sm">
      <thead>
        <tr>{head.map((c) => <th key={c} className={th}>{c}</th>)}</tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={String(r[0])}>
            {r.map((c, i) => <td key={i} className={td}>{typeof c === 'number' ? n(c) : c}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

async function Stats() {
  await connection()
  const sql = getWriteSql()
  if (!sql) return <p>尚未設定 DATABASE_WRITE_URL，無法顯示統計。</p>
  const now = new Date()
  const [s, cs] = await Promise.all([getUsageStats(sql, now), caseSummary(sql, now)])
  return (
    <>
      <p className="mb-4 text-sm text-subtle">{s.since ? `自 ${s.since} 起統計` : '尚無統計資料'}</p>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Big label="累計不重複訪客（瀏覽器＋網路組合）" value={s.lifetime.visitors} />
        <Big label="累計造訪人次" value={s.lifetime.visits} />
        <Big label="累計瀏覽次數" value={s.lifetime.views} />
        <Big label="國家／地區數" value={s.lifetime.countries} />
        <Big label="累計投稿案例數" value={cs.submittedEver} />
        <Big label="目前公開案例數" value={cs.published} />
      </div>
      {s.visitorRows >= 100000 && (
        <p className="mt-4 rounded border border-line p-3 text-sm">
          不重複訪客紀錄已有 {n(s.visitorRows)} 筆，資料量偏大，建議評估清理或升級資料庫方案。
        </p>
      )}

      <h2 className={h2}>近期</h2>
      <Table
        head={['期間', '不重複訪客', '瀏覽次數']}
        rows={[
          ['今天', s.today.visitors, s.today.views],
          ['昨天', s.yesterday.visitors, s.yesterday.views],
        ]}
      />
      <Table
        head={['期間', '造訪人次', '瀏覽次數']}
        rows={[
          ['近 7 天（含今天）', s.last7.visits, s.last7.views],
          ['近 30 天（含今天）', s.last30.visits, s.last30.views],
        ]}
      />

      <h2 className={h2}>近 30 天每日訪客</h2>
      <Chart daily={s.daily} />
      <details className="mt-3">
        <summary className="cursor-pointer text-sm underline">顯示表格</summary>
        <Table
          head={['日期', '不重複訪客', '瀏覽次數']}
          rows={[...s.daily].reverse().map((d) => [d.day, d.visitors, d.views])}
        />
      </details>

      <h2 className={h2}>每月</h2>
      <Table
        head={['月份', '不重複訪客', '瀏覽次數']}
        rows={[...s.monthly].reverse().map((m) => [m.month, m.visitors, m.views])}
      />

      <h2 className={h2}>近 30 天熱門頁面類型（前 10）</h2>
      <Table head={['頁面類型', '瀏覽次數']} rows={s.pages.map((p) => [PAGE_TYPE[p.pageType] ?? p.pageType, p.views])} />

      <h2 className={h2}>國家／地區（累計）</h2>
      <Table head={['國家／地區', '不重複訪客']} rows={s.countries.map((c) => [c.country ?? '未知', c.visitors])} />

      <h2 className={h2}>怎麼算的</h2>
      <div className="space-y-2 text-sm text-subtle">
        <p>
          每日訪客以「IP＋瀏覽器」加上伺服器密鑰雜湊成一個無法還原的代碼；每月與累計的代碼改用網路（IPv6 只取前 64 位元）加上去掉版本號的瀏覽器種類，瀏覽器更新不算新訪客。不存 IP、不存瀏覽器識別字串，也不使用 cookie。「一天」與「一個月」以台北時間（Asia/Taipei）為界。
        </p>
        <p>
          累計造訪人次是每天的不重複訪客加總（同一人在不同天各算一次）；瀏覽次數是頁面載入的總和。機器人與 /admin、/api 路徑不計入；同一網路（IPv6 以 /64 計）每天最多計入 30 位新訪客，同一訪客同一類頁面每天最多計 500 次瀏覽。
        </p>
        <p>
          累計不重複訪客（瀏覽器＋網路組合）是出現過的「網路＋瀏覽器種類」組合數。同一個人換了網路或換了瀏覽器會再算一次，所以這個數字通常會高於實際人數；共用同一網路且瀏覽器種類相同的人只算一次。對外引用時，建議使用「累計造訪人次」與每日不重複訪客。
        </p>
      </div>
      <p className="mt-6 flex gap-4 text-sm">
        {/* A file download, not a page: a plain anchor is what we want. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/admin/usage/export" className="underline">下載 CSV</a>
        <Link href="/admin/usage/summary" className="underline">摘要畫面</Link>
      </p>
    </>
  )
}

export default function UsagePage() {
  return (
    <AdminShell>
      <h1 className="text-2xl font-semibold">使用統計</h1>
      <Stats />
    </AdminShell>
  )
}
