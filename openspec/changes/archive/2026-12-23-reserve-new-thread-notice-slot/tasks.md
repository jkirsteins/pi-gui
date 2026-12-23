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

## Review fix round 1

Both findings are accepted under blocking rule 3: each check misses a failure that the review bar covers, as the reviewer's mutation runs show. I reproduced both mutations in the scratch clone `/tmp/rnts-spike`. With the current tests, both mutated runs passed. With the fixes below, both failed: scenario 2 got `null` where it expected `{ x: 1223, y: 593, width: 32, height: 32 }`, and scenario 4 got a height of 0 where it expected at least 15.2. On the real fix, the whole file passed 8 of 8 (`--repeat-each=2 --workers=3`). No scenario text and no `Verified by` command changes. Only the test file changes.

- [x] R1.1 (rule 3, the sampler skips frames with no button). In `apps/desktop/tests/core/new-thread-notice-slot.spec.ts`:
  - In `startSampling`, push `null` into `__boxes` on a frame where `document.querySelector(selector)` returns nothing. Type `__boxes` as `(Box | null)[]` there and in `stopSampling`.
  - Make `stopSampling` return `Promise<(Box | null)[]>`.
  - In both tests that sample ("the Start thread button stays put from screen open until pi is ready" and "the Start thread button stays put when a model notice appears and goes away"), add `expect(boxes[0]).not.toBeNull();` right before the loop `for (const box of boxes) expect(box).toEqual(boxes[0]);`. Keep the loop as it is: a `null` sample then fails `toEqual` against the first box.
  - Proof: run scenario 2's `Verified by` command on a copy that renders no Start thread button while `modelOnboarding.notice?.title === "No default model set"`. It must fail, receiving `null`. Without this change it passes.
- [x] R1.2 (rule 3, the one-line check accepts a 0 px description). In the test "a model notice longer than one line keeps to one line and keeps its full text", add `expect(m.height).toBeGreaterThanOrEqual(m.lineHeight - 1);` right before `expect(m.height).toBeLessThan(m.lineHeight * 1.5);`. The real description is 16.2 px tall with a 16.2 px line height, so it passes.
  - Proof: run scenario 4's `Verified by` command on a copy with `.new-thread__notice-slot .model-onboarding-notice__description { height: 0; }`. It must fail, receiving 0. Without this change it passes.
- [x] R1.3 Run all four `Verified by` commands on the real code, then the whole file with `--repeat-each=3 --workers=3`. Commit and push.
