import { PromptContext } from './contextAssembler';

export interface BuildFimPromptOptions {
  reponame: string;
}

export function buildFimPrompt(
  context: PromptContext,
  options: BuildFimPromptOptions,
): string {
  const importsSection = context.imports.length
    ? `Imports:\n${context.imports.join('\n')}\n`
    : '';
  const symbolsSection = context.nearbySymbols.length
    ? `Nearby symbols:\n${context.nearbySymbols.join('\n')}\n`
    : '';
  const memorySection = context.memoryHits.length
    ? `Memory hints:\n${context.memoryHits.join('\n')}\n`
    : '';

  return [
    `Repo: ${options.reponame}`,
    `File: ${context.filePath}`,
    `Language: ${context.language}`,
    importsSection.trimEnd(),
    symbolsSection.trimEnd(),
    memorySection.trimEnd(),
    `<|fim_prefix|>${context.prefix}<|fim_suffix|>${context.suffix}<|fim_middle|>`,
  ]
    .filter(Boolean)
    .join('\n');
}
