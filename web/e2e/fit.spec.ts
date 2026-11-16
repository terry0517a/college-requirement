import { test, expect, type Page } from '@playwright/test'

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

test('corrupted profile does not break pages', async ({ page }) => {
  await page.goto('/zh')
  await page.evaluate(() => localStorage.setItem('profile:v1', '{bad'))
  await page.goto('/zh/results')
  await expect(page.getByRole('link', { name: '填寫個人檔案' })).toBeVisible()
})

test('no hydration errors on profile and results pages', async ({ page }) => {
  const errors: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/zh/profile')
  await page.goto('/zh/results')
  await page.waitForLoadState('networkidle')
  expect(errors.filter((e) => /hydrat/i.test(e))).toEqual([])
})

test('about page lists fit method and conversion sources', async ({ page }) => {
  await page.goto('/zh/about')
  await expect(page.getByRole('heading', { name: '適配度怎麼算' })).toBeVisible()
  await expect(page.getByRole('heading', { name: '參考資料來源' })).toBeVisible()
})
