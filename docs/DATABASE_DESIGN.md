# Database Design — FounderReach

**Database Engine:** PostgreSQL 16+  
**ORM:** Prisma (`apps/api/prisma/schema.prisma`)  
**Design Principle:** Normalized relational schema separating shared curated startup/founder intelligence (with strict provenance & confidence tags) from strictly tenant-isolated per-user candidate profiles, matches, email drafts, and outreach tracking.

---

## 1. Entity Relationship Diagram

```mermaid
erDiagram
    User ||--o| CandidateProfile : owns
    User ||--o{ Resume : uploads
    User ||--o{ Match : receives
    User ||--o{ EmailDraft : authors
    User ||--o{ OutreachCampaign : manages
    User ||--o{ EmailActivity : generates

    CandidateProfile ||--o{ CandidateSkill : has

    Startup ||--o{ Founder : employs
    Founder ||--o{ FounderExperience : has
    Founder ||--o{ FounderSource : cited_by
    Founder ||--o{ FounderContact : has
    FounderContact ||--o{ ContactVerification : checked_by

    Founder ||--o{ Match : matched_to
    Founder ||--o{ EmailDraft : target_of
    Founder ||--o{ OutreachStatus : tracked_in
    OutreachCampaign ||--o{ OutreachStatus : groups
    EmailDraft ||--o{ EmailActivity : logs
    OutreachStatus ||--o{ EmailActivity : logs
```

---

## 2. Core Enumerations (Truthfulness & Pipeline State)

- **`DataConfidence`**: `PUBLIC` | `INFERRED` | `VERIFIED` | `UNKNOWN`
  - `PUBLIC`: Directly observed on an official public source URL (`sourceUrl` + `capturedAt` required).
  - `INFERRED`: Pattern-derived or heuristically deduced (e.g., `first@company.in`). **Never promoted to `VERIFIED` without verification evidence.**
  - `VERIFIED`: Confirmed via technical validation (e.g., direct confirmation or verified MX + mailbox proof) or explicit authoritative record.
  - `UNKNOWN`: Missing or unconfirmed field.
- **`EmailVerificationStatus`**: `UNCHECKED` | `MX_VALID` | `MX_INVALID` | `PATTERN_INFERRED` | `VERIFIED` | `UNKNOWN`
- **`OutreachStage`**: `SAVED` | `DRAFTED` | `READY_TO_SEND` | `TEST_SENT` | `CONTACTED` | `REPLIED` | `INTERESTED` | `NOT_INTERESTED` | `FOLLOW_UP_NEEDED` | `MEETING_SCHEDULED` | `ARCHIVED`
- **`ActivityType`**: `DRAFT_CREATED` | `DRAFT_EDITED` | `TEST_SENT` | `STATUS_UPDATED` | `NOTE_ADDED` | `EMAIL_VERIFIED`

---

## 3. Normalized Tables & Key Columns

### 3.1 Multi-Tenant User & Candidate Domain (Strictly `userId` Scoped)

1. **`User`**
   - `id` (UUID, PK), `email` (unique), `passwordHash`, `fullName`, `testEmail` (defaults to `email` for safe test sending), `createdAt`, `updatedAt`.
2. **`CandidateProfile`**
   - `id` (UUID, PK), `userId` (UUID, FK → `User`, unique).
   - `headline`, `summary`, `currentLocation`, `education` (JSONB array: `{ institution, degree, field, graduationYear }`), `pastCompanies` (JSONB array: `{ company, role, duration, highlights }`), `projects` (JSONB array), `interests` (String[]), `targetRoles` (String[]), `preferredSectors` (String[]), `preferredStages` (String[]), `preferredLocations` (String[]), `linkedinUrl`, `githubUrl`, `portfolioUrl`.
   - `completenessScore` (Int, 0–100), `createdAt`, `updatedAt`.
3. **`Resume`**
   - `id` (UUID, PK), `userId` (UUID, FK → `User`), `fileName`, `mimeType`, `fileSizeBytes`, `rawText`, `extractedJson` (JSONB), `extractionMethod` (`DETERMINISTIC` | `OLLAMA_HYBRID`), `createdAt`.
4. **`CandidateSkill`**
   - `id` (UUID, PK), `profileId` (UUID, FK → `CandidateProfile`), `name`, `normalizedName`, `category` (`LANGUAGE` | `FRAMEWORK` | `DOMAIN` | `PRODUCT` | `TOOL`), `source` (`RESUME` | `MANUAL`), `proficiency` (nullable).
   - Unique constraint: `(profileId, normalizedName)`.

### 3.2 Curated Indian Startup & Founder Knowledge Base (Read-Only Shared Catalog)

5. **`Startup`**
   - `id` (UUID, PK), `name`, `slug` (unique), `domain` (e.g., `razorpay.com`), `websiteUrl`, `tagline`, `description`, `sector` (e.g., `AI/ML`, `Fintech`, `DevTools`, `SaaS`, `Consumer`), `subSectors` (String[]), `stage` (`PRE_SEED` | `SEED` | `SERIES_A` | `SERIES_B_PLUS` | `BOOTSTRAPPED`), `hqCity` (e.g., `Bengaluru`), `indiaPresence` (String), `foundedYear` (Int?), `teamSizeRange` (String?), `techStack` (String[]), `hiringRoles` (String[]), `whyWorkHere` (Text — explicit rationale why a builder would want to join), `sourceUrl`, `capturedAt`, `confidence` (`DataConfidence`), `createdAt`, `updatedAt`.
   - Indexes: `(sector, stage)`, `(hqCity)`, `gin` or btree search indexes on `name`, `slug`.
6. **`Founder`**
   - `id` (UUID, PK), `startupId` (UUID, FK → `Startup`), `firstName`, `lastName`, `fullName`, `roleTitle` (e.g., `Co-founder & CTO`), `bioSummary`, `educationSummary`, `almaMaters` (String[]), `priorCompanies` (String[]), `expertiseTags` (String[]), `linkedinUrl` (nullable), `xUrl` (nullable), `githubUrl` (nullable), `personalSiteUrl` (nullable), `confidence` (`DataConfidence`), `createdAt`, `updatedAt`.
   - Indexes: `(startupId)`, `(fullName)`.
7. **`FounderExperience`**
   - `id` (UUID, PK), `founderId` (UUID, FK → `Founder`), `organization`, `title`, `startYear` (Int?), `endYear` (Int?), `isCurrent` (Boolean), `highlights` (Text?), `confidence` (`DataConfidence`), `sourceUrl` (nullable).
8. **`FounderSource`**
   - `id` (UUID, PK), `founderId` (UUID, FK → `Founder`), `sourceType` (`COMPANY_SITE` | `LINKEDIN_PUBLIC` | `GITHUB` | `PRESS_INTERVIEW` | `DIRECTORY` | `PODCAST`), `label`, `url`, `capturedAt`, `notes`.
9. **`FounderContact`**
   - `id` (UUID, PK), `founderId` (UUID, FK → `Founder`), `email` (nullable — null when `UNKNOWN`), `patternUsed` (nullable, e.g., `{first}@{domain}`), `isPubliclyListed` (Boolean), `sourceUrl` (nullable), `confidence` (`DataConfidence`), `verificationStatus` (`EmailVerificationStatus`), `isPrimary` (Boolean), `createdAt`, `updatedAt`.
   - Unique constraint: `(founderId, email)`.
10. **`ContactVerification`**
    - `id` (UUID, PK), `contactId` (UUID, FK → `FounderContact`), `method` (`DNS_MX` | `SYNTAX_PATTERN` | `PUBLIC_RECORD` | `SMTP_PROBE`), `mxValid` (Boolean?), `mxRecords` (JSONB), `mailProvider` (String?, e.g., `Google Workspace`, `Microsoft 365`, `Zoho`), `isRoleAccount` (Boolean), `notes` (Text), `checkedAt`.

### 3.3 Matching, Email Studio & Outreach Domain (Strictly `userId` Scoped)

11. **`Match`**
    - `id` (UUID, PK), `userId` (UUID, FK → `User`), `founderId` (UUID, FK → `Founder`), `score` (Int, 0–100), `scoreBreakdown` (JSONB: `{ skills, domain, stageRole, affinity }`), `reasons` (String[]), `sharedEvidence` (JSONB array of `{ type, candidateFact, founderFact, label }`), `computedAt`.
    - Unique constraint: `(userId, founderId)`.
    - Index: `(userId, score DESC)` for fast ranked retrieval.
12. **`EmailDraft`**
    - `id` (UUID, PK), `userId` (UUID, FK → `User`), `founderId` (UUID, FK → `Founder`), `tone` (`CONCISE_BUILDER` | `PRODUCT_INSIGHT` | `INTERNSHIP_PITCH`), `subject`, `body`, `evidenceUsed` (JSONB), `generationMode` (`DETERMINISTIC` | `OLLAMA`), `isEdited` (Boolean), `lastTestSentAt` (DateTime?), `createdAt`, `updatedAt`.
    - Index: `(userId, founderId)`.
13. **`OutreachCampaign`**
    - `id` (UUID, PK), `userId` (UUID, FK → `User`), `name`, `description` (nullable), `isDefault` (Boolean), `createdAt`, `updatedAt`.
14. **`OutreachStatus`**
    - `id` (UUID, PK), `userId` (UUID, FK → `User`), `campaignId` (UUID, FK → `OutreachCampaign`), `founderId` (UUID, FK → `Founder`), `stage` (`OutreachStage`), `targetEmailPreview` (String? — actual test email goes only to user), `notes` (Text?), `lastActionAt`, `nextFollowUpAt` (DateTime?), `createdAt`, `updatedAt`.
    - Unique constraint: `(userId, founderId)`.
    - Index: `(userId, stage, lastActionAt DESC)`.
15. **`EmailActivity`**
    - `id` (UUID, PK), `userId` (UUID, FK → `User`), `outreachStatusId` (UUID, FK → `OutreachStatus`, nullable), `draftId` (UUID, FK → `EmailDraft`, nullable), `founderId` (UUID, FK → `Founder`), `type` (`ActivityType`), `recipientEmail` (String? — always user's test email for test sends), `transportMode` (`SMTP` | `LOCAL_PREVIEW` | `NONE`), `metadata` (JSONB), `createdAt`.
    - Index: `(userId, createdAt DESC)`.

---

## 4. Data Provenance & Truthfulness Guarantees

1. **No Anonymous Facts:** Every `Startup` and `Founder` row carries `confidence` and links to `FounderSource` records with `url` and `capturedAt`.
2. **Inferred ≠ Verified Rule:** Pattern-generated emails (`first@domain`) are stored with `confidence = INFERRED` and `verificationStatus = PATTERN_INFERRED` or `MX_VALID`. Only emails confirmed via explicit public record + validation or direct handshake are promoted, and **never** without an audit row in `ContactVerification`.
3. **Unknown Is First-Class:** If a founder's direct email or graduation year is not publicly verifiable, it stays `null` / `UNKNOWN` rather than being guessed or padded.

---

## 5. Multi-User Privacy & Security

- Every user-owned table (`CandidateProfile`, `Resume`, `Match`, `EmailDraft`, `OutreachCampaign`, `OutreachStatus`, `EmailActivity`) has a mandatory `userId` foreign key with `ON DELETE CASCADE`.
- All API controllers query via `where: { id, userId: req.userId }` so one user can never read, modify, or delete another user's resume, drafts, or outreach pipeline.
- Passwords use `bcryptjs` (cost factor 10+); JWT tokens carry `sub: user.id` and expire cleanly; uploaded resumes are never publicly served via static URLs.

