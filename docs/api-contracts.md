# Proofr API Contracts

## 1. Express Public Application API (`/api/*` + `/health`)

| Method | Endpoint | Purpose | Phase |
|---|---|---|---|
| GET | `/health` | Service, PostgreSQL, and AI-service health check | Phase 0 |
| POST | `/api/auth/register` | Register a new user | Phase 1 |
| POST | `/api/auth/login` | Authenticate user and return JWT | Phase 1 |
| POST | `/api/profile/resume` | Upload PDF resume and parse via FastAPI | Phase 2 |
| GET | `/api/profile` | Retrieve confirmed candidate profile | Phase 1/2 |
| PATCH | `/api/profile` | Update/confirm candidate profile | Phase 2 |
| GET | `/api/startups` | List startups (ranked when matched) | Phase 3/5 |
| GET | `/api/startups/:id` | Startup details with evidence and founders | Phase 3 |
| GET | `/api/founders/:id` | Founder dossier with evidence and contacts | Phase 4 |
| POST | `/api/matches/run` | Run startup-first matching via FastAPI | Phase 5 |
| POST | `/api/emails/generate` | Generate grounded personalised email draft | Phase 6 |
| PATCH | `/api/emails/:id` | Edit draft subject/body | Phase 6 |
| POST | `/api/emails/:id/send` | Send test email (backend enforces `TEST_EMAIL`) | Phase 7 |
| GET | `/api/conversations` | List outreach conversations | Phase 8 |
| GET | `/api/conversations/:id/messages` | List messages in a conversation thread | Phase 7/8 |
| PATCH | `/api/conversations/:id/status` | Update pipeline status (`contacted`, `replied`, `meeting_set`, `completed`) | Phase 8 |
| GET | `/api/meetings` | List scheduled meetings | Phase 8 |
| POST | `/api/meetings` | Create meeting record | Phase 8 |

## 2. FastAPI Internal Processing API (`http://ai-service:8000`)

All requests and responses are validated with Pydantic v2 schemas. On Ollama unavailability, FastAPI returns HTTP `503` with a structured error payload (`detail`, `error_code`)—never mock or fallback text.

| Method | Endpoint | Purpose | Phase |
|---|---|---|---|
| GET | `/health` | FastAPI liveness check | Phase 0 |
| GET | `/health/llm` | Verifies Ollama reachability and required models (`qwen2.5:3b`, `nomic-embed-text`) | Phase 0 |
| POST | `/api/v1/resume/parse` | Extract text via PyMuPDF + structured profile via Ollama | Phase 2 |
| POST | `/api/v1/startups/extract` | Extract verified startup details from permitted sources | Phase 3 |
| POST | `/api/v1/founders/extract` | Discover founders, evidence, and email candidates/verifications | Phase 4 |
| POST | `/api/v1/embeddings/embed` | Generate `nomic-embed-text` vector embeddings | Phase 5 |
| POST | `/api/v1/matching/score` | Compute deterministic weighted score + embedding similarity | Phase 5 |
| POST | `/api/v1/matching/explain` | Generate evidence-grounded match explanation | Phase 5 |
| POST | `/api/v1/email/generate` | Generate 100–150 word personalised email draft | Phase 6 |
| POST | `/api/v1/email/validate` | Deterministic validation (word count, facts, no invented openings) | Phase 6 |
