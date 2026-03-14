import * as assert from 'assert';

import { V1Config } from '../../core/config';
import { CompletionRequest, CompletionResult, createInsertCompletionResult } from '../../core/contracts';

type CompletionControllerRequest = CompletionRequest & {
  nearbySymbols: string[];
  imports: string[];
  memoryHits: string[];
  reponame: string;
  maxPromptChars: number;
  maxMemoryHits?: number;
  allowCache?: boolean;
};

type ProviderAdapter = {
  complete(args: {
    prompt: string;
    request: CompletionRequest;
    config: unknown;
    signal?: AbortSignal;
  }): Promise<CompletionResult>;
};

type CompletionController = {
  requestCompletion(request: CompletionControllerRequest): Promise<CompletionResult>;
};

type CompletionCache = {
  get(key: unknown): CompletionResult | undefined;
  set(key: unknown, value: CompletionResult): void;
  clear(): void;
};

type CompletionControllerModule = {
  StaleCompletionError: new (message?: string) => Error;
  createCompletionController(args: {
    config: V1Config;
    debounceMs?: number;
    localAdapter: ProviderAdapter;
    cloudAdapter: ProviderAdapter;
    cache?: CompletionCache;
  }): CompletionController;
};

type CacheModule = {
  createCompletionCache(): CompletionCache;
};

function loadController(): CompletionControllerModule {
  return require('../../core/completionController') as CompletionControllerModule;
}

function loadCache(): CacheModule {
  return require('../../core/cache') as CacheModule;
}

function createConfig(): V1Config {
  return {
    providerMode: 'hybrid',
    timeoutMs: 50,
    localProvider: {
      id: 'ollama',
      endpoint: 'http://localhost:11434',
      model: 'qwen2.5-coder:7b',
    },
    cloudProvider: {
      id: 'openai-compatible',
      endpoint: 'https://api.example.com/v1',
      model: 'code-model',
      apiKeyEnvVar: 'OPENAI_API_KEY',
    },
  };
}

function createRequest(overrides: Partial<CompletionControllerRequest> = {}): CompletionControllerRequest {
  return {
    prefix: 'const total = ',
    suffix: ';\nreturn total;\n',
    language: 'typescript',
    filePath: 'src/example.ts',
    providerMode: 'local',
    timeoutMs: 50,
    nearbySymbols: ['calculateTotal'],
    imports: ['import { calculateTotal } from "./math";'],
    memoryHits: ['Prefer repository helpers.'],
    reponame: 'tabric',
    maxPromptChars: 300,
    allowCache: false,
    ...overrides,
  };
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe('controller cancels stale requests', () => {
  it('rejects the stale request and only allows the newest request to complete', async () => {
    let localCallCount = 0;
    let abortedSignals = 0;
    const localAdapter: ProviderAdapter = {
      async complete({ signal }) {
        localCallCount += 1;

        if (localCallCount === 1) {
          return await new Promise<CompletionResult>((_resolve, reject) => {
            signal?.addEventListener(
              'abort',
              () => {
                abortedSignals += 1;
                reject(new Error('aborted stale local request'));
              },
              { once: true },
            );
          });
        }

        return createInsertCompletionResult('freshSuggestion()', {
          kind: 'local',
          id: 'ollama',
        });
      },
    };
    const cloudAdapter: ProviderAdapter = {
      async complete() {
        throw new Error('cloud should not be called');
      },
    };

    const controller = loadController().createCompletionController({
      config: createConfig(),
      debounceMs: 1,
      localAdapter,
      cloudAdapter,
    });

    const first = controller.requestCompletion(createRequest({ prefix: 'const stale = ' }));
    await wait(10);
    const second = controller.requestCompletion(createRequest({ prefix: 'const fresh = ' }));

    await assert.rejects(first, (error: Error) => {
      assert.ok(error instanceof loadController().StaleCompletionError);
      assert.strictEqual(abortedSignals, 1);
      return true;
    });

    const result = await second;
    assert.strictEqual(result.insertText, 'freshSuggestion()');
  });
});

describe('controller reuses cached completion', () => {
  it('returns the cached insert result for a deterministic repeated request', async () => {
    let localCallCount = 0;
    const localAdapter: ProviderAdapter = {
      async complete() {
        localCallCount += 1;
        return createInsertCompletionResult('cachedSuggestion()', {
          kind: 'local',
          id: 'ollama',
        });
      },
    };
    const cloudAdapter: ProviderAdapter = {
      async complete() {
        throw new Error('cloud should not be called');
      },
    };

    const controller = loadController().createCompletionController({
      config: createConfig(),
      debounceMs: 0,
      localAdapter,
      cloudAdapter,
      cache: loadCache().createCompletionCache(),
    });

    const request = createRequest({ allowCache: true, providerMode: 'local' });
    const first = await controller.requestCompletion(request);
    const second = await controller.requestCompletion(request);

    assert.deepStrictEqual(second, first);
    assert.strictEqual(localCallCount, 1);
  });
});

describe('hybrid falls back from local to cloud on empty result', () => {
  it('calls cloud only after the local adapter returns an empty insert string', async () => {
    let localCallCount = 0;
    let cloudCallCount = 0;
    const localAdapter: ProviderAdapter = {
      async complete() {
        localCallCount += 1;
        return createInsertCompletionResult('', {
          kind: 'local',
          id: 'ollama',
        });
      },
    };
    const cloudAdapter: ProviderAdapter = {
      async complete() {
        cloudCallCount += 1;
        return createInsertCompletionResult('cloudSuggestion()', {
          kind: 'cloud',
          id: 'openai-compatible',
        });
      },
    };

    const controller = loadController().createCompletionController({
      config: createConfig(),
      debounceMs: 0,
      localAdapter,
      cloudAdapter,
    });

    const result = await controller.requestCompletion(createRequest({ providerMode: 'hybrid' }));

    assert.deepStrictEqual(result, {
      kind: 'insert',
      insertText: 'cloudSuggestion()',
      provider: {
        kind: 'cloud',
        id: 'openai-compatible',
      },
    });
    assert.strictEqual(localCallCount, 1);
    assert.strictEqual(cloudCallCount, 1);
  });
});
