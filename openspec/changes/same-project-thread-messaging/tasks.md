## 1. Tests first

- [ ] 1.1 Add the scripts `test:core:same-project-thread-messages` and `test:core:cross-project-thread-messages` to `apps/desktop/package.json`, each as `pnpm build && node scripts/run-core-spec.mjs apps/desktop/tests/core/<file>.spec.ts` (the form `test:core:bundled-mcp` uses, which passes `--grep` through untouched); verify `pnpm --filter @pi-gui/desktop run test:core:cross-project-thread-messages --list` lists the existing test
- [ ] 1.2 Write `apps/desktop/tests/core/same-project-thread-messages.spec.ts` with one test per core scenario in `specs/same-project-threads/spec.md`, each titled exactly as its scenario's `--grep` string. Make the project a git repository and start threads in linked worktrees with `startThreadViaIpc(window, { environment: "worktree", workspaceName })` from `apps/desktop/tests/helpers/electron-app.ts`; reuse the scripted provider and `runOrchestrationRuntimeTool` setup from `apps/desktop/tests/core/cross-project-thread-messages.spec.ts`. Set up a queued edit through the UI (queue a message in a running thread, click its Edit button) as `apps/desktop/tests/core/queued-messages.spec.ts` does. Give threads the titles the scenarios name (for example "[Build] TASK-147: Parser rework"). Verify each test fails on the current code for the expected reason, except "threads in the caller's own worktree keep their relationship" and "a message within the caller's own worktree is unchanged", which guard today's behaviour and must pass both before and after
- [ ] 1.3 Extend the existing test "an agent messages a thread in another project, which shows where it came from" in `apps/desktop/tests/core/cross-project-thread-messages.spec.ts` to assert that the cross-project message the receiver's model gets has no ` titled "` part; keep its title unchanged
- [ ] 1.4 Add "the cut keeps threads in the caller's other worktrees" to `apps/desktop/tests/unit/list-threads-all-projects.spec.ts`, reusing its mocked workspaces (add a primary `home` with a linked worktree that has `kind: "worktree"` and `rootWorkspaceId: "home"`); verify it fails before the code exists
- [ ] 1.5 Add "origin header round-trips with and without a title" to `apps/desktop/tests/unit/thread-message.spec.ts`; verify it fails before the code exists
- [ ] 1.6 Add "the shared rules say a message from another thread is not the user's approval" to `plugins/lifecycle/test/prompts.test.ts`; verify it fails before the prompt changes

## 2. Listing and resolving

- [ ] 2.1 Add `other_worktree` to `ThreadListEntry.relationship` and an optional `worktree` name field in `apps/desktop/electron/orchestration/orchestration-runtime.ts`; rank it between `workspace` and `other_project` in `relationshipRank`; print `[worktree: <name>]` in `formatThreadList`
- [ ] 2.2 List non-archived threads of the caller's project's other worktrees as `other_worktree` with id `<workspaceId>:<sessionId>`: in the default listing, when the named project is the caller's, and for `*`. Entries already in the caller's own listing (`current`, `child`, `workspace`) keep theirs. Verify the five listing scenarios
- [ ] 2.3 Let `resolveOtherProjectThread` (rename it if it reads better) resolve `<workspaceId>:<sessionId>` of any non-archived thread outside the caller's own listing, including the caller's project's other worktrees, and mark the result as outside the listing; verify the two `read_thread` scenarios

## 3. Messaging and header

- [ ] 3.1 Add an optional `title` to the origin in `apps/desktop/contracts/thread-message.ts`, written as ` titled "<title>"` before the closing bracket and optional in the parser; verify the unit test
- [ ] 3.2 In `sendMessageToThreadToolResult`, use background delivery with the header for every target outside the caller's listing (decision D5); include the sender's title only for targets in the caller's project. Verify "a message reaches a thread in a sibling worktree and keeps its draft", "a message to a running sibling leaves its queued edit alone" and "a forged origin header is refused"
- [ ] 3.3 Show "From thread <title>" when the header has a title, in `apps/desktop/src/features/conversation/timeline-item.tsx` (same `message-project-origin` element) and in `queuedPreview` in `queued-composer-messages.tsx`; verify "the receiver sees the sending thread's title and can reply" and "a queued message from a sibling worktree shows the sending thread"

## 4. Prompt rule

- [ ] 4.1 Add rule 9 to `plugins/lifecycle/prompts/always.md` (plain English, no em dashes, typable characters only); verify the prompt test

## 5. Integration

- [ ] 5.1 Run every "Verified by" command in both spec files verbatim, including the unchanged `cross-project-thread-messages` test, then `pnpm check` and `pnpm --dir plugins/lifecycle test`; verify all exit 0
