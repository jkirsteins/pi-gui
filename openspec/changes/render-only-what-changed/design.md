## Context

Backlog task TASK-473.10 (epic TASK-473). The workflow thread decided the scope: fix the phone render path, and give the desktop's streaming transcript patch path the same 50-entry benchmark. The desktop gets a fix only if its numbers show a real cost.

Today:

- `RemoteCore::update` (`crates/pi-remote-core/src/app.rs`, about line 1450) adds `render()` to every event except a short quiet list (`HeartbeatDue`, `StoreDone`, `PrefsDone`, `UploadTick`, `EditDraft`) and scroll events that move nothing. Socket frames are not quiet.
- `RemoteCore::view` builds the whole `ViewModel`. Its `ThreadView` carries the transcript twice: `entries: model.mirror.entries_view()` and `items: crate::items::items(&model.mirror)`.
- The phone reads `thread.entries` in one place only: `apps/ios/Pi/Views/ThreadScreen.swift:232`, `.id(thread.entries.first?.index)` on the "older" row. Everything else draws `thread.items`.
- `CoreFfi` (`crates/pi-remote-core/src/ffi.rs`) returns effect requests from `update` and `resolve`, and builds and encodes the view on each `view()` call.
- `CoreShell` (`apps/ios/Pi/Shell/CoreShell.swift`) is `@MainActor`. On every render request `publishView()` calls `core.view()`, bincode-decodes the whole view and compares it with the current one, all on the main thread.
- `mirror.refresh_blocks()` parses markdown again only for entries whose text changed. This change leaves it alone.
- The desktop does not use `RemoteCore`. Main builds a `SelectedTranscriptPatch` with `selectedTranscriptPatch` (`apps/desktop/contracts/desktop-state.ts`). The renderer applies it with `applySelectedTranscriptPatch`, which uses the wasm `transcriptPatchTokens` (`apps/desktop/contracts/client-core.ts`), from `apps/desktop/src/app/desktop-app-state.ts` (about line 551).

## Goals / Non-Goals

**Goals:** the confirmed understanding, and both backlog acceptance criteria: a benchmark of the view build and the publish step with a 50-entry streaming fixture that records before and after numbers, and no render for an event that changes nothing visible.

**Non-Goals:**

- Incremental markdown parsing of the streaming reply.
- Sending partial view-model diffs to the phone.
- A desktop render fix. The spike measured no real cost (see Spikes).
- Moving the Rust `update` and `resolve` calls off the main thread. They cost about 0.05 ms per frame on a Mac.
- Removing the quiet list or the scroll check in `RemoteCore::update`. The FFI check makes them redundant for correctness, but they still save a view build.

## Decisions

### 1. The FFI object drops renders whose view did not change

`CoreFfi` gets a field `sent: Mutex<Option<Vec<u8>>>`: the encoded bytes of the last view it sent.

A new private method `CoreFfi::gate_renders(&self, effects: Vec<crate::Effect>) -> Vec<crate::Effect>` runs on the effects of `process_event` and `resolve` before `register`. The rule:

1. If `effects` holds no `Effect::Render`, return them unchanged.
2. Otherwise build `self.core.view()` and encode it with `Format::serialize`. If the bytes differ from `sent`, store them in `sent`, keep the first `Effect::Render` and drop the others. If they are equal, drop every `Effect::Render`.
3. Return the effects. `register` encodes them as today.

`view()` returns a clone of `sent`. When `sent` is `None`, it builds and encodes the view, stores it in `sent`, and returns it.

Why here and not in `RemoteCore::update`: the core's `update` cannot keep the encoded view without building it a second time, because the shell then calls `view()` and builds it again. In `CoreFfi` the view is built once per render, as today, and `view()` becomes a copy. The shell never decodes an unchanged view.

Why compare the bytes and not a hash: the bytes are kept anyway for `view()`, and a byte compare of about 17 KB costs microseconds. A hash would add a dependency and a collision risk for nothing.

A quiet event (for example `EditDraft`) changes the model without a render. `view()` then still returns the last sent view. This is what the shell shows today too: the shell only calls `view()` at start and on a render request. The next render request builds a fresh view with every change.

### 2. `ThreadView` drops `entries` and gains `first_index`

- Remove `ThreadView.entries`, the types `EntryView` and `EntryKindView` (`crates/pi-remote-core/src/view.rs`), and `Mirror::entries_view` (`crates/pi-remote-core/src/mirror.rs`). Nothing else uses them.
- Add `first_index: Option<u32>` to `ThreadView`, after `items`, with the doc comment `/// The index of the first loaded transcript entry; none when no entry is loaded.` In `RemoteCore::view` set it to the index of the first entry of `model.mirror.entries()`.
- In `ThreadScreen.swift`, change `.id(thread.entries.first?.index)` to `.id(thread.firstIndex)`.
- Core tests that read `thread.entries` read `thread.items` or `first_index` instead. Keep each test's meaning.

The spike measured the view of a 50-entry thread at 26 167 bytes, of which `entries` were 8 777 bytes (34 percent).

### 3. `ViewPublisher` decodes off the main thread and orders results by ticket

New file `apps/ios/Pi/Shell/ViewPublisher.swift`:

```swift
import Foundation

/// Where a render request came from.
enum RenderOrigin {
    /// The shell's own `send` of a user event.
    case send
    /// A `resolve` of an effect answer: a socket frame, a timer or a storage answer.
    case resolve
}

/// Decodes views off the main thread and applies them on the main actor; a newer view always wins.
@MainActor
final class ViewPublisher<Value: SendableMetatype> {
    private var issued: UInt64 = 0
    private var applied: UInt64 = 0
    private let decode: @Sendable ([UInt8]) -> Value?
    private let apply: @MainActor (Value) -> Void

    init(decode: @escaping @Sendable ([UInt8]) -> Value?, apply: @escaping @MainActor (Value) -> Void)

    /// `.resolve` decodes off the main thread and drops the result when a newer view was applied first.
    /// `.send` decodes and applies at once, so the user's own action shows in the same main-actor turn.
    func publish(_ bytes: [UInt8], origin: RenderOrigin)

    private func finish(_ ticket: UInt64, _ value: sending Value?)
}
```

- `publish` first does `issued += 1` and keeps the ticket.
- Origin `.resolve`: `Task.detached(priority: .userInitiated) { [weak self] in let value = decode(bytes); await self?.finish(ticket, value) }`.
- Origin `.send`: `finish(ticket, decode(bytes))` on the main actor.
- `finish`: `guard ticket > applied, let value else { return }`, then `applied = ticket` and `apply(value)`.

`CoreShell`:

- Holds `private lazy var publisher = ViewPublisher<ViewModel>(decode: { try? ViewModel.bincodeDeserialize(input: $0) }, apply: { [weak self] in self?.view = $0 })`.
- `handle(_ data: Data, origin: RenderOrigin)` passes `origin` to `perform(_:id:origin:)`. `send` calls `handle(core.update(data: Data(bytes)), origin: .send)`. `private func resolve` calls `handle(core.resolve(id: id, data: Data(bytes)), origin: .resolve)`.
- The `.render` case of `perform` is exactly `publisher.publish([UInt8](core.view()), origin: origin)`.
- `publishView()` and its `model != view` compare go away. The FFI object sends only changed views (Decision 1).
- `init` still decodes the first view on the main thread, once.

Why origin `.send` decodes on the main thread: SwiftUI sheets bind to the view, for example `set: { if !$0 && core.view.runMenu != nil { core.send(.closeRunMenu) } }`. If that view arrived one hop later, the binding would still read the old value and the sheet could show again. Streaming frames, timers and storage answers all arrive through `resolve`, so the streaming load is off the main thread.

Why tickets and not a serial queue: two detached tasks may finish in any order. The ticket check drops an older result. The newest view is always applied, because its own task applies it when it finishes.

Swift 6 compiles this with complete concurrency checking and warnings as errors (Spike 4). `ViewModel` is not `Sendable`. The decoded value crosses to the main actor as a `sending` parameter, which region-based isolation allows because the value is fresh. `Value: SendableMetatype` is needed for a generic `Value`. No `@unchecked Sendable` and no `nonisolated(unsafe)` are needed.

The UI test target builds app sources into its bundle for plain unit tests, as it does for `Pi/Shell/PushRouting.swift`. Add `- path: Pi/Shell/ViewPublisher.swift` to the `PiUITests` sources in `apps/ios/project.yml`. The routing by origin lives in `ViewPublisher`, so the unit test proves it for real.

`CoreShell` itself cannot build into the test bundle: it needs `PiRemoteCore`, `Sockets`, `Keychain`, `AppAttest` and UIKit. Its wiring is two call sites and one `.render` line, so a source guard checks them: `apps/ios/scripts/core-shell-publish.test.mjs`, in the style of the other `apps/ios/scripts/*.test.mjs` guards, added to `test:guards` in the root `package.json`. It finds each function body by brace matching from its `func` line (`func send(`, `private func resolve(`, `case .render:` up to the next `case`). It asserts what the scenario says. It has three fixture tests that change a copy of the real file text in memory (send with `.resolve`, resolve with `.send`, `.render` calling `publishView()`) and expect the check function to throw.

### 4. The phone benchmark

**Rust part:** `crates/pi-remote-core/tests/view_cost.rs`, test `view_cost`, using `tests/common`.

- Fixture: a paired online shell opens thread `T`. A snapshot holds 50 entries: for `i` in 0 to 48, `i % 3 == 0` is a user entry with one sentence, `i % 3 == 1` an assistant entry with the reply text below, `i % 3 == 2` a tool entry `read crates/pi-remote-core/src/app.rs`. Entry 49 is a streaming assistant entry `Start`.
- Reply text: a paragraph, a two-item list with inline code and bold text, a fenced `rust` block of 4 lines, and two more paragraphs (the spike used about 450 characters).
- 200 frames. Frame `f` appends ` word` to entry 49, or `\n\n` when `f % 20 == 19`, and delivers it as `Message::StateChange(change(f + 2, f + 1))` with `transcript: Some(page("T", 49, vec![entry 49 with the new text, streaming]))`. The snapshot has sequence 1. After each stream frame the test calls `shell.presence(true)`, which changes nothing.
- Per frame it times `shell.view()` and `bincode::serialize` of the view.
- It counts `shell.log.renders` over the 400 frames as `render requests`, and counts the frames whose encoded view differs from the one before as `changed views`.
- It asserts: the view has 50 items; entry 49's reply text grew in every stream frame; the encoded view after each `presence(true)` equals the one before it; `changed views` is 200.
- It prints `view bytes: <n>` (the encoded view after the last frame), `core view build: <ms> ms` (mean of view plus encode), `render requests: <n>` and `changed views: <n>`.
- When the environment variable `VIEW_COST_OUT` is set, it writes the last encoded view to that path.
- It runs in `pnpm check:rust` too, so the fixture cannot rot. It asserts no timing.
- Write it so it compiles before Decision 2: it must not read `entries`.

**Swift part:** the package `apps/ios/tools/view-cost`:

- `Package.swift`: tools version 6.0, platform `.macOS(.v15)`, one executable target `ViewCost`, depending on `.package(path: "../../../../target/ios/view-cost/PiRemoteTypes")`, product `PiRemoteTypes`.
- `Sources/ViewCost/main.swift`: reads the file named by the first argument, decodes it once to check it, then times 200 decodes with `ViewModel.bincodeDeserialize`, and prints `swift decode: <ms> ms` (mean).

**Command:** `node apps/ios/scripts/ios.mjs view-cost`, a new subcommand. It runs, from the repository root and stopping at the first failure:

1. `cargo test --locked --release -p pi-remote-core --test view_cost -- --exact view_cost --nocapture` with `VIEW_COST_OUT=target/ios/view-cost/view.bin`, and echoes its output.
2. `cargo run --locked -p pi-remote-core --bin codegen --features facet_typegen -- target/ios/view-cost`.
3. `swift run -c release --package-path apps/ios/tools/view-cost --scratch-path target/ios/view-cost/build ViewCost target/ios/view-cost/view.bin`, and echoes its output.

Add the subcommand to the usage line at the top of `ios.mjs` and a row to the Commands table in `apps/ios/README.md`.

The numbers come from a Mac, not an iPhone. They compare before and after on the same machine.

### 5. The desktop benchmark

`apps/desktop/tests/unit/transcript-stream-cost.spec.ts`, test `the desktop streams a 50-row transcript through patches`:

- A 50-row record (`workspaceId: "ws"`, `sessionId: "s"`). Rows are `kind: "message"` rows with ids `r0` to `r49`, alternating `user` and `assistant`, with the same reply text as the phone fixture. Row 49 is an assistant row with text `Start`.
- 200 frames: append ` word` to row 49's text as a new row object, build the next record, call `selectedTranscriptPatch(main, next)`, `JSON.parse(JSON.stringify(patch))`, then `applySelectedTranscriptPatch(renderer, parsed)`.
- Assert every patch has `start` 49, `deleteCount` 1 and one row; assert the final renderer record deep-equals the main record.
- Print the means `patch build: <ms> ms`, `patch apply: <ms> ms`, `patch bytes: <n>` (JSON length) and `record bytes: <n>` (JSON length of the final record). Assert no timing.

"Real cost" means more than 1 ms per frame for patch build plus apply on a Mac. A 60 Hz frame is 16.7 ms. The spike measured about 0.025 ms, so the desktop gets no fix.

### 6. Recording the numbers

`docs/streaming-cost.md`:

```markdown
# Streaming cost

What a streaming reply costs per frame, in a 50-entry thread. See TASK-473.10.

## Phone

| Measure | Before | After |
| --- | --- | --- |
| View bytes | <n> | <n> |
| Core view build (ms) | <ms> | <ms> |
| Swift decode (ms) | <ms> | <ms> |
| Renders reaching the shell | <n> | <n> |

## Desktop

| Measure | Value |
| --- | --- |
| Patch build (ms) | <ms> |
| Patch apply (ms) | <ms> |
| Patch bytes | <n> |
| Record bytes | <n> |

Measured on YYYY-MM-DD, <machine>.
```

- "Before" comes from `node apps/ios/scripts/ios.mjs view-cost` run before any change to `ffi.rs`, `view.rs`, `app.rs` or `mirror.rs`. "After" comes from the same command once all decisions are done.
- "Renders reaching the shell": before, the `render requests` line, because every request reached the shell; after, the `changed views` line, because the FFI object drops the rest (Decision 1, proven by its scenario).
- Add a short paragraph under the tables: the phone's main thread decodes no streaming frame after the change; the desktop needs no fix because its cost is far under 1 ms.

`scripts/streaming-cost.test.mjs` parses the document as the scenario says, with its own fixture tests for a missing row and for an after number that is not smaller, in the style of `apps/ios/scripts/markdown-cost.test.mjs`. Add it to `test:guards` in the root `package.json`.

## Spikes

All spikes ran in the scratch folder on 2026-12-27, on a Mac (arm64), Rust 1.95.0 release builds, Swift 6.4.

1. **Phone core cost.** A copy of `pi-remote-core` with a test like Decision 4. 50 entries gave 50 items. Per frame: `update` 0.020 ms, `view()` 0.022 ms, encode 0.009 ms. View 26 167 bytes; `entries` 8 777 bytes, `items` 16 946 bytes. 200 frames gave 200 render requests. A repeated stream frame and a repeated `presence(true)` each made a render request with an identical encoded view.
2. **Swift decode cost.** The generated `PiRemoteTypes` package and a release executable decoded the 28 303-byte view (the spike's last frame) in 0.333 ms, 0.344 ms with the `!=` compare. This is about 7 times the whole Rust side. It runs on the main thread today.
3. **No-op events through the FFI object.** From the connecting state, `Event::CloseRunMenu` and `Event::CancelConfirm` each returned one render request today, with the view unchanged. A socket opened event did not change the view (still connecting). A socket closed with code 1006 changed it to reconnecting, attempt 1. The FFI scenario uses these.
4. **Swift 6 ordering.** A Swift 6 package with `-strict-concurrency=complete -warnings-as-errors` compiled the generic `ViewPublisher` of Decision 3 against the generated types. Two errors appeared first and were fixed in the design: `Thread.isMainThread` is not allowed in an async context (call it from a plain non-isolated function), and a generic `Value: Equatable` hits an isolated-conformance error (the publisher needs no `Equatable`; it needs `Value: SendableMetatype`). With 50 publishes of origin `.resolve` and random 0 to 3 ms decodes, the applied values rose strictly, the last was 49, and 29 stale results were dropped. Decodes ran off the main thread.
5. **Desktop patch path.** `selectedTranscriptPatch` plus a JSON round trip plus `applySelectedTranscriptPatch` over 200 frames of a 50-row record: patch build 0.0033 ms, apply 0.0222 ms, patch 694 bytes, record 24 343 bytes.
6. **Tool check.** `xcodegen` is installed, and iOS simulator runtimes 26.3 and 27.0 are present, so `ios.mjs test` can run here.

## Review bar

The scenario checks prove:

- The FFI object sends no render request for an event that leaves the encoded view unchanged, sends one for an event that changes it, and `view()` returns the last sent bytes.
- The thread view has no `entries` and has `first_index`, and items still carry the transcript.
- The app and its UI tests build without `thread.entries` (the `ios.mjs test` run builds first).
- `ViewPublisher` decodes views of origin `.resolve` off the main thread, decodes views of origin `.send` on it, and never applies an older view after a newer one.
- `CoreShell` passes origin `.send` from `send` and `.resolve` from `resolve`, and its `.render` case only calls `publisher.publish` (source guard).
- Both benchmarks run on their fixtures, and the numbers are recorded with after smaller than before.

They leave out (accepted risks):

- The `CoreShell` wiring is checked by reading its source, not by running it. A guard cannot see every way to break it, for example a new code path that calls `core.update` outside `send`.
- Real frame timings and jank on an iPhone, and the cost of SwiftUI's own diffing. The numbers are from a Mac.
- The desktop's React render cost. Only the patch path is measured.
- Visible behaviour of the phone screens. No UI test streams a real thread here; `DesktopE2ETests` needs a real desktop and is not part of this change.

## Results

## Phone

| Measure                    | Before | After  |
| -------------------------- | ------ | ------ |
| View bytes                 | 26369  | 17488  |
| Core view build (ms)       | 0.0307 | 0.0341 |
| Swift decode (ms)          | 0.5123 | 0.3762 |
| Renders reaching the shell | 400    | 200    |

## Desktop

| Measure          | Value  |
| ---------------- | ------ |
| Patch build (ms) | 0.0070 |
| Patch apply (ms) | 0.0141 |
| Patch bytes      | 694    |
| Record bytes     | 15145  |

