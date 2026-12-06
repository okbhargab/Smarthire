"""Health check endpoints for FastAPI and local Ollama connectivity."""

from fastapi import APIRouter, HTTPException

from app.core.config import settings
from app.llm.ollama_client import OllamaServiceError, ollama_client
from app.schemas.health import LLMHealthResponse, ServiceHealthResponse

router = APIRouter(tags=["health"])


@router.get("/health", response_model=ServiceHealthResponse)
def service_health() -> ServiceHealthResponse:
    """Liveness check for the FastAPI processing service."""
    return ServiceHealthResponse(
        status="ok",
        service="proofr-ai",
        ollama_base_url=settings.ollama_base_url,
        configured_chat_model=settings.ollama_chat_model,
        configured_embed_model=settings.ollama_embed_model,
    )


@router.get("/health/llm", response_model=LLMHealthResponse)
def llm_health() -> LLMHealthResponse:
    """Verifies local Ollama connectivity and presence of required models."""
    try:
        report = ollama_client.check_required_models()
    except OllamaServiceError as exc:
        raise HTTPException(
            status_code=exc.status_code,
            detail={
                "error_code": "OLLAMA_UNAVAILABLE",
                "message": exc.message,
                "ollama_base_url": settings.ollama_base_url,
            },
        ) from exc

    if report["missing_models"]:
        raise HTTPException(
            status_code=503,
            detail={
                "error_code": "OLLAMA_MODELS_MISSING",
                "message": f"Required Ollama models missing: {', '.join(report['missing_models'])}",
                "ollama_base_url": settings.ollama_base_url,
                "available_models": report["available_models"],
                "missing_models": report["missing_models"],
            },
        )

    return LLMHealthResponse(
        status="ok",
        ollama_reachable=True,
        ollama_base_url=settings.ollama_base_url,
        available_models=report["available_models"],
        required_models=report["required_models"],
        missing_models=report["missing_models"],
    )
