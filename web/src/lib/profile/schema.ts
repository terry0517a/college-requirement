// Student profile shape and tolerant parser. Browser-safe: no server imports.

export const PROFILE_KEY = 'profile:v1'
export const GSAT_SUBJECTS = ['國文', '英文', '數學A', '數學B', '社會', '自然'] as const
export type GsatSubject = (typeof GSAT_SUBJECTS)[number]
export type ListeningLevel = 'A' | 'B' | 'C' | 'F'
export type Grades =
  | { system: 'tw_gsat'; gsat: Partial<Record<GsatSubject, number>>; listening: ListeningLevel | null }
  | { system: 'us'; gpa: number | null; sat: { rw: number; math: number } | null; act: number | null }
export type ProjectType = 'competition' | 'project' | 'portfolio' | 'research'
export type ExperienceType = 'club' | 'volunteer' | 'internship' | 'leadership' | 'other'
export type Profile = {
  version: 1
  grades: Grades | null
  fields: string[]
  budget: { amount: number; currency: 'TWD' | 'USD' } | null
  residence: { country: 'TW' | 'US' | 'other'; usState: string | null }
  projects: { type: ProjectType; name: string; summary: string; year: number | null }[]
  experiences: { type: ExperienceType; name: string; summary: string; duration: string }[]
  updatedAt: string
}

export const LIMITS = { items: 20, name: 100, summary: 500, duration: 50, fields: 19 }

const PROJECT_TYPES: readonly string[] = ['competition', 'project', 'portfolio', 'research']
const EXPERIENCE_TYPES: readonly string[] = ['club', 'volunteer', 'internship', 'leadership', 'other']
const LISTENING: readonly string[] = ['A', 'B', 'C', 'F']

export function emptyProfile(): Profile {
  return {
    version: 1,
    grades: null,
    fields: [],
    budget: null,
    residence: { country: 'TW', usState: null },
    projects: [],
    experiences: [],
    updatedAt: new Date().toISOString(),
  }
}

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '')

function parseGrades(raw: unknown): Grades | null {
  if (!isObj(raw)) return null
  if (raw.system === 'tw_gsat') {
    const gsat: Partial<Record<GsatSubject, number>> = {}
    const src = isObj(raw.gsat) ? raw.gsat : {}
    for (const s of GSAT_SUBJECTS) {
      const v = src[s]
      if (num(v) && Number.isInteger(v) && v >= 0 && v <= 15) gsat[s] = v
    }
    const listening = typeof raw.listening === 'string' && LISTENING.includes(raw.listening) ? (raw.listening as ListeningLevel) : null
    return { system: 'tw_gsat', gsat, listening }
  }
  if (raw.system === 'us') {
    const gpa = num(raw.gpa) && raw.gpa >= 0 && raw.gpa <= 4 ? raw.gpa : null
    const satOk = (v: unknown) => num(v) && Number.isInteger(v) && v >= 200 && v <= 800 && v % 10 === 0
    const sat = isObj(raw.sat) && satOk(raw.sat.rw) && satOk(raw.sat.math) ? { rw: raw.sat.rw as number, math: raw.sat.math as number } : null
    const act = num(raw.act) && Number.isInteger(raw.act) && raw.act >= 1 && raw.act <= 36 ? raw.act : null
    return { system: 'us', gpa, sat, act }
  }
  return null
}

function parseProjects(raw: unknown): Profile['projects'] {
  if (!Array.isArray(raw)) return []
  const out: Profile['projects'] = []
  for (const it of raw) {
    if (out.length >= LIMITS.items) break
    if (!isObj(it) || typeof it.type !== 'string' || !PROJECT_TYPES.includes(it.type)) continue
    const year = num(it.year) && Number.isInteger(it.year) && it.year >= 1990 && it.year <= 2100 ? it.year : null
    out.push({ type: it.type as ProjectType, name: text(it.name, LIMITS.name), summary: text(it.summary, LIMITS.summary), year })
  }
  return out
}

function parseExperiences(raw: unknown): Profile['experiences'] {
  if (!Array.isArray(raw)) return []
  const out: Profile['experiences'] = []
  for (const it of raw) {
    if (out.length >= LIMITS.items) break
    if (!isObj(it) || typeof it.type !== 'string' || !EXPERIENCE_TYPES.includes(it.type)) continue
    out.push({
      type: it.type as ExperienceType,
      name: text(it.name, LIMITS.name),
      summary: text(it.summary, LIMITS.summary),
      duration: text(it.duration, LIMITS.duration),
    })
  }
  return out
}

export function parseProfile(raw: unknown): Profile | null {
  if (!isObj(raw) || raw.version !== 1) return null
  const fields = Array.isArray(raw.fields)
    ? [...new Set(raw.fields.filter((f): f is string => typeof f === 'string'))].slice(0, LIMITS.fields)
    : []
  const b = raw.budget
  const budget: Profile['budget'] =
    isObj(b) && num(b.amount) && b.amount > 0 && (b.currency === 'TWD' || b.currency === 'USD')
      ? { amount: b.amount, currency: b.currency }
      : null
  const r = isObj(raw.residence) ? raw.residence : {}
  const country = r.country === 'US' || r.country === 'other' ? r.country : 'TW'
  const usState = country === 'US' && typeof r.usState === 'string' && /^[A-Z]{2}$/.test(r.usState) ? r.usState : null
  return {
    version: 1,
    grades: parseGrades(raw.grades),
    fields,
    budget,
    residence: { country, usState },
    projects: parseProjects(raw.projects),
    experiences: parseExperiences(raw.experiences),
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
  }
}
