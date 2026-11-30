# Milk Mania (Organic HILLS™) — Project Engineering Laws

- **Project Track:** `SAAS_APP` (4-panel full-stack milk delivery platform)
- **Primary Stack:**
  - Monorepo: `pnpm` workspaces + Turborepo (`typescript@~5.8.3`)
  - Shared: `packages/shared` (`@milkmania/shared`, Zod, plain-language copy, Organic HILLS™ tokens, paise/IST/GeoJSON & point-in-polygon helpers)
  - API: `apps/api` (NestJS 11 + Prisma `6.19.3` + PostgreSQL 16 + Redis 7 + `rate-limiter-flexible` + Argon2id)
  - Web Panels: `apps/admin-web` (Super Admin, port `3000`), `apps/finance-web` (Finance, port `3001`) — Next.js App Router + Leaflet/Geoman OSM
  - Mobile Apps: `apps/delivery-app`, `apps/consumer-app` — React Native Expo (EAS cloud build ready)
- **Memory Map:** Read `docs/00-MEMORY-MAP.md` and `docs/04-DECISIONS-AND-FIX-LOG.md` before any major edit. Update `docs/00-MEMORY-MAP.md` in the same turn when routes, modules, DB models, or constants change.

## Exact Workspace Commands
```powershell
pnpm install
pnpm assets:brand
pnpm build
pnpm typecheck
pnpm test
pnpm --filter @milkmania/shared test
pnpm --filter @milkmania/api test:e2e
pnpm docker:up
pnpm db:generate
pnpm db:migrate:deploy
pnpm db:seed
```

## Directory Ownership & Strict Boundaries
- `packages/shared/`: Single source of truth for enums, Zod schemas, Organic HILLS™ brand tokens, plain-language copy dictionary (`BANNED_UI_TERMS`), paise currency math, `Asia/Kolkata` dates, and GeoJSON/Leaflet + point-in-polygon math. Never import DB clients or React/RN DOM here.
- `apps/api/`: Authoritative backend business logic, Prisma schema/migrations, RBAC guards, Redis rate limiting, financial transactions, and `AuditLog`.
- `tests/e2e/`: Owned exclusively by the independent E2E Testing Track. Feature workers must NOT create or modify files under `tests/e2e/`.

## Non-Negotiable Local Invariants
1. **Money in Integer Paise Only:** All prices, balances, charges, and ledger amounts are stored as integer minor units (`*Minor`, `Int`). Zero floating-point currency math.
2. **Timezone Discipline:** Instant timestamps use UTC `timestamptz(6)`; business calendar dates (milk overrides, leave ranges, delivery dates, supply dates) use `@db.Date` evaluated in `Asia/Kolkata` (`IST`).
3. **Coordinate Ring Convention:** GeoJSON polygons store `[lng, lat]` closed rings (`first === last`, `>= 4` points / `>= 3` distinct vertices). Leaflet uses `[lat, lng]`. Always convert via `@milkmania/shared`.
4. **Plain-Language UI Rule:** End users must NEVER see raw internal enum codes (`PENDING_APPROVAL`, `OUT_FOR_DELIVERY`), HTTP status numbers (`401`, `403`, `500`), or technical jargon (`GeoJSON`, `RBAC`, `UUID`, `Idempotency`). Always render plain-language `userMessage` / dictionary labels.
5. **Host Port 5432 Avoidance:** Host Windows `postgresql-x64-18` occupies port `5432`. Docker Compose maps Postgres to `127.0.0.1:${POSTGRES_HOST_PORT:-5433}:5432` while internal containers connect over `postgres:5432`.
6. **Zero Fake Passing Statuses:** Never mark `docs/audits/*.md` items `PASS` without exact executed command evidence.
