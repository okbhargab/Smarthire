# Proofr — AI-Powered Indian Startup Discovery & Personalised Outreach

Proofr is a local-AI, evidence-backed cold outreach platform built for discovering Indian startups, identifying and verifying founders, matching candidates by projects/skills/domain, generating grounded personalised cold emails, and safely tracking test outreach.

## Key Constraints & Safety Guarantees
- **Zero paid AI APIs:** Runs 100% on local **Ollama** (`qwen2.5:3b` for generation/extraction, `nomic-embed-text` for embeddings).
- **No fabricated data:** Every company, founder, and email claim carries explicit source URLs and independent confidence statuses.
- **Test-only outbound email:** Backend enforces `TEST_MODE=true` so SMTP always redirects to `TEST_EMAIL` and never emails real founders.

## Architecture
- `frontend/` — React + Vite + Tailwind CSS
- `backend/` — Node.js + Express (auth, workflows, PostgreSQL reads/writes, SMTP/IMAP)
- `ai-service/` — Python + FastAPI (PyMuPDF, ethical crawling, founder/email discovery, matching, Ollama integration)
- `database/` — PostgreSQL + pgvector migrations and schema
- `scripts/` — Ingestion and service health verification scripts
- `docs/` — Architecture, API contracts, and methodology outline

## Quick Start (Local Evaluator Setup)

### 1. Prerequisites
- Git, Node.js LTS, Python 3.11+, Docker Desktop (or Docker Engine + Compose)
- [Ollama](https://ollama.com/download) running on host

### 2. Pull Required Open-Source Models
```powershell
ollama pull qwen2.5:3b
ollama pull nomic-embed-text
ollama list
```

### 3. Configure Environment
```powershell
Copy-Item .env.example .env
# Edit .env with your local passwords and TEST_EMAIL / SMTP / IMAP credentials
```

### 4. Start Services with Docker Compose
```powershell
docker compose up --build
```

### 5. Verify Health (Phase 0)
- Frontend: http://localhost:5173
- Express API Health: http://localhost:5000/health
- FastAPI Health: http://localhost:8000/health
- FastAPI + Ollama Health: http://localhost:8000/health/llm
- Or run: `python scripts/health_check.py`

## Running Services Independently (Without Docker)
1. Start PostgreSQL + pgvector on `localhost:5432` and Ollama on `localhost:11434`.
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
   npm run dev
   ```
4. **React Frontend:**
   ```powershell
   cd frontend
   npm install
   npm run dev
   ```
