'use client'

import { useActionState } from 'react'
import { loginAction } from '../actions'

export default function LoginForm() {
  const [state, action, pending] = useActionState(loginAction, { error: null })
  return (
    <form action={action} className="flex max-w-sm flex-col gap-3">
      <label className="flex flex-col gap-1 text-sm">
        管理密碼
        <input
          type="password"
          name="password"
          required
          autoComplete="current-password"
          className="rounded border border-line px-3 py-2"
        />
      </label>
      <button type="submit" disabled={pending} className="rounded border border-line px-3 py-2">
        登入
      </button>
      {state.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
    </form>
  )
}
