## Context

See proposal.md for why. The code this change touches, as it is today:

- `plugins/lifecycle/src/ledger.ts`: `CheckRun { command, exitCode, tree }`. `recordRun` drops the old run with the same command and tree and appends the new one, so the file is in time order. `codeState` gives the tree of `HEAD` only when the worktree is clean. `passedOnSameCode` treats trees that differ only under `openspec/` as the same code.
- `plugins/lifecycle/src/gates.ts`: `runChecks` records a run only when the worktree was clean before and after the check, so every recorded tree is a `HEAD` tree.
- `plugins/lifecycle/src/state.ts`: `readState` copies only known fields, so new fields need parsing there.
- `plugins/lifecycle/src/dock.ts`: one status line per session, warning first, then the stage text. Not changed.
- `plugins/lifecycle/extensions/lifecycle.ts`: `showStatus` and `showStage` set the stage text. `before_agent_start` and `setStage` call `showStage`. The initial discuss state is written in the role assignment path (`writeState(p.checkout.root, { stage: "discuss", ... })`). `setStage` writes the new stage with `writeState(root, { ...next, stage: target })`. All other `writeState` calls spread the latest state, so they keep new fields.

## Goals / Non-Goals

Goals: everything in proposal.md.

Non-goals: recording worker check runs (TASK-431.1); roll-up to the sidebar, lead row or epic panel (TASK-435.2); the "what it is doing now" line (TASK-435.3); other loop heuristics; any notification, ping or automatic action; progress for Plan tasks beyond time, commits and gate tries (a Plan task has no scenarios).

## Spikes

All spikes ran on 2026-12-17 in `/tmp/spike-progress-*`, outside the worktree, with Node v26.4.0 and git on macOS.

| #   | Spike                                                                                                                                      | Result                                                                                                                                                                                                                                   |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | In a repo with an uncommitted change, `git rev-parse HEAD^{tree}`                                                                          | Prints the tree of the last commit. Uncommitted changes do not affect it. So "current code" can be read on a dirty worktree.                                                                                                             |
| 2   | Two commits that differ only in `openspec/x`, then `git diff --quiet T1 T2 -- . ':(exclude)openspec'`                                      | Exit 0. The existing `passedOnSameCode` rule works on trees and can be reused.                                                                                                                                                           |
| 3   | `git log -1 --format=%ct HEAD` and `git rev-parse HEAD^{tree}` in this worktree, 3 runs                                                    | 0.19 s to 0.48 s each in this large repository. Cheap once a minute, but a tree diff per ledger run each minute would add up. So tree comparisons are cached in memory (trees never change).                                             |
| 4   | `node:test` `mock.timers.enable({ apis: ["setInterval", "Date"] })`, `setInterval` 60000, `tick(60000)` twice, `clearInterval`, tick again | The callback ran twice, `Date.now()` moved with the ticks, and no call after `clearInterval`. Tests can drive the minute refresh without waiting.                                                                                        |
| 5   | Read pi-coding-agent `docs/extensions.md` on session events                                                                                | Extensions must not start timers in the factory. They start them in `session_start` or later and close them in an idempotent `session_shutdown` handler. A captured `ctx` is stale after replacement, which `session_shutdown` precedes. |

## Decisions

1. **New state fields.** `TaskState.stageEnteredAt?: number` (epoch ms) and `TaskState.gateTries?: number[]` (epoch ms, one per try). One array gives both the count and the newest try, so no second field is needed. `readState` keeps `stageEnteredAt` when it is a finite number, and `gateTries` when it is an array of finite numbers.
2. **Where they are written.** The initial discuss state gets `stageEnteredAt: Date.now()`. In `setStage`, when `target !== current.stage`, the final write is `{ ...next, stage: target, stageEnteredAt: Date.now() }` without `gateTries`. When the stage does not change (done to done), the write keeps `gateTries` and `stageEnteredAt` from the latest state. In the `if (forward)` block, right after `scriptGate` returns and the signal is not aborted, the plugin reads the latest state and writes it back with `Date.now()` appended to `gateTries`. This counts a try whether or not a script gate exists for the step and whether it passes. `check_gate` is a preview and adds nothing. The concurrency check in `setStage` does not compare `gateTries`, so the write does not trip it.
3. **Ledger time.** `CheckRun.at?: number`. `runChecks` passes `at: Date.now()` to `recordRun` after the check ends. `readLedger` keeps `at` when it is a finite number and still accepts runs without it. Old runs count for results; only their age is unknown.
4. **Current code.** `git rev-parse HEAD^{tree}`, also on a dirty worktree. Workers commit after each passing scenario, and the gate records runs only on clean code, so recorded trees are `HEAD` trees. A run counts when its tree equals the current tree, or when `git diff --quiet <run tree> <current tree> -- . ':(exclude)openspec'` exits 0. This is the rule of `passedOnSameCode`. The result per tree pair is cached in a module-level `Map`.
5. **Last commit.** `git log -1 --format=%ct HEAD`, in seconds. On failure the part is left out.
6. **Module shape.** `src/progress.ts` exports:
   - `formatDuration(ms: number): string`
   - `interface ProgressFacts { stageEnteredAt?: number; gateTries: number[]; lastCommitAt?: number; scenarios?: { passing: number; total: number; unchecked: number; newestAt?: number; known: boolean }; repeatFailures: { name: string; trees: number }[]; newestRunAt?: number }`
   - `readProgressFacts(root: string, state: TaskState, exec: Exec): Promise<ProgressFacts>`: the only part that reads files and runs `git`.
   - `progressLine(state: TaskState, facts: ProgressFacts, now: number): string`: pure.
     Splitting reading from formatting keeps the format tests exact and fast.
7. **Repeat failure.** For each distinct check command of the change, in scenario order: take its ledger runs in file order, keep those after its last pass, count the distinct trees of the failures. 3 or more qualifies. Distinct trees are compared as raw tree ids, with no `openspec/` rule: a code version is a tree.
8. **Refresh.** `PROGRESS_REFRESH_MS = 60000`, exported from `progress.ts`. In `lifecycle.ts`, `showStage(ctx, stage)` sets `Stage: <label>` at once as today, then calls `refreshProgress(ctx)`. `refreshProgress` is async and fire-and-forget: it returns without effect unless the place is active, there is no setup failure and the UI exists; it reads the latest state, builds the line, and sets it through `showStatus`. Errors are caught and dropped, so a refresh never fails a run. `showStage` also starts the timer once per session (`progressTimer ??= setInterval(...)`, with `unref()` so it never keeps a process alive). `session_shutdown` clears it and sets it to `undefined`. `check_gate` calls `refreshProgress` before it returns; `setStage` already calls `showStage` after a stage change, and calls `refreshProgress` on its other return paths after a gate ran.
9. **No prompt cost.** The progress line goes only to `ctx.ui.setStatus`. `currentTaskStateBlock` and the system prompt are not touched.
10. **Line length.** The line has at most 6 short parts. The repeat-failure part names one scenario and a count of others, so it stays one line.

## Risks / Trade-offs

- Until TASK-431.1 lands, only gate runs are in the ledger. The scenarios part can say "not known yet" for most of a long build. The age shown makes the staleness visible. Accepted by the user.
- "Gate tries" counts `set_stage` calls only. A worker that loops on `check_gate` shows no tries. The repeat-failure signal and quiet time cover part of this.
- The last commit of a new task is the base branch's last commit, which can be days old. It is still a true fact.
- Every open lifecycle thread runs 2 to 3 cheap `git` commands a minute, plus one cached tree diff per new tree pair.

## Review bar

The scenario checks prove: the state and ledger fields and their reset on a stage change; the exact text of the progress line for given facts, including durations; which ledger runs count as the current code; the repeat-failure rule; that the status line refreshes on the timer and after a gate, keeps the usage warning first, and stops at `session_shutdown`; that refreshing runs no check command, calls no model, sends no message and puts nothing into a prompt.

They leave out, as an accepted risk: how pi-gui renders a long status line (wrapping, truncation) on the real Electron surface; behaviour of the timer under a real pi session replacement (the tests call the handler directly); the exact `git` cost on other machines.
