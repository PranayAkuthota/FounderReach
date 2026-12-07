# FounderReach

**Find the right founders. Build meaningful connections. Create opportunities.**

FounderReach is an India-first, evidence-grounded founder discovery, explainable matching, and personalized cold-outreach platform built for the **Proofr Founding Full-Stack Tech. Internship** assignment.

- **Demo URL:** `[Pending deployment — deploy via Render + Vercel using docs/DEPLOYMENT_GUIDE.md]`
- **Methodology Document:** [docs/METHODOLOGY_DOC.md](docs/METHODOLOGY_DOC.md)
- **Submission Checklist:** [docs/SUBMISSION_CHECKLIST.md](docs/SUBMISSION_CHECKLIST.md)

---

## Product Overview

Software, backend, full-stack, and AI/ML candidates in India rarely struggle from a lack of startups—they struggle to identify which founders align with their background, verify whether contact information is real or inferred, and write grounded outreach emails without inventing claims.

FounderReach brings the entire workflow into one user-isolated full-stack workspace:

1. **Candidate Intelligence:** Register/login, upload a PDF resume (up to 5 MB, `%PDF-` signature validated, locally parsed with `pdf-parse`), and refine structured profile details.
2. **Curated Indian Startup & Founder Directory:** Explore **40 real Indian startups** and **72 founders** across 8 industries with source URLs, evidence notes, verification timestamps, and on-demand DNS MX domain checks.
3. **Explainable Matching Engine (`/app/for-you`):** Rank founders with a transparent 6-dimension weighted formula, separate confidence scores, explicit commonalities, and missing-data disclosures.
4. **Evidence-Grounded Email Studio (`/app/studio`):** Compose outreach emails grounded strictly in verified candidate facts and sourced founder evidence, with live preview, autosave, and strict self-only test sending (`SAFE_TEST_SEND_ONLY=true`).
5. **Outreach Pipeline, Dashboard & Settings (`/app/outreach`, `/app/dashboard`, `/app/settings`):** Track drafts across 8 stages in Table or Kanban views, log private notes and follow-up dates, inspect Recharts analytics directly from PostgreSQL, and verify runtime safety settings.

---

## Screenshots

> [!NOTE]
> Visual browser screenshots have not been captured yet (`chrome_devtools` / Chromium automation was unavailable in the local build environment). Capture these 5 screenshots during final pre-submission browser verification and place them under `docs/screenshots/`:

- **Profile & Resume Intelligence (`/app/profile`):** `![Candidate Profile Placeholder](docs/screenshots/01-profile-resume.png)` *(capture after uploading sample PDF resume)*
- **Indian Startup & Founder Discovery (`/app/discover`):** `![Startup Discovery Placeholder](docs/screenshots/02-startup-discovery.png)` *(capture showing industry filters & provenance badges)*
- **Explainable Matches (`/app/for-you`):** `![Explainable Matching Placeholder](docs/screenshots/03-explainable-matches.png)` *(capture showing match breakdown & missing data disclosures)*
- **Evidence-First Email Studio (`/app/studio`):** `![Email Studio Placeholder](docs/screenshots/04-email-studio.png)` *(capture showing evidence manifest & self-only test send panel)*
- **Outreach Pipeline & Dashboard (`/app/outreach`, `/app/dashboard`):** `![Outreach Pipeline Placeholder](docs/screenshots/05-outreach-dashboard.png)` *(capture showing Kanban/Table views & live metrics)*

---

## Key Features

- **Authentication & User Isolation:** Registration, login, logout, session restoration, bcrypt password hashing, JWT bearer auth, and strict `userId` ownership scoping on all candidate endpoints.
- **PDF Resume Processing:** 5 MB limit, `%PDF-` magic-header validation, reliable `pdf-parse` extraction, structured skill/role/education extraction, and interactive profile completeness scoring.
- **Curated Indian Startup & Founder Dataset:** Idempotent PostgreSQL seed (`40` startups, `72` founders, `72` primary contact records: `3 PUBLICLY_LISTED`, `49 INFERRED`, `20 UNKNOWN`, `0 MAILBOX_VERIFIED`), with a lightweight **Founder Research Panel** showing missing data, confidence explanations, and next research actions.
- **On-Demand DNS MX Domain Checks:** Live `dns.promises.resolveMx` lookup reporting domain mail acceptance and mail provider hints (`Google Workspace`, `Microsoft 365`, etc.) without misrepresenting MX records as mailbox verification.
- **Weighted Explainable Matching:** `30%` Skills, `20%` Industry, `20%` Role, `15%` Experience, `10%` Location, `5%` Education, plus separate data-coverage confidence (`HIGH` / `MEDIUM` / `LOW`).
- **Evidence-Grounded Email Studio:** 5 purposes (`INTERNSHIP`, `FULL_TIME`, `COFFEE_CHAT`, `PROJECT_COLLABORATION`, `GENERAL_INTRODUCTION`), 3 tones (`WARM`, `DIRECT`, `TECHNICAL`), 2 lengths (`SHORT`, `MEDIUM`), evidence manifest inspection, optional Ollama polish, debounced autosave, and overwrite guardrails.
- **Self-Only Test Sending:** Backend blocks real founder emails (`403 FOUNDER_RECIPIENT_BLOCKED`) and third-party emails (`403 RECIPIENT_BLOCKED_BY_SAFE_MODE`), dispatching via Nodemailer SMTP when configured or logging `LOCAL_PREVIEW` receipts in PostgreSQL.
- **Outreach Pipeline & Real-Time Analytics:** Table + Kanban views across `Draft`, `Ready to Send`, `Test Sent`, `Replied`, `Interested`, `Not Interested`, `Follow-up Needed`, and `Archived`, private notes, follow-up dates, chronological activity log, and live Recharts charts.

---

## Tech Stack

- **Frontend (`apps/web`):** React 18, TypeScript, Vite, Tailwind CSS, React Router, TanStack Query, Recharts, Lucide Icons
- **Backend (`apps/api`):** Node.js, Express.js, TypeScript, Zod, bcrypt, `jsonwebtoken`, Multer, `pdf-parse`, Nodemailer, Helmet, `express-rate-limit`
- **Database:** PostgreSQL 16 + Prisma ORM (`7` migrations)
- **Shared Package (`packages/shared`):** Shared TypeScript interfaces, Zod schemas, provenance tiers, and pipeline enums
- **Testing & Tooling:** Vitest, Supertest, ESLint, Prettier, TypeScript (`tsc`)

---

## Architecture

```text
proofr/
├── packages/shared/       # Shared Zod validation schemas, enums & DTO contracts
├── apps/api/              # Express API, Prisma schema/migrations, services, seed & Vitest suites
├── apps/web/              # React + Vite SPA, Tailwind UI, pages, components & Vercel config
├── docs/                  # Architecture, methodology, database design & deployment guides
└── render.yaml            # Render deployment blueprint (API + managed PostgreSQL)
```

For full architectural details, database schema diagrams, and module breakdowns, see [docs/SYSTEM_ARCHITECTURE.md](docs/SYSTEM_ARCHITECTURE.md) and [docs/DATABASE_DESIGN.md](docs/DATABASE_DESIGN.md).

---

## Local Setup

### Prerequisites

- Node.js `>= 20` and npm `>= 10`
- PostgreSQL `>= 15` running locally (tested with PostgreSQL `16.16`)

### Steps

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment files:**
   ```bash
   cp .env.example .env
   cp .env.example apps/api/.env
   ```
   Edit `.env` / `apps/api/.env` with your local PostgreSQL connection string (`DATABASE_URL`) and a strong `JWT_SECRET`.

3. **Generate Prisma client, run migrations, and seed the database:**
   ```bash
   npm run db:generate
   npm run db:migrate
   npm run db:seed
   ```
   *(If the local server starts cleanly, `apps/api` also runs idempotent startup seeding automatically via `seed.service.ts` unless disabled in tests.)*

4. **Start development servers (API on `:4000`, Web on `:5173`):**
   ```bash
   npm run dev
   ```
   Open `http://localhost:5173`. Vite proxies `/api/*` requests directly to `http://localhost:4000`.

---

## Environment Variables

Defined in [.env.example](.env.example):

| Variable | Required | Default / Example | Purpose |
| --- | --- | --- | --- |
| `NODE_ENV` | Yes | `development` | Runtime mode (`development`, `test`, `production`) |
| `PORT` | Yes | `4000` | Express API port |
| `CORS_ORIGIN` | Yes | `http://localhost:5173` | Allowed CORS origin(s) for the frontend SPA (comma-separated) |
| `DATABASE_URL` | Yes | `postgresql://postgres:postgres@localhost:5432/founderreach?schema=public` | Primary PostgreSQL connection string |
| `JWT_SECRET` | Yes | *(generate 32+ char secret)* | Signing secret for JWT session tokens |
| `JWT_EXPIRES_IN` | No | `7d` | Token expiry window |
| `SAFE_TEST_SEND_ONLY` | Yes | `true` | Enforces self-only test-send safety block against founder/third-party recipients |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM_NAME`, `SMTP_FROM_EMAIL` | No | *(empty / `587` / `false`)* | Optional Nodemailer SMTP credentials; when omitted, test sends record `LOCAL_PREVIEW` receipts |
| `OLLAMA_BASE_URL`, `OLLAMA_MODEL` | No | `http://localhost:11434`, `llama3.2:3b` | Optional local Ollama endpoint for LLM prose polish with deterministic fallback |
| `VITE_API_URL` | Yes | `http://localhost:4000/api` | Backend API base URL for `apps/web` (or `/api` via Vite dev proxy) |

---

## Testing Instructions

Ensure you have a dedicated test PostgreSQL database (`founderreach_test`) with migrations applied:

```bash
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/founderreach_test?schema=public" npx prisma migrate deploy --schema=apps/api/prisma/schema.prisma
```

Run build, typechecking, linting, and tests:

```bash
npm run build
npm run typecheck
npm run lint
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/founderreach_test?schema=public" npm test
```

- **Test suite coverage:** `10` Vitest test files, `31` tests covering shared schema validation, health route (`prisma.$queryRaw` mocked), auth & PDF upload/profile isolation, startup/founder seed & DNS MX discovery, deterministic matching weights, email studio evidence & `SAFE_TEST_SEND_ONLY` blocks, outreach pipeline stages, and dashboard aggregation against live `founderreach_test` PostgreSQL.

---

## Deployment Instructions

Deployment manifests are ready in [render.yaml](render.yaml) (API + PostgreSQL) and [vercel.json](vercel.json) (React SPA root monorepo config & rewrites). Follow the step-by-step walkthrough in [docs/DEPLOYMENT_GUIDE.md](docs/DEPLOYMENT_GUIDE.md):

1. Push the repository cleanly to GitHub (verify `.env` and `apps/api/.env` remain untracked).
2. Create the Render Blueprint from `render.yaml`, set `CORS_ORIGIN` to your Vercel URL, confirm `SAFE_TEST_SEND_ONLY=true`, run `npx prisma migrate deploy`, and run `npm --workspace=@founderreach/api run db:seed:prod`.
3. Deploy on Vercel with **Root Directory: `.`**, **Install Command: `npm ci`**, **Build Command: `npm run build:web`**, **Output Directory: `apps/web/dist`**, and `VITE_API_URL=https://<your-render-service>.onrender.com/api`.
4. Verify `/api/health` and complete a full live user walkthrough on the deployed URL.

---

## Known Limitations

- **Unverified mailboxes:** `0` of `72` founder emails have been individually mailbox-verified (`3` publicly listed direct contacts, `49` pattern-inferred, `20` unknown). Live DNS MX checks confirm domain mail acceptance only, never individual inbox existence, and inferred emails (including package-manifest pattern matches) stay `INFERRED`.
- **Pending live hosting & visual browser verification:** Render/Vercel URLs and visual browser screenshots require pushing to GitHub and executing a quick live browser walkthrough (deployment configs are ready, CLI hosting/browser tools were absent locally).
- **Point-in-time curated seed:** Startup/founder entries reflect researched snapshots (`lastVerifiedAt` shown per record) rather than live crawling.
- **No OCR for scanned PDFs:** `pdf-parse` extracts embedded text layers; purely image-scanned PDFs require manual profile input.
- **Test email safe mode:** Outbound sends to founder addresses are intentionally blocked (`403`); production self-only test delivery uses the Resend HTTPS API (`RESEND_API_KEY` + verified `RESEND_FROM_EMAIL`) with optional SMTP fallback, and without any external email provider configured, test sends create explicit `LOCAL_PREVIEW` receipts in PostgreSQL.

---

## Documentation Index

- [docs/METHODOLOGY_DOC.md](docs/METHODOLOGY_DOC.md) — Required 9-section methodology document
- [docs/SUBMISSION_CHECKLIST.md](docs/SUBMISSION_CHECKLIST.md) — Final assignment submission checklist
- [docs/DEPLOYMENT_GUIDE.md](docs/DEPLOYMENT_GUIDE.md) — Render + Vercel production deployment guide
- [docs/PRODUCT_SPECIFICATION.md](docs/PRODUCT_SPECIFICATION.md) — Product scope & specifications
- [docs/SYSTEM_ARCHITECTURE.md](docs/SYSTEM_ARCHITECTURE.md) — Monorepo & service architecture
- [docs/DATABASE_DESIGN.md](docs/DATABASE_DESIGN.md) — Relational schema & ER model
- [docs/STARTUP_DATABASE.md](docs/STARTUP_DATABASE.md) — Curated 40-startup / 72-founder dataset documentation
- [docs/EMAIL_DISCOVERY_METHODOLOGY.md](docs/EMAIL_DISCOVERY_METHODOLOGY.md) — Provenance tiers & DNS MX verification policy
- [docs/MATCHING_METHODOLOGY.md](docs/MATCHING_METHODOLOGY.md) — Deterministic 6-dimension matching rules
- [docs/EMAIL_PERSONALIZATION_METHODOLOGY.md](docs/EMAIL_PERSONALIZATION_METHODOLOGY.md) — Evidence manifest & safe test-send specification
- [docs/IMPLEMENTATION_ROADMAP.md](docs/IMPLEMENTATION_ROADMAP.md) — Milestone plan
- [docs/ASSIGNMENT_ANALYSIS.md](docs/ASSIGNMENT_ANALYSIS.md) — Breakdown of original Proofr brief
