## Why

In real streaming about 93% of `sessionUpdated` driver events do not come from text deltas. They come from thinking deltas and tool-call argument deltas. The driver sends one full session snapshot for each of them, so main and the renderer do work for every such delta. The real recording after TASK-147 had about 137k `sessionUpdated` events per hour. The scripted lag workload streams no thinking and no tool-call argument deltas, so it cannot show this cost today. This change is backlog task TASK-281.2 (epic TASK-281).

## What Changes

- The driver sends no `sessionUpdated` for a streaming update that is not a text delta when the update leaves the snapshot unchanged. Thinking deltas and tool-call argument deltas never change the snapshot, so they send none. Text deltas and every other event type stay as they are.
- The scripted model server can stream reasoning chunks before a text reply and can stream a tool call's arguments in small chunks.
- The lag workload uses both: every streaming thread first streams reasoning chunks, and the thread that writes files streams its tool-call arguments one character at a time.
- The lag workload checks that main received at most 0.2 `sessionUpdated` events per reasoning or tool-call argument chunk.

Not in this change: coalescing app state pushes from runtime process status changes. That is TASK-281.36.

## Capabilities

### New Capabilities

- `session-update-events`: when the driver sends `sessionUpdated` during streaming, and that the newest snapshot reaches the desktop before the run ends.

### Modified Capabilities

- `lag-workload`: adds a requirement that streaming threads stream reasoning chunks and tool-call argument chunks.

## Impact

- `packages/pi-sdk-driver/src/session-supervisor.ts`: `mapAgentEvent`, case `message_update`.
- `packages/pi-sdk-driver/test/session-update-events.test.mts`: new driver test.
- `apps/desktop/tests/helpers/scripted-openai-server.ts`: reasoning chunks and chunked tool-call arguments, with counters.
- `apps/desktop/tests/perf/lag-workload.spec.ts`: the new chunks, and the check of `sessionUpdated` per chunk.
- Lag workload results from before this change are not comparable with results after it: the workload now streams more data.
- No change in desktop main or the renderer.
