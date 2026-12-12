import { test, expect, type Page } from '@playwright/test'
import postgres from 'postgres'

// Submissions are limited per source (5 per Taipei day, 30 attempts per hour), per network
// (30 a day, 120 attempts an hour) and site-wide (300 a day), and every e2e run comes from
// the same source. Before the tests, clear the submit counters so
// repeated local runs on one day cannot hit the limit, and remove e2e cases left behind
// by an aborted run (older than an hour, so a parallel worker's case is never touched).
// Only on a *_test database.
const STORY_PREFIX = '端對端測試心得'

function writeUrl(): string | null {
  const url = process.env.E2E_FIXTURE_URL ?? process.env.DATABASE_WRITE_URL ?? process.env.DATABASE_URL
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
    await sql`delete from rate_limit_event where purpose in ('submit', 'submit_attempt', 'submit_net', 'submit_net_attempt', 'submit_all')`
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
    const story = `${STORY_PREFIX} ${Date.now()}`
    await fillNtuCase(page, story)
    const manageLink = page.getByTestId('manage-link')
    await expect(manageLink).toBeVisible()
    const manage = await manageLink.inputValue()
    expect(manage).toMatch(/\/zh\/cases\/manage\/[0-9a-f]{64}$/)
    await expect(page.getByText('這條連結只會顯示這一次')).toBeVisible()
    const href = await page.getByRole('link', { name: '查看案例' }).getAttribute('href')
    expect(href).toMatch(/^\/zh\/cases\/\d+$/)
    id = Number(href!.split('/').pop())
    await page.getByRole('link', { name: '查看案例' }).click()
    await expect(page).toHaveURL(new RegExp(`/zh/cases/${id}$`))
    await expect(page.getByText(story)).toBeVisible()
    await page.goBack()
    await expect(page.getByRole('button', { name: '送出' })).toBeVisible()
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
    await expect(page).toHaveURL(/\/zh\/cases\?deleted=1$/)
    await expect(page.getByText('案例已刪除')).toBeVisible()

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

test.describe('public case list and detail', () => {
  test('list shows the published seed cases and not the hidden one', async ({ page }) => {
    await page.goto('/zh/cases')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('申請案例')
    await expect(page.locator('a[href="/zh/cases/9001"]')).toBeVisible()
    await expect(page.locator('a[href="/zh/cases/9002"]')).toBeVisible()
    await expect(page.locator('a[href="/zh/cases/9003"]')).toHaveCount(0)
    await expect(page.getByRole('link', { name: '分享我的案例' }).first()).toHaveAttribute('href', '/zh/cases/new')
  })

  test('filters: result=rejected leaves only 9002; bad parameters are ignored', async ({ page }) => {
    await page.goto('/zh/cases?result=rejected')
    await expect(page.locator('a[href="/zh/cases/9002"]')).toBeVisible()
    await expect(page.locator('a[href="/zh/cases/9001"]')).toHaveCount(0)
    const res = await page.goto('/zh/cases?page=99999999999&school=abc&year=-1&result=nope')
    expect(res?.status()).toBe(200)
    await expect(page.locator('a[href="/zh/cases/9001"]')).toBeVisible()
    const huge = await page.goto('/zh/cases?page=9999999')
    expect(huge?.status()).toBe(200)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('申請案例')
  })

  test('?deleted=1 shows the deleted notice; the share button carries the school filter', async ({ page }) => {
    await page.goto('/zh/cases?deleted=1&school=1')
    await expect(page.getByText('案例已刪除')).toBeVisible()
    await expect(page.getByRole('link', { name: '分享我的案例' }).first()).toHaveAttribute('href', '/zh/cases/new?school=1')
  })

  test('empty filter shows the empty state with a share button', async ({ page }) => {
    await page.goto('/zh/cases?year=1')
    await expect(page.getByText('還沒有符合的案例')).toBeVisible()
    await expect(page.getByRole('link', { name: '分享我的案例' }).first()).toBeVisible()
  })

  test('detail page shows the fixed notice, the primary-route label and the date', async ({ page }) => {
    const res = await page.goto('/zh/cases/9001')
    expect(res?.status()).toBe(200)
    await expect(page.getByText('使用者投稿，內容為投稿人自述，本站未查證')).toBeVisible()
    await expect(page.locator('dl')).toContainText('正取')
    await expect(page.getByText('投稿日期 2026-11-01')).toBeVisible()
    await expect(page.getByRole('table')).toContainText('國文')
    await expect(page.getByRole('link', { name: '看這所學校' })).toHaveAttribute('href', '/zh/schools/1')
    await expect(page.getByRole('link', { name: '看這個校系' })).toHaveAttribute('href', '/zh/programs/101')
  })

  test('story HTML is shown as text, never as markup', async ({ page }) => {
    await page.goto('/zh/cases/9001')
    await expect(page.getByText('<b>x</b>')).toBeVisible()
    await expect(page.locator('article b')).toHaveCount(0)
  })

  test('English detail page shows the English notice', async ({ page }) => {
    await page.goto('/en/cases/9002')
    await expect(page.getByText('Submitted by a user. Self-reported and not verified by this site.')).toBeVisible()
    await expect(page.locator('dl')).toContainText('Rejected')
  })

  test('hidden and malformed case ids are real 404s', async ({ request }) => {
    for (const path of ['/zh/cases/9003', '/zh/cases/abc', '/en/cases/9003', '/zh/cases/99999']) {
      expect((await request.get(path)).status(), path).toBe(404)
    }
  })

  test('sitemap lists the list page and published cases only', async ({ request }) => {
    const xml = await (await request.get('/sitemap.xml')).text()
    expect(xml).toContain('/zh/cases</loc>')
    expect(xml).toContain('/zh/cases/9001<')
    expect(xml).not.toContain('/cases/9003')
    expect(xml).not.toContain('/cases/new')
    expect(xml).not.toContain('/cases/manage')
  })
})

test.describe('cases on school, program and compare pages', () => {
  test('school page: toc entry, seed case 9001 shown, hidden 9003 not, no Reddit link on a TW school', async ({ page }) => {
    await page.goto('/zh/schools/1')
    await expect(page.getByRole('navigation').getByRole('link', { name: '案例' }).first()).toBeVisible()
    const section = page.locator('section#cases')
    await expect(section.locator('a[href="/zh/cases/9001"]')).toBeVisible()
    await expect(section.locator('a[href="/zh/cases/9003"]')).toHaveCount(0)
    await expect(section.getByRole('link', { name: '看全部' })).toHaveAttribute('href', '/zh/cases?school=1')
    await expect(page.locator('a[href*="reddit.com"]')).toHaveCount(0)
  })

  test('school page without cases invites the first one', async ({ page }) => {
    await page.goto('/zh/schools/2')
    const link = page.locator('section#cases').getByRole('link', { name: '還沒有案例，分享你的' })
    await expect(link).toBeVisible()
    expect(await link.getAttribute('href')).toContain('school=2')
  })

  test('program page lists only that program\'s cases', async ({ page }) => {
    await page.goto('/zh/programs/101')
    const section = page.locator('section#cases')
    await expect(section.locator('a[href="/zh/cases/9001"]')).toBeVisible()
    await expect(section.locator('a[href="/zh/cases/9003"]')).toHaveCount(0)
    await expect(section.getByRole('link', { name: '看全部' })).toHaveAttribute('href', '/zh/cases?school=1&program=101')
  })

  test('US school page has a safe external Reddit search link with a note', async ({ page }) => {
    await page.goto('/zh/schools/10')
    const link = page.locator('a[href*="reddit.com"]')
    await expect(link).toHaveCount(1)
    const href = (await link.getAttribute('href')) ?? ''
    expect(href).toContain('https://www.reddit.com/r/collegeresults/search/?q=')
    expect(href).toContain('Stanford%20University')
    expect(href).toContain('restrict_sr=1')
    await expect(link).toHaveAttribute('target', '_blank')
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer nofollow')
    await expect(page.locator('section#cases').getByText('外部網站，非本站內容')).toBeVisible()
  })

  test('compare page has a case-count row linking to each program\'s cases', async ({ page }) => {
    await page.goto('/zh/compare?ids=101,1002')
    const row = page.getByRole('row').filter({ has: page.getByRole('rowheader', { name: '案例數' }) })
    await expect(row).toBeVisible()
    await expect(row.locator('a[href="/zh/cases?school=1&program=101"]')).toBeVisible()
    await expect(row.locator('a[href="/zh/cases?school=10"]')).toBeVisible()
    await page.goto('/zh/compare?ids=101,102')
    const zero = page.getByRole('row').filter({ has: page.getByRole('rowheader', { name: '案例數' }) })
    await expect(zero.locator('a[href="/zh/cases?school=1&program=102"]')).toHaveText('0')
  })
})
