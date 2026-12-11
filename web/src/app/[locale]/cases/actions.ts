'use server'

import { updateTag } from 'next/cache'
import { headers } from 'next/headers'
import { notFound, redirect } from 'next/navigation'
import { getWriteSql } from '@/db/write-client'
import { hasLocale, type Locale } from '@/i18n/config'
import { deleteOwnCase } from '@/lib/cases/manage'
import { submitCase } from '@/lib/cases/submit'
import { readCaseInput } from '@/lib/cases/form-input'
import type { FieldError } from '@/lib/cases/types'
import { clientInfo } from '@/lib/server/client-info'
import { getAppSecret } from '@/lib/server/secret'

export type CaseFormState =
  | { status: 'idle' }
  | { status: 'error'; errors: FieldError[] }
  | { status: 'done'; id: number | null; token: string | null }
  | { status: 'unavailable' }

export async function submitCaseAction(_prev: CaseFormState, formData: FormData): Promise<CaseFormState> {
  const sql = getWriteSql()
  const secret = getAppSecret()
  if (!sql || !secret) return { status: 'unavailable' }

  const read = readCaseInput(formData)
  if ('errors' in read) return { status: 'error', errors: read.errors }

  const { ip, ua } = clientInfo(await headers())
  let result
  try {
    result = await submitCase(sql, read.input, { ip, ua, now: new Date(), secret })
  } catch (e) {
    // Only the error name: the message or postgres error could carry submitted content.
    console.error('cases: submit failed', e instanceof Error ? e.name : 'error')
    return { status: 'unavailable' }
  }
  if (result.ok === 'dropped') return { status: 'done', id: null, token: null }
  if (result.ok === false) return { status: 'error', errors: result.errors }
  updateTag('cases')
  // The token reaches the browser only through this return value.
  return { status: 'done', id: result.id, token: result.token }
}

export async function deleteOwnCaseAction(locale: Locale, token: string): Promise<void> {
  const loc: Locale = typeof locale === 'string' && hasLocale(locale) ? locale : 'zh'
  const deleted = typeof token === 'string' && (await deleteOwnCase(token))
  // On failure the manage page shows "not found" in place; no URL with the token is built here.
  if (!deleted) notFound()
  updateTag('cases')
  redirect(`/${loc}/cases?deleted=1`)
}
