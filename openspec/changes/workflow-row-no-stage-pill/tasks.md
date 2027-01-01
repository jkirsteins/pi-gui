# Tasks

## 1. Leave the working stage out of workflow rows

- [x] 1.1 In `apps/desktop/tests/unit/phone-projection.spec.ts`, write the test "a workflow thread is projected without a working stage". Build the state with `flowFixture` and `flowNode`, and replace the sessions to get the titles of the scenario. See it fail: the stage is "discuss".
- [x] 1.2 In `apps/desktop/tests/core/sidebar-stage-badge.spec.ts`, write the test "a workflow row shows no working stage". Seed the three threads with `seedNamedTextSessionFixture`. Before launch, write one workflow record for each of the two epics with `writeWorkflowsFile`, as `launchScene` in `thread-activity-line.spec.ts` does. Wait until the "Plain lead" row shows "Discuss" before you check the others. See it fail: the stage badge "Discuss" shows.
- [x] 1.3 In `crates/pi-client-core/src/thread_marks.rs`, add `shown_stage` with the order of design decision 1. In `crates/pi-client-core/tests/thread_marks.rs`, test that order for a normal row, and test that a workflow row gets only a finished stage, also with a merged pull request and in the queue.
- [x] 1.4 Export it as `shownStage` in `crates/pi-client-wasm/src/thread_list.rs`, and add it to the import and the export list in `apps/desktop/contracts/client-core.ts`. Run `pnpm build:client-core`.
- [x] 1.5 In `apps/desktop/contracts/stage-title.ts`, make `shownStage` a thin wrapper with the parameter `isWorkflow = false` (design, decision 1). Take its own rule out.
- [x] 1.6 Pass `thread.isWorkflow` in `sidebar.tsx` and `entry.isWorkflow` in `phone-projection.ts`.
- [x] 1.7 In `scripts/check-client-core-owner.mjs`, add `shownStage` to the `stage-title` list. Run the script with `--write`. Only the count of `stage-title.ts` in `scripts/client-core-ratchet.json` changes, from 21 to 18.

## 2. Proof

- [x] 2.1 Run both scenario checks, all of `sidebar-stage-badge.spec.ts`, `stage-title.spec.ts`, `phone-projection.spec.ts` and `thread-list-parity.spec.ts`, `pnpm check:rust` and `pnpm check`.
- [x] 2.2 Describe in one line in the pull request what the screenshot of the sidebar with a running and an ended epic shows. The screenshot itself goes on the merge card, because `gh` cannot upload images.

## Scenario checks

### sidebar-stage-badge

#### A workflow row shows no working stage

- A running workflow row shows only Workflow: `pnpm --filter @pi-gui/desktop build && node apps/desktop/scripts/run-core-spec.mjs apps/desktop/tests/core/sidebar-stage-badge.spec.ts --grep "a workflow row shows no working stage"`
  (about 4 min)

### desktop-remote-api

#### The phone gets no working stage for a workflow thread

- A workflow thread is projected without a working stage: `pnpm build:client-core && pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts --grep "a workflow thread is projected without a working stage"`
  (about 47 s)
