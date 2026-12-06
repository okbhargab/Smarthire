"""Resume parsing API route using PyMuPDF and local Ollama."""

from fastapi import APIRouter, File, HTTPException, UploadFile

from app.llm.ollama_client import OllamaServiceError
from app.resume.parser import parse_resume_pdf
from app.resume.pdf_extractor import ResumeExtractionError
from app.schemas.resume import ParsedResumeResponse

router = APIRouter(prefix="/api/v1/resume", tags=["resume"])

MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB


@router.post("/parse", response_model=ParsedResumeResponse)
async def parse_resume_endpoint(file: UploadFile = File(...)) -> ParsedResumeResponse:
    """Extracts text from an uploaded PDF resume and structures it with Ollama."""
    filename = (file.filename or "").lower()
    content_type = (file.content_type or "").lower()
    if not filename.endswith(".pdf") and "pdf" not in content_type:
        raise HTTPException(
            status_code=400,
            detail={
                "error_code": "INVALID_FILE_TYPE",
                "message": "Only PDF files are supported for resume parsing.",
            },
        )

    pdf_bytes = await file.read()
    if len(pdf_bytes) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=400,
            detail={
                "error_code": "FILE_TOO_LARGE",
                "message": "Uploaded PDF exceeds the 10 MB limit.",
            },
        )

    try:
        return parse_resume_pdf(pdf_bytes)
    except ResumeExtractionError as exc:
        raise HTTPException(
            status_code=exc.status_code,
            detail={
                "error_code": exc.error_code,
                "message": exc.message,
            },
        ) from exc
    except OllamaServiceError as exc:
        raise HTTPException(
            status_code=exc.status_code,
            detail={
                "error_code": exc.error_code,
                "message": exc.message,
            },
        ) from exc