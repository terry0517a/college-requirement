# 計畫 4a：使用統計與管理後台骨架 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 網站開始記錄使用人數（每日、每月、歷史累計、國家數），管理者用密碼登入 `/admin` 查看並匯出。

**Architecture:** 新增窄權限資料庫角色 `web_writer` 與第二條連線（`DATABASE_WRITE_URL`），只給伺服器端的統計與後台程式使用；公開頁面仍走唯讀的 `web_reader`。瀏覽器每次換頁送一個請求到 `/api/visit`，伺服器用 HMAC 算出不可還原的訪客代碼後計數。後台是不分語言的 `/admin`，以簽章 cookie 維持登入。

**Tech Stack:** Next.js 16.4.6（App Router、`cacheComponents`）、TypeScript、postgres.js、Drizzle（僅型別鏡像）、Vitest、Playwright、PostgreSQL（Supabase）、pytest（資料庫權限測試）。

**Spec:** `docs/superpowers/specs/2026-11-30-cases-admin-design.md`（本計畫實作 5.5 的登入與骨架、5.6 全部、6.1–6.4 中與統計和登入有關者、第 7 節）。案例相關在計畫 4b：`docs/superpowers/plans/2026-11-30-04b-cases.md`。

本計畫單獨完成即可上線。使用者要求統計最先上線，因為上線前的造訪無法回補。

## Global Constraints

- 寫任何 Next.js 程式前，先讀 `web/node_modules/next/dist/docs/` 中對應文件（`web/AGENTS.md` 的要求）。本計畫會用到：`01-app/03-api-reference/04-functions/cookies.md`、`connection.md`、`revalidateTag.md`、`updateTag.md`、`01-app/02-guides/forms.md`、`01-app/03-api-reference/01-directives/use-cache.md`。
- 零成本：不新增付費服務；不新增大型套件（圖表用 SVG 或表格）。
- 不存 IP、不存瀏覽器識別字串、不放識別訪客用的 cookie 或本機儲存、不引入第三方追蹤。
- 密碼與金鑰只從環境變數讀：`DATABASE_WRITE_URL`、`ADMIN_PASSWORD`、`APP_SECRET`。不得出現在程式碼、測試、文件範例中（文件用 `<自訂強密碼>` 這類佔位）。
- 三個變數任一未設定：公開瀏覽照常；`/api/visit` 回 204 且不寫入；後台拒絕登入。`npm run build`、`npm test`、`npm run test:e2e` 在未設定時都要通過。
- 「一天」「一個月」一律以 `Asia/Taipei` 為界。
- 寫入連線（`@/db/write-client`）只能被 `web/src/lib/usage/`、`web/src/lib/admin/`、`web/src/lib/server/`、`web/src/app/api/visit/`、`web/src/app/admin/` 匯入。
- 每張新資料表啟用 RLS。`web_writer` 對學校資料表（`source`、`institution`、`program`、`admission_stat`、`admission_requirement`、`cost`、`strength`、`field`、`institution_stat`、`fetch_log`、`cac_fetch`）不得有寫入權限。
- 爬蟲與 `/admin`、`/api` 路徑不計入統計。寧可少算。
- 後台只有繁體中文介面，不進 `zh.json`／`en.json`。公開頁面新增的文字必須中英都有（`dictionaries.test.ts` 會檢查）。
- commit 訊息沿用現有風格（`feat(web): …`、`feat(db): …`、`docs: …`）。

## Review Focus

1. 請求沒有 `x-forwarded-for`，或它是 `a, b, c` 多段、IPv6：沒有 IP 時不應把所有人併成同一位訪客，應該整筆不計；多段取第一段。→ Task 2、Task 3 的測試。
2. 台灣時間換日前後（UTC 15:59:59 與 16:00:00）：同一瀏覽器應分屬兩天，各算一位訪客。→ Task 2、Task 3。
3. 同一訪客連續重新整理 50 次：訪客數 1、瀏覽次數 50，歷史累計人數仍是 1。→ Task 3。
4. `APP_SECRET` 或 `DATABASE_WRITE_URL` 未設定、或資料庫寫入失敗：`/api/visit` 仍回 204，頁面不受影響，不丟出錯誤給使用者。→ Task 3。
5. 後台 cookie 被竄改、過期，或 `ADMIN_PASSWORD` 是空字串：一律視為未登入；空密碼不能登入。→ Task 4。

---

## File Structure

```
supabase/migrations/0007_web_writer_usage.sql   角色、統計與頻率限制資料表、權限
pipeline/tests/test_schema.py                   （修改）新表的權限測試
web/src/db/write-client.ts                      寫入連線，未設定時為 null
web/src/lib/server/secret.ts                    APP_SECRET 與 HMAC
web/src/lib/server/taipei-time.ts               台灣時間的日與月
web/src/lib/server/client-info.ts               從標頭取 IP、UA、國家
web/src/lib/server/rate-limit.ts                頻率限制事件
web/src/lib/usage/page-type.ts                  路徑 → 頁面類型
web/src/lib/usage/bots.ts                       爬蟲判斷
web/src/lib/usage/record.ts                     記一次造訪
web/src/lib/usage/rollup.ts                     過去的日／月彙總並清除暫存代碼
web/src/lib/usage/stats.ts                      後台用的統計查詢與 CSV
web/src/app/api/visit/route.ts                  POST 端點
web/src/components/VisitBeacon.tsx              換頁時送出請求
web/src/lib/admin/password.ts                   密碼比對
web/src/lib/admin/session.ts                    簽章 cookie
web/src/lib/admin/guard.ts                      requireAdmin()
web/src/app/admin/layout.tsx                    後台的根版面（自帶 <html>）
web/src/app/admin/login/page.tsx                登入頁
web/src/app/admin/actions.ts                    login / logout
web/src/app/admin/page.tsx                      4a：導向 /admin/usage（4b 改成案例管理）
web/src/app/admin/usage/page.tsx                使用統計
web/src/app/admin/usage/summary/page.tsx        可截圖的摘要
web/src/app/admin/usage/export/route.ts         CSV 下載
```

---

### Task 1: 資料庫：`web_writer` 與統計資料表

**Files:**
- Create: `supabase/migrations/0007_web_writer_usage.sql`
- Modify: `pipeline/tests/test_schema.py`

**Interfaces:**
- Produces（資料表與欄位，後續任務直接使用）：
  - `rate_limit_event(id bigserial pk, purpose text not null, key char(64) not null, created_at timestamptz not null default now())`；索引 `(purpose, key, created_at)`。
  - `visit_day(day date, visitor char(64), page_type text, views integer not null, primary key (day, visitor, page_type))`
  - `visit_month(month char(7), visitor char(64), primary key (month, visitor))`
  - `visitor_seen(visitor char(64) primary key, first_day date not null, country char(2))`
  - `usage_daily(day date, page_type text, visitors integer not null, views integer not null, primary key (day, page_type))`。`page_type = 'all'` 那一列是當日總計（不重複訪客與總瀏覽次數）。
  - `usage_monthly(month char(7) primary key, visitors integer not null)`
  - 角色 `web_writer`（`nologin`，建立方式照 `0006_web_reader.sql` 的 `do $$ … $$` 寫法）。
- 權限：`web_writer` 對上述六張表 `select, insert, update, delete`，並可使用其序列；每張表啟用 RLS，政策名 `{table}_web_writer_all`（`for all to web_writer using (true) with check (true)`）。`web_reader` 與 `anon` 對這六張表沒有任何 grant 與政策。

- [ ] **Step 1: 寫失敗的測試**（加在 `pipeline/tests/test_schema.py` 末尾）

```python
USAGE_TABLES = ("rate_limit_event", "visit_day", "visit_month", "visitor_seen", "usage_daily", "usage_monthly")
DATA_TABLES = ("source", "institution", "program", "admission_stat", "admission_requirement",
               "cost", "strength", "field", "institution_stat", "fetch_log", "cac_fetch")

def test_web_writer_can_write_usage_tables(db):
    db.execute("set local role web_writer")
    db.execute("insert into visit_day(day, visitor, page_type, views) values ('2026-12-01', repeat('a',64), 'home', 1)")
    db.execute("insert into rate_limit_event(purpose, key) values ('login_fail', repeat('b',64))")
    for t in USAGE_TABLES:
        db.execute(f"select count(*) from {t}")
        db.execute(f"delete from {t}")

@pytest.mark.parametrize("table", DATA_TABLES)
def test_web_writer_cannot_write_data_tables(db, table):
    db.execute("set local role web_writer")
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        db.execute(f"delete from {table}")

@pytest.mark.parametrize("table", USAGE_TABLES)
def test_web_reader_cannot_read_usage_tables(db, table):
    db.execute("set local role web_reader")
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        db.execute(f"select count(*) from {table}")

def test_web_writer_is_not_privileged(db):
    row = db.execute("select rolsuper, rolbypassrls, rolcanlogin from pg_roles where rolname='web_writer'").fetchone()
    assert row == (False, False, False)
```

同時把既有 `test_anon_read_policies` 的排除集合改為 `{"fetch_log", "cac_fetch", *USAGE_TABLES}`（`USAGE_TABLES` 移到檔案上方），並新增：

```python
def test_usage_tables_only_have_writer_policy(db):
    for t in USAGE_TABLES:
        rows = db.execute("select policyname, cmd, roles from pg_policies where tablename=%s", (t,)).fetchall()
        assert rows == [(f"{t}_web_writer_all", "ALL", ["web_writer"])], t
```

- [ ] **Step 2: 確認失敗** — Run: `cd pipeline && uv run pytest tests/test_schema.py -q`；Expected: 新測試 FAIL（relation / role does not exist）。
- [ ] **Step 3: 寫 `0007_web_writer_usage.sql`**，內容依 Interfaces。檔頭註解說明用途與「正式環境由擁有者設密碼並開啟登入」。
- [ ] **Step 4: 確認通過** — Run: `cd pipeline && uv run pytest -q`；Expected: 全部 PASS。
- [ ] **Step 5: Commit** — `git add supabase/migrations/0007_web_writer_usage.sql pipeline/tests/test_schema.py && git commit -m "feat(db): web_writer role and usage tables"`

---

### Task 2: 寫入連線與伺服器端小工具

**Files:**
- Create: `web/src/db/write-client.ts`、`web/src/lib/server/secret.ts`、`web/src/lib/server/taipei-time.ts`、`web/src/lib/server/client-info.ts`、`web/src/lib/server/rate-limit.ts`
- Test: 各檔同名的 `.test.ts`（`write-client` 不另寫測試，由後續任務涵蓋）
- Modify: `web/tests/setup-db.ts`、`web/src/db/schema.ts`、`web/src/db/schema.test.ts`

**Interfaces:**
- Produces:
  - `getWriteSql(): Sql | null`（`write-client.ts`，`import 'server-only'`）— `DATABASE_WRITE_URL` 未設定回 `null`；連線選項同 `client.ts`（`prepare: false, max: 3, idle_timeout: 20`），延遲建立、只建一次。
  - `getAppSecret(): string | null` — 未設定或短於 16 字元回 `null`。
  - `hmacHex(secret: string, parts: string[]): string` — HMAC-SHA256，`parts` 以 `\n` 相接，回 64 字元小寫十六進位。
  - `taipeiDay(d: Date): string`（`'YYYY-MM-DD'`）、`taipeiMonth(d: Date): string`（`'YYYY-MM'`）、`addDays(day: string, n: number): string`。
  - `clientInfo(h: Headers): { ip: string | null; ua: string; country: string | null }` — `ip` 取 `x-forwarded-for` 第一段去空白，沒有則 `x-real-ip`，都沒有為 `null`；`country` 取 `x-vercel-ip-country`，只接受兩個大寫字母，否則 `null`；`ua` 截到 300 字元。
  - `rateLimitHit(sql: Sql, purpose: string, key: string, now: Date): Promise<void>`、`rateLimitCount(sql: Sql, purpose: string, key: string, since: Date): Promise<number>`、`rateLimitPrune(sql: Sql, now: Date): Promise<void>`（刪除 2 天前的紀錄）。
- `tests/setup-db.ts` 加上：`process.env.DATABASE_WRITE_URL ??= process.env.DATABASE_URL`、`process.env.APP_SECRET ??= 'test-secret-0123456789abcdef'`、`process.env.ADMIN_PASSWORD ??= 'test-admin-password'`（測試專用值，並沿用既有的 `_test` 資料庫名檢查）。
- `schema.ts` 加上六張新表的 Drizzle 定義（camelCase 欄位名），`schema.test.ts` 的預期表名清單同步加入。

- [ ] **Step 1: 寫失敗的測試**

```ts
// taipei-time.test.ts
test('day rolls over at 16:00 UTC', () => {
  expect(taipeiDay(new Date('2026-12-01T15:59:59Z'))).toBe('2026-12-01')
  expect(taipeiDay(new Date('2026-12-01T16:00:00Z'))).toBe('2026-12-02')
  expect(taipeiMonth(new Date('2026-12-31T16:00:00Z'))).toBe('2027-01')
  expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
})
// client-info.test.ts
test('ip: first of x-forwarded-for, else x-real-ip, else null', () => {
  expect(clientInfo(new Headers({ 'x-forwarded-for': ' 1.2.3.4 , 10.0.0.1' })).ip).toBe('1.2.3.4')
  expect(clientInfo(new Headers({ 'x-real-ip': '2001:db8::1' })).ip).toBe('2001:db8::1')
  expect(clientInfo(new Headers()).ip).toBeNull()
})
test('country: only two capital letters', () => {
  expect(clientInfo(new Headers({ 'x-vercel-ip-country': 'TW' })).country).toBe('TW')
  expect(clientInfo(new Headers({ 'x-vercel-ip-country': 'tw1' })).country).toBeNull()
})
// secret.test.ts
test('hmacHex is stable, 64 hex chars, and separator-safe', () => {
  expect(hmacHex('k', ['a', 'b'])).toMatch(/^[0-9a-f]{64}$/)
  expect(hmacHex('k', ['a', 'b'])).toBe(hmacHex('k', ['a', 'b']))
  expect(hmacHex('k', ['ab', ''])).not.toBe(hmacHex('k', ['a', 'b']))
})
test('getAppSecret rejects missing and short values', () => { /* 設 process.env 後各驗一次，結束還原 */ })
// rate-limit.test.ts（@vitest-environment node，用 getWriteSql()，每個測試前清空 rate_limit_event）
test('counts only hits for the same purpose and key since the given time', async () => {
  await rateLimitHit(sql, 'login_fail', K1, new Date('2026-12-01T00:00:00Z'))
  await rateLimitHit(sql, 'login_fail', K1, new Date('2026-12-01T00:10:00Z'))
  await rateLimitHit(sql, 'login_fail', K2, new Date('2026-12-01T00:10:00Z'))
  expect(await rateLimitCount(sql, 'login_fail', K1, new Date('2026-12-01T00:05:00Z'))).toBe(1)
  expect(await rateLimitCount(sql, 'submit', K1, new Date('2026-11-30T00:00:00Z'))).toBe(0)
})
```

- [ ] **Step 2: 確認失敗** — Run: `cd web && npm run test:db-setup && npm test -- src/lib/server`；Expected: FAIL（模組不存在）。
- [ ] **Step 3: 實作**上述各檔。`taipeiDay` 用 `Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei' })`。`rateLimitHit` 以傳入的 `now` 寫入 `created_at`（測試可控時間）。
- [ ] **Step 4: 確認通過** — Run: `cd web && npm test && npm run lint && npm run typecheck`；Expected: 全部 PASS。
- [ ] **Step 5: Commit** — `git add web && git commit -m "feat(web): write connection and server helpers"`

---

### Task 3: 記錄造訪、彙總、`/api/visit`、VisitBeacon

**Files:**
- Create: `web/src/lib/usage/page-type.ts`、`bots.ts`、`record.ts`、`rollup.ts`（各附 `.test.ts`）、`web/src/app/api/visit/route.ts`、`web/src/app/api/visit/route.test.ts`、`web/src/components/VisitBeacon.tsx`
- Modify: `web/src/app/[locale]/layout.tsx`

**Interfaces:**
- Consumes: Task 2 的 `getWriteSql`、`getAppSecret`、`hmacHex`、`taipeiDay`、`taipeiMonth`、`addDays`、`clientInfo`。
- Produces:
  - `type PageType = 'home' | 'explore' | 'school' | 'program' | 'compare' | 'profile' | 'results' | 'cases' | 'case_new' | 'about' | 'other'`
  - `pageTypeOf(pathname: string): PageType | null` — 去掉 `/zh`、`/en` 前綴後判斷；`/admin…`、`/api…`、沒有語言前綴的路徑回 `null`；`/cases/new` 是 `case_new`，其餘 `/cases…`（含 `/cases/manage/…`）是 `cases`；不認得的是 `other`。
  - `isBot(ua: string): boolean` — 空字串為 `true`；不分大小寫比對 `bot|crawl|spider|slurp|preview|monitor|headless|lighthouse|curl|wget|python|httpclient|scrapy`。
  - `recordVisit(sql: Sql, v: { ip: string; ua: string; country: string | null; pageType: PageType; now: Date; secret: string }): Promise<void>`
  - `rollupUsage(sql: Sql, now: Date): Promise<void>`
- 代碼算法（三者都不含原始 IP）：
  - 當日：`hmacHex(secret, ['day', taipeiDay(now), ip, ua])`
  - 當月：`hmacHex(secret, ['month', taipeiMonth(now), ip, ua])`
  - 長期：`hmacHex(secret, ['ever', ip, ua])`
- `recordVisit` 在一個交易內：`visit_day` upsert（衝突時 `views = views + 1`）；`visit_month`、`visitor_seen` `on conflict do nothing`（`visitor_seen.first_day` 為當日，`country` 為傳入值）。
- `rollupUsage`：對 `visit_day` 中所有 `day < 今天` 的日期，寫入 `usage_daily`（各 `page_type` 一列：`visitors = count(distinct visitor)`、`views = sum(views)`；另寫 `page_type = 'all'` 一列：`visitors` 為該日全部頁面的 `count(distinct visitor)`）後刪除那些 `visit_day` 列；對 `visit_month` 中所有 `month < 本月` 的月份寫入 `usage_monthly` 後刪除。`on conflict do nothing`，可重複執行、可並行（同一交易內先 `pg_advisory_xact_lock(4207)`）。
- `POST /api/visit`：本體 JSON `{ path: string }`。依序：`pageTypeOf(path)` 為 `null` → 204；`isBot(ua)` → 204；`ip` 為 `null` → 204；`getWriteSql()` 或 `getAppSecret()` 為 `null` → 204；否則 `recordVisit`，並以約 1/50 機率順便呼叫 `rollupUsage`。任何例外都吞掉並回 204（`console.error` 記錄，訊息不得含 IP 或 UA）。回應一律 `204`、`Cache-Control: no-store`。本體超過 1 KB 或不是合法 JSON → 204。
- `VisitBeacon`（`'use client'`）：`usePathname()` 變動時 `navigator.sendBeacon('/api/visit', new Blob([JSON.stringify({ path })], { type: 'application/json' }))`；沒有 `sendBeacon` 時用 `fetch(..., { keepalive: true })`。同一路徑在 React 開發模式重複執行 effect 時只送一次（用 ref 記上次送出的路徑）。不讀寫 cookie 或本機儲存。掛在 `[locale]/layout.tsx` 的 `<body>` 內、包在 `<Suspense fallback={null}>`。

- [ ] **Step 1: 寫失敗的測試**

```ts
// page-type.test.ts
test.each([
  ['/zh', 'home'], ['/en/explore', 'explore'], ['/zh/schools/12', 'school'], ['/zh/programs/101', 'program'],
  ['/zh/cases', 'cases'], ['/zh/cases/5', 'cases'], ['/zh/cases/new', 'case_new'], ['/zh/cases/manage/abc', 'cases'],
  ['/zh/whatever', 'other'], ['/admin', null], ['/admin/usage', null], ['/api/visit', null], ['/', null],
])('%s → %s', (p, expected) => expect(pageTypeOf(p)).toBe(expected))

// bots.test.ts
test('bots and empty UA are excluded; a normal browser is not', () => {
  expect(isBot('')).toBe(true)
  expect(isBot('Mozilla/5.0 (compatible; Googlebot/2.1)')).toBe(true)
  expect(isBot('Mozilla/5.0 (Macintosh) AppleWebKit/537.36 Chrome/130 Safari/537.36')).toBe(false)
})

// record.test.ts（每個測試前清空六張表；V = { ip:'1.2.3.4', ua:'UA1', country:'TW', pageType:'home', secret:S }）
test('50 reloads: one visitor, 50 views, one lifetime visitor', async () => {
  for (let i = 0; i < 50; i++) await recordVisit(sql, { ...V, now: new Date('2026-12-01T02:00:00Z') })
  expect(await one`select count(*)::int n, sum(views)::int v from visit_day`).toEqual({ n: 1, v: 50 })
  expect(await one`select count(*)::int n from visitor_seen`).toEqual({ n: 1 })
})
test('same browser on both sides of Taipei midnight counts once per day, once ever', async () => {
  await recordVisit(sql, { ...V, now: new Date('2026-12-01T15:59:59Z') })
  await recordVisit(sql, { ...V, now: new Date('2026-12-01T16:00:00Z') })
  expect(await one`select count(distinct day)::int n from visit_day`).toEqual({ n: 2 })
  expect(await one`select count(*)::int n, min(first_day)::text d from visitor_seen`).toEqual({ n: 1, d: '2026-12-01' })
})
test('no raw ip or ua is stored anywhere', async () => {
  await recordVisit(sql, { ...V, now: new Date('2026-12-01T02:00:00Z') })
  for (const t of ['visit_day', 'visit_month', 'visitor_seen']) {
    const dump = JSON.stringify(await sql.unsafe(`select * from ${t}`))
    expect(dump).not.toContain('1.2.3.4'); expect(dump).not.toContain('UA1')
  }
})

// rollup.test.ts
test('past days roll up into usage_daily with an all row; today stays', async () => {
  // 12/01：訪客 A 看 home 兩次、school 一次；訪客 B 看 home 一次。12/02：訪客 A 看 home 一次。
  await rollupUsage(sql, new Date('2026-12-02T03:00:00Z'))
  expect(await rows`select page_type, visitors, views from usage_daily where day='2026-12-01' order by page_type`).toEqual([
    { page_type: 'all', visitors: 2, views: 4 },
    { page_type: 'home', visitors: 2, views: 3 },
    { page_type: 'school', visitors: 1, views: 1 },
  ])
  expect(await one`select count(*)::int n from visit_day where day='2026-12-01'`).toEqual({ n: 0 })
  expect(await one`select count(*)::int n from visit_day where day='2026-12-02'`).toEqual({ n: 1 })
})
test('running twice changes nothing', async () => { /* 再跑一次，usage_daily 內容相同 */ })
test('past months roll up into usage_monthly; visitor_seen is never deleted', async () => { /* now = 2027-01-02 */ })

// route.test.ts（直接呼叫匯出的 POST，傳 new Request）
const req = (path: unknown, headers: Record<string, string> = {}) =>
  new Request('http://x/api/visit', { method: 'POST', body: JSON.stringify({ path }),
    headers: { 'content-type': 'application/json', 'user-agent': 'Mozilla/5.0 Chrome/130', 'x-forwarded-for': '1.2.3.4', ...headers } })
test('counts a normal page view', async () => {
  expect((await POST(req('/zh/explore'))).status).toBe(204)
  expect(await one`select count(*)::int n from visit_day`).toEqual({ n: 1 })
})
test.each([
  ['admin path', req('/admin/usage')],
  ['bot', req('/zh', { 'user-agent': 'Googlebot' })],
  ['no ip', new Request('http://x/api/visit', { method: 'POST', body: '{"path":"/zh"}', headers: { 'user-agent': 'Mozilla/5.0 Chrome/130' } })],
  ['bad json', new Request('http://x/api/visit', { method: 'POST', body: 'nope', headers: { 'x-forwarded-for': '1.2.3.4', 'user-agent': 'Mozilla/5.0 Chrome/130' } })],
])('%s: 204 and nothing written', async (_n, r) => {
  expect((await POST(r)).status).toBe(204)
  expect(await one`select count(*)::int n from visit_day`).toEqual({ n: 0 })
})
test('missing APP_SECRET: 204 and nothing written', async () => { /* 暫時刪除 process.env.APP_SECRET */ })
test('database error: still 204', async () => { /* 用 vi.spyOn 讓 recordVisit 丟出錯誤 */ })
```

- [ ] **Step 2: 確認失敗** — Run: `cd web && npm test -- src/lib/usage src/app/api/visit`；Expected: FAIL。
- [ ] **Step 3: 實作**各檔與 `VisitBeacon`，並掛進版面。
- [ ] **Step 4: 確認通過** — Run: `cd web && npm test && npm run lint && npm run typecheck`；Expected: PASS。
- [ ] **Step 5: 端對端測試**（`web/e2e/usage.spec.ts`）：

```ts
test('navigating sends one beacon per page', async ({ page }) => {
  const paths: string[] = []
  await page.route('**/api/visit', async (route) => { paths.push(route.request().postDataJSON().path); await route.fulfill({ status: 204 }) })
  await page.goto('/zh'); await page.getByRole('link', { name: '探索' }).first().click()
  await expect(page).toHaveURL(/\/zh\/explore/)
  await expect.poll(() => paths).toEqual(['/zh', '/zh/explore'])
})
```

Run: `cd web && export DATABASE_URL=postgresql://localhost/collegedata_web_test && npm run build && E2E_PORT=3107 npm run test:e2e`；Expected: 全部 PASS（含既有 e2e）。
- [ ] **Step 6: Commit** — `git add web && git commit -m "feat(web): record visits without cookies or stored IPs"`

---

### Task 4: 後台登入

**Files:**
- Create: `web/src/lib/admin/password.ts`、`session.ts`、`guard.ts`（前兩者附 `.test.ts`）、`web/src/app/admin/layout.tsx`、`web/src/app/admin/login/page.tsx`、`web/src/app/admin/actions.ts`、`web/src/app/admin/page.tsx`
- Modify: `web/src/proxy.ts`、`web/src/app/robots.ts`
- Test: `web/e2e/admin.spec.ts`

**Interfaces:**
- Consumes: Task 2 的 `getWriteSql`、`getAppSecret`、`hmacHex`、`taipeiDay`、`clientInfo`、`rateLimitHit`、`rateLimitCount`。
- Produces:
  - `checkPassword(input: string): boolean` — `ADMIN_PASSWORD` 未設定或為空字串一律 `false`；比較兩者的 SHA-256 摘要，用 `crypto.timingSafeEqual`。
  - `SESSION_COOKIE = 'admin_session'`、`SESSION_HOURS = 12`
  - `createSessionToken(secret: string, now: Date): string` — 格式 `${expiresAtMs}.${hmacHex(secret, ['admin', String(expiresAtMs)])}`。
  - `verifySessionToken(secret: string, token: string | undefined, now: Date): boolean` — 格式不符、簽章不符（固定時間比較）、已過期都回 `false`。
  - `isAdmin(): Promise<boolean>`、`requireAdmin(): Promise<void>`（未登入 `redirect('/admin/login')`）— 4b 也用這兩個。
  - Server Actions：`loginAction(_prev: { error: string | null }, formData: FormData): Promise<{ error: string | null }>`、`logoutAction(): Promise<void>`。
- 登入規則：來源代碼 `hmacHex(secret, ['login', taipeiDay(now), ip ?? 'unknown'])`；過去 15 分鐘內 `login_fail` 達 5 次即拒絕並顯示「嘗試次數過多，請 15 分鐘後再試」，此時不比對密碼；密碼錯誤記一筆 `login_fail` 並顯示「密碼錯誤」；`getAppSecret()` 或 `getWriteSql()` 為 `null` 時顯示「後台尚未設定」且不能登入。
- cookie：`httpOnly`、`secure`（`NODE_ENV === 'production'` 時）、`sameSite: 'strict'`、`path: '/admin'`、`maxAge` 12 小時。
- `/admin/layout.tsx`：自帶 `<html lang="zh-Hant-TW">` 與 `<body>`，匯入 `../globals.css`，`metadata.robots = { index: false, follow: false }`；已登入時顯示頁籤（使用統計；4b 會加案例管理）與登出按鈕。版面本身不做驗證導向（登入頁也用它）；每個頁面與每個 action 自己呼叫 `requireAdmin()`。
- `/admin/page.tsx`：`requireAdmin()` 後 `redirect('/admin/usage')`。
- `proxy.ts`：`matcher` 改為 `['/((?!api|admin|_next/static|_next/image|.*\\..*).*)']`。
- `robots.ts`：`rules` 加 `disallow: ['/admin']`。

- [ ] **Step 1: 寫失敗的測試**

```ts
// password.test.ts
test('matches only the configured password; empty or unset never matches', () => {
  process.env.ADMIN_PASSWORD = 'pw-one'
  expect(checkPassword('pw-one')).toBe(true); expect(checkPassword('pw-onE')).toBe(false); expect(checkPassword('')).toBe(false)
  process.env.ADMIN_PASSWORD = ''; expect(checkPassword('')).toBe(false)
  delete process.env.ADMIN_PASSWORD; expect(checkPassword('')).toBe(false); expect(checkPassword('undefined')).toBe(false)
})
// session.test.ts
const t0 = new Date('2026-12-01T00:00:00Z')
test('valid for 12 hours, then expires', () => {
  const tok = createSessionToken('s', t0)
  expect(verifySessionToken('s', tok, new Date('2026-12-01T11:59:00Z'))).toBe(true)
  expect(verifySessionToken('s', tok, new Date('2026-12-01T12:00:01Z'))).toBe(false)
})
test('tampered, foreign-secret, malformed and missing tokens are rejected', () => {
  const tok = createSessionToken('s', t0); const [exp, sig] = tok.split('.')
  expect(verifySessionToken('s', `${Number(exp) + 1}.${sig}`, t0)).toBe(false)
  expect(verifySessionToken('other', tok, t0)).toBe(false)
  for (const bad of [undefined, '', 'abc', '.', `${exp}.`, `${exp}.zz`]) expect(verifySessionToken('s', bad, t0)).toBe(false)
})
```

```ts
// e2e/admin.spec.ts — playwright.config.ts 的 webServer 加 env：
//   DATABASE_WRITE_URL（預設同 DATABASE_URL）、APP_SECRET、ADMIN_PASSWORD（測試值，與 tests/setup-db.ts 相同）
test('unauthenticated /admin goes to login; wrong password is refused; right password gets in; logout works', async ({ page }) => {
  await page.goto('/admin'); await expect(page).toHaveURL(/\/admin\/login/)
  await page.getByLabel('管理密碼').fill('wrong'); await page.getByRole('button', { name: '登入' }).click()
  await expect(page.getByText('密碼錯誤')).toBeVisible()
  await page.getByLabel('管理密碼').fill(process.env.ADMIN_PASSWORD ?? 'test-admin-password'); await page.getByRole('button', { name: '登入' }).click()
  await expect(page).toHaveURL(/\/admin\/usage/)
  await page.getByRole('button', { name: '登出' }).click(); await expect(page).toHaveURL(/\/admin\/login/)
  await page.goto('/admin/usage'); await expect(page).toHaveURL(/\/admin\/login/)
})
test('admin is noindex and disallowed in robots.txt', async ({ page, request }) => {
  await page.goto('/admin/login')
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/)
  expect(await (await request.get('/robots.txt')).text()).toContain('Disallow: /admin')
})
```

登入鎖定另寫一個 Vitest 測試（`web/src/app/admin/actions.test.ts`）：以 `vi.mock('next/headers')` 提供假的 `headers()`／`cookies()`，連續 5 次錯誤密碼後，第 6 次即使密碼正確也回 `{ error: '嘗試次數過多，請 15 分鐘後再試' }` 且沒有設定 cookie。

- [ ] **Step 2: 確認失敗** — Run: `cd web && npm test -- src/lib/admin src/app/admin`；Expected: FAIL。
- [ ] **Step 3: 實作**（此時 `/admin/usage` 先放一個只呼叫 `requireAdmin()` 並顯示標題「使用統計」的頁面，Task 5 補內容）。
- [ ] **Step 4: 確認通過** — Run: `cd web && npm test && npm run lint && npm run typecheck && npm run build && E2E_PORT=3107 npm run test:e2e`；Expected: PASS。另確認 `/zh` 等既有頁面的 e2e 未受 `proxy.ts` 改動影響。
- [ ] **Step 5: Commit** — `git add web && git commit -m "feat(web): password-protected admin area"`

---

### Task 5: 後台使用統計、匯出、摘要；關於頁說明

**Files:**
- Create: `web/src/lib/usage/stats.ts`、`stats.test.ts`、`web/src/app/admin/usage/summary/page.tsx`、`web/src/app/admin/usage/export/route.ts`
- Modify: `web/src/app/admin/usage/page.tsx`、`web/src/app/[locale]/about/page.tsx`、`web/src/i18n/zh.json`、`web/src/i18n/en.json`、`web/e2e/admin.spec.ts`

**Interfaces:**
- Consumes: Task 3 的資料表與 `rollupUsage`；Task 4 的 `requireAdmin`、`isAdmin`。
- Produces:

```ts
export type UsageStats = {
  since: string | null                       // 統計起始日（visitor_seen 最早的 first_day），尚無資料為 null
  lifetime: { visitors: number; visits: number; views: number; countries: number }
  today: { visitors: number; views: number }
  yesterday: { visitors: number; views: number }
  last7: { visits: number; views: number }   // 含今天的 7 天
  last30: { visits: number; views: number }
  daily: { day: string; visitors: number; views: number }[]      // 近 30 天，舊到新，沒有資料的日子補 0
  allDaily: { day: string; visitors: number; views: number }[]   // 自 since 起到今天的每一天，舊到新，補 0（CSV 用）
  monthly: { month: string; visitors: number; views: number }[]  // 全部月份，舊到新，含本月
  pages: { pageType: string; views: number }[]                   // 近 30 天，前 10，不含 'all'
  countries: { country: string | null; visitors: number }[]      // 累計，多到少
  visitorRows: number                                            // visitor_seen 列數
}
export async function getUsageStats(sql: Sql, now: Date): Promise<UsageStats>
export function usageCsv(s: UsageStats): string
```

- 定義：`lifetime.visitors` = `visitor_seen` 列數；`lifetime.visits` = `usage_daily` 中 `page_type='all'` 的 `visitors` 總和＋今天的不重複訪客；`lifetime.views` 同理用 `views`；`countries` 不計 `null`。今天與本月的數字直接由 `visit_day`／`visit_month` 即時算。`getUsageStats` 開頭先呼叫 `rollupUsage(sql, now)`。
- `usageCsv`：UTF-8 加 BOM（Excel 才不會亂碼），四個區段各有一行標題，依序為 `summary`（since、各項累計）、`daily`（`day,visitors,views`，取 `allDaily`，是全部歷史而非只有 30 天）、`monthly`、`countries`。
- `/admin/usage`：最上方四個大數字（累計不重複訪客、累計造訪人次、累計瀏覽次數、國家／地區數）與「自 {since} 起統計」；今天、昨天、近 7 天、近 30 天；近 30 天每日長條圖（inline SVG，每根有 `<title>` 顯示日期與數字）並附同資料的表格；每月表格；頁面類型前 10；國家表格；`visitorRows >= 100000` 時顯示提示；頁尾一段算法說明與「這是近似值」的原因（spec 5.6）；「下載 CSV」與「摘要畫面」連結。
- `/admin/usage/summary`：只有網站名稱、統計期間、四個累計數字、累計投稿數（4b 完成前不顯示這一項）、三行算法說明。列印樣式下不顯示頁籤與按鈕。
- `/admin/usage/export`：`GET`，未登入回 401；回 `text/csv; charset=utf-8`、`Content-Disposition: attachment; filename="usage-YYYY-MM-DD.csv"`、`Cache-Control: no-store`。
- 關於頁新增一節（`about.usageTitle`、`about.usageBody`）：說明本站統計每日與累計訪客數、不使用 cookie、不儲存 IP、會長期保存一個無法還原成 IP 的代碼。

- [ ] **Step 1: 寫失敗的測試**（`stats.test.ts`；先塞資料：`usage_daily` 的 `all` 列為 11/29 訪客 1、瀏覽 2，11/30 訪客 2、瀏覽 6，並各有對應的 `home` 列；`usage_monthly` 有 `2026-11` 訪客 2；`visitor_seen` 3 列（first_day 11/29、11/30、12/01；國家 TW、TW、US）；`visit_day`／`visit_month` 有今天 12/01 的 2 位訪客，`home` 共 5 次瀏覽）

```ts
const now = new Date('2026-12-01T04:00:00Z')
test('lifetime adds rolled-up days and today', async () => {
  const s = await getUsageStats(sql, now)
  expect(s.since).toBe('2026-11-29')
  expect(s.lifetime).toEqual({ visitors: 3, visits: 5, views: 13, countries: 2 })
  expect(s.yesterday).toEqual({ visitors: 2, views: 6 })
  expect(s.last7).toEqual({ visits: 5, views: 13 })
  expect(s.allDaily.map((d) => d.day)).toEqual(['2026-11-29', '2026-11-30', '2026-12-01'])
  expect(s.today).toEqual({ visitors: 2, views: 5 })
})
test('daily has exactly 30 entries, oldest first, zero-filled, ending today', async () => {
  const s = await getUsageStats(sql, now)
  expect(s.daily).toHaveLength(30); expect(s.daily.at(-1)).toEqual({ day: '2026-12-01', visitors: 2, views: 5 })
  expect(s.daily[0]).toEqual({ day: '2026-11-02', visitors: 0, views: 0 })
})
test('monthly includes the current month from live data', async () => { /* 最後一筆 month === '2026-12' */ })
test('empty database: since is null and every number is 0', async () => { /* 清空後 */ })
test('csv starts with a BOM and has the four sections', () => { /* usageCsv(fixture) */ })
```

- [ ] **Step 2: 確認失敗** — Run: `cd web && npm test -- src/lib/usage/stats`；Expected: FAIL。
- [ ] **Step 3: 實作** `stats.ts`、三個後台頁面／路由、關於頁與字典。
- [ ] **Step 4: 端對端**（加進 `admin.spec.ts`）：登入後 `/admin/usage` 看得到「累計不重複訪客」；未登入 `GET /admin/usage/export` 回 401；登入後下載的內容以 `﻿` 開頭且含 `daily`；`/zh/about` 與 `/en/about` 看得到新的一節。
- [ ] **Step 5: 確認通過** — Run: `cd web && npm test && npm run lint && npm run typecheck && npm run build && E2E_PORT=3107 npm run test:e2e`；Expected: PASS。
- [ ] **Step 6: Commit** — `git add web && git commit -m "feat(web): admin usage statistics with lifetime totals and CSV export"`

---

### Task 6: 部署說明、文件更新、上線前確認

**Files:**
- Modify: `docs/deploy.md`、`README.md`、`設計文件.md`、`藍圖.md`、`web/playwright.config.ts`（若 Task 4 尚未加 env）、`.github/workflows/test.yml`

- [ ] **Step 1: `docs/deploy.md`** 的「網站（Vercel）」一節：
  - 把「網站只讀資料、不寫入」改為：公開頁面只讀；使用統計與後台透過另一個權限很窄的身分 `web_writer` 寫入。
  - 新增「寫入身分與後台」小節，逐步說明（寫給非工程師）：(1) Supabase SQL Editor 執行 `alter role web_writer with login password '<自訂強密碼>';` (2) 取得 Transaction pooler 連線字串，使用者名稱 `web_writer.<project-ref>` (3) Vercel 新增 `DATABASE_WRITE_URL`、`ADMIN_PASSWORD`、`APP_SECRET` 並重新部署 (4) 用 `openssl rand -hex 32` 產生 `APP_SECRET` 的做法 (5) **`APP_SECRET` 設定後不要更換**，否則累計人數會重複計算 (6) 開 `/admin` 用密碼登入確認。
  - 連線池拒絕 `web_writer` 時的處理（spec 6.4）：改用直接連線字串；仍不行就停下來，不得改用 `postgres` 身分。
- [ ] **Step 2: 其他文件**：`README.md` 補上本機開發可選的三個變數與「未設定時統計與後台停用」；`設計文件.md` 第 7 節「網站以唯讀角色連線」後補一句寫入角色，5.1.8 與 5.1.9 依 spec 第 8 節修改；`藍圖.md` 討論紀錄加 2026-11-30 三行（暫緩帳號、要有後台與使用統計且數字將用於申請資料、PTT／Threads／Reddit 實測結論）。
- [ ] **Step 3: CI**：`.github/workflows/test.yml` 的 web job 在 Unit tests、Build、End-to-end 三步加上 `DATABASE_WRITE_URL`（同 `DATABASE_URL`）、`APP_SECRET`、`ADMIN_PASSWORD` 的測試值。另加一步在**沒有**這三個變數時跑 `npm run build`，確認建置不依賴它們。
- [ ] **Step 4: 全部驗證** — Run: `cd pipeline && uv run pytest -q && cd ../web && npm run lint && npm run typecheck && npm test && npm run build && E2E_PORT=3107 npm run test:e2e`；Expected: 全部通過。
- [ ] **Step 5: 確認匯入邊界** — Run: `cd web && grep -rln "db/write-client" src | grep -vE "src/(lib/(usage|admin|server)|app/(api/visit|admin)|db)/"`；Expected: 沒有輸出。
- [ ] **Step 6: Commit** — `git add -A && git commit -m "docs: write role, admin and usage statistics setup"`
- [ ] **Step 7: 上線前請擁有者確認（spec 6.4，人工步驟，不可略過）**：
  1. Vercel 上 `DATABASE_URL` 的使用者名稱是 `web_reader.` 還是 `postgres.` 開頭。若是 `postgres.`，開一個 GitHub Issue 記錄，並在上線 4b 之前改回 `web_reader`。
  2. 在正式資料庫套用 `0007_web_writer_usage.sql`（做法同 `docs/deploy.md` 既有的 migration 步驟），再依新小節完成設定。
  3. 上線後開 `/admin/usage`，確認「今天」的數字在自己瀏覽幾頁後增加，並記下統計起始日。
