---
id: TASK-360.12
title: Push notifications when a thread needs the user or finishes
status: Done
assignee: []
created_date: '2026-12-13T00:07:44Z'
updated_date: '2026-12-21T20:56:33Z'
labels:
  - remote
  - ios
  - relay
  - desktop
dependencies:
  - TASK-360.10
parent_task_id: TASK-360
priority: medium
type: feature
ordinal: 432000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The phone app is closed most of the time. Without a push, agents wait for hours on a card the user never sees. The relay sends APNs directly with fetch and an ES256 JWT (proven in the foundation subtask). Notifications carry no thread content, and the relay stays stateless: the desktop sends the device tokens with each push request.

Needs: the TestFlight build (real app id with the push entitlement), the relay and the desktop remote API.

Part of TASK-360 (read its "Confirmed decisions" before starting).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 After the user allows notifications, the phone registers its APNs token with the desktop over the encrypted channel, and revoking the phone removes its token
- [x] #2 The paired phone gets one push within 10 seconds, also while the app is closed, exactly when the desktop notification rules notify for a thread: a card opens or a run fails (normal finishes and worker threads never push; a lead waiting for merge pushes only through its merge card)
- [x] #3 The notification shows only generic text, without thread title or content, and tapping it opens the app on that thread
- [x] #4 Push requests are rate limited per room, and the relay keeps no device tokens after sending
- [x] #5 The APNs key is a Worker secret and never in the repository, and sandbox or production is selectable by configuration
- [x] #6 Focused tests cover the relay against a mocked APNs endpoint in the Workers runtime, the desktop's push requests in unit tests, and tap routing in cargo tests of the core. No simulator or live end-to-end runs
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Decided by the user on 2026-12-14: agents deploy the relay through the Cloudflare MCP tools, uploading the bundle built by wrangler with no login. They never ask the user for `wrangler login`. `pnpm relay:deploy` (wrangler) is the documented one-command deploy for self-hosters only, and its check is a dry run.

Decided by the user on 2026-12-17, for every future task in this epic: no end-to-end tests. Scenario checks are only focused tests on what the task changed: cargo tests, desktop unit tests, and Workers-runtime tests for the relay. No Electron e2e runs, no iOS simulator UI tests, no real-desktop or live-relay runs, and no screenshot checks. iOS visual work is checked by the user on the TestFlight build that every push to `jk` produces. If an existing e2e test fails, it is handled separately, not inside the task. Leads decline any design that needs an e2e check.

Decided by the user on 2026-12-18: phone pushes follow exactly the desktop notification rules (spec desktop-notifications). Cards and failed runs push. A normal finish never pushes. Workers never push. A lead waiting for merge pushes only through its merge card. Criterion #2's 'or a thread finishes' is replaced by this rule.

OpenSpec change: phone-push-notifications. Decided 2026-12-21: phone pushes follow exactly the desktop-notifications rules (cards and failed runs push; normal finishes and workers never push), reusing the desktop decision logic. The task deploys the relay through the Cloudflare MCP tools with the APNs key (from the login keychain) as a Worker secret, APNs environment production, and adds the iOS push entitlement.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #200: https://github.com/jkirsteins/pi-gui/pull/200
<!-- SECTION:FINAL_SUMMARY:END -->
