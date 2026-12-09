# Project Memory Map — Milk Mania (Organic HILLS™)

- **Project Type:** `SAAS_APP`
- **Primary Stack:** pnpm (`12.11.2`) + Turborepo + TypeScript (`~5.8.3`) + NestJS 11 + Prisma `6.19.3` + PostgreSQL 16 + Redis 7 + Next.js + Expo
- **Hosting Target:**
  - **Production (LIVE):** Contabo VPS (`95.111.242.173`, `/home/ubuntu/milkmania`) via `infra/docker-compose.prod.yml` + `milkmania-nginx` (`127.0.0.1:8101->80`) behind host Nginx + Let's Encrypt HTTPS:
    - Super Admin Web: `https://organic.emperorsmartsolutions.com/`
    - Dedicated Finance Web (`NEXT_PUBLIC_BASE_PATH=/finance-panel`): `https://organic.emperorsmartsolutions.com/finance-panel`
    - Dedicated Vendor Web (`NEXT_PUBLIC_BASE_PATH=/vendor`, Phase 1): `https://organic.emperorsmartsolutions.com/vendor`
    - REST API: `https://organic.emperorsmartsolutions.com/api/v1` (health: `/api/v1/health/ready`)
  - **Local Dev:** Docker Compose (`postgres:5433`, `redis:6379`, `api:4000`, `admin-web:3000`, `finance-web:3001`, `vendor-web:3002`)
  - **Mobile Apps:** Direct Android APKs (`OrganicHILLS-DeliveryBoy.apk`, `OrganicHILLS-Consumer.apk`) + EAS Cloud Builds (iOS App Store without MacBook & Google Play)
- **Last Updated:** `2026-12-09`

## 1. Authoritative Directory Ownership
| Directory | Owns | Strictly Forbidden Here |
| :--- | :--- | :--- |
| `packages/shared/` | Enums, Zod schemas, Organic HILLS™ tokens/brand, plain-language copy, paise/IST/GeoJSON+PIP helpers | Prisma/DB clients, Express/Next/RN runtime code |
| `apps/api/` | NestJS 11 REST API (`/api/v1/*`), Prisma 19-model `cuid()` schema/migrations/seed, Argon2id auth, RBAC, Redis rate limits, `AuditLog` | Frontend UI components |
| `apps/admin-web/` | Super Admin Next.js web panel (`3000`) — App Router, Leaflet+Geoman OSM map, Vendor & 0-0 Sheet, COD Cash, Salaries & Leave Cover, 7 PM Cutoff Settings, role-isolated `SUPER_ADMIN` auth | Direct DB queries, hardcoded secrets |
| `apps/finance-web/` | Dedicated Finance Next.js web panel (`3001`) — App Router, receipt zoom/review, billing, ledger, Partner Salaries, COD Cash Handovers, role-isolated `FINANCE` auth | Direct DB queries, hardcoded secrets |
| `apps/vendor-web/` | Dedicated Milk Vendor Next.js web panel (`3002`, `NEXT_PUBLIC_BASE_PATH=/vendor`) — Daily Demand, Bulk Batch Import & Partner Dispatch, 0-0 Reconciliation & Live-Camera Leakage Proof Review (`VENDOR` auth) | Direct DB queries, hardcoded secrets |
| `apps/customer-web/` | Public Customer Website (`3003`, `NEXT_PUBLIC_BASE_PATH=/store` or `/`) — Open guest storefront (Milk, Ghee, Vegetables, Seasonal), order-time Mobile OTP + GPS pin onboarding, smart checkout (Cashfree / Partial COD / COD + Coupons), synced Daily Milk Calendar | Direct DB queries, hardcoded secrets |
| `apps/delivery-app/` | Delivery Boy React Native Expo app (EAS ready) — Straight-line sequence reorder & society grouping, 1-tap Mark Delivered + COD cash, live-camera-only leakage proof, monthly salary & cash-in-hand meter | Direct DB queries, hardcoded secrets |
| `apps/consumer-app/` | Consumer React Native Expo app (EAS ready) *(M5)* | Direct DB queries, hardcoded secrets |
| `infra/` | `docker-compose.yml`, `docker-compose.prod.yml` (Postgres + Redis `--requirepass` + API + `admin-web` + `finance-web` + `vendor-web` + `nginx`), `nginx.prod.conf`, `Dockerfile.api`, `Dockerfile.web` | Plaintext production secrets |
| `tests/e2e/` | Independent Opaque-Box E2E Test Suite (201 specs across Tiers 1–5: `84 + 84 + 18 + 8 + 7`) | Edits by feature workers |

## 2. Critical Source-of-Truth Files
- **Shared Contracts & Math:** `packages/shared/src/index.ts` (`enums.ts`, `brand.ts`, `copy.ts`, `contracts.ts`, `money.ts`, `date-ist.ts`, `geo.ts`, `operations.ts`)
- **Brand Assets Generator:** `scripts/prepare-brand-assets.mjs` -> `packages/shared/assets/organic-hills-logo.jpg` & `packages/shared/assets/brand/*`
- **Database Schema & Seed:** `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/{...,20261208120000_delivery_partner_cash_entries,20261208143000_customer_reviews_replies_and_links,20261208153000_leakage_claim_optional_allocation,20261209103000_vendor_supplied_products,20261209111500_delivery_zone_city_and_vendor,20261209113000_delivery_partner_non_criminal_cert}/migration.sql`, `apps/api/prisma/seed.ts` (31 models including `DeliveryZone` with `city` & `assignedVendorId` -> `VendorProfile`, `VendorSuppliedProduct` + `VendorProductCategory` for multi-product vendor catalogs with weight/price rows in integer paise, `DeliveryPartnerCashEntry`, `CustomerReview` with official Super Admin replies & order/product links, `LeakageClaim` with optional `allocationId` for standalone leakage reporting before vendor dispatch, `OperationalRule`, `MilkPouch` with `imageUrl`, `DeliveryBoyProfile` with KYC fields including Aadhaar, PAN & Non-Criminal Certificate, `VendorProfile` with location fields, `VendorBoyAllocation` with `allocatedVolumeMl`, `Coupon` with `isVoucher`/`assignedCustomerId`/`sharedAt`, `VendorDailyBatch`, `CustomerSocietyGroup`, `DeliveryBoyLeaveSubstitution`, `DeliverySalaryStatement`, `CodCashCollection`, `CodCashHandover`)
- **API Pipeline & Guards:** `apps/api/src/bootstrap.ts`, `apps/api/src/app.module.ts`, `apps/api/src/common/prisma/prisma.service.ts` (`runInTransaction` with `{ maxWait: 10000, timeout: 15000 }`), `apps/api/src/common/pipes/parse-entity-id.pipe.ts`, `apps/api/src/common/decorators/is-ist-date.decorator.ts`, `apps/api/src/common/uploads/receipt-storage.service.ts` (`file-type` magic bytes + UUID non-webroot storage), `apps/api/src/common/captcha/captcha.service.ts` (Turnstile/reCAPTCHA server verification), `apps/api/src/common/guards/{ip-rate-limit,jwt-auth,maintenance,csrf,roles,permissions,user-rate-limit}.guard.ts`, `apps/api/src/common/filters/all-exceptions.filter.ts` (including `P2028` -> `503 SERVICE_UNAVAILABLE` and `MulterError` -> `413 UPLOAD_TOO_LARGE` / `400 VALIDATION_ERROR`)
- **Authoritative Effective Daily Milk Resolver:** `apps/api/src/modules/calendar/effective-milk.resolver.ts` (shared by `calendar`, `deliveries`, `supply` reconciliation, and `finance` billing via `resolveForCustomersInDateRange`, resolving active `MilkPouchPriceHistory` unit prices by IST `dateYmd`)
- **Web Panels (`M4`):**
  - `apps/admin-web/` (`:3000`): `src/lib/{api-client,admin-api,auth-context,copy,format,types}.ts`, `src/components/{layout/AdminShell,layout/AuthGuard,zones/ZoneMapEditor,zones/ZoneMapWrapper,ui/*}.tsx`, routes `/`, `/login`, `/zones`, `/customers`, `/delivery-boys`, `/milk-pouches`, `/supply`, `/catalog`, `/orders`, `/payments`, `/finance`, `/activity`, `/settings`, `public/brand/*`, `src/app/icon.png`
  - `apps/finance-web/` (`:3001`): `src/lib/{api-client,finance-api,auth-context,copy,format,types}.ts`, `src/components/{layout/FinanceShell,layout/AuthGuard,finance/ReceiptZoomViewer,finance/PaymentReviewDrawer,ui/*}.tsx`, routes `/`, `/login`, `/payments`, `/accounts`, `/accounts/[customerId]`, `/billing`, `/ledger`, `/supply`, `/activity`, `public/brand/*`, `src/app/icon.png`
- **Mobile Apps (`M5`):**
  - `apps/delivery-app/` (`@milkmania/delivery-app`, Expo SDK 58, `in.organichills.delivery`, `DELIVERY_BOY` role guard): `App.tsx`, `index.ts`, `app.json`, `eas.json`, `metro.config.js`, `assets/{icon,adaptive-icon,splash-icon,brand-banner,brand-horizon}.png`, `src/theme.ts`, `src/components/ui.tsx`, `src/lib/{api-client,auth-context,copy,delivery-api,env,format,token-storage,types}.ts`, `src/screens/{LoginScreen,TodayRouteScreen,AddCustomerScreen,MySubmissionsScreen,AccountScreen}.tsx`
  - `apps/consumer-app/` (`@milkmania/consumer-app`, Expo SDK 58, `in.organichills.consumer`, `CONSUMER` role guard): `App.tsx`, `index.ts`, `app.json`, `eas.json`, `metro.config.js`, `assets/{icon,adaptive-icon,splash-icon,brand-banner,brand-horizon}.png`, `src/theme.ts`, `src/components/ui.tsx`, `src/lib/{api-client,auth-context,consumer-api,copy,env,format,token-storage,types}.ts`, `src/screens/{LoginScreen,RegisterScreen,HomeScreen,CalendarScreen,ExtrasScreen,PaymentsScreen,AccountScreen}.tsx`

## 3. Active Endpoints & Routes (M1 + M2 + M3 Scope)
- **Health (`@Public()`, `@RateLimit('skip')`):**
  - `GET /api/v1/health`
  - `GET /api/v1/health/ready`
- **Auth (`/api/v1/auth`):**
  - `GET /api/v1/auth/csrf` (`@Public()`)
  - `POST /api/v1/auth/login` (`@Public()`, `@SkipCsrf()`, `@RateLimit('login')`)
  - `POST /api/v1/auth/register` (`@Public()`, `@SkipCsrf()`, `@RateLimit('register')`, delegates zone matching to `ZonesService.findZoneForCoordinates`)
  - `POST /api/v1/auth/refresh` (`@Public()`, `@RateLimit('refresh')`)
  - `POST /api/v1/auth/logout` (`@Authenticated()`)
  - `POST /api/v1/auth/change-password` (`@Authenticated()`, Argon2id verify + revokes other active sessions)
  - `GET /api/v1/auth/me` (`@Authenticated()`, includes active `staffRole.permissions` for `STAFF`)
- **Delivery Boys (`@Roles('SUPER_ADMIN')`, `:id` via `ParseEntityIdPipe`):**
  - `GET /api/v1/delivery-boys`, `POST /api/v1/delivery-boys`, `GET /api/v1/delivery-boys/:id`, `PATCH /api/v1/delivery-boys/:id`, `DELETE /api/v1/delivery-boys/:id`, plus private KYC document endpoints `POST/GET/DELETE /api/v1/delivery-boys/:id/documents/:docType` (`aadhaar` | `pan` | `non-criminal`, validated via `ReceiptStorageService`)
- **Delivery Zones (`/api/v1/zones`):**
  - `GET /api/v1/zones`, `GET /api/v1/zones/:id` (`@Roles('SUPER_ADMIN', 'FINANCE')`)
  - `POST /api/v1/zones`, `POST /api/v1/zones/test-point`, `PATCH /api/v1/zones/:id`, `DELETE /api/v1/zones/:id` (`@Roles('SUPER_ADMIN')`)
- **Customers (`/api/v1/customers`):**
  - `GET /api/v1/customers`, `GET /api/v1/customers/:id`, `GET /api/v1/customers/:id/calendar` (`@Roles('SUPER_ADMIN', 'FINANCE')`)
  - `POST /api/v1/customers`, `PATCH /api/v1/customers/:id`, `DELETE /api/v1/customers/:id`, `POST /api/v1/customers/:id/approve`, `POST /api/v1/customers/:id/reject` (`@Roles('SUPER_ADMIN')`)
  - `POST /api/v1/customers/submit`, `GET /api/v1/customers/my-submissions` (`@Roles('DELIVERY_BOY')`)
- **Milk Catalog (`/api/v1/milk-pouches`):**
  - `GET /api/v1/milk-pouches`, `GET /api/v1/milk-pouches/:id` (`@Authenticated()`, `isActive: true` enforced for `CONSUMER` & `DELIVERY_BOY`; resolves today's IST active `MilkPouchPriceHistory` rate)
  - `POST /api/v1/milk-pouches`, `PATCH /api/v1/milk-pouches/:id`, `DELETE /api/v1/milk-pouches/:id` (`@Roles('SUPER_ADMIN')`, soft-delete; supports optional `effectiveFromDate` IST date to record `MilkPouchPriceHistory` snapshots and syncs `milkPouch.priceMinor` strictly to today's IST active price)
- **Consumer Calendar & Leaves (`/api/v1/calendar`, `@Roles('CONSUMER')` + Admin on-behalf):**
  - `GET /api/v1/calendar/my-plan`, `PUT /api/v1/calendar/my-plan`, `PUT /api/v1/calendar/customers/:customerId/plan` (`SUPER_ADMIN`/`STAFF`), `GET /api/v1/calendar/month`, `PUT /api/v1/calendar/override`, `GET /api/v1/calendar/leaves`, `POST /api/v1/calendar/leaves` (`FOR UPDATE` + active overlap check -> `409 OVERLAPPING_LEAVE`), `DELETE /api/v1/calendar/leaves/:id`
- **Delivery Boy Daily Route (`/api/v1/deliveries`, `@Roles('DELIVERY_BOY')` + Admin auto-assign):**
  - `GET /api/v1/deliveries/today`, `GET /api/v1/deliveries/route?date=YYYY-MM-DD` (leave-substitution aware, sorted `societyGroup.sortOrder -> routeSequenceOrder -> fullName`)
  - `GET/POST /api/v1/deliveries/society-groups`, `PATCH/DELETE /api/v1/deliveries/society-groups/:id`
  - `PATCH /api/v1/deliveries/sequence` (atomic straight-line sequence + society assignment), `POST /api/v1/deliveries/optimize-sequence` (nearest-neighbor proximity sequencing), `POST /api/v1/deliveries/auto-assign/:customerId` (weighted rider scoring & assignment)
  - `POST /api/v1/deliveries/mark-delivered` (1-tap delivered setting `actualDeliveredByBoyId` + optional `codCollectedMinor` + geofence distance check)
  - `POST /api/v1/deliveries/leakage-claims` (multipart live-camera photo validated via `ReceiptStorageService`)
- **Operational Cutoff Rules, Pincodes & Waitlist (`/api/v1/settings`):**
  - `GET /api/v1/settings/operational-rules` (`@Authenticated()`), `PATCH /api/v1/settings/operational-rules` (`@Roles('SUPER_ADMIN')`, default `19:00 IST` enforced in `CalendarService`)
  - `GET/POST/DELETE /api/v1/settings/pincodes` & `GET /api/v1/settings/waitlist` (`SUPER_ADMIN` / `STAFF` with `MANAGE_CATALOG`)
- **Vendor & 0-0 Reconciliation (`/api/v1/vendor`):**
  - `GET/POST /api/v1/vendor/vendors` (`SUPER_ADMIN` / `FINANCE` / `STAFF` `MANAGE_VENDOR_OPS`, supports single `Vendor Name` syncing `companyName` + multi-category `suppliedProducts[]` with pack weight & integer-paise price across `MILK`, `GHEE`, `VEGETABLES`, `FRUITS`, `SEASONAL_FRUITS`, `DAIRY`, `OTHER`), `PATCH/DELETE /api/v1/vendor/vendors/:id`, `GET /api/v1/vendor/demand?date=YYYY-MM-DD` (all approved active customers including zone-linked fallback & unassigned demand, baseline-vs-override bulk deltas, `customDemandChanges`, dairy-wide `pouchBreakdown`, `unassignedDemand`, `cutoff` status), `GET /api/v1/vendor/owner-overview` (includes `tomorrowDemand` + `extraMilkRequestsTomorrow`), `POST /api/v1/vendor/batches`, `POST /api/v1/vendor/batches/:id/allocations` (`FOR UPDATE`), `PATCH /api/v1/vendor/allocations/:id/returns`, `GET /api/v1/vendor/reconciliation`, `POST /api/v1/vendor/leakage/:id/review` (`FOR UPDATE`), `GET /api/v1/vendor/leakage/:id/photo` (IDOR-safe stream)
- **Partner Salaries, Cash Notes & Leave Substitutions (`/api/v1/salary`):**
  - `GET/POST /api/v1/salary/substitutions`, `DELETE /api/v1/salary/substitutions/:id`
  - `GET /api/v1/salary/summary` (includes live `outstandingAdvanceMinor` & `monthCashGivenMinor`), `GET /api/v1/salary/my`, `POST /api/v1/salary/generate`, `POST /api/v1/salary/:id/mark-paid` (`FOR UPDATE` + `Idempotency-Key`, auto-records `SALARY_DEDUCTION` cash entry when `advanceRecoveryMinor > 0`)
  - `GET/POST /api/v1/salary/cash-entries` (`SUPER_ADMIN`/`FINANCE`/`STAFF` `MANAGE_SALARIES`, `FOR UPDATE` + `Idempotency-Key`, tracks `ADVANCE`, `CHANGE_FLOAT`, `EXPENSE_ALLOWANCE`, `BONUS_HANDOUT`, `REPAYMENT` with mandatory notes), `PATCH /api/v1/salary/cash-entries/:id/note`, `POST /api/v1/salary/cash-entries/:id/void` (`SUPER_ADMIN`), `GET /api/v1/salary/cash-entries/my` (`DELIVERY_BOY`)
- **COD Cash-in-Hand Ledger (`/api/v1/cod-cash`):**
  - `GET /api/v1/cod-cash/balances`, `GET /api/v1/cod-cash/my`, `POST /api/v1/cod-cash/collect` (credits customer balance + `LedgerEntry`), `POST /api/v1/cod-cash/handovers` (`FOR UPDATE` + `Idempotency-Key`)
- **Public Storefront, OTP Auth, Catalog Media & Checkout Quote (`/api/v1/public`):**
  - `GET /api/v1/public/catalog` (`@Public()`, includes live approved `reviewCount` & `averageRating` per product), `POST /api/v1/public/media/upload` (`SUPER_ADMIN`, JPG/PNG/WebP <= 5 MB stored in isolated `UPLOAD_DIR/catalog`), `GET /api/v1/public/media/:fileKey` (`@Public()`, immutable cache), `GET /api/v1/public/pincode-check` (`@Public()`, returns linked `zoneId`/`zoneName`/`assignedDeliveryBoyId`), `POST /api/v1/public/detect-location` (`@Public()`, reverse-geocodes GPS `{latitude, longitude}` via OSM Nominatim + polygon/pincode zone matching), `POST /api/v1/public/otp/request` (`@Public()`), `POST /api/v1/public/otp/verify` (`@Public()`, accepts optional `pincode`/`latitude`/`longitude` to auto-assign delivery area at sign-up), `POST /api/v1/public/onboarding` (`@Roles('CONSUMER')`, auto-assigns zone via GPS polygon or 6-digit `pincode`), `PATCH /api/v1/public/my-location` (`@Roles('CONSUMER')`, persists customer pincode/GPS/address and auto-assigns delivery zone & partner), `POST /api/v1/public/checkout-quote` (`@Public()`)
- **Delivery Zones & Auto-Pincode Detection (`/api/v1/zones`):**
  - `GET /api/v1/zones/search-place?q=...` (`SUPER_ADMIN`/`STAFF`, cached OSM Nominatim city/locality/pincode search for the map), `POST /api/v1/zones/detect-pincodes` (`SUPER_ADMIN`/`STAFF`, OSM Nominatim reverse-geocoding of polygon centroid + interior midpoints), `POST/PATCH /api/v1/zones` (persists `city`, `assignedVendorId` Vendor/Warehouse, `assignedDeliveryBoyId` Delivery Partner, `name`, polygon & pincodes) and `POST /api/v1/settings/pincodes` (`zoneId`) auto-sync `ServiceablePincode.zoneId` and backfill unassigned customers in those pincodes; `CustomerProfile.pincode` (projected in `AuthService`) enables pincode-based fallback zone & partner auto-assignment across `/auth/register`, `/public/otp/verify`, `/public/onboarding`, `/public/my-location`, `/deliveries/auto-assign/:customerId`, and `/customers`.
- **Coupons & Customer Vouchers (`/api/v1/coupons`) & Payment Gateway Webhooks (`/api/v1/payments/webhooks`):**
  - `GET/POST/PATCH/DELETE /api/v1/coupons` (`SUPER_ADMIN`, supports `isVoucher`, customer-locked `assignedCustomerId`, and expiry), `POST /api/v1/coupons/:id/mark-shared` (`SUPER_ADMIN`), `POST /api/v1/coupons/redeem-to-wallet` (`CONSUMER`, atomic `FOR UPDATE` flat ₹ voucher credit to billing wallet), `POST /api/v1/coupons/validate` (`@Public()`)
  - `POST /api/v1/payments/webhooks/cashfree` (`@Public()`, `@SkipCsrf()`, HMAC-SHA256 verified + `FOR UPDATE` idempotent ledger settlement)
- **Phase 3 — Sub-User RBAC, Reviews, Tickets, PDF Invoices & Policy CMS:**
  - `GET/POST/PATCH/DELETE /api/v1/team/roles`, `GET/POST/PATCH/DELETE /api/v1/team/staff` (`SUPER_ADMIN` / `STAFF` with `MANAGE_TEAM_ROLES`); active `STAFF` users sign into `admin-web` with permission-filtered navigation and server-enforced `@RequirePermissions(...)` guards
  - `GET /api/v1/reviews/public` (`@Public()`, supports `?productId`, `?rating`, `?hasMedia`, `?page`, `?limit` + `summary` breakdown, `meta` pagination & official replies), `GET /api/v1/reviews/my` (`CONSUMER`, own pending/published reviews + replies), `GET /api/v1/reviews` (`SUPER_ADMIN`/`STAFF` `MANAGE_REVIEWS`, server-side paginated `meta`, `?status`, `?rating`, `?productId`, `?search`, global `summary`, linked product/order), `POST /api/v1/reviews` (`CONSUMER`, defaults `isApproved: false` pending Super Admin approval, validates `addonOrderId`/`addonProductId` and auto-links single-product orders, multipart photo/video <= 25 MB, `AuditLog`), `PATCH /api/v1/reviews/:id/moderate`, `PATCH /api/v1/reviews/:id/reply` (official Organic HILLS™ reply + `AuditLog`), `DELETE /api/v1/reviews/:id` (`SUPER_ADMIN`), `GET /api/v1/reviews/:id/media` (HTTP `Range` `206` video streaming; unapproved media gated to Super Admin / `MANAGE_REVIEWS` Staff / owning Consumer)
  - `POST /api/v1/tickets`, `GET /api/v1/tickets/my`, `GET /api/v1/tickets`, `POST /api/v1/tickets/:id/reply`, `PATCH /api/v1/tickets/:id/status`
  - `GET /api/v1/invoices/order/:orderId/pdf`, `GET /api/v1/invoices/monthly/:month/pdf` (real PDF 1.4 binary downloads)
  - `GET /api/v1/policies/public` (`@Public()`), `GET /api/v1/policies`, `PUT /api/v1/policies/:key` (`SUPER_ADMIN`)
- **Incoming Milk Supply (`/api/v1/supply`):**
  - `GET /api/v1/supply`, `GET /api/v1/supply/reconciliation?date=YYYY-MM-DD`, `GET /api/v1/supply/:id` (`@Roles('SUPER_ADMIN', 'FINANCE')`)
  - `POST /api/v1/supply`, `PATCH /api/v1/supply/:id`, `DELETE /api/v1/supply/:id` (`@Roles('SUPER_ADMIN')`, soft-delete)
- **P2P Payments (`/api/v1/p2p-payments`):**
  - `POST /api/v1/p2p-payments` (`@Roles('CONSUMER')`, multipart `screenshot` validated via `file-type` + `sharp` + optional `Idempotency-Key`)
  - `GET /api/v1/p2p-payments/my` (`@Roles('CONSUMER')`, includes `balanceSummary`)
  - `GET /api/v1/p2p-payments` (`@Roles('FINANCE', 'SUPER_ADMIN', 'STAFF')` with `VIEW_FINANCE`)
  - `GET /api/v1/p2p-payments/:id`, `GET /api/v1/p2p-payments/:id/screenshot` (`@Roles('CONSUMER', 'FINANCE', 'SUPER_ADMIN', 'STAFF')` with `VIEW_FINANCE`, IDOR-safe)
  - `POST /api/v1/p2p-payments/:id/approve`, `POST /api/v1/p2p-payments/:id/reject` (`@Roles('FINANCE', 'SUPER_ADMIN')`, `SELECT ... FOR UPDATE`)
  - `POST /api/v1/p2p-payments/:id/override` (`@Roles('SUPER_ADMIN')`, `APPROVED <-> REJECTED` with compensating `LedgerEntry` + `AuditLog`)
- **Finance & Double-Entry Ledger (`/api/v1/finance`):**
  - `GET /api/v1/finance/summary`, `GET /api/v1/finance/billing`, `GET /api/v1/finance/accounts`, `GET /api/v1/finance/ledger` (`@Roles('FINANCE', 'SUPER_ADMIN')`)
  - `POST /api/v1/finance/adjustments` (`@Roles('SUPER_ADMIN')`, atomic `FOR UPDATE` double-entry `MANUAL_ADJUSTMENT_CREDIT`/`MANUAL_ADJUSTMENT_DEBIT` supporting `CREDIT`, `DEBIT`, and `SET_EXACT_BALANCE`, updating `CustomerProfile.balanceMinor` + `LedgerEntry` + `AuditLog`)
  - `GET /api/v1/finance/ledger/my` (`@Roles('CONSUMER')`, scoped to own `customerProfileId`)
- **Extra Products, Promo Banners & Add-on Orders:**
  - `GET /api/v1/addons`, `GET /api/v1/addons/:id` (`@Authenticated()`, active-only for `CONSUMER` & `DELIVERY_BOY`); `POST/PATCH/DELETE /api/v1/addons` (`@Roles('SUPER_ADMIN')`, soft-delete)
  - `GET /api/v1/promo-banners`, `GET /api/v1/promo-banners/:id` (`@Authenticated()`, active-only for `CONSUMER` & `DELIVERY_BOY`); `POST/PATCH/DELETE /api/v1/promo-banners` (`@Roles('SUPER_ADMIN')`, soft-delete)
  - `POST /api/v1/orders`, `GET /api/v1/orders/my` (`@Roles('CONSUMER')`, sorted `FOR UPDATE` stock lock + `ADDON_ORDER_CHARGE` debit)
  - `GET /api/v1/orders` (`@Roles('SUPER_ADMIN', 'FINANCE', 'STAFF')`, supports `?productId=...` filter + IST date range), `GET /api/v1/orders/product-demand` (product-wise demand breakdown, pending-to-dispatch counts, stock shortfall readiness, and integer-paise totals), `GET /api/v1/orders/:id` (`@Roles('CONSUMER', 'SUPER_ADMIN', 'FINANCE', 'STAFF')`, IDOR-safe)
  - `PATCH /api/v1/orders/:id/status` (`@Roles('SUPER_ADMIN')`, strict state machine; `CANCELLED` restores stock & credits balance)
- **Audit Logs (`@Roles('SUPER_ADMIN', 'FINANCE')`):**
  - `GET /api/v1/audit-logs` (`YYYY-MM-DD` normalized to IST day bounds `istDateStartUtc`/`istDateEndUtc`, full ISO-8601 supported, `fromDate > toDate` rejected with `400 INVALID_DATE_RANGE`)
- **Pagination Bounds (`PaginationQueryDto`):**
  - `page` capped at `1..1000000` (`@Max(1000000)`), `limit` capped at `1..100` (`400 VALIDATION_ERROR` on overflow).

## 3A. Web Panel Routes & Architecture (M4 Scope)
- **`apps/admin-web` (`@milkmania/admin-web`, port `3000`, `SUPER_ADMIN` + active `STAFF` role guard):**
  - `/login`, `/` (Command-Center Overview), `/vendor-ops`, `/supply`, `/orders`, `/tickets`, `/reviews`, `/payments`, `/customers`, `/delivery-boys`, `/salaries`, `/cod-cash`, `/zones` (OSM Leaflet + Geoman + place search + auto-pincode detect), `/milk-pouches`, `/prepaid-packs`, `/catalog`, `/coupons`, `/finance`, `/team`, `/policies` (Legal Policies + shared Help Center FAQs tab), `/activity`, `/settings`.
  - Core files: `src/lib/{api-client,admin-api,auth-context,copy,format,env,types}.ts` (proactive 11-min silent JWT refresh via single-flight `proactiveRefreshSession`), `src/components/ui/SlideOverDrawer.tsx` (full-screen form workspace across all Super Admin sections including COD Cash handover & Salary/Cash-Note forms), `src/components/cms/FaqManagerPanel.tsx`, `src/components/zones/{ZoneMapEditor,ZoneMapWrapper}.tsx`, `src/components/layout/{AuthGuard,AdminShell}.tsx` (60s badge cooldown, 5-Portal Switcher, `Ctrl+K`), `public/brand/*`, `src/app/icon.png`.
- **`apps/finance-web` (`@milkmania/finance-web`, port `3001`, `FINANCE` role guard):**
  - `/login`, `/` (Command-Center Overview), `/payments` (receipt zoom/rotate/lightbox + Approve with `Idempotency-Key` / Reject + Admin override history), `/accounts` & `/accounts/[customerId]` (Ledger, Payments, Billing, Milk Calendar tabs), `/billing` (month/range calculator explicitly showing `leaveDaysExcluded`), `/ledger` (double-entry ledger), `/supply` (read-only cost & reconciliation), `/activity` (read-only audit log).
  - Core files: `src/lib/{api-client,finance-api,auth-context,copy,format,env,types}.ts`, `src/components/finance/{ReceiptZoomViewer,PaymentReviewDrawer}.tsx`, `src/components/layout/{AuthGuard,FinanceShell}.tsx`, `public/brand/*`, `src/app/icon.png`.
- **`apps/customer-web` (`@milkmania/customer-web`, `/store` public storefront + `CONSUMER` self-service):**
  - `/` (Premium Organic Farm D2C storefront: Editorial split hero with bespoke farm photography & live cutoff glass card, "How Daily Milk Works" 3-step flow, Daily Milk Pouches with pouch imagery, Prepaid Saver Packs, Farm Store catalog with Live Search + Saved Wishlist filter + full-bleed cards + product reviews inside `ProductDetailModal`, "Our Farm Purity Promise", Verified Customer Reviews with official replies & `/reviews` link, interactive FAQ Accordion), `/milk-plan` (Sunrise hero + Daily Milk Calendar + Everyday Plan + Vacation Leave), `/orders` (Wallet Balance card, Bill Voucher redemption, 4-step Order Tracker + One-Tap Reorder + Rate & Review button + PDF invoices, UPI receipt upload, Wallet Passbook), `/reviews` (Dedicated Customer Reviews hub with rating breakdown, Write a Review form linked to products/orders + photo/video preview, Community Reviews filters, and signed-in My Reviews approval tracker + official replies), `/support` (Monthly PDF bills, support tickets & replies, searchable FAQ accordion & policies), `/privacy`.
  - Core files: `src/lib/{store-api,store-storage,env}.ts` (`resolvePublicAsset` handles `NEXT_PUBLIC_BASE_PATH`), `src/components/{StoreContext,StoreChrome,AuthOtpModal,PincodeModal,CartCheckoutDrawer,StoreStorySections,StoreV3Widgets,CookieConsentBanner}.tsx`, bespoke photography in `public/images/{hero-farm-morning,farm-purity-story,milk-doorstep-delivery}.jpg`.
- **`apps/delivery-web` (`@milkmania/delivery-web`, port `3004`, `/delivery`, `DELIVERY_BOY` role guard):**
  - `/login` (with progressive lockout + countdown), `/` (My Assigned Delivery Areas & pincodes, Daily Delivery Route with Google Maps navigate, 1-tap Mark Delivered, active Farm Store orders on route, assigned customers with no milk scheduled today / on leave, Leakage photo proof), `/add-customer` (browser GPS pin onboarding), `/submissions` (My Customer Requests), `/account` (Monthly Earnings, COD Cash-in-Hand & Assigned Delivery Areas).
- **Web Auth & Build Contracts:**
  - `src/lib/api-client.ts` (and `customer-web/src/lib/store-api.ts`) sends `X-OH-Portal: admin | finance | vendor | delivery | store` on every request so the API isolates session cookies (`mm_<portal>_access_token`, `mm_<portal>_refresh_token`, `mm_<portal>_csrf`) per portal — keeping all 5 portals signed in simultaneously in one browser (while legacy clients without the header continue using `mm_*` cookies). Holds `csrfToken` in memory, bootstraps `GET /api/v1/auth/csrf` before `/auth/refresh` and `/auth/logout` when null, retries once on `403 CSRF_INVALID`, refreshes once on `401`, and uses `fetchBlob` for private receipt/invoice downloads.
  - `next.config.ts` sets `output: 'standalone'` on Linux/Docker (`infra/Dockerfile.web`) or when `NEXT_OUTPUT_STANDALONE=true`, while avoiding Windows symlink `EPERM` during local `next build`.

## 3B. Mobile Apps Architecture (M5 Scope)
- **`apps/delivery-app` (`@milkmania/delivery-app`, `in.organichills.delivery`, `DELIVERY_BOY` guard):**
  - Auth Stack: `LoginScreen` (eye toggle, `clientType: 'mobile'`, `expo-secure-store` key `oh_delivery_tokens_v1`, single-flight `POST /api/v1/auth/refresh`).
  - Bottom Tabs: `Today` (`TodayRouteScreen` -> `/deliveries/today`, `/deliveries/route?date=YYYY-MM-DD`), `Add Customer` (`AddCustomerScreen` -> `expo-location` GPS pin + `useRef` submit lock -> `POST /api/v1/customers/submit`), `My Requests` (`MySubmissionsScreen` -> `/customers/my-submissions`), `Account` (`AccountScreen` -> sign-out modal -> `POST /api/v1/auth/logout`).
- **`apps/consumer-app` (`@milkmania/consumer-app`, `in.organichills.consumer`, `CONSUMER` guard):**
  - Auth Stack: `LoginScreen`, `RegisterScreen` (`expo-location` GPS pin -> `POST /api/v1/auth/register` with plain-language area/partner match state).
  - Bottom Tabs: `Home` (`HomeScreen` -> balance summary, today's milk, `/promo-banners` deep-link to `Extras`), `Milk Plan` (`CalendarScreen` -> dynamic `/milk-pouches`, `/calendar/my-plan`, `/calendar/month`, `/calendar/override`, `/calendar/leaves`), `Extras` (`ExtrasScreen` -> `/addons`, `POST /api/v1/orders` with `Idempotency-Key`, `/orders/my` 4-step tracking), `Payments` (`PaymentsScreen` -> `expo-image-picker` <= 5MB screenshot -> `POST /api/v1/p2p-payments` `FormData` + `Idempotency-Key`, `/p2p-payments/my` with Bearer-header receipt modal, `/finance/ledger/my` statement), `Account` (`AccountScreen`).
- **Store Readiness & Monorepo Bundling:**
  - Both apps use `Expo SDK 58` (`expo@~58.1.0`, `react@^19.3.0`, `react-native@0.88.1`), local `index.ts` (`registerRootComponent(App)`), `metro.config.js` watching workspace root for `@milkmania/shared`, `eas.json` (`development`, `preview`, `production` cloud iOS/Android profiles), and `app.json` (`ITSAppUsesNonExemptEncryption: false`, plain-language iOS/Android permissions, `1024x1024` Organic HILLS™ icons).

## 4. Non-Negotiable Local Invariants
1. Host Postgres uses port `5433` (`127.0.0.1:5433->5432`) to avoid colliding with host `postgresql-x64-18` on `5432`.
2. Users use soft delete (`deleted_at`); query active users via `deletedAt: null` (`findFirst`, not `findUnique` on `email`/`phone`).
3. Global 5-stage `APP_GUARD` chain (`IpRateLimitGuard -> JwtAuthGuard -> CsrfGuard -> RolesGuard -> UserRateLimitGuard`) is default-deny unless `@Public()`, `@Authenticated()`, or `@Roles(...)` is applied.
4. Progressive login lockout (`LoginLockoutService` in `apps/api/src/common/redis/login-lockout.service.ts`) protects both `/auth/login` and `/public/otp/verify` across all 6 platforms: 5 wrong attempts → 5m pause, then 4 wrong attempts per cycle → 15m → 30m → 60m pause, with live countdown timers and reset on successful login.
5. Refresh token rotation checks `revokedAt: null, replacedById: null` atomically inside `prisma.$transaction`; reuse revokes the entire `familyId` in a committed transaction outside before throwing `401 TOKEN_REUSED`.
6. All money is integer paise (`*Minor`), all business dates use `Asia/Kolkata` (`@db.Date`), and all user-facing messages use plain everyday wording.
