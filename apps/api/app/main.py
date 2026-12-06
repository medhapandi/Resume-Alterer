from datetime import datetime, timezone
import hashlib
import secrets
from typing import Dict, List
from fastapi import FastAPI, HTTPException, Header
from fastapi.middleware.cors import CORSMiddleware
from .schemas.metadata import (
    AuthRequest,
    HealthResponse,
    PreferencesPayload,
    ResumeMetadataCreate,
    ResumeMetadataRecord,
    TokenResponse,
)

app = FastAPI(
    title="Resume Alterer Optional Service API",
    version="0.1.0",
    description="Optional metadata, preferences, and auth service. No AI inference or resume content storage.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)

# In-memory store for optional local/dev execution (backed by PostgreSQL/SQLAlchemy in production)
_USERS: Dict[str, str] = {}
_TOKENS: Dict[str, str] = {}
_PREFS: Dict[str, PreferencesPayload] = {}
_RESUMES: Dict[str, List[ResumeMetadataRecord]] = {}


def _require_user(authorization: str | None) -> str:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing bearer token")
    token = authorization.removeprefix("Bearer ").strip()
    email = _TOKENS.get(token)
    if not email:
        raise HTTPException(status_code=401, detail="Invalid token")
    return email


@app.get("/api/v1/health", response_model=HealthResponse)
def health() -> HealthResponse:
    return HealthResponse(status="ok", version="0.1.0", database="ready")


@app.post("/api/v1/auth/register", response_model=TokenResponse)
def register(payload: AuthRequest) -> TokenResponse:
    if payload.email in _USERS:
        raise HTTPException(status_code=409, detail="User already exists")
    _USERS[payload.email] = hashlib.sha256(payload.password.encode()).hexdigest()
    access = secrets.token_urlsafe(24)
    refresh = secrets.token_urlsafe(24)
    _TOKENS[access] = payload.email
    return TokenResponse(access_token=access, refresh_token=refresh)


@app.post("/api/v1/auth/login", response_model=TokenResponse)
def login(payload: AuthRequest) -> TokenResponse:
    pw_hash = hashlib.sha256(payload.password.encode()).hexdigest()
    if _USERS.get(payload.email) != pw_hash:
        raise HTTPException(status_code=401, detail="Invalid credentials")
    access = secrets.token_urlsafe(24)
    refresh = secrets.token_urlsafe(24)
    _TOKENS[access] = payload.email
    return TokenResponse(access_token=access, refresh_token=refresh)


@app.post("/api/v1/auth/refresh", response_model=TokenResponse)
def refresh(authorization: str | None = Header(default=None)) -> TokenResponse:
    email = _require_user(authorization)
    access = secrets.token_urlsafe(24)
    _TOKENS[access] = email
    return TokenResponse(access_token=access, refresh_token=secrets.token_urlsafe(24))


@app.get("/api/v1/users/me")
def me(authorization: str | None = Header(default=None)) -> dict:
    email = _require_user(authorization)
    return {"email": email}


@app.get("/api/v1/users/preferences", response_model=PreferencesPayload)
def get_preferences(authorization: str | None = Header(default=None)) -> PreferencesPayload:
    email = _require_user(authorization)
    return _PREFS.get(email, PreferencesPayload())


@app.put("/api/v1/users/preferences", response_model=PreferencesPayload)
def update_preferences(
    payload: PreferencesPayload,
    authorization: str | None = Header(default=None),
) -> PreferencesPayload:
    email = _require_user(authorization)
    _PREFS[email] = payload
    return payload


@app.get("/api/v1/templates")
def list_templates() -> list[dict]:
    return [
        {"id": "classic-single", "name": "Classic Single Column", "category": "ATS-Safe"},
        {"id": "modern-tech", "name": "Modern Engineering", "category": "Technical"},
    ]


@app.get("/api/v1/resumes", response_model=List[ResumeMetadataRecord])
def list_resumes(authorization: str | None = Header(default=None)) -> List[ResumeMetadataRecord]:
    email = _require_user(authorization)
    return _RESUMES.get(email, [])


@app.post("/api/v1/resumes", response_model=ResumeMetadataRecord)
def create_resume_metadata(
    payload: ResumeMetadataCreate,
    authorization: str | None = Header(default=None),
) -> ResumeMetadataRecord:
    email = _require_user(authorization)
    record = ResumeMetadataRecord(
        **payload.model_dump(),
        id=secrets.token_hex(8),
        created_at=datetime.now(timezone.utc),
    )
    _RESUMES.setdefault(email, []).append(record)
    return record


@app.get("/api/v1/resumes/{resume_id}/versions")
def list_resume_versions(
    resume_id: str,
    authorization: str | None = Header(default=None),
) -> list[dict]:
    email = _require_user(authorization)
    records = _RESUMES.get(email, [])
    match = next((r for r in records if r.id == resume_id), None)
    if not match:
        raise HTTPException(status_code=404, detail="Resume metadata not found")
    return [{"version": 1, "created_at": match.created_at.isoformat()}]


@app.delete("/api/v1/resumes/{resume_id}")
def delete_resume_metadata(
    resume_id: str,
    authorization: str | None = Header(default=None),
) -> dict:
    email = _require_user(authorization)
    records = _RESUMES.get(email, [])
    _RESUMES[email] = [r for r in records if r.id != resume_id]
    return {"deleted": resume_id}
