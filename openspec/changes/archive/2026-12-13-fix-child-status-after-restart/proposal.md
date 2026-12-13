## Why

After an app restart, every orchestration child that finished before the restart shows as `queued`. The app decides "has this child started?" only from the child's loaded transcript, and child transcripts are not loaded after a restart. So the status is wrong, and the supervision loops of these children never stop.

On the user's real data (2026-12-13): 495 of 498 saved children are `queued`. All 495 have worker evidence, so they ran. All 495 sessions are idle and archived. 401 supervision loops still tick every 60 s, with up to 10,014 iterations. Each tick projects every child in the main process. Agents also see wrong data: `list_threads` lists finished children as queued ("waiting for the run to start").

Archived children keep ticking for a second reason: only `archive_child_threads` stops a child's loop. Archiving from the sidebar, or archiving a parent with its children, does not. 314 of the 401 ticking loops belong to children archived together with their parent.

## What Changes

- A child counts as started when its loaded transcript has a worker reply, or when its saved evidence has a record that only a worker reply creates (source `worker-reported` or `command`). Saved evidence survives a restart, so a finished child projects as `complete` again.
- A child that never started still projects as `queued`. Its saved evidence holds only the "Child thread created" record.
- The archive tool's busy check uses the same rule, so it does not call a finished child "not started".
- When a child's session is archived, the next projection stops its supervision loop, the same way `archive_child_threads` does. This also stops loops saved as `monitoring` before the fix.
- A finished child that is not archived gets the existing `wake` gate, which has no next run. The `wake` gate sends nothing to the parent.

## Capabilities

### New Capabilities

- `child-restart-status`: a child's started state and its supervision loop are correct after an app restart and after any kind of archive.

### Modified Capabilities

None.

## Impact

- `apps/desktop/electron/orchestration/app-store-orchestration.ts`: `toOrchestrationStatus`, `hasStartedRun`, `busyChildReason`, `archiveIdleChild`, `projectOrchestrationChild`, and one new helper `stopSupervisionLoop`.
- New test file `apps/desktop/tests/unit/orchestration-restart-status.spec.ts`.
- No change to persisted data formats, IPC, the renderer, or completion notices.
