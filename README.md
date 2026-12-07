# Proofr — AI-Powered Indian Startup Discovery & Personalised Outreach

Proofr is a local-AI, evidence-backed cold outreach platform built for discovering active Indian startups, identifying and verifying founders, matching candidates using deterministic + `pgvector` semantic scoring, generating grounded personalised cold emails, and safely executing an end-to-end SMTP/IMAP outreach workflow.

## Key Constraints & Safety Guarantees
- **Zero paid AI APIs:** Runs 100% on local **Ollama** (`qwen2.5:3b` for extraction/explanations/drafting, `nomic-embed-text` for 768-dimensional embeddings).
- **No fabricated data:** Every startup, founder, email verification signal, and email draft carries stored `evidence_sources` and explicit verification/confidence states. Unreachable Ollama or missing SMTP/IMAP credentials fail cleanly (`503`/`400`) rather than returning mock text.
- **Test-only outbound email (`TEST_MODE=true`):** Backend enforces `TEST_MODE=true` in code and PostgreSQL (`CHECK (test_mode = TRUE)`). Every outbound email redirects strictly to `TEST_EMAIL` and records `intended_recipient` separately from `actual_recipient`.

## Architecture
- `frontend/` — React 19 + Vite + Tailwind CSS (`Dashboard`, `People / Startups`, `Founder Dossier`, `Pipeline` Kanban, `Messages`, `Meetings`, `My Profile`)
- `backend/` — Node.js + Express (`pg`, `zod`, `multer`, `nodemailer`, `imapflow`, JWT auth, single owner of PostgreSQL reads/writes)
- `ai-service/` — Python + FastAPI (`PyMuPDF`, ethical `robots.txt`-aware crawling, 5-layer founder email discovery, 4-layer verification, matching engine, grounded email generator & deterministic claim validator)
- `database/` — PostgreSQL 16 + `pgvector` schema & migrations (`001_initial_schema.sql`, `002_phase4_contacts.sql`)
- `scripts/` — Startup ingestion (`seed_startups.py`), service health (`health_check.py`), and full E2E verification (`e2e_verify.py`)
- `docs/` — Architecture, API contracts, and technical methodology (`docs/methodology.md`)

## Quick Start (Local Evaluator Setup)

### 1. Prerequisites
- Git, Node.js 20+ (LTS), Python 3.11+, Docker Desktop (or Docker Engine + Compose)
- [Ollama](https://ollama.com/download) installed and running on host (`http://localhost:11434`)

### 2. Pull Required Open-Source Models
```powershell
ollama pull qwen2.5:3b
ollama pull nomic-embed-text
ollama list
```

### 3. Configure `.env`
```powershell
Copy-Item .env.example .env
```
Edit `.env` before sending test emails:
- Set strong `POSTGRES_PASSWORD` and `JWT_SECRET` (32+ chars).
- Keep `TEST_MODE=true`.
- Set `TEST_EMAIL` to your own real Gmail address (not `@example.com`).
- For Gmail SMTP/IMAP test sends and real reply sync, set `SMTP_USER` / `IMAP_USER` to your Gmail address and `SMTP_PASS` / `IMAP_PASS` to a **16-character Gmail App Password** (requires Google 2-Step Verification).

### 4. Start All Services with Docker Compose
```powershell
docker compose up -d --build
```

### 5. Seed Active Indian Startups (Optional Sample Batch)
```powershell
python scripts/seed_startups.py
```

### 6. Verify Health, Unit Tests & End-to-End Stack
```powershell
# Health checks (FastAPI, Ollama models, Express + DB + pgvector, Frontend)
python scripts/health_check.py

# FastAPI unit tests (32 tests)
docker compose exec ai-service pytest

# Express backend unit tests (35 tests)
docker compose exec backend npm test

# End-to-End authenticated verification
python scripts/e2e_verify.py
```

### Access URLs
- **Frontend UI:** http://localhost:5173
- **Express API Health:** http://localhost:5000/health
- **FastAPI Health:** http://localhost:8000/health
- **FastAPI + Ollama Check:** http://localhost:8000/health/llm

## Running Services Independently (Without Docker)
1. Start PostgreSQL 16 + `pgvector` on `localhost:5432` and Ollama on `localhost:11434`.
2. **AI Service:**
   ```powershell
   cd ai-service
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   pip install -r requirements.txt
   uvicorn main:app --reload --port 8000
   ```
3. **Express Backend:**
   ```powershell
   cd backend
   npm install
   npm run migrate
   npm run dev
   ```
4. **React Frontend:**
   ```powershell
   cd frontend
   npm install
   npm run dev
   ```
