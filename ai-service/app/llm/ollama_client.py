"""Local Ollama HTTP client. Never returns fabricated or fallback outputs."""

import json
import logging
import re
from typing import Any

import requests

from app.core.config import settings

logger = logging.getLogger(__name__)


class OllamaServiceError(Exception):
    """Raised when Ollama is unreachable, errors, or lacks a required model."""

    def __init__(self, message: str, status_code: int = 503, error_code: str = "OLLAMA_UNAVAILABLE"):
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.error_code = error_code


def _extract_json_object(raw_text: str) -> dict[str, Any]:
    """Parses JSON from model text, stripping optional markdown code fences if present."""
    cleaned = raw_text.strip()
    fence_match = re.match(r"^```(?:json)?\s*(.*?)\s*```$", cleaned, flags=re.DOTALL | re.IGNORECASE)
    if fence_match:
        cleaned = fence_match.group(1).strip()

    parsed = json.loads(cleaned)
    if not isinstance(parsed, dict):
        raise ValueError("Expected top-level JSON object from Ollama")
    return parsed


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
                error_code="OLLAMA_UNAVAILABLE",
            ) from exc
        except ValueError as exc:
            raise OllamaServiceError(
                f"Invalid JSON returned by Ollama /api/tags: {exc}",
                status_code=502,
                error_code="OLLAMA_INVALID_RESPONSE",
            ) from exc

    def check_required_models(self) -> dict[str, Any]:
        """Checks Ollama reachability and verifies chat + embedding models exist."""
        available = self.list_models()
        required = [self.chat_model, self.embed_model]

        def is_present(req: str) -> bool:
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

    def generate_json(
        self,
        system_prompt: str,
        user_prompt: str,
        temperature: float = 0.1,
    ) -> dict[str, Any]:
        """Calls Ollama /api/chat in JSON mode and returns a parsed JSON object."""
        url = f"{self.base_url}/api/chat"
        payload = {
            "model": self.chat_model,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            "stream": False,
            "format": "json",
            "options": {
                "temperature": temperature,
            },
        }

        try:
            resp = requests.post(url, json=payload, timeout=self.timeout)
            resp.raise_for_status()
            data = resp.json()
        except requests.RequestException as exc:
            logger.error("Ollama /api/chat failed at %s: %s", url, exc)
            raise OllamaServiceError(
                f"Ollama chat request failed: {exc}",
                status_code=503,
                error_code="OLLAMA_UNAVAILABLE",
            ) from exc
        except ValueError as exc:
            raise OllamaServiceError(
                f"Ollama returned non-JSON HTTP body: {exc}",
                status_code=502,
                error_code="OLLAMA_INVALID_RESPONSE",
            ) from exc

        content = (data.get("message") or {}).get("content", "")
        if not content:
            raise OllamaServiceError(
                "Ollama returned an empty message content",
                status_code=502,
                error_code="OLLAMA_EMPTY_RESPONSE",
            )

        try:
            return _extract_json_object(content)
        except (ValueError, json.JSONDecodeError) as exc:
            logger.warning("Malformed JSON from Ollama model %s: %s", self.chat_model, exc)
            raise OllamaServiceError(
                f"Model {self.chat_model} returned invalid JSON: {exc}",
                status_code=502,
                error_code="OLLAMA_INVALID_JSON",
            ) from exc

    def embed_texts(self, texts: list[str]) -> list[list[float]]:
        """Generates vector embeddings via local Ollama /api/embed (nomic-embed-text)."""
        if not texts:
            return []

        url = f"{self.base_url}/api/embed"
        payload = {"model": self.embed_model, "input": texts}

        try:
            resp = requests.post(url, json=payload, timeout=self.timeout)
            if resp.status_code == 404:
                return self._embed_legacy(texts)
            resp.raise_for_status()
            data = resp.json()
        except requests.RequestException as exc:
            logger.error("Ollama /api/embed failed at %s: %s", url, exc)
            raise OllamaServiceError(
                f"Ollama embedding request failed: {exc}",
                status_code=503,
                error_code="OLLAMA_UNAVAILABLE",
            ) from exc
        except ValueError as exc:
            raise OllamaServiceError(
                f"Ollama returned non-JSON embedding body: {exc}",
                status_code=502,
                error_code="OLLAMA_INVALID_RESPONSE",
            ) from exc

        embeddings = data.get("embeddings")
        if not isinstance(embeddings, list) or len(embeddings) != len(texts):
            raise OllamaServiceError(
                "Ollama returned mismatched embedding count",
                status_code=502,
                error_code="OLLAMA_INVALID_EMBEDDINGS",
            )
        return [[float(x) for x in vec] for vec in embeddings]

    def _embed_legacy(self, texts: list[str]) -> list[list[float]]:
        """Fallback for older Ollama servers supporting only /api/embeddings."""
        vectors: list[list[float]] = []
        url = f"{self.base_url}/api/embeddings"
        for text in texts:
            try:
                resp = requests.post(
                    url,
                    json={"model": self.embed_model, "prompt": text},
                    timeout=self.timeout,
                )
                resp.raise_for_status()
                vec = resp.json().get("embedding")
                if not isinstance(vec, list) or not vec:
                    raise OllamaServiceError(
                        "Ollama /api/embeddings returned empty vector",
                        status_code=502,
                        error_code="OLLAMA_INVALID_EMBEDDINGS",
                    )
                vectors.append([float(x) for x in vec])
            except requests.RequestException as exc:
                raise OllamaServiceError(
                    f"Ollama embedding request failed: {exc}",
                    status_code=503,
                    error_code="OLLAMA_UNAVAILABLE",
                ) from exc
        return vectors


ollama_client = OllamaClient()