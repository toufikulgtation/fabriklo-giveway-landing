# GTATION Giveaway Registration

Landing page + registration form for a ~1,000-product giveaway. Only registered
participants receive a product. Security: **mobile OTP** (one person = one
registration) + **device fingerprint** (one device = one registration) +
database unique constraints. After registering, the page shows
**Already Registered** and later submissions are rejected by the server.

Stack: React (Vite + TypeScript + Tailwind) frontend, Node.js (Express +
TypeScript) backend, PostgreSQL + Prisma, FingerprintJS, Cloudflare Turnstile,
Bangladeshi SMS gateway for OTP.

> **Before launch, replace the placeholder brand/product copy** in
> `frontend/src/pages/Landing.tsx` (`BRAND_NAME`, `PRODUCT_NAME`).

## Project structure

```
gtation-giveaway/
  frontend/   React app (landing page, form, OTP screen, Already Registered)
  backend/    Express API + Prisma schema + seed script
```

## Prerequisites

- Node.js 20+ and npm
- A PostgreSQL database (Neon/Supabase free tier, or local PostgreSQL)
- (Production) SMS gateway account + Cloudflare Turnstile keys

## Setup — backend

Works the same on Windows (PowerShell) and macOS (Terminal/Zsh); only the
copy command differs.

```powershell
# Windows PowerShell
cd backend
Copy-Item .env.example .env
npm install
npx prisma generate
npx prisma migrate dev --name init
npm run seed
npm run dev
```

```bash
# macOS / Linux
cd backend
cp .env.example .env
npm install
npx prisma generate
npx prisma migrate dev --name init
npm run seed
npm run dev
```

Edit `backend/.env` before migrating:

| Variable | What it is |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string (required) |
| `FRONTEND_ORIGIN` | Frontend URL allowed by CORS, e.g. `http://localhost:5173` |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | Admin login created by the seed script |
| `JWT_SECRET` | Long random secret for admin tokens |
| `TURNSTILE_SECRET_KEY` | Cloudflare Turnstile secret. Empty = captcha skipped (dev only) |
| `SMS_GATEWAY_URL` / `SMS_GATEWAY_API_KEY` / `SMS_SENDER_ID` | SMS provider. Empty = OTP logged to console (dev only) |
| `CAMPAIGN_TITLE` / `CAMPAIGN_TOTAL_SLOTS` | Seed defaults (1000 slots) |

Backend runs on `http://localhost:4000`. Health check: `GET /api/health`.

**Dev mode:** with no SMS gateway configured, the OTP is printed in the backend
console as `[DEV SMS] to=01... message="..."`. This never happens in production
(`NODE_ENV=production` requires the gateway).

## Setup — frontend

```powershell
# Windows PowerShell
cd frontend
Copy-Item .env.example .env
npm install
npm run dev
```

```bash
# macOS / Linux
cd frontend
cp .env.example .env
npm install
npm run dev
```

Frontend runs on `http://localhost:5173`.

| Variable | What it is |
|---|---|
| `VITE_API_BASE_URL` | Backend URL, e.g. `http://localhost:4000` |
| `VITE_TURNSTILE_SITE_KEY` | Turnstile site key (public). Empty = captcha hidden (dev only) |

## API summary

Public:

- `GET /api/campaign/status` — active?, slots left
- `POST /api/registrations/start` — duplicate phone/device check **before** OTP, captcha, then OTP SMS
- `POST /api/registrations/verify` — OTP check, atomic slot reserve (max 1000) or waitlist, unique code
- `POST /api/registrations/resend-otp` — 60s cooldown, hourly cap

Admin (JWT in httpOnly cookie):

- `POST /api/admin/login` / `POST /api/admin/logout`
- `GET /api/admin/stats`
- `GET /api/admin/registrations?search=&status=&page=&limit=`
- `PATCH /api/admin/registrations/:id` — `{ "action": "cancel" | "redeem" | "unblock" }`
  (cancel frees the slot and promotes the oldest waitlisted participant)
- `GET /api/admin/export.csv`

## Production build & deploy notes

```bash
# backend
cd backend
npm install
npx prisma generate
npx prisma migrate deploy
npm run seed
npm run build
npm start

# frontend
cd frontend
npm install
npm run build   # output in dist/, deploy to Vercel/Netlify
```

- Frontend: Vercel/Netlify free tier is enough. Set `VITE_API_BASE_URL` to the
  production backend URL and `VITE_TURNSTILE_SITE_KEY`.
- Backend: use a small **paid** always-on instance (Railway Hobby / Render
  Starter, ~USD 5–7/month) during the campaign — free tiers sleep and take
  ~30s to wake. Set `NODE_ENV=production`, `FRONTEND_ORIGIN` to the real
  frontend domain, strong `JWT_SECRET`, Turnstile secret, and SMS gateway keys.
- Database: Neon PostgreSQL. Keep the connection string only in env vars.
- Use an HTTPS subdomain, e.g. `giveaway.yourbrand.com`.
- SMS gateway payload: the backend POSTs JSON `{ to, message, senderId }` with
  `Authorization: Bearer <key>`. If your provider uses a different format,
  adapt `backend/src/services/sms.ts` (single place).

## Launch test checklist

- [ ] New user registers, receives OTP, gets a code
- [ ] Same browser again → "Already Registered" with code, no form
- [ ] Incognito / another browser, same device → submission rejected
- [ ] Different device, same number → rejected
- [ ] Same device, different number → rejected
- [ ] Wrong OTP 5 times → blocked; expired OTP rejected
- [ ] Resend cooldown works; repeated OTP requests are limited
- [ ] Slots full → waitlist; never more than 1,000 confirmed
- [ ] Admin login, search, stats, CSV export, cancel (waitlist promoted), redeem
- [ ] Full flow on a mobile phone
- [ ] Real SMS arrives from the production gateway; Turnstile enforced

## Known limitation

No website can guarantee 100% that one human registers only once — a different
phone + different SIM can register again (browsers do not expose IMEI/MAC).
This system makes duplicates difficult and detectable. For stricter control,
add an NID check with physical ID matching at handover.
