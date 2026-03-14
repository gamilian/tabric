import * as assert from 'assert';

import { isSupportedInlineCompletionFileContext } from '../../vscode/inlineContext';

describe('inline provider file gating', () => {
  it('rejects unsupported file contexts', () => {
    assert.strictEqual(
      isSupportedInlineCompletionFileContext({
        uriScheme: 'file',
        languageId: 'markdown',
      }),
      false,
    );

    assert.strictEqual(
      isSupportedInlineCompletionFileContext({
        uriScheme: 'untitled',
        languageId: 'typescript',
      }),
      false,
    );

    assert.strictEqual(
      isSupportedInlineCompletionFileContext({
        uriScheme: 'file',
        languageId: 'typescript',
      }),
      true,
    );
  });
});
