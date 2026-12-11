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

// Normalisers for the long-term (lifetime) and monthly visitor codes only; the day code
// uses the raw values. They merge visitors rather than split them, so the long-term
// count errs low: a whole IPv6 /64 (usually one household or phone) is one network,
// and a browser update does not create a new visitor.

function ipv6Groups(addr: string): number[] | null {
  let s = addr
  const v4 = /^(.*:)(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(s)
  if (v4) {
    const o = v4.slice(2).map(Number)
    if (o.some((x) => x > 255)) return null
    s = `${v4[1]}${((o[0] << 8) | o[1]).toString(16)}:${((o[2] << 8) | o[3]).toString(16)}`
  }
  const halves = s.split('::')
  if (halves.length > 2) return null
  const split = (x: string) => (x === '' ? [] : x.split(':'))
  const head = split(halves[0])
  const tail = halves.length === 2 ? split(halves[1]) : []
  const missing = 8 - head.length - tail.length
  if (halves.length === 2 ? missing < 1 : missing !== 0) return null
  const groups = [...head, ...Array<string>(halves.length === 2 ? missing : 0).fill('0'), ...tail]
  if (!groups.every((g) => /^[0-9a-f]{1,4}$/.test(g))) return null
  return groups.map((g) => parseInt(g, 16))
}

// IPv4 unchanged; IPv6 cut to its /64 prefix; IPv4-mapped IPv6 (::ffff:a.b.c.d) is that IPv4.
export function normalizeIpForLongTerm(ip: string): string {
  const s = ip.trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/%.*$/, '')
  if (!s.includes(':')) return s
  const g = ipv6Groups(s)
  if (!g) return s
  if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) {
    return [g[6] >> 8, g[6] & 255, g[7] >> 8, g[7] & 255].join('.')
  }
  return `${g.slice(0, 4).map((x) => x.toString(16)).join(':')}::/64`
}

// Removes every number and dotted/underscored version (130.0.6723.58, 10_15_7).
export function normalizeUaForLongTerm(ua: string): string {
  return ua.replace(/\d+(?:[._]\d+)*/g, '').replace(/\s+/g, ' ').trim()
}
