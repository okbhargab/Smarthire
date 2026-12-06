"""Phase 0 tests for FastAPI health and explicit Ollama error handling."""

from fastapi.testclient import TestClient

from app.llm.ollama_client import OllamaServiceError, ollama_client
from main import app

client = TestClient(app)


def test_health_endpoint_returns_ok():
    resp = client.get("/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert body["service"] == "proofr-ai"


def test_llm_health_returns_503_when_ollama_unreachable(monkeypatch):
    def fake_fail():
        raise OllamaServiceError("Connection refused", status_code=503)

    monkeypatch.setattr(ollama_client, "check_required_models", fake_fail)
    resp = client.get("/health/llm")
    assert resp.status_code == 503
    assert resp.json()["detail"]["error_code"] == "OLLAMA_UNAVAILABLE"


def test_llm_health_returns_503_when_models_missing(monkeypatch):
    def fake_missing():
        return {
            "available_models": ["llama3:8b"],
            "required_models": ["qwen2.5:3b", "nomic-embed-text"],
            "missing_models": ["qwen2.5:3b", "nomic-embed-text"],
        }

    monkeypatch.setattr(ollama_client, "check_required_models", fake_missing)
    resp = client.get("/health/llm")
    assert resp.status_code == 503
    assert resp.json()["detail"]["error_code"] == "OLLAMA_MODELS_MISSING"
