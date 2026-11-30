# Architecture & Data Design — Milk Mania (Organic HILLS™)

## 1. Monorepo Directory Tree
```text
milkmania/
├── AGENTS.md
├── package.json
├── pnpm-workspace.yaml
├── turbo.json
├── tsconfig.base.json
├── .env.example
├── scripts/prepare-brand-assets.mjs
├── docs/
│   ├── 00-MEMORY-MAP.md
│   ├── 01-SCOPE-AND-SOP.md
│   ├── 02-ARCHITECTURE-AND-DATA.md
│   ├── 03-DESIGN-AND-GEOMETRY.md
│   ├── 04-DECISIONS-AND-FIX-LOG.md
│   └── audits/
├── packages/shared/
├── apps/
│   ├── api/
│   ├── admin-web/        (M4)
│   ├── finance-web/      (M4)
│   ├── delivery-app/     (M5)
│   └── consumer-app/     (M5)
├── tests/e2e/            (Independent E2E Track)
└── infra/
    ├── docker-compose.yml
    ├── docker-compose.prod.yml
    ├── Dockerfile.api
    └── Dockerfile.web
```

## 2. Database Schema Summary (19 Normalized 3NF Tables)
1. `users` — Core identity (`id`, `role`, `full_name`, `email`, `phone`, `password_hash`, `is_active`, `failed_login_attempts`, `locked_until`, `last_login_at`, `deleted_at`). Partial unique indexes on `phone` and `LOWER(email)` `WHERE deleted_at IS NULL`.
2. `user_sessions` — Rotating refresh sessions (`id`, `user_id`, `family_id`, `refresh_token_hash` / `refreshTokenHash`, `client_type`, `expires_at`, `last_used_at`, `revoked_at`, `replaced_by_id`).
3. `delivery_boy_profiles` — Employee profile (`employee_code` unique, `vehicle_number`, `is_active`, `deleted_at`).
4. `delivery_zones` — Polygon zones (`geo_json_polygon` JSONB `[lng, lat]` closed ring, `min_lat`, `max_lat`, `min_lng`, `max_lng`, `assigned_delivery_boy_id`, `is_active`, `priority`).
5. `customer_profiles` — Consumer address, coordinates, `approval_status`, `submission_source`, `zone_id`, `assigned_delivery_boy_id`, `balance_minor`.
6. `milk_pouches` — Dynamic pouch sizes (`volume_ml > 0`, `price_minor >= 0`, `is_active`, `sort_order`).
7. `milk_pouch_price_history` — Date-effective (`effective_from_date` `@db.Date` IST) pouch pricing snapshots (`@@unique([milkPouchId, effectiveFromDate])`) preserving historical rates while keeping `milk_pouches.price_minor` synced to today's IST active rate.
8. `customer_milk_plans` — Default recurring daily pouch quantities per customer.
9. `milk_calendar_overrides` — Per-date (`@db.Date` IST) pouch quantity overrides.
10. `customer_leave_ranges` — Multi-day leave ranges (`start_date <= end_date`, `is_cancelled`).
11. `daily_delivery_records` — Historical/settled daily deliveries with immutable price/name snapshots.
12. `incoming_milk_supplies` — Dairy supply intake logs (`supply_date`, `volume_ml > 0`, `fat_percent` `DECIMAL(4,2)` `0..99.99`, `cost_minor >= 0`).
13. `p2p_payment_submissions` — Consumer screenshot submissions (`amount_minor > 0`, `idempotency_key`, `status`, Finance review + Admin override audit fields).
14. `ledger_entries` — Double-entry integer-paise financial ledger (`DEBIT`/`CREDIT`, `balance_after_minor`, `idempotency_key`).
15. `addon_products` — Extra products like Pure A2 Desi Cow Ghee (`price_minor >= 0`, `stock_qty >= 0`).
16. `promo_banners` — Promotional banners linking optionally to `addon_products`.
17. `addon_orders` — Extra product orders (`order_number` unique, `total_amount_minor > 0`, `status`, `idempotency_key`).
18. `addon_order_items` — Line items with immutable product/price snapshots.
19. `audit_logs` — Immutable security & operational audit trail (`actor_user_id`, `actor_role`, `action`, `entity_type`, `entity_id`, `before_json`, `after_json`, `metadata_json`, `reason`, `ip_address`, `user_agent`, `request_id`).

## 3. Standardized API Envelopes
- **Error Envelope:** `{ statusCode, code, message, userMessage, requestId }`
- **Pagination Envelope:** `{ items, meta: { page, limit, total, totalPages } }` (`defaultLimit = 25`, `maxLimit = 100`)

## 4. State Machines & Effective Daily Milk Resolution
- **Customer Approval:** `PENDING_APPROVAL -> APPROVED | REJECTED` (only `APPROVED` active customers enter delivery routes and supply demand; `DELIVERY_BOY` submissions stay `PENDING_APPROVAL`, `User.isActive = false`, and unassigned until `SUPER_ADMIN` approves).
- **Effective Daily Milk Resolver (`EffectiveMilkResolver`, `Asia/Kolkata` `@db.Date`):**
  1. `approvalStatus !== 'APPROVED'`, `deletedAt !== null`, or `user.isActive === false` -> `NOT_APPROVED` (`0` ml, `0` paise).
  2. Active non-cancelled `CustomerLeaveRange` (`startDate <= date <= endDate`) -> `LEAVE` (`onLeave: true`, overrides suppressed, `0` ml, `0` paise).
  3. `MilkCalendarOverride` rows exist for `date` -> `OVERRIDE` (preserves explicit `quantity: 0` rows so zero overrides do not fall back to default plan; inactive/deleted pouches excluded).
  4. Otherwise -> `DEFAULT_PLAN` (`CustomerMilkPlan`, active pouches with `quantity > 0`).
  - Passing `items: []` to `PUT /api/v1/calendar/override` clears that date's override rows, reverting the date to the default plan.
- **P2P Payment:** `PENDING_REVIEW -> APPROVED | REJECTED`; Super Admin override toggles `APPROVED <-> REJECTED` with `is_overridden = true` and compensating ledger entries.
- **Addon Order:** `PLACED -> CONFIRMED -> OUT_FOR_DELIVERY -> DELIVERED` (or `CANCELLED`).

## 5. Redis Rate-Limit Tiers (`rate-limiter-flexible`)
- `login`: `20 / 15m` per IP burst + `5 failed / 15m` per `ip+identifier` + `20 failed / 1h` per `identifier` (Fail-Closed with memory fallback).
- `register`: `5 / 15m` per IP + `15 / 1h` per `/24` IPv4 subnet (Fail-Closed).
- `refresh`: `30 / 15m` per IP (Fail-Closed).
- `api` (default): `120 / 60s` per `userId` (authenticated, cost 1 read / 3 write) or `120 / 60s` per IP (anonymous) (Fail-Open on Redis outage).
