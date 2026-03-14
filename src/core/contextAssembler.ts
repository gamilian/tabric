export interface BuildPromptContextInput {
  prefix: string;
  suffix: string;
  language: string;
  filePath: string;
  nearbySymbols: string[];
  imports: string[];
  memoryHits: string[];
  maxChars: number;
  maxMemoryHits?: number;
}

export interface PromptContext {
  prefix: string;
  suffix: string;
  language: string;
  filePath: string;
  nearbySymbols: string[];
  imports: string[];
  memoryHits: string[];
}

function trimSuffixStart(value: string, maxChars: number): string {
  if (value.length <= maxChars) {
    return value;
  }

  return value.slice(0, maxChars);
}

function trimPrefixEnd(value: string, maxChars: number): string {
  if (value.length <= maxChars) {
    return value;
  }

  return value.slice(value.length - maxChars);
}

export function buildPromptContext(
  input: BuildPromptContextInput,
): PromptContext {
  const memoryHits = input.memoryHits.slice(0, input.maxMemoryHits ?? 2);
  const reservedForMemory = memoryHits.join('').length > 0 ? 20 : 0;
  const budget = Math.max(input.maxChars - reservedForMemory, 20);
  const prefixBudget = Math.ceil(budget / 2);
  const suffixBudget = Math.floor(budget / 2);

  return {
    prefix: trimPrefixEnd(input.prefix, prefixBudget),
    suffix: trimSuffixStart(input.suffix, suffixBudget),
    language: input.language,
    filePath: input.filePath,
    nearbySymbols: input.nearbySymbols,
    imports: input.imports,
    memoryHits,
  };
}
