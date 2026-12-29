# Tasks

## 1. Start

- [x] 1.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Run `pnpm install` and `pnpm build:shared`. Read `design.md` and use its names. Open a draft pull request with `--base jk` at the first push.

## 2. Remove the row store and guard against it

- [x] 2.1 In `scripts/check-client-core-owner.test.mjs`, write the test `a transcript store in the window's client fails` (Decision 3). See it fail.
- [x] 2.2 Add the guard rule of Decision 3. See `node scripts/check-client-core-owner.mjs --area transcript` fail on `DesktopClient`, because the field is still there.
- [x] 2.3 Remove the store from `DesktopClient` (Decision 1) and change the test adapter (Decision 2). Change no suite test in `crates/pi-client-core/src/testing`.
- [x] 2.4 Remove the unused effect, its type member and the getter (Decision 4). See the source search at the end of the scenario's `Verified by` command fail before the removal and pass after it.
- [x] 2.5 Run the `Verified by` command of the scenario. Run `pnpm check:rust` and `node scripts/build-client-core.mjs`. Commit the change folder with the code, and push.

## 3. Finish

- [x] 3.1 Run `pnpm check`, which includes the desktop typecheck, and the other checks in `docs/ci-baseline.md`. Check that the diff touches only the files that `design.md` names and this change folder.
