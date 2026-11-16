'use client'

import { Suspense, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import type { Locale } from '@/i18n/config'
import type { Dictionary } from '@/i18n/dictionaries'
import { displayName } from '@/lib/names'
import { buildResults, type ResultRow } from '@/lib/fit/results'
import { useFitData, useProfile } from '@/lib/fit/use-fit'
import type { Tier } from '@/lib/fit/types'
import FitReasons from './FitReasons'
import SourceNote from './SourceNote'

type Region = 'all' | 'tw' | 'us'
type Props = { locale: Locale; fit: Dictionary['fit']; t: Dictionary['results'] }

const PAGE = 20
const COLUMNS: Tier[] = ['reach', 'match', 'safety']

export default function ResultsView(props: Props) {
  return (
    <Suspense fallback={<p className="text-subtle">{props.t.loading}</p>}>
      <WithRegion {...props} />
    </Suspense>
  )
}

function WithRegion(props: Props) {
  const r = useSearchParams().get('region')
  // Cookie is only readable after mount; null until then so nothing is downloaded early.
  const [saved, setSaved] = useState<Region | null>(null)
  useEffect(() => {
    const m = document.cookie.match(/(?:^|;\s*)region=(tw|us|all)(?:;|$)/)
    // eslint-disable-next-line react-hooks/set-state-in-effect -- cookie is only readable after mount
    setSaved(m ? (m[1] as Region) : 'all')
  }, [])
  const param: Region | null = r === 'tw' || r === 'us' || r === 'all' ? r : null
  return <Inner {...props} region={param ?? saved} />
}

function Inner({ locale, fit, t, region }: Props & { region: Region | null }) {
  const profile = useProfile()
  const tw = useFitData(profile && region && region !== 'us' ? 'TW' : null)
  const us = useFitData(profile && region && region !== 'tw' ? 'US' : null)
  const needTw = region !== 'us'
  const needUs = region !== 'tw'
  const results = useMemo(() => {
    if (!profile || !region) return null
    if ((needTw && !tw.data) || (needUs && !us.data)) return null
    const sets = [needTw ? tw.data : null, needUs ? us.data : null].filter((d) => d !== null)
    return buildResults(profile, sets)
  }, [profile, region, needTw, needUs, tw.data, us.data])

  if (!profile) {
    return (
      <div className="space-y-3">
        <p>{t.noProfile}</p>
        <Link href={`/${locale}/profile`} className="inline-block rounded bg-brand px-4 py-2 text-white">
          {t.fillProfile}
        </Link>
      </div>
    )
  }
  if (tw.error || us.error) {
    return (
      <div className="space-y-3" role="alert">
        <p>{fit.loadError}</p>
        <button
          type="button"
          onClick={() => {
            if (tw.error) tw.retry()
            if (us.error) us.retry()
          }}
          className="rounded border border-line px-4 py-2"
        >
          {fit.retry}
        </button>
      </div>
    )
  }
  if (!results) return <p className="text-subtle">{t.loading}</p>
  return (
    <div className="space-y-6">
      <div className="grid gap-4 md:grid-cols-3">
        {COLUMNS.map((tier) => (
          <Column key={tier} tier={tier} rows={results[tier]} locale={locale} fit={fit} t={t} />
        ))}
      </div>
      <Insufficient rows={results.insufficient} locale={locale} fit={fit} t={t} />
    </div>
  )
}

function Column({ tier, rows, locale, fit, t }: Props & { tier: Tier; rows: ResultRow[] }) {
  const [shown, setShown] = useState(PAGE)
  return (
    <section aria-label={fit[tier]} className="min-w-0 space-y-3">
      <h2 className="text-lg font-semibold">
        {fit[tier]}（{rows.length}）
      </h2>
      {rows.length === 0 ? <p className="text-sm text-subtle">{t.empty}</p> : null}
      <ul className="space-y-3">
        {rows.slice(0, shown).map((row) => (
          <Card key={row.program.id} row={row} locale={locale} fit={fit} />
        ))}
      </ul>
      {rows.length > shown && (
        <button type="button" onClick={() => setShown((n) => n + PAGE)} className="rounded border border-line px-3 py-1.5 text-sm">
          {t.showMore}
        </button>
      )}
    </section>
  )
}

function Insufficient({ rows, locale, fit, t }: Props & { rows: ResultRow[] }) {
  const [shown, setShown] = useState(PAGE)
  return (
    <section aria-label={fit.insufficient}>
      <details className="space-y-3">
        <summary className="cursor-pointer text-lg font-semibold">
          {t.insufficientTitle}（{rows.length}）
        </summary>
        <ul className="mt-3 grid gap-3 md:grid-cols-3">
          {rows.slice(0, shown).map((row) => (
            <Card key={row.program.id} row={row} locale={locale} fit={fit} />
          ))}
        </ul>
        {rows.length > shown && (
          <button type="button" onClick={() => setShown((n) => n + PAGE)} className="rounded border border-line px-3 py-1.5 text-sm">
            {t.showMore}
          </button>
        )}
      </details>
    </section>
  )
}

function Card({ row, locale, fit }: { row: ResultRow; locale: Locale; fit: Dictionary['fit'] }) {
  const { program, inst, fit: result } = row
  const first = result.reasons[0]
  const withSource = result.reasons.find((r) => r.source)
  const programName =
    program.code === 'all' && inst.country === 'US'
      ? displayName(locale, inst.nameZh, inst.nameEn)
      : displayName(locale, program.nameZh, program.nameEn)
  return (
    <li className="space-y-1 rounded border border-line p-3">
      <p className="break-words font-medium">
        <Link href={`/${locale}/programs/${program.id}`} prefetch={false} className="underline">
          {programName}
        </Link>
      </p>
      <p className="break-words text-sm">
        <Link href={`/${locale}/schools/${inst.id}`} prefetch={false} className="underline">
          {displayName(locale, inst.nameZh, inst.nameEn)}
        </Link>
      </p>
      {result.approximate && <p className="text-xs text-subtle">{fit.approximate}</p>}
      {first && <FitReasons reasons={[{ ...first, source: undefined }]} labels={fit} locale={locale} />}
      {withSource?.source && (
        <SourceNote
          name={withSource.source.name}
          url={withSource.source.url}
          fetchedAt={withSource.source.fetchedAt}
          locale={locale}
          labels={{ source: fit.source, fetched: fit.fetched }}
        />
      )}
    </li>
  )
}
