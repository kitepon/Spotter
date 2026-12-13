// 既定の npm test は差分連動（秒で終わる）。TESTGATE_FULL=1、試験ファイルの明示、testgate が無い環境では全試験の単一ランナーへ戻る。
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const FULL = [process.execPath, fileURLToPath(new URL('./run-tests.mjs', import.meta.url))];
// shortcut: testgate は `node --test` しか試験コマンドと認識しない。差分実行は run-tests.mjs の隔離を通らない。認識が広がったら FULL へ統一する。
const GATED = [process.execPath, '--test', 'test/'];
const TESTGATE = process.env.TESTGATE_BIN || '/srv/bellteam/shared/tools/testgate/current/bin/testgate.mjs';
const BASE = process.env.TESTGATE_BASE || 'origin/main';

const args = process.argv.slice(2);
const useGate = process.env.TESTGATE_FULL !== '1' && args.length === 0 && existsSync(TESTGATE);
const cmd = useGate ? [process.execPath, TESTGATE, 'run', '--base', BASE, '--', ...GATED] : [...FULL, ...args];

const r = spawnSync(cmd[0], cmd.slice(1), { stdio: 'inherit' });
process.exit(r.status ?? 1);
