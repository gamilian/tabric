import * as assert from 'assert';
import * as fs from 'fs';
import * as path from 'path';

import { registerTabricCommands } from '../../commands/registerCommands';

describe('registers tabric commands', () => {
  it('registers the V1 command palette surface', async () => {
    const registered: string[] = [];
    const messages: string[] = [];

    const disposables = registerTabricCommands({
      registerCommand(commandId, callback) {
        registered.push(commandId);
        void callback();
        return { dispose() {} };
      },
      showInformationMessage(message) {
        messages.push(message);
        return Promise.resolve(undefined);
      },
      window: {},
      workspace: {
        getWorkspaceFolder() {
          return undefined;
        },
        workspaceFolders: [],
      },
    });

    assert.deepStrictEqual(registered, [
      'tabric.initMemory',
      'tabric.updateMemory',
      'tabric.useLocalProvider',
      'tabric.useCloudProvider',
      'tabric.showDebugInfo',
    ]);
    assert.strictEqual(disposables.length, 5);
    assert.ok(messages.length >= 1);
  });
});

describe('memory commands', () => {
  it('requires an open workspace folder instead of using the active file directory', async () => {
    const callbacks = new Map<string, () => void | Promise<void>>();
    const messages: string[] = [];
    let mkdirCalls = 0;
    let writeFileCalls = 0;

    registerTabricCommands({
      registerCommand(commandId, callback) {
        callbacks.set(commandId, callback);
        return { dispose() {} };
      },
      showInformationMessage(message) {
        messages.push(message);
        return Promise.resolve(undefined);
      },
      window: {
        activeTextEditor: {
          document: {
            uri: {
              fsPath: path.join('/tmp', 'loose-file.ts'),
            },
          },
        },
      },
      workspace: {
        getWorkspaceFolder() {
          return undefined;
        },
        workspaceFolders: [],
      },
      async mkdir() {
        mkdirCalls += 1;
      },
      async writeFile() {
        writeFileCalls += 1;
      },
    });

    const initMemory = callbacks.get('tabric.initMemory');
    assert.ok(initMemory);
    await initMemory?.();

    assert.deepStrictEqual(messages, [
      'Tabric requires an open workspace folder to manage memory.',
    ]);
    assert.strictEqual(mkdirCalls, 0);
    assert.strictEqual(writeFileCalls, 0);
  });
});

describe('contributes provider settings', () => {
  it('exposes the minimal provider settings only', () => {
    const packageJson = JSON.parse(
      fs.readFileSync(path.join(process.cwd(), 'package.json'), 'utf8'),
    );
    const properties = packageJson.contributes.configuration.properties;

    assert.deepStrictEqual(Object.keys(properties).sort(), [
      'tabric.cloudEndpoint',
      'tabric.cloudModel',
      'tabric.localEndpoint',
      'tabric.localModel',
      'tabric.providerMode',
    ]);
    assert.deepStrictEqual(properties['tabric.providerMode'].enum, [
      'local',
      'cloud',
      'hybrid',
    ]);
  });
});
