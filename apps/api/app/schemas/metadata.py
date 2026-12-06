from datetime import datetime
from typing import Optional
from pydantic import BaseModel, ConfigDict, Field


class HealthResponse(BaseModel):
    status: str
    version: str
    database: str


class AuthRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: str = Field(min_length=3, max_length=255)
    password: str = Field(min_length=8, max_length=128)


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"


class PreferencesPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    preferred_model_id: str = "Qwen2.5-1.5B-Instruct-q4f16_1-MLC"
    concise_mode_default: bool = False


class ResumeMetadataCreate(BaseModel):
    """Strictly metadata-only. Raw resume text or file bytes are forbidden."""
    model_config = ConfigDict(extra="forbid")
    local_doc_id: str = Field(min_length=1, max_length=128)
    display_name: str = Field(min_length=1, max_length=200)
    target_role: str = Field(min_length=1, max_length=200)
    sha256_hash: str = Field(min_length=64, max_length=64)


class ResumeMetadataRecord(ResumeMetadataCreate):
    id: str
    created_at: datetime
    version_count: int = 1
    last_updated: Optional[datetime] = None
