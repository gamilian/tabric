import { CompletionResult } from './contracts';

export interface CompletionCacheKeyInput {
  prefix: string;
  suffix: string;
  language: string;
  filePath: string;
  providerMode: 'local' | 'cloud' | 'hybrid';
  nearbySymbols: string[];
  imports: string[];
  memoryHits: string[];
  reponame: string;
  maxPromptChars: number;
  maxMemoryHits?: number;
}

export interface CompletionCache {
  get(key: unknown): CompletionResult | undefined;
  set(key: unknown, value: CompletionResult): void;
  clear(): void;
}

export function createCompletionCache(): CompletionCache {
  const entries = new Map<string, CompletionResult>();

  return {
    get(key: unknown): CompletionResult | undefined {
      return entries.get(readCacheKey(key));
    },
    set(key: unknown, value: CompletionResult): void {
      entries.set(readCacheKey(key), value);
    },
    clear(): void {
      entries.clear();
    },
  };
}

export function createCompletionCacheKey(input: CompletionCacheKeyInput): string {
  return JSON.stringify({
    prefix: input.prefix,
    suffix: input.suffix,
    language: input.language,
    filePath: input.filePath,
    providerMode: input.providerMode,
    nearbySymbols: input.nearbySymbols,
    imports: input.imports,
    memoryHits: input.memoryHits,
    reponame: input.reponame,
    maxPromptChars: input.maxPromptChars,
    maxMemoryHits: input.maxMemoryHits ?? null,
  });
}

function readCacheKey(key: unknown): string {
  if (typeof key !== 'string' || !key) {
    throw new Error('Completion cache keys must be non-empty strings.');
  }

  return key;
}
