# Tasks

## 1. iPad: one status

- [x] 1.1 In `GlassTests.testTabsAndSplitOnIPad`, after "Select a thread" shows for the first time and before the test opens Settings, assert that `app.otherElements["banner"]` exists and that exactly one static text of the app has a label that starts with "Connecting" or "Reconnecting". See it fail.
- [x] 1.2 In `RootView.split`, remove `.navigationSubtitle(shownBanner.title)`.

## 2. iPhone: status and detail in the header

- [x] 2.1 Move `savedWaiting(of:)` from `PairingTests.swift` to `Support.swift`, so `GlassTests` can use it. In `forgetPairingAfterTest`, also launch with an empty `PI_TEST_WAITING_MESSAGES`, so no waiting message stays for the next test.
- [x] 2.2 Rewrite `GlassTests.testHeaderWhileTheDesktopIsUnreachable` as the scenario "The iPhone list shows the status and its detail once, and both move with the title" says. Set `PI_TEST_WAITING_MESSAGES` before `launchUnreachable`. For the pull, press at the middle of the list, drag 300 points down and hold for 5 seconds. Read the three positions with a repeating `Timer` in the common run loop mode while the press runs. Pass when one reading has the title at least 60 points lower and both distances within 2 points of the values at rest. See it fail.
- [x] 2.3 In `banner-contrast.test.mjs`, add the test "the list status colours are readable". It reads the colour of each of the four tones from `ListStatus.swift`, asserts what the scenario says, and compares them with `Theme.Palette.sidebar`. See it fail.
- [x] 2.4 Add `warningInk` and `errorInk` to `Theme.Palette`, and `ListStatusText` in the new file `apps/ios/Pi/Views/ListStatus.swift` (design, decision 2). It has the identifier `banner-title`.
- [x] 2.5 Give `ThreadListView` an optional `detail: String?`. When it is set, draw it as the first row: font `bannerDetail`, colour `mutedStrong`, identifier `banner-detail`, insets top 0, leading and trailing `Space.lg`, bottom `Space.sm`, no separator, clear background.
- [x] 2.6 In `RootView.stack`, pass `detail: shownBanner.detail`, replace `.navigationSubtitle` with the two toolbar items (font `bannerDetail` for `.largeSubtitle`, `meta` for `.subtitle`), and turn `listBanner` into `listSeams` without `BannerBar`. Delete `listShowsBanner`.

- [x] 2.7 In `fake_desktop.rs`, send one `LimitLine` in `limits`: tone `Error`, title "Disk almost full: 8.0 GB free", detail "Running threads were stopped. Nothing new starts until 12 GB is free. Free up space on your Mac.". In `FakeDesktopTests.launchOnline`, wait for this title and not for "Online", and add the parameter `seams: Bool = true`.
- [x] 2.8 Extend `FakeDesktopTests.testTheLargeTitleShrinksOnScroll` as the scenario "The small header shows only the status" says. Launch with `seams: false`, because the test controls sit between the status and the detail. Count the status and the detail with `app.staticTexts.matching(...)` on the label, before and after the scroll. "Directly under" is a gap from 0 to 16 points. "More than one line" is a height of more than 2 times the status height. Also count the status in the navigation bar after the scroll. See it fail before 2.6.
- [x] 2.9 Take the title "Threads" with `.firstMatch` in the three tests that read its frame: `testTheLargeTitleShrinksOnScroll`, `testHeaderWhileTheDesktopIsUnreachable` and `testShowsProviderLimit` (design, decision 3). Never use `.firstMatch` for a "shows once" check. The other tests that use this navigation bar need no change: `LayoutTests`, `testTabsWhileTheDesktopIsUnreachable` and `testARowPausesAndResumes` read only the bar, and `DesktopE2ETests+Glass` and `waitForStatus` only ask if a status text exists.

## 3. A limit that arrives while the list shows

- [x] 3.1 In `DesktopE2ETests.testShowsProviderLimit`, after the detail shows and before the test opens Alpha, assert that the bottom edge of each element is at or above the top edge of the next one, within 3 points: the "Threads" title, `banner-title`, `banner-detail`, the row of Alpha.

## 4. Proof

- [x] 4.1 Run all scenario checks below, `node --test apps/ios/scripts/*.test.mjs`, `pnpm check:ios` and `node apps/ios/scripts/ios.mjs test`.
- [x] 4.2 Take screenshots of the real app for the pull request: iPhone list with a warning in light and dark, the collapsed header, and the iPad split.

## Scenario checks

### ios-app

#### The thread list shows the status once

- The iPhone list shows the status and its detail once, and both move with the title: `node apps/ios/scripts/ios.mjs test --only PiUITests/GlassTests/testHeaderWhileTheDesktopIsUnreachable`
- The small header shows only the status: `node apps/ios/scripts/ios.mjs test --only PiUITests/FakeDesktopTests/testTheLargeTitleShrinksOnScroll`
- The iPad split shows the status once, in the banner on the right: `node apps/ios/scripts/ios.mjs test --ipad --only PiUITests/GlassTests/testTabsAndSplitOnIPad`
- The status colours are readable in light and dark: `node --test --test-name-pattern "the list status colours are readable" apps/ios/scripts/banner-contrast.test.mjs`

### provider-limit-status

#### The phone banner shows the limit lines

- The core banner shows limit lines while online: `node scripts/check-cargo-test.mjs pi-remote-core limits limit_lines_show_in_the_banner_while_online`
- The banner detail is readable in light and dark: `node --test --test-name-pattern "the banner detail is readable" apps/ios/scripts/banner-contrast.test.mjs`
- A paired simulator shows the limit and clears it: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/production/ios-app.spec.ts -g "the simulator app shows a provider limit in its banner and clears it"`

## Review fix round 1

Both fixes change tests only. No app code, scenario or check command changes. The fixes and the mutations below ran in a scratch clone of `f40d0e3b6`. All of them gave the result that is written here.

- [x] R1.1 (BLOCKING, rule 3) The colour check does not see two equal colour values, or a status text that does not use the mapped colour. In `apps/ios/scripts/banner-contrast.test.mjs`, change the test "the list status colours are readable" in two places.

  Directly after the line `const source = ...`, add:

  ```js
  assert.deepEqual(
    source.match(/\.foregroundStyle\([^\n]*/g),
    [".foregroundStyle(color)"],
    "the status text uses the mapped colour",
  );
  ```

  Replace the line `assert.equal(new Set([colors.good, colors.warning, colors.error]).size, 3);` with:

  ```js
  for (const mode of ["light", "dark"]) {
    const values = [colors.good, colors.warning, colors.error].map((name) =>
      palette(name)[mode].toLowerCase(),
    );
    assert.equal(new Set(values).size, 3, `the ${mode} colours differ: ${values.join(", ")}`);
  }
  ```

  Prove it with three mutations, one at a time. Undo each one. The test passes with each of them before this fix, and must fail after it:
  - In `Theme.swift`, give `errorInk` both values of `warningInk`. The message starts with "the light colours differ".
  - In `Theme.swift`, give `errorInk` only the dark value of `warningInk`. The message starts with "the dark colours differ".
  - In `ListStatus.swift`, replace `.foregroundStyle(color)` with `.foregroundStyle(Theme.Palette.mutedStrong)`. The message is "the status text uses the mapped colour".

- [x] R1.2 (BLOCKING, rule 3) The scroll test does not see a detail that lost its end. In `testTheLargeTitleShrinksOnScroll` of `apps/ios/PiUITests/FakeDesktopTests.swift`, add this directly after the assertion "large: the detail shows once". Keep the prefix query `details`, because it counts duplicates:

  ```swift
  XCTAssertEqual(
      app.staticTexts["banner-detail"].label,
      "Running threads were stopped. Nothing new starts until 12 GB is free. Free up space on your Mac.",
      "large: the whole detail shows")
  ```

  Prove it with one mutation, and undo it. In `ThreadListView.swift`, replace `Text(verbatim: detail)` with `Text(verbatim: detail.replacingOccurrences(of: " Free up space on your Mac.", with: ""))`. The test must fail with "large: the whole detail shows".

- [x] R1.3 Run the scenario checks "The status colours are readable in light and dark" and "The small header shows only the status", then `pnpm check:ios` and `pnpm format:check`. Commit with this plan and push.
