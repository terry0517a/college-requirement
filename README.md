# College Requirement

大學資訊網站。`pipeline/` 是 Python 資料管線，定期把台灣與美國的公開入學資料載入 PostgreSQL（Supabase），供網站查詢各校系的錄取標準與強項。

## 目錄結構

- `supabase/`：資料庫 migration
- `pipeline/`：Python 資料管線與測試
- `web/`：Next.js 網站
- `docs/`：部署說明與計畫文件

## 本機開發

```bash
scripts/setup-local-db.sh
cd pipeline && uv sync
uv run pytest
```

執行 Scorecard job 需要環境變數 `SCORECARD_API_KEY`（見 `pipeline/.env.example`）。

## Web

`web/` 是 Next.js 16 網站（中英雙語，路由 `/zh`、`/en`）。需要 Node 22。

第一次在本機看網站前，先建立並載入開發用資料庫 `collegedata_dev`（只需做一次）：

```bash
createdb collegedata_dev
for f in supabase/migrations/*.sql; do psql -v ON_ERROR_STOP=1 -d collegedata_dev -f "$f"; done
cd pipeline && for j in hipo uac; do DATABASE_URL=postgresql://localhost/collegedata_dev uv run collegedata run $j; done; cd ..
```

（其他 job 同理；`scorecard` 需要 `SCORECARD_API_KEY`。）

```bash
cd web
npm ci
npm run test:db-setup   # 重建測試資料庫 collegedata_web_test（需要本機 PostgreSQL）
npm test
npm run lint && npm run typecheck
DATABASE_URL=postgresql://localhost/collegedata_dev npm run dev   # http://localhost:3000
```

端對端測試要用測試資料庫建置並啟動網站。一定要明確設定 `DATABASE_URL`，否則會讀到 `.env.local`（可能指向正式資料庫），測試會因資料不同而失敗：

```bash
cd web
npm run test:db-setup
export DATABASE_URL=postgresql://localhost/collegedata_web_test
npm run build && npm run test:e2e   # 3000 埠被占用時加 E2E_PORT=3107
```

使用統計與管理後台（`/admin`）另需三個**可選**的環境變數，本機開發可寫在 `web/.env.local`：`DATABASE_WRITE_URL`（`web_writer` 的連線字串）、`ADMIN_PASSWORD`（後台密碼，自訂）、`APP_SECRET`（隨機長字串，例如 `openssl rand -hex 32` 的結果）。任一未設定時，統計與後台停用（不計人數、後台拒絕登入），其餘頁面、建置與測試不受影響。

`DATABASE_URL` 只在伺服器端讀取。部署到 Vercel 的設定見[部署說明](docs/deploy.md#網站vercel)。

## 文件

- [部署說明](docs/deploy.md)
- [設計文件](設計文件.md)
