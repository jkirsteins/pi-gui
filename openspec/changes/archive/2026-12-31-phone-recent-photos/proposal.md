# Proposal

## Why

The user often sends a picture they just took, such as a screenshot, from the phone. Today they tap +, open Photo Library, wait for the full picker, find the photo and confirm. The user asked for "some "quick pick" options from the latest photo library", shown "on top of the existing options".

## What Changes

- Tapping + opens a small panel. A row of the latest photos is at the top. Photo Library, Take Photo and Choose File are below it.
- One tap on a photo in the row attaches it and closes the panel.
- The app does not ask for access to the photo library. The row is Apple's own picker, and the app gets only the photo that the user taps.
- Both + buttons get the panel: in the New thread sheet and in the message box of a thread.

Not changing: the three options, and how photos are converted, uploaded, shown as thumbnails and removed.

Out of scope: picking several photos in the row, a row with only screenshots, and any change to the Rust core, the protocol or the desktop app.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `ios-app`: the + button opens a panel with the latest photos above the three options.

## Impact

- `apps/ios/Pi/Views/ComposerAttachments.swift`: `AttachMenu`. Its two callers do not change.
- `apps/ios/PiUITests`: three new UI tests that use the fake desktop.
