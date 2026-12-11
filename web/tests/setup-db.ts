process.env.DATABASE_URL ??= 'postgresql://localhost/collegedata_web_test'
// Test-only values; real ones come from the deployment environment.
process.env.DATABASE_WRITE_URL ??= process.env.DATABASE_URL
process.env.APP_SECRET ??= 'test-secret-0123456789abcdef'
process.env.ADMIN_PASSWORD ??= 'test-admin-password'

// Tests must never run against a dev or production database.
const dbName = new URL(process.env.DATABASE_URL).pathname.slice(1)
if (!dbName.endsWith('_test')) {
  throw new Error(`DATABASE_URL must point at a *_test database, got "${dbName}"`)
}
