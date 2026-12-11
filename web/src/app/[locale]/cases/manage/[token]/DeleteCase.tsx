'use client'

import { useState, useTransition } from 'react'

type Labels = { delete: string; confirm: string; cancel: string; confirmHelp: string; deleting: string }

/** Two-step delete: the first button only reveals the real one. */
export default function DeleteCase({ action, t }: { action: () => Promise<void>; t: Labels }) {
  const [asking, setAsking] = useState(false)
  const [pending, start] = useTransition()
  const btn = 'rounded border border-line px-3 py-1.5 text-sm'
  if (!asking) {
    return (
      <button type="button" className={btn} onClick={() => setAsking(true)}>
        {t.delete}
      </button>
    )
  }
  return (
    <div className="space-y-2">
      <p className="text-sm text-red-700">{t.confirmHelp}</p>
      <div className="flex gap-2">
        <button
          type="button"
          disabled={pending}
          className="rounded bg-red-700 px-3 py-1.5 text-sm text-white disabled:opacity-60"
          onClick={() => start(() => action())}
        >
          {pending ? t.deleting : t.confirm}
        </button>
        <button type="button" disabled={pending} className={btn} onClick={() => setAsking(false)}>
          {t.cancel}
        </button>
      </div>
    </div>
  )
}
