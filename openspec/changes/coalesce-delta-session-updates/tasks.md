## 1. The workload streams thinking and tool-call argument deltas

- [x] 1.1 In `apps/desktop/tests/helpers/scripted-openai-server.ts`, add `reasoning` to the `stream` reply, `argumentChunkSize` to the `tool` reply, and the counters `streamedReasoningChunkCount()` and `streamedToolArgumentChunkCount()`, as `design.md` "Scripted server" says.
- [x] 1.2 In `apps/desktop/tests/perf/lag-workload.spec.ts`, add `reasoningChunks` to the sizes, the reasoning chunks to every stream reply, `argumentChunkSize: 1` to the bash reply, the `session-event:sessionUpdated` section to the required main sections, the chunk count assertions and the ratio assertion, as `design.md` "Lag workload" says.
- [x] 1.3 Run the `Verified by` command of "The lag workload gets at most 0.2 session updates per thinking or tool-call argument delta". The ratio assertion must fail with a ratio near 2.1 (design S4). Every other assertion must pass.
- [x] 1.4 Commit this change folder with the workload change, push, and open the draft pull request against `jk`.

## 2. The driver skips unchanged non-text updates

- [x] 2.1 Write `packages/pi-sdk-driver/test/session-update-events.test.mts` with the test "the last session update before runCompleted carries the latest state". Follow `cancelled-run.test.mts`: a minimal record `{ ref, workspace, title, status: "running", updatedAt, runningRunId: "run", queuedMessages: [] }` and direct `mapAgentEvent` calls on `new SessionSupervisor()`. Send, in order: `message_start` (assistant, empty content); a `text_delta` update whose message has the text part "Hello"; 50 `thinking_delta` updates whose message has the text "Hello" and a thinking part; a `text_delta` update with delta " world" whose message has the text "Hello world" and the thinking part; 30 `toolcall_delta` updates whose message also has a `toolCall` part; `message_end` and `turn_end` with the final message (`stopReason: "stop"`, same parts); `agent_end` with `messages: [final]`; `agent_settled`. Assert what the scenario says: no `sessionUpdated` among the events of the 80 deltas, a `runCompleted` event, the last `sessionUpdated` before it with preview "Hello world" and status `running`, and the `runCompleted` snapshot with preview "Hello world".
- [x] 2.2 Run the scenario's `Verified by` command and see it fail (80 `sessionUpdated` where 0 are expected).
- [x] 2.3 In `packages/pi-sdk-driver/src/session-supervisor.ts`, `mapAgentEvent`, case `message_update`: put the case body in braces, keep `const previewBefore = record.preview;` before `this.updatePreviewFromMessage(record, event.message);`, and replace the final `return [sessionUpdatedEvent(record)];` of the case with `return record.preview === previewBefore ? [] : [sessionUpdatedEvent(record)];`. The `text_delta` branch does not change.
- [x] 2.4 Run the `Verified by` command of the driver scenario and the workload scenario. Both must pass.
- [x] 2.5 Commit and push.

## 3. Checks

- [x] 3.1 Run `pnpm --dir packages/pi-sdk-driver test` and see every test pass.
- [x] 3.2 Run the `Verified by` command of "A smoke run streams reasoning chunks and tool-call argument chunks". It is the same command as the other workload scenario and also covers the existing scenario "A smoke run completes every phase with data from both processes". See it pass.
- [x] 3.3 Run `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/lag-workload.spec.ts` and see every test pass.
- [x] 3.4 Run `pnpm --dir apps/desktop run typecheck` and `pnpm check`, fix what fails, commit and push.

## Review fix round 1

Both findings are accepted under rule 3 (a check misses a failure the review bar covers, shown by running the check against that failure). No product code changes. Only the two tests change.

Contract change: the scenario "A smoke run streams reasoning chunks and tool-call argument chunks" in `specs/lag-workload/spec.md` gets two new AND lines. Pi's saved session files must hold the reasoning text as thinking parts and the streamed tool-call arguments. Its `Verified by` command does not change. The `## Review bar` in `design.md` is reworded: the driver test proves zero `sessionUpdated` per delta, and the workload check proves the 0.2 budget and that pi parsed the chunks. The `design.md` section "Lag workload" gets one bullet about the saved session files. No scenario is added or removed. The driver scenario's text and command do not change. Commit these edits to `specs/lag-workload/spec.md`, `design.md` and this file together with R1.1.

The diff `/tmp/task-281-2-review-fix-1.diff` holds the exact code of R1.1 and R1.2. The designer ran it in a clone at 59cf5098. `git apply --check` passes on this worktree. Apply it with `git apply /tmp/task-281-2-review-fix-1.diff`. If that file is missing, write the code below by hand.

- [x] R1.1 Finding 1 (`lag-workload.spec.ts:402`): the driver test sends only `delta: "x"`, so a driver that sends `sessionUpdated` for a `toolcall_delta` of `"}"` passes both checks. Accepted, rule 3. Reproduced: with that mutation, the current driver check exits 0. Fix: in `packages/pi-sdk-driver/test/session-update-events.test.mts`, in the test "the last session update before runCompleted carries the latest state", stream every character of a real thinking text and of a real JSON argument string. Keep the test name.
  - At the top of the file add `const THINKING_TEXT = 'I should greet the user first.\nThen run {"cmd":1}.';` (50 characters), `const TOOL_ARGUMENTS = { command: "echo hello world" };` and `const TOOL_ARGUMENTS_JSON = JSON.stringify(TOOL_ARGUMENTS);` (30 characters). The test starts with `assert.equal(THINKING_TEXT.length, 50)` and `assert.equal(TOOL_ARGUMENTS_JSON.length, 30)`.
  - Add the helpers `update(content, assistantMessageEvent)` (calls `map` with `{ type: "message_update", message: { role: "assistant", content }, assistantMessageEvent }`), `text(value)`, `thinking(value)` and `toolCall(args)` (`{ type: "toolCall", id: "c1", name: "bash", arguments: args }`).
  - Thinking deltas: for each index `i` of `THINKING_TEXT`, call `update([text("Hello"), thinking(THINKING_TEXT.slice(0, i + 1))], { type: "thinking_delta", contentIndex: 1, delta: THINKING_TEXT[i] })`.
  - The " world" text delta has the content `[text("Hello world"), thinking(THINKING_TEXT)]`.
  - Tool-call argument deltas: for each index `i` of `TOOL_ARGUMENTS_JSON`, call `update([text("Hello world"), thinking(THINKING_TEXT), toolCall(last ? TOOL_ARGUMENTS : {})], { type: "toolcall_delta", contentIndex: 2, delta: TOOL_ARGUMENTS_JSON[i] })`, where `last` is true for the last index. The last delta is `"}"`.
  - Collect the events of all 80 deltas in one array `deltaEvents` and assert `assert.deepEqual(deltaEvents.map((e) => e.type), [])`. The final message content is `[text("Hello world"), thinking(THINKING_TEXT), toolCall(TOOL_ARGUMENTS)]`. All the other steps and assertions stay as they are.
  - Proof (designer's clone): with the `"}"` mutation the new test fails. On the PR code it passes. On the driver before the fix (commit 38802ead) it fails.
  - Run the driver scenario's `Verified by` command and see it pass.
- [x] R1.2 Finding 2 (`lag-workload.spec.ts:372`): the server counters count writes, not what pi parsed. When the fixture sends reasoning under a key pi ignores, the workload still passes. Accepted, rule 3. Fix: in `apps/desktop/tests/perf/lag-workload.spec.ts`, check the session files pi saved.
  - Add the module constant `WRITE_FILES_ARGS = { command: "mkdir -p workload-output && for i in 1 2 3 4 5; do echo $i > workload-output/file-$i.txt; done" }` after `CHUNK_INTERVAL_MS`. Use it as `args` of the `WORKLOAD STREAM 1` bash reply.
  - Add `interface SavedPart { readonly type?: string; readonly thinking?: string; readonly name?: string; readonly arguments?: unknown }` and `async function savedAssistantParts(sessionsDir: string): Promise<SavedPart[]>` before `sidebarRowCount`. It lists `readdir(sessionsDir, { recursive: true })`, keeps names that end in `.jsonl`, and parses each non-empty line. When an entry has `type === "message"`, `message.role === "assistant"` and an array `message.content`, it adds the content parts to the result.
  - Next to `reasoningChunks`, compute `reasoningText = Array.from({ length: size.reasoningChunks }, (_, index) => \`thought${index} \`).join("")`.
  - After `expect(toolArgumentChunks).toBeGreaterThanOrEqual(100);`, add these checks. The rig is closed by then, so pi has written its files:
    - `const savedParts = await savedAssistantParts(join(userDataDir, "agent", "sessions"));`
    - `expect(savedParts.filter((part) => part.type === "thinking" && part.thinking === reasoningText).length, "saved replies with all reasoning chunks as thinking").toBe(size.streamingThreads);`
    - `expect(savedParts.some((part) => part.type === "toolCall" && part.name === "bash" && JSON.stringify(part.arguments) === JSON.stringify(WRITE_FILES_ARGS)), "the saved file-writing tool call has the streamed arguments").toBe(true);`
  - Proof (designer's clone, smoke size):
    - With the PR code, the run passes (2 runs).
    - With `reasoning_content` renamed to `ignored_reasoning_field` in `scripted-openai-server.ts`, it fails: "saved replies with all reasoning chunks as thinking", expected 2, received 0.
    - With the argument slices sent as `ignored_arguments`, it fails: "the saved file-writing tool call has the streamed arguments".
  - Run the workload `Verified by` command and see it pass. Run `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/lag-workload.spec.ts` and see it pass. Its test "the workload uses no main-process test hooks" must stay green: the new code only reads files.
- [x] R1.3 Run `pnpm exec prettier --check` and `pnpm exec eslint` on both test files, and `pnpm --dir apps/desktop run typecheck`. Fix what fails. Commit and push.

Note, not a finding: the reviewer's `"}"` mutation still passes the workload check after this round. One stray event per run is far under the 0.2 budget of TASK-281.2. The reworded review bar says so: the driver test proves zero, and the workload proves the budget.

## Review fix round 2

The finding is accepted under rule 3 (a check misses a failure the review bar covers, shown by running the check against that failure). Only `apps/desktop/tests/perf/lag-workload.spec.ts` changes. There is no contract change: the scenario "A smoke run streams reasoning chunks and tool-call argument chunks" already requires one reply per streaming thread. The check now tests exactly that. No scenario text, `Verified by` command or `design.md` text changes.

The diff `/tmp/task-281-2-review-fix-2.diff` holds the exact code. The designer ran it in a clone at 8ca5b6ef. `git apply --check` passes on this worktree. Apply it with `git apply /tmp/task-281-2-review-fix-2.diff`. If that file is missing, write the code below by hand.

- [x] R2.1 Finding (`lag-workload.spec.ts:413`): the check counts matching thinking parts over all session files. A run that saves both full thinking parts in the session of `WORKLOAD STREAM 1` and none in the session of `WORKLOAD STREAM 2` passes. Accepted, rule 3. Fix: check each streaming thread's own session.
  - Add `readonly text?: string;` to `interface SavedPart`.
  - Replace `savedAssistantParts` with `interface SavedSession { readonly prompt: string; readonly replies: readonly (readonly SavedPart[])[] }` and `async function savedSessions(sessionsDir: string): Promise<SavedSession[]>`. It lists the `.jsonl` files as before. For each file it returns one `SavedSession`:
    - `prompt` is the text of the first entry with `type === "message"` and `message.role === "user"`. When `content` is a string, the prompt is that string. When it is an array, the prompt is its `text` parts joined. When the file has no user message, the prompt is `""`.
    - `replies` holds the `content` array of each `message` entry with `role === "assistant"`, in file order.
  - Replace the two checks on `savedParts` with:
    - `const sessions = await savedSessions(join(userDataDir, "agent", "sessions"));`
    - For each `index` from 1 to `size.streamingThreads`, with `prompt = \`WORKLOAD STREAM ${index}\``:
      - `streamSessions = sessions.filter((session) => session.prompt === prompt)`. Assert `expect(streamSessions, \`one saved session for ${prompt}\`).toHaveLength(1)`.
      - `withReasoning` holds the replies of that session that have a part with `type === "thinking"` and `thinking === reasoningText`. Assert `expect(withReasoning, \`${prompt}: replies with all reasoning chunks as thinking\`).toHaveLength(1)`.
      - Assert `expect(withReasoning[0]!.some((part) => part.type === "text"), \`${prompt}: the reply with the reasoning is the text reply\`).toBe(true)`.
      - When `index === 1`, assert that some reply of that session has a part with `type === "toolCall"`, `name === "bash"` and `JSON.stringify(part.arguments) === JSON.stringify(WRITE_FILES_ARGS)`. Message: `\`${prompt}: the saved file-writing tool call has the streamed arguments\``.
  - Proof (designer's clone at 8ca5b6ef, smoke size, the workload `Verified by` command):
    - The fixed code passes.
    - The reviewer's mutation fails: stream 2's 600 reasoning chunks were moved to stream 1's bash-tool reply, and the total stayed 1200. Result: "WORKLOAD STREAM 1: replies with all reasoning chunks as thinking", expected length 1, received 2.
    - Round 1 mutation, `reasoning_content` renamed to `ignored_reasoning_field`: fails with the same message, received 0.
    - Round 1 mutation, argument slices sent as `ignored_arguments`: fails with "WORKLOAD STREAM 1: the saved file-writing tool call has the streamed arguments".
    - The fixed code passes eslint, prettier and `pnpm --dir apps/desktop exec tsc -p tsconfig.json --noEmit`.
- [x] R2.2 Run the workload `Verified by` command and `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/lag-workload.spec.ts`, and see both pass. Run `pnpm exec prettier --check` and `pnpm exec eslint` on the spec file and `pnpm --dir apps/desktop run typecheck`. Commit this file with the fix and push.
