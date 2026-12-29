// self-hosted runnerでも、実運用の認証・設定・状態をテストへ持ち込まない。
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, isAbsolute, join, relative, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { shortTemporaryRoot } from '../src/platform/paths.mjs';

// 試験を探す範囲は、このscriptが属するリポジトリの中だけにする。node --test は引数をそのまま
// 探す型として読む。空の引数は「今のフォルダ」になって型が `/**/*.test.js` へ書き換わり、
// フォルダや `/`、親フォルダも、その下の試験を全部集める。どれも何も起動しないうちに断る。
const repositoryRoot = fileURLToPath(new URL('..', import.meta.url));

// 値を次の引数で受けるオプション。その値は試験ファイルとして扱わない。
// ここに無いオプションへ値を渡す時は `--name=value` と書く。
const OPTIONS_WITH_VALUE = new Set([
  '--test-reporter', '--test-reporter-destination', '--test-name-pattern', '--test-skip-pattern',
  '--test-concurrency', '--test-timeout', '--test-shard', '--test-isolation',
  '--test-coverage-include', '--test-coverage-exclude', '--test-global-setup',
  '--import', '--require', '-r',
]);

function refuse(message) {
  console.error(`${message}\n試験は実行していません。`);
  process.exit(2);
}

// 試験ファイルの引数を、リポジトリの中の実在するファイルの絶対パスにして返す。
function testFile(argument, position, realRoot) {
  const path = resolve(argument);
  let real;
  try {
    real = realpathSync(path);
  } catch {
    refuse(`テスト引数の${position}番目は実在するファイルではありません: ${argument}`);
  }
  if (!statSync(real).isFile()) refuse(`テスト引数の${position}番目はファイルではありません（フォルダは渡せません）: ${argument}`);
  const inside = relative(realRoot, real);
  if (inside === '' || inside.startsWith('..') || isAbsolute(inside)) {
    refuse(`テスト引数の${position}番目はこのリポジトリの外を指しています: ${argument}`);
  }
  return path;
}

function checkedArguments(argumentsGiven) {
  const blankAt = argumentsGiven.findIndex((argument) => argument.trim() === '');
  if (blankAt !== -1) refuse(`テスト引数の${blankAt + 1}番目が空です。node --test は空の引数でファイルシステムのルートから試験を探します。`);
  const realRoot = realpathSync(repositoryRoot);
  const checked = [];
  let optionsEnded = false;
  for (let index = 0; index < argumentsGiven.length; index += 1) {
    const argument = argumentsGiven[index];
    if (!optionsEnded && argument === '--') {
      optionsEnded = true;
      checked.push(argument);
    } else if (!optionsEnded && argument.startsWith('-')) {
      checked.push(argument);
      if (OPTIONS_WITH_VALUE.has(argument)) {
        index += 1;
        if (index === argumentsGiven.length) refuse(`${argument} に値がありません。`);
        checked.push(argumentsGiven[index]);
      }
    } else {
      checked.push(testFile(argument, index + 1, realRoot));
    }
  }
  return checked;
}

// macOS の CI ランナーは iOS の build と共有の1台なので、darwin では macOS の挙動に依る試験だけを走らせる。
// 一覧の正本は .testgate-mac.json（CI の受付が検査し、PRODUCT_CI_MAC_SCOPE_JSON で渡す）。全試験は Linux が持つ。
// darwin で全件を走らせる時は PRODUCT_CI_MACOS_FULL=1。ファイルの名指しは絞らない。
function macosTests() {
  const { mode, tests } = JSON.parse(process.env.PRODUCT_CI_MAC_SCOPE_JSON
    || readFileSync(join(repositoryRoot, '.testgate-mac.json'), 'utf8'));
  // 空の一覧を node --test へ渡すと全件になる。黙って広げず、ここで断る。
  if (mode !== 'narrowed' || !tests?.length) refuse('macOS の試験一覧がありません（.testgate-mac.json の mode は narrowed、tests は1件以上）。');
  return tests.map((file) => join(repositoryRoot, file));
}

// 既定（引数なし）は testgate の差分連動。--full か TESTGATE_FULL=1、試験ファイルの明示、testgate が無い環境では全試験へ戻る。
const full = process.env.TESTGATE_FULL === '1' || process.argv.includes('--full');
const testArguments = checkedArguments(process.argv.slice(2).filter((argument) => argument !== '--full'));
const TESTGATE = process.env.TESTGATE_BIN || '/srv/bellteam/shared/tools/testgate/current/bin/testgate.mjs';
const macosOnly = process.platform === 'darwin' && process.env.PRODUCT_CI_MACOS_FULL !== '1' && testArguments.length === 0;
const useGate = !macosOnly && !full && testArguments.length === 0 && existsSync(TESTGATE);
// shortcut: testgate は `node --test` しか試験コマンドと認識しない。認識が広がったら全試験側と同じ入口へ統一する。
const command = useGate
  ? [TESTGATE, 'run', '--base', process.env.TESTGATE_BASE || 'origin/main', '--', process.execPath, '--test', 'test/*.test.mjs']
  : ['--test', ...(macosOnly ? macosTests() : testArguments)];

// 試験へ渡す環境は、この一覧の名前だけで作る。呼び手の環境をそのまま渡さない。
// 鍵やトークン、ハーネスやほかの道具の設定・状態の置き場（CODEX_HOME、GROK_HOME、XDG_CONFIG_HOME、
// GH_CONFIG_DIR、GIT_CONFIG_GLOBAL など）は一覧に無いので、試験からは一時 home の下の既定の場所だけが見える。
const PASSED_THROUGH = new Set([
  'PATH', 'LANG', 'LC_ALL', 'LC_CTYPE', 'TZ', 'TMPDIR', 'NODE_OPTIONS', 'PRODUCT_CI_MAC_SCOPE_JSON',
  // Windowsがprocessの起動に使う名前。
  'PATHEXT', 'SYSTEMROOT', 'WINDIR', 'SYSTEMDRIVE', 'COMSPEC', 'TEMP', 'TMP', 'OS',
  'USERNAME', 'USERDOMAIN', 'COMPUTERNAME', 'PROCESSOR_ARCHITECTURE', 'NUMBER_OF_PROCESSORS',
  'PROGRAMFILES', 'PROGRAMFILES(X86)', 'PROGRAMDATA', 'COMMONPROGRAMFILES',
]);
// 本物のハーネスの代わりにPATHの先頭へ置く名前。呼ばれても何も起動せず、127で返す。
const HARNESS_NAMES = ['claude', 'codex', 'grok', 'cursor-agent', 'cursor'];

// testgate の記録は一時 home と一緒に消してはいけない（PR 作成ゲートが読む）。HOME を差し替える前に、呼び手の置き場を決めて渡す。
const testgateLog = process.env.TESTGATE_LOG
  || join(process.env.XDG_STATE_HOME || join(process.env.HOME || homedir(), '.local', 'state'), 'testgate', 'log.jsonl');

const home = mkdtempSync(join(shortTemporaryRoot(), 's'));
try {
  const harnessDirectory = join(home, 'harness');
  mkdirSync(harnessDirectory);
  for (const name of HARNESS_NAMES) {
    if (process.platform === 'win32') {
      writeFileSync(join(harnessDirectory, `${name}.cmd`), `@echo ${name}: not available while tests run 1>&2\r\n@exit /b 127\r\n`);
    } else {
      writeFileSync(join(harnessDirectory, name), `#!/bin/sh\necho "${name}: not available while tests run" >&2\nexit 127\n`);
      chmodSync(join(harnessDirectory, name), 0o755);
    }
  }

  const env = {};
  for (const [name, value] of Object.entries(process.env)) {
    if (PASSED_THROUGH.has(name.toUpperCase())) env[name] = value;
  }
  const pathName = Object.keys(env).find((name) => name.toUpperCase() === 'PATH') ?? 'PATH';
  env[pathName] = [harnessDirectory, env[pathName]].filter(Boolean).join(delimiter);
  env.TESTGATE_LOG = testgateLog;
  env.HOME = home;
  env.USERPROFILE = home;
  if (process.platform === 'win32') {
    env.APPDATA = join(home, 'AppData', 'Roaming');
    env.LOCALAPPDATA = join(home, 'AppData', 'Local');
    for (const directory of [env.APPDATA, env.LOCALAPPDATA]) mkdirSync(directory, { recursive: true });
  }

  // 引数なしの時にnodeが試験を探す起点。呼び手がどこに居ても、このリポジトリに固定する。
  const result = spawnSync(process.execPath, command, { cwd: repositoryRoot, env, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.signal) console.error(`テストがsignal ${result.signal}で終了しました`);
  process.exitCode = result.status ?? 1;
} finally {
  rmSync(home, { recursive: true, force: true });
}
