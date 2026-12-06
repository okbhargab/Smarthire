"""Pydantic v2 schemas for founder discovery, email verification, and dossiers."""

from typing import Any, Literal
from pydantic import BaseModel, Field


ContactType = Literal["founder", "recruiter", "senior_engineer"]
IdentityStatus = Literal["verified", "probable", "unverified", "conflicting"]
EmailVerificationStatus = Literal[
    "publicly_listed",
    "pattern_confirmed_passive",
    "smtp_mailbox_confirmed",
    "smtp_catch_all_candidate",
    "pattern_inferred_unverified",
    "syntax_valid",
    "domain_valid",
    "smtp_inconclusive",
    "unverified",
    "conflicting",
]


class EvidenceRecord(BaseModel):
    source_url: str
    claim: str
    snippet: str = ""


class DiscoveredContact(BaseModel):
    email: str
    source_url: str = ""
    discovery_method: str
    verification_status: EmailVerificationStatus
    confidence_score: int = Field(..., ge=0, le=100)
    syntax_valid: bool = False
    mx_valid: bool = False
    check_details: dict[str, Any] = Field(default_factory=dict)


class DiscoveredFounder(BaseModel):
    name: str
    role: str
    contact_type: ContactType = "founder"
    profile_url: str | None = None
    bio: str = ""
    background: dict[str, Any] = Field(default_factory=dict)
    identity_status: IdentityStatus = "unverified"
    identity_confidence: int = Field(default=0, ge=0, le=100)
    evidence: list[EvidenceRecord] = Field(default_factory=list)
    contacts: list[DiscoveredContact] = Field(default_factory=list)


class FounderExtractRequest(BaseModel):
    startup_name: str = Field(..., min_length=1, max_length=255)
    website: str = Field(..., min_length=3, max_length=500)
    startup_description: str = ""
    use_llm: bool = True
    enable_smtp_probe: bool = True
    enable_passive_checks: bool = True


class FounderExtractResponse(BaseModel):
    startup_name: str
    domain: str
    pages_checked: list[str] = Field(default_factory=list)
    observed_company_emails: list[str] = Field(default_factory=list)
    detected_email_pattern: str | None = None
    founders: list[DiscoveredFounder] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)


class DossierRequest(BaseModel):
    founder_name: str
    founder_role: str
    contact_type: ContactType = "founder"
    founder_bio: str = ""
    startup_name: str
    startup_description: str = ""
    startup_product: str = ""
    startup_technologies: list[str] = Field(default_factory=list)
    candidate_headline: str = ""
    candidate_skills: list[str] = Field(default_factory=list)
    candidate_projects: list[dict[str, Any]] = Field(default_factory=list)
    evidence_claims: list[str] = Field(default_factory=list)


class DossierResponse(BaseModel):
    background_summary: str
    candidate_relevance: str
    recommended_project: str = ""
    outreach_angle: str
    what_to_mention: list[str] = Field(default_factory=list)
    uncertainties: list[str] = Field(default_factory=list)