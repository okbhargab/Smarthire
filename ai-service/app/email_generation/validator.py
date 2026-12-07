"""Deterministic validation for generated cold emails (word count, facts, no invented openings)."""

import re

from app.schemas.email import EmailValidateRequest, EmailValidationReport

JOB_CLAIM_PATTERNS = (
    r"\bopen\s+(?:position|role|vacancy|opening)s?\b",
    r"\bjob\s+(?:opening|posting|listing)s?\b",
    r"\bposted\s+(?:role|position|internship|job)\b",
    r"\bapplying\s+for\s+(?:your|the)\s+(?:open|posted)\b",
)

FUNDING_CLAIM_PATTERNS = (
    r"\bseries\s+[a-f]\b",
    r"\bseed\s+(?:round|funding)\b",
    r"\bpre-seed\b",
    r"\brecent\s+funding\b",
    r"\braised\s+\$\d+",
)

GENERIC_CLICHE_PATTERNS = (
    r"\bi hope this email finds you well\b",
    r"\bi am impressed by your company and would love to explore\b",
    r"\bto whom it may concern\b",
)


def count_words(text: str) -> int:
    return len(re.findall(r"\S+", (text or "").strip()))


def validate_email_draft(req: EmailValidateRequest) -> EmailValidationReport:
    """Validates length, factual grounding, and forbidden unverified claims."""
    errors: list[str] = []
    warnings: list[str] = []

    subject = (req.subject or "").strip()
    body = (req.body or "").strip()
    body_lower = body.lower()
    words = count_words(body)
    in_target_range = 100 <= words <= 150

    if not subject:
        errors.append("Email subject cannot be empty.")
    if words < 60:
        errors.append(f"Email body is too short ({words} words; target is 100-150 words).")
    elif words > 185:
        errors.append(f"Email body is too long ({words} words; target is 100-150 words).")
    elif not in_target_range:
        warnings.append(f"Word count is {words} (ideal target is 100-150 words).")

    # Check recipient & startup grounding
    first_name = (req.founder_name or "").strip().split()[0].lower() if req.founder_name.strip() else ""
    if first_name and first_name not in body_lower:
        warnings.append(f"Recipient name '{req.founder_name}' is not referenced in greeting/body.")

    if req.startup_name.strip() and req.startup_name.strip().lower() not in f"{subject} {body}".lower():
        warnings.append(f"Startup name '{req.startup_name}' is missing from subject/body.")

    # Check unverified job opening claims
    job_opening_mentioned = any(re.search(pat, body_lower) for pat in JOB_CLAIM_PATTERNS)
    if job_opening_mentioned and req.hiring_status != "verified_open":
        errors.append(
            "Draft claims an open job posting exists, but hiring_status is not 'verified_open'."
        )

    # Check ungrounded funding claims
    grounding_corpus = f"{req.startup_description} {' '.join(req.evidence_claims)}".lower()
    for pat in FUNDING_CLAIM_PATTERNS:
        match = re.search(pat, body_lower)
        if match and not re.search(pat, grounding_corpus):
            errors.append(
                f"Draft mentions funding detail ('{match.group(0)}') not supported by verified startup evidence."
            )

    # Check generic clichés
    for pat in GENERIC_CLICHE_PATTERNS:
        if re.search(pat, body_lower):
            warnings.append("Draft uses a generic cold-email cliché; consider tightening the hook.")
            break

    # Check selected project grounding vs accidental project reuse
    if req.selected_project_name.strip():
        proj_tokens = [
            t.lower()
            for t in re.split(r"[:\-\s]+", req.selected_project_name.strip())
            if len(t) >= 4
        ]
        if proj_tokens and not any(tok in body_lower for tok in proj_tokens):
            warnings.append(
                f"Selected relevant project '{req.selected_project_name}' is not clearly referenced."
            )

    for other in req.other_project_names:
        clean_other = other.strip()
        if not clean_other or clean_other.lower() == req.selected_project_name.strip().lower():
            continue
        short_key = clean_other.split(":")[0].strip().lower()
        if len(short_key) >= 5 and short_key in f"{subject} {body}".lower():
            errors.append(f"Draft mentions non-selected project '{clean_other}'.")

    return EmailValidationReport(
        valid=len(errors) == 0,
        word_count=words,
        in_target_range=in_target_range,
        job_opening_mentioned=job_opening_mentioned,
        warnings=warnings,
        errors=errors,
    )
