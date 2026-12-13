## 1. The workload streams thinking and tool-call argument deltas

- [ ] 1.1 In `apps/desktop/tests/helpers/scripted-openai-server.ts`, add `reasoning` to the `stream` reply, `argumentChunkSize` to the `tool` reply, and the counters `streamedReasoningChunkCount()` and `streamedToolArgumentChunkCount()`, as `design.md` "Scripted server" says.
- [ ] 1.2 In `apps/desktop/tests/perf/lag-workload.spec.ts`, add `reasoningChunks` to the sizes, the reasoning chunks to every stream reply, `argumentChunkSize: 1` to the bash reply, the `session-event:sessionUpdated` section to the required main sections, the chunk count assertions and the ratio assertion, as `design.md` "Lag workload" says.
- [ ] 1.3 Run the `Verified by` command of "The lag workload gets at most 0.2 session updates per thinking or tool-call argument delta". The ratio assertion must fail with a ratio near 2.1 (design S4). Every other assertion must pass.
- [ ] 1.4 Commit this change folder with the workload change, push, and open the draft pull request against `jk`.

## 2. The driver skips unchanged non-text updates

- [ ] 2.1 Write `packages/pi-sdk-driver/test/session-update-events.test.mts` with the test "the last session update before runCompleted carries the latest state". Follow `cancelled-run.test.mts`: a minimal record `{ ref, workspace, title, status: "running", updatedAt, runningRunId: "run", queuedMessages: [] }` and direct `mapAgentEvent` calls on `new SessionSupervisor()`. Send, in order: `message_start` (assistant, empty content); a `text_delta` update whose message has the text part "Hello"; 50 `thinking_delta` updates whose message has the text "Hello" and a thinking part; a `text_delta` update with delta " world" whose message has the text "Hello world" and the thinking part; 30 `toolcall_delta` updates whose message also has a `toolCall` part; `message_end` and `turn_end` with the final message (`stopReason: "stop"`, same parts); `agent_end` with `messages: [final]`; `agent_settled`. Assert what the scenario says: no `sessionUpdated` among the events of the 80 deltas, a `runCompleted` event, the last `sessionUpdated` before it with preview "Hello world" and status `running`, and the `runCompleted` snapshot with preview "Hello world".
- [ ] 2.2 Run the scenario's `Verified by` command and see it fail (80 `sessionUpdated` where 0 are expected).
- [ ] 2.3 In `packages/pi-sdk-driver/src/session-supervisor.ts`, `mapAgentEvent`, case `message_update`: put the case body in braces, keep `const previewBefore = record.preview;` before `this.updatePreviewFromMessage(record, event.message);`, and replace the final `return [sessionUpdatedEvent(record)];` of the case with `return record.preview === previewBefore ? [] : [sessionUpdatedEvent(record)];`. The `text_delta` branch does not change.
- [ ] 2.4 Run the `Verified by` command of the driver scenario and the workload scenario. Both must pass.
- [ ] 2.5 Commit and push.

## 3. Checks

- [ ] 3.1 Run `pnpm --dir packages/pi-sdk-driver test` and see every test pass.
- [ ] 3.2 Run the `Verified by` command of "A smoke run streams reasoning chunks and tool-call argument chunks". It is the same command as the other workload scenario and also covers the existing scenario "A smoke run completes every phase with data from both processes". See it pass.
- [ ] 3.3 Run `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/lag-workload.spec.ts` and see every test pass.
- [ ] 3.4 Run `pnpm --dir apps/desktop run typecheck` and `pnpm check`, fix what fails, commit and push.
