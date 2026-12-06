# Tasks

## 1. Failing test first

- [x] 1.1 Add `apps/desktop/tests/core/sidebar-hierarchy.spec.ts` with one test per scenario in `specs/sidebar-thread-hierarchy/spec.md`, named exactly as the scenario's `--grep` string, and add the `test:core:sidebar-hierarchy` script to `apps/desktop/package.json` in the same form as `test:core:sidebar-recency`. Verify: `pnpm --filter @pi-gui/desktop run test:core:sidebar-hierarchy` runs every test and each fails on the unchanged code for the layout reason it names, not for a setup error.

## 2. Row slots and nesting

- [ ] 2.1 Give every thread row a fixed disclosure slot and status slot, with the expand chevron inside the disclosure slot (design decision 1). Verify: `--grep "top-level titles line up in workspace grouping"` passes for the plain, `[Build]` and `[Review]` rows.
- [ ] 2.2 Drive nested indentation and the guide line from one depth variable, and remove the nested group's own margin and padding (design decision 2). Verify: `--grep "each nesting level indents by the same step"` passes.

## 3. Stage badge placement

- [ ] 3.1 Render the stage badge as its own row item between the title and the time, keeping its class names, `aria-label` and `title` (design decision 4). Verify: `--grep "stage badge sits between title and time"` and `--grep "long title truncates before the stage badge"` pass.

## 4. Headers and Show more

- [ ] 4.1 Put folder rows, the Pinned header, the Archived toggle and time-section headers on one icon column and one label column, and put pinned and archived rows on the shared top-level title column (design decision 3). Verify: `--grep "section headers line up in workspace grouping"`, `--grep "section headers line up in time grouping"`, `--grep "top-level titles line up in workspace grouping"` and `--grep "top-level titles line up in time grouping"` pass.
- [ ] 4.2 Align "Show more" with the top-level title column (design decision 5). Verify: `--grep "show more lines up with top-level titles"` passes.

## 5. Integration checks

- [ ] 5.1 Run the whole new spec and the existing sidebar specs it could disturb: `test:core:sidebar-hierarchy`, and the core specs `sidebar-folder-collapse`, `sidebar-recency`, `sidebar-ordering`, `sidebar-layout`, `sidebar-drawer`, `thread-hierarchy-archive`, `archive`, `thread-menu` and `thread-switcher`. Verify: all pass. Fix a broken selector only by pointing it at the new structure, never by weakening its assertion.
- [ ] 5.2 Run `pnpm check` from the repository root. Verify: it exits 0.
- [ ] 5.3 Take a screenshot of the real Electron sidebar in workspace grouping and in time grouping, with nested threads, stage badges, pinned and archived rows, and attach both to the pull request. Verify: the two image files exist and are linked in the pull request description.

## Workflow follow-up

- Archive the change after review: `openspec archive fix-sidebar-thread-hierarchy -y`.
