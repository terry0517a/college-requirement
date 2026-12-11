import 'server-only'
import { createHash } from 'node:crypto'
import type { Sql } from 'postgres'
import { getWriteSql } from '@/db/write-client'
import type { CaseResult, Channel } from './types'

export type OwnCase = {
  id: number
  institutionId: number
  institutionNameZh: string | null
  institutionNameEn: string | null
  programNameZh: string | null
  programNameEn: string | null
  majorText: string | null
  applyYear: number
  channel: Channel
  result: CaseResult
  status: 'published' | 'hidden'
  createdAt: string
}

const TOKEN_RE = /^[0-9a-f]{64}$/

const hashOf = (t: string) => createHash('sha256').update(t).digest('hex')

export async function findCaseByToken(sql: Sql, token: string): Promise<OwnCase | null> {
  if (!TOKEN_RE.test(token)) return null
  const [r] = await sql<
    {
      id: number
      institution_id: number
      i_zh: string | null
      i_en: string | null
      p_zh: string | null
      p_en: string | null
      major_text: string | null
      apply_year: number
      channel: Channel
      result: CaseResult
      status: 'published' | 'hidden'
      created_at: Date
    }[]
  >`
    select c.id, c.institution_id, i.name_zh as i_zh, i.name_en as i_en, p.name_zh as p_zh, p.name_en as p_en,
           c.major_text, c.apply_year, c.channel, c.result, c.status, c.created_at
    from case_submission c
    join institution i on i.id = c.institution_id
    left join program p on p.id = c.program_id
    where c.manage_token_hash = ${hashOf(token)}`
  if (!r) return null
  return {
    id: r.id,
    institutionId: r.institution_id,
    institutionNameZh: r.i_zh,
    institutionNameEn: r.i_en,
    programNameZh: r.p_zh,
    programNameEn: r.p_en,
    majorText: r.major_text,
    applyYear: r.apply_year,
    channel: r.channel,
    result: r.result,
    status: r.status,
    createdAt: r.created_at.toISOString(),
  }
}

export async function deleteCaseByToken(sql: Sql, token: string): Promise<boolean> {
  if (!TOKEN_RE.test(token)) return false
  const gone = await sql`delete from case_submission where manage_token_hash = ${hashOf(token)} returning id`
  return gone.length > 0
}

// For pages that must not import the write client themselves.
export async function getOwnCase(token: string): Promise<OwnCase | null> {
  const sql = getWriteSql()
  return sql ? findCaseByToken(sql, token) : null
}

export async function deleteOwnCase(token: string): Promise<boolean> {
  const sql = getWriteSql()
  return sql ? deleteCaseByToken(sql, token) : false
}
