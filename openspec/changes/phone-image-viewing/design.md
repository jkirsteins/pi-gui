## Context

The phone shows only what the desktop sends through the encrypted relay. One message holds at most 65519 bytes, so an image goes in pages of about 48 KB. Today the phone asks for a page only after the last one came (`crates/pi-remote-core/src/images.rs`), and both sides refuse an image over 4 MiB. The relay closes a client that sends more than 100 messages at once or 50 a second (`apps/relay/src/limits.ts`). The app holds no logic: the Rust core decides, the app draws.

This worktree is behind `origin/jk`, which already has protocol version 17. The change uses 18. If `jk` has taken 18 by the time of the build, use the next free number everywhere.

## Goals / Non-Goals

Goals: the user's confirmed decisions 1 to 9. A 2 MB screenshot needs at least 5 times fewer waits. No limit on size.

Non-goals: see "Not in this change" in the proposal.

## Spikes

All ran on a busy Mac (load average 200 to 900), so the times are upper ends.

**Copy of a still image** (`sips`, a macOS tool, in its own process; short side at most 1320 pixels)

| Image | Original | JPEG 80 | HEIC 75 |
|---|---|---|---|
| Real desktop screenshot, 3024x1898 | 2,160,219 | 733,432 | 435,729 in 0.55 s |
| App window, 2960x1960 | 334,561 | 223,575 | 92,762 in 0.98 s |
| Phone screenshot, 1206x2622 | 3,786,505 | 463,164 | 194,300 in 0.43 s |
| Photo, 6192x4128 | 5,422,331 | 897,992 | 613,142 in 0.37 s |

- Small text stays readable at 100% crop. HEIC keeps transparency and the EXIF orientation. The same input gives the same bytes.
- `sips` reads WebP. It turns an animated WebP or PNG into its first frame, so animated files must be found before the copy.

**Waits** (a simulation, not a real network; 10 state changes a second share the link)

| 2.16 MB original, 45 pages | Today | 6 requests at once |
|---|---|---|
| Waits | 45 | 9 rounds |
| Round trip 40 ms, 100 Mbit/s | 2.0 s | 0.5 s |
| Round trip 100 ms, 50 Mbit/s | 5.0 s | 1.0 s |
| Round trip 200 ms, 8 Mbit/s | 11.9 s | 3.3 s |

- The 436 KB copy of the same screenshot takes 0.34 s at 100 ms and 50 Mbit/s, plus the time to make the copy: 5.0 s becomes about 0.9 s.
- 8 requests at once is not faster on slow links and delays state changes more (490 ms against 359 ms at 8 Mbit/s; 1323 ms against 973 ms at 3 Mbit/s).
- With at most 30 pages a second the relay's budget of 100 never fell below 71. A 30 MB GIF then takes about 20 s on a good link.

**Animated GIF on iOS** (iOS 26.3 simulator, not a device)

| File | Peak memory, one frame at a time from the file |
|---|---|
| 2.8 MB, 800x500, 150 frames | 10 MB |
| 201 MB, 1280x800, 300 frames | 13 MB |

- `CGAnimateImageAtURLWithBlock` plays GIF, animated WebP and animated PNG (checked on macOS for the last two). For a still image it returns an error and no frame.

**Large GIF in the desktop window** (Electron 37.10.3): a 201 MB GIF adds about 200 MB to the window process and nothing to main. It stays flat while it plays. The desktop already shows such files today.

**A transfer held part-way** (Electron 37.10.3, main process): the test wraps `read` on the prototype of a real `FileHandle`, so that a read of the 5,000,000-byte GIF at or after a given offset waits. A page loop stopped at 40.10%, stayed there, stopped at 80.20% after the hold moved, and then finished. For each page length from 47,000 to 49,152 bytes the two stops round to 40% and 80%, and to "2.0" and "4.0" MB. A GIF filled up with zero bytes to exactly 5,000,000 still plays (macOS).

**Not tested**: a paging SwiftUI `ScrollView` that keeps its place when pages are added in front. The simulator did not start on the busy machine. Decision 8 does not use it. The simulator scenario proves the place is kept.

## Decisions

### 1. Copies are made by `sips`, per phone, in memory

New `apps/desktop/electron/remote/phone-image-copy.ts`. It turns a source (file path, or attachment bytes) into `{ total, read(offset, room) }`:

1. Check the type and signature as today.
2. Return the original when the phone is below version 18, the platform is not macOS, the original fits one page (a copy saves no wait), or it is animated. Animated means: a GIF; a WebP whose `VP8X` flags have bit `0x02`; a PNG with an `acTL` chunk before `IDAT`. Walk the PNG chunk headers with small ranged reads.
3. Read the size with `/usr/bin/sips -g pixelWidth -g pixelHeight`. Run `/usr/bin/sips -s format heic -s formatOptions 75`, with `--resampleWidth 1320` when the width is the short side and over 1320, or `--resampleHeight 1320` when the height is. Use `execFile` with a 10 second limit, write to a new temporary folder, read the result and delete the folder. An attachment is first written to that folder.
4. Return the original when the copy fails or is not smaller.

Keep the last 8 copies in memory per `PhoneView`, under path, modification time and size, or thread, entry, index and byte count. A copy is made at the first request, also when that request has an offset above 0. An original is read page by page from its file and never held whole.

`nativeImage` was not chosen: it blocks the main process and cannot write HEIC. JPEG is 1.5 to 2.5 times larger. The 1320 pixels are the native width of the largest iPhone.

### 2. The phone asks for several pages; the desktop paces them

- Phone: ask for page 0 alone. Its length is the page length. Then keep up to 6 requests unanswered. Pages must come in order; a page of another length that is not the last one fails the image. Below version 18 the limit is 1. Uploads still stop new image requests.
- The desktop must give all pages of an image the same length. So compute the room with a 10-digit `offset` and `total`.
- Desktop: one queue per `PhoneView` for all image answers. Prepare the copy before the request joins the queue, so a slow copy holds up no other image. The queue reads and sends one page at a time, and a bucket of 32 pages, refilled at 30 a second, paces it. Everything else goes out past the queue. That leaves 20 messages a second of the relay's 50.
- `offset` and `total` stay 32-bit numbers. An image of 4 GiB or more gets `image_missing`.

A push from the desktop without requests was not chosen: the phone could not slow it down.

### 3. A large image is an empty page

At offset 0, without `large` and with more than `MAX_IMAGE_BYTES` to send, the desktop answers `image_page` with empty data and the total. The size counts the copy. `ImageStateView` gets `Held { bytes }`. `LoadLargeImage { key }` asks again with `large: true`.

The core has two places for a transfer: one for a large image and one for all others. The large one sends no new request while the other place is busy or its queue is not empty. Its pages in flight are still taken.

### 4. Pieces go to a file at once

`ImageOperation` becomes `{ key, offset, total, bytes }`. The core sends each page on and keeps only counts. So a 200 MB GIF is never whole in memory, and progress needs no new view of the whole thread for each page. Diagrams and composer images are one piece.

After a snapshot on version 18 the core asks from the bytes it has, with a new attempt, alone; then it goes on with 6. Another `total` starts again from 0. A file that changed in between and kept its exact size would show a broken picture. That is accepted.

`apps/ios/Pi/Shell/ImageFiles.swift` holds one file per key in a folder under the temporary directory. A piece at offset 0 empties the file; one at any other offset is appended. It publishes progress per key, so that only the placeholder of that image redraws. After the last piece it opens the picture from the file. `NSCache` stays; a picture it drops is read from the file again, not from the desktop. Thread images go when the thread changes, everything goes at start; icons and composer images stay as they are today. An image iOS cannot decode is reported with the new event `ImageBroken { key }`, which makes the state failed; the app's `broken` set goes.

### 5. One rule for paths, in `pi-client-core`

`crates/pi-client-core/src/image_paths.rs` has the rule of the `inline-images` spec, and `local_image` and `display_source` move there from `markdown.rs`. `crates/pi-client-wasm` binds it and `apps/desktop/contracts/client-core.ts` exports it. Each side walks its own markdown tree and gives the rule one text node, inline code or link target at a time. `pulldown_cmark` splits a text at `_` and similar characters, so join neighbouring text of one style first. Two sources are the same image when their decoded paths are equal.

- Phone: `markdown.rs` adds `BlockView::Image` blocks with a new field `named`. `render` gets a flag; only entries and question sections set it.
- Window: a remark plugin in `apps/desktop/src/features/conversation/path-images.ts` adds an image node after the block, inside the list item for a list. `MessageMarkdown` gets a `pathImages` prop, set for assistant messages, user messages and `QuestionContent`. The plugin runs only when the text has an image extension. It runs next to `remarkWorkspaceFileLines` and never changes text or links. The image is hidden until it loads and removed when it fails. It adds no text, so transcript annotations keep their anchors.

User messages and question contexts are included: on the phone they use the same function, and on the desktop it is one prop. Other markdown (intent, summaries, board, custom messages) stays as it is: the desktop would refuse those files to the phone.

Works with an older desktop too: it already sends any image file that the text names.

### 6. The viewer's list and place live in the core

New `crates/pi-remote-core/src/viewer.rs`; `ThreadView` gets `viewer: Option<ViewerView>` with `images` (each `id`, `key`, `name`), `current` and `loading_older`. The `id` is the entry index and the key, because one file can be named in two messages. Events: `OpenImage { entry, key }`, `ShowImage { id }` (after a swipe), `CloseViewer`.

- The current image and its two neighbours go to the front of the queue. A held image stays held until the tap.
- Older entries: reuse `load_older`. Check again after each page.
- Closed question cards load their text only when unfolded today. The viewer asks for the missing texts one at a time, so many cards cannot use up the relay's budget.
- Images in the intent and in design approvals have no entry. They do not open, as today.

### 7. The app draws state only

`ImagePlaceholder` is the one placeholder view, for the transcript and for the viewer. It draws `ProgressView(value:)` in the linear style and the text "2.0 of 5.0 MB", or the size ("5.0 MB") and "Tap to load". 1 MB is 1000000 bytes, always with one decimal. Before the first page there is a spinner, because the total is not known.

Names for tests: `image-<key>` keeps its identifier; its value is `loading`, `held`, `loaded` or `failed`. Today it hides its children from accessibility. While it loads or is held, it uses `.accessibilityElement(children: .contain)`, so that the bar `image-progress` and the text `image-progress-text` can be found inside it. The bar keeps the accessibility value that the system makes from the drawn value; do not set one, because the test would then not see the bar itself. The test reads the number from that value. The viewer is `image-viewer`, its picture `viewer-image` with the file name as label, its button `Close`. The placeholder has the same names inside `image-viewer`.

`AnimatedImage.swift` plays from the file with `CGAnimateImageAtURLWithBlock` while it is on screen, and shows one frame when `accessibilityPlayAnimatedImages` is false. Use it for a file with more than one frame.

### 8. The viewer uses UIKit pages

`ImageViewer.swift` is a `fullScreenCover` with a `UIPageViewController` whose pages are `UIScrollView`s. It asks for the page before or after a given image by `id`, so images added in front cannot move the place. `UIPageViewController` remembers that there was no neighbour, so set the current page again, without animation, when a neighbour changes; wait for the end of a running swipe first.

## Risks / Trade-offs

- **A copy costs up to a second on a busy Mac** before the first byte. Repeat runs took 0.3 to 0.6 s. The large images still arrive much sooner than today. The 334 KB app window (7 pages) does not always: today it takes about 0.3 s at a 40 ms round trip and 0.8 s at 100 ms, and its copy alone took 0.3 to 1.0 s. On a slow link the copy wins, because it is 3.6 times smaller. An image that fits one page skips the copy.
- **A phone cannot see a screenshot's original pixels.** The user chose this. The desktop shows them.
- **Large images use disk on the phone** until the thread closes. iOS may also clear the folder; the app then asks again.
- **Images leave a trace on the phone's disk.** Today they are only in memory. The folder is temporary, is not in backups and is emptied at each start. `docs/remote-threat-model.md` gets a line.
- **An image that its path names shows without a placeholder first**, so the text below moves when it comes. The other way, each missing file would leave a flash of an empty box.

## Review bar

What the checks prove:

- The two sides agree on version 18, and older versions keep the old rules (protocol, phone view at 17, core at 2).
- Copies are smaller, right-sized and keep orientation and transparency; animated files are unchanged.
- 9 waits instead of 45 for a 2.16 MB image, in order, paced, without holding up a state change.
- Images above 4 MB wait, load on a tap, and read only the bytes they need, up to 3 GiB.
- The path rule, and its use on both sides.
- The viewer's order, place, skipping and loading, in the core; one run through the real app and desktop.
- The bar and its text on the screen, at 40% in the transcript, and at 40% and then 80% in the viewer. The transfer is held at these points, so no timing decides the result.
- GIF memory in the simulator.

What they leave out, as accepted risks:

- Real networks. Times are simulated. Try one 2 MB screenshot on a real phone over mobile data before release.
- Memory on a real iPhone.
- "Tap to load" inside the viewer. It is the same view with the same action as in the transcript, where the run checks it.
- The look and motion of the bar, the viewer and the zoom. Look at screenshots in light and dark, in portrait and landscape.
- The system setting for animated images, the 10 second limit of `sips`, the 4 GiB edge, and a file that changes during a transfer.
- Windows and Linux desktops send originals; only the copy scenario checks that, and only where it runs.

## Migration

None. Older phones and desktops use version 17 or lower with each other.

## Size

The change has 18 scenarios, more than 12. The recommendation is to keep one change:

- All parts edit the same few files, above all `TranscriptImage.swift`, `images.rs` and `view.rs`. Separate changes would edit and review them again.
- The viewer needs the first part: progress, held images and images in files.
- 3 of the 18 scenarios are existing ones whose text changes, and 1 more only changes a version number.

The cost is a large review. The user can choose two slices instead. Each one is useful alone, and they go in this order:

1. **Fast and large images**: task groups 1 to 4. Copies, several pages at once, progress, tap to load, playing GIFs. 12 scenarios.
2. **Full screen and paths**: task groups 5 and 6. Images for paths in text on both sides, and the viewer. 6 scenarios. The simulator scenario goes here, so slice 1 has no run through the real app and desktop unless it gets a short one of its own.
