# Implementation Roadmap — FounderReach

**Target Deadline:** Monday, 7 December 2026, 6:00 PM IST  
**Strategy:** Ship a working, truthful end-to-end core workflow first, backed by real Indian startup data and PostgreSQL persistence, then deepen email verification, UI polish, testing, deployment, and the 9-section Methodology Doc.

---

## Milestone 0 — Architecture, Project Foundation & Design System *(Phase 1 — Current)*
- **Scope:**
  - Assignment analysis, Product spec, System architecture, Database design, Roadmap.
  - Monorepo initialization (`apps/api`, `apps/web`, `packages/shared`).
  - PostgreSQL + Prisma schema, `.env.example`, ESLint/TypeScript config, health endpoint.
  - Core UI design system primitives (`Button`, `Input`, `Card`, `Badge`, `ConfidenceBadge`, `Dialog`, `Table`, `Toast`, `Skeleton`, `AppShell`).
- **Definition of Done:**
  - `npm run build` / typecheck passes cleanly for shared, API, and web.
  - `GET /api/health` returns `200 OK` with database connectivity check.
  - Design system renders cleanly in the app shell and landing page.

---

## Milestone 1 — Auth, Candidate Profile & Resume Intelligence
- **Scope:**
  - User registration, login, JWT auth middleware, strict per-user scoping.
  - Candidate profile form (education, past companies, skills, interests, target roles/sectors/cities, test email).
  - Real PDF/TXT resume upload (`multer` + `pdf-parse`) with deterministic structured extraction + optional Ollama enhancement.
  - Profile completeness score computation.
- **Definition of Done:**
  - User can register, log in, upload a real PDF/TXT resume, inspect extracted fields, edit/save them, and reload the page with full PostgreSQL persistence.
  - Unauthorized requests return `401`; cross-user access returns `404/403`.

---

## Milestone 2 — Curated Indian Startup & Founder Database
- **Scope:**
  - Independently research and verify **30–40 real Indian startups** (with **45–60 founders**) that a founding engineer/intern would genuinely want to work at (across AI/ML, Fintech, DevTools, SaaS, Consumer Tech).
  - Populate real `Startup`, `Founder`, `FounderExperience`, `FounderSource`, and initial `FounderContact` records via idempotent `prisma/seed.ts`.
  - Include exact public `sourceUrl`, `capturedAt`, `whyWorkHere`, tech stack, and honest `DataConfidence` labels (`PUBLIC`, `INFERRED`, `UNKNOWN`).
- **Definition of Done:**
  - Database seeds cleanly and idempotently with 30+ real Indian startups and 45+ founders.
  - Every seeded startup and founder includes valid public attribution links and zero fabricated metrics/emails.

---

## Milestone 3 — Explainable Matching Engine & Founder Discovery UI
- **Scope:**
  - Deterministic multi-factor matching engine (`skills`, `domain/interests`, `stage/role fit`, `alumni/company/location affinity`) producing `0–100` scores, `scoreBreakdown`, `reasons[]`, and `sharedEvidence[]`.
  - `GET /api/founders`, `GET /api/founders/:id`, `GET /api/matches`, `POST /api/matches/recompute`.
  - Discover Founders page with search, filters (sector, stage, city, email confidence), and ranked match cards.
  - Founder Profile Detail page showing career timeline, startup context, provenance sources, and `Public`/`Inferred`/`Verified`/`Unknown` badges.
- **Definition of Done:**
  - Updating a candidate's skills or interests dynamically changes founder rankings and match reasons.
  - Every founder detail view accurately surfaces career history, source links, and data confidence tags.

---

## Milestone 4 — Email Discovery, Live DNS/MX Verification & Personalized Email Studio
- **Scope:**
  - Pattern generator + live DNS MX & mail-provider lookup service (`POST /api/founders/:id/verify-email`) recording `ContactVerification` timestamps and results without ever mislabeling inferred emails as `VERIFIED`.
  - Evidence-grounded Personalized Email Generator (deterministic structured composer + optional Ollama polish) strictly bound to `Match.sharedEvidence` and verified profile facts.
  - Email Studio UI: tone selector, highlighted shared-evidence chips, editable subject/body, word count, draft persistence.
  - Safe Test-Send endpoint (`POST /api/emails/:id/test-send`) via Nodemailer SMTP (or transparent local preview transport fallback) enforcing **self-only recipient guardrail** (`recipient === user.testEmail`).
- **Definition of Done:**
  - User can run live MX check on a founder's company domain and inspect verification evidence.
  - User can generate, edit, save, and test-send an email to their own address; attempting to send to a real founder address is blocked server-side.

---

## Milestone 5 — Outreach Tracking Pipeline & Real-Time Analytics Dashboard *(Completed)*
- **Scope:**
  - Outreach pipeline API (`GET /api/outreach`, `POST /api/outreach`, `GET/PATCH /api/outreach/:founderId`) + append-only `EmailActivity` timeline across 8 active stages (`DRAFTED`, `READY_TO_SEND`, `TEST_SENT`, `REPLIED`, `INTERESTED`, `NOT_INTERESTED`, `FOLLOW_UP_NEEDED`, `ARCHIVED`).
  - Outreach Pipeline UI with Table + Kanban board views, stage filter chips, follow-up date & private notes dialog, and honest `SMTP` vs `LOCAL_PREVIEW` test-send labels.
  - Dashboard page (`/app/dashboard`) with real PostgreSQL counts and Recharts visualizations (outreach pipeline distribution, email confidence distribution, top matches, recent drafts, activity feed).
  - Settings page (`/app/settings`) for test-send email configuration, secret-free SMTP status, and live local Ollama reachability status.
- **Definition of Done:**
  - Creating a draft, test-sending, changing outreach stage, and adding notes/follow-up dates all update pipeline counts and Recharts charts immediately from real DB state. Verified via PostgreSQL integration tests.

---

## Milestone 6 — UI/UX Polish, Automated Testing & Deployment
- **Scope:**
  - Responsive audit across desktop, tablet, and mobile; keyboard accessibility, loading skeletons, empty states, and error boundaries.
  - Automated Vitest + Supertest tests covering: resume parser, matching engine determinism, email verification/guardrails, auth/tenant isolation, and end-to-end API flow.
  - Deployment to Vercel (frontend) + Render/Neon (backend + PostgreSQL), verified end-to-end on the live URL.
- **Definition of Done:**
  - All automated tests pass after final edits.
  - Public landing page, registration, resume upload, matching, email studio, test-send, and outreach tracker work end-to-end on the live hosted deployment.

---

## Milestone 7 — Methodology Doc, Cost-per-1,000 Model & Submission Package
- **Scope:**
  - Complete `docs/METHODOLOGY_DOC.md` with all **9 prescribed headings in exact order**, verified cost-per-1,000 founders breakdown, honest limitations/trade-offs, and "Beyond the product" product/scale roadmap.
  - Final `README.md` with clear local setup steps, architecture summary, and security checklist (verify zero secrets in git).
  - Copy Methodology Doc to open Google Doc and submit via Tally form before **Monday, 7 December 2026, 6:00 PM IST**.
- **Definition of Done:**
  - Google Doc is publicly viewable, GitHub repo is clean and documented, live link works, and Tally submission is complete.

