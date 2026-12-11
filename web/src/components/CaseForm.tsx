'use client'

import {
  startTransition,
  useActionState,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import Link from 'next/link'
import { submitCaseAction, type CaseFormState } from '@/app/[locale]/cases/actions'
import type { Locale } from '@/i18n/config'
import type { Dictionary } from '@/i18n/dictionaries'
import { AST_SUBJECTS, CASE_LIMITS, TW_CHANNELS, US_CHANNELS, type FieldError } from '@/lib/cases/types'
import { parseId } from '@/lib/ids'
import { displayName } from '@/lib/names'
import { GSAT_SUBJECTS, parseProfile, type Profile } from '@/lib/profile/schema'
import { snapshotProfile, subscribeProfile } from '@/lib/profile/store'
import type { CaseTarget } from '@/lib/queries/case-targets'

type T = Dictionary['caseForm']
type C = Dictionary['cases']
type Text = 'programId' | 'majorText' | 'applyYear' | 'channel' | 'result' | 'projectsText' | 'experiencesText' | 'story'

const input = 'w-full rounded border border-line bg-page px-2 py-1.5'
const small = 'w-24 rounded border border-line bg-page px-2 py-1.5'
const btn = 'rounded border border-line px-3 py-1.5 text-sm'
const errCls = 'mt-1 text-sm text-red-700'

const EMPTY: Record<Text, string> = {
  programId: '',
  majorText: '',
  applyYear: '',
  channel: '',
  result: '',
  projectsText: '',
  experiencesText: '',
  story: '',
}

const codePoints = (s: string) => [...s].length

function taipeiYear(): number {
  return Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric' }).format(new Date()))
}

/** Years the server accepts: this Taipei year back 10 years through next year (ROC years for Taiwan). */
function yearOptions(country: 'TW' | 'US'): number[] {
  const now = country === 'TW' ? taipeiYear() - 1911 : taipeiYear()
  return Array.from({ length: 12 }, (_, i) => now + 1 - i)
}

function useStoredProfile(): Profile | null {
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

function profileScores(p: Profile): Record<string, string> {
  const g = p.grades
  const out: Record<string, string> = {}
  if (g?.system === 'tw_gsat') {
    for (const [k, v] of Object.entries(g.gsat)) if (typeof v === 'number') out[`gsat.${k}`] = String(v)
  } else if (g?.system === 'us') {
    if (g.sat) out.sat = String(g.sat.rw + g.sat.math)
    if (g.act !== null) out.act = String(g.act)
    if (g.gpa !== null) out.gpa = String(g.gpa)
  }
  return out
}

type Props = { locale: Locale; t: T; c: C }

/**
 * With Cache Components, Next keeps a page it navigates away from inside a hidden React
 * <Activity> instead of unmounting it. After a submission the form is therefore remounted
 * (fresh, empty) as soon as it is hidden, so Back never shows the one-time manage link
 * again and the token does not linger in hidden DOM.
 */
export default function CaseForm(props: Props) {
  const [generation, setGeneration] = useState(0)
  const submitted = useRef(false)
  useLayoutEffect(
    () => () => {
      if (submitted.current) {
        submitted.current = false
        setGeneration((g) => g + 1)
      }
    },
    [],
  )
  return (
    <CaseFormBody
      key={generation}
      {...props}
      onDone={() => {
        submitted.current = true
      }}
    />
  )
}

function CaseFormBody({ locale, t, c, onDone }: Props & { onDone: () => void }) {
  const [state, dispatch, pending] = useActionState<CaseFormState, FormData>(submitCaseAction, { status: 'idle' })

  const [query, setQuery] = useState('')
  const [target, setTarget] = useState<CaseTarget | null>(null)
  const [options, setOptions] = useState<CaseTarget[]>([])
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const [search, setSearch] = useState<'idle' | 'loading' | 'none' | 'error'>('idle')
  const [v, setV] = useState<Record<Text, string>>(EMPTY)
  const [scores, setScores] = useState<Record<string, string>>({})
  const [imported, setImported] = useState(false)
  const [copied, setCopied] = useState(false)
  const startedAt = useRef(0)
  const requestNo = useRef(0)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const profile = useStoredProfile()

  useEffect(() => {
    if (state.status === 'done') onDone()
  }, [state.status, onDone])

  const name = (x: { nameZh: string | null; nameEn: string | null }) => displayName(locale, x.nameZh, x.nameEn)

  const choose = (next: CaseTarget) => {
    if (next.country !== target?.country || next.institutionId !== target?.institutionId) {
      setV((o) => ({
        ...o,
        programId: '',
        ...(next.country !== target?.country ? { applyYear: '', channel: '' } : {}),
      }))
    }
    setTarget(next)
    setQuery(name(next))
    setOpen(false)
    setOptions([])
    setActive(-1)
    setSearch('idle')
  }

  useEffect(() => {
    startedAt.current = Date.now()
    const id = parseId(new URLSearchParams(window.location.search).get('school') ?? '')
    if (id === null) return
    const no = ++requestNo.current
    fetch(`/api/case-targets?id=${id}`)
      .then((r) => (r.ok ? (r.json() as Promise<CaseTarget[]>) : []))
      .then((list) => {
        if (no === requestNo.current && list[0]) choose(list[0])
      })
      .catch(() => {})
    // Mount only: the school query string is read once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current)
  }, [])

  const onQuery = (q: string) => {
    setQuery(q)
    setTarget(null)
    setActive(-1)
    if (timer.current) clearTimeout(timer.current)
    const no = ++requestNo.current
    if (codePoints(q.trim()) < 2) {
      setOptions([])
      setOpen(false)
      setSearch('idle')
      return
    }
    setSearch('loading')
    timer.current = setTimeout(() => {
      fetch(`/api/case-targets?q=${encodeURIComponent(q.trim())}`)
        .then(async (r) => {
          if (!r.ok) throw new Error(String(r.status))
          return (await r.json()) as CaseTarget[]
        })
        .then((list) => {
          if (no !== requestNo.current) return
          setOptions(list)
          setOpen(list.length > 0)
          setSearch(list.length > 0 ? 'idle' : 'none')
        })
        .catch(() => {
          if (no === requestNo.current) setSearch('error')
        })
    }, 200)
  }

  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    // While an input method (e.g. Zhuyin) is composing, Enter and arrows belong to it.
    if (e.nativeEvent.isComposing || e.keyCode === 229) return
    // Enter in the school box picks a school; it never submits the form.
    if (e.key === 'Enter') {
      e.preventDefault()
      if (open && active >= 0 && options[active]) choose(options[active])
      return
    }
    if (!open || options.length === 0) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((a) => (a + 1) % options.length)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((a) => (a <= 0 ? options.length - 1 : a - 1))
    } else if (e.key === 'Escape') {
      setOpen(false)
    }
  }

  const set = (k: Text) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setV((o) => ({ ...o, [k]: e.target.value }))
  const setScore = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setScores((o) => ({ ...o, [k]: e.target.value }))

  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    fd.set('startedAt', String(startedAt.current))
    startTransition(() => dispatch(fd))
  }

  const errors: FieldError[] = state.status === 'error' ? state.errors : []
  const errorsFor = (field: string) => errors.filter((x) => x.field === field)
  const message = (code: string) => (t.errors as Record<string, string>)[code] ?? t.errors.unknown
  const errId = (field: string) => `err-${field}`
  const subjectLabel = (s: string) => (c.subjects as Record<string, string>)[s] ?? s

  const country = target?.country ?? null
  const hasPrograms = country === 'TW' && (target?.programs.length ?? 0) > 0
  const majorLabel = country === 'US' ? t.majorUs : t.majorTw

  const fieldLabel = (field: string): string | null => {
    if (field.startsWith('gsat.')) return `${c.gsat} ${subjectLabel(field.slice(5))}`
    if (field.startsWith('ast.')) return `${c.ast} ${subjectLabel(field.slice(4))}`
    const labels: Record<string, string> = {
      institutionId: t.school,
      programId: t.program,
      majorText: majorLabel,
      applyYear: t.applyYear,
      channel: t.channel,
      result: t.result,
      schoolRankPct: t.schoolRankPct,
      sat: t.sat,
      act: t.act,
      gpa: t.gpa,
      projectsText: t.projects,
      experiencesText: t.experiences,
      story: t.story,
    }
    return labels[field] ?? null
  }

  const fieldErrors = (field: string) => {
    const list = errorsFor(field)
    if (list.length === 0) return null
    return (
      <p id={errId(field)} className={errCls}>
        {list.map((x) => message(x.code)).join(' ')}
      </p>
    )
  }
  const errAttrs = (field: string) =>
    errorsFor(field).length > 0 ? { 'aria-invalid': true as const, 'aria-describedby': errId(field) } : {}

  if (state.status === 'done') {
    const manageUrl = state.token ? `${window.location.origin}/${locale}/cases/manage/${state.token}` : null
    return (
      <div className="space-y-4">
        <p className="text-lg font-semibold">{t.done.thanks}</p>
        {state.id !== null && (
          <p>
            <Link href={`/${locale}/cases/${state.id}`} prefetch={false} className="text-brand underline">
              {t.done.viewCase}
            </Link>
          </p>
        )}
        {manageUrl && (
          <section className="space-y-2 rounded border-2 border-amber-500 bg-amber-50 p-4">
            <h2 className="font-semibold">{t.done.manageTitle}</h2>
            <p className="font-bold text-red-700">{t.done.once}</p>
            <div className="flex gap-2">
              <input
                readOnly
                data-testid="manage-link"
                aria-label={t.done.manageTitle}
                value={manageUrl}
                className={`${input} font-mono text-xs`}
                onFocus={(e) => e.currentTarget.select()}
              />
              <button
                type="button"
                className={btn}
                onClick={() => {
                  navigator.clipboard?.writeText(manageUrl).then(
                    () => setCopied(true),
                    () => {},
                  )
                }}
              >
                {t.done.copy}
              </button>
            </div>
            <p aria-live="polite" className="text-sm text-subtle">
              {copied ? t.done.copied : ''}
            </p>
            <p className="text-sm">{t.done.manageHelp}</p>
          </section>
        )}
      </div>
    )
  }

  const channels = country === 'TW' ? TW_CHANNELS : country === 'US' ? US_CHANNELS : []
  const canImport = profile !== null && country !== null &&
    ((country === 'TW' && profile.grades?.system === 'tw_gsat') || (country === 'US' && profile.grades?.system === 'us'))

  const scoreInput = (key: string, label: string, props: React.InputHTMLAttributes<HTMLInputElement>) => (
    <div key={key}>
      <label htmlFor={`cf-${key}`} className="block text-sm">{label}</label>
      <input
        id={`cf-${key}`}
        name={`scores.${key}`}
        inputMode="decimal"
        className={small}
        value={scores[key] ?? ''}
        onChange={setScore(key)}
        {...props}
        {...errAttrs(key)}
      />
      {fieldErrors(key)}
    </div>
  )

  const textArea = (k: 'projectsText' | 'experiencesText' | 'story', label: string, max: number, rows: number) => {
    const n = codePoints(v[k])
    const hasErr = errorsFor(k).length > 0
    return (
      <div>
        <label htmlFor={`cf-${k}`} className="block text-sm font-medium">{label}</label>
        <textarea
          id={`cf-${k}`}
          name={k}
          rows={rows}
          className={`${input} whitespace-pre-wrap`}
          value={v[k]}
          onChange={set(k)}
          aria-invalid={hasErr || undefined}
          aria-describedby={[`cnt-${k}`, hasErr ? errId(k) : null].filter(Boolean).join(' ')}
        />
        <p id={`cnt-${k}`} className={`text-xs ${n > max ? 'text-red-700' : 'text-subtle'}`}>
          {t.count.replace('{n}', String(n)).replace('{max}', max.toLocaleString('en-US'))}
        </p>
        {fieldErrors(k)}
      </div>
    )
  }

  return (
    <form method="post" onSubmit={onSubmit} noValidate className="space-y-5">
      {state.status === 'unavailable' && (
        <div role="alert" className="rounded border border-red-300 bg-red-50 p-3 text-sm text-red-800">
          {t.unavailable}
        </div>
      )}
      {errors.length > 0 && (
        <div role="alert" className="rounded border border-red-300 bg-red-50 p-3 text-sm text-red-800">
          <p className="font-medium">{t.errorSummary}</p>
          <ul className="list-disc pl-5">
            {errors.map((x, i) => {
              const label = fieldLabel(x.field)
              return <li key={i}>{label ? `${label}${t.labelSep}${message(x.code)}` : message(x.code)}</li>
            })}
          </ul>
        </div>
      )}

      <div className="relative">
        <label htmlFor="cf-school" className="block text-sm font-medium">{t.school}</label>
        <input
          id="cf-school"
          type="text"
          role="combobox"
          autoComplete="off"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls="cf-school-list"
          aria-activedescendant={open && active >= 0 ? `cf-opt-${active}` : undefined}
          aria-describedby={['cf-school-hint', errorsFor('institutionId').length ? errId('institutionId') : null].filter(Boolean).join(' ')}
          aria-invalid={errorsFor('institutionId').length > 0 || undefined}
          placeholder={t.schoolPlaceholder}
          className={input}
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          onKeyDown={onKey}
          onBlur={() => setOpen(false)}
          onFocus={() => setOpen(options.length > 0)}
        />
        <input type="hidden" name="institutionId" value={target?.institutionId ?? ''} />
        <p id="cf-school-hint" className="text-xs text-subtle">{t.schoolHint}</p>
        <p aria-live="polite" className="text-xs text-subtle">
          {search === 'loading' ? t.schoolSearching : search === 'none' ? t.schoolNone : search === 'error' ? t.schoolError : ''}
        </p>
        {open && (
          <ul
            id="cf-school-list"
            role="listbox"
            aria-label={t.school}
            className="absolute z-10 mt-1 max-h-72 w-full overflow-auto rounded border border-line bg-page shadow"
          >
            {options.map((o, i) => {
              const main = name(o)
              const other = locale === 'zh' ? o.nameEn : o.nameZh
              return (
                <li
                  key={o.institutionId}
                  id={`cf-opt-${i}`}
                  role="option"
                  aria-selected={i === active}
                  className={`cursor-pointer px-2 py-1.5 ${i === active ? 'bg-blue-50' : ''}`}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => choose(o)}
                >
                  {main}
                  {other && other !== main && <span className="ml-2 text-xs text-subtle">{other}</span>}
                </li>
              )
            })}
          </ul>
        )}
        {fieldErrors('institutionId')}
      </div>

      {hasPrograms && target && (
        <div>
          <label htmlFor="cf-programId" className="block text-sm font-medium">{t.program}</label>
          <select id="cf-programId" name="programId" className={input} value={v.programId} onChange={set('programId')} {...errAttrs('programId')}>
            <option value="">{t.programChoose}</option>
            {target.programs.map((p) => (
              <option key={p.id} value={p.id}>{name(p)}</option>
            ))}
          </select>
          {fieldErrors('programId')}
        </div>
      )}
      {target && !hasPrograms && (
        <div>
          <label htmlFor="cf-majorText" className="block text-sm font-medium">{majorLabel}</label>
          <input id="cf-majorText" name="majorText" className={input} value={v.majorText} onChange={set('majorText')} {...errAttrs('majorText')} />
          {fieldErrors('majorText')}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <label htmlFor="cf-applyYear" className="block text-sm font-medium">{t.applyYear}</label>
          <select
            id="cf-applyYear"
            name="applyYear"
            className={input}
            value={v.applyYear}
            onChange={set('applyYear')}
            disabled={!country}
            aria-describedby={['cf-year-hint', errorsFor('applyYear').length ? errId('applyYear') : null].filter(Boolean).join(' ')}
            aria-invalid={errorsFor('applyYear').length > 0 || undefined}
          >
            <option value="">{country ? t.choose : t.pickSchoolFirst}</option>
            {country && yearOptions(country).map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
          <p id="cf-year-hint" className="text-xs text-subtle">{country === 'US' ? t.yearUsHint : t.yearTwHint}</p>
          {fieldErrors('applyYear')}
        </div>
        <div>
          <label htmlFor="cf-channel" className="block text-sm font-medium">{t.channel}</label>
          <select id="cf-channel" name="channel" className={input} value={v.channel} onChange={set('channel')} disabled={!country} {...errAttrs('channel')}>
            <option value="">{country ? t.choose : t.pickSchoolFirst}</option>
            {channels.map((ch) => (
              <option key={ch} value={ch}>{c.channels[ch]}</option>
            ))}
          </select>
          {fieldErrors('channel')}
        </div>
        <div>
          <label htmlFor="cf-result" className="block text-sm font-medium">{t.result}</label>
          <select id="cf-result" name="result" className={input} value={v.result} onChange={set('result')} {...errAttrs('result')}>
            <option value="">{t.choose}</option>
            <option value="admitted">{v.channel === 'tw_apply' ? c.resultPrimary : c.results.admitted}</option>
            <option value="waitlisted">{c.results.waitlisted}</option>
            <option value="rejected">{c.results.rejected}</option>
          </select>
          {fieldErrors('result')}
        </div>
      </div>

      {country && (
        <fieldset className="space-y-3 rounded border border-line p-3">
          <legend className="px-1 text-sm font-medium">{t.scoresTitle}</legend>
          {canImport && (
            <div>
              <button
                type="button"
                className={btn}
                onClick={() => {
                  if (profile) setScores((o) => ({ ...o, ...profileScores(profile) }))
                  setImported(true)
                }}
              >
                {t.importProfile}
              </button>
              {imported && <p className="text-xs text-subtle">{t.imported}</p>}
            </div>
          )}
          {country === 'TW' ? (
            <>
              <p className="text-sm">{t.gsat}</p>
              <div className="flex flex-wrap gap-3">
                {GSAT_SUBJECTS.map((s) => scoreInput(`gsat.${s}`, subjectLabel(s), {}))}
              </div>
              {v.channel === 'tw_star' && scoreInput('schoolRankPct', t.schoolRankPct, {})}
              {v.channel === 'tw_exam' && (
                <>
                  <p className="text-sm">{t.ast}</p>
                  <div className="flex flex-wrap gap-3">
                    {AST_SUBJECTS.map((s) => scoreInput(`ast.${s}`, subjectLabel(s), {}))}
                  </div>
                </>
              )}
            </>
          ) : (
            <div className="flex flex-wrap gap-3">
              {scoreInput('sat', t.sat, {})}
              {scoreInput('act', t.act, {})}
              {scoreInput('gpa', t.gpa, {})}
            </div>
          )}
        </fieldset>
      )}

      <p className="text-sm text-subtle">{t.needOne}</p>
      {textArea('projectsText', t.projects, CASE_LIMITS.projects, 3)}
      {textArea('experiencesText', t.experiences, CASE_LIMITS.experiences, 3)}
      {textArea('story', t.story, CASE_LIMITS.story, 8)}

      {/* Trap for bots: people never see or reach it. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label htmlFor="cf-website">{t.website}</label>
        <input id="cf-website" type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" />
      </div>

      <p className="rounded border border-line bg-amber-50 p-3 text-sm">{t.reminder}</p>
      <button type="submit" disabled={pending} className="rounded bg-brand px-4 py-2 text-white disabled:opacity-60">
        {pending ? t.submitting : t.submit}
      </button>
    </form>
  )
}
