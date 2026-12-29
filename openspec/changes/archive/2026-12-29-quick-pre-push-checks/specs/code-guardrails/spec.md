# code-guardrails Delta

## REMOVED Requirements

### Requirement: Pre-push runs the iOS and Rust checks only for the languages the pushed commits touch

**Reason**: The full checks made a push take 4 to 25 minutes, mostly for files that came from `jk`.
**Migration**: The fork CI runs the full checks in the jobs `rust check` and `ios lint`. Run `pnpm check:rust` or `pnpm check:ios` by hand to check before a push.

## ADDED Requirements

### Requirement: Pre-push runs only the quick checks

Pre-push SHALL run Prettier on the files of every pushed commit the remote does not have yet, and the client-core ratchet when those files include its inputs. It SHALL block the push when one of them fails. It SHALL NOT run the full Rust check (`pnpm check:rust`) or the full iOS check (`pnpm check:ios`).

#### Scenario: A push with Rust and Swift changes runs no full check

- **GIVEN** a throwaway repository with a bare remote, the hooks installed, and stubs for Prettier, the ratchet, the Rust check and the iOS check that record their call
- **WHEN** a branch with a commit that changes a `.rs` file and a commit that changes an `apps/ios/Pi/` Swift file is pushed
- **THEN** the push succeeds, and only Prettier ran
- **WHEN** the base branch gets commits that change `Cargo.toml`, a Swift file and an `apps/desktop/src/` file, the branch merges the base branch, and the branch is pushed
- **THEN** the push succeeds, and only Prettier and the ratchet ran
- **Verified by:** `node plugins/lifecycle/bin/check.mjs scripts/git-hooks.test.mjs "a push with Rust and Swift changes runs only Prettier and the ratchet"`

#### Scenario: A push that breaks Prettier or the ratchet is blocked

- **GIVEN** the same throwaway repository, with a pushed branch
- **WHEN** a commit that changes an `apps/desktop/src/` file is pushed while the Prettier stub fails, and again while the ratchet stub fails
- **THEN** each push fails, and the remote branch still points at the commit it had before
- **Verified by:** `node plugins/lifecycle/bin/check.mjs scripts/git-hooks.test.mjs "pre-push blocks a push that breaks Prettier or the client-core ratchet"`
