## ADDED Requirements

### Requirement: Drafts per thread live in the core and stay for recently viewed threads

The core SHALL hold per-thread drafts on both surfaces and make every draft decision; the window only shows the text, runs the timer and makes the calls the core asks for. On the phone the field reports each edit with a quiet event, and the thread view carries the open thread's draft. A send clears the thread's draft. Opening or closing a thread SHALL keep the drafts of the open thread and of the 10 threads viewed before it (see `thread-cache`).

#### Scenario: Drafts are held in the core and kept for recently viewed threads

- **WHEN** the window draft tests, the phone draft tests and the owner guard for the drafts area run
- **THEN** they pass
- **AND** the phone test finds that after `EditDraft` events for thread "t1" with "hello", the core holds "hello" for "t1" and the event caused no render
- **AND** the phone test finds that after a send on "t1" the core holds "" for "t1"; that after an `EditDraft` for "t1" with "kept", opening thread "t2" and closing it, the core still holds "kept" for "t1"; and that when the user then opens "t1" the thread view's composer draft is "kept"
- **AND** the guard finds that `use-composer-draft-sync.ts` declares none of `localEditGenerationRef`, `acknowledgedLocalEditGenerationRef`, `handledComposerSyncNonceRef`, `hydratedComposerSessionKeyRef` and `pendingComposerDraftRef`; that it calls `windowCore.draftSelect`, `windowCore.draftHostSnapshot`, `windowCore.draftEdit`, `windowCore.draftTimerFired`, `windowCore.draftSaveDone`, `windowCore.draftFlush` and `windowCore.draftClearForSubmit`; and that `shouldAdoptComposerSnapshot` only returns a call to an import from `contracts/client-core.ts`
- **AND** the guard finds that `Model` in `crates/pi-remote-core/src/app.rs` has a field of type `Drafts`, and that `crates/pi-remote-core/src` calls `.drafts.edit(`, `.drafts.clear(` and `.drafts.keep_recent(`
- **AND** the iOS source test finds, on the SwiftUI `TextField` marked `composer-field` in `apps/ios/Pi/Views/ComposerBar.swift`, an `.onChange(of: text)` whose action calls `core.send(.editDraft(thread: thread, text:` with the new value, and fails on a fixture copy of the file without it
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/composer-draft-snapshot.spec.ts && PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/composer-draft-sync.spec.ts apps/desktop/tests/core/composer-draft-flush.spec.ts apps/desktop/tests/core/model-change-keeps-draft.spec.ts && cargo test -p pi-remote-core --test client_drafts && node --test apps/ios/scripts/composer-draft.test.mjs && node scripts/check-client-core-owner.mjs --area drafts`

## REMOVED Requirements

### Requirement: Drafts per thread live in the core on both surfaces

**Reason**: Replaced by "Drafts per thread live in the core and stay for recently viewed threads". Opening or closing a thread no longer drops the other threads' drafts.

**Migration**: None. The phone draft test and the owner guard's drafts area follow the new requirement.

### Requirement: Behaviour and the existing tests stay as they are

**Reason**: It was a rule for the change that moved client logic into the core without changing behaviour. This change changes behaviour on purpose (instant open from a cache, typing during a switch, merged phone snapshots), so the tests that encode the old behaviour change with it.

**Migration**: None. The tests of each change prove that change. The changed tests are listed in `tasks.md` of `instant-thread-open-from-cache`.
