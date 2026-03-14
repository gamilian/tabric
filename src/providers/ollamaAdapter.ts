import { LocalProviderConfig } from '../core/config';
import {
  CompletionRequest,
  CompletionResult,
  NormalizedProviderError,
  createInsertCompletionResult,
  createNormalizedProviderError,
} from '../core/contracts';

type FetchHeaders = Record<string, string>;

type FetchInit = {
  method?: string;
  headers?: FetchHeaders;
  body?: string;
  signal?: AbortSignal;
};

type FetchResponse = {
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
  text: () => Promise<string>;
};

type FetchLike = (input: string, init?: FetchInit) => Promise<FetchResponse>;

export interface OllamaCompletionArgs {
  prompt: string;
  request: CompletionRequest;
  config: LocalProviderConfig;
  signal?: AbortSignal;
}

export interface OllamaAdapter {
  complete(args: OllamaCompletionArgs): Promise<CompletionResult>;
}

export function createOllamaAdapter(args: { fetch?: FetchLike } = {}): OllamaAdapter {
  const fetchImpl = args.fetch ?? defaultFetch;

  return {
    async complete({ prompt, request, config, signal }: OllamaCompletionArgs): Promise<CompletionResult> {
      const abortController = new AbortController();
      let cancelled = false;
      let timedOut = false;
      let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
      let removeAbortListener: (() => void) | undefined;

      if (signal) {
        if (signal.aborted) {
          cancelled = true;
          abortController.abort();
        } else {
          const onAbort = () => {
            cancelled = true;
            abortController.abort();
          };

          signal.addEventListener('abort', onAbort, { once: true });
          removeAbortListener = () => signal.removeEventListener('abort', onAbort);
        }
      }

      if (request.timeoutMs > 0) {
        timeoutHandle = setTimeout(() => {
          timedOut = true;
          abortController.abort();
        }, request.timeoutMs);
      }

      try {
        const response = await fetchImpl(buildGenerateUrl(config.endpoint), {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            model: config.model,
            prompt,
            suffix: request.suffix,
            stream: false,
          }),
          signal: abortController.signal,
        });

        if (!response.ok) {
          throw createNormalizedProviderError(
            'unavailable',
            `Ollama request failed with status ${response.status}: ${await readErrorMessage(response)}`,
          );
        }

        const payload = await response.json();
        const insertText = readCompletionText(payload);

        return createInsertCompletionResult(insertText, {
          kind: 'local',
          id: 'ollama',
        });
      } catch (error) {
        throw normalizeProviderError(error, {
          timeoutMs: request.timeoutMs,
          cancelled,
          timedOut,
        });
      } finally {
        if (timeoutHandle) {
          clearTimeout(timeoutHandle);
        }

        removeAbortListener?.();
      }
    },
  };
}

function buildGenerateUrl(endpoint: string): string {
  return `${endpoint.replace(/\/+$/, '')}/api/generate`;
}

async function readErrorMessage(response: FetchResponse): Promise<string> {
  const body = await response.text();

  if (!body) {
    return 'unknown error';
  }

  try {
    const parsed = JSON.parse(body) as { error?: unknown };
    if (typeof parsed.error === 'string' && parsed.error.trim()) {
      return parsed.error;
    }
  } catch {
  }

  return body;
}

function readCompletionText(payload: unknown): string {
  if (!payload || typeof payload !== 'object') {
    throw createNormalizedProviderError(
      'invalid_response',
      'Ollama response must be an object.',
    );
  }

  const candidate = payload as { response?: unknown };
  if (typeof candidate.response !== 'string') {
    throw createNormalizedProviderError(
      'invalid_response',
      'Ollama response must include a string response field.',
    );
  }

  return candidate.response;
}

function normalizeProviderError(
  error: unknown,
  context: { timeoutMs: number; cancelled: boolean; timedOut: boolean },
): NormalizedProviderError {
  if (isNormalizedProviderError(error)) {
    return error;
  }

  if (isAbortError(error)) {
    if (context.timedOut) {
      return createNormalizedProviderError(
        'timeout',
        `Ollama request timed out after ${context.timeoutMs}ms.`,
      );
    }

    if (context.cancelled) {
      return createNormalizedProviderError('timeout', 'Ollama request was cancelled.');
    }
  }

  if (error instanceof SyntaxError) {
    return createNormalizedProviderError('invalid_response', error.message);
  }

  const message = error instanceof Error ? error.message : 'Unknown Ollama provider error.';

  return createNormalizedProviderError('unavailable', `Ollama request failed: ${message}`);
}

function isAbortError(error: unknown): error is Error {
  return error instanceof Error && error.name === 'AbortError';
}

function isNormalizedProviderError(error: unknown): error is NormalizedProviderError {
  if (!error || typeof error !== 'object') {
    return false;
  }

  const candidate = error as Partial<NormalizedProviderError>;
  return (
    (candidate.code === 'timeout' ||
      candidate.code === 'unavailable' ||
      candidate.code === 'invalid_response') &&
    typeof candidate.message === 'string' &&
    typeof candidate.retryable === 'boolean'
  );
}

async function defaultFetch(input: string, init?: FetchInit): Promise<FetchResponse> {
  return (await fetch(input, init)) as FetchResponse;
}
