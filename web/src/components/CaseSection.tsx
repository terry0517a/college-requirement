import Link from 'next/link'
import { Suspense } from 'react'
import type { Locale } from '@/i18n/config'
import type { Dictionary } from '@/i18n/dictionaries'
import { recentCasesCached } from '@/lib/data'
import CaseCard from '@/components/CaseCard'

async function RecentCases({
  institutionId,
  programId,
  locale,
  dict,
}: {
  institutionId: number
  programId: number | null
  locale: Locale
  dict: Dictionary
}) {
  const t = dict.cases
  const items = await recentCasesCached(institutionId, programId)
  if (items.length === 0) {
    return (
      <p>
        <Link href={`/${locale}/cases/new?school=${institutionId}`} prefetch={false} className="text-brand underline">
          {t.sectionEmpty}
        </Link>
      </p>
    )
  }
  const all = `/${locale}/cases?school=${institutionId}${programId !== null ? `&program=${programId}` : ''}`
  return (
    <>
      <ul className="space-y-3">
        {items.map((c) => (
          <CaseCard key={c.id} item={c} locale={locale} dict={dict} />
        ))}
      </ul>
      <p>
        <Link href={all} prefetch={false} className="text-brand underline">
          {t.seeAll}
        </Link>
      </p>
      <p className="text-xs text-subtle">{t.notice}</p>
    </>
  )
}

/** Latest five public cases of a school (or one program), with a link to all of them. */
export default function CaseSection(props: {
  institutionId: number
  programId: number | null
  locale: Locale
  dict: Dictionary
}) {
  return (
    <Suspense fallback={<p className="text-subtle">{props.dict.cases.loading}</p>}>
      <RecentCases {...props} />
    </Suspense>
  )
}
