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

## Review fix round 1

Review of PR #304 at `8470ea66b`. The designer checked each finding against the code at that head. Spikes are in the scratch folder, under `fix1` (pacing), `fix2` (paths) and `fix3` (sips). Accepted: 1, 3, 4, 5, 6, 7, 8. Refuted: 2. No scenario changes. Every fix gets a regression test, and every scenario's text and `Verified by` command stay as they are.

### Finding 1: `sips` opens the path again (accepted, rule 4)

Evidence: `outgoingImage` in `phone-images.ts` checks the signature on an open handle. `phoneCopy` then passes `filePath` to `PhoneImageCopies.get`, and `heicCopy` runs `sips` on that path. A file replaced between the two steps is not the file that was checked. `fix3`: `sips` turns a TIFF (`MM.*`) into a HEIC without complaint. The phone is meant to get only PNG, JPEG, GIF and WebP files.

Fix: `sips` reads only a private copy of the bytes that were checked, made through the same handle, and that copy is checked again.

- `phone-image-copy.ts`: `PhoneImageCopies.get(key: string, source: FileHandle | Buffer, size: number)` and `heicCopy(source: FileHandle | Buffer)`. `FileHandle` is the type from `node:fs/promises`.
- In `heicCopy`, the input is always `path.join(folder, "source")`. A `Buffer` is written there with `writeFile`, as now. A `FileHandle` is copied there with `await pipeline(source.createReadStream({ start: 0, autoClose: false }), createWriteStream(input, { flags: "wx" }))`, with `pipeline` from `node:stream/promises`.
- Then, before the first `sips` run, open `input` and read its first 12 bytes. Call `sniffImageType` from `../conversation/local-images`. Throw `new Error("the copy source is not a still image")` when it returns nothing or when `isAnimated(type, read)` is true, where `read` reads from that new handle. Close the handle. The existing catch in `get` turns the throw into `undefined`, so the original goes page by page, and `readImagePage` checks each page's signature as today.
- `phone-images.ts`: the file branch passes `handle` instead of `filePath` to `phoneCopy`. Change the type of `phoneCopy`'s `source` parameter to `FileHandle | Buffer`. The handle stays open until the copy is done, because `withImageFile` awaits `phoneCopy`.

Test: in `apps/desktop/tests/unit/phone-image-copy.spec.ts`, add `a copy is made from the file that was checked, and only while it is an image`. It is skipped where the platform is not `darwin`.
1. Make `a.png`, 3000 by 2000, and open a handle to it. Make a 200 by 100 TIFF with `sips -s format tiff` and `rename` it over `a.png`. Call `get("k1", handle, size)`. Expect a HEIC of 1980 by 1320, checked with `sips -g pixelWidth -g pixelHeight` on the bytes written to a temporary file.
2. Make `c.png`, also 3000 by 2000, and open a handle to it. Overwrite `c.png` in place with the TIFF's bytes, using `writeFile`, which keeps the inode. Call `get("k2", handle, size)`. Expect `undefined`.

It fails before the fix: the old code ran `sips` on the path, so step 1 gives 200 by 100, and step 2 gives a HEIC of the TIFF.

### Finding 2: queued answers after a thread switch (refuted)

The finding names rule 4, but the phone gets nothing it may not get.
- Every answer is checked against the open thread's projection when its request arrives (`imageAnswer`: `transcript.thread !== thread` gives no answer).
- The phone may subscribe to any thread at any time. So any image that thread T names, the phone may fetch by opening T again. A page of T's image that goes out after a switch gives the phone no new access.
- The base branch already works this way. On `origin/jk`, `phone-view.ts` line 286 resolves `imageMessage(this.lastProjection, ...)` without waiting and sends the result when it is ready, after checking only `this.disposed`.
- What remains is a few stale pages after a switch: at most 6 per image in flight, paced at 30 a second, and the phone drops them, because `forget_images` starts a new attempt count. That costs bandwidth, not security. It is closest to rule 2, but it names no material consequence.

### Finding 3: a slow read lets 33 pages out at once (accepted, rule 1)

Evidence: the reviewer's `pacing/check.mjs` prints `33 pages sent (cap 32)` and exits 1. `drain` takes the token before `await answer()`. While the read waits, the bucket fills to 32, so 32 more go out at the moment the slow page goes. `fix1/fixed.mjs` is the same check with the fix below: 32 pages, exit 0.

Fix: read the answer first, then take the token and send.
- Move `PhoneImageQueue` unchanged from `phone-view.ts` to a new file `apps/desktop/electron/remote/phone-image-queue.ts`, and export it and its constants. `phone-view.ts` imports it.
- Add `private ready: Message | undefined`. `drain` loops while `ready !== undefined || answers.length > 0`, and the queue is not disposed. When `ready` is empty, it shifts the next answer and awaits it into `ready`. A thrown answer is logged and the loop goes on. Then it fills the bucket from the clock, as now. If fewer than 1 token is left, it sets the timer, as now, and returns. `ready` stays for the next run. Otherwise it takes 1 token, clears `ready` and sends the message.
- `dispose` also clears `ready`.

Test: in `apps/desktop/tests/unit/phone-images.spec.ts`, add `a page read that waits lets no more than 32 pages out at once`. It builds a `PhoneImageQueue` with a controlled clock and 40 answers for one image, numbered 0 to 39. The first answer waits on a promise. Flush, set the clock to 2000 ms, release the promise, and flush again. Expect exactly answers 0 to 31 sent, in order. Then set the clock to 3000 ms and fire the timer. Expect at most 30 more, in order. It fails before the fix with 33 at 2000 ms, as the reviewer's check shows.

### Finding 4: a file that became shorter fails after a reconnect (accepted, rule 2)

Evidence:
- After a snapshot on version 18, `restart_image` calls `retry_transfer(slot, false)`. The new attempt asks from `received`.
- `imageAnswer` refuses `offset >= outgoing.total` with `image_missing`, and `on_image_missing` fails the image for good.
- Trigger: an agent writes a smaller file at the same path while the phone is offline, as with a screenshot taken again. A new copy is made too, because its key holds the size and modification time.
- Consequence: the image shows as failed until the thread is opened again. Before this change every snapshot restarted from 0, so this is a regression of the resume.

Fix, in the core only, because the core already knows that this request is a resume:
- In `on_image_missing` in `crates/pi-remote-core/src/images.rs`, after the check that the offset is `received`, add a case. If the transfer's `page` is `None` and `received > 0`, the first request of a resumed attempt was refused. Call `self.retry_transfer(slot, true)` and return `self.request_pages(slot)`.
- That request asks for offset 0 under a new attempt. If that request also gets `image_missing`, `received` is 0, so the image fails as before. The shell's first piece at offset 0 empties its file, as Decision 4 says.

Test: in `crates/pi-remote-core/tests/images.rs`, add `a_resumed_image_that_became_shorter_starts_again`.
1. On a version 18 session, the desktop answers the first two pages of a 300000-byte file. The connection is lost, and a new snapshot arrives.
2. The core asks from the offset after those pages. The desktop answers `image_missing` for that offset and attempt.
3. Expect one new request at offset 0 with a new attempt. The desktop answers one 20000-byte page with `total` 20000.
4. Expect the image ready, and the last image effect with offset 0 and total 20000.

It fails before the fix: the image is failed after step 2, and no request follows.

### Finding 5: an APNG with over 1000 chunks before `acTL` (accepted, rule 2)

Evidence: `isAnimated` in `phone-image-copy.ts` returns `false` after `MAX_PNG_CHUNKS` chunks without seeing `acTL` or `IDAT`. Such a file is valid PNG. Animated originals must go unchanged, and a still copy drops the animation. The cap itself stays, so a file of many tiny chunks cannot cause millions of reads.

Fix: when the loop reaches the cap, return `true`, so the original goes. Write the reason in a comment: "Not known after 1000 chunks: the original goes."

Test: in `apps/desktop/tests/unit/phone-image-copy.spec.ts`, add `a PNG with acTL after more than 1000 chunks counts as animated`. It builds the bytes in memory: the PNG signature, an `IHDR` chunk, 1001 `tEXt` chunks of 4 data bytes, an `acTL` chunk and an `IDAT` chunk. The CRCs may be zero, because `isAnimated` does not read them. Expect `isAnimated("image/png", read)` to be `true`. It fails before the fix, which returns `false`.

### Finding 6: a Windows file URL and its drive path are two images (accepted, rule 1)

Evidence: the reviewer's `paths/check` exits 101. `decoded_path("file:///C:/shots/step.png")` is `/C:/shots/step.png`, but the drive path `C:/shots/step.png` decodes to itself.

Fix, in `decoded_path` in `crates/pi-client-core/src/image_paths.rs`: after `display_source`, if the path is a drive path with one leading `/` or none (a letter, then `:`, then `/` or `\`), drop that `/` and turn every `\` into `/`. Every other path stays as it is. `fix2/check` covers it: `file:///C:/shots/step.png` against `C:/shots/step.png` and against `C:\shots\step.png`, and `C:/a%20b.png` against `file:///C:/a b.png`, give no second image. `/tmp/a%20b.png`, `file:///tmp/x.png` and `/C/x.png` decode as before. The desktop window uses the same function through `crates/pi-client-wasm`, so it gets the fix too. The viewer's `file_name` still finds the last part.

Test: in `crates/pi-client-core/tests/image_paths.rs`, add `a_windows_file_url_and_its_drive_path_are_one_image`, with the three pairs and three paths above. It fails before the fix on the first pair.

### Finding 7: a failed image stays on screen after a cancelled swipe (accepted, rule 2)

Evidence:
- In `ImageViewer.swift`, `Coordinator.apply` stores the new viewer in `last` and returns while `swiping`.
- When the swipe is cancelled, `didFinishAnimating` sends nothing and `reset` sets the shown page again. That page is the failed image, which is no longer in `images`, so it has no neighbours.
- The next update with the same viewer stops at `viewer != last`. The viewer shows a placeholder that never loads, and the user cannot swipe. Only Close helps.
- Trigger: the shown image fails while the user's finger is on the screen.

Fix: decide the page after a swipe from the core's place, in a small type that a test can reach.
- Add `apps/ios/Pi/Views/ViewerPageSync.swift`, with `struct ViewerPageSync` and `enum ViewerPageStep: Equatable { case none, show(String), reset }`. It holds `last: ViewerView?`, `swiping: Bool` and `around: [String?]`, and the neighbour logic now in `Coordinator`. It has these methods:
  - `mutating func apply(_ viewer: ViewerView, shown: String?) -> ViewerPageStep`, with the same rules as today's `apply`.
  - `mutating func swipeBegan()`.
  - `mutating func swipeEnded(completed: Bool, shown: String?) -> ViewerPageStep`. It sets `swiping` to false. When `completed` is false, `last` exists and `shown != last.current`, it returns `.show(last.current)`. Otherwise it returns `.reset`.
  - `mutating func shown(_ id: String)`, which records `around`.
  - `func neighbour(of id: String, by step: Int) -> String?`.
- `Coordinator` keeps the UIKit calls and the `showImage` event only. It turns `.show(id)` into `setViewControllers` without animation, and `.reset` into today's `reset`. It runs the step of `swipeEnded` in the existing `Task` after the callback, and only if no new swipe has begun.
- Add `Pi/Views/ViewerPageSync.swift` to the `PiUITests` sources in `apps/ios/project.yml`.

Test: `apps/ios/PiUITests/ViewerPageSyncTests.swift`, `testACancelledSwipeShowsTheCoresPlaceAfterTheShownImageFailed`:
1. Apply a viewer with images `a`, `b` and `c` and current `a`, with `shown` nil. Expect `.show("a")`, then call `shown("a")`.
2. Call `swipeBegan()`. Apply a viewer with images `b` and `c` and current `b`, with `shown` `a`. Expect `.none`.
3. Call `swipeEnded(completed: false, shown: "a")`. Expect `.show("b")`.

A second test, `testACompletedSwipeKeepsItsPage`, uses the same first step. It begins a swipe, then calls `swipeEnded(completed: true, shown: "b")` while `last.current` is still `a`. Expect `.reset`, because the `showImage` event is on its way. Today's logic gives `.reset` for the first test, so it fails there.

### Finding 8: a section dropped by a snapshot is never asked again (accepted, rule 2)

Evidence:
- `Mirror::apply_snapshot` runs `self.sections.retain(|_, s| s.blocks.is_some())`, so a section still loading is dropped.
- `Viewer.asked` still holds its key, and `missing_section` skips every key in `asked`. So the viewer never asks for that section again while it is open, and the images in it stay out of the list.

Fix: remove `asked`. The mirror already records what was asked. `request_section` inserts a section that is loading, and `missing_section` skips keys in `mirror.sections` and returns nothing while a section is loading. So without `asked`, the core asks for each section once, and asks again only after a snapshot dropped it.
- In `crates/pi-remote-core/src/viewer.rs`, delete the field and its use in `open_image` and `refresh_viewer`. Drop the `asked` parameter of `missing_section`.

Test: in `crates/pi-remote-core/tests/viewer.rs`, add `a_section_a_snapshot_dropped_is_asked_again`.
1. Open the viewer on an image next to a closed question record whose one section is not loaded. Expect a `section_request`.
2. Before any answer, a new snapshot with the same entries arrives. Expect a second `section_request` for that section.
3. Answer it with a text that names `/tmp/r.png`. Expect `r.png` in the viewer's list.

It fails before the fix: no second request is sent after step 2.

## Review fix round 2

Review of PR #304 at `ea13542bb`. All three findings are on lines that round 1 changed. All three are accepted. Each fix is small and gets a regression test. No scenario changes, and every `Verified by` command stays. Spikes are in the scratch folder under `fix4`.

### Finding A: copying the file into the temp folder has no time limit (accepted, rule 2)

Evidence: `writeCheckedSource` in `phone-image-copy.ts` streams the whole file with `pipeline` before the first `sips` run. Only the two `execFile` calls have the 10 second `timeout`. Decision 1 says the original goes when making the copy takes over 10 seconds. A file on a slow mounted volume, or one whose reads stall, keeps `imageAnswer` waiting with no limit, and no page of the original goes out.

Fix:
- Give `PhoneImageCopies` a constructor parameter `constructor(private readonly timeoutMs = TIMEOUT_MS)`. Pass it to `heicCopy(source, timeoutMs)`, which uses it for both `sips` runs and passes it to `writeCheckedSource(input, source, timeoutMs)`.
- In `writeCheckedSource`, for a `FileHandle`:
  - Create an `AbortController`, and start `setTimeout(() => stop.abort(new Error("the copy source took too long")), timeoutMs)`.
  - Pass `{ signal: stop.signal }` as the last argument of `pipeline`.
  - Call `clearTimeout` in a `finally`.
  - Do not use `AbortSignal.timeout`. Its timer does not keep the process alive, so a test process can exit before it fires (spike `fix4/abort.mjs`).
- The abort rejects the pipeline. The existing catch in `get` then gives `undefined`, so the original goes in ranged pages.
- The read stream has `autoClose: false`, so the abort leaves the handle open, and `withImageFile` closes it as now. Spike: a stream that never ends was aborted after 209 ms with a 200 ms limit, and the stream was destroyed.

Test: in `apps/desktop/tests/unit/phone-image-copy.spec.ts`, add `a copy whose source does not finish in time gives the original`. It runs on every platform, because the step before `sips` does not depend on it.
- Use `new PhoneImageCopies(200)`.
- The source is `{ createReadStream: () => new Readable({ read() {} }) } as unknown as FileHandle`.
- Race `get("k", source, 1_000_000)` against a 3 second timer. Expect `undefined` from `get` before the timer.

It fails before the fix: `get` never settles, so the timer wins.

### Finding B: a POSIX path `/C:/...` is read as a Windows drive path (accepted, rule 1)

Evidence: the reviewer's `posix-paths` exits 101. Since round 1, `drive_form` drops the leading `/` of every path. On macOS and Linux, `/C:/shots/step.png` is a real absolute path. It is a different file from the source `C:/shots/step.png`, but the two dedupe as one image.

Fix: drop the leading `/` only when the source was a `file://` URL, as in `file:///C:/...`. That is the case that finding 6 was about. A raw path keeps its `/`. In `crates/pi-client-core/src/image_paths.rs`:
- `decoded_path` keeps whether `file_url_rest(src)` matched, as `url: bool`.
- It calls `drive_form(display_source(path), url)`.
- `drive_form` strips the `/` only when `url` is true. It still turns `\` into `/` for a drive path.

Spike `fix4/check`: the three pairs of finding 6 still dedupe. `C:/shots/step.png` embedded and `/C:/shots/step.png` named gives `["/C:/shots/step.png"]`. `/C:/x.png`, `/tmp/a%20b.png` and `file:///tmp/x.png` decode as `/C:/x.png`, `/tmp/a b.png` and `/tmp/x.png`. A `file:///C:/...` URL on a POSIX desktop still dedupes with `C:/...`. The rule cannot know the desktop's platform, and that case needs a folder named `C:`.

Test: in `crates/pi-client-core/tests/image_paths.rs`, add `a_posix_path_that_looks_like_a_drive_stays_its_own_image`. It holds the reviewer's case, and asserts `decoded_path("/C:/x.png") == "/C:/x.png"`. It fails before the fix with `[]`. The test of finding 6 must still pass.

### Finding C: a swipe that lands on an image that failed stays there (accepted, rule 2)

Evidence:
1. The user swipes from `a` towards `b`, and `b` fails before the swipe ends.
2. `apply` stores the list without `b` and returns `.none`, because a swipe is running.
3. The swipe completes on `b`. `showImage(b)` is ignored by the core, because `b` is not in its list.
4. `swipeEnded(completed: true, shown: "b")` returns `.reset`, which sets `b` again with no neighbours.
5. The core's viewer does not change, so nothing moves the page. The user sees a placeholder that never loads, with nothing to swipe to.

Fix: in `swipeEnded` in `apps/ios/Pi/Views/ViewerPageSync.swift`, show the core's place in one more case.
- The shown page is no longer in `last.images`, whether the swipe completed or not.
- So the condition becomes: `last` exists, `shown != last.current`, and either `!completed` or `last.images` has no image with the id `shown`. Then return `.show(last.current)`. Otherwise return `.reset`.
- `Coordinator` does not change.

Test: in `apps/ios/PiUITests/ViewerPageSyncTests.swift`, add `testASwipeThatLandsOnAFailedImageShowsTheCoresPlace`:
1. Apply a viewer with images `a`, `b` and `c` and current `a`, with `shown` nil. Expect `.show("a")`, then call `shown("a")`.
2. Call `swipeBegan()`. Apply a viewer with images `a` and `c` and current `a`, with `shown` `a`. Expect `.none`.
3. Call `swipeEnded(completed: true, shown: "b")`. Expect `.show("a")`.

It fails before the fix with `.reset`. The two round 1 tests must still pass. In `testACompletedSwipeKeepsItsPage`, `b` is still in the list, so it gives `.reset`.
