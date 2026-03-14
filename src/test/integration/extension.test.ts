import * as assert from 'assert';

import * as vscode from 'vscode';

type ExtensionModule = {
	activate(context: vscode.ExtensionContext): void;
	deactivate(): void;
};

suite('Integration Test Suite', () => {
	test('executes the init-memory command surface', async () => {
		const extensionModule = require('../../extension') as ExtensionModule;
		extensionModule.deactivate();
		extensionModule.activate({ subscriptions: [] } as unknown as vscode.ExtensionContext);

		const result = await vscode.commands.executeCommand('tabric.initMemory');
		assert.strictEqual(result, undefined);
	});

	test('does not emit activation debug logging', () => {
		const extensionModule = require('../../extension') as ExtensionModule;
		const originalLog = console.log;
		const calls: unknown[][] = [];

		console.log = (...args: unknown[]) => {
			calls.push(args);
		};

		try {
			extensionModule.deactivate();
			extensionModule.activate({ subscriptions: [] } as unknown as vscode.ExtensionContext);
			assert.deepStrictEqual(calls, []);
		} finally {
			console.log = originalLog;
			extensionModule.deactivate();
		}
	});
});
