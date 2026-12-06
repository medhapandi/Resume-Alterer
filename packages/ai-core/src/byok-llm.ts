import type { BYOKProvider, RuntimeMode } from '@resume-alterer/shared-schemas';
import type { LLMCompletionClient } from './pipeline';

export interface BYOKConfig {
  provider: BYOKProvider;
  apiKey: string;
  model?: string; // Optional: empty/auto discovers best available model from provider
  customBaseUrl?: string;
}

export interface BYOKProviderPreset {
  provider: BYOKProvider;
  label: string;
  keyPlaceholder: string;
  supportsDiscovery: boolean;
}

export const BYOK_PROVIDER_PRESETS: BYOKProviderPreset[] = [
  {
    provider: 'gemini',
    label: 'Google Gemini',
    keyPlaceholder: 'Paste Google AI Studio key (AIza...)',
    supportsDiscovery: true,
  },
  {
    provider: 'openai',
    label: 'OpenAI (ChatGPT)',
    keyPlaceholder: 'Paste OpenAI API key (sk-...)',
    supportsDiscovery: true,
  },
  {
    provider: 'anthropic',
    label: 'Anthropic (Claude)',
    keyPlaceholder: 'Paste Anthropic API key (sk-ant-...)',
    supportsDiscovery: true,
  },
  {
    provider: 'custom',
    label: 'Custom (OpenAI-Compatible)',
    keyPlaceholder: 'Paste provider API key',
    supportsDiscovery: true,
  },
];

export interface VerifiedBYOKClient extends LLMCompletionClient {
  resolvedModel: string;
  availableModels: string[];
  testConnection(): Promise<{
    ok: boolean;
    model: string;
    provider: BYOKProvider;
    availableModels: string[];
  }>;
}

function extractJsonObject(raw: string): string {
  const cleaned = raw.trim().replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  const match = cleaned.match(/\{[\s\S]*\}/);
  return match ? match[0] : cleaned;
}

function parseProviderError(rawText: string, status: number, label: string): string {
  let detail = rawText.slice(0, 400);
  try {
    const parsed = JSON.parse(rawText) as { error?: { message?: string } | string; message?: string };
    if (typeof parsed.error === 'object' && parsed.error?.message) {
      detail = parsed.error.message;
    } else if (typeof parsed.error === 'string') {
      detail = parsed.error;
    } else if (parsed.message) {
      detail = parsed.message;
    }
  } catch {
    // keep raw text slice
  }
  return `${label} API error (${status}): ${detail}`;
}

/**
 * Queries the provider's live /models endpoint using the user's API key
 * so we never rely on hardcoded/stale model names.
 */
export async function discoverProviderModels(config: BYOKConfig): Promise<string[]> {
  const apiKey = config.apiKey.trim();
  if (!apiKey) throw new Error('API key is required.');

  if (config.provider === 'gemini') {
    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=100', {
      headers: { 'x-goog-api-key': apiKey },
    });
    if (!res.ok) {
      throw new Error(parseProviderError(await res.text().catch(() => ''), res.status, 'Gemini'));
    }
    const data = (await res.json()) as {
      models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
    };
    const candidates = (data.models ?? [])
      .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
      .map((m) => (m.name ?? '').replace(/^models\//, ''))
      .filter((id) => id && !/embedding|imagen|veo|aqa|tts|audio/i.test(id));

    // Rank fast/lite free-tier friendly models first (newest flash-lite -> flash -> others)
    return candidates.sort((a, b) => {
      const score = (id: string) => {
        let s = 0;
        if (/flash-lite/i.test(id)) s += 30;
        else if (/flash/i.test(id)) s += 20;
        if (/latest/i.test(id)) s += 5;
        if (/exp|preview/i.test(id)) s -= 5;
        return s;
      };
      return score(b) - score(a);
    });
  }

  if (config.provider === 'anthropic') {
    const res = await fetch('https://api.anthropic.com/v1/models', {
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
    });
    if (!res.ok) {
      throw new Error(parseProviderError(await res.text().catch(() => ''), res.status, 'Anthropic'));
    }
    const data = (await res.json()) as { data?: Array<{ id?: string }> };
    const ids = (data.data ?? []).map((m) => m.id ?? '').filter(Boolean);
    return ids.sort((a, b) => (/haiku/i.test(b) ? 1 : 0) - (/haiku/i.test(a) ? 1 : 0));
  }

  const baseUrl =
    config.provider === 'openai'
      ? 'https://api.openai.com/v1'
      : config.customBaseUrl!.trim().replace(/\/+$/, '');

  const res = await fetch(`${baseUrl}/models`, {
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  if (!res.ok) {
    throw new Error(parseProviderError(await res.text().catch(() => ''), res.status, 'Provider'));
  }
  const data = (await res.json()) as { data?: Array<{ id?: string }> };
  const ids = (data.data ?? []).map((m) => m.id ?? '').filter(Boolean);
  if (config.provider === 'openai') {
    return ids
      .filter((id) => /^gpt-|^o[134]/i.test(id) && !/audio|realtime|transcribe|tts|image/i.test(id))
      .sort((a, b) => (/mini/i.test(b) ? 1 : 0) - (/mini/i.test(a) ? 1 : 0));
  }
  return ids;
}

async function invokeModelJson<T>(
  config: BYOKConfig,
  model: string,
  systemPrompt: string,
  userPrompt: string
): Promise<T> {
  const apiKey = config.apiKey.trim();

  if (config.provider === 'gemini') {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig: {
          temperature: 0.2,
          maxOutputTokens: 4096,
          responseMimeType: 'application/json',
        },
      }),
    });
    if (!res.ok) {
      throw new Error(parseProviderError(await res.text().catch(() => ''), res.status, 'Gemini'));
    }
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '{}';
    return JSON.parse(extractJsonObject(text)) as T;
  }

  if (config.provider === 'anthropic') {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify({
        model,
        max_tokens: 4096,
        temperature: 0.2,
        system: `${systemPrompt}\nRespond ONLY with valid JSON.`,
        messages: [{ role: 'user', content: userPrompt }],
      }),
    });
    if (!res.ok) {
      throw new Error(parseProviderError(await res.text().catch(() => ''), res.status, 'Anthropic'));
    }
    const data = (await res.json()) as {
      content?: Array<{ type: string; text?: string }>;
    };
    const text = data.content?.find((c) => c.type === 'text')?.text ?? '{}';
    return JSON.parse(extractJsonObject(text)) as T;
  }

  const baseUrl =
    config.provider === 'openai'
      ? 'https://api.openai.com/v1'
      : config.customBaseUrl!.trim().replace(/\/+$/, '');

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      max_tokens: 4096,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: `${systemPrompt}\nRespond ONLY with valid JSON.` },
        { role: 'user', content: userPrompt },
      ],
    }),
  });
  if (!res.ok) {
    throw new Error(parseProviderError(await res.text().catch(() => ''), res.status, 'Provider'));
  }
  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = data.choices?.[0]?.message?.content ?? '{}';
  return JSON.parse(extractJsonObject(text)) as T;
}

export function createBYOKClient(config: BYOKConfig): VerifiedBYOKClient {
  const apiKey = config.apiKey.trim();
  if (!apiKey) {
    throw new Error('API key is required.');
  }
  if (config.provider === 'custom' && !config.customBaseUrl?.trim()) {
    throw new Error('Custom Base URL is required for Custom provider.');
  }

  let resolvedModel = config.model?.trim() ?? '';
  let availableModels: string[] = [];
  const mode: RuntimeMode = 'byok-llm';

  async function ensureModel(): Promise<string> {
    if (resolvedModel) return resolvedModel;
    availableModels = await discoverProviderModels(config);
    if (availableModels.length === 0) {
      throw new Error('No compatible text-generation models found for this API key.');
    }
    resolvedModel = availableModels[0];
    return resolvedModel;
  }

  async function completeJson<T>(systemPrompt: string, userPrompt: string): Promise<T> {
    const model = await ensureModel();
    return invokeModelJson<T>(config, model, systemPrompt, userPrompt);
  }

  async function testConnection(): Promise<{
    ok: boolean;
    model: string;
    provider: BYOKProvider;
    availableModels: string[];
  }> {
    if (availableModels.length === 0) {
      try {
        availableModels = await discoverProviderModels(config);
      } catch (err) {
        if (!config.model?.trim()) throw err;
      }
    }

    const candidates = config.model?.trim()
      ? [config.model.trim()]
      : availableModels.slice(0, 6);

    if (candidates.length === 0) {
      throw new Error('No models found on this API key. Enter a model ID manually or check key permissions.');
    }

    let lastError: Error | null = null;
    for (const candidate of candidates) {
      try {
        const ping = await invokeModelJson<{ status?: string }>(
          config,
          candidate,
          'Return valid JSON with key "status" set to "ok".',
          'Ping'
        );
        if (ping && typeof ping === 'object') {
          resolvedModel = candidate;
          return {
            ok: true,
            model: candidate,
            provider: config.provider,
            availableModels,
          };
        }
      } catch (err) {
        lastError = err instanceof Error ? err : new Error(String(err));
      }
    }

    throw lastError ?? new Error('Unable to connect to any available model on this API key.');
  }

  return {
    mode,
    get resolvedModel() {
      return resolvedModel;
    },
    get availableModels() {
      return availableModels;
    },
    completeJson,
    testConnection,
  };
}
