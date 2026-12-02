import { test, expect } from '@playwright/test'
import postgres from 'postgres'

const PASSWORD = process.env.ADMIN_PASSWORD ?? 'test-admin-password'

// Failed logins are counted per source in the shared database (lockout at 5 per 15
// minutes). This spec makes exactly one wrong attempt per run, and clears old
// login_fail rows first so repeated local runs cannot lock each other out. It only
// does that on a *_test database.
test.beforeAll(async () => {
  const url = process.env.DATABASE_WRITE_URL ?? process.env.DATABASE_URL
  if (!url) return
  const dbName = new URL(url).pathname.slice(1)
  if (!dbName.endsWith('_test')) {
    throw new Error(`refusing to delete login_fail rows: database "${dbName}" does not end with _test`)
  }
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

test('export requires login; logged in, usage page, CSV and summary work', async ({ page, request }) => {
  expect((await request.get('/admin/usage/export')).status()).toBe(401)
  await page.goto('/admin/login')
  await page.getByLabel('管理密碼').fill(PASSWORD); await page.getByRole('button', { name: '登入' }).click()
  await expect(page).toHaveURL(/\/admin\/usage/)
  await expect(page.getByText('累計不重複訪客（瀏覽器＋網路組合）', { exact: true })).toBeVisible()
  const res = await page.request.get('/admin/usage/export')
  expect(res.status()).toBe(200)
  expect(res.headers()['content-type']).toContain('text/csv')
  expect(res.headers()['content-disposition']).toMatch(/attachment; filename="usage-\d{4}-\d{2}-\d{2}\.csv"/)
  const body = await res.text()
  expect(body.startsWith('\uFEFF')).toBe(true)
  expect(body).toContain('daily')
  await page.goto('/admin/usage/summary')
  await expect(page.getByText('累計造訪人次', { exact: true })).toBeVisible()
})

test('about page explains the usage statistics in both languages', async ({ page }) => {
  await page.goto('/zh/about'); await expect(page.getByRole('heading', { name: '網站使用統計' })).toBeVisible()
  await page.goto('/en/about'); await expect(page.getByRole('heading', { name: 'Site usage statistics' })).toBeVisible()
})
