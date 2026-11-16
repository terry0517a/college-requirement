'use client'

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { parseProfile, type Profile } from '@/lib/profile/schema'
import { snapshotProfile, subscribeProfile } from '@/lib/profile/store'
import type { FitData } from './types'

/** The stored profile, or null. Server render and first client render are always null. */
export function useProfile(): Profile | null {
  const raw = useSyncExternalStore(subscribeProfile, snapshotProfile, () => '')
  return useMemo(() => {
    if (!raw) return null
    try {
      return parseProfile(JSON.parse(raw))
    } catch {
      return null
    }
  }, [raw])
}

const cache = new Map<'TW' | 'US', Promise<FitData>>()

/** One download per country per page session; a failed download is forgotten so it can be retried. */
export function loadFitData(country: 'TW' | 'US'): Promise<FitData> {
  const hit = cache.get(country)
  if (hit) return hit
  const p = fetch(`/api/fit-data?region=${country === 'TW' ? 'tw' : 'us'}`).then(async (res) => {
    if (!res.ok) throw new Error(`fit-data ${res.status}`)
    return (await res.json()) as FitData
  })
  cache.set(country, p)
  p.catch(() => {
    if (cache.get(country) === p) cache.delete(country)
  })
  return p
}

type Loaded = { country: 'TW' | 'US'; attempt: number; data: FitData | null; error: boolean }

export function useFitData(country: 'TW' | 'US' | null): { data: FitData | null; error: boolean; retry: () => void } {
  const [attempt, setAttempt] = useState(0)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  useEffect(() => {
    if (!country) return
    let live = true
    loadFitData(country).then(
      (data) => live && setLoaded({ country, attempt, data, error: false }),
      () => live && setLoaded({ country, attempt, data: null, error: true }),
    )
    return () => {
      live = false
    }
  }, [country, attempt])
  const retry = useCallback(() => setAttempt((n) => n + 1), [])
  const current = country && loaded && loaded.country === country && loaded.attempt === attempt ? loaded : null
  return { data: current?.data ?? null, error: current?.error ?? false, retry }
}
