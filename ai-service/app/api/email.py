"""Internal email generation and deterministic validation API routes."""

from fastapi import APIRouter, HTTPException

from app.email_generation.generator import generate_personalised_email
from app.email_generation.validator import validate_email_draft
from app.llm.ollama_client import OllamaServiceError
from app.schemas.email import (
    EmailGenerateRequest,
    EmailGenerateResponse,
    EmailValidateRequest,
    EmailValidationReport,
)

router = APIRouter(prefix="/api/v1/email", tags=["email"])


@router.post("/generate", response_model=EmailGenerateResponse)
def generate_email_endpoint(payload: EmailGenerateRequest) -> EmailGenerateResponse:
    """Generates a grounded 100-150 word cold email draft using Ollama qwen2.5:3b."""
    try:
        return generate_personalised_email(payload)
    except OllamaServiceError as exc:
        raise HTTPException(
            status_code=exc.status_code,
            detail={"error_code": exc.error_code, "message": exc.message},
        ) from exc


@router.post("/validate", response_model=EmailValidationReport)
def validate_email_endpoint(payload: EmailValidateRequest) -> EmailValidationReport:
    """Runs deterministic claim, length, and grounding checks on an email draft."""
    return validate_email_draft(payload)
