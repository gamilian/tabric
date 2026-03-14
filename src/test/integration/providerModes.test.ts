import * as assert from 'assert';
import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';

import * as vscode from 'vscode';

import { createInsertCompletionResult } from '../../core/contracts';

type ExtensionModule = {
  activate(context: vscode.ExtensionContext): void;
  deactivate(): void;
  __setTestOverrides?: (overrides?: {
    readConfig?: () => { providerMode: 'local' | 'cloud' | 'hybrid'; timeoutMs: number };
    createLocalAdapter?: () => {
      complete(args: { signal?: AbortSignal }): Promise<ReturnType<typeof createInsertCompletionResult>>;
    };
    createCloudAdapter?: () => {
      complete(args: { signal?: AbortSignal }): Promise<ReturnType<typeof createInsertCompletionResult>>;
    };
  }) => void;
};

type TestOverrideInput = {
  providerMode: 'local' | 'cloud' | 'hybrid';
  createLocalAdapter?: () => {
    complete(args: { signal?: AbortSignal }): Promise<ReturnType<typeof createInsertCompletionResult>>;
  };
  createCloudAdapter?: () => {
    complete(args: { signal?: AbortSignal }): Promise<ReturnType<typeof createInsertCompletionResult>>;
  };
};

suite('Provider Modes Integration', () => {
  test('selects local provider in local mode', async () => {
    let localCalls = 0;
    let cloudCalls = 0;

    await withActivatedProvider(
      {
        providerMode: 'local',
        createLocalAdapter: () => ({
          async complete() {
            localCalls += 1;
            return createInsertCompletionResult('localCompletion()', {
              kind: 'local',
              id: 'ollama',
            });
          },
        }),
        createCloudAdapter: () => ({
          async complete() {
            cloudCalls += 1;
            return createInsertCompletionResult('cloudCompletion()', {
              kind: 'cloud',
              id: 'openai-compatible',
            });
          },
        }),
      },
      async (provider) => {
        const result = await requestCompletionFromProvider(provider, 'const result = ');

        assert.strictEqual(localCalls, 1);
        assert.strictEqual(cloudCalls, 0);
        assert.strictEqual(readInlineInsertText(result), 'localCompletion()');
      },
    );
  });

  test('falls back from local to cloud in hybrid mode', async () => {
    let localCalls = 0;
    let cloudCalls = 0;

    await withActivatedProvider(
      {
        providerMode: 'hybrid',
        createLocalAdapter: () => ({
          async complete() {
            localCalls += 1;
            return createInsertCompletionResult('   ', {
              kind: 'local',
              id: 'ollama',
            });
          },
        }),
        createCloudAdapter: () => ({
          async complete() {
            cloudCalls += 1;
            return createInsertCompletionResult('cloudFallback()', {
              kind: 'cloud',
              id: 'openai-compatible',
            });
          },
        }),
      },
      async (provider) => {
        const result = await requestCompletionFromProvider(provider, 'const result = ');

        assert.strictEqual(localCalls, 1);
        assert.strictEqual(cloudCalls, 1);
        assert.strictEqual(readInlineInsertText(result), 'cloudFallback()');
      },
    );
  });

  test('drops stale requests before older provider work resolves', async () => {
    const pendingResolvers: Array<(value: ReturnType<typeof createInsertCompletionResult>) => void> = [];

    await withActivatedProvider(
      {
        providerMode: 'local',
        createLocalAdapter: () => ({
          complete() {
            return new Promise((resolve) => {
              pendingResolvers.push(resolve);
            });
          },
        }),
        createCloudAdapter: () => ({
          async complete() {
            throw new Error('cloud adapter should not run in local mode');
          },
        }),
      },
      async (provider) => {
        const firstRequest = requestCompletionFromProvider(provider, 'const stale = ');
        await waitFor(() => pendingResolvers.length === 1);

        const secondRequest = requestCompletionFromProvider(provider, 'const fresh = ');

        await waitFor(() => pendingResolvers.length === 2);

        pendingResolvers[1]?.(
          createInsertCompletionResult('freshCompletion()', { kind: 'local', id: 'ollama' }),
        );
        pendingResolvers[0]?.(
          createInsertCompletionResult('staleCompletion()', { kind: 'local', id: 'ollama' }),
        );

        const [firstResult, secondResult] = await Promise.all([firstRequest, secondRequest]);

        assert.strictEqual(readInlineInsertText(firstResult), undefined);
        assert.strictEqual(readInlineInsertText(secondResult), 'freshCompletion()');
      },
    );
  });

  test('returns no suggestion for unsupported file schemes', async () => {
    let localCalls = 0;

    await withActivatedProvider(
      {
        providerMode: 'local',
        createLocalAdapter: () => ({
          async complete() {
            localCalls += 1;
            return createInsertCompletionResult('shouldNotRun()', {
              kind: 'local',
              id: 'ollama',
            });
          },
        }),
      },
      async (provider) => {
        const document = await vscode.workspace.openTextDocument({
          language: 'typescript',
          content: 'const untitledValue = ',
        });
        await vscode.window.showTextDocument(document);

        const position = new vscode.Position(0, document.lineAt(0).text.length);
        const result = await provider.provideInlineCompletionItems(
          document,
          position,
          { triggerKind: vscode.InlineCompletionTriggerKind.Automatic } as vscode.InlineCompletionContext,
          new vscode.CancellationTokenSource().token,
        );

        assert.strictEqual(localCalls, 0);
        assert.strictEqual(readInlineInsertText(result), undefined);
      },
    );
  });

  test('handles provider unavailable state', async () => {
    let localCalls = 0;

    await withActivatedProvider(
      {
        providerMode: 'local',
        createLocalAdapter: () => ({
          async complete() {
            localCalls += 1;
            throw Object.assign(new Error('local provider offline'), {
              code: 'unavailable',
              retryable: true,
            });
          },
        }),
      },
      async (provider) => {
        const result = await requestCompletionFromProvider(provider, 'const result = ');

        assert.strictEqual(localCalls, 1);
        assert.strictEqual(readInlineInsertText(result), undefined);
      },
    );
  });
});

async function withActivatedProvider(
  options: TestOverrideInput,
  run: (provider: vscode.InlineCompletionItemProvider) => Promise<void>,
): Promise<void> {
  const extensionModule = require('../../extension') as ExtensionModule;

  if (!extensionModule.__setTestOverrides) {
    assert.fail('extension test overrides are not available');
  }

  extensionModule.deactivate();

  const registrations: vscode.InlineCompletionItemProvider[] = [];
  const originalRegister = vscode.languages.registerInlineCompletionItemProvider;

  (vscode.languages as typeof vscode.languages & {
    registerInlineCompletionItemProvider: typeof vscode.languages.registerInlineCompletionItemProvider;
  }).registerInlineCompletionItemProvider = ((_selector, provider) => {
    registrations.push(provider);
    return new vscode.Disposable(() => {});
  }) as typeof vscode.languages.registerInlineCompletionItemProvider;

  extensionModule.__setTestOverrides({
    readConfig: () => ({
      providerMode: options.providerMode,
      timeoutMs: 0,
    }),
    createLocalAdapter: options.createLocalAdapter,
    createCloudAdapter: options.createCloudAdapter,
  });

  try {
    extensionModule.activate({ subscriptions: [] } as unknown as vscode.ExtensionContext);
    assert.ok(registrations[0]);
    await run(registrations[0]);
  } finally {
    extensionModule.__setTestOverrides(undefined);
    (vscode.languages as typeof vscode.languages & {
      registerInlineCompletionItemProvider: typeof vscode.languages.registerInlineCompletionItemProvider;
    }).registerInlineCompletionItemProvider = originalRegister;
    extensionModule.deactivate();
  }
}

async function requestCompletionFromProvider(
  provider: vscode.InlineCompletionItemProvider,
  prefix: string,
): Promise<vscode.InlineCompletionItem[] | vscode.InlineCompletionList | null | undefined> {
  const workspaceRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'tabric-provider-'));

  try {
    const absolutePath = path.join(workspaceRoot, 'index.ts');
    await fs.writeFile(absolutePath, `${prefix}\n`, 'utf8');

    const document = await vscode.workspace.openTextDocument(vscode.Uri.file(absolutePath));
    const editor = await vscode.window.showTextDocument(document);

    const position = new vscode.Position(0, prefix.length);
    editor.selection = new vscode.Selection(position, position);
    return provider.provideInlineCompletionItems(
      document,
      position,
      { triggerKind: vscode.InlineCompletionTriggerKind.Automatic } as vscode.InlineCompletionContext,
      new vscode.CancellationTokenSource().token,
    );
  } finally {
    await fs.rm(workspaceRoot, { recursive: true, force: true });
  }
}

function readInlineInsertText(
  result: vscode.InlineCompletionItem[] | vscode.InlineCompletionList | null | undefined,
): string | undefined {
  if (!result) {
    return undefined;
  }

  const item = Array.isArray(result) ? result[0] : result.items[0];
  if (!item) {
    return undefined;
  }

  return typeof item.insertText === 'string' ? item.insertText : item.insertText.value;
}

async function waitFor(predicate: () => boolean, timeoutMs = 1000): Promise<void> {
  const startedAt = Date.now();

  while (!predicate()) {
    if (Date.now() - startedAt > timeoutMs) {
      assert.fail('timed out waiting for provider activity');
    }

    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}
