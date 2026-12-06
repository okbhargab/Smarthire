"""Phase 3 tests for domain normalization, robots.txt compliance, and HTML parsing."""

from app.crawling.fetcher import (
    fetch_permitted_page,
    normalize_company_name,
    normalize_domain,
    parse_html_content,
)
from app.crawling.robots import RobotsChecker


def test_normalize_domain_and_company_name():
    assert normalize_domain("https://www.Razorpay.com/about/") == "razorpay.com"
    assert normalize_domain("zeptonow.com") == "zeptonow.com"
    assert normalize_company_name("Acme AI Technologies Pvt. Ltd.") == "acme ai"


def test_parse_html_extracts_title_meta_and_internal_links():
    html = """
    <html>
      <head>
        <title>Khatabook - Digital Ledger</title>
        <meta name="description" content="Helping Indian MSMEs manage credit digitally." />
      </head>
      <body>
        <main><p>Khatabook builds mobile bookkeeping tools for small businesses across India.</p></main>
        <a href="/about">About</a>
        <a href="https://khatabook.com/careers">Careers</a>
        <a href="https://external.com/other">External</a>
      </body>
    </html>
    """
    parsed = parse_html_content(html, "https://khatabook.com")
    assert parsed["title"] == "Khatabook - Digital Ledger"
    assert "Indian MSMEs" in parsed["meta_description"]
    assert "https://khatabook.com/about" in parsed["internal_links"]
    assert "https://khatabook.com/careers" in parsed["internal_links"]
    assert all("external.com" not in link for link in parsed["internal_links"])


def test_fetch_permitted_page_respects_robots_disallow():
    class DisallowAllChecker(RobotsChecker):
        def can_fetch(self, url: str) -> bool:
            return False

    result = fetch_permitted_page("https://example.in/private", checker=DisallowAllChecker())
    assert result.robots_allowed is False
    assert result.accessible is False
    assert "robots.txt" in result.error