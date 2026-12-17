## Context

The check ledger (`plugins/lifecycle/src/ledger.ts`, stored in `.pi-gui/bundled-plugins/lifecycle/checks.json`) holds runs as `{ command, exitCode, tree }`. `codeState` gives the HEAD tree only when the worktree is clean, untracked files included. `passedOnSameCode` lets a gate skip a command that passed on the same tree, or on a tree that differs only under `openspec/`. Only `runChecks` in `src/gates.ts` reads and writes the ledger. Workers run checks with bash, so nothing they run is recorded, and their runs have no time limit. Gates use `CHECK_TIMEOUT_MS` (30 minutes).

Worker threads run in the same worktree as the lead, so they share the ledger file.

## Goals / Non-Goals

Goals: a worker's run of a scenario check or a named suite counts for the gates and for later worker requests, on the same code only. Worker runs through the mechanism get the gate's time limit.

Non-goals: gates re-running only checks whose inputs changed (TASK-431.3), role prompt wording about extra runs and flaky tests (TASK-431.2), CI-based skipping (TASK-431.4), cost labels (TASK-431.5), run durations (user decision).

## Spikes

1. Today a failing run does not stop an older pass. Spike in `/tmp/spike-ledger-*`: a git repo, a pass recorded on tree T1, then a failure recorded on tree T2 that differs from T1 only under `openspec/`. `passedOnSameCode(root, "c", T2)` returned `true`. So acceptance criterion 3 needs a ledger change, not only a new caller.
2. The ledger file does not dirty the tree. In the same spike, `codeState` returned a tree with `checks.json` present, because `keepOutOfGit` excludes the task folder. So `run_check` can record and then read clean state.
3. Hooking bash instead of a tool. The pi extension docs (`extensions.md`, "tool_call" and "tool_result") say `tool_call` can block or change the input, and `tool_result` can change the result. A blocked call ends as an error result. The bash tool reports output text, not a structured exit code. Worker commands are often wrapped (`cd x && ...`, `| tail`), so they rarely equal a scenario's command exactly.

## Decisions

### A dedicated tool, not recording bash runs

`run_check` is a lifecycle tool with one parameter `command`. Reasons, from spike 3:
- It sets its own time limit and kill behaviour (`nodeExec` with `CHECK_TIMEOUT_MS` and process-group kill), the same as gates.
- It can return a recorded pass as a normal result. A bash hook could only block the call, which shows as an error.
- It knows the exit code and the tree before and after the run.
- The exact-command rule is explicit: the tool refuses other commands, so there is no fuzzy matching of bash text.

Every role can call it. No role guard was asked for.

### One shared run function

Move the per-command body of `runChecks` into an exported function in `src/gates.ts`:

```ts
export interface CheckOutcome { result: ExecResult; reused: boolean; recorded: boolean }
export async function runRecordedCheck(root: string, command: string, exec: Exec, run?: GateRun): Promise<CheckOutcome>
```

It reads `codeState`. When clean and `passedOnSameCode` is true it returns `{ code: 0 }` with `reused: true` and runs nothing. Otherwise it runs `bash -lc <command>` with `timeoutMs: CHECK_TIMEOUT_MS` and the signal. A stopped run (`killed === "abort"` or the signal aborted) is not recorded and no git command runs after it, as today. Otherwise, when the code was clean before and the tree is the same after, it records the run. `runChecks` and `run_check` both call it. Gate behaviour does not change.

### The newest run on the same code decides

`passedOnSameCode` walks the runs of the command from newest to oldest. The first run whose tree equals the given tree, or differs only under `openspec/`, decides: passed when its exit code is 0. No such run means not passed. `recordRun` already removes an older run with the same command and tree and appends the new one, so file order is run order.

### Suites live in openspec/lifecycle.json

`openspec/lifecycle.json` already holds `base`. Add an optional `suites: string[]`. A pure reader `suitesFromLifecycle(raw)` next to `baseFromLifecycle` in `src/state.ts`, plus `readSuites(root)`. Non-string or blank entries are dropped. Entries are used as written, without trimming, because a command must match exactly.

pi-gui's file gets `"suites": ["pnpm check", "pnpm test:desktop-unit", "pnpm e2e"]`. This is project configuration, not plugin code.

### Accepted commands

In a Spec task: the scenario check commands of the change in the task state, plus the suites. `run_check` gets them from the same reader the gates use: `parseChange(findChangeDir(...))` and each scenario's `verifiedBy` field today (`findChangeDir`, so an archived change still works). It never parses spec text itself, so it follows any change to where the check commands live. In a Plan task: the suites only. A command outside this set is refused with a reply that lists the accepted commands and says to use bash for anything else. Nothing runs and nothing is recorded.

### Replies

- Reused: the command passed on this code before; it did not run.
- Passed or failed: the result, the exit code and the last 15 output lines, as gates show them. Then whether it was recorded, and if not, why (uncommitted changes, or the code changed during the run).
- Timeout: the command failed because it timed out after `CHECK_TIMEOUT_MS / 60000` minutes and was killed.
- Stopped: the run was stopped and nothing was recorded.

### Prompts

One line in `prompts/implementer.md` and one in `prompts/babysitter.md`: run scenario checks and the suites named in `openspec/lifecycle.json` with the `run_check` tool, not bash, so gates and later runs reuse a pass on the same code. No other prompt wording changes; that is TASK-431.2.

### Interaction with TASK-305.16

TASK-305.16 (change `move-scenario-checks-to-tasks`, in progress) moves scenario check commands out of the specs into a mapping in the change's `tasks.md`. This change takes the commands only from the shared reader the gates use, so `run_check` follows that move without its own change. Both changes touch `runChecks` in `src/gates.ts`, so a small merge conflict there is possible. The scenarios below still carry their check lines because today's design gate requires them.

## Review bar

The scenario checks prove, with real git repositories and real commands: recording only on clean, committed, unchanged code; refusing other commands; gate skips after a worker pass; reuse of a recorded pass for suites and scenario checks; that a failing run stops older passes on the same code; the time limit value and the timeout reply; that the plugin source names no pi-gui suite, path or CI file; that the implementer and babysitter prompts name `run_check`; and that the plugin reads pi-gui's three suites from its `openspec/lifecycle.json`.

They leave out, as accepted risk:
- Whether workers actually call `run_check` instead of bash. The test checks only that the prompts name it.
- The exact wording of replies beyond the phrases the scenarios name.
- A real 30-minute timeout. The test uses an exec stand-in that reports a timeout; the kill path is already covered by `exec.test.ts`.
- Two threads writing the ledger at the same moment.
- The grep check of genericity finds only the listed names, not every possible pi-gui-specific string.

## Risks / Trade-offs

- Workers may keep using bash out of habit. Then nothing is gained, but nothing breaks.
- A suite that depends on files outside the worktree (caches, simulators) can pass on the same tree and fail later. The ledger treats the tree as the whole input, as gates already do.
- Concurrent ledger writes could drop one run. Losing a record only causes one extra run later, never a false skip, except when a lost failure leaves an older pass. This is rare and accepted.
