# Assignment Analysis — Proofr Founding Full-Stack Tech. Internship

**Source Document:** Proofr | Founding Full-Stack Tech. Internship — Assignment Brief (6 pages)  
**Product Working Name:** FounderReach  
**Deadline:** Monday, 7 December 2026, 6:00 PM IST  
**Submission Form:** `https://tally.so/r/KplXXz`

---

## 1. Context & Role Expectations

Proofr is an early-stage, distribution-first community at the intersection of consumer AI, careers, and hiring. They shortlisted the top 10% from 2,200+ applicants for a Founding Engineer-track 6-month remote, async internship (three 2-month sprints, probationary stipend up to ₹30,000/month + incentives, increasing per sprint, with strong expectation of PPO).

The assignment evaluates **founding-engineer judgment, execution speed, frugality, data sourcing rigor, and ability to ship a complete working product from a minimal brief**. Shortlisted candidates will undergo a live code and decision walkthrough.

---

## 2. Exact Assignment Requirements

### Core Objective
Build an independent cold-emailing tool for **Indian startups and their founders**, using Mapped (`https://mpped.com`) purely as a workflow reference (and optionally Backdoor AI for broader workflow understanding) without signing up, paying, or copying its brand/code.

### Mandatory Workflow & Features (Mapped Reference Table + Brief)

| Reference Screen / Requirement | Mandatory Capability |
|---|---|
| **1. Add your background** | User uploads a CV/resume or enters a profile and a few answers. The tool extracts structured facts: **education, past companies, skills, interests**. |
| **2. Own Indian Startup & Founder Database** | Independently sourced database of startups in India that the candidate would genuinely want to work at, along with their founders, used as the recommendation pool. **Quality on a real sample matters more than raw volume.** |
| **3. Find the right people** | Ranked list of founders showing **role, company, and explicit reason each person is relevant** to the candidate. |
| **4. Profile view** | Detailed view of each founder: **experience, background, company context, and provenance** (distinguishing public, inferred, verified, and unknown data). |
| **5. Review and send emails** | Short personalized cold email per founder built from **shared commonalities** between user and founder. User must be able to **review and edit** before sending. **Strictly test-send to user's own address only** during the assignment. |
| **6. Track outreach** | Simple, reliable tracking of **who was contacted and what happened next** (status/outcomes/activity timeline). |
| **7. Founder Email Discovery & Verification** | Concrete methodology + working approach on a real sample explaining how founder emails are discovered, how deliverability/validity is checked, and **estimated cost per 1,000 founders**. |
| **8. Frugal, No-Paid-Key Build** | No mandatory paid API keys. Use open-source models, deterministic logic, and free tools/tiers only. Never commit API keys or secrets to GitHub. |

### Optional / Brownie-Point Features
- **Strong UI/UX** inspired by modern SaaS tools (Linear, Attio, Ramp, Notion) — clarity and workflow polish over decoration.
- **Beyond the Product thinking**: thoughtful extensions beyond the reference workflow (e.g., follow-up sequencing, reply/engagement signal design, domain/MX/SMTP verification pipeline, warm-intro/mutual-context paths, scale architecture, product direction).
- **Hosted Live Link** in addition to the GitHub repository (reduces friction for reviewers evaluating the working flow).

---

## 3. Methodology Doc Requirements (Separate Google Doc)

Must be a separate Google Doc, set to **"Anyone with the link can view"**, with the following **9 headings in exact order**:

1. **Approach**: the problem as you understood it, what you built, and how you went from a minimal brief to a product.
2. **Data sourcing**: how you sourced your database of startups in India, and how you chose the ones you would want to work at.
3. **Email-finding method**: how you would find founder emails and verify them, and what that costs per 1,000 founders.
4. **Matching and personalisation**: how you match and rank people, and how you keep each email true and personal.
5. **Tools and AI used**: which AI tools, models and free tools you used, and how you used them.
6. **Tech stack and architecture**: the stack, how the parts fit together, and why you chose them.
7. **Costs**: what it costs to run, and what it would cost at scale.
8. **Limitations and trade-offs**: what does not work yet, what you cut, and why.
9. **Beyond the product (brownie points)**: what you would add to the reference workflow, how you would engineer it to scale, and how you would shape its direction as founder or product owner.

---

## 4. Submission Deliverables (`https://tally.so/r/KplXXz`)

1. **The tool**: Hosted URL or GitHub link with clear setup steps.
2. **GitHub repository**: Clean source code with a concise, actionable `README.md`.
3. **Methodology Doc**: Open-access Google Doc link with the 9 prescribed headings.
4. **Database & founder-email approach note** (in form): Startup count, how sourced, how founder emails are discovered and verified.
5. **Optional — Beyond the product** (in form): Additional product/scale ideas if not fully covered in the doc.
6. **About you** (in form): Personal details, portfolio, hours spent, short answers.

---

## 5. Evaluation Criteria

| Criterion | Weight / Focus | What Evaluators Look For |
|---|---|---|
| **A working tool** | Core (Pass/Fail gate) | Does the complete end-to-end flow actually run on a real sample without fake states or broken integrations? |
| **Judgment** | Core | Clear thinking, honest trade-offs, sensible engineering & product choices in the Methodology Doc and walkthrough. |
| **Data & founder emails** | Core | Real, accurate Indian startup/founder sample; credible, compliant email-finding + verification methodology with realistic unit economics per 1,000 founders. |
| **Engineering & frugality** | Core | Clean architecture, zero unnecessary paid dependencies, maintainable code, security hygiene (no leaked secrets). |
| **Product thinking** | Brownie points | Insightful workflow improvements and founder-level product vision beyond Mapped. |
| **UI/UX** | Brownie points | Tasteful, responsive, high-signal interface that makes the workflow effortless. |

---

## 6. Hard Restrictions & Compliance Rules

1. **Do NOT email real founders** during the assignment — test-send only to the candidate's/user's own email address (enforced both operationally and technically via safe send guardrails).
2. **Do NOT sign up or pay for Mapped** (`https://mpped.com`), and do not copy any existing tool's branding, UI, or implementation.
3. **Respect Terms of Service & robots/rules** of every website/API used for data sourcing — never scrape against a site's rules. Prefer official public pages, RSS/company career & team pages, public founder posts/directories with explicit attribution URLs and timestamps.
4. **Zero fabricated data**: Never invent startup metrics, founder bios, email addresses, verification outcomes, or candidate achievements. Clearly distinguish **Publicly Sourced**, **Inferred**, **Verified**, and **Unknown** fields in data and UI.
5. **Zero paid API keys required** and **zero secrets in Git**.
6. **Own work**: Must be able to defend and explain every architectural decision and file in a walkthrough.

---

## 7. Potential Evaluation Risks & Mitigations

| Risk | Why It Matters | Mitigation Strategy |
|---|---|---|
| **Deadline compression** (~22 hours until Dec 7, 6 PM IST) | Over-engineering microservices or incomplete features could break the end-to-end flow. | Build a single modular TypeScript monorepo (Vite React + Express + Prisma/PostgreSQL), prioritize Milestone 1 end-to-end flow early, and defer polish until core works. |
| **Hallucinated or unverified founder data** | Evaluators inspect sample quality; fake bios or pretending pattern-guessed emails are "verified" destroys credibility. | Store `sourceUrl`, `capturedAt`, and `dataConfidence` (`PUBLIC`, `INFERRED`, `VERIFIED`, `UNKNOWN`) on records; run real DNS/MX checks and clearly label pattern-derived emails as `INFERRED`. |
| **AI dependency breaking the app in review/hosted mode** | Reviewers or hosted environments may not have Ollama running locally. | Build deterministic PDF/text resume extraction, deterministic explainable matching, and evidence-grounded template + local LLM enhancement (Ollama optional) so 100% of core flows work with zero external AI dependency. |
| **Test email sending fails in hosted/local review** | SMTP credentials vary per reviewer environment. | Support real SMTP (e.g., Nodemailer with user/app SMTP config like Gmail App Password or Ethereal/Mailpit sandbox preview) AND a built-in transparent test-send preview/receipt log so reviewers can test immediately without risking real founder outreach, while strictly enforcing recipient == user's verified/configured test email when in safe mode. |
| **Weak or generic Indian startup pool** | Generic scraped lists look low-effort. | Curate a high-signal, verified sample (e.g., 25–40 real Indian startups across AI, devtools, fintech, SaaS, consumer tech with 40–60 founders), each with real company website, founder background, domain, and source URLs. |
| **Methodology Doc mismatch** | Missing or reordered headings hurt judgment evaluation. | Draft a complete local source-of-truth draft matching all 9 exact headings in order, grounded in actual measured code, timings, and cost math, ready to paste directly into Google Docs. |

