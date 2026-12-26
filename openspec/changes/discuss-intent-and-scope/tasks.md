# Tasks

Run `pnpm install` in the worktree first. Without it, `prompts.test.ts` fails on a missing `marked` package and the desktop tests cannot build. `design.md` gives the exact prompt text, function names and test setup.

## 1. Lead prompt: Discuss method and summary shape

- [x] 1.1 In `plugins/lifecycle/test/prompts.test.ts`, update the test "the lead writes an understanding summary and the user confirms it on a card" to the phrases of its scenario: remove "Why:" and "3 to 5" from the list, add the new phrases, and assert that the Discuss section does not include "Why:". Add the test "the lead narrows the request, checks simpler options and cuts it to an MVP" with the phrases of its scenario. Both use `section(read("lead.md"), "Discuss")`. Confirm both fail on the current `lead.md`.
- [x] 1.2 In `plugins/lifecycle/prompts/lead.md`, replace line 7 of `## Discuss` with the five method bullets from `design.md`, and replace the shape sentence and template with the text from `design.md`. Change nothing else in the file.
- [x] 1.3 Run both `prompts.test.ts` scenario commands, then the whole file with `node --test plugins/lifecycle/test/prompts.test.ts`. All must pass.

## 2. Plugin: tag a discuss lead without a task name

- [x] 2.1 In `plugins/lifecycle/test/support/harness.ts`, add the option `sessionName?: string`. Keep the name in a local variable seeded from the option. `getSessionName` returns it, `setSessionName` sets it and counts the call, and the returned object gets `name()` and `nameSets()` accessors. Without the option, behaviour stays as today.
- [x] 2.2 Write `plugins/lifecycle/test/discuss-title.test.ts` with the test "a discuss lead without a task name is tagged Discuss in front of its title", following its scenario. Use `harness({ role: "lead", state: { stage: "discuss" }, sessionName: "New thread" })` and `beforeAgentStart()` for each run; set the name to "Shape the intake" through the harness between runs; use `call("set_stage", ...)` for the `task_name` step. For the nameless lead, use a second harness without `sessionName` and assert `nameSets()` is 0 after a run. Confirm the test fails on the current code.
- [x] 2.3 In `nameLead` in `plugins/lifecycle/extensions/lifecycle.ts`, implement the no-task-name branch from `design.md`.
- [x] 2.4 Run the `discuss-title.test.ts` scenario command, then `pnpm --filter ./plugins/lifecycle test` (or `node --test "plugins/lifecycle/test/**/*.test.ts"`) to check no naming test broke.

## 3. Desktop: the generated title keeps the stage tag

- [x] 3.1 In `apps/desktop/tests/core/new-thread-auto-title.spec.ts`, add the test "a stage tag set before the generated title lands is kept". Use `writeProjectExtension(workspacePath, "tag.ts", source)` with an extension whose `before_agent_start` handler reads `pi.getSessionName()` and, when it is set and does not start with "[Discuss] ", calls `pi.setSessionName("[Discuss] " + name)`. Then `setDeferredThreadTitleMode`, `startThreadViaIpc` with a prompt, assert the row badge and "New thread", `resolveDeferredThreadTitleEventually(harness, "Shape the intake")`, and assert the title in `getDesktopState` and the row as the scenario says. Confirm it fails on the current code (the title stays "[Discuss] New thread").
- [x] 3.2 Add `placeholderStageTag` to `apps/desktop/electron/conversation/thread-title-constants.ts` and use it in `generateAndApplyAutoTitle` in `apps/desktop/electron/workspace/app-store-worktree.ts`, as `design.md` says.
- [x] 3.2a In `updateSessionRecord` in `apps/desktop/electron/conversation/app-store-session-state.ts`, use `placeholderStageTag` for both the snapshot title and the current title in the stale-placeholder guard, as `design.md` says (done in commit 859ad4acb).
- [ ] 3.2b Write `apps/desktop/tests/unit/session-title-guard.spec.ts` with the test "a late placeholder snapshot does not replace a resolved title", following its scenario in `specs/thread-auto-title/spec.md`. Call `updateSessionRecord` from `apps/desktop/electron/conversation/app-store-session-state.ts` with a minimal `SessionRecord` (cast as needed), `snapshot: { title }`, `transcript: []` and the other options `undefined`. Check that it fails with the guard from before commit 859ad4acb (for example, revert the guard lines locally, run, and restore), then run its scenario command. It must pass.
- [x] 3.3 In `apps/desktop/tests/core/sidebar-stage-badge.spec.ts`, seed a thread titled "[Discuss] Shape the intake" in `launchWithBadges`, and add the test "discuss badge text is legible": `expectLegibleBadge("light", ["discuss"])` then `expectLegibleBadge("dark", ["discuss"])`, like "closed badge text is legible". Change no existing test.
- [x] 3.4 Run the scenario commands for `new-thread-auto-title` and "discuss badge text is legible". Then run the whole `test:core:new-thread-auto-title` and `test:core:sidebar-stage-badge` scripts to check no other test there broke. All must pass.
