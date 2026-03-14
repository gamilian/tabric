// The module 'vscode' contains the VS Code extensibility API
// Import the module and reference it with the alias vscode in your code below
import * as vscode from 'vscode';
import { registerTabricCommands } from './commands/registerCommands';
import { V1Config, createV1Config } from './core/config';
import { createCompletionController } from './core/completionController';
import { createOllamaAdapter } from './providers/ollamaAdapter';
import { createOpenAICompatibleAdapter } from './providers/openaiCompatibleAdapter';
import { registerTabricInlineCompletionProvider } from './vscode/inlineProvider';

let activationDisposable: vscode.Disposable | undefined;

type ExtensionTestOverrides = {
	readConfig?: () => V1Config;
	createLocalAdapter?: typeof createOllamaAdapter;
	createCloudAdapter?: typeof createOpenAICompatibleAdapter;
};

let testOverrides: ExtensionTestOverrides | undefined;

export function __setTestOverrides(overrides?: ExtensionTestOverrides) {
	testOverrides = overrides;
}

// This method is called when your extension is activated
// Your extension is activated the very first time the command is executed
export function activate(context: vscode.ExtensionContext) {
	activationDisposable?.dispose();
	activationDisposable = undefined;

	const config = (testOverrides?.readConfig ?? readTabricConfig)();
	const controller = createCompletionController({
		config,
		localAdapter: (testOverrides?.createLocalAdapter ?? createOllamaAdapter)(),
		cloudAdapter: (testOverrides?.createCloudAdapter ?? createOpenAICompatibleAdapter)(),
	});

	const registrations = registerTabricCommands({
		registerCommand: vscode.commands.registerCommand,
		showInformationMessage: vscode.window.showInformationMessage,
		window: vscode.window,
		workspace: vscode.workspace,
	});
	const inlineCompletionRegistration = registerTabricInlineCompletionProvider({
		controller,
		config,
	});

	activationDisposable = vscode.Disposable.from(...registrations, inlineCompletionRegistration);
	context.subscriptions.push(activationDisposable);
}

// This method is called when your extension is deactivated
export function deactivate() {
	activationDisposable?.dispose();
	activationDisposable = undefined;
}

function readTabricConfig() {
	const settings = vscode.workspace.getConfiguration('tabric');

	try {
		return createV1Config({
			providerMode: settings.get<string>('providerMode', 'local'),
			localProvider: {
				endpoint: settings.get<string>('localEndpoint', 'http://localhost:11434'),
				model: settings.get<string>('localModel', 'qwen2.5-coder:7b'),
			},
			cloudProvider: {
				endpoint: settings.get<string>('cloudEndpoint', 'https://api.example.com/v1'),
				model: settings.get<string>('cloudModel', 'code-model'),
			},
		});
	} catch {
		return createV1Config({ providerMode: 'local' });
	}
}
