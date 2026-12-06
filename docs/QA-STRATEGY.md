# QA & Testing Strategy (`QA-STRATEGY.md`)

**Agent:** Agent 6 — QA & Security Researcher  
**Status:** Phase 0 Test & Validation Plan  

---

## 1. Testing Pillars

1. **DOCX Structural & Visual Regression Testing**
2. **Local AI Quality, Schema, & Fact-Validation Testing**
3. **Offline & Cache-Eviction Testing**
4. **Security & Malformed Input Testing**

---

## 2. DOCX Regression & Visual Comparison

Because valid OOXML does not guarantee visually intact Word layout, every DOCX engine change is tested against a **Golden Resume Corpus** (covering single-column, two-column table layouts, multi-run bold/italic bullets, hyperlinks, headers/footers, and custom fonts):

1. **Structural XML Diff**: Verify untouched package parts (`word/styles.xml`, `word/theme/*`, `word/media/*`, `[Content_Types].xml`) remain **byte-identical**.
2. **Reference PDF Rendering**: Convert both `original.docx` and `modified.docx` using **LibreOffice**:
   ```bash
   libreoffice --headless --convert-to pdf original.docx modified.docx
   ```
3. **Visual & Layout Checks**:
   - Compare PDF page counts (`pdfinfo` / `PDF.js` `numPages`); flag unexpected page count increases.
   - Render PDF pages to PNG (`pdftoppm -png -r 150`) and run pixel/bounding-box comparison on untouched regions (headers, footers, margins, untouched sections) to verify zero displacement.

---

## 3. AI Quality & Fact-Validation Evaluation

- **Deterministic Unit Tests**: Test the Fact Validator against synthetic `ProposedChange` fixtures containing injected metrics (`+40%` → `+85%`), invented technologies (`Kubernetes` when absent), and altered job titles. Assert 100% rejection/flagging rate.
- **Model Benchmark Suite**: Run the 10-case Resume + JD dataset across Profiles A, B, and C, recording TTFT, tokens/sec, peak memory, JSON parse success rate, and human-reviewed rewrite quality.

---

## 4. Offline & Cache-Eviction Test Protocol

Must be executed in a clean browser profile (Chrome/Edge) before any release:
1. **Online Init**: Load app, download model weights, verify `navigator.storage.persist()` and `hasModelInCache()` return `true`.
2. **Hard Restart Offline**: Close browser completely, disable network (DevTools Offline + OS network disconnect), reopen app URL.
3. **Core Workflow Verification**: Upload a `.docx`, paste a JD, run local analysis & rewrite, approve changes, and export `.docx` — assert zero network requests succeed/are required.
4. **Cache Eviction Recovery**: Manually clear site storage/Cache API while offline, reload app, and verify the app displays a clear re-download prompt without crashing.

---

## 5. Phase 0 Risk Register

| ID | Risk | Severity | Mitigation | Verification |
| :--- | :--- | :--- | :--- | :--- |
| R1 | DOCX formatting corruption on multi-run paragraphs | Critical | Run-aware `@xmldom/xmldom` surgery on `JSZip` working copy | `poc/` script + LibreOffice PDF visual diff |
| R2 | WebLLM has no CPU/WASM fallback | High | Dual-runtime `InferenceAdapter` (WebLLM + Transformers.js WASM) | Capability detector unit tests + Profile A benchmark |
| R3 | Model hallucinations / invented skills | Critical | 6-stage pipeline + source-linked IDs + deterministic Fact Validator | Adversarial evaluation suite |
| R4 | Longer rewrites cause 1-page resume to spill to 2 pages | High | Character-budget heuristic + automatic concise rewrite option | LibreOffice page-count regression check |
| R5 | Browser evicts 1–2 GB model cache | Medium | `navigator.storage.persist()` + startup cache check + recovery UI | Cache-eviction manual test protocol |
| R6 | Malicious DOCX ZIP bomb / XXE | High | Pre-decompression size/entry limits + `<!DOCTYPE` rejection | Malformed fixture unit tests |
