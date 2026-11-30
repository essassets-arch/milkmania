# Milk Mania (Organic HILLS™) — Opaque-Box E2E Test Suite

Self-contained Playwright + TypeScript E2E verification suite covering **194 requirement-driven test cases** across Tiers 1–4 and all 16 product features (`F1`–`F16`).

## Workspace Isolation

Install dependencies strictly within `tests/e2e` without modifying the root pnpm workspace:

```powershell
$env:PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD = "1"
pnpm --dir d:\projects\milkmania\tests\e2e --ignore-workspace install
```

## Execution Modes

### 1. Self-Contained Validation / Dry-Run (`test:validate`)
Runs `tsc --noEmit`, `playwright test --list` count gate (`>= 184` total), deterministic helper unit assertions, and executes all 194 Playwright specs against an ephemeral local `127.0.0.1:0` contract-stub server + temporary stub repo (`tests/e2e/.tmp-validate-repo`, cleaned up automatically):

```powershell
pnpm --dir d:\projects\milkmania\tests\e2e test:validate
```

### 2. Live Full-Stack Verification (`test` / `test:tier1`..`test:tier4`)
Runs against live `apps/api` (`:4000`), `apps/admin-web` (`:3000`), `apps/finance-web` (`:3001`), and the workspace repo at `d:\projects\milkmania`:

```powershell
pnpm --dir d:\projects\milkmania\tests\e2e test
pnpm --dir d:\projects\milkmania\tests\e2e test:tier1
pnpm --dir d:\projects\milkmania\tests\e2e test:tier2
pnpm --dir d:\projects\milkmania\tests\e2e test:tier3
pnpm --dir d:\projects\milkmania\tests\e2e test:tier4
```

## Environment Variables

- `E2E_API_URL` (default: `http://localhost:4000`)
- `E2E_ADMIN_URL` (default: `http://localhost:3000`)
- `E2E_FINANCE_URL` (default: `http://localhost:3001`)
- `E2E_REPO_ROOT` (default: `d:\projects\milkmania`)
- `E2E_RECEIPT_FIELD_NAME` (default: `screenshot`)
- `E2E_CHROMIUM_EXECUTABLE_PATH` (optional explicit Chromium path override)
- `E2E_ADMIN_IDENTIFIER` / `E2E_ADMIN_PASSWORD`
- `E2E_FINANCE_IDENTIFIER` / `E2E_FINANCE_PASSWORD`
- `E2E_DELIVERY_IDENTIFIER` / `E2E_DELIVERY_PASSWORD`
- `E2E_CONSUMER_IDENTIFIER` / `E2E_CONSUMER_PASSWORD`
- `E2E_MOCK_MAP_TILES` (`1` to serve offline 1x1 PNG OSM tile mocks in Playwright)
- `E2E_STUB_MODE` (`1` only during `test:validate`)
