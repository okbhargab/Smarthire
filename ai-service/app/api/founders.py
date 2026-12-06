"""Founder discovery, email verification, and dossier API routes."""

from fastapi import APIRouter, HTTPException

from app.founders.discovery import discover_founders_and_emails
from app.founders.dossier import build_founder_dossier
from app.llm.ollama_client import OllamaServiceError
from app.schemas.founders import (
    DossierRequest,
    DossierResponse,
    FounderExtractRequest,
    FounderExtractResponse,
)

router = APIRouter(prefix="/api/v1/founders", tags=["founders"])


@router.post("/extract", response_model=FounderExtractResponse)
def extract_founders_endpoint(payload: FounderExtractRequest) -> FounderExtractResponse:
    """Discovers founders/decision-makers, runs 5-layer email discovery, and verifies contacts."""
    try:
        return discover_founders_and_emails(payload)
    except OllamaServiceError as exc:
        raise HTTPException(
            status_code=exc.status_code,
            detail={"error_code": exc.error_code, "message": exc.message},
        ) from exc


@router.post("/dossier", response_model=DossierResponse)
def generate_dossier_endpoint(payload: DossierRequest) -> DossierResponse:
    """Synthesizes an evidence-grounded founder dossier and outreach angle."""
    try:
        return build_founder_dossier(payload)
    except OllamaServiceError as exc:
        raise HTTPException(
            status_code=exc.status_code,
            detail={"error_code": exc.error_code, "message": exc.message},
        ) from exc