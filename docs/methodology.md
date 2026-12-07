# Proofr — Technical Methodology & Architecture Report

> Ready for direct transfer to your public Google Doc submission. Every system metric, verification count, and workflow step below is grounded in live runs of the Proofr codebase.

---

## 1. Approach

**Proofr** is an evidence-backed, startup-first internship outreach platform built for Indian startups, inspired by Mapped's direct founder outreach workflow. Rather than blasting generic templates over unverified lead lists, Proofr enforces three engineering principles:

1. **Startup-first discovery & grounded matching:** Identify active Indian startups first, verify live operations, and rank them against the candidate's real projects and skills before drafting outreach.
2. **Evidence over fabrication:** Every startup fact, founder role, email verification status, and personalised claim is stored with source URLs (`evidence_sources`), separated from inferred guesses (`identity_status` vs. `verification_status`), and never backfilled with LLM hallucinations when upstream data is absent.
3. **100% local AI & strict test-mode outreach safety:** All extraction, embeddings, explanations, and email generation run on local **Ollama** (`qwen2.5:3b` and `nomic-embed-text`) with zero paid AI APIs. Express owns all PostgreSQL reads/writes (`pg`), while FastAPI acts as a stateless AI/crawling microservice. Outbound mail is strictly gated by `TEST_MODE=true` at both the Express backend and PostgreSQL constraint level (`CHECK (test_mode = TRUE)`), routing every SMTP test send exclusively to `TEST_EMAIL` while preserving `intended_recipient` separately for auditability.

---

## 2. Data Sourcing

Proofr discovers and verifies Indian startups using a polite, `robots.txt`-respecting pipeline in `ai-service/app/crawling/` and `ai-service/app/startups/`:

- **Directory & permitted web ingestion:** Candidates are sourced from the public **YC OSS India directory** (`yc-oss.github.io`) or manual startup URLs (`/api/startups/ingest/yc`, `/api/startups/ingest/manual`).
- **How we selected startups worth working at:** Rather than storing an indiscriminate directory dump, Proofr filters for India-headquartered/India-operating product startups with verifiable live websites, clear technical product surfaces (`/product`, `/about`), engineering stack alignment (`Python`, `FastAPI`, `Node.js`, `React`, fintech/AI/SaaS infrastructure), and observable careers/hiring pages (`/careers`, `/jobs`), then ranks them against the candidate's own shipped projects via $M = 0.25D + 0.25S + 0.25P + 0.15R + 0.10E$.
- **Operational liveness verification:** Before a startup enters the active pool, the fetcher checks `robots.txt`, performs HTTP resolution across the homepage and permitted public subpaths (`/about`, `/product`, `/team`, `/careers`, `/jobs`), rejects unreachable/dead domains, and extracts structured company attributes (`description`, `product`, `problem_solved`, `technologies`, `location`, `hiring_status`, `job_opening_url`) alongside raw snippets stored in `evidence_sources`.
- **Observed sample ingestion results:** From a 16-startup Indian batch seeded via `scripts/seed_startups.py`, **13 active Indian startups** passed verification (`verified` / `probable`, including *Razorpay*, *Cashfree*, *Khatabook*, *Dost Education*, *ZiffyHomes*, *AlgoSurg*, *OneFin*, *Dabba*) and **3 unreachable/dead domains** (including `helloverify.ae`) were automatically rejected with explicit audit logs rather than fabricated.
- **Deduplication & schema separation:** Startups are deduplicated by `normalized_name` and `domain`, with vector embeddings (`vector(768)` HNSW index) updated in PostgreSQL by Express after FastAPI returns validated Pydantic payloads.

---

## 3. Email-Finding Method

Proofr uses a **5-layer creative email discovery pipeline** (`ai-service/app/founders/discovery.py`) followed by a **4-layer verification pipeline** (`ai-service/app/validators/email_verifier.py`), keeping founder identity verification strictly independent from email verification:

### 5-Layer Discovery
1. **Visible leadership & press pages:** Crawls `/about`, `/team`, `/founders`, `/leadership`, `/company`, `/contact` and extracts JSON-LD (`Person`, `Organization`), headings, and bios.
2. **Hidden public website surfaces:** Checks `/privacy-policy`, `/terms`, `/.well-known/security.txt`, `/humans.txt`, and `mailto:` links across public pages for domain-level naming patterns and publicly listed staff emails.
3. **Developer & package ecosystems:** Queries public GitHub organization/repo commit metadata and app/package author footprints when linked from the startup site to uncover real employee email patterns (`{first}@{domain}`, `{first}.{last}@{domain}`).
4. **Cross-employee pattern inference:** Computes dominant domain format when non-generic employee emails are observed (e.g., on `razorpay.com`, observing `mahlaqa.haque@razorpay.com` revealed the `{first}.{last}@razorpay.com` corporate format while founder direct patterns `{first}@razorpay.com` were also tested).
5. **Independent confidence scoring & candidate generation:** Combines pattern frequency, role match, and passive confirmation without ever promoting an unverified pattern guess to `publicly_listed`.

### 4-Layer Verification
1. **Syntax & role-inbox guard:** RFC syntax validation via `email-validator` and separation of personal vs. role addresses (`support@`, `hello@`).
2. **DNS, MX, SPF & DMARC fingerprinting:** Uses `dnspython` to confirm live MX records and identify mail infrastructure (e.g., Google Workspace, Microsoft 365, Zoho, Amazon SES).
3. **Passive public checks:** Computes MD5/SHA256 Gravatar avatar checks and OpenPGP keyserver lookups (pure HTTPS passive signals that work even when cloud/residential networks block outbound SMTP port 25). Live Razorpay verification confirmed `harshil@razorpay.com` and `shashank@razorpay.com` via **Gravatar hits at 76% confidence**.
4. **Catch-all-aware SMTP `RCPT TO` probing:** Where port 25 is reachable, probes a randomized non-existent mailbox (`catchall-<uuid>@domain`) before testing candidate addresses so catch-all servers are labeled `smtp_catch_all_candidate` rather than falsely marked verified. On environments where outbound port 25 is blocked, the verifier degrades transparently to `smtp_inconclusive` without faking checks.

### Estimated Verification Cost per 1,000 Founders
Because Proofr relies on open-source Python DNS/HTTP libraries and local Ollama rather than commercial data brokers:
- **Software / AI API cost:** **\$0.00** (no Apollo, Hunter, Clearbit, or OpenAI per-seat/per-lookup fees).
- **Direct infrastructure cost per 1,000 founders:** ~**\$0.05 – \$0.35** (fractional VPS + bandwidth for ~5–8 HTTP/DNS/passive requests per founder and occasional SMTP port-25 relay server cost of ~\$5–\$10/month amortized across thousands of lookups).

---

## 4. Matching and Personalisation

### Startup-First Weighted Matching
Proofr ranks verified active startups for a candidate profile (`ai-service/app/matching/scorer.py`) using a configurable deterministic + semantic weighted formula:

$$M = 0.25D + 0.25S + 0.25P + 0.15R + 0.10E$$

Where:
- **$D$ (Domain & Industry Alignment, 0.25):** Overlap between candidate interests/experience and startup industry/problem space.
- **$S$ (Skill & Stack Overlap, 0.25):** Exact and normalized token overlap between candidate `skills`/`demonstrated_skills` and startup `technologies`.
- **$P$ (Project-to-Product Semantic Similarity, 0.25):** Cosine similarity over **768-dimensional `nomic-embed-text` embeddings** stored in PostgreSQL `pgvector` HNSW indexes, identifying the single strongest candidate project (`matched_project_id`).
- **$R$ (Role Alignment, 0.15):** Fit against candidate `preferred_roles`.
- **$E$ (Evidence & Hiring Signal Bonus, 0.10):** Verified active hiring signal (`verified_open`) and richness of verified company evidence.

### Grounded Explanations & Email Generation (`Phase 6`)
1. **Fact-locked generation:** Using `qwen2.5:3b` in structured JSON mode (`greeting`, `opening_hook`, `project_pitch`, `contribution_cta`, `signoff`), Proofr generates a concise **100–150 word** cold email referencing **only** the selected matched project, verified founder role (`founder`, `recruiter`, or `senior_engineer` angle), and retrieved startup evidence.
2. **Anti-fabrication claim validator:** Every generated or user-edited draft runs through deterministic checks (`ai-service/app/email_generation/validator.py`) verifying word count, presence of startup/founder context, absence of unselected project hallucinations, and **explicit rejection of invented job openings** when `hiring_status != 'verified_open'`.

---

## 5. Tools and AI Used

- **Local LLMs (Ollama):** `qwen2.5:3b` (resume structuring, startup/founder extraction, dossier generation, email drafting), `nomic-embed-text` (768-dim semantic embeddings).
- **Backend & AI Frameworks:** Node.js + Express (`pg`, `zod`, `multer`, `jsonwebtoken`, `bcryptjs`, `nodemailer`, `imapflow`, `pino`), Python + FastAPI (`pydantic` v2, `PyMuPDF`, `httpx`, `requests`, `beautifulsoup4`, `trafilatura`, `dnspython`, `email-validator`, `pytest`).
- **Frontend & Database:** React 19, Vite, Tailwind CSS v4, Lucide icons, PostgreSQL 16 + `pgvector`.
- **Developer Tools:** Docker Compose, PowerShell, Git/GitHub, and **Antigravity AI coding assistant** for architecture scaffolding, test authoring, debugging, and iterative verification.

---

## 6. Tech Stack and Architecture

```text
React + Vite (5173) ──▶ Express REST API (5000) ──▶ PostgreSQL 16 + pgvector (5432)
                              │                              ▲
                              ├──▶ SMTP (Nodemailer -> TEST_EMAIL only)
                              ├──▶ IMAP (ImapFlow reply sync via In-Reply-To/References)
                              ▼
                     FastAPI AI Service (8000) ──▶ Local Ollama Host (11434)
                       (Stateless extraction,      (qwen2.5:3b & nomic-embed-text)
                        crawling, matching,
                        email validator)
```

**Why Express owns all database writes:** Keeping PostgreSQL mutations strictly inside Express enforces transaction boundaries, JWT row ownership checks, audit logging (`activity_logs`), and the non-bypassable `TEST_MODE=true` email redirect guarantee in a single trusted layer, while FastAPI remains pure, reproducible, and easy to scale or swap.

---

## 7. Costs

- **External LLM / Lead Data API Fees:** **\$0.00** (100% self-hosted via Ollama + open web/DNS signals).
- **Email Delivery & Reply Sync:** **\$0.00** during evaluation using Gmail SMTP (`587`) + IMAP (`993`) via a Gmail App Password.
- **Local Development Compute:** Runs on a standard developer laptop (CPU/GPU RAM for `qwen2.5:3b` ~2 GB + `nomic-embed-text` ~275 MB; local electricity < \$0.10/day).
- **Projected Production Hosting (1,000+ Active Users / Scale):**
  - Application + `pgvector` DB + FastAPI VPS (or modest GPU node for Ollama): ~\$25–\$80/month.
  - Dedicated VPS with open outbound port 25 (optional, only if running high-volume SMTP `RCPT TO` probes directly): ~\$5–\$10/month.

---

## 8. Limitations and Trade-offs

1. **Outbound Port 25 Blocking:** Most residential ISPs and major cloud providers block outbound TCP port 25 by default, meaning Layer 4 SMTP `RCPT TO` probing often resolves as `smtp_inconclusive` unless executed from a permitted VPS; passive checks (MX/SPF/DMARC, Gravatar, OpenPGP) compensate cleanly without stalling.
2. **Catch-All Mail Domains:** Many startups configure catch-all mail servers that accept `RCPT TO` for any random address; Proofr explicitly flags these as `smtp_catch_all_candidate` rather than overstating confidence.
3. **Gated Platforms (LinkedIn / Auth Walls):** Proofr respects `robots.txt` and avoids brittle/unauthorized scraping behind login walls, limiting founder coverage when teams have minimal public company-site or GitHub footprints.
4. **3B Local Model Trade-Offs:** `qwen2.5:3b` runs fast locally with zero API cost, though smaller instruction-following models occasionally need strict schema/JSON parsing and deterministic post-validation (solved via Proofr's paragraph-structured JSON prompt + `validator.py`).

---

## 9. Beyond the Product

Future engineering extensions to move Proofr from single-candidate MVP to high-scale outreach infrastructure:

1. **Asynchronous Verification & Crawl Queues:** Move multi-page startup crawling and SMTP verification into background task workers (`BullMQ` / `Celery`) with rate-limited per-domain backoff and scheduled re-verification TTLs.
2. **Richer Two-Sided Hiring Signals:** Parse structured internship role descriptions and open GitHub issues/bounties to match candidates directly to active engineering problems rather than general company summaries.
3. **Production Sending Guardrails:** Per-domain warm-up throttling, unsubscribe/opt-out headers, and explicit human-in-the-loop approval queues before transitioning out of `TEST_MODE`.
4. **Outcome Feedback Loop:** Feed reply rates and scheduled-meeting conversions back into calibration of matching weights $(D, S, P, R, E)$ and email angle selection.
