import { test, expect, type Page } from '@playwright/test'
import postgres from 'postgres'

// Submissions are limited per source (5 per Taipei day, 30 attempts per hour) and every
// e2e run comes from the same source. Before the tests, clear the submit counters so
// repeated local runs on one day cannot hit the limit, and remove e2e cases left behind
// by an aborted run (older than an hour, so a parallel worker's case is never touched).
// Only on a *_test database.
const STORY_PREFIX = '端對端測試心得'

function writeUrl(): string | null {
  const url = process.env.DATABASE_WRITE_URL ?? process.env.DATABASE_URL
  if (!url) return null
  const dbName = new URL(url).pathname.slice(1)
  if (!dbName.endsWith('_test')) {
    throw new Error(`refusing to clean up cases: database "${dbName}" does not end with _test`)
  }
  return url
}

async function withSql(fn: (sql: postgres.Sql) => Promise<unknown>) {
  const url = writeUrl()
  if (!url) return
  const sql = postgres(url, { max: 1 })
  try {
    await fn(sql)
  } finally {
    await sql.end()
  }
}

test.beforeAll(async () => {
  await withSql(async (sql) => {
    await sql`delete from rate_limit_event where purpose in ('submit', 'submit_attempt')`
    await sql`delete from case_submission
      where id >= 9100 and story like ${STORY_PREFIX + '%'} and created_at < now() - interval '1 hour'`
  })
})

async function fillNtuCase(page: Page, story: string) {
  await page.goto('/zh/cases/new')
  await page.getByLabel('學校').fill('臺灣大學')
  await page.getByRole('option', { name: /國立臺灣大學/ }).click()
  await page.getByLabel('校系').selectOption({ label: '資訊工程學系' })
  await page.getByLabel('申請年份').selectOption('115')
  await page.getByLabel('申請管道').selectOption('tw_apply')
  await page.getByLabel('結果').selectOption('admitted')
  await page.getByLabel('心得').fill(story)
  // The server refuses forms sent less than 5 seconds after they were loaded.
  await page.waitForTimeout(5200)
  await page.getByRole('button', { name: '送出' }).click()
}

test('submit a case without logging in → success screen with a manage link → delete it with the link', async ({ page }) => {
  let id: number | null = null
  try {
    await fillNtuCase(page, `${STORY_PREFIX} ${Date.now()}`)
    const manageLink = page.getByTestId('manage-link')
    await expect(manageLink).toBeVisible()
    const manage = await manageLink.inputValue()
    expect(manage).toMatch(/\/zh\/cases\/manage\/[0-9a-f]{64}$/)
    await expect(page.getByText('這條連結只會顯示這一次')).toBeVisible()
    const href = await page.getByRole('link', { name: '查看案例' }).getAttribute('href')
    expect(href).toMatch(/^\/zh\/cases\/\d+$/)
    id = Number(href!.split('/').pop())
    // The token never appears in the page URL.
    expect(page.url()).not.toContain('/manage/')
    const token = manage.split('/').pop()!

    // One-time means one-time: navigate away in the app, come back, and the link is gone.
    await page.locator('header').getByRole('link', { name: '探索' }).click()
    await expect(page).toHaveURL(/\/zh\/explore/)
    await page.goBack()
    await expect(page).toHaveURL(/\/zh\/cases\/new$/)
    await expect(page.getByRole('button', { name: '送出' })).toBeVisible()
    await expect(page.getByTestId('manage-link')).toHaveCount(0)
    expect(await page.content()).not.toContain(token)

    // Nothing issued from the manage page carries the token, except the page load itself
    // and the delete server action posted to it.
    const leaks: string[] = []
    page.on('request', (req) => {
      const isPageLoad = req.isNavigationRequest() && req.url() === manage
      const isAction = req.method() === 'POST' && req.headers()['next-action'] !== undefined && req.url() === manage
      if (isPageLoad || isAction) return
      if (req.url().includes(token) || (req.postDataBuffer()?.toString('utf8') ?? '').includes(token)) leaks.push(`${req.method()} ${req.url()}`)
    })
    // Playwright cannot read sendBeacon Blob bodies: record them in the page (as usage.spec does).
    await page.addInitScript(() => {
      const w = window as unknown as { __beacons: string[] }
      w.__beacons = []
      const orig = navigator.sendBeacon.bind(navigator)
      navigator.sendBeacon = (url: string | URL, data?: BodyInit | null) => {
        if (data instanceof Blob) void data.text().then((t) => w.__beacons.push(`${String(url)} ${t}`))
        else w.__beacons.push(`${String(url)} ${String(data ?? '')}`)
        return orig(url, data)
      }
    })
    const res = await page.goto(manage)
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __beacons: string[] }).__beacons))
      .toEqual([`/api/visit ${JSON.stringify({ path: '/zh/cases/manage' })}`])
    expect(res?.status()).toBe(200)
    expect(res?.headers()['referrer-policy']).toBe('no-referrer')
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/)
    await expect(page.locator('main')).toContainText('國立臺灣大學')
    await expect(page.locator('main')).toContainText('資訊工程學系')
    await page.getByRole('button', { name: '刪除這則案例' }).click()
    await page.getByRole('button', { name: '確定刪除' }).click()
    await expect(page).toHaveURL(/\/zh\/cases\?deleted=1/)

    expect(leaks).toEqual([])

    // The link no longer works.
    expect((await page.goto(manage))?.status()).toBe(404)
  } finally {
    if (id !== null) {
      const caseId = id
      await withSql((sql) => sql`delete from case_submission where id = ${caseId}`)
    }
  }
})

test('deleting with a link that was just used lands on not found, without errors', async ({ page, context }) => {
  let id: number | null = null
  const errors: string[] = []
  try {
    await fillNtuCase(page, `${STORY_PREFIX} twice ${Date.now()}`)
    const manage = await page.getByTestId('manage-link').inputValue()
    id = Number((await page.getByRole('link', { name: '查看案例' }).getAttribute('href'))!.split('/').pop())

    // Two tabs on the same link: the first deletes, then the second tries.
    const first = await context.newPage()
    await first.goto(manage)
    await page.goto(manage)
    page.on('pageerror', (e) => errors.push(e.message))
    await first.getByRole('button', { name: '刪除這則案例' }).click()
    await first.getByRole('button', { name: '確定刪除' }).click()
    await expect(first).toHaveURL(/\/zh\/cases\?deleted=1/)

    const redirects: string[] = []
    page.on('response', (r) => {
      const loc = r.headers()['location'] ?? r.headers()['x-action-redirect']
      if (loc) redirects.push(loc)
    })
    await page.getByRole('button', { name: '刪除這則案例' }).click()
    await page.getByRole('button', { name: '確定刪除' }).click()
    await expect(page.getByRole('heading', { level: 1 })).toContainText('找不到頁面')
    expect(page.url()).toBe(manage)
    expect(redirects).toEqual([])
    expect(errors).toEqual([])
  } finally {
    if (id !== null) {
      const caseId = id
      await withSql((sql) => sql`delete from case_submission where id = ${caseId}`)
    }
  }
})

test('a phone number is refused with a reason and the text stays in the form', async ({ page }) => {
  const story = `${STORY_PREFIX} 有問題請打 0912345678`
  await fillNtuCase(page, story)
  // Next.js has its own (empty) role=alert route announcer outside the form.
  await expect(page.locator('form').getByRole('alert')).toContainText('電話')
  await expect(page.getByLabel('心得')).toHaveValue(story)
  await expect(page.getByLabel('校系')).toHaveValue('101')
  await expect(page.getByTestId('manage-link')).toHaveCount(0)
})

test('unknown manage token shows not found', async ({ page }) => {
  const r = await page.goto('/zh/cases/manage/' + 'a'.repeat(64))
  expect(r!.status()).toBe(404)
  const bad = await page.goto('/zh/cases/manage/not-a-token')
  expect(bad!.status()).toBe(404)
})

test('robots.txt keeps manage links out of search engines', async ({ request }) => {
  const txt = await (await request.get('/robots.txt')).text()
  expect(txt).toContain('Disallow: /zh/cases/manage/')
  expect(txt).toContain('Disallow: /en/cases/manage/')
})
