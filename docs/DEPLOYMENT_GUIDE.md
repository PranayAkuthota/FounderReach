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

## 2. Production Email Delivery (Brevo Transactional HTTP API over HTTPS)
Render Free web services block outbound SMTP ports (`25`, `465`, `587`), causing Nodemailer SMTP connections to fail with `ETIMEDOUT`. FounderReach uses **Brevo's official Transactional Email HTTP API** (`POST https://api.brevo.com/v3/smtp/email` over HTTPS port `443`) as its primary production provider, with **Resend** retained as an optional provider.

### Brevo Verified Sender & Restricted API Key Setup
1. In [Brevo](https://app.brevo.com), create a **Restricted API Key** with **Transactional email** permission enabled (`SMTP & API → API Keys`). Never commit the key to Git.
2. Confirm your verified sender email under **Senders & IPs → Senders** (for example, `akuthotapranaykumar@gmail.com`). Brevo supports sending via an individually verified sender address before full custom domain DNS authentication is complete.
3. Add these environment variables in **Render Dashboard → `founderreach-api` → Environment**:
   - `BREVO_API_KEY=xkeysib-...` *(secret)*
   - `BREVO_FROM_EMAIL=akuthotapranaykumar@gmail.com` *(verified Brevo sender address)*
   - `BREVO_FROM_NAME=FounderReach Test Send`
   - `BREVO_TIMEOUT_MS=12000` *(optional; defaults to 12000 ms)*
   - `APP_BASE_URL=https://<your-app>.vercel.app` *(recommended; used in account email-verification links — falls back to the first `CORS_ORIGIN` entry if omitted)*
   - `SAFE_TEST_SEND_ONLY=true` *(mandatory)*
4. **Optional Resend fallback (`RESEND_*`):** If Brevo is configured, FounderReach does **not** require Resend or a verified Resend domain. Leave `RESEND_API_KEY` and `RESEND_FROM_EMAIL` blank unless intentionally using Resend instead of Brevo.
5. **Optional legacy `SMTP_*` keys:** Leave blank on Render Free. When no external provider is configured locally (`NODE_ENV !== 'production'`), FounderReach records explicit `LOCAL_PREVIEW` receipts (`No External Email Sent`). In `production`, either Brevo or Resend must be configured to send account email-verification links.
6. **Account Email Ownership Verification & Self-Only Test Sends:** Before any signed-in user can use **Send Test Email to Myself**, they must click **Verify Email** in Email Studio (or Settings) and open the 30-minute one-time verification link delivered via Brevo to their authenticated account email (`POST /api/auth/send-verification` → `POST /api/auth/verify-email`). Both verification links and test emails route strictly to the signed-in user's verified account email, and founder contact addresses are unconditionally blocked.
7. **Delivery Semantics:** When Brevo accepts a message, FounderReach records `deliveryStatus: ACCEPTED_BY_PROVIDER` and stores the returned Brevo `messageId` in `EmailActivity`; final inbox placement still depends on recipient mail server policies.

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

