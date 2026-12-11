import { test, expect, type Page } from '@playwright/test'
import postgres from 'postgres'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'

const PASSWORD = process.env.ADMIN_PASSWORD ?? 'test-admin-password'

// Failed logins are counted per source in the shared database (lockout at 5 per 15
// minutes). This spec makes exactly one wrong attempt per run, and clears old
// login_fail rows first so repeated local runs cannot lock each other out. It only
// does that on a *_test database.
test.beforeAll(async () => {
  const url = process.env.E2E_FIXTURE_URL ?? process.env.DATABASE_WRITE_URL ?? process.env.DATABASE_URL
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
  await expect(page).toHaveURL(/\/admin\/cases/)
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
  await expect(page).toHaveURL(/\/admin\/cases/)
  await page.goto('/admin/usage')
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

async function login(page: Page) {
  await page.goto('/admin/login')
  await page.getByLabel('管理密碼').fill(PASSWORD); await page.getByRole('button', { name: '登入' }).click()
  await expect(page).toHaveURL(/\/admin\/(cases|usage)/)
}

async function withWriteSql<T>(fn: (sql: postgres.Sql) => Promise<T>): Promise<T | undefined> {
  const url = process.env.E2E_FIXTURE_URL ?? process.env.DATABASE_WRITE_URL ?? process.env.DATABASE_URL
  if (!url) return undefined
  if (!new URL(url).pathname.slice(1).endsWith('_test')) throw new Error('refusing to write: not a *_test database')
  const sql = postgres(url, { max: 1 })
  try {
    return await fn(sql)
  } finally {
    await sql.end()
  }
}

// Every page.tsx / route.ts under src/app/admin becomes a URL (the login page is the
// one place that is open to visitors).
function adminRoutes(): { url: string; isRoute: boolean }[] {
  const root = join(process.cwd(), 'src/app/admin')
  const out: { url: string; isRoute: boolean }[] = []
  const walk = (dir: string, url: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (e.isDirectory()) walk(join(dir, e.name), `${url}/${e.name}`)
      else if (e.name === 'page.tsx' || e.name === 'route.ts') out.push({ url: url || '/', isRoute: e.name === 'route.ts' })
    }
  }
  walk(root, '/admin')
  return out.filter((r) => r.url !== '/admin/login')
}

test('every /admin route without a session: pages redirect to login, the export returns 401', async ({ page, request }) => {
  const routes = adminRoutes()
  expect(routes.map((r) => r.url)).toEqual(expect.arrayContaining(['/admin', '/admin/cases', '/admin/usage', '/admin/usage/summary', '/admin/usage/export']))
  for (const r of routes) {
    if (r.isRoute) {
      expect((await request.get(r.url)).status(), r.url).toBe(401)
    } else {
      await page.goto(r.url)
      await expect(page, r.url).toHaveURL(/\/admin\/login/)
    }
  }
})

test('case admin: list, takedown and restore show on the public page at once', async ({ page }) => {
  await login(page)
  await page.goto('/admin/cases')
  await expect(page.getByRole('heading', { name: '案例管理' })).toBeVisible()
  for (const label of ['公開案例數', '已下架案例數', '累計投稿案例數']) await expect(page.getByText(label, { exact: true })).toBeVisible()
  expect(Number((await page.getByText('累計投稿案例數', { exact: true }).locator('xpath=following-sibling::div').innerText()).replace(/,/g, ''))).not.toBeNaN()
  for (const id of ['9001', '9002', '9003']) await expect(page.getByRole('cell', { name: id, exact: true })).toBeVisible()

  // Its own case on a school no public spec looks at (institution 4), so the public cases
  // spec (which expects seed case 9002 visible) can run in parallel without seeing a
  // takedown in progress.
  const story = `後台下架測試 ${Date.now()}`
  const id = await withWriteSql(async (sql) => {
    const [r] = await sql<{ id: number }[]>`
      insert into case_submission (institution_id, apply_year, channel, result, story, manage_token_hash, content_hash)
      values (4, 115, 'tw_apply', 'admitted', ${story}, md5(${story}) || md5(${story + 'a'}), md5(${story + 'b'}) || md5(${story + 'c'}))
      returning id`
    return r.id
  })
  test.skip(id === undefined, 'no write database configured')
  try {
    await page.goto('/admin/cases')
    const row = page.getByRole('row').filter({ has: page.getByRole('cell', { name: String(id), exact: true }) })
    expect((await page.request.get(`/zh/cases/${id}`)).status()).toBe(200)
    await row.getByRole('button', { name: '下架' }).click()
    await expect(row.getByRole('button', { name: '恢復' })).toBeVisible()
    expect((await page.request.get(`/zh/cases/${id}`)).status()).toBe(404)
    await row.getByRole('button', { name: '恢復' }).click()
    await expect(row.getByRole('button', { name: '下架' })).toBeVisible()
    expect((await page.request.get(`/zh/cases/${id}`)).status()).toBe(200)
  } finally {
    await withWriteSql((sql) => sql`delete from case_submission where id = ${id!}`)
  }
})

test('case admin: filters by status and permanently deletes a case after a second click', async ({ page }) => {
  const story = `後台刪除測試 ${Date.now()}`
  const id = await withWriteSql(async (sql) => {
    const [r] = await sql<{ id: number }[]>`
      insert into case_submission (institution_id, apply_year, channel, result, story, manage_token_hash, content_hash)
      values (4, 115, 'tw_apply', 'admitted', ${story}, md5(${story}) || md5(${story + 'a'}), md5(${story + 'b'}) || md5(${story + 'c'}))
      returning id`
    return r.id
  })
  test.skip(id === undefined, 'no write database configured')
  try {
    await login(page)
    await page.goto('/admin/cases?status=hidden')
    await expect(page.getByRole('cell', { name: '9003', exact: true })).toBeVisible()
    await expect(page.getByRole('cell', { name: '9001', exact: true })).toHaveCount(0)
    await page.goto('/admin/cases')
    const row = page.getByRole('row').filter({ has: page.getByRole('cell', { name: String(id), exact: true }) })
    await expect(row).toBeVisible()
    await row.getByText('永久刪除', { exact: true }).click()
    await row.getByRole('button', { name: '確定刪除' }).click()
    await expect(page.getByRole('cell', { name: String(id), exact: true })).toHaveCount(0)
    expect(await withWriteSql((sql) => sql`select 1 from case_submission where id = ${id!}`)).toHaveLength(0)
  } finally {
    await withWriteSql((sql) => sql`delete from case_submission where id = ${id!}`)
  }
})

test('case totals appear on the usage page and the summary screen', async ({ page }) => {
  await login(page)
  for (const url of ['/admin/usage', '/admin/usage/summary']) {
    await page.goto(url)
    for (const label of ['累計投稿案例數', '目前公開案例數']) {
      const value = await page.getByText(label, { exact: true }).locator('xpath=following-sibling::*[1]').innerText()
      expect(Number(value.replace(/,/g, '')), `${url} ${label}`).not.toBeNaN()
    }
  }
})
