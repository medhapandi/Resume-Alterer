# System Architecture (`ARCHITECTURE.md`)

**Agent:** Agent 1 — Lead Product Architect  
**Status:** Phase 0 Consolidated Specification  

---

## 1. High-Level Architecture

Resume Alterer is a **local-first, browser-based AI application** composed of four major systems:
1. **Frontend Application (`apps/web`)**: React + TypeScript + Vite + Tailwind + shadcn/ui + Zustand + Zod.
2. **Local AI Inference Engine (`packages/ai-core` + `apps/web/src/workers`)**: Web Worker running `@mlc-ai/web-llm` (WebGPU primary) or `@huggingface/transformers` / ONNX Runtime Web (CPU/WASM fallback).
3. **Document Processing Engine (`packages/document-core`)**: Surgical OOXML manipulation via `JSZip` + `@xmldom/xmldom`, live preview via `docx-preview`, PDF inspection via `PDF.js`.
4. **Optional Backend (`apps/api`)**: FastAPI + PostgreSQL + SQLAlchemy + Alembic for optional auth, preferences, templates, and metadata-only sync.

**Core Offline Guarantee:** Systems 1, 2, and 3 execute **100% locally in the browser** and never depend on System 4.

---

## 2. End-to-End Data Flow

```mermaid
flowchart TD
    U[User: DOCX + JD] --> SEC[Security & Size Gate]
    SEC --> PARSE[DOCX Parser: JSZip + xmldom]
    PARSE --> AST[Internal DocNode Map + Immutable Original Buffer]
    AST --> AIW[AI Web Worker: 6-Stage Pipeline]
    AIW --> VAL[Deterministic Fact Validator]
    VAL --> UI[User Review & Approval UI]
    UI --> PATCH[Surgical OOXML Patcher on Working Copy]
    PATCH --> PREV[Visual Preview: docx-preview]
    PREV --> EXP[Local Export: DOCX + Browser Print PDF]
```

---

## 3. System Boundaries

| Responsibility | Frontend + Local Engines | Optional FastAPI Backend |
| :--- | :--- | :--- |
| DOCX upload, parsing, modification, export | **Yes** | **Never** |
| JD input, analysis, matching, rewriting | **Yes** | **Never** |
| LLM inference (WebGPU / WASM) | **Yes** | **Never** |
| Fact validation & user approval | **Yes** | **Never** |
| Offline operation after model download | **Yes** | Degrades gracefully |
| Auth, preferences, metadata-only sync | Local fallback (`IndexedDB`) | **Optional** |

---

## 4. Repository Layout

```text
.
├── apps/
│   ├── web/              # React + Vite + Tailwind + Web Workers
│   └── api/              # Optional FastAPI + PostgreSQL service
├── packages/
│   ├── shared-schemas/   # Zod + JSON Schema contracts
│   ├── document-core/    # Surgical JSZip + xmldom OOXML engine
│   └── ai-core/          # Dual-runtime InferenceAdapter + Fact Validator
├── models/               # Model registry & cache documentation
├── poc/                  # Phase 0 DOCX preservation PoC
└── docs/                 # Phase 0 Technical Specifications
```
