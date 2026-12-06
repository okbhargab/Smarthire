"""Phase 4 tests for hidden-surface extraction, pattern inference, grounding, and dossiers."""

from fastapi.testclient import TestClient

from app.founders import discovery
from app.llm.ollama_client import OllamaServiceError, ollama_client
from app.validators.email_verifier import VerificationReport
from main import app

client = TestClient(app)


def test_extract_surface_signals_finds_obfuscated_jsonld_and_github():
    html = """
    <html>
      <head>
        <script type="application/ld+json">
          {"@type":"Person","name":"Rahul Mehta","email":"ananya.sharma@acme.in"}
        </script>
      </head>
      <body>
        <p>Contact grievance officer: legal [at] acme [dot] in</p>
        <a href="https://github.com/acme-india">GitHub</a>
      </body>
    </html>
    """
    sig = discovery.extract_surface_signals(html, "https://acme.in/grievance", "acme.in")
    addrs = {e["email"] for e in sig["emails"]}
    assert "ananya.sharma@acme.in" in addrs
    assert "legal@acme.in" in addrs
    assert "acme-india" in sig["github_orgs"]


def test_discover_founders_filters_hallucinations_and_uses_company_pattern(monkeypatch):
    def fake_fetch(url: str, **_kwargs):
        if url.rstrip("/") == "https://acme.in":
            return True, "https://acme.in", (
                '<a href="/about">About</a><a href="/privacy-policy">Privacy</a>'
                '<p>Acme builds cloud tools in Bengaluru.</p>'
            )
        if "/about" in url:
            return True, "https://acme.in/about", (
                "<p>Rahul Mehta is Co-Founder & CTO at Acme. Previously built distributed storage.</p>"
            )
        if "/privacy-policy" in url:
            return True, "https://acme.in/privacy-policy", (
                "<p>Employee contact: ananya.sharma@acme.in</p>"
            )
        return False, url, ""

    def fake_llm(*_args, **_kwargs):
        return {
            "people": [
                {
                    "name": "Rahul Mehta",
                    "role": "Co-Founder & CTO",
                    "contact_type": "founder",
                    "bio": "Co-Founder & CTO previously working on distributed storage.",
                    "source_url": "https://acme.in/about",
                    "evidence_snippet": "Rahul Mehta is Co-Founder & CTO at Acme.",
                },
                {
                    "name": "Hallucinated Person",
                    "role": "CEO",
                    "contact_type": "founder",
                    "bio": "Not on site",
                    "source_url": "https://acme.in/about",
                    "evidence_snippet": "Not present",
                },
            ]
        }

    def fake_verify(email: str, *, is_publicly_listed=False, matches_company_pattern=False, **_kw):
        return VerificationReport(
            email=email,
            syntax_valid=True,
            mx_valid=True,
            verification_status="pattern_inferred_unverified",
            confidence_score=55 if matches_company_pattern else 35,
            check_details={"matches_company_pattern": matches_company_pattern},
        )

    monkeypatch.setattr(discovery, "_fetch_raw_page", fake_fetch)
    monkeypatch.setattr(discovery, "discover_github_emails", lambda *_a, **_kw: [])
    monkeypatch.setattr(discovery, "verify_email_address", fake_verify)
    monkeypatch.setattr(ollama_client, "generate_json", fake_llm)

    resp = client.post(
        "/api/v1/founders/extract",
        json={"startup_name": "Acme", "website": "https://acme.in"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["detected_email_pattern"] == "{first}.{last}"
    assert len(body["founders"]) == 1
    founder = body["founders"][0]
    assert founder["name"] == "Rahul Mehta"
    assert founder["identity_status"] == "verified"
    assert founder["contacts"][0]["email"] == "rahul.mehta@acme.in"
    assert founder["contacts"][0]["verification_status"] == "pattern_inferred_unverified"


def test_dossier_returns_503_when_ollama_down(monkeypatch):
    def fake_fail(*_a, **_kw):
        raise OllamaServiceError("Ollama down", status_code=503)

    monkeypatch.setattr(ollama_client, "generate_json", fake_fail)
    resp = client.post(
        "/api/v1/founders/dossier",
        json={
            "founder_name": "Rahul Mehta",
            "founder_role": "Co-Founder & CTO",
            "startup_name": "Acme",
        },
    )
    assert resp.status_code == 503
    assert resp.json()["detail"]["error_code"] == "OLLAMA_UNAVAILABLE"