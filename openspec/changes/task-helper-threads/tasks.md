## 0. Set up

- [ ] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario.
- [ ] 0.2 Run `pnpm install` in the worktree. Without it, `plugins/lifecycle/test/prompts.test.ts` cannot load `marked`.

## 1. Tests first (each fails before section 2)

All tests are in `plugins/lifecycle/test/`. Run each one with the `Verified by` command of its scenario.

- [ ] 1.1 `lifecycle-workers.test.ts`:
  - In `threadIn`, change `create` so it builds `const input = { prompt }`, passes that object as the event's `input`, and returns it as `input` next to `verdict` and `answer`.
  - Replace the test "a child thread without a brief is refused in a task worktree" with "any thread in a task may start helper threads without a brief". The lead (`threadIn(wt, "lead")`) calls `create("Look into the flaky test")` twice. A second thread (`threadIn(wt, "impl")`) first gets `input(IMPLEMENTER)`, then calls `create("Look into the flaky test")`. Assert each verdict is `undefined` and each returned `input.prompt` equals "Look into the flaky test".
  - Add "a helper thread is not recorded and reserves no role". In a fresh `taskWorktree()`, the lead calls `create("Look into the flaky test")` and answers it with `{ childSessionId: "sess-h", childThreadId: "thr-h" }`. Assert `existsSync(join(wt, ".pi-gui", "bundled-plugins", "lifecycle", "workers.json"))` is false. Then assert `(await lead.create(IMPLEMENTER)).verdict` is `undefined`.
  - Add "briefed workers keep their rules when helpers are allowed". The lead runs `created(IMPLEMENTER, "1")`, then `created("Look into the flaky test", "h")`. Then it calls `create` with each of these prompts, in order: `"Role: implementer Task: demo\nGo."`, `"Role: wizard | Task: demo\nGo."`, `"Role: implementer | Effort: high | Task: demo\nGo."`, `"Role: lead | Task: demo\nGo."`, `IMPLEMENTER`. Assert every verdict has `block: true`, and the reasons match, in order, `/Brief header not understood/`, `/Unknown role/`, `/Reason:/`, `/already has its lead/`, `/sess-1/`. Assert `readWorkers(wt)` deep-equals an object with only the key `implementer`, whose `sessionId` is `sess-1`.
  - Keep "a child thread outside a task worktree is not checked" unchanged.
- [ ] 1.2 `lifecycle-role-recovery.test.ts`:
  - Replace "a child thread without a brief is blocked and never leads" with "a child thread without a brief becomes a helper and never leads". Use `lateInput("Look into the flaky test", "Look into the flaky test", { parent: "parent-1" })`. Assert `saved.at(-1)?.data` deep-equals `{ kind: "helper" }`, no saved entry has `role: "lead"`, `models` and `efforts` are empty, and `name` is `undefined`.
  - Replace "a child thread saved as lead without a brief is blocked and cannot change the stage" with "a child thread saved as lead without a brief becomes a helper". Use `lateInput("Fix the sidebar", "Fix the sidebar", { parent: "parent-1", saved: { kind: "role", role: "lead" } })`. Assert `saved.at(-1)?.data` deep-equals `{ kind: "helper" }` and `models` is empty.
  - Add "a helper keeps its helper assignment after a restart and later messages". Add an option `laterTexts?: string[]` to `lateInput`. After the first `input` event, fire one more `input` event for each text in it. Use `lateInput("Look into the flaky test", "More please", { parent: "parent-1", saved: { kind: "helper" }, laterTexts: ["Role: implementer | Effort: medium | Task: Ship it\n\nBuild it."] })`. Assert `saved` is empty, `models` and `efforts` are empty, and `name` is `undefined`.
  - Keep "a child thread saved as lead takes the role from its first brief", "a thread without a parent leads as before" and "a child thread whose first message is a lead brief is blocked and cannot change the stage" unchanged.
- [ ] 1.3 New file `lifecycle-helpers.test.ts`. Build a fake pi like `lateInput` in `lifecycle-role-recovery.test.ts`: a git repository with a task worktree that has `openspec/config.yaml`, `getFlag` returning "parent-1" for `pi-gui-parent-session`, saved entries holding the first user message "Look into the flaky test", `registerTool` collecting tools by name, and `ctx.hasUI` false. Write the task state with `writeState(wt, { stage, taskName: "x", change: "x" })` before loading. Fire `session_start`, then `input` with "Look into the flaky test". Expose `toolCall(toolName, input)` (fires `tool_call` with a fresh `toolCallId`), `runTool(name, params)` (calls the registered tool's `execute("t", params, undefined, undefined, ctx)` and returns the first content text) and `systemPrompt()` (fires `before_agent_start` with `{ systemPrompt: "BASE", prompt: "Look into the flaky test", messageType: "user" }` and returns `systemPrompt`). Add these tests:
  - "a helper thread cannot start child threads": at stage build, call `toolCall("create_child_thread", { prompt: "Dig deeper" })` and `toolCall("create_child_thread", { prompt: "Role: reviewer | Task: x\nReview." })`. Assert both return `block: true` with a reason matching `/helper/`, and `workers.json` does not exist in the task folder.
  - "a helper thread cannot edit or write inside the worktree but can write outside it": for stage design and then stage build (a fresh worktree each), call `edit` and `write` on `join(wt, "src", "a.ts")`, `join(wt, "openspec", "changes", "x", "proposal.md")` and `join(wt, "backlog", "tasks", "t.md")`. Assert each returns `block: true` with a reason matching `/helper/` and `/outside the worktree/`. Call `write` on `join(mkdtempSync(join(tmpdir(), "helper-scratch-")), "notes.md")` and assert it returns `undefined`.
  - "a helper thread cannot change the stage, amend the contract or switch the task kind": at stage build, read the state file text, then call `runTool("set_stage", { stage: "pr" })`, `runTool("amend_contract", { reason: "x" })` and `runTool("switch_task_kind", { kind: "plan", reason: "x" })`. Assert each result matches `/Only the task lead/` and the state file text is unchanged.
  - "a helper turn gets the helper instructions and no brief problem": at stage build, assert `systemPrompt()` contains `readFileSync(new URL("../prompts/helper.md", import.meta.url), "utf8").trim()` and does not contain "# Brief problem". Assert that file contains "Do what your parent thread asked", "Report back to your parent thread", "Change nothing in this task", "outside the worktree" and "Do not start other threads".
- [ ] 1.4 `ask.test.ts`: add "a helper thread may not ask the user". Assert `mayAskUser(true, { kind: "helper" })` is false.
- [ ] 1.5 `prompts.test.ts`: add "the shared rules point to helper threads and forbid other agent CLIs through bash". Read `prompts/always.md` the way the test "the shared rules say the lead edits no files and the designer edits only the spec" does. Assert it contains "A helper thread edits nothing in this worktree.", "helper thread", "create_child_thread", "`Role:`", "`codex`", "`claude`" and "through bash".

## 2. Implementation

- [ ] 2.1 `plugins/lifecycle/src/assign.ts`:
  - Add `| { kind: "helper" }` to `Assignment`, and add "a helper" to its comment.
  - In `nextAssignment`, change the first line to `if (current.kind === "role" || current.kind === "helper") return { assignment: current };`.
  - In `toAssignment`, add `if (raw.kind === "helper") return { kind: "helper" };` as the first check.
- [ ] 2.2 `plugins/lifecycle/src/workers.ts`:
  - Change `CreateDecision` to `{ kind: "block"; reason: string } | { kind: "allow"; role: WorkerRole } | { kind: "helper" }`.
  - In `createDecision`, replace the whole `if (!brief) { return { kind: "block", ... } }` block with `if (!brief) return { kind: "helper" };`. Leave every other check as it is.
- [ ] 2.3 `plugins/lifecycle/src/guard.ts`: change the `role` parameter of `editAllowed` to `role?: Role | "helper"`. Right after the line that computes `outside`, add `if (role === "helper") return outside;`. Add "a helper edits only outside the worktree" to the function comment.
- [ ] 2.4 `plugins/lifecycle/src/ask.ts`: in `mayAskUser`, change the first line to `if (assignment.kind === "blocked" || assignment.kind === "helper") return false;`. Update its comment to "Workers and helpers put their questions to their parent; a thread with a broken brief does no work."
- [ ] 2.5 `plugins/lifecycle/extensions/lifecycle.ts`:
  - In `assignRole`, add `if (assignment.kind === "helper") return;` right after `if (!p.active) return;`.
  - In `assignRole`, replace the block `if (isChild && next.kind === "role" && (!brief || next.role === "lead")) { ... }` with two blocks. First: `if (isChild && next.kind === "role" && !brief) { remember({ kind: "helper" }); return; }`. Second: `if (isChild && next.kind === "role" && next.role === "lead") { next = { kind: "blocked", error: "This thread was started by another thread and cannot be the lead, so it has no role." }; brief = undefined; }`.
  - In `before_agent_start`, right after `if (assignment.kind === "role") add(assignment.role);`, add `if (assignment.kind === "helper") add("helper");`.
  - In the `tool_call` hook, in the `create_child_thread` branch, right after `if (!place?.active) return;`, add `if (assignment.kind === "helper") return { block: true, reason: "A helper thread starts no threads. Do the work yourself and report to your parent thread in your final reply." };`. Leave the rest of the branch as it is: a `helper` decision falls through to `return` without a reservation.
  - In the `edit`/`write` part of the same hook, compute `const role = assignment.kind === "role" ? assignment.role : assignment.kind === "helper" ? ("helper" as const) : undefined;`. Pass it to `editAllowed`. In the reason chain, insert this case right before the `role === "lead"` case: `role === "helper" ? "A helper thread changes nothing in the task worktree. Write scratch files in a folder outside the worktree, and report to your parent thread." : ...`.
- [ ] 2.6 New file `plugins/lifecycle/prompts/helper.md`, with exactly this text:

  ```markdown
  # Your role: helper

  Another thread of this task started you for research or a second opinion. You are a helper, not a worker.

  - Do what your parent thread asked. Nothing more.
  - Change nothing in this task. Do not edit or write files in the worktree, do not commit, do not push, and do not change the stage. The rules about committing and pushing in the shared rules do not apply to you.
  - Use folders outside the worktree for scratch files and spikes.
  - Do not start other threads. Do the work yourself.
  - Report back to your parent thread: put your findings in your final reply and stop. pi-gui passes that reply to your parent thread.
  ```

- [ ] 2.7 `plugins/lifecycle/prompts/always.md`:
  - At the end of rule 4, add the sentence: `A helper thread edits nothing in this worktree.`
  - Add rule 10 after rule 9: ``10. For research or an independent second opinion, start a helper thread: call `create_child_thread` with a prompt that does not start with a `Role:` header. Start as many as you need. A helper reports back and changes nothing in this worktree, and it starts no threads itself. Never run other agent CLIs, such as `codex` or `claude`, through bash.``

## 3. Finish

- [ ] 3.1 Run `node --test "plugins/lifecycle/test/**/*.test.ts"` and fix every failure. Run every `Verified by` command of this change.
- [ ] 3.2 Review the diff for unused code and duplicate paths. Commit and push after each passing scenario.
