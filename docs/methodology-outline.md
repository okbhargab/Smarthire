# Proofr — Technical Methodology (Outline & Evidence Tracker)

Use this exact heading order for the public Google Doc submission:

1. **Approach** — Problem framing, Mapped inspiration adapted to Indian startups, Express/FastAPI/Ollama modular architecture, test-only outreach safety.
2. **Data sourcing** — How Indian startups were discovered, verified for real operations, deduplicated, and stored with source URLs. *(Record final counts here.)*
3. **Email-finding method** — Multi-signal discovery (website hidden surfaces like `/privacy-policy`, `/terms`, `security.txt`, JS/JSON-LD, GitHub commit metadata, Play Store/package records, cross-employee pattern inference) + multi-layer verification (MX/SPF/DMARC provider fingerprinting, Gravatar/OpenPGP passive checks, catch-all-aware SMTP `RCPT TO` where port 25 is open) + **cost per 1,000 founders** breakdown.
4. **Matching and personalisation** — Startup-first ranking ($M = 0.25D + 0.25S + 0.25P + 0.15R + 0.10E$), deterministic rules + `nomic-embed-text` + `pgvector`, grounded `qwen2.5:3b` explanations and email validation.
5. **Tools and AI used** — Exact Ollama models (`qwen2.5:3b`, `nomic-embed-text`), libraries, and coding tools.
6. **Tech stack and architecture** — React, Express, FastAPI, PostgreSQL + pgvector, Ollama, Docker Compose and why Express owns writes.
7. **Costs** — Zero external AI API fees vs. real compute, electricity, hosting, VPS/port-25 relay, and maintenance costs at 1,000+ scale.
8. **Limitations and trade-offs** — Catch-all domains, residential/cloud port-25 blocks, LinkedIn gating, small local 3B model trade-offs, manual vs. automated verification.
9. **Beyond the product** — Product roadmap, async verification queues, recruiter/candidate two-sided loop, scale engineering.
