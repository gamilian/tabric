import { CloudProviderConfig, LocalProviderConfig, V1Config } from './config';
import { CompletionRequest, CompletionResult } from './contracts';
import { buildPromptContext } from './contextAssembler';
import { buildFimPrompt } from './promptBuilder';
import { CompletionCache, CompletionCacheKeyInput, createCompletionCacheKey } from './cache';

export interface CompletionControllerRequest extends CompletionRequest {
  nearbySymbols: string[];
  imports: string[];
  memoryHits: string[];
  reponame: string;
  maxPromptChars: number;
  maxMemoryHits?: number;
  allowCache?: boolean;
}

export interface LocalCompletionAdapter {
  complete(args: {
    prompt: string;
    request: CompletionRequest;
    config: LocalProviderConfig;
    signal?: AbortSignal;
  }): Promise<CompletionResult>;
}

export interface CloudCompletionAdapter {
  complete(args: {
    prompt: string;
    request: CompletionRequest;
    config: CloudProviderConfig;
    signal?: AbortSignal;
  }): Promise<CompletionResult>;
}

export interface CompletionController {
  requestCompletion(request: CompletionControllerRequest): Promise<CompletionResult>;
}

export class StaleCompletionError extends Error {
  constructor(message = 'Completion request became stale.') {
    super(message);
    this.name = 'StaleCompletionError';
  }
}

type PendingOperation = {
  id: number;
  abortController: AbortController;
  timeoutHandle?: ReturnType<typeof setTimeout>;
  settled: boolean;
  resolve: (value: CompletionResult) => void;
  reject: (reason: unknown) => void;
};

export function createCompletionController(args: {
  config: V1Config;
  debounceMs?: number;
  localAdapter: LocalCompletionAdapter;
  cloudAdapter: CloudCompletionAdapter;
  cache?: CompletionCache;
}): CompletionController {
  const debounceMs = Math.max(args.debounceMs ?? 75, 0);
  let nextOperationId = 0;
  let pendingOperation: PendingOperation | undefined;

  return {
    requestCompletion(request: CompletionControllerRequest): Promise<CompletionResult> {
      cancelPendingOperation();

      const cacheKey = request.allowCache ? createCompletionCacheKey(toCacheKeyInput(request)) : undefined;
      if (cacheKey && args.cache) {
        const cachedResult = args.cache.get(cacheKey);
        if (cachedResult) {
          return Promise.resolve(cachedResult);
        }
      }

      return new Promise<CompletionResult>((resolve, reject) => {
        const operation: PendingOperation = {
          id: nextOperationId++,
          abortController: new AbortController(),
          settled: false,
          resolve,
          reject,
        };

        pendingOperation = operation;
        operation.timeoutHandle = setTimeout(async () => {
          try {
            const result = await runCompletion(args.config, request, operation.abortController.signal, {
              localAdapter: args.localAdapter,
              cloudAdapter: args.cloudAdapter,
            });

            if (operation.settled || pendingOperation?.id !== operation.id) {
              return;
            }

            if (cacheKey && args.cache) {
              args.cache.set(cacheKey, result);
            }

            settleOperation(operation, { type: 'resolve', value: result });
          } catch (error) {
            if (operation.settled) {
              return;
            }

            if (operation.abortController.signal.aborted || pendingOperation?.id !== operation.id) {
              settleOperation(operation, {
                type: 'reject',
                value: new StaleCompletionError(),
              });
              return;
            }

            settleOperation(operation, { type: 'reject', value: error });
          }
        }, debounceMs);
      });
    },
  };

  function cancelPendingOperation(): void {
    if (!pendingOperation || pendingOperation.settled) {
      return;
    }

    const operation = pendingOperation;
    settleOperation(operation, {
      type: 'reject',
      value: new StaleCompletionError(),
    });
    operation.abortController.abort();
  }

  function settleOperation(
    operation: PendingOperation,
    outcome: { type: 'resolve'; value: CompletionResult } | { type: 'reject'; value: unknown },
  ): void {
    if (operation.settled) {
      return;
    }

    operation.settled = true;
    if (operation.timeoutHandle) {
      clearTimeout(operation.timeoutHandle);
    }

    if (pendingOperation?.id === operation.id) {
      pendingOperation = undefined;
    }

    if (outcome.type === 'resolve') {
      operation.resolve(outcome.value);
      return;
    }

    operation.reject(outcome.value);
  }
}

async function runCompletion(
  config: V1Config,
  request: CompletionControllerRequest,
  signal: AbortSignal,
  adapters: { localAdapter: LocalCompletionAdapter; cloudAdapter: CloudCompletionAdapter },
): Promise<CompletionResult> {
  const prompt = buildFimPrompt(
    buildPromptContext({
      prefix: request.prefix,
      suffix: request.suffix,
      language: request.language,
      filePath: request.filePath,
      nearbySymbols: request.nearbySymbols,
      imports: request.imports,
      memoryHits: request.memoryHits,
      maxChars: request.maxPromptChars,
      maxMemoryHits: request.maxMemoryHits,
    }),
    { reponame: request.reponame },
  );

  if (request.providerMode === 'local') {
    return adapters.localAdapter.complete({
      prompt,
      request,
      config: config.localProvider,
      signal,
    });
  }

  if (request.providerMode === 'cloud') {
    return adapters.cloudAdapter.complete({
      prompt,
      request,
      config: config.cloudProvider,
      signal,
    });
  }

  try {
    const localResult = await adapters.localAdapter.complete({
      prompt,
      request,
      config: config.localProvider,
      signal,
    });

    if (localResult.insertText.trim().length > 0) {
      return localResult;
    }
  } catch {
  }

  return adapters.cloudAdapter.complete({
    prompt,
    request,
    config: config.cloudProvider,
    signal,
  });
}

function toCacheKeyInput(request: CompletionControllerRequest): CompletionCacheKeyInput {
  return {
    prefix: request.prefix,
    suffix: request.suffix,
    language: request.language,
    filePath: request.filePath,
    providerMode: request.providerMode,
    nearbySymbols: request.nearbySymbols,
    imports: request.imports,
    memoryHits: request.memoryHits,
    reponame: request.reponame,
    maxPromptChars: request.maxPromptChars,
    maxMemoryHits: request.maxMemoryHits,
  };
}
