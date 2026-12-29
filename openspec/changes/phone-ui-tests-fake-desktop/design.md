# Design

## Context

The user chose a fake desktop that is a program on the Mac. It is not in the app, and it is not the real desktop app. The app connects to it exactly as it connects to a real desktop, so the tests run the real connection, encryption, core and views.

## Decisions

### 1. The program is a Rust example in `pi-remote-node`

`crates/pi-remote-node/examples/fake_desktop.rs` sits next to `test_phone.rs`, its mirror image. That crate already has `tungstenite`, `serde_json` and the protocol crate, so nothing is added to a `Cargo.toml`. The app's core does not depend on this crate.

It uses `respond`, `DeviceRegistry` and `Session` of `pi-remote-protocol`, so it follows a protocol change by itself or stops compiling.

Not used: `crates/pi-client-core/src/testing/host.rs`. It decides when to answer and holds no content; this program always answers at once, so the shared host would add code. TASK-473.7 can add it when a UI test needs a delay.

### 2. What it serves

- It listens on a free port of `127.0.0.1` and prints one line: the pairing, in the form `PI_TEST_LEGACY_PAIRING` takes.
- Relay part: send a challenge; answer the phone's proof with `presence: online`; answer `ping` with `pong`. It does not check the proof.
- Desktop part: a state snapshot on `Subscribe`; a command result and a new snapshot on `Send`. It ignores all other messages.
- Content: project "Project"; threads `running` ("Running thread"), `waiting` ("Waiting thread") and `idle-1` to `idle-30`; the same transcript of six short messages for every thread.
- Every connection starts with fresh content, so no test sees what another test sent.

The keys are fixed test keys. They open nothing but this program.

### 3. The program ends when its stdin closes

`ios.mjs test` starts it with `cargo run`, with a pipe as stdin, and keeps the other end. Cargo picks its own output folder and then becomes the program, in the same process. The kernel closes the pipe when the run ends in any way, SIGKILL included. So there is no cleanup code to forget. The program is not given fd 3, so it can never hold the test lock.

If the program ends before the run does, the run fails with a clear error.

### 4. When it starts

It starts when a `FakeDesktop` class can run: a run without `--only` and without `--ipad`, `--only PiUITests`, or `--only PiUITests/FakeDesktop...`. Other runs do not build it, so the existing `ios.mjs` tests with a fake `xcodebuild` stay as they are. It also starts with `--no-build`, because Cargo needs under a second when nothing changed.

The pairing reaches the tests as `TEST_RUNNER_PI_FAKE_DESKTOP_PAIRING`. Without it a `FakeDesktop` test fails; it does not skip. So these tests do not work from Xcode's test button, which is out of scope.

### 5. The tests forget their pairing

The app under test keeps its pairing in the simulator. `launchUnreachable` already has a teardown that forgets it. That teardown moves into a helper in `Support.swift` which both launches use, so later tests in the same run start unpaired.

### 6. The slide-in is not measured

See spike 2. The test checks that the message is in place, as agreed. The "glass source" check keeps guarding the animation's source.

## Spike results

All ran in a clone, on the newest simulator of this Mac, with the unchanged app and draft versions of the program and the tests.

| Spike | Result |
| --- | --- |
| 1. Reach the program through the existing seam | Works. The app reached "Online" and showed all the threads. No new app switch is needed. |
| 2. Measure the slide-in | Not possible with XCUITest. It waits until the app is idle after the tap. Every reading of the new message gave its final position; the first came 0.2 s after the tap returned in one run and 3.0 s in another. |
| 3. Measure the large title | Works. The title's frame height is 40.7 pt when large and 18.3 pt after one swipe. The bar goes from 125.3 to 54 pt. |
| Life of the program | Works. The draft check passed for a run that passes, fails and is killed. |

The three draft UI tests passed together in 53 seconds on a very busy Mac. Each one failed when its behavior was broken: a wrong subtitle, an inline list title, and a program that does not add the sent message.

### Finding outside this task: the sent message fades in, but does not slide

A screen recording of spike 2 shows the new bubble fading in at its final place. No frame shows it moving. A likely cause is that `.transition` in `MessageView.swift` is on a view inside the row, and not on the row that is inserted, so SwiftUI uses its default fade. This is one recording on a busy Mac, and the cause is not tested. It is not fixed here.

## Review bar

The checks prove:

- The program runs during a test run and is gone after it, for a run that passes, fails and is killed. `xcodebuild` is a fake there.
- The default run does not leave the new tests out.
- The subtitle, the title's shrink and a sent message, in the normal debug app on a simulator, over the real encrypted connection.
- The app and its core hold no fake desktop code and no new test switch.

The checks leave out:

- The motion of a new message (spike 2). Only its place is checked.
- The real desktop's behavior. The program is a stand-in; `DesktopE2ETests` still test against the real desktop.
- The relay's rules, such as its check of the phone's proof.
- GitHub CI. The UI tests run on a developer's Mac only, as all UI tests do today.

## Risks

- The first `ios.mjs test` in a worktree also builds the program: 20 to 45 seconds on a busy Mac, then under a second.
- Title height is a threshold (over 30 pt, then under 70 % of the start). A new iOS design may need new numbers.
