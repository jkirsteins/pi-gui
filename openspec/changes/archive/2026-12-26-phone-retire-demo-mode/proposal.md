## Why

The phone app has a demo mode: a fake desktop inside the Rust core, started by a "Try demo" button on the pairing screen. Backlog task TASK-473.5 first asked for a test-only delay knob in that fake desktop. The user rejected that and chose to retire demo mode entirely instead of investing in it.

## What Changes

- Delete the demo host `crates/pi-remote-core/src/demo.rs` and all its wiring in the core: the events `StartDemo` and `DemoTick`, the connection state `ConnectionView::Demo` and its "Demo" banner, the `demo` and `demo_gen` fields of the app, and every branch that treats the demo as a special case.
- Delete the "Try demo" button from the iOS pairing screen. Pairing with a desktop is the only way in.
- Delete the `.demo` handling in the iOS shell, and the debug seams `PI_TEST_COMPOSER` and `PI_TEST_NEW_THREAD`, which only the demo UI tests used.
- Delete the demo-only tests: `crates/pi-remote-core/tests/demo.rs`, every `apps/ios/PiUITests/DemoTests*.swift` file with its `launchDemo` helper, and `BannerLayoutTests.swift`, whose only host was the demo.
- Core and iOS tests that touched the demo only as a side check lose that check and keep the rest. The FFI test moves from the demo to a core with stored credentials.
- The iOS layout and touch tests walk only the screens a phone has without a desktop: pairing, the pairing error and the scanner.
- Remove the demo sentence from decision 8 in `docs/remote-architecture.md`.
- Remove from the main specs every requirement whose only checks ran on the demo, and drop the demo cases from the others.
- Archive the two changes `phone-archive-thread` and `phone-pill-model-mark`. Their pull requests (#230 and #234) are merged, but the changes were never archived. Their deltas add demo-based requirements, so this change removes those requirements again.

## Merge with jk

`jk` gained two changes while this pull request was open. Merging them into this change brings in two things:

- The lead decisions work added two iOS requirements whose only checks are demo UI tests: "A decision entry stands out in the phone transcript" and "The phone sets a thread's decisions and a project's defaults". This change removes both, like the other demo-only iOS requirements. The core tests of decisions move to the paired test host.
- The already-merged change "drop connection-lost project errors" made a lost connection leave no error on the project header. Two requirements this change rewrites carry that wording: "Archive is offered only when a current desktop can take it" and "The header menu sends one project command at a time and shows the desktop's answer". This change only takes over jk's text while removing the demo parts. It does not change how a paired session behaves.
- A second merge brought in the phone side panel. This change removes three more iOS requirements whose only checks are demo UI tests: "Demo UI tests open a row only after it is on screen", "The thread screen has a side panel whose first tab is Intent" and "A workflow thread's side panel has a Workflow tab with the board". The side panel UI has no UI test until the shared test host exists. Its core logic keeps its core tests.

## Pull request note

The pull request body SHALL state this: after this change, App Review has no desktop-free path into the app. A reviewer must pair with a running pi-gui desktop to see more than the pairing screen. App Store screenshots from `ScreenshotTests` show only the pairing screens.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `remote-client-core`: no demo host, no demo state; every gate that allowed the demo now asks only about the desktop.
- `ios-app`: no "Try demo" button; the UI requirements whose only checks ran on the demo are removed.
- `failure-summary`: the phone requirement whose only check ran on the demo is removed.

## Impact

- Code: `crates/pi-remote-core` (src and tests), `apps/ios/Pi`, `apps/ios/PiUITests`, `apps/ios/scripts/ios.test.mjs`.
- Docs: `docs/remote-architecture.md`.
- Specs: `openspec/specs/remote-client-core`, `openspec/specs/ios-app`, `openspec/specs/failure-summary`, and the two archived changes.
- Not changed: paired connections, the remote protocol, the relay and the desktop app. The "no error after a lost connection" wording in two rewritten requirements is jk's merged behaviour, not a change made here.
- Test coverage: about 30 iOS UI behaviours (transcript, composer, cards, pills, New thread sheet, backlog sheet and more) lose their UI tests. The core tests of the same behaviours stay. A later epic subtask adds a shared client core and a test host, and brings UI checks back on that host.
