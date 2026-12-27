## Why

The iOS app looks plain next to current iOS apps. It has no way to unpair the phone or to see which build runs. iOS 26 brings Liquid Glass, a floating tab bar and new headers, and the app can use them directly.

## What Changes

- **BREAKING** Every iOS target (`Pi`, `PiNotifications`, `PiUITests`) and the core's iOS build need iOS 26. There is no older fallback look.
- A floating glass tab bar with the tabs Threads, Backlog and Settings, and a separate round New thread button (the iOS 26 search-role tab). It shrinks when the user scrolls down and is hidden on a pushed thread screen. On iPad it uses the sidebar-adaptable style, and the Threads tab keeps the side-by-side thread list and thread.
- Backlog moves from a sheet, opened by a toolbar icon, to its own tab. The tab shows only when the core offers the backlog. Its contents and controls do not change. A thread row's task ID opens the Backlog tab on the task.
- A tapped notification selects the Threads tab and opens its thread, from the background (also when Settings or Backlog was showing) or from a cold launch, and the app keeps running.
- The thread list uses the large "Threads" title display mode (iOS shrinks a large title on scroll by itself), with the connection status as its subtitle. The thread screen has the thread's status mark as its subtitle. The transcript scrolls under the header and under a glass composer.
- The user's own messages sit in an accent-tinted bubble with a soft shadow and slide in when sent. Assistant replies do not change.
- A Settings tab like the Wordlike settings page: Connection, Notifications (state and a button to the iOS Settings page), Unpair this phone, and About (version, build, git commit, protocol).
- Core: a new `Unpair` event that forgets the pairing, deletes the stored credentials and shows the pairing screen. The view gains the phone's protocol range and the session's protocol version.
- `ios.mjs build` stamps the git commit into the app's `Info.plist`. `ios.mjs test --ipad` runs the UI tests on an iPad simulator.

Not changing: the desktop app, the pairing flow, the backlog's contents and controls, and how assistant replies draw. No Appearance setting.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `ios-app`: iOS 26 minimum, the tab bar, the Backlog tab, the headers, the glass composer, the user bubble, the Settings tab, unpair, the build stamp and the iPad test run. Requirements on layout, the banner, the backlog, the task detail, the New thread button, the iPad split, the build command and the test simulator change with it.

## Impact

- `apps/ios/project.yml`, `apps/ios/scripts/ios.mjs` and its tests, `apps/ios/scripts/ipad-layout.test.mjs`, a new `apps/ios/scripts/glass-ui.test.mjs`.
- `apps/ios/Pi/Views`: `RootView`, `ThreadListView`, `ThreadScreen`, `MessageView`, `ComposerBar`, `BacklogSheet`, a new `SettingsView`.
- `apps/ios/PiUITests`: new `GlassTests` and `SettingsTests` on a paired phone whose desktop is unreachable, a new `DesktopE2ETests.testGlassShell` with its Playwright test in `apps/desktop/tests/production/ios-app.spec.ts` (test code only), and changes to `LayoutProbe`, `LayoutTests`, `Support` and `DesktopE2ETests`.
- Tests: the demo is gone from `jk` (TASK-473.5), so this change tests without it (design.md, decision 11).
- `crates/pi-remote-core`: `Event::Unpair`, two view fields, a new test file `tests/settings.rs`.
- The desktop still lists an unpaired phone until the user removes it there, and may still push to it (see design.md).
