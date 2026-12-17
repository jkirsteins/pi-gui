## Context

The iOS app (`apps/ios`) draws the view model of the Rust core (`crates/pi-remote-core`). Its views use system colours and fonts. `RootView` puts the banner in a `.safeAreaInset(edge: .top)` around the whole `NavigationStack`. The thread list is an inset-grouped `List` of buttons whose label joins title, status, stage and task.

The desktop is the reference:

- Colours come from `apps/desktop/contracts/theme.ts`: `themeTokensFor("default", "light" | "dark")`.
- Spacing and radius steps come from `apps/desktop/src/styles/tokens.css`.
- The sidebar row is in `apps/desktop/src/features/threads/sidebar.tsx` (`SessionRow`, `StageBadge`) and `apps/desktop/src/styles/sidebar.css` (`.session-row__*`, `.workspace-row__name`).
- The status mark rule is `threadIndicator` in `apps/desktop/contracts/thread-groups.ts`.
- The desktop sends the phone its rows already in sidebar order: projects in folder order, threads by recency (`projectThreads` in `apps/desktop/electron/remote/phone-projection.ts`). It lowercases the stage. Its `needs_you` is already `threadIndicator(...) === "waiting"`. The core keeps that order; `thread_list_follows_snapshot_and_changes_and_recovers_from_a_gap` covers it.

## Spikes

All spikes ran on a copy of `jk` at `2e1000e3` in `/tmp/spike-ios-360-31`, with Xcode 27.0, the iOS 26.3 simulator runtime, and `node apps/ios/scripts/ios.mjs test` (patched in the copy only).

1. **Cause of the Back bug (TASK-360.27).** A UI test opened "Approve the dark mode design" on an iPhone 17 Pro and printed frames. The navigation bar was at y 62 to 116. The banner title "Demo" was at x 16, y 70 to 90, inside the bar and on top of the Back button (x 16 to 60, y 62 to 106). `isHittable` still said true. Tapping the Back button and tapping its centre coordinate both left the thread screen open. The screenshot shows "Demo / No desktop is connected." drawn over the Back chevron and the title. **Cause: a real app bug, not a simulator quirk.** On iOS 26 the navigation bar of a `NavigationStack` stays at the top of the window and ignores a `safeAreaInset` put around the whole stack, so the banner covers the bar and takes the taps. It happens on a real iPhone in the same way.
2. **The fix.** In the copy, the banner moved into `.safeAreaInset(edge: .top)` of `PairView`, of `ThreadListView` inside the stack, and of `ThreadScreen` inside the destination. The banner then sat at y 124, below the bar. Tapping `app.navigationBars.buttons["BackButton"]` closed the thread screen. The Back button's identifier is `BackButton` and its label is the list's title, "Threads".
3. **Dynamic Type in UI tests.** Both the launch argument `-UIPreferredContentSizeCategoryName UICTContentSizeCategoryAccessibilityXXXL` and `xcrun simctl ui <udid> content_size accessibility-extra-large` before the run made the rows several times taller. Decision 9 uses `simctl`.
4. **Dark mode in UI tests.** `XCUIDevice.shared.appearance = .dark` did not switch the app; the screenshot stayed light. `xcrun simctl ui <udid> appearance dark` after boot and before the run did switch it. Decision 9 uses `simctl`.
5. **Smallest and largest iPhone.** The iOS 26.3 runtime supports the device types `com.apple.CoreSimulator.SimDeviceType.iPhone-SE-3rd-generation` (375 x 667 points, the smallest) and `com.apple.CoreSimulator.SimDeviceType.iPhone-17-Pro-Max` (440 x 956, the largest). A test run on a new iPhone SE simulator with dark mode and `accessibility-extra-large` passed and gave a 375 x 667 window.
6. **Pixel colours.** `XCUIScreen.main.screenshot().image.cgImage` is sRGB at 2x on the SE. Drawing one pixel into a 1 x 1 sRGB `CGContext` read the background as `[0, 0, 0, 255]` in dark mode. So a test can compare a background pixel with a theme colour.
7. **The layout probe.** A probe read `app.snapshot()` once, kept the leaf elements (static text, button, text field, image, activity indicator, switch, link) with a non-empty frame that meets the window, and noted whether each sits in a scroll container (scroll view, table, collection view). On the SE at `accessibility-extra-large` it found no overlap on pairing, scanner or the thread list after the banner fix. On the thread screen it flagged only a system image `AdditionalDimmingOverlay` with an empty label, which spans past the window. Elements with an empty label are therefore skipped, except text fields. It also showed transcript text at y 23 to 215 under the banner (y 82 to 211), visible through the banner's translucent fill.
8. **Row parts.** With `.accessibilityElement(children: .contain)` on the row, the row becomes an element of type "other" that keeps its identifier, its four texts become separate elements, and a tap on the row still opens the thread. A plain `Button` row exposes only one joined label.
9. **Theme values.** `node` (v26, type stripping) imported `apps/desktop/contracts/theme.ts` directly and printed `themeTokensFor("default", "dark")["--accent"]` as `#9aaed8`. The Default preset gives:

| Token | Light | Dark |
| --- | --- | --- |
| `--sidebar` | `#f6f6f6` | `#181817` |
| `--main` | `#ffffff` | `#1d1d1c` |
| `--surface` | `#ffffff` | `#222221` |
| `--surface-muted` | `#f6f6f6` | `#282827` |
| `--line` | `#e5e5e5` | `#343433` |
| `--line-strong` | `#d6d6d6` | `#494947` |
| `--text` | `#3e3e3b` | `#d3d3cf` |
| `--text-strong` | `#282825` | `#eeeeea` |
| `--muted` | `#71716f` | `#a1a19e` |
| `--muted-strong` | `#5c5c59` | `#b8b8b4` |
| `--muted-soft` | `#787876` | `#969693` |
| `--accent` | `#526795` | `#9aaed8` |
| `--error` | `#c45666` | `#e05467` |
| `--success` | `#2ea043` | `#40c977` |
| `--warning` | `#d97706` | `#d97706` |
| `--merged` | `#8250df` | `#a371f7` |

## Goals / Non-Goals

Goals: the four acceptance criteria of TASK-360.31 and screenshots for the user.

Non-goals: the composer, activity indicators, transcript, messages, tool rows, question records and the card bar keep their look (TASK-360.32, TASK-360.33). Only the layout check may need a fix in them. The desktop's user theme presets: the phone uses the Default preset. The iPad layout (TASK-360.28).

## Decisions

### 1. The theme lives in one file, `apps/ios/Pi/Theme/Theme.swift`

`enum Theme` with nested enums. Write each colour on one line in exactly this form, so the test can read it:

```swift
static let accent = Color(light: 0x526795, dark: 0x9aaed8)
```

`Color(light:dark:)` is an initializer in a `Color` extension in the same file. It builds the colour with `UIColor { traits in ... }` from the sRGB hex that matches `traits.userInterfaceStyle`. Swift colours (in `Theme.Palette`) and the value each must have:

| Swift name | Value |
| --- | --- |
| `sidebar`, `main`, `surface`, `surfaceMuted`, `line`, `lineStrong`, `text`, `textStrong`, `muted`, `mutedStrong`, `mutedSoft`, `accent`, `error`, `success`, `warning`, `merged` | the desktop token of the same name in kebab case (`surfaceMuted` is `--surface-muted`) |
| `doneInk` | mix of 40% `--success` and 60% `--text-strong` |
| `mergedInk` | mix of 40% `--merged` and 60% `--text-strong` |
| `closedInk` | mix of 40% `--error` and 60% `--text-strong` |
| `bannerGood` | mix of 14% `--success` and 86% `--main` |
| `bannerWarning` | mix of 14% `--warning` and 86% `--main` |
| `bannerError` | mix of 10% `--error` and 90% `--main` |

A mix is the desktop's `color-mix(in srgb, a p%, b)`: per channel `round(p * a + (1 - p) * b)` on the 0 to 255 values.

`Theme.Space`: `xxs = 2`, `xs = 4`, `sm = 8`, `md = 12`, `lg = 16`, `xl = 24` (`--space-0-5`, `--space-1`, `--space-2`, `--space-3`, `--space-4`, `--space-6`). `Theme.Radius`: `sm = 6`, `md = 8`, `lg = 10`, `xl = 12` (`--radius-sm` to `--radius-xl`). Write each as `static let xs: CGFloat = 4`.

`Theme.Font` maps the desktop's roles to text styles, so every size follows Dynamic Type:

| Swift name | Desktop | SwiftUI |
| --- | --- | --- |
| `rowTitle` | `.session-row__title` 13px | `.body` |
| `rowMeta` | `.session-row__backlog-task` 11px | `.footnote` |
| `badge` | `.session-row__stage` 10px, 600 | `.caption2.weight(.semibold)` |
| `projectName` | `.workspace-row__name` 13px, 500 | `.subheadline.weight(.medium)` |
| `bannerTitle` | headline | `.subheadline.weight(.semibold)` |
| `bannerDetail` | small text | `.footnote` |
| `body` | `--text-base` | `.body` |

`Theme.Icon` holds SF Symbol names: `folder = "folder"`, `ready = "checkmark"`, `scan = "qrcode.viewfinder"`.

### 2. The in-scope screens use only the theme

The files `RootView.swift`, `ThreadListView.swift`, `ThreadRowView.swift`, `ThreadScreen.swift`, `BannerBar.swift`, `PairView.swift` and `ScannerSheet.swift` contain none of: `.font(.`, `Color.` other than `Color.clear`, `Color(`, `.foregroundStyle(.`, `.tint(.`, `.background(.`, `Image(systemName: "`. They use `Theme.Font`, `Theme.Palette`, `Theme.Icon`, `Theme.Space` and `Theme.Radius`. The other views (composer, transcript, cards) are not checked; TASK-360.32 and TASK-360.33 move them over.

Backgrounds: pairing, scanner and thread screen paint `main`; the thread list paints `sidebar` (as the desktop sidebar). Lists and forms hide their own background (`.scrollContentBackground(.hidden)`) and use `.background(Theme.Palette.x)`. The banner background is: neutral `surfaceMuted`, good `bannerGood`, warning `bannerWarning`, error `bannerError`; title `textStrong`, detail `muted`. Navigation bars stay system bars.

### 3. `apps/ios/scripts/theme.test.mjs` checks the theme against the desktop

A `node --test` file, added to `test:guards` in the root `package.json`. One test, `the iOS theme matches the desktop Default theme and the screens use it`:

- Import `themeTokensFor` from `apps/desktop/contracts/theme.ts`. Read `Theme.swift`. For each row of decision 1's colour table, find the `Color(light:dark:)` line by name and compare light and dark with the desktop value. Fail on a missing name, a wrong value, or a `Color(light:dark:)` line with a name that is not in the table.
- Read `tokens.css`. Compare each `Theme.Space` and `Theme.Radius` value with its CSS variable.
- Read each file of decision 2. Fail with the file and line of every forbidden pattern.

### 4. The banner sits inside each screen, under the navigation bar

`RootView` no longer wraps its content in a banner inset. A private `banner` view (the `BannerBar` plus the debug "Simulate network change" seam) goes into `.safeAreaInset(edge: .top, spacing: 0)` of `PairView`, of `ThreadListView` (inside the `NavigationStack`) and of `ThreadScreen` (inside `navigationDestination`). The starting screen shows no banner, as today. This is spike 2's fix.

### 5. The core gives each row its status mark and stage badge

In `view.rs`:

```rust
pub enum ThreadIndicatorView { None, Waiting, Running, Ready, Failed }
pub enum StageToneView { Neutral, Done, Merged, Closed }
pub struct StageBadgeView { pub label: String, pub tone: StageToneView }
```

`ThreadRow` gets `indicator: ThreadIndicatorView`, and `stage` changes from `Option<String>` to `Option<StageBadgeView>`. `status`, `needs_you`, `backlog_task`, `title` and `id` stay. `Mirror::projects_view` fills them:

- Indicator, first match wins, as `threadIndicator` on the desktop for the data the phone has: `needs_you` -> `Waiting`; status running -> `Running`; stage `ready` -> `Ready`; status failed -> `Failed`; else `None`.
- Badge label: `pr` -> `PR`; any other stage gets its first letter upper case (`build` -> `Build`). Tone: `done` -> `Done`, `merged` -> `Merged`, `closed` -> `Closed`, else `Neutral`. The stage is compared without case.

Swift draws these and holds no rule.

### 6. A row looks like the desktop's `session-row`

New `apps/ios/Pi/Views/ThreadRowView.swift`. Left to right:

- A 16-point mark column. `Waiting`: an 8-point `warning` dot with a 3-point halo of `warning` at 28%, label "Needs you". `Running`: an 11-point ring, 2-point stroke, `lineStrong` with a quarter in `success`, turning once every 0.9 s, label "Running". `Ready`: `Theme.Icon.ready` in `mutedStrong`, label "Ready". `Failed`: an 8-point `error` dot, label "Failed". `None`: empty, no element.
- The title (`rowTitle`, `textStrong`, at most 2 lines), with the backlog task under it (`rowMeta`, `mutedSoft`, 1 line).
- The stage badge: capsule with a 1-point border, `badge` font, padding `Space.sm - 2` across and 0 up and down. Neutral: border `lineStrong`, text `mutedStrong`. Done: `success` and `doneInk`. Merged: `merged` and `mergedInk`. Closed: `error` and `closedInk`.

At accessibility text sizes (`dynamicTypeSize.isAccessibilitySize`) the badge moves under the title. The row is a `Button` with `.accessibilityElement(children: .contain)` and identifier `thread-<id>`. Its parts have the identifiers `thread-<id>-mark`, `thread-<id>-title`, `thread-<id>-task` and `thread-<id>-stage`. The mark's label is its text above.

The list is a plain `List` on the `sidebar` background without row separators. Each project starts with a header row: `Theme.Icon.folder` and the name in `projectName`, `mutedStrong`, identifier `project-<id>`. Thread rows are indented by `Space.lg` under it, as the desktop's rows under a folder.

### 7. Back is the navigation bar's Back button

No custom back button. `Support.swift` loses `goBack()` (the edge swipe) and gets `tapBack()`: tap `navigationBars.buttons["BackButton"]` and wait until `composer-field` is gone. `DemoTests` and `DesktopE2ETests` call `tapBack()`.

### 8. The layout probe

`apps/ios/PiUITests/LayoutProbe.swift`, an `XCTestCase` extension `assertCleanLayout(_ app: XCUIApplication, screen: String, topChrome: XCUIElement? = nil)`:

- Take one `app.snapshot()`. Keep leaf elements of the types in spike 7 whose frame is not empty and meets the window. Skip elements with an empty label, except text fields. Note for each its nearest scroll container (scroll view, table or collection view), or none ("chrome").
- **Inside:** every kept element lies inside the window from left to right (0.5-point slack). A chrome element also lies inside from top to bottom.
- **No overlap:** two kept elements overlap when their intersection is larger than 1 square point and neither frame contains the other. Check every chrome pair and every pair in the same scroll container. Check each chrome and content pair too, except when `topChrome` is given and the chrome element ends at or above `topChrome.frame.maxY`: in the bottom-anchored transcript, content may pass under the navigation bar and the banner, but not under the card bar or the composer.
- On failure, `XCTFail` names the screen, both labels and both frames, and attaches a screenshot.

### 9. `node apps/ios/scripts/ios.mjs layout` runs the layout matrix

`layout [--no-build] [--only <Target/Class/test>] [--env NAME=VALUE]...` builds once unless `--no-build`, then runs `--only` (default `PiUITests/LayoutTests`) in four configurations, each on a new simulator of the newest iOS runtime, deleted afterwards as `test` does:

| Device type | Appearance | Text size |
| --- | --- | --- |
| `iPhone-SE-3rd-generation` | light | default (`large`) |
| `iPhone-SE-3rd-generation` | dark | `accessibility-extra-large` |
| `iPhone-17-Pro-Max` | light | `accessibility-extra-large` |
| `iPhone-17-Pro-Max` | dark | default (`large`) |

After boot it runs `xcrun simctl ui <udid> appearance <light|dark>` and `xcrun simctl ui <udid> content_size <size>`. It passes `PI_LAYOUT_APPEARANCE` to the tests (as `TEST_RUNNER_PI_LAYOUT_APPEARANCE`), and each `--env` as `test` does. It fails when the runtime lacks a device type, and exits 1 when any configuration fails, after it ran all four. `test` and `layout` share one function for create, boot, run and delete.

### 10. `LayoutTests` walks every screen

`apps/ios/PiUITests/LayoutTests.swift`, two tests that walk the same path: pairing ("Not paired" banner), pairing with the error after a bad code, the scanner sheet (no `PI_TEST_SCAN_RESULT`, so the simulator shows "The camera is not available..."), then Cancel, Try demo, the thread list ("Demo" banner with detail), the thread "Approve the dark mode design" (card bar and composer), Back, and "Add an offline banner" (running, streaming).

- `testScreensDoNotOverlapOrClip` calls `assertCleanLayout` on each screen. On the two thread screens it passes the banner title as `topChrome`.
- `testScreensPaintTheTheme` reads one screenshot pixel per screen, at x = 4 points and y = the middle of the screen's main container (the form, the list, the transcript, or the scanner's text), and compares it with the expected desktop colour within 3 per channel: pairing, scanner and thread screen `--main`; thread list `--sidebar`, for `PI_LAYOUT_APPEARANCE`. The expected hex values are written in the test (the desktop table above), not read from the app.

### 11. Screenshots for the user

`apps/ios/PiUITests/ScreenshotTests.swift`, `testCaptureScreens`, skips with `XCTSkip` unless `PI_SCREENSHOT_DIR` is set. It saves `<window width>-<PI_LAYOUT_APPEARANCE>-pairing.png`, `...-thread-list.png` and `...-thread.png` ("Approve the dark mode design") there, for example `440-dark-thread-list.png`. The implementer runs it through `layout` (task 6.1), so it gets both phones in light and dark at both text sizes, and puts the files next to the desktop references `openspec/changes/archive/2026-12-06-fix-sidebar-thread-hierarchy/screenshots/sidebar-workspace-grouping.png` and `openspec/changes/archive/2026-12-10-floating-task-summary/screenshots/task-thread-light.png` / `task-thread-dark.png` in the pull request description. The desktop has no pairing screen of the same kind; pairing is compared by colour only.

## Review bar

The scenario checks prove:

- The theme's colours, spacing and radius equal the desktop's Default theme values in light and dark, and the in-scope screens use no system colour, font or icon literal.
- On a real simulator, the pairing screen, scanner, thread list and thread screen paint the desktop background colour in light and dark mode.
- On the smallest and the largest iPhone, in light and dark, at the default and at `accessibility-extra-large` text: no element of those screens leaves the window from left to right, no fixed element leaves it at all, and no two elements overlap by the rules of decision 8.
- The core's status mark and stage badge for every combination of needs-you, status and stage.
- The thread list's order, grouping, titles, tasks, marks and badge labels in the demo.
- Back returns to the list, and no test uses the edge swipe.

They leave out (accepted risks):

- How things look beyond the sampled background pixel: fonts, badge and mark colours, the spinner's motion, spacing. The user judges these from the screenshots.
- Text cut short with "..." inside its own frame. The accessibility label holds the full text, so the probe cannot see it.
- Transcript content scrolled under the navigation bar and the banner (allowed by decision 8). Whether it shows through the banner is rendering and is not checked.
- The keyboard over the pairing field, and the iPad.
- How much room the transcript keeps at large text sizes; the card bar and composer sizes belong to TASK-360.33 and TASK-360.32.

## Risks / Trade-offs

- [The layout matrix takes about 10 minutes] -> It runs locally in `layout`, not in CI, like the other UI tests.
- [A new iOS runtime drops the iPhone SE or adds a larger phone] -> `layout` fails with a clear message, and the device types are changed then.
- [The row becomes a container, so tests that read a row's joined label break] -> `DemoTests` and `DesktopE2ETests` read the parts by identifier.
- [Sibling tasks TASK-360.10 and TASK-360.32/33 touch the same views] -> Merge `jk` in when TASK-360.10 lands. The theme file is the shared base for the others.
