import 'server-only'
import postgres, { type Sql } from 'postgres'

let client: Sql | undefined

// Optional write connection (role web_writer). Returns null when DATABASE_WRITE_URL
// is unset so callers can skip counting instead of failing. Created on first use.
export function getWriteSql(): Sql | null {
  const url = process.env.DATABASE_WRITE_URL
  if (!url) return null
  client ??= postgres(url, { prepare: false, max: 3, idle_timeout: 20 })
  return client
}
