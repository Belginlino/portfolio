# PROJECT ANALYSIS — BELGIN Portfolio & Visitor Intelligence System

**Date:** 2026-12-18  
**Project Root:** `lino_portfolio`  
**Live Domain:** `https://belginlino.in`  
**Repository:** `https://github.com/Belginlino/portfolio`

---

## 1. Existing Project Architecture

### 1.1 Framework, Build Tooling & Dependencies

Inspection of `package.json`, `tsconfig.json`, and `vite.config.ts` confirms:

- **Frontend Framework:** React `19.2.0` with `react-dom` `19.2.0`
- **Language:** TypeScript `5.8.3` (`strict: true`, path alias `@/*` -> `./src/*`)
- **Build Tool:** Vite `7.3.1` with `@vitejs/plugin-react`, `@tailwindcss/vite`, and `vite-tsconfig-paths`
- **Styling:** Tailwind CSS `4.2.1` (`src/styles.css`) using near-black (`#0A0A0A`, `#141414`) and vivid orange (`#FF6A1A`) theme tokens, `Syne`/`Outfit`/`Inter`/`JetBrains Mono` fonts, and `tw-animate-css`
- **Animations:** `framer-motion` `12.38.0` wrapped in `<MotionConfig reducedMotion="user">`
- **UI Primitives & Charts:** Radix UI primitives (`src/components/ui/*`), `lucide-react` `0.575.0`, `sonner` `2.0.7`, and **`recharts` `2.15.4` (already installed)**
- **Form Validation & Email:** `react-hook-form`, `zod`, and FormSubmit AJAX (`https://formsubmit.co/ajax/belginlino485@gmail.com`) in `src/components/sections/Contact.tsx`
- **Package Manager:** `npm` (`package-lock.json` present)
- **Scripts:**
  - `npm run dev` -> `vite`
  - `npm run build` -> `tsc && vite build`
  - `npm run preview` -> `vite preview`
  - `npm run lint` -> `eslint .`
  - `npm run format` -> `prettier --write .`

### 1.2 Routing System

- **No client-side router package** (`react-router-dom` or `@tanstack/react-router`) is installed in `package.json`.
- `.tanstack/tmp/` exists as an inactive leftover directory from an earlier scaffold and is ignored/unused by `vite.config.ts` and `src/`.
- `src/main.tsx` mounts `<App />` directly into `#root`.
- `src/App.tsx` renders a single-page portfolio composed of 10 semantic sections (`Hero`, `About`, `Experience`, `Services`, `TechStack`, `Projects`, `GithubActivity`, `Resume`, `Certifications`, `Contact`) navigated via hash anchors (`#home`, `#about`, `#projects`, etc.).
- `public/_redirects` already configures Cloudflare Pages SPA fallback (`/* /index.html 200`), so paths like `/admin` and `/admin/*` resolve to `index.html` cleanly.

### 1.3 Existing Cloudflare & `.wrangler` Configuration

- **Deployment Target:** Cloudflare Pages (serving `dist/`).
- **Static Configuration:**
  - `public/_redirects`: SPA fallback (`/* /index.html 200`).
  - `public/_headers`: Security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`) and cache-control rules for `/assets/*`, `/og-image.png`, favicons, `robots.txt`, and `sitemap.xml`.
- **`.wrangler/` Directory:** Contains `.wrangler/deploy/config.json` (`{"configPath":"..\\..\\dist\\client\\wrangler.json","auxiliaryWorkers":[]}`) from an earlier template. It is not referenced by `package.json` or `vite.config.ts`.
- **Wrangler CLI:** `wrangler` `4.82.2` is available via `npx wrangler`.
- **Conflict Avoidance:** The new Cloudflare Worker backend will be isolated inside `worker/` with its own `worker/wrangler.jsonc`, `worker/package.json`, and `worker/schema.sql`, leaving root `.wrangler/`, `vite.config.ts`, `public/_redirects`, and `index.html` SEO untouched.

---

## 2. Tracking & Dashboard Integration Points

| Feature                       | Existing File                          | Integration Strategy                                                                                                                                                        |
| :---------------------------- | :------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Route Handling (`/admin`)** | `src/App.tsx`                          | Add lightweight `window.location.pathname` + `popstate` routing for `/admin` (lazy-loaded with `React.lazy` + `Suspense` so portfolio visitors incur zero bundle overhead). |
| **Page View & Navigation**    | `src/App.tsx`                          | Initialize `src/analytics/tracker.ts` on public routes only (skip `/admin`), track initial page view and hash/route navigation without duplicates.                          |
| **Consent Banner**            | `src/App.tsx`                          | Render `<CookieConsent />` on public portfolio routes; gate optional analytics events until consent is granted.                                                             |
| **Project Modal Views**       | `src/components/sections/Projects.tsx` | Trigger `trackProjectView(project.id, project.title)` when a user opens a project card modal (`setActive(project)`).                                                        |
| **Contact Submissions**       | `src/components/sections/Contact.tsx`  | Trigger `trackContactSubmission()` only after voluntary form submission succeeds (never capture passwords or unrequested personal data).                                    |
| **Admin SEO Protection**      | `public/_headers`                      | Optionally add `X-Robots-Tag: noindex, nofollow` for `/admin` and `/admin/*` so search engines never index the private dashboard.                                           |

---

## 3. Proposed File Structure & Changes

### 3.1 Frontend Tracking SDK (`src/analytics/`)

- `src/analytics/consent.ts` — First-party consent state (`localStorage`), grant/revoke helpers, DNT/GPC awareness.
- `src/analytics/device.ts` — Non-invasive device category, browser, and OS parsing (no fingerprinting).
- `src/analytics/session.ts` — Random first-party `visitor_id` (`localStorage`) and `session_id` (`sessionStorage` + 30-min inactivity timeout).
- `src/analytics/events.ts` — Typed event definitions (`session_start`, `page_view`, `page_navigation`, `project_view`, `contact_submit`, `session_end`).
- `src/analytics/tracker.ts` — Lightweight batched queue (`sendBeacon` / `fetch` with offline fallback), duplicate suppression, SPA navigation listener.

### 3.2 Consent UI & Admin Dashboard (`src/components/analytics/`, `src/pages/admin/`)

- `src/components/analytics/CookieConsent.tsx` — Minimal dark/orange banner matching portfolio theme (`#141414`, `#FF6A1A`) with Accept / Essential Only controls.
- `src/pages/admin/AdminLayout.tsx` — Responsive sidebar/topbar shell, date-range selector, auth token / Cloudflare Access session handling, and sub-view navigation.
- `src/pages/admin/Dashboard.tsx` — Overview KPIs, traffic trend chart (`recharts`), device breakdown, and rule-based AI Intelligence insights (explicitly labeled as estimates).
- `src/pages/admin/Visitors.tsx` — Visitor directory (anonymous IDs, new vs returning, country/region, device, search & pagination).
- `src/pages/admin/Sessions.tsx` — Session timeline, landing/exit pages, duration, engagement status.
- `src/pages/admin/Pages.tsx` — Page & project view rankings.
- `src/pages/admin/Sources.tsx` — Referrer & UTM campaign breakdown.
- `src/pages/admin/Reports.tsx` — Daily aggregated reports, contact leads summary, and data retention/deletion controls.

### 3.3 Cloudflare Worker Backend (`worker/`)

- `worker/package.json` — Worker-local scripts (`dev`, `deploy`, `typecheck`, `db:init`) and `@cloudflare/workers-types`.
- `worker/wrangler.jsonc` — Worker configuration, D1 database binding (`DB`), Cron Trigger (`30 15 * * *` = 9:00 PM IST), environment variables (`ALLOWED_ORIGIN`, `RETENTION_DAYS`).
- `worker/schema.sql` — D1 SQLite schema (`visitors`, `sessions`, `events`, `daily_stats`, `contact_leads`, `notification_logs`) with indexes.
- `worker/src/index.ts` — Main fetch & scheduled handler, CORS, routing.
- `worker/src/security.ts` — Origin validation, payload validation, rate limiting, Cloudflare Access JWT / admin bearer verification, SQL parameter safety.
- `worker/src/tracking.ts` — `POST /api/track` ingestion, CF geolocation (`request.cf?.country`, `request.cf?.region`), batch processing, session & visitor upsert.
- `worker/src/telegram.ts` — Telegram Bot API client using `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` secrets (new-session alert & daily 9 PM IST summary).
- `worker/src/analytics.ts` — Admin query endpoints (`/api/admin/overview`, `/visitors`, `/sessions`, `/pages`, `/sources`, `/reports`, plus rule-based insights and retention cleanup).
- `worker/src/scheduled.ts` — Cron job handler for `30 15 * * *` with idempotency via `notification_logs` and zero-activity fallback.

### 3.4 Documentation (`docs/`)

- `docs/ARCHITECTURE.md` — System diagram, data flow, privacy model, free-tier quota analysis.
- `docs/SETUP.md` — Step-by-step Windows PowerShell setup for D1, Telegram Bot, and Cloudflare Access.
- `docs/DEPLOYMENT.md` — Worker & Pages deployment commands and verification checklist.
- `docs/SECURITY.md` — Threat model, secret management, data minimization, and retention/deletion procedures.

---

## 4. Free-Tier & Privacy Guardrails

- **Cloudflare Workers:** 100,000 requests/day free tier — event batching + daily aggregation keeps usage minimal.
- **Cloudflare D1:** 5M rows read/day, 100k rows written/day, 5 GB storage — batched writes and indexed queries stay well within free limits.
- **Privacy:** No raw IP addresses stored, no invasive fingerprinting, no GPS coordinates, no passwords/form secrets stored, and optional analytics gated on user consent.
