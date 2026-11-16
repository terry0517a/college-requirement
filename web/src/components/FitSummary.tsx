'use client'

import { useMemo } from 'react'
import type { Locale } from '@/i18n/config'
import type { Dictionary } from '@/i18n/dictionaries'
import { computeFit, modifiers, summarize, TIER_ORDER } from '@/lib/fit/compute'
import { useFitData, useProfile } from '@/lib/fit/use-fit'
import FitReasons from './FitReasons'

// 資料不足 is deliberately not counted: the summary only shows reach/match/safety.
const SUMMARY_TIERS = TIER_ORDER.filter((t) => t !== 'insufficient')

/** Tier counts for a school's programs matching the profile's fields, e.g. "衝刺 2・適中 1". */
export default function FitSummary({
  instId,
  country,
  labels,
}: {
  instId: number
  country: 'TW' | 'US'
  labels: Dictionary['fit']
}) {
  const profile = useProfile()
  const { data } = useFitData(profile ? country : null)
  const text = useMemo(() => {
    if (!profile || !data) return null
    const inst = data.institutions.find((i) => i.id === instId)
    if (!inst) return null
    const wanted = profile.fields
    const programs = data.programs.filter((p) => {
      if (p.instId !== instId) return false
      if (wanted.length > 0) return p.field !== null && wanted.includes(p.field)
      return country === 'TW' || p.code === 'all'
    })
    if (programs.length === 0) return null
    const counts = summarize(programs.map((p) => computeFit(profile, p, inst)))
    const parts = SUMMARY_TIERS.filter((t) => counts[t] > 0).map((t) => `${labels[t]} ${counts[t]}`)
    return parts.length ? parts.join(labels.summarySep) : null
  }, [profile, data, instId, country, labels])
  if (!text) return null
  return (
    <p className="text-sm" data-testid="fit-summary">
      <span className="text-subtle">{labels.yourFit}</span> {text}
    </p>
  )
}

/** Budget vs tuition note for a school page; renders nothing unless both are known. */
export function FitBudgetNote({
  instId,
  country,
  labels,
  locale = 'zh',
}: {
  instId: number
  country: 'TW' | 'US'
  labels: Dictionary['fit']
  locale?: Locale
}) {
  const profile = useProfile()
  const { data } = useFitData(profile?.budget ? country : null)
  const reasons = useMemo(() => {
    if (!profile || !profile.budget || !data) return []
    const inst = data.institutions.find((i) => i.id === instId)
    if (!inst) return []
    return modifiers(profile, inst).reasons.filter(
      (r) => r.key === 'withinBudget' || r.key === 'overBudget' || r.key === 'fixedRate',
    )
  }, [profile, data, instId])
  if (reasons.length === 0) return null
  return <FitReasons reasons={reasons} labels={labels} locale={locale} />
}
