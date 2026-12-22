# Fabriklo T-shirt Draw — Giveaway Registration

Landing page + registration form for the Fabriklo T-shirt draw
("Not for everyone. Always for you!"). **Registration is unlimited and
free** — there is no registration cap, and registering does not guarantee
a T-shirt. Winners are **selected by draw** from OTP-verified
registrations and notified by SMS and call; each winner collects with
their unique code and registered mobile number.

Security: **mobile OTP** (one person = one registration) + **device
fingerprint** (one device = one registration) + database unique
constraints. After registering, the page shows **Already Registered** and
later submissions are rejected by the server.

Stack: React (Vite + TypeScript + Tailwind) frontend, Node.js (Express +
TypeScript) backend, PostgreSQL + Prisma, FingerprintJS, Cloudflare
Turnstile, Bangladeshi SMS gateway for OTP.

## Project structure

```
gtation-giveaway/
  frontend/   React app (landing page, form, OTP screen, Already Registered,
              and the /admin dashboard)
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
| `CAMPAIGN_TITLE` | Seed default campaign title (registration is unlimited; winners by draw) |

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

## Admin page (`/admin`)

With both servers running, open **http://localhost:5173/admin** and sign in
with the seeded admin account: `ADMIN_EMAIL` / `ADMIN_PASSWORD` from
`backend/.env` (created by `npm run seed`; if you change them, re-run the
seed). The session is an httpOnly cookie that lasts 12 hours.

The panel is admin-only (no public sign-up) and has six screens:

- **Dashboard** — total registrations, eligible for draw, winners drawn,
  prizes redeemed, recent registrations, size breakdown (M / L / XL / XXL),
  next-draw card.
- **Registrations** — search by name/mobile/code, filter by status and
  size, cancel a registration (excluded from future draws) or restore a
  cancelled one, export CSV.
- **Draw** — choose how many winners, then a final-confirmation step with
  an "I understand this draw is final" checkbox. Winners are picked at
  random from verified entries that have not won yet; a draw cannot be
  undone from the panel.
- **Winners & Redeem** — winners list with waiting/redeemed filter, plus
  the collection check: winner's code + registered mobile number. Each
  code can be redeemed only once.
- **Audit Log** — append-only record of sign-ins (including failed
  attempts), draws, cancellations, restores, redemptions and CSV exports,
  with admin email, IP and time. Entries cannot be edited from the panel.

Note: `/admin` is a frontend route. Vite dev and `vite preview` serve it
automatically. On static production hosting (Vercel/Netlify), add a
rewrite so `/admin` (or every non-file path) serves `index.html`
(Vercel: a `rewrites` entry to `/index.html`; Netlify: a `_redirects`
rule `/* /index.html 200`).

## API summary

Public:

- `GET /api/campaign/status` — registration open?, total verified registrations
- `POST /api/registrations/start` — `{ name, phone, address, size, fingerprint }`, duplicate phone/device check **before** OTP, captcha, then OTP SMS
- `POST /api/registrations/verify` — OTP check, registration confirmed with unique code, entered into the draw
- `POST /api/registrations/resend-otp` — 60s cooldown, hourly cap

Admin (JWT in httpOnly cookie):

- `POST /api/admin/login` / `POST /api/admin/logout` / `GET /api/admin/me`
- `GET /api/admin/stats` — totals, eligible, today, size breakdown, batches
- `GET /api/admin/registrations?search=&status=&size=&winner=&page=&limit=`
- `PATCH /api/admin/registrations/:id` — `{ "action": "cancel" | "redeem" | "unblock" }`
  (cancel excludes the entry from future draws; redeem is winners-only)
- `POST /api/admin/draw` — `{ "count": N }` randomly selects N winners from
  verified, non-cancelled, not-yet-winner registrations
- `GET /api/admin/winners?search=&status=waiting|redeemed&page=&limit=`
- `GET /api/admin/audit?search=&action=&page=&limit=` — admin audit log
- `POST /api/admin/redeem` — `{ "code", "phone" }` single-use collection check
- `GET /api/admin/export.csv` — includes size + winner columns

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
  production backend URL and `VITE_TURNSTILE_SITE_KEY`. Add the SPA rewrite
  described under "Admin page" so `/admin` works in production.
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
- [ ] Registration stays open with no cap; every verified entry gets a code
- [ ] Admin draw selects winners only from verified entries; no repeat winners
- [ ] Admin page (/admin): login with the seeded admin, stats by size, search/
      filter/pagination, CSV export, cancel/unblock, draw with confirmation,
      winners list, winner redeem (code + phone), logout
- [ ] Full flow on a mobile phone
- [ ] Real SMS arrives from the production gateway; Turnstile enforced

## Known limitation

No website can guarantee 100% that one human registers only once — a different
phone + different SIM can register again (browsers do not expose IMEI/MAC).
This system makes duplicates difficult and detectable. For stricter control,
add an NID check with physical ID matching at handover.
