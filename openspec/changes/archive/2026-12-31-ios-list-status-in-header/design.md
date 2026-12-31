# Design

## Context

`RootView.swift` draws the thread list in two layouts. `stack` is the push layout: iPhone, and iPad in compact width. `split` is iPad in regular width.

- `stack` pins `listBanner` above the list with `.safeAreaInset(edge: .top)`, and also sets `.navigationSubtitle(shownBanner.title)`. This is the duplicate. The pinned inset does not follow the elastic scroll of the title.
- `split` sets the same subtitle on the list, while the detail column always shows `banner`.
- `listBanner` also carries the debug test controls (`seams`, `storedEntries`). UI tests need them on the list.

## Goals / Non-Goals

**Goals:** each status shows once per screen, and the iPhone list status moves with the title.

**Non-Goals:** the banner of an open thread, the pairing and Settings screens, status wording, the Rust core.

## Decisions

### 1. The status is a toolbar item, the detail is the first row of the list

On the stack's list:

- `ToolbarItem(placement: .largeSubtitle)` draws the status under the large title.
- `ToolbarItem(placement: .subtitle)` draws the same status in the collapsed title. The system shows one of the two at a time.
- The detail is the first row of the `List`: clear background, no separator, no top inset. It starts directly under the status, so it looks like a part of the header. It scrolls away with the large title.

Alternatives, all tested in the spike:

| Alternative | Result |
| --- | --- |
| Status and detail together in `.largeSubtitle` | Looks right at launch. When a detail arrives while the list shows, the header does not grow. The title and the status then overlap until the user scrolls. |
| The same, with a new `.id`, a new item id, or one item per status | The same overlap. |
| Status and detail in `.navigationSubtitle` | The detail is cut off. |
| `.navigationSubtitle` for the collapsed status | The system ignores the tone colour and draws it grey. |

### 2. One view for the status text

A new `ListStatus.swift` holds `ListStatusText(banner:font:)`. Both toolbar items use it. It maps the tone to a colour:

- warning -> `Theme.Palette.warningInk`, error -> `Theme.Palette.errorInk`, both semibold
- neutral and good -> `Theme.Palette.mutedStrong`, regular weight

The existing `warning` and `error` colours are too weak as text on the light list background (contrast 2.95 and 3.99). So `Theme.swift` gets two new colours:

| Colour | Light | Dark | Contrast light | Contrast dark |
| --- | --- | --- | --- | --- |
| `warningInk` | `0x9a5200` | `0xe8a04c` | 5.43 | 8.09 |
| `errorInk` | `0xb23b4d` | `0xf0808f` | 5.36 | 6.93 |
| `mutedStrong` (exists) | `0x5c5c59` | `0xb8b8b4` | 6.21 | 8.93 |

The list background is `Theme.Palette.sidebar` (`0xf6f6f6`, `0x181817`).

### 3. The identifiers stay

The status keeps `banner-title` and the detail keeps `banner-detail`. Most UI tests that read them on the list then need no change. The container `banner` no longer exists on the stack's list.

The system puts the `.largeSubtitle` item in a second element that also has the label "Threads". So `navigationBars["Threads"].staticTexts["Threads"]` has two matches while the title is large, and a test that reads its frame fails. Tests take the title with `.firstMatch`, which is the real title. They use `.firstMatch` for the title only. They count the status and the detail with a query on the label, so a duplicate still fails the check.

### 4. The test controls stay in the inset

`listBanner` loses its `BannerBar` and becomes `listSeams`. It stays in the top inset. With the test controls off, the inset is empty and has no height, as it is today when the phone is online.

### 5. The fake desktop always sends one limit line

`fake_desktop.rs` sends one error line with a detail of two lines. Its list has enough rows to scroll, so the existing test `testTheLargeTitleShrinksOnScroll` can also check the small header. This needs no new simulator run. `launchOnline` then waits for this status and not for "Online". No other fake desktop test reads the status.

## Spike results

The spike was a small app with the same tab bar, large title, plain list and theme colours. It ran on iPhone 17e with iOS 27.0 and on iPhone 17 Pro with iOS 26.3. The longest detail had 170 characters: an "Update needed" text with two "Also: ..." texts.

| Assumption | Result |
| --- | --- |
| The full detail shows | Yes, on 4 lines. Also with the text size Accessibility L, where the row is 238 points high. |
| It moves with the title | Yes. While the list is held 134 points lower, title to status is 38.5 points and status to detail is 23.5 points. Both equal the values at rest. |
| The collapsed header shows only the status, once | Yes. One `banner-title`, no `banner-detail`. |
| The tone colour shows, also when collapsed | Yes, in light and dark. |
| XCUITest finds the texts | Yes, with the identifiers of decision 3. |
| A detail that arrives while the list shows | The list moves down and nothing overlaps. |
| iPhone in landscape | The title is always collapsed there. The status shows in the bar and the detail shows as the first row. |

A second spike put the change into a scratch copy of the real app, with the new tests. These runs used iOS 27.0:

| Version of the app | Result |
| --- | --- |
| The design | `testTheLargeTitleShrinksOnScroll`, `testHeaderWhileTheDesktopIsUnreachable` and `testTabsAndSplitOnIPad` pass. |
| The small header has no status | The scroll test fails: 0 statuses, not 1. |
| The small header has the status twice | The scroll test fails: 2 statuses, not 1. |
| The small header also has the detail | The scroll test fails: 1 detail, not 0. |
| The iPhone list also has the old banner | The unreachable test fails: more than one status. |
| The iPad list still has its subtitle | The iPad test fails: 2 statuses, not 1. |

The scroll test and the pull test also pass on iOS 26.3. With the change, all of `FakeDesktopTests`, `PairingTests` and `LayoutTests` pass on iOS 27.0. The provider limit test needs the desktop app, so the spike did not run it.

## Risks / Trade-offs

- [A detail that arrives while the user is scrolled down moves the visible rows down (50 points in the spike, 70 with Accessibility L)] -> Accepted. The pinned banner moves the list today too.
- [The header limits the size of the status line at very large text sizes] -> This is system behaviour for navigation bars. The detail grows without a limit.
- [During the title animation both status items may exist for a moment, and `.label` on two matches fails a UI test] -> The spike never read two. Tests read the status when the list is at rest or held. The scroll test passed in each run of the real app.

## Review bar

The checks prove:

- The status shows once, on the iPhone list and in the iPad split, while the desktop is unreachable.
- The title, the status and the detail stay together while the list is held down.
- Nothing overlaps when a limit arrives while the list shows, with a real desktop.
- The small header shows the status once and no detail. A detail of two lines shows in full while the title is large.
- The colour values are readable in light and dark. "Online" and other normal statuses are grey, and a warning and an error have their own colours.

The checks leave out these points. They are accepted risks:

- How it looks: fonts, exact spacing and animation.
- Landscape, large text sizes, and a detail longer than two lines. Only the spike covered them.
- Each status by itself. The same view draws all of them, so the checks use the connection states, one plan limit and one disk status.
- The movement frame by frame. The check compares positions while the list is held.
