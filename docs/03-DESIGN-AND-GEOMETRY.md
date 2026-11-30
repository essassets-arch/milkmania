# Visual Direction, Plain-Language Copy & Geo Geometry Spec

## 1. Organic HILLS™ Brand & Color Tokens
- **Logo Source:** `packages/shared/assets/brand/` (Gaay Mata line-art cow under deep forest-green tree, earthy dark brown trunk, rolling hills, motto `|| सर्वे संतु निरामया ||`)
- **Palette:**
  - Canvas: `#FAF8F4` | Surface: `#FFFFFF` | Subtle: `#F2EFE9`
  - Primary Forest Green: `#0E7A3E` (Hover `#095E2F`, Soft `#E8F5ED`)
  - Earthy Brown: `#4A3525` (Soft `#F4ECE6`) | Warm Accent: `#C88A2B`
  - Text Primary: `#231A13` | Secondary: `#5C4A3B` | Muted: `#7A6859` | Border: `#E4DDD3`
  - Semantic Status: Success `#0E7A3E`, Warning `#B45309`, Danger `#B91C1C`, Info `#1D4ED8`

## 2. Plain-Language Copy Rules
- Every status, button, validation error, and API `userMessage` uses plain everyday words:
  - `PENDING_APPROVAL` -> `Waiting for approval`
  - `PENDING_REVIEW` -> `Waiting for check`
  - `OUT_FOR_DELIVERY` -> `On the way`
  - `VALIDATION_ERROR` -> `Please check the highlighted details and try again.`
  - `RATE_LIMITED` -> `Too many tries right now. Please wait a bit and try again.`
- `BANNED_UI_TERMS` in `@milkmania/shared` guards all 4 panels against leaking raw enums, HTTP status codes, or developer jargon.

## 3. Web Sidebar Information Architecture (4 Zones)
1. **Core (Daily Ops):** Overview, Today's Supply / Payment Checks, Orders / Accounts
2. **Management:** Customers, Delivery Boys, Delivery Areas (Map), Milk Pouches, Extra Products & Banners
3. **Insights:** Billing & Finance Reports
4. **System (Pinned Bottom):** Activity Log (`AuditLog`), Account & Settings

## 4. Expo EAS Store Readiness Spec
- Both `apps/delivery-app` and `apps/consumer-app` target EAS cloud builds (`eas.json` with `development`, `preview`, `production` profiles), eliminating any macOS requirement for iOS builds.
- `app.json` configures `ios.infoPlist.ITSAppUsesNonExemptEncryption: false`, location/media permission strings in plain language, and `1024x1024` Organic HILLS™ square emblem icons/adaptive icons.

## 5. GeoJSON / Leaflet Ring & Point-in-Polygon Geometry
- **Storage Contract (`DeliveryZone.geoJsonPolygon`):** GeoJSON `Polygon` with `[lng, lat]` coordinates, closed outer ring (`first === last`, minimum 4 coordinate pairs / 3 unique vertices), plus denormalized `minLat`, `maxLat`, `minLng`, `maxLng` bounding box.
- **Leaflet Contract:** `[lat, lng]` open ring converted losslessly via `leafletLatLngsToGeoJsonPolygon` and `geoJsonPolygonToLeafletLatLngs` in `@milkmania/shared`.
- **Containment Law (`isPointInPolygon`):** Fast bounding-box pre-check -> exact segment collinearity check (`isPointOnSegment`, `eps = 1e-9`) returning `true` on vertices/edges -> standard ray-casting over outer ring (`coordinates[0]`) and exclusion of interior hole rings (`coordinates.slice(1)`).
