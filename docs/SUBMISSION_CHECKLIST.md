# FounderReach — Final Submission Checklist

**Target Deadline:** Monday, 7 December 2026, 6:00 PM IST  
**Submission Form:** <https://tally.so/r/KplXXz>

---

## Completed Engineering & Documentation

- [x] **Monorepo Architecture & Type Safety:** Shared contracts (`packages/shared`), Express/Prisma API (`apps/api`), React/Vite SPA (`apps/web`).
- [x] **Authentication & Candidate Intelligence:** Registration, login, logout, session restoration, bcrypt + JWT, 5 MB PDF upload (`%PDF-` check + `pdf-parse`), and structured profile editing.
- [x] **Curated Indian Startup & Founder Dataset:** `40` real startups, `72` founders, and `72` primary contacts (`3` publicly listed, `49` inferred, `20` unknown, `0` mailbox verified) seeded idempotently into PostgreSQL.
- [x] **Live DNS MX Checks & Transparency:** On-demand `dns.promises.resolveMx` domain checks with explicit warning that MX records do not verify individual mailboxes.
- [x] **Explainable Matching Engine:** Deterministic 6-dimension weighted scoring (`30/20/20/15/10/5`) with separate confidence scoring and missing-data transparency.
- [x] **Evidence-First Email Studio & Safe Test Send:** Evidence manifest, deterministic + optional Ollama composer, autosave, overwrite protection, and `SAFE_TEST_SEND_ONLY=true` blocking real founder recipients.
- [x] **Outreach Pipeline, Dashboard & Settings:** Table + Kanban pipeline across 8 stages, private notes, follow-up dates, chronological timeline, Recharts dashboard, and secret-free settings view.
- [x] **Deployment Manifests Ready:** `render.yaml`, `vercel.json`, `.env.example`, and `docs/DEPLOYMENT_GUIDE.md`.
- [x] **Assignment Documentation Complete:** `docs/METHODOLOGY_DOC.md` (exact 9 required headings in order) and `README.md`.

---

## Remaining User Actions Before Submission

1. **Create Clean Git Commit & Push to GitHub**
   - Verify `git status -s` shows zero `.env` or secret files.
   - Commit the repository and push to a public (or evaluator-accessible) GitHub repository.

2. **Deploy Backend & Frontend (Render + Vercel)**
   - Follow [docs/DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md):
     - Provision Render Blueprint (`render.yaml`) with PostgreSQL, set strong `JWT_SECRET`, set `CORS_ORIGIN` to the Vercel URL, keep `SAFE_TEST_SEND_ONLY=true`, run `npx prisma migrate deploy`, and run `npm --workspace=@founderreach/api run db:seed:prod`.
     - Deploy on Vercel with **Root Directory `.`**, **Build Command `npm run build:web`**, **Output Directory `apps/web/dist`**, and `VITE_API_URL=https://<your-render-api>.onrender.com/api`.
   - Optionally configure SMTP env vars on Render if you want live inbox delivery during your self-only test-send demo (otherwise `LOCAL_PREVIEW` logs receipts in PostgreSQL).

3. **Execute Live Browser Sanity Walkthrough & Capture Screenshots**
   - Open your deployed Vercel URL in Chrome/browser and walk through: Register -> Upload PDF resume -> Edit Profile -> Discover Startups/Founders -> Run MX Check -> Generate Matches -> Open Email Studio -> Generate & Edit Draft -> Send Self-Only Test Email -> Track/Update Stage in Outreach -> Check Dashboard & Settings.
   - Capture the 5 screenshots listed in `README.md` under `docs/screenshots/` (or replace placeholders) and update the **Demo URL** in `README.md`.

4. **Publish Methodology Google Doc**
   - Copy the contents of [docs/METHODOLOGY_DOC.md](METHODOLOGY_DOC.md) into a Google Doc.
   - Set sharing permissions to **"Anyone with the link can view"**.
   - Double-check all 9 required headings appear in the exact required order.

5. **Submit via Tally Form (`https://tally.so/r/KplXXz`)**
   - Paste GitHub Repository URL
   - Paste Live Demo URL (Vercel frontend URL)
   - Paste Public Google Doc URL (Methodology Doc)
   - Verify all URLs open cleanly in an incognito browser window before clicking Submit.
