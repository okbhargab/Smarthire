"""5-layer creative founder and email discovery pipeline."""

import json
import logging
import re
from typing import Any
from urllib.parse import urljoin

from bs4 import BeautifulSoup
import requests

from app.crawling.fetcher import ensure_http_url, normalize_domain
from app.crawling.robots import USER_AGENT, robots_checker
from app.llm.ollama_client import OllamaClient, ollama_client
from app.schemas.founders import (
    ContactType,
    DiscoveredContact,
    DiscoveredFounder,
    EvidenceRecord,
    FounderExtractRequest,
    FounderExtractResponse,
    IdentityStatus,
)
from app.validators.email_verifier import verify_email_address

logger = logging.getLogger(__name__)

TARGET_PATHS = (
    "/about",
    "/about-us",
    "/team",
    "/leadership",
    "/founders",
    "/company",
    "/contact",
    "/contact-us",
    "/privacy-policy",
    "/privacy",
    "/terms",
    "/grievance",
    "/.well-known/security.txt",
    "/security.txt",
    "/humans.txt",
)

GENERIC_PREFIXES = {
    "hello",
    "hi",
    "info",
    "contact",
    "support",
    "help",
    "admin",
    "sales",
    "marketing",
    "press",
    "media",
    "careers",
    "jobs",
    "hr",
    "team",
    "privacy",
    "legal",
    "grievance",
    "compliance",
    "security",
    "noreply",
    "no-reply",
    "donotreply",
    "office",
    "feedback",
    "billing",
    "disclosures",
    "disclosure",
    "dpo",
    "nodal",
    "ombudsman",
    "escalation",
    "founders",
    "founder",
    "ceo",
    "cto",
    "investors",
    "investor",
}

EMAIL_RE = re.compile(r"\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b")
OBFUSCATED_EMAIL_RE = re.compile(
    r"\b([a-zA-Z0-9._%+-]+)\s*(?:\[at\]|\(at\)|\sat\s)\s*([a-zA-Z0-9.-]+)\s*(?:\[dot\]|\(dot\)|\sdot\s)\s*([a-zA-Z]{2,})\b",
    flags=re.IGNORECASE,
)
GITHUB_ORG_RE = re.compile(r"https?://(?:www\.)?github\.com/([a-zA-Z0-9_-]+)", flags=re.IGNORECASE)

FOUNDER_SYSTEM_PROMPT = """You are a strict, evidence-grounded researcher extracting leadership and decision-makers for Proofr.
Extract ONLY real people explicitly named in the provided official text.

Rules:
1. NEVER invent people, roles, or backgrounds. If no person is named, return {"people": []}.
2. Classify each person's "contact_type":
   - "founder": Founder, Co-Founder, CEO, CTO, COO, Chief/Managing Director.
   - "recruiter": Recruiter, Talent, HR, People Ops, Hiring Manager.
   - "senior_engineer": VP Engineering, Staff/Principal/Lead Engineer, Tech Lead.
3. For every person, copy an exact verbatim quote from the source text into "evidence_snippet".
4. Return valid JSON matching:
{
  "people": [
    {
      "name": "Full Name",
      "role": "Exact Role from text",
      "contact_type": "founder|recruiter|senior_engineer",
      "bio": "1-2 sentence factual bio from text only",
      "profile_url": "URL if found in text else empty string",
      "source_url": "URL where this person was mentioned",
      "evidence_snippet": "exact quote mentioning this person"
    }
  ]
}"""


def _fetch_raw_page(url: str, timeout: float = 7.0) -> tuple[bool, str, str]:
    """Fetches raw HTML/text respecting robots.txt; returns (accessible, final_url, body)."""
    if not robots_checker.can_fetch(url):
        return False, url, ""
    try:
        resp = requests.get(
            url,
            headers={"User-Agent": USER_AGENT, "Accept": "text/html,application/xhtml+xml,text/plain"},
            timeout=timeout,
            allow_redirects=True,
        )
        if resp.status_code >= 400:
            return False, resp.url, ""
        return True, resp.url, resp.text
    except requests.RequestException:
        return False, url, ""


def extract_surface_signals(raw_body: str, page_url: str, target_domain: str) -> dict[str, Any]:
    """Extracts visible text, JSON-LD, __NEXT_DATA__, emails (normal+obfuscated), and GitHub orgs."""
    soup = BeautifulSoup(raw_body, "html.parser")

    emails: list[dict[str, str]] = []
    seen_emails: set[str] = set()

    def add_email(raw_addr: str, method: str) -> None:
        addr = raw_addr.strip().lower().rstrip(".,;:")
        if not EMAIL_RE.fullmatch(addr) or addr in seen_emails:
            return
        seen_emails.add(addr)
        emails.append({"email": addr, "source_url": page_url, "method": method})

    # 1. Explicit mailto: links
    for a in soup.find_all("a", href=True):
        href = str(a["href"]).strip()
        if href.lower().startswith("mailto:"):
            addr = href[7:].split("?")[0]
            add_email(addr, "mailto_link")

    # 2. JSON-LD and __NEXT_DATA__ hidden payloads
    structured_chunks: list[str] = []
    for script in soup.find_all("script"):
        script_id = (script.get("id") or "").lower()
        script_type = (script.get("type") or "").lower()
        content = script.string or script.get_text() or ""
        if not content:
            continue
        if script_id == "__next_data__" or "ld+json" in script_type:
            structured_chunks.append(content[:4000])
            for match in EMAIL_RE.findall(content):
                add_email(match, "structured_json_metadata")

    # 3. Regex emails & obfuscated emails in full raw text
    for match in EMAIL_RE.findall(raw_body):
        method = (
            "hidden_surface_legal"
            if any(k in page_url.lower() for k in ("privacy", "terms", "grievance", "security.txt", "humans.txt"))
            else "official_website_public"
        )
        add_email(match, method)

    for user, host, tld in OBFUSCATED_EMAIL_RE.findall(raw_body):
        add_email(f"{user}@{host}.{tld}", "obfuscated_text")

    # 4. GitHub org links for developer-trail lookup
    github_orgs: list[str] = []
    for org in GITHUB_ORG_RE.findall(raw_body):
        lower = org.lower()
        if lower not in ("features", "pricing", "enterprise", "about", "login", "topics", "explore") and lower not in github_orgs:
            github_orgs.append(org)

    # 5. Clean visible text
    for tag in soup(["script", "style", "noscript"]):
        tag.decompose()
    visible_text = re.sub(r"\s+", " ", soup.get_text(" ", strip=True)).strip()

    # 6. Internal discovery links
    internal_links: list[str] = []
    for a in soup.find_all("a", href=True):
        href = str(a["href"]).strip()
        if not href or href.startswith(("#", "mailto:", "tel:", "javascript:")):
            continue
        abs_url = urljoin(page_url, href).split("#")[0]
        if normalize_domain(abs_url) == target_domain and abs_url not in internal_links:
            internal_links.append(abs_url)

    return {
        "url": page_url,
        "text": visible_text,
        "structured_text": "\n".join(structured_chunks),
        "emails": emails,
        "github_orgs": github_orgs,
        "internal_links": internal_links,
    }


def discover_github_emails(orgs: list[str], target_domain: str, timeout: float = 4.0) -> list[dict[str, str]]:
    """Checks public GitHub org repos/commits for non-noreply author emails matching target_domain."""
    discovered: list[dict[str, str]] = []
    seen: set[str] = set()
    headers = {"Accept": "application/vnd.github+json", "User-Agent": USER_AGENT}

    for org in orgs[:2]:
        try:
            repos_resp = requests.get(
                f"https://api.github.com/orgs/{org}/repos?sort=updated&per_page=3",
                headers=headers,
                timeout=timeout,
            )
            if repos_resp.status_code != 200:
                repos_resp = requests.get(
                    f"https://api.github.com/users/{org}/repos?sort=updated&per_page=3",
                    headers=headers,
                    timeout=timeout,
                )
            if repos_resp.status_code != 200:
                continue
            repos = repos_resp.json()
            if not isinstance(repos, list):
                continue

            for repo in repos[:2]:
                full_name = repo.get("full_name")
                if not full_name:
                    continue
                commits_resp = requests.get(
                    f"https://api.github.com/repos/{full_name}/commits?per_page=5",
                    headers=headers,
                    timeout=timeout,
                )
                if commits_resp.status_code != 200:
                    continue
                commits = commits_resp.json()
                if not isinstance(commits, list):
                    continue
                for c in commits:
                    author = (c.get("commit") or {}).get("author") or {}
                    email = str(author.get("email") or "").strip().lower()
                    name = str(author.get("name") or "").strip()
                    if (
                        not email
                        or "noreply" in email
                        or not email.endswith(f"@{target_domain}")
                        or email in seen
                    ):
                        continue
                    seen.add(email)
                    discovered.append(
                        {
                            "email": email,
                            "author_name": name,
                            "source_url": str(c.get("html_url") or f"https://github.com/{full_name}"),
                            "method": "github_commit_metadata",
                        }
                    )
        except requests.RequestException:
            continue

    return discovered


def _name_tokens(full_name: str) -> tuple[str, str]:
    parts = [re.sub(r"[^a-z]", "", p.lower()) for p in full_name.split()]
    parts = [p for p in parts if p]
    if not parts:
        return "", ""
    first = parts[0]
    last = parts[-1] if len(parts) > 1 else ""
    return first, last


def detect_company_pattern(observed_emails: list[str], domain: str) -> str | None:
    """Infers email naming format, prioritizing dotted/underscored real employee emails over role boxes."""
    personal_locals: list[str] = []
    for email in observed_emails:
        if not email.endswith(f"@{domain}"):
            continue
        local = email.split("@", 1)[0]
        if local in GENERIC_PREFIXES or "-" in local:
            continue
        personal_locals.append(local)

    for local in personal_locals:
        if "." in local:
            return "{first}.{last}"
    for local in personal_locals:
        if "_" in local:
            return "{first}_{last}"
    for local in personal_locals:
        if len(local) >= 3 and local.isalpha():
            return "{first}"
    return None


def generate_pattern_candidates(
    full_name: str,
    domain: str,
    observed_pattern: str | None = None,
) -> list[tuple[str, bool]]:
    """Returns ranked (email, matches_observed_pattern) tuples for a person."""
    first, last = _name_tokens(full_name)
    if not first or not domain:
        return []

    patterns: list[tuple[str, str]] = [("{first}", f"{first}@{domain}")]
    if last:
        patterns.extend(
            [
                ("{first}.{last}", f"{first}.{last}@{domain}"),
                ("{f}{last}", f"{first[0]}{last}@{domain}"),
                ("{first}{l}", f"{first}{last[0]}@{domain}"),
                ("{first}_{last}", f"{first}_{last}@{domain}"),
                ("{last}", f"{last}@{domain}"),
            ]
        )

    ordered: list[tuple[str, bool]] = []
    if observed_pattern:
        for pat_key, addr in patterns:
            if pat_key == observed_pattern:
                ordered.append((addr, True))
    for pat_key, addr in patterns:
        if pat_key != observed_pattern:
            ordered.append((addr, False))
    return ordered


def _match_public_email_for_person(
    full_name: str,
    public_emails: list[dict[str, str]],
) -> dict[str, str] | None:
    first, last = _name_tokens(full_name)
    if not first:
        return None
    for item in public_emails:
        local = item["email"].split("@", 1)[0]
        if local in GENERIC_PREFIXES:
            continue
        if first in local or (last and last in local):
            return item
    return None


def discover_founders_and_emails(
    req: FounderExtractRequest,
    client: OllamaClient | None = None,
) -> FounderExtractResponse:
    """Runs the 5-layer discovery + 4-layer verification pipeline for a startup."""
    active_client = client or ollama_client
    base_url = ensure_http_url(req.website)
    domain = normalize_domain(base_url)
    origin = f"https://{domain}"
    warnings: list[str] = []

    pages_checked: list[str] = []
    collected_signals: list[dict[str, Any]] = []
    all_emails: list[dict[str, str]] = []
    seen_urls: set[str] = set()
    github_orgs: list[str] = []

    # 1. Fetch homepage first
    ok, final_home, home_body = _fetch_raw_page(base_url)
    candidate_urls: list[str] = []
    if ok and home_body:
        seen_urls.add(final_home)
        pages_checked.append(final_home)
        sig = extract_surface_signals(home_body, final_home, domain)
        collected_signals.append(sig)
        all_emails.extend(sig["emails"])
        github_orgs.extend(sig["github_orgs"])

        priority_keywords = ("about", "team", "founder", "leader", "people", "contact", "privacy", "terms", "grievance")
        for link in sig["internal_links"]:
            if any(kw in link.lower() for kw in priority_keywords):
                candidate_urls.append(link)
    else:
        warnings.append(f"Homepage inaccessible or restricted for {base_url}")

    for path in TARGET_PATHS:
        candidate_urls.append(f"{origin}{path}")

    # 2. Fetch up to 8 subpages (About/Team + Hidden legal/security surfaces)
    for url in candidate_urls:
        if len(pages_checked) >= 9:
            break
        if url in seen_urls:
            continue
        seen_urls.add(url)
        sub_ok, final_sub, sub_body = _fetch_raw_page(url)
        if not sub_ok or not sub_body:
            continue
        pages_checked.append(final_sub)
        sig = extract_surface_signals(sub_body, final_sub, domain)
        collected_signals.append(sig)
        all_emails.extend(sig["emails"])
        for g in sig["github_orgs"]:
            if g not in github_orgs:
                github_orgs.append(g)

    # 3. Developer trail: public GitHub commit emails
    if github_orgs:
        gh_emails = discover_github_emails(github_orgs, domain)
        all_emails.extend(gh_emails)

    # Deduplicate observed company emails
    dedup_emails: list[dict[str, str]] = []
    seen_email_addrs: set[str] = set()
    for e in all_emails:
        addr = e["email"]
        if addr not in seen_email_addrs:
            seen_email_addrs.add(addr)
            dedup_emails.append(e)

    observed_domain_emails = [e["email"] for e in dedup_emails if e["email"].endswith(f"@{domain}")]
    detected_pattern = detect_company_pattern(observed_domain_emails, domain)

    # 4. Extract people via Ollama grounded strictly on collected text
    combined_blocks: list[str] = []
    for sig in collected_signals:
        chunk = f"SOURCE URL: {sig['url']}\nTEXT: {sig['text'][:1800]}"
        if sig.get("structured_text"):
            chunk += f"\nMETADATA: {sig['structured_text'][:1000]}"
        combined_blocks.append(chunk)

    combined_source_text = "\n\n".join(combined_blocks)
    raw_people: list[dict[str, Any]] = []

    if req.use_llm and combined_source_text.strip():
        user_prompt = (
            f"Startup: {req.startup_name} ({domain})\n"
            f"Summary: {req.startup_description}\n\n"
            f"COLLECTED OFFICIAL PAGES:\n{combined_source_text[:10000]}"
        )
        llm_out = active_client.generate_json(
            system_prompt=FOUNDER_SYSTEM_PROMPT,
            user_prompt=user_prompt,
            temperature=0.1,
        )
        if isinstance(llm_out.get("people"), list):
            raw_people = [p for p in llm_out["people"] if isinstance(p, dict)]

    # Grounding check: ensure extracted names actually appear in collected pages
    lower_corpus = combined_source_text.lower()
    founders: list[DiscoveredFounder] = []
    seen_names: set[str] = set()

    for person in raw_people:
        name = str(person.get("name") or "").strip()
        role = str(person.get("role") or "").strip() or "Founder"
        if not name or len(name.split()) < 2:
            continue
        name_key = name.lower()
        if name_key in seen_names:
            continue

        first, last = _name_tokens(name)
        if first not in lower_corpus or (last and last not in lower_corpus):
            warnings.append(f"Filtered ungrounded person '{name}' not found in crawled pages.")
            continue
        seen_names.add(name_key)

        raw_type = str(person.get("contact_type") or "founder").strip().lower()
        contact_type: ContactType = (
            raw_type if raw_type in ("founder", "recruiter", "senior_engineer") else "founder"
        )

        snippet = str(person.get("evidence_snippet") or "").strip()
        src_url = str(person.get("source_url") or base_url).strip() or base_url

        # Independent founder identity confidence
        role_lower = role.lower()
        if any(k in role_lower for k in ("founder", "ceo", "cto", "coo")) and snippet:
            id_status: IdentityStatus = "verified"
            id_conf = 90
        elif snippet:
            id_status = "probable"
            id_conf = 75
        else:
            id_status = "unverified"
            id_conf = 45

        contacts: list[DiscoveredContact] = []
        matched_public = _match_public_email_for_person(name, dedup_emails)
        if matched_public:
            rep = verify_email_address(
                matched_public["email"],
                is_publicly_listed=True,
                matches_company_pattern=True,
                enable_passive_checks=req.enable_passive_checks,
                enable_smtp_probe=req.enable_smtp_probe,
            )
            contacts.append(
                DiscoveredContact(
                    email=rep.email,
                    source_url=matched_public.get("source_url") or src_url,
                    discovery_method=matched_public.get("method") or "official_website_public",
                    verification_status=rep.verification_status,
                    confidence_score=rep.confidence_score,
                    syntax_valid=rep.syntax_valid,
                    mx_valid=rep.mx_valid,
                    check_details=rep.check_details,
                )
            )
        else:
            # Generate top 3 pattern candidates and run 4-layer verification
            for cand_email, matches_pat in generate_pattern_candidates(name, domain, detected_pattern)[:3]:
                rep = verify_email_address(
                    cand_email,
                    is_publicly_listed=False,
                    matches_company_pattern=matches_pat,
                    enable_passive_checks=req.enable_passive_checks,
                    enable_smtp_probe=req.enable_smtp_probe,
                )
                contacts.append(
                    DiscoveredContact(
                        email=rep.email,
                        source_url=src_url,
                        discovery_method=(
                            "cross_employee_pattern_inferred" if matches_pat else "pattern_inferred"
                        ),
                        verification_status=rep.verification_status,
                        confidence_score=rep.confidence_score,
                        syntax_valid=rep.syntax_valid,
                        mx_valid=rep.mx_valid,
                        check_details=rep.check_details,
                    )
                )

        contacts.sort(key=lambda c: c.confidence_score, reverse=True)
        founders.append(
            DiscoveredFounder(
                name=name,
                role=role,
                contact_type=contact_type,
                profile_url=str(person.get("profile_url") or "").strip() or None,
                bio=str(person.get("bio") or "").strip(),
                background={"role": role, "contact_type": contact_type},
                identity_status=id_status,
                identity_confidence=id_conf,
                evidence=[
                    EvidenceRecord(
                        source_url=src_url,
                        claim=f"Identified {name} as {role}",
                        snippet=snippet[:350],
                    )
                ],
                contacts=contacts,
            )
        )

    if not founders:
        warnings.append(
            "No named founders found on robots-permitted public pages; try adding corroborated public links manually."
        )

    return FounderExtractResponse(
        startup_name=req.startup_name,
        domain=domain,
        pages_checked=pages_checked,
        observed_company_emails=observed_domain_emails,
        detected_email_pattern=detected_pattern,
        founders=founders,
        warnings=warnings,
    )