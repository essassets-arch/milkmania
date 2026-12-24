# Security Audit — Milk Mania (Organic HILLS™)
- **Last Audited:** `2026-12-24` *(Post-Remediation Re-Audit)*
- **Commit / Release:** `main` (ADR-019 Security Fortress Hardening)
- **Overall Score:** **`9.3 / 10`** (*All 9 Categories >= `9.3 / 10` · ESS Security Maturity: Level 4.5 / 5*)
- **Overall Status:** `PASS (All 9 Code/Config Audit Findings Resolved & Unit-Tested; Online CVE/Container Scans & Live VPS Password Rotation Checklist Noted Below)`

## Category Score Summary (Before vs. After Remediation)
| Category | Before | After | Status |
| :--- | :---: | :---: | :--- |
| Rate Limiting & Abuse Defense (Nginx L7 `limit_req`/`limit_conn` + real-IP trust + Redis multi-tier + `/notify-stock` limit) | 7.8 | **9.3** | PASS |
| Authentication & Sessions (No prod `123456`/`devOtp`, `timingSafeEqual` OTP, AES-256-GCM TOTP 2FA + backup codes, HS256 pin) | 7.2 | **9.3** | PASS |
| Authorization, RBAC & IDOR (8-guard default-deny stack, `138` `@RequireAuthority`, role-locked MFA & DPDP endpoints) | 9.2 | **9.4** | PASS |
| Input Validation, SQLi & XSS (`ValidationPipe`, `0` unsafe raw SQL, `0` user-input `dangerouslySetInnerHTML`, strict `CSP`) | 9.3 | **9.4** | PASS |
| CSRF, CORS & HTTP Security Headers (HMAC double-submit CSRF + Origin check + `CSP` + HTTPS `HSTS` + `Permissions-Policy`) | 7.8 | **9.3** | PASS |
| Financial Integrity & Webhooks (`rawBody` HMAC capture, `±300s` replay window, `31` `FOR UPDATE` locks incl. webhook customer lock) | 7.6 | **9.4** | PASS |
| File Uploads & Media Security (`file-type` magic bytes + `sharp` EXIF GPS strip + review PDF blocked via `saveValidatedImageOnly`) | 7.4 | **9.3** | PASS |
| Infrastructure, Docker, Secrets & Logging (All 6 app containers non-root `read_only: true` + `cap_drop: ALL`, fetch timeouts, `0` leaked secrets) | 8.4 | **9.3** | PASS |
| Privacy, DPDP & SEO Security (`GET /auth/my-data-export`, EXIF GPS stripping, Consent banner, `/privacy`, 3-layer `noindex`) | 8.6 | **9.3** | PASS |

## Security Controls & Findings Ledger
| ID | Severity | Status | Area / File | Finding | Remediation / Verification |
| :--- | :--- | :--- | :--- | :--- | :--- |
| AUD-H01 | HIGH | **RESOLVED** | `apps/api/src/modules/public-store/public-store.service.ts` | Silent `'123456'` fallback & `devOtp` JSON leak in production. | Blocked static fallback in `NODE_ENV=production` unless explicit `OTP_SANDBOX_MODE=true` + `OTP_STATIC_CODE`, removed `devOtp` in production, added `timingSafeEqual` + 5-attempt cap. Verified by `public-store.service.spec.ts`. |
| AUD-H02 | HIGH | **RESOLVED** | `apps/api/src/bootstrap.ts`, `apps/api/src/modules/payments-gateway/*` | Missing `req.rawBody` capture, missing timestamp skew window, and unlocked `customer_profiles` row in Cashfree webhook. | Captured `req.rawBody` in `express.json({ verify })`, enforced `±300s` timestamp skew check, locked `customer_profiles` `FOR UPDATE`. Verified by `payments-gateway.service.spec.ts` (`3/3`). |
| AUD-M01 | MEDIUM | **RESOLVED** | `infra/nginx.prod.conf` | Missing Nginx L7 rate/conn limits, `CSP`, `HSTS`, and `Permissions-Policy`. | Added `limit_req_zone` (`oh_auth_ip`, `oh_api_ip`), `limit_conn_zone` (`40`/IP) with trusted private proxy `set_real_ip_from`, scoped `CSP`, HTTPS-conditional `HSTS`, and `Permissions-Policy`. |
| AUD-M02 | MEDIUM | **RESOLVED** | `apps/api/src/common/uploads/receipt-storage.service.ts`, `reviews.service.ts` | Missing `sharp` EXIF GPS stripping and review PDF inline risk. | Re-encoded JPG/PNG/WebP through `sharp` (stripping EXIF/GPS & rejecting polyglots); switched reviews to `saveValidatedImageOnly()`. Verified by `receipt-storage.service.spec.ts` (`3/3`). |
| AUD-M03 | MEDIUM | **RESOLVED** | `apps/api/src/common/crypto/*`, `apps/api/src/modules/auth/*`, `admin-web`, `finance-web` | Missing 2FA/MFA for `SUPER_ADMIN` and `FINANCE`. | Added AES-256-GCM + RFC 6238 TOTP MFA + 8 single-use backup codes + migration `20261224120000_admin_totp_mfa` + Admin/Finance login & Settings UI. Verified by `totp-crypto.spec.ts` (`3/3`). *(Ops action: rotate seeded passwords & remove `SEED_*` from VPS `.env`.)* |
| AUD-M04 | MEDIUM | **RESOLVED** | `public-store.service.ts`, `v3-commerce.controller.ts` | Staff role phone enumeration on `requestOtp` & missing `@RateLimit('register')` on `/public/notify-stock`. | Replaced role-disclosing error with role-agnostic message; added `@RateLimit('register')` to `/public/notify-stock`. Verified by `public-store.service.spec.ts`. |
| AUD-L01 | LOW | **RESOLVED** | `apps/api/src/modules/auth/strategies/jwt.strategy.ts` | Missing explicit `algorithms: ['HS256']`. | Pinned `algorithms: ['HS256']`. |
| AUD-L02 | LOW | **RESOLVED** | `captcha.service.ts`, `public-store.service.ts`, `payment-gateway.adapter.ts` | Missing explicit outbound `fetch()` timeouts. | Added `AbortSignal.timeout(8000)` to Captcha, WhatsApp, and Cashfree HTTP calls. |
| AUD-L03 | LOW | **RESOLVED** | `infra/docker-compose.prod.yml`, `calendar.service.spec.ts` | Web containers lacked `read_only: true` + `tmpfs`; `calendar.service.spec.ts` had hardcoded past dates. | Added `read_only: true` + `tmpfs` (`/tmp` + `.next/cache`) to all 5 web containers; updated `calendar.service.spec.ts` to dynamic future IST dates (`96/96` API tests passing). |
| SEC-001 | INFO | **PASS** | Automated Test Suites & Static Scans | Full local security & regression verification. | `apps/api` (`25/25` suites, `96/96` tests + `nest build`), `packages/shared` (`42/42`), `admin-web` (`16/16` + `tsc`), `finance-web` (`8/8` + `tsc`), `customer-web` (`13/13`), `0` leaked secrets, `0` unsafe raw SQL. |
| SEC-002 | INFO | **UNVERIFIED** | Live Online Dependency & Container Scans | `pnpm audit --omit=dev`, `trivy`, and external pen-test require live internet / VPS runtime. | Run `pnpm audit --omit=dev` on VPS after deploy. |
