## ADDED Requirements

### Requirement: The app installs on iPhone and iPad in every orientation

The `Pi` target SHALL set `TARGETED_DEVICE_FAMILY` to `"1,2"` in `apps/ios/project.yml`. The generated project SHALL target iPhone and iPad. The generated `Info.plist` SHALL list all four interface orientations, SHALL have `UILaunchScreen`, and SHALL NOT set `UIRequiresFullScreen` to true, so the app runs in iPad multitasking.

#### Scenario: The generated project targets iPhone and iPad with every orientation

- **WHEN** XcodeGen generates the project from a copy of `apps/ios`
- **THEN** `project.yml` sets `TARGETED_DEVICE_FAMILY: "1,2"` and every `TARGETED_DEVICE_FAMILY` in the generated `project.pbxproj`, including SDK-conditional ones such as `TARGETED_DEVICE_FAMILY[sdk=iphoneos*]`, is `1,2`
- **AND** the generated `Info.plist` lists portrait, portrait upside down, landscape left and landscape right, has `UILaunchScreen`, and does not set `UIRequiresFullScreen` to true
- **Verified by:** `node --test --test-name-pattern "device family" apps/ios/scripts/ipad-layout.test.mjs`

### Requirement: An iPad in regular width shows the thread list and the open thread side by side

The threads screen SHALL use a split layout only on an iPad in regular horizontal size class, and today's push navigation everywhere else. The layout SHALL follow the size class. In the split, the sidebar SHALL show the thread list and the detail SHALL show the open thread, with fresh state per thread, or a placeholder. A row tap SHALL send open-thread, except on the open thread's row, which keeps its unsent input. In the push layout, Back SHALL still send close-thread.

#### Scenario: The layout rule picks the split only for an iPad in regular width

- **WHEN** `RootLayout` is built for an iPad with a regular, a compact and no horizontal size class, and for an iPhone with a regular and a compact horizontal size class
- **THEN** it is `split` only for the iPad with the regular size class, and `stack` in the four other cases
- **Verified by:** `node --test --test-name-pattern "root layout" apps/ios/scripts/ipad-layout.test.mjs`

#### Scenario: The root view draws the split for split and keeps the stack and Back for stack

- **WHEN** the root view's source and the built app are checked
- **THEN** `RootView` reads the horizontal size class and the device idiom into `RootLayout`, draws the split for `.split` and the stack for `.stack`, draws a `NavigationSplitView` whose sidebar is `ThreadListView` and whose detail is the open thread's `ThreadScreen` keyed by the thread id, or a "Select a thread" placeholder when no thread is open, and keeps the `NavigationStack` whose dismissal sends `closeThread`
- **AND** `ThreadListView` sends `openThread` from one place only, and only when the tapped row is not the open thread
- **AND** commented-out code does not count for any of these checks
- **AND** the app builds for the simulator under the Swift 6 guardrails, and SwiftLint and swift-format find nothing
- **Verified by:** `node --test --test-name-pattern "root view" apps/ios/scripts/ipad-layout.test.mjs && node apps/ios/scripts/ios.mjs build && pnpm check:ios`
