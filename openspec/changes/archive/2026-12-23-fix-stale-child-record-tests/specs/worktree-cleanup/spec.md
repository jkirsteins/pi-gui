## ADDED Requirements

### Requirement: Only the worktree tracker owns the tracked worktrees file

Only the worktree tracker module SHALL name `tracked-worktrees.json` or write it with the shared atomic writer. The state-owner guard SHALL accept both in that module and reject the file name in any other product module, like the other durable stores.

#### Scenario: The state-owner guard accepts the tracker and rejects the file name elsewhere

- **WHEN** the state-owner guard tests run on the real sources and on fixtures, and the worktree tracking unit test runs
- **THEN** every guard test passes, including the scan of all product modules, so the tracker may use the shared atomic writer
- **AND** a fixture that joins `tracked-worktrees.json` in `application/app-store.ts` is rejected with "uses tracked-worktrees.json outside its owner module", and the same text in the tracker module is accepted
- **AND** a tracker created with a user data folder whose saves fail still removes nothing when its owner is retired
- **Verified by:** `node --test scripts/state-owner-boundary.test.mjs && pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/worktree-tracking.spec.ts -g "a retirement that cannot be saved removes nothing"`
