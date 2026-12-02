import 'server-only'
import { createHmac } from 'node:crypto'

export function getAppSecret(): string | null {
  const s = process.env.APP_SECRET
  return s && s.length >= 16 ? s : null
}

// HMAC-SHA256 over parts joined by newline, as 64 lowercase hex characters.
export function hmacHex(secret: string, parts: string[]): string {
  return createHmac('sha256', secret).update(parts.join('\n')).digest('hex')
}
