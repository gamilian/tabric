import * as assert from 'assert';

import {
  createInitMemoryPlan,
  createUpdateMemoryPlan,
  getForbiddenMemoryCapabilities,
} from '../../memory/contracts';

describe('memory init creates deterministic state', () => {
  it('creates the expected memory layout and bilingual doc references', () => {
    const plan = createInitMemoryPlan('/workspace/tabric', 'tabric');
    const writePaths = plan.writes.map((entry) => entry.path);
    const profile = plan.writes.find((entry) => entry.path.endsWith('generated/profile.json'));

    assert.strictEqual(plan.commandId, 'tabric.initMemory');
    assert.ok(writePaths.some((entry) => entry.endsWith('.memory/project.md')));
    assert.ok(writePaths.some((entry) => entry.endsWith('.memory/generated/profile.json')));
    assert.ok(profile);
    assert.ok(profile?.content.includes('docs/requirements.en.md'));
    assert.ok(profile?.content.includes('docs/requirements.zh-CN.md'));
  });
});

describe('memory update is idempotent', () => {
  it('returns the same generated write plan for the same workspace inputs', () => {
    const first = createUpdateMemoryPlan('/workspace/tabric', 'tabric');
    const second = createUpdateMemoryPlan('/workspace/tabric', 'tabric');

    assert.deepStrictEqual(second, first);
  });
});

describe('memory excludes semantic retrieval', () => {
  it('freezes forbidden memory capabilities and disables them in command plans', () => {
    const initPlan = createInitMemoryPlan('/workspace/tabric', 'tabric');

    assert.deepStrictEqual(getForbiddenMemoryCapabilities(), [
      'semantic-retrieval',
      'embeddings',
      'vector-database',
      'background-learning',
    ]);
    assert.strictEqual(initPlan.capabilities.semanticRetrieval, false);
    assert.strictEqual(initPlan.capabilities.embeddings, false);
    assert.strictEqual(initPlan.capabilities.backgroundLearning, false);
  });
});

describe('memory privacy and schema hardening', () => {
  it('redacts secrets from memory outputs', () => {
    const plan = createInitMemoryPlan(
      '/workspace/tabric',
      'tabric api_key=super-secret-value sk-live-123456 password=hunter2',
    );
    const persistedOutput = plan.writes.map((entry) => entry.content).join('\n');

    assert.ok(!persistedOutput.includes('super-secret-value'));
    assert.ok(!persistedOutput.includes('sk-live-123456'));
    assert.ok(!persistedOutput.includes('hunter2'));
    assert.ok(persistedOutput.includes('[redacted]'));
  });

  it('marks persisted memory artifacts with an explicit v1 schema', () => {
    const plan = createInitMemoryPlan('/workspace/tabric', 'tabric');
    const generatedArtifacts = plan.writes
      .filter((entry) => entry.path.includes('/generated/'))
      .map((entry) => JSON.parse(entry.content) as { schemaVersion?: unknown; privacyMode?: unknown });

    assert.ok(generatedArtifacts.length > 0);
    assert.ok(generatedArtifacts.every((entry) => entry.schemaVersion === 'tabric-memory-v1'));
    assert.ok(generatedArtifacts.every((entry) => entry.privacyMode === 'redacted-deterministic-local'));
  });
});
