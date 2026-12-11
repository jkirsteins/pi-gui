# Tasks

Read `design.md` first. It names every file, function, signature, tool call and report line. Write each test first and see it fail, then make it pass. Title each test exactly as the name in its scenario's "Verified by" line. Commit and push after each scenario that passes. Run `pnpm install` once in the worktree before the first test.

The plugin must not run the `backlog` command line. It calls the backlog MCP tools through `ctx.executeTool` only.

## 1. Backlog update function

- [ ] 1.1 In `plugins/lifecycle/test/backlog.test.ts`, write "a merged task sets its backlog task to done with the pull request in the final summary". Add `TaskEnding`, `ToolCaller`, `BacklogFinish` and `finishBacklogTask` to `plugins/lifecycle/src/backlog.ts` (design Decision 1, steps 1 to 4 and 6). Verify the scenario's command passes.
- [ ] 1.2 Write "a completed task sets its backlog task to done with the reason in the final summary". Verify it passes.
- [ ] 1.3 Write "a closed task leaves its backlog task open and appends a drop note". Implement step 5. Verify it passes.
- [ ] 1.4 Write "a backlog task already done or already noted is left unchanged" (design Decision 2). Verify it passes.
- [ ] 1.5 Write "backlog problems are reported as skipped and never thrown". Implement step 7 and the skip lines of steps 1 to 3. Verify it passes.

## 2. Wiring into set_stage

- [ ] 2.1 Create `plugins/lifecycle/test/lifecycle-backlog-close.test.ts` with "set_stage done still ends the task when the backlog task cannot be updated" and "set_stage done with no linked backlog task calls no backlog tool" (design Decision 4). Change `setStage` in `plugins/lifecycle/extensions/lifecycle.ts` to take an `ExtensionToolContext` and add the call (design Decision 3). Verify both scenarios' commands pass.

## 3. Lead prompt

- [ ] 3.1 In `plugins/lifecycle/test/prompts.test.ts`, write "the lead is told that done updates the linked backlog task". Add this line to the Done section of `plugins/lifecycle/prompts/lead.md`: "- `set_stage` with `stage: \"done\"` updates the linked backlog task for you: merged or completed sets it to Done with a final summary, closed leaves it open with a note. The result says what happened. Do not change that backlog task by hand." Verify the scenario's command passes.

## 4. Checks

- [ ] 4.1 Run `pnpm --filter pi-lifecycle test`, the lifecycle typecheck, and the repository checks in `docs/ci-baseline.md` that cover `plugins/lifecycle`. Run `grep -n '"backlog"' plugins/lifecycle/src/backlog.ts` and confirm the only `backlog` process calls are the existing ones in `setUpBacklog`. Fix what fails.

## Review fix round 1

These fixes keep every scenario's wording and check command. Item R1.1 replaces design Decision 1 step 5's "contains the note" with "has the note as a whole line". Make each test change first and see it fail against today's code, then fix the code. Run the three commands named at the end of this section.

- [x] R1.1 Drop note match on the whole line (finding at `plugins/lifecycle/src/backlog.ts:152`).
  - Test first: in `plugins/lifecycle/test/backlog.test.ts`, extend the test "a closed task leaves its backlog task open and appends a drop note". After the existing assertions, add a second case. The view is `viewText("To Do", 'Lifecycle task "Fix pnpm check" was dropped: The approach failed first')`, with `[EDIT]: reply("ok")`, and the reason is "The approach failed". Assert that the line is `Backlog task TASK-77: left open, note added.` and that `calls[1]` deep-equals `{ name: EDIT, args: { id: "TASK-77", notesAppend: ['Lifecycle task "Fix pnpm check" was dropped: The approach failed'] } }`. Today this case fails, because the shorter note is a substring of the longer one.
  - Fix: in `finishBacklogTask`, replace `if (viewText.includes(note))` with `if (hasLine(viewText, note))`. Add this module-level helper next to `lastLine`: `const hasLine = (text: string, line: string) => text.split("\n").some((l) => l.trim() === line);`. Backlog.md writes each appended note on its own line, with a blank line between notes (design spike), so the whole-line match finds the same note and nothing else.
  - The existing "a backlog task already done or already noted is left unchanged" test keeps passing, because its note is on its own line.
- [x] R1.2 The missing-status check must prove that no edit is tried (finding at `plugins/lifecycle/test/backlog.test.ts:200`).
  - In the test "backlog problems are reported as skipped and never thrown", change the `noStatus` case. Build it with `caller({ [VIEW]: reply("Task TASK-77 - Thing\n"), [EDIT]: reply("ok") })`. Assert with `assert.equal` that the line is exactly `Backlog task TASK-77: skipped, its status could not be read.`, and that `noStatus.calls` deep-equals `[{ name: VIEW, args: { id: "TASK-77" } }]`. With the status guard removed, the updater calls the edit, gets "ok" and returns "set to Done", so the test fails.
  - No code change. The guard in `finishBacklogTask` is already right.
- [x] R1.3 The stub answers `task_view` only for the linked task (finding at `plugins/lifecycle/test/backlog.test.ts:94`).
  - In the `caller` helper in `plugins/lifecycle/test/backlog.test.ts`, change `executeTool` so that when `name === VIEW` and `(args as { id?: unknown }).id !== "TASK-77"`, it records the call and returns `reply(\`Task ${String((args as { id?: unknown }).id)} not found.\`, true)`. In every other case it keeps today's behaviour. Then a view of any other ID gives the real not-found error. The four ending and repeat tests then fail, because each one asserts an edit call or a line that needs the "To Do", "In Progress" or "Done" view of TASK-77.
  - In the test "a merged task sets its backlog task to done with the pull request in the final summary", also assert that `calls[0]` deep-equals `{ name: VIEW, args: { id: "TASK-77" } }`.
  - No code change.
- [x] R1.4 Run these three commands and record their results in the review log: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/backlog.test.ts "a closed task leaves its backlog task open and appends a drop note"`, `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/backlog.test.ts "backlog problems are reported as skipped and never thrown"`, and `pnpm --filter pi-lifecycle test`. Then mark the three BLOCKING findings in `.pi/task/review-log.md` as fixed, commit and push.

Refuted findings: none.
