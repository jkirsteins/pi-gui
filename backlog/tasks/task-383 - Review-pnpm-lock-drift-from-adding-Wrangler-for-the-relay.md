---
id: TASK-383
title: Review pnpm-lock drift from adding Wrangler for the relay
status: To Do
assignee: []
created_date: '2026-12-14T22:42:47Z'
labels:
  - remote
  - relay
dependencies: []
priority: low
type: chore
ordinal: 464000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From the review of PR #138 (TASK-360.3, relay Worker). Installing Wrangler for apps/relay also changed existing dependency resolutions in pnpm-lock.yaml, outside the relay: in pi-sdk-driver and the desktop dependency graph, for example ws 8.21.3 -> 8.23.1, zod 4.3.6 -> 4.6.6 and undici 8.12.4 -> 8.13.1. No regression was shown. Check whether these bumps are safe, or pin them back, and whether adding a workspace member should leave other resolutions alone.

Related tasks: TASK-360.3
<!-- SECTION:DESCRIPTION:END -->
