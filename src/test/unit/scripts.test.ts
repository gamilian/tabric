import * as assert from 'assert';
import * as fs from 'fs';
import * as path from 'path';

describe('unit test harness', () => {
  it('keeps grep-capable unit test entry points available', () => {
    const packageJson = JSON.parse(
      fs.readFileSync(path.join(process.cwd(), 'package.json'), 'utf8'),
    );

    assert.strictEqual(
      packageJson.scripts.test,
      'npm run compile && mocha "out/test/unit/**/*.test.js"',
    );
  });
});
