import * as assert from 'assert';

import { buildPromptContext } from '../../core/contextAssembler';
import { buildFimPrompt } from '../../core/promptBuilder';

describe('builds fim prompt from prefix suffix', () => {
  it('produces a deterministic FIM-shaped prompt with required fields', () => {
    const context = buildPromptContext({
      prefix: 'const total = ',
      suffix: ';\nreturn total;',
      language: 'typescript',
      filePath: 'src/example.ts',
      nearbySymbols: ['calculateTotal'],
      imports: ['import { add } from "./math";'],
      memoryHits: ['Use repository helpers instead of direct SQL.'],
      maxChars: 300,
    });

    const prompt = buildFimPrompt(context, { reponame: 'tabric' });

    assert.ok(prompt.includes('<|fim_prefix|>'));
    assert.ok(prompt.includes('<|fim_suffix|>'));
    assert.ok(prompt.includes('<|fim_middle|>'));
    assert.ok(prompt.includes('const total = '));
    assert.ok(prompt.includes(';\nreturn total;'));
    assert.ok(prompt.includes('src/example.ts'));
    assert.ok(prompt.includes('typescript'));
  });
});

describe('memory hits are bounded', () => {
  it('caps supplemental memory snippets before they overtake hot context', () => {
    const context = buildPromptContext({
      prefix: 'export function run() {',
      suffix: '\n}',
      language: 'typescript',
      filePath: 'src/run.ts',
      nearbySymbols: [],
      imports: [],
      memoryHits: [
        'Rule 1',
        'Rule 2',
        'Rule 3',
        'Rule 4',
      ],
      maxChars: 180,
      maxMemoryHits: 2,
    });

    assert.deepStrictEqual(context.memoryHits, ['Rule 1', 'Rule 2']);
  });
});

describe('large inputs are trimmed deterministically', () => {
  it('trims oversized prefix and suffix consistently within the provided budget', () => {
    const context = buildPromptContext({
      prefix: 'a'.repeat(200),
      suffix: 'b'.repeat(200),
      language: 'typescript',
      filePath: 'src/huge.ts',
      nearbySymbols: ['hugeValue'],
      imports: [],
      memoryHits: ['Keep output concise.'],
      maxChars: 120,
    });

    assert.ok(context.prefix.length < 200);
    assert.ok(context.suffix.length < 200);
    assert.ok(context.prefix.endsWith('a'));
    assert.ok(context.suffix.startsWith('b'));
    assert.ok(context.prefix.length + context.suffix.length <= 120);
  });
});
