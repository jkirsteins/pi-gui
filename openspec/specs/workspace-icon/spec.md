# workspace-icon Specification

## Purpose

Gives each project in the sidebar its own recognizable icon, found automatically from the icon the project already ships (an app icon, build icon, favicon or logo), so projects can be told apart at a glance.

In these requirements, a "project" is a top-level workspace (not a linked worktree), and a "candidate" is an image file inside the project folder that the scan recognizes as a possible project icon.

## Requirements

### Requirement: The scan finds icons in known project locations

The icon scan SHALL recognize as candidates the image files at known icon locations inside the project folder: Xcode AppIcon sets, Electron and Tauri build icons, Android launcher icons, web favicons and apple-touch icons, and files named like `logo` or `icon` in common asset folders. It SHALL skip ignored and dependency folders such as `node_modules`, `.git`, `build` output and `Pods`.

#### Scenario: An iOS AppIcon set is found

- **WHEN** a project contains `App/Assets.xcassets/AppIcon.appiconset/` with a `Contents.json` listing a 1024x1024 PNG and smaller PNGs
- **THEN** the scan returns the 1024x1024 PNG as a candidate
- **AND** no other file from that AppIcon set is returned
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-scan.spec.ts -g "an iOS AppIcon set is found"`

#### Scenario: Electron and web icons are found

- **WHEN** a project contains `build/icon.png` and `public/favicon.svg`
- **THEN** the scan returns both files as candidates
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-scan.spec.ts -g "electron and web icons are found"`

#### Scenario: Tauri, Android, apple-touch and logo icons are found

- **WHEN** a project contains `src-tauri/icons/icon.png`, `android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png`, `web/apple-touch-icon.png` and `assets/logo.png`
- **THEN** the scan returns all four files as candidates
- **AND** the Tauri icon is ranked above the apple-touch icon, which is ranked above the logo
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-scan.spec.ts -g "tauri, android, apple-touch and logo icons are found"`

#### Scenario: Dependency folders are skipped

- **WHEN** a project's only image named `icon.png` is at `node_modules/some-lib/icon.png`
- **THEN** the scan returns no candidates
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-scan.spec.ts -g "dependency folders are skipped"`

### Requirement: The scan is bounded

The icon scan SHALL stop after visiting 5,000 directory entries, SHALL NOT descend more than 6 folders deep, and SHALL ignore files larger than 5 MiB, returning whatever candidates it found within those limits. Elapsed time SHALL NOT stop the scan or change its result: the scan uses no clock.

#### Scenario: A huge folder does not stall the scan

- **WHEN** a project contains a folder `bulk/` with 20,000 files and a `public/favicon.png`, and the scan is given a directory opener that counts every entry it yields
- **THEN** the scan resolves without throwing
- **AND** the counted entries are at most 5,000
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-scan.spec.ts -g "a huge folder does not stall the scan"`

#### Scenario: The depth and file size limits still hold

- **WHEN** a project contains `a/b/c/d/e/f/favicon.png`, `a/b/c/d/e/f/g/favicon.png`, a `public/favicon.png` of 5 MiB plus 1 byte, a `big.png` of 5 MiB plus 1 byte and a root `index.html` with `<link rel="icon" href="/big.png">`
- **THEN** the scan returns exactly `a/b/c/d/e/f/favicon.png`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-scan.spec.ts -g "the depth and file size limits still hold"`

#### Scenario: The scan has no clock

- **WHEN** the scan source is searched for clock reads, timers and a time limit option
- **THEN** none is found
- **Verified by:** `! grep -nE "Date\.now|performance\.now|setTimeout|setInterval|maxMilliseconds" apps/desktop/electron/workspace/workspace-icons/scan.ts`

### Requirement: One candidate is chosen as the project icon

With exactly one candidate, it SHALL be the project icon. With several, the app SHALL send only the candidate paths and the project name to the thread-title model (same selection and fallback rules, no image content) and use its pick; with no usable model, an invalid pick, or a failed request, it SHALL use the highest-ranked candidate.

#### Scenario: A single candidate is used without a model request

- **WHEN** a project has exactly one candidate
- **THEN** that candidate becomes the project icon
- **AND** no model request is sent
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-scan.spec.ts -g "a single candidate is used without a model request"`

#### Scenario: The model picks among several candidates

- **WHEN** a project has the candidates `public/favicon.ico`, `ios/App/Assets.xcassets/AppIcon.appiconset/icon-1024.png` and `docs/logo.png`, and the model answers with `ios/App/Assets.xcassets/AppIcon.appiconset/icon-1024.png`
- **THEN** that AppIcon file becomes the project icon
- **AND** the model request contained the three candidate paths and no image data
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-scan.spec.ts -g "the model picks among several candidates"`

#### Scenario: An invalid model answer falls back to ranking

- **WHEN** a project has several candidates and the model answers with a path that is not one of them
- **THEN** the highest-ranked candidate becomes the project icon
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-scan.spec.ts -g "an invalid model answer falls back to ranking"`

#### Scenario: Without a usable model the ranking decides

- **WHEN** a project has several candidates and no title model is usable
- **THEN** the highest-ranked candidate becomes the project icon
- **AND** no model request is sent
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-scan.spec.ts -g "without a usable model the ranking decides"`

### Requirement: The folder row shows the project icon before its name

When a project has a stored icon, its sidebar folder row SHALL show the icon at 16x16 CSS pixels immediately before the project name, both when the folder is expanded and when it is collapsed, and in both workspace grouping and the plain project list. A project without a stored icon SHALL look as it does without this feature.

#### Scenario: A detected icon appears before the name

- **WHEN** a project folder containing only `build/icon.png` is added and has one thread, and its detection has finished
- **THEN** its folder row shows an image directly left of the project name
- **AND** that image is 16x16 CSS pixels
- **AND** the image is still shown after collapsing the folder
- **Verified by:** `pnpm --dir apps/desktop build && PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/core/workspace-icon.spec.ts -g "a detected icon appears before the name"`

#### Scenario: A project without icons is unchanged

- **WHEN** a project folder with no candidates is added and has one thread
- **THEN** its folder row shows no project icon image
- **AND** its chevron and folder icon behave as before
- **Verified by:** `pnpm --dir apps/desktop build && PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/core/workspace-icon.spec.ts -g "a project without icons is unchanged"`

### Requirement: The project's empty page shows the project icon

When a project with a stored icon is selected and has no thread open, its empty page SHALL show the icon at 48x48 CSS pixels directly above the project name heading. A project without a stored icon, or with its icon hidden, SHALL show the empty page as it does without this feature.

#### Scenario: The empty page shows the icon above the name

- **WHEN** a project with a detected icon is selected and no thread is open
- **THEN** the empty page shows an image that is 48x48 CSS pixels
- **AND** its bottom edge is above the top edge of the project name heading and within 24px of it
- **Verified by:** `pnpm --dir apps/desktop build && PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/core/workspace-icon.spec.ts -g "the empty page shows the icon above the name"`

#### Scenario: The empty page of a project without an icon is unchanged

- **WHEN** a project with no candidates is selected and no thread is open
- **THEN** the empty page shows the project name heading and no project icon image
- **Verified by:** `pnpm --dir apps/desktop build && PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/core/workspace-icon.spec.ts -g "the empty page of a project without an icon is unchanged"`

### Requirement: Worktree threads use their project's icon

A linked worktree SHALL NOT get its own detection; wherever the sidebar shows a project icon for a worktree's threads, it SHALL use the icon of the worktree's root project.

#### Scenario: A worktree thread sits under its project's icon

- **WHEN** a project with a detected icon has a thread in a linked worktree
- **THEN** the folder row holding that thread shows the root project's icon
- **AND** no detection runs for the worktree path
- **Verified by:** `pnpm --dir apps/desktop build && PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/core/workspace-icon.spec.ts -g "a worktree thread sits under its project's icon"`

### Requirement: The user can hide or re-detect the icon

The project menu SHALL offer "Hide icon" when the project shows an icon and "Detect icon again" always. Hide icon SHALL remove the icon from the row and keep it hidden across restarts. Detect icon again SHALL run a fresh scan and choice, replace the stored outcome and show the result; when it finds no usable icon, the project SHALL show no icon.

#### Scenario: Hiding the icon persists

- **WHEN** the user chooses "Hide icon" for a project showing an icon, and then restarts the app
- **THEN** the folder row shows no project icon before and after the restart
- **Verified by:** `pnpm --dir apps/desktop build && PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/core/workspace-icon.spec.ts -g "hiding the icon persists"`

#### Scenario: Detecting again picks up a new icon

- **WHEN** a project had no candidates, the user then adds `public/favicon.png` to it and chooses "Detect icon again", and that detection has finished
- **THEN** the folder row shows the new icon
- **Verified by:** `pnpm --dir apps/desktop build && PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/core/workspace-icon.spec.ts -g "detecting again picks up a new icon"`

#### Scenario: Detecting again with no icon left shows no icon

- **WHEN** the icon owner has stored an icon from a project's `build/icon.png`, the file is deleted, and "Detect icon again" (the owner's explicit detect call) runs
- **THEN** the owner gives no icon URL for the project
- **AND** the saved file has no entry for the project and the icons folder no longer holds its old icon file
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-owner.spec.ts -g "detecting again with no icon left shows no icon"`

### Requirement: Icon content cannot run code

An SVG icon SHALL be shown only as an image, so scripts, event handlers and external references inside it never run or load. The renderer SHALL receive icon files only through an app-owned URL that serves stored icons, never a path into the project folder.

#### Scenario: A scripted SVG is shown inertly

- **WHEN** a project's only candidate is `public/favicon.svg` containing a `<script>` that sets a global and an `<image href="https://example.invalid/x.png">`
- **THEN** the folder row shows the icon
- **AND** the global is not set in the renderer
- **AND** no request to `example.invalid` is made
- **Verified by:** `pnpm --dir apps/desktop build && PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/core/workspace-icon.spec.ts -g "a scripted SVG is shown inertly"`

### Requirement: The project icon is stored and only an icon or hidden outcome is final

The app SHALL store a copy of the chosen icon, at most 128x128 pixels for raster images, in its own user data, with the outcome per project: icon or hidden. Both are final: the app SHALL NOT detect that project again automatically. A project with neither SHALL be detected automatically once per app start, in the background, one project at a time. When no usable icon is found, nothing SHALL be stored. The app SHALL never write into the project folder.

#### Scenario: The icon survives a restart without a new scan

- **WHEN** a project's icon was detected, and the app is quit and started again
- **THEN** the project's folder row shows the same icon
- **AND** no scan runs for that project during startup
- **Verified by:** `pnpm --dir apps/desktop build && PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/core/workspace-icon.spec.ts -g "the icon survives a restart without a new scan"`

#### Scenario: A raster icon is stored as a small PNG

- **WHEN** three projects are detected whose only icon is, in turn, a 1024x1024 PNG, a 1024x1024 JPEG, and a `favicon.ico` with one 1024x1024 PNG entry
- **THEN** each stored file is a PNG inside the app's user data folder whose width and height are both at most 128 pixels
- **AND** no file was created or changed inside any project folder
- **Verified by:** `pnpm --dir apps/desktop build && PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/core/workspace-icon.spec.ts -g "a raster icon is stored as a small PNG"`

#### Scenario: A project without icons is scanned again at the next start

- **WHEN** a project with no candidates was scanned, and the app is quit and started again
- **THEN** a scan runs for that project after startup
- **AND** its folder row shows no project icon
- **Verified by:** `pnpm --dir apps/desktop build && PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/core/workspace-icon.spec.ts -g "a project without icons is scanned again at the next start"`

#### Scenario: Deleting the source file keeps the stored icon

- **WHEN** a project's icon was detected and its source file is then deleted from the project folder
- **THEN** the folder row still shows the stored icon
- **Verified by:** `pnpm --dir apps/desktop build && PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/core/workspace-icon.spec.ts -g "deleting the source file keeps the stored icon"`

#### Scenario: Projects without an icon are scanned once per start

- **WHEN** the saved icon file is version 1 with project A stored as "none" (written by an earlier build), B as "hidden" and C as "icon", project D has no entry, A and D contain no icons, and the icon owner loads it and is asked twice to detect A, B, C and D
- **THEN** exactly one scan runs for A and one for D, and none for B or C
- **AND** the saved file is version 1, has no entry for A or D, and B and C are unchanged
- **AND** a new owner loading the same user data (the next start) and asked to detect A, B, C and D scans A and D again, once each
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-owner.spec.ts -g "projects without an icon are scanned once per start"`

#### Scenario: An unreadable candidate is skipped

- **WHEN** the icon owner detects a project with `build/icon.png` and `public/favicon.png`, with an injected file read that throws `EIO` for `build/icon.png`
- **THEN** the stored icon's source is `public/favicon.png`
- **AND** for a second project whose only candidate's read throws `EIO`, nothing is stored and the owner's icons folder holds no file for it
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-owner.spec.ts -g "an unreadable candidate is skipped"`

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

The scan SHALL read icon links (`rel` token `icon` or `apple-touch-icon`) in the project's root `index.html` and `public/index.html`. A `data:image/svg+xml` href (URL-encoded or base64) whose decoded text contains `<svg`, or a non-empty `data:image/png;base64` href, SHALL be a candidate, within the size limits. An SVG from a data URI SHALL be stored and served like an SVG file.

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

- **WHEN** a project folder's only icon is an inline `data:image/svg+xml` link in its root `index.html` whose SVG contains a `<script>` that sets a global and an `<image href="https://example.invalid/x.png">`, the project is added with one thread, and its detection has finished
- **THEN** the folder row shows an image whose source is a `pi-workspace-icon:` URL
- **AND** the global is not set in the renderer
- **AND** no request to `example.invalid` is made
- **Verified by:** `pnpm --dir apps/desktop build && PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/core/workspace-icon.spec.ts -g "an inline svg icon is shown inertly"`

### Requirement: The scan only finds candidates

The scan SHALL NOT decode, decompress or validate image data, and the app SHALL contain no PNG structure checker and no SVG well-formedness checker. Whether a candidate is usable SHALL be decided only when it is normalized, and the owner SHALL move on to the next candidate when normalization fails. A stored icon that fails to load SHALL leave the row looking like a row without an icon.

#### Scenario: Inline data is not judged by the scan

- **WHEN** a project's root `index.html` declares, in this order, `rel="icon"` links to a base64 PNG with a wrong IDAT CRC and a chunk after IEND, a URL-encoded `<svg xmlns="http://www.w3.org/2000/svg"><g>` without closing tags, a URL-encoded `<p>no image</p>`, and an empty `data:image/png;base64,`
- **THEN** the scan returns exactly `index.html#icon` and `index.html#icon-2`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-scan.spec.ts -g "inline data is not judged by the scan"`

#### Scenario: A broken SVG is stored and the row falls back

- **WHEN** a project whose only candidate is `public/favicon.svg` containing `<svg><g>` without closing tags, and a second project with no candidates, are added with one thread each, and detection has settled (the `workspaceIconsSettled` hook)
- **THEN** the first project's stored outcome is an icon whose stored file is that SVG
- **AND** after its folder row reports the icon load error (`data-project-icon="failed"` on the row), the row contains no project icon image
- **AND** the left edge of its project name equals the left edge of the second project's name
- **Verified by:** `pnpm --dir apps/desktop build && PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/core/workspace-icon.spec.ts -g "a broken svg is stored and the row falls back"`

#### Scenario: No image checker or decompression remains

- **WHEN** the workspace icon sources are searched for zlib, inflate and the deleted checkers, and the scan source for any decoder
- **THEN** none is found
- **Verified by:** `! grep -rnE "zlib|inflate|isPngStructureValid|isWellFormedSvg" apps/desktop/electron/workspace/workspace-icons && ! grep -nE "nativeImage|decodeRaster|normalize" apps/desktop/electron/workspace/workspace-icons/scan.ts`

### Requirement: index.html is read the way a browser reads it

Links inside comments or inside `script` or `style` text, and a tag cut off by the end of the file, SHALL be ignored. A `>` or `<!--` inside a quoted attribute value SHALL NOT end the tag or start a comment. Only a regular file SHALL be read as `index.html` or as a linked icon; a FIFO or other special file SHALL be passed over without waiting on it.

#### Scenario: Comments, script text and cut-off tags are ignored

- **WHEN** `index.html` files contain: an icon link with `title="Brand > icon"` before its `href` and `rel`; a commented-out icon link; a link with `title="<!--"`; link text inside a `<script>` string and a `<style>` comment; and a link tag cut off by the end of the file before `>` or inside the `href` quote
- **THEN** the links with `>` or `<!--` in a quoted attribute are candidates
- **AND** the commented-out, script, style and cut-off links give no candidates
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-scan.spec.ts -g "commented ones are not|link text inside script or style|cut off by the end of the file"`

#### Scenario: A FIFO named like an icon or index.html does not block the scan

- **WHEN** a project's `index.html` and `public/favicon.png` are FIFOs with no writer, and another project's `index.html` links `/icon.png`, which is a FIFO
- **THEN** both scans resolve with no candidates
- **AND** normalizing the favicon FIFO resolves with no icon
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-scan.spec.ts -g "a FIFO named like an icon or index.html does not block the scan"`

### Requirement: Every inline icon declaration is its own candidate

Each inline icon link that is a candidate SHALL be a separate candidate. The n-th inline `icon` link in a file, counting every `data:` href of that kind in document order, SHALL be named `<html path>#icon` for n = 1 and `<html path>#icon-<n>` otherwise; `apple-touch-icon` links likewise use `#apple-touch-icon`. Candidates of the same rank from one file SHALL keep document order.

#### Scenario: Every inline declaration is listed in order

- **WHEN** a project's root `index.html` declares, in this order, `rel="icon"` links to `data:image/gif;base64,R0lGODlhAQABAAAAACw=`, a valid URL-encoded SVG and another valid URL-encoded SVG, followed by a `rel="apple-touch-icon"` link to a valid base64 32x32 PNG
- **THEN** the scan returns, in order, `index.html#apple-touch-icon`, `index.html#icon-2` and `index.html#icon-3`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-scan.spec.ts -g "every inline declaration is listed in order"`

#### Scenario: Many inline declarations keep document order

- **WHEN** a project's root `index.html` declares eleven valid inline SVG `rel="icon"` links
- **THEN** the scan returns `index.html#icon`, then `index.html#icon-2` up to `index.html#icon-11` in that order
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-scan.spec.ts -g "same rank inline candidates keep document order"`

#### Scenario: A broken first inline icon does not hide a later one

- **WHEN** a project folder's only icons are two `rel="icon"` links in its root `index.html`: first a base64 PNG with valid chunks and CRCs whose image data uses the invalid row filter 5, then a valid base64 32x32 PNG; the project is added with one thread, and its detection has finished
- **THEN** the folder row shows the project icon
- **AND** the stored icon is a 32x32 PNG whose source is `index.html#icon-2`
- **Verified by:** `pnpm --dir apps/desktop build && PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/core/workspace-icon.spec.ts -g "a broken first inline icon does not hide a later one"`

### Requirement: Large SVG and HTML files are skipped

An SVG over 1 MiB, whether found by name, linked from `index.html` or decoded from a data URI, SHALL NOT be a candidate, and an `index.html` over 1 MiB SHALL NOT be read.

#### Scenario: SVG and index.html files over 1 MiB are skipped

- **WHEN** one project has a `public/favicon.svg` of 1.5 MiB, a second has a 1.5 MiB root `index.html` whose `rel="icon"` link holds a small valid URL-encoded SVG, and a third has a small root `index.html` linking `/brand.svg`, a 1.5 MiB SVG file
- **THEN** the scan returns no candidates for any of the three projects
- **AND** the same three projects with a 900 KiB SVG, a 900 KiB `index.html` and a 900 KiB `brand.svg` each return one candidate
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-scan.spec.ts -g "svg and index.html files over 1 MiB are skipped"`

### Requirement: Icon files linked from index.html are candidates

For an icon link with a relative or root-relative path href (query and fragment ignored), the scan SHALL resolve a relative href against the html file's folder and a root-relative href against the project folder, then `public/`. A regular image file found there within the size limits SHALL be a candidate under its project-relative path, listed once even when the file scan also finds it.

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

An icon link SHALL yield nothing when its href is remote (`http:`, `https:`, `//host`), a data URI of another type or without usable content, or a path to a missing file or a file outside the project folder. The scan SHALL never make a network request.

#### Scenario: Remote and outside icon links are ignored

- **WHEN** a project's root `index.html` has icon links to a local HTTP server URL, a `//` URL to that server, `../outside.png` (an existing image next to the project folder), `linked/escape.png` where `linked` is a symlink to a folder outside the project, `/missing.png`, `data:image/svg+xml,not-an-svg`, `data:image/svg+xml,%E0%A4%A` (malformed URL encoding), a valid 32x32 PNG as `data:image/png,` with URL encoding instead of base64, and `data:image/gif;base64,R0lGODlhAQABAAAAACw=`
- **THEN** the scan returns no candidates
- **AND** the local HTTP server received no request
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-scan.spec.ts -g "remote and outside icon links are ignored"`

### Requirement: Symlinks are refused

An icon file, a file linked from `index.html`, and an `index.html` SHALL count only when no part of its path inside the project is a symlink: its real path SHALL equal the project folder's real path joined with its project-relative path. A project folder that is itself reached through a symlink SHALL still be scanned.

#### Scenario: Symlinked icons, linked files and index.html are refused

- **WHEN** a project contains `public/favicon.png` as a symlink to the in-project file `art/fav.png`, a root `index.html` linking `/brand.svg`, which is a symlink to the in-project file `brand.txt` holding a valid SVG, and `public/index.html` as a symlink to the in-project file `site/page.html` holding a valid inline SVG icon link
- **THEN** the scan returns no candidates
- **AND** a second project with a real `public/favicon.png`, scanned through a symlink to its folder, returns `public/favicon.png`
- **AND** AppIcon images and a `Contents.json` that are symlinks to files outside the project give no candidates
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-scan.spec.ts -g "symlinked icons, linked files and index.html are refused|symlinked AppIcon images and Contents.json"`

#### Scenario: An index.html reached through a symlinked folder is not read

- **WHEN** a project's `public` is a symlink to a folder outside the project whose `index.html` has a valid inline SVG icon link
- **THEN** the scan returns no candidates
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-scan.spec.ts -g "an index.html reached through a symlinked folder is not read"`

### Requirement: Declared icons rank between apple-touch icons and favicon files

A candidate from an `apple-touch-icon` link SHALL rank as an apple-touch icon. A candidate from an `icon` link SHALL rank below apple-touch and Android launcher icons and above favicon files found by name.

#### Scenario: A declared icon ranks between apple-touch icons and favicon files

- **WHEN** a project has `web/apple-touch-icon.png`, `static/favicon.png`, `assets/logo.png` and a root `index.html` with an inline SVG `rel="icon"` link
- **THEN** the scan returns, in order, `web/apple-touch-icon.png`, `index.html#icon`, `static/favicon.png`, `assets/logo.png`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-scan.spec.ts -g "a declared icon ranks between apple-touch icons and favicon files"`

### Requirement: Raster images are decoded only within the pixel cap

A raster image SHALL be passed to the decoder only when its PNG IHDR, its JPEG frame header, or for an ICO the IHDR of its largest PNG entry, gives at most 1,048,576 pixels (1024x1024). Otherwise, or without such a header, it SHALL be rejected without decoding. A decoded result larger than 128x128 pixels SHALL be rejected.

#### Scenario: Large images are rejected before decoding

- **WHEN** images are normalized with a recording stub decoder that returns a 16x16 PNG: a PNG whose IHDR says 8000x8000, a JPEG whose frame header says 8000x8000, a PNG whose IHDR says 16384x16384 16-bit RGBA with IDAT inflating to 2 GiB, a 1025x1024 PNG, and a 1024x1024 PNG
- **THEN** only the 1024x1024 PNG yields an icon
- **AND** the stub was called exactly once, with the 1024x1024 PNG's bytes
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-store.spec.ts -g "large images are rejected before decoding"`

#### Scenario: ICO entries are decoded only within the pixel cap

- **WHEN** `favicon.ico` files are normalized with a recording stub decoder that returns a 16x16 PNG: one with a single 32x32 PNG entry, one with a single PNG entry whose IHDR says 2048x2048, and one with only BMP entries; and the 32x32 one again with a stub that returns a 256x256 PNG
- **THEN** the first yields a PNG of at most 128x128 pixels and the stub was called once with exactly the bytes of the PNG entry
- **AND** the 2048 and BMP-only files yield no icon and the stub was not called for them
- **AND** the stub returning 256x256 makes normalization yield no icon
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-store.spec.ts -g "ico entries are decoded only within the pixel cap"`

### Requirement: Raster icons have one decoder

PNG files, JPEG files, PNG entries of ICO files and the PNG that `sips` makes from an ICNS file SHALL all be decoded and resized by Electron's image decoder. The app SHALL contain no second PNG decoder and SHALL NOT decompress image data itself.

#### Scenario: No hand-written PNG decoder remains

- **WHEN** the workspace icon sources are searched for zlib inflate calls and the old PNG decoder
- **THEN** none is found
- **Verified by:** `! grep -rnE "inflate(Raw)?(Sync)?\\(|decodePng|fitWithin|encodePng" apps/desktop/electron/workspace/workspace-icons`

#### Scenario: An ICNS icon is converted by sips and then decoded

- **WHEN** on macOS an `icon.icns` made by `sips` from a 512x512 PNG is normalized with a recording stub decoder that returns a 16x16 PNG
- **THEN** it yields a PNG of at most 128x128 pixels
- **AND** the stub was called once, with PNG bytes whose IHDR says at most 256x256 pixels
- **AND** on other platforms the test is skipped, because ICNS files are not candidates there
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-store.spec.ts -g "an icns icon is converted by sips and then decoded"`
