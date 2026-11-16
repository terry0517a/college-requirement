import { getFitDataCached } from '@/lib/data'

export async function GET(request: Request) {
  const region = new URL(request.url).searchParams.get('region')
  const country = region === 'tw' ? 'TW' : region === 'us' ? 'US' : null
  if (!country) return Response.json({ error: 'region must be tw or us' }, { status: 400 })
  const data = await getFitDataCached(country)
  return Response.json(data, { headers: { 'Cache-Control': 'public, max-age=3600, s-maxage=86400' } })
}
