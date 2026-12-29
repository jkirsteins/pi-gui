# Proposal

## Why

When a task waits in the merge queue, its branch must take in `jk` before it can merge. That should take seconds. The push often takes 4 to 25 minutes, because the local pre-push hook runs the full Rust checks, and sometimes the full iOS lint, on files that came from `jk`.

## What Changes

- The pre-push hook no longer runs `pnpm check:rust` or `pnpm check:ios`.
- The pre-push hook still runs Prettier and the client-core ratchet. A failure still blocks the push.
- The fork's CI gets one new job, `rust check`. It runs `pnpm check:rust` (format, clippy, tests) on pull requests into `jk` and on pushes to `jk`.
- After this pull request merges, the lead adds `rust check` to the required checks of `jk`. A failing Rust check then blocks a merge.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `code-guardrails`: the pre-push requirement is replaced. Pre-push runs only the quick checks.
- `fork-ci`: the workflow has five jobs. `jk` requires every job of its own workflow.

## Impact

- `scripts/git-hooks.mjs` and `scripts/git-hooks.test.mjs`
- `.github/workflows/fork-ci.yml` and `scripts/fork-ci.test.mjs`
- `apps/ios/README.md`: the text about the pre-push hook (task 1.3)
- The ruleset `jk required checks` of `jkirsteins/pi-gui`, after the merge
- A failing Rust test now shows up in CI some minutes after the push, not before it. The same is true for iOS lint findings that pre-commit did not see.
- A commit pushed straight to `jk` gets the full Rust and iOS checks only after it lands.
