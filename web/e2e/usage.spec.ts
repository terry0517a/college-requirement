import { test, expect } from '@playwright/test'

// Playwright does not expose the body of a sendBeacon Blob request, so the
// page's sendBeacon is wrapped to record what it is asked to send.
test('navigating sends one beacon per page', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __beacons: string[] }
    w.__beacons = []
    const orig = navigator.sendBeacon.bind(navigator)
    navigator.sendBeacon = (url: string | URL, data?: BodyInit | null) => {
      if (String(url).endsWith('/api/visit') && data instanceof Blob) {
        void data.text().then((t) => w.__beacons.push(JSON.parse(t).path))
      }
      return orig(url, data)
    }
  })
  await page.goto('/zh')
  await page.getByRole('link', { name: '探索' }).first().click()
  await expect(page).toHaveURL(/\/zh\/explore/)
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __beacons: string[] }).__beacons))
    .toEqual(['/zh', '/zh/explore'])
})
