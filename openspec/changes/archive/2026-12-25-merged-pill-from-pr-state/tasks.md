## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [x] 0.2 Read `design.md` first. Use its names and code as written.
- [x] 0.3 Run `pnpm install` once in the worktree if it has no `node_modules`.

## 1. Shared derivation (Decisions 1 to 3)

- [x] 1.1 In `apps/desktop/tests/unit/stage-title.spec.ts`, write `a merged pull request shows the merged stage` from its scenario in `specs/sidebar-stage-badge/spec.md`. See it fail.
- [x] 1.2 Add `shownStage` to `apps/desktop/contracts/stage-title.ts` as in Decision 1. Run the scenario's `Verified by` command and the whole `stage-title.spec.ts`.

## 2. Phone projection (Decision 4)

- [x] 2.1 In `apps/desktop/tests/unit/phone-projection.spec.ts`, write `a lead with a merged pull request is projected as merged` from its scenario in `specs/desktop-remote-api/spec.md`. Build the state from the existing fixture helpers and set `pullRequests` on the two sessions. See it fail.
- [x] 2.2 Use `shownStage` in `apps/desktop/electron/remote/phone-projection.ts` as in Decision 4. Run the scenario's `Verified by` command and the whole `phone-projection.spec.ts`.

## 3. Desktop sidebar (Decisions 4 and 5)

- [x] 3.1 In `apps/desktop/tests/core/sidebar-stage-badge.spec.ts`, write `a merged pull request shows the merged badge` as in Decision 5. See it fail.
- [x] 3.2 Use `shownStage` in `apps/desktop/src/features/threads/sidebar.tsx` as in Decision 4. Run the scenario's `Verified by` command and the whole `test:core:sidebar-stage-badge` script.

## 4. Finish

- [x] 4.1 Run `pnpm --filter @pi-gui/desktop run typecheck` and the unit specs touched above. Review the diff for leftover code.

## Review fix round 1

- [x] R1.1 (Rule 3: the review bar covers every pull request list case, and Decision 2 says any pull request counts) In `apps/desktop/tests/unit/stage-title.spec.ts`, in the test `a merged pull request shows the merged stage`, add one line right after `expect(shownStage("Merge", [pr("closed"), pr("merged")])).toBe("Merged");`:
  `expect(shownStage("Merge", [pr("merged"), pr("closed")])).toBe("Merged");`
  Do not change `shownStage`. Why the old test missed it: a `shownStage` that reads only `pullRequests?.at(-1)?.state` passes with `[closed, merged]`. It fails the new line, since the last item is closed. Prove it: temporarily change `shownStage` to read only the last item, run `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/stage-title.spec.ts --grep "a merged pull request shows the merged stage"` and see it fail. Restore the code and see it pass.
- [x] R1.2 (Rule 3: the review bar says the open pull request data must come from `gh` through the real app) In `apps/desktop/tests/core/sidebar-stage-badge.spec.ts`, in the test `a merged pull request shows the merged badge`:
  - Add `getDesktopState` to the existing import from `../helpers/electron-app`.
  - Right before `await expect(keepRow.locator(".session-row__stage--merge")).toHaveText("Merge");`, add:
    ```ts
    await expect
      .poll(
        async () =>
          (await getDesktopState(window)).workspaces
            .flatMap((workspace) => workspace.sessions)
            .find((session) => session.title === "[Merge] Keep the fix")?.pullRequests,
        { timeout: 30_000 },
      )
      .toEqual([
        {
          url: "https://github.com/acme/widgets/pull/8",
          repository: "acme/widgets",
          number: 8,
          state: "open",
        },
      ]);
    ```
  Why the old test missed it: the "Keep the fix" row reads "Merge" from its title before any lookup, so dropping the open result still passed. With the poll, the test fails unless the open pull request #8 reached the session through `gh` and the app. Prove it: temporarily filter out `open` results in `parsePullRequestList` in `apps/desktop/electron/pull-requests/pull-request-owner.ts`, run `pnpm --filter @pi-gui/desktop run test:core:sidebar-stage-badge --grep "a merged pull request shows the merged badge"` and see it fail. Restore the code and see it pass.
- [x] R1.3 Commit both test edits in one commit and push.

No finding refuted. No scenario text or `Verified by` command changes.
