## Why

After TASK-147 moved pi into runtime utility processes, most main-process stall time in lag recordings is "(untagged)". Without tags nobody can say what remains in main or what to fix next. Two likely sources have no tag today: messages from the runtime processes and garbage collection. This change is backlog task TASK-278 (epic TASK-281).

## What Changes

- Main times every message from a runtime process as a section `runtime.receive:<kind>`. It also times the delivery of each runtime session event to its listeners as `runtime.receive:event:<type>`.
- Main records each garbage collection pause as a span `gc:<kind>`. Each main summary carries the pause count, total and longest pause.
- The lag report shows a garbage collection line for main, for one recording and for several runs.
- The design records what main time stays untagged in the scripted lag workload and why: harness teardown, thread-title generation after an await, and native thread-start work. It also records why async hooks were rejected. Follow-ups are TASK-281.34 (move thread-title generation out of Electron main) and a note on TASK-281.3 (stop counting stalls after the workload's last phase). See `design.md` "What stays untagged".

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `lag-probe`: adds runtime message sections, garbage collection recording and the report's garbage collection line.

## Impact

- `apps/desktop/electron/runtime/spawn-runtime.ts`, `apps/desktop/electron/runtime/runtime-families.ts`: sections around runtime message receive and event delivery.
- `apps/desktop/electron/diagnostics/lag-probe-core.ts`, `lag-probe-format.ts`, `lag-probe.ts`: garbage collection spans and summary field.
- `apps/desktop/electron/diagnostics/lag-report.ts`: the garbage collection line.
- No change in `packages/pi-sdk-driver`. Probe overhead stays within the 1% budget.
