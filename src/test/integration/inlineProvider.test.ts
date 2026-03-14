import * as assert from 'assert';
import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';

import * as vscode from 'vscode';

import { createInsertCompletionResult } from '../../core/contracts';
import { CompletionControllerRequest } from '../../core/completionController';
import {
	SUPPORTED_INLINE_COMPLETION_LANGUAGES,
	createTabricInlineCompletionProvider,
} from '../../vscode/inlineProvider';

const DEFAULT_WORKSPACE_ROOT = path.resolve(__dirname, '../../..');

	suite('Inline Completion Provider Integration', () => {
	test('registers inline completion provider', async () => {
		const extensionModule = require('../../extension') as {
			activate(context: vscode.ExtensionContext): void;
			deactivate(): void;
		};

		extensionModule.deactivate();

		const registrations: Array<{
			selector: vscode.DocumentSelector;
			provider: vscode.InlineCompletionItemProvider;
		}> = [];
		const originalRegister = vscode.languages.registerInlineCompletionItemProvider;

		(vscode.languages as typeof vscode.languages & {
			registerInlineCompletionItemProvider: typeof vscode.languages.registerInlineCompletionItemProvider;
		}).registerInlineCompletionItemProvider = ((selector, provider) => {
			registrations.push({ selector, provider });
			return new vscode.Disposable(() => {});
		}) as typeof vscode.languages.registerInlineCompletionItemProvider;

		try {
			const context = { subscriptions: [] } as unknown as vscode.ExtensionContext;
			extensionModule.activate(context);

			assert.strictEqual(registrations.length, 1);
			assert.deepStrictEqual(registrations[0]?.selector, SUPPORTED_INLINE_COMPLETION_LANGUAGES);
			assert.ok(context.subscriptions.length >= 1);
		} finally {
			(vscode.languages as typeof vscode.languages & {
				registerInlineCompletionItemProvider: typeof vscode.languages.registerInlineCompletionItemProvider;
			}).registerInlineCompletionItemProvider = originalRegister;
			extensionModule.deactivate();
		}
	});

	test('returns no suggestion in unsupported contexts', async () => {
		let controllerCallCount = 0;
		const provider = createTabricInlineCompletionProvider({
			controller: {
				async requestCompletion() {
					controllerCallCount += 1;
					return createInsertCompletionResult('supportedSuggestion()', {
						kind: 'local',
						id: 'ollama',
					});
				},
			},
		});

		const document = await vscode.workspace.openTextDocument({
			language: 'markdown',
			content: 'not a supported inline completion document',
		});
		await vscode.window.showTextDocument(document);

		const result = await provider.provideInlineCompletionItems(
			document,
			new vscode.Position(0, document.lineAt(0).text.length),
			{ triggerKind: vscode.InlineCompletionTriggerKind.Automatic } as vscode.InlineCompletionContext,
			new vscode.CancellationTokenSource().token,
		);

	assert.strictEqual(controllerCallCount, 0);
	assert.ok(isNoSuggestion(result));
	});

	test('includes deterministic memory hits from workspace artifacts in runtime requests', async () => {
		let capturedRequest: CompletionControllerRequest | undefined;

		await withInlineDocument('const value = ', async (document, position, workspaceRoot) => {
			const provider = createTabricInlineCompletionProvider({
				controller: {
					async requestCompletion(request) {
						capturedRequest = request;
						return createInsertCompletionResult('return value;', {
							kind: 'local',
							id: 'ollama',
						});
					},
				},
				window: createWindowStub(document, position),
				workspace: createWorkspaceStub(workspaceRoot),
			});

			await writeDeterministicMemoryArtifacts(workspaceRoot);

			await provider.provideInlineCompletionItems(
				document,
				position,
				{ triggerKind: vscode.InlineCompletionTriggerKind.Automatic } as vscode.InlineCompletionContext,
				new vscode.CancellationTokenSource().token,
			);
		});

		assert.ok(capturedRequest);
		assert.deepStrictEqual(capturedRequest?.memoryHits, [
			'Project memory: Prefer repository helpers for data access.',
			'Architecture memory: Keep autocomplete logic deterministic and local.',
		]);
	});

	test('skips ancestor memory lookup when the document has no workspace folder', async () => {
		let capturedRequest: CompletionControllerRequest | undefined;

		await withInlineDocument('const value = ', async (document, position, workspaceRoot) => {
			const provider = createTabricInlineCompletionProvider({
				controller: {
					async requestCompletion(request) {
						capturedRequest = request;
						return createInsertCompletionResult('return value;', {
							kind: 'local',
							id: 'ollama',
						});
					},
				},
				window: createWindowStub(document, position),
				workspace: createWorkspaceStub(),
			});

			await writeDeterministicMemoryArtifacts(workspaceRoot);

			await provider.provideInlineCompletionItems(
				document,
				position,
				{ triggerKind: vscode.InlineCompletionTriggerKind.Automatic } as vscode.InlineCompletionContext,
				new vscode.CancellationTokenSource().token,
			);
		});

		assert.ok(capturedRequest);
		assert.deepStrictEqual(capturedRequest?.memoryHits, []);
	});

	test('stops async memory lookup before calling the controller when the request is cancelled', async () => {
		let controllerCallCount = 0;
		let readAttempts = 0;
		let releaseProjectRead: (() => void) | undefined;
		let markProjectReadStarted: (() => void) | undefined;
		const projectReadStarted = new Promise<void>((resolve) => {
			markProjectReadStarted = resolve;
		});
		await withInlineDocument('const value = ', async (document, position, workspaceRoot) => {
			const provider = createTabricInlineCompletionProvider({
				controller: {
					async requestCompletion() {
						controllerCallCount += 1;
						return createInsertCompletionResult('return value;', {
							kind: 'local',
							id: 'ollama',
						});
					},
				},
				window: createWindowStub(document, position),
				workspace: createWorkspaceStub(workspaceRoot),
			});

			await writeDeterministicMemoryArtifacts(workspaceRoot);
			const fsPromises = require('fs/promises') as typeof fs;
			const originalReadFile = fsPromises.readFile;
			const tokenSource = new vscode.CancellationTokenSource();

			fsPromises.readFile = (async (...args) => {
				const filePath = args[0];
				if (typeof filePath === 'string' && filePath.endsWith('project.md')) {
					readAttempts += 1;
					markProjectReadStarted?.();
					await new Promise<void>((resolve) => {
						releaseProjectRead = resolve;
					});
				} else if (typeof filePath === 'string' && filePath.includes('.memory')) {
					readAttempts += 1;
				}

				return originalReadFile(...args);
			}) as typeof fs.readFile;

			try {
				const pendingResult = provider.provideInlineCompletionItems(
					document,
					position,
					{ triggerKind: vscode.InlineCompletionTriggerKind.Automatic } as vscode.InlineCompletionContext,
					tokenSource.token,
				);

				await projectReadStarted;
				tokenSource.cancel();
				releaseProjectRead?.();

				const result = await pendingResult;
				assert.ok(isNoSuggestion(result));
			} finally {
				fsPromises.readFile = originalReadFile;
			}
		});

		assert.strictEqual(readAttempts, 1);
		assert.strictEqual(controllerCallCount, 0);
	});

	test('preserves controller insert text exactly when it contains code', async () => {
		const expectedInsertText = '  return value;\n';
		const provider = createTabricInlineCompletionProvider({
			controller: {
				async requestCompletion() {
					return createInsertCompletionResult(expectedInsertText, {
						kind: 'local',
						id: 'ollama',
					});
				},
			},
		});

		const result = await withInlineDocument('const value = ', async (document, position) =>
			provider.provideInlineCompletionItems(
				document,
				position,
				{ triggerKind: vscode.InlineCompletionTriggerKind.Automatic } as vscode.InlineCompletionContext,
				new vscode.CancellationTokenSource().token,
			),
		);

		assert.strictEqual(readInlineInsertText(result), expectedInsertText);
	});

	test('falls back cleanly when no completion is available', async () => {
		const provider = createTabricInlineCompletionProvider({
			controller: {
				async requestCompletion() {
					return createInsertCompletionResult('   ', {
						kind: 'local',
						id: 'ollama',
					});
				},
			},
		});

		const document = await vscode.workspace.openTextDocument({
			language: 'typescript',
			content: 'const value = ',
		});
		await vscode.window.showTextDocument(document);

		const result = await provider.provideInlineCompletionItems(
			document,
			new vscode.Position(0, document.lineAt(0).text.length),
			{ triggerKind: vscode.InlineCompletionTriggerKind.Automatic } as vscode.InlineCompletionContext,
			new vscode.CancellationTokenSource().token,
		);

		assert.ok(isNoSuggestion(result));
	});
});


async function withInlineDocument<T>(
	prefix: string,
	run: (
		document: vscode.TextDocument,
		position: vscode.Position,
		workspaceRoot: string,
	) => Promise<T>,
): Promise<T> {
	const workspaceRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'tabric-inline-provider-'));

	try {
		const absolutePath = path.join(workspaceRoot, 'index.ts');
		await fs.writeFile(absolutePath, `${prefix}\n`, 'utf8');

		const document = await vscode.workspace.openTextDocument(vscode.Uri.file(absolutePath));
		const editor = await vscode.window.showTextDocument(document);
		const position = new vscode.Position(0, prefix.length);
		editor.selection = new vscode.Selection(position, position);
		return run(document, position, workspaceRoot);
	} finally {
		await vscode.commands.executeCommand('workbench.action.closeAllEditors');
		await fs.rm(workspaceRoot, {
			recursive: true,
			force: true,
			maxRetries: 5,
			retryDelay: 20,
		});
	}
}

async function writeDeterministicMemoryArtifacts(workspaceRoot: string): Promise<void> {
	const memoryRoot = path.join(workspaceRoot, '.memory');
	await fs.mkdir(memoryRoot, { recursive: true });
	await fs.writeFile(
		path.join(memoryRoot, 'project.md'),
		'# Project Memory\n\n- Prefer repository helpers for data access.\n',
		'utf8',
	);
	await fs.writeFile(
		path.join(memoryRoot, 'architecture.md'),
		'# Architecture Memory\n\n- Keep autocomplete logic deterministic and local.\n',
		'utf8',
	);
	await fs.writeFile(
		path.join(memoryRoot, 'conventions.md'),
		'# Conventions Memory\n\n- Favor narrow helpers.\n',
		'utf8',
	);
}

function createWorkspaceStub(
	workspaceRoot?: string,
): Pick<typeof vscode.workspace, 'getWorkspaceFolder' | 'workspaceFolders'> {
	const folderRoot = workspaceRoot ?? DEFAULT_WORKSPACE_ROOT;
	const workspaceFolder = {
		uri: vscode.Uri.file(folderRoot),
		name: path.basename(folderRoot),
		index: 0,
	} as vscode.WorkspaceFolder;

	return {
		getWorkspaceFolder(uri) {
			if (workspaceRoot && uri.fsPath.startsWith(workspaceRoot)) {
				return workspaceFolder;
			}

			return undefined;
		},
		workspaceFolders: [workspaceFolder],
	};
}

function createWindowStub(
	document: vscode.TextDocument,
	position: vscode.Position,
): Pick<typeof vscode.window, 'activeTextEditor'> {
	const selection = new vscode.Selection(position, position);

	return {
		activeTextEditor: {
			document,
			selection,
			selections: [selection],
		} as unknown as vscode.TextEditor,
	};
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

function isNoSuggestion(
	result: vscode.InlineCompletionItem[] | vscode.InlineCompletionList | null | undefined,
): boolean {
	if (!result) {
		return true;
	}

	if (Array.isArray(result)) {
		return result.length === 0;
	}

	return result.items.length === 0;
}
