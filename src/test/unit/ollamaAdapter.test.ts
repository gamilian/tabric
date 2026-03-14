import * as assert from 'assert';

import { CompletionRequest, CompletionResult, NormalizedProviderError } from '../../core/contracts';
import { LocalProviderConfig } from '../../core/config';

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

type OllamaAdapter = {
  complete(args: {
    prompt: string;
    request: CompletionRequest;
    config: LocalProviderConfig;
    signal?: AbortSignal;
  }): Promise<CompletionResult>;
};

type OllamaAdapterModule = {
  createOllamaAdapter(args?: { fetch?: FetchLike }): OllamaAdapter;
};

function loadAdapter(): OllamaAdapterModule {
  return require('../../providers/ollamaAdapter') as OllamaAdapterModule;
}

function createRequest(overrides: Partial<CompletionRequest> = {}): CompletionRequest {
  return {
    prefix: 'const total = ',
    suffix: ';\nreturn total;\n',
    language: 'typescript',
    filePath: 'src/example.ts',
    providerMode: 'local',
    timeoutMs: 50,
    ...overrides,
  };
}

function createLocalConfig(overrides: Partial<LocalProviderConfig> = {}): LocalProviderConfig {
  return {
    id: 'ollama',
    endpoint: 'http://localhost:11434',
    model: 'qwen2.5-coder:7b',
    ...overrides,
  };
}

function createAbortError(): Error {
  const error = new Error('The operation was aborted.');
  error.name = 'AbortError';
  return error;
}

describe('ollama adapter maps completion response', () => {
  it('forms an ollama generate request and maps the response into an insert result', async () => {
    let capturedCall: FetchCall | undefined;
    const fetch: FetchLike = async (input, init) => {
      capturedCall = { input, init };

      return {
        ok: true,
        status: 200,
        async json() {
          return {
            model: 'qwen2.5-coder:7b',
            created_at: '2026-03-08T00:00:00Z',
            response: 'calculateTotal(items)',
            done: true,
            done_reason: 'stop',
          };
        },
        async text() {
          return JSON.stringify({ response: 'calculateTotal(items)' });
        },
      };
    };

    const adapter = loadAdapter().createOllamaAdapter({ fetch });
    const request = createRequest();
    const config = createLocalConfig();

    const result = await adapter.complete({
      prompt: 'Repo: tabric\n<|fim_prefix|>const total = <|fim_suffix|>;\nreturn total;\n<|fim_middle|>',
      request,
      config,
    });

    assert.ok(capturedCall);
    assert.strictEqual(capturedCall?.input, 'http://localhost:11434/api/generate');
    assert.strictEqual(capturedCall?.init?.method, 'POST');
    assert.deepStrictEqual(capturedCall?.init?.headers, {
      'content-type': 'application/json',
    });
    assert.deepStrictEqual(JSON.parse(capturedCall?.init?.body ?? '{}'), {
      model: 'qwen2.5-coder:7b',
      prompt: 'Repo: tabric\n<|fim_prefix|>const total = <|fim_suffix|>;\nreturn total;\n<|fim_middle|>',
      suffix: ';\nreturn total;\n',
      stream: false,
    });
    assert.deepStrictEqual(result, {
      kind: 'insert',
      insertText: 'calculateTotal(items)',
      provider: {
        kind: 'local',
        id: 'ollama',
      },
    });
  });
});

describe('ollama adapter cancels request', () => {
  it('passes an abort signal to fetch and normalizes cancellation into a timeout error', async () => {
    const abortController = new AbortController();
    let seenSignal: AbortSignal | undefined;
    const fetch: FetchLike = async (_input, init) => {
      seenSignal = init?.signal;

      return await new Promise<ResponseLike>((_resolve, reject) => {
        init?.signal?.addEventListener(
          'abort',
          () => reject(createAbortError()),
          { once: true },
        );
      });
    };

    const adapter = loadAdapter().createOllamaAdapter({ fetch });
    const request = createRequest({ timeoutMs: 500 });

    const pending = adapter.complete({
      prompt: '<|fim_prefix|>const value = <|fim_suffix|>\n<|fim_middle|>',
      request,
      config: createLocalConfig(),
      signal: abortController.signal,
    });

    abortController.abort();

    await assert.rejects(
      pending,
      (error: NormalizedProviderError) => {
        assert.strictEqual(seenSignal?.aborted, true);
        assert.deepStrictEqual(error, {
          code: 'timeout',
          message: 'Ollama request was cancelled.',
          retryable: true,
        });

        return true;
      },
    );
  });
});

describe('ollama adapter normalizes provider errors', () => {
  it('maps unavailable HTTP failures into the shared provider-error shape', async () => {
    const fetch: FetchLike = async () => ({
      ok: false,
      status: 503,
      async json() {
        return { error: 'model is loading' };
      },
      async text() {
        return JSON.stringify({ error: 'model is loading' });
      },
    });

    const adapter = loadAdapter().createOllamaAdapter({ fetch });

    await assert.rejects(
      () =>
        adapter.complete({
          prompt: '<|fim_prefix|>x<|fim_suffix|>y<|fim_middle|>',
          request: createRequest(),
          config: createLocalConfig(),
        }),
      (error: NormalizedProviderError) => {
        assert.deepStrictEqual(error, {
          code: 'unavailable',
          message: 'Ollama request failed with status 503: model is loading',
          retryable: true,
        });

        return true;
      },
    );
  });

  it('maps malformed provider payloads into invalid_response errors', async () => {
    const fetch: FetchLike = async () => ({
      ok: true,
      status: 200,
      async json() {
        return {
          model: 'qwen2.5-coder:7b',
          done: true,
        };
      },
      async text() {
        return JSON.stringify({ model: 'qwen2.5-coder:7b', done: true });
      },
    });

    const adapter = loadAdapter().createOllamaAdapter({ fetch });

    await assert.rejects(
      () =>
        adapter.complete({
          prompt: '<|fim_prefix|>x<|fim_suffix|>y<|fim_middle|>',
          request: createRequest(),
          config: createLocalConfig(),
        }),
      (error: NormalizedProviderError) => {
        assert.deepStrictEqual(error, {
          code: 'invalid_response',
          message: 'Ollama response must include a string response field.',
          retryable: false,
        });

        return true;
      },
    );
  });

  it('maps request timeouts into retryable timeout errors', async () => {
    let seenSignal: AbortSignal | undefined;
    const fetch: FetchLike = async (_input, init) => {
      seenSignal = init?.signal;

      return await new Promise<ResponseLike>((_resolve, reject) => {
        init?.signal?.addEventListener(
          'abort',
          () => reject(createAbortError()),
          { once: true },
        );
      });
    };

    const adapter = loadAdapter().createOllamaAdapter({ fetch });

    await assert.rejects(
      () =>
        adapter.complete({
          prompt: '<|fim_prefix|>x<|fim_suffix|>y<|fim_middle|>',
          request: createRequest({ timeoutMs: 5 }),
          config: createLocalConfig(),
        }),
      (error: NormalizedProviderError) => {
        assert.strictEqual(seenSignal?.aborted, true);
        assert.deepStrictEqual(error, {
          code: 'timeout',
          message: 'Ollama request timed out after 5ms.',
          retryable: true,
        });

        return true;
      },
    );
  });
});
