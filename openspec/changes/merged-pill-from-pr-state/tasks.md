## 0. Start

- [ ] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [ ] 0.2 Read `design.md` first. Use its names and code as written.
- [ ] 0.3 Run `pnpm install` once in the worktree if it has no `node_modules`.

## 1. Shared derivation (Decisions 1 to 3)

- [ ] 1.1 In `apps/desktop/tests/unit/stage-title.spec.ts`, write `a merged pull request shows the merged stage` from its scenario in `specs/sidebar-stage-badge/spec.md`. See it fail.
- [ ] 1.2 Add `shownStage` to `apps/desktop/contracts/stage-title.ts` as in Decision 1. Run the scenario's `Verified by` command and the whole `stage-title.spec.ts`.

## 2. Phone projection (Decision 4)

- [ ] 2.1 In `apps/desktop/tests/unit/phone-projection.spec.ts`, write `a lead with a merged pull request is projected as merged` from its scenario in `specs/desktop-remote-api/spec.md`. Build the state from the existing fixture helpers and set `pullRequests` on the two sessions. See it fail.
- [ ] 2.2 Use `shownStage` in `apps/desktop/electron/remote/phone-projection.ts` as in Decision 4. Run the scenario's `Verified by` command and the whole `phone-projection.spec.ts`.

## 3. Desktop sidebar (Decisions 4 and 5)

- [ ] 3.1 In `apps/desktop/tests/core/sidebar-stage-badge.spec.ts`, write `a merged pull request shows the merged badge` as in Decision 5. See it fail.
- [ ] 3.2 Use `shownStage` in `apps/desktop/src/features/threads/sidebar.tsx` as in Decision 4. Run the scenario's `Verified by` command and the whole `test:core:sidebar-stage-badge` script.

## 4. Finish

- [ ] 4.1 Run `pnpm --filter @pi-gui/desktop run typecheck` and the unit specs touched above. Review the diff for leftover code.
