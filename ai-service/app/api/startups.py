"""Startup extraction and YC India discovery API routes."""

from fastapi import APIRouter, HTTPException
import requests

from app.llm.ollama_client import OllamaServiceError
from app.schemas.startups import (
    ExtractedStartupResponse,
    StartupExtractRequest,
    YcCandidatesResponse,
    YcDiscoverRequest,
    YcDiscoverResponse,
)
from app.startups.extractor import (
    discover_yc_india_startups,
    list_yc_india_candidates,
    verify_and_extract_startup,
)

router = APIRouter(prefix="/api/v1/startups", tags=["startups"])


@router.post("/extract", response_model=ExtractedStartupResponse)
def extract_startup_endpoint(payload: StartupExtractRequest) -> ExtractedStartupResponse:
    """Verifies a startup's official website and extracts grounded company details."""
    try:
        return verify_and_extract_startup(payload)
    except OllamaServiceError as exc:
        raise HTTPException(
            status_code=exc.status_code,
            detail={"error_code": exc.error_code, "message": exc.message},
        ) from exc


@router.post("/discover-yc", response_model=YcDiscoverResponse)
def discover_yc_endpoint(payload: YcDiscoverRequest) -> YcDiscoverResponse:
    """Discovers Indian startups from YC open data and verifies each official site."""
    try:
        return discover_yc_india_startups(limit=payload.limit, use_llm=payload.use_llm)
    except OllamaServiceError as exc:
        raise HTTPException(
            status_code=exc.status_code,
            detail={"error_code": exc.error_code, "message": exc.message},
        ) from exc
    except (requests.RequestException, ValueError) as exc:
        raise HTTPException(
            status_code=502,
            detail={
                "error_code": "YC_FEED_UNAVAILABLE",
                "message": f"Could not fetch YC open dataset: {exc}",
            },
        ) from exc


@router.post("/yc-candidates", response_model=YcCandidatesResponse)
def yc_candidates_endpoint(payload: YcDiscoverRequest) -> YcCandidatesResponse:
    """Returns deduplicated active Indian YC startup candidates without crawling."""
    try:
        candidates = list_yc_india_candidates(limit=payload.limit)
        return YcCandidatesResponse(count=len(candidates), candidates=candidates)
    except (requests.RequestException, ValueError) as exc:
        raise HTTPException(
            status_code=502,
            detail={
                "error_code": "YC_FEED_UNAVAILABLE",
                "message": f"Could not fetch YC open dataset: {exc}",
            },
        ) from exc