## 1. Tests first

- [x] 1.1 Create `apps/desktop/tests/unit/slow-worker-start.spec.ts`. Build a fake host like the one in `apps/desktop/tests/unit/start-thread-delivery.spec.ts`: plain maps for session status and transcripts, a mutable child list behind `orchestrationChildren` and `replaceOrchestrationChildren`, `subscribeToSessionEvents`, and an `emit` that also calls `owner.handleChildSessionEvent(event)`. Record every `deliverBackgroundInstruction` call to the parent (notices) and to the worker, and every `setSessionError` call. Set `childStartTimeoutMs` on the host to a small value. Hold the worker's delivery on a promise the test releases or rejects.
- [x] 1.2 Write the four tests named in the scenarios of `specs/child-completion-notice/spec.md`, with exactly those names. Wait for notices with `await owner.childNoticesSettled()`, not with sleeps. For the `create_child_thread` test, give the fake host what `createChildThreadRecord` needs (`initialize`, `workspaceRefFromState`, `buildCreateSessionOptions`, `driver.createSession`, `seedSession`, `ensureSessionSubscription`, `refreshState`, `isBuiltinExtensionEnabled`, `submitComposerToSession` held like the send delivery) and call `owner.createChildThreadToolResult`.
- [x] 1.3 Run the file and confirm the first, second and fourth tests fail on the current code, and the third passes.

## 2. Slow start returns `starting`

- [x] 2.1 Add `readonly childStartTimeoutMs?: number` to `OrchestrationOwnerHost` and use `store.childStartTimeoutMs ?? CHILD_START_TIMEOUT_MS` for the timer in `launchPromptDelivery`.
- [x] 2.2 Add `"starting"` to `CreateChildThreadToolDetails.deliveryStatus` and `SendMessageToThreadToolDetails.status` in `apps/desktop/electron/orchestration/orchestration-runtime.ts`.
- [x] 2.3 In `launchPromptDelivery`, when the timer fires and the delivery has not ended, finish with `"starting"`. When it has ended, keep today's result.
- [x] 2.4 In `sendMessageToThreadToolResult`, map a `"starting"` result to status `starting` and keep the marker. In `formatSendMessageToThreadResult`, write the `starting` text from design.md Decision 4, with the notice sentence only when the target is a child of the sender.
- [x] 2.5 In `createChildThreadRecord`, on `"starting"` leave `runSeen: false` and only call `checkChildNotice`. In `formatCreateChildThreadResult`, add the `starting` note from Decision 4.

## 3. Late failure sends a failed notice

- [x] 3.1 In `launchPromptDelivery`, when the delivery rejects after the call returned `"waiting"` or `"starting"`, keep `store.setSessionError(childRef, ...)` and then send a `failed` notice for the child record whose child session is `childRef` and that owes a notice (`sendChildNotice(store, child.id, () => Promise.resolve("failed"))`).

## 4. Check and push

- [x] 4.1 Run `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/slow-worker-start.spec.ts`, `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/start-thread-delivery.spec.ts`, `pnpm --filter @pi-gui/desktop run test:core:child-completion-notice` and `pnpm --filter @pi-gui/desktop run test:core:thread-message-delivery`. All pass.
- [x] 4.2 Run `pnpm typecheck` (or the repository's check from `docs/ci-baseline.md`) and fix what it reports.
