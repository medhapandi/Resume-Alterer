# Browser Runtime & Hardware Compatibility (`HARDWARE-COMPATIBILITY.md`)

**Agent:** Agent 4 — Browser Runtime & Hardware Engineer  
**Status:** Phase 0 Architecture & Fallback Specification  

---

## 1. Executive Summary

Resume Alterer must run across diverse user laptops without requiring a cloud GPU. Because **WebLLM is strictly WebGPU-only** and has no built-in CPU/WASM fallback, the application implements a **dual-runtime abstraction layer** (`InferenceAdapter`) inside a dedicated **Web Worker**:
- **Primary Runtime:** `@mlc-ai/web-llm` (WebGPU + XGrammar constrained decoding).
- **Fallback Runtime:** `@huggingface/transformers` (ONNX Runtime Web) with `device: "webgpu"` (if WebLLM shader-f16 fails) or `device: "wasm"` (CPU-only fallback).

---

## 2. Hardware Profiles & Memory Budgets

| Profile | Hardware Class | Expected Runtime | VRAM / RAM Budget | Recommended Model Tier |
| :--- | :--- | :--- | :--- | :--- |
| **Profile A** | CPU-only laptop (no WebGPU or blocklisted GPU), 8–16 GB system RAM | Transformers.js + ONNX Runtime Web (`wasm`, multi-threaded SIMD) | ~1.5–2.5 GB browser heap | Small ONNX (`Qwen2.5-1.5B` or `SmolLM2-1.7B` `q4`) or **Unsupported / Warning** if <8 GB RAM |
| **Profile B** | Integrated GPU (e.g., Intel Iris Xe / UHD), WebGPU enabled, shared memory | WebLLM (`q4f16_1-MLC` or `q4f32_1-MLC` if `shader-f16` absent) | ~1.5–3.0 GB shared GPU buffer | `Qwen2.5-1.5B-Instruct` (~1.0 GB) or `Llama-3.2-1B-Instruct` (~0.75 GB) |
| **Profile C** | Dedicated GPU (NVIDIA RTX / AMD Radeon), WebGPU enabled | WebLLM (`q4f16_1-MLC`) | 4–8+ GB dedicated VRAM | `Qwen2.5-3B-Instruct` (~2.0 GB) or `Llama-3.2-3B-Instruct` (~1.9 GB) |

---

## 3. Runtime Detection & Fallback Logic

On startup (inside the AI Worker / capability probe):

```mermaid
flowchart TD
    Start[Probe Browser Capabilities] --> HasGPU{navigator.gpu exists?}
    HasGPU -- No --> CheckWASM{WebAssembly SIMD + Threads?}
    HasGPU -- Yes --> RequestAdapter[requestAdapter]
    RequestAdapter -- null / blocklisted --> CheckWASM
    RequestAdapter -- Adapter OK --> CheckF16{adapter.features.has 'shader-f16'?}
    CheckF16 -- Yes --> WebLLM_F16[Use WebLLM q4f16_1-MLC]
    CheckF16 -- No --> WebLLM_F32[Use WebLLM q4f32_1-MLC or 1.5B]
    CheckWASM -- Yes --> ONNX_WASM[Use Transformers.js ONNX WASM CPU]
    CheckWASM -- No --> Unsupported[Show Hardware Unsupported Notice]
```

### Key Technical Checks
1. **`shader-f16` Feature Detection**: Many older integrated GPUs support WebGPU (`navigator.gpu`) but lack `shader-f16`. Loading a `q4f16_1` MLC model on such hardware throws a WebGPU pipeline creation error; the detector must route to `q4f32_1` or a smaller ONNX model.
2. **`maxBufferSize` & `maxStorageBufferBindingSize`**: Inspect `adapter.limits` before downloading a 2 GB model; if `maxBufferSize < 1 GB`, automatically select the 1B/1.5B tier.
3. **Cross-Origin Isolation (COOP/COEP) for WASM Threads**: Multi-threaded ONNX Runtime Web WASM requires `SharedArrayBuffer`, which requires `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp` headers on the web app host. Without these headers, ONNX WASM falls back to single-threaded execution (significantly slower).

---

## 4. Web Worker Isolation

- **Rule:** Never run model initialization, tokenization, or inference on the main UI thread.
- **WebLLM:** Use `CreateWebWorkerMLCEngine` with a dedicated `ai.worker.ts`.
- **Transformers.js:** Instantiate `pipeline(...)` inside the same worker abstraction (`ai.worker.ts`) and communicate via typed `postMessage` RPC (`INIT_MODEL`, `RUN_STAGE`, `ABORT`, `PROGRESS`).
- **Cancellation:** Support `AbortController` / engine interrupt so the user can cancel a slow CPU rewrite without refreshing the page.

---

## 5. Offline Model & App Caching Strategy

### Two-Layer Persistence
1. **Application Shell (PWA / Service Worker)**:
   - Cache HTML, JS bundles, CSS, WASM binaries (`ort-wasm*.wasm`), and tokenizer assets via **Workbox / Cache API** so the app boots with zero network connectivity.
2. **Model Weights (Cache API / IndexedDB)**:
   - **WebLLM** caches model shards in the browser's **Cache API** (`webllm/model`, `webllm/wasm`) or **IndexedDB** (`useIndexedDBCache: true`).
   - **Transformers.js** caches ONNX files in the **Cache API** (`transformers-cache`).
   - **Persistent Storage Request**: Call `navigator.storage.persist()` during online model download to reduce the risk of browser LRU cache eviction under disk pressure.

### Cache Eviction Detection & Recovery
Before starting an offline session:
1. Check `navigator.storage.estimate()` and verify expected model cache keys exist (via `webllm.hasModelInCache(modelId)` or Cache API `match()`).
2. If assets are missing while `navigator.onLine === false`, display a clear, non-blocking status: *"Local AI model cache was cleared by the browser. Connect to the internet to re-download the ~1.0 GB model."*
3. Resume/document-viewing features remain accessible offline even if the AI model cache is missing.
