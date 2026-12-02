import { test, expect } from '@playwright/test'
import postgres from 'postgres'

const PASSWORD = process.env.ADMIN_PASSWORD ?? 'test-admin-password'

// Failed logins are counted per source in the shared database (lockout at 5 per 15
// minutes). This spec makes exactly one wrong attempt per run, and clears old
// login_fail rows first so repeated local runs cannot lock each other out.
test.beforeAll(async () => {
  const url = process.env.DATABASE_WRITE_URL ?? process.env.DATABASE_URL
  if (!url) return
  const sql = postgres(url, { max: 1 })
  try {
    await sql`delete from rate_limit_event where purpose = 'login_fail'`
  } finally {
    await sql.end()
  }
})

test('unauthenticated /admin goes to login; wrong password is refused; right password gets in; logout works', async ({ page }) => {
  await page.goto('/admin'); await expect(page).toHaveURL(/\/admin\/login/)
  await page.getByLabel('管理密碼').fill('wrong'); await page.getByRole('button', { name: '登入' }).click()
  await expect(page.getByText('密碼錯誤')).toBeVisible()
  await page.getByLabel('管理密碼').fill(PASSWORD); await page.getByRole('button', { name: '登入' }).click()
  await expect(page).toHaveURL(/\/admin\/usage/)
  await page.getByRole('button', { name: '登出' }).click(); await expect(page).toHaveURL(/\/admin\/login/)
  await page.goto('/admin/usage'); await expect(page).toHaveURL(/\/admin\/login/)
})

test('admin is noindex and disallowed in robots.txt', async ({ page, request }) => {
  await page.goto('/admin/login')
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/)
  expect(await (await request.get('/robots.txt')).text()).toContain('Disallow: /admin')
})
