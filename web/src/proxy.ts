import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { defaultLocale, hasLocale } from '@/i18n/config'
import { getOwnCase } from '@/lib/cases/manage'

function pickLocale(req: NextRequest): string {
  const header = req.headers.get('accept-language') ?? ''
  for (const part of header.split(',')) {
    const base = part.split(';')[0].trim().toLowerCase().split('-')[0]
    if (hasLocale(base)) return base
  }
  return defaultLocale
}

// A database error lets the request through: the page then decides (and fails visibly).
async function ownCaseExists(token: string): Promise<boolean> {
  try {
    return (await getOwnCase(token)) !== null
  } catch {
    return true
  }
}

const MANAGE = /^\/(zh|en)\/cases\/manage\/([^/]+)\/?$/

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl
  const prefixed = pathname.split('/')[1]
  if (hasLocale(prefixed)) {
    // A case manage link that leads nowhere must get a real 404 status. The page itself
    // cannot do that: with Cache Components a request-time page has already started a
    // 200 response by the time its lookup finishes. Unknown, malformed and deleted tokens
    // all end on the same not-found page.
    const m = MANAGE.exec(pathname)
    if (m && (request.method === 'GET' || request.method === 'HEAD') && !(await ownCaseExists(m[2]))) {
      request.nextUrl.pathname = `/${m[1]}/404`
      return NextResponse.rewrite(request.nextUrl)
    }
    return
  }
  request.nextUrl.pathname = `/${pickLocale(request)}${pathname === '/' ? '' : pathname}`
  return NextResponse.redirect(request.nextUrl, 307)
}

export const config = {
  matcher: ['/((?!api|admin|_next/static|_next/image|.*\\..*).*)'],
}
