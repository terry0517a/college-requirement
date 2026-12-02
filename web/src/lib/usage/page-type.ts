export type PageType =
  | 'home'
  | 'explore'
  | 'school'
  | 'program'
  | 'compare'
  | 'profile'
  | 'results'
  | 'cases'
  | 'case_new'
  | 'about'
  | 'other'

const BY_SEGMENT: Record<string, PageType> = {
  explore: 'explore',
  schools: 'school',
  programs: 'program',
  compare: 'compare',
  profile: 'profile',
  results: 'results',
  cases: 'cases',
  about: 'about',
}

export function pageTypeOf(pathname: string): PageType | null {
  const m = /^\/(zh|en)(\/.*)?$/.exec(pathname)
  if (!m) return null
  const segments = (m[2] ?? '').split('/').filter(Boolean)
  if (segments.length === 0) return 'home'
  if (segments[0] === 'cases' && segments[1] === 'new' && segments.length === 2) return 'case_new'
  return BY_SEGMENT[segments[0]] ?? 'other'
}
