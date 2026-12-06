import {
  createBYOKClient,
  runTailoringPipeline,
  type BYOKConfig,
  type LLMCompletionClient,
} from '@resume-alterer/ai-core';
import type { DocNode, RuntimeMode } from '@resume-alterer/shared-schemas';

type WorkerRequest =
  | { type: 'TEST_BYOK'; config: BYOKConfig }
  | {
      type: 'RUN_PIPELINE';
      nodes: DocNode[];
      jdText: string;
      mode: RuntimeMode;
      byokConfig?: BYOKConfig;
      userInstructions?: string[];
    };

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;

  if (msg.type === 'TEST_BYOK') {
    try {
      const client = createBYOKClient(msg.config);
      const result = await client.testConnection();
      self.postMessage({
        type: 'BYOK_VERIFIED',
        provider: result.provider,
        model: result.model,
        availableModels: result.availableModels,
      });
    } catch (err) {
      self.postMessage({
        type: 'BYOK_ERROR',
        message: err instanceof Error ? err.message : 'API key verification failed.',
      });
    }
    return;
  }

  if (msg.type === 'RUN_PIPELINE') {
    try {
      let client: LLMCompletionClient | undefined;
      let progressMsg = 'Refreshing ATS score & proposals...';

      if (msg.mode === 'byok-llm' && msg.byokConfig?.apiKey.trim()) {
        client = createBYOKClient(msg.byokConfig);
        progressMsg = `Tailoring with ${msg.byokConfig.provider}...`;
      }

      self.postMessage({ type: 'PROGRESS', progress: 10, message: progressMsg });

      const result = await runTailoringPipeline(
        msg.nodes,
        msg.jdText,
        client,
        msg.userInstructions ?? [],
        (progress, message) => {
          self.postMessage({ type: 'PROGRESS', progress, message });
        }
      );
      self.postMessage({ type: 'PROGRESS', progress: 100, message: 'Complete' });
      self.postMessage({ type: 'PIPELINE_RESULT', result });
    } catch (err) {
      self.postMessage({
        type: 'ERROR',
        message: err instanceof Error ? err.message : 'AI pipeline failed.',
      });
    }
  }
};
