---
id: doc-3
title: 'New project UX: entry points, bootstrap thread and form (TASK-347.1)'
type: specification
created_date: '2026-12-23T20:46:32Z'
tags:
  - ux
  - projects
  - TASK-347
---
# New project UX: entry points, bootstrap thread and form

This is the UX for New project, agreed with the user on 2026-12-23 in the TASK-347 epic workflow. It binds TASK-347.2 (desktop), TASK-347.3 (bootstrap agent) and TASK-347.4 (phone).

The flow: the user opens an entry point, fills in a form, and pi-gui creates the folder and runs `git init`. pi-gui adds the folder as a project and starts a local bootstrap thread in it.

## Note on wording

The mockup texts (heading "Start something new", "Create in", "Has ..." hints, button labels) are illustrative, not final copy. The structure and placement are what is agreed.

## Decision 1: Desktop placement

**Decided:**
- A quiet, muted "New project" row right under the full-width New thread button at the top of the sidebar, above Scheduled, Backlog and Settings. No fill, no border, smaller text than New thread, folder-plus icon.
- A "New project..." entry right under "Add folder..." in the New thread view's project picker.
- A command palette entry "New project".

![D1: quiet New project row under New thread](assets/doc-3/D1.png)

![D3: New project... entry in the project picker](assets/doc-3/D3.png)

**Why:** it sits next to New thread but is clearly less prominent, as TASK-347 asks, and stays visible without a click. The picker entry catches users who look for it where they pick a project. The user also required that the phone gets an equally easy-to-find entry (decision 2).

**Rejected alternatives** (image D2):
- Icon-only button next to New thread: easy to miss, unclear until hover.
- Split button with a chevron menu: hidden behind a click.
- Picker entry only (no mockup): hard to discover.

![D2: Rejected alternatives](assets/doc-3/D2.png)

## Decision 2: Phone placement

**Decided:** a "New project..." row at the end of the project list in the phone's New thread sheet, in accent color with a folder-plus icon. Tapping it switches the sheet to the New project form. New thread stays one tap.

![P1: New project row in the phone New thread sheet](assets/doc-3/P1.png)

**Why:** it uses the screen the phone already has for starting work, matches the desktop picker entry, and does not slow down New thread.

**Rejected alternative** (image P2): the compose button opens a menu (New thread / New project). This makes New thread two taps. A long-press menu was also rejected (no mockup): it is invisible, and a second path to build.

![P2: Rejected alternative](assets/doc-3/P2.png)

## Decision 3: Where the bootstrap thread lives

**Decided**, as steps:
1. pi-gui checks the target folder. If it exists and is not empty, pi-gui refuses with a clear message and changes nothing.
2. Otherwise pi-gui creates the folder, runs `git init`, and adds it as a project at once. It shows in the desktop sidebar and in the phone's project list like any added folder.
3. pi-gui starts a normal local thread in it (not a worktree: a repo with no commits cannot have worktrees), with the description as the first message.
4. The desktop opens the thread. If the phone started it, the phone opens it.

After the first commit nothing changes: it already is a normal project. An abandoned attempt leaves an empty repo project; the user removes it like any project.

**Why:** no special project state, no thread that moves between projects, and the refusal is done by pi-gui, not by the agent.

**Rejected:**
- A temporary "Setting up..." project: special state, threads moving between projects.
- The agent creates the repo from the base folder: the thread runs in the wrong folder, and the refusal depends on the agent.

```mermaid
flowchart TD
  D[Desktop: New project row, picker entry or command palette] --> F[New project form]
  P[Phone: New project... row in New thread sheet] --> F
  F --> C{Target folder exists and is not empty?}
  C -- yes --> E[Inline error, Create disabled, nothing changed]
  C -- no --> G[Create folder and run git init]
  G --> R[Add as project: desktop sidebar and phone list]
  R --> T[Start normal local thread, description as first message]
  T --> O[Open thread on the device that started it]
  O --> N[First commit: already a normal project]
```

## Decision 4: The form

Same fields on desktop and phone:
- **Location:** prefilled with the remembered default base folder. The last used base folder becomes the new default. The first-time default is the folder that holds the most existing projects, else `~/Projects`.
- **Name**, with a live line "Creates `<full path>`".
- **"What do you want to build?"**: free text that becomes the thread's first message.
- An inline error when the target exists and is not empty. Create is disabled while it shows.

**Desktop:** the form opens in the main pane, like the New thread view. "Change..." next to Location opens the macOS folder picker.

![D-form: desktop New project form](assets/doc-3/D-form.png)

**Phone:** Location is picked only from suggested base folders: the remembered default, recent base folders, and the parent folders of existing projects. Each shows a hint of which projects it holds.

![P-form: phone New project form](assets/doc-3/P-form.png)

**Why:** one form keeps both devices the same. The phone cannot browse the desktop's disk, and suggested folders cover the common case without new APIs.

**Rejected:**
- A free-typed path on the phone: error-prone, and the desktop must validate arbitrary paths.
- A remote folder browser: a new remote file-listing API for a rare need.

A typed path may be added later if users miss it.

## What each slice takes from this

- TASK-347.2 builds decisions 1 and 3 and the desktop form.
- TASK-347.3 builds the agent behind the thread's first message.
- TASK-347.4 builds decision 2 and the phone form on top of TASK-347.2.

## Mockup index

| File | Shows | Status |
| --- | --- | --- |
| D1.png | Quiet New project row under New thread | Agreed |
| D2.png | Icon-only and split-button alternatives | Rejected |
| D3.png | New project... in the project picker | Agreed |
| D-form.png | Desktop form | Agreed |
| P1.png | New project... row in the phone New thread sheet | Agreed |
| P2.png | Compose button menu | Rejected |
| P-form.png | Phone form | Agreed |
