# FounderReach — Assignment Methodology Document

**Project:** FounderReach (`Find the right founders. Build meaningful connections. Create opportunities.`)  
**Context:** Proofr Founding Full-Stack Tech. Internship Assignment  
**Authoring Basis:** Verified directly against the implemented FounderReach codebase, Prisma/PostgreSQL database seed, deterministic tests, and repository documentation.

---

## 1. Approach

FounderReach was designed around a practical job-search bottleneck for engineering candidates in India: cold outreach fails when candidates either blast generic templates to poorly researched startups or spend hours manually stitching together resume highlights, founder backgrounds, and contact guesses across scattered spreadsheets.

To solve this cleanly within a full-stack application, the workflow is structured as an end-to-end, user-isolated pipeline:

1. **Candidate Onboarding & Resume Intelligence (`/app/profile`):** Candidates register and authenticate via JWT, upload a PDF resume (validated up to 5 MB and checked for a `%PDF-` signature before local `pdf-parse` text extraction), and review or edit structured profile attributes (skills, roles, experience level, education, location preferences, and projects).
2. **Startup & Founder Discovery (`/app/discover`):** Candidates browse and filter an independently curated Indian startup and founder directory by industry, city, stage, remote friendliness, and contact provenance, with every founder record linked to its public source URL and evidence notes.
3. **Explainable Matching (`/app/for-you`):** Instead of opaque LLM ratings, candidates run a deterministic weighted scoring engine against the startup/founder dataset to see ranked recommendations, separate match-quality and data-coverage confidence scores, matching commonalities, and missing-information disclosures.
4. **Evidence-Grounded Email Studio (`/app/studio`):** Candidates generate outreach drafts strictly bounded by verified candidate facts and sourced founder/startup evidence, switch among purpose/tone/length presets, inspect an evidence manifest showing which facts were used or excluded, edit and autosave drafts, and send a safe self-only test email.
5. **Outreach Tracking & Dashboard (`/app/outreach`, `/app/dashboard`, `/app/settings`):** Every draft and outreach record feeds into a persistent pipeline across 8 workflow stages (`Draft`, `Ready to Send`, `Test Sent`, `Replied`, `Interested`, `Not Interested`, `Follow-up Needed`, `Archived`) with Table and Kanban views, private notes, follow-up reminders, chronological activity logs, analytics computed directly from PostgreSQL, and runtime safety diagnostics.

Key product design decisions:

- **Trust over automation theatre:** Every contact, match score, and generated sentence is accompanied by provenance, confidence, or evidence disclosures rather than hidden behind "AI magic."
- **Deterministic core with optional local AI enhancement:** Resume parsing, matching, and email drafting work offline and deterministically out of the box without requiring paid API keys, while allowing optional local Ollama refinement when `OLLAMA_BASE_URL` is available.
- **Explicit safety rails:** Safe mode (`SAFE_TEST_SEND_ONLY=true`) strictly prevents sending outbound emails to founder addresses during evaluation and routes test sends only to the authenticated user's own verified/configured test recipient address.

---

## 2. Data sourcing

Because no external paid founder database or automated scraping farm is appropriate or trustworthy for a curated assignment build, FounderReach maintains an independently researched seed dataset stored in `apps/api/src/data/indianStartups.ts` and synced idempotently into PostgreSQL via `apps/api/src/services/seed.service.ts` (`npm --workspace=@founderreach/api run db:seed:prod`).

### Current Dataset Snapshot (Verified)

- **Startups:** `40` real Indian startups
- **Founders:** `72` founder records
- **Primary Contact Records:** `72` (`1` primary contact record per founder)

#### Breakdown by Industry

| Industry | Startups |
| --- | ---: |
| AI & Generative AI | 7 |
| SaaS & Developer Tools | 7 |
| FinTech | 6 |
| Enterprise Software | 5 |
| Consumer Technology | 5 |
| ClimateTech | 4 |
| HealthTech | 3 |
| EdTech | 3 |
| **Total** | **40** |

#### Breakdown by Headquarters City

| City | Startups |
| --- | ---: |
| Bengaluru | 29 |
| Chennai | 3 |
| Mumbai | 3 |
| Gurugram | 2 |
| Hyderabad | 2 |
| Noida | 1 |
| **Total** | **40** |

### Source Categories & Provenance Structure

Startups and founders were prioritized for relevance to software engineering, backend, full-stack, and AI/ML candidates, using public sources including:

- Official company websites, About/Team pages, engineering blogs, and careers pages
- Public product announcements, open-source repositories, and press coverage
- Public founder interviews, podcasts, talks, and social/professional profiles (LinkedIn / X / GitHub)

Every startup and founder record carries explicit metadata (`website`, `sourceUrl`, `sourceType`, `evidenceSummary` / `backgroundSummary`, `lastVerifiedAt`, and confidence/freshness status). Because company hiring status, headcount, and roles change rapidly, `lastVerifiedAt` timestamps are surfaced in the UI so candidates treat seeded attributes as point-in-time references rather than real-time HR feeds.

---

## 3. Email-finding method

FounderReach enforces strict honesty in contact discovery and distinguishes five explicit contact states (`ContactConfidence` / `EmailProvenance`):

| Tier | Meaning | Seeded Count (72 Founders) |
| --- | --- | ---: |
| `PUBLICLY_LISTED` | Explicitly published on an official website, documentation page, blog, or public social profile | **2** (`pranay@signoz.io`, `nikhil@appsmith.com`) |
| `DOMAIN_VERIFIED` | Official company domain has confirmed DNS MX records (populated dynamically via DNS MX check) | **0** at seed (live DNS check updates on demand) |
| `INFERRED` | Derived from the startup's official domain using standard Indian/global founder pattern conventions (e.g., `first@domain`, `first.last@domain`), tagged explicitly with `emailType` and `verificationStatus` | **50** |
| `MAILBOX_VERIFIED` | Individual mailbox delivery confirmed via a sanctioned verification service | **0** |
| `UNKNOWN` | No verified public address or reliable pattern available; not fabricated | **20** |

### Important Verification Facts & DNS MX Accuracy

- **Zero individual mailboxes verified:** `0` founder mailboxes have been individually verified in this build. FounderReach never labels an unverified or pattern-inferred address as verified.
- **How DNS MX checks are used (and what they do NOT prove):** On demand (and tested live during verification against `signoz.io` and `sarvam.ai`), the backend calls Node.js `dns.promises.resolveMx(domain)` and inspects the returned mail-exchanger hostnames to identify likely providers (such as `Google Workspace` or `Microsoft 365`) and record `domainHasMx = true`.
- **Crucial technical distinction:** A valid DNS MX record proves **only that the domain is configured to accept inbound email**. It does **not** prove that a specific individual mailbox (such as `founder@domain.com`) exists, accepts mail, or is not behind a catch-all policy.
- **Why direct SMTP `VRFY` / `RCPT TO` probing is avoided:** Direct port-25 mailbox probing from consumer or cloud servers is frequently blocked, throttled, misled by catch-all configurations, or flagged as abusive spam-reconnaissance behaviour. Keeping SMTP probing disabled protects reputation while keeping contact uncertainty transparent.

---

## 4. Matching and personalisation

### Explainable Deterministic Matching Engine (`/api/matches`)

Every recommendation in `/app/for-you` is computed deterministically across **6 weighted dimensions** totaling `100%`:

| Dimension | Weight | Scoring Behavior |
| --- | ---: | --- |
| **Skills** | `30%` | Compares candidate skills against startup/founder technical focus. Exact normalized match = `1.0x`; related domain skill match = `0.5x`. |
| **Industry** | `20%` | Aligns candidate preferred industries against the startup's sector. |
| **Role** | `20%` | Aligns candidate target engineering roles with startup hiring/team focus and founder functional background. |
| **Experience** | `15%` | Evaluates alignment between candidate experience level (`FRESHER`, `INTERN`, `JUNIOR`, `MID`, `SENIOR`) and startup stage/need. |
| **Location** | `10%` | Evaluates city match, relocation flexibility, and remote openness (`isRemoteFriendly`). |
| **Education** | `5%` | Considers relevant academic/educational background overlap when available. |

#### Transparency, Confidence & Missing Data Rules

- **Missing data scores `0`, never fake baseline points:** If a candidate leaves a profile section blank or a startup lacks data for a dimension, that dimension awards `0` points and is explicitly listed under `missingData`.
- **Separate Data Coverage Confidence Score (`0–100`):** Computed independently from the weighted match score (`HIGH` >= `75`, `MEDIUM` `50–74`, `LOW` < `50`).
- **Match Classification Categories:**
  - `LOW_INFORMATION`: Candidate profile completeness or available evidence is insufficient for reliable ranking.
  - `STRONG_MATCH`: Overall score >= `68` (subject to sufficient evidence).
  - `GOOD_MATCH`: Overall score `46–67`.
  - `POTENTIAL_MATCH`: Overall score < `46`.
- **Explainable Output:** Every match card explains why the founder is relevant, which candidate skills and startup attributes matched, what source evidence supports the recommendation, what data is missing, and how confident the ranking is.

*(Verified examples on seeded synthetic profiles during development testing: `Harshil Mathur (Razorpay)` scored `83/100` for a backend profile; `Abhishek Nayak (Appsmith)` scored `93/100` for a full-stack profile; `Dr. Pratyush Kumar (Sarvam AI)` scored `81/100` for an AI/ML profile; and in the live 20-step E2E API run, `Soham Ganatra` scored `90/100`.)*

### Evidence-First Email Personalization (`/api/studio`)

Email generation starts by constructing a structured **Evidence Manifest** before any prose is generated:

- `candidateFactsUsed`: Verified skills, role focus, experience summary, and candidate projects from the authenticated user's profile.
- `founderFactsUsed`: Sourced startup description, founder role, and background notes from the database.
- `commonalities`: Explicit overlaps computed from the match engine.
- `sourceReferences`: Sourced URLs backing startup/founder claims.
- `excludedFacts`: Attributes omitted because evidence was weak, missing, or unverified (preventing hallucinated flattery such as invented funding news or false shared alumni ties).

The composer supports **5 outreach purposes** (`INTERNSHIP`, `FULL_TIME`, `COFFEE_CHAT`, `PROJECT_COLLABORATION`, `GENERAL_INTRODUCTION`), **3 tones** (`WARM`, `DIRECT`, `TECHNICAL`), and **2 lengths** (`SHORT`: ~80–115 words, `MEDIUM`: ~115–150 words). A deterministic template engine renders every draft reliably offline, and optional local Ollama refinement can polish phrasing while validating that forbidden clichés and ungrounded claims do not sneak in.

### Safe Test-Send Restriction (`SAFE_TEST_SEND_ONLY=true`)

The Email Studio strictly blocks outbound emails to real founder addresses during assignment evaluation:

- Attempting to send directly to a founder email triggers `403 FOUNDER_RECIPIENT_BLOCKED`.
- Attempting to send to any third-party address triggers `403 RECIPIENT_BLOCKED_BY_SAFE_MODE`.
- Only the authenticated user's own email address (or configured safe test recipient) is accepted. When `SMTP_HOST`, `SMTP_USER`, and `SMTP_PASS` are configured, Nodemailer dispatches the test email via SMTP; otherwise, FounderReach records a structured `LOCAL_PREVIEW` receipt (`delivered: false, previewed: true`) in PostgreSQL and logs the event in the Outreach timeline.

---

## 5. Tools and AI used

- **AI Coding Assistant (Antigravity):** Used across architecture planning, TypeScript/Prisma/React/Express implementation, integration test authoring, debugging (for example resolving Node `Buffer` slab-pool offset behavior in `pdf-parse` and PostgreSQL enum migration ordering `55P04`), and technical documentation drafting, with all generated code and claims checked against compiler, linter, test suites, and live database state.
- **Public Research & Primary Sources:** Company websites, official engineering/team pages, GitHub/documentation pages, and public founder interviews used manually to curate and verify the `40` startups and `72` founders.
- **Core Runtime & Extraction Tools:**
  - `pdf-parse` + `multer` for local 5 MB PDF upload validation (`%PDF-` magic header) and text extraction.
  - Node.js native `dns.promises.resolveMx` for on-demand domain MX inspection and mail-provider identification (`Google Workspace`, `Microsoft 365`, etc.).
  - `nodemailer` for standards-compliant SMTP test-email delivery with safe `LOCAL_PREVIEW` fallback when SMTP credentials are absent.
  - Optional local **Ollama** (`OLLAMA_BASE_URL`) adapter for zero-cost local LLM enhancement with automatic deterministic fallback (not required, and not installed in the baseline verification environment).

---

## 6. Tech stack and architecture

FounderReach is organized as an npm workspaces TypeScript monorepo (`packages/shared`, `apps/api`, `apps/web`, `docs/`):

| Layer | Technology Choice | Architectural Rationale |
| --- | --- | --- |
| **Shared Contract (`packages/shared`)** | TypeScript + Zod | Single source of truth for validation schemas, provenance enums, outreach stages, and API DTOs across frontend and backend. |
| **Frontend (`apps/web`)** | React 18, TypeScript, Vite, Tailwind CSS, React Router, TanStack Query, Recharts, Lucide Icons | Fast SPA iteration, typed query caching and optimistic/invalidated state synchronization, responsive SaaS layout, and lightweight SVG charting for outreach analytics. |
| **Backend (`apps/api`)** | Node.js, Express.js, TypeScript, Zod, bcrypt, `jsonwebtoken`, Multer, `pdf-parse`, Nodemailer | Clean modular route -> service -> Prisma repository separation with strict per-user `userId` isolation, centralized error handling, and Helmet/CORS/rate-limiting security controls. |
| **Database & ORM** | PostgreSQL 16 + Prisma ORM | Relational schema modeling `User`, `CandidateProfile`, `Resume`, `Startup`, `Founder`, `FounderContact`, `Match`, `EmailDraft`, `OutreachStatus`, and `EmailActivity` across 7 versioned migrations (`npx prisma migrate deploy`). |
| **Testing & Quality** | Vitest + Supertest (`apps/api`), ESLint, TypeScript `tsc`, Prettier | Fast API/DB integration testing against a dedicated `founderreach_test` PostgreSQL database (`10` test files, `31` tests covering auth, parsing, seed integrity, matching, email studio safety, outreach pipeline, and dashboard aggregation). |
| **Deployment Configuration** | `render.yaml` (API + managed PostgreSQL) & `apps/web/vercel.json` (SPA rewrite) | Clean separation between static Vite frontend on Vercel and stateful Express + PostgreSQL service on Render. |

### High-Level Request & Data Flow

```text
[React + Vite SPA (apps/web)]
        |  JWT Bearer Auth + Typed DTOs (packages/shared)
        v
[Express API (apps/api)]
   |-- Auth & Candidate Services (bcrypt, JWT, Multer + pdf-parse)
   |-- Discovery & Contact Service (Seeded DB + dns.resolveMx)
   |-- Deterministic Matching Engine (6-dimension weighted scorer)
   |-- Email Studio & Safe Test Send (Evidence Manifest + Nodemailer/Preview)
   |-- Outreach Pipeline & Dashboard (Prisma aggregations + activity log)
        |
        v
[PostgreSQL via Prisma ORM]
```

---

## 7. Costs

### Actual Cost During Assignment Development & Verification

- **Total cash cost spent:** **\$0.00**
- **Data sourcing & enrichment:** \$0 (manual research from public company sites/articles + native Node `dns.resolveMx`).
- **AI / LLM inference:** \$0 (deterministic resume parsing, deterministic matching, and deterministic evidence-first email composition; optional Ollama adapter is local-only and requires zero paid API tokens).
- **Database & local testing:** \$0 (local PostgreSQL 16 via Homebrew).
- **Test email delivery:** \$0 (`LOCAL_PREVIEW` mode persists test receipts safely without requiring a paid transactional email plan; standard Gmail/custom SMTP can also be plugged in at zero marginal cost for self-only testing).

### Projected Production Cost Estimates (If Scaled Beyond Assignment)

- **Hosting (Hobby/Starter tier):** Render Web Service + PostgreSQL (Free/Starter tier ~\$0–\$14/month) + Vercel Hobby (\$0/month for personal/demo frontend).
- **Bulk Email Mailbox Verification (Optional future step):** Using a third-party verification API (e.g., ZeroBounce / NeverBounce) strictly on `INFERRED` records whose domains first pass a free `dns.resolveMx` check would cost roughly **~\$2.50–\$7.00 per 1,000 founder emails** depending on volume tier.
- **Managed LLM API (Optional future step):** Not needed for matching or evidence assembly; if enabled solely for optional prose variation on `<= 1,000` drafts/month using a compact hosted model, token cost would typically stay under a few dollars per month while preserving the deterministic fallback.

---

## 8. Limitations and trade-offs

1. **Zero individual mailbox verification:** None of the `72` founder emails have had individual SMTP mailbox delivery verified. Only `2` addresses are `PUBLICLY_LISTED`, `50` are explicitly labeled `INFERRED`, and `20` remain `UNKNOWN`.
2. **No live production deployment URL yet:** Render (`render.yaml`) and Vercel (`apps/web/vercel.json`) configurations and `docs/DEPLOYMENT_GUIDE.md` are prepared, but the repository has not yet been pushed to GitHub or deployed to public Render/Vercel URLs from this local machine because hosting CLIs and GitHub CLI authentication were not active.
3. **Visual browser rendering not executed:** Although end-to-end HTTP workflows (20 steps through the Vite dev proxy against live PostgreSQL) and integration tests pass, `chrome_devtools` MCP and headless Chromium/Playwright were unavailable in this environment, so pixel-level browser layout and visual interaction still require a manual walkthrough before final submission.
4. **No live web crawler or auto-refresh:** The curated `40`-startup / `72`-founder dataset represents a point-in-time snapshot (`lastVerifiedAt` recorded per entry). Founder departures, new funding rounds, or domain changes are not auto-crawled.
5. **Local `LOCAL_PREVIEW` default without SMTP credentials:** Unless `SMTP_HOST`, `SMTP_USER`, and `SMTP_PASS` are populated, test sends record local preview receipts in PostgreSQL rather than delivering a real inbox message—intentional for zero-credential reliability, but requiring SMTP configuration for live inbox delivery demos.
6. **Heuristic PDF extraction trade-offs:** Local `pdf-parse` extraction handles standard text-based resumes reliably (including small PDFs via explicit buffer byte-offset slicing), but image-only scanned PDFs (requiring OCR) or highly unconventional multi-column resume layouts may need manual profile review edits in `/app/profile`.
7. **Simple keyword/rule matching vs semantic embeddings:** The deterministic 6-dimension matcher is fast, zero-cost, and 100% explainable, at the trade-off of missing nuanced semantic synonyms outside its normalized skill/domain synonym maps.

---

## 9. Beyond the product (brownie points)

Realistically scoped next steps if FounderReach is expanded after assignment submission:

1. **Sanctioned two-step email verification pipeline:** Run bulk verification APIs *only* on `INFERRED` addresses whose domains already pass free `dns.resolveMx` checks, cutting paid verification calls while maintaining clear `MAILBOX_VERIFIED` vs `CATCH_ALL` states.
2. **Freshness watchdog & community/source refresh jobs:** Scheduled background jobs checking domain HTTP health, updated team pages, and stale `lastVerifiedAt` thresholds (`> 90 days`) to flag outdated records automatically.
3. **Production OAuth / verified transactional email sending (opt-in):** Replace self-only test mode with authenticated Gmail/Outlook OAuth or domain-verified Postmark/Resend integration with bounce webhooks, suppression lists, and explicit candidate rate caps.
4. **OCR fallback & richer project extraction:** Add OCR preprocessing for image-based PDFs and GitHub repository metadata import so candidates' shipped code directly enriches match explanations and email evidence.
5. **Follow-up cadence notifications:** Automated reminders synced with Outreach Pipeline `followUpDate` entries so candidates never drop warm threads.

