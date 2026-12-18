# Setup Guide (Windows 11 PowerShell)

## Prerequisites

- Node.js 20+ and `npm`
- Cloudflare account (Free Tier)
- Telegram account (for `@BotFather`)
- Wrangler CLI (`npx wrangler` inside `worker/`)

---

## Step 1: Authenticate Wrangler with Cloudflare

```powershell
cd D:\Documents\Projects\lino_portfolio\worker
npx wrangler login
```

## Step 2: Create the Cloudflare D1 Database

```powershell
npx wrangler d1 create belgin-visitor-db
```

Copy the `database_id` printed in the terminal output and paste it into `worker/wrangler.jsonc` under `d1_databases[0].database_id`.

## Step 3: Initialize Database Schema (Local & Remote)

```powershell
npm run db:init:local
npm run db:init:remote
```

## Step 4: Create Telegram Bot & Get Chat ID

1. Open Telegram and message `@BotFather`.
2. Run `/newbot`, choose a name (e.g., `BELGIN Visitor Intelligence`), and copy the **Bot Token**.
3. Start a chat with your new bot (click **Start** or send `/start`).
4. Get your numeric **Chat ID** by messaging `@userinfobot` or opening:
   `https://api.telegram.org/bot<YOUR_BOT_TOKEN>/getUpdates`

## Step 5: Set Cloudflare Worker Secrets

Never store these in `.env` committed to Git or in frontend code:

```powershell
cd D:\Documents\Projects\lino_portfolio\worker
npx wrangler secret put TELEGRAM_BOT_TOKEN
npx wrangler secret put TELEGRAM_CHAT_ID
npx wrangler secret put ADMIN_API_KEY
```

- For `ADMIN_API_KEY`, generate a strong random 32+ character string (e.g. `[System.Guid]::NewGuid().ToString("N") + [System.Guid]::NewGuid().ToString("N")`).

## Step 6: Local Development

Run the Worker locally in Terminal 1:

```powershell
cd D:\Documents\Projects\lino_portfolio\worker
npm run dev
```

Run the Vite frontend in Terminal 2 (optionally pointing `VITE_ANALYTICS_API_URL` in `.env.local` to `http://127.0.0.1:8787`):

```powershell
cd D:\Documents\Projects\lino_portfolio
"VITE_ANALYTICS_API_URL=http://127.0.0.1:8787" | Out-File -Encoding utf8 .env.local
npm run dev
```

Open `http://localhost:5173` and `http://localhost:5173/admin`.
