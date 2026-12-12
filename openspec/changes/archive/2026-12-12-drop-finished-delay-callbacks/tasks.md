## 1. Drop finished delay callbacks

- [x] 1.1 Add test "a finished delay leaves no cancellation callback" to `apps/desktop/tests/core/slow-main-hook.spec.ts`. Confirm it fails.
- [x] 1.2 In `wrapMainIpcChannels`, remove the delay's callback from `delayResolvers` when its timer fires.
- [x] 1.3 Run the whole `slow-main-hook.spec.ts` core e2e file. All tests pass.
