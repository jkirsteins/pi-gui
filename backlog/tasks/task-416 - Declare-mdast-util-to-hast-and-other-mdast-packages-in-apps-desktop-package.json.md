---
id: TASK-416
title: >-
  Declare mdast-util-to-hast (and other mdast packages) in
  apps/desktop/package.json
status: To Do
assignee: []
created_date: '2026-12-16T09:41:41Z'
labels:
  - desktop
  - tooling
dependencies: []
priority: low
type: chore
ordinal: 507000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found as a review NOTE on PR #161 (OpenSpec change validate-mermaid-diagrams, branch pi/bug-with-mermaid-r-d59dbc, head 87f196c6), which adds a Mermaid parse check for card tools and a validate_mermaid tool. Not fixed there because it is not blocking.

apps/desktop/contracts/mermaid-blocks.ts has `import type {} from "mdast-util-to-hast"`, a package apps/desktop/package.json does not declare; it resolves only through hoisting. `mdast` and `mdast-util-from-markdown` were already imported the same way before that PR.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Every mdast package imported under apps/desktop is declared in apps/desktop/package.json
<!-- AC:END -->
