# Resume Alterer

A **client-first, browser-based AI resume tailoring studio** that analyzes `.docx` resumes against a target Job Description across 6 ATS pillars, tailors content via surgical OOXML patching, and exports both **DOCX** and **pixel-exact PDF** while preserving the original Word layout, styles, tables, symbols, and embedded images.

## Core Capabilities

- **DOCX-Only Source Import + Dual Export:** Import `.docx` resumes (file picker locks once a document is loaded until explicitly removed) and export both **tailored `.docx`** and **exact-layout PDF** matching Word margins and formatting.
- **Surgical OOXML Engine (`packages/document-core`):** Parses fragmented `<w:r>` runs, tables, `<w:ins>` / `<w:sdt>` wrappers, `<w:sym>` glyphs, `<w:drawing>` images, and `<w:txbxContent>` text boxes while preserving `styles.xml` and document formatting.
- **6-Pillar ATS Studio & JD Refiner (`packages/ai-core`):** Filters JD noise/boilerplate, extracts knockout screening criteria, scores 6 weighted ATS pillars, highlights missing keywords, and supports interactive chat instructions in **Redesign Studio Prompt**.
- **BYOK Multi-Provider AI + Local Vault:** Supports **Google Gemini**, **OpenAI**, **Anthropic**, and **Custom OpenAI-Compatible** endpoints with automatic model discovery and local **Web Crypto (AES-GCM)** credential encryption (`keyVault.ts`), plus a deterministic local fallback mode.
- **Fact & Integrity Guardrails:** Flags fabricated metrics, unsupported technologies, and degree substitutions before export.

## Workspace Structure

```text
apps/
  web/                   # React 18 + Vite 6 + Tailwind v4 + Zustand studio UI
  api/                   # Optional FastAPI metadata service
packages/
  document-core/         # OOXML parser and surgical DOCX patcher
  ai-core/               # 6-pillar ATS analyzer, JD refiner, BYOK LLM client, fact validator
  shared-schemas/        # Zod schemas and TypeScript domain types
docs/                    # Architecture, security, and specification docs
```

## Quick Start

### Prerequisites
- [Bun](https://bun.sh/) (`>= 1.x`)

### Install & Run Locally

```bash
bun install
bun run dev
```

### Test & Build

```bash
# Run unit tests across packages/
bun test packages/

# Type-check and build production bundle (apps/web/dist)
bun run build

# Preview production build locally
bun run preview
```

## Deployment

`apps/web` compiles to a static bundle in `apps/web/dist` with pre-configured routing and caching for static hosts:

- **GitHub Pages:** Automated via [.github/workflows/deploy.yml](.github/workflows/deploy.yml) on push to `main`. Enable **Settings → Pages → Source: GitHub Actions** in your repository.
- **Vercel:** Uses [vercel.json](vercel.json) (`bun install`, `bun run build`, output `apps/web/dist`).
- **Netlify:** Uses [netlify.toml](netlify.toml) (`bun run build`, publish `apps/web/dist`).
- **Cloudflare Pages / Static Hosts:** Build with `bun run build` and serve `apps/web/dist` with SPA fallback to `/index.html`.

## Documentation

- [System Architecture](docs/ARCHITECTURE.md)
- [Product & Technical Requirements](docs/REQUIREMENTS.md)
- [DOCX Preservation Engine](docs/DOCX-ENGINE.md)
- [Resume Intelligence & Fact-Validation Pipeline](docs/AI-PIPELINE.md)
- [Security & Privacy Specification](docs/SECURITY.md)
- [Privacy Guarantees](docs/PRIVACY.md)
