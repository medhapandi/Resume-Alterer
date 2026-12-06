# Privacy Architecture (`PRIVACY.md`)

**Status:** Phase 0 Approved  

---

## Core Privacy Guarantees
1. **Local-Only Document & AI Processing:** Uploaded `.docx` resumes, extracted text, Job Descriptions, and AI-generated rewrites never leave the user's device during core operation.
2. **Zero Cloud LLM Calls:** Resume Alterer contains no remote LLM API keys, no server-side inference endpoints, and no fallback to cloud AI providers.
3. **Metadata-Only Optional Sync:** If a user opts into an account on the optional FastAPI backend, only non-sensitive metadata (`local_doc_id`, `display_name`, `target_role`, `sha256_hash`, version timestamps) is stored. Raw `.docx` bytes and resume text are rejected by the API.
4. **Zero Content Telemetry:** Error logs, performance metrics, and analytics never capture resume text, JD text, file names, or candidate PII.
5. **User Control Over Local Storage:** All browser-cached resumes and workspaces can be wiped immediately via a one-click local data reset.
