# Production Deployment Guide — FounderReach

FounderReach uses a two-service architecture with zero paid API keys:
- **Frontend:** Vercel (Static Vite SPA)
- **Backend + Database:** Render Web Service + Render PostgreSQL (or Neon PostgreSQL)

---

## 1. Security Checklist Before Pushing to GitHub
- Confirm `.env` and `apps/api/.env` are ignored by `.gitignore` (`git status` must never show `.env`).
- Never set real API keys (`RESEND_API_KEY`), SMTP passwords, or `JWT_SECRET` in `render.yaml` or committed files.
- Keep `SAFE_TEST_SEND_ONLY=true` in all environments.

---

## 2. Production Email Delivery (Resend API over HTTPS)
Render Free web services block outbound SMTP ports (`25`, `465`, `587`), causing Nodemailer SMTP connections to fail with `ETIMEDOUT`. FounderReach uses the official **Resend Node.js SDK** (`resend`) over HTTPS (`443`) as its primary production provider:

### Resend Domain Verification & Sender Setup
1. Sign in to [Resend](https://resend.com) and create an API key (**Sending access**).
2. **Sender address (`RESEND_FROM_EMAIL`):**
   - **Recommended (for any user's `testEmail`):** Verify a custom domain under **Resend → Domains** (add DNS `SPF`/`DKIM` records) and use an address on that domain, such as `founderreach@yourdomain.com`.
   - **Sandbox testing:** If you have not verified a custom domain yet, Resend provides `onboarding@resend.dev`, which only delivers to the email address registered on your Resend account.
   - **Important:** Do **not** set a free `@gmail.com` / `@outlook.com` address as `RESEND_FROM_EMAIL` — Resend cannot verify third-party consumer webmail domains. Your personal Gmail address should only be used as your account's authenticated `testEmail` recipient.
3. Add these environment variables in **Render Dashboard → `founderreach-api` → Environment**:
   - `RESEND_API_KEY=re_...` *(secret)*
   - `RESEND_FROM_EMAIL=outreach@yourdomain.com` *(verified Resend sender)*
   - `RESEND_FROM_NAME=FounderReach Test Send`
   - `RESEND_TIMEOUT_MS=12000` *(optional; defaults to 12000 ms)*
   - `APP_BASE_URL=https://<your-app>.vercel.app` *(recommended; used in account email-verification links — falls back to the first `CORS_ORIGIN` entry if omitted)*
   - `SAFE_TEST_SEND_ONLY=true` *(mandatory)*
4. Remove or leave blank any legacy `SMTP_*` keys unless intentionally using SMTP on a paid host. When neither Resend nor SMTP is configured locally, FounderReach records explicit `LOCAL_PREVIEW` receipts (`No External Email Sent`). Note: in `production`, `RESEND_API_KEY` and `RESEND_FROM_EMAIL` are required to send account email-verification links.
5. **Account Email Ownership Verification:** Before any signed-in user can use **Send Test Email to Myself**, they must click **Verify Email** in Email Studio (or Settings) and open the 30-minute one-time verification link delivered via Resend to their authenticated account email (`POST /api/auth/send-verification` → `POST /api/auth/verify-email`).
6. **Delivery Semantics:** When **Send Test Email to Myself** succeeds with Resend, Resend has accepted the email via API (`deliveryStatus: ACCEPTED_BY_PROVIDER`) and saved the Resend message ID in `EmailActivity`; final inbox placement still depends on domain DNS reputation and recipient mail server policies.

---

## 2. Deploy Backend + PostgreSQL (Render)
1. Push this repository to your GitHub account (`gh auth login` or standard `git remote add origin ... && git push -u origin main`).
2. In Render Dashboard, choose **New → Blueprint** and select your GitHub repository (Render detects [render.yaml](../render.yaml)).
   - *Or* connect an external free **Neon PostgreSQL** URL as `DATABASE_URL` in a Render Web Service with:
     - **Build Command:** `npm ci --include=dev && npm run db:generate && npm run build:api`
     - **Start Command:** `npm --workspace=@founderreach/api run db:migrate:deploy && npm --workspace=@founderreach/api run db:seed:prod && npm --workspace=@founderreach/api run start`
     - **Health Check Path:** `/api/health`
3. Verify `https://<your-api>.onrender.com/api/health` returns `200 OK` with `"database":{"connected":true}`.

---

## 3. Deploy Frontend (Vercel)
1. In Vercel, import the same GitHub repository with:
   - **Root Directory:** `.` (repository root — required so npm workspaces can build `packages/shared` before `apps/web`)
   - **Install Command:** `npm ci`
   - **Build Command:** `npm run build:web` (runs `npm run build --workspace=@founderreach/shared && npm run build --workspace=@founderreach/web`)
   - **Output Directory:** `apps/web/dist`
   - Root [vercel.json](../vercel.json) configures these commands and SPA client-side route rewrites (`/app/*`).
2. Add Vercel Environment Variable:
   - `VITE_API_URL=https://<your-api>.onrender.com/api`
3. Update `CORS_ORIGIN` on Render to match your live Vercel URL (`https://<your-app>.vercel.app`).

---

## 4. Production Smoke Tests Checklist
Once deployed:
1. Open `https://<your-app>.vercel.app` and verify landing page loads.
2. Check `https://<your-api>.onrender.com/api/health` returns `200 OK`.
3. Register a fresh synthetic user, upload a PDF resume, save profile, view `/app/for-you`, draft an email, run self-only test preview, update outreach stage, and verify `/app/dashboard` + `/app/settings`.

