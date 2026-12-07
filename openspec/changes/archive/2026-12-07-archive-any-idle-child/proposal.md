## Why

A task lead tried to archive a reviewer child thread whose last run had failed. `archive_child_threads` refused with "Child thread's last run failed", so the lead had to ask the user to archive it from the sidebar. The tool also refuses children whose last run was stopped or ended without a reply, unless the parent stopped them first with `stop_child_thread`. Once a child is idle, how its last run ended says nothing about whether it is safe to archive: nothing in it is running or waiting, and its history is kept and can be restored. The refusal only pushes work back to the user.

## What Changes

- `archive_child_threads` archives any idle direct child of the caller, whatever its last run outcome: completed, failed, stopped or incomplete.
- It still refuses: a running child, a child with queued messages, a child that has not started its work, a thread that is not a direct child, an already archived child, and a child with its own unarchived child threads.
- The driver guard (`archiveSessionIfIdle`) still refuses at the moment of the write when anything is in flight, so a child that starts a turn between the app's check and the write is not archived. It now accepts a session whose status is `failed`, and it no longer checks the last run outcome. **BREAKING** (internal API): its `expect.lastRunOutcome` option is removed, with the stopped-run checks that only served it.
- The tool's label, description, prompt snippet, guidelines and parameter text say "idle" instead of "completed". The `stop_child_thread` guideline no longer talks about archive eligibility; it says an idle child needs no stop before it is archived.
- The `stoppedByParent` exemption in the app is removed, since every idle child is now archivable.

Out of scope: the lifecycle role prompts, the one-thread-per-role rule, the sidebar Archive action, and when a parent may archive (the "only when the user asks" guideline stays).

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `child-thread-control`: adds the rule for which children `archive_child_threads` archives and refuses, and how the tool describes it.

## Impact

- `apps/desktop/electron/orchestration/app-store-orchestration.ts`: `archiveFinishedChild`, `unfinishedChildReason`, `stoppedByParent`, the host `archiveIdleSession` signature.
- `apps/desktop/electron/orchestration/orchestration-runtime.ts`: `archive_child_threads` and `stop_child_thread` tool text.
- `apps/desktop/electron/workspace/app-store-workspace.ts`, `apps/desktop/electron/application/app-store.ts`: pass-through of `archiveIdleSession`.
- `packages/pi-sdk-driver/src/session-supervisor.ts`, `packages/pi-sdk-driver/src/pi-sdk-driver.ts`: `archiveSessionIfIdle`.
- `packages/catalogs`: `archiveSessionUnlessStopped` loses its only caller and is removed.
- Tests: `apps/desktop/tests/unit/archive-child-threads.spec.ts`, `packages/pi-sdk-driver/test/archive-session-if-idle.test.mts`, `packages/pi-sdk-driver/test/pi-boundary-lifecycle.test.mts`, `apps/desktop/tests/core/thread-hierarchy-archive.spec.ts`.
