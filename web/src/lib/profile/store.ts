// Browser-only access to the profile kept in localStorage. Never import db / queries here.
import { PROFILE_KEY, parseProfile, type Profile } from './schema'

export const PROFILE_EVENT = 'profile'

export function readProfile(): Profile | null {
  try {
    const s = window.localStorage.getItem(PROFILE_KEY)
    return s ? parseProfile(JSON.parse(s)) : null
  } catch {
    return null
  }
}

export function writeProfile(p: Profile): void {
  try {
    window.localStorage.setItem(PROFILE_KEY, JSON.stringify({ ...p, updatedAt: new Date().toISOString() }))
  } catch {
    // storage unavailable: nothing is persisted
  }
  window.dispatchEvent(new Event(PROFILE_EVENT))
}

export function clearProfile(): void {
  try {
    window.localStorage.removeItem(PROFILE_KEY)
  } catch {
    // storage unavailable
  }
  window.dispatchEvent(new Event(PROFILE_EVENT))
}

export function subscribeProfile(cb: () => void): () => void {
  window.addEventListener('storage', cb)
  window.addEventListener(PROFILE_EVENT, cb)
  return () => {
    window.removeEventListener('storage', cb)
    window.removeEventListener(PROFILE_EVENT, cb)
  }
}

/** Raw stored string ('' when none) for useSyncExternalStore. */
export function snapshotProfile(): string {
  try {
    return window.localStorage.getItem(PROFILE_KEY) ?? ''
  } catch {
    return ''
  }
}
