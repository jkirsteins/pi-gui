---
id: TASK-91
title: Gate progress, cancel and timeouts for set_stage
status: To Do
assignee: []
created_date: '2026-12-06T15:17:25Z'
updated_date: '2026-12-13T17:17:30Z'
labels:
  - lifecycle
  - gates
  - desktop
dependencies: []
references:
  - plugins/lifecycle/src/exec.ts
  - plugins/lifecycle/src/gates.ts
  - plugins/lifecycle/src/gate-agent.ts
  - plugins/lifecycle/extensions/lifecycle.ts
  - packages/pi-sdk-driver/src/session-supervisor.ts
  - apps/desktop/electron/conversation/app-store-timeline.ts
parent_task_id: TASK-305
priority: medium
type: bug
ordinal: 94000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
## Problem

A lead thread showed `set_stage: pr` as "running" for a long time with no child threads active, so it looked hung. The thread that hit it was task "MCP sign-in UI" (change `mcp-sign-in-ui`, worktree `this-doesn-t-appea-2ddf33`).

## What was actually happening

It was not hung. It was slow and gave no sign of progress:

- `buildToPr` (plugins/lifecycle/src/gates.ts) runs every scenario's `Verified by` command again, one after another, each with a 30 minute timeout. It only skips commands that are exactly the same.
- That change had 11 different commands: 10 x `pnpm --dir apps/desktop run test:core:mcp-sign-in -g "<name>"` and 1 x `test:prod:packaged-mcp-status`. Each `test:core:mcp-sign-in` call runs `pnpm build` (build:deps, notification helper, electron-vite) before Playwright. The last one runs `package:dir` (full build, electron-builder, codesign) before its Playwright test. At the time of the investigation it was on the last command, in codesign.
- The lead had just run `check_gate pr`, which runs the same checks, so the full suite ran twice in a row.
- After the script checks, `set_stage` makes one more LLM call ("scope" check, `gateAgent` in plugins/lifecycle/extensions/lifecycle.ts) with no timeout and no abort signal.

## Findings checked during the investigation (with spikes in /tmp/pgkill-spike)

1. **No progress is shown.** `set_stage` ignores `onUpdate`. And even if it called it, the desktop app would show nothing: pi sends `tool_execution_update` with `partialResult` as an object (`{content, details}`, see pi-agent-core `emitToolExecutionUpdate`). `packages/pi-sdk-driver/src/session-supervisor.ts` (around line 3110) only forwards `partialResult` when it is a string or a number, so object updates are dropped for **every** tool, not only gates. `apps/desktop/electron/conversation/app-store-timeline.ts` already handles `toolUpdated` (text or progress) once it arrives.
2. **Stop cannot end a gate run.** `set_stage`/`check_gate` take `signal` but do not pass it to `nodeExec`, `buildToPr` or `gateAgent`. `nodeExec` (plugins/lifecycle/src/exec.ts) uses `execFile`.
3. **A timeout or kill can still hang forever.** Killing only the `bash -lc` process leaves its children (pnpm, playwright, electron) alive. They keep the output pipe open, so the `execFile` callback never fires. Spike: `execFile("bash", ["-lc", "sleep 300 & sleep 300"])` plus `child.kill()` was still waiting after 4s.
4. **`execFile` ignores `detached: true`** on this machine (Node 26.4): the child stays in the parent's process group, so `process.kill(-pid)` fails with ESRCH. `spawn(..., { detached: true })` does create a new group. Spike: `spawn` + `process.kill(-child.pid, "SIGTERM")` closed the call in about 507ms and left no processes behind.
5. `ctx.modelRegistry.complete(model, context, options)` accepts `options.signal` (pi-ai `ProviderRequestOptions.signal`), so the scope and design LLM checks can be cancelled and given a time limit.

## Decisions already made with the user

- Fix progress, cancel and timeouts together in one change.
- Fix the driver for all tools, so every tool card (for example bash) shows live progress, not only gates.
- Not in scope (it was offered as a separate option and not chosen): skipping the re-run of checks right after `check_gate`.

## Suggested approach

- `nodeExec`: switch to `spawn` with `detached: true`, take an optional `signal`, and on timeout or abort kill the whole process group (`process.kill(-pid, "SIGTERM")`, then SIGKILL after a short wait). Report the exit as a failure that says it was timed out or stopped.
- Thread `signal` and an `onProgress` callback through `scriptGate` / `buildToPr` / `gateAgent`. `set_stage` and `check_gate` call `onUpdate` with text like `Check 3 of 11: <command>` and `Independent scope check`.
- `gateAgent`: pass `signal` together with a timeout (for example `AbortSignal.any([signal, AbortSignal.timeout(...)])`). A timeout or abort gives a failing verdict, never a pass.
- pi-sdk-driver: when `partialResult` is an object, take the text from `partialResult.content` (the text parts) and forward it as `toolUpdated.text`.

Picking this up means starting an OpenSpec change (the name `gate-progress-and-cancel` was reserved for it, but no change folder was created). Every scenario needs a `Verified by` command, e.g. node tests in `plugins/lifecycle/test/` (exec.test.ts, gates.test.ts), `packages/pi-sdk-driver/test/`, and a desktop core spec for the tool card.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 While set_stage or check_gate runs a gate, the tool card in the desktop app shows which check is running, as 'Check N of M: <command>', and updates when the next check starts
- [ ] #2 While the independent design or scope LLM check runs, the tool card says so
- [ ] #3 pi-sdk-driver forwards a tool_execution_update whose partialResult is an object with text content as toolUpdated text, so any tool's card (for example bash) shows live progress
- [ ] #4 Pressing Stop during a gate ends the set_stage or check_gate call within a few seconds and leaves no child processes running (pnpm, playwright, electron, codesign)
- [ ] #5 A Verified by command that runs past its timeout is killed with its whole process group and reported as a failing check that says it timed out; the gate does not hang even if the command started background children
- [ ] #6 nodeExec kills the process group on abort or timeout (spawn with detached), proven by a test where a command starts a background child that holds stdout open
- [ ] #7 The independent design and scope LLM checks honour the abort signal and have a time limit; a timeout or abort gives a failing verdict, never a pass
- [ ] #8 A stopped or timed-out gate never changes the stage, and the result tells the lead the stage stays where it was
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Merged into this task in the 2026-12-13 backlog trim (the merged tasks are archived; their full text follows so nothing is lost):

### TASK-241: Keep a failing gate check's test artifacts so the cause can be found
Why: the build -> pr gate runs every scenario's Verified by command one after another. When a check fails, the evidence it left (for example a Playwright trace under apps/desktop/test-results) is often wiped by the next command, because Playwright clears its output folder at the start of every run. Seen 2026-12-08 in TASK-147 (PR #49): a core scenario failed in the gate run, its trace.zip path was printed, but the file was gone before the implementer could read it, and the failure never reproduced. The fix had to be found by reading code, with no proof it was the cause.

The lifecycle plugin must stay generic: it must not know about Playwright or pi-gui folder names. A project could name its artifact folders, or the gate could snapshot files a failing command reported or changed.

Acceptance criteria of TASK-241:
- [ ] #1 After a gate run in which a check fails, the artifacts that check produced are still available, and the gate output says where
- [ ] #2 Later checks in the same gate run cannot delete or overwrite a failed check's kept artifacts
- [ ] #3 The lifecycle plugin contains nothing specific to one test runner or to pi-gui; what to keep is configured by the project or found generically
- [ ] #4 Kept artifacts do not pile up without bound across gate runs
<!-- SECTION:NOTES:END -->
