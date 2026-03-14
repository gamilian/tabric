import * as fs from 'fs/promises';
import * as path from 'path';

import * as vscode from 'vscode';

import { V1Config } from '../core/config';
import {
  CompletionController,
  CompletionControllerRequest,
} from '../core/completionController';
import {
  getSupportedInlineCompletionLanguageIds,
  isSupportedInlineCompletionFileContext,
} from './inlineContext';
import { createMemoryLayout } from '../memory/schema';

const SUPPORTED_LANGUAGE_IDS = getSupportedInlineCompletionLanguageIds();

const DEFAULT_MAX_PROMPT_CHARS = 4000;
const DEFAULT_MAX_MEMORY_HITS = 2;
const MAX_MEMORY_HIT_CHARS = 160;

export const SUPPORTED_INLINE_COMPLETION_LANGUAGES = SUPPORTED_LANGUAGE_IDS.map((language) => ({
  language,
  scheme: 'file',
}));

type WindowLike = Pick<typeof vscode.window, 'activeTextEditor'>;
type WorkspaceLike = Pick<typeof vscode.workspace, 'getWorkspaceFolder' | 'workspaceFolders'>;

export function registerTabricInlineCompletionProvider(args: {
  controller: CompletionController;
  config: V1Config;
}): vscode.Disposable {
  return vscode.languages.registerInlineCompletionItemProvider(
    SUPPORTED_INLINE_COMPLETION_LANGUAGES,
    createTabricInlineCompletionProvider({
      controller: args.controller,
      config: args.config,
    }),
  );
}

export function createTabricInlineCompletionProvider(args: {
  controller: Pick<CompletionController, 'requestCompletion'>;
  config?: Pick<V1Config, 'providerMode' | 'timeoutMs'>;
  window?: WindowLike;
  workspace?: WorkspaceLike;
}): vscode.InlineCompletionItemProvider {
  const window = args.window ?? vscode.window;
  const workspace = args.workspace ?? vscode.workspace;
  const config = args.config ?? { providerMode: 'local', timeoutMs: 500 };

  return {
    async provideInlineCompletionItems(document, position, context, token) {
      if (!isSupportedInlineCompletionContext({ document, position, context, token, window })) {
        return [];
      }

      const request = await createControllerRequest({
        document,
        position,
        config,
        workspace,
        token,
      });

      if (token.isCancellationRequested) {
        return [];
      }

      try {
        const result = await args.controller.requestCompletion(request);
        if (token.isCancellationRequested) {
          return [];
        }

        const insertText = result.insertText;
        if (!insertText.trim()) {
          return [];
        }

        return [
          new vscode.InlineCompletionItem(
            insertText,
            new vscode.Range(position, position),
          ),
        ];
      } catch {
        return [];
      }
    },
  };
}

function isSupportedInlineCompletionContext(args: {
  document: vscode.TextDocument;
  position: vscode.Position;
  context: vscode.InlineCompletionContext;
  token: vscode.CancellationToken;
  window: WindowLike;
}): boolean {
  if (args.token.isCancellationRequested) {
    return false;
  }

  if (!isSupportedInlineCompletionFileContext({
    uriScheme: args.document.uri.scheme,
    languageId: args.document.languageId,
  })) {
    return false;
  }

  if (args.context.selectedCompletionInfo) {
    return false;
  }

  const editor = args.window.activeTextEditor;
  if (!editor) {
    return false;
  }

  if (editor.document.uri.toString() !== args.document.uri.toString()) {
    return false;
  }

  if (editor.selections.length !== 1 || !editor.selection.isEmpty) {
    return false;
  }

  if (!editor.selection.active.isEqual(args.position)) {
    return false;
  }

  const linePrefix = args.document.lineAt(args.position.line).text.slice(0, args.position.character);
  if (!linePrefix.trim()) {
    return false;
  }

  return true;
}

async function createControllerRequest(args: {
  document: vscode.TextDocument;
  position: vscode.Position;
  config: Pick<V1Config, 'providerMode' | 'timeoutMs'>;
  workspace: WorkspaceLike;
  token: vscode.CancellationToken;
}): Promise<CompletionControllerRequest> {
  const start = new vscode.Position(0, 0);
  const endLine = args.document.lineCount - 1;
  const end = new vscode.Position(endLine, args.document.lineAt(endLine).text.length);
  const workspaceFolder = args.workspace.getWorkspaceFolder(args.document.uri);
  const reponame = workspaceFolder ? path.basename(workspaceFolder.uri.fsPath) : 'tabric';
  const memoryWorkspaceRoot = await resolveMemoryWorkspaceRoot(
    args.document.uri.fsPath,
    workspaceFolder?.uri.fsPath,
    args.token,
  );
  const memoryHits = memoryWorkspaceRoot
    ? await resolveDeterministicMemoryHits(memoryWorkspaceRoot, args.token)
    : [];

  return {
    prefix: args.document.getText(new vscode.Range(start, args.position)),
    suffix: args.document.getText(new vscode.Range(args.position, end)),
    language: args.document.languageId,
    filePath: args.document.uri.fsPath,
    providerMode: args.config.providerMode,
    timeoutMs: args.config.timeoutMs,
    nearbySymbols: [],
    imports: [],
    memoryHits,
    reponame,
    maxPromptChars: DEFAULT_MAX_PROMPT_CHARS,
    allowCache: true,
  };
}

async function resolveMemoryWorkspaceRoot(
  filePath: string,
  workspaceRoot?: string,
  token?: vscode.CancellationToken,
): Promise<string | undefined> {
  if (!workspaceRoot) {
    return undefined;
  }

  let currentDir = path.dirname(filePath);

  while (true) {
    if (token?.isCancellationRequested) {
      return undefined;
    }

    try {
      const candidate = path.join(currentDir, '.memory');
      const stats = await fs.stat(candidate);
      if (stats.isDirectory()) {
        return currentDir;
      }
    } catch {
    }

    if (workspaceRoot && currentDir === workspaceRoot) {
      return undefined;
    }

    const parentDir = path.dirname(currentDir);
    if (parentDir === currentDir) {
      return undefined;
    }

    currentDir = parentDir;
  }
}

async function resolveDeterministicMemoryHits(
  workspaceRoot: string,
  token?: vscode.CancellationToken,
): Promise<string[]> {
  const layout = createMemoryLayout(workspaceRoot);
  const labeledFiles = [
    { label: 'Project memory', filePath: layout.humanFiles[0] },
    { label: 'Architecture memory', filePath: layout.humanFiles[1] },
    { label: 'Conventions memory', filePath: layout.humanFiles[2] },
  ];
  const hits: string[] = [];

  for (const file of labeledFiles) {
    if (token?.isCancellationRequested) {
      break;
    }

    const summary = await readMemorySummary(file.filePath, token);
    if (token?.isCancellationRequested) {
      break;
    }

    if (!summary) {
      continue;
    }

    hits.push(`${file.label}: ${summary}`);
    if (hits.length >= DEFAULT_MAX_MEMORY_HITS) {
      break;
    }
  }

  return hits;
}

async function readMemorySummary(
  filePath: string,
  token?: vscode.CancellationToken,
): Promise<string | undefined> {
  if (token?.isCancellationRequested) {
    return undefined;
  }

  const abortController = new AbortController();
  const cancellationSubscription = token?.onCancellationRequested(() => {
    abortController.abort();
  });

  try {
    const content = await fs.readFile(filePath, {
      encoding: 'utf8',
      signal: abortController.signal,
    });
    const summary = content
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find((line) => line.length > 0 && !line.startsWith('#'));

    if (!summary) {
      return undefined;
    }

    return trimMemorySummary(summary.replace(/^[-*]\s*/, ''));
  } catch {
    return undefined;
  } finally {
    cancellationSubscription?.dispose();
  }
}

function trimMemorySummary(value: string): string {
  if (value.length <= MAX_MEMORY_HIT_CHARS) {
    return value;
  }

  return `${value.slice(0, MAX_MEMORY_HIT_CHARS - 3).trimEnd()}...`;
}
