'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  GSAT_SUBJECTS,
  LIMITS,
  parseProfile,
  type ExperienceType,
  type Profile,
  type ProjectType,
} from '@/lib/profile/schema'
import { clearProfile, readProfile, writeProfile } from '@/lib/profile/store'
import type { Dictionary } from '@/i18n/dictionaries'

type T = Dictionary['profile']
type Item = { type: string; name: string; summary: string; year: string; duration: string }
type State = {
  system: '' | 'tw_gsat' | 'us'
  gsat: Record<string, string>
  listening: string
  gpa: string
  satRw: string
  satMath: string
  act: string
  fields: string[]
  budgetAmount: string
  currency: 'TWD' | 'USD'
  country: 'TW' | 'US' | 'other'
  usState: string
  projects: Item[]
  experiences: Item[]
}

const blank = (): State => ({
  system: 'tw_gsat', gsat: {}, listening: '', gpa: '', satRw: '', satMath: '', act: '', fields: [],
  budgetAmount: '', currency: 'TWD', country: 'TW', usState: '', projects: [], experiences: [],
})

const toItem = (type: string, name: string, summary: string, year: number | null, duration: string): Item => ({
  type, name, summary, year: year === null ? '' : String(year), duration,
})

function fromProfile(p: Profile): State {
  const s = blank()
  const g = p.grades
  if (!g) s.system = ''
  if (g?.system === 'tw_gsat') {
    s.system = 'tw_gsat'
    for (const [k, v] of Object.entries(g.gsat)) s.gsat[k] = String(v)
    s.listening = g.listening ?? ''
  } else if (g?.system === 'us') {
    s.system = 'us'
    s.gpa = g.gpa === null ? '' : String(g.gpa)
    s.satRw = g.sat ? String(g.sat.rw) : ''
    s.satMath = g.sat ? String(g.sat.math) : ''
    s.act = g.act === null ? '' : String(g.act)
  }
  s.fields = p.fields
  if (p.budget) {
    s.budgetAmount = String(p.budget.amount)
    s.currency = p.budget.currency
  }
  s.country = p.residence.country
  s.usState = p.residence.usState ?? ''
  s.projects = p.projects.map((x) => toItem(x.type, x.name, x.summary, x.year, ''))
  s.experiences = p.experiences.map((x) => toItem(x.type, x.name, x.summary, null, x.duration))
  return s
}

const numOrNull = (v: string) => (v.trim() === '' ? null : Number(v))

function toProfile(s: State): Profile | null {
  let grades: unknown = null
  if (s.system === 'tw_gsat') {
    const gsat: Record<string, number> = {}
    for (const k of GSAT_SUBJECTS) if (s.gsat[k] !== undefined && s.gsat[k] !== '') gsat[k] = Number(s.gsat[k])
    grades = { system: 'tw_gsat', gsat, listening: s.listening || null }
  } else if (s.system === 'us') {
    const rw = numOrNull(s.satRw)
    const math = numOrNull(s.satMath)
    grades = {
      system: 'us',
      gpa: numOrNull(s.gpa),
      sat: rw !== null && math !== null ? { rw, math } : null,
      act: numOrNull(s.act),
    }
  }
  const amount = numOrNull(s.budgetAmount)
  const raw = {
    version: 1,
    grades,
    fields: s.fields,
    budget: amount !== null ? { amount, currency: s.currency } : null,
    residence: { country: s.country, usState: s.country === 'US' ? s.usState.trim().toUpperCase() : null },
    projects: s.projects.map((x) => ({ type: x.type, name: x.name, summary: x.summary, year: numOrNull(x.year) })),
    experiences: s.experiences.map((x) => ({ type: x.type, name: x.name, summary: x.summary, duration: x.duration })),
    updatedAt: new Date().toISOString(),
  }
  return parseProfile(raw)
}

const input = 'w-full rounded border border-line bg-page px-2 py-1'
const h2 = 'text-xl font-semibold'
const btn = 'rounded border border-line px-3 py-1 text-sm'

export default function ProfileForm({
  locale,
  fields,
  t,
}: {
  locale: string
  fields: { code: string; name: string }[]
  t: T
}) {
  const router = useRouter()
  const [s, setS] = useState<State>(blank)
  const [error, setError] = useState(false)

  // Read after mount so server and first client render match.
  useEffect(() => {
    const p = readProfile()
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (p) setS(fromProfile(p))
  }, [])

  const set = <K extends keyof State>(k: K, v: State[K]) => setS((o) => ({ ...o, [k]: v }))
  const gradeOptions = Array.from({ length: 16 }, (_, i) => String(i))

  const projectTypes: [ProjectType, string][] = [
    ['competition', t.pCompetition], ['project', t.pProject], ['portfolio', t.pPortfolio], ['research', t.pResearch],
  ]
  const experienceTypes: [ExperienceType, string][] = [
    ['club', t.eClub], ['volunteer', t.eVolunteer], ['internship', t.eInternship], ['leadership', t.eLeadership], ['other', t.eOther],
  ]

  function updateItem(key: 'projects' | 'experiences', i: number, patch: Partial<Item>) {
    setS((o) => ({ ...o, [key]: o[key].map((x, j) => (j === i ? { ...x, ...patch } : x)) }))
  }

  function itemList(key: 'projects' | 'experiences', types: [string, string][], title: string, addLabel: string) {
    const list = s[key]
    const isProject = key === 'projects'
    return (
      <section className="space-y-3">
        <h2 className={h2}>{title}</h2>
        {list.map((it, i) => {
          const n = t.item.replace('{n}', String(i + 1))
          const id = `${key}-${i}`
          return (
            <fieldset key={id} className="space-y-2 rounded border border-line p-3">
              <legend className="px-1 text-sm">{n}</legend>
              <label htmlFor={`${id}-type`} className="block text-sm">{n} {t.itemType}</label>
              <select id={`${id}-type`} className={input} value={it.type} onChange={(e) => updateItem(key, i, { type: e.target.value })}>
                {types.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
              <label htmlFor={`${id}-name`} className="block text-sm">{n} {t.itemName}</label>
              <input id={`${id}-name`} className={input} maxLength={LIMITS.name} value={it.name} onChange={(e) => updateItem(key, i, { name: e.target.value })} />
              <label htmlFor={`${id}-summary`} className="block text-sm">{n} {t.itemSummary}</label>
              <textarea id={`${id}-summary`} className={input} maxLength={LIMITS.summary} value={it.summary} onChange={(e) => updateItem(key, i, { summary: e.target.value })} />
              {isProject ? (
                <>
                  <label htmlFor={`${id}-year`} className="block text-sm">{n} {t.itemYear}</label>
                  <input id={`${id}-year`} type="number" className={input} value={it.year} onChange={(e) => updateItem(key, i, { year: e.target.value })} />
                </>
              ) : (
                <>
                  <label htmlFor={`${id}-duration`} className="block text-sm">{n} {t.itemDuration}</label>
                  <input id={`${id}-duration`} className={input} maxLength={LIMITS.duration} value={it.duration} onChange={(e) => updateItem(key, i, { duration: e.target.value })} />
                </>
              )}
              <button type="button" className={btn} onClick={() => setS((o) => ({ ...o, [key]: o[key].filter((_, j) => j !== i) }))}>
                {t.remove} {n}
              </button>
            </fieldset>
          )
        })}
        {list.length < LIMITS.items && (
          <button
            type="button"
            className={btn}
            onClick={() => setS((o) => ({ ...o, [key]: [...o[key], { type: types[0][0], name: '', summary: '', year: '', duration: '' }] }))}
          >
            {addLabel}
          </button>
        )}
      </section>
    )
  }

  return (
    <form
      className="min-w-0 space-y-8"
      onSubmit={(e) => {
        e.preventDefault()
        const p = toProfile(s)
        if (!p) {
          setError(true)
          return
        }
        setError(false)
        writeProfile(p)
        router.push(`/${locale}/results`)
      }}
    >
      <h1 className="text-2xl font-bold">{t.title}</h1>
      <p className="text-sm text-subtle">{t.privacy}</p>

      <section className="space-y-3">
        <h2 className={h2}>{t.gradesTitle}</h2>
        <label htmlFor="pf-system" className="block text-sm">{t.system}</label>
        <select id="pf-system" className={input} value={s.system} onChange={(e) => set('system', e.target.value as State['system'])}>
          <option value="">{t.systemNone}</option>
          <option value="tw_gsat">{t.systemTw}</option>
          <option value="us">{t.systemUs}</option>
        </select>
        {s.system === 'tw_gsat' && (
          <div className="grid gap-3 sm:grid-cols-2">
            {GSAT_SUBJECTS.map((sub) => (
              <div key={sub}>
                <label htmlFor={`pf-gsat-${sub}`} className="block text-sm">{sub}</label>
                <select id={`pf-gsat-${sub}`} className={input} value={s.gsat[sub] ?? ''} onChange={(e) => set('gsat', { ...s.gsat, [sub]: e.target.value })}>
                  <option value="">{t.notTaken}</option>
                  {gradeOptions.map((g) => <option key={g} value={g}>{g}</option>)}
                </select>
              </div>
            ))}
            <div>
              <label htmlFor="pf-listening" className="block text-sm">{t.listening}</label>
              <select id="pf-listening" className={input} value={s.listening} onChange={(e) => set('listening', e.target.value)}>
                <option value="">{t.notTaken}</option>
                {['A', 'B', 'C', 'F'].map((l) => <option key={l} value={l}>{l}</option>)}
              </select>
            </div>
          </div>
        )}
        {s.system === 'us' && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="pf-gpa" className="block text-sm">{t.gpa}</label>
              <input id="pf-gpa" type="number" step="0.01" min="0" max="4" className={input} value={s.gpa} onChange={(e) => set('gpa', e.target.value)} />
            </div>
            <div>
              <label htmlFor="pf-satrw" className="block text-sm">{t.satRw}</label>
              <input id="pf-satrw" type="number" step="10" min="200" max="800" className={input} value={s.satRw} onChange={(e) => set('satRw', e.target.value)} />
            </div>
            <div>
              <label htmlFor="pf-satmath" className="block text-sm">{t.satMath}</label>
              <input id="pf-satmath" type="number" step="10" min="200" max="800" className={input} value={s.satMath} onChange={(e) => set('satMath', e.target.value)} />
            </div>
            <div>
              <label htmlFor="pf-act" className="block text-sm">{t.act}</label>
              <input id="pf-act" type="number" min="1" max="36" className={input} value={s.act} onChange={(e) => set('act', e.target.value)} />
            </div>
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className={h2}>{t.fieldsTitle}</h2>
        <div className="grid gap-2 sm:grid-cols-3">
          {fields.map((f) => (
            <label key={f.code} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={s.fields.includes(f.code)}
                onChange={(e) => set('fields', e.target.checked ? [...s.fields, f.code] : s.fields.filter((c) => c !== f.code))}
              />
              {f.name}
            </label>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className={h2}>{t.budgetTitle}</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="pf-budget" className="block text-sm">{t.budgetAmount}</label>
            <input id="pf-budget" type="number" min="0" className={input} value={s.budgetAmount} onChange={(e) => set('budgetAmount', e.target.value)} />
          </div>
          <div>
            <label htmlFor="pf-currency" className="block text-sm">{t.currency}</label>
            <select id="pf-currency" className={input} value={s.currency} onChange={(e) => set('currency', e.target.value as 'TWD' | 'USD')}>
              <option value="TWD">TWD</option>
              <option value="USD">USD</option>
            </select>
          </div>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className={h2}>{t.residenceTitle}</h2>
        <label htmlFor="pf-country" className="block text-sm">{t.country}</label>
        <select id="pf-country" className={input} value={s.country} onChange={(e) => set('country', e.target.value as State['country'])}>
          <option value="TW">{t.countryTW}</option>
          <option value="US">{t.countryUS}</option>
          <option value="other">{t.countryOther}</option>
        </select>
        {s.country === 'US' && (
          <>
            <label htmlFor="pf-state" className="block text-sm">{t.usState}</label>
            <input id="pf-state" maxLength={2} className={input} value={s.usState} onChange={(e) => set('usState', e.target.value)} />
          </>
        )}
      </section>

      {itemList('projects', projectTypes, t.projectsTitle, t.addProject)}
      {itemList('experiences', experienceTypes, t.experiencesTitle, t.addExperience)}

      {error && <p role="alert" className="text-sm text-red-600">{t.saveError}</p>}
      <div className="flex gap-3">
        <button type="submit" className="rounded bg-brand px-4 py-2 text-white">{t.save}</button>
        <button
          type="button"
          className="rounded border border-line px-4 py-2"
          onClick={() => {
            if (!window.confirm(t.confirmClear)) return
            clearProfile()
            setS(blank())
          }}
        >
          {t.clear}
        </button>
      </div>
    </form>
  )
}
