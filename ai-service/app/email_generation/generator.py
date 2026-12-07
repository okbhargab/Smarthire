"""Evidence-grounded personalised cold email generator via local Ollama (qwen2.5:3b)."""

from typing import Any

from app.email_generation.validator import validate_email_draft
from app.llm.ollama_client import OllamaClient, ollama_client
from app.schemas.email import (
    EmailExplanation,
    EmailGenerateRequest,
    EmailGenerateResponse,
    EmailValidateRequest,
)

CONTACT_TYPE_INSTRUCTIONS = {
    "founder": "Recipient is a Founder/Executive. Focus on their product/problem solved and how the candidate's selected project proves direct engineering contribution.",
    "recruiter": "Recipient is a Recruiter/Talent Lead. Focus on relevant technical skills, measurable project impact, role alignment, and availability.",
    "senior_engineer": "Recipient is a Senior/Lead Engineer. Focus on concrete architecture, shared technology stack, and engineering trade-offs from the selected project.",
}

PURPOSE_INSTRUCTIONS = {
    "cold_outreach": "Ask concisely about potential engineering/internship opportunities to contribute.",
    "referral": "Ask respectfully for a brief referral or pointer to the right team member.",
    "coffee_chat": "Ask for a short 15-minute chat to learn about their engineering work.",
}

EMAIL_SYSTEM_PROMPT = """You write concise, evidence-grounded cold outreach emails for Proofr.
Use ONLY the approved facts provided below.

Strict Rules:
1. NEVER confuse who built what:
   - The SENDER (Candidate) built the Selected Project ("I built...", "While building...").
   - The RECIPIENT (Founder/Contact) works at the Startup ("your work at <Startup>...").
   - NEVER write the literal words "Selected Project" or attribute the candidate's project to the founder.
2. NEVER mention any project listed under FORBIDDEN PROJECTS in either the subject or body.
3. Always mention the Startup Name explicitly in the opening_hook or subject.
4. NEVER invent funding rounds, company metrics, prior jobs, or candidate achievements.
5. NEVER claim an open job vacancy exists unless hiring_status is explicitly "verified_open".
6. NEVER use clichés like "I hope this email finds you well" or "I am impressed by your company".
7. Return valid JSON with separate paragraph fields (total ~110-140 words across all paragraphs):
{
  "subject": "Specific concise subject line referencing Startup + topic (5-10 words)",
  "greeting": "Hi <First Name>,",
  "opening_hook": "25-35 words connecting directly to Startup Name and its specific product/problem (no clichés).",
  "project_pitch": "45-55 words describing what I built in the Selected Project, the tech stack, and concrete engineering result.",
  "contribution_cta": "30-40 words connecting my skills to their engineering team + 1 polite call-to-action sentence.",
  "signoff": "Best regards,\\n<Candidate Name>",
  "founder_fact_used": "1 short phrase describing the exact founder/role fact used",
  "startup_fact_used": "1 short phrase describing the exact startup fact used"
}"""


def _assemble_body(raw: dict[str, Any], req: EmailGenerateRequest) -> str:
    """Builds cleanly formatted multi-paragraph email text from structured JSON fields."""
    if raw.get("opening_hook") or raw.get("project_pitch") or raw.get("contribution_cta"):
        first_name = req.founder_name.strip().split()[0] if req.founder_name.strip() else "there"
        greeting = str(raw.get("greeting") or f"Hi {first_name},").strip()
        hook = str(raw.get("opening_hook") or "").strip()
        pitch = str(raw.get("project_pitch") or "").strip()
        cta = str(raw.get("contribution_cta") or "").strip()
        signoff = str(raw.get("signoff") or f"Best regards,\n{req.candidate_name}").strip()
        signoff = signoff.replace("\\n", "\n")
        parts = [p for p in (greeting, hook, pitch, cta, signoff) if p]
        return "\n\n".join(parts)
    return str(raw.get("body") or "").strip()


def _build_user_prompt(req: EmailGenerateRequest, revision_note: str = "") -> str:
    contact_guide = CONTACT_TYPE_INSTRUCTIONS.get(req.contact_type, CONTACT_TYPE_INSTRUCTIONS["founder"])
    purpose_guide = PURPOSE_INSTRUCTIONS.get(req.outreach_purpose, PURPOSE_INSTRUCTIONS["cold_outreach"])

    hiring_rule = (
        "Verified careers openings exist; you may reference their open roles."
        if req.hiring_status == "verified_open"
        else "NO verified public job posting exists; treat this strictly as exploratory/speculative outreach and do NOT mention job openings."
    )

    forbidden = [p for p in req.other_project_names if p.strip()]
    prompt = (
        f"CONTACT GUIDANCE: {contact_guide}\n"
        f"PURPOSE GUIDANCE: {purpose_guide}\n"
        f"HIRING RULE: {hiring_rule}\n\n"
        f"APPROVED FACTS:\n"
        f"- Recipient: {req.founder_name} ({req.founder_role})\n"
        f"- Recipient Bio: {req.founder_bio or 'Not available'}\n"
        f"- Startup: {req.startup_name} ({req.startup_industry or 'Startup'})\n"
        f"- Startup Product/Description: {req.startup_product or req.startup_description}\n"
        f"- Recommended Outreach Angle: {req.outreach_angle or 'Connect candidate project to startup product'}\n"
        f"- Candidate Name: {req.candidate_name}\n"
        f"- Candidate Headline: {req.candidate_headline or 'Software Engineering Candidate'}\n"
        f"- Relevant Candidate Skills: {', '.join(req.candidate_skills[:8])}\n"
        f"- ONLY Allowed Project to Mention: {req.selected_project_name or 'None'}\n"
        f"- Project Summary: {req.selected_project_description[:400]}\n"
        f"- Project Tech: {', '.join(req.selected_project_technologies[:6])}\n"
        f"- FORBIDDEN PROJECTS (do NOT mention anywhere in subject or body): {forbidden}\n"
        f"- Supporting Evidence: {req.evidence_claims[:5]}\n"
    )
    if revision_note:
        prompt += f"\nREVISION REQUIRED:\n{revision_note}\n"
    return prompt


def generate_personalised_email(
    req: EmailGenerateRequest,
    client: OllamaClient | None = None,
) -> EmailGenerateResponse:
    """Generates a cleanly formatted 100-150 word email draft and runs claim validation."""
    active_client = client or ollama_client

    raw = active_client.generate_json(
        system_prompt=EMAIL_SYSTEM_PROMPT,
        user_prompt=_build_user_prompt(req),
        temperature=0.25,
    )

    subject = str(raw.get("subject") or "").strip()
    body = _assemble_body(raw, req)
    founder_fact = str(raw.get("founder_fact_used") or f"{req.founder_name} ({req.founder_role})").strip()
    startup_fact = str(raw.get("startup_fact_used") or req.startup_name).strip()

    validation = validate_email_draft(
        EmailValidateRequest(
            subject=subject,
            body=body,
            founder_name=req.founder_name,
            founder_role=req.founder_role,
            startup_name=req.startup_name,
            startup_description=f"{req.startup_description} {req.startup_product}",
            hiring_status=req.hiring_status,
            selected_project_name=req.selected_project_name,
            other_project_names=req.other_project_names,
            evidence_claims=req.evidence_claims,
        )
    )

    if (
        not validation.valid
        or validation.word_count < 95
        or validation.word_count > 155
        or len(validation.warnings) > 0
    ):
        issues = validation.errors + validation.warnings + [
            f"Current body has {validation.word_count} words; rewrite the JSON paragraphs so total body is 110-140 words, includes '{req.startup_name}', has no clichés, and mentions ONLY '{req.selected_project_name}' (never any forbidden project)."
        ]
        revised = active_client.generate_json(
            system_prompt=EMAIL_SYSTEM_PROMPT,
            user_prompt=_build_user_prompt(
                req,
                revision_note=f"Previous draft had issues: {'; '.join(issues)}. Previous subject: {subject}\nPrevious body:\n{body}",
            ),
            temperature=0.15,
        )
        subject = str(revised.get("subject") or subject).strip()
        body = _assemble_body(revised, req) or body
        founder_fact = str(revised.get("founder_fact_used") or founder_fact).strip()
        startup_fact = str(revised.get("startup_fact_used") or startup_fact).strip()

        validation = validate_email_draft(
            EmailValidateRequest(
                subject=subject,
                body=body,
                founder_name=req.founder_name,
                founder_role=req.founder_role,
                startup_name=req.startup_name,
                startup_description=f"{req.startup_description} {req.startup_product}",
                hiring_status=req.hiring_status,
                selected_project_name=req.selected_project_name,
                other_project_names=req.other_project_names,
                evidence_claims=req.evidence_claims,
            )
        )

    explanation = EmailExplanation(
        selected_project=req.selected_project_name,
        outreach_angle=req.outreach_angle or f"{req.contact_type} {req.outreach_purpose}",
        contact_type=req.contact_type,
        outreach_purpose=req.outreach_purpose,
        founder_fact_used=founder_fact,
        startup_fact_used=startup_fact,
        job_opening_mentioned=validation.job_opening_mentioned,
    )

    return EmailGenerateResponse(
        subject=subject,
        body=body,
        explanation=explanation,
        validation=validation,
    )
