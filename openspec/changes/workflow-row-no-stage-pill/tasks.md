# Tasks

## 1. Leave the working stage out of workflow rows

- [ ] 1.1 In `apps/desktop/tests/unit/phone-projection.spec.ts`, write the test "a workflow thread is projected without a working stage". Build the state with `flowFixture` and `flowNode`, and replace the sessions to get the titles of the scenario. See it fail: the stage is "discuss".
- [ ] 1.2 In `apps/desktop/tests/core/sidebar-stage-badge.spec.ts`, write the test "a workflow row shows no working stage". Seed the three threads with `seedNamedTextSessionFixture`. Before launch, write one workflow record for each of the two epics with `writeWorkflowsFile`, as `launchScene` in `thread-activity-line.spec.ts` does. Wait until the "Plain lead" row shows "Discuss" before you check the others. See it fail: the stage badge "Discuss" shows.
- [ ] 1.3 In `apps/desktop/contracts/stage-title.ts`, add the parameter `isWorkflow = false` to `shownStage`, and return `undefined` for it directly after the line that returns a missing or finished stage (design, decision 1). Name the rule in the function's comment.
- [ ] 1.4 Pass `thread.isWorkflow` in `sidebar.tsx` and `entry.isWorkflow` in `phone-projection.ts`.

## 2. Proof

- [ ] 2.1 Run both scenario checks, all of `stage-title.spec.ts` and `phone-projection.spec.ts`, and `pnpm check`.
- [ ] 2.2 Put a screenshot of the sidebar with a running and an ended epic in the pull request.

## Scenario checks

### sidebar-stage-badge

#### A workflow row shows no working stage

- A running workflow row shows only Workflow: `pnpm --filter @pi-gui/desktop build && node apps/desktop/scripts/run-core-spec.mjs apps/desktop/tests/core/sidebar-stage-badge.spec.ts --grep "a workflow row shows no working stage"`
  (about 4 min)

### desktop-remote-api

#### The phone gets no working stage for a workflow thread

- A workflow thread is projected without a working stage: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts --grep "a workflow thread is projected without a working stage"`
  (about 5 s)
