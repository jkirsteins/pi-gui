# Design

## Context

`AttachMenu` in `apps/ios/Pi/Views/ComposerAttachments.swift` is the + button of both the New thread sheet and the composer. It is a SwiftUI `Menu` with two or three text buttons. A system menu cannot hold photos, so a panel must replace it. `addPhotos` already turns a `PhotosPickerItem` into an attachment.

## Goals / Non-Goals

**Goals:** a row of the latest photos above the options, one tap to attach, no permission question, one change for both places.

**Non-Goals:** several photos in the row, a row with only screenshots, our own thumbnails, icons for the options, any change outside `apps/ios`.

## Decisions

### 1. The row is Apple's photo picker in compact style

```swift
PhotosPicker(selection: $recent, matching: .images) { EmptyView() }
    .photosPickerStyle(.compact)
    .photosPickerDisabledCapabilities([.search, .collectionNavigation, .stagingArea, .selectionActions])
    .photosPickerAccessoryVisibility(.hidden)
    .frame(height: 100)
```

`recent` is one optional `PhotosPickerItem`. With one item, a tap gives the photo at once. There is no confirm button. The row runs outside the app, so the app gets only the photo that the user taps.

Our own row with `PHPhotoLibrary` needs a permission question and more code. The user did not choose it.

### 2. The panel is a popover

The + button sets `panel = true`. The panel is `.popover(isPresented: $panel)` on the button. Its content is 320 points wide and has `.presentationCompactAdaptation(.popover)`, so it stays a popover on the iPhone. The options are plain text buttons, at least 44 points high.

The popover opens next to the + button, like the menu today, and the keyboard stays open. A sheet covers the bottom of the screen and closes the keyboard. In the trial app, the options also did not open their pickers after the sheet closed. The cause was not studied, because the popover works.

### 3. Close the panel and open the picker in the same step

An option sets `panel = false` and its own flag, for example `choosingPhotos = true`, in the same action. The three picker modifiers stay on the button, outside the popover. No delay and no `onDisappear` step is needed.

When `recent` gets a photo, the view sets `panel = false` and `recent = nil`, and starts the existing `addPhotos` in a `Task`. The load goes on after the panel closes. The reset makes a second tap on the same photo work.

### 4. The notice of iOS

The first time the row shows, iOS puts its own notice over it: "Private Access to Photos. Your photo library is shown here, but "Pi" can only access the items you select." The user taps OK once. Until then, a tap on a photo does nothing. It is not a permission question, and the app cannot turn it off with the options that the trial used. The full picker has its own copy of this notice.

A test run removes the app first, so the notice shows again in each run. The tests must tap OK when it shows.

## Trial results

The trial app is outside the worktree. It ran on an iPhone 18 Pro simulator with iOS 27.0 and an iPhone 17 simulator with iOS 26.3. Its UI tests did the taps. The camera was a plain full screen cover, because a simulator has no camera.

| Question | Result |
| --- | --- |
| 1. The row shows the latest photos with no permission question | Yes. A photo added with `simctl addmedia` is first in the row. The app has no photo library usage text, and no system alert shows. |
| 2. One tap gives the photo, and the load survives the close | Yes. The panel closed and the app got all 3462 bytes of the added file. |
| 3. The same photo again after the panel opens again | Yes. |
| 4. The options open after the panel closes | Yes with the popover, for the library, the file picker and the stand-in for the camera. Three rounds in a row passed with the keyboard open. No with the sheet. |
| 5. Inside a sheet, and with the keyboard open | Yes with the popover. The keyboard stays open. |
| 6. A UI test can see and tap the photos | Yes. The photos are images with labels such as "Photo, <date>" inside our identifier. A new simulator has stock photos, so the tests need no `addmedia`. |
| iOS 26.3, the oldest iOS the app supports is 26.0 | The popover passes in both places, on a new simulator with only stock photos. |
| The notice of iOS | Shows once per install and stays away after OK, also after a new launch. Closing the copy in the full picker does not count for the row. |

## Risks / Trade-offs

- [Apple controls the look of the row, and its labels and identifiers in the accessibility tree can change with iOS] -> The tests use our own identifier for the row, and few labels of Apple.
- [The first use needs one extra tap on OK] -> Accepted. It shows once per install.
- [iOS can show a small "Photos" privacy badge on the row for a moment. The trial saw it once] -> Accepted. It is part of iOS.
- [The row takes a moment to load, and shows "Loading..." until then] -> Accepted. The options work at once.

## Review bar

The checks prove, in the real app on an iPhone simulator with the fake desktop:

- The row shows above the options, and one tap attaches the photo and closes the panel, in both places.
- The same photo can be attached twice, and the panel works with the keyboard open.
- No permission question shows.
- Photo Library and Choose File open their pickers.

The checks leave out these points. They are accepted risks:

- Take Photo. A simulator has no camera. The trial covered only a stand-in.
- That the first photo is the newest one, that the row has no videos, and sideways scrolling. This is the work of Apple's picker. The trial proved the order.
- How it looks, animation, landscape, iPad, and large text sizes.
- Picks in the full picker and in the file picker. This code does not change.
