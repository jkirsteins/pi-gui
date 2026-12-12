## 1. Stable pin patch

- [x] 1.1 Write test "pin patch keeps the same pinnedAt across snapshots" in `apps/desktop/tests/unit/state-patches.spec.ts`. Create one `pinSessionPatch(target, true)`, apply it to a snapshot, stub `Date` (or use a fake clock) to move time forward, apply it to a new snapshot, and assert equal `pinnedAt`. Confirm it fails on the current code.
- [x] 1.2 In `pinSessionPatch` (`apps/desktop/src/app/actions/state-patches.ts`), compute `const fallbackPinnedAt = new Date().toISOString()` before building the patch and use `session.pinnedAt ?? fallbackPinnedAt`. Run the test and see it pass.

## Review fix round 1

- [x] R1.1 Accepted (finding: no Electron verification of the pin flow on this head). Repository rule: desktop work needs a real Electron run. No code or spec change. On the current PR head, run `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/core/responsive-actions.spec.ts -g "a pinned thread moves to Pinned at once|an unpinned thread leaves Pinned at once"`. Both tests must pass. Record the command, head SHA and result in the PR description under a "Verification" heading, then push the updated tasks.md.
