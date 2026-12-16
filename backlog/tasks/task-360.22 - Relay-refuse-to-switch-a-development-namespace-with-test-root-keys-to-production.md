---
id: TASK-360.22
title: >-
  Relay: refuse to switch a development namespace with test-root keys to
  production
status: To Do
assignee: []
created_date: '2026-12-16T12:07:24Z'
labels:
  - remote
  - relay
  - security
dependencies: []
parent_task_id: TASK-360
priority: low
type: task
ordinal: 513000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found in the review of PR #164 (TASK-360.16, relay App Attest, OpenSpec change relay-app-attest). Review NOTE, not fixed in that PR.

apps/relay/src/worker.ts (~line 317, assertion path): a fresh production namespace ignores test App Attest roots. But a Durable Object namespace that ran with RELAY_MODE=development and holds keys enrolled under a test root keeps those rows if it is switched to production. A stored public key has no trust-source marker, so the assertion path cannot tell a key enrolled under a test root from one enrolled under Apple's root. This is a self-hosting mode-transition caveat, not a bypass of the hosted configuration.

Options: store the trust source with each row and refuse non-Apple rows in production, or document that self-hosters must use a fresh namespace when they switch modes.

Related tasks: TASK-360.16, TASK-360.13
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A production relay refuses an assertion for a key that was enrolled under a test root, or the self-hosting docs require a fresh namespace when switching from development to production
<!-- AC:END -->
