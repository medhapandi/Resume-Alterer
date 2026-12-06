# Optional FastAPI Backend Specification (`API-SPECIFICATION.md`)

**Milestone:** M0.6 — Backend Architecture & API Boundaries  
**Status:** Phase 0 Approved Contract  

---

## 1. Architectural Boundary

The FastAPI backend (`apps/api`) is **strictly optional**. The core Resume Alterer workflow (DOCX upload, parsing, local AI inference, matching, rewriting, preview, and DOCX/PDF export) **must work 100% offline** with the backend unreachable.

### Hard Prohibitions
- **No AI inference endpoints** (no Gemini, OpenAI, Anthropic, or server-side LLM calls).
- **No resume file or extracted resume text uploads by default.**
- Synchronization endpoints store **metadata only** (resume title, target role, local hash, version timestamp) unless a future opt-in feature is explicitly consented to under a dedicated privacy policy.

---

## 2. Technology Stack (`apps/api`)
- **Framework:** FastAPI (Python 3.11+)
- **Validation:** Pydantic v2
- **ORM & Migrations:** SQLAlchemy 2.0 + Alembic
- **Database:** PostgreSQL
- **Auth:** JWT (Access + Refresh tokens) with Argon2/bcrypt password hashing

---

## 3. Endpoint Contracts (`/api/v1`)

### Health
- `GET /api/v1/health` → `200 OK`
  ```json
  { "status": "ok", "version": "0.1.0", "database": "connected" }
  ```

### Authentication
- `POST /api/v1/auth/register` — Create optional user account (`email`, `password`).
- `POST /api/v1/auth/login` — Issue short-lived access JWT + HTTP-only refresh cookie/token.
- `POST /api/v1/auth/refresh` — Rotate refresh token.
- `GET /api/v1/users/me` — Return authenticated user profile (`id`, `email`, `created_at`).

### User Preferences
- `GET /api/v1/users/preferences` — Retrieve UI/model preferences (e.g., preferred model tier, theme).
- `PUT /api/v1/users/preferences` — Update preferences (`preferred_model_id`, `concise_mode_default`).

### Templates
- `GET /api/v1/templates` — List curated, public resume template metadata (non-PII).

### Optional Metadata Synchronization
- `GET /api/v1/resumes` — List synced resume metadata records for the user.
- `POST /api/v1/resumes` — Create metadata record (`local_doc_id`, `display_name`, `target_role`, `sha256_hash`). Rejects any payload containing raw `file_bytes` or `extracted_text`.
- `GET /api/v1/resumes/{id}/versions` — List version metadata timestamps and change counts.
- `DELETE /api/v1/resumes/{id}` — Delete metadata record.

---

## 4. Database Schema Boundaries (PostgreSQL)

| Table | Columns (Summary) | PII / Resume Content? |
| :--- | :--- | :--- |
| `users` | `id`, `email`, `password_hash`, `is_active`, `created_at` | Account email only |
| `user_preferences` | `user_id`, `preferred_model_id`, `ui_settings_json`, `updated_at` | None |
| `resume_metadata` | `id`, `user_id`, `local_doc_id`, `display_name`, `target_role`, `sha256_hash`, `created_at` | **No resume text or DOCX bytes** |
| `resume_versions` | `id`, `resume_id`, `version_number`, `approved_change_count`, `created_at` | **No diff text** |
| `templates` | `id`, `slug`, `name`, `category`, `preview_url` | None |

---

## 5. Offline Degradation Behavior

When `GET /api/v1/health` fails or `navigator.onLine === false`:
- The React app suppresses auth/sync prompts, displays an unobtrusive **"Offline / Local Mode"** badge, and routes all preference persistence to `localStorage` / `IndexedDB`.
- Core resume tailoring remains 100% functional.
