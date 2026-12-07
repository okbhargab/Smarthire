"""
End-to-End Verification Script for Proofr (Phase 9).
Checks all live services (Frontend, Express, PostgreSQL + pgvector, FastAPI, Ollama)
and exercises authenticated Phase 1-8 workflows read-safely without sending test mail
or mutating user outreach data.
"""

import argparse
import json
import sys
import urllib.error
import urllib.request


def http_json(
    url: str,
    method: str = "GET",
    payload=None,
    token: str | None = None,
    timeout: int = 15,
    accept: str = "application/json",
):
    headers = {"Accept": accept}
    data = None
    if payload is not None:
        headers["Content-Type"] = "application/json"
        data = json.dumps(payload).encode("utf-8")
    if token:
        headers["Authorization"] = f"Bearer {token}"

    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
            try:
                return resp.status, json.loads(raw)
            except json.JSONDecodeError:
                return resp.status, raw
    except urllib.error.HTTPError as exc:
        raw = exc.read().decode("utf-8", errors="replace")
        try:
            return exc.code, json.loads(raw)
        except json.JSONDecodeError:
            return exc.code, raw


def record(results: list, name: str, ok: bool, detail: str):
    status = "PASS" if ok else "FAIL"
    print(f"[{status}] {name}: {detail}")
    results.append((name, ok, detail))


def main() -> int:
    parser = argparse.ArgumentParser(description="Proofr End-to-End Stack Verification")
    parser.add_argument("--backend-url", default="http://localhost:5000")
    parser.add_argument("--ai-url", default="http://localhost:8000")
    parser.add_argument("--frontend-url", default="http://localhost:5173")
    parser.add_argument("--email", default="bhargab@proofr.dev")
    parser.add_argument("--password", default="Password123")
    args = parser.parse_args()

    results = []

    # 1. Phase 0 infrastructure health
    status, ai_health = http_json(f"{args.ai_url}/health")
    record(results, "FastAPI /health", status == 200 and isinstance(ai_health, dict), f"HTTP {status}")

    status, llm_health = http_json(f"{args.ai_url}/health/llm")
    llm_ok = (
        status == 200
        and isinstance(llm_health, dict)
        and llm_health.get("status") in ("ok", "healthy", "ready")
        or (status == 200 and bool(llm_health.get("models") or llm_health.get("ollama_reachable")))
    )
    record(results, "FastAPI + Ollama /health/llm", llm_ok, f"HTTP {status} -> {str(llm_health)[:160]}")

    status, be_health = http_json(f"{args.backend_url}/health")
    be_ok = (
        status == 200
        and isinstance(be_health, dict)
        and be_health.get("testModeEnforced") is True
        and bool(be_health.get("database", {}).get("connected"))
        and bool(be_health.get("database", {}).get("pgvectorEnabled"))
        and bool(be_health.get("aiService", {}).get("connected"))
    )
    record(
        results,
        "Express /health (DB + pgvector + TEST_MODE)",
        be_ok,
        f"HTTP {status}, testModeEnforced={be_health.get('testModeEnforced') if isinstance(be_health, dict) else 'N/A'}",
    )

    status, fe_body = http_json(args.frontend_url, accept="text/html,application/xhtml+xml,*/*")
    record(
        results,
        "Frontend React UI",
        status == 200 and isinstance(fe_body, str) and "<div id=\"root\"" in fe_body,
        f"HTTP {status}",
    )

    # 2. Auth guard check
    status, _ = http_json(f"{args.backend_url}/api/dashboard")
    record(results, "Auth guard blocks anonymous /api/dashboard", status == 401, f"HTTP {status}")

    status, login_res = http_json(
        f"{args.backend_url}/api/auth/login",
        method="POST",
        payload={"email": args.email, "password": args.password},
    )
    token = login_res.get("token") if isinstance(login_res, dict) else None
    record(results, f"JWT Login ({args.email})", status == 200 and bool(token), f"HTTP {status}")
    if not token:
        print("\nCannot continue authenticated E2E checks without JWT token.")
        return 1

    # 3. Profile (Phase 1 & 2)
    status, profile_res = http_json(f"{args.backend_url}/api/profile", token=token)
    profile = profile_res.get("profile", {}) if isinstance(profile_res, dict) else {}
    projects = profile.get("projects", []) if isinstance(profile, dict) else []
    skills = profile.get("skills", []) if isinstance(profile, dict) else []
    record(
        results,
        "Candidate Profile & Resume Projects",
        status == 200 and len(projects) > 0 and len(skills) > 0,
        f"HTTP {status}, projects={len(projects)}, skills={len(skills)}",
    )

    # 4. Startups + Matches (Phase 3 & 5)
    status, startups_res = http_json(f"{args.backend_url}/api/startups", token=token)
    startups = startups_res.get("startups", []) if isinstance(startups_res, dict) else []
    record(
        results,
        "Verified Startups Directory",
        status == 200 and len(startups) > 0,
        f"HTTP {status}, count={len(startups)}",
    )

    status, matches_res = http_json(f"{args.backend_url}/api/matches", token=token)
    matches = matches_res.get("matches", []) if isinstance(matches_res, dict) else []
    top_score = matches[0].get("score") if matches else None
    record(
        results,
        "Startup-First Matching & Explanations",
        status == 200 and len(matches) > 0,
        f"HTTP {status}, matches={len(matches)}, top_score={top_score}",
    )

    # 5. Founder Discovery & Dossier (Phase 4)
    founder_id = None
    target_startup = next((s for s in startups if "razorpay" in (s.get("name", "").lower())), startups[0] if startups else None)
    if target_startup:
        status, detail_res = http_json(
            f"{args.backend_url}/api/startups/{target_startup['id']}", token=token
        )
        founders = detail_res.get("founders", []) if isinstance(detail_res, dict) else []
        founder_id = founders[0]["id"] if founders else None
        record(
            results,
            f"Startup Detail & Founders ({target_startup.get('name')})",
            status == 200 and len(founders) > 0,
            f"HTTP {status}, founders={len(founders)}",
        )

    if founder_id:
        status, dossier_res = http_json(f"{args.backend_url}/api/founders/{founder_id}", token=token)
        contacts = (
            dossier_res.get("founder", {}).get("contacts", [])
            if isinstance(dossier_res, dict)
            else []
        )
        record(
            results,
            "Founder Dossier & Verified Contacts",
            status == 200 and bool(dossier_res.get("founder")),
            f"HTTP {status}, contacts={len(contacts)}",
        )

    # 6. Emails, SMTP/IMAP Config & Safe Guardrails (Phase 6 & 7)
    status, emails_res = http_json(f"{args.backend_url}/api/emails", token=token)
    emails_ok = (
        status == 200
        and isinstance(emails_res, dict)
        and emails_res.get("testModeEnforced") is True
        and bool(emails_res.get("testEmailConfigured"))
        and bool(emails_res.get("smtpConfigured"))
        and bool(emails_res.get("imapConfigured"))
    )
    record(
        results,
        "Email Guardrails & Mail Credentials",
        emails_ok,
        f"HTTP {status}, testEmail={emails_res.get('configuredTestEmail') if isinstance(emails_res, dict) else 'N/A'}",
    )

    status, bad_send = http_json(
        f"{args.backend_url}/api/emails/invalid-uuid/send", method="POST", payload={}, token=token
    )
    record(results, "Invalid email send ID rejected cleanly", status == 400, f"HTTP {status}")

    # 7. Pipeline Conversations & Meetings (Phase 7 & 8)
    status, conv_res = http_json(f"{args.backend_url}/api/conversations", token=token)
    convs = conv_res.get("conversations", []) if isinstance(conv_res, dict) else []
    record(
        results,
        "Kanban Pipeline Conversations API",
        status == 200 and isinstance(convs, list),
        f"HTTP {status}, conversations={len(convs)}",
    )

    if convs:
        status, thread_res = http_json(
            f"{args.backend_url}/api/conversations/{convs[0]['id']}/messages", token=token
        )
        msgs = thread_res.get("messages", []) if isinstance(thread_res, dict) else []
        record(
            results,
            "Conversation Thread History API",
            status == 200 and isinstance(msgs, list),
            f"HTTP {status}, messages={len(msgs)}",
        )

    status, meet_res = http_json(f"{args.backend_url}/api/meetings", token=token)
    meetings = meet_res.get("meetings", []) if isinstance(meet_res, dict) else []
    record(
        results,
        "Meetings API",
        status == 200 and isinstance(meetings, list),
        f"HTTP {status}, meetings={len(meetings)}",
    )

    # 8. Live Dashboard Funnel (Phase 8)
    status, dash_res = http_json(f"{args.backend_url}/api/dashboard", token=token)
    dash_ok = (
        status == 200
        and isinstance(dash_res, dict)
        and dash_res.get("startups", {}).get("activeCount", 0) > 0
        and dash_res.get("startups", {}).get("matchedCount", 0) > 0
    )
    record(
        results,
        "Live Dashboard Analytics",
        dash_ok,
        (
            f"HTTP {status}, activeStartups={dash_res.get('startups', {}).get('activeCount')}, "
            f"matched={dash_res.get('startups', {}).get('matchedCount')}, "
            f"pipelineTotal={dash_res.get('pipeline', {}).get('total')}"
        )
        if isinstance(dash_res, dict)
        else f"HTTP {status}",
    )

    passed = sum(1 for _, ok, _ in results if ok)
    print(f"\nE2E Verification Summary: {passed}/{len(results)} checks passed.")
    return 0 if passed == len(results) else 1


if __name__ == "__main__":
    sys.exit(main())
