import Link from 'next/link'
import { connection } from 'next/server'
import { getWriteSql } from '@/db/write-client'
import { ADMIN_PAGE_SIZE, caseSummary, listAdminCases, type AdminCase } from '@/lib/cases/admin'
import { taipeiDay } from '@/lib/server/taipei-time'
import AdminShell from '../AdminShell'
import { deleteCaseAction, hideCaseAction, restoreCaseAction } from '../actions'

type Status = 'all' | 'published' | 'hidden'
type Params = Promise<Record<string, string | string[] | undefined>>

const n = (v: number) => v.toLocaleString('en-US')
const STATUS_LABEL: Record<Status, string> = { all: '全部', published: '公開中', hidden: '已下架' }
const th = 'border-b border-line px-2 py-1 text-left font-medium'
const td = 'border-b border-line px-2 py-1 align-top'
const btn = 'rounded border border-line px-2 py-1 text-sm'

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? ''

// The query functions do not validate their input, so the page does.
function parseFilters(sp: Record<string, string | string[] | undefined>) {
  const s = first(sp.status)
  const status: Status = s === 'published' || s === 'hidden' ? s : 'all'
  const q = [...first(sp.q)].slice(0, 100).join('')
  const p = Number(first(sp.page))
  const page = Number.isInteger(p) ? Math.min(10000, Math.max(1, p)) : 1
  return { status, q, page }
}

function Big({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded border border-line p-4">
      <div className="text-sm text-subtle">{label}</div>
      <div className="text-3xl font-semibold tabular-nums">{n(value)}</div>
    </div>
  )
}

function Row({ c }: { c: AdminCase }) {
  const scores = JSON.stringify(c.scores)
  return (
    <tr>
      <td className={td}>{c.id}</td>
      <td className={td}>{c.status === 'published' ? '公開中' : '已下架'}</td>
      <td className={td}>
        <details>
          <summary className="cursor-pointer">
            {c.institutionName}
            {c.programName ? ` ${c.programName}` : ''}
            {c.majorText ? ` ${c.majorText}` : ''}，{c.applyYear}，{c.channel}，{c.result}
          </summary>
          <dl className="mt-2 space-y-2 text-sm">
            <div><dt className="font-medium">成績</dt><dd className="whitespace-pre-wrap">{scores}</dd></div>
            <div><dt className="font-medium">實戰項目摘要</dt><dd className="whitespace-pre-wrap">{c.projectsText ?? '—'}</dd></div>
            <div><dt className="font-medium">經驗摘要</dt><dd className="whitespace-pre-wrap">{c.experiencesText ?? '—'}</dd></div>
            <div><dt className="font-medium">心得</dt><dd className="whitespace-pre-wrap">{c.story ?? '—'}</dd></div>
          </dl>
        </details>
      </td>
      <td className={`${td} tabular-nums`}>{taipeiDay(new Date(c.createdAt))}</td>
      <td className={td}>
        <div className="flex flex-wrap items-start gap-2">
          {c.status === 'published' ? (
            <form action={hideCaseAction.bind(null, c.id)}>
              <button type="submit" className={btn}>下架</button>
            </form>
          ) : (
            <form action={restoreCaseAction.bind(null, c.id)}>
              <button type="submit" className={btn}>恢復</button>
            </form>
          )}
          <details>
            <summary className={`${btn} cursor-pointer`}>永久刪除</summary>
            <form action={deleteCaseAction.bind(null, c.id)} className="mt-1">
              <button type="submit" className={`${btn} font-semibold`}>確定刪除</button>
            </form>
          </details>
        </div>
      </td>
    </tr>
  )
}

function href(f: { status: Status; q: string }, page: number) {
  const p = new URLSearchParams()
  if (f.status !== 'all') p.set('status', f.status)
  if (f.q) p.set('q', f.q)
  if (page > 1) p.set('page', String(page))
  const s = p.toString()
  return s ? `/admin/cases?${s}` : '/admin/cases'
}

async function Cases({ searchParams }: { searchParams: Params }) {
  await connection()
  const sql = getWriteSql()
  if (!sql) return <p>尚未設定 DATABASE_WRITE_URL，無法管理案例。</p>
  const f = parseFilters(await searchParams)
  const [sum, list] = await Promise.all([caseSummary(sql, new Date()), listAdminCases(sql, f)])
  const pages = Math.max(1, Math.ceil(list.total / ADMIN_PAGE_SIZE))
  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <Big label="公開案例數" value={sum.published} />
        <Big label="已下架案例數" value={sum.hidden} />
        <Big label="累計投稿案例數" value={sum.submittedEver} />
      </div>
      <h2 className="mb-2 mt-6 text-lg font-semibold">近 30 天退回次數（依原因）</h2>
      {sum.rejected30d.length === 0 ? (
        <p className="text-sm text-subtle">近 30 天沒有退回。</p>
      ) : (
        <ul className="text-sm">
          {sum.rejected30d.map((r) => (
            <li key={r.reason}>{r.reason}：<span className="tabular-nums">{n(r.count)}</span></li>
          ))}
        </ul>
      )}

      <form method="get" action="/admin/cases" className="mt-8 flex flex-wrap items-end gap-3 text-sm">
        <label className="flex flex-col gap-1">
          狀態
          <select name="status" defaultValue={f.status} className="rounded border border-line px-2 py-1">
            {(Object.keys(STATUS_LABEL) as Status[]).map((s) => (
              <option key={s} value={s}>{STATUS_LABEL[s]}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          校名關鍵字
          <input name="q" defaultValue={f.q} maxLength={100} className="rounded border border-line px-2 py-1" />
        </label>
        <button type="submit" className={btn}>篩選</button>
      </form>

      <p className="mb-2 mt-4 text-sm text-subtle">共 {n(list.total)} 則</p>
      {list.rows.length === 0 ? (
        <p>沒有符合的案例。</p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr>
              <th className={th}>編號</th>
              <th className={th}>狀態</th>
              <th className={th}>內容</th>
              <th className={th}>投稿日期</th>
              <th className={th}>操作</th>
            </tr>
          </thead>
          <tbody>{list.rows.map((c) => <Row key={c.id} c={c} />)}</tbody>
        </table>
      )}
      {pages > 1 && (
        <nav aria-label="案例分頁" className="mt-4 flex items-center gap-4 text-sm">
          {f.page > 1 && <Link href={href(f, f.page - 1)} className="underline">上一頁</Link>}
          <span>第 {f.page} / {pages} 頁</span>
          {f.page < pages && <Link href={href(f, f.page + 1)} className="underline">下一頁</Link>}
        </nav>
      )}
    </>
  )
}

export default function AdminCasesPage({ searchParams }: { searchParams: Params }) {
  return (
    <AdminShell>
      <h1 className="mb-4 text-2xl font-semibold">案例管理</h1>
      <Cases searchParams={searchParams} />
    </AdminShell>
  )
}
