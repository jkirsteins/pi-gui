# Tasks

Run `pnpm install --frozen-lockfile` once first. Commit and push after each group. The first commit also holds this change folder.

## 1. Pre-push runs only the quick checks (design decision 1)

- [x] 1.1 In `scripts/git-hooks.test.mjs`, replace the test "pre-push runs only the checks for the languages the pushed commits touch" with "a push with Rust and Swift changes runs only Prettier and the ratchet". Use `prePushRepo()` and keep its `rust` and `ios` stubs, because their marker lines prove that nothing ran. Follow the scenario: push a branch with a `.rs` commit and a Swift commit, and expect `ran()` to be `["prettier"]`. Then commit `Cargo.toml`, a Swift file and `apps/desktop/src/x.tsx` on `main`, push `main`, and clear the marker with `ran()`. Merge `main` into the branch with `git merge --no-verify --no-ff`, push it, and expect `["prettier", "ratchet"]`. Run it and see it fail.
- [x] 1.2 In `prePush` in `scripts/git-hooks.mjs`, remove the variables `ios` and `rust`, the two `if` statements that set them, and the two `checks.push` lines for `pnpm check:ios` and `pnpm check:rust`. Remove the constants `swiftConfigs` and `cargoFiles`, which nothing else uses. Keep `isSwift`, `isRust`, `clippyFlags` and `ensureSwiftTools`, which pre-commit uses. Change nothing else in the file. Both scenarios of `code-guardrails` pass.
- [x] 1.3 In `apps/ios/README.md`, section "Git hooks", replace the `pre-push` bullet with: "`pre-push` runs only quick checks: Prettier on the pushed files, and the client-core ratchet when they include its inputs. It only reads. GitHub CI runs `pnpm check:ios` and `pnpm check:rust` on every pull request into `jk`." Check with `node plugins/lifecycle/bin/check.mjs apps/ios/scripts/ios-lint.test.mjs "the iOS README lists every guardrail and the pinned versions"`.

## 2. The Rust job in the fork CI (design decisions 2 and 3)

- [ ] 2.1 In `scripts/fork-ci.test.mjs`, add `"rust check"` to `CHECKS`, and add to the workflow test: the job id `rust-check`, the runner `ubuntu-latest`, and the `run` commands `pnpm install --frozen-lockfile` and `pnpm check:rust`. Rename the three tests to the names in the delta spec. In the ruleset test, compare the required checks with the job names of the workflow on `jk`, not with `CHECKS`. Read that workflow with `gh("api", "-H", "Accept: application/vnd.github.raw", "repos/jkirsteins/pi-gui/contents/.github/workflows/fork-ci.yml?ref=jk")` and parse it with `parse`. The workflow test fails.
- [ ] 2.2 Add the job from design decision 2 to the end of `.github/workflows/fork-ci.yml`. The workflow test passes, and so does `node --test scripts/workflow-action-policy.test.mjs`.
- [ ] 2.3 Push, and wait for the five checks on the draft pull request. All five must pass, as in the spike (design, "The job on GitHub's runner"). Then run the check of the scenario "This branch's pull request passed the fork CI checks".

## Workflow follow-up

- After the merge, the lead adds `rust check` to the ruleset (design decision 4) and runs the ruleset check.
