import { defineConfig, devices } from '@playwright/test'

// Locally port 3000 may be taken: run with E2E_PORT=3107. CI uses the default.
// E2E_FIXTURE_URL (optional): superuser connection the specs use for fixtures when the app
// itself runs as the restricted roles (DATABASE_URL=web_reader, DATABASE_WRITE_URL=web_writer).
const port = Number(process.env.E2E_PORT ?? 3000)

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'line',
  use: { baseURL: `http://localhost:${port}` },
  // The production build is made beforehand (CI step / local script).
  webServer: {
    command: `npm run start -- -p ${port}`,
    port,
    reuseExistingServer: !process.env.CI,
    // Test-only placeholders (same as tests/setup-db.ts); override from the environment.
    env: {
      DATABASE_WRITE_URL: process.env.DATABASE_WRITE_URL ?? process.env.DATABASE_URL ?? '',
      APP_SECRET: process.env.APP_SECRET ?? 'test-secret-0123456789abcdef',
      ADMIN_PASSWORD: process.env.ADMIN_PASSWORD ?? 'test-admin-password',
    },
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'Mobile', use: { ...devices['Pixel 7'], viewport: { width: 360, height: 800 } }, testMatch: 'navigation.spec.ts' },
  ],
})
