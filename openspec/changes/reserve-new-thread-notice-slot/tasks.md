## 0. Start

- [ ] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [ ] 0.2 Read `design.md` first. It has the class names, selectors, CSS and fixtures. Use them as written.
- [ ] 0.3 Run `pnpm install` once in the worktree if it has no `node_modules`.

## 1. Tests first

- [x] 1.1 Create `apps/desktop/tests/core/new-thread-notice-slot.spec.ts` with the four tests named in the `Verified by` lines of `specs/new-thread-notice-slot/spec.md`, as Decision 3 of `design.md` describes. Do not use `startThreadFromSurface` or any wait for a stable layout.
- [x] 1.2 Run each scenario's `Verified by` command and see all four fail.

## 2. The slot (Decisions 1 and 2)

- [x] 2.1 In `apps/desktop/src/features/threads/new-thread-view.tsx`, wrap the `topNotice` content in the `new-thread__notice-slot` div as in Decision 1.
- [x] 2.2 Add the CSS of Decision 1 to the end of `apps/desktop/src/styles/new-thread.css`.
- [x] 2.3 In `apps/desktop/src/features/settings/model-onboarding-notice.tsx`, add `title={notice.description}` to the `model-onboarding-notice__description` span.
- [x] 2.4 Run each scenario's `Verified by` command and see all four pass. Then run the whole file with `--repeat-each=3 --workers=3`.
- [x] 2.5 Run `apps/desktop/tests/core/new-thread-composer.spec.ts` and `apps/desktop/tests/core/composer-responsive-actions.spec.ts` with `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- <files>`. Look at the New thread screen in a screenshot from a test run, with "Starting pi..." and with no notice.
