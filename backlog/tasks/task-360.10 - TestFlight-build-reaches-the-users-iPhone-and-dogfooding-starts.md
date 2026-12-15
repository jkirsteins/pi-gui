---
id: TASK-360.10
title: TestFlight build reaches the user's iPhone and dogfooding starts
status: To Do
assignee: []
created_date: '2026-12-13T00:07:39Z'
updated_date: '2026-12-15T14:59:30Z'
labels:
  - remote
  - ios
  - relay
dependencies:
  - TASK-360.9
  - TASK-360.17
parent_task_id: TASK-360
priority: medium
type: task
ordinal: 430000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From this point the rest of the epic is driven from the phone (self-hosting goal). This needs the production relay, a desktop build with phone access on the user's Mac, and a repeatable signed iOS release path.

Needs from the user: the App Store Connect app record and bundle id, an App Store Connect API key for uploads, and signing set up on the publisher's Apple Developer account. Needs: card answering, the pairing UI and the relay.

Part of TASK-360 (read its "Confirmed decisions" before starting).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 One command from the repository builds, signs and uploads an iOS build to TestFlight
- [ ] #2 The production relay runs at the kirsteins.me subdomain, deployed by its one command
- [ ] #3 A desktop build with phone access runs on the user's Mac
- [ ] #4 The user's iPhone, installed from TestFlight, pairs with that desktop over mobile data and can follow, steer and answer cards, as confirmed by the user in the task notes
- [ ] #5 Signing material and API keys live only in the publisher's keychain, never in the repository, and docs list each one
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Decided by the user on 2026-12-14: the iOS app's bundle id is `me.kirsteins.pi` (team FN5YR78T7X). TASK-360.1 registers this App ID with Push. Never register temporary App IDs.

Decided by the user on 2026-12-14: agents deploy the relay through the Cloudflare MCP tools, uploading the bundle built by wrangler with no login. They never ask the user for `wrangler login`. `pnpm relay:deploy` (wrangler) is the documented one-command deploy for self-hosters only, and its check is a dry run.
<!-- SECTION:NOTES:END -->
