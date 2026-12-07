"""Phase 6 tests for grounded email generation and deterministic claim validation."""

from fastapi.testclient import TestClient

from app.llm.ollama_client import OllamaServiceError, ollama_client
from main import app

client = TestClient(app)


def _sample_115_word_body() -> str:
    return (
        "Hi Harshil, I noticed Razorpay's developer-friendly payment infrastructure and financial "
        "tools for Indian online businesses. While building Thehro for the RAKSHAM AI Hackathon, "
        "I engineered a FastAPI and Scikit-learn scoring pipeline to detect live digital arrest "
        "coercion patterns during financial transfers, cutting false holds by half across test flows. "
        "My background in Python, FastAPI, PostgreSQL, and distributed backend design aligns closely "
        "with building reliable transaction workflows at scale. Even without a public internship "
        "listing, I would love to share how that work could support your engineering team. Would you "
        "be open to a quick 15-minute chat next week? Best regards, Bhargab Das"
    )


def test_validate_email_catches_invented_job_opening_and_funding():
    resp = client.post(
        "/api/v1/email/validate",
        json={
            "subject": "Application for Backend Role at Acme",
            "body": (
                "Hi Rahul, congrats on your recent Series A funding! I am applying for your open position "
                "in backend engineering at Acme. "
                + " ".join(["word"] * 95)
            ),
            "founder_name": "Rahul Mehta",
            "startup_name": "Acme",
            "startup_description": "Cloud monitoring SaaS in Bengaluru.",
            "hiring_status": "none_found",
            "selected_project_name": "Proactive Load Balancer",
        },
    )
    assert resp.status_code == 200
    report = resp.json()
    assert report["valid"] is False
    assert report["job_opening_mentioned"] is True
    assert any("open job posting" in e for e in report["errors"])
    assert any("funding detail" in e for e in report["errors"])


def test_validate_email_blocks_non_selected_project_in_subject():
    resp = client.post(
        "/api/v1/email/validate",
        json={
            "subject": "PhoenixGuard Integration at Razorpay",
            "body": _sample_115_word_body(),
            "founder_name": "Harshil Mathur",
            "startup_name": "Razorpay",
            "hiring_status": "uncertain",
            "selected_project_name": "Thehro",
            "other_project_names": ["PhoenixGuard: Autonomous Reliability Agent"],
        },
    )
    assert resp.status_code == 200
    report = resp.json()
    assert report["valid"] is False
    assert any("PhoenixGuard" in e for e in report["errors"])


def test_generate_email_succeeds_and_passes_validation(monkeypatch):
    monkeypatch.setattr(
        ollama_client,
        "generate_json",
        lambda *_a, **_kw: {
            "subject": "Thehro scam telemetry & Razorpay engineering",
            "body": _sample_115_word_body(),
            "founder_fact_used": "Harshil Mathur is Co-Founder at Razorpay",
            "startup_fact_used": "Razorpay builds developer-friendly payment infrastructure in India",
        },
    )

    resp = client.post(
        "/api/v1/email/generate",
        json={
            "candidate_name": "Bhargab Das",
            "candidate_skills": ["Python", "FastAPI", "PostgreSQL"],
            "selected_project_name": "Thehro",
            "selected_project_description": "Coerced-payer banking scam detection",
            "startup_name": "Razorpay",
            "startup_industry": "FinTech",
            "startup_product": "Payment infrastructure for Indian businesses",
            "hiring_status": "uncertain",
            "founder_name": "Harshil Mathur",
            "founder_role": "Co-Founder",
            "contact_type": "founder",
            "outreach_purpose": "cold_outreach",
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["validation"]["valid"] is True
    assert 100 <= body["validation"]["word_count"] <= 150
    assert body["explanation"]["selected_project"] == "Thehro"
    assert body["explanation"]["job_opening_mentioned"] is False


def test_generate_email_returns_503_when_ollama_down(monkeypatch):
    def fake_fail(*_a, **_kw):
        raise OllamaServiceError("Ollama down", status_code=503)

    monkeypatch.setattr(ollama_client, "generate_json", fake_fail)
    resp = client.post(
        "/api/v1/email/generate",
        json={
            "candidate_name": "Bhargab Das",
            "startup_name": "Razorpay",
            "founder_name": "Harshil Mathur",
        },
    )
    assert resp.status_code == 503
    assert resp.json()["detail"]["error_code"] == "OLLAMA_UNAVAILABLE"
