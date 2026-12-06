"""Startup verification and grounded extraction from official websites and YC open data."""

import logging
import re
from typing import Any


import requests

from app.crawling.fetcher import (
    FetchedPage,
    ensure_http_url,
    fetch_permitted_page,
    normalize_company_name,
    normalize_domain,
)
from app.llm.ollama_client import OllamaClient, ollama_client
from app.schemas.startups import YcCandidateItem
from app.resume.parser import normalize_skill_list
from app.schemas.startups import (
    ExtractedStartupResponse,
    HiringStatus,
    StartupEvidenceItem,
    StartupExtractRequest,
    VerificationStatus,
    YcDiscoverResponse,
)

logger = logging.getLogger(__name__)

YC_COMPANIES_URL = "https://yc-oss.github.io/api/companies/all.json"

INDIA_LOCATION_TERMS = (
    "india",
    "bengaluru",
    "bangalore",
    "mumbai",
    "delhi",
    "new delhi",
    "gurugram",
    "gurgaon",
    "noida",
    "hyderabad",
    "pune",
    "chennai",
    "kolkata",
    "ahmedabad",
    "jaipur",
)

OPEN_ROLE_SIGNALS = (
    "open positions",
    "open roles",
    "current openings",
    "view openings",
    "apply now",
    "we are hiring",
    "we're hiring",
    "job openings",
    "join our team",
)

STARTUP_SYSTEM_PROMPT = """You are a strict company analyst for Proofr.
Extract structured startup facts ONLY from the provided official website text and seed metadata.

Rules:
1. NEVER invent technologies, funding, or products not supported by the text.
2. Keep descriptions concise, factual, and plain text.
3. Return valid JSON matching this schema:
{
  "industry": "e.g. FinTech, Developer Tools, SaaS, AI Infrastructure",
  "description": "1-2 sentence factual summary of the company",
  "product": "what product or platform the company builds",
  "problem_solved": "what problem it solves for customers",
  "technologies": ["short tech/domain tags mentioned in text, or []"],
  "location": "Indian city/country if supported by text, else empty string"
}"""


def _pick_subpage_url(links: list[str], keywords: tuple[str, ...]) -> str | None:
    for link in links:
        lower = link.lower()
        if any(kw in lower for kw in keywords):
            return link
    return None


def _detect_hiring_status(
    homepage: FetchedPage,
    careers_page: FetchedPage | None,
) -> tuple[HiringStatus, str | None]:
    if careers_page and careers_page.accessible:
        body = f"{careers_page.title} {careers_page.text}".lower()
        if any(sig in body for sig in OPEN_ROLE_SIGNALS):
            return "verified_open", careers_page.final_url
        return "uncertain", careers_page.final_url

    careers_link = _pick_subpage_url(homepage.internal_links, ("/careers", "/jobs", "career", "jobs"))
    if careers_link:
        return "uncertain", careers_link

    if homepage.accessible:
        return "none_found", None
    return "unknown", None


def _is_indian_yc_company(row: dict[str, Any]) -> bool:
    status = str(row.get("status", "")).lower()
    if status and status != "active":
        return False

    website = str(row.get("website") or "").strip()
    if not website:
        return False

    location_blob = " ".join(
        [
            str(row.get("all_locations") or ""),
            " ".join(str(r) for r in (row.get("regions") or [])),
            str(row.get("country") or ""),
        ]
    ).lower()
    return any(term in location_blob for term in INDIA_LOCATION_TERMS)


def verify_and_extract_startup(
    req: StartupExtractRequest,
    client: OllamaClient | None = None,
) -> ExtractedStartupResponse:
    """Fetches a startup's official pages ethically and extracts grounded metadata."""
    active_client = client or ollama_client
    website = ensure_http_url(req.website)
    domain = normalize_domain(website)
    normalized_name = normalize_company_name(req.name)
    source_url = req.source_url.strip() or website

    homepage = fetch_permitted_page(website)
    warnings: list[str] = []
    evidence: list[StartupEvidenceItem] = []

    if req.source_url.strip():
        evidence.append(
            StartupEvidenceItem(
                source_url=req.source_url.strip(),
                claim=f"Listed in {req.source} directory",
                snippet=(req.seed_description or req.name)[:300],
            )
        )

    about_page: FetchedPage | None = None
    careers_page: FetchedPage | None = None

    if homepage.accessible:
        evidence.append(
            StartupEvidenceItem(
                source_url=homepage.final_url,
                claim="Official website accessible",
                snippet=(homepage.meta_description or homepage.title or homepage.text)[:300],
            )
        )
        about_url = _pick_subpage_url(homepage.internal_links, ("/about", "/company", "/product"))
        if about_url:
            about_page = fetch_permitted_page(about_url)
            if about_page.accessible and about_page.text:
                evidence.append(
                    StartupEvidenceItem(
                        source_url=about_page.final_url,
                        claim="Official About/Product page",
                        snippet=about_page.text[:300],
                    )
                )

        careers_url = _pick_subpage_url(homepage.internal_links, ("/careers", "/jobs"))
        if careers_url:
            careers_page = fetch_permitted_page(careers_url)
            if careers_page.accessible:
                evidence.append(
                    StartupEvidenceItem(
                        source_url=careers_page.final_url,
                        claim="Official Careers/Jobs page checked",
                        snippet=careers_page.text[:240],
                    )
                )
    else:
        warnings.append(f"Homepage check failed: {homepage.error or 'unreachable'}")

    hiring_status, job_opening_url = _detect_hiring_status(homepage, careers_page)

    verification_status: VerificationStatus
    if homepage.accessible and (len(homepage.text) >= 80 or homepage.meta_description or homepage.title):
        verification_status = "verified"
    elif not homepage.robots_allowed and req.source != "manual":
        verification_status = "probable"
        warnings.append("robots.txt restricted automated crawling; kept seed evidence only.")
    elif homepage.accessible:
        verification_status = "probable"
    else:
        verification_status = "rejected"

    combined_text_parts = [
        f"Title: {homepage.title}" if homepage.title else "",
        f"Meta: {homepage.meta_description}" if homepage.meta_description else "",
        f"Homepage: {homepage.text[:3500]}" if homepage.text else "",
        f"About: {about_page.text[:2000]}" if about_page and about_page.text else "",
        f"Seed Description: {req.seed_description}" if req.seed_description else "",
        f"Seed Industry: {req.seed_industry}" if req.seed_industry else "",
        f"Seed Location: {req.seed_location}" if req.seed_location else "",
    ]
    combined_text = "\n".join(part for part in combined_text_parts if part).strip()

    industry = req.seed_industry.strip()
    description = (req.seed_description or homepage.meta_description or "").strip()
    product = ""
    problem_solved = ""
    technologies: list[str] = []
    location = req.seed_location.strip()

    if req.use_llm and verification_status != "rejected" and combined_text:
        user_prompt = (
            f"Startup Name: {req.name}\n"
            f"Domain: {domain}\n\n"
            f"VERIFIED SOURCE TEXT:\n{combined_text[:6500]}"
        )
        llm_data = active_client.generate_json(
            system_prompt=STARTUP_SYSTEM_PROMPT,
            user_prompt=user_prompt,
            temperature=0.1,
        )
        industry = str(llm_data.get("industry") or industry).strip()
        description = str(llm_data.get("description") or description).strip()
        product = str(llm_data.get("product") or "").strip()
        problem_solved = str(llm_data.get("problem_solved") or "").strip()
        raw_techs = llm_data.get("technologies") or []
        if isinstance(raw_techs, list):
            technologies = normalize_skill_list([str(t) for t in raw_techs])
        location = str(llm_data.get("location") or location).strip()

    return ExtractedStartupResponse(
        name=req.name.strip(),
        normalized_name=normalized_name,
        website=homepage.final_url or website,
        domain=domain,
        industry=industry,
        description=description,
        product=product,
        problem_solved=problem_solved,
        technologies=technologies,
        location=location,
        source=req.source.strip(),
        source_url=source_url,
        hiring_status=hiring_status,
        job_opening_url=job_opening_url,
        verification_status=verification_status,
        website_accessible=homepage.accessible,
        robots_allowed=homepage.robots_allowed,
        evidence=evidence,
        warnings=warnings,
    )

def list_yc_india_candidates(
    limit: int = 20,
    yc_feed_url: str = YC_COMPANIES_URL,
) -> list[YcCandidateItem]:
    """Fetches and deduplicates active Indian YC startups without crawling websites yet."""
    resp = requests.get(yc_feed_url, timeout=20)
    resp.raise_for_status()
    rows = resp.json()
    if not isinstance(rows, list):
        raise ValueError("Unexpected YC dataset format")

    candidates: list[YcCandidateItem] = []
    seen_domains: set[str] = set()
    for row in rows:
        if not isinstance(row, dict) or not _is_indian_yc_company(row):
            continue
        website = str(row.get("website") or "").strip()
        domain = normalize_domain(website)
        if not domain or domain in seen_domains:
            continue
        seen_domains.add(domain)

        seed_desc = " ".join(
            part
            for part in [str(row.get("one_liner") or "").strip(), str(row.get("long_description") or "").strip()]
            if part
        )
        candidates.append(
            YcCandidateItem(
                name=str(row.get("name") or "").strip(),
                website=ensure_http_url(website),
                domain=domain,
                source="yc_oss",
                source_url=str(row.get("url") or "").strip() or ensure_http_url(website),
                seed_description=seed_desc[:1500],
                seed_industry=str(row.get("subindustry") or row.get("industry") or "").strip(),
                seed_location=str(row.get("all_locations") or "India").strip(),
            )
        )
        if len(candidates) >= limit:
            break

    return candidates


def discover_yc_india_startups(
    limit: int = 20,
    use_llm: bool = True,
    yc_feed_url: str = YC_COMPANIES_URL,
    client: OllamaClient | None = None,
) -> YcDiscoverResponse:
    """Fetches Indian startups from the open YC JSON feed and verifies each website."""
    resp = requests.get(yc_feed_url, timeout=20)
    resp.raise_for_status()
    rows = resp.json()
    if not isinstance(rows, list):
        raise ValueError("Unexpected YC dataset format")

    candidates: list[dict[str, Any]] = []
    seen_domains: set[str] = set()
    for row in rows:
        if not isinstance(row, dict) or not _is_indian_yc_company(row):
            continue
        domain = normalize_domain(str(row.get("website") or ""))
        if not domain or domain in seen_domains:
            continue
        seen_domains.add(domain)
        candidates.append(row)
        if len(candidates) >= limit:
            break

    accepted: list[ExtractedStartupResponse] = []
    rejected: list[dict[str, str]] = []

    for row in candidates:
        name = str(row.get("name") or "").strip()
        website = str(row.get("website") or "").strip()
        yc_url = str(row.get("url") or "").strip()
        seed_desc = " ".join(
            part
            for part in [str(row.get("one_liner") or "").strip(), str(row.get("long_description") or "").strip()]
            if part
        )
        industry = str(row.get("subindustry") or row.get("industry") or "").strip()
        location = str(row.get("all_locations") or "India").strip()

        extracted = verify_and_extract_startup(
            StartupExtractRequest(
                name=name,
                website=website,
                source="yc_oss",
                source_url=yc_url or website,
                seed_description=seed_desc[:1500],
                seed_industry=industry,
                seed_location=location,
                use_llm=use_llm,
            ),
            client=client,
        )

        if extracted.verification_status == "rejected":
            rejected.append(
                {
                    "name": extracted.name,
                    "website": extracted.website,
                    "reason": "; ".join(extracted.warnings) or "Website unreachable",
                }
            )
        else:
            accepted.append(extracted)

    return YcDiscoverResponse(
        discovered_count=len(candidates),
        accepted_count=len(accepted),
        rejected_count=len(rejected),
        startups=accepted,
        rejected=rejected,
    )