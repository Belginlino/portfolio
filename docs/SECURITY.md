# Security & Privacy Architecture

## 1. Secret Management

- `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, and `ADMIN_API_KEY` are stored exclusively as **Cloudflare Worker Secrets** (`wrangler secret put`).
- No secrets are present in `src/`, `index.html`, `wrangler.jsonc`, or Git history.

## 2. Admin Endpoint Protection

- Every `/api/admin/*` route requires either:
  1. A valid **Cloudflare Access JWT** (`Cf-Access-Jwt-Assertion` / `CF_Authorization` cookie) verified via RS256 against Cloudflare's JWKS certs, **OR**
  2. A valid `Authorization: Bearer <ADMIN_API_KEY>` verified with constant-time comparison.
- If neither authentication mechanism is configured, the Worker **fails closed** (`503` / `401`) so private analytics data is never exposed publicly.
- `public/_headers` sets `X-Robots-Tag: noindex, nofollow` on `/admin` and `/admin/*`.

## 3. Input Validation, Rate Limiting & SQL Safety

- `POST /api/track` enforces:
  - Origin allowlist (`ALLOWED_ORIGINS`)
  - 16 KB max payload size & max 20 events per batch
  - Strict event name allowlist (`session_start`, `page_view`, `page_navigation`, `project_view`, `contact_submit`, `session_end`)
  - Automatic stripping of sensitive keys (`password`, `token`, `secret`)
  - D1-backed SHA-256 IP rate limiting (60 req/min for tracking, 120 req/min for admin)
- All D1 SQL queries use parameterized `.prepare(...).bind(...)` statements.

## 4. Privacy & Data Retention

- **No raw IP storage:** Transient IPs are only hashed with SHA-256 for rate-limit windows.
- **No invasive fingerprinting:** Only coarse device category, browser family, and OS are parsed.
- **Consent-gated:** Optional analytics are not sent until the visitor accepts via `CookieConsent.tsx`.
- **Automated retention:** Records older than `RETENTION_DAYS` (default `90`) are pruned daily during the scheduled Cron run, and individual anonymous visitor records can be deleted via `DELETE /api/admin/visitor/:id` or the Visitors dashboard.
