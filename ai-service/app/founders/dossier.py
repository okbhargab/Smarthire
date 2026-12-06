"""Grounded Founder Dossier and outreach angle synthesis via local Ollama."""

from app.llm.ollama_client import OllamaClient, ollama_client
from app.schemas.founders import DossierRequest, DossierResponse

ANGLE_BY_CONTACT_TYPE = {
    "founder": "Focus on product vision, startup problem solved, and how the candidate's project proves engineering contribution.",
    "recruiter": "Focus on relevant technical skills, project outcomes, preferred role fit, and readiness to contribute.",
    "senior_engineer": "Focus on technical architecture, shared engineering stack, and concrete project trade-offs.",
}

DOSSIER_SYSTEM_PROMPT = """You are writing an evidence-grounded Founder Dossier for Proofr.
Use ONLY the supplied facts. NEVER invent awards, funding rounds, prior companies, or open job postings.

Return valid JSON matching this exact schema:
{
  "background_summary": "2-3 sentence summary grounded strictly in supplied founder bio and evidence",
  "candidate_relevance": "why this candidate's background fits this startup",
  "recommended_project": "name of the single strongest candidate project from the input list",
  "outreach_angle": "1-2 sentence concrete angle tailored to contact_type",
  "what_to_mention": ["2-3 specific grounded talking points"],
  "uncertainties": ["explicit missing facts, e.g. 'No verified public job opening' or 'Limited public founder bio'"]
}"""


def build_founder_dossier(
    req: DossierRequest,
    client: OllamaClient | None = None,
) -> DossierResponse:
    """Generates a grounded dossier and outreach angle tailored to contact_type."""
    active_client = client or ollama_client
    angle_guidance = ANGLE_BY_CONTACT_TYPE.get(req.contact_type, ANGLE_BY_CONTACT_TYPE["founder"])

    user_prompt = (
        f"Contact Type: {req.contact_type} ({angle_guidance})\n"
        f"Person: {req.founder_name} — {req.founder_role}\n"
        f"Public Bio: {req.founder_bio or 'Not available'}\n"
        f"Evidence Claims: {req.evidence_claims}\n\n"
        f"Startup: {req.startup_name}\n"
        f"Description: {req.startup_description}\n"
        f"Product: {req.startup_product}\n"
        f"Technologies: {req.startup_technologies}\n\n"
        f"Candidate Headline: {req.candidate_headline or 'Not provided'}\n"
        f"Candidate Skills: {req.candidate_skills}\n"
        f"Candidate Projects: {req.candidate_projects[:6]}\n"
    )

    raw = active_client.generate_json(
        system_prompt=DOSSIER_SYSTEM_PROMPT,
        user_prompt=user_prompt,
        temperature=0.2,
    )

    what_to_mention = [str(x).strip() for x in (raw.get("what_to_mention") or []) if str(x).strip()]
    uncertainties = [str(x).strip() for x in (raw.get("uncertainties") or []) if str(x).strip()]

    return DossierResponse(
        background_summary=str(raw.get("background_summary") or "").strip(),
        candidate_relevance=str(raw.get("candidate_relevance") or "").strip(),
        recommended_project=str(raw.get("recommended_project") or "").strip(),
        outreach_angle=str(raw.get("outreach_angle") or "").strip(),
        what_to_mention=what_to_mention,
        uncertainties=uncertainties,
    )