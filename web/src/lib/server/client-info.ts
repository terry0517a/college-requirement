import 'server-only'

// Reads request headers only; the caller must never store ip or ua.
export function clientInfo(h: Headers): { ip: string | null; ua: string; country: string | null } {
  const xff = h.get('x-forwarded-for')?.split(',')[0]?.trim()
  const ip = xff || h.get('x-real-ip')?.trim() || null
  const c = h.get('x-vercel-ip-country')
  return {
    ip,
    ua: (h.get('user-agent') ?? '').slice(0, 300),
    country: c && /^[A-Z]{2}$/.test(c) ? c : null,
  }
}
