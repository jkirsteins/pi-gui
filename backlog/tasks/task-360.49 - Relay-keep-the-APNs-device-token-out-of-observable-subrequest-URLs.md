---
id: TASK-360.49
title: 'Relay: keep the APNs device token out of observable subrequest URLs'
status: To Do
assignee: []
created_date: '2026-12-21T14:46:22Z'
labels:
  - relay
  - remote
dependencies: []
parent_task_id: TASK-360
priority: low
ordinal: 594000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From the review of TASK-360.12 (PR #200, phone push notifications). The relay calls APNs at `/3/device/<token>`, so the device token is part of the subrequest URL. Today the deployed `pi-relay` has no observability, Logpush or tail consumers, so nothing records it. The local `wrangler dev` trace store did record it, and the relay test harness (`apps/relay/test/wrangler-dev.mjs`) now sets `X_LOCAL_OBSERVABILITY=false`. If someone enables Workers observability or subrequest tracing on a relay (hosted or self-hosted), device tokens would land in Cloudflare logs. Decide on a guard: for example a README warning for self-hosters, a deploy check that refuses an observability block in wrangler.jsonc, or a test that fails if observability is configured.

Related tasks: TASK-360.12, TASK-360.13
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Enabling observability on a relay cannot silently log APNs device tokens: either a check refuses it or the self-hosting docs warn about it
<!-- AC:END -->
