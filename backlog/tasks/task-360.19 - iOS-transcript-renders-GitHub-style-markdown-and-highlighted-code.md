---
id: TASK-360.19
title: iOS transcript renders GitHub-style markdown and highlighted code
status: To Do
assignee: []
created_date: '2026-12-15T22:06:50Z'
updated_date: '2026-12-15T22:09:17Z'
labels:
  - ios
  - remote
dependencies:
  - TASK-360.8
  - TASK-360.20
parent_task_id: TASK-360
priority: medium
type: feature
ordinal: 492000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Agent replies are markdown, often with tables and code. The user asked (2026-12-15) for rich rendering in the first iOS app: GitHub-style markdown plus syntax highlighting. TASK-360.8 grew to about 3000 lines, so the user split this part into its own subtask (2026-12-16). TASK-360.8 shows assistant text as plain paragraphs, and this task replaces that.

Decisions:
- Markdown is parsed in the Rust phone core (`crates/pi-remote-core`) with `pulldown-cmark`, into a small block list. SwiftUI only draws the blocks. Add no Swift markdown package. This follows epic decision 4: client logic in reusable Rust.
- Cover paragraphs, headings, lists, code blocks and quotes, with inline bold, italic, code and links. Add GitHub-style tables, strikethrough, task-list checkboxes and footnotes. A table too wide for the screen scrolls sideways.
- Syntax highlighting is done in the core with `syntect`; the core emits coloured runs. An unknown language shows as plain monospace.
- A streaming entry is parsed again as its text grows, with no incremental parser.
- Links open only for http and https, in the system browser.
- Images and raw HTML show as plain text.

The TASK-360.8 designer measured this in spikes: `syntect` with 221 grammars adds about 1.65 MB to the stripped core (1.19 MB -> 2.84 MB). The first render of a 480-line TypeScript block takes 63 to 100 ms on a heavily loaded machine, and a 40-line block 1.5 to 4 ms. The TASK-360.8 design had 3 scenarios for this part: markdown blocks, highlighted code, and markdown drawn in the app with safe links and sideways-scrolling tables. Start from those.

Needs: TASK-360.8 (the app and the transcript view models). TASK-360.9 (cards) waits on this task.

Part of TASK-360 (read its "Confirmed decisions" before starting).

Related tasks: TASK-360.7, TASK-360.8, TASK-360.9
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The core turns an assistant entry into blocks for paragraphs, headings, lists, code blocks, quotes, GitHub tables, task lists and footnotes, with inline bold, italic, strikethrough, code and links, covered by cargo tests
- [ ] #2 Code blocks in a known language arrive as coloured runs, and an unknown language arrives as plain monospace text
- [ ] #3 The app draws these blocks; a wide table scrolls sideways, and a link opens in the system browser only for http and https
- [ ] #4 A streaming assistant entry re-renders as its text grows without breaking the layout
- [ ] #5 The app binary size added and the first-render time of a long code block are measured and recorded
<!-- AC:END -->
