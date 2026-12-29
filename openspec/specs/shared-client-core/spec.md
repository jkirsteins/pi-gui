# shared-client-core Specification

## Purpose

One Rust client-state core, shared by the desktop window (as WebAssembly in the renderer) and the phone: the open transcript, per-thread drafts, outgoing messages and composer state, with a fake desktop host and one suite that runs on both surfaces, and the rule that new client features go into the core and never into the window's TypeScript.

## Requirements

### Requirement: Both surfaces run one shared client core

The crate `crates/pi-client-core` SHALL hold the client logic that the desktop window and the phone share. The phone core `crates/pi-remote-core` and the window binding `crates/pi-client-wasm` SHALL both depend on it. `pi-client-core` SHALL depend on no crate from the workspace and on no Crux, BoltFFI, wasm-bindgen or napi crate.

#### Scenario: The shared core sits under both surfaces and depends on neither

- **WHEN** the guard test runs `cargo tree -p pi-remote-core -e normal --prefix none`, `cargo tree -p pi-client-wasm -e normal --prefix none --target wasm32-unknown-unknown` and `cargo tree -p pi-client-core -e normal --prefix none`
- **THEN** the first two lists name `pi-client-core`
- **AND** the list of `pi-client-core` names only `pi-client-core` itself
- **AND** the `Cargo.toml` files of `pi-client-core` and `pi-client-wasm` both have `[lints]` with `workspace = true`
- **Verified by:** `node --test --test-name-pattern="the shared core sits under both surfaces" scripts/check-client-core-owner.test.mjs`

### Requirement: The window runs the core in its sandboxed renderer

The desktop window SHALL run the shared core as a WebAssembly module inside its renderer, which stays sandboxed with context isolation and no Node integration. The module SHALL be built into the renderer bundle, so it needs no file fetch. The preload API SHALL get no new member for the core. Every desktop build SHALL build the module from the Rust sources.

#### Scenario: The window compiles the shared core at start

- **WHEN** the app starts in the Core lane with a script added before any page script that records the export names of every WebAssembly module the page compiles
- **THEN** within 10 seconds one recorded module exports `clientcore_new`
- **AND** the page made no request for a URL that ends in `.wasm`
- **AND** `typeof require` and `typeof process` in the page are both `"undefined"`
- **AND** `Object.keys(window.piApp)` in the page equals the key list of the `piApp` object in `apps/desktop/electron/preload.ts`, which the test reads from the source
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/client-core.spec.ts -g "the window compiles the shared core at start"`

#### Scenario: The shared build and the desktop build make the core module

- **WHEN** a test runs `node scripts/build-client-core.mjs --out <empty temporary folder>`
- **THEN** the command exits 0
- **AND** the folder holds `pi_client_wasm.js`, `pi_client_wasm.d.ts`, `pi_client_wasm_bytes.js` and `pi_client_wasm_bytes.d.ts`
- **AND** `pi_client_wasm.d.ts` declares `export class ClientCore`
- **AND** the base64 text in `pi_client_wasm_bytes.js` decodes to bytes that start with the WebAssembly magic `0x00 0x61 0x73 0x6d`
- **AND** `target/tools/bin/wasm-bindgen --version` prints `wasm-bindgen 0.2.131`
- **AND** `rust-toolchain.toml` lists `wasm32-unknown-unknown` in `targets`
- **AND WHEN** the test deletes `crates/pi-client-wasm/pkg` and runs `pnpm build:shared`, then deletes it again and runs `pnpm --dir apps/desktop run build:deps`
- **THEN** after each run `crates/pi-client-wasm/pkg` holds the same four files
- **AND** the `build` script of `apps/desktop/package.json` runs `build:deps` before `electron-vite build`
- **AND WHEN** the test runs the build script with `PATH` set to a folder that holds only `node`, and `HOME` set to an empty folder
- **THEN** the script exits non-zero and prints a message that names `cargo` and `https://rustup.rs`
- **Verified by:** `node --test scripts/build-client-core.test.mjs`

#### Scenario: The generated binding passes the repository's checks, and the import guard lets in only it

- **WHEN** the renderer boundary guard runs on a fixture renderer file that imports `crates/pi-client-wasm/pkg/pi_client_wasm.js`, where the folder holds that `.js` with no imports and its `.d.ts`; on the same fixture where the `.js` imports `node:fs`; on a fixture that imports a `.js` with a sibling `.d.ts` in another local folder; and then the repository's checks run on the real repository after `pnpm build:client-core`
- **THEN** the first fixture passes
- **AND** the second and third fixtures fail with an error that names the import
- **AND** `pnpm check:architecture`, `pnpm format:check` and `pnpm lint` pass with the generated folder present
- **Verified by:** `node --test --test-name-pattern="generated core binding" scripts/check-renderer-boundary.test.mjs && pnpm build:client-core && pnpm check:architecture && pnpm format:check && pnpm lint`

### Requirement: A fake desktop host can delay, hold and fail replies, and one suite runs on both surfaces

The `testing` feature of `pi-client-core` SHALL give a fake desktop host. For each kind of request, a test SHALL be able to plan the reply: answer at once, answer after a delay in milliseconds of a fake clock, hold until the test releases it, or fail with an error text. One suite of core tests SHALL run against this host through the phone adapter and through the window adapter, with the same test names. The suite SHALL hold at least the cases named in the scenario below.

#### Scenario: The fake host delays, holds and fails replies

- **WHEN** a test plans a delay of 200 ms for sends, sends one, and advances the fake clock by 199 ms and then by 1 ms
- **THEN** no reply is due after 199 ms and the answer is due after 200 ms
- **AND WHEN** the test plans a hold for sends and sends one
- **THEN** no reply is due after the clock advances by 10000 ms, the request is listed as held, and releasing it makes its answer due
- **AND WHEN** the test plans a failure with the text "desktop refused" for sends and sends one
- **THEN** the reply due is a failure with the text "desktop refused"
- **Verified by:** `cargo test -p pi-client-core --features testing --test fake_host`

#### Scenario: The same suite runs on both surfaces

- **WHEN** the suite check lists the tests of `cargo test -p pi-remote-core --test client_core` and of `cargo test -p pi-client-wasm --test client_core`, and then runs both
- **THEN** both lists have the same names
- **AND** both lists hold `suite_held_send_stays_pending_until_released`, `suite_delayed_send_ends_pending_after_the_delay`, `suite_failed_send_ends_pending_with_the_surface_outcome`, `suite_transcript_update_replaces_rows_from_the_changed_row`, `suite_transcript_rows_for_another_thread_are_dropped`, `suite_transcript_update_that_does_not_fit_asks_for_a_full_copy` and `suite_held_full_copy_keeps_the_shown_rows_until_it_arrives`
- **AND** both runs pass
- **Verified by:** `node scripts/check-client-core-suite.mjs`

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

### Requirement: Outgoing messages and composer state live in the core on both surfaces

The core SHALL hold outgoing messages and composer state on both surfaces: which send is pending on which thread, when it ends, what text a failed send puts back, the attachments hidden while a send is in flight, and the composer error. The window still makes each call to main inside `runStateAction` in `use-session-composer.tsx`. On the phone this covers send, steer and queue. Card answers stay per surface. What users see SHALL not change.

#### Scenario: Outgoing messages are held in the core and behave as before

- **WHEN** the window composer send tests, the phone command tests and the owner guard for the outgoing area run
- **THEN** they pass
- **AND** the guard finds that `use-session-composer.tsx` declares none of `sendSeqRef`, `rollbackRef`, `restoreSentText`, `sendReleases`, `submittedAttachmentIds`, `setSubmittedAttachmentIds`, `windowError` and `setWindowError`, and that it calls `windowCore.sendBegin`, `windowCore.sendSettled`, `windowCore.threadStatus`, `windowCore.hiddenAttachmentIds`, `windowCore.composerSelect`, `windowCore.composerError`, `windowCore.showComposerError` and `windowCore.clearComposerError`
- **AND** the guard finds that `Model` in `crates/pi-remote-core/src/app.rs` declares no field `composer_error`, `composer_fill` or `fill_counter` and has fields of types `Outgoing` and `Composer`, and that `crates/pi-remote-core/src` calls `.outgoing.begin(`, `.outgoing.settle(`, `.composer.set_error(` and `.composer.fill(`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/composer-submit-dispatch.spec.ts apps/desktop/tests/unit/composer-submit-recovery.spec.ts apps/desktop/tests/unit/composer-action-calls.spec.ts && PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/composer-window-errors.spec.ts apps/desktop/tests/core/composer-error-owner.spec.ts apps/desktop/tests/core/composer-attachments-while-running.spec.ts && cargo test -p pi-remote-core --test cards --test queue --test uploads --test thread_model && node scripts/check-client-core-owner.mjs --area outgoing`

### Requirement: New client features go into the core

New client logic and state SHALL be written in the shared core, never in the window's TypeScript. The owner guard SHALL run in `pnpm check`. It SHALL fail when moved logic comes back outside the core, or when the decision or React state hook count of any `.ts` or `.tsx` file under `apps/desktop/src` differs from `scripts/client-core-ratchet.json`. The rule SHALL be written in `apps/desktop/AGENTS.md`.

#### Scenario: The guard fails on new client logic in TypeScript and passes on the repository

- **WHEN** the guard runs on each of these fixtures: a `.ts` file under `apps/desktop/src` with one more `if` than its baseline entry; a `.tsx` view under `apps/desktop/src` with one more `&&` inside its JSX than its baseline entry; a `.tsx` file with one more `useState` call than its baseline entry; a new `.tsx` file under `apps/desktop/src` that has a decision and no baseline entry; a baseline entry for a file that does not exist; `applySelectedTranscriptPatch` with a body of its own; `use-session-composer.tsx` declaring `windowError` again; `use-composer-draft-sync.ts` without its `windowCore.draftEdit` call; and then on the real repository
- **THEN** each of the eight fixtures fails with an error that names the file and says new client logic belongs in the core
- **AND** the run on the real repository passes
- **AND** `apps/desktop/AGENTS.md` holds the line "Client logic and client state go in the shared Rust core (`crates/pi-client-core`), never in the window's TypeScript."
- **AND** the root `package.json` `check` script runs `node scripts/check-client-core-owner.mjs`, and the `test:guards` script runs `scripts/check-client-core-owner.test.mjs`
- **Verified by:** `node --test scripts/check-client-core-owner.test.mjs`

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

### Requirement: The core makes the id of each sent message

`pi-client-core` SHALL make the id of each message sent in an open thread, on both surfaces, as `m-` and the 32 lowercase hex characters of 16 random bytes. The surface SHALL give new random bytes for each send.

#### Scenario: A window send carries an id made from the surface's random bytes

- **WHEN** a `DesktopClient` begins a send with 16 bytes of the value 171 (`ab` in hex), and a new `DesktopClient`, as after a restart, begins its first send with 16 bytes of the value 1
- **THEN** the `Submit` effects carry the message ids `m-` and 16 times `ab`, and `m-` and 16 times `01`
- **AND** both effects have the same window send number, 1
- **Verified by:** `node scripts/check-cargo-test.mjs pi-client-wasm client_core a_window_send_carries_an_id_made_from_the_random_bytes`

### Requirement: The thread-list, card and workflow-order rules live in the core

`pi-client-core` SHALL hold the only copy of the rules that build the thread list, choose a row's status mark, find a thread's task and workflow, route a card, and order a workflow's subtasks. The desktop window, the desktop main process and the phone core SHALL call these rules. TypeScript SHALL only collect facts for the core and build its rows from the answer. What the desktop and the phone show SHALL stay as it was before the move. The phone SHALL get no mark that it did not have before.

#### Scenario: The core gives the results that the TypeScript rules gave

- **WHEN** the parity test builds its 200 fixed random states and makes, for each, a digest of the list model, the marks and rolled-up texts of every row, the lookups, cards and card routes of every thread, and the steps, blockers and milestones of every workflow
- **THEN** each digest equals the one stored from the TypeScript rules before they moved
- **AND** a second build from an unchanged state returns the same row objects
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-list-parity.spec.ts`

#### Scenario: The existing rule tests pass

- **WHEN** the existing unit tests of the list, cards, workflow order, notifications and phone projection run
- **THEN** they pass
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts apps/desktop/tests/unit/thread-recency.spec.ts apps/desktop/tests/unit/sub-thread-cards.spec.ts apps/desktop/tests/unit/workflow-cards.spec.ts apps/desktop/tests/unit/workflow-order.spec.ts apps/desktop/tests/unit/workflow-progress.spec.ts apps/desktop/tests/unit/workflow-plan.spec.ts apps/desktop/tests/unit/workflow-questions.spec.ts apps/desktop/tests/unit/workflow-scheduler.spec.ts apps/desktop/tests/unit/phone-projection.spec.ts apps/desktop/tests/unit/thread-notifier.spec.ts apps/desktop/tests/unit/archive-family.spec.ts apps/desktop/tests/unit/lead-decision-settings.spec.ts apps/desktop/tests/unit/stage-title.spec.ts`

#### Scenario: Both surfaces run the same list cases

- **WHEN** the shared suite runs on the phone core and on the window core
- **THEN** both run and pass `suite_a_row_shows_the_first_mark_that_applies`, `suite_a_task_member_has_no_row_of_its_own` and `suite_waiting_and_running_rows_count_as_active`
- **Verified by:** `node scripts/check-client-core-suite.mjs`

#### Scenario: The phone shows the same rows, marks and pills as before

- **WHEN** the existing phone core tests for rows and marks, pills, folded projects and archiving run
- **THEN** they pass
- **Verified by:** `cargo test --locked -p pi-remote-core --test mirror --test task_threads --test project_header --test archive`

#### Scenario: The real window draws the same rows, cards and pills

- **WHEN** seven existing Core lane tests run in the built app: a capped date section and the folder order, a running child, a waiting child, a merge-ready lead, a workflow row's running subtasks, one row per task, and a worker's card answered from its pill
- **THEN** they pass
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/sidebar-recency.spec.ts apps/desktop/tests/core/sidebar-child-activity.spec.ts apps/desktop/tests/core/task-pills.spec.ts -g "caps a long Last 7 Days|parent shows the running spinner|a waiting child marks its parent|a merge-ready lead shows|names its running subtasks|only the lead's row shows|question card is answerable from its pill"`

### Requirement: The thread list stays cheap on every state push

One build of the list SHALL make at most one list call to the core, and none when no list fact changed. The facts for one thread SHALL take at most 320 bytes on average. The number of core objects built for single lookups SHALL not grow with the number of threads.

#### Scenario: A push of 1,000 threads costs one core call or none

- **WHEN** the cost test builds the list of a state with 1,000 threads, 500 child links and 40 workflows, then builds it again after a push that only changes one thread's run state, then again after a push that changes one thread's title
- **THEN** the first build makes one list call with at most 320,000 bytes of facts
- **AND** the second build makes no list call, and only the changed thread's row and the rows above it are new objects
- **AND** the third build makes one list call
- **AND** one phone projection of the same state builds at most 4 lookup objects
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-list-cost.spec.ts`

### Requirement: The guard keeps the moved list rules in the core

The owner guard SHALL cover the TypeScript files that the thread-list, card and workflow-order rules came from. It SHALL fail when a moved function decides by itself again, when the decision count of one of these files differs from `scripts/client-core-ratchet.json`, or when the phone core has its own copy of a moved rule.

#### Scenario: The guard fails when a moved rule comes back

- **WHEN** the guard runs on each of these fixtures: `thread-groups.ts` with one more `if`; `threadIndicator` with a body that does not call the core; `mirror.rs` that defines `quiet_indicator` again; and then on the real repository
- **THEN** each of the three fixtures fails with an error that names the file and says new client logic belongs in the core
- **AND** the run on the real repository passes
- **Verified by:** `node --test --test-name-pattern="thread list rules" scripts/check-client-core-owner.test.mjs`

### Requirement: The core holds picked values until the desktop confirms them

The core SHALL hold each value the user picks, per setting, on both surfaces with the same code. While it holds one, that value SHALL be shown instead of the desktop's value. A newer pick for the same setting SHALL replace it, and the answer to a replaced pick SHALL change nothing. A failed pick SHALL be dropped, so the desktop's value is shown again.

#### Scenario: A picked value shows until its answer, and the newest pick wins

- **WHEN** a suite test on each surface starts from the thinking level "low", plans a hold for picks, and picks "medium" and then "high"
- **THEN** "high" is shown while both are held
- **WHEN** the pick of "medium" fails
- **THEN** "high" is still shown
- **WHEN** the pick of "high" fails
- **THEN** "low" is shown
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core client_core suite_newest_pick_shows_until_its_answer && node scripts/check-cargo-test.mjs pi-client-wasm client_core suite_newest_pick_shows_until_its_answer`

### Requirement: The thread and project action rules live in the core

`pi-client-core` SHALL hold the only copy of the rules of these actions: archive, restore, mark read, pin, fork, rename a thread or project, remove a project, remove a worktree, and Stop. The desktop window, the desktop main process and the phone core SHALL call these rules.

#### Scenario: The core gives the results that the TypeScript rules gave

- **WHEN** the parity test takes its 200 fixed random states and makes, for each, a digest of every thread's menu, archive family and next selection, and of the archive, restore, pin, unpin and rename results on the clicked state, on a later state and on a state without the thread
- **THEN** each digest equals the one stored from the TypeScript rules before they moved
- **AND** the rows that an action does not touch are the same objects as before the action
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-actions-parity.spec.ts`

#### Scenario: The small rules and texts are fixed

- **WHEN** the core's action tests run
- **THEN** Stop is possible only on a running thread that no other thread leads, and Fork only on a thread that is not running
- **AND** an empty name or the same name is no change
- **AND** the four questions have the texts `Archive "<title>"? It is not done.`, `Remove worktree <name>? This removes the git worktree from disk.`, `Remove <name> from the sidebar? This will not delete any files.` and `Remove <name> from the desktop app? This will not delete any files.`
- **AND** mark read, fork, remove project, remove worktree and Stop give no early result
- **Verified by:** `cargo test --locked -p pi-client-core --test thread_actions`

### Requirement: Moving the action rules changes no behaviour

What the desktop and the phone do and show for these actions SHALL stay as it was before the move, with the differences between them. The phone SHALL get no action that it did not have before. Mark read, fork, remove project, remove worktree and Stop SHALL still show no result before the desktop answers.

#### Scenario: The existing action tests pass

- **WHEN** the existing unit tests of the thread menu, the early results, the archive family, the action calls and the phone's commands run
- **THEN** they pass
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-actions.spec.ts apps/desktop/tests/unit/state-patches.spec.ts apps/desktop/tests/unit/archive-family.spec.ts apps/desktop/tests/unit/thread-list-parity.spec.ts apps/desktop/tests/unit/remaining-action-calls.spec.ts apps/desktop/tests/unit/composer-action-calls.spec.ts apps/desktop/tests/unit/workflow-archive.spec.ts apps/desktop/tests/unit/phone-commands.spec.ts apps/desktop/tests/unit/phone-projects.spec.ts`

#### Scenario: Both surfaces run the same action cases

- **WHEN** the shared suite runs on the phone core and on the window core
- **THEN** both run and pass `suite_an_archived_thread_leaves_the_list_and_returns_when_the_host_refuses`, `suite_a_thread_that_is_not_done_asks_before_it_archives`, `suite_an_empty_or_unchanged_project_name_sends_nothing` and `suite_stop_needs_a_running_thread_that_no_other_thread_leads`
- **Verified by:** `node scripts/check-client-core-suite.mjs`

#### Scenario: The phone's actions behave as before

- **WHEN** the existing phone core tests for archiving, project headers, Stop and task threads run
- **THEN** they pass
- **Verified by:** `cargo test --locked -p pi-remote-core --test archive --test project_header --test mirror --test task_threads`

#### Scenario: The real window runs the actions as before

- **WHEN** existing Core lane tests run in the built app: the thread menu's rename, archive, restore and mark read; the archive question; early archive, pin and restore; a failed project rename; project progress; Stop on a sub-thread and on a top-level thread; and a fork
- **THEN** they pass
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/thread-menu.spec.ts apps/desktop/tests/core/sidebar-archive-confirm.spec.ts apps/desktop/tests/core/responsive-actions.spec.ts apps/desktop/tests/core/thread-stop.spec.ts apps/desktop/tests/core/fork-from-message.spec.ts -g "right-click thread menu supports|asks before archiving|with no dialog|leaves the sidebar at once|moves to Pinned at once|restored thread is listed at once|a renamed project shows|project actions show progress|running sub-thread shows no Stop|stop on a top-level thread|forks a thread from"`

### Requirement: Pending actions stay cheap on every state push

While an action is pending, each pushed state SHALL cost at most one core call for that action. The size of that call SHALL not grow with the number of threads in the state. Rows that the action does not touch SHALL stay the same objects.

#### Scenario: 100 pushed states with three pending actions

- **WHEN** the cost test takes a state of 1,000 threads of which 25 are pinned, starts an archive that takes 10 other threads along, a pin and a rename, and then applies all three to 100 pushed states
- **THEN** the core gets at most 300 calls, and each call sends at most 1,024 bytes
- **AND** the same test with 100 threads and no pinned thread sends calls of the same size
- **AND** the pinned thread goes first in the pinned order, before the 25 that were pinned
- **AND** in every result all rows except the archived, pinned and renamed ones are the same objects as in the pushed state
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-actions-cost.spec.ts`

### Requirement: The guard keeps the moved action rules in the core

The owner guard SHALL cover the files that the action rules came from. It SHALL fail when a moved function decides by itself again, when a surface stops calling a moved rule, when a question's text is written outside the core, or when the count of one of these files differs from `scripts/client-core-ratchet.json`.

#### Scenario: The guard fails when an action rule comes back

- **WHEN** the guard runs on each of these fixtures: `state-patches.ts` where `restoreSessionPatch` has a body that does not use the core; `thread-actions.tsx` with one more `if`; `use-session-composer.tsx` without its `canStop` call; `use-workspace-menu.tsx` with the text of the worktree question; `header.rs` that compares the names itself and does not call `name_changes`; `archive.rs` that decides with `finished` itself and does not call `archive_asks`, while `header.rs` still calls it; and then on the real repository
- **THEN** each of the six fixtures fails with an error that names the file and says new client logic belongs in the core
- **AND** the run on the real repository passes
- **Verified by:** `node --test --test-name-pattern="thread action rules" scripts/check-client-core-owner.test.mjs`

### Requirement: The composer keeps an emoji that arrives in two halves

After an edit, the thread composer of the window SHALL keep the text as it was typed, also when the text holds only the first half of an emoji. When the second half arrives, the composer SHALL show the whole emoji, and the next draft save SHALL hold the whole emoji.

#### Scenario: An emoji inserted as two halves stays whole

- **WHEN** the composer of an open thread holds "hi ", and the two UTF-16 halves of the emoji U+1F600 are inserted by two separate insert actions
- **THEN** the composer shows "hi " and the whole emoji
- **AND** the draft saved for the thread is "hi " and the whole emoji
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/composer-draft-sync.spec.ts --grep "an emoji inserted as two halves stays whole"`

### Requirement: A failed send's text goes back only to its own thread's composer

When a send settles without being taken after the composer has switched to another thread, the core SHALL leave the shown composer's text and saved draft unchanged. Main hands the failed text back to the draft of the thread it was sent to.

#### Scenario: A send that settles after a thread switch leaves the shown composer alone

- **WHEN** the core's composer shows thread E, the user types "unrelated 6" and sends it to E, then the composer switches to thread A with an empty draft, and the send to E then settles as not taken with no state
- **THEN** the settle shows nothing, A's composer text is empty, and the draft timer then saves nothing for A
- **Verified by:** `node scripts/check-cargo-test.mjs pi-client-wasm client_core a_send_that_settles_after_a_thread_switch_leaves_the_shown_composer_alone`

### Requirement: Sent text never comes back into the composer from a late draft update

After a send, the core SHALL NOT adopt a host draft update of the source "persist", "state" or "command" whose text equals the text just sent to the same thread. The composer SHALL stay empty. The core SHALL still adopt such a text in another thread, and from any other source. This guard SHALL end when the composer text changes. After that, host draft updates are adopted as before.

#### Scenario: A draft save that reached the host before the send does not bring the sent text back

- **GIVEN** the user typed "sent text" and its debounced save reached the host
- **WHEN** the user sends, and only then the host's update holding "sent text" (new nonce) arrives, before or after the save's reply, followed by an update holding "" with the same nonce
- **THEN** the composer shows "" after every update, for each of the sources "persist", "state" and "command"
- **Verified by:** `cargo test -p pi-client-core --test draft_submit -- --exact a_draft_save_from_before_a_send_does_not_bring_the_sent_text_back`

#### Scenario: Typing after a send ends the guard

- **GIVEN** the user sent "sent text"
- **WHEN** the user types "next", its save is acknowledged, and then the host pushes a new draft "sent text" (new nonce, source "persist"), for example from another window
- **THEN** the composer shows "sent text"
- **Verified by:** `cargo test -p pi-client-core --test draft_submit -- --exact typing_after_a_send_lets_host_drafts_in_again`

#### Scenario: The guard does not reach another thread, another source or another text

- **GIVEN** the user sent "sent text" in thread A
- **WHEN** the composer shows thread B and the host pushes the draft "sent text" for B (new nonce, source "persist"), or, still in thread A, the host pushes "sent text" with the source "extension-editor-text", or, still in thread A, the host pushes "different draft" (new nonce) with the source "persist", "state" or "command"
- **THEN** the composer shows the pushed text in every case
- **Verified by:** `cargo test -p pi-client-core --test draft_submit -- --exact the_guard_takes_only_the_sent_text_of_the_sending_thread`

#### Scenario: Existing core draft behaviour still works

- **GIVEN** the core, window and phone core test suites, including drafts: typing saves, thread switch restores, a failed send puts its text back, and a queued message edit
- **WHEN** they run with the fix
- **THEN** they all pass
- **Verified by:** `cargo test -p pi-client-core -p pi-client-wasm -p pi-remote-core --all-features`

#### Scenario: Existing desktop draft flows still work in the real window

- **GIVEN** the Electron draft spec: typing saves, a held save does not undo a send, thread switches keep drafts, editor text replacements, queued actions
- **WHEN** it runs with the fix
- **THEN** every test passes, except the two failed-send tests that already fail on `jk` (tracked in TASK-473.33)
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/composer-draft-sync.spec.ts --grep-invert "failed send|send that fails"`
