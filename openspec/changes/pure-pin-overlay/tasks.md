## 1. Stable pin patch

- [ ] 1.1 Write test "pin patch keeps the same pinnedAt across snapshots" in `apps/desktop/tests/unit/state-patches.spec.ts`. Create one `pinSessionPatch(target, true)`, apply it to a snapshot, stub `Date` (or use a fake clock) to move time forward, apply it to a new snapshot, and assert equal `pinnedAt`. Confirm it fails on the current code.
- [ ] 1.2 In `pinSessionPatch` (`apps/desktop/src/app/actions/state-patches.ts`), compute `const fallbackPinnedAt = new Date().toISOString()` before building the patch and use `session.pinnedAt ?? fallbackPinnedAt`. Run the test and see it pass.
