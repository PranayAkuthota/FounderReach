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

Startups and founders were prioritized for relevance to software engineering, backend, full-stack, and AI/ML candidates, using permitted multi-source public triangulation including:

- Official company websites, `/about` / leadership pages, engineering blogs, and careers pages
- Official open-source package registries (`npm`, `PyPI`) and public GitHub organizations/maintainer profiles
- Accelerator portfolios (Y Combinator company directories) and conference speaker bios (e.g., QCon)
- Academic faculty directories, founder personal sites (`nadh.in`, `kvaidya.com`, `nithinkamath.me`, `pranayprateek.com`, `arpitmohan.com`), and public social/professional profiles (LinkedIn / X / GitHub)

Following an independent dataset quality & MX audit across all 40 domains:

- **Invalid non-MX contact domains repaired:** DNS MX checks revealed `dozeehealth.ai` and `kazam.energy` returned `ENODATA` (no MX records), while Dozee publishes `contact@dozee.us` (`dozee.us`, Google Workspace MX) and Kazam publishes `support@kazam.in` (`kazam.in`, Google Workspace MX). Contact domains and pattern hypotheses were corrected accordingly.
- **Leadership currency updated:** Freshworks' `Shan Krishnasamy` was updated from active Co-founder to `Co-founder (Former CTO)` based on Freshworks' current leadership page, and `Setu` founders include verified transition context (acquired by Pine Labs; RBIH leadership).
- **Entity-collision prevention:** Automated/search-engine same-name matches (such as an unrelated HCI researcher sharing a founder's name) were explicitly excluded after inspecting primary pages directly.

Every startup and founder record carries explicit metadata (`websiteUrl`, `sourceUrl`, `sourceUrls`, `capturedAt`, `lastVerifiedAt`, and confidence/freshness status) plus a **Founder Research Panel** showing what is verified, what remains uncertain, missing fields, and suggested next ethical research steps.

---

## 3. Email-finding method

FounderReach enforces strict honesty in contact discovery and distinguishes five explicit contact states (`ContactConfidence` / `EmailProvenance`):

| Tier | Meaning | Seeded Count (72 Founders) |
| --- | --- | ---: |
| `PUBLICLY_LISTED` | Exact email explicitly published directly by the founder or official company profile (personal contact site, public profile, or official docs) | **3** (`pranay@signoz.io`, `nikhil@appsmith.com`, `karan@composio.dev`) |
| `INFERRED` | Email pattern or address derived from a corporate-domain pattern (corroborated by domain MX or package-manifest pattern evidence where noted, never treated as verified founder contact details) | **49** |
| `DOMAIN_VERIFIED` | Domain has valid mail-routing (DNS MX) records confirmed, with no individual personal email published or verified | **0** at seed (assigned on demand only when MX passes without an individual email, or displayed separately as domain MX status for `INFERRED` / `PUBLICLY_LISTED` records) |
| `MAILBOX_VERIFIED` | Individual mailbox delivery confirmed via a legitimate verification method | **0** |
| `UNKNOWN` | No sufficiently reliable contact information found (`email = null`); primarily large unicorn/late-stage leaders without public individual addresses | **20** |

### Why Multi-Source Discovery Matters & Avoiding False Confidence

- **Beyond obvious sources without overclaiming package metadata:** Checking founder personal websites uncovered `karan@composio.dev` directly on Karan Vaidya's personal site (`https://kvaidya.com`, `mailto:karan@composio.dev`), upgrading it to `PUBLICLY_LISTED`. Official `npm` / `PyPI` package manifests (`@appsmithorg/design-system`, `truefoundry`, `@suprsend/node-sdk`, `portkey-ai`, `composio-core`) were audited too, but **npm/PyPI package maintainer fields are intentionally NOT treated as `PUBLICLY_LISTED` verified personal founder contact details** because package publish aliases may be CI or role inboxes; instead, they remain `INFERRED` (`CORROBORATED_PATTERN`) with the registry link preserved as supporting pattern evidence.
- **Why inferred addresses NEVER turn into verified addresses after DNS MX:** When DNS MX verification (`dns.promises.resolveMx(domain)`) passes for an `INFERRED` email, FounderReach records `verificationStatus = 'MX_VALID'`, `mxValid = true`, mail provider (`Google Workspace`, `Microsoft 365`, `Proofpoint`, `Zoho Mail`), and `verifiedAt` ("Last checked date"), while **keeping `emailConfidence` strictly `INFERRED`**. An amber/neutral indicator and explicit explanation clarify that domain MX routing proves only that the domain receives mail—**never** that an individual mailbox exists or avoids catch-all acceptance.
- **What happens when information is unavailable:** If no public address or reliable pattern exists (e.g., `20` executives at late-stage companies), `email` remains `null` (`UNKNOWN`), matching weights award `0` points for missing evidence rather than inflating coverage scores, and the **Founder Research Panel** surfaces concrete next ethical steps (DNS MX check, public talks/GitHub/OSS manifests, or official company leadership channels).
- **Why direct SMTP `VRFY` / `RCPT TO` probing is avoided:** Port-25 probing from cloud hosts is blocked, rate-limited, fooled by catch-all policies, and indistinguishable from spam reconnaissance. Keeping SMTP probing off prevents false verification badges and preserves sender reputation.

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
| **Testing & Quality** | Vitest + Supertest (`apps/api`), ESLint, TypeScript `tsc`, Prettier | Fast API/DB integration testing against a dedicated `founderreach_test` PostgreSQL database (`10` test files, `33` tests covering auth, parsing, seed integrity, discovery confidence, matching, email studio safety, outreach pipeline, and dashboard aggregation). |
| **Deployment Configuration** | `render.yaml` (API + managed PostgreSQL) & `vercel.json` (root monorepo SPA config) | Clean separation between static Vite frontend on Vercel and stateful Express + PostgreSQL service on Render. |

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

1. **Zero individual mailbox verification:** None of the `72` founder emails have had individual SMTP mailbox delivery verified. Only `3` addresses are `PUBLICLY_LISTED`, `49` are explicitly labeled `INFERRED`, and `20` remain `UNKNOWN`.
2. **Domain MX vs corporate alias nuance:** Auditing all 40 domains caught and fixed 2 non-MX marketing domains (`dozeehealth.ai` -> `dozee.us`, `kazam.energy` -> `kazam.in`), while 38 other domains pass DNS MX (`Google Workspace`, `Microsoft 365`, `Proofpoint`, `Zoho Mail`). However, catch-all domain policies cannot be safely ruled out without explicit mailbox verification.
3. **Why founder discovery remains structurally difficult:** Late-stage founders rarely publish direct emails openly; personal sites sometimes obscure addresses (e.g., `nadh.in/contact/` behind Cloudflare protection); and common Indian founder names suffer frequent search-engine entity collisions (requiring strict verification against primary company pages).
4. **No live web crawler or auto-refresh:** The curated `40`-startup / `72`-founder dataset represents a point-in-time snapshot (`lastVerifiedAt` recorded per entry). Founder transitions or new domain changes are not auto-crawled.
5. **Local `LOCAL_PREVIEW` default without SMTP credentials:** Unless `SMTP_HOST`, `SMTP_USER`, and `SMTP_PASS` are populated, test sends record local preview receipts in PostgreSQL rather than delivering a real inbox message—intentional for zero-credential reliability, while keeping `SAFE_TEST_SEND_ONLY=true`.
6. **Heuristic PDF extraction & rule matching trade-offs:** Local `pdf-parse` requires embedded text layers (no OCR for image-only scans), and deterministic matching avoids opaque embedding hallucinations at the cost of narrower synonym coverage.
7. **Visual browser QA pending live deployment walkthrough:** Deployment manifests (`render.yaml`, `vercel.json`) are committed on GitHub (`main`), while live Render/Vercel deployment and manual Chrome walkthrough + screenshot capture remain for final hosting setup because local `chrome_devtools` automation was unavailable.

---

## 9. Beyond the product (brownie points)

Realistically scoped next steps if FounderReach is expanded after assignment submission:

1. **Sanctioned two-step email verification pipeline:** Run bulk verification APIs *only* on `INFERRED` addresses whose domains already pass free `dns.resolveMx` checks, cutting paid verification calls while maintaining clear `MAILBOX_VERIFIED` vs `CATCH_ALL` states.
2. **Freshness watchdog & community/source refresh jobs:** Scheduled background jobs checking domain HTTP health, updated team pages, and stale `lastVerifiedAt` thresholds (`> 90 days`) to flag outdated records automatically.
3. **Production OAuth / verified transactional email sending (opt-in):** Replace self-only test mode with authenticated Gmail/Outlook OAuth or domain-verified Postmark/Resend integration with bounce webhooks, suppression lists, and explicit candidate rate caps.
4. **OCR fallback & richer project extraction:** Add OCR preprocessing for image-based PDFs and GitHub repository metadata import so candidates' shipped code directly enriches match explanations and email evidence.
5. **Follow-up cadence notifications:** Automated reminders synced with Outreach Pipeline `followUpDate` entries so candidates never drop warm threads.

