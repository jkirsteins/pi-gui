## RENAMED Requirements

- FROM: `### Requirement: The open transcript lives in the core on both surfaces`
- TO: `### Requirement: The core merges the open transcript on both surfaces`

## MODIFIED Requirements

### Requirement: The core merges the open transcript on both surfaces

The core's generic transcript code SHALL merge updates into the open thread's transcript on both surfaces. On the phone the core holds the protocol rows and does the paging. The window SHALL keep its own rows, and its core SHALL hold no list of them. For each patch the window gives the core its row count. The core decides whether the patch fits, works out the merged row order, and asks for the whole transcript when it does not fit. What users see SHALL not change.

#### Scenario: The transcript merges in the core and behaves as before

- **WHEN** the phone transcript tests, the window hydration tests, the shared suite, the owner guard for the transcript area and the owner guard's own tests run
- **THEN** they pass
- **AND** the guard finds no definition of `apply_transcript`, `apply_page` or `older_request` in `crates/pi-remote-core/src`, and that `struct Mirror` declares no field `entries`, `start` or `older_in_flight` and has a field of type `Transcript<Row>`
- **AND** the guard finds that `struct DesktopClient` in `crates/pi-client-wasm/src/client.rs` has no field of a `Transcript` type, and it fails on a copy of that file with such a field
- **AND** the guard finds that `applySelectedTranscriptPatch` in `apps/desktop/contracts/desktop-state.ts` only returns a call to `applyTranscriptPatch` imported from `contracts/client-core.ts`
- **AND** the guard finds that `apps/desktop/src/app/desktop-app-state.ts` declares no `resendRequested`, and that the listener passed to `onSelectedTranscriptChanged` calls `windowCore.transcriptPayload`
- **AND** a unit test, running in Node through `contracts/client-core.ts`, applies a patch that replaces row 500 of a 1000-row record and finds that every other row of the result is the same object (`toBe`) as in the record, and that row 500 is the same object as the patch's row
- **AND** a search of the sources under `crates` and `apps/desktop` finds no `ResendTranscript`, no `resend-transcript` and no `fn resend_requested`
- **Verified by:** `cargo test -p pi-remote-core --test mirror --test items && pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/desktop-app-state.spec.ts apps/desktop/tests/unit/client-core-transcript.spec.ts && node scripts/check-client-core-suite.mjs && node scripts/check-client-core-owner.mjs --area transcript && node --test scripts/check-client-core-owner.test.mjs && (git grep --untracked -nE "ResendTranscript|resend-transcript|fn (r#)?resend_requested" -- crates apps/desktop; test $? -eq 1)`
