## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Run `pnpm install` once in the worktree (it has no `node_modules`).
- [x] 0.2 Read `design.md` first. It has the names, texts and file paths. Use them as written.
- [x] 0.3 Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.

## 1. Test helpers (Decision 6)

- [x] 1.1 Update `plugins/lifecycle/test/support/harness.ts` as in Decision 6: `sessionMessages`, `buildSessionProjection`, the `sendMessage` that records `taskStates`, `taskState()` and `restart()`.
- [x] 1.2 Add `buildSessionProjection: () => ({ messages: [] })` and a `sendMessage` to the fakes in `lifecycle-workers.test.ts`, `lifecycle-helpers.test.ts`, `lifecycle-role-recovery.test.ts`, `lifecycle-setup-offer.test.ts` and `role-guard.test.ts`. Add `taskState()` to the `thread` object in `lifecycle-workers.test.ts`. Run `pnpm --dir plugins/lifecycle test`; it must still pass with today's code.

## 2. Task state as a message (Decisions 1 to 4)

- [x] 2.1 Write `plugins/lifecycle/test/lifecycle-task-state-message.test.ts` with the two tests named in `specs/task-state/spec.md`, using the harness. For the second test: run twice, check the second run adds nothing to `taskStates`; call `restart()`, run, check nothing was added; then replace the contents of `sessionMessages` with only `{ role: "compactionSummary", summary: "s" }`, run, and check one new entry equal to the first. Run both `Verified by` commands and see them fail.
- [x] 2.2 In `plugins/lifecycle/extensions/lifecycle.ts`, add `TASK_STATE_TYPE`, `taskStateBlock(p, state)` and `lastTaskState(ctx)`, and replace the `sections.push([...Task state...])` with the `pi.sendMessage(..., { deliverAs: "nextTurn" })` call guarded by `lastTaskState(ctx) !== block` (Decisions 1 to 3).
- [x] 2.3 Change line 3 of `plugins/lifecycle/prompts/always.md` to the text in Decision 4.
- [x] 2.4 Update the tests that read Task state lines from the system prompt to read them from the Task state message instead, keeping their names: `lifecycle-workers.test.ts` ("the Task state section lists the task's workers", "the Task state section says when there are no workers"), `lifecycle-task-kind.test.ts` ("the task state and the first lifecycle message name the kind"), `lifecycle-switch-task-kind.test.ts` ("a designer that started before a switch follows the new kind on its next run") and `workflow-lead.test.ts` ("a workflow lead gets the workflow rules, and other leads do not"). Their scenarios are in `specs/task-workers`, `specs/task-kind` and `specs/epic-workflow`.
- [x] 2.5 Run the `Verified by` command of every scenario in `specs/task-state` (except the live one), `specs/task-workers`, `specs/task-kind` and `specs/epic-workflow`. Run `pnpm --dir plugins/lifecycle test` and fix any other test that read Task state from the system prompt. Commit and push.

## 3. Live cache check (Decision 5)

- [x] 3.1 Write `plugins/lifecycle/test/live/task-state-cache.live.mjs` as in Decision 5.
- [x] 3.2 Run `node plugins/lifecycle/test/live/task-state-cache.live.mjs`. It must pass and print a second-run ratio of at least 0.8. Put the printed numbers in the pull request description, with the cache TTL finding from `design.md`. Commit and push.

## 4. Finish

- [x] 4.1 Run the repository's baseline checks from `docs/ci-baseline.md` that cover `plugins/lifecycle`. Review the diff for leftover code (the old Task state `sections.push` must be gone). Commit and push.

## Review fix round 1

Commit the edited `specs/task-state/spec.md` and `design.md` of this change together with the fixes. Run every changed `Verified by` command, then `pnpm --dir plugins/lifecycle test`. Commit and push.

- [x] R1.1 (Rule 1, demonstrated regression) An overflow retry loses the Task state. Cause: after a context overflow, pi compacts and retries the run with `agent.continue()`, without firing `before_agent_start`. When the run's state was unchanged, the plugin sent no message, and the compaction can drop the older one.
  - In `plugins/lifecycle/extensions/lifecycle.ts`, add a closure function `currentTaskStateBlock(p: Place): string`. It does `const state = stateOf(p); const task = state.taskName ?? (assignment.kind === "role" ? assignment.task : undefined); return taskStateBlock(p, state, task);`. In `before_agent_start`, replace the two lines that compute `task` and `block` with `const block = currentTaskStateBlock(place);`. Keep `task` only if other code in the handler still reads it.
  - Add a handler right before `pi.on("before_agent_start", ...)`:
    ```ts
    // An overflow retry continues the run without before_agent_start, and the compaction may have dropped the Task state.
    pi.on("session_compact", async (event, ctx) => {
      if (!event.willRetry || !place?.active) return;
      const block = currentTaskStateBlock(place);
      if (lastTaskState(ctx) !== block)
        pi.sendMessage(
          { customType: TASK_STATE_TYPE, content: block, display: false },
          { deliverAs: "steer" },
        );
    });
    ```
    `steer` is required: the run is still active, so pi queues the message and `agent.continue()` puts it in the retried request. Do nothing when `willRetry` is false: a steer then would make pi start an extra model turn, and the next run's `before_agent_start` sends the Task state anyway. A designer spike with exactly this handler on a copy of the plugin made the reviewer's repro (`/tmp/task-state-review.oalyV9/repro-overflow.sh`) exit 0. The unfixed plugin exits 1. The session stored the message right after the compaction entry, before the retried answer.
  - Write the fixture `plugins/lifecycle/test/fixtures/overflow-provider.mjs`, a pi extension that registers a local provider. It appends one JSON line per event to the file in `process.env.LIFECYCLE_TEST_TRACE`:
    ```js
    import { appendFileSync } from "node:fs";
    import { createAssistantMessageEventStream } from "@earendil-works/pi-ai";
    export default (pi) => {
      const log = (row) =>
        appendFileSync(process.env.LIFECYCLE_TEST_TRACE, JSON.stringify(row) + "\n");
      let requests = 0;
      pi.on("session_before_compact", (event) => log({ event: "compact", retry: event.willRetry }));
      const cost = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
      pi.registerProvider("test-local", {
        api: "test-local",
        baseUrl: "http://127.0.0.1:9",
        apiKey: "not-a-key",
        models: [
          {
            id: "local",
            name: "Local",
            reasoning: false,
            input: ["text"],
            cost,
            contextWindow: 128000,
            maxTokens: 4000,
          },
        ],
        streamSimple(model, context, options) {
          const summary = options.cacheRetention === "none";
          const overflow =
            !summary && process.env.LIFECYCLE_TEST_OVERFLOW === "1" && requests++ === 0;
          if (!summary)
            log({
              event: "request",
              overflow,
              taskState: JSON.stringify(context.messages).includes(
                "# Task state\\n- Stage: discuss",
              ),
            });
          const stream = createAssistantMessageEventStream();
          const answer = {
            role: "assistant",
            content: overflow
              ? []
              : [{ type: "text", text: summary ? "The first exchange is complete." : "OK" }],
            api: model.api,
            provider: model.provider,
            model: model.id,
            usage: { ...cost, input: 1, output: 1, totalTokens: 2, cost: { ...cost, total: 0 } },
            timestamp: Date.now(),
            ...(overflow
              ? { stopReason: "error", errorMessage: "maximum context length exceeded" }
              : { stopReason: "stop" }),
          };
          stream.push(
            overflow
              ? { type: "error", reason: "error", error: answer }
              : { type: "done", reason: "stop", message: answer },
          );
          return stream;
        },
      });
    };
    ```
  - Write `plugins/lifecycle/test/lifecycle-task-state-overflow.test.ts` with one test, `an overflow retry gets the current Task state again`. Repository root: `fileURLToPath(new URL("../../../", import.meta.url))`. In a `mkdtemp` folder: create `main/` with `git init -b main`, `openspec/config.yaml` (`schema: spec-driven\n`), `openspec/lifecycle.json` (`{"base":"main"}\n`), and commit. Add a worktree `wt/` on branch `pi/overflow`. Write `wt/.pi-gui/bundled-plugins/lifecycle/state.json` as `{"stage":"discuss","taskName":"Retry check"}`. Write `agent/settings.json` as `{"compaction":{"enabled":true,"reserveTokens":1000},"retry":{"enabled":false}}`. Run `<root>/node_modules/.bin/pi` twice with `spawnSync`, `cwd` `wt/`, env `{ ...process.env, PI_CODING_AGENT_DIR: <tmp>/agent, LIFECYCLE_TEST_TRACE: <tmp>/trace.jsonl }`, and arguments `-p -ne --no-skills --no-context-files --no-mcp --no-tools -e <root>/plugins/lifecycle/test/fixtures/overflow-provider.mjs -e <root>/plugins/lifecycle/extensions/lifecycle.ts --model test-local/local --session-dir <tmp>/sessions --session-id overflow <prompt>`. Run 1 prompt: `First exchange.` Run 2 adds `LIFECYCLE_TEST_OVERFLOW: "1"` to env, and its prompt is `"Next prompt: " + "ordinary text for compaction keep window. ".repeat(3300)`. Assert that both runs exit 0. Assert that the trace has exactly 3 `request` rows, that the second has `overflow: true`, that there is a `compact` row with `retry: true`, and that the third request has `taskState: true`. Remove the temporary folder at the end. Before the handler is added, the test fails on the last assertion: the reviewer's repro showed the retried request without Task state.

- [x] R1.2 (Rule 3, review-bar gap) The unit tests pass when `lastTaskState` reads the oldest Task state message instead of the newest. In `plugins/lifecycle/test/lifecycle-task-state-message.test.ts`, test `Task state is sent again only when the conversation does not hold the current one`, change the start to match the reworded scenario. Run at stage discuss and assert `taskStates.length === 1`. Then `writeState(h.root, { ...readState(h.root)!, stage: "design" })`, run, and assert length 2. Run again with no change and assert length 2. Keep `const first = h.taskState()` as the design message, then keep the existing restart (still 2) and compaction steps (now 3, equal to `first`). The reviewer's mutation (scan from oldest to newest) sends a message on the third run, so the test fails on it: `node /tmp/task-state-review.oalyV9/mutation/oldest-probe.mjs` exits 1 on that mutation. No product code changes.

- [x] R1.3 (Rule 3, review-bar gap) The live checker can pass when the first turn after the stage change never saw the new state. In `plugins/lifecycle/test/live/task-state-cache.live.mjs`, after `const after = entries.slice(lastUser);`: collect `const turns = after.filter((e) => e.type === "message" && e.message.role === "assistant");`, then `fail(...)` unless `turns.length === 1`. Let `turnIndex = after.indexOf(turns[0])`. Fail unless a `custom_message` with `customType` `lifecycle-task-state` whose text includes `- Stage: design` sits at an index below `turnIndex`. Grade `turns[0].message` for the error, the "design" text and the cache ratio, as the script does now with the last one. Prove it: `cd /tmp/task-state-review.oalyV9/replay && node <worktree>/plugins/lifecycle/test/live/task-state-cache.live.mjs` (with the replay setup the reviewer used) must now exit non-zero. Then run the real `node plugins/lifecycle/test/live/task-state-cache.live.mjs` once, and it must still pass.

Refuted findings: none.
