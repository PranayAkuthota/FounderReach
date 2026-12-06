# System Architecture — FounderReach

## 1. High-Level Architecture

FounderReach uses a **clean modular monorepo** with two deployable units—a React SPA frontend (`apps/web`) and an Express REST API backend (`apps/api`) backed by PostgreSQL + Prisma—plus a shared TypeScript types/schemas package (`packages/shared`) or shared contract directory. We deliberately avoid microservices to maximize velocity, simplify local setup, and enable one-click deployment on Vercel (frontend) + Render/Neon/Railway (backend & PostgreSQL).

```mermaid
flowchart LR
    User["Candidate Browser (React + Vite + Tailwind)"] -->|HTTPS / REST + JWT| API["Express.js TypeScript API"]
    API -->|Prisma ORM| DB[("PostgreSQL Database")]
    API -->|Local PDF/Text Parse| ResumeParser["Resume Intelligence Service"]
    API -->|Deterministic Scoring| MatchEngine["Explainable Matching Engine"]
    API -->|DNS MX Lookup + Pattern Gen| EmailVerify["Email Discovery & Verification Service"]
    API -->|Optional Local HTTP| Ollama["Ollama (Optional Local LLM)"]
    API -->|Nodemailer SMTP / Preview Transport| Mail["Test Email Transport (Self-Only Guardrail)"]
```

---

## 2. Frontend Architecture (`apps/web`)

- **Framework:** React 18 + TypeScript + Vite
- **Styling & UI Primitives:** Tailwind CSS + reusable shadcn/ui-inspired component primitives (`Button`, `Input`, `Card`, `Badge`, `Dialog`, `Table`, `Toast`, `Skeleton`, `EmptyState`, `ConfidenceBadge`)
- **Routing:** React Router v6 separating public routes (`/`, `/login`, `/register`) from authenticated workspace routes (`/app/dashboard`, `/app/profile`, `/app/discover`, `/app/founders/:id`, `/app/studio`, `/app/outreach`, `/app/settings`)
- **Server State:** TanStack Query (`@tanstack/react-query`) for caching, optimistic status updates, loading/error states, and automatic invalidation
- **Charts:** Recharts for outreach funnel and match distribution visualizations (strictly backed by live API metrics)
- **Icons:** Lucide React

### Frontend Module Structure
```
apps/web/src/
  components/
    ui/            # Design system primitives (Button, Badge, Card, Dialog, Input, Table, Toast, Skeleton)
    layout/        # AppShell, Sidebar, TopHeader, Breadcrumbs, PublicNavbar
    founders/      # MatchScoreBadge, ConfidenceBadge, FounderCard, ProvenancePanel
    studio/        # EvidenceChips, EmailPreviewEditor
  features/
    landing/       # Public marketing & workflow preview page
    auth/          # Login, Register, AuthContext
    profile/       # Resume upload + structured background editor
    discover/      # Ranked founder discovery + filters
    founderDetail/ # Full founder profile, experience timeline, email verification panel
    studio/        # Personalized cold email composer + test-send dialog
    outreach/      # Outreach pipeline table, status transitions, activity drawer
    dashboard/     # Real-time metrics + Recharts pipeline overview
    settings/      # Test email config, AI status, account preferences
  lib/
    api.ts         # Typed fetch client with JWT & standardized error handling
    utils.ts       # cn(), formatters, confidence styling helpers
```

---

## 3. Backend Architecture (`apps/api`)

- **Runtime & Framework:** Node.js 22 + Express.js + TypeScript
- **Validation:** Zod request schemas on `body`, `query`, and `params`
- **Authentication:** JWT signed with `JWT_SECRET` + `bcryptjs` password hashing; auth middleware extracts `req.userId` and scopes all private queries/mutations strictly to `req.userId`
- **File Uploads:** Multer memory storage (`max 5MB`, strict MIME/extension check for `.pdf`, `.txt`, `.md`) + `pdf-parse` for local text extraction (files never executed; optional safe disk/DB metadata storage)
- **Database:** Prisma Client connected to PostgreSQL

### Backend Layering (Clean Separation of Concerns)
```
apps/api/src/
  config/         # Env validation (Zod), logger, constants
  middleware/     # authMiddleware, validateRequest, errorHandler, uploadMiddleware
  routes/         # Route definitions per module (auth, profile, startups, founders, matches, emails, outreach, dashboard)
  controllers/    # HTTP request parsing + response formatting
  services/       # Pure business logic:
                  #   resumeParser.service.ts
                  #   matching.service.ts
                  #   emailDiscovery.service.ts
                  #   emailVerification.service.ts
                  #   emailGenerator.service.ts
                  #   mailer.service.ts
                  #   ollama.service.ts (optional graceful fallback)
  prisma/         # schema.prisma, migrations/, seed.ts (curated Indian startups & founders)
```

---

## 4. Core Data & Processing Flows

### 4.1 Resume Processing Flow
```mermaid
sequenceDiagram
    participant U as Candidate
    participant API as Express API
    participant P as Local Resume Parser
    participant AI as Ollama (Optional)
    participant DB as PostgreSQL

    U->>API: POST /api/profile/resume (PDF/TXT <= 5MB)
    API->>P: Extract raw text (pdf-parse / utf8)
    P->>P: Deterministic section & entity extraction (education, companies, skills, interests)
    opt Ollama configured & reachable
        P->>AI: Structured JSON refinement prompt (strictly from resume text)
        AI-->>P: Normalized skills/roles/education JSON
    end
    P-->>DB: Save Resume + CandidateProfile + CandidateSkill rows
    API-->>U: Return extracted structured profile for user review/edit
```

### 4.2 Founder Discovery & Explainable Matching Flow
1. Candidate profile attributes (`skills`, `education`, `pastCompanies`, `interests`, `preferredStages`, `preferredSectors`, `preferredLocations`) are loaded for `req.userId`.
2. Matching service scores every curated `Founder` + `Startup` deterministically across 4 transparent dimensions (total 0–100):
   - **Skill & Stack Overlap (up to 40 pts):** Direct + normalized synonym matches between `CandidateSkill` and `Startup.techStack` / `FounderExperience` / `Startup.hiringRoles`.
   - **Domain & Interest Alignment (up to 25 pts):** Overlap between candidate `interests`/`targetSectors` and `Startup.sector`/`tags`/`problemStatement`.
   - **Role & Stage Fit (up to 20 pts):** Alignment with startup stage, team size, and founder hiring context (e.g., engineering/product/founding intern fit).
   - **Background & Alumni/Company Affinity (up to 15 pts):** Shared alma mater, prior company type, or geography preference.
3. Engine outputs **persisted `Match` records** containing `score`, `scoreBreakdown` JSON, `reasons[]` (human-readable sentences), and `sharedEvidence[]` (exact matching tokens used later by the Email Studio).

### 4.3 Founder Email Discovery & Verification Flow
1. Given `Founder.firstName`, `Founder.lastName`, and `Startup.domain`:
   - If a **publicly sourced email** exists with a `sourceUrl` (e.g., founder blog, GitHub commit/profile, company team page), store as `PUBLIC_SOURCED` (or `VERIFIED` if SMTP/MX verified).
   - Otherwise, generate ranked RFC-compliant candidate patterns (`first@domain`, `first.last@domain`, `flast@domain`, `first_last@domain`), clearly tagged as `INFERRED`.
2. Verification runs free, non-intrusive technical checks:
   - **Syntax & Role-Account Check** (validates email syntax, flags generic `info@`/`hello@`).
   - **Live DNS MX & A Record Lookup** via Node's native `dns.promises.resolveMx(domain)` (detects Google Workspace, Microsoft 365, Zoho Mail, or catch-all/no-MX).
   - **Optional Non-Abusive SMTP Handshake / Provider Hint** (documented in methodology; in local/hosted environments where port 25 is blocked by ISPs/cloud hosts, marks MX status accurately without faking RCPT verification).
3. Records `ContactVerification` with `checkedAt`, `mxValid`, `mxHost`, `provider`, `method`, and final confidence (`VERIFIED`, `INFERRED`, `PUBLIC`, `UNKNOWN`). **Inferred pattern emails are NEVER labeled `VERIFIED`.**

### 4.4 Personalized Email Generation & Safe Test-Send Flow
```mermaid
sequenceDiagram
    participant U as Candidate
    participant API as Express API
    participant G as Email Generator
    participant M as Safe Mailer
    participant DB as PostgreSQL

    U->>API: POST /api/emails/generate (founderId, tone)
    API->>DB: Load CandidateProfile + Founder + Startup + Match.sharedEvidence
    API->>G: Build draft strictly from sharedEvidence & verified facts
    G-->>U: Return subject, body, evidenceUsed[] (editable)
    U->>API: PATCH /api/emails/:id (user edits)
    U->>API: POST /api/emails/:id/test-send
    API->>M: Enforce recipient === user.testEmail (block real founder email)
    M-->>U: Send via SMTP or local preview receipt
    API->>DB: Update EmailDraft & create EmailActivity + OutreachStatus
```

### 4.5 Outreach Tracking Flow
- Every founder the user drafts for or interacts with has a user-scoped `OutreachCampaign` / `OutreachStatus` record (`SAVED`, `DRAFTED`, `TEST_SENT`, `CONTACTED`, `REPLIED`, `MEETING_BOOKED`, `ARCHIVED`) plus an append-only `EmailActivity` log (`DRAFT_GENERATED`, `DRAFT_EDITED`, `TEST_SENT`, `STATUS_CHANGED`, `NOTE_ADDED`).

---

## 5. API Boundaries (REST v1)

| Prefix | Responsibility | Auth Required |
|---|---|---|
| `GET /api/health` | Liveness, DB connectivity, AI/SMTP capability status | No |
| `POST /api/auth/*` | Register, login, logout, `GET /api/auth/me` | Partial (`/me` yes) |
| `GET/PUT /api/profile` & `POST /api/profile/resume` | Candidate profile CRUD, resume upload & local parsing | Yes |
| `GET /api/startups` & `GET /api/founders` | Search & filter Indian startups and founder profiles | Yes |
| `GET /api/founders/:id` | Detailed founder profile, experience timeline, sources, contacts | Yes |
| `POST /api/founders/:id/verify-email` | Run live DNS MX + pattern confidence check on founder domain | Yes |
| `GET /api/matches`, `/stats`, `/:id`, `POST /refresh`, `PATCH /:id/save` | Ranked founder matches, breakdown, and saved favourites | Yes |
| `POST /api/emails/generate`, `GET/PATCH/DELETE /api/emails/:id`, `POST /regenerate`, `POST /test-send` | Evidence-grounded draft CRUD & self-only test send | Yes |
| `GET/PATCH /api/outreach`, `POST /api/outreach`, `GET /api/outreach/:founderId` | Pipeline table/Kanban items, 8-stage transitions, notes, follow-ups, timeline | Yes |
| `GET /api/dashboard/summary` | Real-time aggregated metrics, funnel & confidence charts, recent activity | Yes |
| `GET/PATCH /api/settings` | Safe non-secret SMTP/Ollama status & user test-send email settings | Yes |

---

## 6. Deployment Architecture (Frugal / Free-Tier Compatible)

- **Frontend (`apps/web`):** Deployed as static Vite build on **Vercel** (Free Hobby tier), pointing `VITE_API_URL` to the backend URL.
- **Backend (`apps/api`):** Deployed on **Render** (Free Web Service) or **Railway**, running `tsc` build + `prisma migrate deploy` + `node dist/server.js`.
- **Database:** **Neon** or **Supabase** or **Render PostgreSQL** (Free managed PostgreSQL).
- **Local Development:** Single command starts PostgreSQL (local/Docker/Homebrew) + Express API + Vite dev server.
- **Optional AI:** Local **Ollama** (`llama3.2:3b` or `qwen2.5:3b`) via `OLLAMA_BASE_URL`—gracefully bypassed when absent so hosted deployments require **$0 in LLM inference fees**.

