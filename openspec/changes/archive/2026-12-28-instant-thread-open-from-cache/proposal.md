## Why

Backlog task TASK-473.8, under epic TASK-473 ("pi-gui feels local"). Opening a thread does not feel local today.

- Desktop: a thread click blanks the transcript to "Loading history..." and makes the composer empty, busy and inert until main answers. Keys typed right after the click are lost. Main answers through the window's serialized action queue, so a slow queued action, such as an extension slash command, delays the switch by its whole run (6.5 s for a 6 s command in a spike).
- Phone: opening a thread clears its rows. Every snapshot (resync, reconnect) clears the rows again and keeps only the newest page. The iPhone thread screen has no view identity per thread, so its draft and scroll state leak between threads. The user often sees an empty transcript until they scroll.

The epic principles P6 (no blank screens), P7 (local-first cache), P8 (resync merges, never wipes) and P12 (client logic lives in the shared Rust core) are the review bar.

## What Changes

- The shared client core (`crates/pi-client-core`) gets a memory-only cache of recently viewed threads: their transcript and their draft. It keeps the open thread and the 10 threads viewed before it. Nothing is stored on disk.
- Opening a cached thread shows its rows and its draft at once, on desktop and phone, then takes the host's answer. Opening a thread that is not cached shows a loading state, never an empty transcript, and takes typing at once.
- Text typed while a thread opens is kept. When the user did not type, the host's draft replaces the cached one.
- Phone: a snapshot for the open thread merges into the rows shown and keeps older pages already loaded. Opening a thread no longer clears its rows. The iPhone thread screen gets one view identity per thread. The thread view gets a loading flag and the open thread's draft.
- Desktop: the composer is no longer empty, busy or inert during a switch. Until main has the opened thread, the composer sends, stops and attaches nothing; the shared core decides this. The select-thread request still runs through the window's action queue (the user dropped running it outside the queue in review).
- **BREAKING** (behaviour and tests): the `thread-selection` rules that require an empty, busy, inert composer and "Loading history..." on every switch are replaced. The `shared-client-core` rule that opening a thread drops the other threads' drafts is replaced. The `shared-client-core` rule that forbids changing existing tests is removed. Existing tests that encode the old behaviour change with it.

## Capabilities

### New Capabilities

- `thread-cache`: the core's cache of recently viewed threads, shared by both surfaces: instant open from the cache, the loading state of a cold open, the eviction rule, and the phone's snapshot merge.

### Modified Capabilities

- `thread-selection`: a thread click shows cached rows and the cached draft at once, a cold click shows "Loading history...", the composer takes typing during a switch, typed text wins over main's draft, and composer actions wait until main has the thread. The desktop transcript shows the last message after open, a full resend, a hide and show, and a reload.
- `shared-client-core`: drafts of recently viewed threads stay in the core; the rule that no existing test may change is removed.
- `ios-app`: the simulator app opens a thread from its cache and shows the last message after open, a resync, a reconnect and a return from the background, against a real desktop.

## Impact

- Rust: `crates/pi-client-core` (new `thread_cache.rs`, `transcript.rs`, `drafts.rs`, `testing/`), `crates/pi-remote-core` (`mirror.rs`, `app.rs`, `view.rs`), `crates/pi-client-wasm` (`client.rs`, `lib.rs`).
- Desktop: `electron/main.ts` and `electron/remote/phone-view.ts` (phone test hooks), `contracts/client-core.ts`, `contracts/desktop-state.ts`, `src/app/App.tsx`, `src/app/desktop-app-state.ts`, `src/app/actions/state-patches.ts`, `src/app/actions/view-switch.ts`, `src/features/conversation/composer-panel.tsx`, `src/features/conversation/hooks/use-session-composer.tsx`, `src/features/conversation/hooks/use-slash-menu.tsx`, `src/features/conversation/hooks/use-composer-draft-sync.ts`.
- iOS: `Pi/Views/RootView.swift`, `Pi/Views/ThreadScreen.swift`, `PiUITests/DesktopE2ETests.swift`.
- Guards: `scripts/check-client-core-owner.mjs` (drafts area), `scripts/client-core-ratchet.json` (lower counts only), `scripts/check-client-core-suite.mjs` (new suite names).
- Tests that change: `apps/desktop/tests/core/instant-thread-selection.spec.ts`, `crates/pi-remote-core/tests/client_drafts.rs`, and the phone mirror tests that expect a snapshot to clear rows. The window hydration unit tests (`apps/desktop/tests/unit/desktop-app-state.spec.ts`) do not change: the hydration reducer still drops main's record on a switch, and the cached record comes from the core (`shownTranscript`), not from the reducer.
- Out of scope: a disk cache that survives a restart, the jump-to-latest button and send scrolling (TASK-473.9), thread or project clicks leaving the window's action queue (a switch still waits behind a slow queued action, such as a slash command; its cached rows and typing still show at once).
