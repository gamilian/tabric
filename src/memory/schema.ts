import * as path from 'path';

export const MEMORY_ROOT_DIR = '.memory';
export const MEMORY_SCHEMA_VERSION = 'tabric-memory-v1';
export const MEMORY_PRIVACY_MODE = 'redacted-deterministic-local';

export const MEMORY_HUMAN_FILE_NAMES = [
  'project.md',
  'architecture.md',
  'conventions.md',
] as const;

export const MEMORY_GENERATED_FILE_NAMES = [
  'generated/profile.json',
  'generated/rules.json',
  'generated/path-map.json',
  'generated/symbol-hints.json',
] as const;

export const FORBIDDEN_MEMORY_CAPABILITIES = [
  'semantic-retrieval',
  'embeddings',
  'vector-database',
  'background-learning',
] as const;

export interface MemoryLayout {
  rootDir: string;
  humanFiles: string[];
  generatedFiles: string[];
}

export function createMemoryLayout(workspaceRoot: string): MemoryLayout {
  const rootDir = path.join(workspaceRoot, MEMORY_ROOT_DIR);

  return {
    rootDir,
    humanFiles: MEMORY_HUMAN_FILE_NAMES.map((fileName) => path.join(rootDir, fileName)),
    generatedFiles: MEMORY_GENERATED_FILE_NAMES.map((fileName) => path.join(rootDir, fileName)),
  };
}

export function createGeneratedProfile(projectName: string) {
  return {
    schemaVersion: MEMORY_SCHEMA_VERSION,
    privacyMode: MEMORY_PRIVACY_MODE,
    projectName,
    purpose: 'tab-autocomplete',
    memoryMode: 'deterministic-local',
    documentationReferences: [
      'docs/requirements.en.md',
      'docs/requirements.zh-CN.md',
      'docs/design.en.md',
      'docs/design.zh-CN.md',
    ],
    forbiddenCapabilities: [...FORBIDDEN_MEMORY_CAPABILITIES],
  };
}

export function createGeneratedRules() {
  return {
    schemaVersion: MEMORY_SCHEMA_VERSION,
    privacyMode: MEMORY_PRIVACY_MODE,
    rules: [],
    source: 'manual-or-explicit-update-only',
  };
}

export function createGeneratedPathMap() {
  return {
    schemaVersion: MEMORY_SCHEMA_VERSION,
    privacyMode: MEMORY_PRIVACY_MODE,
    domains: {},
  };
}

export function createGeneratedSymbolHints() {
  return {
    schemaVersion: MEMORY_SCHEMA_VERSION,
    privacyMode: MEMORY_PRIVACY_MODE,
    hints: [],
  };
}

export function sanitizeMemoryValue(value: string): string {
  return value
    .replace(
      /\b(api(?:_|-)?key|token|secret|password)\s*[:=]\s*([^\s]+)/gi,
      '$1=[redacted]',
    )
    .replace(/\b(sk-[A-Za-z0-9_-]+|ghp_[A-Za-z0-9_]+)\b/g, '[redacted]');
}
