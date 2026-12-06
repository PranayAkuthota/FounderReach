# Indian Startup & Founder Database — FounderReach

**Last Research & Verification Date:** 6 December 2026  
**Seed Source:** [apps/api/src/data/indianStartups.ts](../apps/api/src/data/indianStartups.ts), [apps/api/src/services/seed.service.ts](../apps/api/src/services/seed.service.ts), & [apps/api/prisma/seed.ts](../apps/api/prisma/seed.ts)

---

## 1. Live Database Snapshot (Verified via PostgreSQL)

| Metric | Verified Count |
|---|---|
| **Total Indian Startups** | **40** |
| **Total Founders** | **72** |
| **Total Primary Contacts** | **72** |
| **Publicly Listed Founder Emails** | **3** (`pranay@signoz.io`, `nikhil@appsmith.com`, `karan@composio.dev` on personal/official profiles) |
| **Inferred Pattern Hypotheses** | **49** (explicitly labeled `INFERRED`, never promoted to verified after MX or package-maintainer metadata) |
| **Unknown Contacts** | **20** (explicitly stored as `null` / `UNKNOWN`) |
| **Domain Verified (MX)** | **0** at seed time (updated live on demand via DNS MX lookup) |
| **Mailbox Verified** | **0** (no SMTP mailbox probing performed) |

---

## 2. Industry Distribution

| Sector | Startup Count |
|---|---:|
| AI & Generative AI | 7 |
| SaaS & Developer Tools | 7 |
| FinTech | 6 |
| Enterprise Software | 5 |
| Consumer Technology | 5 |
| ClimateTech | 4 |
| HealthTech | 3 |
| EdTech | 3 |
| **Total** | **40** |

---

## 3. Geographic Distribution (Primary India Hub / HQ)

| City | Startup Count |
|---|---:|
| Bengaluru | 29 |
| Chennai | 3 |
| Mumbai | 3 |
| Gurugram | 2 |
| Hyderabad | 2 |
| Noida | 1 |
| **Total** | **40** |

---

## 4. Collection Methodology & Permitted Public Sources

All 40 startups and 72 founders were researched individually from **permitted public sources** with explicit attribution URLs and verification timestamps (`lastVerifiedAt`):

1. **Official startup websites & leadership/about pages** (verified domain, tagline, product description, and official careers portals).
2. **Official careers & ATS portals** (e.g., Ashby boards for Composio/SigNoz, company `/careers` pages for Sarvam AI, Neysa, TrueFoundry, BrowserStack, Sprinto, Zerodha, Razorpay).
3. **Public developer profiles & personal blogs** (e.g., GitHub profiles `@knadh`, `@coco98`, `@Nikhil-Nandagopal`; personal blogs `nadh.in`, `pranayprateek.com`, `arpitmohan.com`).
4. **University alumni directories & reputable public startup coverage** (e.g., IIT Delhi/IIT Bombay/IIT Madras alumni records, Wikipedia, Peak XV / Blume / YC public portfolio notes) used strictly to verify education, prior companies, and funding stage where publicly disclosed.

### Strict Restraint Rules Followed
- **No automated scraping** against LinkedIn or robots-disallowed sites.
- **No fabricated founders, roles, or funding rounds:** Where education, prior companies, or email addresses were not publicly verified, fields remain empty/null/`UNKNOWN`.
- **Idempotent seeding:** `seed.ts` uses composite unique keys (`Startup.slug`, `Founder(startupId, fullName)`, `FounderExperience(founderId, organization, title)`, `FounderSource(founderId, url)`), allowing repeated execution with zero duplicate rows.

---

## 5. Data Quality Limitations

1. **Bengaluru concentration (29/40):** Reflects India's real software/AI startup density, though emerging hubs (Pune, Jaipur, Kochi, Ahmedabad) are underrepresented in the initial 40-startup sample.
2. **Email coverage:** `3` founders have verified `PUBLICLY_LISTED` direct personal contact emails (`pranay@signoz.io`, `nikhil@appsmith.com`, `karan@composio.dev` via `kvaidya.com`). `49` pattern hypotheses (`INFERRED` — including cases corroborated by npm/PyPI package patterns without claiming verified direct founder contact) never upgrade to verified after DNS MX checks, and `20` late-stage founders remain honestly `UNKNOWN`.
3. **Snapshot drift:** Startup stages, careers URLs, and leadership roles change over time; `lastVerifiedAt` (`2026-12-06`) tracks freshness so stale records can be re-verified periodically.
