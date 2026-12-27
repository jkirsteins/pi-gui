---
id: TASK-514
title: MCP attention test must check a fresh model request in each codemode mode
status: To Do
assignee: []
created_date: '2026-12-27T09:55:42Z'
labels: []
dependencies: []
priority: low
type: bug
ordinal: 720000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From the PR #277 review (TASK-506, Opus and Sonnet 5.6 defaults). The user chose to merge without fixing it.

packages/pi-sdk-driver/test/mcp-attention.test.mts:212, test "a pi session declares request_mcp_server to the model in codemode mode on and only", reads requests.at(-1) and never checks that the "only" mode sent a new request. The reviewer dropped the second local HTTP request before it was sent, and the test still exited 0, because it inspected the "on" mode payload again. pi ends that failed turn without throwing.

The product behaviour is correct today: request_mcp_server has exposure "model-only" and is declared in both modes. But the codemode "only" case has no real guard against a future regression.

Fix: assert that each mode adds exactly one new captured request, and read that request.

Related tasks: TASK-506
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The test fails when the codemode only mode sends no new model request
- [ ] #2 The test checks request_mcp_server and the list note on the request each mode sent
<!-- AC:END -->
