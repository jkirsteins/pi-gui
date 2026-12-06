# Tasks

## 1. Plugin

- [x] 1.1 Write `plugins/lifecycle/test/archive-offer.test.ts` with the three named tests from the task-archive spec, then add the pure offer decision in `plugins/lifecycle/src/` and the optional "kept open" field in task state; verify with the three `check.mjs` commands in the spec
- [x] 1.2 In `plugins/lifecycle/extensions/lifecycle.ts`, raise the card from `agent_settled` without awaiting it; on "Archive task" emit `pi-gui:archive-task` with the session id, on "Keep open" record it in task state, on anything else record nothing; verified by the e2e tests in 3.1
- [x] 1.3 Add the test "the lead's Done step leaves archiving to the app" to `plugins/lifecycle/test/prompts.test.ts` and rewrite the Done section of `plugins/lifecycle/prompts/lead.md`; verify with its `check.mjs` command

## 2. App

- [x] 2.1 Write `apps/desktop/tests/unit/archive-task-request.spec.ts`, then make the built-in orchestration extension listen for `pi-gui:archive-task` and call a new `archiveTask` on the orchestration bridge only for its own session id; verify with the spec's command
- [x] 2.2 Implement `archiveTask` in `apps/desktop/electron/main.ts`: user archive of the thread inside a window state action for the window showing it (else the active window); verified by 3.1
- [x] 2.3 Add "archiving a thread closes its open questions" to `apps/desktop/tests/core/question-cards.spec.ts`, then close pending questions for every thread `archiveSession` archives; verify with the spec's command

## 3. End to end

- [x] 3.1 Write `apps/desktop/tests/core/archive-finished-task.spec.ts` with the four named tests from the task-archive spec, using the setup in design.md; verify with their commands
- [x] 3.2 Run `pnpm check` and the existing `apps/desktop/tests/core/thread-hierarchy-archive.spec.ts` and `question-cards.spec.ts`; both pass
