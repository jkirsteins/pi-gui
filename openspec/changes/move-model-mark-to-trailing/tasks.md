# Tasks

## 1. Tests first

- [ ] 1.1 In `apps/desktop/tests/core/sidebar-model-mark.spec.ts` delete the test "the mark is vertically centered on the title". Add "the mark is centered with the trailing icons": extend the fixture (an option on `launch`) so the workspace is a git repository (`makeGitWorkspace`), add a child titled `TASK-147: Task worker` in the workspace, and a child titled `TASK-148: Worktree worker` whose session lives in a `git worktree add` of the workspace, both linked to the lead in `orchestrationChildren`. Measure `getBoundingClientRect()` of `.session-row__model-mark`, `.session-row__workspace-icon` and `.session-row__time` on every child row as the scenario says. Verify it fails on the current code.
- [ ] 1.2 In the same file add "the mark stays visible on hover, focus and pinned rows": a worktree child with a title longer than the sidebar can show; hover its row, then focus its `.session-row__select` with the pointer moved away, then click its Pin button and move the pointer away; in each state check the conditions of the scenario "Mark on hover, focus and pinned rows". Scope the pinned check to the `.session-row--pinned` row. Verify it fails on the current code.

## 2. Move the mark

- [ ] 2.1 In `apps/desktop/src/features/threads/sidebar.tsx` move the `session-row__model-mark` span, unchanged, out of `.session-row__title-line` to be the last child of `.session-row__select`, after the stage badge.
- [ ] 2.2 In `apps/desktop/src/styles/sidebar.css` set the `.session-row__model-mark` `margin-left` to 0 and keep its size and colors.
- [ ] 2.3 Verify that the whole `pnpm --filter @pi-gui/desktop run test:core:sidebar-model-mark` lane passes, including the two new tests, and that `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/model-mark.spec.ts` passes.

## 3. Integration

- [ ] 3.1 Run `pnpm --filter @pi-gui/desktop run test:core:sidebar-backlog-task`, `pnpm --filter @pi-gui/desktop run test:core:sidebar-stage-badge` and `openspec validate move-model-mark-to-trailing --strict`, and the baseline checks in `docs/ci-baseline.md`, and verify they pass.
