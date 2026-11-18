import { test, expect, type Page } from '@playwright/test'

// Wait until scripts have run and the main thread is idle, so hydration (and its
// errors) has happened. Not 'networkidle': Next's background prefetches can stay
// pending in Chrome for 30s+ and say nothing about this page's hydration.
async function settled(page: Page) {
  await page.waitForLoadState('load')
  for (let i = 0; i < 2; i++) {
    await page.evaluate(
      () => new Promise<void>((r) => requestIdleCallback(() => r(), { timeout: 2000 })),
    )
  }
}

async function saveProfile(page: Page) {
  await page.goto('/zh/profile')
  await page.getByLabel('英文').selectOption('15')
  await page.getByLabel('數學A').selectOption('15')
  await page.getByLabel('自然').selectOption('15')
  await page.getByLabel('資訊').check()
  await page.getByRole('button', { name: '儲存並看結果' }).click()
  await expect(page).toHaveURL(/\/zh\/results/)
}

test('no profile: no fit badge, results asks to fill profile', async ({ page }) => {
  await page.goto('/zh/programs/101')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await settled(page)
  await expect(page.locator('[data-tier]')).toHaveCount(0)
  await page.goto('/zh/results')
  await expect(page.getByRole('link', { name: '填寫個人檔案' })).toBeVisible()
})

test('fill profile → results shows 資訊工程學系 as 適中', async ({ page }) => {
  await saveProfile(page)
  await expect(page.getByRole('region', { name: '適中' }).getByRole('link', { name: '資訊工程學系' })).toBeVisible()
})

test('badge appears on program page and compare row after profile is saved', async ({ page }) => {
  await saveProfile(page)
  await page.goto('/zh/programs/101')
  await expect(page.locator('[data-tier="match"]').first()).toBeVisible()
  await page.goto('/zh/compare?ids=101,1002')
  await expect(page.locator('[data-tier="match"]').first()).toBeVisible()
})

test('converted US result card also shows the original GSAT levels', async ({ page }) => {
  await saveProfile(page)
  await page.goto('/zh/results?region=us')
  await expect(page.getByText('近似換算').first()).toBeVisible()
  await expect(page.getByText(/原始級分 .*英文 15/).first()).toBeVisible()
})

test('corrupted profile does not break pages', async ({ page }) => {
  await page.goto('/zh')
  await page.evaluate(() => localStorage.setItem('profile:v1', '{bad'))
  await page.goto('/zh/results')
  await expect(page.getByRole('link', { name: '填寫個人檔案' })).toBeVisible()
})

// Production builds report hydration mismatches as "Minified React error #418/#423/#425".
const HYDRATION = /hydrat|Minified React error #(418|423|425)/i

test('hydration matcher catches both dev and minified messages', () => {
  expect(HYDRATION.test('Minified React error #418; visit https://react.dev/errors/418')).toBe(true)
  expect(HYDRATION.test('Hydration failed because the server rendered HTML')).toBe(true)
  expect(HYDRATION.test('Failed to load resource')).toBe(false)
})

test('no hydration errors with and without a profile', async ({ page }) => {
  const errors: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  page.on('pageerror', (e) => errors.push(e.message))
  // No profile.
  await page.goto('/zh/profile')
  await expect(page.getByRole('button', { name: '儲存並看結果' })).toBeVisible()
  await settled(page)
  await page.goto('/zh/results')
  await expect(page.getByRole('link', { name: '填寫個人檔案' })).toBeVisible()
  await settled(page)
  // With a profile.
  await saveProfile(page)
  await expect(page.getByRole('region', { name: '適中' })).toBeVisible()
  await settled(page)
  await page.goto('/zh/programs/101')
  await expect(page.locator('[data-tier]').first()).toBeVisible()
  await settled(page)
  await page.goto('/zh/compare?ids=101,1002')
  await expect(page.locator('[data-tier]').first()).toBeVisible()
  await settled(page)
  await page.goto('/zh/results')
  await expect(page.getByRole('region', { name: '適中' })).toBeVisible()
  await settled(page)
  expect(errors.filter((e) => HYDRATION.test(e))).toEqual([])
})

test('about page lists fit method and conversion sources', async ({ page }) => {
  await page.goto('/zh/about')
  await expect(page.getByRole('heading', { name: '適配度怎麼算' })).toBeVisible()
  await expect(page.getByRole('heading', { name: '參考資料來源' })).toBeVisible()
  const list = page.locator('section', { has: page.getByRole('heading', { name: '參考資料來源' }) }).locator('ul a')
  expect(await list.count()).toBeGreaterThan(0)
})
