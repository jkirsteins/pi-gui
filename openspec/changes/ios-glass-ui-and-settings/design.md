## Context

The iOS app (`apps/ios`) is a SwiftUI shell over the Rust core (`crates/pi-remote-core`). It targets iOS 18 today. The thread list is one `NavigationStack` (or a `NavigationSplitView` on an iPad in regular width) with toolbar icons for Backlog (`backlog-open`, opens `BacklogSheet` as a sheet) and New thread (`new-thread`). The banner (`BannerBar`) sits above the list and above the transcript as its own layout block. User messages are flat grey bubbles (`Theme.Palette.surfaceMuted`). There is no settings screen and no way to unpair: the core forgets credentials only when the desktop or relay refuses the phone (`refused()` in `connection.rs`).

The user chose, in discuss: iOS 26 only with real Liquid Glass; a tab bar with Threads, Backlog and Settings plus a separate New thread button; Backlog as a tab; large and glass headers; an accent user bubble; a Settings tab like the Wordlike app (`/Users/janis.kirsteins/Projects/Wordlike/Shared/GameUI/Root/SettingsView.swift`) with Connection, Notifications, Unpair and About. No Appearance setting, no desktop change, no pairing flow change, no change to how replies draw.

## Goals / Non-Goals

**Goals:**

- iOS 26 deployment target everywhere, with no `#available` fallback.
- The tab bar, its minimize and hide rules, and the iPad sidebar-adaptable style with the split kept.
- The Backlog tab, shown only when the core offers the backlog.
- The headers, the glass composer and the transcript under both.
- The accent user bubble with shadow and slide-in.
- The Settings tab, the core's `Unpair` event and the protocol fields.
- A git commit stamp in the build, and an iPad test run.

**Non-Goals:**

- Telling the desktop that the phone unpaired. The desktop keeps the phone in its list until the user removes it there (see Risks).
- An Appearance setting, any desktop change, any pairing flow change, any reply drawing change.
- New glass treatments beyond the composer, the tab bar and the system navigation bars (for example on pills, cards or rows).

## Decisions

### 1. iOS 26 everywhere

`apps/ios/project.yml`: `deploymentTarget: "26.0"` for `Pi`, `PiNotifications` and `PiUITests`. `apps/ios/scripts/ios.mjs` `generateCore`: `IPHONEOS_DEPLOYMENT_TARGET: "26.0"`. The README's cost commands that show `IPHONEOS_DEPLOYMENT_TARGET=18.0` are measurement records and stay as they are. Today no Swift file holds `#available`, so nothing is removed. A new `apps/ios/scripts/glass-ui.test.mjs` test "deployment target" guards it (comments stripped, like `swiftSource` in `ipad-layout.test.mjs`).

### 2. Root: a TabView inside the threads screen

`RootView.content` keeps `.starting` and `.pairing` as they are (no tabs on pairing). For `.threads` it draws `tabs`:

```swift
enum RootTab: Hashable { case threads, backlog, settings, newThread }

TabView(selection: tabSelection) {
    Tab("Threads", systemImage: "bubble.left.and.bubble.right", value: RootTab.threads) { threads }
        .accessibilityIdentifier("tab-threads")
    if backlogShown {
        Tab("Backlog", systemImage: "checklist", value: RootTab.backlog) { BacklogTab(core: core) }
            .accessibilityIdentifier("tab-backlog")
    }
    Tab("Settings", systemImage: "gear", value: RootTab.settings) { SettingsView(core: core) }
        .accessibilityIdentifier("tab-settings")
    if core.view.newThread.available {
        Tab("New thread", systemImage: Theme.Icon.newThread, value: RootTab.newThread, role: .search) {
            Color.clear
        }
        .accessibilityIdentifier("new-thread")
    }
}
.tabBarMinimizeBehavior(.onScrollDown)
.tabViewStyle(.sidebarAdaptable)
.sheet(isPresented: $composing) { NewThreadSheet(core: core).environmentObject(core) }
```

- `@State tab: RootTab = .threads` and `@State composing = false` live in `RootView`.
- `tabSelection` is a `Binding<RootTab>`. Its setter: for `.newThread` it sends `.openNewThread(project: nil)` and sets `composing = true`, and leaves `tab` unchanged. When the old tab is `.backlog` and the new one is not, it sends `.closeBacklog` when `core.view.backlog != nil`. When the new tab is `.backlog` and `core.view.backlog == nil`, it sends `.openBacklog`. Then it sets `tab`.
- `backlogShown` is `core.view.backlogAvailable`, and in DEBUG it is false when the environment has `PI_TEST_BACKLOG=off`. `.onChange(of: backlogShown)`: when it turns false while `tab == .backlog`, set `tab = .threads`.
- `threads` is today's `split` or `stack` by `RootLayout`. `ThreadListView` takes `@Binding var composing: Bool` and a closure `showBacklog: () -> Void`, which sets `tab = .backlog`. It loses its toolbar (both icons), its own `composing` state, its New thread sheet and its backlog sheet. The project header "+" sets `composing = true` as before. The row task ID sends `.openBacklogTask(project:task:)` and calls `showBacklog()`; the setter is bypassed here (it sets `tab` directly), so no `.openBacklog` follows.
- In the stack, the pushed thread destination gets `.toolbar(.hidden, for: .tabBar)`. In the split the tabs stay: on an iPad in landscape `sidebarAdaptable` draws them as cells of a tab sidebar on the left, beside the split's thread list and the detail, so they do not cover the composer (spike S2).
- On iPhone the tab bar items are buttons in `app.tabBars`. On iPad they are cells. UI tests that must run on both find them with `app.element(<identifier>)`.
- The `.environmentObject(core)`, `.tint`, appearance, push and sweep modifiers stay on `content`.

The spike (S1) showed that the identifiers on `Tab` reach XCUITest buttons, the search-role tab draws as a separate round button at the end of the bar, a tab inside `if` disappears from the bar, and `.toolbar(.hidden, for: .tabBar)` on a pushed view hides the bar buttons.

### 3. The Backlog tab

`BacklogSheet.swift` becomes `BacklogTab.swift` (`git mv`), struct `BacklogTab`. It drops the "Done" toolbar button (`backlog-close`). While `core.view.backlog` is nil it shows a `ProgressView`. Everything else (search, sort, group, filter, chips, rows, detail push) stays. No UI test uses `backlog-close`.

### 4. Headers

- Thread list (`ThreadListView`, both layouts): `.navigationTitle("Threads")`, `.navigationBarTitleDisplayMode(.large)` and `.navigationSubtitle(shownBanner.title)`.
- The list's top inset draws `BannerBar` only when `listShowsBanner` is true: `!(shownConnection == .online && shownBanner.tone == .good)`. So a plain "Online" is only the subtitle, and "Online" with a limit (warning or error tone), "Waiting for the desktop" (neutral), the demo and every other state show the banner as today. The DEBUG seams ("Simulate network change", `test-pairing-group`) stay in the inset in every state; only `BannerBar` is conditional. The thread screen always passes the banner as its header.
- `shownBanner` and `shownConnection` are computed in `RootView` from `core.view.banner` and `core.view.connection`. In DEBUG, with `PI_TEST_BANNER=online` in the environment, they are `BannerView(title: "Online", detail: nil, tone: .good)` and `.online`. Every use in `RootView`, the list subtitle and the Settings Connection row reads these two values, so the seam covers them all.
- Thread screen: `.navigationTitle(thread.title)`, `.navigationBarTitleDisplayMode(.inline)` as today, and `.navigationSubtitle(label)` when the thread's row has a mark. The label comes from one new function `ThreadIndicatorView.markLabel: String?` in `ThreadRowView.swift`, which the row's `markLabel(...)` calls now use too, so the two never differ. The thread screen finds its row with `core.view.projects.lazy.flatMap(\.threads).first { $0.id == thread.id }`.

### 5. The transcript under the header and a glass composer

`ThreadScreen` becomes `ThreadScreen<Header: View>` with a stored `let header: Header`. `RootView` passes `header: banner`, in the stack and in the split, and no longer wraps the screen in `VStack { banner; ThreadScreen }`. In `ThreadScreen.body` the `ScrollView` is the only child that fills the screen:

- `.safeAreaInset(edge: .top, spacing: 0) { header }`
- `.safeAreaInset(edge: .bottom, spacing: 0) { VStack(spacing: 0) { pills; read-only box or queue and composer } }`, with no opaque background, so the content shows through.

`ComposerBar`'s outer box replaces its filled rounded background with `.glassEffect(.regular, in: .rect(cornerRadius: Theme.Radius.xl))`. The transcript's own background stays `Theme.Palette.main`. The scroll-to-bottom rule (`onScrollGeometryChange`) is unchanged; the inset changes the container height, which the rule already follows.

`LayoutProbe.assertCleanLayout` gets a second shelter, `bottomChrome: XCUIElement? = nil`. A chrome leaf whose `frame.minY >= bottomChrome.frame.minY - 0.5` may overlap a scroll-container leaf, in the same way as `topChrome`. `walkScreens` passes `app.element("composer")` for thread screens and `app.tabBars.firstMatch` for the thread list and Settings.

### 6. The user bubble

`MessageView` fills with `Theme.Palette.accent.opacity(0.16)` and adds `.shadow(color: .black.opacity(0.08), radius: 8, x: 0, y: 2)` and `.transition(.move(edge: .bottom).combined(with: .opacity))`. `ThreadScreen`'s `LazyVStack` gets `.animation(.spring(duration: 0.35), value: lastMessageKey)`, where `lastMessageKey` is the `key` of the last `.message` item. Loading older entries and reply streaming do not change that key, so they do not animate.

### 7. Settings

New `apps/ios/Pi/Views/SettingsView.swift`, in its own `NavigationStack` with the large title "Settings". A `ScrollView` holds a `VStack(alignment: .leading)` of groups with a `Divider()` between them. A private `SettingsRow` view draws one row: a `VStack(alignment: .leading)` of the title (`Theme.Font` body) and the caption (caption font, `Theme.Palette.mutedStrong`), a `Spacer`, then the trailing control. The row container has `.accessibilityElement(children: .contain)` and the id `settings-<name>-row`; the title and caption have `settings-<name>-title` and `settings-<name>-caption`.

| Group | Title / caption | Trailing | Ids |
| --- | --- | --- | --- |
| Connection | "Connection" / "How this phone reaches pi-gui on your Mac." | a 10-point `Circle` filled by the banner tone (good green, warning orange, error red, neutral grey; hidden from accessibility) and `Text(verbatim: banner.title)` | `settings-connection` on the text |
| Notifications | "Notifications" / "Alerts when a thread needs you." | the state text and below it the button "Open Settings" with `.buttonStyle(.glass)` | `settings-notifications`, `settings-open-ios-settings` |
| Unpair | paired: "Unpair this phone" / "Forget this Mac. You need a new code from pi-gui to pair again."; demo: "Leave the demo" / "Go back to the pairing screen." | button "Unpair" or "Leave", `.buttonStyle(.glass)`, red tint | `settings-unpair` |
| About (footer, caption font) | Version, Build, Git, Protocol rows, label left, value right in `mutedStrong` | | `settings-version`, `settings-build`, `settings-git`, `settings-protocol` on the values |

- Notification state: `UNUserNotificationCenter.current().notificationSettings()` in `.task` and in `.onChange(of: scenePhase)` when it becomes `.active`. `.authorized`, `.provisional` and `.ephemeral` give "Allowed", `.denied` "Not allowed", anything else "Not asked yet".
- Open Settings: `if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }`.
- Unpair: `@State confirmUnpair`. `.confirmationDialog(title, isPresented: $confirmUnpair, titleVisibility: .visible)` with the destructive button "Unpair" or "Leave" that sends `.unpair`, and "Cancel". Titles: "Unpair this phone?" and "Leave the demo?". Demo is `core.view.connection == .demo`.
- About values: `Bundle.main.object(forInfoDictionaryKey:)` for `CFBundleShortVersionString`, `CFBundleVersion` and `PiGitCommit` ("unknown" when missing). Protocol: "\(min) to \(max)", plus ", session \(v)" when `sessionVersion` is set.
- Buttons get `.minTouchTarget()`.

The row layout follows Wordlike: title over a caption on the left, control on the right, dividers between groups, a caption-size Version / Build / Git footer.

### 8. The core's `Unpair` event and the protocol fields

`effects.rs`: `Event::Unpair` ("The user unpaired the phone or left the demo."). `app.rs` routes it to a new `pub(crate) fn unpair(&mut self) -> Cmd` in `connection.rs`, next to `refused()`:

```rust
pub(crate) fn unpair(&mut self) -> Cmd {
    if self.demo.take().is_some() {
        self.demo_gen += 1;
        self.mirror = Mirror::default();
        self.state = ConnectionView::Unpaired;
        return Command::done();
    }
    if self.creds.is_none() {
        return Command::done();
    }
    self.session_end();
    self.give_up_start();
    self.fresh_start = false;
    self.one_try = false;
    self.timer_gen += 1;
    self.waiting = false;
    self.notification_answers_unpaired();
    self.creds = None;
    self.pending = None;
    self.peer_version = None;
    self.pairing_error = None;
    self.mirror = Mirror::default();
    self.state = ConnectionView::Unpaired;
    let delete = self.write_store(StoreOperation::Delete);
    self.close_socket().and(delete)
}
```

`demo_gen += 1` makes the pending demo tick a no-op (`on_demo_tick` checks it). `timer_gen += 1` and `waiting = false` make a pending `RetryDue` a no-op (`on_retry_due` checks both), and `connect()` finds no target without credentials. The shell's store `Delete` already calls `Keychain.delete()` (`CoreShell.storeOutput`). The push token stays: it belongs to the device, and a new pairing sends it again.

`view.rs` `ViewModel` gains `protocol_versions: VersionView` (`SUPPORTED_VERSIONS.min` and `.max` as `u32`) and `session_version: Option<u32>` (`self.session.as_ref().and(self.peer_version).map(u32::from)`). `peer_version` alone is not enough, because it stays after the socket closes. The Swift types regenerate with `ios.mjs build`.

New test file `crates/pi-remote-core/tests/settings.rs` with `unpair_forgets_the_pairing_and_ends_the_demo` and `protocol_versions_and_the_session_version_show_in_the_view`, using `common` (`paired_online`, `FakeDesktop`, the fake shell's `log.stores`, `store`, `advance`).

### 9. The git commit stamp

A function `writeBuildInfo()` in `ios.mjs` writes `apps/ios/generated/BuildInfo.xcconfig` with one line `PI_GIT_COMMIT = <7 chars>`. The value is the first 7 characters of `process.env.CI_COMMIT` when set (Xcode Cloud sets it), or else of `git rev-parse HEAD` in the repository root. Every place in `ios.mjs` that runs `xcodegen generate` calls it first (`buildApp`, `generate`, `signing`, `record-app-attest`). `project.yml` target `Pi` gets `configFiles: { Debug: generated/BuildInfo.xcconfig, Release: generated/BuildInfo.xcconfig }` and the Info.plist property `PiGitCommit: $(PI_GIT_COMMIT)`. `build()` fails unless the built `Info.plist`'s `PiGitCommit` equals the first 7 characters of `git rev-parse HEAD`. The `device family` test in `ipad-layout.test.mjs` and the guardrails copy write the same file into their temporary copy before `xcodegen` (spike S3: XcodeGen refuses a missing config file).

### 10. `--ipad`

`parseTestArgs` and the `simulator` command take `--ipad`. `simulatorNameFor(runtime, ipad)` gives `pi-ios-test@ipad <root>` or `pi-ios-test@ipad@<version> <root>`. `newestPhone` becomes `newestDevice(version, family)` and picks the first device type whose `productFamily` is "iPad" for `--ipad`. The prune pattern becomes `/^pi-ios-test(?:@ipad)?(?:@[0-9.]+)? (\/.*)$/`. The iPad UI test sets `XCUIDevice.shared.orientation = .landscapeLeft` so the iPad is in regular width.

## Spikes

S1. iOS 26 tab bar under the repo's settings (iPhone 17, iOS 26.3 simulator, Xcode 27.0). A throwaway XcodeGen app in `/tmp/glass-spike` with `SWIFT_VERSION 6.0`, `SWIFT_STRICT_CONCURRENCY complete`, warnings as errors, deployment target 26.0, and a UI test target. The app used `TabView(selection:)` with `Tab(_:systemImage:value:)`, a tab inside `if`, a `role: .search` action tab, `.tabBarMinimizeBehavior(.onScrollDown)`, `.tabViewStyle(.sidebarAdaptable)`, `.glassEffect(.regular, in: .rect(cornerRadius:))`, `.buttonStyle(.glass)` and `.glassProminent`, `.navigationSubtitle`, `.toolbar(.hidden, for: .tabBar)`, `UIApplication.openSettingsURLString` and a `confirmationDialog`. Result: `TEST BUILD SUCCEEDED` with no warning. The UI test passed:
- `app.tabBars.firstMatch` exists. The buttons "Threads", "Backlog", "Settings" sit in the tab bar (`TabBar` frame y 791, height 83); "New thread" is a separate 62 x 62 button at x 319, right of the others. `app.buttons[<identifier on Tab>]` finds each tab.
- Removing the Backlog tab from `if` made the button "Backlog" disappear.
- Tapping the action tab opened the sheet and the previous tab stayed selected (a binding setter that ignores the action value works).
- The large title: the navigation bar was 125.3 points high, with the title "Threads" and the subtitle "Online" as separate static texts inside the bar.
- In a pushed view with `.toolbar(.hidden, for: .tabBar)` the tab bar button "Settings" did not exist and was not hittable. The pushed view's navigation bar held the subtitle "Working" as a static text.
- An Info.plist key `PiGitCommit: $(PI_GIT_COMMIT)` with a default build setting gave "unknown" in the app.

S2. iPad, `sidebarAdaptable` with a `NavigationSplitView` (`.balanced`, list + detail with a glass composer inset, or a "Select a thread" placeholder) inside the Threads tab. The first run on the shared iPad Pro 11-inch (M5) simulator stalled after the build; the stall was that simulator. The retry ran on a new simulator (iPad Pro 11-inch (M5), iOS 26.3, created for the spike and deleted afterwards), in landscape, with a 4-minute limit. Result: the test passed in 17 s.
- The idiom is iPad. The tabs draw as a tab sidebar on the left: `Cell` elements with the identifiers `tab-threads` (selected), `tab-backlog`, `tab-settings` and `tab-new-thread`, frame x 26, width 238. They are not `Button`s, so `app.buttons["Settings"]` finds nothing on iPad. The split's list (x 290 to 610) and the detail sit to their right.
- "Select a thread" showed before a tap. A row tap showed the detail's composer while the other rows stayed.
- A tap on `tab-settings` showed Settings. A tap on `tab-threads` showed the open thread's composer again.
- A tap on the search-role tab opened the sheet, and `tab-threads` stayed selected after the sheet closed.

The design keeps the split inside the Threads tab. The tabs get identifiers (decision 2) so tests find them on both devices.

S3. XcodeGen with `configFiles` pointing at `generated/BuildInfo.xcconfig` (`/tmp/xcg`): with the file missing, `xcodegen generate` exits 1 ("invalid config file path"). With the file holding `PI_GIT_COMMIT = abc1234`, the built `Info.plist` had `PiGitCommit` "abc1234". So every `xcodegen` run needs the file first (decision 9).

## Review bar

The scenario checks prove:

- The deployment target of every target and of the core build, and that no file checks for an older iOS.
- On the iPhone simulator in the demo: the three tabs and the New thread button exist and switch; New thread opens its sheet without changing the tab; the Backlog tab is missing when the shell is told the backlog is not offered; the tab bar is not hittable in a pushed thread and is back after Back; the row task ID selects the Backlog tab on the detail; all existing backlog control steps.
- On the iPad simulator: the tabs exist and the split shows the list and the thread together.
- The large title holds the banner title and gets shorter on scroll; the thread header holds the row's mark label.
- The list hides the banner for a good-tone Online (through the seam) and shows it in the demo; the thread screen shows it when online. The real Online path with a desktop runs in the e2e test, which now reads the status through `waitForStatus`.
- The transcript's frame reaches under the banner and the composer, and the first item still sits below the banner and is hittable, with and without the keyboard.
- The source uses the glass APIs, the tinted bubble with shadow and transition, and the glass button style.
- Settings: the connection title, the notification state on a new simulator, the version, build, a 7-hex git commit and the protocol range; title, caption and control order in three rows; Open Settings opens the Settings app; Leave the demo asks, Cancel keeps Settings, Leave shows pairing.
- The core: `Unpair` deletes the store, closes the socket, empties the view, stops reconnects, ends the demo with no store effect, and does nothing when unpaired; the protocol range and session version.
- The build stamps `PiGitCommit` with the HEAD commit; `--ipad` creates and uses the iPad simulator.
- The existing layout, touch-size, transcript, composer, card and New thread checks still pass.

They leave out (accepted risk):

- How the glass, the shadow, the tint, the slide-in animation and the minimize-on-scroll look and move. Only the API use in the source is checked.
- The real Unpair path on the simulator against a desktop: the Keychain clear goes through the existing store `Delete` effect, which `DesktopE2ETests` does not run for this flow. The core test covers the effects.
- Xcode Cloud's `CI_COMMIT` path of the git stamp. Only the local `git rev-parse` path is checked.
- The iPad tab bar placement and the sidebar style itself (only existence and the split are checked).
- The Notifications states "Allowed" and "Not allowed" (a test cannot answer the permission prompt reliably on every runtime).

## Size

The change has 9 added scenarios and 8 changed ones, so 17 in total. Most changed ones are small edits to existing tests (a tab instead of a button, a frame rule). The tab bar, the headers and the Settings tab share one root rewrite (`RootView` with the `TabView`), and Settings needs the tab bar to exist. Recommendation: keep one change.

If the user wants smaller pull requests, two slices each ship something usable:

1. "Glass tab bar and headers": iOS 26, the tab bar with Threads, Backlog and Settings (with a Settings tab that shows only Connection and About), the Backlog tab, the headers, the glass composer, the bubble, the git stamp, `--ipad`.
2. "Unpair from the phone": the core's `Unpair` event, the Notifications and Unpair rows.

## Risks / Trade-offs

- [Unpair is local only] The desktop still lists the phone and may keep sending pushes to its token. The notification extension cannot open them without the stored pairing, so they show the generic text. A desktop-side "forget" message is a separate task (desktop change, out of scope).
- [iOS 26 only] Phones on iOS 18 to 25 cannot install new builds. The user accepted this.
- [iPad has two sidebars] In landscape the tab sidebar and the split's thread list sit side by side (S2). They work, but they take width. The tab sidebar can be hidden with its Hide Sidebar button.
- [Transcript under the composer] The bottom safe-area inset changes the scroll container height. The existing card and keyboard tests (`testCardIsTheLastItemOfTheTranscript`, `testLateCardShowsAtTheBottom`, `testTranscriptDragClosesTheKeyboard`) cover the scroll-to-bottom rule.
- [List banner hidden when online] Tests that wait for "Online" in `banner-title` on the list no longer see it. `DesktopE2ETests` uses a new helper `waitForStatus` (tasks 3.5) that accepts the banner title or the list subtitle.
