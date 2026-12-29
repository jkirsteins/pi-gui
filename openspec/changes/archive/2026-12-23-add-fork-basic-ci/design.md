## Context

The fork `jkirsteins/pi-gui` is public. Its default branch is `main`, and the work branch is `jk`. Pull requests target `jk`. GitHub Actions has never run on the fork. `gh api repos/jkirsteins/pi-gui/actions/workflows` lists no workflows. The fork has six inherited upstream workflows in `.github/workflows/`. The heavy one, `ci.yml`, runs on every pull request.

`pnpm check` fails on `jk` today. A spike ran it on a clean clone, on Node 22.24, with `pnpm install --frozen-lockfile` and no `PI_*` variables, as CI runs it:

| Part                              | Result                                                 |
| --------------------------------- | ------------------------------------------------------ |
| `format:check`                    | 70 files are not formatted                             |
| `lint`                            | runs out of memory at about 4 GB; with 8 GB, 10 errors |
| `check:architecture`, `typecheck` | pass                                                   |
| `test:guards`                     | 5 of 148 fail                                          |
| `test:desktop-unit`               | 2 of 999 fail on macOS; 1 more fails on Linux          |
| other baseline tests              | pass                                                   |

Two more failures showed up only on the GitHub Ubuntu runner, in the lifecycle plugin tests.

The repository has an action policy, `scripts/workflow-action-policy.mjs`, for every workflow file. It allows only seven actions, and `actions/cache` is not one of them. It also requires `node-version: 22` in every `actions/setup-node` step. The user chose to keep the policy unchanged.

## Goals / Non-Goals

**Goals:**

- `pnpm check` exits 0 on a clean install on Ubuntu and on macOS.
- One fork-only workflow with four checks, on pull requests into `jk` and pushes to `jk`.
- The six upstream workflows do not run on the fork, and their files stay unchanged.
- `gh pr merge` without `--admin` refuses a pull request into `jk` that is behind `jk` or has a failing check.

**Non-Goals:**

- Running every scenario check (`check-specs`) in CI. It is too slow.
- Caching the iOS tools. The policy does not allow `actions/cache`.
- Changing the upstream workflows, the action policy, the iOS lint rules, or the steps of `pnpm check`.
- Desktop end-to-end tests, packaging and the website build. They stay in upstream's `ci.yml`, which is disabled on the fork.

## Decisions

### The workflow

The new file is `.github/workflows/fork-ci.yml`, named `Fork CI`. It runs on `pull_request` and `push`, both with `branches: [jk]`. It sets `permissions: contents: read`. It uses the concurrency group `fork-ci-${{ github.ref }}` and cancels runs in progress only for pull requests, as `ci.yml` does. The job ids and names are:

| Job id              | Name (the check name) | Runner          | Steps after `actions/checkout@v7`                                                                                                         |
| ------------------- | --------------------- | --------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm-check`        | `pnpm check`          | `ubuntu-latest` | `pnpm/action-setup@v6`; `actions/setup-node@v7` with `node-version: 22` and `cache: pnpm`; `pnpm install --frozen-lockfile`; `pnpm check` |
| `lifecycle-tests`   | `lifecycle tests`     | `ubuntu-latest` | the same setup and install; then `npx -y node@24 --test "test/**/*.test.ts"` with `working-directory: plugins/lifecycle`                  |
| `openspec-validate` | `openspec validate`   | `ubuntu-latest` | `actions/setup-node@v7` with `node-version: 22` and no cache; `npx -y @fission-ai/openspec@2.3.0 validate --all --no-interactive`         |
| `ios-lint`          | `ios lint`            | `ubuntu-24.04`  | `actions/setup-node@v7` with `node-version: 22` and no cache; `node apps/ios/scripts/ios.mjs lint`                                        |

Timeouts: 30 minutes for `pnpm check` and `ios lint`, 20 for `lifecycle tests`, 10 for `openspec validate`.

- **Node 24 for the plugin tests.** The policy forces setup-node to Node 22. On Node 22.24 one plugin test fails ("an independent check that times out or is stopped fails"). So the job installs on Node 22 and runs the tests with `npx -y node@24`. This uses only `run` steps, which the policy does not inspect. The plugin tests need the root install, because they import `esbuild` and `marked` from the hoisted root `node_modules`.
- **OpenSpec version.** CI uses 2.3.0, the version in `apps/desktop/bundled-tools/package.json`. It does not use the newest version. A test checks that the two stay equal. Normal mode is used, because `--strict` fails on 43 old warnings.
- **No cache for the iOS tools.** The job builds swift-format 604.0.0 from source on every run.
- **iOS lint on Ubuntu (contract change in review).** The job first ran on `macos-latest`. The fork's macOS runners often never started ("The job was not acquired by Runner of type hosted", then cancelled after about 15 minutes). On three heads, the job needed 2, 5 and 8 attempts, and the ruleset requires the check. So the job moves to `ubuntu-24.04`. See "iOS lint on Linux" below.

### Baseline fixes

Each failure is fixed at its cause. No check is weakened or skipped.

1. **Formatting.** `pnpm format` (Prettier 3.9.8) rewrites the 70 files. 47 of them are OpenSpec files. OpenSpec validation and every test still pass after the rewrite.
2. **Lint memory.** Typed lint holds several TypeScript programs at once. The spike measured a peak of 5.9 GB. Node's default heap is about 4 GB, both on this Mac and on a 16 GB runner. The `lint` script runs ESLint as `node --max-old-space-size=8192 node_modules/eslint/bin/eslint.js . --max-warnings 0`. The setting is in the script, not in the workflow, so the local `pnpm check` and CI behave the same.
3. **Lint errors.** These four test files get types instead of `any`, and one floating promise is awaited:
   - `epic-workflow.spec.ts`
   - `lag-workload.spec.ts`
   - `workflow-plan.spec.ts`: it pushed onto a `readonly` array, and the fix builds a new array instead.
   - `sent-from-phone.test.mts`
4. **Action helper guard.** `use-session-composer.tsx` calls `api.clearAnsweredComposerDraft` directly. It now goes through `runStateAction` with a new key, `composerClearAnsweredDraftKey`.
5. **Protocol type guard.** The desktop type `TaskThread` in `apps/desktop/contracts/task-threads.ts` has the same name as a generated protocol type, but a different shape. It is renamed to `DesktopTaskThread`. The guard fixture "a copy with quoted keys counts as a copy" copies `StateChange`. The generated type has gained `cards` and `limits` since, so the fixture adds them.
6. **State owner guard.** `worktree-tracking.ts` owns `tracked-worktrees.json` and writes it with `writeFileAtomicQueued`. It is added to the guard's owner list, like the other stores.
7. **Entrypoint guard.** `question-card-toggle.spec.ts` imports `dropFilesOnComposer` from `helpers/electron-app` instead of `helpers/native-input`.
8. **Unit test stub.** The host stub in `orchestration-restart-status.spec.ts` lacks `workflowArchiveOrderOf`, `beginArchiving` and `endArchiving`, which the owner now calls. The stub gets them.
9. **Plugin test git identity.** `lifecycle_setup` makes a real commit. The test helper `repo()` in `lifecycle-tools.test.ts` gave an identity only to its first commit, so the test passed only on a machine with a global git identity. The helper sets `user.name` and `user.email` in each test repository.
10. **Plugin test timing.** "when the shared addresses are lost the backlog server is unregistered at once and offered again" waits a fixed 200 ms and then 50 ms. It failed once on a runner. It waits for the condition instead, for at most 5 seconds.

### Product fixes that need the user's decision

These two failures come from product behaviour, not from tests. The design takes the option marked as proposed. The user decides on the approval card.

**A. A removed view's disposal error is lost (product bug).** Since the change "Release runtime view declarations on unregister, reload and invalidation" (TASK-242), the runtime view host disposes a removed view's backend host itself, in `onChanged`, and drops its error with `.catch(() => undefined)`. Main's later `views.dispose` request finds no host, so the view owner never reports the error. The spike confirmed that the error is swallowed.

- Proposed: the runtime keeps the promise of that disposal in a map, `removedDisposals`, keyed like `hosts`. Main's `views.dispose` request for that key awaits it and rejects with its error. This restores the old path to the owner's `onDiagnostic`, and the existing unit test passes unchanged. In the spike, all 8 view-owner tests and all 333 pi-sdk-driver tests passed.
- Alternative: the runtime sends the error as a `views.diagnostic` notice. In production that goes only to `console.error("[extension-view]", ...)`, not to the owner. The unit test would have to change.

**B. SVG project icons on Linux.** The spec "The desktop sends a project's icon in pages" says that an SVG icon goes as a PNG. `svgToPng` uses macOS `sips` and returns nothing on other platforms. So on Linux the phone gets `image_missing`, and the unit test fails on the Ubuntu runner.

- Proposed: state the platform rule in the spec, and make the test check `image_missing` for SVG icons when it does not run on macOS. This matches what the code has done on purpose since the change "Store, detect and serve workspace icons" (2026-12-06). Product code does not change.
- Alternative 1: convert SVG icons on Linux too. This needs a new image library, such as `sharp`, which is not a direct dependency today. It is product work.
- Alternative 2: run the `pnpm check` job on `macos-latest`. This hides the difference instead of stating it.

### Remote settings

These are applied with `gh`, after the user enables Actions on the fork. Spikes on a throwaway public repository, `jkirsteins/pi-gui-ruleset-spike`, showed:

- **Disabling a workflow.** `gh workflow disable <file>` sets the state `disabled_manually`. A disabled workflow did not run on a pull request from another branch that has a file with the same path. A workflow file on the default branch shows up in the workflow list even before it ever runs.
- **Order.** The implementer disables the six upstream workflows before the first push after Actions is enabled. A workflow that is not disabled yet runs on the next pull request event. In the spike, `claude-code-review.yml` ran once for this reason.
- **The ruleset.** It is created with `gh api -X POST repos/jkirsteins/pi-gui/rulesets` and the body in `tasks.md`: a `required_status_checks` rule with the four job names, integration id 15368 (GitHub Actions), `strict_required_status_checks_policy: true`, and the bypass actor `RepositoryRole` 5 (Admin) with `bypass_mode: always`.
- **Behaviour in the spike, with this ruleset on the protected branch:**
  - A direct admin `git push` works. Git prints "Bypassed rule violations".
  - `gh pr merge <n> --merge` without `--admin` fails with exit 1 on a pull request that is behind: "the head branch is not up to date with the base branch".
  - The same command fails with exit 1 on an up-to-date pull request with a failing check: "the base branch policy prohibits the merge".
  - After the base branch is merged into the pull request branch, with a merge commit and no rebase, and the checks pass, `gh pr merge --merge` works.
  - The required check name is the job's `name`.

### Caveat: the admin bypass

The admin bypass is needed, so that backlog commits and the lead's `git push` of the primary checkout can still go straight to `jk`. Because of it, the rule is enforced by the `gh` client, not by the server, for the admin:

- `gh pr merge` without `--admin` refuses.
- `gh pr merge --admin`, the GitHub web page's "bypass rules" box, and a direct API call, `PUT /repos/{owner}/{repo}/pulls/{n}/merge`, all still merge. The spike merged a pull request with a failing check this way.

So the rule stops the lifecycle lead, which uses `gh pr merge` without `--admin`. It does not stop the admin on purpose.

### Spike results for CI on GitHub

The fixed tree ran as `jk` and as a pull request into `jk` in the spike repository. The fixed tree is the spike clone with every fix above, including options A and B as proposed.

| Job                        | Result                    | Time           |
| -------------------------- | ------------------------- | -------------- |
| `openspec validate`        | pass                      | about 10 s     |
| `lifecycle tests`          | pass after fixes 9 and 10 | about 1 min    |
| `pnpm check`               | pass after fix B          | about 7 min    |
| `ios lint`, cold, no cache | pass                      | 7.5 to 8.5 min |

Locally on macOS, the fixed `pnpm check` exits 0 in about 12 minutes, and the 477 plugin tests pass with no global git identity. The two negative cases also failed as expected: a change without a scenario makes `openspec validate --all` exit 1, and badly formatted Swift makes `ios.mjs lint <folder>` exit 1.

### iOS lint on Linux

Spikes ran on real runners in `jkirsteins/pi-gui-ruleset-spike`, at this branch's head 732be3b80. A comparison script ran the same commands on macOS (this Mac, with the pinned tools) and on the runner:

- `swiftlint version`
- `swiftlint rules` with `apps/ios/.swiftlint.yml`, both the enabled list and the full list
- the strict lint of `Pi` and `PiUITests`
- the same lint with `--enable-all-rules`, as a sorted list of (file, line, column, rule, severity)
- both tools on a file `struct   Bad{let value:Int=1}`
- `swift-format lint`, and the SHA-256 of `swift-format format` over all 36 Swift files

Results:

| Runner and SwiftLint binary                                                                                                  | Result                                                                                                                                                                                                                                                                           |
| ---------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ubuntu-latest` (Ubuntu 26.04), `swiftlint` from `swiftlint_linux_amd64.zip`                                                 | Does not start: `libxml2.so.2` is missing; the image has only `libxml2.so.16`, also after `apt-get install libxml2`                                                                                                                                                              |
| `ubuntu-latest`, `swiftlint-static` from the same zip                                                                        | Runs, but skips the enabled rule `statement_position` ("requires SourceKit and SourceKit access is prohibited"), and with all rules on 7 SourceKit rules; setting `LINUX_SOURCEKIT_LIB_PATH` does not help. This weakens the check, so it is rejected                            |
| `ubuntu-latest`, the image `ghcr.io/realm/swiftlint@sha256:f47e083201e47a136cda5ae847595bfe00226c444ca226fa74fa5dc648a9b057` | Same as macOS in every output, but needs a Docker wrapper with path mounts. Rejected as more complex than the next row                                                                                                                                                           |
| `ubuntu-24.04`, `swiftlint` from `swiftlint_linux_amd64.zip` (SHA-256 `caeed6f4...059d`)                                     | Same as macOS in every output: same version, same enabled and full rule lists, the strict lint passes, `--enable-all-rules` gives the same 2971 findings, the bad file fails with the same `colon` finding, and no rule is skipped. It finds the toolchain's SourceKit by itself |

- **Swift toolchain.** Both Ubuntu images have Swift 6.4.3 at `/usr/share/swift`, with `libsourcekitdInProc.so`. No install step is needed.
- **swift-format.** 604.0.0 builds with `swift build` from `apps/ios/tools/pi-ios-tools`. The cold build took 313 s on `ubuntu-24.04` and 424 s on `ubuntu-latest`. Its lint results, and the SHA-256 of its formatting output over all 36 files, equal the macOS ones.
- **The guard.** SwiftLint only warns when it skips a rule. So `ios.mjs lint` fails when the output has "Skipping enabled rule". A machine without SourceKit then cannot pass with fewer rules.
- **The pin.** The Linux x64 zip is pinned by the SHA-256 measured from the release asset, like the macOS zip. The Linux arm64 zip (SHA-256 `9ffa52f4...05f8`) was not run, so it is not pinned. On arm64 Linux the script fails with "SwiftLint is not pinned for linux-arm64".
- **Why `ubuntu-24.04` and not `ubuntu-latest`.** GitHub will retire the 24.04 image some day. The job then fails to start instead of passing with fewer rules, and the skip guard catches a runner without SourceKit.

## Review bar

The scenario checks prove:

- The workflow file has the right triggers, jobs, runners, commands and pinned OpenSpec version.
- The OpenSpec and iOS commands fail on broken input.
- The pull request of this branch passed the four checks on GitHub.
- The six upstream workflows are disabled and the fork workflow is active.
- The ruleset has the four checks, the strict policy and the admin bypass.
- Lint finishes, the named guard tests pass, and a removed view's disposal error reaches the owner.
- The SwiftLint pin and the tools folder follow the platform, and a SwiftLint run that skips a rule fails the iOS lint.
- The existing scenarios "Formatting check passes", "Entrypoint guard passes", "pnpm check passes" and "Finished child can be archived after a restart" cover the other fixes.

They leave out, as accepted risks:

- The real merge refusal on `jkirsteins/pi-gui`. The spike proved it on another repository, and the check reads only the ruleset's settings.
- The `pnpm check` and `lifecycle tests` jobs on Linux, other than through the pull request's own checks.
- Flaky tests that did not fail in the spike runs.
- Whether a direct push to `jk` starts the workflow. That is GitHub's trigger behaviour, and the trigger is checked in the file.
- That Linux SwiftLint gives the same findings as macOS SwiftLint. The spike compared them once, on every output. Afterwards, the skip guard and the pull request's `ios lint` check on `ubuntu-24.04` cover it, but a rule that runs differently on Linux without being skipped would not be caught.

## Risks / Trade-offs

- **Cost of every push to `jk`.** Each push to `jk`, including each backlog commit, runs all four jobs. The iOS job takes about 5 to 6 minutes cold, mostly to build swift-format. Minutes are free for a public repository, but the runs queue.
- **Formatting is now enforced.** `pnpm format:check` covers OpenSpec files, so every future change must run `pnpm format` before it is pushed. 47 of today's 70 unformatted files came from OpenSpec changes.
- **Flaky tests.** One plugin test failed once on a runner because of timing. Other timing-sensitive tests may fail now and then, and a red required check blocks the merge until a rerun.
- **Upstream syncs.** The baseline fixes touch files that also exist upstream. A later merge from upstream can conflict there. The new workflow and test file exist only on the fork.
- **Workflows not listed after enabling.** The spike showed that a file on the default branch is listed. It did not show this for a fork that had Actions off. If the six workflows are not listed after the user enables Actions, the implementer reports to the lead before pushing.

## Size

The change has 13 new scenarios and 1 changed scenario. Two of the new ones came with the move of iOS lint to Ubuntu. It stays one change. The ruleset requires `pnpm check`, so the fork CI cannot merge before the baseline is green, and a green baseline without CI would rot again, as it did after the `repo-checks` requirements were first written. The baseline fixes are small and mostly mechanical.

## Open Questions

- Product fix A: the proposed fix, or the alternative.
- Product fix B: the proposed fix, or one of the alternatives.
