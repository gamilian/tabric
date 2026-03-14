import * as assert from 'assert';

import {
  createInsertCompletionResult,
  parseCompletionResult,
} from '../../core/contracts';
import { createV1Config, parseProviderMode } from '../../core/config';

describe('completion contract', () => {
  it('accepts insert as the only active V1 response kind', () => {
    const result = parseCompletionResult(
      createInsertCompletionResult('hello', { kind: 'local', id: 'ollama' }),
    );

    assert.strictEqual(result.kind, 'insert');
    assert.strictEqual(result.insertText, 'hello');
    assert.strictEqual(result.provider.id, 'ollama');
  });

  it('rejects non-insert response kinds', () => {
    assert.throws(
      () =>
        parseCompletionResult({
          kind: 'edits',
          insertText: 'hello',
          provider: { kind: 'local', id: 'ollama' },
        }),
      /only allows insert results/,
    );
  });
});

describe('provider mode config', () => {
  it('accepts local cloud and hybrid provider modes', () => {
    assert.strictEqual(parseProviderMode('local'), 'local');
    assert.strictEqual(parseProviderMode('cloud'), 'cloud');
    assert.strictEqual(parseProviderMode('hybrid'), 'hybrid');
  });

  it('rejects unsupported provider modes', () => {
    assert.throws(() => parseProviderMode('balanced'), /Unsupported provider mode/);
  });

  it('creates a config with exactly one local and one cloud provider shape', () => {
    const config = createV1Config({
      providerMode: 'hybrid',
      localProvider: {
        endpoint: 'http://localhost:11434',
        model: 'qwen2.5-coder:7b',
      },
      cloudProvider: {
        endpoint: 'https://api.example.com/v1',
        model: 'code-model',
      },
    });

    assert.strictEqual(config.providerMode, 'hybrid');
    assert.strictEqual(config.localProvider.id, 'ollama');
    assert.strictEqual(config.cloudProvider.id, 'openai-compatible');
  });
});
