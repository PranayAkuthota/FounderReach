# Matching Methodology — FounderReach

**Last Updated:** 6 December 2026  
**Engine Implementation:** [apps/api/src/services/matching.service.ts](../apps/api/src/services/matching.service.ts)  
**Configurable Constants:** [packages/shared/src/index.ts](../packages/shared/src/index.ts)

---

## 1. Design Philosophy

FounderReach uses a **deterministic, explainable, multi-factor weighted scoring engine** rather than opaque LLM scoring. Every score is:
1. **Reproducible:** Identical candidate + founder profiles always produce the exact same score and breakdown.
2. **Evidence-Grounded:** Every reason string and evidence badge points to real attributes in PostgreSQL—never invented connections.
3. **Honest About Missing Data:** Missing fields receive `0` points and reduce the separate **Coverage / Confidence Score**.

---

## 2. Matching Dimensions & Weight Selection

| Dimension | Default Weight | What Is Compared | Why This Weight |
|---|---:|---|---|
| **Technical Skill Alignment** | **30%** (`0.30`) | `CandidateSkill` + project stack vs. `Startup.techStack` + `Founder.expertiseTags` | Strongest predictor of immediate engineering contribution at Indian startups |
| **Industry & Domain Interest** | **20%** (`0.20`) | `preferredSectors` + `interests` vs. `Startup.sector`, `subSectors`, `expertiseTags` | Builders with genuine domain conviction write far higher-converting cold emails |
| **Role Alignment** | **20%** (`0.20`) | `targetRoles` + `currentRole` (normalized role families) vs. `Startup.hiringRoles` + `Founder.roleTitle` | Ensures relevance to active technical/product hiring needs |
| **Experience & Background** | **15%** (`0.15`) | Relevant `projects`, `yearsOfExperience`, shared `priorCompanies` | Rewards shipped proof-of-work and authentic prior company overlap |
| **Geographic Preference** | **10%** (`0.10`) | `preferredLocations` (with NCR/Bengaluru normalization) vs. `Startup.hqCity` | Important practical constraint for in-office/hybrid Indian startup teams |
| **Education & Connections** | **5%** (`0.05`) | `college` / `education` vs. `Founder.almaMaters` | Useful warm hook when present, kept small so non-tier-1 grads are never unfairly penalized |

Weights are parameterized via `MatchWeights` (`DEFAULT_MATCH_WEIGHTS`) and can be passed directly into `scoreFounderMatch` or `recomputeMatchesForUser`.

---

## 3. Scoring Formula

For each candidate–founder pair $(C, F)$, each dimension $k \in \{1..6\}$ computes a normalized raw sub-score $r_k \in [0, 1]$:

$$\text{Score}(C, F) = \operatorname{round}\left(100 \times \sum_{k=1}^{6} w_k \cdot r_k(C, F)\right), \quad \sum_{k=1}^{6} w_k = 1.0$$

### Sub-Score Definitions
- **Skills ($r_{\text{skills}}$):** Exact normalized matches count `1.0`; related graph neighbors (e.g., `TypeScript → JavaScript`, `Python → PyTorch`, `Go → Microservices`) count `0.5` (never double-counted). Normalized by $\max(2, \min(5, |\text{targetStack}|))$.
- **Industry ($r_{\text{industry}}$):** Exact sector or alias match = `1.0`; domain interest overlap with sub-sectors/tags = `0.75`; otherwise `0.0`.
- **Role ($r_{\text{role}}$):** Exact hiring role match = `1.0`; role-family overlap (e.g., `BACKEND`, `FULLSTACK`, `AI_ML`) = `0.80`; early-stage generalist/intern fit = `0.65`.
- **Experience ($r_{\text{exp}}$):** Sum (capped at `1.0`) of relevant project overlap (up to `0.65`), shared prior company (`0.50`) or general prior experience (`0.25`), and `>= 1` yr experience bonus (`0.15`).
- **Location ($r_{\text{loc}}$):** Exact city/NCR hub match = `1.0`; `Remote` preference = `0.45`; fallback `currentLocation` match = `0.60`.
- **Education ($r_{\text{edu}}$):** Exact normalized alma mater match = `1.0`; shared technical degree indicator = `0.35`.

---

## 4. Missing Data Treatment & Confidence Calculation

- **Zero Free Points:** If a candidate provides no skills or a startup lacks `techStack`, $r_k = 0$ and the missing field is appended to `missingInfo[]`.
- **Separate Coverage / Confidence Score (`0–100`):**
  - **Candidate Completeness (50 pts):** Skills (15), Sectors/Interests (10), Target Roles (10), Location (8), Projects/Companies/Education (7).
  - **Target Completeness (50 pts):** Tech Stack + Hiring Roles (15), Expertise Tags (10), Prior Companies (10), Education (8), Contact/Domain Info (7).
  - **Confidence Levels:** `HIGH` ($\ge 75$), `MEDIUM` ($50–74$), `LOW` ($< 50$).

---

## 5. Recommendation Categories (Configurable Thresholds)

| Category | Rule |
|---|---|
| `LOW_INFORMATION` | `confidenceScore < 45` OR candidate lacks skills/interests/roles |
| `STRONG_MATCH` | Not low-info AND `score >= 68` |
| `GOOD_MATCH` | Not low-info AND `46 <= score < 68` |
| `POTENTIAL_MATCH` | Not low-info AND `score < 46` |

---

## 6. Explanation Generation

`scoreFounderMatch` constructs `reasons[]` strictly from triggered dimensions (`exactSkills`, `relatedSkills`, `matchedIndustries`, `roleAlignmentNote`, `relevantProjects`, `sharedBackgroundNote`, `locationMatchNote`) and populates `sharedEvidence[]` with `isExact: true | false` tags so the UI and future Email Studio never fabricate shared connections.

---

## 7. Synthetic Test Profile Behaviour

Tested with three distinct **synthetic** candidate fixtures (not real people):
1. **Synthetic Backend Systems Candidate** (`Go`, `PostgreSQL`, `Kafka`, `Kubernetes`; `FinTech` / `DevTools`; `Backend Engineer`; `Bengaluru`) → surfaces Go/distributed-systems startups like **SigNoz**, **Zerodha**, **Razorpay**, and **SuprSend**.
2. **Synthetic Full-Stack Candidate** (`TypeScript`, `React`, `Node.js`, `PostgreSQL`; `SaaS & Developer Tools`; `Full-Stack Engineer`; `BITS Pilani`; `Bengaluru`) → surfaces TypeScript/React + BITS-founded teams like **Appsmith**, **Composio**, and **Sprinto**.
3. **Synthetic AI/ML Candidate** (`Python`, `PyTorch`, `LLM`, `RAG`, `Deep Learning`; `AI & Generative AI` / `HealthTech`; `AI/ML Engineer`; `IIT Bombay`; `Bengaluru`/`Mumbai`) → surfaces AI/ML leaders like **Sarvam AI**, **Composio**, **Qure.ai**, and **Dozee**.

---

## 8. Limitations & Future Weight Calibration

- **Cold-start keyword sensitivity:** Exact token matching relies on curated alias/related-skill tables; niche frameworks outside the map score lower unless added to `RELATED_SKILLS`.
- **Calibrating weights with real feedback:** Once real users bookmark founders (`Match.isSaved`), edit/send emails, and log replies (`OutreachStatus.stage = REPLIED`), logistic regression or pairwise learning-to-rank over the 6 logged `dimensions[].rawScore` features can empirically tune `DEFAULT_MATCH_WEIGHTS` based on actual reply conversion.

