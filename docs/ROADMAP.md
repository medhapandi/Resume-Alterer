# Implementation Roadmap (`ROADMAP.md`)

**Status:** Phase 0 Approved  

---

## Phase 0 — Architecture & Technical Research (Current)
- [x] M0.1–M0.8: Complete 12 specification documents in `docs/`.
- [x] Validate surgical OOXML run-aware replacement + LibreOffice PDF conversion in `poc/docx_poc.mjs`.
- [ ] Phase 0 sign-off by project owner.

## Phase 1 — Core Local Engines & Benchmarks
- Implement `packages/shared-schemas` (Zod contracts for `ResumeProfile`, `JobRequirements`, `MatchMatrix`, `ProposedChange`).
- Implement `packages/document-core` (`JSZip` + `@xmldom/xmldom` parser, run-aware patcher, ZIP-bomb/XXE guards).
- Implement `packages/ai-core` (`InferenceAdapter` for WebLLM + Transformers.js WASM, 6-stage pipeline, deterministic Fact Validator).
- Execute hardware benchmarks across Profiles A (CPU), B (Intel iGPU), and C (Dedicated GPU).

## Phase 2 — Web Application & Offline PWA (`apps/web`)
- Build React + Vite + Tailwind + shadcn/ui workflow: Upload → JD Input → Match Matrix → Diff/Approval UI → Live `docx-preview` → Export.
- Configure Service Worker + Cache API/IndexedDB persistence and cache-eviction recovery UI.

## Phase 3 — Optional Backend & QA Hardening (`apps/api`)
- Implement FastAPI health, JWT auth, preferences, templates, and metadata-only sync endpoints.
- Run full Golden Resume Corpus visual regression suite and offline restart tests.
