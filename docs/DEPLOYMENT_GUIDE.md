# Production Deployment Guide — FounderReach

FounderReach uses a two-service architecture with zero paid API keys:
- **Frontend:** Vercel (Static Vite SPA)
- **Backend + Database:** Render Web Service + Render PostgreSQL (or Neon PostgreSQL)

---

## 1. Security Checklist Before Pushing to GitHub
- Confirm `.env` and `apps/api/.env` are ignored by `.gitignore` (`git status` must never show `.env`).
- Never set real SMTP passwords or `JWT_SECRET` in `render.yaml` or committed files.
- Keep `SAFE_TEST_SEND_ONLY=true` in all environments.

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

