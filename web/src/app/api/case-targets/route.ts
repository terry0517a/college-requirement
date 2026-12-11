import { cacheLife, cacheTag } from 'next/cache'
import { parseId } from '@/lib/ids'
import { getCaseTarget, searchCaseTargets, type CaseTarget } from '@/lib/queries/case-targets'

// School/program search for the case form. ?q=<name> (at most 10 schools) or ?id=<institutionId>.

async function search(q: string): Promise<CaseTarget[]> {
  'use cache'
  cacheLife('hours')
  cacheTag('institutions')
  return searchCaseTargets(q)
}

async function byId(id: number): Promise<CaseTarget[]> {
  'use cache'
  cacheLife('hours')
  cacheTag('institutions')
  const t = await getCaseTarget(id)
  return t ? [t] : []
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams
  const rawId = params.get('id')
  let body: CaseTarget[]
  if (rawId !== null) {
    const id = parseId(rawId)
    body = id === null ? [] : await byId(id)
  } else {
    // Normalised here so equivalent queries share one cache entry.
    const q = (params.get('q') ?? '').normalize('NFKC').trim()
    const q100 = [...q].slice(0, 100).join('')
    body = [...q100].length < 2 ? [] : await search(q100)
  }
  return Response.json(body, { headers: { 'Cache-Control': 'public, max-age=300' } })
}
