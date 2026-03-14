import * as fs from 'fs/promises';
import * as path from 'path';

import {
  createInitMemoryPlan,
  createUpdateMemoryPlan,
  MemoryCommandId,
  MemoryCommandPlan,
} from '../memory/contracts';

type DisposableLike = { dispose(): void };

type RegisterCommand = (
  commandId: string,
  callback: () => void | Promise<void>,
) => DisposableLike;

type ShowInformationMessage = (message: string) => Thenable<unknown>;

type WorkspaceFolderLike = { uri: { fsPath: string } };
type TextEditorLike = { document: { uri: { fsPath: string } } };

type WindowLike = {
  activeTextEditor?: TextEditorLike;
};

type WorkspaceLike = {
  getWorkspaceFolder(uri: { fsPath: string }): WorkspaceFolderLike | undefined;
  workspaceFolders?: readonly WorkspaceFolderLike[];
};

interface CommandDependencies {
  registerCommand: RegisterCommand;
  showInformationMessage: ShowInformationMessage;
  window: WindowLike;
  workspace: WorkspaceLike;
  mkdir?: typeof fs.mkdir;
  writeFile?: typeof fs.writeFile;
}

const COMMAND_IDS = [
  'tabric.initMemory',
  'tabric.updateMemory',
  'tabric.useLocalProvider',
  'tabric.useCloudProvider',
  'tabric.showDebugInfo',
] as const;

function createMessage(commandId: (typeof COMMAND_IDS)[number]): string {
  switch (commandId) {
    case 'tabric.initMemory':
      return 'Tabric memory initialization is wired and ready for implementation.';
    case 'tabric.updateMemory':
      return 'Tabric memory update is wired and ready for implementation.';
    case 'tabric.useLocalProvider':
      return 'Tabric local provider command is wired and ready for implementation.';
    case 'tabric.useCloudProvider':
      return 'Tabric cloud provider command is wired and ready for implementation.';
    case 'tabric.showDebugInfo':
      return 'Tabric debug info command is wired and ready for implementation.';
  }
}

export function registerTabricCommands(
  deps: CommandDependencies,
): DisposableLike[] {
  return COMMAND_IDS.map((commandId) =>
    deps.registerCommand(commandId, async () => {
      if (commandId === 'tabric.initMemory' || commandId === 'tabric.updateMemory') {
        await runMemoryCommand(commandId, deps);
        return;
      }

      void deps.showInformationMessage(createMessage(commandId));
    }),
  );
}

async function runMemoryCommand(
  commandId: MemoryCommandId,
  deps: CommandDependencies,
): Promise<void> {
  const workspaceRoot = resolveWorkspaceRoot(deps);
  if (!workspaceRoot) {
    void deps.showInformationMessage('Tabric requires an open workspace folder to manage memory.');
    return;
  }

  const projectName = path.basename(workspaceRoot);
  const plan =
    commandId === 'tabric.initMemory'
      ? createInitMemoryPlan(workspaceRoot, projectName)
      : createUpdateMemoryPlan(workspaceRoot, projectName);

  await writeMemoryPlan(plan, deps);
  void deps.showInformationMessage(createSuccessMessage(plan));
}

function resolveWorkspaceRoot(deps: CommandDependencies): string | undefined {
  const activeEditorUri = deps.window.activeTextEditor?.document.uri;
  if (activeEditorUri) {
    const activeWorkspaceFolder = deps.workspace.getWorkspaceFolder(activeEditorUri);
    if (activeWorkspaceFolder) {
      return activeWorkspaceFolder.uri.fsPath;
    }
  }

  return deps.workspace.workspaceFolders?.[0]?.uri.fsPath;
}

async function writeMemoryPlan(
  plan: MemoryCommandPlan,
  deps: CommandDependencies,
): Promise<void> {
  const mkdir = deps.mkdir ?? fs.mkdir;
  const writeFile = deps.writeFile ?? fs.writeFile;

  for (const write of plan.writes) {
    await mkdir(path.dirname(write.path), { recursive: true });
    await writeFile(write.path, write.content, 'utf8');
  }
}

function createSuccessMessage(plan: MemoryCommandPlan): string {
  return plan.commandId === 'tabric.initMemory'
    ? `Tabric memory initialized in ${plan.layout.rootDir}.`
    : `Tabric memory updated in ${plan.layout.rootDir}.`;
}
