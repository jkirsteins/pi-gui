## Context

`plugins/lifecycle/extensions/lifecycle.ts` has one `before_agent_start` handler (about line 769). On every run it builds `sections`: role prompts, setup notices, and a `# Task state` block (stage, task, kind, change or plan file, worktree, primary checkout, `workersLine(...)`, workflow thread, base branch). It returns `systemPrompt: event.systemPrompt + sections`. It may also return a `message` (`customType` `lifecycle`, `display` true) for the start announcement.

When the stage or the worker list changes, the system prompt changes. The prompt cache is a byte-exact prefix match. Through the claude-bridge, a changed system prompt takes the "prompt-changed" path in `syncSharedSession` (pi-claude-bridge `src/index.ts` about line 604). The bridge imports the whole pi history into a new Claude Code session, so the whole conversation is written to the cache again.

This change is TASK-423.3. The user decided the scope in discuss: a stable system prompt and Task state as a message, nothing else. The claude-bridge, the content of Task state, the role prompts (other than one sentence in `always.md`) and the cache TTL (TASK-423.6) do not change.

## Goals / Non-Goals

**Goals:** the three acceptance criteria of TASK-423.3.

1. After a stage change or a new worker, the next run's system prompt is byte-for-byte identical to the previous run's.
2. The thread receives the new Task state as a message before its next turn.
3. In a real claude-bridge thread, the turn after a stage change reads most of the conversation from cache.

**Non-Goals:** the cache TTL, the claude-bridge, other content of the system prompt that changes at most once per thread (see "Other per-run content"), the tool list, and the Task state content itself.

## Decisions

### 1. Task state goes through `pi.sendMessage` with `deliverAs: "nextTurn"`

In `before_agent_start`, the plugin no longer pushes the Task state block into `sections`. Instead it calls:

```ts
pi.sendMessage(
  { customType: TASK_STATE_TYPE, content: block, display: false },
  { deliverAs: "nextTurn" },
);
```

with `const TASK_STATE_TYPE = "lifecycle-task-state";` at module level.

Why `nextTurn` and not the handler's returned `message`:

- pi takes one `message` per handler result. The handler already uses it for the start announcement, the blocked-brief notice and setup notices. A second handler would break the test fixtures in `lifecycle-helpers.test.ts`, `lifecycle-role-recovery.test.ts` and `role-guard.test.ts`, which keep one handler per event name.
- pi's `_prepareRun` (pi-coding-agent `dist/core/agent-session.js` about line 1566) calls `emitBeforeAgentStart` first, then appends `_pendingNextTurnMessages` right after the run's first message. So a `nextTurn` message sent from inside the handler goes into this run, after the user's prompt and before the handler's returned messages. Spike 3 confirms this.
- Without `deliverAs: "nextTurn"`, `sendCustomMessage` would steer (the session counts as streaming during the handler) and the message would arrive after the first assistant turn. So `deliverAs: "nextTurn"` is required, and the unit test checks it.

`display` is false. The user already sees the stage on the sidebar badge, and a block on every stage change would clutter the transcript. pi sends custom messages to the model whatever `display` is (`convertToLlm` in `dist/core/messages.js` ignores it). Spike 3 confirms the model reads it through the bridge.

### 2. The block text is unchanged

Move the existing array that builds the block into a closure function in `lifecycle.ts`:

```ts
function taskStateBlock(p: Place, state: TaskState): string;
```

It returns exactly the text the handler builds today, starting with `# Task state` and joined with `\n`. It uses `assignment`, `workflowLead()`, `workflowThread()`, `workersLine(...)`, `kindLabel(state)` and `planPath(...)` as today.

### 3. "Last seen" comes from the conversation, not from memory

Add a closure function:

```ts
function lastTaskState(ctx: ExtensionContext): string | undefined;
```

It reads `ctx.sessionManager.buildSessionProjection().messages`, walks them from the end, and takes the first message with `role === "custom"` and `customType === TASK_STATE_TYPE`. It returns its `content` when that is a string, or the `text` of its text parts joined with `""` when it is an array. It returns `undefined` when there is none.

The handler sends the message only when `lastTaskState(ctx) !== block`.

`buildSessionProjection` is in `ReadonlySessionManager` (pi-coding-agent `dist/core/session-manager.d.ts` line 178). It follows the current leaf (so tree navigation is handled) and applies compaction: entries before the compaction's first kept entry are replaced by the compaction summary (`dist/core/session-manager.js` about line 179 and line 285). So:

- First run: no Task state message, so it is sent.
- Unchanged Task state: the newest message equals the block, so nothing is sent.
- After compaction that dropped the message: none in the projection, so it is sent again.
- After a restart: a new plugin instance reads the same session file, so the result is the same as without a restart.
- A `set_stage` inside a run: the tool result already tells the model. At the next run the block differs, so it is sent.

### 4. `always.md` says where Task state is

In `plugins/lifecycle/prompts/always.md`, line 3, replace `The current stage is under "Task state" below.` with:

```
Task state reaches this thread as messages in the conversation. Each one lists the stage, the task, its kind, the change or plan file, the worktree, the primary checkout, the workers and the base branch. The newest Task state message is in force.
```

The text must not contain the substring `# Task state`, because scenario 1 checks that the system prompt has no such heading. The other prompts say "under Task state" or "named under Task state". These still read correctly and stay as they are.

### 5. The live check is a plain Node script run through the `pi` CLI

`plugins/lifecycle/test/live/task-state-cache.live.mjs`, plain ESM JavaScript. It does not match `test/**/*.test.ts`, so `pnpm test` and CI never run it. It spends real Claude subscription tokens, which the user accepted.

It does this, and exits 1 with a one-line reason on any failure:

1. Resolve the repository root from the script's own path (`../../../..`). Fail when `node_modules/.bin/pi` or `node_modules/pi-claude-bridge/src/index.ts` is missing ("run pnpm install first").
2. Make a temporary folder with `mkdtemp`. In `main/`: `git init -b main`, write `openspec/config.yaml` (`schema: spec-driven`), `openspec/lifecycle.json` (`{"base":"main"}`) and `README.md`, and commit. Add a worktree `wt/` on branch `pi/cache-check`. Write `wt/.pi-gui/bundled-plugins/lifecycle/state.json` as `{"stage":"discuss","taskName":"Cache check"}`.
3. Run `pi` with `cwd` = `wt/` and these arguments, with a 180-second timeout:
   `-p -ne --no-skills --no-context-files --no-mcp --no-tools -e <root>/node_modules/pi-claude-bridge/src/index.ts -e <root>/plugins/lifecycle/extensions/lifecycle.ts --model claude-bridge/claude-haiku-5-5 --session-dir <tmp>/sessions --session-id cache-check <prompt>`
   Run 1 prompt: `Here is some reference code. Reply with only the word OK.\n\n` followed by the text of `plugins/lifecycle/extensions/lifecycle.ts`. Fail when `pi` exits non-zero.
4. Rewrite `state.json` as `{"stage":"design","taskName":"Cache check"}`. This is the state change `set_stage` writes; the Task state block reads only `state.json` and the worker record.
5. Run `pi` again with the same arguments and the prompt `What is the stage in the newest Task state? Reply with only that one word.`
6. Read the one `.jsonl` file in `<tmp>/sessions`. Take the entries after the last `message` entry with `role` `user`. Check:
   - a `custom_message` entry with `customType` `lifecycle-task-state` whose `content` contains `- Stage: design`;
   - the last `message` entry with `role` `assistant` has `stopReason` other than `error`, and its text matches `/\bdesign\b/i`;
   - its `usage` gives `cacheRead / (input + cacheRead + cacheWrite) >= 0.8`.
7. Print both runs' `input`, `cacheRead` and `cacheWrite`. Remove the temporary folder on success. Keep it and print its path on failure.

Why Haiku 5.5: prompt caching through the bridge works the same for every Claude model; Haiku is the cheapest. Why `--no-tools`: the model only answers in text, so the runs are short and the same every time. Why the lifecycle source as filler: random words made the model refuse (spike 2).

### 6. Test helpers

- `plugins/lifecycle/test/support/harness.ts`:
  - Add `const sessionMessages: unknown[] = [];` and give the fake `ctx.sessionManager` a `buildSessionProjection: () => ({ messages: sessionMessages })`.
  - Change the fake `sendMessage` to `(message, options) => ...`. When `message.customType === "lifecycle-task-state"`, push `{ content: message.content, display: message.display, deliverAs: options?.deliverAs }` to a new array `taskStates`, and push `{ role: "custom", customType: message.customType, content: message.content, display: message.display }` to `sessionMessages`, as pi would store it. Do not push it to `messages`, so existing tests that count `messages` keep passing. Push every other message to `messages` as today.
  - Return `taskStates` and `sessionMessages` from `harness()`, and a helper `taskState(): string` that returns the `content` of the last entry of `taskStates`, or `""` when there is none.
  - Add a method `restart()`: `handlers.clear(); tools.clear(); started = undefined;`. The next call loads the plugin again and runs `session_start` on the same `ctx`, root and `sessionMessages`.
- Every other fake `sessionManager` whose test fires `before_agent_start` gets `buildSessionProjection: () => ({ messages: [] })`, and its fake `pi` gets a `sendMessage` when it has none. These are in `lifecycle-workers.test.ts`, `lifecycle-helpers.test.ts`, `lifecycle-role-recovery.test.ts`, `lifecycle-setup-offer.test.ts` and `role-guard.test.ts`. In `lifecycle-workers.test.ts`, the fake `sendMessage` records Task state contents, and the `thread` object gets `taskState(): Promise<string>`, which fires `before_agent_start` like `systemPrompt()` does and returns the newest recorded Task state content.

## Spikes

All spikes ran in `/tmp/spike423`, outside the worktree, with the `pi` CLI and the claude-bridge from the primary checkout's `node_modules` (pi-claude-bridge 0.13.2 with the repository's patch), on `claude-bridge/claude-haiku-5-5`, with `-p -ne --no-skills --no-context-files --no-mcp --no-tools`.

1. **Current code, the cost is real and measurable.** The current lifecycle plugin in a temporary task worktree. Run 1 with a large prompt wrote 89,937 tokens to cache. Run 2 with no change read 87,944 and wrote 2,034 (ratio 0.98). After writing `stage: design` to `state.json`, run 3 read 3,510 and wrote 85,155 (ratio 0.04). So the check in Decision 5 tells the two cases apart by a wide margin, and running it against today's code fails.
2. **Random filler is refused.** A prompt of 30,000 random Greek-letter words got "API Error: Haiku 5.5 can't help with this" from the model's safety filter. Real source code as filler works.
3. **The new design works on the bridge.** A small stand-in extension: a fixed system prompt addition, and the Task state as a `display: false` custom message sent with `pi.sendMessage(..., { deliverAs: "nextTurn" })` only when it differs from the newest one in `buildSessionProjection().messages`. Run 1 sent the message (stored right after the user message). Run 2 with no change sent none, read 42,816 and wrote 2,036. After the stage change, run 3 sent the message, read 44,827 and wrote 91 (ratio 0.998), and the model answered "design". The same run with the handler's returned `message` instead of `nextTurn` gave read 45,100 and write 67 and also answered "design".
4. **pi behaviour, read from the code.** `emitBeforeAgentStart` keeps one `message` per handler result. `_prepareRun` appends pending `nextTurn` messages after the run's first message and after `before_agent_start`. `buildSessionProjection` applies compaction and follows the current leaf. pi's base system prompt has no date or time.

## Other per-run content in the system prompt

Every other part of the system prompt the plugins add was checked. Each changes only at a one-off event, so this change leaves them as they are.

| Content                                                                              | Where                                                          | When it changes                                                                                                                      |
| ------------------------------------------------------------------------------------ | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Role prompt, `helper`, `# Brief problem`                                             | `lifecycle.ts`                                                 | When the role is assigned or blocked, at the start of the thread.                                                                    |
| `ask` section                                                                        | `lifecycle.ts`, `mayAskUser(...)`                              | With the role assignment.                                                                                                            |
| `workflow-lead` section                                                              | `lifecycle.ts`, flag `pi-gui-workflow-lead`                    | Never; the flag is set when the thread starts.                                                                                       |
| `backlog` / `no-backlog`, `lead-backlog`, `out-of-scope` / `out-of-scope-no-backlog` | `lifecycle.ts`, `place.hasBacklog`                             | Once, when a backlog is created mid-thread.                                                                                          |
| The designer's confirmed understanding                                               | `lifecycle.ts`, `state.understanding`                          | Once, when design starts. Again only if the task is reopened and the user confirms a new summary.                                    |
| Setup failure section, "Lifecycle set up for the next thread" section                | `lifecycle.ts`                                                 | Added in the run where setup fails or runs, removed when setup succeeds or in the next run. A setup event, at most twice per thread. |
| `passive` / `no-lifecycle`                                                           | `lifecycle.ts`, `place`                                        | Only when lifecycle setup runs.                                                                                                      |
| Epic workflow section                                                                | `apps/desktop/electron/workflows/workflow-runtime.ts`          | When the workflow starts, and when it ends. Its text holds only the parent task id and title.                                        |
| Mermaid guideline                                                                    | `apps/desktop/electron/orchestration/orchestration-runtime.ts` | Never.                                                                                                                               |
| Prompt files read from disk                                                          | `prompt(name)`                                                 | Only when pi-gui is updated.                                                                                                         |

No other per-run content was found. The tool list (which comes before the system prompt in the cache order) also changes when tools are added mid-thread, such as the backlog MCP tools. That is outside this change.

## Cache TTL finding (for the pull request only)

Claude Code gives a subscriber the 1h cache TTL for the main conversation, but 5m while the account uses overage. Bridge writes used 1h until about 22:00 UTC on Dec 15 and 5m since, with no Claude Code version change. The decision is TASK-423.6. The pull request description reports this; the code does not change for it.

## Review bar

The scenario checks prove:

- In the plugin's `before_agent_start` handler, with a fake pi: the system prompt is byte-for-byte the same across a stage change and a new worker, it has no `# Task state` heading, and it says Task state arrives as messages.
- The Task state message is sent with `customType` `lifecycle-task-state`, `display` false and `deliverAs: "nextTurn"`, and holds the new stage and workers.
- The send decision: nothing when the conversation's newest Task state equals the current one (also after a reload of the plugin), and a new message when the conversation holds none (as after compaction).
- The existing kind, worker and workflow-thread lines are still given, now in the message.
- Live, through the real claude-bridge on Haiku 5.5 with the `pi` CLI: the run after a stage change reads at least 80% of its prompt from cache, and the model sees the new stage.

Left out, accepted as risk:

- The pi-gui Electron app is not driven. The plugin runs the same way under the `pi` CLI, which uses the same pi runtime. Whether pi-gui hides `display: false` messages in the transcript is not checked.
- pi's real compaction is not run. The unit test models it with a projection that holds only a compaction summary. That pi drops compacted custom messages from the projection was read from the code, not tested.
- Other Claude models (Opus, Sonnet) and OpenAI models are not run live. The cache rule is the same byte-prefix rule.
- The 1h versus 5m TTL is not checked.
- The live check depends on a signed-in Claude Code on the machine. Without one it fails; it does not skip.

## Review fix round 1

- Decision 7. pi retries a run after an overflow compaction with `agent.continue()`, without `before_agent_start`. So the plugin also handles `session_compact`. When `willRetry` is true and the conversation's newest Task state is not the current one, it sends the Task state with `deliverAs: "steer"`, and pi puts it in the retried request. When `willRetry` is false it does nothing, because a steer would start an extra model turn. The next run's `before_agent_start` covers that case. A spike on a copy of the plugin made the reviewer's overflow repro pass (exit 0, and exit 1 without the handler).
- The review bar now also covers pi's real overflow compaction and retry. A test runs the `pi` CLI with a local fake provider, with no network and no tokens. Threshold and manual compaction are still covered only through the next run's `before_agent_start`.
- The live check now grades the first and only assistant turn after the second user message. It requires the new Task state message to come before that turn.

## Review fix round 2

- Decision 7 is replaced. A steer from `session_compact` waits behind any user steer already queued. So the plugin now handles pi's `context` event, which pi fires before every model request. When a request holds no Task state message, the handler adds the current block right after the compaction summary, only to that request. A normal run never hits this, because `before_agent_start` saves a Task state message first. Accepted cost: after such a retry, the next run saves the Task state at the end, and the added block disappears from the middle. The cache is written again from the compaction summary on, once. This happens only right after a compaction, which writes the cache again anyway.
- The overflow test passes its large prompt as an `@file` argument, because Linux limits one argument to 128 KiB.
