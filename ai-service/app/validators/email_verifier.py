"""4-layer email verification: Syntax -> DNS/MX/SPF/DMARC -> Passive (Gravatar/OpenPGP) -> Catch-all-aware SMTP."""

from dataclasses import dataclass, field
import hashlib
import logging
import smtplib
import socket
from typing import Any

import dns.exception
import dns.resolver
from email_validator import EmailNotValidError, validate_email
import requests

from app.schemas.founders import EmailVerificationStatus

logger = logging.getLogger(__name__)


@dataclass
class VerificationReport:
    email: str
    syntax_valid: bool
    mx_valid: bool
    mx_hosts: list[str] = field(default_factory=list)
    mail_provider: str = "Unknown"
    spf_present: bool = False
    dmarc_present: bool = False
    gravatar_hit: bool = False
    openpgp_hit: bool = False
    smtp_status: str = "not_checked"
    is_catch_all: bool | None = None
    verification_status: EmailVerificationStatus = "unverified"
    confidence_score: int = 0
    check_details: dict[str, Any] = field(default_factory=dict)


def identify_mail_provider(mx_hosts: list[str]) -> str:
    joined = " ".join(mx_hosts).lower()
    if "google.com" in joined or "googlemail.com" in joined or "smtp.google.com" in joined:
        return "Google Workspace"
    if "outlook.com" in joined or "protection.outlook.com" in joined:
        return "Microsoft 365"
    if "zoho" in joined:
        return "Zoho Mail"
    if "amazonses.com" in joined:
        return "Amazon SES"
    if "protonmail.ch" in joined or "proton.ch" in joined:
        return "Proton Mail"
    if "yahoodns.net" in joined:
        return "Yahoo Mail"
    if "mxroute" in joined or "improvmx" in joined or "mailgun" in joined:
        return "Transactional/Forwarder"
    return "Custom MX" if mx_hosts else "None"


def inspect_domain_dns(domain: str, timeout: float = 4.0) -> dict[str, Any]:
    """Looks up MX, SPF, and DMARC records via dnspython."""
    resolver = dns.resolver.Resolver()
    resolver.lifetime = timeout

    mx_hosts: list[str] = []
    try:
        answers = resolver.resolve(domain, "MX")
        sorted_mx = sorted(answers, key=lambda r: int(r.preference))
        mx_hosts = [str(r.exchange).rstrip(".").lower() for r in sorted_mx if str(r.exchange).strip(".")]
    except (dns.exception.DNSException, Exception):
        mx_hosts = []

    spf_present = False
    try:
        txt_answers = resolver.resolve(domain, "TXT")
        for r in txt_answers:
            if "v=spf1" in str(r).lower():
                spf_present = True
                break
    except (dns.exception.DNSException, Exception):
        pass

    dmarc_present = False
    try:
        dmarc_answers = resolver.resolve(f"_dmarc.{domain}", "TXT")
        for r in dmarc_answers:
            if "v=dmarc1" in str(r).lower():
                dmarc_present = True
                break
    except (dns.exception.DNSException, Exception):
        pass

    return {
        "mx_valid": len(mx_hosts) > 0,
        "mx_hosts": mx_hosts,
        "mail_provider": identify_mail_provider(mx_hosts),
        "spf_present": spf_present,
        "dmarc_present": dmarc_present,
    }


def check_gravatar_exists(email: str, timeout: float = 3.0) -> bool:
    """Checks if a Gravatar profile image exists for MD5(email) without sending any email."""
    digest = hashlib.md5(email.strip().lower().encode("utf-8")).hexdigest()
    url = f"https://www.gravatar.com/avatar/{digest}?d=404"
    try:
        resp = requests.get(url, timeout=timeout)
        return resp.status_code == 200
    except requests.RequestException:
        return False


def check_openpgp_exists(email: str, timeout: float = 3.0) -> bool:
    """Checks keys.openpgp.org for a published PGP key tied to this email."""
    url = f"https://keys.openpgp.org/vks/v1/by-email/{email.strip().lower()}"
    try:
        resp = requests.get(url, timeout=timeout)
        return resp.status_code == 200
    except requests.RequestException:
        return False


def probe_smtp_mailbox(email: str, mx_host: str, timeout: float = 4.0) -> dict[str, Any]:
    """
    Runs a catch-all-aware SMTP RCPT TO check without sending DATA.
    Detects port-25 blocks cleanly as 'port_25_blocked'.
    """
    domain = email.split("@", 1)[1]
    fake_probe = f"proofr-nonexistent-9x7q2m@{domain}"

    try:
        with smtplib.SMTP(mx_host, 25, timeout=timeout) as server:
            server.ehlo_or_helo_if_needed()
            mail_code, _ = server.mail("verify@proofr.local")
            if mail_code >= 400:
                return {"smtp_status": "smtp_inconclusive", "is_catch_all": None}

            fake_code, _ = server.rcpt(fake_probe)
            if fake_code == 250:
                return {"smtp_status": "catch_all", "is_catch_all": True}

            target_code, target_msg = server.rcpt(email)
            if target_code == 250:
                return {"smtp_status": "mailbox_confirmed", "is_catch_all": False}
            if target_code in (550, 551, 553):
                return {
                    "smtp_status": "mailbox_rejected",
                    "is_catch_all": False,
                    "detail": str(target_msg),
                }
            return {"smtp_status": "smtp_inconclusive", "is_catch_all": False}
    except (socket.timeout, TimeoutError, ConnectionRefusedError, OSError):
        return {"smtp_status": "port_25_blocked", "is_catch_all": None}
    except smtplib.SMTPException as exc:
        return {"smtp_status": "smtp_inconclusive", "is_catch_all": None, "detail": str(exc)}


def verify_email_address(
    raw_email: str,
    *,
    is_publicly_listed: bool = False,
    matches_company_pattern: bool = False,
    enable_passive_checks: bool = True,
    enable_smtp_probe: bool = True,
) -> VerificationReport:
    """Runs all 4 verification layers and returns an honest confidence status & score."""
    cleaned = raw_email.strip().lower()
    try:
        validated = validate_email(cleaned, check_deliverability=False)
        normalized_email = validated.normalized.lower()
        domain = validated.domain.lower()
    except EmailNotValidError as exc:
        return VerificationReport(
            email=cleaned,
            syntax_valid=False,
            mx_valid=False,
            verification_status="unverified",
            confidence_score=0,
            check_details={"syntax_error": str(exc)},
        )

    dns_info = inspect_domain_dns(domain)
    mx_valid = bool(dns_info["mx_valid"])
    mx_hosts = list(dns_info["mx_hosts"])

    if not mx_valid:
        status: EmailVerificationStatus = "publicly_listed" if is_publicly_listed else "syntax_valid"
        score = 40 if is_publicly_listed else 15
        return VerificationReport(
            email=normalized_email,
            syntax_valid=True,
            mx_valid=False,
            mail_provider="None",
            spf_present=bool(dns_info["spf_present"]),
            dmarc_present=bool(dns_info["dmarc_present"]),
            verification_status=status,
            confidence_score=score,
            check_details={**dns_info, "is_publicly_listed": is_publicly_listed},
        )

    gravatar_hit = check_gravatar_exists(normalized_email) if enable_passive_checks else False
    openpgp_hit = check_openpgp_exists(normalized_email) if enable_passive_checks else False

    smtp_result: dict[str, Any] = {"smtp_status": "skipped", "is_catch_all": None}
    if enable_smtp_probe and mx_hosts:
        smtp_result = probe_smtp_mailbox(normalized_email, mx_hosts[0])

    smtp_status = str(smtp_result.get("smtp_status", "not_checked"))
    is_catch_all = smtp_result.get("is_catch_all")

    # Compute honest status and 0-100 confidence score
    if is_publicly_listed:
        status = "publicly_listed"
        score = 82
        if gravatar_hit or openpgp_hit:
            score += 8
        if smtp_status == "mailbox_confirmed":
            score += 8
        elif smtp_status == "mailbox_rejected":
            status = "conflicting"
            score = 30
    elif smtp_status == "mailbox_rejected" and is_catch_all is False:
        status = "conflicting"
        score = 15
    elif smtp_status == "mailbox_confirmed":
        status = "smtp_mailbox_confirmed"
        score = 90 if matches_company_pattern else 85
    elif gravatar_hit or openpgp_hit:
        status = "pattern_confirmed_passive"
        score = 84 if matches_company_pattern else 76
    elif smtp_status == "catch_all":
        status = "smtp_catch_all_candidate"
        score = 62 if matches_company_pattern else 45
    elif matches_company_pattern:
        status = "pattern_inferred_unverified"
        score = 55
    else:
        status = "domain_valid"
        score = 35

    score = max(0, min(100, score))

    details = {
        "mail_provider": dns_info["mail_provider"],
        "mx_hosts": mx_hosts[:3],
        "spf_present": dns_info["spf_present"],
        "dmarc_present": dns_info["dmarc_present"],
        "gravatar_hit": gravatar_hit,
        "openpgp_hit": openpgp_hit,
        "smtp_status": smtp_status,
        "is_catch_all": is_catch_all,
        "matches_company_pattern": matches_company_pattern,
        "is_publicly_listed": is_publicly_listed,
    }

    return VerificationReport(
        email=normalized_email,
        syntax_valid=True,
        mx_valid=True,
        mx_hosts=mx_hosts,
        mail_provider=str(dns_info["mail_provider"]),
        spf_present=bool(dns_info["spf_present"]),
        dmarc_present=bool(dns_info["dmarc_present"]),
        gravatar_hit=gravatar_hit,
        openpgp_hit=openpgp_hit,
        smtp_status=smtp_status,
        is_catch_all=is_catch_all,
        verification_status=status,
        confidence_score=score,
        check_details=details,
    )