# Scope & Standard Operating Procedure — Milk Mania (Organic HILLS™)

## 1. Goal & Target Audience
Milk Mania (**Organic HILLS™**) is a clean, minimalist, plain-language milk delivery and dairy add-on platform serving four roles:
1. **Super Admin (`SUPER_ADMIN`)** — Web panel (`apps/admin-web`, port `3000`): manages delivery boys, draws OSM delivery boundaries with automatic customer assignment, approves/rejects delivery-boy-submitted customers, configures dynamic milk pouches, tracks incoming milk supply, manages extra products/promo banners/orders, and views/overrides P2P payments.
2. **Finance (`FINANCE`)** — Dedicated 4th Web panel (`apps/finance-web`, port `3001`): reviews consumer P2P payment screenshots (approve/reject), views Super Admin overrides, and manages milk/order billing calculations and customer ledgers.
3. **Delivery Boy (`DELIVERY_BOY`)** — Expo Mobile App (`apps/delivery-app`): views assigned approved customers and daily milk needs (excluding leave dates), and submits new customers for Super Admin approval.
4. **Consumer (`CONSUMER`)** — Expo Mobile App (`apps/consumer-app`): self-registers with address/location pin, sets default milk plan & daily calendar overrides, marks multi-day leave ranges (e.g., 3rd to 7th), uploads P2P payment screenshots, views promotional banners, orders extra products (e.g., Desi Ghee), and tracks order status.

## 2. Locked Milestone Scope (M1–M6)
- **M1 (`M1-foundation-auth`)**: Monorepo, ESS Memory Map, brand assets (`scripts/prepare-brand-assets.mjs`), `packages/shared`, Docker stack (`postgres:5433`, `redis:6379`, `api:4000`), complete 18-model Prisma schema + migration + seed, Health, Auth/4-Role RBAC/CSRF/Redis Rate Limiting, `AuditLog`, Delivery Boy CRUD + unit & integration tests.
- **M2 (`M2-backend-ops`)**: Delivery zones & point-in-polygon assignment, customer registration/submission/approval, dynamic milk pouches, consumer calendar overrides & leave ranges, delivery boy route totals, incoming milk supply.
- **M3 (`M3-backend-finance`)**: P2P payment screenshot upload (`sharp` + magic bytes), Finance approve/reject (`FOR UPDATE` + `Idempotency-Key`), Super Admin override with compensating ledger reversal/re-credit, double-entry ledger & billing calculations, extra products, promo banners & add-on orders.
- **M4 (`M4-web-panels`)**: `apps/admin-web` and `apps/finance-web` Next.js panels with Organic HILLS™ branding, plain-language copy, Leaflet+Geoman OSM map drawing, and headless browser verification.
- **M5 (`M5-mobile-apps`)**: `apps/delivery-app` and `apps/consumer-app` React Native Expo apps configured for EAS cloud builds (iOS App Store without macOS & Google Play Store) + RNTL/Expo checks.
- **M6 (`M6-final-e2e`)**: Full opaque-box E2E suite pass + Tier 5 adversarial hardening + Release Gates.

## 3. Explicit Non-Goals
- No paid map API keys (Google Maps/Mapbox) — use free OpenStreetMap tiles with Leaflet + `@geoman-io/leaflet-geoman-free`.
- No macOS requirement for building iOS mobile binaries — use Expo EAS cloud builds.
- No floating-point currency math anywhere in API, shared, web, or mobile.
- No technical jargon, raw enum codes, or HTTP status numbers displayed in end-user UI copy.

## 4. Role Permissions Matrix (M1)
| Capability | SUPER_ADMIN | FINANCE | DELIVERY_BOY | CONSUMER |
| :--- | :---: | :---: | :---: | :---: |
| Health (`/health`, `/health/ready`) | Public | Public | Public | Public |
| Auth (`/auth/csrf`, `login`, `register`, `refresh`) | Public | Public | Public | Public |
| Profile / Logout (`/auth/me`, `logout`) | Own | Own | Own | Own |
| Delivery Boys (`/delivery-boys*`) | Full CRUD | Denied (403) | Denied (403) | Denied (403) |
| Audit Logs (`/audit-logs`) | Read | Read | Denied (403) | Denied (403) |
