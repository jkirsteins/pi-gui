## Context

`SessionSupervisor.mapAgentEvent` (`packages/pi-sdk-driver/src/session-supervisor.ts`, case `message_update`) maps each streaming update of a message. A `text_delta` gives `assistantDelta` plus `sessionUpdated` (through `toDriverEvents`). Every other update gives `[sessionUpdatedEvent(record)]`, a full snapshot built by `buildSnapshot`. Pi sends a `message_update` for each `thinking_delta`, `toolcall_delta`, and also for `text_start`, `text_end`, `thinking_start`, `thinking_end`, `toolcall_start` and `toolcall_end`. TASK-281.2 asks for at most 0.2 `sessionUpdated` per thinking or tool-call argument delta in the scripted lag workload, and that the last snapshot before `runCompleted` carries the latest state.

## Spikes

All spikes ran on this machine (10 cores, macOS, Node 26.4.0) at commit 8ed0a94f. Spike code lived in `/tmp/spike-281-2` and a clone at `/tmp/spike-281-2/repo`, never in this worktree.

### S1. What a non-text update can change in the snapshot

- `buildSnapshot` reads `ref`, `workspace`, `title`, `status`, `updatedAt`, `archivedAt`, `preview`, `config`, `runningRunId`, `usage`, `queuedMessages`, and `lastRunOutcome`, which `sessionRunOutcome` reads from `session.messages` and `stoppedReplyId`.
- In the `message_update` case the driver changes only `record.preview`, through `updatePreviewFromMessage` -> `extractPreview`.
- `extractPreview` uses `messageText`, which joins only the `text` parts of the message content. Thinking and tool-call parts are ignored. When a message has no text, it uses `errorMessage`, which only a failed message has. So a thinking delta or a tool-call argument delta never changes `record.preview`.
- In pi-agent-core 1.8.0 (`Agent.processEvents`), `message_start` and `message_update` only set `state.streamingMessage`. The message is pushed to `state.messages` at `message_end`. `AgentSession.messages` returns `agent.state.messages`. So `lastRunOutcome` cannot change during `message_update`.
- Result: a non-text `message_update` changes the snapshot only when it changes `record.preview`. Thinking and tool-call argument deltas never do.

### S2. The scripted server can make pi emit thinking and tool-call argument deltas

`/tmp/spike-281-2/parse.mjs` served an OpenAI-compatible SSE stream to pi-ai 1.8.0 `streamSimple` with `api: "openai-completions"` and `reasoning: false`, as the lag workload's model has. It sent 5 chunks `{ reasoning_content: "..." }`, one text chunk, a tool-call chunk with id, name and empty arguments, and the arguments in 9 pieces of 4 characters. Pi emitted 5 `thinking_delta`, 1 `text_delta` and 10 `toolcall_delta` (the first tool-call chunk counts too, with an empty delta). The final message had a `thinking` part, the text and a `toolCall` with the parsed arguments. pi-ai parses `reasoning_content` whatever the model's `reasoning` flag says.

### S3. Desktop does not need one `sessionUpdated` per delta

- Desktop main uses `sessionUpdated` for config, usage, last run outcome, queued messages, session commands when not running (`app-store.ts`), run start metrics (`app-store-timeline.ts`), session status (`app-store-session-state.ts`), child notices (`app-store-orchestration.ts`, reads status only) and the streaming publish deferral (`streaming-ui-publisher.ts`). None of these change during a thinking or tool-call delta.
- No code in `apps/` or `packages/` reads `thinking_delta` or `toolcall_delta`, and no test expects a `sessionUpdated` for them.

### S4. Lag workload: run time and counts

- The smoke workload run through `test:e2e:runner` (it builds the app first) took 30 to 34 s per run, the spec itself 11 to 13 s.
- Main's lag probe counts each driver event twice: `app-store.ts` wraps both `applyTimelineEvent` and `applySessionEventState` in `timed(\`session-event:${event.type}\`, ...)`. Counts below are section calls.

| Smoke run                                     | Reasoning + tool-argument chunks | `sessionUpdated` | `assistantDelta` | Difference | Difference per chunk |
| --------------------------------------------- | -------------------------------- | ---------------- | ---------------- | ---------- | -------------------- |
| Today's workload, today's driver              | 0                                | 576              | 402              | 174        | -                    |
| With the new chunks, today's driver           | 1200 + 108                       | 3200             | 402              | 2798       | 2.14                 |
| With the new chunks, the decided fix (3 runs) | 1200 + 108                       | 550              | 402              | 148        | 0.113                |

- The 148 left are run boundaries (agent and turn starts, message ends, tool events, settles) of every thread in the run. They were the same in all 3 runs.
- The workload spike: 600 reasoning chunks per streaming thread, sent with no delay before the text chunks, and the bash call of `WORKLOAD STREAM 1` with its arguments in 1-character chunks (108 chunks).

### S5. The full size cannot check the ratio on this base

The full workload failed at startup with "sidebar rows Expected >= 8, Received 5", the known race now tracked in TASK-364 (it took over the archived TASK-281.3). With a polling wait patched into the clone only, the run reached every phase (4000 reasoning chunks, 108 argument chunks), but its recording had no main summary and no `end` record, so it failed the existing `session-event:assistantDelta` check. Both problems exist without this change. The check of this change therefore uses the smoke size.

### S6. The driver test

A prototype of the scenario's test in the clone (direct `mapAgentEvent` calls on a minimal record, as `cancelled-run.test.mts` does) passed with the fix and failed without it: 80 `sessionUpdated` events for the 80 deltas, where 0 were expected. The default catalog logs one warning from `markStoppedReply` ("The catalog may only be written by Electron's main process"). It is harmless and `cancelled-run.test.mts` logs it too.

## Decisions

### Skip when nothing changed, no throttle

In `mapAgentEvent`, case `message_update`: keep `record.preview` before `updatePreviewFromMessage`. For an update that is not an assistant `text_delta`, return `[]` when `record.preview` is the same as before, and `[sessionUpdatedEvent(record)]` when it changed.

- Why this is "the snapshot did not change": S1 shows that `record.preview` is the only snapshot input a `message_update` can change. Comparing it is exact and costs one string comparison. Building and comparing full snapshots would cost more and prove nothing more.
- Why no throttle: S4 shows the skip alone gives 0 `sessionUpdated` per thinking or tool-call argument delta, far under 0.2. A throttle would hold a snapshot back. It would need a timer per session, a flush before every other event of the session, and a flush or a drop on `runCompleted`, `runFailed`, cancel and session close. Each of those is a way to lose or reorder the last snapshot, which criterion 3 forbids. The skip holds nothing back, so there is nothing to flush and nothing to lose.
- What else the skip changes: `text_start`, `text_end`, `thinking_start`, `thinking_end`, `toolcall_start` and `toolcall_end` updates also send no `sessionUpdated` now, since they do not change the preview either. A record field that some other code changed between events without sending its own event now reaches the desktop with the next event that carries a snapshot, as it already did for every other event type. S3 found no consumer that depends on these updates.
- Text deltas keep `assistantDelta` plus `sessionUpdated`. `shouldPersistSnapshotForAgentEvent` does not change: an empty event list queues nothing, so nothing is written to the catalog either.

### The last snapshot before runCompleted

No snapshot is held back, so the last `sessionUpdated` before `runCompleted` is the one that `agent_end` sends. `agent_end` builds it from the record at that moment. The driver test proves it with a run whose last text delta comes after thinking deltas and before tool-call argument deltas. `runFailed`, cancel and session close need no test of their own: there is no held state that they would have to flush.

### Scripted server

In `apps/desktop/tests/helpers/scripted-openai-server.ts`:

- The `stream` reply gets `readonly reasoning?: readonly string[]`. After the first chunk `{ role: "assistant", content: "" }`, the server sends one chunk `{ reasoning_content: piece }` for each piece, with no delay, then the text chunks as today. Each reasoning chunk adds 1 to a counter. It stops when `response.destroyed` is true, like the text loop.
- The `tool` reply gets `readonly argumentChunkSize?: number`. When it is set, the server sends one chunk with `tool_calls: [{ index: 0, id, type: "function", function: { name, arguments: "" } }]`, then one chunk `tool_calls: [{ index: 0, function: { arguments: slice } }]` for each slice of `JSON.stringify(args)` of that size, then the `tool_calls` finish chunk. Each slice adds 1 to a counter. Without `argumentChunkSize` the reply is sent as today.
- `ScriptedOpenAiServer` gets `streamedReasoningChunkCount(): number` and `streamedToolArgumentChunkCount(): number`.

### Lag workload

In `apps/desktop/tests/perf/lag-workload.spec.ts`:

- `WorkloadSize` gets `reasoningChunks`: 1000 for full, 600 for smoke. The `stream` reply of every `WORKLOAD STREAM` thread gets `reasoning: Array.from({ length: size.reasoningChunks }, (_, index) => \`thought${index} \`)`.
- The bash reply of `WORKLOAD STREAM 1` gets `argumentChunkSize: 1`. Its arguments are 108 characters, so it sends 108 chunks.
- Before `rig.close()`, read both new counters next to `chunks`.
- After `rig.close()`, read the session files pi saved under `<userDataDir>/agent/sessions`. Check that they hold one thinking part per streaming thread with the full reasoning text, and the bash tool call with the streamed arguments. The server counters count writes only. The saved parts prove that pi parsed those writes into thinking deltas and tool-call argument deltas (review fix round 1).
- Add `session-event:sessionUpdated` to the list of main sections that must exist. Without it, a recording with no main summary would give a ratio of 0 and pass.
- Assert `reasoningChunks >= size.streamingThreads * size.reasoningChunks` and `toolArgumentChunks >= 100`.
- Sum `calls` of `session-event:sessionUpdated` and of `session-event:assistantDelta` over all main summaries. Assert `(sessionUpdated - assistantDelta) / (reasoningChunks + toolArgumentChunks) <= 0.2`, with a message that prints the four numbers.
- The bound is conservative. The difference also counts every boundary `sessionUpdated` of every thread, and the probe counts each event twice (S4). So the true number of `sessionUpdated` per thinking or tool-call argument delta is lower than the checked ratio.
- `workload.json` does not change.

## Review bar

The checks prove:

- The driver sends no `sessionUpdated` for any thinking delta or tool-call argument delta. The deltas are every character of a real thinking text and of a real JSON argument string, including the closing `}` (the driver test).
- In a real Electron app with a real pi agent loop, a real runtime process and pi-ai parsing a real SSE stream, main gets at most 0.2 `sessionUpdated` per reasoning or tool-call argument chunk (the workload check). This is the budget of TASK-281.2. The workload check does not prove zero: a stray event every few chunks stays under the budget. The driver test proves zero.
- Pi received the workload's reasoning chunks and tool-call argument chunks: the session files it saved hold the full reasoning text as thinking parts and the parsed tool-call arguments (the workload check).
- The last `sessionUpdated` before `runCompleted` carries the preview from the last text delta, and `runCompleted` carries it too (the driver test).

The checks leave out (accepted risks):

- The full workload size. It is broken on this base for reasons outside this change (S5).
- Lag numbers. The workload check counts events. It does not check stall time, frame time or CPU use.
- Real providers other than OpenAI-compatible ones (Anthropic, Google and others). They emit the same pi `message_update` events, so the driver code path is the same, but no check streams from them.
- Rendering of thinking blocks in the timeline. This change does not touch it.

## Risks

- Lag workload results recorded before this change are not comparable with results after it. The workload streams more data now.
- A future change that makes a `message_update` change another snapshot field must also update the skip test. The driver test would not catch it. S1 lists the fields today.
