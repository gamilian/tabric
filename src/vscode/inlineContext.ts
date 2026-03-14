const SUPPORTED_LANGUAGE_IDS = [
  'javascript',
  'javascriptreact',
  'typescript',
  'typescriptreact',
  'python',
  'go',
  'rust',
  'java',
  'c',
  'cpp',
  'csharp',
] as const;

export function isSupportedInlineCompletionLanguage(languageId: string): boolean {
  return SUPPORTED_LANGUAGE_IDS.includes(languageId as (typeof SUPPORTED_LANGUAGE_IDS)[number]);
}

export function isSupportedInlineCompletionFileContext(args: {
  uriScheme: string;
  languageId: string;
}): boolean {
  if (args.uriScheme !== 'file') {
    return false;
  }

  return isSupportedInlineCompletionLanguage(args.languageId);
}

export function getSupportedInlineCompletionLanguageIds(): readonly string[] {
  return SUPPORTED_LANGUAGE_IDS;
}
