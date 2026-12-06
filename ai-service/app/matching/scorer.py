"""Deterministic + semantic startup-first matching scorer (LLM never invents scores)."""

import math
import re

from app.llm.ollama_client import OllamaClient, ollama_client
from app.resume.parser import normalize_skill_list
from app.schemas.matching import (
    CandidateMatchInput,
    CandidateProjectInput,
    MatchScoreRequest,
    MatchScoreResponse,
    ScoreBreakdown,
    StartupMatchInput,
    StartupScoreResult,
)

STOPWORDS = {
    "and",
    "the",
    "for",
    "with",
    "from",
    "into",
    "that",
    "this",
    "using",
    "built",
    "build",
    "india",
    "indian",
    "platform",
    "system",
    "systems",
    "solutions",
    "company",
    "startup",
}


def cosine_similarity(vec_a: list[float], vec_b: list[float]) -> float:
    if not vec_a or not vec_b or len(vec_a) != len(vec_b):
        return 0.0
    dot = sum(a * b for a, b in zip(vec_a, vec_b))
    norm_a = math.sqrt(sum(a * a for a in vec_a))
    norm_b = math.sqrt(sum(b * b for b in vec_b))
    if norm_a == 0.0 or norm_b == 0.0:
        return 0.0
    return max(-1.0, min(1.0, dot / (norm_a * norm_b)))


def _keywords(text: str) -> set[str]:
    tokens = re.findall(r"[a-zA-Z0-9+#.]{2,}", (text or "").lower())
    return {t for t in tokens if t not in STOPWORDS}


def _candidate_profile_text(c: CandidateMatchInput) -> str:
    parts = [
        c.headline,
        " ".join(c.interests + c.inferred_interests),
        " ".join(c.preferred_roles),
        " ".join(c.skills + c.demonstrated_skills + c.technologies),
        " ".join(f"{p.name} {p.description}" for p in c.projects[:5]),
    ]
    return " | ".join(p for p in parts if p).strip() or "software candidate"


def _project_text(p: CandidateProjectInput) -> str:
    return f"{p.name}. {p.description}. Technologies: {', '.join(p.technologies)}".strip()


def _startup_text(s: StartupMatchInput) -> str:
    return " | ".join(
        part
        for part in [s.name, s.industry, s.description, s.product, s.problem_solved, " ".join(s.technologies)]
        if part
    ).strip() or s.name


def _ensure_embeddings(
    req: MatchScoreRequest,
    client: OllamaClient,
) -> tuple[list[float], dict[int, list[float]], dict[str, list[float]]]:
    """Batch-computes any missing candidate, project, and startup embeddings in one Ollama call."""
    pending_texts: list[str] = []
    targets: list[tuple[str, str | int]] = []

    cand_vec = req.candidate.embedding
    if not cand_vec:
        targets.append(("candidate", 0))
        pending_texts.append(_candidate_profile_text(req.candidate))

    proj_vecs: dict[int, list[float]] = {}
    for idx, proj in enumerate(req.candidate.projects):
        if proj.embedding:
            proj_vecs[idx] = proj.embedding
        else:
            targets.append(("project", idx))
            pending_texts.append(_project_text(proj))

    startup_vecs: dict[str, list[float]] = {}
    for st in req.startups:
        if st.embedding:
            startup_vecs[st.id] = st.embedding
        else:
            targets.append(("startup", st.id))
            pending_texts.append(_startup_text(st))

    if pending_texts:
        computed = client.embed_texts(pending_texts)
        for (kind, key), vec in zip(targets, computed):
            if kind == "candidate":
                cand_vec = vec
            elif kind == "project":
                proj_vecs[int(key)] = vec
            elif kind == "startup":
                startup_vecs[str(key)] = vec

    return cand_vec or [], proj_vecs, startup_vecs


def score_startups_for_candidate(
    req: MatchScoreRequest,
    client: OllamaClient | None = None,
) -> MatchScoreResponse:
    """Ranks startups deterministically using rule overlap + nomic-embed-text similarity."""
    active_client = client or ollama_client
    cand_vec, proj_vecs, startup_vecs = _ensure_embeddings(req, active_client)

    cand_skills_norm = normalize_skill_list(
        req.candidate.skills + req.candidate.demonstrated_skills + req.candidate.technologies
    )
    cand_skill_map = {s.lower(): s for s in cand_skills_norm}

    cand_domain_kw = _keywords(
        " ".join(req.candidate.interests + req.candidate.inferred_interests + [req.candidate.headline])
    )
    cand_role_kw = _keywords(" ".join(req.candidate.preferred_roles + [req.candidate.headline]))
    exp_base = min(100.0, 35.0 + 18.0 * len(req.candidate.experience) + 10.0 * len(req.candidate.projects))

    weights = req.weights
    results: list[StartupScoreResult] = []

    for st in req.startups:
        st_vec = startup_vecs.get(st.id, [])
        sem_sim = max(0.0, cosine_similarity(cand_vec, st_vec))
        sem_score = sem_sim * 100.0

        st_blob = f"{st.industry} {st.description} {st.product} {st.problem_solved}"
        st_kw = _keywords(st_blob)

        # 1. Domain Alignment (0-100)
        domain_overlap = (
            len(cand_domain_kw & st_kw) / max(1, min(len(cand_domain_kw), 5))
            if cand_domain_kw
            else 0.0
        )
        domain_score = min(100.0, 0.45 * min(100.0, domain_overlap * 100.0) + 0.55 * sem_score)

        # 2. Skill Alignment (0-100)
        st_tech_norm = normalize_skill_list(st.technologies)
        st_tech_keys = {t.lower() for t in st_tech_norm}
        # Also detect candidate skills mentioned in startup description/product
        st_blob_lower = st_blob.lower()
        mentioned_skill_keys = {
            k for k in cand_skill_map if re.search(rf"\b{re.escape(k)}\b", st_blob_lower)
        }
        target_skill_keys = st_tech_keys | mentioned_skill_keys
        matched_keys = set(cand_skill_map.keys()) & target_skill_keys
        matched_skills = [cand_skill_map[k] for k in sorted(matched_keys)]

        if target_skill_keys:
            exact_ratio = len(matched_keys) / max(1, min(len(target_skill_keys), 5))
            skill_score = min(100.0, 0.65 * min(100.0, exact_ratio * 100.0) + 0.35 * sem_score)
        else:
            skill_score = min(100.0, sem_score * 0.8)

        # 3. Project Relevance (0-100): pick single strongest project for this startup
        best_project_id: str | None = None
        best_project_name: str | None = None
        best_project_score = 0.0
        best_proj_overlap: list[str] = []

        for idx, proj in enumerate(req.candidate.projects):
            p_vec = proj_vecs.get(idx, [])
            p_sem = max(0.0, cosine_similarity(p_vec, st_vec)) * 100.0
            p_kw = _keywords(_project_text(proj))
            p_tech_keys = {t.lower() for t in normalize_skill_list(proj.technologies)}
            tech_hits = sorted(p_tech_keys & (st_tech_keys | mentioned_skill_keys))
            kw_overlap = len(p_kw & st_kw) / max(1, min(len(p_kw), 6)) if p_kw else 0.0
            tech_bonus = min(35.0, len(tech_hits) * 18.0)
            p_score = min(100.0, 0.55 * p_sem + 0.45 * min(100.0, kw_overlap * 100.0 + tech_bonus))

            if p_score >= best_project_score:
                best_project_score = p_score
                best_project_id = proj.id or None
                best_project_name = proj.name
                best_proj_overlap = tech_hits

        project_score = best_project_score if req.candidate.projects else min(100.0, sem_score * 0.6)

        # 4. Role Alignment (0-100) — never penalizes startups without open job listings
        role_kw_hits = len(cand_role_kw & st_kw)
        hiring_bonus = 15.0 if st.hiring_status == "verified_open" else 5.0
        role_score = min(100.0, 0.6 * sem_score + min(25.0, role_kw_hits * 12.0) + hiring_bonus)

        # 5. Experience Alignment (0-100)
        experience_score = min(100.0, 0.6 * exp_base + 0.4 * sem_score)

        total_score = (
            weights.domain * domain_score
            + weights.skill * skill_score
            + weights.project * project_score
            + weights.role * role_score
            + weights.experience * experience_score
        )

        evidence_used: list[str] = []
        if matched_skills:
            evidence_used.append(f"Matched skills: {', '.join(matched_skills)}")
        if best_project_name:
            extra = f" (shared tech: {', '.join(best_proj_overlap)})" if best_proj_overlap else ""
            evidence_used.append(f"Top project: {best_project_name}{extra}")
        evidence_used.append(f"Semantic similarity (nomic-embed-text): {round(sem_sim * 100, 1)}%")
        if st.hiring_status == "verified_open":
            evidence_used.append("Public careers page shows open positions")

        results.append(
            StartupScoreResult(
                startup_id=st.id,
                score=round(total_score, 2),
                score_breakdown=ScoreBreakdown(
                    domain=round(domain_score, 2),
                    skill=round(skill_score, 2),
                    project=round(project_score, 2),
                    role=round(role_score, 2),
                    experience=round(experience_score, 2),
                    semantic_similarity=round(sem_sim, 4),
                    matched_skills=matched_skills,
                    weights_used={
                        "domain": weights.domain,
                        "skill": weights.skill,
                        "project": weights.project,
                        "role": weights.role,
                        "experience": weights.experience,
                    },
                ),
                best_project_id=best_project_id,
                best_project_name=best_project_name,
                evidence_used=evidence_used,
            )
        )

    results.sort(key=lambda r: r.score, reverse=True)
    return MatchScoreResponse(results=results)
