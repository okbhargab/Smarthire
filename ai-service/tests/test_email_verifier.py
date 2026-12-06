"""Phase 4 tests for 4-layer email verification and honest confidence scoring."""

from app.validators import email_verifier


def test_invalid_syntax_rejected():
    report = email_verifier.verify_email_address("not-an-email")
    assert report.syntax_valid is False
    assert report.verification_status == "unverified"
    assert report.confidence_score == 0


def test_passive_gravatar_confirms_pattern_candidate(monkeypatch):
    monkeypatch.setattr(
        email_verifier,
        "inspect_domain_dns",
        lambda _d: {
            "mx_valid": True,
            "mx_hosts": ["aspmx.l.google.com"],
            "mail_provider": "Google Workspace",
            "spf_present": True,
            "dmarc_present": True,
        },
    )
    monkeypatch.setattr(email_verifier, "check_gravatar_exists", lambda _e: True)
    monkeypatch.setattr(email_verifier, "check_openpgp_exists", lambda _e: False)
    monkeypatch.setattr(
        email_verifier,
        "probe_smtp_mailbox",
        lambda _e, _mx: {"smtp_status": "port_25_blocked", "is_catch_all": None},
    )

    report = email_verifier.verify_email_address(
        "founder@startup.in",
        matches_company_pattern=True,
    )
    assert report.mx_valid is True
    assert report.mail_provider == "Google Workspace"
    assert report.gravatar_hit is True
    assert report.verification_status == "pattern_confirmed_passive"
    assert report.confidence_score >= 80


def test_catch_all_domain_marked_honestly(monkeypatch):
    monkeypatch.setattr(
        email_verifier,
        "inspect_domain_dns",
        lambda _d: {
            "mx_valid": True,
            "mx_hosts": ["mx.zoho.in"],
            "mail_provider": "Zoho Mail",
            "spf_present": True,
            "dmarc_present": False,
        },
    )
    monkeypatch.setattr(email_verifier, "check_gravatar_exists", lambda _e: False)
    monkeypatch.setattr(email_verifier, "check_openpgp_exists", lambda _e: False)
    monkeypatch.setattr(
        email_verifier,
        "probe_smtp_mailbox",
        lambda _e, _mx: {"smtp_status": "catch_all", "is_catch_all": True},
    )

    report = email_verifier.verify_email_address(
        "founder@startup.in",
        matches_company_pattern=True,
    )
    assert report.verification_status == "smtp_catch_all_candidate"
    assert report.is_catch_all is True
    assert report.confidence_score < 70


def test_non_catch_all_smtp_250_confirmed(monkeypatch):
    monkeypatch.setattr(
        email_verifier,
        "inspect_domain_dns",
        lambda _d: {
            "mx_valid": True,
            "mx_hosts": ["mail.startup.in"],
            "mail_provider": "Custom MX",
            "spf_present": True,
            "dmarc_present": True,
        },
    )
    monkeypatch.setattr(email_verifier, "check_gravatar_exists", lambda _e: False)
    monkeypatch.setattr(email_verifier, "check_openpgp_exists", lambda _e: False)
    monkeypatch.setattr(
        email_verifier,
        "probe_smtp_mailbox",
        lambda _e, _mx: {"smtp_status": "mailbox_confirmed", "is_catch_all": False},
    )

    report = email_verifier.verify_email_address("ceo@startup.in")
    assert report.verification_status == "smtp_mailbox_confirmed"
    assert report.confidence_score >= 85