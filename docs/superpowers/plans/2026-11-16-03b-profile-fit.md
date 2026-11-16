# 計畫 3b：個人檔案、條件換算、適配度 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 讓學生不需登入就能填個人檔案（存在瀏覽器），網站依檔案把校系分成衝刺／適中／保底／資料不足，並在結果頁、探索卡片、學校頁、校系頁、比較表顯示適配度與原因；同時收掉 3a 留下的 M2、M8、M9。

**Architecture:** 個人檔案只存在 `localStorage`（鍵 `profile:v1`），**永遠不送到伺服器**。伺服器提供一份精簡、可快取的「適配度資料」（`GET /api/fit-data?region=tw|us`，內部呼叫 `'use cache'` 函式），瀏覽器下載後用純函式 `computeFit()` 在本機算出分級。換算用的參考資料（學測五標、學測各科級分百分比、SAT 百分位、ACT→SAT 對照）是附來源的 JSON 資料檔，放在 `web/src/lib/fit/data/`。所有分級與換算邏輯都是純函式，用 Vitest 測；頁面用 Playwright 測。

**Tech Stack:** 沿用 3a：Next.js 16.4.4（App Router、Cache Components）、React 19.3、TypeScript 5.9.3、Tailwind 4、postgres 3.4.9、Vitest 5.0.5、Playwright 1.64.1。不新增任何套件。

**Spec:** `/Users/terry/Desktop/college requirement/設計文件.md` 第 2.3、5.1.2、5.1.3、5.1.4、5.1.5（第 1、2 區塊的適配度與「你的成績 vs 門檻」）、5.1.6、5.1.10、8 節。前置文件：`docs/superpowers/plans/2026-11-02-03a-web-core.md` 末尾「留給 3b／4 的約定」、`docs/superpowers/plans/2026-11-02-03a-web-core-ledger.md` 第 153 行（M2／M8／M9）、`docs/superpowers/plans/2026-11-02-03a-next16-notes.md`（**所有 web Task 的實作者都要先讀**；有疑問以 `web/node_modules/next/dist/docs/` 原文為準）。

**分支：** `plan-3b-fit`（worktree `.claude/worktrees/plan-3b-fit`，自 `main` 55cf2fe 分出）。只在 worktree 內工作，不得切換主目錄分支。

## 已驗證的事實（2026-11-14～16，正式資料庫唯讀查詢）

- 正式資料只有台灣：61 所學校、2,444 個校系（2,426 個有 `field_code`）。美國資料要等使用者設定 `SCORECARD_API_KEY` 才會有，所以美國邏輯只能用測試資料庫驗證。
- `admission_stat` 的 `tw_apply`（篩選結果）只有 2026 年（115 學年）736 筆；`admission_requirement` 的 `tw_apply`（校系分則）有 2026 年 736 筆、2027 年（116 學年）899 筆。
- `sieve` 每步的 `subjects` 已正規化為 `國文`、`英文`、`數學A`、`數學B`、`社會`、`自然`；多科步驟為加總（例：`(數學A+自然)25`、`國英數A自49`）。`min_score` 存成字串。
- `thresholds`（檢定）的鍵是 `國文、英文、數學A、數學B、社會、自然、英聽`；值為 `頂標／前標／均標／後標／底標`、英聽為 `A／B`（另有 `null`）。
- 115 學年學測五標（大考中心 2026-02-25 公布，新聞轉述，**Task 2 必須以大考中心官方資料核對**）：國文 13/12/10/9/7、英文 13/11/8/5/3、數學A 12/10/8/5/4、數學B 11/9/5/3/2、社會 13/12/10/8/7、自然 13/12/9/7/5（依序頂、前、均、後、底標）。
- 台灣學校目前沒有學費資料（`cost` 只有美國）。

## Claude 的決定（使用者已授權 Claude 決定細節，2026-11-15）

1. **分級在瀏覽器算**：個人檔案不離開瀏覽器（隱私），伺服器只送公開的錄取資料。
2. **台灣分級**（設計文件 5.1.3 的台灣規則落地）：
   - 檢定用**最新年度**的校系分則（目前是 116 學年），五標用**最新已公布**的年度（目前是 115 學年）；年度不同時原因顯示「以 115 學年五標估計」。
   - 篩選標準用**最新一年**的篩選結果（各年步驟結構不同，不跨年平均）。
   - 未通過任一檢定 → 衝刺（原因：未達檢定）。通過檢定後，對每個篩選步驟算「學生該步科目級分加總 − 最低級分」：任一 < 0 → 衝刺；最小值 0～2 → 適中；≥ 3 → 保底。
   - 沒有篩選結果、但檢定全通過 → 資料不足（原因：尚無篩選結果）。
   - 校系需要某科、學生沒填 → 資料不足（原因：缺該科級分）。`min_score` 為空的步驟略過；步驟含無法辨識的科目 → 資料不足。
3. **美國制度學生看台灣校系一律「資料不足（需學測各科級分）」**：真實資料幾乎每個校系都有單科檢定與單科篩選，設計文件允許的「只比總級分類門檻」在實務上沒有可比對的對象。這是對設計文件 5.1.4 第二點的簡化，會寫進設計文件。
4. **美國分級**：學生 SAT（或換算值）與學校 SAT 總分區間比，區間取最近三年（最多 3 年）的 p25、p75 各自平均。低於 p25 → 衝刺；p25～p75 → 適中；高於 p75 → 保底。學校沒有 SAT 區間 → 資料不足。
   - 學生的 SAT 來源依序：自填 SAT（兩科都要有）→ ACT 換算（官方對照表，標示近似）→ 學測換算（百分位，標示近似）。只有 GPA → 資料不足（原因：Scorecard 沒有 GPA 資料，需 SAT 或 ACT）。
5. **學測 → SAT 換算**：每科級分換成百分位（大考中心「各科級分人數百分比累計表」，取該級分區間中點），**至少 3 科**才換算，取平均百分位，再用 SAT 總分百分位表反查 SAT（線性內插，四捨五入到 10，夾在 400–1600）。一律標示「近似換算」並顯示原始級分。
6. **修正分數只影響同一級內排序，絕不改變級別**：
   - 學校研究強項（OpenAlex 前 3 大領域）與學生興趣科系相符 → +0.5。
   - 學費已知（只有美國）：學費 ≤ 預算 → +0.5；> 預算 → −0.5。學費取法：學生住美國且州與學校同州 → `local`，否則 `out_of_state`（國際生沿用計畫 2 的約定，以州外學費代替）。預算為台幣時以固定匯率 1 USD = 32 TWD 換算，並標示「以固定匯率估算」。
   - 實戰項目與經驗：**第一版只儲存與顯示，不加分**（都是自由文字，無法可靠對應學校強項；硬給分數會製造假精確，違反反目標）。
   - 排序分數：台灣 = 最小篩選差距 ÷ 3；美國 = (學生 SAT − 區間中點) ÷ max(p75 − p25, 10)；再加修正分數。
7. **結果頁範圍**：依地區選擇器（`?region=`，沒有時讀 cookie `region`，預設 `all`）與興趣科系（沒選科系時：台灣列全部校系，美國只列整校 `code='all'`）。每欄先顯示 20 筆，「顯示更多」每次加 20。資料不足的校系收在最下方，預設收合、顯示筆數。
8. **探索卡片**顯示學校層級摘要：該校符合興趣科系的校系各級筆數（例：「衝刺 2・適中 1」）；學校頁摘要也用同一個摘要。校系頁標題與比較表顯示單一校系的分級。
9. **3a 殘留**：M2 用上述元件補上 4 個插槽；M8 比較表美國「錄取要求」改取最近一個**有 SAT 或 ACT 資料**的年度；M9 探索卡片的「符合的校系」改成連到校系頁的連結。

## Global Constraints

- 沿用 3a 計畫的 Global Constraints 全部條目（來源標示、只讀資料庫、名稱不翻譯、雙語字典鍵值一致、Next.js 16 規則、手機寬度 360px、零成本、版本固定、測試資料庫 `collegedata_web_test`）。
- 個人檔案只存在 `localStorage` 鍵 `profile:v1`；不得出現在任何網址參數、請求內容、伺服器記錄或 cookie 中。
- Client Component 不得 import `src/db/*`、`src/lib/queries/*`、`src/lib/data.ts`；`src/lib/profile/*` 與 `src/lib/fit/*`（`fit-data` 查詢除外，見 Task 4）必須能在瀏覽器執行（不得 import `server-only`）。
- 換算結果一律標示「近似換算」並同時顯示原始分數（設計文件 2.3 反目標、5.1.4）。
- 每個適配度標籤旁都能看到所依據資料的來源與年度（設計文件 5.1.10）；換算用參考資料的來源列在關於頁。
- 沒有個人檔案時，任何頁面都不渲染適配度元件的內容（伺服器端與第一次客戶端渲染都輸出空內容，避免 hydration 不一致）。
- 介面用詞：衝刺／適中／保底／資料不足；英文 Reach／Match／Safety／Not enough data。
- Commit 訊息結尾加：
  ```
  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_01RVkQ7RXzynNss4VCirHDbA
  ```

## Review Focus

1. `localStorage` 裡的檔案損壞或過時（不是 JSON、型別錯、級分 16、SAT 1650、陣列塞了 500 筆）：當成空檔案或夾限，頁面不得當掉。（Task 1 測試）
2. 校系資料不完整（篩選步驟 `min_score` 為空、科目名稱無法辨識、只有檢定沒有篩選、`thresholds` 全為 null）：給「資料不足」或略過該步，不得拋錯。（Task 3 測試）
3. 學生只填部分科目（例如只填 2 科）：台灣校系缺科時顯示缺哪一科；學測換 SAT 少於 3 科時不換算。（Task 2、3 測試）
4. 沒有個人檔案：所有頁面不顯示適配度，結果頁顯示「先填個人檔案」的入口；不得出現 hydration 警告。（Task 5、7 的 e2e）
5. 適配度資料下載失敗（500、斷線）：標籤不顯示、結果頁顯示錯誤訊息與重試，不得空白或當掉。（Task 5 測試）

---

### Task 1: 個人檔案結構與本機儲存

**Files:**
- Create: `web/src/lib/profile/schema.ts`、`web/src/lib/profile/store.ts`
- Test: `web/src/lib/profile/schema.test.ts`、`web/src/lib/profile/store.test.ts`

**Interfaces:**
- Produces（`schema.ts`，不得 import 任何伺服器模組）：
  ```ts
  export const PROFILE_KEY = 'profile:v1'
  export const GSAT_SUBJECTS = ['國文', '英文', '數學A', '數學B', '社會', '自然'] as const
  export type GsatSubject = (typeof GSAT_SUBJECTS)[number]
  export type ListeningLevel = 'A' | 'B' | 'C' | 'F'
  export type Grades =
    | { system: 'tw_gsat'; gsat: Partial<Record<GsatSubject, number>>; listening: ListeningLevel | null }
    | { system: 'us'; gpa: number | null; sat: { rw: number; math: number } | null; act: number | null }
  export type ProjectType = 'competition' | 'project' | 'portfolio' | 'research'
  export type ExperienceType = 'club' | 'volunteer' | 'internship' | 'leadership' | 'other'
  export type Profile = {
    version: 1
    grades: Grades | null
    fields: string[]
    budget: { amount: number; currency: 'TWD' | 'USD' } | null
    residence: { country: 'TW' | 'US' | 'other'; usState: string | null }
    projects: { type: ProjectType; name: string; summary: string; year: number | null }[]
    experiences: { type: ExperienceType; name: string; summary: string; duration: string }[]
    updatedAt: string
  }
  export const LIMITS = { items: 20, name: 100, summary: 500, duration: 50, fields: 19 }
  export function emptyProfile(): Profile
  export function parseProfile(raw: unknown): Profile | null
  ```
  `parseProfile` 規則：`version !== 1` 或不是物件 → `null`。其餘欄位逐一驗證，**單一欄位錯誤只丟掉該欄位**（不丟整份）：級分取整數 0–15，超出範圍的科目丟掉；GPA 0–4.0；SAT 每科 200–800 且為 10 的倍數，兩科都合法才保留 `sat`；ACT 1–36 整數；英聽只收 `A/B/C/F`；`fields` 只留字串、去重、最多 `LIMITS.fields` 個；預算金額 > 0 且有限；`usState` 只在 `country === 'US'` 時保留，須為 2 個大寫英文字母；`projects`／`experiences` 只留型別合法的項目、字串截斷到上限、最多 `LIMITS.items` 筆；`year` 為 1990–2100 整數，否則 `null`。
- Produces（`store.ts`，`'use client'` 不需要，但只在瀏覽器呼叫）：
  ```ts
  export const PROFILE_EVENT = 'profile'
  export function readProfile(): Profile | null          // JSON 解析失敗或 storage 不可用 → null
  export function writeProfile(p: Profile): void          // 寫入時更新 updatedAt，發出 PROFILE_EVENT
  export function clearProfile(): void
  export function subscribeProfile(cb: () => void): () => void  // 監聽 'storage' 與 PROFILE_EVENT
  export function snapshotProfile(): string               // localStorage 原始字串（無則 ''），供 useSyncExternalStore
  ```
  模式比照 `web/src/lib/local-lists.ts`（try/catch 包住所有 storage 存取）。

- [ ] **Step 1: 寫失敗測試** — `schema.test.ts`：
  ```ts
  test('rejects non-objects and wrong version', () => {
    expect(parseProfile('x')).toBeNull(); expect(parseProfile({ ...emptyProfile(), version: 2 })).toBeNull()
  })
  test('drops out-of-range grades but keeps the rest', () => {
    const p = parseProfile({ ...emptyProfile(), grades: { system: 'tw_gsat', gsat: { 國文: 16, 英文: 13, 數學A: 12.5, 自然: -1 }, listening: 'Z' } })!
    expect(p.grades).toEqual({ system: 'tw_gsat', gsat: { 英文: 13 }, listening: null })
  })
  test('SAT needs both sections on the 10-point grid', () => {
    const us = (sat: unknown) => parseProfile({ ...emptyProfile(), grades: { system: 'us', gpa: 3.9, sat, act: 37 } })!.grades
    expect(us({ rw: 700, math: 805 })).toEqual({ system: 'us', gpa: 3.9, sat: null, act: null })
    expect(us({ rw: 700, math: 790 })).toMatchObject({ sat: { rw: 700, math: 790 } })
  })
  test('caps lists and truncates text', () => {
    const many = Array.from({ length: 500 }, () => ({ type: 'club', name: 'x'.repeat(300), summary: '', duration: '' }))
    const p = parseProfile({ ...emptyProfile(), experiences: many, projects: [{ type: 'bogus', name: 'a', summary: '', year: null }] })!
    expect(p.experiences).toHaveLength(20); expect(p.experiences[0].name).toHaveLength(100); expect(p.projects).toEqual([])
  })
  test('usState kept only for US residents', () => {
    expect(parseProfile({ ...emptyProfile(), residence: { country: 'TW', usState: 'CA' } })!.residence).toEqual({ country: 'TW', usState: null })
    expect(parseProfile({ ...emptyProfile(), residence: { country: 'US', usState: 'ca' } })!.residence.usState).toBeNull()
  })
  ```
  `store.test.ts`（`// @vitest-environment jsdom`）：寫入後讀回相同內容且 `updatedAt` 更新；`localStorage.setItem('profile:v1', '{bad')` 後 `readProfile()` 為 `null`；`writeProfile` 會觸發 `subscribeProfile` 的回呼；`clearProfile()` 後 `snapshotProfile() === ''`。
- [ ] **Step 2: 執行確認失敗** — Run: `cd web && npx vitest run src/lib/profile`；Expected: FAIL（模組不存在）。
- [ ] **Step 3: 實作 `schema.ts`、`store.ts`。**
- [ ] **Step 4: 執行確認通過** — 同上指令；Expected: PASS。
- [ ] **Step 5: Commit** — `git add web/src/lib/profile && git commit -m "feat(web): profile schema and local storage"`

---

### Task 2: 換算參考資料與換算函式

**Files:**
- Create: `web/src/lib/fit/data/gsat-standards.json`、`web/src/lib/fit/data/gsat-percentiles.json`、`web/src/lib/fit/data/sat-percentiles.json`、`web/src/lib/fit/data/act-sat.json`、`web/src/lib/fit/convert.ts`
- Test: `web/src/lib/fit/convert.test.ts`

**Interfaces:**
- 每個 JSON 檔的頂層都有 `source: { name: string; url: string; retrievedAt: string /* YYYY-MM-DD */ }`，再加資料：
  - `gsat-standards.json`：`{ source, years: { "2026": { "國文": { "頂標": 13, "前標": 12, "均標": 10, "後標": 9, "底標": 7 }, ... 六科 } } }`（鍵為西元年，2026 = 115 學年）。
  - `gsat-percentiles.json`：`{ source, year: 2026, subjects: { "國文": number[16], ... 六科 } }`，陣列索引 = 級分 0–15，值 = **該級分以上**的累計百分比（0–100，大考中心「各科級分人數百分比累計表」的「累計百分比」欄，由高往低累計）。
  - `sat-percentiles.json`：`{ source, total: [score, percentile][] }`，College Board「Understanding SAT Scores」最新版的 Total Score **Nationally Representative Sample** 百分位，score 由小到大。
  - `act-sat.json`：`{ source, table: { "36": 1590, ... "1": ... } }`，ACT/College Board 2018 官方 concordance 的 ACT composite → SAT total 單一對應值（官方表沒有的低分段可省略，查不到時回 `null`）。
- Produces（`convert.ts`，純函式、可在瀏覽器執行）：
  ```ts
  export type StandardLabel = '頂標' | '前標' | '均標' | '後標' | '底標'
  export const LATEST_STANDARDS_YEAR: number                    // gsat-standards.json 中最大的年
  export function standardValue(subject: GsatSubject, label: StandardLabel, year: number): { value: number; year: number } | null
      // 有該年用該年；沒有則用 ≤ year 的最近年，再沒有用 LATEST_STANDARDS_YEAR；回傳實際使用的年
  export function gsatSubjectPercentile(subject: GsatSubject, level: number): number
      // 100 − cum[level] + (cum[level] − cum[level+1]) / 2；level 15 時 cum[16] 視為 0
  export function gsatToSat(gsat: Partial<Record<GsatSubject, number>>): { sat: number; percentile: number; subjects: number } | null
      // 少於 3 科 → null；平均百分位 → satFromPercentile
  export function satFromPercentile(p: number): number           // 線性內插、四捨五入到 10、夾 400–1600
  export function actToSat(act: number): number | null
  export const CONVERSION_SOURCES: { name: string; url: string; retrievedAt: string }[]  // 四個檔的 source
  ```

- [ ] **Step 1: 蒐集資料** — 從大考中心官網（https://www.ceec.edu.tw/ 學科能力測驗 → 統計資料）取得 115 學年「各科成績標準」與「各科級分人數百分比累計表」；從 College Board 取得最新「Understanding SAT Scores」PDF；從 ACT 或 College Board 取得 2018 ACT/SAT Concordance Tables。把數值寫進四個 JSON，`source.url` 填實際取得的網址。五標若與「已驗證的事實」所列數字不同，以官方為準，並在 ledger 記錄差異。取不到官方檔案時**停下來回報**，不得自行編造數值。
- [ ] **Step 2: 寫失敗測試** — `convert.test.ts`：
  ```ts
  test('five standards are consistent with the cumulative table (頂標 = 88th percentile)', () => {
    for (const s of GSAT_SUBJECTS) {
      const top = standardValue(s, '頂標', 2026)!.value
      const cum = (pct as any).subjects[s] as number[]
      expect(cum[top]).toBeGreaterThanOrEqual(12)
      expect(top === 15 || cum[top + 1] < 12).toBe(true)
    }
  })
  test('cumulative tables are monotone and start at 100', () => {
    for (const s of GSAT_SUBJECTS) { const c = (pct as any).subjects[s]; expect(c[0]).toBeCloseTo(100, 0); for (let i = 1; i < 16; i++) expect(c[i]).toBeLessThanOrEqual(c[i - 1]) }
  })
  test('standardValue falls back to the latest published year', () => {
    expect(standardValue('英文', '頂標', 2027)).toEqual({ value: 13, year: 2026 })
  })
  test('gsatToSat needs at least three subjects', () => {
    expect(gsatToSat({ 英文: 15, 數學A: 15 })).toBeNull()
    const r = gsatToSat({ 國文: 15, 英文: 15, 數學A: 15, 自然: 15 })!
    expect(r.subjects).toBe(4); expect(r.sat % 10).toBe(0); expect(r.sat).toBeGreaterThanOrEqual(1400)
  })
  test('higher grades never convert lower', () => {
    expect(gsatToSat({ 國文: 10, 英文: 10, 數學A: 10 })!.sat).toBeLessThanOrEqual(gsatToSat({ 國文: 12, 英文: 12, 數學A: 12 })!.sat)
  })
  test('satFromPercentile clamps', () => { expect(satFromPercentile(0)).toBeGreaterThanOrEqual(400); expect(satFromPercentile(100)).toBeLessThanOrEqual(1600) })
  test('ACT concordance', () => { expect(actToSat(36)).toBe(1590); expect(actToSat(0)).toBeNull(); expect(actToSat(37)).toBeNull() })
  test('every data file carries a source', () => { expect(CONVERSION_SOURCES).toHaveLength(4); for (const s of CONVERSION_SOURCES) expect(s.url).toMatch(/^https:\/\//) })
  ```
- [ ] **Step 3: 執行確認失敗** — Run: `cd web && npx vitest run src/lib/fit/convert.test.ts`；Expected: FAIL。
- [ ] **Step 4: 實作 `convert.ts`**（JSON 用 `import ... from './data/x.json'`；tsconfig 已允許 resolveJsonModule，若否在 Task 內修正）。
- [ ] **Step 5: 執行確認通過** — 同上；Expected: PASS。
- [ ] **Step 6: Commit** — `git add web/src/lib/fit && git commit -m "feat(web): GSAT/SAT/ACT reference data and conversions"`

---

### Task 3: 適配度計算

**Files:**
- Create: `web/src/lib/fit/types.ts`、`web/src/lib/fit/compute.ts`、`web/src/lib/fit/fields.ts`
- Test: `web/src/lib/fit/compute.test.ts`

**Interfaces:**
- Produces（`types.ts`，伺服器與瀏覽器共用的資料形狀；Task 4 產生、Task 5 消費）：
  ```ts
  export type Prov = { name: string; url: string; fetchedAt: string }
  export type FitInstitution = {
    id: number; country: 'TW' | 'US'; nameZh: string | null; nameEn: string | null
    region: string | null                       // 美國州代碼
    tuition: { year: number; local: number | null; outOfState: number | null; currency: string } | null
    strengthFields: string[]                    // OpenAlex field_name，作品數前 3
    sat: { p25: number; p75: number; years: number[]; source: Prov } | null   // 只有美國
  }
  export type FitProgram = {
    id: number; instId: number; nameZh: string | null; nameEn: string | null
    field: string | null; code: string | null   // 美國整校為 'all'
    tw: {
      sieve: { year: number; steps: { subjects: string[]; min: number | null }[]; source: Prov } | null
      thresholds: { year: number; values: Record<string, string>; source: Prov } | null   // 只留非 null 的鍵
    } | null
  }
  export type FitData = { institutions: FitInstitution[]; programs: FitProgram[] }
  export type Tier = 'reach' | 'match' | 'safety' | 'insufficient'
  export type ReasonKey =
    | 'noGrades' | 'needGsat' | 'missingSubject' | 'unknownSubject' | 'belowThreshold' | 'noSieve'
    | 'sieveMargin' | 'standardsYear' | 'noSatRange' | 'needTest' | 'tooFewSubjects'
    | 'satVsRange' | 'convertedFromGsat' | 'convertedFromAct' | 'strengthMatch' | 'withinBudget' | 'overBudget' | 'fixedRate'
  export type Reason = { key: ReasonKey; params: Record<string, string | number>; source?: Prov }   // sieveMargin/belowThreshold/noSieve 帶校系分則或篩選的 source；satVsRange 帶 sat.source
  export type FitResult = { tier: Tier; score: number; approximate: boolean; reasons: Reason[] }
  ```
- Produces（`fields.ts`）：`export const FIELD_TO_OPENALEX: Record<string, string[]>`，固定如下（OpenAlex 的 field 名稱）：
  `cs: ['Computer Science']`、`engineering: ['Engineering','Materials Science','Chemical Engineering','Energy']`、`math: ['Mathematics','Decision Sciences']`、`physical_science: ['Physics and Astronomy','Chemistry','Earth and Planetary Sciences']`、`life_science: ['Biochemistry, Genetics and Molecular Biology','Immunology and Microbiology','Neuroscience']`、`agriculture: ['Agricultural and Biological Sciences','Environmental Science','Veterinary']`、`architecture: ['Engineering','Arts and Humanities']`、`business: ['Business, Management and Accounting','Economics, Econometrics and Finance']`、`social_science: ['Social Sciences','Economics, Econometrics and Finance']`、`public_affairs: ['Social Sciences']`、`law: ['Social Sciences']`、`health: ['Medicine','Nursing','Health Professions','Dentistry','Pharmacology, Toxicology and Pharmaceutics']`、`psychology: ['Psychology']`、`education: ['Social Sciences']`、`humanities: ['Arts and Humanities']`、`arts: ['Arts and Humanities']`、`communication: ['Social Sciences','Arts and Humanities']`、`interdisciplinary: []`、`applied: ['Engineering']`。
- Produces（`compute.ts`）：
  ```ts
  export const USD_PER_TWD = 1 / 32
  export function computeFit(profile: Profile, program: FitProgram, inst: FitInstitution): FitResult
  export function summarize(results: FitResult[]): Record<Tier, number>
  export const TIER_ORDER: Tier[] = ['reach', 'match', 'safety', 'insufficient']
  ```
  演算法照「Claude 的決定」第 2、3、4、6 點。原因的 `params` 一律放可顯示的原始值（科目、學生級分、門檻、差距、年度、SAT、區間）。`approximate` 在任何換算（學測→SAT、ACT→SAT）時為 `true`。修正分數只加在 `score`、不改 `tier`；`insufficient` 不加修正分數。英聽門檻：等級順序 A > B > C > F，學生未填英聽而校系要求 → `missingSubject`（subject `英聽`）。

- [ ] **Step 1: 寫失敗測試** — `compute.test.ts`，用手寫的 `FitProgram`／`FitInstitution` 物件（不碰資料庫）。資料以測試資料庫的校系 101 為藍本：篩選 2026 `[{subjects:['英文','自然'],min:26},{subjects:['數學A'],min:15}]`；檢定 2026 `{英文:'頂標', 數學A:'頂標', 自然:'頂標'}`。
  ```ts
  const tw = (gsat, listening = null) => ({ ...emptyProfile(), grades: { system: 'tw_gsat', gsat, listening } })
  test('match: passes thresholds, weakest sieve margin 0', () => {
    const r = computeFit(tw({ 英文: 15, 自然: 15, 數學A: 15 }), p101, ntu)
    expect(r.tier).toBe('match'); expect(r.approximate).toBe(false)
    expect(r.reasons).toContainEqual({ key: 'sieveMargin', params: expect.objectContaining({ margin: 0, year: 2026 }) })
  })
  test('safety: every step +3 or more', () => { expect(computeFit(tw({ 英文: 15, 自然: 15, 數學A: 15 }), withSieve([['數學A', 12], ['英文+自然', 27]]), ntu).tier).toBe('safety') })
  test('reach: below a sieve step', () => { expect(computeFit(tw({ 英文: 13, 自然: 13, 數學A: 14 }), p101, ntu).tier).toBe('reach') })
  test('reach: fails a threshold (英文 12 < 頂標 13)', () => {
    const r = computeFit(tw({ 英文: 12, 自然: 15, 數學A: 15 }), p101, ntu)
    expect(r.tier).toBe('reach'); expect(r.reasons[0]).toMatchObject({ key: 'belowThreshold', params: { subject: '英文', label: '頂標', value: 13, score: 12 } })
  })
  test('insufficient: missing subject names it', () => {
    expect(computeFit(tw({ 英文: 15, 自然: 15 }), p101, ntu)).toMatchObject({ tier: 'insufficient', reasons: [{ key: 'missingSubject', params: { subject: '數學A' } }] })
  })
  test('insufficient: thresholds pass but no sieve', () => { expect(computeFit(tw({ 國文: 15, 英文: 15, 社會: 15 }), p103, ntu).reasons[0].key).toBe('noSieve') })
  test('null min_score steps are skipped; unknown subject is insufficient', () => { ... })
  test('US-system student on a TW program needs GSAT', () => { expect(computeFit(usProfile({ sat: { rw: 700, math: 700 } }), p101, ntu).reasons[0].key).toBe('needGsat') })
  test('2027 thresholds use 2026 standards and say so', () => { expect(computeFit(tw(...), withThresholdYear(2027), ntu).reasons).toContainEqual(expect.objectContaining({ key: 'standardsYear', params: { year: 2026 } })) })
  // 美國：Stanford 區間 p25 1500、p75 1573.33（三年平均）
  test('US: SAT in range is match, above p75 is safety, below p25 is reach', () => { ... 1550 → match；1600 → safety；1400 → reach })
  test('US: ACT converts and is approximate', () => { const r = computeFit(usProfile({ act: 35 }), p1001, stanford); expect(r.approximate).toBe(true); expect(r.reasons).toContainEqual(expect.objectContaining({ key: 'convertedFromAct' })) })
  test('US: GSAT converts (>=3 subjects) and is approximate', () => { ... })
  test('US: GPA only is insufficient (needTest); no SAT range is insufficient (noSatRange)', () => { ... })
  test('modifiers move score but never tier', () => {
    const base = computeFit(usProfile({ sat: { rw: 760, math: 790 } }), p1001, stanford)
    const rich = computeFit({ ...usProfile({ sat: { rw: 760, math: 790 } }), fields: ['cs'], budget: { amount: 100000, currency: 'USD' } }, p1001, stanford)
    expect(rich.tier).toBe(base.tier); expect(rich.score).toBeCloseTo(base.score + 1)
    const poor = computeFit({ ...usProfile({ sat: { rw: 760, math: 790 } }), budget: { amount: 1000000, currency: 'TWD' } }, p1001, stanford)
    expect(poor.reasons).toContainEqual(expect.objectContaining({ key: 'overBudget' })); expect(poor.reasons).toContainEqual(expect.objectContaining({ key: 'fixedRate' }))
  })
  test('in-state student gets local tuition', () => { ... 學生 US/IL 對 Test-Optional（IL）用 local 12000；US/CA 用 out_of_state 30000 })
  test('summarize counts tiers', () => { ... })
  ```
  （`...` 處由實作者依同一模式補齊斷言，期望值已在測試名稱中寫明。）
- [ ] **Step 2: 執行確認失敗** — Run: `cd web && npx vitest run src/lib/fit/compute.test.ts`；Expected: FAIL。
- [ ] **Step 3: 實作 `types.ts`、`fields.ts`、`compute.ts`。**
- [ ] **Step 4: 執行確認通過** — 同上；Expected: PASS。
- [ ] **Step 5: Commit** — `git add web/src/lib/fit && git commit -m "feat(web): fit tiers for Taiwan and US programs"`

---

### Task 4: 適配度資料查詢與 API

**Files:**
- Create: `web/src/lib/queries/fit-data.ts`、`web/src/app/api/fit-data/route.ts`
- Modify: `web/src/lib/data.ts`（加 `getFitDataCached`）
- Test: `web/src/lib/queries/fit-data.test.ts`

**Interfaces:**
- Consumes: Task 3 的 `FitData`、`FitInstitution`、`FitProgram`。
- Produces：
  - `queries/fit-data.ts`（`import 'server-only'`）：`export async function getFitData(country: 'TW' | 'US'): Promise<FitData>`。只收至少有一個 program 的學校。台灣：每個 program 取最新一年 `tw_apply` 的 `sieve`（`min_score` 轉 number，空字串／null → null；沒有任何非空步驟 → `sieve: null`）與最新一年 `tw_apply` requirement 的 `thresholds`（只留非 null 值；全空 → `thresholds: null`）；兩者皆無 → `tw: null`。美國：每校 `sat` = 最近 3 個有 `sat.total` 的年度 p25、p75 各自平均（無 → null），`tuition` = 最新一年 local／out_of_state，`programs` 包含整校 `all` 與各 CIP program（`tw: null`）。`strengthFields` = 作品數加總前 3 個 `field_name`。來源欄位（`Prov`）取該列的 `source.name`、`source_url`、`fetched_at`（ISO）。
  - `data.ts`：`export async function getFitDataCached(country: 'TW' | 'US')`，`'use cache'`、`cacheLife('days')`、`cacheTag('fit-data')`。
  - `route.ts`：`GET(request)`：讀 `?region=`（`tw` → TW、`us` → US，其他 → 400 `{ error: 'region must be tw or us' }`），回 `Response.json(data, { headers: { 'Cache-Control': 'public, max-age=3600, s-maxage=86400' } })`。不得讀 cookie 或其他 header。

- [ ] **Step 1: 寫失敗測試** — `fit-data.test.ts`（用既有測試資料庫 seed，不改 seed）：
  ```ts
  test('TW: program 101 has latest sieve (2026) and thresholds as numbers', async () => {
    const d = await getFitData('TW'); const p = d.programs.find((x) => x.id === 101)!
    expect(p.tw!.sieve).toMatchObject({ year: 2026, steps: [{ subjects: ['英文', '自然'], min: 26 }, { subjects: ['數學A'], min: 15 }] })
    expect(p.tw!.thresholds).toMatchObject({ year: 2026, values: { 英文: '頂標', 數學A: '頂標', 自然: '頂標' } })
    expect(Object.values(p.tw!.thresholds!.values)).not.toContain(null)
  })
  test('TW: thresholds without sieve; program without CAC data has tw null', async () => { ... 103 → sieve null；201 → tw null })
  test('TW: institution 3 (no programs) is excluded; NTU strengthFields', async () => { ... strengthFields 以 Medicine 開頭 })
  test('US: Stanford sat averages three years', async () => {
    const s = (await getFitData('US')).institutions.find((i) => i.id === 10)!
    expect(s.sat!.p25).toBeCloseTo(1500); expect(s.sat!.p75).toBeCloseTo(1573.33, 1); expect(s.sat!.years).toEqual([2024, 2023, 2022])
    expect(s.tuition).toMatchObject({ year: 2024, local: 68544 }); expect(s.region).toBe('CA')
  })
  test('US: test-optional school has sat null; programs include all and CIP', async () => { ... })
  ```
- [ ] **Step 2: 執行確認失敗** — Run: `cd web && npx vitest run src/lib/queries/fit-data.test.ts`；Expected: FAIL。
- [ ] **Step 3: 實作查詢、快取包裝與 route handler**（先讀慣例整理 1.3 節 Route Handlers）。
- [ ] **Step 4: 執行確認通過** — 同上；再 `npm run build` 確認 route 編譯成功；Expected: PASS／build 成功。
- [ ] **Step 5: Commit** — `git add web/src && git commit -m "feat(web): cached fit-data query and API route"`

---

### Task 5: 適配度元件，接上 4 個插槽（M2）與 M8、M9

**Files:**
- Create: `web/src/lib/fit/use-fit.ts`、`web/src/components/FitBadge.tsx`、`web/src/components/FitSummary.tsx`、`web/src/components/FitReasons.tsx`
- Modify: `web/src/components/InstitutionCard.tsx`、`web/src/app/[locale]/schools/[id]/page.tsx`、`web/src/app/[locale]/programs/[id]/page.tsx`、`web/src/app/[locale]/compare/page.tsx`、`web/src/lib/queries/compare.ts`、`web/src/i18n/zh.json`、`web/src/i18n/en.json`
- Test: `web/src/lib/fit/use-fit.test.ts`、`web/src/components/FitBadge.test.tsx`、`web/src/lib/queries/compare.test.ts`

**Interfaces:**
- Consumes: Task 1 `readProfile/subscribeProfile/snapshotProfile/parseProfile`；Task 3 `computeFit/summarize/TIER_ORDER`、型別；Task 4 的 API。
- Produces：
  - `use-fit.ts`（`'use client'`）：
    ```ts
    export function useProfile(): Profile | null                 // useSyncExternalStore；伺服器快照 ''→ null
    export function loadFitData(country: 'TW' | 'US'): Promise<FitData>  // 模組層 Map 快取 promise；失敗時從快取移除再拋出
    export function useFitData(country: 'TW' | 'US' | null): { data: FitData | null; error: boolean; retry: () => void }
        // country 為 null（無檔案）時不下載
    ```
  - `FitBadge`（client）：props `{ programId: number; country: 'TW'|'US'; labels: Dictionary['fit']; detail?: boolean }`。無檔案、資料未到或出錯 → 渲染 `null`。有結果 → 顯示分級徽章（`data-tier` 屬性 = tier），`approximate` 時加「近似換算」；`detail` 為 true 時在徽章下方渲染 `FitReasons`（用於校系頁的「你的成績 vs 門檻」）。
  - `FitSummary`（client）：props `{ instId: number; country; labels }`。對該校 programs 中符合 `profile.fields` 的校系（沒選科系 → 台灣全部、美國只算 `all`）計算 `summarize`，只列 > 0 的級別，例「衝刺 2・適中 1」；全部為 0 → `null`。
  - `FitReasons`：把 `Reason[]` 依 `labels.reasons[key]` 模板（`{subject}` 等占位符）組成條列；每個 reason 若帶 `source`（Prov）就接 `SourceNote`。
  - 字典新增 `fit` 區塊（兩語鍵值一致）：`reach/match/safety/insufficient`、`approximate`、`yourFit`、`loadError`、`retry`、`reasons.<每個 ReasonKey>`，中文模板範例：`belowThreshold: "{subject} {score} 級分，未達檢定 {label}（{value} 級分）"`、`sieveMargin: "{year} 年篩選標準，最弱一步差距 {margin} 級分"`、`standardsYear: "以 {year} 年五標估計"`、`satVsRange: "SAT {sat}，學校區間 {p25}–{p75}（{years}）"`、`convertedFromGsat: "由學測 {subjects} 科換算（近似）"`、`fixedRate: "以 1 美元 = 32 台幣估算"`。
  - 插槽：`InstitutionCard` 加可選 prop 不需要（`FitSummary` 自己讀檔案），直接在卡片標題下渲染 `<FitSummary instId={item.id} country={item.country} labels=… />`；學校頁摘要區同樣放 `FitSummary`；校系頁 `<h1>` 下放 `<FitBadge detail />`；比較表在「錄取要求」上方新增一列「適配度」，每欄 `<FitBadge>`。
  - 學校頁費用區（設計文件 5.1.5 第 4 點）：在學費表下方放 `<FitBudgetNote instId country labels />`（client，同檔 `FitSummary.tsx` 匯出）：有檔案且有預算、該校學費已知時顯示 `withinBudget`／`overBudget`（與 `fixedRate`）原因；否則不渲染。
  - M8：`compare.ts` 美國 `requirementSummary` 改用 `d.us.years.find((y) => y.sat?.total || y.act?.composite)`；都沒有 → `null`。
  - M9：`InstitutionCard` 的 `matchedPrograms` 每個名稱改為 `<Link href={/${locale}/programs/${p.id}} prefetch={false}>`。

- [ ] **Step 1: 寫失敗測試** —
  - `use-fit.test.ts`（jsdom，`vi.stubGlobal('fetch', …)`）：`loadFitData('TW')` 兩次只呼叫 fetch 一次；fetch 回 500 時 reject，之後再呼叫會重新 fetch。
  - `FitBadge.test.tsx`（jsdom，@testing-library/react）：沒有 `profile:v1` → `container` 為空；有檔案且 fetch 回含 101 的 FitData → 出現 `data-tier="match"`；fetch 失敗 → 為空。
  - `compare.test.ts` 加：在一筆最新年度（2025）只有 `admission_rate`、沒有 requirement 的情況下，美國 `requirementSummary.year` 仍是 2024。（測試內以 transaction 插入 `admission_stat (1001, 2025, 'us_freshman', …)` 後 rollback，不改 seed 檔。）
- [ ] **Step 2: 執行確認失敗** — Run: `cd web && npx vitest run src/lib/fit/use-fit.test.ts src/components/FitBadge.test.tsx src/lib/queries/compare.test.ts`；Expected: FAIL。
- [ ] **Step 3: 實作元件、字典、插槽、M8、M9。**
- [ ] **Step 4: 驗證** — 同上指令 PASS；`npm run lint && npm run typecheck && npm test`；`npm run build` 成功（確認沒有 sync IO／blocking route 錯誤）。
- [ ] **Step 5: Commit** — `git add web/src && git commit -m "feat(web): fit badges on cards, school, program and compare pages"`

---

### Task 6: 個人檔案頁

**Files:**
- Create: `web/src/app/[locale]/profile/page.tsx`、`web/src/components/ProfileForm.tsx`
- Modify: `web/src/i18n/zh.json`、`web/src/i18n/en.json`（新增 `profile` 區塊）
- Test: `web/src/components/ProfileForm.test.tsx`

**Interfaces:**
- Consumes: Task 1 全部；`getFields()`（`src/lib/data.ts`）。
- Produces：
  - `profile/page.tsx`（伺服器元件）：`generateMetadata` 標題「個人檔案」／「My profile」、`alternates.languages` 同 3a 模式；把 `fields` 與 `dict.profile` 傳給 `ProfileForm`。
  - `ProfileForm`（client）：初次渲染用 `emptyProfile()`，mount 後讀 `readProfile()` 填入（避免 hydration 不一致）。區塊順序：成績制度（台灣學測／美國）與對應欄位（學測六科下拉 0–15 與「未考」、英聽 A/B/C/F／未考；美國 GPA、SAT 兩科、ACT）→ 興趣科系（複選框，用 `field` 表）→ 預算（金額＋幣別）→ 居住地（台灣／美國＋州／其他）→ 實戰項目（可新增／刪除，最多 20）→ 各種經驗（同上）。按「儲存並看結果」→ `writeProfile(parseProfile(state)!)` 後導向 `/${locale}/results`；「清除檔案」→ 確認後 `clearProfile()` 並重設表單。表單頂部固定一行說明：「檔案只存在這台裝置的瀏覽器，不會上傳。」所有欄位有 `<label>`。
- [ ] **Step 1: 寫失敗測試** — `ProfileForm.test.tsx`（jsdom）：填英文 15、數學A 15、勾「資訊」、按儲存 → `localStorage['profile:v1']` 解析後 `grades.gsat` 為 `{ 英文: 15, 數學A: 15 }`、`fields` 為 `['cs']`；預先存入檔案後渲染 → 欄位顯示已存的值；按清除並確認 → storage 無 `profile:v1`。
- [ ] **Step 2: 執行確認失敗** — Run: `cd web && npx vitest run src/components/ProfileForm.test.tsx`；Expected: FAIL。
- [ ] **Step 3: 實作頁面與表單。**
- [ ] **Step 4: 驗證** — 測試 PASS；`npm run lint && npm run typecheck`。
- [ ] **Step 5: Commit** — `git add web/src && git commit -m "feat(web): profile page"`

---

### Task 7: 結果頁、首頁入口、導覽

**Files:**
- Create: `web/src/app/[locale]/results/page.tsx`、`web/src/components/ResultsView.tsx`、`web/src/lib/fit/results.ts`
- Modify: `web/src/app/[locale]/page.tsx`、`web/src/components/SiteHeader.tsx`、`web/src/i18n/zh.json`、`web/src/i18n/en.json`（新增 `results` 區塊、`nav.profile`、`home.profileCta`）
- Test: `web/src/lib/fit/results.test.ts`

**Interfaces:**
- Consumes: Task 3 `computeFit`；Task 5 `useProfile`、`useFitData`、`FitReasons`。
- Produces：
  - `results.ts`（純函式）：
    ```ts
    export type ResultRow = { program: FitProgram; inst: FitInstitution; fit: FitResult }
    export function buildResults(profile: Profile, data: FitData[]): Record<Tier, ResultRow[]>
      // 篩選規則見「Claude 的決定」第 7 點；每欄依 score 由高到低，同分依學校名、校系 id
    ```
  - `results/page.tsx`：伺服器殼層（標題、說明「分級僅供參考，換算一律為近似值」），`ResultsView` 包在 `<Suspense>` 內（它讀 `useSearchParams` 的 `region`）。
  - `ResultsView`（client）：無檔案 → 顯示說明與「填寫個人檔案」連結；有檔案 → 依地區下載 `TW`、`US`（`all` 兩個都下載）→ 三欄（手機直排）衝刺／適中／保底，每欄 20 筆＋「顯示更多」；底部「資料不足（N）」可展開。每張卡片：校系名（連校系頁）、校名（連學校頁）、分級徽章、第一條原因、近似換算標示、資料來源（`SourceNote`，取 sieve 或 sat 的 `source`）。下載失敗 → 錯誤訊息＋重試按鈕。
  - 首頁：搜尋區塊下方加主要按鈕「填個人檔案，找適合我的學校」→ `/${locale}/profile`（設計文件 4、8 的入口）。
  - 導覽列：加「我的檔案」→ `/profile`、「結果」→ `/results`。
- [ ] **Step 1: 寫失敗測試** — `results.test.ts`：興趣 `['cs']` 時只含 `field === 'cs'` 的校系；沒有興趣時台灣全部、美國只有 `code === 'all'`；同一欄依 score 遞減；`insufficient` 自成一組。
- [ ] **Step 2: 執行確認失敗** — Run: `cd web && npx vitest run src/lib/fit/results.test.ts`；Expected: FAIL。
- [ ] **Step 3: 實作。**
- [ ] **Step 4: 驗證** — 測試 PASS；`npm run lint && npm run typecheck && npm run build`。
- [ ] **Step 5: Commit** — `git add web/src && git commit -m "feat(web): results page, home entry and nav links"`

---

### Task 8: 關於頁說明、端對端測試、文件

**Files:**
- Modify: `web/src/app/[locale]/about/page.tsx`、`web/src/i18n/zh.json`、`web/src/i18n/en.json`、`設計文件.md`、`藍圖.md`
- Create: `web/e2e/fit.spec.ts`

**Interfaces:**
- Consumes: Task 2 `CONVERSION_SOURCES`；前面所有頁面。
- 關於頁新增「適配度怎麼算」區塊：三段文字說明台灣規則、美國規則、換算（近似、至少 3 科、不使用 GPA），以及「參考資料來源」清單（`CONVERSION_SOURCES` 每筆的名稱連結與取得日期）。
- `設計文件.md`：5.1.4 換算方向第二點後加一行「（3b 實作決定，Claude，2026-11-16）真實資料幾乎每個台灣校系都有單科檢定與篩選，美國制度學生看台灣校系一律標示資料不足（需學測各科級分）。」5.1.3 第 3 點後加一行「（3b）實戰項目與經驗第一版只儲存與顯示，不參與計分；修正分數只影響同級排序。」
- `藍圖.md` 討論紀錄末尾加一行：「2026-11-16：計畫 3b（個人檔案、換算、適配度、結果頁）完成；細節決定見 `docs/superpowers/plans/2026-11-16-03b-profile-fit.md`。」

- [ ] **Step 1: 寫 e2e** — `fit.spec.ts`：
  ```ts
  test('no profile: no fit badge, results asks to fill profile', async ({ page }) => {
    await page.goto('/zh/programs/101'); await expect(page.locator('[data-tier]')).toHaveCount(0)
    await page.goto('/zh/results'); await expect(page.getByRole('link', { name: '填寫個人檔案' })).toBeVisible()
  })
  test('fill profile → results shows 資訊工程學系 as 適中', async ({ page }) => {
    await page.goto('/zh/profile')
    await page.getByLabel('英文').selectOption('15'); await page.getByLabel('數學A').selectOption('15'); await page.getByLabel('自然').selectOption('15')
    await page.getByLabel('資訊').check(); await page.getByRole('button', { name: '儲存並看結果' }).click()
    await expect(page).toHaveURL(/\/zh\/results/)
    await expect(page.getByRole('region', { name: '適中' }).getByRole('link', { name: '資訊工程學系' })).toBeVisible()
  })
  test('badge appears on program page and compare row after profile is saved', async ({ page }) => { ... [data-tier="match"] 出現在 /zh/programs/101 與 /zh/compare?ids=101,1002 })
  test('corrupted profile does not break pages', async ({ page }) => {
    await page.goto('/zh'); await page.evaluate(() => localStorage.setItem('profile:v1', '{bad'))
    await page.goto('/zh/results'); await expect(page.getByRole('link', { name: '填寫個人檔案' })).toBeVisible()
  })
  test('no hydration errors on profile and results pages', async ({ page }) => { 監聽 console error，含 "Hydration" 即失敗 })
  ```
  （結果頁三欄需以 `<section aria-label="適中">` 等標示，使 `getByRole('region', …)` 可用。）
- [ ] **Step 2: 執行** — Run: `cd web && npm run build && E2E_PORT=3107 npm run test:e2e`；Expected: 全部 PASS（含 3a 既有 e2e）。
- [ ] **Step 3: 更新關於頁與文件。**
- [ ] **Step 4: 全部驗證** — Run: `cd pipeline && uv run pytest -q && cd ../web && npm run lint && npm run typecheck && npm test && npm run build && E2E_PORT=3107 npm run test:e2e`；Expected: 全部通過。
- [ ] **Step 5: Commit** — `git add web 設計文件.md 藍圖.md && git commit -m "feat(web): fit method on about page, e2e, docs for plan 3b"`
