import type { Locale } from '@/i18n/config'
import type { Dictionary } from '@/i18n/dictionaries'
import type { Reason } from '@/lib/fit/types'
import { formatMoney } from '@/lib/format'
import SourceNote from './SourceNote'

/** Fill {placeholders} in a template; unknown placeholders are left as-is. */
function fill(template: string, params: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (m, k: string) => params[k] ?? m)
}

export function reasonText(r: Reason, labels: Dictionary['fit'], locale: Locale = 'zh'): string {
  const params: Record<string, string> = {}
  for (const [k, v] of Object.entries(r.params)) params[k] = String(v)
  if (typeof params.basis === 'string' && params.basis in labels.basis) {
    params.basis = labels.basis[params.basis as keyof typeof labels.basis]
  }
  for (const k of ['tuition', 'budget'] as const) {
    const v = r.params[k]
    if (typeof v === 'number') params[k] = formatMoney(v, 'USD', locale)
  }
  return fill(labels.reasons[r.key], params)
}

export default function FitReasons({
  reasons,
  labels,
  locale = 'zh',
}: {
  reasons: Reason[]
  labels: Dictionary['fit']
  locale?: Locale
}) {
  if (reasons.length === 0) return null
  return (
    <ul className="space-y-1 text-sm">
      {reasons.map((r, i) => (
        <li key={`${r.key}-${i}`}>
          <p className="break-words">{reasonText(r, labels, locale)}</p>
          {r.source && (
            <SourceNote
              name={r.source.name}
              url={r.source.url}
              fetchedAt={r.source.fetchedAt}
              locale={locale}
              labels={{ source: labels.source, fetched: labels.fetched }}
            />
          )}
        </li>
      ))}
    </ul>
  )
}
