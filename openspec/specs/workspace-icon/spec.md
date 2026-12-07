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

The icon scan SHALL stop after visiting 5,000 directory entries or 2 seconds, whichever comes first, SHALL NOT descend more than 6 folders deep, and SHALL ignore files larger than 5 MiB, returning whatever candidates it found within those limits.

#### Scenario: A huge folder does not stall the scan

- **WHEN** a project contains a folder with 20,000 files and a `public/favicon.png`
- **THEN** the scan finishes within 3 seconds
- **AND** it does not throw
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-scan.spec.ts -g "a huge folder does not stall the scan"`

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

### Requirement: The project icon is stored and detection runs once

The app SHALL store a copy of the chosen icon, at most 128x128 pixels for raster images, in its own user data, together with the outcome per project (icon, none found, or hidden). It SHALL detect a project's icon automatically only when no stored outcome exists, and SHALL never write into the project folder.

#### Scenario: The icon survives a restart without a new scan

- **WHEN** a project's icon was detected, and the app is quit and started again
- **THEN** the project's folder row shows the same icon
- **AND** no scan runs for that project during startup
- **Verified by:** `pnpm --dir apps/desktop build && PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/core/workspace-icon.spec.ts -g "the icon survives a restart without a new scan"`

#### Scenario: A raster icon is stored as a small PNG

- **WHEN** a 1024x1024 PNG candidate is stored as a project's icon
- **THEN** the stored file is a PNG inside the app's user data folder whose width and height are both at most 128 pixels
- **AND** no file was created or changed inside the project folder
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-icon-store.spec.ts -g "a raster icon is stored as a small PNG"`

#### Scenario: A project without icons is not scanned again on restart

- **WHEN** a project with no candidates was scanned, and the app is quit and started again
- **THEN** no scan runs for that project during startup
- **AND** its folder row shows no project icon
- **Verified by:** `pnpm --dir apps/desktop build && PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/core/workspace-icon.spec.ts -g "a project without icons is not scanned again on restart"`

#### Scenario: Deleting the source file keeps the stored icon

- **WHEN** a project's icon was detected and its source file is then deleted from the project folder
- **THEN** the folder row still shows the stored icon
- **Verified by:** `pnpm --dir apps/desktop build && PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/core/workspace-icon.spec.ts -g "deleting the source file keeps the stored icon"`

### Requirement: The folder row shows the project icon before its name

When a project has a stored icon, its sidebar folder row SHALL show the icon at 16x16 CSS pixels immediately before the project name, both when the folder is expanded and when it is collapsed, and in both workspace grouping and the plain project list. A project without a stored icon SHALL look as it does without this feature.

#### Scenario: A detected icon appears before the name

- **WHEN** a project folder containing only `build/icon.png` is added and has one thread
- **THEN** within 10 seconds its folder row shows an image directly left of the project name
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

The project menu SHALL offer "Hide icon" when the project shows an icon and "Detect icon again" always. Hide icon SHALL remove the icon from the row and keep it hidden across restarts. Detect icon again SHALL run a fresh scan and choice, replace the stored outcome and show the result.

#### Scenario: Hiding the icon persists

- **WHEN** the user chooses "Hide icon" for a project showing an icon, and then restarts the app
- **THEN** the folder row shows no project icon before and after the restart
- **Verified by:** `pnpm --dir apps/desktop build && PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/core/workspace-icon.spec.ts -g "hiding the icon persists"`

#### Scenario: Detecting again picks up a new icon

- **WHEN** a project had no candidates, the user then adds `public/favicon.png` to it and chooses "Detect icon again"
- **THEN** within 10 seconds the folder row shows the new icon
- **Verified by:** `pnpm --dir apps/desktop build && PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/core/workspace-icon.spec.ts -g "detecting again picks up a new icon"`

### Requirement: Icon content cannot run code

An SVG icon SHALL be shown only as an image, so scripts, event handlers and external references inside it never run or load. The renderer SHALL receive icon files only through an app-owned URL that serves stored icons, never a path into the project folder.

#### Scenario: A scripted SVG is shown inertly

- **WHEN** a project's only candidate is `public/favicon.svg` containing a `<script>` that sets a global and an `<image href="https://example.invalid/x.png">`
- **THEN** the folder row shows the icon
- **AND** the global is not set in the renderer
- **AND** no request to `example.invalid` is made
- **Verified by:** `pnpm --dir apps/desktop build && PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/core/workspace-icon.spec.ts -g "a scripted SVG is shown inertly"`
