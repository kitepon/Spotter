import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';

// 引数なしの node --test は、test/ の外でも次の名前のファイルを試験として走らせる。
// scripts/test.mjs がこれに当たり、run-tests.mjs を呼び直して macOS runner で無限に増殖した。
const DISCOVERED = /(^|\/)(test\.|test-[^/]*$|[^/]*[-_]test\.)|\.test\.[cm]?js$/u;

test('scripts/ の中で node --test に試験と見なされるファイルは *.test.mjs だけ', () => {
  const files = execFileSync('git', ['ls-files', 'scripts'], { encoding: 'utf8' }).split('\n').filter(Boolean);
  const stray = files.filter((file) => DISCOVERED.test(file) && !/\.test\.mjs$/u.test(file));
  assert.deepEqual(stray, []);
});
