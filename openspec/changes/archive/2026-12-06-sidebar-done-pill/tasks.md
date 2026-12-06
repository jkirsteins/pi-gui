# Tasks

## 1. Tests first

- [x] 1.1 In `apps/desktop/tests/core/sidebar-stage-badge.spec.ts` seed a third session titled "[Done] Ship the pill" and make both "stage badge text is legible in light mode" and "stage badge text is legible in dark mode" sample the Done badge as well as the Design badge (both rows selected and unselected). Verify the tests now fail on the current code (Done badge has no text color worth measuring / fails contrast).
- [x] 1.2 Add tests "done badge has the same pill shape as other stages", "done badge is green in every theme" and "other stage badges keep their neutral colors" to the same file, as described in the spec scenarios. Verify the first two fail on the current code and the third passes.

## 2. Implementation

- [x] 2.1 In `StageBadge` (`apps/desktop/src/features/threads/sidebar.tsx`) render the stage name for every stage, removing the `CheckIcon` special case (drop the import only if nothing else in the file uses it). Verify with the scenario commands.
- [x] 2.2 In `apps/desktop/src/styles/sidebar.css` replace the `.session-row__stage--done` circle rules with `border-color: var(--success)` and `color: color-mix(in srgb, var(--success) 40%, var(--text-strong))`, and delete the `.session-row__stage--done svg` rule. Verify every scenario command in the spec passes, and `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/sidebar-stage-badge.spec.ts` still passes.

## 3. Checks

- [x] 3.1 Run `pnpm check` and the sidebar hierarchy badge tests (`stage badge sits between title and time`, `long title truncates before the stage badge` in `apps/desktop/tests/core/sidebar-hierarchy.spec.ts`) and confirm they pass.
