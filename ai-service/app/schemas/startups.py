"""Pydantic v2 schemas for Indian startup discovery, extraction, and verification."""

from typing import Literal
from pydantic import BaseModel, Field


VerificationStatus = Literal["verified", "probable", "pending", "rejected"]
HiringStatus = Literal["verified_open", "uncertain", "none_found", "unknown"]


class StartupExtractRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=255)
    website: str = Field(..., min_length=3, max_length=500)
    source: str = Field(default="manual", min_length=1, max_length=120)
    source_url: str = Field(default="", max_length=500)
    seed_description: str = ""
    seed_industry: str = ""
    seed_location: str = ""
    use_llm: bool = True


class StartupEvidenceItem(BaseModel):
    source_url: str
    claim: str
    snippet: str = ""


class ExtractedStartupResponse(BaseModel):
    name: str
    normalized_name: str
    website: str
    domain: str
    industry: str = ""
    description: str = ""
    product: str = ""
    problem_solved: str = ""
    technologies: list[str] = Field(default_factory=list)
    location: str = ""
    source: str
    source_url: str
    hiring_status: HiringStatus = "unknown"
    job_opening_url: str | None = None
    verification_status: VerificationStatus = "pending"
    website_accessible: bool = False
    robots_allowed: bool = True
    evidence: list[StartupEvidenceItem] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)


class YcDiscoverRequest(BaseModel):
    limit: int = Field(default=20, ge=1, le=50)
    use_llm: bool = True


class YcDiscoverResponse(BaseModel):
    discovered_count: int
    accepted_count: int
    rejected_count: int
    startups: list[ExtractedStartupResponse]
    rejected: list[dict[str, str]] = Field(default_factory=list)

class YcCandidateItem(BaseModel):
    name: str
    website: str
    domain: str
    source: str = "yc_oss"
    source_url: str = ""
    seed_description: str = ""
    seed_industry: str = ""
    seed_location: str = ""


class YcCandidatesResponse(BaseModel):
    count: int
    candidates: list[YcCandidateItem]