"""Pydantic v2 schemas for grounded personalised email generation and validation."""

from typing import Literal
from pydantic import BaseModel, Field

from app.schemas.founders import ContactType

OutreachPurpose = Literal["cold_outreach", "referral", "coffee_chat"]


class EmailGenerateRequest(BaseModel):
    candidate_name: str = Field(..., min_length=1)
    candidate_headline: str = ""
    candidate_skills: list[str] = Field(default_factory=list)
    selected_project_name: str = ""
    selected_project_description: str = ""
    selected_project_technologies: list[str] = Field(default_factory=list)
    other_project_names: list[str] = Field(default_factory=list)

    startup_name: str = Field(..., min_length=1)
    startup_industry: str = ""
    startup_description: str = ""
    startup_product: str = ""
    hiring_status: str = "unknown"

    founder_name: str = Field(..., min_length=1)
    founder_role: str = "Founder"
    contact_type: ContactType = "founder"
    founder_bio: str = ""
    outreach_angle: str = ""
    outreach_purpose: OutreachPurpose = "cold_outreach"
    evidence_claims: list[str] = Field(default_factory=list)


class EmailValidateRequest(BaseModel):
    subject: str
    body: str
    founder_name: str
    founder_role: str = ""
    startup_name: str
    startup_description: str = ""
    hiring_status: str = "unknown"
    selected_project_name: str = ""
    other_project_names: list[str] = Field(default_factory=list)
    evidence_claims: list[str] = Field(default_factory=list)


class EmailValidationReport(BaseModel):
    valid: bool
    word_count: int
    in_target_range: bool
    job_opening_mentioned: bool
    warnings: list[str] = Field(default_factory=list)
    errors: list[str] = Field(default_factory=list)


class EmailExplanation(BaseModel):
    selected_project: str = ""
    outreach_angle: str = ""
    contact_type: ContactType = "founder"
    outreach_purpose: OutreachPurpose = "cold_outreach"
    founder_fact_used: str = ""
    startup_fact_used: str = ""
    job_opening_mentioned: bool = False


class EmailGenerateResponse(BaseModel):
    subject: str
    body: str
    explanation: EmailExplanation
    validation: EmailValidationReport
