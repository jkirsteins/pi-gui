---
id: TASK-91
title: Gate progress, cancel and timeouts for set_stage
status: Done
assignee: []
created_date: '2026-12-06T15:17:25Z'
updated_date: '2026-12-15T17:50:40Z'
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
OpenSpec change: gate-progress-and-cancel (Spec task, started 2026-12-15).

Scope: progress, cancel and timeouts only. The TASK-241 text (keep a failing gate check's test artifacts) that the 2026-12-13 trim merged here was split out on 2026-12-15, by the user's decision, into TASK-305.17 with its full text and acceptance criteria.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in PR #154 (change gate-progress-and-cancel). set_stage and check_gate report live progress ("Check N of M: <command>", "Independent design/scope check"). nodeExec runs commands in their own process group and kills the whole group on timeout or Stop (SIGTERM, SIGKILL if anything is left). The independent LLM checks honour Stop and have a 10 minute limit; a timeout or Stop fails them. A stopped or timed-out gate keeps the stage. pi-sdk-driver forwards object partialResult text, and the desktop shows a running tool card's latest output line. Artifact keeping split into TASK-305.17.
<!-- SECTION:FINAL_SUMMARY:END -->
