"""
Cross-service health check script for Proofr (Phase 0+).
Verifies FastAPI, Ollama connectivity/models, Express backend, and Frontend availability.
"""

import json
import sys
import urllib.error
import urllib.request


CHECKS = [
    ("FastAPI /health", "http://localhost:8000/health"),
    ("FastAPI /health/llm (Ollama + models)", "http://localhost:8000/health/llm"),
    ("Express /health (Backend + DB + AI)", "http://localhost:5000/health"),
    ("Frontend", "http://localhost:5173"),
]


def check_url(name: str, url: str) -> bool:
    try:
        req = urllib.request.Request(url, method="GET")
        with urllib.request.urlopen(req, timeout=5) as resp:
            body = resp.read().decode("utf-8", errors="replace")
            preview = body[:240].replace("\n", " ")
            print(f"[PASS] {name} ({resp.status}): {preview}")
            return True
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="replace")
        print(f"[FAIL] {name} (HTTP {exc.code}): {body[:240]}")
        return False
    except Exception as exc:
        print(f"[FAIL] {name}: {exc}")
        return False


def main() -> int:
    print("Running Proofr Phase 0 health checks...\n")
    results = [check_url(name, url) for name, url in CHECKS]
    passed = sum(results)
    print(f"\nSummary: {passed}/{len(CHECKS)} checks passed.")
    return 0 if all(results) else 1


if __name__ == "__main__":
    sys.exit(main())
