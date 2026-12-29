---
id: TASK-442.2
title: >-
  Desktop draws Mermaid diagrams with merman, the same Rust renderer as the
  phone
status: To Do
assignee: []
created_date: '2026-12-17T16:33:14Z'
labels:
  - rust
  - desktop
  - mermaid
dependencies:
  - TASK-360.33
parent_task_id: TASK-442
priority: medium
type: enhancement
ordinal: 578000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The user chose on 2026-12-17 to draw Mermaid diagrams on the iOS app with merman (MIT or Apache-2.0, targets mermaid 12.4.1, used by Zed) in the shared Rust core (TASK-360.33). The user asked that the desktop use merman too, as part of this Rust epic.

Today the desktop draws Mermaid with mermaid.js 12.4.1 in the renderer, with a locked configuration (theme, size limits, sanitizer): `apps/desktop/src/features/conversation/mermaid-block.tsx`, `mermaid-fences.ts`.

Spike results from TASK-360.33 (12 real diagrams: flowchart, sequence, state, class, ER, gantt, pie, mindmap; files under /tmp/mermaid-spike-360-33/): merman drew 12 of 12, nearly identical to mermaid.js in layout, shapes and dark-theme colours; about 10 to 80 ms per diagram. Its bundled font is monospace, so give it one proportional font. Its default SVGs keep labels as HTML, which resvg cannot draw; its own PNG export handles this.

Gains: one renderer for phone and desktop, so they look the same and fixes land once; drops mermaid.js (about 3 MB) from the desktop; a step toward the Rust desktop.
Costs and risks: the desktop look changes slightly (nearly, not exactly, mermaid.js); any mermaid.js behaviour beyond drawing (live theme repaint, error snippets, interactivity) must be checked and kept; merman is young but very active.

Ways in: reuse TASK-360.33's merman module of `crates/pi-remote-core` (built as its own module for this reason) through the existing napi addon (`crates/pi-remote-node`, in a utility process) or a WebAssembly build in the renderer. Decide in design.

Needs: TASK-360.33 merged, so the merman module exists. Focused tests only (cargo and desktop unit tests), no end-to-end runs (the user's rule from the iOS epic).

Related tasks: TASK-360.33, TASK-442
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The desktop draws Mermaid code fences with merman from the shared Rust module instead of mermaid.js, in the app's light and dark themes
- [ ] #2 Every diagram type the desktop draws today still draws, and a diagram merman cannot draw falls back to its source, like today
- [ ] #3 The desktop's current Mermaid behaviour beyond drawing (theme changes, error display, size limits) is kept or a deliberate change is approved by the user
- [ ] #4 mermaid.js is removed from the desktop bundle, and the size change is recorded
- [ ] #5 Focused cargo and desktop unit tests cover every criterion above
<!-- AC:END -->
