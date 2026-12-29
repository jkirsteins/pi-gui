## Why

Images on the phone are slow, small and stuck. The phone waits one network round trip for every 48 KB, so a 2 MB screenshot needs 45 waits. The user cannot tap an image to see it full screen or swipe to the next one. An image over 4 MB never shows. An image that an agent names only by its path shows as plain text, on the phone and on the desktop.

## What Changes

- **Phone-sized copies.** The desktop sends the phone a HEIC copy of a still image, at most 1320 pixels on its short side. A real 2.16 MB desktop screenshot becomes 436 KB. GIFs, animated WebP and animated PNG files go unchanged, so they play. So does an image whose copy would not be smaller, and every image on a desktop that is not a Mac.
- **No wait per piece.** The phone asks for up to 6 pages at once. The desktop paces its answers, so state changes and commands still get through and the relay's limit is not reached.
- **A progress bar** on the placeholder, in the transcript and in the full-screen viewer.
- **No size limit.** An image of at most 4 MB to send loads by itself. A larger one shows its size and "Tap to load". The phone keeps images in files, so a large GIF does not fill its memory.
- **A full-screen viewer on the phone.** Tap an image to open it, pinch to zoom, swipe through every image of the thread, and close. Older parts of the thread load by themselves as the user nears them.
- **Images for paths in text.** A full path to an image, in an assistant message, a user message or a question's context, shows the image below its paragraph, on the phone and on the desktop. The path text stays. When the file cannot be shown, only the text shows.
- **Protocol version 18**, for the copies, the several-page requests and the large images. An older phone or an older desktop works as it does today.

Not in this change: stepping through the whole thread in the desktop viewer; original full-size stills on the phone; relative, `~` or bare file names; paths in fenced code; images that tools return, on the phone; attaching images from the phone; saving or sharing an image from the viewer; swiping down to close the viewer; cancelling a large download.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `remote-protocol`: version 18, and the `large` field of `image_request`.
- `desktop-remote-api`: phone-sized copies, large images held until asked for, and paced pages in order; the old rules stay for older phones.
- `remote-client-core`: several pages at once, images handed to the app in pieces, held images, image blocks for paths in text, and the viewer's list, place and loading.
- `inline-images`: one rule for which paths in text show an image, and how the desktop shows them.
- `ios-app`: progress, large GIFs played from files, tap to load, and the full-screen viewer.

## Impact

- Protocol: `crates/pi-remote-protocol` (`lib.rs`, `envelope.rs`, `README.md`, generated types).
- Shared core: new `crates/pi-client-core/src/image_paths.rs`, its binding in `crates/pi-client-wasm`, and `apps/desktop/contracts/client-core.ts`.
- Phone core: `crates/pi-remote-core/src/images.rs`, `markdown.rs`, `view.rs`, `app.rs`, `effects.rs`, new `viewer.rs`.
- Desktop main: `apps/desktop/electron/remote/phone-images.ts`, `phone-view.ts`, new `phone-image-copy.ts`.
- Desktop window: `message-markdown.tsx`, new `path-images.ts`, `timeline-item.tsx`, `question-content.tsx`, `main.css`.
- iOS: `CoreShell.swift`, `TranscriptImage.swift`, `ReplyView.swift`, `MessageView.swift`, `QuestionView.swift`, `ThreadScreen.swift`, new `ImageFiles.swift`, `AnimatedImage.swift`, `ImageViewer.swift`.
- `docs/remote-threat-model.md`: the phone keeps the open thread's images in temporary files.
- No new dependency.
