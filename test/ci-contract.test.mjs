import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(fileURLToPath(new URL('..', import.meta.url)));

test('Markdown-only変更は製品所有の文書gateを必ず実行する', async () => {
  const packageJson = JSON.parse(await readFile(path.join(repoRoot, 'package.json'), 'utf8'));
  const caller = await readFile(path.join(repoRoot, '.github/workflows/ci.yml'), 'utf8');
  const reusable = await readFile(
    path.join(repoRoot, '.github/workflows/product-full-ci.yml'),
    'utf8',
  );

  assert.equal(
    packageJson.scripts?.['verify:docs'],
    'node scripts/verify-docs.mjs && node scripts/verify-packed-markdown.mjs && node scripts/run-tests.mjs test/ci-contract.test.mjs test/markdown-link-targets.test.mjs',
  );
  for (const dependency of [
    'unified',
    'remark-parse',
    'remark-gfm',
    'micromark-util-decode-string',
  ]) assert.equal(typeof packageJson.devDependencies?.[dependency], 'string');
  assert.match(caller, /uses:\s+\.\/\.github\/workflows\/product-full-ci\.yml/u);
  assert.match(
    caller,
    /documentation-command:\s+npm ci --ignore-scripts --no-audit --no-fund && npm run verify:docs/u,
  );
  assert.doesNotMatch(caller, /kitepon\/dotagents\/\.github\/workflows/u);
  assert.match(
    reusable,
    /if:\s+steps\.changes\.outputs\.product_change == 'false' && inputs\.documentation-command != ''/u,
  );
  assert.match(reusable, /run:\s+\$\{\{ inputs\.documentation-command \}\}/u);
  assert.match(
    reusable,
    /"macos-native","linux-workstation","windows-native"/u,
  );
  assert.match(reusable, /macos:\n    needs: \[classify, linux\]/u);
  assert.equal([...`${caller}\n${reusable}`.matchAll(/check-mac-scope/gu)].length, 2);
  assert.match(caller, /options:\s+\[all, macos-native, linux-workstation, windows-native\]/u);
  assert.match(caller, /macos_full:\s+\$\{\{ github\.event_name == 'workflow_dispatch' && inputs\.macos_full \}\}/u);
  assert.match(reusable, /PRODUCT_CI_MACOS_FULL:\s+\$\{\{ inputs\.macos_full && '1' \|\| '' \}\}/u);
  assert.doesNotMatch(`${caller}\n${reusable}`, /linux-server/u);
  assert.doesNotMatch(`${caller}\n${reusable}`, /linux-native|wsl2/u);
  const packedVerifier = await readFile(
    path.join(repoRoot, 'scripts/verify-packed-markdown.mjs'),
    'utf8',
  );
  assert.match(packedVerifier, /'pack', '--dry-run', '--ignore-scripts', '--json'/u);
  assert.match(packedVerifier, /packed Markdown closure/u);
  assert.match(packedVerifier, /missingPackedMarkdownTargets/u);
});

test('windows-nativeの全commandはPowerShell 7だけで実行する', async () => {
  const reusable = await readFile(
    path.join(repoRoot, '.github/workflows/product-full-ci.yml'),
    'utf8',
  );
  const windowsJob = /\n  windows:\n[\s\S]*?(?=\n  [#a-z])/u.exec(reusable)[0];

  assert.match(windowsJob, /runs-on: \[self-hosted, factory, windows-native\]/u);
  assert.deepEqual([...windowsJob.matchAll(/shell:\s+(\S+)/gu)].map((match) => match[1]), ['pwsh', 'pwsh', 'pwsh']);
  assert.doesNotMatch(reusable, /(?:bash|cmd|powershell)(?:\.exe)?[^\n]*\{0\}/iu);
});

test('release versionはpackage、lock、CHANGELOGで同期する', async () => {
  const packageJson = JSON.parse(await readFile(path.join(repoRoot, 'package.json'), 'utf8'));
  const packageLock = JSON.parse(await readFile(path.join(repoRoot, 'package-lock.json'), 'utf8'));
  const changelog = await readFile(path.join(repoRoot, 'CHANGELOG.md'), 'utf8');

  assert.equal(packageLock.version, packageJson.version);
  assert.equal(packageLock.packages?.['']?.version, packageJson.version);
  assert.match(changelog, new RegExp(`^## ${packageJson.version} —`, 'mu'));
});
