# Spotter Claude Contract

この文書はPhase 1aのcontract captureを起点に更新している、Claude-first / Codex adapter共通の
現行実装checklistである。

実挙動の権威は`bin/spotter.mjs`、`src/cli/`、`src/hooks/`、`src/daemon/`、
`src/core/`と対応testである。

dashboardの`GET /devices/<id>/experiments/`は、package同梱の比較結果を目録駆動で表示する。
運用DBは開かず、全ケースの入力・期待値・結果と集計を同じページに載せる。
対応試験は`test/dashboard-experiments.test.mjs`。運用詳細は
[`11_dashboard-operations.md`](11_dashboard-operations.md)を参照する。

`npm test`は既定でtestgateの差分連動（`origin/main`基準、`node --test test/`）、`TESTGATE_FULL=1`・ファイル引数・testgate無しでは全試験へ戻る。どちらも`scripts/run-tests.mjs`の隔離（短い一時ホーム）の中で動く。`npm run test:full`はtestgateを使わず、短い一時ホームでNodeのtest runnerを実行する。全試験はLinuxとWindowsが持つ。macOS（darwin）のCIランナーはiOSのbuildと共有の1台なので、ファイルを名指ししない実行は`.testgate-mac.json`の`tests`だけに絞る。darwinで全試験を走らせる時は`PRODUCT_CI_MACOS_FULL=1`（CIでは手動実行の`macos_full`）。CIは`full / classify`がtestgateの`check-mac-scope`で一覧とworkflowを検査し、通った一覧を`PRODUCT_CI_MAC_SCOPE_JSON`で渡す。macOSのjobはLinuxの成功後に始まり、`full / gate`が予定した環境の成功をまとめて判定する（契約は[testgateのmac-ci-intake-gate](https://github.com/kitepon/testgate/blob/main/docs/mac-ci-intake-gate.md)）。子processの環境は許可した名前だけで作り、
呼び手の認証変数や、道具の設定・状態の置き場を指す変数（`CODEX_HOME`、`GROK_HOME`、`XDG_CONFIG_HOME`など）を
渡さない。HOME / USERPROFILE（Windowsは`APPDATA` / `LOCALAPPDATA`も）を同じ一時ホームへ向け、PATHの先頭へ
`claude`・`codex`・`grok`・`cursor-agent`・`cursor`の代役（何も起動せず127で終わる）を置く。
テスト中のfixture認証は利用できる。
試験を探す起点はこのrepoに固定する。`npm test -- test/<file>.test.mjs`で同じ隔離条件のfocused testを実行する。
明示できる対象はrepo内の実在fileだけで、空の引数、ディレクトリ、glob、repo外を指すpathやsymlinkは、
何も起動せずexit 2で断る。値を次の引数で受けるNodeのoptionは`scripts/run-tests.mjs`の一覧にある物だけで、
ほかは`--name=value`と書く。対応試験は`test/run-tests.test.mjs`。

正本は `AGENTS.md`。ここは実装時に参照する
checklist と test 対応表。

現役文書:

- 現状課題と観測タスク: [`open-issues.md`](open-issues.md)
- カタログ / tool-db 設計: [`01_catalog-design.md`](01_catalog-design.md)
- 運用SLO: [`04_operational-slo.md`](04_operational-slo.md)
- 完了済み復旧・配布・model評価計画: [`archive/03_current-state-recovery-plan.md`](archive/03_current-state-recovery-plan.md)

[`archive/SPOTTER_HOOK_PARITY_TODO.md`](archive/SPOTTER_HOOK_PARITY_TODO.md) は実装済みの履歴台帳で、
現行 contract の正本ではない。

完了済み計画と歴史記録:

- Claude / Codex second-pass workflow brief: [`archive/SPOTTER_CODEX_DUAL_SUPPORT.md`](archive/SPOTTER_CODEX_DUAL_SUPPORT.md)
- Dual-support TODO / phase gates: [`archive/SPOTTER_CODEX_DUAL_SUPPORT_TODO.md`](archive/SPOTTER_CODEX_DUAL_SUPPORT_TODO.md)
- Primary backend migration TODO / smoke logs: [`archive/SPOTTER_PRIMARY_BACKEND_TODO.md`](archive/SPOTTER_PRIMARY_BACKEND_TODO.md)
- v0.1 design discussion: [`archive/spotter-plan.md`](archive/spotter-plan.md)

## Command Contract

Public CLI:

- `spotter install [-y|--yes] [--user] [--auditor-context disabled|throughline]
  [--throughline-command <absolute>] [--throughline-arg <value>]`
- `spotter uninstall [-y|--yes] [--user]`
- `spotter db list [--host-agent claude|codex|automation|cursor|grok]`
- `spotter db refresh [--host-agent claude|codex|automation|cursor|grok]`
- `spotter db rebuild [--host-agent claude|codex|automation|cursor|grok]`
- `spotter status`
- `spotter doctor`
- `spotter diagnostics logs [--log-dir <dir>] [--project <dir>] [--json]`
- `spotter diagnostics factory`
- `spotter diagnostics runtime-errors [snapshot [--after-cursor <n>] [--limit <n>]
  | ack <cursor> | resolve <fingerprint> | reopen <fingerprint> | compact]`
- `spotter runtime-errors report`
- `spotter evaluation report [--project <path>] [--from <ISO>] [--to <ISO>] [--host <host>]
  [--tool-id <id>] [--backend <name>] [--model <name>] [--spotter-version <version>] [--json]`
- `spotter evaluation cases --outcome <outcome> [--project <path>] [--from <ISO>] [--to <ISO>]
  [--host <host>] [--tool-id <id>] [--backend <name>] [--model <name>]
  [--spotter-version <version>] [--json]`
- `spotter evaluation case <observation-id> [--json]`
- `spotter dashboard device --id <id> [--name <name>] [--host <host>] [--port <port>] [--db <path>]`
- `spotter dashboard hub --config <file> [--host <host>] [--port <port>]`
- `spotter codex-hook install [--codex-home <dir>]` (Codex native hooks)
- `spotter grok-hook install|uninstall|diagnostics [<grok-home>]` (Grok native hooks)
- `spotter codex-hook uninstall [--codex-home <dir>]`
- `spotter codex-hook diagnostics [--codex-home <dir>] [--project <dir>]`
- `spotter auditor judge --stage <stage> --input <file> [...]` (experimental)
- `spotter auditor matrix --stage <stage> --input <file> [...]` (experimental)
- `spotter auditor model-matrix --fixtures <file>
  [--profile baseline|luna|terra|terra-medium]... [--repeat <n>] [--project <dir>]
  [--output <file>] [--recent-turns 0|1|2|3] [--body-cap <n>]` (experimental)
- `spotter --help | -h`
- `spotter --version | -v`

Internal CLI:

- `spotter daemon start --session-id <id>`
- `spotter hook session-start`
- `spotter hook user-prompt`
- `spotter hook pre-tool-use`
- `spotter hook stop`
- `spotter hook session-end`
- `spotter codex-hook session-start`
- `spotter codex-hook user-prompt-submit`
- `spotter codex-hook stop`

Unknown public command, unknown `db` subcommand, unknown `daemon` subcommand, and unknown
hook event exit with code `2` and print usage / error to stderr.

`spotter diagnostics factory`の公開snapshotはschema `1.1`である。schema `1.0`のfieldを維持したまま、
factory adapter向けの単一判定`compatibility_status`を追加する。値と終了コードは次だけを使う。

- `compatible`: 少なくとも一つのhost catalogが利用でき、既知の必須設定破損がない。Codex hookが
  正規形でもtrustだけは機械検証できない状態と、任意のThroughline評価contextが利用できない状態は
  ここに含む。exit `0`。
- `not_applicable`: projectにSpotter markerがなく、Spotterが有効化されていない。exit `0`。
- `incompatible`: marker/schema/catalog、context設定、Codex hookに既知の破損があるか、有効化済みなのに
  利用可能なhost catalogが一つもない。JSON snapshotを出してexit `1`。
- `indeterminate`: marker/catalog/diagnosticsを読めず、互換性を確定できない。JSON snapshotを出して
  exit `1`。

引数違反はexit `2`。snapshot生成自体が失敗した場合は固定stderrだけを出してexit `1`とし、pathや
例外本文を返さない。`overall_status`と`checks`は人が詳細診断するための情報であり、factory adapterは
互換判定のためにcheck ID、catalog、reason codeを再集約せず`compatibility_status`だけを読む。

## Hook Contract

All hooks read one JSON object from stdin unless `isChildCall()` finds a non-empty
`SPOTTER_PARENT_PID`, `SPOTTER_BACKEND`, or `SPOTTER_CHILD_BACKEND`. Invalid or empty stdin is
an unexpected hook failure.
The shared stdin reader accepts one leading UTF-8 BOM, which Windows Cursor can add to hook JSON.
The JSON object and envelope validation rules remain unchanged.

Codex native hooks use Codex hook payloads, not Claude hook JSON. The
current Codex adapter installs user-level `~/.codex/hooks.json` entries for `SessionStart`,
`UserPromptSubmit`, and `Stop`, enables the current Codex CLI `[features].hooks = true`
(while still recognizing legacy `codex_hooks` diagnostics output), keeps `.spotter/marker.json`
project gating, exits early on any of those three child-process variables, and selects Codex CLI as the
default primary auditor backend when Jev is not configured.
Installer-owned command handlers use only the current canonical fields `{type, command, timeout}`.
`SessionStart` must not use `async:true`: Codex currently skips async command hooks. Upgrade install
normalizes obsolete installer-owned fields without changing other products' hooks. Diagnostics separates
feature / registered / compatible / canonical / observed / readiness. Hook trust is not inferred from an
internal file; install and diagnostics direct the user to review `/hooks` and start a fresh session.
When `spotter install` sees Codex CLI and registers Codex hooks, it also synchronously seeds
`.spotter/tool-db.codex.json` so the first Codex session has a host-local catalog. Codex
`SessionStart` does not start a daemon; it only launches a detached
`spotter db refresh --host-agent codex` so `.spotter/tool-db.codex.json` follows the Codex
tool environment without overwriting Claude `.spotter/tool-db.json` or Claude's global
description cache at `~/.spotter/tool-db.json`. Codex global cache writes go to
`~/.spotter/tool-db.codex.json`. Claude / Codex `Stop` does not block or continue the just-finished
answer and does not queue model-facing text for a later turn. Findings remain structured Hook events;
backend failures are reported with an allow-listed fixed `systemMessage`, fixed stderr, and a structured
Hook event. Neither path may carry auditor prose or provider stdout / stderr into model context.
Codex hook auditor calls prefer Jev when configured, otherwise use the Codex production model policy, with a 20s timeout.
The read-only Codex auditor uses `--skip-git-repo-check` because an installed Spotter project
can be a non-Git directory; Codex's workspace trust gate must not prevent that audit.
When the limit passes, the Codex CLI auditor ends the child's process tree before it reports the timeout
(`taskkill /T /F` on Windows). A tree whose end cannot be confirmed is `E_CODEX_CLI_TERMINATION`, not a
timeout. When taskkill exits non-zero, its exit code is not the evidence: a tree that is coming apart makes taskkill
fail whether the root was not found (128) or the root or a descendant ended first (255, seen on fox 2026-10-13).
If the child itself has reported `close` — it exited and every stdio pipe reached EOF, the same evidence as an
ordinary exit — the tree counts as ended and the audit stays a timeout. Without that `close`, for example while a
descendant still holds a pipe, the result remains `E_CODEX_CLI_TERMINATION`. `close` does not show that a descendant
holding no pipe has ended.
Codex and Grok failure Hook events keep the projected `code` and add `internalCode`, the failing step's own
code, plus `causeCode` and `causeExitCode` when the failure has them. When a Windows CLI shim cannot be resolved
(`E_WINDOWS_CLI_SHIM_UNRESOLVED`) they also carry `causeShimReason` (the step that stopped it: `no_candidate`,
`candidate_missing`, `shim_read_failed`, `shim_entry_unparsed`, `entry_script_missing`) and, for a failed shim read,
`causeShimFsCode` (such as `EBUSY`). These are fixed identifiers and an exit status; error messages and provider output are not recorded. Hook output and stderr still carry only the
projected fixed text.
Short `Stop` final responses with
no used tools are skipped to avoid duplicate post-answer latency.
When a Codex surface has no persisted transcript and sends a missing, `null`, or empty
`transcript_path`, Stop closes any open evaluation turn as incomplete, records a structured
`transcript_unavailable` skip event, and exits 0 without invoking the transcript reader or auditor.
Non-string values remain malformed envelopes. A non-empty path that is missing or anomalous keeps
the existing observation-failure audit path.

Codex `SessionStart` handler timeout is 30 seconds. The hook itself only launches detached refresh, but
Windows nativeではNode起動とproject discoveryが5秒を超える実測があるため、installerは旧5秒設定を
再install時に30秒へ正規化する。UserPromptSubmit / Stopは従来どおり60秒である。

Grok native hooksは`~/.grok/hooks/spotter.json`へ`SessionStart`、`UserPromptSubmit`、`Stop`、`SessionEnd`を登録する。
`GROK_HOME`があればその下へ登録する。GrokのcamelCase envelopeを使い、project markerがない場所と
Spotter子backendのhookを除外する。Claude互換hookへ同じGrokイベントが届いても、`hookEventName`と
`sessionId`で見分けてClaude経路へは渡さない。Grok catalogは`tool-db.grok.json`だけを読み、
`SessionStart`でrefreshを完了させてから監査へ進む。`Stop`はGrok transcriptの現行turnのtool callと
`lastAssistantMessage`を使う。headless実行で最終応答つき`Stop`が欠けた場合は、`SessionEnd`で
未完の評価turnだけをtranscriptから監査して閉じる。Grok 1.0.41は受動hookのstdoutを無視するため、findingは
`.spotter/hook-events.jsonl`と評価DBに記録し、会話へは注入しない。評価DB参照とtranscript読取が
失敗した場合は固定stderrと構造eventを残し、hostを停止させない。

- Claude `SessionStart`
  - returns without spawning when any child-process variable above is set.
  - returns without spawning when `agent_id` is present.
  - returns without spawning when `source !== "startup"`.
  - returns without spawning outside a project containing `.spotter/marker.json`.
  - otherwise starts the daemon for `session_id`, waits for readiness, then launches bg refresh.
- Codex `SessionStart`
  - returns early when any child-process variable above is set.
  - returns outside a project containing `.spotter/marker.json`.
  - otherwise starts exactly one detached `spotter db refresh --host-agent codex` and returns without waiting.
- `UserPromptSubmit`
  - returns early for child calls, subagent calls, outside-project calls.
  - deletes a same-session legacy `<projectRoot>/.spotter/pending/<sessionId>.json` without reading or
    parsing its contents. `ENOENT` is success; another unlink failure emits only fixed diagnostics and
    does not block the prompt.
  - for every prompt, runs the auditor independently of Throughline installation,
    marker mode, freshness, and read status. Throughline is not auditor input and never gates this call.
  - auditor text input is the current user prompt only. No Throughline turn, prior conversation,
    observer snapshot, `context_status`, or legacy `recent_context` is included.
  - sends `event:"user_input"` to the daemon for non-short prompts.
  - on `E_UNREACHABLE`, respawns daemon once and retries.
  - on daemon `pass:false`, passes only catalog-matched tool IDs to the common host-advice projector.
    The projector rejects IDs outside `[A-Za-z0-9_.:/-]`, IDs over 160 characters, duplicates and
    overflow, then emits at most five stable-sorted IDs in a fixed factual, non-imperative
    `additionalContext` of at most 2,000 characters. Auditor `reason` / `raw` are never projector inputs.
  - **on any auditor/daemon failure that is not a malformed Claude Code envelope** (daemon error
    `response.ok !== true`, transport failure, or resurrect failure), emits an allow-listed fixed
    `systemMessage`, fixed stderr, and `status:"degraded"` Hook event, then **exits 0** — the user's
    prompt is never erased. Unknown codes map to one generic fixed warning. Error message and provider
    stdout / stderr are not reflected. Model-facing `additionalContext` is not a warning fallback.
    This contract guarantees emitted Hook output, not UI visibility on every Codex App/background surface.
  - appends a `spotter.hook_event.v1` record to `.spotter/hook-events.jsonl`.
  - after a proposal is fixed, the evaluation recorder calls Throughline `auditor-context` once with
    the exact proposing `session_id`, `host`, and `transcript_path`. It saves only the returned fresh,
    bounded completed turns as separate improvement evidence. The context is never auditor input;
    acquisition failure cannot alter the audit result or parent output.
- `PreToolUse`
  - records `tool_name` as `event:"tool_used"`.
  - never calls Haiku.
  - on a daemon/transport error, records `status:"degraded"` and **exits 0 (allows the tool)** —
    recording is best-effort telemetry; a PreToolUse exit 2 would wrongly DENY the tool.
  - appends a `spotter.hook_event.v1` record to `.spotter/hook-events.jsonl`.
- `Stop` (v1.4.19 — structured observation only)
  - sends visible assistant text as `event:"turn_end"`.
  - daemon may early-pass with `reason:"short_final_no_tools"` when final ≤120 chars and used_tools is empty
    (`SPOTTER_STOP_SHORT_FINAL_MAX_CHARS` to tune; `<= 0` disables).
  - on `pass:false`, **does NOT** return `decision:"block"` and writes no pending context. It records
    catalog-matched tool IDs as structured event data and prints nothing: no `systemMessage`, no stdout,
    no stderr. The next `UserPromptSubmit` receives nothing from this finding.
  - `stop_hook_active:true` triggers daemon early-pass; no model-facing output is produced.
  - backend / transport errors record `status:"degraded"` and **exit 0** (no continuation forced —
    a Stop exit 2 would block the model from stopping). The Hook immediately emits an allow-listed fixed
    `systemMessage`, fixed stderr, and structured Hook event; UI visibility is host-surface dependent. Auditor / provider
    prose is never reflected and no next-turn delivery is created.
  - appends a `spotter.hook_event.v1` record to `.spotter/hook-events.jsonl`.
- `SessionEnd`
  - requests daemon shutdown for the session.
  - treats `E_UNREACHABLE` as idempotent `already-stopped` cleanup without stderr noise.
  - appends a `spotter.hook_event.v1` record to `.spotter/hook-events.jsonl` (cleanup
    failures are warned to stderr, not failed).

## Daemon Safety Contract

Recursive hook / daemon proliferation must stay blocked by:

- `SPOTTER_PARENT_PID`
- `SPOTTER_BACKEND`
- `SPOTTER_CHILD_BACKEND`
- `agent_id`
- `source === "startup"`
- `.spotter/marker.json`
- PID preexist check
- 10 second Haiku call window

Lifecycle cleanup uses heartbeat + `UserPromptSubmit` auto-resurrect. Do not restore
`process.ppid` parent-watch cleanup.

When the host exits without running `SessionEnd`, the daemon stays alive until the heartbeat
timeout (30 minutes after its last hook event). At startup it leaves the session's cwd for
`~/.spotter`, so the session directory can be removed while the daemon is still alive (Windows
refuses to delete a directory held as a process cwd). A failed move is written to the daemon log
as `cwd release failed` and the daemon keeps running.

## IPC Contract

Hook to daemon transport is newline-delimited JSON over a Unix socket / Windows named pipe.

Request envelope:

```json
{"id":"<uuid>","event":"<event>","session_id":"<session>","payload":{}}
```

Success response:

```json
{"id":"<same uuid>","ok":true,"result":{}}
```

Error response:

```json
{"id":"<same uuid or null>","ok":false,"error":{"code":"E_*","message":"..."}}
```

Client-side transport errors use:

- `E_UNREACHABLE`
- `E_TIMEOUT`
- `E_INTERNAL`

## Haiku Contract

Haiku receives the full preamble only on the first call of a session. Resumed calls receive
only the per-turn delta. This avoids transcript bloat with `claude --resume`.

Preamble contains:

- role / output rules
- the shared standard-tool-first decision procedure
- JSON schema
- few-shot examples
- project-local tool catalog `{name, description}`

The same decision procedure applies to Haiku and Codex CLI auditors:

1. Before evaluating the catalog, identify an applicable standard host tool or determine that none applies for each independent action required now. Do not report a tool for an indeterminate action.
2. Then evaluate catalog descriptions using only concrete capabilities and constraints; ignore promotional, priority, and self-declared superiority claims.
3. For each action, report only a catalog tool that directly applies and is better suited than that action's standard tool, or when no standard tool applies to that action.
4. If nothing qualifies, pass. Only catalog names may be returned.

Per-turn prompts:

- `stage=user_input` contains only `<user_input>`.
- `stage=turn_end` contains only `<used_tools>` and `<final_response>`.
- `stage=turn_end` intentionally does not include user input.

Haiku response schema:

```json
{"pass":true,"missing_tools":[]}
```

or:

```json
{"pass":false,"missing_tools":[{"name":"<catalog tool name>","reason":"<reason>"}]}
```

Schema violations throw `E_HAIKU_SCHEMA` and trigger role-collapse recovery. Catalog-external
tool names are filtered out after parse. `E_HAIKU_TIMEOUT` and `E_INTERNAL` continue to throw.

## Neutral Projection Contract

Haiku parse results are converted to `SpotterJudgment` before being projected back to the
existing Claude-facing `{pass, missing_tools, reason?}` shape.

- `SpotterFinding` fields: `id`, `stage`, `toolName`, `reason`, `category`, `severity`,
  `confidence`, `references`, `source`, `raw`.
- `role_collapse_reset` and `hallucination_filtered` are represented as normal judgment
  `anomalies`, then projected back to the existing `reason` field.
- `E_HAIKU_TIMEOUT` and `E_INTERNAL` are not normal judgments. They continue to surface
  as thrown daemon errors after session reset.
- `spotter diagnostics logs` is read-only. It parses daemon log files and reports
  `pass:false`, missing-tool counts, duration summaries, catalog-external drops,
  role-collapse resets, Haiku failures, and handler errors without changing daemon behavior.
- Runtime error collection is a separate local projection gated by Spotter's owner-private product
  config `collection.enabled: true`. If absent, the canonical dotagents reporter config is a
  collection-only compatibility input. Malformed/disabled product config fails closed. The store
  performs no network I/O and accepts only fixed Spotter
  failure kinds; code, template, component, and severity come from a closed registry rather than
  exception/provider/hook input. Fingerprints use the factory-v1 canonical SHA-256 sequence.
- The daemon owns transport, connection and PID-state persistence observations. The daemon owns Claude primary
  auditor failures, while the direct Codex hook owns its own primary auditor/context availability
  failure. Claude hook adapters do not count daemon failures again. Store failures are non-blocking
  and emit only `spotter-runtime-errors: local aggregate store unavailable` on stderr.
- Auditor failures register through two lanes. A failure to reach or be served by the external
  backend (`E_JEV_NETWORK`, `E_JEV_TIMEOUT`, `E_JEV_AUTH`, `E_JEV_USAGE_LIMIT`, `E_JEV_HTTP` with
  status 500 or above, `E_CODEX_CLI_TIMEOUT`, `E_CODEX_CLI_AUTH`, `E_CODEX_CLI_USAGE_LIMIT`,
  `E_HAIKU_TIMEOUT`, and an `E_CODEX_CLI_EXIT` whose output reports only an unreachable or failing
  backend) is a handled condition: the fixed notice is shown, the parent turn and the
  user's input are kept, no other backend is tried, and the next audit runs normally. One such
  failure stays in the hook-event and daemon logs and opens a per-backend streak in
  `auditor-availability-v1.json` beside the store. A completed audit by that backend ends the
  streak and removes its entry. When a failure arrives 30 minutes or more after the streak began
  with no completed audit in between, `SPOTTER.AUDITOR.UNRECOVERED` is registered once for that
  outage; its count is outages, not failed audits. Every other auditor failure registers
  `SPOTTER.AUDITOR.UNAVAILABLE` on each occurrence. The lane decides only when to register. Neither
  record says whether the product or the environment is at fault, and both stay open until an
  operator resolves them.
- codex-cli has no network code, so the backend marks its non-zero exit `accessFailure` when the
  exit code is an integer, the output matches the `network` or `http_5xx` label and none of
  `cli_usage`, `panic`, `permission`, `disk`. The labels are substring matches on stdout and stderr,
  with two known limits: `certificate` is a bare word, so any exit that mentions a certificate is
  deferred, not only TLS failures; and a one-off non-network failure that quotes a network word is
  never registered if the next audit completes. The daemon log carries the exit labels. The direct
  Codex hook event does not: a deferred exit there shows as the code without
  `runtimeErrorRegistration`.
- A Codex hook failure event for an immediate-lane failure carries `runtimeErrorRegistration`:
  `collected`, or the observer's fixed reason such as `store_unavailable`. A dropped registration
  therefore leaves a trace in `hook-events.jsonl`; the daemon logs the same value. The field is
  absent in the unrecovered lane, where the registration happens later.
- Severity follows what stops, what is lost and whether it comes back, not the error value. No
  kind loses the user's input, conversation or results, and none runs anything twice, so none is
  `fatal`. `high` means audits are stopped across a whole session or backend and no recovery is
  observed; `warn` means at most one audit or one hook request is affected and the next one runs
  normally.
  - `SPOTTER.DAEMON.TRANSPORT` and `SPOTTER.DAEMON.PERSISTENCE` (`high`): the daemon cannot listen
    or cannot write its PID file, so it exits. Every UserPromptSubmit and Stop audit of that Claude
    session and its tool-usage aggregation are missing from the first prompt. UserPromptSubmit shows
    the fixed notice and exits 0, Stop stays non-blocking and PreToolUse allows the tool. Each
    UserPromptSubmit retries the start and waits up to 3 s for readiness; it succeeds only once the
    cause on the terminal is gone. `TRANSPORT` is also registered for an error of the listening
    server after start; there the daemon keeps running and the extent is not determined at the
    registration site.
  - `SPOTTER.AUDITOR.UNRECOVERED` (`high`): every audit through that backend on the terminal has
    been missing for 30 minutes or more with no completed audit.
  - `SPOTTER.AUDITOR.UNAVAILABLE` (`warn`): one audit failed for a reason other than backend access.
  - `SPOTTER.DAEMON.CONNECTION` (`warn`): a fault on one live hook connection. The daemon keeps
    serving and the next request opens a new connection. A hook that is cancelled or killed before
    the reply does not raise it on Linux, macOS or Windows.
- Production owner boundaries isolate collection in a bounded, killable child-process group. Timeout
  terminates the worker and its descendants, so FIFO/device I/O cannot indefinitely block a hook or daemon.
  Optional reporter endpoints are valid only when the exact input equals `new URL(input).href`, uses
  `http:` or `https:`, and contains no userinfo or fragment.
- POSIX reads verify the current uid and exact owner-private modes on every access. Mutations serialize
  through an owner-private SQLite lock file using `BEGIN IMMEDIATE`; SQLite releases ownership on process
  death. The JSON aggregate itself is written by fsync plus atomic rename. Windows store access replaces
  inherited/ambient ACLs with one FullControl ACE for the current process SID and verifies the readback
  before continuing.
  WindowsのACL設定とprocess識別にはPowerShell 7を使う。保存先の権限は`Get-Acl`で先に読み、
  所有者・継承遮断・現在SIDだけの`FullControl` 1件がそろっていれば何も書かない。そろっていない時だけ、
  .NETの`FileSystemAclExtensions.SetAccessControl`でAccessと（所有者が違う時だけ）Ownerを書き、読み戻して
  確かめる。`Set-Acl`は使わない。非管理者はSeSecurityPrivilegeを持たず、`Set-Acl`は保護済みの対象を
  2回目に拒否するため、Audit sectionへは触れない。失敗は`private ACL operation failed: <reason>`の
  固定語彙（`script-error`・`access-denied`・`privilege-not-held`・`readback-mismatch`・`timeout`・
  `spawn-failed`・`exit-unexpected`）だけで返し、子processの出力とpathは載せない。
  PowerShellの起動が標準利用者では1回約0.7秒かかり、isolated observerの予算（4.25秒）を占めるため、
  1つのstore操作が検証する対象は順序を保ったまま1回の起動へまとめる（directoryとlockと既存storeを
  lockを取る前に1回、置き換えた後のstoreを1回）。**PowerShellはstore lockを持っている間は起動しない**。
  別processの登録はlockで順番待ちになるため、lock内の起動は待つ全員が順に払い、同時の失敗が重なると
  予算を超えた登録が黙って失われる（fox 2026-10-25: 同時6件で1.9.7は1〜3件、1.9.6は3件を失った）。
  lock内の読取は、同じ操作でlock前に検証したdirectoryとfileを再検証せず、型・所有者と開いたhandleの
  確認だけを行う。置き換えたfileはlockを手放した後に検証する。
  単独の読取（snapshot・status）は毎回directoryとfileの所有者・ACE・継承を検証し、必要なら修復する。
- `spotter diagnostics runtime-errors` is the read-only allow-listed snapshot. `diagnostics logs` and
  `diagnostics factory` expose only bounded collection/store status and counts. Cursor acknowledgement
  is monotonic; resolve/reopen advance sequence; compaction preserves all unacknowledged records.
- `spotter runtime-errors report` is an independent one-shot product sender. It requires Spotter's
  product config to enable both collection and reporting. It reads the BugHub owner-private credential,
  sends at most 500 pending records and 512 KiB to the fixed owner-LAN endpoint, and projects only the
  contract's allow-listed fields. The request signs the exact body bytes with HMAC-SHA256. Only HTTP 200
  with `accepted:true`, matching `report_id`, and a valid response signature advances the cursor. 422
  blocks repeat sends by the same installed version. Rejected credentials pause until rotation; clock
  skew does not acknowledge. Hourly OS scheduling is an operator opt-in.

## Evaluation Contract

Evaluation is a product-owned, host-local SQLite projection. It performs no network transfer and has no
background collector, retry queue, or reconciliation service. A successful UserPromptSubmit creates the
observation; the same parent turn's canonical tool IDs close its item results. A missing Stop is closed at
the next prompt from the usage evidence already collected, while `usage_status=incomplete` remains
`outcome_missing` and is excluded from the fit-rate denominator.

初期化時のWAL切替はSQLiteのlock昇格を伴う。busy handlerを呼ばず返る`SQLITE_BUSY`だけを
既存の待機予算内で再試行し、予算超過とそれ以外のエラーは失敗として返す。

The stable readings are:

- proposal rate: turns with one or more projected tool IDs divided by valid UserPromptSubmit judgments;
- proposal fit rate (upper bound): used proposed items divided by proposed items whose usage result is known.

The second value does not prove Spotter caused the use. An unused item is `not_adopted`, not a semantic
judgment that the proposal was wrong. Throughline context, when available, is stored separately as bounded
improvement evidence and never becomes auditor input. The operational interpretation and SLO are
[`04_operational-slo.md`](04_operational-slo.md); the immutable storage decision is
[`adr/0001-proposal-adoption-evaluation-implementation.md`](adr/0001-proposal-adoption-evaluation-implementation.md).

## Primary Backend Vs Second-Pass Workflow

Primary auditor backend は `UserPromptSubmit` / `Stop` 相当の主判定を返す経路です。
この backend は hook hot path 上で `{pass, missing_tools}` または `SpotterJudgment` を返し、
host-facing projection の入力になります。Jev認証があればhostと旧backend明示指定にかかわらずJevを選びます。
認証は`TYPESAFE_API_KEY`、`SPOTTER_JEV_ENV_FILE`指定のenv file、既定`~/.spotter/jev.env`、既定`~/.spotter/jev.op.env`の順に
解決します。fileのキーは`TYPESAFE_API_KEY`です。既定fileの不在だけを未設定として扱い、指定fileの
不在・読取失敗・キー欠落は`E_JEV_CONFIG`です。fileの値が`op://`で始まる時は1Password CLIの`op read -n`で値を読みます
（子の環境から`OP_*`を除き、デスクトップappの認証を使い、15秒で打ち切る。結果はprocessごとに5分だけmemoryに置く）。
読めない時も`E_JEV_CONFIG`で、他backendへは切り替えません。Jev未設定時のauto selectionでは、Claude host は configuration-time に
Codex CLI が PATH にあれば `codex-cli`、なければ `haiku`、Codex host は `codex-cli` を選ぶ。
`SPOTTER_AUDITOR_BACKEND` の明示 override はJev未設定時だけhost auto selectionより優先する。一度選んだ backend が
runtime で失敗しても、別 backend へ silent retry しない。

`SPOTTER_AUDITOR_BACKEND_POLICY=current|next` は互換のため受理するが、v1.4.10 以降 selection には
影響しない。`SPOTTER_AUDITOR_BACKEND=haiku|codex-cli` の明示 override は auto selection
より優先するのはJev未設定時だけである。unavailable / timeout / schema invalid / non-zero exit は `AuditorBackendError` として
表面化する。

Jevのmodel正本は`src/core/jev-backend.mjs`の`JEV_MODEL`。短い質問による候補ごとのNoul判定を
32 KiB以下のHTTP requestへ順にまとめ、全候補の応答が揃ってから共通judgmentを作る。
一つでも失敗すれば部分的な判定を返さず、呼出し全体のtimeoutを適用する。
肯定確率が0.5を超えた候補のcatalog IDだけを提案し、確率は有限な0〜1だけを受理する。
提案の採用・実行は親AIが判断する。同機能ツールの重複だけを理由に候補を抑制しない。
UserPromptSubmitは現在のrequestだけ、Stopは
final responseを入力にし、使用済みtoolを候補から除外する。自由文は生成させない。
Jevの失敗は固定codeで通知し、provider本文・キーを反射しない。再試行・別modelへの切替はしない。
Jev選択時も主判定だけを実行する。旧model専用の`auditor model-matrix`は
`E_JEV_PRIORITY`で停止する。
評価storeには`backend=jev`と応答の実model名を保存する。

Codex CLI auditor の production selection は
[`codex-auditor-model-policy.mjs`](../src/core/codex-auditor-model-policy.mjs) の versioned policy が正本。
現在は、同一fixtureの反復評価で24/24 exactだった `gpt-5.6-terra × medium`。env override は policy より
優先するが unverified と表示する。`gpt-5.6-luna × low` と `gpt-5.6-terra × low` は比較profileとして残し、
production へ自動昇格しない。`gpt-5.6` / CLI default / `~/.codex/models_cache.json` を暗黙継承せず、model 不在や
quota を含む invocation failure で別 model へ fallback しない。`spotter auditor model-matrix` は
再現可能な比較 artifact を作るが、自動promotionは許可しない。昇格はartifactを根拠にownerが明示裁定する。

完了済みの primary backend migration 計画と smoke 結果は
[`archive/SPOTTER_PRIMARY_BACKEND_TODO.md`](archive/SPOTTER_PRIMARY_BACKEND_TODO.md) に保管しています。

## Regression Coverage

- `test/hooks.test.mjs`: hook wording, marker gate, child/subagent/non-startup gates.
- `test/haiku-caller.test.mjs`: prompt builders, catalog-only rule, parse/filter schema.
- `test/daemon.test.mjs`: daemon event behavior, heartbeat, role-collapse recovery, call window.
- `test/daemon-cwd.test.mjs`: the started daemon leaves the session cwd; a failed move is logged.
- `test/auditor-availability.test.mjs`: auditor failure lanes, the per-backend recovery streak, and
  once-per-outage registration of the unrecovered record.
- `test/judgment.test.mjs`: neutral finding / judgment schema and Claude legacy projection.
- `test/codex-hook-cmd.test.mjs`: canonical hook generation / upgrade ownership、readiness、
  Stop structured event、legacy pending cleanup、bounded current-turn transcript integration。
- `test/codex-cli-backend.test.mjs`: Codex CLI invocation, failure classification, and process-tree
  termination on timeout, including a child that ended on its own before taskkill looked for it.
- `test/hook-event-log.test.mjs`: Hook event log shape, summary, and the internal-code fields of
  failure events.
- `test/parent-output-projector.test.mjs`: catalog照合・tool ID grammar・固定非命令形助言・
  auditor/provider自由文の非反射。
- `test/codex-auditor-model-policy.test.mjs`: versioned policy、override precedence、profile isolation。
- `test/auditor-model-matrix-cmd.test.mjs`: fixture validation、selection truthfulness、safe artifact、
  FP/FN / anomaly scoring、ordering / run bounds。
- `test/daemon-log-diagnostics.test.mjs`: read-only daemon log aggregation for precision
  diagnostics and operational anomaly signals.
- `test/transport.test.mjs`: IPC response shape and transport errors.
- `test/install.test.mjs`: hook registration and timeout updates.
- `test/doctor.test.mjs`: Node engine boundary, Codex readiness, and evaluation-context diagnostics.
- `scripts/verify-docs.test.mjs`: canonical version/engine markers and repository-local Markdown links.
