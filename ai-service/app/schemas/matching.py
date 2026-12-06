"""Pydantic v2 schemas for embeddings and configurable startup-first matching."""

from typing import Any
from pydantic import BaseModel, Field, model_validator


class EmbedRequest(BaseModel):
    texts: list[str] = Field(..., min_length=1, max_length=100)


class EmbedResponse(BaseModel):
    model: str
    dimensions: int
    embeddings: list[list[float]]


class MatchingWeights(BaseModel):
    domain: float = Field(default=0.25, ge=0.0, le=1.0)
    skill: float = Field(default=0.25, ge=0.0, le=1.0)
    project: float = Field(default=0.25, ge=0.0, le=1.0)
    role: float = Field(default=0.15, ge=0.0, le=1.0)
    experience: float = Field(default=0.10, ge=0.0, le=1.0)

    @model_validator(mode="after")
    def validate_sum(self) -> "MatchingWeights":
        total = self.domain + self.skill + self.project + self.role + self.experience
        if abs(total - 1.0) > 0.01:
            raise ValueError(f"Matching weights must sum to 1.0 (got {total:.3f})")
        return self


class CandidateProjectInput(BaseModel):
    id: str = ""
    name: str
    description: str = ""
    technologies: list[str] = Field(default_factory=list)
    embedding: list[float] | None = None


class CandidateMatchInput(BaseModel):
    headline: str = ""
    skills: list[str] = Field(default_factory=list)
    demonstrated_skills: list[str] = Field(default_factory=list)
    technologies: list[str] = Field(default_factory=list)
    interests: list[str] = Field(default_factory=list)
    inferred_interests: list[str] = Field(default_factory=list)
    preferred_roles: list[str] = Field(default_factory=list)
    experience: list[dict[str, Any]] = Field(default_factory=list)
    projects: list[CandidateProjectInput] = Field(default_factory=list)
    embedding: list[float] | None = None


class StartupMatchInput(BaseModel):
    id: str
    name: str
    industry: str = ""
    description: str = ""
    product: str = ""
    problem_solved: str = ""
    technologies: list[str] = Field(default_factory=list)
    location: str = ""
    hiring_status: str = "unknown"
    embedding: list[float] | None = None


class MatchScoreRequest(BaseModel):
    candidate: CandidateMatchInput
    startups: list[StartupMatchInput] = Field(..., min_length=1, max_length=100)
    weights: MatchingWeights = Field(default_factory=MatchingWeights)


class ScoreBreakdown(BaseModel):
    domain: float
    skill: float
    project: float
    role: float
    experience: float
    semantic_similarity: float
    matched_skills: list[str] = Field(default_factory=list)
    weights_used: dict[str, float]


class StartupScoreResult(BaseModel):
    startup_id: str
    score: float
    score_breakdown: ScoreBreakdown
    best_project_id: str | None = None
    best_project_name: str | None = None
    evidence_used: list[str] = Field(default_factory=list)


class MatchScoreResponse(BaseModel):
    results: list[StartupScoreResult]


class MatchExplainRequest(BaseModel):
    candidate_headline: str = ""
    candidate_skills: list[str] = Field(default_factory=list)
    best_project_name: str | None = None
    best_project_description: str = ""
    startup_name: str
    startup_industry: str = ""
    startup_description: str = ""
    startup_product: str = ""
    hiring_status: str = "unknown"
    score: float
    score_breakdown: ScoreBreakdown
    evidence_used: list[str] = Field(default_factory=list)


class MatchExplainResponse(BaseModel):
    explanation: str
    key_reasons: list[str] = Field(default_factory=list)
    speculative_note: str = ""
