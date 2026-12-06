# Security & Privacy Specification (`SECURITY.md`)

**Agent:** Agent 6 — QA & Security Researcher  
**Status:** Phase 0 Security Baseline  

---

## 1. Threat Model Summary

Resume Alterer processes untrusted user-supplied `.docx` files and untrusted Job Description (JD) text locally in the browser. Primary threats include:
1. **Malicious DOCX / ZIP Bombs**: Crafted `.docx` archives with extreme compression ratios causing browser tab OOM crashes.
2. **XML Entity Expansion (XXE / Billion Laughs) & Script Injection**: Malicious XML declarations inside `word/document.xml` or XSS payloads rendered into `docx-preview` HTML.
3. **Prompt Injection via JD or Resume**: Hidden instructions in JDs attempting to hijack the local LLM into fabricating skills or emitting malicious output.
4. **Data Leakage**: Accidental transmission of PII/resume text to remote telemetry, error trackers, or backend logs.

---

## 2. Malicious DOCX & Resource Controls

Before passing any uploaded `.docx` to `@xmldom/xmldom` or `docx-preview`:
- **File Extension & Magic Bytes Check**: Verify `.docx` extension and ZIP local file header (`50 4B 03 04`).
- **Compressed File Size Limit**: Reject files `> 10 MB` (typical resumes are 20 KB–500 KB).
- **ZIP Bomb Protection (Uncompressed Size & Entry Count)**:
  - Inspect `JSZip` entry headers before decompression; abort if total uncompressed size exceeds **50 MB**, any single XML part exceeds **15 MB**, or entry count exceeds **500 files**.
- **XML Safety**:
  - Reject any XML part containing `<!DOCTYPE` or `<!ENTITY` declarations before parsing to neutralize XXE/entity-expansion attacks.
- **HTML Preview Sanitization**:
  - `docx-preview` output must be rendered inside a sandboxed container (or sanitized) with strict **Content-Security-Policy (CSP)** (`script-src 'self' 'wasm-unsafe-eval'`, no inline scripts) so no embedded hyperlink or XML text can execute JS.

---

## 3. Prompt Injection & Untrusted Text Controls

- **Data-Only Delimiters**: JD and resume text are isolated inside explicit data tags and never concatenated into system instructions.
- **Unicode Sanitization**: Strip zero-width characters (`U+200B`–`U+200D`, `U+FEFF`) and bidirectional override characters (`U+202A`–`U+202E`) from JD inputs before analysis.
- **Output Containment**: Even if a prompt injection tricks the local LLM into outputting an unrequested skill, the **deterministic Fact Validator** (`AI-PIPELINE.md` §4) rejects any skill/metric absent from `ResumeProfile`, and the **User Approval Gate** prevents silent application.

---

## 4. Local Data Handling & Telemetry Exclusions

- **Zero Telemetry on Document Content**: Error tracking, analytics, and console logs in production **must never** log `ResumeProfile`, `originalText`, `proposedText`, JD text, or file names.
- **Ephemeral Working Copies**: Original `.docx` `ArrayBuffer`s are kept immutable in memory/IndexedDB only for the active session (or explicitly saved local workspace) with a one-click **"Clear All Local Data"** control.
- **API Security (Optional FastAPI)**:
  - Strict CORS allowlist, rate limiting on `/auth/*`, short-lived JWTs, and Pydantic schema validation that rejects unexpected fields (preventing accidental resume text ingestion).
  - Server request logs must redact `Authorization` headers and never log request bodies on `/resumes` metadata endpoints.
