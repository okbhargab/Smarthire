"""HTTP page fetcher using Requests, BeautifulSoup, and Trafilatura."""

from dataclasses import dataclass, field
import re
from urllib.parse import urljoin, urlparse

from bs4 import BeautifulSoup
import requests
import trafilatura

from app.crawling.robots import USER_AGENT, RobotsChecker, robots_checker


LEGAL_SUFFIXES_RE = re.compile(
    r"\b(private limited|pvt\.?\s*ltd\.?|limited|ltd\.?|inc\.?|llp|llc|technologies|labs|solutions)\b",
    flags=re.IGNORECASE,
)


def ensure_http_url(raw_url: str) -> str:
    cleaned = (raw_url or "").strip()
    if not cleaned:
        return ""
    if not cleaned.startswith(("http://", "https://")):
        return f"https://{cleaned}"
    return cleaned


def normalize_domain(raw_url: str) -> str:
    """Extracts lowercase root host without www. or path."""
    url = ensure_http_url(raw_url)
    parsed = urlparse(url)
    host = (parsed.hostname or "").lower().strip(".")
    if host.startswith("www."):
        host = host[4:]
    return host


def normalize_company_name(name: str) -> str:
    """Normalizes startup names for duplicate detection."""
    cleaned = LEGAL_SUFFIXES_RE.sub("", name or "")
    cleaned = re.sub(r"[^a-zA-Z0-9\s]", " ", cleaned)
    return re.sub(r"\s+", " ", cleaned).strip().lower()


@dataclass
class FetchedPage:
    url: str
    final_url: str
    status_code: int | None
    robots_allowed: bool
    accessible: bool
    title: str = ""
    meta_description: str = ""
    text: str = ""
    internal_links: list[str] = field(default_factory=list)
    error: str = ""


def parse_html_content(html: str, base_url: str) -> dict[str, object]:
    """Extracts title, meta description, readable text, and same-domain links from HTML."""
    soup = BeautifulSoup(html, "html.parser")
    title = soup.title.get_text(" ", strip=True) if soup.title else ""

    meta_desc = ""
    meta_tag = soup.find("meta", attrs={"name": re.compile(r"^description$", re.I)})
    if meta_tag and meta_tag.get("content"):
        meta_desc = str(meta_tag["content"]).strip()

    extracted_text = trafilatura.extract(html, include_comments=False, include_tables=False) or ""
    if not extracted_text:
        for tag in soup(["script", "style", "noscript"]):
            tag.decompose()
        extracted_text = soup.get_text(" ", strip=True)

    base_domain = normalize_domain(base_url)
    seen_links: set[str] = set()
    internal_links: list[str] = []
    for anchor in soup.find_all("a", href=True):
        href = str(anchor["href"]).strip()
        if not href or href.startswith(("#", "mailto:", "tel:", "javascript:")):
            continue
        absolute = urljoin(base_url, href).split("#")[0]
        if normalize_domain(absolute) == base_domain and absolute not in seen_links:
            seen_links.add(absolute)
            internal_links.append(absolute)

    return {
        "title": title,
        "meta_description": meta_desc,
        "text": re.sub(r"\s+", " ", extracted_text).strip(),
        "internal_links": internal_links,
    }


def fetch_permitted_page(
    raw_url: str,
    checker: RobotsChecker | None = None,
    timeout: float = 8.0,
) -> FetchedPage:
    """Checks robots.txt and fetches a public web page safely."""
    url = ensure_http_url(raw_url)
    active_checker = checker or robots_checker

    if not url:
        return FetchedPage(
            url="",
            final_url="",
            status_code=None,
            robots_allowed=False,
            accessible=False,
            error="Empty URL",
        )

    if not active_checker.can_fetch(url):
        return FetchedPage(
            url=url,
            final_url=url,
            status_code=None,
            robots_allowed=False,
            accessible=False,
            error="Disallowed by robots.txt",
        )

    try:
        resp = requests.get(
            url,
            headers={"User-Agent": USER_AGENT, "Accept": "text/html,application/xhtml+xml"},
            timeout=timeout,
            allow_redirects=True,
        )
        if resp.status_code >= 400:
            return FetchedPage(
                url=url,
                final_url=resp.url,
                status_code=resp.status_code,
                robots_allowed=True,
                accessible=False,
                error=f"HTTP {resp.status_code}",
            )

        content_type = (resp.headers.get("Content-Type") or "").lower()
        if "html" not in content_type and "text" not in content_type and content_type:
            return FetchedPage(
                url=url,
                final_url=resp.url,
                status_code=resp.status_code,
                robots_allowed=True,
                accessible=True,
                error=f"Non-HTML content-type: {content_type}",
            )

        parsed = parse_html_content(resp.text, resp.url)
        return FetchedPage(
            url=url,
            final_url=resp.url,
            status_code=resp.status_code,
            robots_allowed=True,
            accessible=True,
            title=str(parsed["title"]),
            meta_description=str(parsed["meta_description"]),
            text=str(parsed["text"]),
            internal_links=list(parsed["internal_links"]),
        )
    except requests.RequestException as exc:
        return FetchedPage(
            url=url,
            final_url=url,
            status_code=None,
            robots_allowed=True,
            accessible=False,
            error=str(exc),
        )