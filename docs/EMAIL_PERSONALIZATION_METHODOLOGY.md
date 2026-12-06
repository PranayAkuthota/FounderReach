# Email Personalization & Safe Test-Send Methodology — FounderReach

**Last Updated:** 6 December 2026  
**Implementation:** [emailGenerator.service.ts](../apps/api/src/services/emailGenerator.service.ts), [mailer.service.ts](../apps/api/src/services/mailer.service.ts), [email.service.ts](../apps/api/src/services/email.service.ts)

---

## 1. Evidence Selection Pipeline

Before drafting a single word, `extractPersonalizationEvidence()` builds a verified evidence manifest from PostgreSQL records:
- **Candidate Evidence:** Verified `CandidateSkill` list, `projects` (prioritizing matched projects), `pastCompanies`, `college` / `degree`, `currentRole`, and public links.
- **Founder & Startup Evidence:** `Founder.roleTitle`, `Startup.name`, `Startup.tagline`, `Startup.sector`, `Startup.hqCity`, publicly sourced `priorCompanies`, `almaMaters`, and `expertiseTags`.
- **Shared Evidence:** Exact and related overlap tokens computed by the Milestone 3 matching engine (`EXACT_SKILL`, `RELATED_SKILL`, `PROJECT`, `COMPANY`, `EDUCATION`, `INDUSTRY`).
- **Explicit Exclusion Audit:** Every missing or unverified attribute (e.g., undisclosed founder education, missing prior experience, unverified funding/headcount claims, or inferred email guesses) is logged in `explanation.excludedFacts[]` and surfaced alongside the editor.

---

## 2. Personalization Logic & Conservative Fallback

- **Strict Grounding:** Only facts present in `candidateFactsUsed`, `founderFactsUsed`, and `commonalities` can appear in generated subjects or bodies.
- **Conservative Fallback (`isConservativeFallback = true`):** If no verified commonalities exist between candidate and founder, the composer omits connection claims entirely and generates a respectful, straightforward introduction anchored only in the startup's public tagline and the candidate's real profile.
- **Natural-Language Constraints:** Default `SHORT` drafts target **80–115 words** (`MEDIUM`: 115–150 words) and explicitly avoid generic AI clichés (*"esteemed organization"*, *"I hope this email finds you well"*, *"synergy"*).

---

## 3. Generation Architecture & Template Fallback

1. **Baseline Deterministic Composer (`composeDeterministicEmail`):** Pure TypeScript composer supporting 5 purposes (`INTERNSHIP`, `FULLSTACK`, `BACKEND`, `AIML`, `GENERAL_INTRO`), 3 tones (`CONCISE_DIRECT`, `PROFESSIONAL_NATURAL`, `WARM_CONVERSATIONAL`), and 2 lengths (`SHORT`, `MEDIUM`). Requires **$0 in external APIs** and works offline.
2. **Optional Local AI Enhancement (`polishWithOllama`):** When `OLLAMA_BASE_URL` is configured and reachable within a 4.5s timeout, a constrained prompt refines phrasing using *only* the verified evidence manifest. Any timeout, network failure, forbidden cliché, or out-of-bounds word count falls back automatically to the deterministic draft (`generationMode = 'DETERMINISTIC'`).

---

## 4. Email Safety & Self-Only Test-Send Implementation

In strict compliance with the assignment rule prohibiting emails to real founders:
- **Backend-Enforced Self-Only Recipient (`enforceSelfOnlyRecipient`):**
  - The test-send endpoint (`POST /api/emails/:id/test-send`) resolves the recipient strictly from the authenticated user's `User.testEmail` in PostgreSQL.
  - Any frontend-supplied `recipientEmail` matching a founder email is rejected with **`403 FOUNDER_RECIPIENT_BLOCKED`**.
  - Any arbitrary recipient override (`recipientEmail !== user.testEmail`) is rejected with **`403 RECIPIENT_BLOCKED_BY_SAFE_MODE`**.
  - Bulk sending and automatic sending do not exist in the codebase.
- **Transparent Transport Modes:**
  - **Local Preview (`LOCAL_PREVIEW`, default when SMTP unconfigured):** Records a `TEST_SENT` `EmailActivity` audit log (`delivered: false, previewed: true`) with exact subject/recipient metadata—never pretending an external email was delivered.
  - **Configured SMTP (`SMTP`):** Sends via Nodemailer solely to `user.testEmail` with a `[FounderReach Test — <Founder> @ <Startup>]` header banner and logs delivery in `EmailActivity`.

---

## 5. Known Limitations

- **Stylistic Variety:** Without local Ollama running, the deterministic composer uses structured sentence patterns across tone/purpose combinations rather than free-form creative prose, making human review and minor editing in the studio valuable.
- **SMTP Setup Required for Live Inbox Delivery:** Live inbox delivery requires user-supplied SMTP credentials in `.env`; without them, the app truthfully records local preview receipts.

