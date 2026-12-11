import type { Metadata } from 'next'
import { Suspense } from 'react'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { hasLocale, type Locale } from '@/i18n/config'
import { getDictionary, type Dictionary } from '@/i18n/dictionaries'
import { listCasesCached } from '@/lib/data'
import { parseId } from '@/lib/ids'
import { CASES_PER_PAGE } from '@/lib/queries/cases'
import type { CaseResult } from '@/lib/cases/types'
import CaseCard from '@/components/CaseCard'
import Pagination from '@/components/Pagination'

export async function generateMetadata({ params }: PageProps<'/[locale]/cases'>): Promise<Metadata> {
  const { locale } = await params
  if (!hasLocale(locale)) notFound()
  return {
    title: (await getDictionary(locale)).cases.title,
    alternates: { languages: { 'zh-Hant-TW': '/zh/cases', en: '/en/cases' } },
  }
}

export default async function CasesPage({ params, searchParams }: PageProps<'/[locale]/cases'>) {
  const { locale } = await params
  if (!hasLocale(locale)) notFound()
  const dict = await getDictionary(locale)
  return (
    <div className="space-y-6">
      <Suspense fallback={<p className="text-subtle">{dict.cases.loading}</p>}>
        <Results locale={locale} dict={dict} searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

const RESULTS: readonly CaseResult[] = ['admitted', 'waitlisted', 'rejected']
const MAX_PAGE = 10000
type Raw = Record<string, string | string[] | undefined>
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

type Filters = {
  country: 'TW' | 'US' | null
  school: number | null
  program: number | null
  year: number | null
  result: CaseResult | null
  page: number
}

/** Untrusted URL values: anything invalid is ignored. The output is also the cache key. */
function parseFilters(sp: Raw): Filters {
  const id = (k: string) => {
    const v = first(sp[k])
    return v === undefined ? null : parseId(v)
  }
  const region = first(sp.region)
  const result = first(sp.result)
  const pageRaw = first(sp.page)
  const page = pageRaw !== undefined && /^\d{1,9}$/.test(pageRaw) ? Number(pageRaw) : 1
  return {
    country: region === 'tw' ? 'TW' : region === 'us' ? 'US' : null,
    school: id('school'),
    program: id('program'),
    year: id('year'),
    result: RESULTS.find((r) => r === result) ?? null,
    page: Math.min(MAX_PAGE, Math.max(1, page)),
  }
}

function queryString(f: Filters, page: number): string {
  const u = new URLSearchParams()
  if (f.country) u.set('region', f.country.toLowerCase())
  if (f.school) u.set('school', String(f.school))
  if (f.program) u.set('program', String(f.program))
  if (f.year) u.set('year', String(f.year))
  if (f.result) u.set('result', f.result)
  if (page > 1) u.set('page', String(page))
  const s = u.toString()
  return s ? `?${s}` : ''
}

async function Results({ locale, dict, searchParams }: { locale: Locale; dict: Dictionary; searchParams: PageProps<'/[locale]/cases'>['searchParams'] }) {
  const sp = await searchParams
  const f = parseFilters(sp)
  const t = dict.cases
  const { rows, total } = await listCasesCached(f.country, f.school, f.program, f.year, f.result, f.page)
  const shareHref = `/${locale}/cases/new${f.school ? `?school=${f.school}` : ''}`
  const field = 'rounded border border-line bg-transparent px-2 py-1'
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-2">
          <h1 className="text-2xl font-bold">{t.title}</h1>
          <p className="text-subtle">{t.intro}</p>
        </div>
        <Link href={shareHref} prefetch={false} className="rounded bg-brand px-4 py-2 text-sm text-white">
          {t.shareCta}
        </Link>
      </div>
      {first(sp.deleted) === '1' && (
        <p role="status" className="rounded border border-line p-3 text-sm">
          {t.deleted}
        </p>
      )}
      <form method="get" className="flex flex-wrap items-end gap-3 text-sm">
        {f.country && <input type="hidden" name="region" value={f.country.toLowerCase()} />}
        {f.school && <input type="hidden" name="school" value={f.school} />}
        {f.program && <input type="hidden" name="program" value={f.program} />}
        <label className="flex flex-col gap-1">
          {t.filterYear}
          <input name="year" inputMode="numeric" defaultValue={f.year ?? ''} className={`${field} w-24`} />
        </label>
        <label className="flex flex-col gap-1">
          {t.filterResult}
          <select name="result" defaultValue={f.result ?? ''} className={field}>
            <option value="">{t.filterAny}</option>
            {RESULTS.map((r) => (
              <option key={r} value={r}>
                {t.results[r]}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="rounded border border-line px-3 py-1 hover:border-brand">
          {t.apply}
        </button>
      </form>
      <p className="text-sm text-subtle">{t.total.replace('{n}', total.toLocaleString())}</p>
      {rows.length === 0 ? (
        <div className="space-y-3">
          <p>{t.empty}</p>
          <Link href={shareHref} prefetch={false} className="text-brand underline">
            {t.shareCta}
          </Link>
        </div>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {rows.map((item) => (
            <CaseCard key={item.id} item={item} locale={locale} dict={dict} />
          ))}
        </ul>
      )}
      <Pagination
        params={f}
        total={total}
        pageSize={CASES_PER_PAGE}
        dict={dict}
        label={t.pagination}
        hrefFor={(page) => `/${locale}/cases${queryString(f, page)}`}
      />
    </>
  )
}
