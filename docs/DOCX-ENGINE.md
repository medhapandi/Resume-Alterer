# DOCX Preservation & Manipulation Engine (`DOCX-ENGINE.md`)

**Agent:** Agent 2 — DOCX Engineering Researcher  
**Status:** Phase 0 Approved Strategy (PoC Validated in `poc/`)  

---

## 1. Executive Summary

Modifying an existing `.docx` in the browser without corrupting its layout is the highest-risk engineering area of Resume Alterer. Unlike plain-text or Markdown editors, a `.docx` file is an **Open Packaging Conventions (OPC) ZIP archive** containing dozens of interrelated XML parts, styles, relationships, themes, numbering definitions, and embedded media.

**Core Architectural Rule:**  
The document engine **must never** extract text, discard the original package, and reconstruct a new `.docx` from scratch (e.g., via `docx` npm generator or HTML-to-DOCX). Instead, it performs **surgical, package-preserving OOXML manipulation** on a working copy of the original ZIP archive using `JSZip` and a lossless XML DOM/node-preserving parser.

---

## 2. OOXML Package Anatomy

A standard resume `.docx` contains:
- `[Content_Types].xml` — MIME types for all parts in the package.
- `_rels/.rels` — Package-level relationships.
- `word/document.xml` — Primary body content (`<w:body>`, `<w:p>`, `<w:tbl>`, `<w:sectPr>`).
- `word/styles.xml` — Named paragraph, character, and table styles (`Heading1`, `Normal`, etc.).
- `word/numbering.xml` — Bullet and numbered list definitions (`<w:num>`, `<w:abstractNum>`).
- `word/_rels/document.xml.rels` — Hyperlinks (`r:id`), images, headers, footers.
- `word/header*.xml`, `word/footer*.xml` — Running headers/footers.
- `word/theme/theme1.xml`, `word/settings.xml`, `word/fontTable.xml`, `word/media/*` — Must remain **byte-for-byte untouched**.

---

## 3. The Run-Fragmentation Problem (`<w:r>` / `<w:t>`)

In WordprocessingML, a visually continuous sentence is frequently split across multiple `<w:r>` (run) elements due to:
- Partial bold/italic/color formatting (e.g., `Led ` + **team of 5** + ` engineers`).
- Word spell-check / grammar proof markers (`<w:proofErr>`).
- Revision IDs (`w:rsidR`, `w:rsidRPr`) inserted by Microsoft Word on every edit session.
- Bookmarks (`<w:bookmarkStart>`, `<w:bookmarkEnd>`) or hyperlinks (`<w:hyperlink>`).

```xml
<w:p w:rsidR="00A12B3C">
  <w:pPr><w:pStyle w:val="ListBullet"/></w:pPr>
  <w:r><w:t xml:space="preserve">Built </w:t></w:r>
  <w:proofErr w:type="spellStart"/>
  <w:r><w:rPr><w:b/></w:rPr><w:t>React</w:t></w:r>
  <w:proofErr w:type="spellEnd"/>
  <w:r><w:t xml:space="preserve"> dashboards for analytics.</w:t></w:r>
</w:p>
```

### Run-Aware Text Replacement Algorithm
1. **Paragraph Indexing (`DocNodeId`)**: Assign deterministic structural IDs to every editable paragraph and table cell (e.g., `p:0`, `tbl:0/tr:1/tc:0/p:0`).
2. **Run Map Construction**: For a target `<w:p>`, collect all child `<w:r>` elements (and `<w:hyperlink>` child runs), recording each `<w:t>`'s character offset `[start, end)` in the concatenated paragraph string, alongside its `<w:rPr>` (run properties).
3. **Surgical Replacement**:
   - **Whole-paragraph / bullet rewrite** (most common in resume tailoring): Preserve `<w:pPr>` (bullets, alignment, spacing, borders). If the original paragraph had uniform `<w:rPr>` across all runs, collapse the text runs into the **first** `<w:r>` (retaining its `<w:rPr>`), set `xml:space="preserve"`, and remove the redundant trailing text runs while preserving non-text elements (e.g., `<w:bookmarkStart>`).
   - **Mixed-format paragraph**: Map unchanged prefix/suffix spans to their original `<w:r>` elements, and replace only the targeted span while inheriting the primary `<w:rPr>` of the replaced span.
   - **Hyperlink preservation**: Never strip `<w:hyperlink r:id="...">` wrappers; update only the inner `<w:t>` if the display text changes.

---

## 4. Library Comparison

| Library | Role | Pros | Cons | Decision |
| :--- | :--- | :--- | :--- | :--- |
| **JSZip** | ZIP/OPC container read & write | Mature, pure JS/TS, works in Web Workers & browsers, preserves untouched files verbatim | Loads archive in memory (mitigated by file-size limits) | **Selected** |
| **@xmldom/xmldom** (or browser `DOMParser` / `XMLSerializer`) | Lossless XML DOM manipulation | Preserves XML namespaces (`w:`, `r:`, `wp:`), attributes, comments, and node order | `DOMParser` not available inside Web Workers in all browsers (`@xmldom/xmldom` works everywhere) | **Selected (`@xmldom/xmldom` for Worker compatibility)** |
| **fast-xml-parser** | JS object XML parser | Fast for read-only extraction | Lossy round-tripping on mixed-content OOXML nodes & namespace prefixes | **Rejected for write-back** |
| **Mammoth.js** | DOCX → HTML/text | Good for quick plain-text inspection | Strips layout/styles; cannot write DOCX | **Optional read-only helper only** |
| **docx-preview** | Browser DOCX → HTML/CSS preview | Renders paragraphs, tables, styles, margins client-side | CSS pagination ≠ exact Word pagination; font substitution possible | **Selected for live UI preview** |
| **PDF.js** | PDF rendering & inspection | Renders exported/reference PDFs in-browser | Read-only PDF viewer | **Selected for PDF verification** |
| **LibreOffice (`soffice --headless`)** | Reference DOCX → PDF converter | High-fidelity pagination & layout engine | Server/desktop CLI only (used in QA/CI, not in-browser offline export) | **Selected for QA visual regression** |

---

## 5. Browser PDF Export Strategy

Since LibreOffice is not available in a pure client-side offline browser environment:
1. **Primary Export**: **DOCX** (100% lossless OOXML package generated by `JSZip` in-browser).
2. **Client-Side PDF Export**: Render the modified DOCX via `docx-preview` into an isolated print-ready container with `@page` CSS rules matching `word/document.xml`'s `<w:pgSz>` and `<w:pgMar>`, then export via browser print-to-PDF (`window.print()`) or vector-preserving canvas/PDF generation, **clearly labeled** as a browser-rendered preview PDF (recommending DOCX → Word/LibreOffice for pixel-exact ATS/print submission when exact pagination is critical).

---

## 6. Layout Overflow Strategy

1. **Character-Count & Line-Budget Heuristic**: Compute the original paragraph's character count and approximate visual width (accounting for font size in `<w:sz>` and column/margin width in `<w:pgSz>` / `<w:pgMar>`).
2. **Concise Rewrite Pass**: If a proposed rewrite exceeds the original length budget by >10–15% (risking an extra line wrap or page spill), automatically request a concise alternative from the local LLM.
3. **User Approval Gate**: Present both the standard and concise variants to the user. **Never** silently shrink font sizes (`<w:sz>`), reduce line spacing, or delete unrelated bullets.

---

## 7. Known Complex Formatting Limitations

- **Text Boxes & DrawingML (`<w:txbxContent>`, `<mc:AlternateContent>`)**: Text inside floating shapes/textboxes uses duplicated fallback/choice XML trees; Phase 1 will treat text inside `<mc:Choice>` / `<w:txbxContent>` as read-only or explicitly flagged until dedicated dual-tree editing is tested.
- **Tracked Changes (`<w:ins>`, `<w:del>`)**: Documents with active unaccepted Word Track Changes must be warned on upload; editing inside `<w:del>` is blocked.
- **Content Controls (`<w:sdt>`)**: Structured Document Tags wrapping resume sections require descending into `<w:sdtContent>` to locate `<w:p>` nodes.
- **Font Substitution in Browser Preview**: If a resume uses proprietary fonts (e.g., Calibri, Garamond) not installed on the user's OS, `docx-preview` falls back to system sans/serif fonts, which can slightly alter preview line-wrapping compared to Microsoft Word.

---

## 8. Proof-of-Concept Plan (Validated in `poc/`)

1. Generate a multi-run `.docx` fixture containing fragmented runs (`<w:proofErr>`, bold/italic spans, bullet list, table cell, hyperlink).
2. Run a Node/Bun script using `JSZip` + `@xmldom/xmldom` to perform run-aware replacement while preserving `<w:pPr>`, `<w:rPr>`, and `<w:hyperlink>`.
3. Convert both original and modified `.docx` to PDF via `libreoffice --headless --convert-to pdf` and verify zero XML corruption, preserved styling, and intact page count.
