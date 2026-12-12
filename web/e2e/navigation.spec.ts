import { test, expect } from '@playwright/test'

test.describe('root redirect', () => {
  test.use({ locale: 'zh-TW' })
  test('/ redirects to /zh', async ({ page }) => {
    await page.goto('/')
    await expect(page).toHaveURL(/\/zh$/)
  })
})

test.describe('root redirect (English browser)', () => {
  test.use({ locale: 'en-US' })
  test('/ redirects to /en', async ({ page }) => {
    await page.goto('/')
    await expect(page).toHaveURL(/\/en$/)
  })
})

test('language switch keeps path and query', async ({ page }) => {
  await page.goto('/zh/explore?region=us')
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-Hant-TW')
  await page.getByRole('link', { name: 'English' }).click()
  await expect(page).toHaveURL(/\/en\/explore\?region=us$/)
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
})

test('no horizontal page scroll on home and school pages', async ({ page }) => {
  for (const path of ['/zh', '/zh/schools/1', '/zh/schools/10', '/en/about']) {
    await page.goto(path)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(overflow, path).toBeLessThanOrEqual(0)
  }
})

test('no horizontal page scroll on profile, results and compare with a saved profile', async ({ page }) => {
  test.setTimeout(90_000)
  await page.addInitScript(() => {
    localStorage.setItem(
      'profile:v1',
      JSON.stringify({
        version: 1,
        grades: { system: 'tw_gsat', gsat: { 國文: 15, 英文: 15, 數學A: 15, 自然: 15 }, listening: null },
        fields: ['cs'],
        budget: { amount: 1000000, currency: 'TWD' },
        residence: { country: 'TW', usState: null },
        projects: [],
        experiences: [],
        updatedAt: '2026-11-16T00:00:00.000Z',
      }),
    )
  })
  for (const path of ['/zh/profile', '/zh/results', '/zh/results?region=us', '/zh/compare?ids=101,1002']) {
    await page.goto(path)
    if (path.includes('results') || path.includes('compare')) {
      await expect(page.locator('[data-tier]').first()).toBeVisible()
    } else {
      await expect(page.getByRole('button', { name: '儲存並看結果' })).toBeVisible()
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(overflow, path).toBeLessThanOrEqual(0)
  }
})

test('header has a cases link, on desktop and on a phone', async ({ page }) => {
  await page.goto('/zh')
  await page.locator('header').getByRole('link', { name: '案例' }).click()
  await expect(page).toHaveURL(/\/zh\/cases$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('申請案例')
  await page.setViewportSize({ width: 375, height: 700 })
  await page.goto('/en')
  const link = page.locator('header').getByRole('link', { name: 'Cases' })
  await expect(link).toBeVisible()
  await link.click()
  await expect(page).toHaveURL(/\/en\/cases$/)
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(overflow).toBeLessThanOrEqual(0)
})
