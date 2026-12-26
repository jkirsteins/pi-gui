## Context

The phone core `crates/pi-remote-core` has a demo host in `src/demo.rs` (about 1750 lines). `Event::StartDemo` starts it, `Event::DemoTick` drives its timer, and the connection state is `ConnectionView::Demo` while it runs. Many gates in the core say "the demo, or a desktop that has it". The iOS pairing screen has a "Try demo" button. Most iOS UI tests (`DemoTests*.swift`, `BannerLayoutTests.swift`, and the thread screens of `LayoutTests.swift`) use the demo as their only host. The user chose to retire demo mode entirely.

## Goals / Non-Goals

Goals:

- No demo host, demo event, demo state or "Try demo" button is left in the core or the iOS app.
- Every remaining core and iOS test passes.
- The main specs describe no demo and name no deleted test.

Non-Goals:

- No replacement fake desktop or test host. A later epic subtask adds a shared client core and its test host.
- No change to paired connections, the protocol, the relay or the desktop app.

## Decisions

### 1. Every demo gate becomes the desktop gate

Each condition of the form "demo or desktop X" keeps only "desktop X". Each condition of the form "not the demo and X" keeps only "X". The places are listed in tasks.md, group 1. No behaviour of a paired core changes.

### 2. Tests that only touched the demo lose that part

The core tests in `archive.rs`, `push.rs`, `project_header.rs`, `uploads.rs`, `mirror.rs`, `new_project.rs` and `screen.rs` each have a short demo block at the end. The block is deleted and the rest of the test stays. Two tests have "demo" in their name and get a new name. The FFI test used the demo as its only host. It moves to a core with stored credentials, and still drives `update`, `resolve` and `view` through bincode (spike 1).

### 3. iOS UI tests without a host are deleted, not rewritten

The iOS UI tests that open a thread need a desktop. Without the demo there is none. They are deleted. `LayoutTests` keeps its two tests but walks only pairing, the pairing error and the scanner. `ScreenshotTests` uses the same walk, so it captures only those screens. `BannerLayoutTests` is deleted.

### 4. The spec loses the requirements whose only checks ran on the demo

A scenario must keep a check that runs. So every main-spec requirement whose only scenarios ran on the demo is REMOVED. The OpenSpec validator refuses a MODIFIED block that drops or renames a scenario. So the four requirements that lose or rename one scenario are REMOVED and come back under a new name in ADDED, without the demo part. The rest are MODIFIED with only the demo words taken out.

### 5. Dead test seams go too

`PI_TEST_COMPOSER` in `ThreadScreen.swift` and `PI_TEST_NEW_THREAD` in `NewThreadSheet.swift` only served the demo UI tests. They are deleted. The `connection` parameter of `PushRegistrar.viewChanged` and `PushRouting.shouldAskPermission` only served the demo check, so it is deleted too, with the `connection` field of `PushKey` in `RootView.swift`.

### 6. The leftover changes are archived first

`openspec/changes/phone-archive-thread` and `openspec/changes/phone-pill-model-mark` are merged (#230, #234) but were not archived. Their deltas add two demo-based iOS requirements and one core requirement with a demo case. The designer archived both with `openspec archive <name> --yes`, so this change's delta matches the real main specs. The implementer commits those moves with the first commit.

### 7. One search proves the demo is gone

`git grep -n -i -E "demo|PI_TEST_COMPOSER|PI_TEST_NEW_THREAD"` over the tracked files of `crates/pi-remote-core`, `apps/ios` and `docs/remote-architecture.md` must find nothing. This covers the demo host, both events, the state, the button, the tests, the doc sentence and the two demo-only debug seams.

### 8. The merge with jk takes jk's newer text

The rewritten requirements for archive and header actions start from jk's text, which already says a lost connection leaves no error on the project header. That behaviour came from the merged change "drop connection-lost project errors". This change removes only the demo parts. The two new decision UI requirements from jk are REMOVED, because their only checks were demo UI tests (decision 4). The second merge with jk REMOVES three more iOS requirements for the same reason: "Demo UI tests open a row only after it is on screen", "The thread screen has a side panel whose first tab is Intent" and "A workflow thread's side panel has a Workflow tab with the board". Their only checks were demo UI tests, and the side panel UI has no UI test until the shared test host exists.

## Spikes

1. FFI test on stored credentials. In a throwaway copy of the crates (`/tmp/p4735/spike`, from `git archive HEAD`), a test made a `CoreFfi`, sent `Start`, resolved the storage request with stored credentials, and got a socket connect request and the state `Connecting`. Resolving the connect request with `SocketEvent::Opened` returned a timer request. Resolving that timer with unit returned a new timer request. Bytes that are not an event returned nothing and left the view unchanged. Result: passed.
2. Archive of the leftover changes. `openspec archive phone-archive-thread --yes` and `openspec archive phone-pill-model-mark --yes` ran first in a copy of `openspec/`, then in the worktree. Both succeeded. `openspec validate phone-retire-demo-mode --strict` then passed.
3. Baseline. `cargo test --locked -p pi-remote-core` passed on the base commit.
4. The search. Today `git grep -l -i demo` over the three paths lists only files that tasks.md changes or deletes. Nothing else in those paths says "demo".
5. iOS runner. `node apps/ios/scripts/ios.mjs test --only PiUITests/PairingTests/testPasteAndScanFeedPairing` runs on this machine (Xcode 27.0, iOS 26.3 and 27.0 runtimes). The full run without `--only` skips only `DesktopE2ETests`. On the base commit the run exits 1: `** TEST BUILD SUCCEEDED **`, then the script's warning check fails on main-actor warnings in `PiUITests/DemoTests+Queue.swift`. This change deletes that file, so the iOS checks can pass only after task 4.1.
6. iOS build without the demo UI tests. In a throwaway copy (`/tmp/p4735/iosspike`, from `git archive HEAD`, with `target/tools` copied in), all 14 `apps/ios/PiUITests/DemoTests*.swift` files were deleted, `launchDemo` with them, and `node apps/ios/scripts/ios.mjs build` ran. It printed `** TEST BUILD SUCCEEDED **`, the warning check printed no Swift warning, and it exited 0. Nothing else in `PiUITests` uses `launchDemo`. Result: passed.

## Risks / Trade-offs

- App Review has no desktop-free path. A reviewer must pair with a desktop. The pull request says so.
- About 30 iOS UI behaviours lose their UI tests until the test-host subtask lands. Their core logic keeps its core tests.
- App Store screenshots from `ScreenshotTests` show only pairing screens.

## Review bar

The checks prove:

- No tracked file of the core, the iOS app or `docs/remote-architecture.md` says "demo", `PI_TEST_COMPOSER` or `PI_TEST_NEW_THREAD`.
- The core still builds, also for a non-Apple target, and its Swift types generate without the demo events.
- Every gate that allowed the demo still behaves the same for paired cores, by the core tests named in the delta.
- The FFI object still drives the core through bincode.
- The iOS app builds, the pairing screen has no "Try demo" button, the pairing screens keep their layout and touch rules, and the push registrar asks once on the thread list.

The checks leave out (accepted risk):

- Every iOS screen past pairing: thread list, transcript, composer, cards, sheets and pills. No UI test runs there until the shared test host exists.
- How the app looks to App Review without a desktop.

## Size

The delta has 27 scenarios. Most are existing scenarios copied into MODIFIED blocks with the demo words taken out. Their tests already exist. One change is right: deleting `ConnectionView::Demo` and the two events breaks the iOS build and several core tests at once, so no slice can ship alone.
