"""Local Ollama HTTP client. Never returns fabricated or fallback outputs."""

import logging
from typing import Any

import requests

from app.core.config import settings

logger = logging.getLogger(__name__)


class OllamaServiceError(Exception):
    """Raised when Ollama is unreachable, errors, or lacks a required model."""

    def __init__(self, message: str, status_code: int = 503):
        super().__init__(message)
        self.message = message
        self.status_code = status_code


class OllamaClient:
    """Thin synchronous HTTP wrapper for the local Ollama API."""

    def __init__(
        self,
        base_url: str | None = None,
        chat_model: str | None = None,
        embed_model: str | None = None,
        timeout: float | None = None,
    ) -> None:
        self.base_url = (base_url or settings.ollama_base_url).rstrip("/")
        self.chat_model = chat_model or settings.ollama_chat_model
        self.embed_model = embed_model or settings.ollama_embed_model
        self.timeout = timeout or settings.ollama_timeout_seconds

    def list_models(self) -> list[str]:
        """Queries Ollama /api/tags and returns installed model names."""
        url = f"{self.base_url}/api/tags"
        try:
            resp = requests.get(url, timeout=5)
            resp.raise_for_status()
            data = resp.json()
            models = data.get("models", [])
            return [m.get("name", "") for m in models if m.get("name")]
        except requests.RequestException as exc:
            logger.error("Failed to connect to Ollama at %s: %s", url, exc)
            raise OllamaServiceError(
                f"Ollama service unreachable at {self.base_url}: {exc}",
                status_code=503,
            ) from exc
        except ValueError as exc:
            raise OllamaServiceError(
                f"Invalid JSON returned by Ollama /api/tags: {exc}",
                status_code=502,
            ) from exc

    def check_required_models(self) -> dict[str, Any]:
        """Checks Ollama reachability and verifies chat + embedding models exist."""
        available = self.list_models()
        required = [self.chat_model, self.embed_model]

        def is_present(req: str) -> bool:
            # Ollama tags may appear with :latest when no tag is specified
            return any(
                m == req or m.startswith(f"{req}:") or (":" not in req and m == f"{req}:latest")
                for m in available
            )

        missing = [req for req in required if not is_present(req)]
        return {
            "available_models": available,
            "required_models": required,
            "missing_models": missing,
        }


ollama_client = OllamaClient()
