import Link from 'next/link'
import type { Locale } from '@/i18n/config'
import type { Dictionary } from '@/i18n/dictionaries'
import { formatDate } from '@/lib/format'
import { displayName } from '@/lib/names'
import type { PublicCase } from '@/lib/queries/cases'

/** Primary-route admission (tw_apply + admitted) reads 正取 instead of the generic 錄取. */
export function caseResultLabel(c: Pick<PublicCase, 'result' | 'channel'>, dict: Dictionary): string {
  return c.result === 'admitted' && c.channel === 'tw_apply' ? dict.cases.resultPrimary : dict.cases.results[c.result]
}

export function caseYearLabel(c: Pick<PublicCase, 'applyYear' | 'institution'>, dict: Dictionary): string {
  return (c.institution.country === 'TW' ? dict.cases.yearTw : dict.cases.yearUs).replace('{year}', String(c.applyYear))
}

export function hasScores(c: Pick<PublicCase, 'scores'>): boolean {
  return Object.keys(c.scores).length > 0
}

export default function CaseCard({
  item,
  locale,
  dict,
  heading: Heading = 'h2',
}: {
  item: PublicCase
  locale: Locale
  dict: Dictionary
  heading?: 'h2' | 'h3'
}) {
  const t = dict.cases
  const school = displayName(locale, item.institution.nameZh, item.institution.nameEn)
  const program = item.program ? displayName(locale, item.program.nameZh, item.program.nameEn) : item.majorText
  return (
    <li className="rounded border border-line p-4">
      <Heading className="text-lg font-semibold break-words">
        <Link href={`/${locale}/cases/${item.id}`} prefetch={false} className="hover:text-brand">
          {school}
        </Link>
      </Heading>
      {program && <p className="text-sm break-words">{program}</p>}
      <p className="mt-1 text-sm text-subtle">
        {[caseYearLabel(item, dict), t.channels[item.channel]].join(' · ')}
      </p>
      <p className="mt-2 flex flex-wrap items-center gap-2 text-sm">
        <span className="rounded border border-line px-2 py-0.5 text-xs font-medium">{caseResultLabel(item, dict)}</span>
        {hasScores(item) && <span className="rounded border border-line px-2 py-0.5 text-xs">{t.hasScores}</span>}
      </p>
      <p className="mt-2 text-xs text-subtle">{t.submittedOn.replace('{date}', formatDate(item.createdAt, locale))}</p>
    </li>
  )
}
