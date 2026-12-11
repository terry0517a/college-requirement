import 'server-only'
import type { ISql } from 'postgres'

// Accepts a pool or a transaction.
type Sql = ISql

export async function rateLimitHit(sql: Sql, purpose: string, key: string, now: Date): Promise<void> {
  await sql`insert into rate_limit_event (purpose, key, created_at) values (${purpose}, ${key}, ${now})`
}

export async function rateLimitCount(sql: Sql, purpose: string, key: string, since: Date): Promise<number> {
  const [row] = await sql<{ n: number }[]>`
    select count(*)::int as n from rate_limit_event
    where purpose = ${purpose} and key = ${key} and created_at >= ${since}`
  return row.n
}

export async function rateLimitPrune(sql: Sql, now: Date): Promise<void> {
  const cutoff = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000)
  await sql`delete from rate_limit_event where created_at < ${cutoff}`
}

// Removes one hit of this purpose and key (used to undo an attempt that turned out fine).
export async function rateLimitRelease(sql: Sql, purpose: string, key: string, now: Date): Promise<void> {
  await sql`
    delete from rate_limit_event where ctid = (
      select ctid from rate_limit_event
      where purpose = ${purpose} and key = ${key} and created_at = ${now}
      limit 1)`
}
