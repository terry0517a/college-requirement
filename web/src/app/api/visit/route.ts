import { getWriteSql } from '@/db/write-client'
import { clientInfo } from '@/lib/server/client-info'
import { getAppSecret } from '@/lib/server/secret'
import { isBot } from '@/lib/usage/bots'
import { pageTypeOf } from '@/lib/usage/page-type'
import { recordVisit } from '@/lib/usage/record'
import { rollupUsage } from '@/lib/usage/rollup'

const MAX_BODY = 1024

function done(): Response {
  return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } })
}

// Only the site's own pages may report a visit: a browser sends Origin and/or
// Sec-Fetch-Site on this POST; requests carrying neither (old browsers) are allowed.
function crossSite(h: Headers, url: string): boolean {
  const site = h.get('sec-fetch-site')
  if (site !== null && site !== 'same-origin') return true
  const origin = h.get('origin')
  if (origin === null) return false
  const host = h.get('host') ?? new URL(url).host
  try {
    return new URL(origin).host !== host
  } catch {
    return true
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    if (crossSite(request.headers, request.url)) return done()
    if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY) return done()
    const text = await request.text()
    if (text.length > MAX_BODY) return done()
    let path: unknown
    try {
      path = (JSON.parse(text) as { path?: unknown } | null)?.path
    } catch {
      return done()
    }
    if (typeof path !== 'string') return done()
    const pageType = pageTypeOf(path)
    if (!pageType) return done()
    const { ip, ua, country } = clientInfo(request.headers)
    if (isBot(ua) || !ip) return done()
    const sql = getWriteSql()
    const secret = getAppSecret()
    if (!sql || !secret) return done()
    const now = new Date()
    await recordVisit(sql, { ip, ua, country, pageType, now, secret })
    if (Math.random() < 1 / 50) await rollupUsage(sql, now)
  } catch (e) {
    console.error('visit: failed', e instanceof Error ? e.name : 'error')
  }
  return done()
}
