'use client'

import { useMemo } from 'react'
import type { Locale } from '@/i18n/config'
import type { Dictionary } from '@/i18n/dictionaries'
import { computeFit } from '@/lib/fit/compute'
import type { Tier } from '@/lib/fit/types'
import { useFitData, useProfile } from '@/lib/fit/use-fit'
import { listSep } from '@/lib/format'
import FitReasons from './FitReasons'
import SourceNote from './SourceNote'

const TIER_STYLE: Record<Tier, string> = {
  reach: 'border-red-600 text-red-700 dark:text-red-400',
  match: 'border-amber-600 text-amber-700 dark:text-amber-400',
  safety: 'border-green-700 text-green-800 dark:text-green-400',
  insufficient: 'border-line text-subtle',
}

/** Fit tier of one program for the stored profile; renders nothing without a profile, data or on error. */
export default function FitBadge({
  programId,
  country,
  labels,
  detail = false,
  locale = 'zh',
}: {
  programId: number
  country: 'TW' | 'US'
  labels: Dictionary['fit']
  detail?: boolean
  locale?: Locale
}) {
  const profile = useProfile()
  const { data } = useFitData(profile ? country : null)
  const result = useMemo(() => {
    if (!profile || !data) return null
    const program = data.programs.find((p) => p.id === programId)
    const inst = program && data.institutions.find((i) => i.id === program.instId)
    return program && inst ? computeFit(profile, program, inst) : null
  }, [profile, data, programId])
  if (!result) return null
  const withSource = detail ? undefined : result.reasons.find((r) => r.source)
  const rawYear = withSource?.params.year ?? withSource?.params.years
  const yearText = rawYear === undefined ? null : String(rawYear).split(',').join(listSep(locale))
  return (
    <div className="space-y-2">
      <p className="flex flex-wrap items-center gap-2">
        <span data-tier={result.tier} className={`rounded border px-2 py-0.5 text-sm font-medium ${TIER_STYLE[result.tier]}`}>
          {labels[result.tier]}
        </span>
        {result.approximate && <span className="text-xs text-subtle">{labels.approximate}</span>}
      </p>
      {withSource?.source && (
        <div className="space-y-0.5">
          {yearText && <p className="text-xs text-subtle">{labels.dataYear.replace('{year}', yearText)}</p>}
          <SourceNote
            name={withSource.source.name}
            url={withSource.source.url}
            fetchedAt={withSource.source.fetchedAt}
            locale={locale}
            labels={{ source: labels.source, fetched: labels.fetched }}
          />
        </div>
      )}
      {detail && (
        <div className="space-y-1">
          <h2 className="text-sm font-medium">{labels.yourFit}</h2>
          <FitReasons reasons={result.reasons} labels={labels} locale={locale} />
        </div>
      )}
    </div>
  )
}
