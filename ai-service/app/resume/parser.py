"""Structured candidate profile extraction from PDF resumes via PyMuPDF + local Ollama."""

import json
import re
from typing import Any

from pydantic import ValidationError

from app.llm.ollama_client import OllamaClient, OllamaServiceError, ollama_client
from app.resume.pdf_extractor import extract_text_from_pdf
from app.schemas.resume import (
    EducationItem,
    EvidenceSnippet,
    ExperienceItem,
    ParsedResumeResponse,
    ProjectItem,
)

MAX_RESUME_CHARS = 14000

CANONICAL_SKILLS: dict[str, str] = {
    "c": "C",
    "c++": "C++",
    "cpp": "C++",
    "js": "JavaScript",
    "javascript": "JavaScript",
    "ecmascript": "JavaScript",
    "ts": "TypeScript",
    "typescript": "TypeScript",
    "py": "Python",
    "python": "Python",
    "python3": "Python",
    "java": "Java",
    "node": "Node.js",
    "nodejs": "Node.js",
    "node.js": "Node.js",
    "react": "React",
    "reactjs": "React",
    "react.js": "React",
    "next": "Next.js",
    "nextjs": "Next.js",
    "next.js": "Next.js",
    "express": "Express",
    "expressjs": "Express",
    "express.js": "Express",
    "fastapi": "FastAPI",
    "fast api": "FastAPI",
    "postgres": "PostgreSQL",
    "postgresql": "PostgreSQL",
    "pgvector": "pgvector",
    "mongo": "MongoDB",
    "mongodb": "MongoDB",
    "docker": "Docker",
    "docker compose": "Docker Compose",
    "tailwind": "Tailwind CSS",
    "tailwindcss": "Tailwind CSS",
    "tailwind css": "Tailwind CSS",
    "scikit-learn": "Scikit-learn",
    "sklearn": "Scikit-learn",
    "git": "Git",
    "sql": "SQL",
    "aws": "AWS",
}

SYSTEM_PROMPT = """You are a strict, evidence-grounded resume parser for Proofr.
Extract ONLY facts explicitly supported by the resume text provided.

Rules:
1. NEVER invent companies, degrees, skills, projects, or job titles. If missing, return "" or [].
2. Skip personal contact/PII such as phone numbers, home addresses, and dates of birth.
3. For "skills", "demonstrated_skills", and "technologies":
   - Every item MUST be an individual short skill/tool/domain tag (1-3 words max, e.g. "Python", "PostgreSQL", "Reinforcement Learning").
   - NEVER include category prefixes like "Languages:" or full sentences.
   - "skills": skills explicitly listed in a Skills section.
   - "demonstrated_skills": concise skill/tech tags proven inside projects or work experience.
4. For "experience":
   - Include ONLY formal internships, jobs, or employment with a real company/organization and role.
   - Do NOT put personal, research, or hackathon projects in "experience"; put those in "projects". Return [] if no formal employment/internship is listed.
5. For "interests" vs "inferred_interests":
   - "interests": ONLY interests explicitly stated by the candidate (otherwise []).
   - "inferred_interests": up to 4 domain interests inferred from projects/skills.
6. Copy short exact verbatim quotes from the resume into "evidence_snippet" / "evidence_text" / "extraction_evidence".
7. Return valid JSON matching this exact schema:
{
  "headline": "short 1-line summary based only on resume facts",
  "education": [
    {"institution": "", "degree": "", "field_of_study": "", "year": "", "evidence_snippet": ""}
  ],
  "skills": ["Python", "PostgreSQL"],
  "demonstrated_skills": ["FastAPI", "Reinforcement Learning"],
  "experience": [
    {"company": "", "role": "", "duration": "", "summary": "", "technologies": ["..."], "evidence_snippet": ""}
  ],
  "projects": [
    {"name": "", "description": "", "technologies": ["..."], "evidence_text": ""}
  ],
  "interests": [],
  "inferred_interests": ["Distributed Systems", "Applied AI"],
  "preferred_roles": [],
  "technologies": ["..."],
  "extraction_evidence": [
    {"field": "skills|experience|project|education", "claim": "...", "snippet": "exact quote from resume"}
  ]
}"""


def _split_skill_tokens(raw_text: str) -> list[str]:
    """Splits grouped skill strings like 'Languages: C/C++, PostgreSQL (pgvector)' into clean tokens."""
    text = raw_text.strip()
    if not text:
        return []

    # Strip leading category label like "Languages: ..." or "Tools & Cloud: ..."
    if ":" in text:
        prefix, rest = text.split(":", 1)
        if len(prefix.split()) <= 4 and rest.strip():
            text = rest.strip()

    # Expand parenthetical sub-items, e.g. "PostgreSQL (pgvector)" -> ["PostgreSQL", "pgvector"]
    expanded_parts: list[str] = []
    for chunk in text.split(","):
        chunk = chunk.strip()
        if not chunk:
            continue
        paren_match = re.match(r"^([^()]+)\(([^()]+)\)$", chunk)
        if paren_match:
            outer = paren_match.group(1).strip()
            inner = paren_match.group(2).strip()
            if outer:
                expanded_parts.append(outer)
            for sub in inner.split(","):
                if sub.strip():
                    expanded_parts.append(sub.strip())
        else:
            expanded_parts.append(chunk)

    tokens: list[str] = []
    for part in expanded_parts:
        if part.lower() == "c/c++":
            tokens.extend(["C", "C++"])
        else:
            tokens.append(part)
    return tokens


def normalize_skill_list(items: list[Any], split_grouped: bool = True) -> list[str]:
    """Normalizes known synonyms and deduplicates case-insensitively while preserving order."""
    seen: set[str] = set()
    normalized: list[str] = []
    for raw in items or []:
        text = str(raw).strip()
        if not text:
            continue
        candidates = _split_skill_tokens(text) if split_grouped else [text]
        for token in candidates:
            canonical = CANONICAL_SKILLS.get(token.lower(), token)
            key = canonical.lower()
            if key not in seen:
                seen.add(key)
                normalized.append(canonical)
    return normalized


def _compact_ws(value: str) -> str:
    return re.sub(r"\s+", " ", value).strip().lower()


def _as_str_list(value: Any) -> list[str]:
    if not isinstance(value, list):
        return []
    return [str(v).strip() for v in value if str(v).strip()]


def parse_resume_pdf(
    pdf_bytes: bytes,
    client: OllamaClient | None = None,
) -> ParsedResumeResponse:
    """Extracts text via PyMuPDF and parses structured candidate data via local Ollama."""
    active_client = client or ollama_client
    extracted = extract_text_from_pdf(pdf_bytes)

    warnings: list[str] = []
    resume_for_llm = extracted.text
    if len(resume_for_llm) > MAX_RESUME_CHARS:
        resume_for_llm = resume_for_llm[:MAX_RESUME_CHARS]
        warnings.append(
            f"Resume text exceeded {MAX_RESUME_CHARS} characters and was truncated for model context."
        )

    user_prompt = (
        "Parse the following resume text into the required JSON schema. "
        "Do not guess or fabricate missing details.\n\n"
        f"RESUME TEXT:\n{resume_for_llm}"
    )

    raw_json = active_client.generate_json(
        system_prompt=SYSTEM_PROMPT,
        user_prompt=user_prompt,
        temperature=0.1,
    )

    try:
        education = [
            EducationItem(
                institution=str(item.get("institution", "")).strip(),
                degree=str(item.get("degree", "")).strip(),
                field_of_study=str(item.get("field_of_study", "")).strip(),
                year=str(item.get("year", "")).strip(),
                evidence_snippet=str(item.get("evidence_snippet", "")).strip(),
            )
            for item in (raw_json.get("education") or [])
            if isinstance(item, dict)
            and (str(item.get("institution", "")).strip() or str(item.get("degree", "")).strip())
        ]

        # Drop project items accidentally placed into experience without company/role
        experience = [
            ExperienceItem(
                company=str(item.get("company", "")).strip(),
                role=str(item.get("role", "")).strip(),
                duration=str(item.get("duration", "")).strip(),
                summary=str(item.get("summary", "")).strip(),
                technologies=normalize_skill_list(_as_str_list(item.get("technologies"))),
                evidence_snippet=str(item.get("evidence_snippet", "")).strip(),
            )
            for item in (raw_json.get("experience") or [])
            if isinstance(item, dict)
            and (str(item.get("company", "")).strip() or str(item.get("role", "")).strip())
        ]

        projects = [
            ProjectItem(
                name=str(item.get("name", "")).strip(),
                description=str(item.get("description", "")).strip(),
                technologies=normalize_skill_list(_as_str_list(item.get("technologies"))),
                evidence_text=str(item.get("evidence_text", "")).strip(),
            )
            for item in (raw_json.get("projects") or [])
            if isinstance(item, dict) and str(item.get("name", "")).strip()
        ]

        skills = normalize_skill_list(_as_str_list(raw_json.get("skills")))

        # Keep demonstrated_skills as concise tags (drop long bullet sentences) and union project/exp techs
        raw_demo = [
            s for s in _as_str_list(raw_json.get("demonstrated_skills"))
            if len(s.split()) <= 5 and len(s) <= 45
        ]
        demonstrated_skills = normalize_skill_list(
            raw_demo
            + [t for p in projects for t in p.technologies]
            + [t for e in experience for t in e.technologies]
        )

        technologies = normalize_skill_list(
            _as_str_list(raw_json.get("technologies")) + demonstrated_skills
        )

        interests = normalize_skill_list(_as_str_list(raw_json.get("interests")), split_grouped=False)
        explicit_interest_keys = {i.lower() for i in interests}
        inferred_interests = [
            item
            for item in normalize_skill_list(_as_str_list(raw_json.get("inferred_interests")), split_grouped=False)
            if item.lower() not in explicit_interest_keys
        ]
        if inferred_interests:
            warnings.append(
                "Inferred interests were generated from projects/skills; please review and confirm."
            )

        preferred_roles = normalize_skill_list(
            _as_str_list(raw_json.get("preferred_roles")), split_grouped=False
        )

        compact_source = _compact_ws(extracted.text)
        verified_evidence: list[EvidenceSnippet] = []
        unverified_snippets = 0
        for ev in raw_json.get("extraction_evidence") or []:
            if not isinstance(ev, dict):
                continue
            field = str(ev.get("field", "")).strip()
            claim = str(ev.get("claim", "")).strip()
            snippet = str(ev.get("snippet", "")).strip()
            if not (claim and snippet):
                continue
            if _compact_ws(snippet) in compact_source:
                verified_evidence.append(EvidenceSnippet(field=field or "general", claim=claim, snippet=snippet))
            else:
                unverified_snippets += 1

        if unverified_snippets > 0:
            warnings.append(
                f"Filtered {unverified_snippets} evidence snippet(s) not directly matched in PDF text."
            )

        return ParsedResumeResponse(
            headline=str(raw_json.get("headline", "")).strip(),
            education=education,
            skills=skills,
            demonstrated_skills=demonstrated_skills,
            experience=experience,
            projects=projects,
            interests=interests,
            inferred_interests=inferred_interests,
            preferred_roles=preferred_roles,
            technologies=technologies,
            extraction_evidence=verified_evidence,
            raw_text=extracted.text,
            page_count=extracted.page_count,
            warnings=warnings,
        )
    except (ValidationError, TypeError, json.JSONDecodeError) as exc:
        raise OllamaServiceError(
            f"Parsed resume structure failed validation: {exc}",
            status_code=502,
            error_code="RESUME_SCHEMA_INVALID",
        ) from exc