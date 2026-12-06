# Tasks

## 1. Lifecycle plugin

- [x] 1.1 Add `outcome?: "closed"` to `TaskState` and read it back in `readState` (unknown values dropped). Verify: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/state.test.ts "the closed outcome is saved and read back"`
- [x] 1.2 Name a closed lead `[Closed] <task>` in `sessionName` and pass the outcome from `nameLead`. Verified through 1.4.
- [x] 1.3 Add a close gate in `src/gates.ts` (CLOSED or "no pull requests found" passes; OPEN, MERGED and other failures refuse with the messages in the spec).
- [x] 1.4 Extend `set_stage` with `outcome` and `reason`: validation, close gate, confirm card, state write, rename, task-done signal; clear the outcome on any move to another stage. Write `plugins/lifecycle/test/lifecycle-close.test.ts` first. Verify: every `lifecycle-close.test.ts` check in `specs/task-stages/spec.md`.
- [x] 1.5 Add a closed-task case to `plugins/lifecycle/test/archive-offer.test.ts`. Verify: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/archive-offer.test.ts "a lead whose task was closed without merging is offered the archive"`
- [x] 1.6 Add the close instructions to `plugins/lifecycle/prompts/lead.md` and the prompt test. Verify: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead closes a task without merging only when the user decides it"`

## 2. Desktop sidebar

- [ ] 2.1 Parse `[Closed]` in `stage-title.ts`. Verify: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/stage-title.spec.ts --grep "closed tag is split off the title"`
- [ ] 2.2 Draw the closed badge as "Done" with class `session-row__stage--closed`, its label, and red CSS. Verify: the three `test:core:sidebar-stage-badge` closed checks in `specs/sidebar-stage-badge/spec.md`, plus the existing badge checks still pass.
- [ ] 2.3 Skip the waiting mark for Done and Closed rows in `threadIndicator`. Verify: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts --grep "a finished task's row is never marked waiting"` and the other `thread-groups.spec.ts` checks in `specs/sidebar-child-activity/spec.md`.
- [ ] 2.4 Update `archive-finished-task.spec.ts`: the Done lead row is not waiting, and add the closed-task case. Verify: both `archive-finished-task.spec.ts` checks in `specs/task-archive/spec.md`.

## 3. Wrap-up

- [ ] 3.1 Run `pnpm --dir plugins/lifecycle test` and `pnpm test:desktop-unit`; both pass.
