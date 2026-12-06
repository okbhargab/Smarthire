"""Pydantic v2 schemas for structured resume extraction and validation."""

from pydantic import BaseModel, Field


class EducationItem(BaseModel):
    institution: str = ""
    degree: str = ""
    field_of_study: str = ""
    year: str = ""
    evidence_snippet: str = ""


class ExperienceItem(BaseModel):
    company: str = ""
    role: str = ""
    duration: str = ""
    summary: str = ""
    technologies: list[str] = Field(default_factory=list)
    evidence_snippet: str = ""


class ProjectItem(BaseModel):
    name: str
    description: str = ""
    technologies: list[str] = Field(default_factory=list)
    evidence_text: str = ""


class EvidenceSnippet(BaseModel):
    field: str
    claim: str
    snippet: str


class ParsedResumeResponse(BaseModel):
    headline: str = ""
    education: list[EducationItem] = Field(default_factory=list)
    skills: list[str] = Field(default_factory=list)
    demonstrated_skills: list[str] = Field(default_factory=list)
    experience: list[ExperienceItem] = Field(default_factory=list)
    projects: list[ProjectItem] = Field(default_factory=list)
    interests: list[str] = Field(default_factory=list)
    inferred_interests: list[str] = Field(default_factory=list)
    preferred_roles: list[str] = Field(default_factory=list)
    technologies: list[str] = Field(default_factory=list)
    extraction_evidence: list[EvidenceSnippet] = Field(default_factory=list)
    raw_text: str
    page_count: int
    warnings: list[str] = Field(default_factory=list)