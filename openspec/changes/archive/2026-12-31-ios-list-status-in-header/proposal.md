# Proposal

## Why

The iPhone thread list shows the same status twice: in the grey line under "Threads" and in the banner below it. The banner is pinned above the list, so it also moves differently from the title when the user pulls the list. The iPad shows the status twice too: under the list title and in the banner on the right.

## What Changes

- iPhone thread list: the banner goes away. The status shows once, under the "Threads" title. The detail line shows directly under the status.
- The status and the detail move together with the title when the user pulls the list.
- A warning or an error colours the status text. A normal status, such as "Online", is plain grey.
- When the title collapses on scroll, the small header shows only the status.
- iPad with the list next to a thread: the status under the list title goes away. The banner on the right stays.

This holds for every status: plan limits, disk space and all connection states.

Not changing: the open thread, pairing and Settings screens, the wording of all statuses, and the Rust core.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `ios-app`: the thread list header shows the status and its detail once, without a banner.
- `provider-limit-status`: a limit that arrives while the phone shows the thread list shows in the header.

## Impact

- App code: `RootView.swift`, `ThreadListView.swift`, `Theme.swift` and one new small view file in `apps/ios/Pi/Views`.
- Tests: `FakeDesktopTests`, `GlassTests`, `PairingTests`, `Support` and `DesktopE2ETests` in `apps/ios/PiUITests`, `apps/ios/scripts/banner-contrast.test.mjs`, and the test program `crates/pi-remote-node/examples/fake_desktop.rs`.
- No change to the protocol, the desktop app or the dependencies.
