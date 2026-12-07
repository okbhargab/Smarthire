# Proofr API Contracts

## 1. Express Public Application API (`/api/*` + `/health`)

| Method | Endpoint | Purpose | Phase |
|---|---|---|---|
| GET | `/health` | Service, PostgreSQL, `pgvector`, and AI-service health check | Phase 0 |
| POST | `/api/auth/register` | Register a new user | Phase 1 |
| POST | `/api/auth/login` | Authenticate user and return JWT | Phase 1 |
| POST | `/api/profile/resume` | Upload PDF resume and parse via FastAPI (`PyMuPDF` + Ollama) | Phase 2 |
| GET | `/api/profile` | Retrieve candidate profile and projects | Phase 1/2 |
| PATCH | `/api/profile` | Update/confirm candidate profile | Phase 2 |
| GET | `/api/startups` | List startups (ranked when matched) | Phase 3/5 |
| GET | `/api/startups/:id` | Startup details with `evidence_sources` and founders | Phase 3 |
| POST | `/api/startups/ingest/manual` | Ingest and verify a startup from a permitted URL | Phase 3 |
| POST | `/api/startups/ingest/yc` | Ingest Indian startups from YC OSS directory | Phase 3 |
| POST | `/api/startups/:id/discover-founders` | Discover founders & verify contact emails | Phase 4 |
| GET | `/api/founders/:id` | Founder dossier with evidence and verified contacts | Phase 4 |
| POST | `/api/founders/:id/dossier` | Generate grounded AI founder dossier + angle | Phase 4 |
| POST | `/api/matches/run` | Run startup-first matching via FastAPI + persist `pgvector` vectors | Phase 5 |
| GET | `/api/matches` | List persisted matches with score breakdowns | Phase 5 |
| GET | `/api/emails` | List conversations/drafts + mail configuration status | Phase 6/7 |
| POST | `/api/emails/generate` | Generate grounded 100–150 word personalised email draft | Phase 6 |
| PATCH | `/api/emails/:id` | Edit and deterministically re-validate draft subject/body | Phase 6 |
| POST | `/api/emails/:id/send` | Send test email via SMTP (backend enforces `TEST_EMAIL`) | Phase 7 |
| POST | `/api/emails/sync-replies` | Sync inbox replies via IMAP matching `In-Reply-To`/`References` | Phase 7 |
| GET | `/api/conversations` | List outreach conversations for Kanban pipeline & messages | Phase 7/8 |
| GET | `/api/conversations/:id/messages` | List messages in a conversation thread | Phase 7/8 |
| PATCH | `/api/conversations/:id/status` | Update pipeline status (`draft`, `contacted`, `replied`, `meeting_set`, `completed`) | Phase 8 |
| POST | `/api/conversations/sync-replies` | Trigger IMAP reply sync | Phase 7 |
| GET | `/api/meetings` | List scheduled/completed/cancelled meetings | Phase 8 |
| POST | `/api/meetings` | Schedule meeting (auto-moves conversation to `meeting_set`) | Phase 8 |
| PATCH | `/api/meetings/:id` | Reschedule, add notes, cancel, or complete meeting | Phase 8 |
| GET | `/api/dashboard` | Live funnel counts, messaging reply rate, upcoming meetings, activity feed | Phase 8 |

## 2. FastAPI Internal Processing API (`http://ai-service:8000`)

All requests and responses are validated with Pydantic v2 schemas. On Ollama unavailability, FastAPI returns HTTP `503` with a structured error payload (`detail`, `error_code`)—never mock or fallback text.

| Method | Endpoint | Purpose | Phase |
|---|---|---|---|
| GET | `/health` | FastAPI liveness check | Phase 0 |
| GET | `/health/llm` | Verifies Ollama reachability and required models (`qwen2.5:3b`, `nomic-embed-text`) | Phase 0 |
| POST | `/api/v1/resume/parse` | Extract text via PyMuPDF + structured profile via Ollama | Phase 2 |
| GET | `/api/v1/startups/yc-candidates` | Preview Indian YC OSS startup candidates | Phase 3 |
| POST | `/api/v1/startups/extract` | Extract verified startup details from permitted sources | Phase 3 |
| POST | `/api/v1/startups/discover-yc` | Fetch & extract multiple Indian YC startups | Phase 3 |
| POST | `/api/v1/founders/extract` | Discover founders, evidence, and email candidates/verifications | Phase 4 |
| POST | `/api/v1/founders/dossier` | Generate founder dossier and recommended outreach angle | Phase 4 |
| POST | `/api/v1/embeddings/embed` | Generate `nomic-embed-text` 768-dim vector embeddings | Phase 5 |
| POST | `/api/v1/matching/score` | Compute deterministic weighted score + embedding similarity | Phase 5 |
| POST | `/api/v1/matching/explain` | Generate evidence-grounded match explanation | Phase 5 |
| POST | `/api/v1/email/generate` | Generate 100–150 word personalised email draft | Phase 6 |
| POST | `/api/v1/email/validate` | Deterministic validation (word count, facts, no invented openings) | Phase 6 |
