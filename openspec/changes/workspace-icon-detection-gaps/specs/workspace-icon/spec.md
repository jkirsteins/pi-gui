## MODIFIED Requirements

### Requirement: The scan is bounded

The icon scan SHALL stop after visiting 5,000 directory entries, SHALL NOT descend more than 6 folders deep, and SHALL ignore files larger than 5 MiB, returning whatever candidates it found within those limits. Elapsed time and how busy the app is SHALL NOT stop the scan or change its result.

#### Scenario: A huge folder does not stall the scan

- **WHEN** a project contains a folder with 20,000 files and a `public/favicon.png`
- **THEN** the scan finishes within 3 seconds
- **AND** it does not throw
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-scan.spec.ts -g "a huge folder does not stall the scan"`

#### Scenario: A busy app still finds the icon

- **WHEN** a project laid out like pi-gui (`apps/desktop/resources/icon.png`, plus 600 other files spread over `apps/`, `packages/` and `docs/` folders that are scanned first) is scanned, and the event loop is blocked for 2.5 seconds right after the scan starts
- **THEN** the scan resolves with `apps/desktop/resources/icon.png` as a candidate
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-scan.spec.ts -g "a busy app still finds the icon"`

#### Scenario: The depth and file size limits still hold

- **WHEN** a project contains `a/b/c/d/e/f/favicon.png`, `a/b/c/d/e/f/g/favicon.png`, a `public/favicon.png` of 5 MiB plus 1 byte, a `big.png` of 5 MiB plus 1 byte and a root `index.html` with `<link rel="icon" href="/big.png">`
- **THEN** the scan returns exactly `a/b/c/d/e/f/favicon.png`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-scan.spec.ts -g "the depth and file size limits still hold"`

### Requirement: The project icon is stored and detection runs once

The app SHALL store a copy of the chosen icon, at most 128x128 pixels for raster images, in its own user data, together with the outcome per project (icon, none found, or hidden). It SHALL detect a project's icon automatically only when no stored outcome exists, SHALL store "none found" only after a complete scan, and SHALL never write into the project folder.

#### Scenario: The icon survives a restart without a new scan

- **WHEN** a project's icon was detected, and the app is quit and started again
- **THEN** the project's folder row shows the same icon
- **AND** no scan runs for that project during startup
- **Verified by:** `pnpm --dir apps/desktop build && PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/core/workspace-icon.spec.ts -g "the icon survives a restart without a new scan"`

#### Scenario: A raster icon is stored as a small PNG

- **WHEN** a 1024x1024 PNG candidate is stored as a project's icon
- **THEN** the stored file is a PNG inside the app's user data folder whose width and height are both at most 128 pixels
- **AND** no file was created or changed inside the project folder
- **Verified by:** `pnpm --dir apps/desktop build && PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/core/workspace-icon.spec.ts -g "a raster icon is stored as a small PNG"`

#### Scenario: A project without icons is not scanned again on restart

- **WHEN** a project with no candidates was scanned, and the app is quit and started again
- **THEN** no scan runs for that project during startup
- **AND** its folder row shows no project icon
- **Verified by:** `pnpm --dir apps/desktop build && PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/core/workspace-icon.spec.ts -g "a project without icons is not scanned again on restart"`

#### Scenario: Deleting the source file keeps the stored icon

- **WHEN** a project's icon was detected and its source file is then deleted from the project folder
- **THEN** the folder row still shows the stored icon
- **Verified by:** `pnpm --dir apps/desktop build && PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/core/workspace-icon.spec.ts -g "deleting the source file keeps the stored icon"`

## ADDED Requirements

### Requirement: A scan that cannot finish is marked incomplete

When the project folder cannot be read, or reading a folder or file inside it fails with an error other than the entry being missing, not a folder, forbidden or a symlink loop, the scan SHALL still return the candidates it found and SHALL mark its result as incomplete. A scan without such an error SHALL be marked complete.

#### Scenario: An unreadable project folder makes the scan incomplete

- **WHEN** the scan runs for a project path that does not exist
- **THEN** the scan resolves with no candidates and marked incomplete
- **AND** it does not throw
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-scan.spec.ts -g "an unreadable project folder makes the scan incomplete"`

#### Scenario: A failing subfolder read makes the scan incomplete

- **WHEN** a project contains `build/icon.png` and a `docs/` folder, and the scan is given an injected directory reader that throws an error with code `EIO` when opening `docs` and reads every other folder normally
- **THEN** the scan resolves with `build/icon.png` as a candidate and marked incomplete
- **AND** with an injected reader that throws `EACCES` for `docs` instead, the scan resolves with `build/icon.png` and marked complete
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-scan.spec.ts -g "a failing subfolder read makes the scan incomplete"`

#### Scenario: A failing file lookup makes the scan incomplete

- **WHEN** a project contains `public/favicon.png` and `build/icon.png`, and the scan is given an injected file lookup that throws `EIO` for `favicon.png`
- **THEN** the scan resolves with exactly `build/icon.png` and marked incomplete
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-scan.spec.ts -g "a failing file lookup makes the scan incomplete"`

#### Scenario: A failing index.html or Contents.json read makes the scan incomplete

- **WHEN** a project contains `build/icon.png`, a root `index.html` with a valid inline SVG `rel="icon"` link, and `App/Assets.xcassets/AppIcon.appiconset/` with a `Contents.json` and a 1024x1024 PNG, and the scan is given an injected file read that throws `EIO` for `index.html`
- **THEN** the scan resolves with `build/icon.png` among its candidates, without `index.html#icon`, and marked incomplete
- **AND** when the injected read throws `EIO` for `Contents.json` instead, the scan resolves with `build/icon.png` and `index.html#icon` among its candidates and marked incomplete
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-scan.spec.ts -g "a failing index.html or Contents.json read makes the scan incomplete"`

### Requirement: An incomplete scan that found an icon is final

When an incomplete scan has candidates, the app SHALL choose and store the icon as after a complete scan. That stored icon SHALL be a final outcome: the app SHALL NOT scan the project again automatically, also after the retry delay.

#### Scenario: An icon found by an incomplete scan is kept

- **WHEN** the icon owner, with a retry delay of 500 ms and an injected directory reader that throws `EIO` for `docs`, runs detection for a project containing `build/icon.png` and `docs/`
- **THEN** after detection finishes the project is stored with an icon whose source is `build/icon.png`
- **AND** asking for detection again right away, and again after 600 ms, starts no new scan
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-owner.spec.ts -g "an icon found by an incomplete scan is kept"`

### Requirement: An incomplete scan without an icon is retried later

When an incomplete scan has no candidates, or none of its candidates can be turned into a stored icon, the app SHALL store no outcome for the project and SHALL detect it again automatically, but not before a retry delay (one minute by default) has passed. "Detect icon again" SHALL NOT wait for the delay. Only a complete scan SHALL store "none found".

#### Scenario: An incomplete scan stores nothing and is retried after the delay

- **WHEN** the icon owner, with a retry delay of 500 ms, runs detection for a project whose folder does not exist yet, and for a second project containing only a `build/icon.png` that is not a valid image plus a `docs/` folder whose read throws `EIO`
- **THEN** after detection finishes no outcome is stored for either project
- **AND** asking for detection again right away starts no new scan
- **AND** after the first folder is created with `build/icon.png` and the delay has passed, asking for detection again stores that icon
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-owner.spec.ts -g "an incomplete scan stores nothing and is retried after the delay"`

#### Scenario: An unreadable favicon stores nothing and is retried

- **WHEN** the icon owner, with a retry delay of 300 ms, runs detection for a project whose only icon is `public/favicon.png`, once with the file lookup and once with the file read of that favicon throwing `EIO`
- **THEN** in both cases no outcome is stored and no icon file is written
- **AND** after the error stops and the delay has passed, asking for detection again stores the icon
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-owner.spec.ts -g "an unreadable favicon stores nothing and is retried"`

#### Scenario: Detect icon again ignores the retry delay

- **WHEN** the icon owner, with a retry delay of 60 seconds, runs detection for a project whose folder does not exist yet, and the folder is then created with `build/icon.png`
- **THEN** asking for automatic detection right away starts no new scan
- **AND** "Detect icon again" (the owner's explicit detect call) right away starts a scan and stores that icon
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-owner.spec.ts -g "detect icon again ignores the retry delay"`

### Requirement: Old "none found" outcomes are detected once more

When the app loads icon outcomes saved in store format version 1, it SHALL drop their "none found" outcomes once, so those projects are detected again, SHALL keep their icon and hidden outcomes, and SHALL save in format version 2 from then on.

#### Scenario: Old "none found" outcomes are detected once more

- **WHEN** the saved icon file is version 1 with project A stored as "none", project B as "hidden" and project C as "icon", and A's folder contains `docs/itch/favicon-blackhole-512.png`
- **THEN** after loading and asking for detection of A, B and C, a scan runs for A only and A is stored with an icon
- **AND** B is still hidden and C keeps its icon
- **AND** the saved file is version 2
- **AND** a new owner loading that file and asking for detection of A, B and C runs no scan
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-owner.spec.ts -g "old none found outcomes are detected once more"`

### Requirement: Favicon name variants are favicons

An image file whose name without extension is `favicon`, or `favicon` followed by `-` or `_` and more characters, SHALL be a favicon candidate wherever the scan visits it. Names that only contain `icon` after another word (such as `webometer-icon`) SHALL NOT become candidates by this rule.

#### Scenario: Named favicon variants are found

- **WHEN** a project laid out like moo2-redo contains `docs/itch/favicon-blackhole-512.png`, `docs/itch/favicon-monogram-512.png`, `static/favicon_dark.png`, a 1324x222 `docs/itch/logo.png`, and `build/` and `dist/` folders with generated `index.html` files and other images
- **THEN** the scan returns exactly the two `favicon-*-512.png` files and `static/favicon_dark.png` as candidates
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-scan.spec.ts -g "named favicon variants are found"`

#### Scenario: Icons of other projects are not taken

- **WHEN** a project laid out like kirsteins.me contains only `src/img/webometer-icon.png`, `src/img/vgw-icon.png`, `src/img/wordlike-icon.png` and source files, and no `index.html`
- **THEN** the scan returns no candidates
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-scan.spec.ts -g "icons of other projects are not taken"`

### Requirement: Inline icons in index.html are candidates

The scan SHALL read icon links (`rel` token `icon` or `apple-touch-icon`) in the project's root `index.html` and `public/index.html`, in any attribute order and across lines. A `data:image/svg+xml` href (URL-encoded or base64) or a `data:image/png;base64` href whose decoded data passes the inline data check SHALL be a candidate. Its SVG SHALL be stored and served like an SVG file.

#### Scenario: An inline SVG favicon is found

- **WHEN** a project laid out like ragetetris has no icon files and a root `index.html` whose `<link>` tag puts `rel="icon"` and a URL-encoded `href="data:image/svg+xml,%3Csvg ...%3E"` on separate lines
- **THEN** the scan returns exactly one candidate, `index.html#icon`
- **AND** normalizing it yields an SVG whose content starts with `<svg`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-scan.spec.ts -g "an inline svg favicon is found"`

#### Scenario: A base64 PNG favicon is found

- **WHEN** a project's only icon is `<link rel="shortcut icon" href="data:image/png;base64,...">` in `public/index.html`, holding a valid 32x32 PNG
- **THEN** the scan returns exactly one candidate, `public/index.html#icon`
- **AND** that candidate holds exactly the PNG bytes encoded in the data URI
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-scan.spec.ts -g "a base64 png favicon is found"`

#### Scenario: A base64 SVG favicon is found

- **WHEN** a project's only icon is `<link rel="icon" href="data:image/svg+xml;base64,...">` in its root `index.html`, holding a valid base64-encoded SVG
- **THEN** the scan returns exactly one candidate, `index.html#icon`
- **AND** normalizing it yields an SVG whose content starts with `<svg`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-scan.spec.ts -g "a base64 svg favicon is found"`

#### Scenario: An inline SVG icon is shown inertly

- **WHEN** a project folder's only icon is an inline `data:image/svg+xml` link in its root `index.html` whose SVG contains a `<script>` that sets a global and an `<image href="https://example.invalid/x.png">`, and the project is added with one thread
- **THEN** within 10 seconds the folder row shows an image whose source is a `pi-workspace-icon:` URL
- **AND** the global is not set in the renderer
- **AND** no request to `example.invalid` is made
- **Verified by:** `pnpm --dir apps/desktop build && PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/core/workspace-icon.spec.ts -g "an inline svg icon is shown inertly"`

### Requirement: index.html is read the way a browser reads it

The scan SHALL read only regular files named `index.html` that are inside the project folder after resolving symlinks. Links inside comments or inside `script` or `style` text, and a tag cut off by the end of the file, SHALL be ignored. A `>` or `<!--` inside a quoted attribute value SHALL NOT end the tag or start a comment.

#### Scenario: Comments, script text and cut-off tags are ignored

- **WHEN** `index.html` files contain: an icon link with `title="Brand > icon"` before its `href` and `rel`; a commented-out icon link; a link with `title="<!--"`; link text inside a `<script>` string and a `<style>` comment; and a link tag cut off by the end of the file before `>` or inside the `href` quote
- **THEN** the links with `>` or `<!--` in a quoted attribute are candidates
- **AND** the commented-out, script, style and cut-off links give no candidates
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-scan.spec.ts -g "commented ones are not|link text inside script or style|cut off by the end of the file"`

#### Scenario: An index.html reached through a symlinked folder is not read

- **WHEN** a project's `public` is a symlink to a folder outside the project whose `index.html` has a valid inline SVG icon link
- **THEN** the scan returns no candidates
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-scan.spec.ts -g "an index.html reached through a symlinked folder is not read"`

#### Scenario: A FIFO named like an icon or index.html does not block the scan

- **WHEN** a project's `index.html` and `public/favicon.png` are FIFOs with no writer, and another project's `index.html` links `/icon.png`, which is a FIFO
- **THEN** both scans return no candidates, normalizing the favicon FIFO yields nothing, and all of it finishes within 5 seconds
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-scan.spec.ts -g "a FIFO named like an icon or index.html does not block the scan"`

### Requirement: Every inline icon declaration is its own candidate

Each inline icon link that passes the inline data check SHALL be a separate candidate, not only the first one of its kind. The n-th inline `icon` link in a file, counting every `data:` href of that kind in document order, SHALL be named `<html path>#icon` for n = 1 and `<html path>#icon-<n>` otherwise; `apple-touch-icon` links likewise use `#apple-touch-icon`. Candidates of the same rank from one file SHALL keep document order.

#### Scenario: Every inline declaration is listed in order

- **WHEN** a project's root `index.html` declares, in this order, `rel="icon"` links to a base64 PNG with valid chunks and CRCs whose image data uses the invalid row filter 5, a URL-encoded SVG cut off before `</svg>`, and a valid URL-encoded SVG, followed by a `rel="apple-touch-icon"` link to a valid base64 32x32 PNG
- **THEN** the scan returns, in order, `index.html#apple-touch-icon`, `index.html#icon` and `index.html#icon-3`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-scan.spec.ts -g "every inline declaration is listed in order"`

#### Scenario: Many inline declarations keep document order

- **WHEN** a project's root `index.html` declares eleven valid inline SVG `rel="icon"` links
- **THEN** the scan returns `index.html#icon`, then `index.html#icon-2` up to `index.html#icon-11` in that order
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-scan.spec.ts -g "same rank inline candidates keep document order"`

#### Scenario: A broken first inline icon does not hide a later one

- **WHEN** a project folder's only icons are two `rel="icon"` links in its root `index.html`: first a base64 PNG with valid chunks and CRCs whose image data uses the invalid row filter 5, then a valid base64 32x32 PNG; and the project is added with one thread
- **THEN** within 10 seconds the folder row shows the project icon
- **AND** the stored icon is a 32x32 PNG whose source is `index.html#icon-2`
- **Verified by:** `pnpm --dir apps/desktop build && PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/core/workspace-icon.spec.ts -g "a broken first inline icon does not hide a later one"`

### Requirement: Inline icon data is checked without decoding

The scan SHALL check inline data without decompressing or decoding an image: a PNG passes when it has the PNG signature, IHDR as its first chunk, every chunk complete with a correct CRC, at least one non-empty IDAT and IEND last; an SVG passes the well-formedness check. Scanning an `index.html` SHALL NOT block the app's main thread for more than 100 ms at a time.

#### Scenario: A compression bomb in index.html is listed without inflating it

- **WHEN** a project's root `index.html` has a `rel="icon"` link to a base64 PNG with correct chunks and CRCs whose IHDR says 8192x8192 pixels, 16-bit RGBA, and whose IDAT inflates to about 537 MB of zeros (the image size the header implies; about 700 KB of base64, so the `index.html` stays under its 1 MiB limit)
- **THEN** the scan returns `index.html#icon`
- **AND** while the scan runs, the longest event-loop delay measured with `perf_hooks.monitorEventLoopDelay` is under 100 ms
- **AND** the process resident memory grows by less than 100 MB
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-scan.spec.ts -g "a compression bomb in index.html is listed without inflating it"`

#### Scenario: Inline PNG data with a broken structure is not a candidate

- **WHEN** a project's root `index.html` declares, in this order, `rel="icon"` links to base64 PNGs that are otherwise valid 8x8 images but have: a wrong CRC on the IDAT chunk; no IEND chunk; an IDAT chunk of length 0 and no other IDAT; a `tEXt` chunk placed before IHDR; an IHDR width of 0; an IHDR interlace method of 2; and then a valid 8x8 PNG and a valid Adam7-interlaced 8x8 PNG
- **THEN** the scan returns exactly `index.html#icon-7` and `index.html#icon-8`
- **AND** each of the six broken PNGs alone in an `index.html` gives no candidates
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-scan.spec.ts -g "inline png data with a broken structure is not a candidate"`

### Requirement: Large SVG and HTML files are skipped

An SVG icon over 1 MiB, either as a file or decoded from a data URI, SHALL NOT be a candidate, and an `index.html` over 1 MiB SHALL NOT be read, so the text checks stay short.

#### Scenario: SVG and index.html files over 1 MiB are skipped

- **WHEN** one project has a well-formed `public/favicon.svg` of 1.5 MiB, a second has a 1.5 MiB root `index.html` whose `rel="icon"` link holds a small valid URL-encoded SVG, and a third has a small root `index.html` linking `/brand.svg`, a well-formed 1.5 MiB file
- **THEN** the scan returns no candidates for any of the three projects
- **AND** the same three projects with a 900 KiB SVG, a 900 KiB `index.html` and a 900 KiB `brand.svg` each return one candidate
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-scan.spec.ts -g "svg and index.html files over 1 MiB are skipped"`

### Requirement: Normalizing an icon does not block the app

Turning a candidate into a stored icon SHALL NOT block Electron's main process for more than 100 ms at a time. A raster image SHALL be decoded only when its PNG IHDR or JPEG frame header gives at most 1,048,576 pixels (1024x1024); a larger or unreadable header SHALL reject the image before any decoding or decompression.

#### Scenario: A 1024 pixel icon normalizes without blocking the app

- **WHEN** the app normalizes a 1024x1024 RGBA PNG of noisy pixels (between 2 and 5 MiB), a 1024x1024 JPEG at quality 100, and a `favicon.ico` whose only entry is that PNG, each through the main-process test hook that measures the longest event-loop delay with `perf_hooks.monitorEventLoopDelay`
- **THEN** each yields a PNG whose width and height are at most 128 pixels
- **AND** for each the longest event-loop delay is under 100 ms
- **Verified by:** `pnpm --dir apps/desktop build && PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/core/workspace-icon.spec.ts -g "a 1024 pixel icon normalizes without blocking the app"`

#### Scenario: An oversized image is rejected before decoding

- **WHEN** the app normalizes an 8000x8000 PNG (about 265 KB, one flat color) and a valid JPEG whose frame header was changed to 8000x8000, through the same main-process test hook
- **THEN** neither yields an icon
- **AND** for each the longest event-loop delay is under 100 ms
- **Verified by:** `pnpm --dir apps/desktop build && PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/core/workspace-icon.spec.ts -g "an oversized image is rejected before decoding"`

#### Scenario: A compression bomb is not inflated

- **WHEN** the app normalizes, through the same main-process test hook, an inline PNG whose IHDR says 16384x16384 16-bit RGBA with IDAT inflating to 2 GiB of zeros, and an inline PNG whose IHDR says 1024x1024 16-bit RGBA with IDAT inflating to the image size plus 1 GiB of zeros
- **THEN** the first yields no icon, and the second yields no icon or a PNG of at most 128x128 pixels
- **AND** for each the longest event-loop delay is under 100 ms and the main process resident memory grows by less than 100 MB
- **Verified by:** `pnpm --dir apps/desktop build && PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/core/workspace-icon.spec.ts -g "a compression bomb is not inflated"`

### Requirement: Raster icons have one decoder

PNG files, JPEG files, PNG entries of ICO files and the PNG that `sips` makes from an ICNS file SHALL all be decoded and resized by Electron's image decoder, and a decoded result larger than 128x128 pixels SHALL be rejected. The app SHALL contain no second PNG decoder and SHALL NOT decompress image data itself.

#### Scenario: ICO entries are decoded only within the pixel cap

- **WHEN** `favicon.ico` files are normalized with a recording stub decoder that returns a 16x16 PNG: one with a single 32x32 PNG entry, one with a single PNG entry whose IHDR says 2048x2048, and one with only BMP entries; and the 32x32 one again with a stub that returns a 256x256 PNG
- **THEN** the first yields a PNG of at most 128x128 pixels and the stub was called once with exactly the bytes of the PNG entry
- **AND** the 2048 and BMP-only files yield no icon and the stub was not called for them
- **AND** the stub returning 256x256 makes normalization yield no icon
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-store.spec.ts -g "ico entries are decoded only within the pixel cap"`

#### Scenario: An ICNS icon is converted by sips and then decoded

- **WHEN** on macOS an `icon.icns` made by `sips` from a 512x512 PNG is normalized with a recording stub decoder that returns a 16x16 PNG
- **THEN** it yields a PNG of at most 128x128 pixels
- **AND** the stub was called once, with PNG bytes whose IHDR says at most 256x256 pixels
- **AND** on other platforms the test is skipped, because ICNS files are not candidates there
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-store.spec.ts -g "an icns icon is converted by sips and then decoded"`

#### Scenario: No hand-written PNG decoder remains

- **WHEN** the workspace icon sources are searched for zlib inflate calls and the old PNG decoder
- **THEN** none is found
- **Verified by:** `! grep -rnE "inflate(Raw)?(Sync)?\\(|decodePng|fitWithin|encodePng" apps/desktop/electron/workspace/workspace-icons`

### Requirement: Icon files linked from index.html are candidates

For such a link with a relative or root-relative path href (query and fragment ignored), the scan SHALL resolve a relative href against the html file's folder and a root-relative href against the project folder, then `public/`. A regular image file of at most 5 MiB found there SHALL be a candidate under its project-relative path, listed once even when the file scan also finds it.

#### Scenario: A linked icon file is found once

- **WHEN** a project's root `index.html` has `<link rel="icon" href="/brand/mark.png?v=3">` and `<link rel="apple-touch-icon" href="/apple-touch-icon.png">`, and the files are `public/brand/mark.png` and `public/apple-touch-icon.png`
- **THEN** the scan returns `public/apple-touch-icon.png` and `public/brand/mark.png` as candidates, in that order
- **AND** each path appears exactly once
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-scan.spec.ts -g "a linked icon file is found once"`

#### Scenario: Relative and root-relative links resolve

- **WHEN** `public/index.html` links `img/mark.png` and the file is `public/img/mark.png`, and the root `index.html` links `/brand.png` while both `brand.png` and `public/brand.png` exist
- **THEN** the scan returns `public/img/mark.png` and `brand.png` as candidates
- **AND** not `public/brand.png` through the link
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-scan.spec.ts -g "relative and root-relative links resolve"`

### Requirement: Icon links never reach outside the project

An icon link SHALL yield nothing when its href is remote (`http:`, `https:`, `//host`), a data URI of another type or invalid content, or a path to a missing file or a file that is outside the project folder after resolving symlinks. The scan SHALL never make a network request.

#### Scenario: Remote and outside icon links are ignored

- **WHEN** a project's root `index.html` has icon links to a local HTTP server URL, a `//` URL to that server, `../outside.png` (an existing image next to the project folder), `linked/escape.png` where `linked` is a symlink to a folder outside the project, `/missing.png`, `data:image/svg+xml,not-an-svg`, `data:image/svg+xml,%E0%A4%A` (malformed URL encoding), a valid 32x32 PNG as `data:image/png,` with URL encoding instead of base64, and `data:image/gif;base64,R0lGODlhAQABAAAAACw=`
- **THEN** the scan returns no candidates
- **AND** the local HTTP server received no request
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-scan.spec.ts -g "remote and outside icon links are ignored"`

### Requirement: Declared icons rank between apple-touch icons and favicon files

A candidate from an `apple-touch-icon` link SHALL rank as an apple-touch icon. A candidate from an `icon` link SHALL rank below apple-touch and Android launcher icons and above favicon files found by name.

#### Scenario: A declared icon ranks between apple-touch icons and favicon files

- **WHEN** a project has `web/apple-touch-icon.png`, `static/favicon.png`, `assets/logo.png` and a root `index.html` with an inline SVG `rel="icon"` link
- **THEN** the scan returns, in order, `web/apple-touch-icon.png`, `index.html#icon`, `static/favicon.png`, `assets/logo.png`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-scan.spec.ts -g "a declared icon ranks between apple-touch icons and favicon files"`
