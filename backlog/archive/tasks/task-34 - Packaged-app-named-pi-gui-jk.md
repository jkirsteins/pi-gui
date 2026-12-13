---
id: TASK-34
title: Packaged app named pi-gui jk
status: To Do
assignee: []
created_date: '2026-12-05T18:05:58Z'
updated_date: '2026-12-13T17:17:42Z'
labels:
  - fork
  - ux
milestone: m-1
dependencies:
  - TASK-2
references:
  - >-
    /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Pi agent setup -
    design.md
  - /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Build ledger.md
  - apps/desktop/electron-builder.yml
priority: medium
type: feature
ordinal: 34000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why this exists: for daily use the user wants a packaged macOS app, not `pnpm dev`. It must be impossible to confuse with, or be overwritten by, an upstream pi-gui release. An anti-goal of the design is "the fork's local build being replaced by an upstream auto-update".

Decided (design section 1):
- Local run: `pnpm dev` for development; a packaged macOS app for daily use, installed under a distinct name, "pi-gui jk".
- If the app has an auto-updater, it is disabled in the fork.
- Done when (for the fork as a whole): `pnpm check` and the core test lane pass on `jk`; the packaged app launches, shows pi 1.8.x, and completes one real prompt.

What is known:
- The update checker only notifies about upstream releases and opens the releases page. It never installs, so nothing replaces the app by itself (build ledger). No patch was made for it.
- Packaging exists upstream: `pnpm --filter @pi-gui/desktop run package` (electron-builder for macOS) and `package:dir`, configured in `apps/desktop/electron-builder.yml`.
- The build plan only asked for a packaged app "if packaging works unsigned"; the ledger does not record that packaging was tried.
- Under Node 26, Electron's own installer unpacks nothing and had to be worked around by hand. Packaging may hit the same problem.
- The MVP's done-when accepts either the packaged or the dev build, so this is not needed for the MVP.
- Windows and Linux builds of the fork are a non-goal.

Open questions:
- Does an unsigned local build launch on this Mac without extra steps?
- Is the rename only the product name, or also the bundle identifier and the user data folder, so that an installed upstream pi-gui and "pi-gui jk" do not share settings and sidebar state?
- Should the notification about upstream releases stay (it is a useful hint to sync the fork) or be turned off?
- The rename is a fork patch to packaging config, which may conflict on upstream syncs.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The packaging command on branch jk exits 0 and produces a macOS app whose name is 'pi-gui jk'
- [ ] #2 With an upstream pi-gui installed in /Applications, installing 'pi-gui jk' leaves both apps present and each launches
- [ ] #3 The packaged app launches, shows pi 1.8.x and completes one real prompt
- [ ] #4 A notification about an upstream release does not replace or modify the installed 'pi-gui jk' app
- [ ] #5 The rename is a focused commit on jk and pnpm check exits 0
- [ ] #6 The packaging steps are written in the setup and rebuild doc
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-05: a packaged, signed (Apple Development) app is built with 'pnpm --filter @pi-gui/desktop run package:dir' and was copied to ~/Downloads/pi-gui.app; it was verified with a Finder-like PATH. Still open: its own name. The app sets its name to 'pi', and changing productName would move the app data folder (~/Library/Application Support/pi), so the rename needs a data migration decision.
<!-- SECTION:NOTES:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:17:42Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-102, which now carries this task's full text in its notes.

---
<!-- COMMENTS:END -->
