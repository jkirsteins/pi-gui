---
id: TASK-224
title: >-
  Workspace icons: reject SVG duplicate attributes that use different prefixes
  for one namespace
status: To Do
assignee: []
created_date: '2026-12-07T13:57:49Z'
updated_date: '2026-12-13T17:33:40Z'
labels:
  - desktop
  - workspace-icons
dependencies: []
references:
  - apps/desktop/electron/workspace/workspace-icons/svg.ts
  - https://github.com/jkirsteins/pi-gui/pull/45
priority: low
type: bug
ordinal: 232000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review finding from PR #45 (change workspace-icon-detection-gaps), moved to the backlog by the user. apps/desktop/electron/workspace/workspace-icons/svg.ts `isWellFormedSvg` rejects repeated attribute names by qualified name, but two attributes with different prefixes bound to the same namespace URI (for example xmlns:a="u" xmlns:b="u" a:x="1" b:x="2") still pass. XML Namespaces forbids this, so the stored SVG icon can render blank. xmllint reports the duplicate. Impact is cosmetic (no icon shown).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 An SVG element with two attributes whose prefixes resolve to the same namespace URI and share a local name is rejected by the scan and by normalization
- [ ] #2 href together with xlink:href is still accepted
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:33:40Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
