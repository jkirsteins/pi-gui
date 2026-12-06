---
id: TASK-102
title: Rebrand the fork as an independent project
status: To Do
assignee: []
created_date: '2026-12-06T15:41:07Z'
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
