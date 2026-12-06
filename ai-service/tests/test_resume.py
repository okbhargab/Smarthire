"""Phase 2 tests for PyMuPDF extraction, skill normalization, and /api/v1/resume/parse."""

import fitz
from fastapi.testclient import TestClient

from app.llm.ollama_client import OllamaServiceError, ollama_client
from app.resume.parser import normalize_skill_list
from main import app

client = TestClient(app)


def _make_pdf_bytes(text: str | None) -> bytes:
    doc = fitz.open()
    page = doc.new_page()
    if text:
        page.insert_text((72, 72), text)
    pdf_bytes = doc.tobytes()
    doc.close()
    return pdf_bytes


def test_normalize_skill_list_keeps_java_distinct_and_deduplicates():
    result = normalize_skill_list([
        "Languages: C/C++, py, js",
        "JavaScript",
        "Java",
        "PostgreSQL (pgvector)",
        "postgres",
    ])
    assert result == ["C", "C++", "Python", "JavaScript", "Java", "PostgreSQL", "pgvector"]


def test_parse_resume_rejects_non_pdf_upload():
    resp = client.post(
        "/api/v1/resume/parse",
        files={"file": ("notes.txt", b"hello world", "text/plain")},
    )
    assert resp.status_code == 400
    assert resp.json()["detail"]["error_code"] == "INVALID_FILE_TYPE"


def test_parse_resume_rejects_scanned_or_blank_pdf():
    blank_pdf = _make_pdf_bytes(None)
    resp = client.post(
        "/api/v1/resume/parse",
        files={"file": ("scan.pdf", blank_pdf, "application/pdf")},
    )
    assert resp.status_code == 422
    assert resp.json()["detail"]["error_code"] == "SCANNED_OR_EMPTY_PDF"


def test_parse_resume_returns_503_when_ollama_unavailable(monkeypatch):
    sample_pdf = _make_pdf_bytes(
        "Aarav Sharma\nSkills: Python, PostgreSQL, React\nProject: Built Proofr AI outreach engine using FastAPI."
    )

    def fake_fail(*_args, **_kwargs):
        raise OllamaServiceError("Ollama connection refused", status_code=503)

    monkeypatch.setattr(ollama_client, "generate_json", fake_fail)
    resp = client.post(
        "/api/v1/resume/parse",
        files={"file": ("resume.pdf", sample_pdf, "application/pdf")},
    )
    assert resp.status_code == 503
    assert resp.json()["detail"]["error_code"] == "OLLAMA_UNAVAILABLE"


def test_parse_resume_structures_and_verifies_evidence(monkeypatch):
    sample_pdf = _make_pdf_bytes(
        "Aarav Sharma\n"
        "Education: B.Tech CSE, IIT Delhi (2026)\n"
        "Skills: Python, JS, postgres\n"
        "Project: Proactive Load Balancer - Distributed routing using FastAPI and Docker.\n"
    )

    def fake_generate_json(*_args, **_kwargs):
        return {
            "headline": "CS undergraduate building distributed systems and backend tools",
            "education": [
                {
                    "institution": "IIT Delhi",
                    "degree": "B.Tech",
                    "field_of_study": "CSE",
                    "year": "2026",
                    "evidence_snippet": "B.Tech CSE, IIT Delhi (2026)",
                }
            ],
            "skills": ["Python", "js", "postgres"],
            "demonstrated_skills": ["FastAPI", "Docker"],
            "experience": [],
            "projects": [
                {
                    "name": "Proactive Load Balancer",
                    "description": "Distributed routing",
                    "technologies": ["FastAPI", "Docker"],
                    "evidence_text": "Distributed routing using FastAPI and Docker.",
                }
            ],
            "interests": [],
            "inferred_interests": ["Cloud Infrastructure", "Developer Tools"],
            "preferred_roles": ["Backend Intern"],
            "technologies": ["Python"],
            "extraction_evidence": [
                {
                    "field": "project",
                    "claim": "Built Proactive Load Balancer",
                    "snippet": "Proactive Load Balancer - Distributed routing using FastAPI and Docker.",
                },
                {
                    "field": "experience",
                    "claim": "Fake claim",
                    "snippet": "Worked at FakeCorp for 5 years",
                },
            ],
        }

    monkeypatch.setattr(ollama_client, "generate_json", fake_generate_json)
    resp = client.post(
        "/api/v1/resume/parse",
        files={"file": ("resume.pdf", sample_pdf, "application/pdf")},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["skills"] == ["Python", "JavaScript", "PostgreSQL"]
    assert body["demonstrated_skills"] == ["FastAPI", "Docker"]
    assert body["inferred_interests"] == ["Cloud Infrastructure", "Developer Tools"]
    assert len(body["extraction_evidence"]) == 1
    assert body["extraction_evidence"][0]["claim"] == "Built Proactive Load Balancer"
    assert any("Filtered 1 evidence snippet" in w for w in body["warnings"])