## 0. Set up

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario.
- [x] 0.2 Run `pnpm install` in the worktree. Without it, `plugins/lifecycle/test/prompts.test.ts` cannot load `marked`.

## 1. Tests first (each fails before section 2)

All tests are in `plugins/lifecycle/test/`. Run each one with the `Verified by` command of its scenario.

- [x] 1.1 `lifecycle-workers.test.ts`:
  - In `threadIn`, change `create` so it builds `const input = { prompt }`, passes that object as the event's `input`, and returns it as `input` next to `verdict` and `answer`.
  - Replace the test "a child thread without a brief is refused in a task worktree" with "any thread in a task may start helper threads without a brief". The lead (`threadIn(wt, "lead")`) calls `create("Look into the flaky test")` twice. A second thread (`threadIn(wt, "impl")`) first gets `input(IMPLEMENTER)`, then calls `create("Look into the flaky test")`. Assert each verdict is `undefined` and each returned `input.prompt` equals "Look into the flaky test".
  - Add "a helper thread is not recorded and reserves no role". In a fresh `taskWorktree()`, the lead calls `create("Look into the flaky test")` and answers it with `{ childSessionId: "sess-h", childThreadId: "thr-h" }`. Assert `existsSync(join(wt, ".pi-gui", "bundled-plugins", "lifecycle", "workers.json"))` is false. Then assert `(await lead.create(IMPLEMENTER)).verdict` is `undefined`.
  - Add "briefed workers keep their rules when helpers are allowed". The lead runs `created(IMPLEMENTER, "1")`, then `created("Look into the flaky test", "h")`. Then it calls `create` with each of these prompts, in order: `"Role: implementer Task: demo\nGo."`, `"Role: wizard | Task: demo\nGo."`, `"Role: implementer | Effort: high | Task: demo\nGo."`, `"Role: lead | Task: demo\nGo."`, `IMPLEMENTER`. Assert every verdict has `block: true`, and the reasons match, in order, `/Brief header not understood/`, `/Unknown role/`, `/Reason:/`, `/already has its lead/`, `/sess-1/`. Assert `readWorkers(wt)` deep-equals an object with only the key `implementer`, whose `sessionId` is `sess-1`.
  - Keep "a child thread outside a task worktree is not checked" unchanged.
- [x] 1.2 `lifecycle-role-recovery.test.ts`:
  - Replace "a child thread without a brief is blocked and never leads" with "a child thread without a brief becomes a helper and never leads". Use `lateInput("Look into the flaky test", "Look into the flaky test", { parent: "parent-1" })`. Assert `saved.at(-1)?.data` deep-equals `{ kind: "helper" }`, no saved entry has `role: "lead"`, `models` and `efforts` are empty, and `name` is `undefined`.
  - Replace "a child thread saved as lead without a brief is blocked and cannot change the stage" with "a child thread saved as lead without a brief becomes a helper". Use `lateInput("Fix the sidebar", "Fix the sidebar", { parent: "parent-1", saved: { kind: "role", role: "lead" } })`. Assert `saved.at(-1)?.data` deep-equals `{ kind: "helper" }` and `models` is empty.
  - Add "a helper keeps its helper assignment after a restart and later messages". Add an option `laterTexts?: string[]` to `lateInput`. After the first `input` event, fire one more `input` event for each text in it. Use `lateInput("Look into the flaky test", "More please", { parent: "parent-1", saved: { kind: "helper" }, laterTexts: ["Role: implementer | Effort: medium | Task: Ship it\n\nBuild it."] })`. Assert `saved` is empty, `models` and `efforts` are empty, and `name` is `undefined`.
  - Keep "a child thread saved as lead takes the role from its first brief", "a thread without a parent leads as before" and "a child thread whose first message is a lead brief is blocked and cannot change the stage" unchanged.
- [x] 1.3 New file `lifecycle-helpers.test.ts`. Build a fake pi like `lateInput` in `lifecycle-role-recovery.test.ts`: a git repository with a task worktree that has `openspec/config.yaml`, `getFlag` returning "parent-1" for `pi-gui-parent-session`, saved entries holding the first user message "Look into the flaky test", `registerTool` collecting tools by name, and `ctx.hasUI` false. Write the task state with `writeState(wt, { stage, taskName: "x", change: "x" })` before loading. Fire `session_start`, then `input` with "Look into the flaky test". Expose `toolCall(toolName, input)` (fires `tool_call` with a fresh `toolCallId`), `runTool(name, params)` (calls the registered tool's `execute("t", params, undefined, undefined, ctx)` and returns the first content text) and `systemPrompt()` (fires `before_agent_start` with `{ systemPrompt: "BASE", prompt: "Look into the flaky test", messageType: "user" }` and returns `systemPrompt`). Add these tests:
  - "a helper thread cannot start child threads": at stage build, call `toolCall("create_child_thread", { prompt: "Dig deeper" })` and `toolCall("create_child_thread", { prompt: "Role: reviewer | Task: x\nReview." })`. Assert both return `block: true` with a reason matching `/helper/`, and `workers.json` does not exist in the task folder.
  - "a helper thread cannot edit or write inside the worktree but can write outside it": for stage design and then stage build (a fresh worktree each), call `edit` and `write` on `join(wt, "src", "a.ts")`, `join(wt, "openspec", "changes", "x", "proposal.md")` and `join(wt, "backlog", "tasks", "t.md")`. Assert each returns `block: true` with a reason matching `/helper/` and `/outside the worktree/`. Call `write` on `join(mkdtempSync(join(tmpdir(), "helper-scratch-")), "notes.md")` and assert it returns `undefined`.
  - "a helper thread cannot change the stage, amend the contract or switch the task kind": at stage build, read the state file text, then call `runTool("set_stage", { stage: "pr" })`, `runTool("amend_contract", { reason: "x" })` and `runTool("switch_task_kind", { kind: "plan", reason: "x" })`. Assert each result matches `/Only the task lead/` and the state file text is unchanged.
  - "a helper turn gets the helper instructions and no brief problem": at stage build, assert `systemPrompt()` contains `readFileSync(new URL("../prompts/helper.md", import.meta.url), "utf8").trim()` and does not contain "# Brief problem". Assert that file contains "Do what your parent thread asked", "Report back to your parent thread", "Change nothing in this task", "outside the worktree" and "Do not start other threads".
- [x] 1.4 `ask.test.ts`: add "a helper thread may not ask the user". Assert `mayAskUser(true, { kind: "helper" })` is false.
- [x] 1.5 `prompts.test.ts`: add "the shared rules point to helper threads and forbid other agent CLIs through bash". Read `prompts/always.md` the way the test "the shared rules say the lead edits no files and the designer edits only the spec" does. Assert it contains "A helper thread edits nothing in this worktree.", "helper thread", "create_child_thread", "`Role:`", "`codex`", "`claude`" and "through bash".

## 2. Implementation

- [x] 2.1 `plugins/lifecycle/src/assign.ts`:
  - Add `| { kind: "helper" }` to `Assignment`, and add "a helper" to its comment.
  - In `nextAssignment`, change the first line to `if (current.kind === "role" || current.kind === "helper") return { assignment: current };`.
  - In `toAssignment`, add `if (raw.kind === "helper") return { kind: "helper" };` as the first check.
- [x] 2.2 `plugins/lifecycle/src/workers.ts`:
  - Change `CreateDecision` to `{ kind: "block"; reason: string } | { kind: "allow"; role: WorkerRole } | { kind: "helper" }`.
  - In `createDecision`, replace the whole `if (!brief) { return { kind: "block", ... } }` block with `if (!brief) return { kind: "helper" };`. Leave every other check as it is.
- [x] 2.3 `plugins/lifecycle/src/guard.ts`: change the `role` parameter of `editAllowed` to `role?: Role | "helper"`. Right after the line that computes `outside`, add `if (role === "helper") return outside;`. Add "a helper edits only outside the worktree" to the function comment.
- [x] 2.4 `plugins/lifecycle/src/ask.ts`: in `mayAskUser`, change the first line to `if (assignment.kind === "blocked" || assignment.kind === "helper") return false;`. Update its comment to "Workers and helpers put their questions to their parent; a thread with a broken brief does no work."
- [x] 2.5 `plugins/lifecycle/extensions/lifecycle.ts`:
  - In `assignRole`, add `if (assignment.kind === "helper") return;` right after `if (!p.active) return;`.
  - In `assignRole`, replace the block `if (isChild && next.kind === "role" && (!brief || next.role === "lead")) { ... }` with two blocks. First: `if (isChild && next.kind === "role" && !brief) { remember({ kind: "helper" }); return; }`. Second: `if (isChild && next.kind === "role" && next.role === "lead") { next = { kind: "blocked", error: "This thread was started by another thread and cannot be the lead, so it has no role." }; brief = undefined; }`.
  - In `before_agent_start`, right after `if (assignment.kind === "role") add(assignment.role);`, add `if (assignment.kind === "helper") add("helper");`.
  - In the `tool_call` hook, in the `create_child_thread` branch, right after `if (!place?.active) return;`, add `if (assignment.kind === "helper") return { block: true, reason: "A helper thread starts no threads. Do the work yourself and report to your parent thread in your final reply." };`. Leave the rest of the branch as it is: a `helper` decision falls through to `return` without a reservation.
  - In the `edit`/`write` part of the same hook, compute `const role = assignment.kind === "role" ? assignment.role : assignment.kind === "helper" ? ("helper" as const) : undefined;`. Pass it to `editAllowed`. In the reason chain, insert this case right before the `role === "lead"` case: `role === "helper" ? "A helper thread changes nothing in the task worktree. Write scratch files in a folder outside the worktree, and report to your parent thread." : ...`.
- [x] 2.6 New file `plugins/lifecycle/prompts/helper.md`, with exactly this text:

  ```markdown
  # Your role: helper

  Another thread of this task started you for research or a second opinion. You are a helper, not a worker.

  - Do what your parent thread asked. Nothing more.
  - Change nothing in this task. Do not edit or write files in the worktree, do not commit, do not push, and do not change the stage. The rules about committing and pushing in the shared rules do not apply to you.
  - Use folders outside the worktree for scratch files and spikes.
  - Do not start other threads. Do the work yourself.
  - Report back to your parent thread: put your findings in your final reply and stop. pi-gui passes that reply to your parent thread.
  ```

- [x] 2.7 `plugins/lifecycle/prompts/always.md`:
  - At the end of rule 4, add the sentence: `A helper thread edits nothing in this worktree.`
  - Add rule 10 after rule 9: ``10. For research or an independent second opinion, start a helper thread: call `create_child_thread` with a prompt that does not start with a `Role:` header. Start as many as you need. A helper reports back and changes nothing in this worktree, and it starts no threads itself. Never run other agent CLIs, such as `codex` or `claude`, through bash.``

## 3. Finish

- [x] 3.1 Run `node --test "plugins/lifecycle/test/**/*.test.ts"` and fix every failure. Run every `Verified by` command of this change.
- [x] 3.2 Review the diff for unused code and duplicate paths. Commit and push after each passing scenario.

## Review fix round 1

All 8 findings are accepted. All of them are test-only fixes. No scenario text and no `Verified by` command changes, so there is no contract change. Do not change product code. The designer checked every fix in a scratch copy of the plugin. Before the fix, each named check exits 0 with the reviewer's regression in place. After the fix, it exits 0 on the current code and 1 with the regression.

Findings 3 and 6 are about tests this PR did not change ("a child thread outside a task worktree is not checked" and "a child thread saved as lead takes the role from its first brief"). They are still in scope: both scenarios are part of this change's pinned criteria (they are carried over into this change's ADDED requirements), and the review rule asks whether each scenario's check proves it.

All edits are in `plugins/lifecycle/test/`.

- [x] R1.1 (finding 1, "Any thread starts helpers") In `lifecycle-workers.test.ts`, test "any thread in a task may start helper threads without a brief": right after `const lead = await threadIn(wt, "lead");`, add `await lead.input("Fix the flaky test");` and `assert.match(await lead.systemPrompt(), /# Your role: task lead/);`. Right after `await impl.input(IMPLEMENTER);`, add `assert.match(await impl.systemPrompt(), /# Your role: implementer/);`. Why it fails before the fix: the "lead" thread never got a message, so it had no role, and a regression that blocks helper creation only for real leads went unseen.
- [x] R1.2 (finding 2, "A helper is not recorded") In the same file, test "a helper thread is not recorded and reserves no role": right after `const lead = await threadIn(wt, "lead");`, add `await lead.input("Fix the flaky test");` and `assert.match(await lead.systemPrompt(), /# Your role: task lead/);`. Right after `const helper = await lead.create("Look into the flaky test");`, add `assert.equal(helper.verdict, undefined);`. Why: the caller was not the lead, and the result was delivered even if the call had been blocked.
- [x] R1.3 (finding 3, "Outside a task worktree") In the same file, test "a child thread outside a task worktree is not checked": right after `assert.equal(plain.verdict, undefined);`, add `await plain.answer({ childSessionId: "sess-plain", childThreadId: "thr-plain" });`. Why: the plain call's result was never delivered, so a regression that records a plain call's result outside a task worktree left the record unchanged.
- [x] R1.4 (finding 4, "Briefed workers keep their rules") In the same file, test "briefed workers keep their rules when helpers are allowed": after `assert.equal(workers.implementer?.sessionId, "sess-1");`, add `assert.equal(workers.implementer?.threadId, "thr-1");`. Why: a regression that wrote the helper's thread id `thr-h` into the implementer entry kept the session id and passed.
- [x] R1.5 (finding 5, "A child without a brief is a helper") In `lifecycle-role-recovery.test.ts`, test "a child thread without a brief becomes a helper and never leads": before `assert.deepEqual(saved.at(-1)?.data, { kind: "helper" });`, add `assert.equal(saved.at(-1)?.customType, "lifecycle-role");`. Why: a helper payload saved under another entry type, which a restart never reads back, passed.
- [x] R1.6 (finding 6, "A child saved as lead takes the role from its first brief") In the same file, test "a child thread saved as lead takes the role from its first brief": replace `assert.equal(models.length, 1);` with the role-table comparison that the test "a thread whose first message was a brief takes that role at a later message" already uses: read `roles.json` with `JSON.parse(readFileSync(new URL("../roles.json", import.meta.url), "utf8"))`, take `.implementer.model`, split it at the first `/` into `provider` and `id`, and assert `assert.deepEqual(models, [{ provider, id: id.join("/") }]);`. Why: setting the reviewer's model instead of the implementer's still counted one model change.
- [x] R1.7 (finding 7, "A child saved as lead without a brief becomes a helper") In the same file, test "a child thread saved as lead without a brief becomes a helper": before `assert.deepEqual(saved.at(-1)?.data, { kind: "helper" });`, add `assert.equal(saved.at(-1)?.customType, "lifecycle-role");`. Why: same as R1.5. With the wrong entry type, the saved lead stayed the last real role entry.
- [x] R1.8 (finding 8, "A helper stays a helper") In the same file:
  - In `lateInput`, after the `set_stage` call and before `return`, add `const prompt = (await handlers.get("before_agent_start")?.({ systemPrompt: "BASE", prompt: laterText, messageType: "user" }, ctx)) as { systemPrompt?: string } | undefined;`. Add `systemPrompt: prompt?.systemPrompt ?? ""` to the returned object.
  - In test "a helper keeps its helper assignment after a restart and later messages", also take `systemPrompt` from `lateInput`. At the end, add `assert.ok(systemPrompt.includes(readFileSync(new URL("../prompts/helper.md", import.meta.url), "utf8").trim()));` and `assert.ok(!systemPrompt.includes("# Brief problem"));`.
  - Why: a regression that restored the saved helper as `blocked`, and kept it blocked, also made no writes and no setting changes, so it passed.
- [x] R1.9 Run every `Verified by` command of the 8 scenarios above, then `node --test "plugins/lifecycle/test/**/*.test.ts"`. Commit as "Strengthen helper scenario checks (review fix round 1)" and push.

Refuted: none.
