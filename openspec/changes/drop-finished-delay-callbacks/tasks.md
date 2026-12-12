## 1. Drop finished delay callbacks

- [ ] 1.1 Add test "a finished delay leaves no cancellation callback" to `apps/desktop/tests/core/slow-main-hook.spec.ts`. Confirm it fails.
- [ ] 1.2 In `wrapMainIpcChannels`, remove the delay's callback from `delayResolvers` when its timer fires.
- [ ] 1.3 Run the whole `slow-main-hook.spec.ts` core e2e file. All tests pass.
