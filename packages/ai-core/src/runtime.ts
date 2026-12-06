import type { RuntimeMode } from '@resume-alterer/shared-schemas';

export interface HardwareCapabilities {
  hasWebGPU: boolean;
  hasShaderF16: boolean;
  maxBufferSize: number;
  hasWasmSimd: boolean;
  hasCrossOriginIsolation: boolean;
  recommendedMode: RuntimeMode;
  recommendedModelId: string;
}

export async function detectHardwareCapabilities(): Promise<HardwareCapabilities> {
  const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { gpu?: { requestAdapter: () => Promise<{ features: Set<string>; limits?: { maxBufferSize?: number } } | null> } }) : undefined;
  const hasCrossOriginIsolation =
    typeof globalThis !== 'undefined' &&
    Boolean((globalThis as unknown as { crossOriginIsolated?: boolean }).crossOriginIsolated);

  let hasWebGPU = false;
  let hasShaderF16 = false;
  let maxBufferSize = 0;

  if (nav?.gpu) {
    try {
      const adapter = await nav.gpu.requestAdapter();
      if (adapter) {
        hasWebGPU = true;
        hasShaderF16 = adapter.features?.has('shader-f16') ?? false;
        maxBufferSize = adapter.limits?.maxBufferSize ?? 0;
      }
    } catch {
      hasWebGPU = false;
    }
  }

  const hasWasmSimd = typeof WebAssembly !== 'undefined';

  const recommendedMode: RuntimeMode = 'deterministic-local';
  const recommendedModelId = 'byok-or-deterministic';

  return {
    hasWebGPU,
    hasShaderF16,
    maxBufferSize,
    hasWasmSimd,
    hasCrossOriginIsolation,
    recommendedMode,
    recommendedModelId,
  };
}
