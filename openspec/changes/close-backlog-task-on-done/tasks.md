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
