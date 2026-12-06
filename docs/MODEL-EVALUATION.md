# Local AI Model Evaluation & Selection (`MODEL-EVALUATION.md`)

**Agent:** Agent 3 — Local AI Research Engineer  
**Status:** Phase 0 Shortlist & Benchmark Plan  

---

## 1. Executive Summary

Resume Alterer requires an open-weight small language model (SLM) that runs **100% locally in the browser**, follows strict JSON schemas without hallucinating candidate facts, and produces crisp, professional English resume rewrites.

**Critical Runtime Finding:**  
WebLLM (`@mlc-ai/web-llm`) and Transformers.js (`@huggingface/transformers`) **do not share model formats**:
- **WebLLM** requires **MLC-compiled weights** (`q4f16_1-MLC`, `q4f32_1-MLC`) and runs **strictly on WebGPU** (it has no CPU/WASM LLM inference fallback).
- **Transformers.js v3 / ONNX Runtime Web** requires **ONNX weights** (`q4`, `q4f16`, `int8`) and supports both WebGPU and **WASM (CPU)** execution.

Therefore, candidate models must be evaluated separately for the **WebGPU Primary Path (WebLLM)** and the **CPU/WASM Fallback Path (Transformers.js / ONNX Runtime Web)**.

---

## 2. Candidate Model Comparison Matrix

All four requested families were investigated for licensing, context window, quantization, and runtime availability:

| Model Family & Variant | Params | License & Commercial Terms | Max Context | WebLLM (WebGPU) | Transformers.js (ONNX / WASM) | Structured JSON Support |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Qwen2.5-3B-Instruct** | 3.09B | **Apache 2.0** (Unrestricted commercial use) | 128K (32K practical in browser) | Yes (`Qwen2.5-3B-Instruct-q4f16_1-MLC`, ~1.8–2.0 GB) | Yes (ONNX Community / Xenova) | **Excellent** (XGrammar schema-constrained in WebLLM) |
| **Qwen2.5-1.5B-Instruct** | 1.54B | **Apache 2.0** (Unrestricted commercial use) | 128K | Yes (`Qwen2.5-1.5B-Instruct-q4f16_1-MLC`, ~1.0 GB) | Yes (viable for CPU/WASM) | **Good** (XGrammar schema-constrained in WebLLM) |
| **Qwen2.5-0.5B-Instruct** | 0.49B | **Apache 2.0** (Unrestricted commercial use) | 128K | Yes (~400 MB) | Yes (fast CPU/WASM) | **Moderate** (needs strict schema + few-shot) |
| **Llama-3.2-3B-Instruct** | 3.21B | **Llama 3.2 Community License** (Commercial allowed <700M MAU; AUP applies) | 128K | Yes (`Llama-3.2-3B-Instruct-q4f16_1-MLC`, ~1.9 GB) | Yes | **Good–Excellent** |
| **Llama-3.2-1B-Instruct** | 1.24B | **Llama 3.2 Community License** (<700M MAU; AUP applies) | 128K | Yes (`Llama-3.2-1B-Instruct-q4f16_1-MLC`, ~750 MB) | Yes | **Moderate–Good** |
| **Gemma-2-2B-it** | 2.61B | **Gemma Terms of Use** (Commercial allowed; Prohibited Use Policy pass-through) | 8,192 | Yes (`gemma-2-2b-it-q4f16_1-MLC`, ~1.6 GB) | Yes | **Good** (tighter 8K context limit) |
| **SmolLM2-1.7B-Instruct** | 1.71B | **Apache 2.0** (Unrestricted commercial use) | 8,192 | Yes (`SmolLM2-1.7B-Instruct-q4f16_1-MLC`, ~1.0 GB) | Yes (ONNX native) | **Moderate** (strong speed, weaker complex reasoning) |
| **SmolLM2-360M-Instruct** | 360M | **Apache 2.0** (Unrestricted commercial use) | 8,192 | Yes (~250 MB) | Yes (very fast WASM) | **Low** (too small for reliable fact-grounded rewriting) |

---

## 3. Initial Benchmark Shortlist

We select **4 primary benchmark candidates** (no model is approved for production until benchmarked on Profiles A, B, and C):

1. **Primary WebGPU Target (Quality-First): `Qwen2.5-3B-Instruct` (`q4f16_1-MLC`)**
   - *Rationale:* Apache 2.0 license, strong instruction following, 128K context capacity, and native WebLLM + XGrammar JSON schema enforcement.
2. **Secondary WebGPU Target (Balanced / iGPU): `Llama-3.2-3B-Instruct` (`q4f16_1-MLC`) & `Qwen2.5-1.5B-Instruct` (`q4f16_1-MLC`)**
   - *Rationale:* Compare Llama 3.2's English prose fluency against Qwen2.5-1.5B's ~1 GB VRAM footprint for shared-memory integrated GPUs.
3. **Lightweight / CPU-WASM Target: `Qwen2.5-1.5B-Instruct` (ONNX q4) & `SmolLM2-1.7B-Instruct` (ONNX q4)**
   - *Rationale:* Apache 2.0 licensed, under 1.2 GB download, viable for testing ONNX Runtime Web WASM throughput on CPU-only laptops.
4. **Compact Fallback Comparison: `Gemma-2-2B-it` (`q4f16_1-MLC`)**
   - *Rationale:* Evaluate whether 8,192 context is sufficient for multi-page resumes + long JDs (note: 8K context is a potential bottleneck when including few-shot examples and JSON schemas).

---

## 4. Structured Output Reliability

- **WebLLM Path:** Use **XGrammar** logit masking via `response_format: { type: "json_object", schema: JSON.stringify(schema) }`. This guarantees 100% syntactically valid JSON matching the Zod-derived JSON Schema at decode time.
- **Transformers.js / ONNX Path:** Does not natively include XGrammar logit masking out-of-the-box; requires **prompt-enforced JSON + Zod validation + deterministic retry/repair** (up to 2 retries on parse/schema failure).

---

## 5. Benchmark Protocol & Acceptance Thresholds

Each shortlisted model must be benchmarked across **Profile A (CPU-only)**, **Profile B (Intel iGPU WebGPU)**, and **Profile C (Dedicated GPU WebGPU)** using a standardized 10-case Resume + JD evaluation suite:

| Metric | Target (WebGPU - Profile B/C) | Target (CPU/WASM - Profile A) |
| :--- | :--- | :--- |
| **Initial Download Size** | ≤ 2.2 GB | ≤ 1.2 GB |
| **Cold Model Load Time** | ≤ 15 s (cached) | ≤ 20 s (cached) |
| **Time to First Token (TTFT)** | ≤ 2.0 s | ≤ 6.0 s |
| **Decode Speed** | ≥ 15 tok/s | ≥ 4 tok/s (usable for short bullet rewrites) |
| **JSON Schema Compliance** | 100% (with XGrammar) | ≥ 95% (with Zod retry) |
| **Fabrication / Hallucination Rate** | 0% undetected fabrications | 0% undetected fabrications |

---

## 6. Future Fine-Tuning Strategy (Post-Phase 0)

Fine-tuning is explicitly **deferred** until baseline benchmarks are complete. If baseline rewrites show tone drift or excessive length:
1. Curate a PII-scrubbed Resume + JD instruction dataset (synthetic + anonymized).
2. Fine-tune the winning Apache 2.0 baseline (e.g., `Qwen2.5-1.5B` or `3B`) using **QLoRA**.
3. Evaluate against an unseen holdout set for zero hallucination increase.
4. Quantize (`q4f16_1`) and compile via **MLC-LLM** (for WebLLM) and **Optimum/ONNX** (for Transformers.js).
