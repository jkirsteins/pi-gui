## Why

Pull requests into `jk` on the fork `jkirsteins/pi-gui` get no CI checks. GitHub Actions has never run on the fork. The task lifecycle relies on CI: draft pull requests, the PR Babysitter and green checks before merge. Also, `pnpm check` fails on `jk` today, so a CI job that runs it would be red on every pull request.

## What Changes

- Make `pnpm check` exit 0 again on a clean install:
  - Format the 70 files that Prettier reports.
  - Give the `lint` script an 8 GB heap, because ESLint runs out of memory at Node's default heap of about 4 GB.
  - Fix the 10 ESLint errors in four test files.
  - Fix the code that breaks four guard tests, and update one stale guard fixture.
  - Fix one stale unit test stub.
  - Fix one product bug: a removed extension view's disposal error no longer reaches the view owner's diagnostics.
  - State in the spec that SVG project icons go to the phone only on macOS, and make the unit test check that.
  - Make two lifecycle plugin tests pass on a CI runner: one relied on a global git identity, one on fixed sleeps.
- Add one fork-only workflow, `.github/workflows/fork-ci.yml`. It runs on pull requests into `jk` and on pushes to `jk`. It has four jobs: `pnpm check`, `lifecycle tests`, `openspec validate` and `ios lint`. All run on Ubuntu; `ios lint` uses `ubuntu-24.04`.
- Switch off the six inherited upstream workflows on the fork with `gh workflow disable`. Their files stay unchanged.
- Add a ruleset on `jk`. It requires the four checks and requires the branch to be up to date. Admins bypass it, so direct pushes to `jk` keep working.
- Add `scripts/fork-ci.test.mjs` with the checks of the new behaviour.

Not changing: the upstream workflow files, `scripts/workflow-action-policy.mjs`, the iOS lint rules, and what `pnpm check` runs. The full run of every scenario check stays out of CI, because it is too slow.

## Capabilities

### New Capabilities

- `fork-ci`: the fork's own CI workflow, the disabled upstream workflows, and the ruleset on `jk`.

### Modified Capabilities

- `repo-checks`: adds requirements for lint and for three guard tests, which `pnpm check` runs.
- `runtime-processes`: a removed extension view's disposal error is reported to the view owner again.
- `code-guardrails`: the pinned SwiftLint is chosen per platform (macOS and Linux x64), the tools folder follows the platform, and a SwiftLint run that skips a rule fails the iOS lint.
- `desktop-remote-api`: an SVG project icon goes to the phone as a PNG only on macOS; other platforms answer `image_missing`.

## Impact

- New: `.github/workflows/fork-ci.yml`, `scripts/fork-ci.test.mjs`.
- Changed: root `package.json` (`lint` script), `packages/pi-sdk-driver/src/process/runtime-view-host.ts`, a few desktop source files, test files and guard tests, and 70 files that only change formatting.
- Remote settings on `jkirsteins/pi-gui`: six workflows disabled, one ruleset added.
- The user must enable Actions on the fork once, by hand, before the first push of the workflow.
- From now on, every change must pass `pnpm format:check`, including the OpenSpec files of each change.
