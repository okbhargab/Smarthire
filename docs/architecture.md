# Proofr Architecture

## Service Boundaries

Proofr separates **application state/workflows** from **AI/data processing**:

1. **Frontend (`React + Vite + Tailwind CSS`)**
   - Renders user workflows (`Dashboard`, `People / Startups`, `Pipeline`, `Messages`, `Meetings`, `My Profile`).
   - Communicates exclusively with the Express REST API (`/api/*`).

2. **Main Backend (`Node.js + Express`)**
   - Single owner of PostgreSQL reads and writes (`pg`).
   - Handles authentication (JWT + bcrypt), file upload validation (`multer`), workflow orchestration, SMTP (`nodemailer`) with strict backend `TEST_MODE` enforcement, and IMAP (`imapflow`) reply sync.
   - Calls FastAPI over internal network (`AI_SERVICE_URL`) for AI/NLP/crawling tasks and persists validated responses.

3. **AI / Processing Service (`Python + FastAPI`)**
   - Stateless processing service: does **not** directly mutate business tables in PostgreSQL.
   - Extracts resume PDFs (`PyMuPDF`), crawls permitted startup/founder pages (`requests`, `beautifulsoup4`, `trafilatura`), runs multi-signal founder email discovery + DNS/MX/passive verification (`dnspython`, `email-validator`), computes deterministic + `nomic-embed-text` similarity scores, and generates/validates grounded email drafts via local Ollama (`qwen2.5:3b`).
   - Returns structured Pydantic-validated JSON or explicit HTTP errors (never fabricated fallback outputs).

4. **Database (`PostgreSQL 16 + pgvector`)**
   - Relational schema with separate evidence records (`evidence_sources`), independent founder identity vs. email verification statuses, and vector embeddings for semantic matching.

5. **Local LLM Runtime (`Ollama`)**
   - Runs natively on host (`http://host.docker.internal:11434` from containers, `http://localhost:11434` locally).
   - Models: `qwen2.5:3b` (structured extraction, explanations, email drafts) and `nomic-embed-text` (semantic embeddings).
