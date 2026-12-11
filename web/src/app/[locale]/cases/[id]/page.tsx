import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { hasLocale, locales, type Locale } from '@/i18n/config'
import { getDictionary, type Dictionary } from '@/i18n/dictionaries'
import { getCaseCached, listCaseIdsForSitemapCached } from '@/lib/data'
import { formatDate } from '@/lib/format'
import { displayName } from '@/lib/names'
import { parseId } from '@/lib/ids'
import { AST_SUBJECTS } from '@/lib/cases/types'
import type { PublicCase } from '@/lib/queries/cases'
import { caseResultLabel, caseYearLabel } from '@/components/CaseCard'

export async function generateStaticParams() {
  const ids = await listCaseIdsForSitemapCached(20)
  // generateStaticParams must not be empty: 0 never matches a case and renders the 404 page.
  return locales.flatMap((locale) => (ids.length ? ids : [0]).map((id) => ({ locale, id: String(id) })))
}

function title(c: PublicCase, locale: Locale, dict: Dictionary): string {
  const program = c.program ? displayName(locale, c.program.nameZh, c.program.nameEn) : (c.majorText ?? '')
  return dict.cases.detailTitle
    .replace('{school}', displayName(locale, c.institution.nameZh, c.institution.nameEn))
    .replace('{program}', program)
    .replace('{year}', String(c.applyYear))
    .replace(/\s+/g, ' ')
    .trim()
}

export async function generateMetadata({ params }: PageProps<'/[locale]/cases/[id]'>): Promise<Metadata> {
  const { locale, id: raw } = await params
  if (!hasLocale(locale)) notFound()
  const id = parseId(raw)
  if (id === null) notFound()
  const c = await getCaseCached(id)
  if (!c) notFound()
  return {
    title: title(c, locale, await getDictionary(locale)),
    alternates: { languages: { 'zh-Hant-TW': `/zh/cases/${id}`, en: `/en/cases/${id}` } },
  }
}

// notFound() runs here, before any <Suspense>, so bad or taken-down ids get a real 404.
export default async function CasePage({ params }: PageProps<'/[locale]/cases/[id]'>) {
  const { locale, id: raw } = await params
  if (!hasLocale(locale)) notFound()
  const id = parseId(raw)
  if (id === null) notFound()
  const c = await getCaseCached(id)
  if (!c) notFound()
  const dict = await getDictionary(locale)
  return <CaseView c={c} locale={locale} dict={dict} />
}

function scoreRows(c: PublicCase, dict: Dictionary): [string, string, string][] {
  const t = dict.cases
  const s = c.scores
  const subject = (k: string) => (t.subjects as Record<string, string>)[k] ?? k
  const rows: [string, string, string][] = []
  for (const [k, v] of Object.entries(s.gsat ?? {})) rows.push([t.gsat, subject(k), String(v)])
  if (s.schoolRankPct !== undefined) rows.push([t.schoolRankPct, '', `${s.schoolRankPct}%`])
  for (const k of AST_SUBJECTS) if (s.ast?.[k] !== undefined) rows.push([t.ast, subject(k), String(s.ast[k])])
  if (s.sat !== undefined) rows.push([t.sat, '', String(s.sat)])
  if (s.act !== undefined) rows.push([t.act, '', String(s.act)])
  if (s.gpa !== undefined) rows.push([t.gpa, '', String(s.gpa)])
  return rows
}

function CaseView({ c, locale, dict }: { c: PublicCase; locale: Locale; dict: Dictionary }) {
  const t = dict.cases
  const school = displayName(locale, c.institution.nameZh, c.institution.nameEn)
  const program = c.program ? displayName(locale, c.program.nameZh, c.program.nameEn) : null
  const scores = scoreRows(c, dict)
  const th = 'px-3 py-2 text-left font-medium whitespace-nowrap'
  const td = 'px-3 py-2 whitespace-nowrap'
  const texts: [string, string | null][] = [
    [t.projects, c.projectsText],
    [t.experiences, c.experiencesText],
    [t.story, c.story],
  ]
  return (
    <article className="max-w-2xl space-y-6">
      <h1 className="text-2xl font-bold break-words">{title(c, locale, dict)}</h1>
      <p role="note" className="rounded border border-line p-3 text-sm">
        {t.notice}
      </p>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm [&_dd]:[overflow-wrap:anywhere]">
        <dt className="text-subtle">{t.school}</dt>
        <dd>{school}</dd>
        {program && (
          <>
            <dt className="text-subtle">{t.program}</dt>
            <dd>{program}</dd>
          </>
        )}
        {c.majorText && (
          <>
            <dt className="text-subtle">{t.major}</dt>
            <dd>{c.majorText}</dd>
          </>
        )}
        <dt className="text-subtle">{t.year}</dt>
        <dd>{caseYearLabel(c, dict)}</dd>
        <dt className="text-subtle">{t.channel}</dt>
        <dd>{t.channels[c.channel]}</dd>
        <dt className="text-subtle">{t.result}</dt>
        <dd>{caseResultLabel(c, dict)}</dd>
      </dl>
      {scores.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-xl font-semibold">{t.scores}</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-line">
                  <th className={th}>{t.subject}</th>
                  <th className={th}>{t.score}</th>
                </tr>
              </thead>
              <tbody>
                {scores.map(([group, subject, value]) => (
                  <tr key={`${group}-${subject}`} className="border-b border-line">
                    <td className={td}>{subject ? `${group} ${subject}` : group}</td>
                    <td className={td}>{value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {texts.map(
        ([label, text]) =>
          text && (
            <section key={label} className="space-y-2">
              <h2 className="text-xl font-semibold">{label}</h2>
              <p className="whitespace-pre-wrap break-words">{text}</p>
            </section>
          ),
      )}
      <p className="text-sm text-subtle">{t.submittedOn.replace('{date}', formatDate(c.createdAt, locale))}</p>
      <p className="flex flex-wrap gap-4 text-sm">
        <Link href={`/${locale}/schools/${c.institution.id}`} prefetch={false} className="text-brand underline">
          {t.toSchool}
        </Link>
        {c.program && (
          <Link href={`/${locale}/programs/${c.program.id}`} prefetch={false} className="text-brand underline">
            {t.toProgram}
          </Link>
        )}
      </p>
    </article>
  )
}
