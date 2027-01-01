---
id: TASK-580
title: >-
  Run menu lists the right scripts for pnpm workspaces with excluded or
  any-depth folders
status: To Do
assignee: []
created_date: '2027-01-01T08:11:33Z'
labels: []
dependencies: []
references:
  - apps/desktop/electron/project-runs/script-discovery.ts
  - openspec/specs/project-runs/spec.md
priority: low
type: bug
ordinal: 832000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
## Why
The Run menu lists the scripts of a pnpm project's packages so the user can start them without an agent. For two kinds of lines in pnpm-workspace.yaml the list is wrong:
- A line that starts with "!" excludes a folder. pi-gui ignores the line, so the scripts of an excluded package still show.
- A line with "**" matches folders at any depth. pi-gui finds nothing, so the scripts of those packages are missing.

## How it was reproduced (2027-01-01)
The designer of TASK-305.20 ran the real apps/desktop/electron/project-runs/script-discovery.ts on a small test project. With the line "!p/b", the package p/b was still listed. With the line "q/**", no package under q was found.

## Context
The spec project-runs already states the right behaviour: the scripts of each workspace package are listed. The app is wrong, not the spec.
A package without a name is also left out. That is not part of this bug: pi-gui starts a package's script by the package name.

Found by TASK-305.20, which changes spec text only.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Scripts of a package that a "!" line in pnpm-workspace.yaml excludes are not listed in the Run menu
- [ ] #2 Scripts of packages that a "**" line matches, at any depth, are listed in the Run menu
- [ ] #3 Automated tests cover both cases
<!-- AC:END -->
