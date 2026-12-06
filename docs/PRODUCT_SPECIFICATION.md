# Product Specification — FounderReach

**Product Name:** FounderReach  
**Tagline:** Find the right founders. Build meaningful connections. Create opportunities.  
**Target Geography:** India-first (Indian startups & global-from-India startups)

---

## 1. Product Vision

FounderReach is an evidence-grounded, India-first founder discovery and personalized cold-outreach platform. It empowers ambitious candidates—engineers, product builders, operators, and interns—to move past generic job portals by matching their verified experience and interests directly with relevant Indian startup founders, explaining *why* the match exists, generating concise emails anchored in real shared context, and tracking every outreach step cleanly.

Unlike black-box AI outreach tools that hallucinate personal details or blast unverified addresses, FounderReach treats **data provenance and truthfulness as first-class product features**, explicitly distinguishing publicly sourced facts, inferred patterns, verified technical signals, and unknown data.

---

## 2. Target User & Problems Solved

### Primary Persona
**Ambitious Early-Career Builder / Job Seeker in India** (final-year students, recent grads, early-stage engineers, product generalists) looking to join high-agency Indian startups by reaching founders directly rather than disappearing into ATS queues.

### Key User Problems
1. **Fragmented Indian startup discovery:** Finding early-to-growth stage Indian startups worth working at requires manually trawling LinkedIn, YC directories, Inc42, Tracxn, and careers pages.
2. **Weak "why you" framing:** Candidates don't know which founder at a company shares relevant domain, tech stack, alumni, or builder overlap.
3. **Generic or fabricated cold emails:** AI templates invent compliments or miss real overlap, resulting in low reply rates and spam signals.
4. **Opaque email deliverability:** Candidates guess founder emails blindly without knowing MX records, role-pattern confidence, or verification status.
5. **Messy follow-ups:** Outreach gets lost across spreadsheets and email sent folders.

---

## 3. Core User Journeys

### Journey 1: Onboarding & Resume Intelligence
1. User visits the landing page, understands the workflow, and signs up / logs in (or uses a guided local workspace session).
2. User uploads a PDF/TXT/DOCX resume or fills out a short background form (target roles, locations/remote preference, startup stages, domains of interest, and personal test-send email).
3. FounderReach extracts structured facts locally: **education, past companies/roles, skills, projects/achievements, and interests**.
4. User reviews and edits any extracted fields so the matching profile is 100% accurate and user-approved.

### Journey 2: Founder Discovery & Explainable Ranking
1. User navigates to **Discover Founders** powered by the curated Indian startup & founder database.
2. User filters by sector (AI/ML, Fintech, DevTools, SaaS, Consumer, Healthtech, etc.), stage (Pre-Seed, Seed, Series A, Growth), city (Bengaluru, Mumbai, Delhi NCR, Hyderabad, Remote), or keyword search.
3. Each founder card shows:
   - Founder name, role, startup name, stage, city.
   - **Match Score (0–100)** + explicit **Match Reason Badges & Explanation** (e.g., *"Shared Python/LLM stack"*, *"Fintech domain interest"*, *"IIT/BITS alumni overlap"*, *"Early-stage engineering fit"*).
   - **Email Readiness Indicator** (`Verified`, `Inferred - MX Valid`, `Inferred`, or `Unknown`).

### Journey 3: Founder Profile & Provenance Inspection
1. User clicks a founder to open the **Founder Profile View**.
2. Displays founder's role, career history/experience, education, bio highlights, startup overview (problem, stage, HQ, website), and **Evidence & Provenance Panel** listing exact source URLs, capture timestamps, and field-level confidence tags (`Publicly Sourced`, `Inferred`, `Verified`, `Unknown`).
3. Shows founder contact candidate(s) with domain MX check status and transparent explanation of how the email pattern was derived or verified.

### Journey 4: Personalized Email Studio & Safe Test Send
1. User clicks **Draft Email** on a founder profile or match row.
2. FounderReach builds a short, specific cold email anchored strictly in **verified shared facts** between the candidate profile and the founder/startup (zero fabricated claims).
3. User selects tone/angle (e.g., *Concise Builder Note*, *Product Insight*, *Internship / Founding Engineer Pitch*), reviews the highlighted shared-evidence chips, and edits subject/body directly in the studio.
4. User clicks **Send Test Email to Myself**:
   - Assignment safety guardrail **blocks sending to real founder addresses** during assignment mode and routes test delivery exclusively to the candidate's own configured email address (via SMTP or built-in sandbox preview log if SMTP is unconfigured), recording a real `EmailActivity` event.

### Journey 5: Outreach Tracking & Analytics
1. User opens **Outreach Pipeline** to track every drafted, test-sent, contacted, replied, or archived founder.
2. User updates outreach status (`Draft`, `Test Sent`, `Contacted`, `Replied`, `Meeting Scheduled`, `Closed`) and adds follow-up notes/next-action dates.
3. Dashboard displays real database-backed funnel metrics (no fake/hardcoded numbers): profile completeness, matched founders count, drafts created, test emails sent, and pipeline breakdown.

---

## 4. Feature & Functional Requirements

| ID | Module | Functional Requirement |
|---|---|---|
| **FR-1** | Auth & Onboarding | Email + password registration/login with bcrypt hashing, JWT session cookies/tokens, and strict per-user data isolation. |
| **FR-2** | Candidate Profile & Resume | Upload PDF/TXT resume (size/MIME validated, max 5MB), extract education, companies, skills, interests locally, allow full manual editing and completion status. |
| **FR-3** | Indian Startup Database | Curated, independently sourced Indian startups & founders stored in PostgreSQL with normalized experiences, source URLs, timestamps, and verification status. |
| **FR-4** | Founder Discovery & Search | Searchable, filterable directory of startups and founders with pagination, stage/sector/city filters, and email-status filters. |
| **FR-5** | Explainable Matching Engine | Deterministic weighted scoring across skills/stack overlap, domain/interest alignment, stage/role fit, and education/company affinity—returning human-readable reasons and shared evidence tokens. |
| **FR-6** | Founder Profile View | Complete founder bio, career timeline, startup summary, source attribution links, and explicit `Public` / `Inferred` / `Verified` / `Unknown` badges. |
| **FR-7** | Email Discovery & Verification | Free, transparent email pattern generator + live DNS MX record & domain validation service (`emailVerification`), storing check timestamps and confidence levels without ever marking pattern guesses as `Verified`. |
| **FR-8** | Personalized Email Studio | Evidence-grounded draft generator (deterministic structured composer + optional local Ollama refinement) citing only real candidate/founder facts; full inline editor with word-count and personalization checklist. |
| **FR-9** | Safe Test-Send Engine | Sends real test emails via Nodemailer SMTP (or transparent local preview transport if SMTP not set) **strictly to the authenticated user's own email** when `SAFE_TEST_SEND_ONLY=true`. |
| **FR-10** | Outreach Pipeline & Analytics | Kanban/table pipeline view with status transitions, activity logs, follow-up notes, and real-time Recharts analytics computed from PostgreSQL records. |
| **FR-11** | Settings | Manage candidate test-send email, SMTP configuration status (read-only/safe), AI mode indicator (Local Deterministic / Ollama), and account preferences. |

---

## 5. Non-Functional Requirements

1. **Zero Mandatory Paid APIs:** Entire app works out of the box with Node.js, PostgreSQL, local PDF parsing, DNS MX checks, deterministic matching/templating, and optional Ollama.
2. **Graceful AI Degradation:** If Ollama is unavailable or disabled, resume extraction, matching, and personalized email drafting remain 100% functional via deterministic NLP/rules.
3. **Security & Privacy:** Passwords hashed (bcrypt), strict Zod validation on all inputs, Multer upload limits + MIME checks, parameterized Prisma queries, JWT auth middleware scoping all user resources (`userId`), zero secrets in repo.
4. **Truthfulness & Provenance:** Every public claim links to a source URL; inferred emails never appear as verified; no fabricated analytics.
5. **Performance & Responsiveness:** API list endpoints respond <200ms on local/hosted Postgres; responsive UI across desktop (1440px), tablet (768px), and mobile (375px).
6. **Code Quality:** Strict TypeScript across frontend and backend, modular service layers, automated unit + integration tests.

---

## 6. MVP Scope & Differentiators

### MVP Scope (Must-Ship for Assignment)
- Polished landing page + authenticated app shell (sidebar + breadcrumbs).
- Auth + Candidate profile with real PDF/text resume upload & extraction.
- Curated database of **30+ real Indian startups and 45+ founders** with verified public sources and career histories.
- Live founder discovery + deterministic explainable matching & ranking.
- Founder detail drawer/page with career timeline, sources, and real DNS/MX email confidence checker.
- Personalized email studio with shared-fact chips, inline editing, and test-send to self.
- Outreach tracker (pipeline table + status updates + activity timeline) & real-data dashboard.

### Key Differentiators vs. Generic Cold-Email Tools
1. **Truth & Confidence Transparency:** Explicit visual badges for `Publicly Sourced`, `Inferred`, `Verified`, and `Unknown` on every founder profile and email record.
2. **India-First Startup Pool:** Built specifically around high-signal Indian startups across Bengaluru, Mumbai, Delhi NCR, Hyderabad, and remote-first teams.
3. **Zero-Hallucination Evidence Grounding:** Email generator explicitly binds generated sentences to verifiable candidate + founder overlap items, showing the user *why* each line was written.
4. **Built-in Email Verification Inspector:** Live DNS MX lookup + pattern confidence breakdown and transparent cost-per-1,000 calculator right inside the workflow/documentation.

---

## 7. Acceptance Criteria

- [ ] A new user can register, upload a real PDF resume (or enter background), see extracted skills/education/companies/interests, and save edits.
- [ ] Ranked founders appear immediately with numeric scores and accurate, human-readable match reasons derived from the user's actual profile.
- [ ] Clicking any founder opens their full profile with experience, startup context, source URLs, and clear `Public` / `Inferred` / `Verified` / `Unknown` badges.
- [ ] Generating an email creates a concise, editable draft referencing real shared context; editing and saving persists to PostgreSQL.
- [ ] Clicking "Send Test Email to Myself" sends exclusively to the user's own email (blocking real founder recipients) and logs an `EmailActivity` entry.
- [ ] Outreach pipeline updates statuses (`Draft` → `Test Sent` → `Contacted` → `Replied`, etc.), records notes/timestamps, and reflects accurate counts on the Dashboard.
- [ ] Full flow runs cleanly without any paid API keys or external LLM required.

