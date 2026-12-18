# Deployment Guide (Cloudflare Pages + Worker)

## 1. Deploy the Cloudflare Worker Backend

```powershell
cd D:\Documents\Projects\lino_portfolio\worker
npm run typecheck
npm run deploy
```

Note the deployed Worker URL (e.g., `https://belgin-visitor-intelligence.<your-subdomain>.workers.dev`).

## 2. Route `/api/*` on `belginlino.in` (Recommended)

To serve the frontend and API on the same origin (`https://belginlino.in/api/*`):

1. Open **Cloudflare Dashboard** -> `belginlino.in` -> **Workers Routes**.
2. Click **Add route**:
   - **Route:** `belginlino.in/api/*`
   - **Worker:** `belgin-visitor-intelligence`
3. (Alternative) If using `workers.dev` directly, set `VITE_ANALYTICS_API_URL=https://belgin-visitor-intelligence.<your-subdomain>.workers.dev` in Cloudflare Pages environment variables before building.

## 3. Configure Cloudflare Access for `/admin` (Recommended)

1. Open **Cloudflare Zero Trust** -> **Access** -> **Applications** -> **Add an application** -> **Self-hosted**.
2. Set Application Domain:
   - `belginlino.in/admin*` and `belginlino.in/api/admin*`
3. Add an **Allow** policy restricted to your email address.
4. Copy your **Team Domain** (e.g., `yourteam` from `yourteam.cloudflareaccess.com`) and **Application Audience (AUD) Tag**.
5. Set `CF_ACCESS_TEAM_DOMAIN` and `CF_ACCESS_AUD` in `worker/wrangler.jsonc` under `vars` and redeploy the Worker (`npm run deploy`).

## 4. Deploy Frontend to Cloudflare Pages

```powershell
cd D:\Documents\Projects\lino_portfolio
npm run lint
npm run build
git add .
git commit -m "feat(analytics): add BELGIN Visitor Intelligence System"
git push origin main
```

## 5. Post-Deployment Verification

```powershell
# 1. Health check
curl.exe -i https://belginlino.in/api/health

# 2. Verify admin endpoint is protected (must return 401)
curl.exe -i https://belginlino.in/api/admin/overview

# 3. Verify Cron Trigger in Cloudflare Dashboard -> Workers -> Triggers
```
