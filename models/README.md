# Local AI Models Directory (`models/README.md`)

This directory documents local AI model configurations, checksums, and runtime compatibility for **Resume Alterer**.

## Policy
- **No model weights are committed to Git.** Models are downloaded on demand by the user's browser during online initialization and cached locally in IndexedDB / Cache API.
- **No cloud inference.** All model execution runs locally via WebGPU (`@mlc-ai/web-llm`) or CPU/WASM (`@huggingface/transformers` + ONNX Runtime Web).

## Candidate Model Registry (Phase 0)

| Tier | Model ID | Runtime | Format | Approx. Size | License |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Profile C (Dedicated GPU)** | `Qwen2.5-3B-Instruct-q4f16_1-MLC` | WebLLM (WebGPU) | MLC | ~2.0 GB | Apache 2.0 |
| **Profile B (Integrated GPU)** | `Qwen2.5-1.5B-Instruct-q4f16_1-MLC` | WebLLM (WebGPU) | MLC | ~1.0 GB | Apache 2.0 |
| **Profile B (Alt Prose)** | `Llama-3.2-1B-Instruct-q4f16_1-MLC` | WebLLM (WebGPU) | MLC | ~0.75 GB | Llama 3.2 Community |
| **Profile A (CPU/WASM Fallback)** | `onnx-community/Qwen2.5-1.5B-Instruct` (`q4`) | Transformers.js (WASM) | ONNX | ~1.1 GB | Apache 2.0 |

See [docs/MODEL-EVALUATION.md](../docs/MODEL-EVALUATION.md) and [docs/HARDWARE-COMPATIBILITY.md](../docs/HARDWARE-COMPATIBILITY.md) for full benchmark criteria and fallback rules.
