"""Evidence-grounded match explanation generator via local Ollama (qwen2.5:3b)."""

from app.llm.ollama_client import OllamaClient, ollama_client
from app.schemas.matching import MatchExplainRequest, MatchExplainResponse

EXPLAIN_SYSTEM_PROMPT = """You are explaining a pre-computed startup match score for Proofr.
Use ONLY the supplied candidate facts, startup facts, computed score breakdown, and evidence.

Rules:
1. NEVER invent or alter numerical scores. Reference only the computed score and breakdown provided.
2. NEVER invent candidate projects, skills, or startup products.
3. NEVER claim an open job vacancy exists unless hiring_status is explicitly "verified_open".
4. Return valid JSON matching this exact schema:
{
  "explanation": "2-3 sentence factual explanation of why this startup matches the candidate",
  "key_reasons": ["2-3 concise bullet reasons grounded in the matched skills/project/domain"],
  "speculative_note": "short note on hiring status (e.g. 'Verified careers openings found' or 'Speculative outreach — no verified public job listing required')"
}"""


def explain_startup_match(
    req: MatchExplainRequest,
    client: OllamaClient | None = None,
) -> MatchExplainResponse:
    """Generates a grounded explanation for a deterministic match score."""
    active_client = client or ollama_client

    user_prompt = (
        f"Startup: {req.startup_name} (Industry: {req.startup_industry or 'N/A'})\n"
        f"Startup Description: {req.startup_description}\n"
        f"Startup Product: {req.startup_product}\n"
        f"Hiring Status: {req.hiring_status}\n\n"
        f"Candidate Headline: {req.candidate_headline or 'N/A'}\n"
        f"Candidate Skills: {req.candidate_skills[:15]}\n"
        f"Selected Relevant Project: {req.best_project_name or 'None'} — {req.best_project_description[:300]}\n\n"
        f"Computed Overall Score: {req.score}/100\n"
        f"Score Breakdown: Domain={req.score_breakdown.domain}, Skill={req.score_breakdown.skill}, "
        f"Project={req.score_breakdown.project}, Role={req.score_breakdown.role}, "
        f"Experience={req.score_breakdown.experience}, SemanticSim={req.score_breakdown.semantic_similarity}\n"
        f"Evidence Used: {req.evidence_used}\n"
    )

    raw = active_client.generate_json(
        system_prompt=EXPLAIN_SYSTEM_PROMPT,
        user_prompt=user_prompt,
        temperature=0.15,
    )

    reasons = [str(r).strip() for r in (raw.get("key_reasons") or []) if str(r).strip()]
    speculative_note = str(raw.get("speculative_note") or "").strip()
    if req.hiring_status != "verified_open" and (not speculative_note or "open" in speculative_note.lower()):
        speculative_note = "Speculative outreach — no verified public job opening required."

    return MatchExplainResponse(
        explanation=str(raw.get("explanation") or "").strip(),
        key_reasons=reasons,
        speculative_note=speculative_note,
    )
