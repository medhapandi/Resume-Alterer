# Product & Technical Requirements (`REQUIREMENTS.md`)

**Milestone:** M0.1 — Product Requirements  
**Status:** Phase 0 Approved  

---

## 1. Functional Requirements

- **FR-1 (DOCX Ingestion):** Accept `.docx` resumes up to 10 MB, parse into an indexed internal representation (`DocNodeId` per paragraph/table cell), and keep the original `ArrayBuffer` immutable.
- **FR-2 (JD Ingestion):** Accept pasted or uploaded plain-text Job Descriptions and sanitize invisible Unicode control characters.
- **FR-3 (Local Analysis & Matching):** Extract `ResumeProfile` and `JobRequirements` locally; classify every JD requirement as `supported`, `partially_supported`, `not_found`, or `not_applicable`.
- **FR-4 (Source-Linked Rewriting):** Generate `ProposedChange` objects containing `originalText`, `proposedText`, `conciseText`, `reason`, and `sourceNodeIds`.
- **FR-5 (Deterministic Fact Validation):** Flag or reject fabricated metrics, unsupported technologies, and altered employers/titles/certifications before user review.
- **FR-6 (Human Approval Gate):** Every change must be explicitly approved, edited, or rejected by the user before modifying the working DOCX copy.
- **FR-7 (Format-Preserving Export):** Export the approved working copy as `.docx` (preserving styles, margins, tables, headers/footers, hyperlinks) and provide browser-rendered PDF export.

---

## 2. Non-Functional Requirements

- **NFR-1 (Zero Cloud AI):** Never transmit resume content or JD text to any remote LLM or external API.
- **NFR-2 (Offline Capability):** After initial online asset and model download, all core workflows must function with zero network connectivity and across browser restarts.
- **NFR-3 (Cache Eviction Resilience):** Detect missing/evicted model caches on startup and prompt for re-download without crashing.
- **NFR-4 (UI Responsiveness):** All DOCX parsing and AI inference must execute off the main thread in Web Workers.
- **NFR-5 (No Silent Design Distortion):** Never silently reduce font sizes or delete unrelated resume items to fit longer rewrites.
- **NFR-6 (Honest Matching):** Never claim an ATS score guarantees an interview or selection.
