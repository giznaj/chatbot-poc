import { pipeline } from '@huggingface/transformers';
import type { ProgressInfo, TextGenerationPipeline } from '@huggingface/transformers';
import { makeAnswerPresentable } from './answer';
import type { Evidence } from './retrieval';

export type ModelStatus =
  | 'loading'
  | 'ready'
  | 'fallback'
  | 'error';

export interface ModelUpdate {
  status: ModelStatus;
  message: string;
}

const MODEL_ID = 'HuggingFaceTB/SmolLM2-135M-Instruct';
let generatorPromise: Promise<TextGenerationPipeline> | undefined;
let activeRuntime: 'WebGPU' | 'CPU/WASM' | undefined;

function isWebGpuAvailable(): boolean {
  return typeof navigator !== 'undefined' && 'gpu' in navigator;
}

async function createGenerator(
  onUpdate: (update: ModelUpdate) => void,
): Promise<TextGenerationPipeline> {
  const onProgress = (progress: ProgressInfo) => {
    if (progress.status === 'progress' && typeof progress.progress === 'number') {
      const percent = Math.round(progress.progress);
      onUpdate({ status: 'loading', message: `Downloading model files… ${percent}%` });
    } else if (progress.status === 'initiate') {
      onUpdate({ status: 'loading', message: `Downloading ${progress.file ?? 'model files'}…` });
    }
  };

  if (isWebGpuAvailable()) {
    try {
      onUpdate({ status: 'loading', message: 'Preparing the language model with WebGPU…' });
      const generator = await pipeline<'text-generation'>('text-generation', MODEL_ID, {
        device: 'webgpu',
        dtype: 'q4',
        progress_callback: onProgress,
      });
      activeRuntime = 'WebGPU';
      return generator;
    } catch (error) {
      console.warn('WebGPU initialization failed; trying CPU/WASM instead.', error);
      onUpdate({
        status: 'fallback',
        message: 'WebGPU could not start. Falling back to CPU; generation may be slower.',
      });
    }
  } else {
    onUpdate({
      status: 'fallback',
      message: 'WebGPU is not available in this browser. Using CPU/WASM; generation may be slower.',
    });
  }

  onUpdate({ status: 'loading', message: 'Preparing the language model with CPU/WASM…' });
  const generator = await pipeline<'text-generation'>('text-generation', MODEL_ID, {
    device: 'wasm',
    dtype: 'q4',
    progress_callback: onProgress,
  });
  activeRuntime = 'CPU/WASM';
  return generator;
}

function getGenerator(onUpdate: (update: ModelUpdate) => void): Promise<TextGenerationPipeline> {
  if (!generatorPromise) {
    generatorPromise = createGenerator(onUpdate).catch((error: unknown) => {
      generatorPromise = undefined;
      throw error;
    });
  }
  return generatorPromise;
}

export async function answerFromEvidence(
  question: string,
  evidence: Evidence[],
  onUpdate: (update: ModelUpdate) => void,
): Promise<string> {
  const generator = await getGenerator(onUpdate);
  onUpdate({
    status: activeRuntime === 'CPU/WASM' ? 'fallback' : 'ready',
    message: `${activeRuntime ?? 'Browser'} language model ready.`,
  });

  const sourceText = evidence
    .map((item) => `[Evidence ${item.number}]\n${item.text}`)
    .join('\n\n');
  const result = await generator(
    [
      {
        role: 'system',
        content:
          'You are an airline knowledge assistant. Answer the question directly in one or two short sentences, ' +
          'using only facts stated in the evidence excerpts. Do not invent airline policies, prices, schedules, ' +
          'or booking steps. If no excerpt directly answers the question, reply exactly: ' +
          '"The available airline documents do not specify that." Do not list evidence labels, document names, ' +
          'or citations; the references are displayed separately.',
      },
      {
        role: 'user',
        content: `Evidence excerpts:\n${sourceText}\n\nQuestion: ${question}\n\nDirect answer:`,
      },
    ],
    { max_new_tokens: 100, temperature: 0.2, do_sample: false },
  );

  const generated = result[0]?.generated_text;
  const answer = generated?.at(-1)?.content;
  if (typeof answer !== 'string' || !answer.trim()) {
    throw new Error('The language model returned an empty answer.');
  }
  return makeAnswerPresentable(answer, evidence);
}
