"""FastAPI application entrypoint for Proofr AI processing service."""

from fastapi import FastAPI

from app.api.email import router as email_router
from app.api.embeddings import router as embeddings_router
from app.api.founders import router as founders_router
from app.api.health import router as health_router
from app.api.matching import router as matching_router
from app.api.resume import router as resume_router
from app.api.startups import router as startups_router
from app.core.config import settings
from app.core.logging import configure_logging

configure_logging(settings.log_level)

app = FastAPI(
    title=settings.app_name,
    version="0.1.0",
    description="Internal AI, PDF extraction, web discovery, matching, and validation service for Proofr.",
)

app.include_router(health_router)
app.include_router(resume_router)
app.include_router(startups_router)
app.include_router(founders_router)
app.include_router(embeddings_router)
app.include_router(matching_router)
app.include_router(email_router)
