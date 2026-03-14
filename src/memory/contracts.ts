import * as path from 'path';

import {
  createGeneratedPathMap,
  createGeneratedProfile,
  createGeneratedRules,
  createGeneratedSymbolHints,
  createMemoryLayout,
  FORBIDDEN_MEMORY_CAPABILITIES,
  MemoryLayout,
  sanitizeMemoryValue,
} from './schema';

export type MemoryCommandId = 'tabric.initMemory' | 'tabric.updateMemory';

export interface MemoryCommandPlan {
  commandId: MemoryCommandId;
  layout: MemoryLayout;
  writes: Array<{ path: string; content: string }>;
  capabilities: {
    semanticRetrieval: false;
    embeddings: false;
    backgroundLearning: false;
  };
}

function createHumanFileTemplates(rootDir: string, projectName: string) {
  const safeProjectName = sanitizeMemoryValue(projectName);

  return [
    {
      path: path.join(rootDir, 'project.md'),
      content: `# ${safeProjectName} Project Memory\n\n- Scope: Tab-specific project knowledge only\n- Update path: explicit init/update commands only\n`,
    },
    {
      path: path.join(rootDir, 'architecture.md'),
      content: '# Architecture Memory\n\n- Capture stable architecture constraints for Tab autocomplete only\n',
    },
    {
      path: path.join(rootDir, 'conventions.md'),
      content: '# Conventions Memory\n\n- Capture naming, API, and style rules that improve Tab completions\n',
    },
  ];
}

function createGeneratedFileTemplates(rootDir: string, projectName: string) {
  const safeProjectName = sanitizeMemoryValue(projectName);

  return [
    {
      path: path.join(rootDir, 'generated/profile.json'),
      content: `${JSON.stringify(createGeneratedProfile(safeProjectName), null, 2)}\n`,
    },
    {
      path: path.join(rootDir, 'generated/rules.json'),
      content: `${JSON.stringify(createGeneratedRules(), null, 2)}\n`,
    },
    {
      path: path.join(rootDir, 'generated/path-map.json'),
      content: `${JSON.stringify(createGeneratedPathMap(), null, 2)}\n`,
    },
    {
      path: path.join(rootDir, 'generated/symbol-hints.json'),
      content: `${JSON.stringify(createGeneratedSymbolHints(), null, 2)}\n`,
    },
  ];
}

export function createInitMemoryPlan(
  workspaceRoot: string,
  projectName = 'tabric',
): MemoryCommandPlan {
  const layout = createMemoryLayout(workspaceRoot);

  return {
    commandId: 'tabric.initMemory',
    layout,
    writes: [
      ...createHumanFileTemplates(layout.rootDir, projectName),
      ...createGeneratedFileTemplates(layout.rootDir, projectName),
    ],
    capabilities: {
      semanticRetrieval: false,
      embeddings: false,
      backgroundLearning: false,
    },
  };
}

export function createUpdateMemoryPlan(
  workspaceRoot: string,
  projectName = 'tabric',
): MemoryCommandPlan {
  const layout = createMemoryLayout(workspaceRoot);

  return {
    commandId: 'tabric.updateMemory',
    layout,
    writes: createGeneratedFileTemplates(layout.rootDir, projectName),
    capabilities: {
      semanticRetrieval: false,
      embeddings: false,
      backgroundLearning: false,
    },
  };
}

export function getForbiddenMemoryCapabilities(): readonly string[] {
  return FORBIDDEN_MEMORY_CAPABILITIES;
}
