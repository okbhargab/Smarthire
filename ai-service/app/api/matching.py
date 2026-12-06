"""Startup-first matching API routes."""

from fastapi import APIRouter, HTTPException

from app.llm.ollama_client import OllamaServiceError
from app.matching.explainer import explain_startup_match
from app.matching.scorer import score_startups_for_candidate
from app.schemas.matching import (
    MatchExplainRequest,
    MatchExplainResponse,
    MatchScoreRequest,
    MatchScoreResponse,
)

router = APIRouter(prefix="/api/v1/matching", tags=["matching"])


@router.post("/score", response_model=MatchScoreResponse)
def score_matches_endpoint(payload: MatchScoreRequest) -> MatchScoreResponse:
    """Computes deterministic weighted startup-first scores with nomic-embed-text."""
    try:
        return score_startups_for_candidate(payload)
    except OllamaServiceError as exc:
        raise HTTPException(
            status_code=exc.status_code,
            detail={"error_code": exc.error_code, "message": exc.message},
        ) from exc


@router.post("/explain", response_model=MatchExplainResponse)
def explain_match_endpoint(payload: MatchExplainRequest) -> MatchExplainResponse:
    """Generates an evidence-grounded explanation using local Ollama qwen2.5:3b."""
    try:
        return explain_startup_match(payload)
    except OllamaServiceError as exc:
        raise HTTPException(
            status_code=exc.status_code,
            detail={"error_code": exc.error_code, "message": exc.message},
        ) from exc
