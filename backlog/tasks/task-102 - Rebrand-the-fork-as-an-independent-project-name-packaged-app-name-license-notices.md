---
id: TASK-102
title: >-
  Rebrand the fork as an independent project (name, packaged app name, license
  notices)
status: To Do
assignee: []
created_date: '2026-12-06T15:41:07Z'
updated_date: '2026-12-13T17:45:33Z'
labels:
  - branding
  - licensing
dependencies: []
priority: low
type: chore
ordinal: 102000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
This repo is a hard fork of pi-gui (MIT, Copyright (c) 2026 Matthew Lam, https://github.com/minghinmatthewlam/pi-gui). It is going in its own opinionated direction and will not be contributed back upstream. Give it its own identity while keeping the attribution MIT requires.

Known touchpoints:
- LICENSE: keep "Copyright (c) 2026 Matthew Lam" and the MIT text, and add a "Copyright (c) 2026 Janis Kirsteins" line.
- README: new name, plus a credit line: "Originally forked from pi-gui by Matthew Lam" with a link.
- apps/desktop/electron-builder.yml: productName and appId (currently com.pi-gui.desktop). A different appId keeps the fork from colliding with an installed pi-gui on macOS (app identity, settings, user data folder).
- package.json names (pi-gui, @pi-gui/*) and "author" in apps/desktop/package.json.
- Icons and branding assets.
- Optional: detach the GitHub fork relationship (jkirsteins/pi-gui -> upstream) through GitHub Support, or move to a new repo with full history.

Open decision: the new name. "pi" is the agent this app is a front end for, so a descriptive "X for pi" is fine, but the name should not suggest it is the official app.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 LICENSE keeps the original Matthew Lam copyright line and MIT text and adds the fork owner's copyright line
- [ ] #2 README uses the new name and credits pi-gui by Matthew Lam with a link to the upstream repo
- [ ] #3 electron-builder productName and appId no longer use pi-gui
- [ ] #4 Workspace package names and desktop author field use the new identity
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Merged into this task in the 2026-12-13 backlog trim (the merged tasks are archived; their full text follows so nothing is lost):

### TASK-34: Packaged app named pi-gui jk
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

Acceptance criteria of TASK-34:
- [ ] #1 The packaging command on branch jk exits 0 and produces a macOS app whose name is 'pi-gui jk'
- [ ] #2 With an upstream pi-gui installed in /Applications, installing 'pi-gui jk' leaves both apps present and each launches
- [ ] #3 The packaged app launches, shows pi 1.8.x and completes one real prompt
- [ ] #4 A notification about an upstream release does not replace or modify the installed 'pi-gui jk' app
- [ ] #5 The rename is a focused commit on jk and pnpm check exits 0
- [ ] #6 The packaging steps are written in the setup and rebuild doc

### TASK-222: Ship the full MIT notice for vendored lobehub logo paths in packaged builds
Review note from PR #51 (change sidebar-model-mark-logos). apps/desktop/src/features/threads/model-mark-logos.ts vendors the Claude and OpenAI SVG paths from @lobehub/icons-static-svg 1.107.0 (MIT). The source has a one-line copyright credit, but the MIT permission notice is not included and the credit is stripped from the built renderer assets. Ship the full upstream MIT notice with packaged builds (for example a third-party notices file in the app bundle).

Acceptance criteria of TASK-222:
- [ ] #1 A packaged pi-gui build contains the full lobe-icons MIT copyright and permission notice
<!-- SECTION:NOTES:END -->
