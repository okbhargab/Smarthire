"""Internal embeddings API using local Ollama nomic-embed-text."""

from fastapi import APIRouter, HTTPException

from app.llm.ollama_client import OllamaServiceError, ollama_client
from app.schemas.matching import EmbedRequest, EmbedResponse

router = APIRouter(prefix="/api/v1/embeddings", tags=["embeddings"])


@router.post("/embed", response_model=EmbedResponse)
def embed_texts_endpoint(payload: EmbedRequest) -> EmbedResponse:
    """Generates vector embeddings for a batch of strings via Ollama."""
    try:
        vectors = ollama_client.embed_texts(payload.texts)
    except OllamaServiceError as exc:
        raise HTTPException(
            status_code=exc.status_code,
            detail={"error_code": exc.error_code, "message": exc.message},
        ) from exc

    dims = len(vectors[0]) if vectors else 0
    return EmbedResponse(
        model=ollama_client.embed_model,
        dimensions=dims,
        embeddings=vectors,
    )
