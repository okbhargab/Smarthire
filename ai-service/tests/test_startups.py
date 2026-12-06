"""Phase 3 tests for startup verification, extraction, and YC India filtering."""

from fastapi.testclient import TestClient

from app.crawling.fetcher import FetchedPage
from app.llm.ollama_client import OllamaServiceError, ollama_client
from app.startups import extractor
from main import app

client = TestClient(app)


def test_extract_startup_verified_with_careers_and_llm(monkeypatch):
    def fake_fetch(url: str, **_kwargs) -> FetchedPage:
        if "/careers" in url:
            return FetchedPage(
                url=url,
                final_url="https://acme.in/careers",
                status_code=200,
                robots_allowed=True,
                accessible=True,
                title="Careers at Acme",
                text="We are hiring! Open positions: Backend Engineer in Bengaluru.",
            )
        return FetchedPage(
            url=url,
            final_url="https://acme.in/",
            status_code=200,
            robots_allowed=True,
            accessible=True,
            title="Acme AI",
            meta_description="Developer observability for Indian engineering teams.",
            text="Acme AI builds FastAPI and PostgreSQL observability tooling in Bengaluru. " * 4,
            internal_links=["https://acme.in/careers"],
        )

    def fake_llm(*_args, **_kwargs):
        return {
            "industry": "Developer Tools",
            "description": "Builds developer observability tooling in Bengaluru.",
            "product": "Observability platform",
            "problem_solved": "Debugs microservice latency",
            "technologies": ["FastAPI", "PostgreSQL"],
            "location": "Bengaluru, India",
        }

    monkeypatch.setattr(extractor, "fetch_permitted_page", fake_fetch)
    monkeypatch.setattr(ollama_client, "generate_json", fake_llm)

    resp = client.post(
        "/api/v1/startups/extract",
        json={
            "name": "Acme AI",
            "website": "https://www.acme.in",
            "source": "yc_oss",
            "source_url": "https://www.ycombinator.com/companies/acme-ai",
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["domain"] == "acme.in"
    assert body["verification_status"] == "verified"
    assert body["hiring_status"] == "verified_open"
    assert body["job_opening_url"] == "https://acme.in/careers"
    assert body["technologies"] == ["FastAPI", "PostgreSQL"]
    assert len(body["evidence"]) >= 2


def test_extract_startup_rejects_unreachable_domain(monkeypatch):
    def fake_fail_fetch(url: str, **_kwargs) -> FetchedPage:
        return FetchedPage(
            url=url,
            final_url=url,
            status_code=None,
            robots_allowed=True,
            accessible=False,
            error="Connection timed out",
        )

    monkeypatch.setattr(extractor, "fetch_permitted_page", fake_fail_fetch)
    resp = client.post(
        "/api/v1/startups/extract",
        json={"name": "DeadCo", "website": "https://deadco.example"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["verification_status"] == "rejected"
    assert body["website_accessible"] is False


def test_extract_startup_returns_503_when_ollama_down(monkeypatch):
    def fake_ok_fetch(url: str, **_kwargs) -> FetchedPage:
        return FetchedPage(
            url=url,
            final_url=url,
            status_code=200,
            robots_allowed=True,
            accessible=True,
            title="LiveCo",
            text="LiveCo builds fintech APIs for India. " * 6,
        )

    def fake_llm_fail(*_args, **_kwargs):
        raise OllamaServiceError("Ollama down", status_code=503)

    monkeypatch.setattr(extractor, "fetch_permitted_page", fake_ok_fetch)
    monkeypatch.setattr(ollama_client, "generate_json", fake_llm_fail)

    resp = client.post(
        "/api/v1/startups/extract",
        json={"name": "LiveCo", "website": "https://liveco.in", "use_llm": True},
    )
    assert resp.status_code == 503
    assert resp.json()["detail"]["error_code"] == "OLLAMA_UNAVAILABLE"


def test_yc_india_filter_and_deduplication(monkeypatch):
    class FakeResp:
        def raise_for_status(self):
            return None

        def json(self):
            return [
                {
                    "name": "PayIndia",
                    "website": "https://payindia.in",
                    "status": "Active",
                    "all_locations": "Bengaluru, India",
                    "one_liner": "UPI infrastructure",
                    "industry": "Fintech",
                    "url": "https://www.ycombinator.com/companies/payindia",
                },
                {
                    "name": "PayIndia Dup",
                    "website": "https://www.payindia.in/",
                    "status": "Active",
                    "all_locations": "Bengaluru, India",
                    "one_liner": "Duplicate domain",
                },
                {
                    "name": "US Startup",
                    "website": "https://usco.com",
                    "status": "Active",
                    "all_locations": "San Francisco, CA, USA",
                },
                {
                    "name": "Inactive India",
                    "website": "https://old.in",
                    "status": "Inactive",
                    "all_locations": "Mumbai, India",
                },
            ]

    def fake_fetch(url: str, **_kwargs) -> FetchedPage:
        return FetchedPage(
            url=url,
            final_url=url,
            status_code=200,
            robots_allowed=True,
            accessible=True,
            title="PayIndia",
            text="PayIndia provides instant UPI rails for merchants in India. " * 4,
        )

    monkeypatch.setattr(extractor.requests, "get", lambda *_a, **_kw: FakeResp())
    monkeypatch.setattr(extractor, "fetch_permitted_page", fake_fetch)

    resp = client.post("/api/v1/startups/discover-yc", json={"limit": 10, "use_llm": False})
    assert resp.status_code == 200
    body = resp.json()
    assert body["discovered_count"] == 1
    assert body["accepted_count"] == 1
    assert body["startups"][0]["domain"] == "payindia.in"