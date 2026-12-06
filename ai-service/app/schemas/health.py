"""Pydantic schemas for health and LLM availability endpoints."""

from pydantic import BaseModel


class ServiceHealthResponse(BaseModel):
    status: str
    service: str
    ollama_base_url: str
    configured_chat_model: str
    configured_embed_model: str


class LLMHealthResponse(BaseModel):
    status: str
    ollama_reachable: bool
    ollama_base_url: str
    available_models: list[str]
    required_models: list[str]
    missing_models: list[str]
