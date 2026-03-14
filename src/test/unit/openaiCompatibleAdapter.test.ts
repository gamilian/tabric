import * as assert from 'assert';

import { CloudProviderConfig } from '../../core/config';
import { CompletionRequest, CompletionResult, NormalizedProviderError } from '../../core/contracts';

type FetchCall = {
  input: string;
  init?: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
    signal?: AbortSignal;
  };
};

type ResponseLike = {
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
  text: () => Promise<string>;
};

type FetchLike = (input: string, init?: FetchCall['init']) => Promise<ResponseLike>;

type OpenAICompatibleAdapter = {
  complete(args: {
    prompt: string;
    request: CompletionRequest;
    config: CloudProviderConfig;
    signal?: AbortSignal;
  }): Promise<CompletionResult>;
};

type OpenAICompatibleAdapterModule = {
  createOpenAICompatibleAdapter(args?: {
    fetch?: FetchLike;
    getEnv?: (name: string) => string | undefined;
  }): OpenAICompatibleAdapter;
};

function loadAdapter(): OpenAICompatibleAdapterModule {
  return require('../../providers/openaiCompatibleAdapter') as OpenAICompatibleAdapterModule;
}

function createRequest(overrides: Partial<CompletionRequest> = {}): CompletionRequest {
  return {
    prefix: 'const total = ',
    suffix: ';\nreturn total;\n',
    language: 'typescript',
    filePath: 'src/example.ts',
    providerMode: 'cloud',
    timeoutMs: 50,
    ...overrides,
  };
}

function createCloudConfig(overrides: Partial<CloudProviderConfig> = {}): CloudProviderConfig {
  return {
    id: 'openai-compatible',
    endpoint: 'https://api.example.com/v1',
    model: 'code-model',
    apiKeyEnvVar: 'OPENAI_API_KEY',
    ...overrides,
  };
}

function createAbortError(): Error {
  const error = new Error('The operation was aborted.');
  error.name = 'AbortError';
  return error;
}

describe('openai compatible adapter maps completion response', () => {
  it('forms an openai-compatible completion request and maps the response into an insert result', async () => {
    let capturedCall: FetchCall | undefined;
    const fetch: FetchLike = async (input, init) => {
      capturedCall = { input, init };

      return {
        ok: true,
        status: 200,
        async json() {
          return {
            id: 'cmpl-123',
            object: 'text_completion',
            choices: [
              {
                text: 'calculateTotal(items)',
              },
            ],
          };
        },
        async text() {
          return JSON.stringify({ choices: [{ text: 'calculateTotal(items)' }] });
        },
      };
    };

    const adapter = loadAdapter().createOpenAICompatibleAdapter({
      fetch,
      getEnv: (name) => (name === 'OPENAI_API_KEY' ? 'secret-token' : undefined),
    });
    const request = createRequest();
    const config = createCloudConfig();

    const result = await adapter.complete({
      prompt: 'Repo: tabric\n<|fim_prefix|>const total = <|fim_suffix|>;\nreturn total;\n<|fim_middle|>',
      request,
      config,
    });

    assert.ok(capturedCall);
    assert.strictEqual(capturedCall?.input, 'https://api.example.com/v1/completions');
    assert.strictEqual(capturedCall?.init?.method, 'POST');
    assert.deepStrictEqual(capturedCall?.init?.headers, {
      authorization: 'Bearer secret-token',
      'content-type': 'application/json',
    });
    assert.deepStrictEqual(JSON.parse(capturedCall?.init?.body ?? '{}'), {
      model: 'code-model',
      prompt: 'Repo: tabric\n<|fim_prefix|>const total = <|fim_suffix|>;\nreturn total;\n<|fim_middle|>',
      suffix: ';\nreturn total;\n',
    });
    assert.deepStrictEqual(result, {
      kind: 'insert',
      insertText: 'calculateTotal(items)',
      provider: {
        kind: 'cloud',
        id: 'openai-compatible',
      },
    });
  });
});

describe('cloud adapter handles missing credentials', () => {
  it('fails deterministically before sending the request when the configured secret is unavailable', async () => {
    let fetchCalled = false;
    const fetch: FetchLike = async () => {
      fetchCalled = true;
      throw new Error('fetch should not be called');
    };

    const adapter = loadAdapter().createOpenAICompatibleAdapter({
      fetch,
      getEnv: () => undefined,
    });

    await assert.rejects(
      () =>
        adapter.complete({
          prompt: '<|fim_prefix|>x<|fim_suffix|>y<|fim_middle|>',
          request: createRequest(),
          config: createCloudConfig(),
        }),
      (error: NormalizedProviderError) => {
        assert.strictEqual(fetchCalled, false);
        assert.deepStrictEqual(error, {
          code: 'unavailable',
          message: 'OpenAI-compatible credentials are not configured.',
          retryable: true,
        });

        return true;
      },
    );
  });
});

describe('cloud adapter cancels request', () => {
  it('passes an abort signal to fetch and normalizes cancellation into a timeout error', async () => {
    const abortController = new AbortController();
    let seenSignal: AbortSignal | undefined;
    const fetch: FetchLike = async (_input, init) => {
      seenSignal = init?.signal;

      return await new Promise<ResponseLike>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(createAbortError()), { once: true });
      });
    };

    const adapter = loadAdapter().createOpenAICompatibleAdapter({
      fetch,
      getEnv: () => 'secret-token',
    });

    const pending = adapter.complete({
      prompt: '<|fim_prefix|>const value = <|fim_suffix|>\n<|fim_middle|>',
      request: createRequest({ timeoutMs: 500 }),
      config: createCloudConfig(),
      signal: abortController.signal,
    });

    abortController.abort();

    await assert.rejects(
      pending,
      (error: NormalizedProviderError) => {
        assert.strictEqual(seenSignal?.aborted, true);
        assert.deepStrictEqual(error, {
          code: 'timeout',
          message: 'OpenAI-compatible request was cancelled.',
          retryable: true,
        });

        return true;
      },
    );
  });
});

describe('cloud adapter normalizes provider errors', () => {
  it('maps request timeouts into retryable timeout errors', async () => {
    let seenSignal: AbortSignal | undefined;
    const fetch: FetchLike = async (_input, init) => {
      seenSignal = init?.signal;

      return await new Promise<ResponseLike>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(createAbortError()), { once: true });
      });
    };

    const adapter = loadAdapter().createOpenAICompatibleAdapter({
      fetch,
      getEnv: () => 'secret-token',
    });

    await assert.rejects(
      () =>
        adapter.complete({
          prompt: '<|fim_prefix|>x<|fim_suffix|>y<|fim_middle|>',
          request: createRequest({ timeoutMs: 5 }),
          config: createCloudConfig(),
        }),
      (error: NormalizedProviderError) => {
        assert.strictEqual(seenSignal?.aborted, true);
        assert.deepStrictEqual(error, {
          code: 'timeout',
          message: 'OpenAI-compatible request timed out after 5ms.',
          retryable: true,
        });

        return true;
      },
    );
  });
});
