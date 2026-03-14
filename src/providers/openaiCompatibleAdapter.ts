import { CloudProviderConfig } from '../core/config';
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

type EnvGetter = (name: string) => string | undefined;

export interface OpenAICompatibleCompletionArgs {
  prompt: string;
  request: CompletionRequest;
  config: CloudProviderConfig;
  signal?: AbortSignal;
}

export interface OpenAICompatibleAdapter {
  complete(args: OpenAICompatibleCompletionArgs): Promise<CompletionResult>;
}

export function createOpenAICompatibleAdapter(
  args: { fetch?: FetchLike; getEnv?: EnvGetter } = {},
): OpenAICompatibleAdapter {
  const fetchImpl = args.fetch ?? defaultFetch;
  const getEnv = args.getEnv ?? defaultGetEnv;

  return {
    async complete({ prompt, request, config, signal }: OpenAICompatibleCompletionArgs): Promise<CompletionResult> {
      const apiKey = readApiKey(config, getEnv);
      if (!apiKey) {
        throw createNormalizedProviderError(
          'unavailable',
          'OpenAI-compatible credentials are not configured.',
        );
      }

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
        const response = await fetchImpl(buildCompletionsUrl(config.endpoint), {
          method: 'POST',
          headers: {
            authorization: `Bearer ${apiKey}`,
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            model: config.model,
            prompt,
            suffix: request.suffix,
          }),
          signal: abortController.signal,
        });

        if (!response.ok) {
          throw createNormalizedProviderError(
            'unavailable',
            `OpenAI-compatible request failed with status ${response.status}: ${await readErrorMessage(response)}`,
          );
        }

        const payload = await response.json();
        const insertText = readCompletionText(payload);

        return createInsertCompletionResult(insertText, {
          kind: 'cloud',
          id: 'openai-compatible',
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

function readApiKey(config: CloudProviderConfig, getEnv: EnvGetter): string | undefined {
  const value = getEnv(config.apiKeyEnvVar);
  if (typeof value !== 'string') {
    return undefined;
  }

  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

function buildCompletionsUrl(endpoint: string): string {
  return `${endpoint.replace(/\/+$/, '')}/completions`;
}

async function readErrorMessage(response: FetchResponse): Promise<string> {
  const body = await response.text();

  if (!body) {
    return 'unknown error';
  }

  try {
    const parsed = JSON.parse(body) as { error?: { message?: unknown } | unknown };
    if (typeof parsed.error === 'string' && parsed.error.trim()) {
      return parsed.error;
    }

    if (
      parsed.error &&
      typeof parsed.error === 'object' &&
      typeof (parsed.error as { message?: unknown }).message === 'string' &&
      (parsed.error as { message: string }).message.trim()
    ) {
      return (parsed.error as { message: string }).message;
    }
  } catch {
  }

  return body;
}

function readCompletionText(payload: unknown): string {
  if (!payload || typeof payload !== 'object') {
    throw createNormalizedProviderError(
      'invalid_response',
      'OpenAI-compatible response must be an object.',
    );
  }

  const choices = (payload as { choices?: unknown }).choices;
  if (!Array.isArray(choices) || choices.length === 0) {
    throw createNormalizedProviderError(
      'invalid_response',
      'OpenAI-compatible response must include at least one choice.',
    );
  }

  const firstChoice = choices[0] as { text?: unknown } | undefined;
  if (!firstChoice || typeof firstChoice.text !== 'string') {
    throw createNormalizedProviderError(
      'invalid_response',
      'OpenAI-compatible response must include a string choice text.',
    );
  }

  return firstChoice.text;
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
        `OpenAI-compatible request timed out after ${context.timeoutMs}ms.`,
      );
    }

    if (context.cancelled) {
      return createNormalizedProviderError('timeout', 'OpenAI-compatible request was cancelled.');
    }
  }

  if (error instanceof SyntaxError) {
    return createNormalizedProviderError('invalid_response', error.message);
  }

  const message = error instanceof Error ? error.message : 'Unknown OpenAI-compatible provider error.';
  return createNormalizedProviderError('unavailable', `OpenAI-compatible request failed: ${message}`);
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

function defaultGetEnv(name: string): string | undefined {
  return process.env[name];
}
