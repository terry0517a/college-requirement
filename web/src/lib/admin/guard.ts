import 'server-only'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { getAppSecret } from '@/lib/server/secret'
import { SESSION_COOKIE, verifySessionToken } from './session'

export async function isAdmin(): Promise<boolean> {
  // Read the cookie before anything else so the page is always request-time, even
  // when APP_SECRET is unset at build time (otherwise the redirect gets prerendered).
  const token = (await cookies()).get(SESSION_COOKIE)?.value
  const secret = getAppSecret()
  if (!secret) return false
  return verifySessionToken(secret, process.env.ADMIN_PASSWORD, token, new Date())
}

export async function requireAdmin(): Promise<void> {
  if (!(await isAdmin())) redirect('/admin/login')
}
