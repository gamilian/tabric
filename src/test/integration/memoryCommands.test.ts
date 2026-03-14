import * as assert from 'assert';
import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';

import * as vscode from 'vscode';

type ExtensionModule = {
  activate(context: vscode.ExtensionContext): void;
  deactivate(): void;
};

suite('Memory Commands Integration', () => {
  let workspaceRoot: string;

  suiteSetup(async () => {
    await ensureExtensionActivated();
    workspaceRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'tabric-memory-'));
    await setWorkspaceFolder(workspaceRoot);
  });

  setup(async () => {
    await resetWorkspaceRoot(workspaceRoot);
  });

  suiteTeardown(async () => {
    await clearWorkspaceFolders();
    await fs.rm(workspaceRoot, { recursive: true, force: true });
  });

  test('runs init-memory command', async () => {
    const expectedProjectName = path.basename(workspaceRoot);

    await openWorkspaceFile(
      workspaceRoot,
      'example.ts',
      'const featureFlag = true;\n',
    );

    await vscode.commands.executeCommand('tabric.initMemory');

    const memoryRoot = path.join(workspaceRoot, '.memory');
    const projectMemory = await fs.readFile(path.join(memoryRoot, 'project.md'), 'utf8');
    const profile = JSON.parse(
      await fs.readFile(path.join(memoryRoot, 'generated/profile.json'), 'utf8'),
    ) as { projectName: string; memoryMode: string; forbiddenCapabilities: string[] };

    assert.ok(projectMemory.includes(`# ${expectedProjectName} Project Memory`));
    assert.strictEqual(profile.projectName, expectedProjectName);
    assert.strictEqual(profile.memoryMode, 'deterministic-local');
    assert.deepStrictEqual(profile.forbiddenCapabilities, [
      'semantic-retrieval',
      'embeddings',
      'vector-database',
      'background-learning',
    ]);
  });

  test('runs update-memory command', async () => {
    const expectedProjectName = path.basename(workspaceRoot);

    await openWorkspaceFile(
      workspaceRoot,
      'example.ts',
      'export const answer = 42;\n',
    );
    await vscode.commands.executeCommand('tabric.initMemory');

    const projectMemoryPath = path.join(workspaceRoot, '.memory/project.md');
    const profilePath = path.join(workspaceRoot, '.memory/generated/profile.json');

    await fs.writeFile(projectMemoryPath, '# Customized Project Memory\n', 'utf8');
    await fs.writeFile(profilePath, '{"projectName":"stale"}\n', 'utf8');

    await vscode.commands.executeCommand('tabric.updateMemory');

    const projectMemory = await fs.readFile(projectMemoryPath, 'utf8');
    const profile = JSON.parse(await fs.readFile(profilePath, 'utf8')) as {
      projectName: string;
      documentationReferences: string[];
    };

    assert.strictEqual(projectMemory, '# Customized Project Memory\n');
    assert.strictEqual(profile.projectName, expectedProjectName);
    assert.ok(profile.documentationReferences.includes('docs/design.en.md'));
  });
});

async function setWorkspaceFolder(workspaceRoot: string): Promise<void> {
  const existingCount = vscode.workspace.workspaceFolders?.length ?? 0;
  vscode.workspace.updateWorkspaceFolders(0, existingCount, {
    uri: vscode.Uri.file(workspaceRoot),
    name: path.basename(workspaceRoot),
  });
  await waitFor(() => isWorkspaceFolderActive(workspaceRoot));
}

async function clearWorkspaceFolders(): Promise<void> {
  const workspaceCount = vscode.workspace.workspaceFolders?.length ?? 0;
  if (workspaceCount > 0) {
    vscode.workspace.updateWorkspaceFolders(0, workspaceCount);
    await waitFor(() => (vscode.workspace.workspaceFolders?.length ?? 0) === 0);
  }
}

function isWorkspaceFolderActive(workspaceRoot: string): boolean {
  const workspaceFolders = vscode.workspace.workspaceFolders ?? [];
  return workspaceFolders.length === 1 && workspaceFolders[0]?.uri.fsPath === workspaceRoot;
}

async function resetWorkspaceRoot(workspaceRoot: string): Promise<void> {
  for (const entry of await fs.readdir(workspaceRoot)) {
    await fs.rm(path.join(workspaceRoot, entry), { recursive: true, force: true });
  }
}

async function openWorkspaceFile(
  workspaceRoot: string,
  relativePath: string,
  content: string,
): Promise<void> {
  const absolutePath = path.join(workspaceRoot, relativePath);
  await fs.mkdir(path.dirname(absolutePath), { recursive: true });
  await fs.writeFile(absolutePath, content, 'utf8');

  const document = await vscode.workspace.openTextDocument(vscode.Uri.file(absolutePath));
  await vscode.window.showTextDocument(document);
}

async function ensureExtensionActivated(): Promise<void> {
  const extensionModule = require('../../extension') as ExtensionModule;

  extensionModule.deactivate();
  extensionModule.activate({ subscriptions: [] } as unknown as vscode.ExtensionContext);
  await waitForCommand('tabric.initMemory');
  await waitForCommand('tabric.updateMemory');
}

async function waitForCommand(commandId: string): Promise<void> {
  await waitFor(async () => {
    const commands = await vscode.commands.getCommands(true);
    return commands.includes(commandId);
  });
}

async function waitFor(predicate: () => boolean | Promise<boolean>, timeoutMs = 1000): Promise<void> {
  const startedAt = Date.now();

  while (!(await predicate())) {
    if (Date.now() - startedAt > timeoutMs) {
      assert.fail('timed out waiting for workspace folder update');
    }

    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}
