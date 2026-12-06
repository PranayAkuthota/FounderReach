# Founder Email Discovery & Verification Methodology — FounderReach

**Last Updated:** 6 December 2026  
**Actual Cost Incurred During This Assignment:** **\$0.00** (100% free public research + native Node.js DNS lookups)

---

## 1. Core Principle: Truthful Provenance

Cold outreach fails—and damages sender reputation—when tools fabricate founder addresses or mislabel pattern guesses as "verified." FounderReach enforces a strict 5-tier contact confidence taxonomy across the database, API, and UI:

| Status | Meaning | How Assigned |
|---|---|---|
| `PUBLICLY_LISTED` | Email explicitly published directly by the founder or official company profile (personal site, public bio, or official site) | Recorded only with exact `sourceUrl` (`3` founders: `pranay@signoz.io`, `nikhil@appsmith.com`, `karan@composio.dev`) |
| `INFERRED` | RFC-compliant corporate pattern hypothesis (`{first}@{domain}`), including package-manifest corroborated patterns; never promoted to verified after MX | Derived from founder name + verified MX-active mail domain; keeps `INFERRED` classification even after `MX_VALID` (`49` founders) |
| `DOMAIN_VERIFIED` | Company domain confirmed to have active MX records accepting email, with no individual email known | Assigned when domain MX succeeds without a published/verified personal mailbox; separate from address verification |
| `MAILBOX_VERIFIED` | Specific individual inbox confirmed deliverable | Reserved strictly for an accredited verification provider or confirmed user reply; **0 records** marked as such in assignment |
| `UNKNOWN` | No public email found and pattern not assumed | Stored as `email = null` (e.g., large multi-product companies with varied internal aliases) |

---

## 2. Step-by-Step Discovery & Verification Pipeline

### Stage A — Free Discovery Methods (Cost: \$0)
1. **Official Domain Extraction:** Normalize `websiteUrl` (strip `www.`, protocol, path) into a clean corporate domain (`sarvam.ai`, `signoz.io`).
2. **Public Source Inspection:** Check official `/about`, `/team`, `/contact`, `/security`, GitHub profiles, and founder personal blogs for publicly listed emails (`PUBLICLY_LISTED`).
3. **Deterministic Pattern Hypothesis:** Where no public email exists and the company is an early/growth startup with standard corporate naming, generate the highest-probability pattern hypothesis (`{first}@{domain}`) tagged strictly as `INFERRED`.

### Stage B — Free Domain Verification (Cost: \$0)
1. **Syntax & Role-Account Guard:** Validate RFC syntax and flag generic role prefixes (`info@`, `hello@`, `support@`).
2. **Native DNS MX Lookup (`dns.promises.resolveMx`):** Query authoritative MX records for the company domain directly from Node.js—zero external API keys or rate-limited third-party SaaS calls.
3. **Mail Provider Fingerprinting:** Inspect MX exchanges (`aspmx.l.google.com` → Google Workspace, `*.protection.outlook.com` → Microsoft 365, `mx.zoho.com` → Zoho Mail).
4. **Audit Trail:** Every check writes an immutable `ContactVerification` row (`method = 'DNS_MX'`, `mxValid`, `mxRecords`, `mailProvider`, `checkedAt`).

> **Why we do NOT run raw SMTP `RCPT TO` probing from this app:**  
> Unsolicited port-25 SMTP probing from residential/cloud IPs is frequently blocked by ISPs/Render/AWS, triggers spam-trap heuristics, and returns false positives on catch-all Google Workspace / Microsoft 365 domains.

### Stage C — Optional Paid Verification Services (Future Production Scale)
When moving beyond the assignment into real production sending, **only** `INFERRED` / `DOMAIN_VERIFIED` candidates selected for an active campaign should pass through an external bulk email verification API (e.g., ZeroBounce, NeverBounce, MillionVerifier, or BounceBan for catch-all domains) before a single email is dispatched. *No paid verification service is configured or claimed as used in this assignment.*

---

## 3. Estimated Cost per 1,000 Founders

Because FounderReach filters out `UNKNOWN` / invalid-MX domains **for free** before ever calling a paid mailbox verifier, paid verification volume drops significantly:

| Pipeline Stage (per 1,000 Founders) | Tool / Method | Unit Cost Model | Estimated Cost |
|---|---|---|---:|
| **1. Company & Founder Sourcing** | Public directories, company sites, GitHub, manual/structured ingestion | Free public web + PostgreSQL | \$0.00 |
| **2. Domain Extraction & Pattern Generation** | Deterministic JS/TS rules | Local CPU | \$0.00 |
| **3. DNS MX & Mail Provider Check** | Node.js `dns.resolveMx` | Native OS/DNS resolver | \$0.00 |
| **4. Optional Local LLM Bio Structuring** | Local Ollama (`llama3.2:3b`) | Local compute (optional) | \$0.00 |
| **5. Production Mailbox Verification (Optional Future Step)** | Bulk verification API on ~700–850 MX-valid candidates (typical pay-as-you-go bulk verification rates range ~\$0.003–\$0.008 per email; e.g., ~\$3–\$8 per 1,000 checks) | Only when real sending is enabled | ~\$2.50 – \$7.00 *(est. future)* |
| **Total Actual Assignment Cost** | **Free discovery + DNS MX only** | — | **\$0.00** |

### Key Cost-Saving Engineering Insight
Running **free DNS MX + public-source deduplication first** avoids paying to verify ~15–30% of contacts whose domains lack valid MX or already have `PUBLICLY_LISTED` / `UNKNOWN` status, keeping real production unit cost under **\$0.01 per verified founder**.

