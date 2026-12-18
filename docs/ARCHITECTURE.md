# BELGIN Visitor Intelligence System — Architecture

## 1. High-Level Architecture

```
+-------------------------------------------------------------------+
|  Browser (https://belginlino.in)                                  |
|  - Public Portfolio (React 19 + Vite 7)                           |
|  - Consent Manager (src/analytics/consent.ts)                     |
|  - Batched Tracker SDK (src/analytics/tracker.ts)                 |
|  - Lazy-Loaded Admin Dashboard (/admin -> src/pages/admin/*)      |
+---------------------------------+---------------------------------+
                                  | HTTPS (POST /api/track, GET /api/admin/*)
                                  v
+-------------------------------------------------------------------+
|  Cloudflare Worker (worker/src/index.ts)                          |
|  - Origin & CORS validation (security.ts)                         |
|  - D1-backed SHA-256 IP rate limiting (security.ts)               |
|  - Cloudflare Access JWT / Bearer Key Auth (security.ts)          |
|  - Batched event ingestion & CF Geo extraction (tracking.ts)      |
|  - Rule-based intelligence & reports (analytics.ts)               |
|  - Cron Trigger (30 15 * * * = 9:00 PM IST) (scheduled.ts)        |
+----------------+---------------------------------+----------------+
                 |                                 |
                 v                                 v
+--------------------------------+   +------------------------------+
| Cloudflare D1 (belgin-visitor-db)| | Telegram Bot API             |
| - visitors                     |   | - New session alerts         |
| - sessions                     |   | - 9:00 PM IST daily summary  |
| - events                       |   +------------------------------+
| - daily_stats                  |
| - contact_leads                |
| - notification_logs            |
| - rate_limits                  |
+--------------------------------+
```

## 2. Free-Tier Quota Optimization

- **Cloudflare Workers:** 100,000 requests/day (Free Tier). Event batching (`FLUSH_INTERVAL_MS = 4000`, `MAX_BATCH_SIZE = 10`) and `sendBeacon` on tab hide minimize HTTP requests per session.
- **Cloudflare D1:** 5,000,000 rows read/day, 100,000 rows written/day, 5 GB storage (Free Tier). All session/visitor/event/daily_stats updates are combined into a single `env.DB.batch([...])` call per flush, and admin overview charts read pre-aggregated `daily_stats`.
- **Cloudflare Cron Triggers:** 1 daily scheduled execution (`30 15 * * *` UTC = 21:00 IST) with idempotency via `notification_logs`.
- **Rule-Based Intelligence:** Runs directly on D1 aggregates at zero external AI API cost.

## 3. Privacy & Data Flow

1. Optional analytics are gated behind `CookieConsent.tsx` (`belgin_analytics_consent`).
2. Anonymous random `visitor_id` (`localStorage`) and 30-minute `session_id` (`sessionStorage`) are used instead of invasive fingerprinting.
3. Raw IP addresses are **never** stored in D1; rate limiting hashes `CF-Connecting-IP` with SHA-256 per time window.
4. Approximate country/region is read from Cloudflare's edge `request.cf` metadata.
