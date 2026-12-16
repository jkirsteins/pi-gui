---
id: TASK-360.23
title: 'Relay App Attest: DER signature reader enforces tags and integer sizes'
status: To Do
assignee: []
created_date: '2026-12-16T12:07:36Z'
labels:
  - remote
  - relay
  - security
dependencies: []
parent_task_id: TASK-360
priority: low
type: task
ordinal: 514000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found in the review of PR #164 (TASK-360.16, relay App Attest, OpenSpec change relay-app-attest). Review NOTE, not fixed in that PR.

apps/relay/src/attest.ts (~line 180): the DER ECDSA signature reader does not check the SEQUENCE and INTEGER tags and does not reject oversized integers; it takes their low bytes. WebCrypto still requires a genuine signature over the signed data, so this is parser hardening, not a shown signature or replay bypass.

Related tasks: TASK-360.16, TASK-360.13
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The relay refuses an assertion whose DER signature has a wrong SEQUENCE or INTEGER tag, a non-canonical length or an integer longer than 33 bytes, shown by a test in the Workers runtime
<!-- AC:END -->
