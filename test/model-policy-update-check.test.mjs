import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  PRICING_URL, MAX_BODY_BYTES,
  compareVersions, runModelPolicyCheck, main,
} from '../scripts/check-codex-model-policy.mjs';

const policy = {
  policyVersion: '3',
  production: { model: 'gpt-5.6-terra' },
  evaluationProfiles: { baseline: { model: 'gpt-5.6-terra' }, luna: { model: 'gpt-5.6-luna' } },
};
const pricing = (version) => `GPT-${version} Sol\nGPT-${version} Terra\nGPT-${version} Luna`;
const fetchFor = ({ body = pricing('5.6'), status = 200 } = {}) => async (url) => {
  assert.equal(url, PRICING_URL);
  return new Response(body, { status });
};
const check = (body, over = {}) => runModelPolicyCheck({ fetchFn: fetchFor({ body }), policy, ...over });
const models = (entries) => entries.map(({ model }) => model);

test('model policy update check: current 5.6 is a bounded artifact with no raw source body', async () => {
  const secret = 'PRIVATE-MARKDOWN-MUST-NOT-LEAK';
  const artifact = await check(`${pricing('5.6')} ${secret}`, { now: () => new Date('2026-07-12T00:00:00.000Z') });
  assert.equal(artifact.status, 'current');
  assert.equal(artifact.schema, 'spotter.codex_model_update_check.v2');
  assert.equal(artifact.proposal, null);
  assert.deepEqual(artifact.candidates, []);
  assert.equal(JSON.stringify(artifact).includes(secret), false);
});

test('model policy update check: roles version independently, including minor-less and compound names', async () => {
  const artifact = await check([
    'GPT-5.6 Sol, GPT-5.6 Terra, GPT-5.6 Luna',
    '<td>GPT-6.2 Sol</td><br />GPT-6.1 Terra',
    'name: "GPT-6 Sol and Luna",',
    'GPT-6.3 Astra [link](#app-gpt-99-terra)',
  ].join('\n'));
  assert.equal(artifact.status, 'update-available');
  assert.match(artifact.proposal, /自動昇格・書換えは行わない/);
  assert.deepEqual(models(artifact.newest), ['gpt-6.2-sol', 'gpt-6.1-terra', 'gpt-6-luna']);
  assert.deepEqual(artifact.candidates, artifact.newest);
});

test('model policy update check: each role is compared with what the policy already covers', async () => {
  const promoted = { ...policy, production: { model: 'gpt-6.1-terra' }, evaluationProfiles: { luna: { model: 'gpt-6-luna' } } };
  const artifact = await check('GPT-6.1 Sol\nGPT-6.1 Terra\nGPT-6.1 Luna', { policy: promoted });
  assert.deepEqual(models(artifact.candidates), ['gpt-6.1-luna']);
});

test('model policy update check: missing role, non-200, and oversize fail loud', async () => {
  await assert.rejects(check('GPT-5.6 Sol credit rates'), { code: 'E_MODEL_POLICY_CHECK_REQUIRED_FAMILY_MISSING' });
  await assert.rejects(runModelPolicyCheck({ fetchFn: fetchFor({ status: 500 }), policy }), { code: 'E_MODEL_POLICY_CHECK_HTTP_STATUS' });
  await assert.rejects(check('x'.repeat(MAX_BODY_BYTES + 1)), { code: 'E_MODEL_POLICY_CHECK_BODY_TOO_LARGE' });
});

test('model policy update check: the shipped policy is accepted', async () => {
  assert.equal((await runModelPolicyCheck({ fetchFn: fetchFor() })).status, 'current');
});

test('model policy update check: semantic numbers treat 5.10 as newer than 5.9', () => {
  assert.ok(compareVersions('5.10', '5.9') > 0);
});

test('model policy update check: CLI main prints artifact on success and fixed status on failure', async () => {
  const out = []; const err = [];
  const artifact = { schema: 'spotter.codex_model_update_check.v2' };
  const code = await main({ stdout: { write: (value) => out.push(value) }, stderr: { write: (value) => err.push(value) }, run: async () => artifact });
  assert.equal(code, 0);
  assert.deepEqual(JSON.parse(out.join('')), artifact);
  assert.equal(err.length, 0);
  const failed = await main({ stdout: { write: (value) => out.push(value) }, stderr: { write: (value) => err.push(value) }, run: async () => { throw new Error('secret'); } });
  assert.equal(failed, 1);
  assert.match(err.at(-1), /^E_MODEL_POLICY_CHECK_UNEXPECTED/);
});

test('workflow does not edit model policy and only creates issues for update-available', async () => {
  const workflow = await readFile(new URL('../.github/workflows/model-policy-check.yml', import.meta.url), 'utf8');
  assert.match(workflow, /schedule:/);
  assert.match(workflow, /workflow_dispatch:/);
  assert.match(workflow, /concurrency:\s*\n\s*group: codex-model-policy-check/s);
  assert.match(workflow, /node-version: '22\.13\.0'/);
  assert.doesNotMatch(workflow, /codex-auditor-model-policy\.mjs.*(?:sed|perl|node -e|mv|cp)/s);
  assert.match(workflow, /steps\.check\.outputs\.status == 'update-available'/);
  assert.match(workflow, /gh issue list --state all/);
});
