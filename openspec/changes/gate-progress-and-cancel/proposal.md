## Why

A lead's `set_stage pr` showed "running" for a long time with no sign of progress, so it looked hung. It was slow, not hung. The gate into pr runs every scenario's `Verified by` command one after another, each with a 30 minute timeout, and then an independent scope check by a model, with no time limit. The tool card shows nothing while this runs. Stop does not end the call. A check command that times out leaves its child processes running.

## What Changes

- `set_stage` and `check_gate` report each gate step as it starts. Before each check command the tool card shows `Check N of M: <command>`. Before the independent design or scope check it shows `Independent design check` or `Independent scope check`.
- Every tool card in the desktop app shows live progress. The driver forwards a tool update whose `partialResult` is an object with text content. A running tool card shows the last non-empty line of the latest update. For bash this is the latest output line.
- Stop ends a running `set_stage` or `check_gate` call within a few seconds. The running check command is killed with its whole process group, no further check runs, and the stage does not change. The reply says the run was stopped and the stage stays where it was.
- A check command that runs past its timeout is killed with its whole process group. The gate reports it as a failing check that says it timed out. The gate does not hang when the command started background children.
- The independent design and scope checks stop when the call is stopped and have a time limit of 10 minutes. A timeout or a stop gives a failing verdict, never a pass.

Out of scope: skipping the re-run of checks right after `check_gate`. Keeping a failed check's test artifacts (TASK-305.17). Progress and Stop for `amend_contract`.

## Capabilities

### New Capabilities

- `gate-runs`: how a lifecycle gate run reports its progress, stops, and times out.
- `tool-progress`: a running tool's progress text reaches its tool card in the desktop app.

### Modified Capabilities

None.

## Impact

- `plugins/lifecycle/src/exec.ts`: `nodeExec` spawns in its own process group and kills the group on timeout or abort.
- `plugins/lifecycle/src/gates.ts`: `runChecks`, `buildToPr` and `monitorEntry` take a signal and a progress callback.
- `plugins/lifecycle/src/gate-agent.ts`: `runGateCheck` takes a signal and a time limit.
- `plugins/lifecycle/extensions/lifecycle.ts`: `set_stage` and `check_gate` pass their signal and `onUpdate` through.
- `packages/pi-sdk-driver/src/session-supervisor.ts`: object updates become `toolUpdated` text.
- `apps/desktop/electron/conversation/app-store-timeline.ts` and `apps/desktop/src/features/conversation/timeline-item.tsx`: a running tool card shows its latest progress line.
- The lifecycle plugin stays generic. Nothing in it is specific to pi-gui, Playwright or one CI.
