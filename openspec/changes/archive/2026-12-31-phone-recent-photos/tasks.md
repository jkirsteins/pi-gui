# Tasks

## 1. Tests first

- [x] 1.1 Add `apps/ios/PiUITests/FakeDesktopTests+Attach.swift` with an extension of `FakeDesktopTests`. Make `launchOnline` in `FakeDesktopTests.swift` not private, so the extension can use it.
- [x] 1.2 Add a helper that returns the first photo of the row: the first image inside the element `recent-photos` whose label starts with "Photo, " or "Screenshot, ". It waits up to 30 seconds. Then, if the button "OK" shows inside `recent-photos` within 4 seconds, it taps it (design, "The notice of iOS"). Do not search the whole app for the label: the full picker uses the same labels.
- [x] 1.3 Write the three tests that "Scenario checks" names, as the scenarios say. See them fail. The simulator has stock photos, so the tests add none. Find attachments by the prefix "attachment-" and not "attachment-remove-". For the permission question, assert that `XCUIApplication(bundleIdentifier: "com.apple.springboard").alerts` is empty after the photo row shows and after the attachment shows. The full photo picker has the element `photos_layout`. The file picker has the navigation bar `FullDocumentManagerViewControllerNavigationBar`.

## 2. The panel

- [x] 2.1 In `AttachMenu` (`apps/ios/Pi/Views/ComposerAttachments.swift`), replace the `Menu` with a `Button` that opens a popover, as design.md says. Keep the label, the identifier, the disabled state and the three pickers.
- [x] 2.2 Put the row in the panel, with the identifier `recent-photos`, above the options.
- [x] 2.3 When the row gives a photo, close the panel, reset the selection, and pass the photo to `addPhotos`.

## 3. Proof

- [x] 3.1 Run the scenario checks, `pnpm check:ios`, and `node apps/ios/scripts/ios.mjs test` once.
- [x] 3.2 Take screenshots of the panel in the real app for the pull request: the New thread sheet, and a thread with the keyboard open.

## Scenario checks

### ios-app

#### The attach panel shows the latest photos

- One tap in the New thread sheet attaches a recent photo: `node apps/ios/scripts/ios.mjs test --only PiUITests/FakeDesktopTests/testARecentPhotoAttachesToANewThread`
  (about 4 min)
- One tap in a thread attaches a recent photo, also a second time: `node apps/ios/scripts/ios.mjs test --only PiUITests/FakeDesktopTests/testARecentPhotoAttachesInAThreadTwice`
  (about 4 min)
- Photo Library and Choose File still open their pickers: `node apps/ios/scripts/ios.mjs test --only PiUITests/FakeDesktopTests/testTheAttachOptionsOpenTheirPickers`
  (about 4 min)
