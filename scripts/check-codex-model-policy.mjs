import { CODEX_AUDITOR_MODEL_POLICY } from '../src/core/codex-auditor-model-policy.mjs';

export const PRICING_URL = 'https://learn.chatgpt.com/docs/pricing.md';
export const MAX_BODY_BYTES = 1024 * 1024;
export const FETCH_TIMEOUT_MS = 15_000;

const ROLES = ['sol', 'terra', 'luna'];
const PROPOSAL = '同じfixtureでLuna low/Terra lowを比較し、品質不足時のみTerra mediumを評価する。productionの自動昇格・書換えは行わない。';

export class ModelPolicyCheckError extends Error {
  constructor(code) {
    super(code);
    this.name = 'ModelPolicyCheckError';
    this.code = code;
  }
}

function fail(code) { throw new ModelPolicyCheckError(code); }

// 版の小数が無い名前（GPT-6 Luna）は .0 として比べ、model名は公式の綴りのまま作る。
function parseVersion(major, minor) {
  return {
    version: `${Number(major)}.${Number(minor ?? 0)}`,
    suffix: minor === undefined ? `${Number(major)}` : `${Number(major)}.${Number(minor)}`,
  };
}

export function compareVersions(left, right) {
  const [leftMajor, leftMinor = 0] = left.split('.').map(Number);
  const [rightMajor, rightMinor = 0] = right.split('.').map(Number);
  return leftMajor - rightMajor || leftMinor - rightMinor;
}

// 役割ごとの最新版。版は役割ごとに別々に上がり、"GPT-6 Sol and Luna" のように二つをまとめて書くこともある。
export function extractNewestPerRole(text) {
  const newest = new Map();
  const regex = /(?<![-\w])GPT-(\d+)(?:\.(\d+))?\s+(Sol|Terra|Luna)(?:\s+and\s+(Sol|Terra|Luna))?\b/g;
  for (const match of text.matchAll(regex)) {
    const { version, suffix } = parseVersion(match[1], match[2]);
    for (const name of [match[3], match[4]]) {
      if (!name) continue;
      const role = name.toLowerCase();
      const known = newest.get(role);
      if (!known || compareVersions(version, known.version) > 0) {
        newest.set(role, { role, version, model: `gpt-${suffix}-${role}` });
      }
    }
  }
  return ROLES.flatMap((role) => newest.get(role) ?? []);
}

async function readBoundedBody(response) {
  const declaredLength = Number(response.headers?.get?.('content-length'));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) fail('E_MODEL_POLICY_CHECK_BODY_TOO_LARGE');
  if (!response.body?.getReader) {
    const text = await response.text();
    if (Buffer.byteLength(text) > MAX_BODY_BYTES) fail('E_MODEL_POLICY_CHECK_BODY_TOO_LARGE');
    return text;
  }
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY_BYTES) {
        await reader.cancel();
        fail('E_MODEL_POLICY_CHECK_BODY_TOO_LARGE');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock?.();
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

export async function fetchMarkdown(url, { fetchFn = fetch, timeoutMs = FETCH_TIMEOUT_MS } = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    let response;
    try {
      response = await fetchFn(url, { signal: controller.signal, headers: { accept: 'text/markdown,text/plain;q=0.9' } });
    } catch {
      fail('E_MODEL_POLICY_CHECK_FETCH_FAILED');
    }
    if (!response || response.status !== 200) fail('E_MODEL_POLICY_CHECK_HTTP_STATUS');
    return await readBoundedBody(response);
  } finally {
    clearTimeout(timeout);
  }
}

function policyModel(model) {
  const match = typeof model === 'string' && /^gpt-(\d+)(?:\.(\d+))?-(sol|terra|luna)$/.exec(model);
  if (!match) fail('E_MODEL_POLICY_CHECK_INVALID_POLICY');
  return { role: match[3], version: parseVersion(match[1], match[2]).version };
}

// 役割ごとに、policyが既に扱っている最新版。扱っていない役割はproductionの版と比べる。
// 一つの版と比べると、ある役割の昇格後に他の役割の遅れた版を見落とす。
function policyBaselines(policy) {
  const production = policyModel(policy?.production?.model);
  const baselines = new Map();
  for (const selection of [policy.production, ...Object.values(policy.evaluationProfiles ?? {})]) {
    const { role, version } = policyModel(selection?.model);
    if (!baselines.has(role) || compareVersions(version, baselines.get(role)) > 0) baselines.set(role, version);
  }
  return (role) => baselines.get(role) ?? production.version;
}

export async function runModelPolicyCheck({
  fetchFn = fetch,
  now = () => new Date(),
  policy = CODEX_AUDITOR_MODEL_POLICY,
  timeoutMs = FETCH_TIMEOUT_MS,
} = {}) {
  const baselineFor = policyBaselines(policy);
  const newest = extractNewestPerRole(await fetchMarkdown(PRICING_URL, { fetchFn, timeoutMs }));
  // 一つでも役割が読めなければ、頁の形が変わっている。「最新」と答えない。
  if (newest.length !== ROLES.length) fail('E_MODEL_POLICY_CHECK_REQUIRED_FAMILY_MISSING');
  const candidates = newest.filter(({ role, version }) => compareVersions(version, baselineFor(role)) > 0);
  const status = candidates.length > 0 ? 'update-available' : 'current';
  return {
    schema: 'spotter.codex_model_update_check.v2',
    checkedAt: now().toISOString(),
    policy: { version: policy.policyVersion, production: policy.production.model },
    sources: [PRICING_URL],
    newest,
    candidates,
    status,
    proposal: status === 'update-available' ? PROPOSAL : null,
  };
}

export async function main({ stdout = process.stdout, stderr = process.stderr, run = runModelPolicyCheck } = {}) {
  try {
    const artifact = await run();
    stdout.write(`${JSON.stringify(artifact)}\n`);
    return 0;
  } catch (error) {
    const code = error instanceof ModelPolicyCheckError ? error.code : 'E_MODEL_POLICY_CHECK_UNEXPECTED';
    stderr.write(`${code}\n`);
    return 1;
  }
}

if (import.meta.url === new URL(process.argv[1], 'file:').href) {
  const exitCode = await main();
  process.exitCode = exitCode;
}
