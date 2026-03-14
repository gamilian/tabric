export type ProviderMode = 'local' | 'cloud' | 'hybrid';

export type ProviderKind = 'local' | 'cloud';

export type ProviderId = 'ollama' | 'openai-compatible';

export interface ProviderDescriptor {
  kind: ProviderKind;
  id: ProviderId;
}

export interface CompletionRequest {
  prefix: string;
  suffix: string;
  language: string;
  filePath: string;
  providerMode: ProviderMode;
  timeoutMs: number;
}

export interface InsertCompletionResult {
  kind: 'insert';
  insertText: string;
  provider: ProviderDescriptor;
}

export type CompletionResult = InsertCompletionResult;

export type ProviderErrorCode = 'timeout' | 'unavailable' | 'invalid_response';

export interface NormalizedProviderError {
  code: ProviderErrorCode;
  message: string;
  retryable: boolean;
}

export function createInsertCompletionResult(
  insertText: string,
  provider: ProviderDescriptor,
): CompletionResult {
  return {
    kind: 'insert',
    insertText,
    provider,
  };
}

export function parseCompletionResult(input: unknown): CompletionResult {
  if (!input || typeof input !== 'object') {
    throw new Error('Completion result must be an object.');
  }

  const candidate = input as Partial<InsertCompletionResult>;

  if (candidate.kind !== 'insert') {
    throw new Error('V1 completion contract only allows insert results.');
  }

  if (typeof candidate.insertText !== 'string') {
    throw new Error('Completion result insertText must be a string.');
  }

  if (!candidate.provider || typeof candidate.provider !== 'object') {
    throw new Error('Completion result provider is required.');
  }

  const provider = candidate.provider as Partial<ProviderDescriptor>;

  if (
    (provider.kind !== 'local' && provider.kind !== 'cloud') ||
    (provider.id !== 'ollama' && provider.id !== 'openai-compatible')
  ) {
    throw new Error('Completion result provider must use a supported V1 descriptor.');
  }

  return {
    kind: 'insert',
    insertText: candidate.insertText,
    provider: {
      kind: provider.kind,
      id: provider.id,
    },
  };
}

export function createNormalizedProviderError(
  code: ProviderErrorCode,
  message: string,
): NormalizedProviderError {
  return {
    code,
    message,
    retryable: code === 'timeout' || code === 'unavailable',
  };
}
