# Technical Decisions & ADRs (`TECHNICAL-DECISIONS.md`)

**Milestone:** M0.8 — Consolidated Architecture Decisions  
**Status:** Phase 0 Approved  

---

## ADR-001: Dual-Runtime Local AI (`WebLLM` + `Transformers.js`)
- **Context:** Initial spec considered WebLLM for both WebGPU and CPU/WASM fallback. Research confirmed WebLLM is strictly WebGPU-only for LLM computation.
- **Decision:** Implement a unified `InferenceAdapter` in `packages/ai-core` that routes WebGPU-capable devices to `@mlc-ai/web-llm` (using MLC weights + XGrammar JSON schema enforcement) and CPU-only devices to `@huggingface/transformers` / ONNX Runtime Web (`wasm`, using ONNX `q4` weights + Zod retry).
- **Consequence:** Avoids runtime crashes on CPU-only laptops; requires maintaining separate MLC and ONNX model registry entries.

## ADR-002: Surgical OOXML Manipulation (`JSZip` + `@xmldom/xmldom`)
- **Context:** Rebuilding `.docx` from extracted text or `contenteditable` HTML destroys complex Word styles, tables, themes, and custom XML parts.
- **Decision:** Use `JSZip` + `@xmldom/xmldom` inside a Web Worker to modify only targeted `<w:p>` / `<w:r>` / `<w:t>` nodes in `word/document.xml` on a working copy, leaving all other package parts byte-identical. Validated in `poc/docx_poc.mjs`.
- **Consequence:** Maximum formatting fidelity; complex DrawingML text boxes (`<w:txbxContent>`) are flagged read-only in Phase 1.

## ADR-003: Browser-Side PDF Export vs. Server LibreOffice
- **Context:** Server-side LibreOffice conversion would violate the local-first, no-resume-upload principle.
- **Decision:** In-browser PDF export uses `docx-preview` rendered with `@page` print CSS + browser print-to-PDF. LibreOffice headless is reserved strictly for local QA/CI visual regression testing.
- **Consequence:** 100% offline privacy preserved; UI clearly notes that DOCX → Word/LibreOffice yields pixel-exact pagination when proprietary fonts are involved.

## ADR-004: Primary Benchmark Model Family (`Qwen2.5-Instruct`)
- **Context:** Evaluated Qwen2.5, Llama 3.2, Gemma 2, and SmolLM2.
- **Decision:** Prioritize `Qwen2.5-3B-Instruct` (WebGPU Profile C) and `Qwen2.5-1.5B-Instruct` (Profile B / CPU ONNX Profile A) as primary benchmark candidates due to **Apache 2.0** licensing, 128K context support, and strong structured JSON compliance, alongside `Llama-3.2` and `SmolLM2` comparisons.
- **Consequence:** Clean commercial licensing with zero MAU caps or prohibited-use pass-through obligations.
