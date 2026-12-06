"""Phase 5 tests for embeddings endpoint, configurable weights, and startup-first scoring."""

from fastapi.testclient import TestClient

from app.llm.ollama_client import OllamaServiceError, ollama_client
from main import app

client = TestClient(app)


def test_embed_endpoint_returns_vectors(monkeypatch):
    monkeypatch.setattr(ollama_client, "embed_texts", lambda texts: [[0.1] * 768 for _ in texts])

    resp = client.post("/api/v1/embeddings/embed", json={"texts": ["FastAPI backend", "React UI"]})
    assert resp.status_code == 200
    body = resp.json()
    assert body["dimensions"] == 768
    assert len(body["embeddings"]) == 2


def test_embed_endpoint_returns_503_when_ollama_down(monkeypatch):
    def fake_fail(_texts):
        raise OllamaServiceError("Ollama down", status_code=503)

    monkeypatch.setattr(ollama_client, "embed_texts", fake_fail)
    resp = client.post("/api/v1/embeddings/embed", json={"texts": ["hello"]})
    assert resp.status_code == 503
    assert resp.json()["detail"]["error_code"] == "OLLAMA_UNAVAILABLE"


def test_matching_score_rejects_invalid_weights():
    resp = client.post(
        "/api/v1/matching/score",
        json={
            "candidate": {"skills": ["Python"]},
            "startups": [{"id": "s1", "name": "Acme"}],
            "weights": {"domain": 0.5, "skill": 0.5, "project": 0.5, "role": 0.1, "experience": 0.1},
        },
    )
    assert resp.status_code == 422


def test_matching_score_selects_distinct_best_project_per_startup(monkeypatch):
    # Deterministic orthogonal-ish embeddings for FinTech/FastAPI vs EdTech/React
    def fake_embed(texts: list[str]) -> list[list[float]]:
        vectors = []
        for t in texts:
            lower = t.lower()
            if "fintech" in lower or "scam" in lower or "fastapi" in lower:
                vectors.append([0.9, 0.1, 0.0])
            elif "rag" in lower or "tutoring" in lower or "edtech" in lower:
                vectors.append([0.1, 0.9, 0.0])
            else:
                vectors.append([0.5, 0.5, 0.0])
        return vectors

    monkeypatch.setattr(ollama_client, "embed_texts", fake_embed)

    resp = client.post(
        "/api/v1/matching/score",
        json={
            "candidate": {
                "headline": "Backend & AI Engineer",
                "skills": ["Python", "FastAPI", "React", "PostgreSQL"],
                "demonstrated_skills": ["FastAPI", "RAG", "pgvector"],
                "interests": ["FinTech", "EdTech"],
                "preferred_roles": ["Founding Engineer"],
                "projects": [
                    {
                        "id": "p1",
                        "name": "Thehro Scam Detector",
                        "description": "Anti-coercion fintech scam detection API",
                        "technologies": ["Python", "FastAPI"],
                    },
                    {
                        "id": "p2",
                        "name": "RAG Tutoring LMS",
                        "description": "EdTech tutoring assistant with React and PostgreSQL",
                        "technologies": ["React", "PostgreSQL"],
                    },
                ],
            },
            "startups": [
                {
                    "id": "s-fintech",
                    "name": "PayGuard India",
                    "industry": "FinTech",
                    "description": "Real-time fraud and scam detection APIs",
                    "technologies": ["Python", "FastAPI"],
                    "hiring_status": "verified_open",
                },
                {
                    "id": "s-edtech",
                    "name": "LearnSpark",
                    "industry": "EdTech",
                    "description": "AI tutoring platform built with React and PostgreSQL",
                    "technologies": ["React", "PostgreSQL"],
                    "hiring_status": "none_found",
                },
            ],
        },
    )

    assert resp.status_code == 200
    results = {r["startup_id"]: r for r in resp.json()["results"]}
    assert results["s-fintech"]["best_project_name"] == "Thehro Scam Detector"
    assert results["s-edtech"]["best_project_name"] == "RAG Tutoring LMS"
    assert results["s-fintech"]["score"] > 0
    assert results["s-fintech"]["score_breakdown"]["weights_used"]["domain"] == 0.25


def test_matching_explain_returns_grounded_explanation(monkeypatch):
    def fake_gen(*_args, **_kwargs):
        return {
            "explanation": "PayGuard India matches your FastAPI and Python skills and Thehro scam detection project.",
            "key_reasons": ["Shared Python and FastAPI stack", "Relevant Thehro scam detection project"],
            "speculative_note": "Verified careers openings found",
        }

    monkeypatch.setattr(ollama_client, "generate_json", fake_gen)
    resp = client.post(
        "/api/v1/matching/explain",
        json={
            "candidate_headline": "Backend & AI Engineer",
            "candidate_skills": ["Python", "FastAPI"],
            "best_project_name": "Thehro Scam Detector",
            "startup_name": "PayGuard India",
            "startup_industry": "FinTech",
            "hiring_status": "none_found",
            "score": 78.5,
            "score_breakdown": {
                "domain": 80.0,
                "skill": 85.0,
                "project": 82.0,
                "role": 65.0,
                "experience": 70.0,
                "semantic_similarity": 0.78,
                "matched_skills": ["Python", "FastAPI"],
                "weights_used": {"domain": 0.25, "skill": 0.25, "project": 0.25, "role": 0.15, "experience": 0.10},
            },
            "evidence_used": ["Matched skills: Python, FastAPI"],
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert "PayGuard India" in body["explanation"]
    # Because hiring_status is none_found, explainer enforces honest speculative outreach note
    assert "Speculative outreach" in body["speculative_note"]


def test_matching_explain_returns_503_when_ollama_down(monkeypatch):
    def fake_fail(*_args, **_kwargs):
        raise OllamaServiceError("Ollama down", status_code=503)

    monkeypatch.setattr(ollama_client, "generate_json", fake_fail)
    resp = client.post(
        "/api/v1/matching/explain",
        json={
            "startup_name": "PayGuard India",
            "score": 50.0,
            "score_breakdown": {
                "domain": 50.0,
                "skill": 50.0,
                "project": 50.0,
                "role": 50.0,
                "experience": 50.0,
                "semantic_similarity": 0.5,
                "matched_skills": [],
                "weights_used": {"domain": 0.25, "skill": 0.25, "project": 0.25, "role": 0.15, "experience": 0.10},
            },
        },
    )
    assert resp.status_code == 503
    assert resp.json()["detail"]["error_code"] == "OLLAMA_UNAVAILABLE"
