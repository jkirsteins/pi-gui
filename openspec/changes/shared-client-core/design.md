## Context

Today the two surfaces keep their client state apart:

- Phone: the Crux app in `crates/pi-remote-core`. `mirror.rs` holds the open thread's rows (`entries`, `start`, `older_in_flight`) and merges snapshots, changes and older pages. `app.rs` holds `composer_error`, `composer_fill`, the pending `commands` and the thread actions in flight (`archiving`, project commands in `header.rs`). The draft text lives only in the SwiftUI `@State var draft` of `ThreadScreen.swift`.
- Window: TypeScript in the renderer. `use-composer-draft-sync.ts` holds the draft with edit generations, a sync nonce and a 350 ms debounced save. `use-session-composer.tsx` holds the send sequence, the put-back of sent text, the send release once the thread runs, hidden attachments and window composer errors. `desktop-app-state.ts` and `applySelectedTranscriptPatch` in `contracts/desktop-state.ts` merge transcript patches from main. The thread list and the thread actions also live in TypeScript; they move in their own subtasks (see Size).

The user decided: one shared Rust client-state core, used by both surfaces, behaviour unchanged, each surface feeding the core through a thin adapter, and a fake desktop host for tests. Later the user added the thread list and the thread actions to the scope, then split them into their own subtasks. The user also set the rule that new features go into the core and never into TypeScript.

## Goals / Non-Goals

**Goals**

- One Rust crate holds the open transcript (paging and merge), per-thread drafts, outgoing messages and composer state. Both surfaces run that code.
- The window runs the core inside its sandboxed renderer. The renderer, main and preload boundary stays as tight as it is.
- A fake desktop host with delay, hold and fail, and one suite that runs on both surfaces.
- No change in what users see. Existing tests stay unchanged and pass.
- An enforced rule: TypeScript client logic in the window can only shrink.

**Non-Goals**

- Any new feel. Optimistic rows, client ids, per-thread phone drafts that survive a thread switch, retry, caching: all later TASK-473 subtasks.
- The thread list and the thread actions. They are slices B and C, TASK-473.25 and TASK-473.26 (see Size).
- Cards and questions, the message queue, the model and thinking pickers, settings and all other client state.
- The window's state hydration lane (`reduceDesktopHydration`: pulls, pushes, failures, revision merge). It stays TypeScript under the ratchet. TASK-473.8 reworks that lane.
- Host logic in main, such as `selectedTranscriptPatch` (main computes patches) and `archive-family.ts` (main archives threads). Main is the host, not a client.
- Composer command parsing (`parseTreeComposerCommand`, `parseShellCommand`, slash and mention menus).
- The generic action runner (`runStateAction`, the action tracker, the window action queue). It is the window's effect runner and settings use it too.

## Decisions

### 1. A new crate `crates/pi-client-core`, with no dependencies

The shared code is a new crate, not a module of `pi-remote-core`. `pi-remote-core` pulls Crux, BoltFFI, syntect with the Oniguruma C library and merman. None of them belong in the window, and syntect's C code does not build for `wasm32-unknown-unknown`. A plain crate with no dependencies builds for iOS, macOS, wasm32 and the test host alike (spike 1 and 3).

Both new crates inherit the workspace lints with `[lints] workspace = true` (`unsafe_code = "deny"`, `missing_docs = "deny"`, pedantic clippy). Modules:

| Module | Holds | Used by |
| --- | --- | --- |
| `transcript` | `Transcript<R>`: open thread, `start` index, rows, older page in flight | phone `Mirror`, window `DesktopClient` |
| `drafts` | `Drafts` (text per thread, edit count) and `DraftSync` (host sync of the window draft) | phone `Model`, window |
| `outgoing` | `Outgoing`: pending sends per thread with id, text and edit count | phone `Model`, window |
| `composer` | `Composer`: composer error per thread, the fill for the field | phone `Model`, window |
| `testing` (feature `testing`) | `FakeHost`, the `Surface` trait and the `client_core_suite!` macro | adapter tests |

Every module is a port of today's code, line by line in behaviour. Where the phone and the window behave differently today, the core keeps both behaviours behind an explicit per-surface setting (for example `SendFailure::RestoreText` for the window and `SendFailure::ShowError` for the phone). A later subtask then unifies them in one place.

### 2. The window binding: WebAssembly in the renderer, not napi in main

The crate `crates/pi-client-wasm` exposes the core to the window with wasm-bindgen `=0.2.131`. It builds as `cdylib` for `wasm32-unknown-unknown` and as `rlib` for native tests. The window's adapter logic is Rust in this crate (`DesktopClient`, generic over its row type), so native tests can run it. Only marshalling is wasm-specific.

Why not napi through main, as `pi-remote-node` does:

- The core is a client core. Its job in TASK-473 is to answer the user at once while the host is slow. In main it would stall with main (TASK-281.41), and every keystroke would cross IPC. The epic's targets (a send shows within 150 ms while main is delayed 2 s) cannot be met with the core in main.
- The napi addon builds on macOS only today (`build-remote-addon.mjs` skips other platforms).
- WebAssembly runs inside the renderer's sandbox: no Node, no new preload or IPC API, no new privilege. AGENTS.md asks for exactly that boundary.

The same module also loads in Node unit tests and in main (spike 2). Main loads it only because `contracts/desktop-state.ts` imports the facade for the `applySelectedTranscriptPatch` wrapper, and many main modules import that file. Main calls nothing in the core. The cost is the sync init at import, about 1 ms. Preload does not load it, and no preload or IPC API changes. The reviewer confirmed this in review round 1 (bytes and init in the main bundle, none in the preload bundle, no new packaged file).

### 3. Loading: inline bytes and `initSync`, one facade module

`scripts/build-client-core.mjs` writes into `crates/pi-client-wasm/pkg/` (gitignored):

- `pi_client_wasm.js` and `pi_client_wasm.d.ts`: wasm-bindgen output, `--target web`.
- `pi_client_wasm_bytes.js`: `export const bytes = Uint8Array.from(atob("<base64>"), (c) => c.charCodeAt(0));` and `pi_client_wasm_bytes.d.ts`: `export declare const bytes: Uint8Array;`.

`apps/desktop/contracts/client-core.ts` is the only module that imports the package. It calls `initSync({ module: bytes })` once at import. It exports:

- `windowCore`: the one `ClientCore` of this renderer, made at import. A window has one composer, one draft hook and one hydration hook (`App.tsx` calls each once), so one instance serves them all.
- `applyTranscriptPatch(record, patch)`: asks `transcriptPatchTokens` and maps each token to `record.transcript[token]` or `patch.rows[token - baseLength]`.
- `shouldAdoptComposerSnapshot(source, localEditPending)`: the core's function.
- The types of the core's return values and effects. It works the same in the renderer, in main and in Node unit tests, and needs no file fetch and no async start. Spike 2: sync init of a 130 KB module takes 0.9 ms in a sandboxed window.

Three tools must accept the generated folder:

- `scripts/check-renderer-boundary.mjs` fails a runtime import that resolves to a local `.d.ts`. Add one allowlist entry, `crates/pi-client-wasm/pkg/`: an import resolving to a `.d.ts` there passes when the sibling `.js` exists and that `.js` has no `import` or `require` of anything except files in the same folder. The test "generated core binding" in `check-renderer-boundary.test.mjs` proves the entry lets in only that folder, and only a glue file with no outside imports.
- Playwright transpiles every file outside `node_modules` to CommonJS, which breaks the ESM glue. Add `build: { external: ["**/crates/pi-client-wasm/pkg/**"] }` to `apps/desktop/playwright.config.ts` (spike 4).
- Prettier (`prettier --check .`) and ESLint (`eslint .`) scan the whole repository, so add `/crates/pi-client-wasm/pkg/` to `.prettierignore` and to the `ignores` of `eslint.config.mjs`.

The scenario "The generated binding passes the repository's checks" runs the boundary guard, `pnpm format:check` and `pnpm lint` with the folder present. The unit test `client-core-transcript.spec.ts` loads the core in Node, which fails without the Playwright exclusion.

### 4. Build on every platform; Rust becomes a build requirement

`scripts/build-client-core.mjs [--out <dir>]`:

1. Adds `~/.cargo/bin` to `PATH` as `build-remote-addon.mjs` does. When `cargo --version` cannot start, prints the cargo message of `build-remote-addon.mjs`, which names `https://rustup.rs`, and exits 1. It needs no `rustup` call: the `rust-toolchain.toml` targets make rustup install `wasm32-unknown-unknown` on the first cargo run.
2. Installs `wasm-bindgen-cli` `0.2.131` with `cargo install wasm-bindgen-cli --version 0.2.131 --locked --root target/tools` when `target/tools/bin/wasm-bindgen --version` does not print `wasm-bindgen 0.2.131`.
3. Runs `cargo build --locked --release -p pi-client-wasm --target wasm32-unknown-unknown`.
4. Runs `wasm-bindgen --target web --out-dir <out>` on `target/wasm32-unknown-unknown/release/pi_client_wasm.wasm`, then writes the bytes module.

`rust-toolchain.toml` adds `wasm32-unknown-unknown` to `targets`. The root `build:client-core` script runs it. The root `build:shared` runs it first, so `pnpm lint`, `pnpm typecheck` and `pnpm test`, which run `build:shared` first, have the package. `apps/desktop` `build:deps` runs it too, and `build` runs `build:deps`, so `pnpm build`, packaging and the Core lane have it. The scenario "The shared build and the desktop build make the core module" checks both entry points, the pinned CLI version, the toolchain target and the missing-cargo message.

Cost, accepted by the user: building the desktop app on every platform now needs Rust and wasm-bindgen-cli. GitHub runners have rustup. Each CI job that builds compiles wasm-bindgen-cli once, about 2 minutes (5.5 CPU minutes locally). The workflow policy rejects `actions/cache` (`scripts/workflow-action-policy.mjs`), so there is no cache.

### 5. Rows: a generic store; the window passes tokens

`Transcript<R>` is generic over the row type. Its index-based operations need `R: Indexed` (`fn index(&self) -> u32`).

```rust
pub trait Indexed { fn index(&self) -> u32; }
pub enum Splice { Fits, DoesNotFit }
impl<R> Transcript<R> {
    pub fn open(&mut self, thread: Option<String>);          // clears rows, start = 0, no older page in flight
    pub fn thread(&self) -> Option<&str>;
    pub fn rows(&self) -> &[R];
    pub fn start(&self) -> u32;
    pub fn older_in_flight(&self) -> Option<u32>;
    pub fn clear_rows(&mut self);                            // a snapshot: rows cleared, start = 0, no older page in flight
    pub fn cancel_older(&mut self);
    pub fn replace_all(&mut self, thread: &str, rows: Vec<R>) -> bool;
    pub fn splice(&mut self, thread: &str, base_len: usize, start: usize, delete: usize, rows: Vec<R>) -> Splice;
    pub fn older_request(&mut self, can_ask: bool, thread_listed: bool) -> Option<(String, u32)>;
}
impl<R: Indexed> Transcript<R> {
    pub fn replace_from(&mut self, thread: &str, start: u32, rows: Vec<R>);  // today's Mirror::apply_transcript
    pub fn apply_older(&mut self, thread: &str, start: u32, rows: Vec<R>);   // today's Mirror::apply_page
}
```

- Phone: `Transcript<Row>`, where `pi-remote-core` defines `pub(crate) struct Row(pub TranscriptEntry)` with `impl Indexed for Row`. A wrapper is needed: Rust's orphan rule forbids implementing the core's trait for the protocol's type in a third crate, and `pi-client-core` must not depend on the protocol. `Mirror::entries()` returns `impl Iterator<Item = &TranscriptEntry>` for the callers in `items.rs`, `app.rs` and `mirror.rs`.
- Window: `Transcript<u32>`. A token below the base length names a row of the held record. A token at or above it names `patch.rows[token - base_len]`. `applySelectedTranscriptPatch(record, patch)` keeps its signature and only returns `applyTranscriptPatch(record, patch)` from the facade, which asks the core for the token list and maps it back to row objects, so every unchanged row keeps its identity and React keeps its memos. Spike 2: splicing 10000 tokens and mapping them back takes about 0.3 ms. Holding the rows as `JsValue` also keeps identity, but costs about 1.5 ms per 10000 rows each way and cannot run in native tests.

### 6. The window as a shell: the core decides, TypeScript runs effects

The window's TypeScript calls the core and runs what it returns. It never decides.

- `ClientCore` (wasm-bindgen class) owns `DesktopClient<u32>`. The hooks use the facade's `windowCore`. Calls that change state return plain objects: `{ show?: string; effects: DesktopEffect[] }`.
- `ClientCore` methods, with these JS names (`#[wasm_bindgen(js_name = ...)]`), each a port of the code named after it:

  | Area | Method | Replaces in TypeScript |
  | --- | --- | --- |
  | transcript | `transcriptPayload(payload, receivedPushed)` -> `{ kind: "apply" \| "resend" \| "ignore" }` | the `onSelectedTranscriptChanged` listener's patch and `resendRequested` logic in `desktop-app-state.ts` |
  | drafts | `draftSelect(workspaceId, sessionId, hostDraft, hostNonce)` | the hydration branch of the snapshot effect |
  | drafts | `draftHostSnapshot(hostDraft, nonce, source)` | the nonce and adopt branch of the snapshot effect |
  | drafts | `draftEdit(text)` | `setComposerDraft` and the write-scheduling effect |
  | drafts | `draftTimerFired()` | the 350 ms timeout body |
  | drafts | `draftSaveDone(write, hostDraft)` (`hostDraft` undefined on failure) | the `then` and error callbacks of `persistComposerDraft` |
  | drafts | `draftFlush()` | `flushComposerDraft` |
  | drafts | `draftClearForSubmit()` | `clearComposerDraftForSubmit` |
  | drafts | `draftExplicitFlushStart(workspaceId, sessionId)`, `draftExplicitFlushDone(write)` | the checks inside `flushComposerDraftAsync` |
  | drafts | `draftEditCount()` | `readComposerEditCount` |
  | outgoing | `sendBegin(workspaceId, sessionId, text, attachmentIds, startedRunning)` | the start of the send path of `submitComposerDraft`, `sendSeqRef` |
  | outgoing | `sendSettled(send, outcome)` | the `then` of the send, `restoreSentText`, `rollbackRef` |
  | outgoing | `threadStatus(workspaceId, sessionId, status)` | the `sendReleases` effect |
  | outgoing | `hiddenAttachmentIds()` | `submittedAttachmentIds` and `clearSubmittedAttachmentIds` |
  | composer | `composerSelect(workspaceId, sessionId)` | `setWindowError(undefined)` on a thread switch |
  | composer | `composerError(workspaceId, sessionId)` | `windowError` and `windowComposerError` |
  | composer | `showComposerError(workspaceId, sessionId, message)`, `clearComposerError(workspaceId, sessionId)` | `showWindowError`, `clearWindowError` |

- A core call that changes what React shows is followed by a React state update in the hook (for example a `useReducer` counter or `setComposerDraftState(show)`), so React renders. The ratchet counts those hooks, and its baseline is written after the port.
- `DesktopEffect` is a tagged union: `{ kind: "arm-draft-timer"; ms: number }`, `{ kind: "cancel-draft-timer" }`, `{ kind: "save-draft"; write: number; draft: string; workspaceId: string; sessionId: string }`, `{ kind: "persist-draft"; write: number; ... }`, `{ kind: "submit"; send: number; text: string; deliverAs?: "steer" | "followUp" }`, `{ kind: "release-send"; send: number }`, `{ kind: "restore-draft"; text: string }`, `{ kind: "hide-attachments"; ids: string[] }`, `{ kind: "show-attachments" }`, `{ kind: "resend-transcript" }`.
- Each effect runs where today's call runs, so the source guards keep passing: `api.updateComposerDraft` and `api.persistComposerDraft` stay in `use-composer-draft-sync.ts`; `api.submitComposer` and `api.cancelCurrentRun` stay inside `runStateAction({ run })` in `use-session-composer.tsx` (`composer-action-calls.spec.ts`, `scripts/check-action-helper.mjs`).
- Promises cannot live in Rust. The hook keeps `Map<number, Promise<void>>` from write id to its promise, so flushes can await earlier writes. The core says which write ids to await.
- The window draft is a port of the hook's refs into `DraftSync`: hydrated thread, handled sync nonce, edit generation, acknowledged generation, pending write and in-flight writes. `shouldAdoptComposerSnapshot` becomes a thin wrapper over the core's function. `flushComposerDraftAsync` keeps its loop of awaits; each check inside it is a core call.

### 7. Phone adapter

- `Mirror` holds `Transcript<Row>`. `apply_transcript`, `apply_page` and `older_request` go away; their callers use the store. `Mirror` keeps `seq`, `fresh` and `resync_sent`: they order the whole projection, not just the rows.
- `Model` holds fields `drafts: Drafts`, `outgoing: Outgoing` and `composer: Composer` instead of `composer_error`, `composer_fill` and `fill_counter`. Command ids still come from `command_counter`, so ids stay unique across sends, card answers and archives.
- Phone calls into the core: `self.drafts.edit(thread, text)` on `EditDraft`, `self.drafts.clear(thread)` on a send, `self.drafts.keep_only(open)` on open and close; `self.outgoing.begin(thread, id, text)` in `send_command` for Send, Steer and Queue; `self.outgoing.settle(id, result)` in the `CommandResult` arm; `self.composer.set_error(thread, error)` where `composer_error` was set; `self.composer.fill(text)` where `composer_fill` was set.
- `send_command` puts Send, Steer and Queue into `Outgoing`. Answers, dismissals and model picks stay in `commands`. Composer `pending` is `Outgoing` pending for the open thread, or a command for it, or an upload. `can_pick` checks both lists.
- New event `Event::EditDraft { thread: String, text: String }`. It is quiet: `update` adds no render, like `UploadTick`. `ComposerBar.swift` sends it from `.onChange(of: text)` on the `composer-field` `TextField`. No UI test can see the core's copy without a visible change, so `apps/ios/scripts/composer-draft.test.mjs` checks this wiring in the Swift source, and `client_drafts.rs` checks what the core does with the event. `ThreadScreen.swift` does not read the draft back yet: its `@State` already shows the same text, and it is "" whenever a screen is made. So the stack layout's pill switch still carries the text, as today. TASK-473.7 then makes the field read the core's per-thread draft.
- A send clears the core's draft for its thread. Opening or closing a thread calls `Drafts::keep_only(open)`. The Swift field still clears itself on submit, as today.

### 8. The fake desktop host and one suite for both surfaces

In `pi-client-core`, feature `testing`:

```rust
pub enum Plan { Answer, Delay(u64), Hold, Fail(String) }
pub enum RequestKind { Send, SaveDraft, FullTranscript, OlderPage }
pub struct Request { pub id: u64, pub kind: RequestKind, pub thread: String, pub text: Option<String> }
pub enum Reply { Answer(Request), Failure(Request, String) }
impl FakeHost {
    pub fn new() -> Self;
    pub fn plan(&mut self, kind: RequestKind, plan: Plan);   // for the next requests of that kind
    pub fn receive(&mut self, request: Request);
    pub fn advance(&mut self, ms: u64) -> Vec<Reply>;        // the replies due now, in request order
    pub fn held(&self) -> Vec<u64>;
    pub fn release(&mut self, id: u64) -> Option<Reply>;
}
pub trait Surface {
    fn open(&mut self, thread: &str);
    fn host_rows(&mut self, thread: &str, rows: &[&str]);            // the host publishes a whole transcript
    fn host_update(&mut self, thread: &str, from: usize, rows: &[&str]);
    fn host_misfit_update(&mut self, thread: &str);                  // a change that does not fit what is held
    fn shown_rows(&self) -> Vec<String>;
    fn type_text(&mut self, text: &str);
    fn submit(&mut self);
    fn pending(&self) -> bool;
    fn take_requests(&mut self) -> Vec<Request>;
    fn reply(&mut self, reply: Reply);
    fn assert_failed_send(&self, text: &str, error: &str);           // today's outcome on this surface
}
macro_rules! client_core_suite { ($make:expr) => { /* one #[test] fn per case, each calls $make() */ } }
```

- Phone surface: `crates/pi-remote-core/tests/client_core.rs`. It wraps `common::Shell` and `common::FakeDesktop` (used as they are, `common/mod.rs` does not change), turns `Message::Command` and `Message::Subscribe` from the desktop's reads into `Request`s, and turns replies into `CommandResult` and `StateSnapshot` messages.
- Window surface: `crates/pi-client-wasm/tests/client_core.rs`. It drives `DesktopClient<u32>` natively and turns its effects into `Request`s.
- Today's differences stay visible: `assert_failed_send` checks the restored draft in the window and the composer error on the phone.
- `scripts/check-client-core-suite.mjs` runs both test binaries with `-- --list`, compares the names, checks the required names from the spec, then runs both and exits non-zero on any difference or failure.

### 9. The rule and its guard

`apps/desktop/AGENTS.md` gets: "Client logic and client state go in the shared Rust core (`crates/pi-client-core`), never in the window's TypeScript. The window's TypeScript shows what the core gives and runs the effects it asks for. Do not raise a count in `scripts/client-core-ratchet.json`." A raised count then breaks a repository rule, so review blocks it.

`scripts/check-client-core-owner.mjs [--area <name>] [--write]`, using the TypeScript compiler API like `check-timeline-owner.mjs`:

- Moved items per area. Each area has four kinds of check: names that must not be declared in a file (TypeScript `const`, `let`, `function`, or a destructured `useState` name; Rust `fn` or struct field); calls that must appear in a file (`windowCore.<method>(` in TypeScript, `.<field>.<method>(` in Rust); struct fields of a given type that must exist; and wrapper exports, which must be a function whose body only returns a call to an import from `contracts/client-core.ts`, or a const bound to such an import. The lists are exactly those of the spec scenarios:

  | Area | Must not be declared | Must be called | Fields that must exist | Wrappers |
  | --- | --- | --- | --- | --- |
  | `transcript` | `apply_transcript`, `apply_page`, `older_request` (fns in `crates/pi-remote-core/src`); `entries`, `start`, `older_in_flight` (fields of `Mirror`); `resendRequested` (`desktop-app-state.ts`) | `windowCore.transcriptPayload` inside the `onSelectedTranscriptChanged` listener | `Mirror`: `Transcript<Row>` | `applySelectedTranscriptPatch` -> `applyTranscriptPatch` |
  | `drafts` | `localEditGenerationRef`, `acknowledgedLocalEditGenerationRef`, `handledComposerSyncNonceRef`, `hydratedComposerSessionKeyRef`, `pendingComposerDraftRef` (`use-composer-draft-sync.ts`) | `windowCore.draftSelect`, `draftHostSnapshot`, `draftEdit`, `draftTimerFired`, `draftSaveDone`, `draftFlush`, `draftClearForSubmit` (`use-composer-draft-sync.ts`); `.drafts.edit(`, `.drafts.clear(`, `.drafts.keep_only(` (`crates/pi-remote-core/src`) | `Model`: `Drafts` | `shouldAdoptComposerSnapshot` |
  | `outgoing` | `sendSeqRef`, `rollbackRef`, `restoreSentText`, `sendReleases`, `submittedAttachmentIds`, `setSubmittedAttachmentIds`, `windowError`, `setWindowError` (`use-session-composer.tsx`); `composer_error`, `composer_fill`, `fill_counter` (fields of `Model`) | `windowCore.sendBegin`, `sendSettled`, `threadStatus`, `hiddenAttachmentIds`, `composerSelect`, `composerError`, `showComposerError`, `clearComposerError` (`use-session-composer.tsx`); `.outgoing.begin(`, `.outgoing.settle(`, `.composer.set_error(`, `.composer.fill(` (`crates/pi-remote-core/src`) | `Model`: `Outgoing`, `Composer` | none |

  Every item the proposal moves has a check here: the phone transcript store and its three functions, the window patch and resend decision, the window draft state and each draft decision, the phone draft, the window send state, put-back, release, hidden attachments and composer error, and the phone sends, composer error and fill. Rust checks read the source text with comments removed. A missing call or field fails like a declared name.
- Ratchet. For each guarded file it counts decisions (`if`, `case`, `?:`, `&&`, `||`, `??`, `for`, `for...of`, `for...in`, `while`, `do`, `catch`, in plain code and inside JSX alike) and React state hooks (`useState`, `useReducer`, `useRef`). It parses `.ts` files with `ScriptKind.TS` and `.tsx` files with `ScriptKind.TSX`. Guarded files: every `.ts` and `.tsx` file under `apps/desktop/src`, plus `apps/desktop/contracts/client-core.ts`. A count that differs from `scripts/client-core-ratchet.json` fails, and so does a guarded file with no entry, and so does an entry for a file that no longer exists. `--write` rewrites the baseline from the current files. Baseline format: `{ "version": 1, "files": { "<repo-relative path>": { "decisions": <n>, "state": <n> } } }`.
- The baseline is written once, at the end of slice A, from the repository as it stands then, so the guard passes on it. After that it only goes down. Merging `origin/jk` into a branch that already has the guard can bring other merged work; that work passed the same guard, so its counts are already in the baseline. Before slice A merges, a merge of `origin/jk` into this branch is followed by `--write`, because the merged work had no guard yet.
- Without `--area` it runs every area and the ratchet. `pnpm test:guards` runs its test, and `pnpm check` runs the guard itself.

The ratchet counts decisions, not meaning. A view-only change, such as a new `{open && <Menu />}` in a `.tsx` view, also fails. The user chose this strictest option: no TypeScript growth under `apps/desktop/src`.

## Spikes

All spikes ran in `/tmp/scc-spike`, outside the worktree, on macOS arm64 with Rust 1.95.0.

1. **wasm-bindgen with the repo's lints.** A crate with `Transcript<u32>`, `Transcript<JsValue>` and a draft map, built with wasm-bindgen 0.2.131 for `wasm32-unknown-unknown`, passes `cargo clippy -- -D warnings` under the workspace lints (`unsafe_code = "deny"`, pedantic). Release `.wasm`: 34 KB, 130 KB with serde_json. `cargo install wasm-bindgen-cli --version 0.2.131 --locked` took 1 min 30 s (5.5 CPU minutes).
2. **Electron 37.10.3, sandboxed window.** `sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`, page loaded from `file://` as the packaged app does. `initSync` with inlined bytes: 0.9 ms for 130 KB. URL init: 2.4 ms. `require` and `process` are undefined in the page. A draft edit call: 1.2 microseconds. Replacing 10000 tokens: 0.1 to 0.3 ms. Splice of 10000 tokens: 0.01 ms; mapping 10000 tokens back to row objects: 0.3 ms; row identity kept. `JsValue` rows: 1.6 ms in, 1.4 ms out per 10000, identity kept. A misfit patch returns `undefined`. Vite 6.4.1 bundles the glue and emits the `.wasm` asset; the built page loads it from `file://`. Electron's main process (Node) loads the same module with `initSync` and parses 2000 sessions from JSON in 2 ms.
3. **Phone embedding.** A copy of `pi-remote-core` with a path dependency on a new crate and a `Transcript<TranscriptEntry>` field in `mirror.rs` passes `cargo check --target aarch64-apple-ios` (35 s). BoltFFI exports only `ffi.rs`, which does not change.
4. **Node unit tests.** A Playwright 1.58.2 test in TypeScript importing the ESM glue through a `contracts`-style module fails with "exports is not defined in ES module scope", because Playwright transpiles the glue. With `build: { external: ["**/pkg/**"] }` it passes under Node 22.24.0 and Node 26.4.0.
5. **Boundary guard.** Read `scripts/check-renderer-boundary.mjs`: a runtime import that resolves to a local `.d.ts` fails, so the generated folder needs the allowlist entry of Decision 3.
6. **Source guards.** `composer-action-calls.spec.ts` and `scripts/check-action-helper.mjs` read `use-session-composer.tsx` and `use-composer-draft-sync.ts` and require the calls to main there, inside `runStateAction`. Decision 6 keeps them there.

## Review bar

The scenario checks prove:

- The crate graph: both surfaces depend on `pi-client-core`, it depends on nothing, and both new crates inherit the workspace lints.
- The real window compiles the core module at start, fetches no `.wasm` file, still has no `require` or `process`, and the preload API has no new member.
- The build script, `pnpm build:shared` and the desktop `build:deps` each make the module and its glue; the desktop `build` runs `build:deps`; the CLI is the pinned 0.2.131; the toolchain lists the wasm32 target; a missing cargo gives the rustup message.
- Window transcript patches keep the unchanged row objects (`toBe`), loaded in Node through the facade.
- The fake host's delay, hold and fail, and one suite with the same names passing on both surfaces: held, delayed and failed sends, transcript merge, rows for another thread, misfit and held full copy.
- For each moved area: the moved functions, fields and state are gone from the surface code, and the existing tests of that area pass unchanged against the core.
- The renderer import guard lets in the generated binding folder and nothing else, and `pnpm check:architecture`, `pnpm format:check` and `pnpm lint` pass with the folder present.
- The phone's composer field is wired to send `EditDraft` (a source check), and the core keeps drafts, clears one on send, and drops them on open and on close.
- The guard fails on new TypeScript client logic in `.ts` and `.tsx` files, and passes on the repository after slice A. The rule line is in `apps/desktop/AGENTS.md`, and `pnpm check` and `test:guards` run the guard and its test.
- No existing test file is modified or deleted, and the desktop unit lane, the phone core tests and the iOS tests pass.

They leave out (accepted risks):

- Visual rendering, scroll position and animation. Behaviour is checked through state, existing UI tests and the existing e2e specs named in the scenarios, not by pixels.
- The full Desktop Core e2e suite and the Linux and Windows builds run in CI, not in a scenario command. The scenario commands run on macOS.
- Performance is not a check. The spikes measured it; a regression in render cost is left to TASK-473.10 and TASK-281.
- The ratchet counts syntax. Logic written without the counted forms (for example a lookup table) is a review matter.
- That the phone's field really fires `EditDraft` at run time. The source check proves the wiring is written, not that SwiftUI calls it.
- iOS UI tests need a booted simulator. They run in the regression scenario but not in GitHub CI.

## Size

The change has 11 scenarios. The user split the original scope into three slices. This change is slice A: the shared core and its window binding, the fake host and suite, the transcript, drafts, outgoing messages, composer state, the core-first rule and its guard. It unblocks TASK-473.1, .6, .7, .8, .9, .10, .12 and .13.

The other two slices are separate TASK-473 subtasks, filed by the workflow thread:

- **TASK-473.25, thread list in the core (slice B).** It ports `contracts/thread-groups.ts`, `thread-recency.ts` and the parts of `task-threads.ts`, `workflow-order.ts`, `workflow-cards.ts` and `workflow-progress.ts` that the sidebar model reads, about 2000 lines. Main's phone projection uses the same core code, and the phone's row and pill marks come from it. It needs its own design pass for the JSON input and the row reuse. It starts after slice A.
- **TASK-473.26, thread actions in the core (slice C).** Archive, restore, mark read, rename, pin, fork, remove project, remove worktree and Stop, on both surfaces. It waits on TASK-473.25 (actions change the list) and slice A (Stop sits in the composer). TASK-473.16, .19 and .22 wait on it.

Both slices follow the core-first rule from the start. The ratchet of this change already covers every file under `apps/desktop/src` they touch. Their own designs add their moved items, and the `contracts` files they move, to the guard.

## Risks / Trade-offs

- **Rust on every platform.** Linux and Windows contributors and every CI job need Rust. Mitigation: clear messages from the build script; the toolchain is pinned.
- **CI time.** About 2 minutes per job for wasm-bindgen-cli, with no cache allowed. The user accepted this; no follow-up.
- **Behaviour drift during the port.** Mitigation: the existing tests run unchanged against the core, and the ports keep today's per-surface differences as explicit settings.
- **Two copies of row data in the window.** The window keeps its row objects and the core keeps tokens. This is the cost of keeping React identity without copying rows across.
- **The ratchet blocks unrelated TypeScript work.** Any change that adds a decision or a state hook to any `.ts` or `.tsx` file under `apps/desktop/src`, including view-only JSX, fails until the work moves into the core or the user waives the rule. This is the user's choice.

