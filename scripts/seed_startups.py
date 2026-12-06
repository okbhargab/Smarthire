"""
Seeds real Indian startups into Proofr one-by-one via Express -> FastAPI -> Ollama -> PostgreSQL.
Usage:
  python scripts/seed_startups.py --limit 15
"""

import argparse
import json
import sys
import urllib.error
import urllib.request


def request_json(
    url: str,
    method: str = "GET",
    payload: dict | None = None,
    token: str | None = None,
    timeout: int = 150,
) -> tuple[int, dict]:
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.status, json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="replace")
        try:
            return exc.code, json.loads(body)
        except json.JSONDecodeError:
            return exc.code, {"message": body}


def get_auth_token(api_base: str, email: str, password: str, name: str) -> str:
    status, body = request_json(
        f"{api_base}/auth/login",
        method="POST",
        payload={"email": email, "password": password},
    )
    if status == 200 and body.get("token"):
        return body["token"]

    status, body = request_json(
        f"{api_base}/auth/register",
        method="POST",
        payload={"name": name, "email": email, "password": password},
    )
    if status in (200, 201) and body.get("token"):
        return body["token"]

    raise RuntimeError(f"Authentication failed ({status}): {body}")


def main() -> int:
    parser = argparse.ArgumentParser(description="Seed Indian startups into Proofr.")
    parser.add_argument("--api", default="http://localhost:5000/api", help="Express API base URL")
    parser.add_argument("--email", default="bhargab@proofr.dev", help="User email for ingestion")
    parser.add_argument("--password", default="Password123", help="User password")
    parser.add_argument("--name", default="Proofr Evaluator", help="Name if registering")
    parser.add_argument("--limit", type=int, default=15, help="Number of YC India startups to inspect")
    parser.add_argument("--no-llm", action="store_true", help="Skip Ollama enrichment for fast crawl-only check")
    args = parser.parse_args()

    print(f"Authenticating against {args.api}...")
    token = get_auth_token(args.api, args.email, args.password, args.name)

    print(f"Fetching up to {args.limit} Indian YC candidates...")
    status, cand_body = request_json(
        f"{api_base}/startups/yc-candidates" if False else f"{args.api}/startups/yc-candidates",
        method="POST",
        payload={"limit": args.limit},
        token=token,
        timeout=30,
    )
    if status != 200:
        print(f"Failed to fetch candidates (HTTP {status}): {cand_body}")
        return 1

    candidates = cand_body.get("candidates", [])
    report = {"discovered": len(candidates), "accepted": 0, "rejected": 0, "duplicates": 0}
    rejected_details = []

    for idx, cand in enumerate(candidates, start=1):
        label = f"[{idx}/{len(candidates)}] {cand['name']} ({cand['domain']})"
        print(f"{label}...", end=" ", flush=True)
        status, res_body = request_json(
            f"{args.api}/startups/ingest/manual",
            method="POST",
            payload={
                "name": cand["name"],
                "website": cand["website"],
                "source": cand.get("source", "yc_oss"),
                "sourceUrl": cand.get("source_url", cand["website"]),
                "seedDescription": cand.get("seed_description", ""),
                "seedIndustry": cand.get("seed_industry", ""),
                "seedLocation": cand.get("seed_location", ""),
                "useLlm": not args.no_llm,
            },
            token=token,
            timeout=150,
        )

        if status not in (200, 201):
            print(f"ERROR (HTTP {status}: {res_body.get('message', res_body)})")
            report["rejected"] += 1
            rejected_details.append({"name": cand["name"], "reason": str(res_body)})
            continue

        item_status = res_body.get("status")
        startup = res_body.get("startup", {})
        ver_status = startup.get("verificationStatus", "unknown")

        if item_status == "duplicate":
            print("duplicate (skipped)")
            report["duplicates"] += 1
        elif ver_status == "rejected":
            print("rejected (website unreachable)")
            report["rejected"] += 1
            rejected_details.append({"name": cand["name"], "reason": "; ".join(res_body.get("warnings", []))})
        else:
            print(f"accepted ({ver_status}, hiring={startup.get('hiringStatus')})")
            report["accepted"] += 1

    print("\nIngestion Report:")
    print(json.dumps(report, indent=2))
    if rejected_details:
        print("\nRejected Details:")
        print(json.dumps(rejected_details, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())